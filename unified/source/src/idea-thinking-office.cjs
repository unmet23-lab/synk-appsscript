'use strict';

const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {createIdeaStore} = require('./idea-thinking-store.cjs');
const {createIdeaThinking, publicResult} = require('./idea-thinking-engine.cjs');
const {makeSpec, error} = require('./idea-thinking-policy.cjs');

const INDEX = 'office-current';
const idle = () => ({
  ok: true, phase: 'idle', active: false, topic: '', answered: 0, total: 0,
  team: [], warnings: [], failure: null, result: null,
});
const terminal = phase => phase === 'completed' || phase === 'failed';
const same = (a, b) => !!a && !!b && a.synk_user_id === b.synk_user_id &&
  a.sessionGeneration === b.sessionGeneration;
function valid(a) {
  return a && typeof a.synk_user_id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(a.synk_user_id) &&
    Number.isSafeInteger(a.sessionGeneration) && a.sessionGeneration >= 0;
}

function view(record, state, active) {
  if (!record) return idle();
  const spec = state?.spec ?? record.spec;
  const fields = state ? publicResult(state) : {};
  const phase = state?.phase ?? (record.paused ? 'cancelled' : 'collecting');
  return {
    ok: true, phase, active, topic: spec.topic,
    answered: state?.rows.filter(row => row.status === 'answered').length ?? 0,
    total: spec.employees.length,
    team: spec.employees.map(({name, model}) => ({name, model, role: 'employee'})),
    warnings: fields.warnings ?? [], failure: fields.failure ?? null,
    result: phase === 'completed' ? fields.result : null,
  };
}

function safeCode(cause) {
  // Only fixed error identifiers cross IPC, never CLI diagnostics or paths.
  return typeof cause?.code === 'string' && /^[A-Z][A-Z0-9_]{0,47}$/.test(cause.code)
    ? cause.code : 'IDEA_ERROR';
}

// A cause without a fixed code is a defect such as a TypeError. Its stack stays
// in the main process log; the renderer still receives only the general code.
function reportedCode(cause) {
  const code = safeCode(cause);
  if (code === 'IDEA_ERROR') console.warn('[idea-thinking] unexpected error', cause?.stack ?? String(cause));
  return code;
}

