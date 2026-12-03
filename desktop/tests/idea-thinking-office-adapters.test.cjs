'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createIdeaOfficeAdapters} = require('../src/idea-thinking-office-adapters.cjs');
const {runTurn} = require('../src/idea-thinking-collector.cjs');
const {createIdeaOffice} = require('../src/idea-thinking-office.cjs');
const {createIdeaStore} = require('../src/idea-thinking-store.cjs');
const {workerInstructions} = require('../src/idea-thinking-engine.cjs');
const {createRedactor, labelAt, leaderPrompt} = require('../src/idea-thinking-blind.cjs');
const {makeSpec} = require('../src/idea-thinking-policy.cjs');

const model = 'qwen3.8:27b';
const member = {synk_user_id: 'member-demo', sessionGeneration: 1};
const limits = {maxInputTokens: 8192, maxOutputTokens: 768, maxCostMicros: 0};
const candidates = [{label: 'A', text: '첫 제안', count: 1}, {label: 'B', text: '둘째 제안', count: 1}];
const recommendation = {consensus: [], conflicts: [], risks: [],
  firstChoice: {label: 'A', reason: '먼저 실험한다'}, rejected: [{label: 'B', reason: '표본을 늘린 뒤 검토한다'}]};
const local = {
  model_info: {'general.architecture': 'qwen35', 'qwen35.context_length': 262144},
  template: '{{ .Prompt }}', template_source: 'renderer_parser', renderer: 'qwen3.8', parser: 'qwen3.5',
  details: {format: 'gguf'}, capabilities: ['completion'], modelfile: 'FROM /data/blobs/sha256-' + 'a'.repeat(64),
};
function fixture() {
  const state = {allowed: true, installed: true, digest: 'a'.repeat(64), metadata: {...local}, calls: [],
    reply: {model: 'sha256:' + 'a'.repeat(64), done: true, done_reason: 'stop', message: {role: 'assistant', content: '현장 조사를 시작한다.'},
      prompt_eval_count: 97, eval_count: 18}};
  const providers = createIdeaOfficeAdapters({
    authorize: async () => state.allowed,
    async request(route, body, signal) {
      signal.throwIfAborted();
      state.calls.push({route, body});
      if (state.onRequest) await state.onRequest(route, body, signal);
      if (route === '/api/tags') return {models: state.installed ? [{name: model, model, digest: state.digest}] : []};
      if (route === '/api/show') { if (state.revokeOnShow) state.allowed = false; return state.metadata; }
      if (route === '/api/chat') return state.chat ? state.chat(body) : state.reply;
      if (route === '/api/ps') return {models: state.running ?? [{model, name:model, digest:state.digest}]};
      assert.fail('Unexpected network path ' + route);
    },
  });
  return {state, providers};
}
function employee(team, request = {}) {
  return runTurn({adapter: team.resolveEmployee(member, team.employees[0]),
    prompt: {instructions: '독립 응답', topic: '책방 첫 행사'}, limits, timeoutMs: 500,
    timers: {setTimeout() {}, clearTimeout() {}}, ...request});
}

test('two local workers receive the same topic in independent role-specific messages with hard native caps', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  assert.equal(team.explicitDispatch, true);
  const topic = {instructions: '독립', topic: '책방 첫 행사'};
  for (const worker of team.employees) {
    let marked = 0;
    const reply = await team.resolveEmployee(member, worker)({prompt: topic, limits, signal: new AbortController().signal,
      markDispatched() { assert.equal(state.calls.at(-1).route, '/api/show'); marked++; }});
    assert.equal(marked, 1);
    assert.deepEqual(reply.usage, {inputTokens: 97, outputTokens: 18, costMicros: 0});
  }
  const bodies = state.calls.filter(item => item.route === '/api/chat').map(item => item.body);
  assert.equal(bodies.length, 2);
  assert.notEqual(bodies[0].messages[0].content, bodies[1].messages[0].content);
  for (const body of bodies) {
    assert.equal(body.model, 'sha256:' + state.digest);
    assert.deepEqual(body.messages.map(row => row.role), ['system', 'user']);
    assert.deepEqual(JSON.parse(body.messages[1].content), topic);
    assert.equal(body.options.num_ctx, limits.maxInputTokens);
    assert.equal(body.options.num_predict, limits.maxOutputTokens);
    assert.equal(body.think, false);
    assert.equal(body.tools, undefined);
  }
  assert.ok(state.calls.filter(r => r.route === '/api/show').every(r => r.body.model === 'sha256:' + state.digest));
  assert.equal(team.policy.totalCostMicros, 0);
  assert.equal(team.policy.concurrency, 1);
});

