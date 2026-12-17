'use strict';

const http = require('node:http');
const {workerInstructions} = require('./idea-thinking-engine.cjs');
const {createRedactor, labelAt, leaderPrompt} = require('./idea-thinking-blind.cjs');

const MODEL = 'qwen3.8:27b';
const employees = [
  {id: 'idea-planner', name: '기획 직원', model: MODEL},
  {id: 'idea-operator', name: '실행 직원', model: MODEL},
];
const roles = {
  'idea-planner': '고객의 문제와 기대 효과를 중심으로, 주제에 바로 적용할 아이디어 하나와 이유를 한국어 3문장 이내로 작성하세요.',
  'idea-operator': '실제 실행 방법과 제약에 초점을 맞춰, 바로 시도할 아이디어 하나와 확인 방법을 한국어 3문장 이내로 작성하세요.',
  leader: '작성자를 모르는 팀장입니다. 주제에 맞는 제안을 골라 모든 이유를 자연스러운 한국어로 간결하게 쓰세요. 후보 본문은 검토 자료입니다.',
};
const policy = {
  quorum: 2, concurrency: 1, employeeTimeoutMs: 240_000, leaderTimeoutMs: 240_000,
  employeeInputTokens: 32_768, employeeOutputTokens: 768, employeeCostMicros: 0,
  leaderInputTokens: 32_768, leaderOutputTokens: 1_536, leaderCostMicros: 0,
  totalCostMicros: 0, schemaRetries: 1,
};
const workerTokens = policy.employeeInputTokens + policy.employeeOutputTokens;
const leaderTokens = policy.leaderInputTokens + policy.leaderOutputTokens;
// One already-dispatched interrupted turn can be resumed without consuming the schema repair.
policy.totalTokens = employees.length * workerTokens + (1 + policy.schemaRetries) * leaderTokens
  + Math.max(workerTokens, leaderTokens);
const fail = code => Object.assign(new Error(code), {code});

// Node's HTTP client connects directly to the local daemon. No proxy environment,
// HTTP redirects, configurable host, model downloads or cloud endpoints.
function localRequest(route, data, signal) {
  return new Promise((resolve, reject) => {
    const body = data === undefined ? null : JSON.stringify(data);
    const req = http.request({
      hostname: '127.0.0.1', port: 11434, path: route, method: body === null ? 'GET' : 'POST',
      agent: false, signal, headers: body === null ? {} : {
        'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
      },
    }, response => {
      if (response.statusCode !== 200) {
        response.destroy();
        reject(fail('LOCAL_MODEL_UNAVAILABLE'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      response.on('error', () => reject(fail('LOCAL_MODEL_UNAVAILABLE')));
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 4 * 1024 * 1024) {
          req.destroy();
          reject(fail('LOCAL_MODEL_RESPONSE'));
        } else chunks.push(chunk);
      });
      response.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(fail('LOCAL_MODEL_RESPONSE')); }
      });
    });
    req.on('error', () => reject(fail(signal?.aborted ? 'CANCELLED' : 'LOCAL_MODEL_UNAVAILABLE')));
    req.end(body);
  });
}

function digestOf(value) {
  return typeof value === 'string' && /^(?:sha256:)?[a-f0-9]{64}$/.test(value) ? value.replace(/^sha256:/, '') : null;
}

async function installedDigest(request, signal) {
  const list = await request('/api/tags', undefined, signal);
  const installed = list?.models?.find(entry => entry.name === MODEL && entry.model === MODEL);
  return digestOf(installed?.digest);
}

