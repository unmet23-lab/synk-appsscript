import { DOMAINS, TASK_KEY_PATTERN, charCount, compileForLive, foldEvents } from '../../../packages/genie/src/index.mjs';
import { defaultProofTask, parseCorrection, proofTaskCount } from '../lib/demo-generator.mjs';
import {
  LIVE_MODEL, LIVE_TIMEOUT_MS, createLiveLlm, generateAb, generateBeforeAfterPair, liveErrorStatus,
} from '../lib/live-llm.mjs';

const fields = {
  'generate-ab': ['domain', 'topic', 'roundIndex', 'round1Winner', 'round2Winner', 'fallback'],
  'before-after': ['domain', 'taskPrompt', 'includeCurrentTask', 'currentTaskKey', 'fallback'],
  'proof-task': ['domain', 'topic', 'index'],
  refine: ['text'],
};
class ProxyError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const error = (status, code) => new ProxyError(status, code);
const invalid = () => { throw error(400, 'invalid_request'); };
const limit = (value, defaultValue) => {
  if (value === undefined) return defaultValue;
  if (!/^\d{1,7}$/.test(value) || Number(value) > 1e6) throw error(503, 'invalid_quota_config');
  return Number(value);
};
function inputText(value, max) {
  if (typeof value !== 'string' || !value.trim() || charCount(value) > max) invalid();
  return value.trim();
}

function checkInput(op, input) {
  if (!Object.hasOwn(fields, op)) throw error(404, 'not_found');
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !fields[op].includes(k))) invalid();
  if (input.fallback !== undefined && !['demo', 'none'].includes(input.fallback)) invalid();
  if (op === 'refine') return { text: inputText(input.text, 300) };
  const domain = input.domain ?? (op === 'generate-ab' ? null : 'work');
  if (!DOMAINS.includes(domain)) invalid();
  if (op === 'before-after') {
    if (input.includeCurrentTask !== undefined && typeof input.includeCurrentTask !== 'boolean') invalid();
    if (input.currentTaskKey !== undefined && (typeof input.currentTaskKey !== 'string' || !TASK_KEY_PATTERN.test(input.currentTaskKey))) invalid();
    return { domain, taskPrompt: inputText(input.taskPrompt, 500), includeCurrentTask: input.includeCurrentTask === true, currentTaskKey: input.currentTaskKey };
  }
  if (op === 'proof-task') {
    if (input.index !== undefined && !Number.isSafeInteger(input.index)) invalid();
    const topic = input.topic === undefined || input.topic === '' ? '' : inputText(input.topic, 300);
    return { domain, topic, index: input.index ?? 0 };
  }
  const { roundIndex, round1Winner, round2Winner } = input;
  if (![1, 2, 3].includes(roundIndex)) invalid();
  if ((roundIndex >= 2 || round1Winner !== undefined) && !['directness', 'warmth'].includes(round1Winner)) invalid();
  if ((roundIndex === 3 || round2Winner !== undefined) && !['evidence', 'conciseness'].includes(round2Winner)) invalid();
  return { domain, topic: inputText(input.topic, 300), roundIndex, round1Winner, round2Winner };
}

function providerKey(env) {
  const source = env.GENIE_AI_KEY_SOURCE ?? 'production';
  if (!['production', 'free_credit'].includes(source)) throw error(503, 'live_unavailable');
  const key = source === 'production' ? env.GENIE_ANTHROPIC_API_KEY : env.GENIE_FREE_CREDIT_API_KEY;
  if (typeof key !== 'string' || !key.trim()) throw error(503, 'live_unavailable');
  return key.trim();
}

function providerTransport(key, fetchImpl) {
  let resolvedModel;
  return async ({ body, signal }) => {
    const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST', redirect: 'error', signal,
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': key },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw error(502, response.status === 429 ? 'upstream_rate_limited' : 'upstream_unavailable');
    }
    const result = await response.json();
    // Both sides use the single pinned model. Reject a mismatched provider response.
    const actual = result?.model;
    const datedVersion = typeof actual === 'string' && actual.startsWith(LIVE_MODEL + '-') && /^\d{8}$/.test(actual.slice(LIVE_MODEL.length + 1));
    if ((actual !== LIVE_MODEL && !datedVersion) || (resolvedModel && resolvedModel !== actual) || !Array.isArray(result.content)
        || !['end_turn', 'stop_sequence'].includes(result.stop_reason)) {
      throw error(502, 'upstream_unavailable');
    }
    resolvedModel = actual;
    return result.content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('').trim();
  };
}

