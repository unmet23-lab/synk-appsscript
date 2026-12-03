'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { appendFileSync } = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);

const modulePath = require.resolve('../src/office-context-handoff.cjs');
const {
  usageRatio, createHandoffPacket, validateHandoffPacket, createHandoffMachine, transitionHandoffState,
} = require(modulePath);

const employee = { sessionId: 'employee-1', provider: 'claude', launchedBy: 'solio' };
const sample = (input, cacheRead = 0, output = 0, contextWindow = 100) =>
  ({ input, cacheRead, output, contextWindow });

function packetInput() {
  return {
    goal: '다음 직원이 월별 집계를 마친다.',
    decisions: ['날짜는 서울 시간으로 집계한다.'],
    changedFiles: ['src/report.cjs', { path: 'tests/report.test.cjs', description: '월말 경계 시험 추가' }],
    remainingTasks: ['윤년의 2월을 확인한다.'],
    firstCheckCommand: 'node --test tests/report.test.cjs',
    cautions: ['원본 거래 자료를 수정하지 않는다.'],
    logs: ['입력 형식 확인', '집계 시험 실행'],
  };
}

async function setup(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'solio-handoff-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const spawns = [];
  const make = (overrides = {}) => createHandoffMachine({
    directory,
    spawnNext: async (request) => {
      spawns.push(request);
      return { sessionId: request.sessionId };
    },
    ...options,
    ...overrides,
  });
  const machine = make();
  await machine.register(employee);
  return { directory, make, machine, spawns };
}

function deferred() {
  return Promise.withResolvers();
}

// Install the clock before observing usage so real disk latency cannot expire
// a preparation step. Advance it only once the intended operation is pending.
function timeoutClock(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return { timeoutMs: 120, now: () => 1000 };
}

const realTimers = { start: setTimeout, stop: clearTimeout };
async function expireAfterEntry(t, entered, run) {
  const pending = run();
  let timeout;
  const stuck = new Promise((_, reject) => {
    timeout = realTimers.start(() => reject(new Error('Handoff did not reach the expected operation')), 30_000);
  });
  try {
    await Promise.race([entered.promise, stuck, pending.then(() => {
      throw new Error('Handoff returned before the expected operation');
    })]);
    t.mock.timers.tick(120);
    return await Promise.race([pending, stuck]);
  } finally { realTimers.stop(timeout); }
}

for (const [name, usage, expected] of [
  ['unused window', sample(0), 0], ['input only', sample(79), 0.79],
  ['cache only', sample(0, 80), 0.8], ['output only', sample(0, 0, 95), 0.95],
  ['all token counters and a different window', sample(400, 200, 100, 1000), 0.7],
  ['full window', sample(50, 30, 20), 1], ['reported overrun', sample(97, 5, 3), 1.05],
  ['absent optional counters', { input: 30, contextWindow: 100 }, 0.3],
]) {
  test('usage ratio includes ' + name, () => assert.equal(usageRatio(usage), expected));
}

for (const [name, usage] of [
  ['negative input', sample(-1)], ['noninteger cache', sample(0, 0.3)],
  ['NaN output', sample(0, 0, NaN)], ['zero context window', sample(0, 0, 0, 0)],
  ['infinite context window', sample(0, 0, 0, Infinity)], ['string input', sample('80')],
]) {
  test('usage ratio rejects ' + name, () => assert.throws(() => usageRatio(usage)));
}

test('packet v1 preserves the fixed sections and file path descriptions', () => {
  const input = packetInput();
  const packet = createHandoffPacket(input);
  assert.equal(packet.version, 1);
  for (const [key, value] of Object.entries(input)) assert.deepEqual(packet[key], value);
  assert.equal(validateHandoffPacket(JSON.parse(JSON.stringify(packet))), true);
});

test('a packet can have no modified files, decisions, warnings or logs', () => {
  const input = { ...packetInput(), decisions: [], changedFiles: [], cautions: [] };
  delete input.logs;
  const packet = createHandoffPacket(input);
  assert.deepEqual(packet.logs, []);
  assert.equal(validateHandoffPacket(packet), true);
});

for (const [name, patch] of [
  ['blank goal', { goal: ' \n ' }], ['blank command', { firstCheckCommand: '\t' }],
  ['decisions of incorrect type', { decisions: '하나' }],
  ['nontext remaining work', { remainingTasks: [null] }],
  ['file with no path', { changedFiles: [{ description: '경로 없음' }] }],
  ['nontext caution', { cautions: [23] }],
]) {
  test('packet creator and validator reject ' + name, () => {
    const input = { ...packetInput(), ...patch };
    assert.throws(() => createHandoffPacket(input));
    assert.equal(validateHandoffPacket({ ...input, version: 1 }), false);
  });
}

test('empty handoff and unknown schema version are rejected', () => {
  for (const empty of [null, {}, '', '   ']) {
    assert.throws(() => createHandoffPacket(empty));
    assert.equal(validateHandoffPacket(empty), false);
  }
  assert.equal(validateHandoffPacket({ ...createHandoffPacket(packetInput()), version: 2 }), false);
});

test('every essential section is required when verifying a packet from storage', () => {
  for (const field of ['goal', 'decisions', 'changedFiles', 'remainingTasks', 'firstCheckCommand', 'cautions']) {
    const packet = createHandoffPacket(packetInput());
    const incomplete = { ...packet };
    delete incomplete[field];
    assert.equal(validateHandoffPacket(incomplete), false, field);
  }
});

