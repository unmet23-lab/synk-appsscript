'use strict';

const systemTimers = { setTimeout, clearTimeout, now: () => performance.now() };
const usageFields = [
  ['inputTokens', 'maxInputTokens'],
  ['outputTokens', 'maxOutputTokens'],
  ['costMicros', 'maxCostMicros'],
];

function error(code) {
  return Object.assign(new Error(code), { code });
}

function nonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function turnValue(response, limits) {
  const usage = response?.usage;
  for (const [field, cap] of usageFields) {
    if (!usage || !Object.hasOwn(usage, field) || !nonnegativeInteger(usage[field])) {
      throw error('USAGE_INVALID');
    }
    if (usage[field] > limits[cap]) throw error('LIMIT_EXCEEDED');
  }
  if (!Object.hasOwn(response, 'value')) throw error('ADAPTER_ERROR');
  return response.value;
}

async function runTurn({ adapter, resolveAdapter, prompt, limits, signal, timeoutMs, timers = systemTimers }) {
  if (signal?.aborted) throw error('CANCELLED');
  if (typeof (resolveAdapter ?? adapter) !== 'function' || !prompt || typeof prompt !== 'object' || Array.isArray(prompt)) {
    throw new TypeError('A turn needs an adapter or adapter factory and a prompt object');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError('timeoutMs must fit a positive Node.js timer');
  }
  const caps = {};
  for (const [, cap] of usageFields) {
    if (!nonnegativeInteger(limits?.[cap])) throw new RangeError('Invalid turn limit: ' + cap);
    caps[cap] = limits[cap];
  }
  const stop = new AbortController();
  const request = { prompt: structuredClone(prompt), signal: stop.signal, limits: Object.freeze(caps) };
  const cancelled = () => stop.abort(error('CANCELLED'));
  const expired = () => stop.abort(error('TIMEOUT'));
  // Manual schedulers without a clock advance only when their timer callback runs.
  const deadline = timers.now ? timers.now() + timeoutMs : null;
  function checkActive() {
    if (!stop.signal.aborted && deadline !== null && timers.now() >= deadline) expired();
    if (stop.signal.aborted) throw stop.signal.reason;
  }
  let interrupt;
  const interrupted = new Promise((_, reject) => {
    interrupt = () => reject(stop.signal.reason);
    stop.signal.addEventListener('abort', interrupt, { once: true });
  });
  signal?.addEventListener('abort', cancelled, { once: true });
  let timer;
  try {
    timer = timers.setTimeout(expired, timeoutMs);
    const call = Promise.resolve().then(() => {
      checkActive();
      const run = resolveAdapter ? resolveAdapter() : adapter;
      // The synchronous host lookup can outlive the deadline or invalidate the login.
      checkActive();
      return run(request);
    }).then(response => {
      checkActive();
      return turnValue(response, caps);
    }, cause => {
      // Never forward a provider error containing private prompt or account text.
      checkActive();
      const code = cause?.code;
      throw error(code === 'PROMPT_LIMIT' || code === 'LOCAL_MODEL_CHANGED' ? code : 'ADAPTER_ERROR');
    });
    // Attach handlers even when an adapter ignores the signal and rejects later.
    const value = await Promise.race([interrupted, call]);
    checkActive();
    return value;
  } finally {
    timers.clearTimeout(timer);
    stop.signal.removeEventListener('abort', interrupt);
    signal?.removeEventListener('abort', cancelled);
  }
}

async function collectParallel({ items, concurrency, signal, visit }) {
  if (!Array.isArray(items) || typeof visit !== 'function') throw new TypeError('Invalid collection');
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw new RangeError('Invalid concurrency');
  if (signal?.aborted) throw error('CANCELLED');

  const queue = items.slice();
  const stop = new AbortController();
  const cancelled = () => stop.abort(error('CANCELLED'));
  let next = 0;
  async function worker() {
    while (!stop.signal.aborted && next < queue.length) {
      const item = queue[next++];
      try {
        await visit(item, stop.signal);
      } catch (cause) {
        // The first error wins. Other visitors finish their checkpoint/cleanup before returning.
        stop.abort(cause);
      }
    }
  }
  signal?.addEventListener('abort', cancelled, { once: true });
  try {
    await Promise.all(Array.from({ length: Math.min(queue.length, concurrency) }, worker));
    if (stop.signal.aborted) throw stop.signal.reason;
  } finally {
    signal?.removeEventListener('abort', cancelled);
  }
}

module.exports = { runTurn, collectParallel };
