'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createIdeaThinking} = require('../src/idea-thinking-engine.cjs');
const {POLICY_DEFAULTS, ANSWER_MIN_BYTES, makeSpec} = require('../src/idea-thinking-policy.cjs');

const employees = ['iris', 'moss', 'ruby'].map((name, i) => ({
  id: 'employee-' + i, name, model: 'model-' + i,
}));
const topic = '고객이 처음 써 보는 날 무엇을 도울까?';
const account = {memberId: 'member-alpha', generation: 1};
const reply = value => ({value, usage: {inputTokens: 3, outputTokens: 5, costMicros: 1}});
const staffCost = POLICY_DEFAULTS.employeeCostMicros;
const leaderCost = POLICY_DEFAULTS.leaderCostMicros;
const staffTokens = POLICY_DEFAULTS.employeeInputTokens + POLICY_DEFAULTS.employeeOutputTokens;
const leaderTokens = POLICY_DEFAULTS.leaderInputTokens + POLICY_DEFAULTS.leaderOutputTokens;
const leaderBytes = prompt => Buffer.byteLength(JSON.stringify(prompt)) + 32;
function recommend({candidates}) {
  const [best, ...rest] = candidates;
  return {consensus: ['쉽게 시작'], conflicts: [], risks: ['검증 필요'],
    firstChoice: {label: best.label, reason: '바로 시도 가능'},
    rejected: rest.map(row => ({label: row.label, reason: '시간이 더 걸림'}))};
}

// Simulates process memory being lost between durable replacements.
function memoryStore() {
  const snapshots = new Map();
  const store = {
    snapshots, afterSave() {}, afterUnlock() {},
    async withSession(memberId, id, work) {
      const key = memberId + '/' + id;
      const result = await work({
        load: async () => structuredClone(snapshots.get(key) ?? null),
        save: async state => {
          const snap = structuredClone(state);
          snapshots.set(key, snap);
          await store.afterSave(snap);
        },
      });
      store.afterUnlock();
      return result;
    },
  };
  return store;
}

function fixture({worker, boss, selectEmployee, selectLeader, store = memoryStore(), timers} = {}) {
  let login = new AbortController();
  let current = {...account, signal: login.signal};
  const staffCalls = [], leaderCalls = [];
  const engine = createIdeaThinking({
    store, timers, currentAccount: () => current, createSeed: () => '01'.repeat(32),
    resolveEmployee(owner, employee) {
      selectEmployee?.(employee);
      return request => {
        staffCalls.push({owner, employee, prompt: structuredClone(request.prompt)});
        return worker ? worker(employee, request) : reply('제안 ' + employee.name.length + ' ' + employee.id.slice(-1));
      };
    },
    resolveLeader(owner) {
      selectLeader?.();
      return request => {
        leaderCalls.push({owner, prompt: structuredClone(request.prompt)});
        return boss ? boss(request) : reply(recommend(request.prompt));
      };
    },
  });
  const args = {account, sessionId: 'session-one', employees, topic};
  return {store, staffCalls, leaderCalls, args,
    start: (extra = {}) => engine.start({...args, ...extra}),
    resume: (extra = {}) => engine.resume({account, sessionId: args.sessionId, ...extra}),
    switchTo(owner) {
      login.abort();
      login = new AbortController();
      current = {...owner, signal: login.signal};
    },
  };
}

test('all employees get independent copies of exactly the same task and the leader gets only blind candidates', async () => {
  const f = fixture({worker(e, request) {
    assert.deepEqual(Object.keys(request).sort(), ['limits', 'prompt', 'signal']);
    assert.deepEqual(Object.keys(request.prompt).sort(), ['instructions', 'topic']);
    assert.equal(request.prompt.topic, topic);
    request.prompt.topic = '다른 직원에게 노출되면 안 됨';
    return reply(e.name + ' / ' + e.model + '의 제안 ' + e.id.slice(-1));
  }});
  const result = await f.start();
  assert.equal(result.phase, 'completed');
  assert.equal(f.staffCalls.length, 3);
  assert.equal(f.leaderCalls.length, 1);
  assert.deepEqual(result.warnings, []);
  const leader = JSON.stringify(f.leaderCalls[0].prompt);
  for (const e of employees) for (const value of [e.id, e.name, e.model]) assert.ok(!leader.includes(value));
  assert.deepEqual(result.result.candidates.flatMap(x => x.sources).map(x => x.id).sort(), employees.map(x => x.id));
  assert.equal(result.result.candidates.find(x => x.label === result.result.firstChoice.label).sources.length, 1);
});