test('packet cap is measured in UTF-8 bytes and keeps essential sections', () => {
  const input = packetInput();
  input.logs = Array.from({ length: 400 }, (_, i) => i + '번째 작업 기록 📄 '.repeat(20));
  const packet = createHandoffPacket(input);
  assert.ok(Buffer.byteLength(JSON.stringify(packet)) <= 12 * 1024);
  assert.ok(packet.logs.length < input.logs.length);
  assert.deepEqual(packet.logs, input.logs.slice(input.logs.length - packet.logs.length));
  for (const key of Object.keys(input).filter((key) => key !== 'logs')) {
    assert.deepEqual(packet[key], input[key]);
  }
  assert.equal(input.logs.length, 400);
});

test('packet arrays use their JSON indices even with a custom iterator', () => {
  const input = packetInput();
  const hidden = [undefined, 'valid item'];
  hidden[Symbol.iterator] = function* () { yield 'valid item'; };
  for (const field of ['decisions', 'changedFiles', 'remainingTasks', 'cautions', 'logs']) {
    const invalid = { ...input, version: 1, [field]: hidden };
    assert.throws(() => createHandoffPacket(invalid), { code: 'INVALID_PACKET' });
    assert.equal(validateHandoffPacket(invalid), false);
  }

  const reordered = ['이전', '최신'];
  reordered[Symbol.iterator] = function* () { yield '최신'; yield '이전'; };
  assert.deepEqual(createHandoffPacket({ ...input, logs: reordered }).logs, ['이전', '최신']);

  const inherited = [, 'valid item'];
  Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: 'inherited item' }));
  assert.throws(() => createHandoffPacket({ ...input, logs: inherited }), { code: 'INVALID_PACKET' });
});

test('long logs retain a contiguous suffix at the exact escaped UTF-8 byte limit', () => {
  const base = createHandoffPacket({ ...packetInput(), logs: [] });
  const recent = ['줄\\끝"\n', '다음 ' + String.fromCharCode(0xd800), '마지막 📋'];
  const maxBytes = Buffer.byteLength(JSON.stringify({ ...base, logs: recent }));
  const oversized = '📄"\n'.repeat(65536);
  const logs = ['early', oversized, ...recent];
  const result = createHandoffPacket({ ...base, logs }, { maxBytes });
  assert.deepEqual(result.logs, recent);
  assert.ok(validateHandoffPacket(result, { maxBytes }));
  assert.deepEqual(createHandoffPacket({ ...base, logs }, { maxBytes: maxBytes - 1 }).logs, recent.slice(1));
  assert.equal(logs.length, 5);
  // The older ASCII log would fit in the slack left by the new suffix.
  // An oversized entry still ends the suffix, including when only its
  // escaped UTF-8 byte size makes it too large.
  const withSlack = maxBytes + 16;
  for (const gap of [oversized, '한'.repeat(10)]) {
    const interrupted = ['early', gap, ...recent];
    assert.deepEqual(createHandoffPacket({ ...base, logs: interrupted }, { maxBytes: withSlack }).logs, recent);
  }
});

test('long log histories validate discarded entries and retain only the newest eligible logs', () => {
  const base = createHandoffPacket({ ...packetInput(), logs: [] });
  const logs = Array.from({ length: 6002 }, (_, index) => String(index).padStart(4, '0'));
  const expected = logs.slice(-5);
  const baseBytes = Buffer.byteLength(JSON.stringify(base));
  const maxBytes = Buffer.byteLength(JSON.stringify({ ...base, logs: expected }));
  assert.deepEqual(createHandoffPacket({ ...base, logs }, { maxBytes }).logs, expected);
  assert.deepEqual(createHandoffPacket({ ...base, logs }, { maxBytes: baseBytes }).logs, []);
  for (const oldEntry of [null, '  ', undefined]) {
    const invalid = logs.slice();
    invalid[0] = oldEntry;
    assert.throws(() => createHandoffPacket({ ...base, logs: invalid }, { maxBytes }), { code: 'INVALID_PACKET' });
    assert.throws(() => createHandoffPacket({ ...base, logs: invalid }, { maxBytes: baseBytes }), { code: 'INVALID_PACKET' });
  }
});

test('custom packet limit is also enforced by the validator', () => {
  const input = packetInput();
  input.logs = Array(20).fill('긴 작업 기록 '.repeat(10));
  const untrimmed = createHandoffPacket(input);
  const trimmed = createHandoffPacket(input, { maxBytes: 1024 });
  assert.equal(validateHandoffPacket(untrimmed, { maxBytes: 1024 }), false);
  assert.equal(validateHandoffPacket(trimmed, { maxBytes: 1024 }), true);
  assert.ok(Buffer.byteLength(JSON.stringify(trimmed)) <= 1024);
});

test('oversized essential instructions fail closed after optional logs are exhausted', () => {
  assert.throws(() => createHandoffPacket({ ...packetInput(), cautions: ['주의'.repeat(8000)] }));
});

for (const [from, to] of [
  ['idle', 'threshold_reached'], ['threshold_reached', 'writing_handoff'],
  ['writing_handoff', 'handoff_verified'], ['handoff_verified', 'spawning_next'],
  ['spawning_next', 'completed'], ['writing_handoff', 'failed_fallback'],
]) {
  test('allowed transition ' + from + ' → ' + to, () => assert.equal(transitionHandoffState(from, to), to));
}

for (const [from, to] of [
  ['idle', 'completed'], ['threshold_reached', 'spawning_next'],
  ['writing_handoff', 'spawning_next'], ['handoff_verified', 'completed'], ['completed', 'writing_handoff'],
]) {
  test('forbidden transition ' + from + ' → ' + to, () => assert.throws(() => transitionHandoffState(from, to)));
}

