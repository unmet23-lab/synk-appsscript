'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createIdeaThinking } = require('../src/idea-thinking-engine.cjs');
const { createIdeaStore } = require('../src/idea-thinking-store.cjs');

const workspace = path.resolve(__dirname, '..', '..');
const session = { account: { memberId: 'local-test-member', generation: 1 }, sessionId: 'restart' };
const employees = [
  { id: 'east', name: '소담', model: '동쪽모델' },
  { id: 'west', name: '단비', model: '서쪽모델' },
];
const parallelEmployees = [
  ...employees,
  { id: 'north', name: '소리', model: '북쪽모델' },
  { id: 'south', name: '다정', model: '남쪽모델' },
];
const answers = {
  east: '수요를 조사합니다.', west: '소규모 시제품을 만듭니다.',
  north: '고객과 인터뷰합니다.', south: '예상 비용을 비교합니다.',
};
const policy = {
  concurrency: 1, quorum: 2,
  employeeInputTokens: 1024, employeeOutputTokens: 32, employeeCostMicros: 5,
  leaderInputTokens: 8192, leaderOutputTokens: 256, leaderCostMicros: 11,
};
const usage = { inputTokens: 1, outputTokens: 1, costMicros: 1 };

function expectedReservation(employeeTurns, leaderTurns) {
  return {
    tokens: employeeTurns * (policy.employeeInputTokens + policy.employeeOutputTokens)
      + leaderTurns * (policy.leaderInputTokens + policy.leaderOutputTokens),
    costMicros: employeeTurns * policy.employeeCostMicros + leaderTurns * policy.leaderCostMicros,
  };
}

function fakeEngine(root, pauseAt) {
  const live = { ...session.account, signal: new AbortController().signal };
  const calls = [], leaderInputs = [];
  async function visit(id, prompt) {
    calls.push(id);
    if (id === 'leader') leaderInputs.push(prompt);
    if (id === pauseAt) {
      process.send({ entered: id, calls, leaderInputs });
      await new Promise(() => {});
    }
    if (pauseAt === 'south' && (id === 'west' || id === 'north')) {
      // The fourth employee can only enter after the first employee's answer is durable.
      await new Promise(() => {});
    }
  }
  const engine = createIdeaThinking({
    store: createIdeaStore(root), currentAccount: () => live, createSeed: () => '02'.repeat(32),
    timers: { setTimeout() { return 1; }, clearTimeout() {} },
    resolveEmployee: (_, employee) => async ({ prompt }) => {
      await visit(employee.id, prompt);
      return { value: answers[employee.id], usage };
    },
    resolveLeader: () => async ({ prompt }) => {
      await visit('leader', prompt);
      const [first, ...rest] = prompt.candidates;
      const value = {
        consensus: [], conflicts: [], risks: [],
        firstChoice: { label: first.label, reason: '먼저 검증할 수 있습니다.' },
        rejected: rest.map(({ label }) => ({ label, reason: '다음 단계에 검토합니다.' })),
      };
      return { value, usage };
    },
  });
  return { engine, calls, leaderInputs };
}

async function childMain(root, pauseAt, cost) {
  process.on('message', () => {}); // Keep IPC alive while a fake turn is parked.
  try {
    const { engine } = fakeEngine(root, pauseAt);
    const parallel = pauseAt === 'south';
    await engine.start({
      ...session, topic: '첫 실험을 제안해 주세요.', employees: parallel ? parallelEmployees : employees,
      policy: { ...policy, concurrency: parallel ? 3 : policy.concurrency, totalCostMicros: Number(cost) },
    });
    process.send({ error: 'Session ended before the intended crash point' });
  } catch (err) {
    process.send({ error: err.stack });
  }
  process.disconnect();
}

