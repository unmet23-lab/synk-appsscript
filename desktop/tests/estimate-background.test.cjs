'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createBackgroundEstimateService } = require('../src/estimate-background.cjs');
const { openVault } = require('../src/estimate-store.cjs');
const { address, password } = require('../tools/estimate-first-scan-fixture.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-worker-test-'));
  const calls = [];
  const services = [];
  // The test token is local to this synthetic vault. The service still encrypts every DB row.
  let syntheticKey;
  const safe = {
    isEncryptionAvailable: () => true,
    encryptString: value => { calls.push('wrap'); syntheticKey = value; return Buffer.from('synthetic-token'); },
    decryptString: token => { calls.push('unwrap'); assert.equal(token.toString(), 'synthetic-token'); return syntheticKey; },
  };
  t.after(async () => {
    await Promise.all(services.map(service => service.close()));
    fs.rmSync(root, { recursive:true, force:true, maxRetries:3 });
  });
  function open(overrides = {}) {
    const service = createBackgroundEstimateService({
      root, owner:'fixture-owner', safe, isCurrent:() => true, readConfig:async () => ({}),
      openExternal:() => assert.fail('No external action in this test'), ...overrides,
    });
    services.push(service);
    return service;
  }
  return { open, calls, vault:() => openVault({ root, owner:'fixture-owner', safe }) };
}

test('견적 작업 스레드는 새 금고와 기존 금고 모두 기기의 보호 저장소로 연다', async t => {
  const { open, calls } = fixture(t);
  const first = open();
  const snapshot = await first.snapshot();
  assert.deepEqual(snapshot.data.boxes, []);
  assert.deepEqual(snapshot.data.capabilities.readyProviders, ['naver']);
  assert.equal((await first.action('connect', { provider:'outlook' })).code, 'CONFIG');
  await first.close();
  const second = open();
  await second.opened();
  assert.deepEqual((await second.snapshot()).data.threads, []);
  assert.deepEqual(calls, ['wrap', 'unwrap']);
});

test('로그아웃하면 대기 중인 검사와 화면 요청에 옛 회원 자료를 돌려주지 않는다', async t => {
  const { open, calls } = fixture(t);
  const reading = Promise.withResolvers(), config = Promise.withResolvers();
  let current = true;
  const service = open({ isCurrent:() => current, readConfig:() => { reading.resolve(); return config.promise; } });
  const snapshot = service.snapshot();
  await reading.promise;
  current = false;
  const closed = service.close();
  assert.equal((await snapshot).code, 'AUTH_CHANGED');
  config.resolve({});
  await closed;
  assert.deepEqual(calls, []);
  assert.equal((await service.action('scan', {})).code, 'AUTH_CHANGED');
});

test('열린 창에서 작업 스레드가 종료되면 한 번 검사를 재개하고 반복 실패는 알린다', async t => {
  const { open } = fixture(t);
  const workers = [], firstRead = Promise.withResolvers(), retryRead = Promise.withResolvers();
  const hold = Promise.withResolvers();
  let reads = 0;
  const service = open({
    makeWorker: data => {
      const instance = new Worker(require.resolve('../src/estimate-background.cjs'), { workerData:data });
      workers.push(instance);
      return instance;
    },
    readConfig: () => {
      if (++reads === 1) { firstRead.resolve(); return hold.promise; }
      retryRead.resolve();
      return {};
    },
  });
  const opening = service.opened();
  await firstRead.promise;
  await workers[0].terminate();
  hold.resolve({});
  assert.equal((await opening).code, 'TEMPORARY');
  await retryRead.promise;
  assert.equal((await service.snapshot()).ok, true);
  await workers[1].terminate();
  assert.match((await service.snapshot()).message, /견적 비서 창을 닫았다가 다시 열어/);
  assert.equal(workers.length, 2);
  assert.equal((await service.action('scan', {})).ok, true);
});

test('자동 복구용 워커를 만들 수 없으면 조회가 빈 워커를 시작하지 않고 창을 다시 여는 방법을 알려 준다', async t => {
  const { open } = fixture(t);
  const workers = [];
  let attempts = 0;
  const service = open({ makeWorker:data => {
    if (++attempts === 2) throw Error('Fixture worker startup failed');
    const worker = new Worker(require.resolve('../src/estimate-background.cjs'), { workerData:data });
    workers.push(worker);
    return worker;
  } });
  await service.opened();
  await workers[0].terminate();
  assert.equal(attempts, 2);
  for (let i = 0; i < 2; i++) {
    const result = await service.snapshot();
    assert.equal(result.code, 'TEMPORARY');
    assert.match(result.message, /견적 비서 창을 닫았다가 다시 열어/);
  }
  assert.equal(attempts, 2);
  await service.opened();
  assert.equal((await service.snapshot()).ok, true);
  assert.equal(attempts, 3);
});