for (const [tokens, state] of [[79, 'idle'], [80, 'threshold_reached'], [95, 'threshold_reached']]) {
  test('default threshold at ' + tokens + '% enters ' + state, async (t) => {
    const { machine, spawns } = await setup(t);
    await machine.observe(employee.sessionId, sample(tokens - 20, 15, 5));
    assert.equal((await machine.get(employee.sessionId)).state, state);
    assert.equal(spawns.length, 0);
  });
}

for (const threshold of [0.6, 0.9]) {
  test('configuration accepts threshold ' + threshold + ' inclusively', async (t) => {
    const { machine } = await setup(t, { threshold });
    const boundary = threshold * 100;
    assert.equal((await machine.observe(employee.sessionId, sample(boundary - 1))).state, 'idle');
    assert.equal((await machine.observe(employee.sessionId, sample(boundary))).state, 'threshold_reached');
  });
}

for (const threshold of [0.59, 0.91, NaN]) {
  test('configuration rejects threshold ' + threshold, async (t) => {
    const { make } = await setup(t);
    assert.throws(() => make({ threshold }));
  });
}

for (const [name, unsafe] of [
  ['other launcher', { launchedBy: 'external' }], ['unspecified launcher', { launchedBy: undefined }],
  ['unsupported provider', { provider: 'other' }], ['path as session ID', { sessionId: '../employee' }],
]) {
  test('registration rejects ' + name, async (t) => {
    const { machine, spawns } = await setup(t);
    await assert.rejects(async () => machine.register({ ...employee, sessionId: 'external', ...unsafe }));
    assert.equal(await machine.get('external'), null);
    assert.equal(spawns.length, 0);
  });
}

test('unregistered sessions cannot cross a threshold', async (t) => {
  const { machine } = await setup(t);
  await assert.rejects(async () => machine.observe('external', sample(95)));
  assert.equal(await machine.get('external'), null);
});

test('an unregistered source is reported separately from a provider error', async (t) => {
  const { machine } = await setup(t);
  await assert.rejects(() => machine.run('external', packetInput()), { code: 'UNKNOWN_SESSION' });
});

for (const stage of ['packet writer', 'launcher']) {
  test('provider UNKNOWN_SESSION from the ' + stage + ' persists fallback for the registered employee', async (t) => {
    function providerError() {
      throw Object.assign(new Error('employee absent on provider'), { code: 'UNKNOWN_SESSION' });
    }
    const { machine, make } = await setup(t, { spawnNext: providerError });
    await machine.observe(employee.sessionId, sample(90));
    const result = await machine.run(employee.sessionId, stage === 'packet writer' ? providerError : packetInput());
    const persisted = await make().get(employee.sessionId);
    assert.equal(result.state, 'failed_fallback');
    assert.equal(persisted.state, 'failed_fallback');
    assert.equal(persisted.ended, false);
    assert.equal(persisted.retryable, stage === 'packet writer');
  });
}

test('restart reads the latest revision from unsorted files and ignores unfinished filenames', async t => {
  const { machine, make } = await setup(t);
  await machine.observe(employee.sessionId, sample(80));
  const ended = await machine.end(employee.sessionId);
  const restarted = make({ io: {
    ...fs,
    async readdir(dir) {
      const sorted = (await fs.readdir(dir)).filter(name => name.startsWith('state-')).sort();
      assert.ok(sorted.length >= 3);
      return ['state-9999999999999999.tmp', sorted[0], sorted.at(-1),
        'state-9999999999999999.JSON', ...sorted.slice(1, -1)];
    },
  } });
  assert.equal(ended.reason, 'ENDED');
  assert.deepEqual(await restarted.get(employee.sessionId), ended);
  assert.equal(await restarted.get('another-employee'), null);
});

async function omitLegacyTriggerId(t) {
  const { directory, machine, make, spawns } = await setup(t);
  await machine.observe(employee.sessionId, sample(80));
  const [folder] = await fs.readdir(directory);
  const files = (await fs.readdir(path.join(directory, folder))).filter((name) => name.startsWith('state-')).sort();
  const latest = path.join(directory, folder, files.at(-1));
  const previousVersion = JSON.parse(await fs.readFile(latest, 'utf8'));
  assert.equal(previousVersion.sessions[0].state, 'threshold_reached');
  delete previousVersion.sessions[0].triggerId;
  await fs.writeFile(latest, JSON.stringify(previousVersion));
  return { make, spawns };
}

test('a v1 threshold stored without a trigger ID persists packet failure after restart', async (t) => {
  const { make, spawns } = await omitLegacyTriggerId(t);
  const reopened = make();
  const failed = await reopened.run(employee.sessionId, {});
  assert.equal(failed.state, 'failed_fallback');
  assert.notEqual(failed.persisted, false);
  const again = await make().run(employee.sessionId, packetInput());
  assert.equal(again.state, 'failed_fallback');
  assert.equal(again.ended, false);
  assert.equal(spawns.length, 0);
});

test('a valid packet resumes a v1 threshold stored before trigger IDs existed', async (t) => {
  const { make, spawns } = await omitLegacyTriggerId(t);
  const completed = await make().run(employee.sessionId, packetInput());
  assert.equal(completed.state, 'completed');
  assert.equal((await make().get(completed.nextSessionId)).parentSessionId, employee.sessionId);
  assert.equal(spawns.length, 1);
});