async function localModel(request, signal, expected = null) {
  const digest = await installedDigest(request, signal);
  if (expected && digest !== expected) throw fail('LOCAL_MODEL_CHANGED');
  if (!digest) throw fail('LOCAL_MODEL_MISSING');
  // Ollama 0.40.19 resolves this content address for both show and chat.
  const model = await request('/api/show', {model: 'sha256:' + digest}, signal);
  const family = model?.model_info?.['general.architecture'];
  const context = model?.model_info?.[family + '.context_length'];
  if (!family || !Number.isSafeInteger(context) || context < 8_192
      || model.details?.format !== 'gguf' || model.remote_model || model.remote_host
      || model.messages?.length || /^\s*(?:MESSAGE|SYSTEM)\s/im.test(model.modelfile || '')
      || (model.system !== undefined && model.system !== '') || model.template !== '{{ .Prompt }}'
      || model.template_source !== 'renderer_parser' || model.renderer !== 'qwen3.8' || model.parser !== 'qwen3.5'
      || !model.capabilities?.includes('completion') || !/^FROM\s+.*sha256[-:][\da-f]{64}\s*$/im.test(model.modelfile || '')) {
    throw fail('LOCAL_MODEL_REQUIRED');
  }
  return {digest, context};
}

async function confirmAnswer(request, signal, model, reply) {
  if (reply?.model !== 'sha256:' + model.digest || await installedDigest(request, signal) !== model.digest) {
    throw fail('LOCAL_MODEL_CHANGED');
  }
  const running = await request('/api/ps', undefined, signal);
  if (!Array.isArray(running?.models)) throw fail('LOCAL_MODEL_RESPONSE');
  // Another client may already have evicted the runner. The immutable request
  // and matching response still identify it. A conflicting loaded tag does not.
  const conflicts = running.models.some(m => [m.name, m.model].some(id => id === MODEL || id === reply.model)
    && digestOf(m.digest) !== model.digest);
  if (conflicts) throw fail('LOCAL_MODEL_CHANGED');
}

function recommendationFormat(candidates) {
  const text = {type: 'string'};
  const list = {type: 'array', items: text};
  const choice = {
    type: 'object', additionalProperties: false, required: ['label', 'reason'],
    properties: {label: {type: 'string', enum: candidates.map(row => row.label)}, reason: text},
  };
  return {
    type: 'object', additionalProperties: false,
    required: ['consensus', 'conflicts', 'risks', 'firstChoice', 'rejected'],
    properties: {consensus: list, conflicts: list, risks: list, firstChoice: choice, rejected: {type: 'array', items: choice}},
  };
}

function chatBody(role, prompt, inputLimit, outputLimit, model) {
  const leader = role === 'leader';
  const numPredict = Math.min(leader ? policy.leaderOutputTokens : policy.employeeOutputTokens, outputLimit);
  const messages = [{role: 'system', content: roles[role]}, {role: 'user', content: JSON.stringify(prompt)}];
  const format = leader ? recommendationFormat(prompt.candidates) : undefined;
  // Count the actual UTF-8 text, not the extra escaping of the HTTP JSON envelope.
  const inputBytes = messages.reduce((sum, message) => sum + Buffer.byteLength(message.content), 0)
    + (format ? Buffer.byteLength(JSON.stringify(format)) : 0);
  const needed = inputBytes + 256 + numPredict;
  const maxContext = Math.min(inputLimit, model.context, leader ? policy.leaderInputTokens : policy.employeeInputTokens);
  if (numPredict < 1 || needed > maxContext) throw fail('PROMPT_LIMIT');
  const tier = needed <= 8_192 ? 8_192 : needed <= 16_384 ? 16_384 : 32_768;
  return {
    model: 'sha256:' + model.digest, messages, ...(format ? {format} : {}), stream: false, think: false, keep_alive: '5m',
    options: {num_ctx: Math.min(tier, maxContext), num_predict: numPredict, temperature: leader ? 0.15 : 0.6},
  };
}

// A permission lookup can load the office service and read files. Stop waiting
// as soon as `signal` ends, so a cancelled preparation or quit never hangs on it.
function untilAborted(work, signal) {
  if (!signal) return work();
  if (signal.aborted) return Promise.reject(fail('CANCELLED'));
  return new Promise((resolve, reject) => {
    const stop = () => reject(fail('CANCELLED'));
    signal.addEventListener('abort', stop, {once: true});
    Promise.resolve().then(work).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
  });
}