test('같은 창에서 새 워커의 스냅샷은 이전 워커 다음 순번을 쓰고 늦게 도착한 옛 조회를 구별한다', async t => {
  const { open } = fixture(t);
  const workers = [];
  const replacementOpened = Promise.withResolvers(), firstRead = Promise.withResolvers(), slow = Promise.withResolvers();
  let delayNext = false;
  const service = open({
    makeWorker:data => {
      const instance = new Worker(require.resolve('../src/estimate-background.cjs'), { workerData:data });
      workers.push(instance);
      return instance;
    },
    readConfig:() => {
      if (delayNext) {
        delayNext = false;
        firstRead.resolve();
        return slow.promise;
      }
      if (workers.length === 2) replacementOpened.resolve();
      return { warning:'fixture' }; // A later snapshot will read config again.
    },
  });
  await service.opened();
  let lastSequence = 0;
  for (let i = 0; i < 4; i++) lastSequence = (await service.snapshot()).data.snapshotSequence;
  await workers[0].terminate();
  await replacementOpened.promise;
  delayNext = true;
  const earlier = service.snapshot();
  await firstRead.promise;
  const later = await service.snapshot();
  slow.resolve({ warning:'fixture' });
  const earlierSequence = (await earlier).data.snapshotSequence;
  assert.ok(earlierSequence > lastSequence);
  assert.ok(later.data.snapshotSequence > earlierSequence);
});

test('검사 중 워커가 종료되면 마지막 저장 커서 다음 메일부터 다시 읽어 견적을 완성한다', {timeout:30000}, async t => {
  const f = fixture(t);
  const vault = f.vault();
  const boxId = vault.register({ provider:'naver', label:address, subject:address, credential:{ address, password } });
  vault.close();
  const workers = [], paused = Promise.withResolvers(), resumed = Promise.withResolvers(), finished = Promise.withResolvers();
  // The first connection stops just before fetching UID 61. Both workers use the same offline IMAP mailbox.
  const bootstrap = `
    const { workerData, parentPort } = require('node:worker_threads');
    require(workerData.transport);
    const tls = require('node:tls'), connect = tls.connect;
    tls.connect = options => {
      const socket = connect(options), write = socket.write.bind(socket);
      let first = true;
      socket.write = line => {
        const fetch = / UID FETCH (\\d+)/.exec(line);
        if (fetch) {
          const uid = Number(fetch[1]);
          if (workerData.pause && uid > 60) { parentPort.postMessage({ paused:uid }); return true; }
          if (!workerData.pause && first) parentPort.postMessage({ resumed:uid });
          first = false;
        }
        return write(line);
      };
      return socket;
    };
    require(workerData.entry);
  `;
  const service = f.open({
    makeWorker:data => {
      const worker = new Worker(bootstrap, { eval:true, env:{ ...process.env, ESTIMATE_SYNTHETIC_CASE:'short' },
        workerData:{ ...data, pause:workers.length === 0, entry:require.resolve('../src/estimate-background.cjs'),
          transport:require.resolve('../tools/estimate-first-scan-fixture.cjs') } });
      worker.on('message', m => {
        if (m.paused) paused.resolve(m.paused);
        if (m.resumed) resumed.resolve(m.resumed);
      });
      workers.push(worker);
      return worker;
    },
    onChange:() => {
      if (workers.length === 2) void service.snapshot().then(result => {
        const box = result.data?.boxes[0];
        if (box?.phase === 'complete') finished.resolve(result.data);
        if (box?.phase === 'partial') finished.reject(Error(box.detail));
      }, finished.reject);
    },
  });
  await service.opened();
  assert.equal(await paused.promise, 61);
  const checkpoint = f.vault();
  try { assert.equal(checkpoint.boxById(boxId).cursor.folders[0].last, 60); }
  finally { checkpoint.close(); }
  await workers[0].terminate();
  assert.equal(await resumed.promise, 61);
  const data = await finished.promise;
  assert.equal(data.threadCount, 3);
  assert.deepEqual(data.threads.map(thread => thread.quoteRequest.quantity), [3,3,3]);
  const final = f.vault();
  try { assert.equal(final.boxById(boxId).cursor.coverage.messages, 480); }
  finally { final.close(); }
  assert.equal(workers.length, 2);
});
