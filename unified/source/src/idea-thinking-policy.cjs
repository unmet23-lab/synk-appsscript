'use strict';

const {createRedactor, labelAt, leaderPrompt} = require('./idea-thinking-blind.cjs');

const error = code => Object.assign(new Error(code), {code});

// Raw ceiling for one employee answer, checked before masking.
const ANSWER_MAX_BYTES = 65_536;
// The smallest share worth paying an employee for. A policy whose leader
// ceiling leaves less is rejected before the session exists, so no employee is
// billed for answers the leader could never read.
const ANSWER_MIN_BYTES = 256;
const PROMPT_MARGIN = 32;

// Costs are integer millionths of one currency unit, fixed for the whole session.
// The defaults admit the full roster of 26, one leader call and one schema retry:
// 26 × 10,000 + 2 × 120,000 = 500,000 and 26 × 5,120 + 2 × 135,168 = 403,456 tokens.
const POLICY_DEFAULTS = Object.freeze({
  quorum: 2,
  concurrency: 3,
  employeeTimeoutMs: 30_000,
  leaderTimeoutMs: 90_000,
  employeeInputTokens: 4_096,
  employeeOutputTokens: 1_024,
  employeeCostMicros: 10_000,
  leaderInputTokens: 131_072,
  leaderOutputTokens: 4_096,
  leaderCostMicros: 120_000,
  totalTokens: 410_000,
  totalCostMicros: 500_000,
  schemaRetries: 1,
});

function integer(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function configText(value, maxBytes) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > maxBytes) {
    throw error('INVALID_SPEC');
  }
  return value.trim();
}

// Escaped bytes a text occupies inside a JSON string, without the quotes.
function jsonTextBytes(text) {
  return Buffer.byteLength(JSON.stringify(text)) - 2;
}

function promptBytes(prompt) {
  return Buffer.byteLength(JSON.stringify(prompt)) + PROMPT_MARGIN;
}

// Every employee gets an equal share of the leader prompt. The empty prompt
// already holds the retry correction, the longest labels, the largest count
// and the topic with every maker and model at the widest tag. Grouping equal
// answers only removes slots, so masked answers within the share always fit
// the leader's input ceiling, retry included.
function answerShare(topic, team, policy) {
  const slots = team.map((_, index) => ({label: labelAt(index), text: '', count: team.length}));
  const empty = leaderPrompt({topic: createRedactor(team)(topic), candidates: slots}, true);
  const share = Math.floor((policy.leaderInputTokens - promptBytes(empty)) / team.length);
  if (!(share >= ANSWER_MIN_BYTES)) throw error('INVALID_SPEC');
  const bytes = Math.min(ANSWER_MAX_BYTES, share);
  // Hangul takes three UTF-8 bytes, and Korean prose uses about one output
  // token per character. Round the request so the instruction reads naturally.
  const chars = Math.max(1, Math.min(Math.floor(bytes / 4), Math.floor(policy.employeeOutputTokens * 3 / 4)));
  return {employeeAnswerMaxBytes: bytes, employeeAnswerChars: chars < 100 ? chars : chars - chars % 100};
}

function makeSpec({topic, employees, policy = {}}) {
  topic = configText(topic, 8192);
  if (!Array.isArray(employees) || employees.length < 2 || employees.length > 26) throw error('INVALID_SPEC');
  const ids = new Set();
  const team = Array.from(employees, employee => {
    if (!employee || typeof employee.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(employee.id)
        || ids.has(employee.id)) throw error('INVALID_SPEC');
    ids.add(employee.id);
    const {id, name, model, aliases = [], timeoutMs} = employee;
    if (!Array.isArray(aliases) || aliases.length > 16) throw error('INVALID_SPEC');
    const row = {id, name: configText(name, 192), model: configText(model, 192),
      aliases: Array.from(aliases, alias => configText(alias, 192))};
    if (timeoutMs !== undefined) {
      if (!integer(timeoutMs, 1, 600_000)) throw error('INVALID_SPEC');
      row.timeoutMs = timeoutMs;
    }
    return row;
  });
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)
      || Object.keys(policy).some(key => !Object.hasOwn(POLICY_DEFAULTS, key))) throw error('INVALID_SPEC');
  const p = {...POLICY_DEFAULTS, ...policy};
  const ranges = {
    concurrency: [1, 26], quorum: [1, team.length], schemaRetries: [0, 2],
    employeeTimeoutMs: [1, 600_000], leaderTimeoutMs: [1, 600_000],
    employeeInputTokens: [1, 65_536], leaderInputTokens: [1, 262_144],
    employeeOutputTokens: [1, 16_384], leaderOutputTokens: [1, 16_384],
    employeeCostMicros: [0, 1_000_000_000], leaderCostMicros: [0, 1_000_000_000],
    totalTokens: [0, 10_000_000], totalCostMicros: [0, 1_000_000_000],
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (!integer(p[key], min, max)) throw error('INVALID_SPEC');
  }
  return {topic, employees: team, policy: p, ...answerShare(topic, team, p)};
}

function turnLimits(policy, role) {
  return {
    maxInputTokens: policy[role + 'InputTokens'],
    maxOutputTokens: policy[role + 'OutputTokens'],
    maxCostMicros: policy[role + 'CostMicros'],
  };
}

function fitsPrompt(prompt, limits) {
  // Local UTF-8 envelope check. The transport must enforce its exact tokenizer,
  // protocol overhead, hidden tokens and monetary ceiling before dispatch.
  return promptBytes(prompt) <= limits.maxInputTokens;
}

function canReserve(state, limits, keepForLeader) {
  const {policy} = state.spec;
  const tokens = limits.maxInputTokens + limits.maxOutputTokens;
  const heldTokens = keepForLeader ? policy.leaderInputTokens + policy.leaderOutputTokens : 0;
  const heldCost = keepForLeader ? policy.leaderCostMicros : 0;
  return state.reserved.tokens + tokens + heldTokens <= policy.totalTokens
    && state.reserved.costMicros + limits.maxCostMicros + heldCost <= policy.totalCostMicros;
}

function reserve(state, limits, keepForLeader) {
  if (!canReserve(state, limits, keepForLeader)) return false;
  state.reserved.tokens += limits.maxInputTokens + limits.maxOutputTokens;
  state.reserved.costMicros += limits.maxCostMicros;
  return true;
}

module.exports = {
  error, makeSpec, POLICY_DEFAULTS, ANSWER_MAX_BYTES, ANSWER_MIN_BYTES, turnLimits, fitsPrompt, promptBytes, jsonTextBytes,
  answerShare, canReserve, reserve,
};