test('duplicate registration cannot reset an ended session or change its provider', async (t) => {
  const { machine, make } = await setup(t);
  await machine.end(employee.sessionId);
  const reopened = make();
  assert.equal((await reopened.register(employee)).ended, true);
  await assert.rejects(async () => reopened.register({ ...employee, provider: 'codex' }));
  assert.equal((await reopened.get(employee.sessionId)).provider, 'claude');
});

test('the next employee receives the verified packet, same provider and reserved session ID', async (t) => {
  const { machine, make, spawns } = await setup(t);
  await machine.observe(employee.sessionId, sample(80));
  const result = await machine.run(employee.sessionId, packetInput());
  assert.equal(result.state, 'completed');
  assert.equal(spawns.length, 1);
  const [request] = spawns;
  assert.equal(request.provider, 'claude');
  assert.equal(request.parentSessionId, employee.sessionId);
  assert.ok(request.operationId);
  assert.deepEqual(request.packet, createHandoffPacket(packetInput()));
  assert.equal(request.sessionId, result.nextSessionId);
  const child = await make().get(result.nextSessionId);
  assert.equal(child.state, 'idle');
  assert.equal(child.generation, 2);
  assert.equal(child.parentSessionId, employee.sessionId);
  assert.equal(child.rootSessionId, employee.sessionId);
});

test('Codex registration and continuation preserve the provider', async (t) => {
  const { machine, spawns } = await setup(t);
  const sessionId = 'codex-1';
  await machine.register({ ...employee, sessionId, provider: 'codex' });
  await machine.observe(sessionId, sample(95));
  assert.equal((await machine.run(sessionId, packetInput())).state, 'completed');
  assert.equal(spawns[0].provider, 'codex');
});

test('repeated threshold samples wait for one handoff and completed sessions stay complete', async (t) => {
  const { machine, spawns } = await setup(t);
  for (const tokens of [80, 79, 81, 95]) {
    assert.equal((await machine.observe(employee.sessionId, sample(tokens))).state, 'threshold_reached');
  }
  await machine.run(employee.sessionId, packetInput());
  await machine.observe(employee.sessionId, sample(100));
  assert.equal((await machine.get(employee.sessionId)).state, 'completed');
  assert.equal(spawns.length, 1);
});

test('an employee explicitly ended before the threshold stays ended', async (t) => {
  const { machine, spawns } = await setup(t);
  await machine.end(employee.sessionId);
  const result = await machine.observe(employee.sessionId, sample(95));
  assert.equal(result.ended, true);
  assert.notEqual(result.state, 'threshold_reached');
  assert.equal(spawns.length, 0);
});

for (const [name, produce] of [
  ['empty text', () => ''], ['empty object', () => ({})],
  ['writer error', () => { throw new Error('unavailable'); }],
  ['required goal was lost', () => ({ ...packetInput(), goal: '' })],
]) {
  test('the existing session survives ' + name, async (t) => {
    const { machine, spawns, make } = await setup(t);
    await machine.observe(employee.sessionId, sample(95));
    const result = await machine.run(employee.sessionId, produce);
    assert.equal(result.state, 'failed_fallback');
    assert.equal(spawns.length, 0);
    const restored = await make().get(employee.sessionId);
    assert.equal(restored.ended, false);
    assert.equal(restored.state, 'failed_fallback');
  });
}

test('failed writer rearms only below the lower boundary and after cooldown', async (t) => {
  let now = 1_000;
  const { machine } = await setup(t, { cooldownMs: 100, hysteresis: 0.05, now: () => now });
  const id = employee.sessionId;
  await machine.observe(id, sample(80));
  await machine.run(id, {});
  now += 99;
  assert.equal((await machine.observe(id, sample(60))).state, 'failed_fallback');
  now += 1;
  assert.equal((await machine.observe(id, sample(76))).state, 'failed_fallback');
  assert.equal((await machine.observe(id, sample(75))).state, 'idle');
  assert.equal((await machine.observe(id, sample(80))).state, 'threshold_reached');
  assert.equal((await machine.run(id, packetInput())).state, 'completed');
});

test('a timed out writer cannot continue late or end the source employee', async (t) => {
  const { machine, spawns } = await setup(t, timeoutClock(t));
  const gate = deferred();
  const entered = deferred();
  let signal;
  await machine.observe(employee.sessionId, sample(95));
  const result = await expireAfterEntry(t, entered, () => machine.run(employee.sessionId, (context) => {
    signal = context.signal;
    entered.resolve();
    return gate.promise;
  }));
  assert.equal(result.state, 'failed_fallback');
  assert.equal(signal.aborted, true);
  assert.equal(result.ended, false);
  gate.resolve(packetInput());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spawns.length, 0);
});

test('ambiguous spawn timeout latches the source and ignores a late acknowledgement', async (t) => {
  let calls = 0;
  const gate = deferred();
  const entered = deferred();
  let reserved;
  const { machine, make } = await setup(t, {
    ...timeoutClock(t), cooldownMs: 0,
    spawnNext(request) {
      calls++;
      reserved = request.sessionId;
      entered.resolve();
      return gate.promise;
    },
  });
  const id = employee.sessionId;
  await machine.observe(id, sample(95));
  const result = await expireAfterEntry(t, entered, () => machine.run(id, packetInput()));
  assert.equal(result.state, 'failed_fallback');
  assert.equal(result.ended, false);
  gate.resolve({ sessionId: reserved });
  await new Promise((resolve) => setImmediate(resolve));
  const reopened = make();
  await reopened.observe(id, sample(1));
  assert.equal((await reopened.observe(id, sample(99))).state, 'failed_fallback');
  assert.equal(await reopened.get(reserved), null);
  assert.equal(calls, 1);
});