test('leader schema constrains the native decoder to the actual blind labels', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  state.reply.message = {role: 'assistant', content: JSON.stringify(recommendation)};
  const prompt = {topic: '주제', candidates};
  const answer = await team.resolveLeader(member)({prompt, limits, signal: new AbortController().signal});
  const {body} = state.calls.find(r => r.route === '/api/chat');
  assert.deepEqual(answer.value, recommendation);
  assert.deepEqual(body.format.properties.firstChoice.properties.label.enum, ['A', 'B']);
  assert.deepEqual(JSON.parse(body.messages[1].content), prompt);
  for (const person of team.employees) assert.ok(!JSON.stringify(body.messages).includes(person.id));
});

test('not authorized means no model discovery or inference', async () => {
  const {providers, state} = fixture();
  state.allowed = false;
  await assert.rejects(providers(member), {code: 'NOT_ALLOWED'});
  assert.deepEqual(state.calls, []);
});

for (const [label, change, code] of [
  ['missing installed tag', state => { state.installed = false; }, 'LOCAL_MODEL_MISSING'],
  ['remote model behind a local tag', state => { state.metadata.remote_host = 'cloud'; }, 'LOCAL_MODEL_REQUIRED'],
  ['unknown model storage', state => { state.metadata.modelfile = 'FROM registry.invalid/model'; }, 'LOCAL_MODEL_REQUIRED'],
  ['a built-in conversation history', state => { state.metadata.modelfile += '\nMESSAGE user old topic'; }, 'LOCAL_MODEL_REQUIRED'],
  ['a custom template with an excessive prefix', state => { state.metadata.template = 'long '.repeat(10000) + '{{ .Prompt }}'; }, 'LOCAL_MODEL_REQUIRED'],
  ['a hidden default system prompt', state => { state.metadata.system = 'hidden'; }, 'LOCAL_MODEL_REQUIRED'],
  ['a different native renderer with the same template marker', state => { state.metadata.renderer = 'custom'; }, 'LOCAL_MODEL_REQUIRED'],
  ['an unverified template source', state => { state.metadata.template_source = 'modelfile'; }, 'LOCAL_MODEL_REQUIRED'],
]) {
  test('rejects ' + label + ' before an inference or download', async () => {
    const {providers, state} = fixture();
    change(state);
    await assert.rejects(providers(member), {code});
    assert.ok(state.calls.every(item => ['/api/show', '/api/tags'].includes(item.route)));
  });
}

test('a changed model digest after session setup cannot receive the topic', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  assert.equal(team.providerVersion, 'a'.repeat(64));
  state.digest = 'b'.repeat(64);
  await assert.rejects(employee(team), {code: 'LOCAL_MODEL_CHANGED'});
  assert.ok(!state.calls.some(item => item.route === '/api/chat'));
  assert.equal((await providers(member)).providerVersion, state.digest);
});

test('an already stopped preparation never contacts Ollama', async () => {
  const {providers, state} = fixture();
  await assert.rejects(providers(member, AbortSignal.abort()), {code: 'CANCELLED'});
  assert.deepEqual(state.calls, []);
});

test('explicit stop while Ollama describes the model reaches its request with a cancelled preparation signal', async () => {
  const {providers, state} = fixture();
  const controller = new AbortController();
  const waiting = Promise.withResolvers();
  state.onRequest = (route, _, signal) => {
    if (route !== '/api/show') return;
    waiting.resolve(signal);
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}));
  };
  const pending = providers(member, controller.signal);
  const nativeSignal = await waiting.promise;
  controller.abort();
  await assert.rejects(pending, {code: 'CANCELLED'});
  assert.ok(nativeSignal.aborted);
  assert.ok(!state.calls.some(item => item.route === '/api/chat'));
});
test('authorization revoked during the per-call local model check prevents dispatch', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  state.revokeOnShow = true;
  let marks = 0;
  const run = team.resolveEmployee(member, team.employees[0]);
  await assert.rejects(run({prompt: {topic: 'test'}, limits, signal: new AbortController().signal, markDispatched() { marks++; }}),
    {code: 'NOT_ALLOWED'});
  assert.equal(marks, 0);
  assert.ok(!state.calls.some(item => item.route === '/api/chat'));
});

test('a different generation cannot reuse the bound roster', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  const adapter = team.resolveLeader({...member, sessionGeneration: 2});
  await assert.rejects(adapter({prompt: {candidates}, limits, signal: new AbortController().signal}), {code: 'NOT_ALLOWED'});
  assert.ok(!state.calls.some(item => item.route === '/api/chat'));
});