test('two unavailable employees leave a warning each and quorum still reaches the leader', async () => {
  const more = [...employees, {id: 'last', name: 'fern', model: 'last-model'}];
  const f = fixture({worker(e) {
    if (e.id === 'employee-1') throw Error('private details');
    if (e.id === 'last') return reply('   ');
    return reply('같은 의견');
  }});
  const result = await f.start({employees: more});
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.warnings, [{code: 'ADAPTER_ERROR', count: 1}, {code: 'EMPTY_ANSWER', count: 1}]);
  assert.deepEqual(result.result.rejected, []);
  assert.equal(result.result.candidates[0].count, 2);
  assert.equal(result.result.candidates[0].sources.length, 2);
  assert.ok(!JSON.stringify(result).includes('private details'));
});

test('individual deadline leaves an ignored adapter behind without delaying the recommendation', async () => {
  const due = Promise.withResolvers();
  const timers = {setTimeout(fn, ms) { if (ms === 7) due.resolve(fn); return fn; }, clearTimeout() {}};
  const late = Promise.withResolvers();
  let signal;
  const f = fixture({timers, worker(e, r) {
    if (e.id === employees[0].id) { signal = r.signal; return late.promise; }
    return reply('충분한 의견 ' + e.id.slice(-1));
  }});
  const pending = f.start({employees: [{...employees[0], timeoutMs: 7}, ...employees.slice(1)]});
  const fire = await due.promise;
  await Promise.resolve();
  fire();
  const result = await pending;
  assert.equal(signal.aborted, true);
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.warnings, [{code: 'TIMEOUT', count: 1}]);
  late.resolve(reply('늦은 응답'));
  assert.deepEqual(await f.resume(), result);
});

test('self-introductions without proposals leave the team below quorum', async () => {
  const f = fixture({worker: e => reply(e.id === employees[0].id ? '한 표' : '저는 ' + e.name + '입니다.')});
  const result = await f.start();
  assert.equal(result.failure, 'NO_QUORUM');
  assert.equal(result.result, null);
  assert.equal(f.leaderCalls.length, 0);
  assert.deepEqual(result.warnings, [{code: 'EMPTY_ANSWER', count: 2}]);
  await f.resume();
  assert.equal(f.staffCalls.length, 3);
});

for (const good of [1, 2]) {
  test('resume rechecks an older synthesizing snapshot with ' + good + ' substantive responses', async () => {
    const f = fixture();
    f.store.snapshots.set('member-alpha/session-one', {
      version: 1, phase: 'synthesizing', spec: {topic, employees, policy: {...POLICY_DEFAULTS}},
      seed: '0a'.repeat(32), reserved: {tokens: 15_360, costMicros: 30_000},
      schemaFailures: 0, failure: null, result: null,
      rows: employees.map((e, index) => ({status: 'answered',
        text: index < good ? '실제 의견 ' + index : '저는 ' + e.name + '입니다.'})),
    });
    const result = await f.resume();
    assert.equal(result.phase, good === 1 ? 'failed' : 'completed');
    assert.equal(result.failure, good === 1 ? 'NO_QUORUM' : null);
    assert.deepEqual(result.warnings, [{code: 'EMPTY_ANSWER', count: employees.length - good}]);
    assert.equal(result.reserved.costMicros, 3 * staffCost + (good === 1 ? 0 : leaderCost));
    assert.equal(f.leaderCalls.length, good === 1 ? 0 : 1);
    assert.equal(f.staffCalls.length, 0);
  });
}

test('cancel while a worker runs, return no sources, and resume only unfinished slots', async () => {
  const ctrl = new AbortController(), entered = Promise.withResolvers();
  let first = true, stopped;
  const f = fixture({worker(e, request) {
    if (first && e.id === employees[1].id) {
      first = false;
      stopped = request.signal;
      entered.resolve();
      return new Promise(() => {});
    }
    return reply('의견 ' + e.id.slice(-1));
  }});
  const pending = f.start({policy: {concurrency: 1}, signal: ctrl.signal});
  await entered.promise;
  ctrl.abort();
  const cancelled = await pending;
  assert.equal(cancelled.phase, 'cancelled');
  assert.equal(cancelled.result, null);
  assert.ok(stopped.aborted);
  assert.equal(cancelled.reserved.costMicros, 2 * POLICY_DEFAULTS.employeeCostMicros);
  assert.equal((await f.resume()).phase, 'completed');
  assert.deepEqual(f.staffCalls.map(x => x.employee.id), ['employee-0', 'employee-1', 'employee-1', 'employee-2']);
});

test('a signal already cancelled persists a resumable session with zero spend', async () => {
  const f = fixture();
  const result = await f.start({signal: AbortSignal.abort()});
  assert.equal(result.phase, 'cancelled');
  assert.deepEqual(result.reserved, {tokens: 0, costMicros: 0});
  assert.equal((await f.resume()).phase, 'completed');
});