test('an acknowledgement pointing back to the parent cannot create a lineage cycle', async (t) => {
  const { machine } = await setup(t, { spawnNext: () => ({ sessionId: employee.sessionId }) });
  await machine.observe(employee.sessionId, sample(80));
  const result = await machine.run(employee.sessionId, packetInput());
  assert.equal(result.state, 'failed_fallback');
  assert.equal(result.ended, false);
  assert.equal((await machine.get(employee.sessionId)).generation, 1);
});

for (const [name, options, limit] of [['configured limit', { maxGenerations: 3 }, 3], ['default limit', {}, 10]]) {
  test(name + ' prevents another child even after reopening', async (t) => {
    const { make, spawns } = await setup(t, { ...options, cooldownMs: 0 });
    let id = employee.sessionId;
    const seen = new Set();
    for (let generation = 1; generation <= limit; generation++) {
      const restarted = make();
      const current = await restarted.get(id);
      assert.ok(!seen.has(id));
      seen.add(id);
      assert.equal(current.generation, generation);
      assert.equal(current.rootSessionId, employee.sessionId);
      const observed = await restarted.observe(id, sample(95));
      if (generation === limit) {
        assert.equal(observed.state, 'failed_fallback');
        assert.equal(observed.reason, 'GENERATION_LIMIT');
        assert.equal(observed.ended, false);
      } else {
        assert.equal(observed.state, 'threshold_reached');
        const previous = id;
        const completed = await restarted.run(id, packetInput());
        assert.equal(completed.state, 'completed');
        id = completed.nextSessionId;
        assert.equal((await restarted.get(id)).parentSessionId, previous);
      }
    }
    assert.equal(spawns.length, limit - 1);
  });
}

test('packet publication failure is recoverable on disk without contacting the launcher', async (t) => {
  let failures = 0;
  const io = {
    ...fs,
    async link(from, to) {
      if (/^packet-.*\.json$/.test(path.basename(to))) {
        failures++;
        throw Object.assign(new Error('disk is full'), { code: 'ENOSPC' });
      }
      return fs.link(from, to);
    },
  };
  const { machine, make, spawns } = await setup(t, { io });
  await machine.observe(employee.sessionId, sample(95));
  const result = await machine.run(employee.sessionId, packetInput());
  assert.ok(failures > 0);
  assert.equal(result.state, 'failed_fallback');
  const restored = await make({ io: fs }).get(employee.sessionId);
  assert.equal(restored.state, 'failed_fallback');
  assert.equal(restored.ended, false);
  assert.equal(spawns.length, 0);
});

test('an altered persisted packet cannot reach a new session even if the altered data is valid v1', async (t) => {
  let corrupted = false;
  const io = {
    ...fs,
    async link(from, to) {
      await fs.link(from, to);
      if (/^packet-.*\.json$/.test(path.basename(to))) {
        const replacement = createHandoffPacket({ ...packetInput(), goal: '다른 일감' });
        await fs.writeFile(to, JSON.stringify(replacement));
        corrupted = true;
      }
    },
  };
  const { machine, spawns } = await setup(t, { io });
  await machine.observe(employee.sessionId, sample(95));
  const result = await machine.run(employee.sessionId, packetInput());
  assert.ok(corrupted);
  assert.equal(result.state, 'failed_fallback');
  assert.equal(result.ended, false);
  assert.equal(spawns.length, 0);
});

test('two independent writers can finish different employees without losing a chain', async (t) => {
  const { machine, make, spawns } = await setup(t);
  const otherId = 'employee-2';
  const otherMachine = make();
  await otherMachine.register({ ...employee, sessionId: otherId });
  await Promise.all([machine.observe(employee.sessionId, sample(90)), otherMachine.observe(otherId, sample(90))]);
  const [a, b] = await Promise.all([machine.run(employee.sessionId, packetInput()), otherMachine.run(otherId, packetInput())]);
  assert.equal(a.state, 'completed');
  assert.equal(b.state, 'completed');
  assert.notEqual(a.nextSessionId, b.nextSessionId);
  const reopened = make();
  assert.equal((await reopened.get(a.nextSessionId)).rootSessionId, employee.sessionId);
  assert.equal((await reopened.get(b.nextSessionId)).rootSessionId, otherId);
  assert.equal(spawns.length, 2);
});

test('racing owners of the same threshold have only one writer and one spawn', async (t) => {
  const { make, machine, spawns } = await setup(t);
  const machines = [machine, make(), make(), make()];
  await Promise.allSettled(machines.map((worker) => worker.observe(employee.sessionId, sample(95))));
  let written = 0;
  const results = await Promise.allSettled(machines.map((worker) => worker.run(employee.sessionId, () => {
    written++;
    return packetInput();
  })));
  assert.ok(results.some((result) => result.status === 'fulfilled' && result.value.state === 'completed'));
  assert.equal(written, 1);
  assert.equal(spawns.length, 1);
  const restored = await make().get(employee.sessionId);
  assert.equal(restored.nextSessionId, spawns[0].sessionId);
});

// Execute a fresh Node process so process-level ownership and restart checks exercise
// the durable store. All data is passed as an argument, never as a shell command.
async function runInSeparateProcess(directory, body, payload = packetInput()) {
  const source = [
    "const { createHandoffMachine } = require(process.argv[1]);",
    "const directory = process.argv[2];",
    "const packet = JSON.parse(process.argv[3]);",
    "(async () => {", body, "})().catch(e => { console.error(e); process.exitCode = 2; });",
  ].join('\n');
  return execFile(process.execPath, ['-e', source, modulePath, directory, JSON.stringify(payload)], {
    timeout: 12_000, windowsHide: true,
  });
}

