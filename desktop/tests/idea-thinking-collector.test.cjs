'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { collectParallel, runTurn } = require('../src/idea-thinking-collector.cjs');

const limits = { maxInputTokens: 10, maxOutputTokens: 20, maxCostMicros: 30 };
const usage = { inputTokens: 10, outputTokens: 20, costMicros: 30 };

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function clock() {
  const pending = new Map();
  return {
    pending,
    setTimeout(fn, ms) {
      const id = Symbol();
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    expire() {
      assert.equal(pending.size, 1);
      pending.values().next().value.fn();
    },
  };
}

function turn(options = {}) {
  return runTurn({
    prompt: { topic: '기획' }, adapter: () => ({ value: '제안', usage }),
    timers: clock(), timeoutMs: 100, limits, ...options,
  });
}

test('exact input, output and cost caps are inclusive', async () => {
  assert.equal(await turn(), '제안');
});

test('zero usage fits a zero-cost turn', async () => {
  const free = { inputTokens: 0, outputTokens: 0, costMicros: 0 };
  assert.equal(await turn({
    limits: { maxInputTokens: 0, maxOutputTokens: 0, maxCostMicros: 0 },
    adapter: () => ({ value: '무료', usage: free }),
  }), '무료');
});

test('adapters cannot read or mutate another turn’s prompt or private limit settings', async () => {
  const original = { topic: '같은 주제', rules: ['독립 응답'] };
  const jobs = ['A', 'B'].map(author => turn({
    prompt: original, limits: { ...limits, memberId: 'private' },
    adapter({ prompt, signal, limits: received, ...extra }) {
      assert.deepEqual(extra, {});
      assert.deepEqual(prompt, original);
      assert.ok(signal instanceof AbortSignal);
      assert.deepEqual(received, limits);
      prompt.rules.push(author);
      assert.equal(original.rules.length, 1);
      return { value: prompt.rules[1], usage };
    },
  }));
  assert.deepEqual(await Promise.all(jobs), ['A', 'B']);
});

test('pre-cancelled turn consumes no timer and makes no call', async () => {
  const timers = clock();
  let invoked = false;
  await assert.rejects(turn({
    timers, signal: AbortSignal.abort(), adapter() { invoked = true; },
  }), { code: 'CANCELLED' });
  assert.equal(invoked, false);
  assert.equal(timers.pending.size, 0);
});

test('cancellation before the scheduled adapter invocation prevents it', async () => {
  const ctrl = new AbortController();
  let invoked = false;
  const job = turn({ signal: ctrl.signal, adapter() { invoked = true; } });
  ctrl.abort();
  await assert.rejects(job, { code: 'CANCELLED' });
  assert.equal(invoked, false);
});

test('timeout aborts only its own signal and releases an unresponsive turn', async () => {
  const entered = deferred();
  const ctrl = new AbortController();
  const timers = clock();
  const job = turn({
    signal: ctrl.signal, timers, timeoutMs: 727,
    adapter({ signal }) { entered.resolve(signal); return new Promise(() => {}); },
  });
  const signal = await entered.promise;
  assert.equal(timers.pending.values().next().value.ms, 727);
  timers.expire();
  await assert.rejects(job, { code: 'TIMEOUT' });
  assert.equal(ctrl.signal.aborted, false);
  assert.equal(signal.reason.code, 'TIMEOUT');
  assert.equal(timers.pending.size, 0);
  assert.equal(getEventListeners(ctrl.signal, 'abort').length, 0);
});

for (const elapsed of [99, 100, 101]) {
  test('uses the elapsed deadline for a response at ' + elapsed + 'ms before the timer runs', async () => {
    const timers = clock();
    let now = 700, child;
    timers.now = () => now;
    const job = turn({ timers, timeoutMs: 100, adapter({ signal }) {
      child = signal;
      now += elapsed; // Synchronous work returns before the event loop serves its overdue timer.
      return { value: '응답', usage };
    } });
    if (elapsed < 100) {
      assert.equal(await job, '응답');
      assert.equal(child.aborted, false);
    } else {
      await assert.rejects(job, { code: 'TIMEOUT' });
      assert.equal(child.reason.code, 'TIMEOUT');
    }
    assert.equal(timers.pending.size, 0);
  });
}

test('a late adapter error before the timer callback counts as a timeout', async () => {
  const timers = clock();
  let now = 0;
  timers.now = () => now;
  await assert.rejects(turn({ timers, adapter() { now = 101; throw new Error('too late'); } }),
    { code: 'TIMEOUT' });
});

test('does not dispatch a turn whose deadline expired in the microtask queue', async () => {
  const timers = clock();
  let now = 0, calls = 0;
  timers.now = () => now;
  const job = turn({ timers, adapter() { calls++; } });
  now = 101;
  await assert.rejects(job, { code: 'TIMEOUT' });
  assert.equal(calls, 0);
});

test('a synchronous adapter factory resolves once and receives no private prompt arguments', async () => {
  let selections = 0;
  const value = await turn({
    adapter: undefined,
    resolveAdapter(...args) {
      assert.equal(args.length, 0);
      selections++;
      return ({ prompt }) => ({ value: prompt.topic, usage });
    },
  });
  assert.equal(value, '기획');
  assert.equal(selections, 1);
});

test('a deadline reached while selecting the employee prevents the actual dispatch', async () => {
  const timers = clock();
  let now = 0, dispatches = 0;
  timers.now = () => now;
  await assert.rejects(turn({
    timers, adapter: undefined,
    resolveAdapter() {
      now = 100;
      return () => { dispatches++; };
    },
  }), { code: 'TIMEOUT' });
  assert.equal(dispatches, 0);
});

test('an account cancellation while selecting the leader prevents the actual dispatch', async () => {
  const account = new AbortController();
  let dispatches = 0;
  await assert.rejects(turn({
    signal: account.signal, adapter: undefined,
    resolveAdapter() {
      account.abort();
      return () => { dispatches++; };
    },
  }), { code: 'CANCELLED' });
  assert.equal(dispatches, 0);
});

test('late rejection from a cancelled adapter is consumed', async () => {
  const entered = deferred(), late = deferred();
  const ctrl = new AbortController();
  const job = turn({
    signal: ctrl.signal,
    adapter({ signal }) { entered.resolve(signal); return late.promise; },
  });
  const child = await entered.promise;
  ctrl.abort('private account change');
  await assert.rejects(job, { code: 'CANCELLED' });
  assert.equal(child.reason.code, 'CANCELLED');
  late.reject(new Error('late provider failure'));
  await new Promise(resolve => setImmediate(resolve));
});

test('a late timeout cannot supersede cancellation or read the late answer', async () => {
  const entered = deferred(), delayed = deferred();
  const controller = new AbortController();
  const timers = clock();
  const job = turn({
    timers, signal: controller.signal, adapter() { entered.resolve(); return delayed.promise; },
  });
  await entered.promise;
  controller.abort();
  timers.expire();
  await assert.rejects(job, { code: 'CANCELLED' });
  let inspected = false;
  delayed.resolve({ get usage() { inspected = true; return usage; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(inspected, false);
});

test('a completed turn drops its timer and parent and child listeners', async () => {
  const ctrl = new AbortController(), timers = clock();
  let child;
  await turn({ timers, signal: ctrl.signal, adapter({ signal }) { child = signal; return { value: 1, usage }; } });
  assert.equal(timers.pending.size, 0);
  assert.equal(getEventListeners(ctrl.signal, 'abort').length, 0);
  assert.equal(getEventListeners(child, 'abort').length, 0);
});

test('adapter rejection does not disclose a private message or forge a timeout', async () => {
  const pretend = Object.assign(new Error('private identity'), { code: 'TIMEOUT' });
  await assert.rejects(turn({ adapter: async () => { throw pretend; } }),
    { message: 'ADAPTER_ERROR', code: 'ADAPTER_ERROR' });
});

test('a synchronous adapter exception is mapped to a stable error code', async () => {
  await assert.rejects(turn({ adapter() { throw new Error('private'); } }), { code: 'ADAPTER_ERROR' });
});

test('absence of a value is distinct from a valid usage report', async () => {
  await assert.rejects(turn({ adapter: () => ({ usage }) }), { code: 'ADAPTER_ERROR' });
});

for (const [field, cap] of [
  ['inputTokens', 'maxInputTokens'], ['outputTokens', 'maxOutputTokens'], ['costMicros', 'maxCostMicros'],
]) {
  test('rejects usage exceeding ' + cap, async () => {
    await assert.rejects(turn({
      adapter: () => ({ value: 'x', usage: { ...usage, [field]: limits[cap] + 1 } }),
    }), { code: 'LIMIT_EXCEEDED' });
  });
}

for (const [name, invalid] of [
  ['absent report', undefined], ['missing count', { inputTokens: 1, outputTokens: 0 }],
  ['negative cost', { ...usage, costMicros: -1 }], ['fractional token', { ...usage, inputTokens: 0.5 }],
  ['infinite count', { ...usage, outputTokens: Infinity }],
  ['unsafe integer', { ...usage, outputTokens: Number.MAX_SAFE_INTEGER + 1 }],
  ['inherited counts', Object.create(usage)], ['numeric string', { ...usage, inputTokens: '10' }],
]) {
  test('rejects ' + name + ' as invalid usage', async () => {
    await assert.rejects(turn({ adapter: () => ({ value: 'x', usage: invalid }) }), { code: 'USAGE_INVALID' });
  });
}

test('invalid timeouts cannot silently become a one-millisecond Node timer', async () => {
  for (const timeoutMs of [0, -1, 0.5, Infinity, 2 ** 31]) {
    await assert.rejects(turn({ timeoutMs }), RangeError);
  }
});

test('invalid turn budgets prevent adapter dispatch', async () => {
  let calls = 0;
  for (const invalid of [{}, { ...limits, maxCostMicros: NaN }, { ...limits, maxOutputTokens: -1 }]) {
    await assert.rejects(turn({ limits: invalid, adapter() { calls++; } }), RangeError);
  }
  assert.equal(calls, 0);
});

test('bounded workers claim each item once as concurrent slots become free', async () => {
  const items = [0, 1, 2, 3];
  const holds = items.map(deferred), starts = items.map(deferred);
  let active = 0, peak = 0;
  const visits = [];
  const job = collectParallel({
    items, concurrency: 2,
    async visit(i) {
      visits.push(i);
      peak = Math.max(peak, ++active);
      starts[i].resolve();
      await holds[i].promise;
      active--;
    },
  });
  await Promise.all([starts[0].promise, starts[1].promise]);
  assert.deepEqual(visits, [0, 1]);
  holds[1].resolve(); await starts[2].promise;
  holds[2].resolve(); await starts[3].promise;
  holds[3].resolve(); holds[0].resolve();
  await job;
  assert.deepEqual(visits, items);
  assert.equal(peak, 2);
  assert.equal(active, 0);
});

test('pool cancels in-flight turns, leaves queued items untouched and removes the parent listener', async () => {
  const entered = deferred();
  const ctrl = new AbortController(), visits = [];
  const job = collectParallel({
    items: [1, 2, 3], concurrency: 1, signal: ctrl.signal,
    visit(i, signal) {
      visits.push(i);
      return turn({ signal, adapter() { entered.resolve(); return new Promise(() => {}); } });
    },
  });
  await entered.promise;
  ctrl.abort();
  await assert.rejects(job, { code: 'CANCELLED' });
  assert.deepEqual(visits, [1]);
  assert.equal(getEventListeners(ctrl.signal, 'abort').length, 0);
});

test('fatal first error cancels siblings and pool waits for their checkpoint cleanup', async () => {
  const toFail = deferred(), cleaning = deferred(), finished = deferred();
  const diskError = new Error('checkpoint failed'), visits = [];
  let done = false;
  const job = collectParallel({
    items: [0, 1, 2], concurrency: 2,
    async visit(i, signal) {
      visits.push(i);
      if (i === 0) { await toFail.promise; throw diskError; }
      signal.addEventListener('abort', () => cleaning.resolve(signal.reason), { once: true });
      await finished.promise;
      throw new Error('later error must not replace the cause');
    },
  }).finally(() => { done = true; });
  toFail.resolve();
  assert.equal(await cleaning.promise, diskError);
  assert.equal(done, false);
  finished.resolve();
  await assert.rejects(job, cause => cause === diskError);
  assert.deepEqual(visits, [0, 1]);
});

test('a handled turn timeout lets a queued employee use the slot', async () => {
  const timers = clock(), entered = deferred(), outcomes = [];
  const job = collectParallel({
    items: ['slow', 'next'], concurrency: 1,
    async visit(item, signal) {
      if (item === 'slow') {
        try {
          await turn({ timers, signal, adapter() { entered.resolve(); return new Promise(() => {}); } });
        } catch (err) { outcomes.push(err.code); }
      } else {
        outcomes.push(await turn({ timers, signal }));
      }
    },
  });
  await entered.promise;
  timers.expire();
  await job;
  assert.deepEqual(outcomes, ['TIMEOUT', '제안']);
});

test('empty input starts no workers and invalid concurrency fails before a visit', async () => {
  const visit = () => assert.fail('unexpected visit');
  await collectParallel({ items: [], concurrency: 5, visit });
  for (const concurrency of [0, 1.5, NaN, -2]) {
    await assert.rejects(collectParallel({ items: ['x'], concurrency, visit }), RangeError);
  }
  await assert.rejects(collectParallel({ items: [1], concurrency: 1, signal: AbortSignal.abort(), visit }),
    { code: 'CANCELLED' });
});
test('adapter prompt ceilings and model changes expose only fixed error codes', async () => {
  for (const code of ['PROMPT_LIMIT', 'LOCAL_MODEL_CHANGED']) {
    const failure = Object.assign(new Error('private prompt text'), {code});
    await assert.rejects(turn({adapter: () => Promise.reject(failure)}), {code, message: code});
  }
});