function createIdeaOffice({userData, current, authorized, changed = () => {}, providers}) {
  const store = createIdeaStore(path.join(userData, 'OfficeIdeaThinking'));
  const jobs = new Map();
  const preparations = new Map();
  const cancellations = new Set();
  let login = null;
  let closed = false;

  function loginChanged() {
    const now = closed ? null : current();
    if (same(now, login?.account)) return;
    login?.controller.abort();
    login = valid(now) ? {account: {...now}, controller: new AbortController()} : null;
  }
  function guard(a) {
    loginChanged();
    if (!same(a, login?.account)) throw error('ACCOUNT_CHANGED');
    return login;
  }
  async function access(a, signal = guard(a).controller.signal) {
    guard(a);
    if (signal.aborted) throw error('CANCELLED');
    const stopped = Promise.withResolvers();
    const interrupt = () => stopped.reject(error('CANCELLED'));
    signal.addEventListener('abort', interrupt, {once: true});
    try {
      // Permission lookups can outlive a cancelled preparation. They alone do
      // not own a session write, so callers can stop waiting immediately.
      if (!await Promise.race([authorized(a), stopped.promise])) throw error('NOT_ALLOWED');
      guard(a);
    } catch (e) {
      guard(a);
      throw e;
    } finally {
      signal.removeEventListener('abort', interrupt);
    }
  }
  function prepare(a, action, input, run) {
    const bound = guard(a);
    if (preparations.has(a.synk_user_id) || jobs.get(a.synk_user_id)?.active) throw error('SESSION_BUSY');
    const controller = new AbortController();
    const signal = AbortSignal.any([bound.controller.signal, controller.signal]);
    const op = {account: a, controller, signal, starting: action === start, input, launched: false,
      guard() { guard(a); if (signal.aborted) throw error('CANCELLED'); }};
    // Register before the first asynchronous permission check or disk operation.
    preparations.set(a.synk_user_id, op);
    op.done = Promise.resolve().then(() => run(op)).finally(() => preparations.delete(a.synk_user_id));
    return op.done;
  }
  function endpoint(action, track = false) {
    return async (account, input) => {
      try {
        const a = {...account};
        const run = async op => {
          await access(a, op?.signal);
          op?.guard();
          const result = await action(a, input, op);
          await access(a, op?.signal); // Ownership can change during disk I/O within the same login.
          op?.guard();
          return result;
        };
        if (track) return await prepare(a, action, input, run);
        const pending = run();
        if (action !== cancel) return await pending;
        cancellations.add(pending);
        try { return await pending; } finally { cancellations.delete(pending); }
      } catch (e) {
        return {ok: false, code: reportedCode(e)};
      }
    };
  }

  async function inspect(a, record) {
    if (!record) return idle();
    const job = jobs.get(a.synk_user_id);
    if (job?.sessionId === record.sessionId && same(job.account, a)) {
      return structuredClone(job.view);
    }
    return view(record, await store.readSession(a.synk_user_id, record.sessionId), false);
  }
  async function snapshot(a) {
    const job = jobs.get(a.synk_user_id);
    // Replacing the member's index requires the current session's writer lock.
    if (job?.holdsCheckpoint && same(job.account, a)) return structuredClone(job.view);
    const state = await inspect(a, await store.readSession(a.synk_user_id, INDEX));
    const op = preparations.get(a.synk_user_id);
    if (!op?.launched && same(op?.account, a) && !op.signal.aborted) {
      if (op.starting && typeof op.input === 'string' && Buffer.byteLength(op.input) <= 8192) {
        return {...idle(), phase: 'collecting', active: true, topic: op.input.trim()};
      }
      if (!terminal(state.phase)) return {...state, active: true};
    }
    return state;
  }
  function notify(a) {
    if (!closed && same(current(), a)) {
      try { changed(); } catch { /* Closing windows may no longer receive events. */ }
    }
  }
  function launch(a, record, state, adapters) {
    const bound = guard(a);
    const existing = jobs.get(a.synk_user_id);
    if (existing?.active) throw error('SESSION_BUSY');
    const controller = new AbortController();
    const ready = Promise.withResolvers();
    const job = {
      account: a, sessionId: record.sessionId, controller, active: true, holdsCheckpoint: false,
      view: view(record, state, true),
    };
    // The only progress exposed to a renderer comes from a committed checkpoint.
    const observed = {
      withSession: (member, id, work) => store.withSession(member, id, async tx => {
        function publish(snapshot) {
          job.view = view(record, snapshot, true);
          job.holdsCheckpoint = true;
          ready.resolve();
        }
        try {
          if (state && tx.initialState) publish(tx.initialState);
          return await work({
            ...tx, save: async snapshot => {
              await tx.save(snapshot);
              publish(snapshot);
              notify(a);
            },
          });
        } finally {
          job.holdsCheckpoint = false;
        }
      }),
    };
    function authorizedTurn(adapter) {
      if (typeof adapter !== 'function') throw error('ADAPTER_ERROR');
      return async request => {
        await access(a, request.signal);
        request.signal.throwIfAborted();
        if (adapters.explicitDispatch !== true) request.markDispatched();
        return adapter(request);
      };
    }
    const engine = createIdeaThinking({
      store: observed,
      explicitDispatch: true,
      currentAccount: () => {
        loginChanged();
        if (login !== bound) return null;
        return {memberId: a.synk_user_id, generation: a.sessionGeneration, signal: bound.controller.signal};
      },
      resolveEmployee: (_account, employee) => authorizedTurn(adapters.resolveEmployee(a, employee)),
      resolveLeader: () => authorizedTurn(adapters.resolveLeader(a)),
    });
    jobs.set(a.synk_user_id, job);
    const args = {
      account: {memberId: a.synk_user_id, generation: a.sessionGeneration},
      sessionId: record.sessionId, signal: controller.signal,
    };
    job.done = (state ? engine.resume(args) : engine.start({...args, ...record.spec}))
      .catch(cause => {
        ready.reject(cause);
        // Retain an interrupted run for explicit resume; engine domain failures
        // already have a durable failed state. Drop a stale copy on writer contention.
        const code = reportedCode(cause);
        if (code === 'SESSION_BUSY' || !same(current(), a)) jobs.delete(a.synk_user_id);
        else job.view = {...job.view, failure: code};
      }).finally(() => {
        job.active = false;
        job.view = {...job.view, active: false};
        if (!job.view.failure || terminal(job.view.phase)) jobs.delete(a.synk_user_id);
        notify(a);
      });
    // Keep the member index locked until the engine owns the session and has
    // a durable first checkpoint. Concurrent app instances receive SESSION_BUSY.
    return ready.promise.then(() => { notify(a); return structuredClone(job.view); });
  }

  async function start(a, topic, op) {
    if (typeof topic !== 'string' || !topic.trim() || Buffer.byteLength(topic) > 8192) throw error('INVALID_SPEC');
    return store.withSession(a.synk_user_id, INDEX, async tx => {
      guard(a);
      if (jobs.get(a.synk_user_id)?.active) throw error('SESSION_BUSY');
      const previous = tx.initialState;
      if (previous) {
        await store.withSession(a.synk_user_id, previous.sessionId, last => {
          const phase = last.initialState?.phase ?? (previous.paused ? 'cancelled' : 'collecting');
          if (!terminal(phase) && phase !== 'cancelled') throw error('SESSION_BUSY');
        });
      }
      op.guard();
      const adapters = await providers(a, op.signal);
      op.guard();
      // The topic is already checked and the team and policy are fixed, so the
      // only spec this can reject is a topic whose masked form leaves no answer share.
      let spec;
      try {
        spec = makeSpec({topic, employees: adapters.employees, policy: adapters.policy});
      } catch (e) {
        throw e?.code === 'INVALID_SPEC' ? error('PROMPT_LIMIT') : e;
      }
      adapters.validateTopic?.(spec);
      const record = {sessionId: randomUUID(), spec};
      if (adapters.providerVersion) record.providerVersion = adapters.providerVersion;
      // Save the intent before the first provider call. A crash between this write
      // and the engine's first checkpoint resumes the exact original team and topic.
      await tx.save(record);
      op.guard();
      op.launched = true;
      return launch(a, record, null, adapters);
    });
  }
  async function resumeProviders(a, record, state, tx, signal) {
    const adapters = await providers(a, signal);
    guard(a);
    if (signal?.aborted) throw error('CANCELLED');
    const version = adapters.providerVersion;
    if (record.providerVersion === version) return adapters;
    // An older intent without a saved answer can still bind its first model.
    // After an answer exists, only the original artifact may finish this session.
    if (record.providerVersion || !version || state?.rows?.some(row => row.status === 'answered')) {
      throw error('LOCAL_MODEL_CHANGED');
    }
    record.providerVersion = version;
    await tx.save(record);
    return adapters;
  }
  async function resume(a, _input, op) {
    return store.withSession(a.synk_user_id, INDEX, async tx => {
      const record = tx.initialState;
      if (!record) throw error('SESSION_NOT_FOUND');
      if (jobs.get(a.synk_user_id)?.active) throw error('SESSION_BUSY');
      const state = await store.readSession(a.synk_user_id, record.sessionId);
      guard(a);
      if (terminal(state?.phase)) return view(record, state, false);
      const adapters = await resumeProviders(a, record, state, tx, op.signal);
      op.guard();
      op.launched = true;
      return launch(a, record, state, adapters);
    });
  }
  async function cancel(a) {
    const op = preparations.get(a.synk_user_id);
    const job = jobs.get(a.synk_user_id);
    if (same(op?.account, a)) op.controller.abort();
    if (job?.active && same(job.account, a)) {
      job.controller.abort();
      await Promise.allSettled([job.done, op?.done]);
      return snapshot(a);
    }
    if (same(op?.account, a)) await Promise.allSettled([op.done]);
    return store.withSession(a.synk_user_id, INDEX, async tx => {
      const record = tx.initialState;
      if (!record) return idle();
      return store.withSession(a.synk_user_id, record.sessionId, async run => {
        const state = run.initialState;
        await access(a);
        if (state && !terminal(state.phase)) {
          state.phase = 'cancelled';
          await run.save(state);
        } else if (!state) {
          record.paused = true;
          await tx.save(record);
        }
        jobs.delete(a.synk_user_id);
        notify(a);
        return view(record, state, false);
      });
    });
  }
  function close() {
    closed = true;
    loginChanged();
    const active = [...preparations.values(), ...jobs.values()].map(item => item.done);
    return Promise.allSettled([...active, ...cancellations]);
  }
  return {
    snapshot: endpoint(snapshot), start: endpoint(start, true), resume: endpoint(resume, true),
    cancel: endpoint(cancel), loginChanged, close,
  };
}

module.exports = {createIdeaOffice};