test('a second live process cannot recover or replay an actively spawning employee', async (t) => {
  const entered = deferred();
  const release = deferred();
  const { machine, directory } = await setup(t, {
    async spawnNext({ sessionId }) {
      entered.resolve();
      await release.promise;
      return { sessionId };
    },
  });
  await machine.observe(employee.sessionId, sample(85));
  const completion = machine.run(employee.sessionId, packetInput());
  let concurrent;
  try {
    await entered.promise;
    concurrent = await runInSeparateProcess(directory, [
      'let calls = 0;',
      'const machine = createHandoffMachine({ directory, spawnNext: () => { calls++; } });',
      "await Promise.allSettled([machine.recover('employee-1'), machine.run('employee-1', packet)]);",
      "const durable = await machine.get('employee-1');",
      'console.log(JSON.stringify({ calls, state: durable.state }));',
    ].join('\n'));
  } finally {
    release.resolve();
  }
  assert.equal((await completion).state, 'completed');
  assert.deepEqual(JSON.parse(concurrent.stdout), { calls: 0, state: 'spawning_next' });
});

for (const crashDuring of ['writing_handoff', 'spawning_next']) {
  test('a process exit during ' + crashDuring + ' recovers without launching a duplicate', async (t) => {
    const { directory, machine, make, spawns } = await setup(t);
    await machine.observe(employee.sessionId, sample(95));
    const body = [
      'const machine = createHandoffMachine({ directory, spawnNext: () => process.exit(27) });',
      crashDuring === 'writing_handoff'
        ? "await machine.run('employee-1', () => process.exit(27));"
        : "await machine.run('employee-1', packet);",
    ].join('\n');
    await assert.rejects(runInSeparateProcess(directory, body), (error) => error.code === 27);
    const restarted = make();
    assert.equal((await restarted.get(employee.sessionId)).state, crashDuring);
    const recovered = await restarted.recover(employee.sessionId);
    assert.equal(recovered.state, 'failed_fallback');
    assert.equal(recovered.ended, false);
    assert.equal((await make().recover(employee.sessionId)).state, 'failed_fallback');
    assert.equal(spawns.length, 0);
  });
}

test('a fresh process resumes a threshold which has not started writing yet', async (t) => {
  const { machine, directory } = await setup(t);
  await machine.observe(employee.sessionId, sample(82));
  const completed = await runInSeparateProcess(directory, [
    'const machine = createHandoffMachine({ directory, spawnNext: (r) => ({ sessionId: r.sessionId }) });',
    "console.log(JSON.stringify(await machine.run('employee-1', packet)));",
  ].join('\n'));
  const result = JSON.parse(completed.stdout);
  assert.equal(result.state, 'completed');
  assert.equal((await machine.get(result.nextSessionId)).parentSessionId, employee.sessionId);
});

test('an unreadable latest ledger fails closed instead of replaying an older threshold', async (t) => {
  const { machine, make, directory, spawns } = await setup(t);
  await machine.observe(employee.sessionId, sample(95));
  await machine.run(employee.sessionId, packetInput());
  const [folder] = await fs.readdir(directory);
  const ledgerNames = (await fs.readdir(path.join(directory, folder))).filter((name) => name.startsWith('state-')).sort();
  const latest = path.join(directory, folder, ledgerNames.at(-1));
  await fs.writeFile(latest, '{');
  const second = make();
  const result = await second.run(employee.sessionId, packetInput());
  assert.equal(result.state, 'failed_fallback');
  assert.equal(result.persisted, false);
  await assert.rejects(() => second.recover(employee.sessionId));
  assert.equal(await fs.readFile(latest, 'utf8'), '{');
  assert.equal(spawns.length, 1);
});

test('the new employee ignores a high sample during cooldown and may trigger on a fresh sample afterward', async (t) => {
  let now = 3_000;
  const { machine, make } = await setup(t, { now: () => now, cooldownMs: 100 });
  await machine.observe(employee.sessionId, sample(80));
  const { nextSessionId } = await machine.run(employee.sessionId, packetInput());
  const restarted = make();
  now += 99;
  assert.equal((await restarted.observe(nextSessionId, sample(95))).state, 'idle');
  now++;
  assert.equal((await restarted.observe(nextSessionId, sample(95))).state, 'threshold_reached');
});

// The launcher owns its acknowledgement even if the controller loses its disk
// immediately after receiving it. Recovery must look up this original receipt.
async function loseFinalCommit(t) {
  let unavailable = false;
  const receipts = [];
  const io = {
    ...fs,
    async link(from, to) {
      if (unavailable) throw Object.assign(new Error('unavailable'), { code: 'ENOSPC' });
      await fs.link(from, to);
    },
  };
  const { machine, make, directory } = await setup(t, {
    io, cooldownMs: 0,
    spawnNext({ sessionId, operationId, packetHash }) {
      receipts.push({ received: true, sessionId, operationId, packetHash });
      unavailable = true;
      return { sessionId };
    },
  });
  const id = employee.sessionId;
  await machine.observe(id, sample(85));
  const result = await machine.run(id, packetInput());
  assert.equal(result.ended, false);
  assert.equal(result.state, 'failed_fallback');
  assert.equal(result.persisted, false);
  unavailable = false;
  return { make, receipts, directory, id };
}

test('losing disk writes after spawn acknowledgement reserves the child and never sends the request again', async (t) => {
  const { make, receipts, id } = await loseFinalCommit(t);
  const reopened = make();
  assert.equal((await reopened.get(id)).state, 'spawning_next');
  assert.equal((await reopened.recover(id)).state, 'failed_fallback');
  await reopened.observe(id, sample(1));
  await reopened.observe(id, sample(95));
  assert.equal((await reopened.run(id, packetInput())).state, 'failed_fallback');
  assert.equal(receipts.length, 1);
});

