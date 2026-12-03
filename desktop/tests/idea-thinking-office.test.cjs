'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createIdeaOffice} = require('../src/idea-thinking-office.cjs');
const {createIdeaStore} = require('../src/idea-thinking-store.cjs');
const {makeSpec} = require('../src/idea-thinking-policy.cjs');

const original = {synk_user_id: 'member01', sessionGeneration: 1};
const other = {synk_user_id: 'member02', sessionGeneration: 2};
const employees = [
  {id: 'researcher', name: '서희', model: 'model-red'},
  {id: 'planner', name: '지수', model: 'model-blue'},
];
const result = value => ({value, usage: {inputTokens: 10, outputTokens: 10, costMicros: 0}});
const recommendation = candidates => ({
  consensus: ['같은 목표'], conflicts: [], risks: ['일정 지연'],
  firstChoice: {label: candidates[0].label, reason: '효과가 빨리 나타납니다.'},
  rejected: candidates.slice(1).map(({label}) => ({label, reason: '준비 시간이 깁니다.'})),
});

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(__dirname, '.idea-office-'));
  const f = {
    root, current: original, allowed: true, setups: 0, calls: [], leaders: 0,
    policy: {concurrency: 1}, employee: async employee => employee.id === 'researcher' ? '서점에서 시연' : '모임에서 시연',
    leader: async prompt => recommendation(prompt.candidates),
  };
  const opened = [];
  let changed = Promise.withResolvers();
  f.create = () => {
    const service = createIdeaOffice({
      userData: root, current: () => f.current, authorized: a => f.authorize ? f.authorize(a) : f.allowed,
      changed: () => {const prior = changed; changed = Promise.withResolvers(); prior.resolve();},
      providers: async (account, signal) => {
        assert.equal(account.synk_user_id, f.current.synk_user_id);
        f.setups++;
        await f.preflight?.(account, signal);
        return {
          employees, policy: f.policy, providerVersion: f.providerVersion,
          resolveEmployee: (a, employee) => {
            f.selecting?.();
            return async req => {
              assert.deepEqual(a, account);
              f.calls.push(employee.id);
              return result(await f.employee(employee, req));
            };
          },
          resolveLeader: a => async req => {
            assert.deepEqual(a, account);
            f.leaders++;
            return result(await f.leader(req.prompt, req.signal));
          },
        };
      },
    });
    opened.push(service);
    return service;
  };
  f.wait = async (service, predicate) => {
    for (;;) {
      const next = changed.promise;
      const view = await service.snapshot(f.current);
      assert.equal(view.ok, true, JSON.stringify(view));
      if (predicate(view)) return view;
      if (view.phase === 'failed') assert.fail(JSON.stringify(view));
      await next;
    }
  };
  f.disk = createIdeaStore(path.join(root, 'OfficeIdeaThinking'));
  t.after(async () => {
    await Promise.all(opened.map(service => service.close()));
    await fs.rm(root, {recursive: true, force: true});
  });
  return f;
}

test('idle snapshot is read only and never prepares an AI', async t => {
  const f = await fixture(t);
  const service = f.create();
  const view = await service.snapshot(original);
  assert.deepEqual([view.ok, view.phase, view.active, view.total, view.answered], [true, 'idle', false, 0, 0]);
  assert.deepEqual(await fs.readdir(f.root), []);
  assert.equal(f.setups, 0);
  assert.deepEqual(await service.resume(original), {ok: false, code: 'SESSION_NOT_FOUND'});
});