test('cancelling after reservation but before dispatch restores both caps and permits an exact-budget resume', async () => {
  const ctrl = new AbortController();
  const f = fixture();
  f.store.afterSave = snap => {
    if (snap.rows.some(row => row.status === 'running')) ctrl.abort();
  };
  const policy = {totalTokens: 3 * staffTokens + leaderTokens, totalCostMicros: 3 * staffCost + leaderCost};
  const result = await f.start({signal: ctrl.signal, policy});
  assert.equal(result.phase, 'cancelled');
  assert.deepEqual(result.reserved, {costMicros: 0, tokens: 0});
  assert.equal(f.staffCalls.length, 0);
  const resumed = await f.resume();
  assert.equal(resumed.phase, 'completed');
  assert.deepEqual(resumed.warnings, []);
  assert.deepEqual(resumed.reserved, {costMicros: policy.totalCostMicros, tokens: policy.totalTokens});
});

for (const n of [3, 26]) {
  test(n + ' simultaneous workers publish their reservations and answers in two atomic writes', async () => {
    const snapshots = [];
    const f = fixture();
    const team = Array.from({length: n}, (_, i) => ({id: 'staff-' + i, name: '이름' + i, model: 'model-' + i}));
    f.store.afterSave = snap => snapshots.push(snap.rows.map(row => row.status));
    const result = await f.start({employees: team, policy: {concurrency: n}});
    assert.equal(result.phase, 'completed');
    assert.deepEqual(snapshots[1], Array(n).fill('running'));
    assert.deepEqual(snapshots[2], Array(n).fill('answered'));
    assert.equal(snapshots.length, 6);
    assert.equal(result.result.candidates.reduce((sum, c) => sum + c.count, 0), n);
  });
}

test('a completed worker is checkpointed before a slower member of its batch returns', async () => {
  const waiting = Promise.withResolvers(), saved = Promise.withResolvers();
  const f = fixture({worker: e => e.id === employees[0].id ? waiting.promise : reply('완료된 제안')});
  f.store.afterSave = snap => {
    if (snap.rows[0].status === 'running' && snap.rows[1].status === 'answered') saved.resolve(snap);
  };
  const pending = f.start();
  const snap = await saved.promise;
  assert.equal(snap.rows[1].text, '완료된 제안');
  waiting.resolve(reply('오래 걸린 제안'));
  assert.equal((await pending).phase, 'completed');
});

test('clean cancellation refunds only slots whose adapters have never started', async () => {
  const ctrl = new AbortController();
  const f = fixture({
    selectEmployee(e) { if (e.id === employees[1].id) ctrl.abort(); },
    worker: () => new Promise(() => {}),
  });
  const result = await f.start({signal: ctrl.signal});
  assert.equal(result.phase, 'cancelled');
  assert.deepEqual(f.staffCalls.map(call => call.employee.id), [employees[0].id]);
  assert.deepEqual(result.reserved, {tokens: 5120, costMicros: 10_000});
  assert.deepEqual(f.store.snapshots.get('member-alpha/session-one').rows.map(row => row.status),
    ['running', 'pending', 'pending']);
});

for (const stage of ['employee', 'leader']) {
  test('account change inside the ' + stage + ' factory stops dispatch and restores unused allowance', async () => {
    const other = {memberId: 'member-beta', generation: 2};
    const select = () => f.switchTo(other);
    const f = fixture(stage === 'employee' ? {selectEmployee: select} : {selectLeader: select});
    await assert.rejects(f.start(), {code: 'ACCOUNT_CHANGED'});
    assert.equal(f.staffCalls.length, stage === 'employee' ? 0 : 3);
    assert.equal(f.leaderCalls.length, 0);
    const saved = f.store.snapshots.get('member-alpha/session-one');
    assert.equal(saved.phase, 'cancelled');
    assert.equal(saved.reserved.costMicros, stage === 'employee' ? 0 : 30_000);
    await assert.rejects(f.resume({account: other}), {code: 'SESSION_NOT_FOUND'});
  });
}

test('an unused reservation funds a previously skipped employee in the same session', async () => {
  const selected = [];
  const f = fixture({selectEmployee(e) {
    selected.push(e.id);
    if (e.id === employees[0].id) throw Error('no adapter');
  }});
  const policy = {totalCostMicros: 2 * staffCost + leaderCost, totalTokens: 2 * staffTokens + leaderTokens};
  const result = await f.start({policy});
  assert.equal(result.phase, 'completed');
  assert.deepEqual(selected, employees.map(e => e.id));
  assert.deepEqual(f.staffCalls.map(c => c.employee.id), employees.slice(1).map(e => e.id));
  assert.deepEqual(result.reserved, {costMicros: policy.totalCostMicros, tokens: policy.totalTokens});
  assert.deepEqual(result.warnings, [{code: 'ADAPTER_ERROR', count: 1}]);
});