test('a trusted receipt for the reserved child restores the chain after the final ledger commit was lost', async (t) => {
  const { make, receipts, id } = await loseFinalCommit(t);
  const [receipt] = receipts;
  assert.match(receipt.packetHash, /^[a-f0-9]{64}$/);
  const reopened = make();
  const result = await reopened.reconcile(id, async (query) => {
    for (const key of ['operationId', 'sessionId', 'packetHash']) assert.equal(query[key], receipt[key]);
    assert.equal(query.parentSessionId, id);
    assert.equal(query.provider, 'claude');
    return receipt;
  });
  assert.equal(result.state, 'completed');
  assert.equal(result.nextSessionId, receipt.sessionId);
  const child = await make().get(receipt.sessionId);
  assert.equal(child.state, 'idle');
  assert.equal(child.parentSessionId, id);
  assert.equal(child.generation, 2);
  assert.equal(receipts.length, 1);
});

for (const [name, changeReceipt] of [
  ['another operation', (r) => ({ ...r, operationId: 'other' })],
  ['another employee', (r) => ({ ...r, sessionId: 'other' })],
  ['another packet', (r) => ({ ...r, packetHash: 'f'.repeat(64) })],
  ['an unconfirmed receipt', (r) => ({ ...r, received: false })],
  ['no receipt', () => null],
]) {
  test('receipt recovery stays closed for ' + name, async (t) => {
    const { make, receipts, id } = await loseFinalCommit(t);
    const reopened = make();
    const result = await reopened.reconcile(id, () => changeReceipt(receipts[0]));
    assert.equal(result.state, 'failed_fallback');
    assert.equal(result.ended, false);
    assert.equal(await reopened.get(receipts[0].sessionId), null);
    assert.equal(receipts.length, 1);
  });
}

test('two processes concurrently reconciling the same receipt commit exactly one child', async (t) => {
  const { make, receipts, directory, id } = await loseFinalCommit(t);
  const [receipt] = receipts;
  let right;
  const left = await make().reconcile(id, async () => {
    const other = await runInSeparateProcess(directory, [
      'let launches = 0;',
      'const machine = createHandoffMachine({ directory, spawnNext: () => { launches++; } });',
      "const result = await machine.reconcile('employee-1', () => packet.receipt);",
      'console.log(JSON.stringify({ launches, result }));',
    ].join('\n'), { receipt });
    const observed = JSON.parse(other.stdout);
    assert.equal(observed.launches, 0);
    right = observed.result;
    return receipt;
  });
  for (const returned of [left, right]) {
    assert.equal(returned.state, 'completed');
    assert.equal(returned.nextSessionId, receipt.sessionId);
  }
  assert.equal((await make().get(receipt.sessionId)).generation, 2);
  let repeatedLookups = 0;
  const repeated = await make().reconcile(id, () => { repeatedLookups++; return receipt; });
  assert.equal(repeated.state, 'completed');
  assert.equal(repeatedLookups, 0);
  assert.equal(receipts.length, 1);
});

test('a failed packet writer cannot be reconciled to a child by supplying a receipt', async (t) => {
  const { machine, spawns } = await setup(t);
  await machine.handleUsage(employee.sessionId, sample(81), {});
  let lookups = 0;
  const row = await machine.reconcile(employee.sessionId, () => { lookups++; return { received: true }; });
  assert.equal(row.state, 'failed_fallback');
  assert.equal(lookups, 0);
  assert.equal(spawns.length, 0);
});

test('ending the source during receipt lookup prevents late reattachment', async (t) => {
  const { make, receipts, id } = await loseFinalCommit(t);
  const reopened = make();
  const result = await reopened.reconcile(id, async () => {
    await make().end(id);
    return receipts[0];
  });
  assert.equal(result.ended, true);
  assert.equal(result.state, 'failed_fallback');
  assert.equal(await reopened.get(receipts[0].sessionId), null);
  assert.equal(receipts.length, 1);
});

test('the launcher observes a committed end from another process before dispatch', async (t) => {
  const { directory, make, spawns } = await setup(t);
  let ended;
  const io = {
    ...fs,
    async link(from, to) {
      await fs.link(from, to);
      if (!path.basename(to).startsWith('state-')) return;
      const revision = JSON.parse(await fs.readFile(to, 'utf8'));
      if (revision.sessions[0].state === 'spawning_next') {
        const response = await runInSeparateProcess(directory, [
          'const machine = createHandoffMachine({ directory });',
          "console.log(JSON.stringify(await machine.end('employee-1')));",
        ].join('\n'));
        ended = JSON.parse(response.stdout);
      }
    },
  };
  const launcher = make({ io });
  await launcher.observe(employee.sessionId, sample(92));
  const result = await launcher.run(employee.sessionId, packetInput());
  assert.equal(ended.ended, true);
  assert.equal(result.ended, true);
  assert.equal(result.state, 'failed_fallback');
  assert.equal(spawns.length, 0);
});