test('진행 조회는 잠금을 가진 앱에서만 디스크 재조회 없이 저장된 상태를 반환한다', async t => {
  const f = await fixture(t);
  const service = f.create();
  const observer = f.create();
  const waiting = Promise.withResolvers();
  f.leader = async (prompt, signal) => {
    waiting.resolve();
    return new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}));
  };
  await service.start(original, '추천 진행 확인');
  await waiting.promise;
  const read = fs.readFile.bind(fs);
  let reads = 0;
  t.mock.method(fs, 'readFile', (...args) => {
    if (path.basename(args[0]) === 'snapshot.json') reads++;
    return read(...args);
  });
  let checks = 0;
  f.authorize = () => { checks++; return true; };
  for (let i = 0; i < 10; i++) {
    const status = await service.snapshot(original);
    assert.equal(status.answered, 2);
    assert.equal(status.active, true);
    status.team.length = 0;
  }
  assert.equal(reads, 0);
  assert.equal(checks, 20, '매번 반환 직전까지 회원 권한을 확인한다');
  assert.equal((await service.snapshot(original)).team.length, 2);
  assert.equal((await observer.snapshot(original)).answered, 2);
  assert.ok(reads >= 2, '다른 인스턴스는 최신 인덱스와 세션 파일을 읽는다');
  await service.cancel(original);
  reads = 0;
  assert.equal((await service.snapshot(original)).phase, 'cancelled');
  assert.ok(reads >= 2);
  f.leader = async prompt => recommendation(prompt.candidates);
  assert.ok((await observer.start(original, '다른 창에서 새로 연 회의')).ok);
  await f.wait(observer, status => !status.active && status.phase === 'completed');
  assert.equal((await service.snapshot(original)).topic, '다른 창에서 새로 연 회의');
});

test('starting returns before inference finishes and hides answers during synthesis', async t => {
  const f = await fixture(t);
  const service = f.create();
  const started = Promise.withResolvers();
  const answer = Promise.withResolvers();
  f.leader = async prompt => {started.resolve(prompt); await answer.promise; return recommendation(prompt.candidates);};
  const opening = await service.start(original, '첫 행사 소개');
  assert.equal(opening.active, true);
  await started.promise;
  const current = await service.snapshot(original);
  assert.deepEqual([current.topic, current.phase, current.answered, current.total], ['첫 행사 소개', 'synthesizing', 2, 2]);
  assert.deepEqual(current.team.map(person => person.name), ['서희', '지수']);
  assert.equal(current.result, null);
  assert.doesNotMatch(JSON.stringify(current), /서점에서 시연|모임에서 시연|"sources"|"candidates"/);
  assert.doesNotMatch(JSON.stringify(await started.promise), /서희|지수|model-red|model-blue/);
  assert.equal((await service.start(original, '겹치는 주제')).code, 'SESSION_BUSY');
  answer.resolve();
  const complete = await f.wait(service, v => !v.active && v.phase === 'completed');
  assert.deepEqual(complete.result.candidates.flatMap(c => c.sources.map(s => s.name)).sort(), ['서희', '지수']);
  assert.equal(complete.result.rejected.length, 1);
  await service.close();
  const reopened = f.create();
  assert.deepEqual(await reopened.snapshot(original), complete);
  assert.deepEqual(await reopened.resume(original), complete);
  assert.equal(f.setups, 1);
});

test('closing while collecting and reopening reuses only the completed employee answer', async t => {
  const f = await fixture(t);
  const first = f.create();
  const waiting = Promise.withResolvers();
  f.employee = async (employee, {signal}) => {
    if (employee.id === 'researcher') return '시범 운영 결과를 비교한다';
    waiting.resolve(signal);
    return new Promise(resolve => signal.addEventListener('abort', () => resolve('late'), {once: true}));
  };
  assert.ok((await first.start(original, '시범 운영')).ok);
  const signal = await waiting.promise;
  await first.close();
  assert.ok(signal.aborted);
  f.current = {...original, sessionGeneration: 3};
  f.employee = async () => '활용 빈도를 조사한다';
  const second = f.create();
  const saved = await second.snapshot(f.current);
  assert.deepEqual([saved.phase, saved.active, saved.answered], ['cancelled', false, 1]);
  assert.ok((await second.resume(f.current)).active);
  await f.wait(second, v => !v.active && v.phase === 'completed');
  assert.deepEqual(f.calls, ['researcher', 'planner', 'planner']);
  assert.equal(f.leaders, 1);
});