test('a leader that reaches its deadline during adapter selection consumes no leader allowance', async () => {
  let now = 0;
  const timers = {now: () => now, setTimeout: () => 1, clearTimeout() {}};
  const f = fixture({timers, selectLeader() { now += 10; }});
  const result = await f.start({policy: {leaderTimeoutMs: 10}});
  assert.equal(result.failure, 'LEADER_TIMEOUT');
  assert.equal(f.leaderCalls.length, 0);
  assert.deepEqual(result.reserved, {costMicros: 30_000, tokens: 15_360});
});

test('quorum, budget and completed-session replay agree with the expected outcome across 1,536 combinations', async () => {
  const outcomes = ['idea', 'blank', 'turn-error', 'unbound'];
  let teams = [[]];
  for (let i = 0; i < employees.length; i++) {
    teams = teams.flatMap(team => outcomes.map(outcome => [...team, outcome]));
  }
  for (const team of teams) {
    const outcome = new Map(employees.map((e, i) => [e.id, team[i]]));
    for (const capacity of [0, 1, 2, 3]) {
      const attempted = team.filter(value => value !== 'unbound').slice(0, capacity);
      const votes = attempted.filter(value => value === 'idea').length;
      for (const concurrency of [1, 3]) {
        for (const quorum of [1, 2, 3]) {
          const description = JSON.stringify({team, capacity, concurrency, quorum});
          const f = fixture({
            timers: {setTimeout: () => 1, clearTimeout() {}},
            selectEmployee(e) { if (outcome.get(e.id) === 'unbound') throw Error('unavailable'); },
            worker(e) {
              if (outcome.get(e.id) === 'turn-error') throw Error('failed turn');
              return reply(outcome.get(e.id) === 'idea' ? '작게 시험한다.' : '');
            },
          });
          const result = await f.start({policy: {quorum, concurrency,
            totalCostMicros: leaderCost + capacity * staffCost, totalTokens: leaderTokens + capacity * staffTokens}});
          const leaderTurns = votes >= quorum ? 1 : 0;
          assert.equal(result.phase, leaderTurns ? 'completed' : 'failed', description);
          assert.deepEqual(result.reserved, {
            tokens: attempted.length * staffTokens + leaderTurns * leaderTokens,
            costMicros: attempted.length * staffCost + leaderTurns * leaderCost,
          }, description);
          assert.deepEqual(await f.resume(), result, description);
          assert.equal(f.staffCalls.length, attempted.length, description);
          assert.equal(f.leaderCalls.length, leaderTurns, description);
        }
      }
    }
  }
});

test('cancel a pending team leader and repeat only its blind turn', async () => {
  const ctrl = new AbortController(), entered = Promise.withResolvers();
  let first = true;
  const f = fixture({boss: r => {
    if (first) { first = false; entered.resolve(r.signal); return new Promise(() => {}); }
    return reply(recommend(r.prompt));
  }});
  const pending = f.start({signal: ctrl.signal});
  const leaderSignal = await entered.promise;
  ctrl.abort();
  assert.equal((await pending).phase, 'cancelled');
  assert.ok(leaderSignal.aborted);
  assert.equal((await f.resume()).phase, 'completed');
  assert.equal(f.staffCalls.length, employees.length);
  assert.deepEqual(f.leaderCalls[1], f.leaderCalls[0]);
});

test('a timed-out leader has no recommendation and cannot leak a late result', async () => {
  const due = Promise.withResolvers(), entered = Promise.withResolvers(), late = Promise.withResolvers();
  const timers = {setTimeout(fn, ms) { if (ms === 11) due.resolve(fn); return fn; }, clearTimeout() {}};
  const f = fixture({timers, boss: r => { entered.resolve(r.signal); return late.promise; }});
  const pending = f.start({policy: {leaderTimeoutMs: 11}});
  const leaderSignal = await entered.promise;
  (await due.promise)();
  const result = await pending;
  assert.equal(result.failure, 'LEADER_TIMEOUT');
  assert.equal(result.result, null);
  assert.ok(leaderSignal.aborted);
  late.resolve(reply(recommend(f.leaderCalls[0].prompt)));
  assert.deepEqual(await f.resume(), result);
});

test('leader over its per-call usage limit is rejected before recommendation validation', async () => {
  const f = fixture({boss: r => ({value: recommend(r.prompt),
    usage: {inputTokens: 1, outputTokens: 2, costMicros: r.limits.maxCostMicros + 1}})});
  const result = await f.start();
  assert.equal(result.failure, 'LEADER_LIMIT_EXCEEDED');
  assert.equal(result.result, null);
  assert.equal(f.leaderCalls.length, 1);
});