/** reserve commits usage for the verified owner before returning; it must never wrap the upstream request in a DB transaction. */
export function createGenerationService({ env = {}, fetchImpl = fetch, log = entry => console.info(entry), timeoutMs = LIVE_TIMEOUT_MS } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > LIVE_TIMEOUT_MS) throw error(503, 'invalid_timeout');
  return async function generate({ operation, body, events, signal, reserve }) {
    const started = performance.now();
    const cost = operation === 'before-after' ? 2 : operation === 'generate-ab' ? 1 : 0;
    const deadline = AbortSignal.timeout(timeoutMs);
    const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
    let cancel, code = null;
    const stopError = () => deadline.aborted || signal?.reason?.name === 'TimeoutError'
      ? error(504, 'live_timeout') : error(499, 'aborted');
    const checkStop = () => { if (stop.aborted) throw stopError(); };
    async function run() {
      checkStop();
      const input = checkInput(operation, body);
      const limits = { dailyCalls: limit(env.GENIE_AI_DAILY_CALLS, 60), minuteRequests: limit(env.GENIE_AI_MINUTE_REQUESTS, 10) };
      const transport = cost ? providerTransport(providerKey(env), fetchImpl) : null;
      let reservation;
      try { reservation = await reserve(cost, limits); }
      catch (issue) {
        if (issue?.status === 429) throw error(429, 'live_limit_reached');
        // The account may have been revoked after the initial read.
        if (issue?.status === 401 || issue?.status === 403) throw error(issue.status, 'account_unavailable');
        throw error(503, 'quota_unavailable');
      }
      checkStop();
      if (operation === 'refine') {
        const parsed = parseCorrection(input.text);
        if (!parsed.ok) throw error(400, 'invalid_request');
        return { ok: true, mode: 'live', parser: 'rule', rule: parsed.rule, rules: parsed.rules };
      }
      if (operation === 'proof-task') {
        return { ok: true, ...defaultProofTask(input.domain, input.topic, input.index), total: proofTaskCount(input.domain) };
      }
      const llm = createLiveLlm({ mode: 'live', env: {}, transport, maxCalls: cost, timeoutMs });
      let result;
      if (operation === 'before-after') {
        const snapshot = reservation?.events ?? events;
        if (!Array.isArray(snapshot)) throw error(503, 'ledger_unavailable');
        const { sections } = compileForLive(foldEvents(snapshot), { ...input, separateExamples: true });
        result = await generateBeforeAfterPair(llm, { ...input, guideSections: sections, fallback: 'none', signal: stop });
      } else {
        result = await generateAb(llm, { ...input, fallback: 'none', signal: stop });
      }
      checkStop();
      if (result.ok === false) {
        const mapped = liveErrorStatus(result.error);
        throw error(mapped.status, mapped.code);
      }
      return { ...result, ok: true, mode: 'live' };
    }
    try {
      // Also stops the HTTP response if a quota reservation is slow. run() checks the
      // signal again after the reservation, before a model can receive anything.
      const cancelled = new Promise((_, reject) => {
        cancel = () => reject(stopError());
        stop.addEventListener('abort', cancel, { once: true });
      });
      return await Promise.race([run(), cancelled]);
    } catch (issue) {
      // Only errors created here or generated by the shared, closed liveErrorStatus mapping escape.
      const safe = issue instanceof ProxyError ? issue : error(502, 'generation_failed');
      code = safe.code;
      throw safe;
    } finally {
      stop.removeEventListener('abort', cancel);
      const entry = { ok: code === null, elapsed_ms: Math.round(performance.now() - started), model: cost ? LIVE_MODEL : null, error_code: code };
      void Promise.resolve().then(() => log(entry)).catch(() => {});
    }
  };
}