test('logout immediately aborts a provider and isolates both the new account and the old generation', async t => {
  const f = await fixture(t);
  const service = f.create();
  const started = Promise.withResolvers();
  f.employee = async (_employee, {signal}) => {
    started.resolve(signal);
    return new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}));
  };
  assert.ok((await service.start(original, '개인 주제')).ok);
  const signal = await started.promise;
  f.current = other;
  service.loginChanged();
  assert.equal(signal.aborted, true);
  assert.deepEqual(await service.snapshot(original), {ok: false, code: 'ACCOUNT_CHANGED'});
  assert.equal((await service.snapshot(other)).phase, 'idle');
  await service.close();
  f.current = {...original, sessionGeneration: 4};
  const next = f.create();
  assert.equal((await next.snapshot(f.current)).topic, '개인 주제');
  assert.deepEqual(await next.resume(original), {ok: false, code: 'ACCOUNT_CHANGED'});
});

test('invalid topic and denied accounts cannot create a durable intent or dispatch', async t => {
  const f = await fixture(t);
  const service = f.create();
  assert.equal((await service.start(original, '   ')).code, 'INVALID_SPEC');
  f.allowed = false;
  assert.equal((await service.start(original, '허용되지 않음')).code, 'NOT_ALLOWED');
  assert.equal((await service.snapshot(original)).code, 'NOT_ALLOWED');
  assert.equal(f.setups, 0);
  assert.deepEqual(await fs.readdir(f.root), []);
});

test('a recorded start survives loss of the process before the first engine checkpoint', async t => {
  const f = await fixture(t);
  f.providerVersion = 'd'.repeat(64);
  const spec = makeSpec({topic: '첫 체크포인트 이전', employees});
  await f.disk.withSession(original.synk_user_id, 'office-current', tx => tx.save({sessionId: 'interrupted', spec}));
  const reopened = f.create();
  const initial = await reopened.snapshot(original);
  assert.deepEqual([initial.topic, initial.phase, initial.active], [spec.topic, 'collecting', false]);
  assert.equal((await reopened.cancel(original)).phase, 'cancelled');
  assert.equal((await reopened.snapshot(original)).phase, 'cancelled');
  assert.equal((await reopened.resume(original)).active, true);
  const complete = await f.wait(reopened, v => !v.active && v.phase === 'completed');
  assert.equal(complete.topic, spec.topic);
  assert.equal((await f.disk.readSession(original.synk_user_id, 'office-current')).providerVersion, f.providerVersion);
  assert.equal(f.calls.length, 2);
});

test('cancel during synthesis retains both answers and reruns only the leader', async t => {
  const f = await fixture(t);
  const service = f.create();
  const started = Promise.withResolvers();
  f.leader = async (_prompt, signal) => {
    started.resolve(signal);
    return new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}));
  };
  assert.ok((await service.start(original, '팀장 중단')).ok);
  const signal = await started.promise;
  const paused = await service.cancel(original);
  assert.deepEqual([paused.phase, paused.active, paused.answered], ['cancelled', false, 2]);
  assert.ok(signal.aborted);
  f.leader = async prompt => recommendation(prompt.candidates);
  await service.resume(original);
  await f.wait(service, v => !v.active && v.phase === 'completed');
  assert.equal(f.calls.length, 2);
  assert.equal(f.leaders, 2);
});

for (const originalVersion of ['a'.repeat(64), undefined]) {
  test(`재개 시 다른 모델의 응답을 기존 답과 섞지 않는다 (기존 버전 기록 ${!!originalVersion})`, async t => {
    const f = await fixture(t);
    f.providerVersion = originalVersion;
    const first = f.create();
    const pending = Promise.withResolvers();
    f.employee = async (employee, {signal}) => {
      if (employee.id === 'researcher') return '첫 번째 직원의 저장된 의견';
      pending.resolve();
      return new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}));
    };
    await first.start(original, '모델 교체 중에 다시 열기');
    await pending.promise;
    await first.close();
    const reopened = f.create();
    const before = await reopened.snapshot(original);
    const calls = f.calls.length;
    f.providerVersion = 'b'.repeat(64);
    assert.deepEqual(await reopened.resume(original), {ok:false, code:'LOCAL_MODEL_CHANGED'});
    assert.deepEqual(await reopened.snapshot(original), before);
    assert.equal(before.answered, 1);
    assert.equal(f.calls.length, calls);
    assert.equal(f.leaders, 0);
    if (originalVersion) {
      f.providerVersion = originalVersion;
      f.employee = async () => '두 번째 직원의 새 의견';
      assert.ok((await reopened.resume(original)).ok);
      const done = await f.wait(reopened, v => !v.active && v.phase === 'completed');
      f.providerVersion = 'c'.repeat(64);
      assert.deepEqual(await reopened.resume(original), done);
      assert.equal(f.calls.length, calls + 1);
    }
  });
}