test('a checkpoint write failure propagates and never dispatches an unreserved call', async () => {
  const store = memoryStore();
  const original = store.withSession.bind(store);
  let broken = true;
  store.withSession = (m, id, work) => original(m, id, tx => work({...tx, save(state) {
    if (broken && state.rows.some(row => row.status === 'running')) throw Error('disk full');
    return tx.save(state);
  }}));
  const f = fixture({store});
  await assert.rejects(f.start(), /disk full/);
  assert.equal(f.staffCalls.length, 0);
  broken = false;
  const resumed = await f.resume();
  assert.equal(resumed.phase, 'completed');
  assert.equal(resumed.reserved.costMicros, 3 * staffCost + leaderCost);
});

test('an account change aborts in-flight work and a different member cannot load the session', async () => {
  const entered = Promise.withResolvers();
  let pause = true;
  const f = fixture({worker(e, r) {
    if (pause) { pause = false; entered.resolve(r.signal); return new Promise(() => {}); }
    return reply('제안 ' + e.id.slice(-1));
  }});
  const pending = f.start({policy: {concurrency: 1}});
  const signal = await entered.promise;
  const other = {memberId: 'member-beta', generation: 2};
  f.switchTo(other);
  await assert.rejects(pending, {code: 'ACCOUNT_CHANGED'});
  assert.ok(signal.aborted);
  await assert.rejects(f.resume({account: other}), {code: 'SESSION_NOT_FOUND'});
  const separate = await f.start({account: other});
  assert.equal(separate.phase, 'completed');
  const back = {...account, generation: 3};
  f.switchTo(back);
  await assert.rejects(f.resume(), {code: 'ACCOUNT_CHANGED'});
  assert.equal((await f.resume({account: back})).phase, 'completed');
});

test('a switch while the final snapshot unlocks withholds the old result', async () => {
  const f = fixture();
  f.store.afterUnlock = () => f.switchTo({memberId: 'other', generation: 2});
  await assert.rejects(f.start(), {code: 'ACCOUNT_CHANGED'});
  assert.equal(f.store.snapshots.get('member-alpha/session-one').phase, 'completed');
});

test('bad leader schema is repaired with the same labels and a generic correction only', async () => {
  let attempt = 0;
  const f = fixture({boss: r => ++attempt === 1 ? reply({private: '직전의 잘못된 초안'}) : reply(recommend(r.prompt))});
  const result = await f.start();
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.warnings, [{code: 'LEADER_SCHEMA', count: 1}]);
  assert.deepEqual(f.leaderCalls[0].prompt.candidates, f.leaderCalls[1].prompt.candidates);
  assert.ok(f.leaderCalls[1].prompt.correction);
  assert.ok(!JSON.stringify(f.leaderCalls[1].prompt).includes('잘못된 초안'));
  assert.equal(f.staffCalls.length, 3);
});

test('bad schema exhausts the retry count, and terminal resume is free', async () => {
  const f = fixture({boss: () => reply({})});
  const result = await f.start({policy: {schemaRetries: 2, totalTokens: 3 * staffTokens + 3 * leaderTokens}});
  assert.equal(result.failure, 'LEADER_SCHEMA');
  assert.equal(result.result, null);
  assert.equal(f.leaderCalls.length, 3);
  assert.deepEqual(await f.resume(), result);
  assert.equal(f.leaderCalls.length, 3);
});

test('a second leader attempt must fit the remaining session cost', async () => {
  const f = fixture({boss: () => reply({})});
  const result = await f.start({policy: {totalCostMicros: 3 * staffCost + leaderCost}});
  assert.equal(result.failure, 'LEADER_BUDGET');
  assert.equal(result.reserved.costMicros, 3 * staffCost + leaderCost);
  assert.equal(f.leaderCalls.length, 1);
});

test('parallel collection keeps the leader allowance and never overbooks the last worker', async () => {
  const f = fixture();
  const result = await f.start({policy: {totalCostMicros: 2 * staffCost + leaderCost}});
  assert.equal(result.phase, 'completed');
  assert.equal(f.staffCalls.length, 2);
  assert.equal(result.reserved.costMicros, 2 * staffCost + leaderCost);
  assert.deepEqual(result.warnings, [{code: 'BUDGET', count: 1}]);
});

test('token and cost reservations survive interrupted dispatch', async () => {
  const f = fixture();
  let crash = true;
  f.store.afterSave = snap => {
    if (crash && snap.rows[1].status === 'running') { crash = false; throw Error('process ended'); }
  };
  await assert.rejects(f.start({policy: {concurrency: 1, totalCostMicros: 3 * staffCost + leaderCost}}), /process ended/);
  const result = await f.resume();
  assert.equal(result.phase, 'completed');
  assert.equal(result.reserved.costMicros, 3 * staffCost + leaderCost);
  assert.deepEqual(result.warnings, [{code: 'BUDGET', count: 1}]);
  assert.equal(result.reserved.tokens, 3 * staffTokens + leaderTokens);
});