test('missing and over-budget native usage never become plausible local estimates', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  delete state.reply.prompt_eval_count;
  await assert.rejects(employee(team), {code: 'USAGE_INVALID'});
  state.reply.prompt_eval_count = 97;
  state.reply.eval_count = limits.maxOutputTokens + 1;
  await assert.rejects(employee(team), {code: 'LIMIT_EXCEEDED'});
});

test('a bounded worker context that cannot hold the requested topic prevents inference', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  await assert.rejects(employee(team, {limits: {...limits, maxInputTokens: 300}}), {code: 'PROMPT_LIMIT'});
  assert.ok(!state.calls.some(item => item.route === '/api/chat'));
});

// Exercise the shipping office, policy, checkpoint store and adapters. Only the
// loopback HTTP transport is replaced; its request bodies and usage remain observable.
async function officeFixture(t) {
  const {state, providers} = fixture();
  const root = await fs.mkdtemp(path.join(__dirname, '.idea-local-office-'));
  const disk = createIdeaStore(path.join(root, 'OfficeIdeaThinking'));
  let changed = Promise.withResolvers();
  const service = createIdeaOffice({userData: root, current: () => member, authorized: () => true, providers,
    changed() { const prior = changed; changed = Promise.withResolvers(); prior.resolve(); }});
  t.after(async () => {
    await service.close();
    assert.equal(path.dirname(root), __dirname);
    await fs.rm(root, {recursive: true, force: true});
  });
  async function finished() {
    for (;;) {
      const update = changed.promise;
      const view = await service.snapshot(member);
      assert.ok(view.ok);
      if (!view.active) return view;
      await update;
    }
  }
  async function saved() {
    const record = await disk.readSession(member.synk_user_id, 'office-current');
    return record && disk.readSession(member.synk_user_id, record.sessionId);
  }
  return {state, providers, service, disk, finished, saved};
}

const eightKiBTopic = '가'.repeat(2730) + 'ab';
function simulatedOutput(state, {repair = false} = {}) {
  let workers = 0, leaders = 0;
  state.chat = body => {
    const value = body.format ? (repair && ++leaders === 1 ? '{}' : JSON.stringify(recommendation))
      : '제안 ' + (++workers) + ' ' + '사서'.repeat(810);
    return {...state.reply, message: {role: 'assistant', content: value}, eval_count: body.format ? 225 : 768};
  };
}

test('8,192-byte Korean topic, two full worker returns and one schema repair survive all four real policy reservations', async t => {
  const {state, service, finished, saved} = await officeFixture(t);
  simulatedOutput(state, {repair: true});
  assert.equal(Buffer.byteLength(eightKiBTopic), 8192);
  assert.ok((await service.start(member, eightKiBTopic)).ok);
  const view = await finished();
  assert.equal(view.phase, 'completed', JSON.stringify(view.warnings));
  assert.deepEqual(view.warnings, [{code: 'LEADER_SCHEMA', count: 1}]);
  assert.deepEqual(view.result.candidates.flatMap(c => c.sources.map(s => s.id)).sort(), ['idea-operator', 'idea-planner']);
  const chat = state.calls.filter(r => r.route === '/api/chat');
  assert.deepEqual(chat.map(r => r.body.options.num_ctx), [16384, 16384, 32768, 32768]);
  assert.deepEqual(chat.map(r => r.body.options.num_predict), [768, 768, 1536, 1536]);
  assert.deepEqual(chat.map(r => JSON.parse(r.body.messages[1].content).topic), Array(4).fill(eightKiBTopic));
  const stateOnDisk = await saved();
  assert.equal(stateOnDisk.spec.policy.totalTokens, 169984);
  assert.equal(stateOnDisk.spec.policy.totalCostMicros, 0);
  assert.deepEqual(stateOnDisk.reserved, {tokens: 135680, costMicros: 0});
  assert.equal((await service.resume(member)).phase, 'completed');
  assert.equal(state.calls.filter(r => r.route === '/api/chat').length, 4);
});

test('terminal leader PROMPT_LIMIT identifies candidates that do not fit actual model capacity and sends no leader request', async t => {
  const {state, service, finished, saved} = await officeFixture(t);
  state.metadata.model_info = {...local.model_info, 'qwen35.context_length': 16384};
  simulatedOutput(state);
  assert.ok((await service.start(member, eightKiBTopic)).ok);
  const view = await finished();
  assert.equal(view.failure, 'LEADER_PROMPT_LIMIT');
  assert.equal(view.answered, 2);
  assert.equal(state.calls.filter(r => r.route === '/api/chat').length, 2);
  assert.deepEqual((await saved()).reserved, {tokens: (32768 + 768) * 2, costMicros: 0});
});