test('a new topic retains the previous completed session in member storage', async t => {
  const f = await fixture(t);
  const service = f.create();
  assert.ok((await service.start(original, '지난 주제')).ok);
  await f.wait(service, v => !v.active && v.phase === 'completed');
  const previous = await f.disk.readSession(original.synk_user_id, 'office-current');
  assert.ok((await service.start(original, '다음 주제')).ok);
  const complete = await f.wait(service, v => !v.active && v.phase === 'completed');
  assert.equal(complete.topic, '다음 주제');
  const saved = await f.disk.readSession(original.synk_user_id, previous.sessionId);
  assert.equal(saved.phase, 'completed');
  assert.equal(saved.spec.topic, '지난 주제');
});

test('another service cannot replace or resume the current live run', async t => {
  const f = await fixture(t);
  const first = f.create();
  const second = f.create();
  const started = Promise.withResolvers();
  f.employee = async (_employee, {signal}) => {
    started.resolve();
    return new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}));
  };
  assert.ok((await first.start(original, '원래 주제')).ok);
  await started.promise;
  assert.equal((await second.snapshot(original)).topic, '원래 주제');
  assert.equal((await second.resume(original)).code, 'SESSION_BUSY');
  assert.equal((await second.start(original, '겹치는 주제')).code, 'SESSION_BUSY');
  assert.deepEqual(f.calls, ['researcher']);
  await first.cancel(original);
  assert.equal((await second.snapshot(original)).phase, 'cancelled');
});

test('cancelling during worker permission checks keeps the full inference budget for resume', async t => {
  const f = await fixture(t);
  const service = f.create();
  const checking = Promise.withResolvers();
  const allowed = Promise.withResolvers();
  let selected = false;
  f.selecting = () => { selected = true; };
  f.authorize = () => {
    if (selected) {
      selected = false;
      checking.resolve();
      return allowed.promise;
    }
    return true;
  };
  assert.ok((await service.start(original, '예약 복구')).ok);
  await checking.promise;
  try {
    assert.equal((await service.cancel(original)).phase, 'cancelled');
    const record = await f.disk.readSession(original.synk_user_id, 'office-current');
    const state = await f.disk.readSession(original.synk_user_id, record.sessionId);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(state.reserved, {tokens: 0, costMicros: 0});
  } finally {
    allowed.resolve(true);
  }
});

test('cancel while preparing the model aborts the lookup and never dispatches inference', async t => {
  const f = await fixture(t);
  const service = f.create();
  const checking = Promise.withResolvers();
  f.preflight = (_account, signal) => new Promise((_resolve, reject) => {
    checking.resolve();
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {code: 'CANCELLED'})), {once: true});
  });
  const starting = service.start(original, '취소될 준비');
  await checking.promise;
  assert.deepEqual((await service.snapshot(original)).active, true);
  const cancelled = await service.cancel(original);
  assert.deepEqual(await starting, {ok: false, code: 'CANCELLED'});
  assert.equal(cancelled.active, false);
  assert.deepEqual(f.calls, []);
});