test('a terminal session is returned by value and cannot be overwritten by a second start', async () => {
  const f = fixture();
  const result = await f.start();
  result.result.candidates[0].sources.length = 0;
  assert.equal((await f.resume()).result.candidates[0].sources.length, 1);
  await assert.rejects(f.start({topic: '다른 주제'}), {code: 'ALREADY_EXISTS'});
  assert.equal(f.staffCalls.length, 3);
});

for (const [title, overrides, cause, workerCalls, leaderCalls] of [
  ['zero session cost', {policy: {totalCostMicros: 0}}, 'NO_QUORUM', 0, 0],
  ['zero session tokens', {policy: {totalTokens: 0}}, 'NO_QUORUM', 0, 0],
  ['worker prompt ceiling', {policy: {employeeInputTokens: 10}}, 'NO_QUORUM', 0, 0],
]) {
  test(title, async () => {
    const f = fixture();
    const result = await f.start(overrides);
    assert.equal(result.failure, cause);
    assert.equal(f.staffCalls.length, workerCalls);
    assert.equal(f.leaderCalls.length, leaderCalls);
  });
}

for (const [title, extra] of [
  ['empty topic', {topic: ' '}], ['too few employees', {employees: employees.slice(0, 1)}],
  ['duplicate employee', {employees: [employees[0], employees[0]]}],
  ['unreachable quorum', {policy: {quorum: 4}}], ['unknown budget key', {policy: {totalCost: 1}}],
  ['fractional price units', {policy: {employeeCostMicros: 1.5}}],
  ['unbounded retries', {policy: {schemaRetries: Infinity}}], ['invalid alias', {employees: [{...employees[0], aliases: [null]}, employees[1]]}],
  ['leader prompt ceiling below the minimum share', {policy: {leaderInputTokens: 10}}],
]) {
  test('reject before storage or calls: ' + title, async () => {
    const f = fixture();
    await assert.rejects(f.start(extra), {code: 'INVALID_SPEC'});
    assert.equal(f.store.snapshots.size, 0);
    assert.equal(f.staffCalls.length, 0);
    assert.equal(f.leaderCalls.length, 0);
  });
}

const plans = [
  '첫 주에는 가입 직후 짧은 환영 전화를 걸어 처음 막힌 화면이 어디였는지 묻습니다.',
  '사흘 동안 사용 기록이 없는 고객에게는 맞춤 안내 문자와 바로 가기 주소를 보냅니다.',
  '처음 쓰는 기능마다 삼십 초짜리 설명 영상을 화면 옆에 띄우고 닫기 단추를 크게 둡니다.',
  '가입 양식은 이름과 연락처만 받고 나머지 정보는 첫 작업을 마친 뒤에 채우게 합니다.',
  '첫 결제 전에는 무료 체험 기간과 해지 방법을 한 화면에 모아 불안을 줄여 줍니다.',
  '자주 묻는 질문 열 개를 골라 첫 화면 아래에 접어 둔 목록으로 정리해 둡니다.',
  '상담 채팅은 첫날만 사람이 바로 답하고 이후에는 예약 상담으로 자연스럽게 넘깁니다.',
  '처음 만든 결과물을 동료와 나눌 수 있도록 공유 단추를 눈에 잘 띄는 자리에 둡니다.',
];
// A distinct Korean proposal of at least 2,000 UTF-8 bytes and 600 characters.
function longAnswer(index) {
  let text = `제${index + 1}안은 이렇습니다.`;
  for (let k = 0; Buffer.byteLength(text) < 2_000; k++) text += ' ' + plans[(index + k) % plans.length];
  return text;
}
const roster = Array.from({length: 26}, (_, i) => ({
  id: 'staff-' + i, name: '담당 ' + String.fromCharCode(65 + i), model: 'house-model',
}));
const slot = employee => Number(employee.id.slice('staff-'.length));
const sentence = '첫 방문 고객이 어디서 멈추는지 알아내는 방법을 찾고 있습니다. ';
const eightKB = sentence.repeat(Math.floor(8_192 / Buffer.byteLength(sentence))).trim();

test('a leader ceiling that leaves under 256 bytes per employee is rejected before any call', async () => {
  // The old 16K leader ceiling, a full roster and an 8KB topic leave about 245 bytes each.
  // Worker prompts fit here, so without the check all 26 employees would be billed first.
  assert.ok(Buffer.byteLength(eightKB) > 8_000 && Buffer.byteLength(eightKB) <= 8_192);
  const policy = {leaderInputTokens: 16_384, employeeInputTokens: 12_288, totalTokens: 1_000_000};
  const f = fixture();
  await assert.rejects(f.start({topic: eightKB, employees: roster, policy}), {code: 'INVALID_SPEC'});
  assert.equal(f.store.snapshots.size, 0);
  assert.equal(f.staffCalls.length, 0);
  assert.equal(f.leaderCalls.length, 0);
  const roomy = await f.start({topic: eightKB, employees: roster, policy: {...policy, leaderInputTokens: 32_768}});
  assert.equal(roomy.phase, 'completed');
  assert.equal(f.staffCalls.length, 26);
});