test('model tag replacement during inference does not commit an answer for the wrong session revision', async t => {
  const {state, service, finished, saved} = await officeFixture(t);
  const original = state.digest;
  state.chat = body => {
    assert.equal(body.model, 'sha256:' + original);
    state.digest = 'b'.repeat(64);
    return state.reply; // The old digest answered, but the tag no longer matches this session.
  };
  assert.ok((await service.start(member, '도서관 첫 방문')).ok);
  const view = await finished();
  assert.equal(view.failure, 'LOCAL_MODEL_CHANGED');
  assert.equal(view.answered, 0);
  assert.equal(view.result, null);
  assert.equal(state.calls.filter(r => r.route === '/api/chat').length, 1);
  const snapshot = await saved();
  assert.ok(snapshot.rows.every(row => !Object.hasOwn(row, 'text')));
  assert.deepEqual(snapshot.reserved, {tokens: 33536, costMicros: 0});
});

test('a conflicting loaded model and a response claiming only a mutable tag are both rejected', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  state.running = [{name:model, model, digest: 'b'.repeat(64)}];
  await assert.rejects(employee(team), {code: 'LOCAL_MODEL_CHANGED'});
  state.running = [];
  state.reply.model = model;
  await assert.rejects(employee(team), {code: 'LOCAL_MODEL_CHANGED'});
  state.reply.model = 'sha256:' + state.digest;
  assert.equal(await employee(team), state.reply.message.content); // Evicted after an immutable reply.
});

test('a dispatched leader interruption leaves enough budget for a resumed malformed recommendation and its repair', async t => {
  const {state, service, finished, saved} = await officeFixture(t);
  simulatedOutput(state, {repair:true});
  const waiting = Promise.withResolvers();
  state.onRequest = (route, body, signal) => {
    if (route !== '/api/chat' || !body.format) return;
    waiting.resolve();
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true}));
  };
  assert.ok((await service.start(member, '중단한 도서관 기획')).ok);
  await waiting.promise;
  const stopped = await service.cancel(member);
  assert.equal(stopped.phase, 'cancelled');
  assert.equal(stopped.answered, 2);
  state.onRequest = null;
  assert.ok((await service.resume(member)).ok);
  const view = await finished();
  assert.equal(view.phase, 'completed');
  assert.deepEqual(view.warnings, [{code:'LEADER_SCHEMA',count:1}]);
  assert.deepEqual((await saved()).reserved, {tokens:169984,costMicros:0});
  const chats = state.calls.filter(r => r.route === '/api/chat');
  assert.deepEqual(chats.map(r => Boolean(r.body.format)), [false, false, true, true, true]);
});

test('extreme JSON escaping and Unicode expansion return a specific limit before any session or inference', async t => {
  const {state, service, saved} = await officeFixture(t);
  for (const topic of ['a' + '\0'.repeat(8191), 'ﷺ'.repeat(2000)]) {
    assert.ok(Buffer.byteLength(topic) <= 8192);
    assert.equal((await service.start(member, topic)).code, 'PROMPT_LIMIT');
  }
  assert.ok(!state.calls.some(r => r.route === '/api/chat'));
  assert.equal(await saved(), null);
  assert.equal((await service.snapshot(member)).phase, 'idle');
});

test('a timed-out prepare request returns a model availability error from the office endpoint', async t => {
  const {state, service, saved} = await officeFixture(t);
  const deadline = new AbortController();
  t.mock.method(AbortSignal, 'timeout', ms => { assert.equal(ms, 12000); return deadline.signal; });
  state.onRequest = route => {
    if (route === '/api/show') {
      deadline.abort(new DOMException('expired', 'TimeoutError'));
      throw Object.assign(new Error('transport aborted'), {code: 'CANCELLED'});
    }
  };
  assert.equal((await service.start(member, '모델 준비')).code, 'LOCAL_MODEL_UNAVAILABLE');
  assert.equal(await saved(), null);
  assert.ok(!state.calls.some(r => r.route === '/api/chat'));
});

