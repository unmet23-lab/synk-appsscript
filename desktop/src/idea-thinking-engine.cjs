'use strict';

const {randomBytes} = require('node:crypto');
const {buildBlind, createRedactor, leaderPrompt, validateRecommendation} = require('./idea-thinking-blind.cjs');
const {runTurn, collectParallel} = require('./idea-thinking-collector.cjs');
const {
  error, makeSpec, turnLimits, fitsPrompt, jsonTextBytes, reserve, ANSWER_MAX_BYTES,
} = require('./idea-thinking-policy.cjs');

function workerInstructions(chars) {
  return '주제에 대한 제안과 근거를 독립적으로 작성하세요. '
    + `답변은 공백을 포함해 ${String(chars).replace(/\B(?=(\d{3})+$)/g, ',')}자 이내로 쓰세요. `
    + '답변에는 본인, 직원, 모델의 이름이나 서명을 넣지 마세요.';
}
const turnErrors = new Set(['TIMEOUT', 'ADAPTER_ERROR', 'USAGE_INVALID', 'LIMIT_EXCEEDED']);
const terminal = state => state.phase === 'completed' || state.phase === 'failed';

function freshSession(spec, seed) {
  if (typeof seed !== 'string' || !/^[a-f\d]{64}$/i.test(seed)) throw error('INVALID_SEED');
  return {
    version: 1, phase: 'collecting', spec, seed,
    rows: spec.employees.map(() => ({status: 'pending'})),
    reserved: {tokens: 0, costMicros: 0}, schemaFailures: 0, failure: null, result: null,
  };
}

function finishFailed(state, cause) {
  state.phase = 'failed';
  state.failure = cause;
}

function publicResult(state) {
  const counts = new Map();
  for (const row of state.rows) {
    if (row.status === 'failed') counts.set(row.code, 1 + (counts.get(row.code) || 0));
  }
  if (state.schemaFailures) counts.set('LEADER_SCHEMA', state.schemaFailures);
  return structuredClone({
    phase: state.phase, failure: state.failure,
    warnings: Array.from(counts, ([code, count]) => ({code, count})),
    reserved: state.reserved, result: state.result,
  });
}

// Distinct visits share this queue. Advance memory and replace the durable snapshot
// in the same order. A failed write poisons the queue until a fresh resume/load.
function checkpoints(state, save) {
  let tail = Promise.resolve();
  return change => {
    tail = tail.then(async () => {
      const value = change(state);
      await save(state);
      return value;
    });
    return tail;
  };
}