test('the smallest accepted leader ceiling gives each employee exactly the minimum share', () => {
  const share = leaderInputTokens => {
    try {
      return makeSpec({topic: eightKB, employees: roster, policy: {leaderInputTokens}}).employeeAnswerMaxBytes;
    } catch (e) {
      assert.equal(e.code, 'INVALID_SPEC');
      return 0;
    }
  };
  let low = 1, high = POLICY_DEFAULTS.leaderInputTokens;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (share(mid)) high = mid; else low = mid + 1;
  }
  assert.equal(share(low), ANSWER_MIN_BYTES);
  assert.equal(share(low - 1), 0);
});

test('the default policy carries 26 distinct Korean answers through the leader and one schema retry', async () => {
  let attempt = 0;
  const f = fixture({
    worker(e, request) {
      assert.match(request.prompt.instructions, /답변은 공백을 포함해 [\d,]+자 이내로 쓰세요/u);
      return reply(longAnswer(slot(e)));
    },
    boss: r => ++attempt === 1 ? reply({}) : reply(recommend(r.prompt)),
  });
  const answers = roster.map((_, i) => longAnswer(i));
  for (const text of answers) {
    assert.ok([...text].length >= 600);
    assert.ok(Buffer.byteLength(text) >= 2_000);
  }
  const result = await f.start({employees: roster});
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.warnings, [{code: 'LEADER_SCHEMA', count: 1}]);
  assert.equal(f.staffCalls.length, 26);
  assert.equal(f.leaderCalls.length, 2);
  assert.ok(f.leaderCalls[1].prompt.correction);
  for (const {prompt} of f.leaderCalls) assert.ok(leaderBytes(prompt) <= POLICY_DEFAULTS.leaderInputTokens);
  assert.deepEqual(result.result.candidates.map(c => c.text).sort(), answers.sort());
  assert.deepEqual(result.reserved, {
    tokens: 26 * staffTokens + 2 * leaderTokens, costMicros: 26 * staffCost + 2 * leaderCost,
  });
  assert.ok(result.reserved.tokens <= POLICY_DEFAULTS.totalTokens);
  assert.ok(result.reserved.costMicros <= POLICY_DEFAULTS.totalCostMicros);
});

test('answers filling the computed share fit the leader retry, and one byte more is ANSWER_LIMIT', async () => {
  const topic = '첫 방문 고객이 어디서 멈추는지 알아내는 방법을 찾고 있습니다. '.repeat(40);
  const share = makeSpec({topic, employees: roster}).employeeAnswerMaxBytes;
  const atShare = i => String.fromCharCode(0xAC00 + i) + 'x'.repeat(share - 3);
  function run(over) {
    let attempt = 0;
    const f = fixture({
      worker: e => reply(atShare(slot(e)) + (slot(e) === over ? 'x' : '')),
      boss: r => ++attempt === 1 ? reply({}) : reply(recommend(r.prompt)),
    });
    return {f, done: f.start({topic, employees: roster})};
  }
  const full = run(-1);
  const result = await full.done;
  assert.equal(result.phase, 'completed');
  assert.equal(result.result.candidates.length, 26);
  const retry = full.f.leaderCalls[1].prompt;
  assert.ok(retry.correction);
  const slack = POLICY_DEFAULTS.leaderInputTokens - leaderBytes(retry);
  // Fits, and the share is not needlessly small: only rounding and count digits remain.
  assert.ok(slack >= 0 && slack < 2 * roster.length, String(slack));

  const over = run(25);
  const trimmed = await over.done;
  assert.equal(trimmed.phase, 'completed');
  assert.deepEqual(trimmed.warnings, [{code: 'ANSWER_LIMIT', count: 1}, {code: 'LEADER_SCHEMA', count: 1}]);
  assert.equal(trimmed.result.candidates.length, 25);
});