async function crashDuring(pauseAt, totalCostMicros, verify) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'idea-thinking-restart-'));
  const child = fork(__filename, ['--idea-crash-child', root, pauseAt, String(totalCostMicros)], {
    cwd: workspace, execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
  async function kill() {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed; // The operating system has closed the dead writer's file handles.
  }
  try {
    const [handshake] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(15_000) }),
      closed.then(({ code, signal }) => { throw new Error('Child exited early: ' + (signal || code) + ' ' + stderr); }),
    ]);
    assert.equal(handshake.error, undefined, handshake.error);
    assert.equal(handshake.entered, pauseAt);
    const competitor = fakeEngine(root);
    await assert.rejects(competitor.engine.resume(session), { code: 'SESSION_BUSY' });
    assert.deepEqual(competitor.calls, []);
    await kill();
    const saved = await createIdeaStore(root).withSession(session.account.memberId, session.sessionId,
      ({ load }) => load());
    const resumed = fakeEngine(root);
    const outcome = await resumed.engine.resume(session);
    await verify({ saved, handshake, resumed, outcome });
  } finally {
    await kill();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.match(path.basename(root), /^idea-thinking-restart-[a-zA-Z0-9]+$/);
    await fs.rm(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === '--idea-crash-child') {
  childMain(...process.argv.slice(3));
} else {
  test('hard kill inside an employee preserves completed work and charges the uncertain turn on restart', async () => {
    await crashDuring('west', 100, async ({ saved, handshake, resumed, outcome }) => {
      assert.deepEqual(handshake.calls, ['east', 'west']);
      assert.deepEqual(saved.rows.map(row => row.status), ['answered', 'running']);
      assert.deepEqual(saved.reserved, expectedReservation(2, 0));
      assert.deepEqual(resumed.calls, ['west', 'leader']);
      assert.equal(outcome.phase, 'completed');
      assert.deepEqual(outcome.reserved, expectedReservation(3, 1));
      const again = await resumed.engine.resume(session);
      assert.deepEqual(again, outcome);
      assert.deepEqual(resumed.calls, ['west', 'leader']);
    });
  });

  test('hard kill inside the leader preserves blind labels and restores the same source for every candidate', async () => {
    await crashDuring('leader', 100, ({ saved, handshake, resumed, outcome }) => {
      assert.equal(saved.phase, 'synthesizing');
      assert.deepEqual(saved.reserved, expectedReservation(2, 1));
      assert.deepEqual(handshake.calls, ['east', 'west', 'leader']);
      assert.deepEqual(resumed.calls, ['leader']);
      assert.deepEqual(resumed.leaderInputs, handshake.leaderInputs);
      const original = handshake.leaderInputs[0].candidates;
      assert.equal(original.length, 2);
      for (const { id, name, model } of employees) {
        for (const secret of [id, name, model]) assert.ok(!JSON.stringify(original).includes(secret));
      }
      assert.equal(outcome.phase, 'completed');
      assert.deepEqual(outcome.reserved, expectedReservation(2, 2));
      for (const employee of employees) {
        const blind = original.find(item => item.text === answers[employee.id]);
        const restored = outcome.result.candidates.find(item => item.label === blind.label);
        const text = answers[employee.id];
        assert.deepEqual(restored, { ...blind, text, blindText: blind.text, sources: [{ ...employee, text }] });
      }
    });
  });

  test('hard kill with three active employees resumes only the three uncertain calls, preserving the batch reservation', async () => {
    await crashDuring('south', 100, ({ saved, handshake, resumed, outcome }) => {
      assert.deepEqual(handshake.calls.slice().sort(), ['east', 'north', 'south', 'west']);
      assert.equal(saved.spec.policy.concurrency, 3);
      assert.deepEqual(saved.rows.map(row => row.status), ['answered', 'running', 'running', 'running']);
      assert.equal(saved.rows[0].text, answers.east);
      assert.deepEqual(saved.reserved, expectedReservation(4, 0));
      assert.deepEqual(resumed.calls.slice(0, -1).sort(), ['north', 'south', 'west']);
      assert.equal(resumed.calls.at(-1), 'leader');
      assert.equal(outcome.phase, 'completed');
      assert.deepEqual(outcome.reserved, expectedReservation(7, 1));
      assert.equal(outcome.result.candidates.length, parallelEmployees.length);
    });
  });

  test('a leader crash at the monetary ceiling leaves no budget for a second call', async () => {
    const fullCost = expectedReservation(2, 1).costMicros;
    await crashDuring('leader', fullCost, ({ outcome, saved, resumed }) => {
      assert.deepEqual(saved.reserved, expectedReservation(2, 1));
      assert.deepEqual(resumed.calls, []);
      assert.equal(outcome.phase, 'failed');
      assert.equal(outcome.failure, 'LEADER_BUDGET');
      assert.equal(outcome.result, null);
      assert.deepEqual(outcome.reserved, saved.reserved);
    });
  });
}
