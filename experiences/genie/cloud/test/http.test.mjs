import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGenieHandler} from '../http.mjs';
import {createGuestTickets} from '../guest-ticket.mjs';
import {createGenerationService} from '../generation.mjs';

test('guest initialization rejects missing keys and bounds anonymous database work', async () => {
  await assert.rejects(createGuestTickets('short', assert.fail).issue(), {status: 503});
  const databaseReads = [];
  const tickets = createGuestTickets('a'.repeat(32), async () => { databaseReads.push(performance.now()); return 1800000000000000; });
  const issued = await Promise.all(Array.from({length: 121}, () => tickets.issue()));
  assert.equal(databaseReads.length, 1);
  assert.equal(new Set(issued.map(item => item.guest_id)).size, 121);
  await tickets.issue();
  assert.equal(databaseReads.length, 2);
  assert.ok(databaseReads[1] - databaseReads[0] >= 490, 'sequential guests share the per-worker SQL rate bound');
});

test('a stalled guest clock is cancelled and the next visitor can start a new read', async t => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, 'timeout', ms => { assert.equal(ms, 2000); return timeout(10); });
  let firstSignal;
  const tickets = createGuestTickets('b'.repeat(32), async signal => {
    if (firstSignal) return 1800000000000001;
    firstSignal = signal;
    return new Promise(() => {});
  });
  const guard = setTimeout(() => {}, 2000);
  try {
    await assert.rejects(tickets.issue(), {status:503, code:'GUEST_CLOCK_UNAVAILABLE'});
    assert.equal(firstSignal.aborted, true);
    assert.ok((await tickets.issue()).guest_ticket);
  } finally { clearTimeout(guard); }
});

test('a failed or unfinished log sink still returns a safe HTTP error', {timeout:2000}, async () => {
  for (const log of [() => { throw Error('sink offline'); }, async () => { throw Error('sink offline'); }, () => new Promise(() => {})]) {
    const handle = createGenieHandler({verify:async () => ({}), generate:async () => {throw Error('fixture');}, log});
    const response = await handle(new Request('http://localhost/synk-genie/refine',
      {method:'POST',headers:{'Content-Type':'application/json'},body:'{"text":"fixture"}'}));
    assert.deepEqual([response.status,await response.json()], [500,{error:'INTERNAL_ERROR'}]);
  }
  await new Promise(resolve => setImmediate(resolve)); // Let Node detect any unhandled sink rejection.
});

test('a generated request starts a 25-second deadline before auth or model work', async t => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, 'timeout', milliseconds => { assert.equal(milliseconds, 25000); return timeout(8); });
  const handle = createGenieHandler({verify: () => new Promise(() => {}), generate: assert.fail});
  const guard = setTimeout(() => {}, 500);
  try {
    const response = await handle(new Request('https://host.invalid/synk-genie/refine', {method:'POST', body:'{}'}));
    assert.equal(response.status, 504);
  } finally { clearTimeout(guard); }
});

test('disconnect while the quota row is locked rolls back the uncommitted reservation', async () => {
  const pending = Promise.withResolvers(), release = Promise.withResolvers(), transactionDone = Promise.withResolvers();
  const cancel = new AbortController();
  let committed = 0;
  const generate = createGenerationService({env:{GENIE_ANTHROPIC_API_KEY:'test'}, fetchImpl:assert.fail, log:()=>{}});
  const handle = createGenieHandler({verify:async () => ({}), generate, withAccount:async (_, run) => {
    let staged = 0;
    try {
      const snapshot = await run({owner:'fixture', store:{read:async () => ({events:[]})}, reserveQuota:async n => {
        pending.resolve();
        await release.promise;
        staged = n;
      }});
      committed += staged;
      return snapshot;
    } finally { transactionDone.resolve(); }
  }});
  const result = handle(new Request('https://host.invalid/synk-genie/before-after', {method:'POST',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({taskPrompt:'합성 질문'}), signal:cancel.signal}));
  await pending.promise;
  cancel.abort();
  assert.equal((await result).status, 499);
  release.resolve();
  await transactionDone.promise;
  assert.equal(committed, 0);
});

test('client termination or deadline during auth/body cannot start a model or strand an input stream', async () => {
  for (const delayAuth of [true, false]) {
    for (const reason of ['AbortError','TimeoutError']) {
      const ctrl = new AbortController();
      let cancelled = false;
      const verification = Promise.withResolvers();
      const stream = new ReadableStream({cancel() { cancelled = true; }});
      let verificationSignal;
      const handle = createGenieHandler({verify: async req => {
        verificationSignal = req.signal;
        return delayAuth ? verification.promise : {};
      }, generate: assert.fail});
      const pending = handle(new Request('http://localhost/synk-genie/refine', {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: stream, duplex: 'half', signal: ctrl.signal}));
      await new Promise(resolve => setTimeout(resolve, 10));
      ctrl.abort(new DOMException('fixture', reason));
      const response = await pending;
      assert.equal(response.status, reason === 'TimeoutError' ? 504 : 499);
      assert.equal(cancelled, true);
      assert.equal(verificationSignal.aborted, true);
      verification.resolve({});
    }
  }
});