test('makers and model families are masked even when the registered model names neither', async () => {
  const team = [
    {id: 'fast', name: '솔리오 빠른', model: 'solio-fast'},
    {id: 'deep', name: '솔리오 깊은', model: 'o3'},
  ];
  const said = {
    fast: '저는 Anthropic의 Claude로서 첫날 환영 전화를 권합니다.',
    deep: 'OpenAI ChatGPT o3 모델 기준으로 보면 가입 양식을 줄이는 편이 낫습니다.',
  };
  const f = fixture({worker: e => reply(said[e.id])});
  const result = await f.start({employees: team});
  assert.equal(result.phase, 'completed');
  const leader = JSON.stringify(f.leaderCalls[0].prompt);
  assert.doesNotMatch(leader, /Anthropic|Claude|OpenAI|ChatGPT|GPT|\bo3\b|solio|솔리오/iu);
  const [deep, fast] = f.leaderCalls[0].prompt.candidates.map(c => c.text).sort();
  const openai = deep.match(/^(\[회사[12]\]) \[모델\d\] \[모델\d\] 모델 기준으로 보면 가입 양식을 줄이는 편이 낫습니다\.$/u);
  const anthropic = fast.match(/^저는 (\[회사[12]\])의 \[모델\d\]로서 첫날 환영 전화를 권합니다\.$/u);
  assert.ok(openai && anthropic, deep + ' / ' + fast);
  assert.notEqual(openai[1], anthropic[1]);
  assert.deepEqual(result.result.candidates.map(c => c.text).sort(), Object.values(said).sort());
});

test('different maker and model names stay separate candidates and never reach the leader', async () => {
  const said = {'employee-0': 'ChatGPT를 쓰자.', 'employee-1': 'Claude를 쓰자.', 'employee-2': 'Gemini를 쓰자.'};
  const f = fixture({worker: e => reply(said[e.id])});
  const result = await f.start({topic: '팀 글쓰기에 어떤 AI를 쓸까?'});
  assert.equal(result.phase, 'completed');
  const {candidates} = f.leaderCalls[0].prompt;
  assert.equal(candidates.length, 3);
  for (const c of candidates) {
    assert.equal(c.count, 1);
    assert.match(c.text, /^\[모델[123]\]를 쓰자\.$/u);
  }
  assert.equal(new Set(candidates.map(c => c.text)).size, 3);
  const leader = JSON.stringify(f.leaderCalls[0].prompt);
  assert.doesNotMatch(leader, /ChatGPT|GPT|Claude|Gemini|OpenAI|Anthropic|Google|챗|클로드|제미|구글/iu);
  for (const e of employees) for (const value of [e.id, e.name, e.model]) assert.ok(!leader.includes(value));
  // The owner sees three single votes, each restored to what its employee wrote.
  assert.equal(result.result.candidates.length, 3);
  for (const c of result.result.candidates) {
    assert.equal(c.count, 1);
    assert.equal(c.sources.length, 1);
    assert.equal(c.text, said[c.sources[0].id]);
    assert.equal(c.sources[0].text, c.text);
  }
});

test('numeric IDs and everyday Hangul names keep steps and compounds, and the owner gets the original text', async () => {
  const team = [{id: '1', name: '하나', model: 'house-a'}, {id: '2', name: '나래', model: 'house-b'}];
  const said = {
    1: '1단계: 인터뷰로 하나은행 고객 사례를 모읍니다. 2단계: 정리합니다.',
    2: '하나의 방법은 체험단입니다. 직원 1 의견과 달리 나래길 산책 모임을 엽니다.',
  };
  const f = fixture({worker: e => reply(said[e.id])});
  const result = await f.start({employees: team});
  assert.equal(result.phase, 'completed');
  const blindTexts = f.leaderCalls[0].prompt.candidates.map(c => c.text).sort();
  assert.deepEqual(blindTexts, [
    '1단계: 인터뷰로 하나은행 고객 사례를 모읍니다. 2단계: 정리합니다.',
    '…의 방법은 체험단입니다. 직원 … 의견과 달리 나래길 산책 모임을 엽니다.',
  ]);
  const byId = Object.fromEntries(result.result.candidates.map(c => [c.sources[0].id, c]));
  for (const id of ['1', '2']) {
    assert.equal(byId[id].text, said[id]);
    assert.equal(byId[id].sources[0].text, said[id]);
  }
  assert.deepEqual(result.result.candidates.map(c => c.blindText).sort(), blindTexts);
});

test('a snapshot saved before answer shares resumes with the share its spec implies', async () => {
  const f = fixture();
  const current = makeSpec({topic, employees});
  f.store.snapshots.set('member-alpha/session-one', {
    version: 1, phase: 'collecting', spec: {topic: current.topic, employees: current.employees, policy: current.policy},
    seed: '0a'.repeat(32), reserved: {tokens: 0, costMicros: 0},
    schemaFailures: 0, failure: null, result: null, rows: employees.map(() => ({status: 'pending'})),
  });
  const result = await f.resume();
  assert.equal(result.phase, 'completed');
  for (const call of f.staffCalls) {
    assert.doesNotMatch(call.prompt.instructions, /undefined/);
    assert.match(call.prompt.instructions, new RegExp(current.employeeAnswerChars.toLocaleString('en-US') + '자 이내'));
  }
  const saved = f.store.snapshots.get('member-alpha/session-one').spec;
  assert.equal(saved.employeeAnswerMaxBytes, current.employeeAnswerMaxBytes);
  assert.equal(saved.employeeAnswerChars, current.employeeAnswerChars);
});