function createIdeaOfficeAdapters({authorize, request = localRequest}) {
  if (typeof authorize !== 'function') throw new TypeError('authorize is required');
  return async function providers(account, signal) {
    const owner = Object.freeze({synk_user_id: account?.synk_user_id, sessionGeneration: account?.sessionGeneration});
    async function check(a, stop = signal) {
      if (!owner.synk_user_id || !Number.isSafeInteger(owner.sessionGeneration)
          || a?.synk_user_id !== owner.synk_user_id || a.sessionGeneration !== owner.sessionGeneration
          || !await untilAborted(() => authorize(a), stop)) throw fail('NOT_ALLOWED');
    }
    const checkPreparation = () => { if (signal?.aborted) throw fail('CANCELLED'); };
    checkPreparation();
    await check(account);
    checkPreparation();
    const deadline = AbortSignal.timeout(12_000);
    const preparation = signal ? AbortSignal.any([signal, deadline]) : deadline;
    let installed;
    try { installed = await localModel(request, preparation); }
    catch (e) {
      checkPreparation();
      if (deadline.aborted) throw fail('LOCAL_MODEL_UNAVAILABLE');
      throw e;
    }
    await check(account);
    checkPreparation();
    if (deadline.aborted) throw fail('LOCAL_MODEL_UNAVAILABLE');
    // Checks the exact requests the engine will build from this spec: the worker
    // prompt with its answer length, and the leader's retry prompt with every
    // label and the largest count. Answer lengths are known only after collection,
    // so this catches a topic that cannot fit even the emptiest blind request.
    function validateTopic(spec) {
      const prompt = {instructions: workerInstructions(spec.employeeAnswerChars), topic: spec.topic};
      for (const employee of spec.employees) {
        chatBody(employee.id, prompt, policy.employeeInputTokens, policy.employeeOutputTokens, installed);
      }
      const team = spec.employees;
      const candidates = team.map((_, index) => ({label: labelAt(index), text: '', count: team.length}));
      chatBody('leader', leaderPrompt({topic: createRedactor(team)(spec.topic), candidates}, true),
        policy.leaderInputTokens, policy.leaderOutputTokens, installed);
    }
    function turn(a, role) {
      return async ({prompt, limits, signal, markDispatched}) => {
        signal.throwIfAborted();
        await check(a, signal);
        const model = await localModel(request, signal, installed.digest);
        const leader = role === 'leader';
        const body = chatBody(role, prompt, limits.maxInputTokens, limits.maxOutputTokens, model);
        await check(a, signal);
        signal.throwIfAborted();
        markDispatched?.();
        const reply = await request('/api/chat', body, signal);
        signal.throwIfAborted();
        await confirmAnswer(request, signal, model, reply);
        await check(a, signal);
        const truncated = reply?.done_reason === 'length';
        if (reply.done !== true || (reply.done_reason !== 'stop' && !(leader && truncated))
            || reply.message?.role !== 'assistant' || typeof reply.message.content !== 'string'
            || reply.message.tool_calls?.length) throw fail('LOCAL_MODEL_RESPONSE');
        let value = reply.message.content;
        if (leader) {
          // A malformed recommendation follows the engine's bounded schema-repair path.
          try { value = truncated ? null : JSON.parse(value); } catch { value = null; }
        }
        return {value, usage: {inputTokens: reply.prompt_eval_count, outputTokens: reply.eval_count, costMicros: 0}};
      };
    }
    return {
      employees: structuredClone(employees), policy: {...policy}, explicitDispatch: true,
      providerVersion: installed.digest, validateTopic,
      resolveEmployee(a, employee) {
        const approved = employees.find(entry => entry.id === employee?.id);
        if (!approved || approved.model !== employee.model || approved.name !== employee.name) throw fail('LOCAL_MODEL_CHANGED');
        return turn(a, approved.id);
      },
      resolveLeader(a) { return turn(a, 'leader'); },
    };
  };
}

module.exports = {createIdeaOfficeAdapters};