test('a final read that already selected spawning_next is serialized with end in another process', async (t) => {
  const { directory, make } = await setup(t);
  const events = path.join(directory, 'launch-order.txt');
  const ready = path.join(directory, 'request-ended-session');
  let endProcess;
  const io = {
    ...fs,
    async readFile(filename, options) {
      const selected = await fs.readFile(filename, options);
      if (endProcess || !path.basename(filename).startsWith('state-')) return selected;
      const row = JSON.parse(selected).sessions[0];
      if (row.state !== 'spawning_next') return selected;
      // The reader has chosen a revision and has its bytes. Returning these bytes
      // after a concurrent end exposes a stale authorization unless dispatch is fenced.
      endProcess = runInSeparateProcess(directory, [
        "const fs = require('node:fs');",
        "const machine = createHandoffMachine({ directory });",
        "fs.writeFileSync(packet.ready, 'ready');",
        "const ended = await machine.end('employee-1');",
        "if (!ended.ended) throw new Error('end was not committed');",
        "fs.appendFileSync(packet.events, 'end\\n');",
      ].join('\n'), { events, ready });
      const deadline = Date.now() + 5000;
      while (!(await fs.stat(ready).catch(() => null))) {
        assert.ok(Date.now() < deadline, 'second process did not begin end()');
        await delay(10);
      }
      // A serialized end may wait for this read. Release it even on that path.
      await Promise.race([endProcess, delay(400)]);
      return selected;
    },
  };
  const launcher = make({
    io,
    spawnNext({ sessionId }) {
      appendFileSync(events, 'dispatch\n');
      return { sessionId };
    },
  });
  await launcher.handleUsage(employee.sessionId, sample(85), packetInput());
  assert.ok(endProcess);
  await endProcess;
  const order = (await fs.readFile(events, 'utf8')).trim().split('\n');
  assert.ok(['end', 'dispatch,end'].includes(order.join(',')), 'unexpected order: ' + order.join(','));
  assert.equal((await launcher.get(employee.sessionId)).ended, true);
});

test('the launcher can call end from inside its own adapter without deadlocking', { timeout: 10000 }, async (t) => {
  const { machine, make } = await setup(t);
  const finishedEnd = deferred();
  let reservedChild;
  let calls = 0;
  const launcher = make({
    timeoutMs: 5000,
    async spawnNext({ sessionId }) {
      calls++;
      reservedChild = sessionId;
      const ended = await machine.end(employee.sessionId);
      finishedEnd.resolve(ended);
      return { sessionId };
    },
  });
  const [result, ended] = await Promise.all([
    launcher.handleUsage(employee.sessionId, sample(81), packetInput()), finishedEnd.promise,
  ]);
  assert.equal(ended.ended, true);
  assert.equal(result.ended, true);
  assert.equal(result.reason, 'ENDED');
  assert.equal(calls, 1);
  assert.equal(await machine.get(reservedChild), null);
});

test('a final intent read error before adapter entry permits a fresh handoff after cooldown', async (t) => {
  let failedRead = false;
  const io = {
    ...fs,
    async readFile(filename, options) {
      const data = await fs.readFile(filename, options);
      if (!failedRead && path.basename(filename).startsWith('state-') &&
          JSON.parse(data).sessions[0].state === 'spawning_next') {
        failedRead = true;
        throw Object.assign(new Error('intent temporarily unreadable'), { code: 'EIO' });
      }
      return data;
    },
  };
  // This case exercises a read failure independently of a slow disk deadline.
  const { machine, make, spawns } = await setup(t, { io, cooldownMs: 0, ...timeoutClock(t) });
  const failed = await machine.handleUsage(employee.sessionId, sample(85), packetInput());
  assert.equal(failedRead, true);
  assert.equal(failed.state, 'failed_fallback');
  assert.equal(failed.retryable, true);
  assert.equal(failed.nextSessionId, null);
  assert.equal(spawns.length, 0);
  const reopened = make({ io: fs });
  assert.equal((await reopened.observe(employee.sessionId, sample(60))).state, 'idle');
  assert.equal((await reopened.handleUsage(employee.sessionId, sample(95), packetInput())).state, 'completed');
  assert.equal(spawns.length, 1);
});

test('the usage event automatically starts exactly one handoff when it reaches 80%', async (t) => {
  const { machine, spawns } = await setup(t);
  let writes = 0;
  const supplyPacket = () => { writes++; return packetInput(); };
  assert.equal((await machine.handleUsage(employee.sessionId, sample(79), supplyPacket)).state, 'idle');
  assert.equal(writes, 0);
  const events = [80, 81, 95].map((tokens) => machine.handleUsage(employee.sessionId, sample(tokens), supplyPacket));
  await Promise.all(events);
  assert.equal((await machine.get(employee.sessionId)).state, 'completed');
  assert.equal(writes, 1);
  assert.equal(spawns.length, 1);
});

for (const operation of ['link', 'readFile']) {
  test('timeout bounds a stalled packet ' + operation + ' without launching after recovery', async (t) => {
    const gate = deferred();
    const finished = deferred();
    const entered = deferred();
    const io = {
      ...fs,
      async [operation](...args) {
        const file = operation === 'link' ? args[1] : args[0];
        if (!/^packet-.*\.json$/.test(path.basename(file))) return fs[operation](...args);
        entered.resolve();
        await gate.promise;
        try { return await fs[operation](...args); }
        finally { finished.resolve(); }
      },
    };
    const { machine, spawns } = await setup(t, { io, ...timeoutClock(t) });
    await machine.observe(employee.sessionId, sample(85));
    try {
      const result = await expireAfterEntry(t, entered, () => machine.run(employee.sessionId, packetInput()));
      assert.equal(result.state, 'failed_fallback');
      assert.equal(result.ended, false);
    } finally {
      gate.resolve();
    }
    await finished.promise;
    assert.equal((await machine.get(employee.sessionId)).state, 'failed_fallback');
    assert.equal(spawns.length, 0);
  });
}