test('close waits for an in-flight start intent to commit before allowing process exit', async t => {
  const f = await fixture(t);
  const service = f.create();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const originalRename = fs.rename.bind(fs);
  let held = false;
  t.mock.method(fs, 'rename', async (...args) => {
    if (!held && path.basename(args[1]) === 'snapshot.json') {
      held = true;
      entered.resolve();
      await release.promise;
    }
    return originalRename(...args);
  });
  const starting = service.start(original, '저장 중 종료');
  await entered.promise;
  let stopped = false;
  const closing = service.close().then(() => { stopped = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  release.resolve();
  await closing;
  assert.equal((await starting).code, 'ACCOUNT_CHANGED');
  assert.deepEqual(f.calls, []);
  const reopened = f.create();
  assert.equal((await reopened.snapshot(original)).topic, '저장 중 종료');
});

test('same-generation permission revocation during a completed snapshot read withholds the result', async t => {
  const f = await fixture(t);
  const service = f.create();
  assert.ok((await service.start(original, '회원의 주제')).ok);
  await f.wait(service, state => state.phase === 'completed' && !state.active);
  const read = fs.readFile.bind(fs);
  t.mock.method(fs, 'readFile', async (...args) => {
    const data = await read(...args);
    if (path.basename(args[0]) === 'snapshot.json') f.allowed = false;
    return data;
  });
  assert.deepEqual(await service.snapshot(original), {ok: false, code: 'NOT_ALLOWED'});
});

async function offlineRun(f) {
  const sessionId = 'unfinished';
  const spec = makeSpec({topic: '중단된 주제', employees});
  const owner = original.synk_user_id;
  await f.disk.withSession(owner, 'office-current', tx => tx.save({sessionId, spec}));
  await f.disk.withSession(owner, sessionId, tx => tx.save({
    version: 1, spec, phase: 'collecting', rows: employees.map(() => ({status: 'pending'})),
    schemaFailures: 0, reserved: {tokens: 0, costMicros: 0}, result: null, failure: null,
  }));
  return sessionId;
}

test('revocation during an offline cancel read leaves the stored run unchanged', async t => {
  const f = await fixture(t);
  const sessionId = await offlineRun(f);
  const service = f.create();
  const read = fs.readFile.bind(fs);
  t.mock.method(fs, 'readFile', async (...args) => {
    const data = await read(...args);
    if (path.basename(args[0]) === 'snapshot.json') f.allowed = false;
    return data;
  });
  assert.deepEqual(await service.cancel(original), {ok: false, code: 'NOT_ALLOWED'});
  assert.equal((await f.disk.readSession(original.synk_user_id, sessionId)).phase, 'collecting');
});

test('close waits for an offline cancellation to publish its checkpoint', async t => {
  const f = await fixture(t);
  await offlineRun(f);
  const service = f.create();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, 'rename', async (...args) => {
    entered.resolve();
    await release.promise;
    return rename(...args);
  });
  const cancelling = service.cancel(original);
  await entered.promise;
  let done = false;
  const closing = service.close().then(() => { done = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(done, false);
  release.resolve();
  await Promise.all([cancelling, closing]);
  assert.equal((await f.create().snapshot(original)).phase, 'cancelled');
});

test('a pending start permission lookup cannot hold cancellation hostage', async t => {
  const f = await fixture(t);
  const service = f.create();
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let first = true;
  f.authorize = () => {
    if (!first) return true;
    first = false;
    started.resolve();
    return release.promise;
  };
  const starting = service.start(original, '권한 확인 중 취소');
  await started.promise;
  try {
    assert.equal((await service.cancel(original)).active, false);
    assert.deepEqual(await starting, {ok: false, code: 'CANCELLED'});
    assert.deepEqual(f.calls, []);
  } finally {
    release.resolve(true);
  }
});

test('a defect without an error code is logged in the main process and only the general code crosses IPC', async t => {
  const f = await fixture(t);
  const service = f.create();
  const warned = [];
  t.mock.method(console, 'warn', (...args) => warned.push(args.join(' ')));
  f.preflight = () => { throw new TypeError('private detail /Users/someone/topic.txt'); };
  const answer = await service.start(original, '고장 난 준비');
  assert.deepEqual(answer, {ok: false, code: 'IDEA_ERROR'});
  assert.equal(warned.length, 1);
  assert.match(warned[0], /TypeError: private detail/);
  // A coded refusal is expected and stays out of the log.
  f.preflight = () => { throw Object.assign(new Error('denied'), {code: 'NOT_ALLOWED'}); };
  assert.deepEqual(await service.start(original, '거절된 준비'), {ok: false, code: 'NOT_ALLOWED'});
  assert.equal(warned.length, 1);
});