test('resume preserves the original 8K policy and saved answer when the model version matches', async t => {
  const {state, providers, service, disk, finished, saved} = await officeFixture(t);
  const team = await providers(member);
  const policy = {...team.policy, employeeInputTokens: 8192, leaderInputTokens: 8192, totalTokens: 37376};
  const spec = {employees: team.employees, policy, topic: '동네 행사'};
  const id = 'legacy-checkpoint';
  await disk.withSession(member.synk_user_id, 'office-current', tx => tx.save({sessionId: id, spec, providerVersion: team.providerVersion}));
  await disk.withSession(member.synk_user_id, id, tx => tx.save({
    version: 1, phase: 'collecting', spec, seed: '42'.repeat(32), schemaFailures: 0,
    rows: [{status: 'answered', text: '기존 기획 응답'}, {status: 'pending'}],
    reserved: {tokens: 8960, costMicros: 0}, failure: null, result: null,
  }));
  state.chat = body => ({...state.reply, message: {role: 'assistant', content: body.format ? JSON.stringify(recommendation) : '새 실행 응답'}});
  assert.ok((await service.resume(member)).ok);
  const view = await finished();
  assert.equal(view.phase, 'completed');
  assert.ok(view.result.candidates.some(row => row.text === '기존 기획 응답'));
  const chat = state.calls.filter(r => r.route === '/api/chat');
  assert.deepEqual(chat.map(r => r.body.options.num_ctx), [8192, 8192]);
  assert.match(chat[0].body.messages[0].content, /실제 실행/);
  const stored = await saved();
  assert.deepEqual(stored.spec.policy, policy);
  assert.deepEqual(stored.reserved, {tokens: 27648, costMicros: 0});
});

test('truncated or malformed leader output is eligible for bounded engine repair', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  const leader = team.resolveLeader(member);
  for (const doneReason of ['stop', 'length']) {
    state.reply.done_reason = doneReason;
    const result = await leader({prompt: {candidates}, limits, signal: new AbortController().signal});
    assert.equal(result.value, null);
    assert.equal(result.usage.outputTokens, 18);
  }
});

test('a permission lookup that never settles is released at once by a cancelled preparation', async () => {
  const lookup = Promise.withResolvers();
  let lookups = 0;
  const calls = [];
  const providers = createIdeaOfficeAdapters({
    authorize: () => { lookups++; return lookup.promise; },
    request: async route => { calls.push(route); return {}; },
  });
  const stop = new AbortController();
  const preparing = providers(member, stop.signal);
  await Promise.resolve();
  assert.equal(lookups, 1);
  stop.abort();
  await assert.rejects(preparing, {code: 'CANCELLED'});
  assert.deepEqual(calls, []);
  // A late answer from the abandoned lookup changes nothing.
  lookup.resolve(true);
  await Promise.resolve();
});

test('a permission lookup inside a turn is released by the turn signal before any inference', async () => {
  const {providers, state} = fixture();
  const team = await providers(member);
  const lookup = Promise.withResolvers();
  state.allowed = lookup.promise;
  const turn = new AbortController();
  let marked = 0;
  const pending = team.resolveEmployee(member, team.employees[0])({
    prompt: {instructions: '독립', topic: '책방 첫 행사'}, limits, signal: turn.signal, markDispatched() { marked++; },
  });
  await Promise.resolve();
  turn.abort();
  await assert.rejects(pending, {code: 'CANCELLED'});
  assert.equal(marked, 0);
  assert.ok(!state.calls.some(r => r.route === '/api/chat'));
  lookup.resolve(true);
});

test('topic validation checks the exact worker prompt and the leader retry prompt the engine will send', async t => {
  const {providers} = fixture();
  const team = await providers(member);
  const topic = 'Claude와 함께 책방 첫 행사를 기획하자';
  const spec = makeSpec({topic, employees: team.employees, policy: team.policy});
  const sent = [];
  const stringify = JSON.stringify;
  t.mock.method(JSON, 'stringify', (value, ...rest) => {
    if (value && typeof value === 'object' && Object.hasOwn(value, 'instructions')) sent.push(structuredClone(value));
    return stringify(value, ...rest);
  });
  team.validateTopic(spec);
  t.mock.restoreAll();
  const worker = {instructions: workerInstructions(spec.employeeAnswerChars), topic: spec.topic};
  assert.match(worker.instructions, /\d자 이내/);
  const candidates = spec.employees.map((_, index) => ({label: labelAt(index), text: '', count: spec.employees.length}));
  const leader = leaderPrompt({topic: createRedactor(spec.employees)(spec.topic), candidates}, true);
  assert.ok(leader.correction);
  assert.deepEqual(sent, [...spec.employees.map(() => worker), leader]);
});