async function runSession({state, checkpoint, signal, guard, employeeAdapter, leaderAdapter, timers}) {
  const {topic, employees, policy, employeeAnswerMaxBytes, employeeAnswerChars} = state.spec;
  function active() {
    guard();
    if (signal.aborted) throw error('CANCELLED');
  }
  async function collect() {
    const prompt = {instructions: workerInstructions(employeeAnswerChars), topic};
    const limits = turnLimits(policy, 'employee');
    // The leader receives the masked text, so its size decides the share. Makers
    // and models count at the widest tag, which no session tag outgrows.
    const redact = createRedactor(employees);
    const todo = state.rows.flatMap((row, index) =>
      row.status === 'pending' || row.status === 'running' ? [index] : []);
    await collectParallel({items: todo, concurrency: policy.concurrency, signal,
      visit: async (index, visitSignal) => {
        active();
        const ready = await checkpoint(() => {
          if (visitSignal.aborted) return false;
          const code = !fitsPrompt(prompt, limits) ? 'PROMPT_LIMIT'
            : !reserve(state, limits, true) ? 'BUDGET' : null;
          state.rows[index] = code ? {status: 'failed', code} : {status: 'running'};
          return !code;
        });
        if (!ready) return;
        active();
        const employee = employees[index];
        let row;
        try {
          const text = await runTurn({
            adapter: request => employeeAdapter(employee)(request), prompt,
            limits, signal: visitSignal, timeoutMs: employee.timeoutMs ?? policy.employeeTimeoutMs, timers,
          });
          if (typeof text !== 'string') row = {status: 'failed', code: 'INVALID_ANSWER'};
          else if (Buffer.byteLength(text) > ANSWER_MAX_BYTES
              || jsonTextBytes(redact(text)) > employeeAnswerMaxBytes) row = {status: 'failed', code: 'ANSWER_LIMIT'};
          else row = {status: 'answered', text};
        } catch (e) {
          if (!turnErrors.has(e.code)) throw e;
          row = {status: 'failed', code: e.code};
        }
        active();
        await checkpoint(() => { state.rows[index] = row; });
      },
    });
  }

  try {
    active();
    if (state.phase === 'cancelled') await checkpoint(() => { state.phase = 'collecting'; });
    if (state.phase === 'collecting') await collect();
    active();
    const blind = buildBlind({topic, employees, seed: state.seed,
      answers: state.rows.map(row => row.status === 'answered' ? row.text : null)});
    if (state.phase === 'collecting') {
      await checkpoint(() => {
        for (const index of blind.emptyIndexes) state.rows[index] = {status: 'failed', code: 'EMPTY_ANSWER'};
        const votes = blind.input.candidates.reduce((count, idea) => count + idea.count, 0);
        if (votes < policy.quorum) finishFailed(state, 'NO_QUORUM');
        else state.phase = 'synthesizing';
      });
    }
    const candidates = blind.input.candidates;
    const limits = turnLimits(policy, 'leader');
    while (state.phase === 'synthesizing') {
      active();
      const prompt = leaderPrompt(blind.input, state.schemaFailures > 0);
      const ready = await checkpoint(() => {
        if (signal.aborted) return false;
        if (!fitsPrompt(prompt, limits)) finishFailed(state, 'LEADER_PROMPT_LIMIT');
        else if (!reserve(state, limits, false)) finishFailed(state, 'LEADER_BUDGET');
        return !terminal(state);
      });
      if (!ready) { active(); break; }
      active();
      let output;
      try {
        output = await runTurn({adapter: request => leaderAdapter()(request), prompt,
          limits, signal, timeoutMs: policy.leaderTimeoutMs, timers});
      } catch (e) {
        if (!turnErrors.has(e.code)) throw e;
        active();
        await checkpoint(() => finishFailed(state, 'LEADER_' + e.code));
        break;
      }
      active();
      let recommendation;
      try {
        recommendation = validateRecommendation(output, candidates);
      } catch (e) {
        if (e.code !== 'SCHEMA') throw e;
        await checkpoint(() => {
          if (++state.schemaFailures > policy.schemaRetries) finishFailed(state, 'LEADER_SCHEMA');
        });
        continue;
      }
      await checkpoint(() => {
        state.phase = 'completed';
        // The owner sees each answer as written. blindText is what the leader judged.
        state.result = {...recommendation,
          candidates: candidates.map(({label, text, count}) => ({
            label, text: blind.originals[label], blindText: text, count, sources: blind.sources[label],
          }))};
      });
    }
  } catch (e) {
    if (e.code !== 'CANCELLED' && e.code !== 'ACCOUNT_CHANGED') throw e;
    if (!terminal(state)) await checkpoint(() => { state.phase = 'cancelled'; });
    guard();
  }
}

function createIdeaThinking({store, currentAccount, resolveEmployee, resolveLeader, timers,
  createSeed = () => randomBytes(32).toString('hex')}) {
  async function execute(args, start) {
    const memberId = args.account?.memberId;
    const generation = args.account?.generation;
    if (typeof memberId !== 'string' || !Number.isSafeInteger(generation) || generation < 0) throw error('ACCOUNT_CHANGED');
    const account = Object.freeze({memberId, generation});
    const loginSignal = currentAccount()?.signal;
    function guard() {
      const live = currentAccount();
      if (live?.memberId !== memberId || live.generation !== generation || loginSignal?.aborted
          || !(loginSignal instanceof AbortSignal) || live.signal !== loginSignal) throw error('ACCOUNT_CHANGED');
    }
    guard();
    const signal = args.signal === undefined ? loginSignal : AbortSignal.any([loginSignal, args.signal]);
    const spec = start ? makeSpec(args) : null;
    const result = await store.withSession(memberId, args.sessionId, async ({load, save}) => {
      const existing = await load();
      guard();
      if (start && existing) throw error('ALREADY_EXISTS');
      if (!start && !existing) throw error('SESSION_NOT_FOUND');
      const state = existing ?? freshSession(spec, createSeed());
      if (state.version !== 1) throw error('STATE_VERSION');
      if (!['collecting', 'synthesizing', 'cancelled', 'completed', 'failed'].includes(state.phase)) throw error('INVALID_STATE');
      const checkpoint = checkpoints(state, save);
      if (start) await save(state);
      if (!terminal(state)) {
        await runSession({state, checkpoint, signal, guard, timers,
          employeeAdapter: employee => { guard(); return resolveEmployee(account, structuredClone(employee)); },
          leaderAdapter: () => { guard(); return resolveLeader(account); }});
      }
      guard();
      return publicResult(state);
    });
    guard(); // Recheck delivery after releasing the session lock.
    return result;
  }
  return {start: args => execute(args, true), resume: args => execute(args, false)};
}

module.exports = {createIdeaThinking};
