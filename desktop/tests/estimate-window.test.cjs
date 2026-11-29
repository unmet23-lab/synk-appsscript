'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Worker } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackgroundEstimateService } = require('../src/estimate-background.cjs');
const { createEstimateWindow } = require('../src/estimate-window.cjs');

test('이전 워커가 종료되는 동안 새 창 요청은 메인을 막지 않고 기다린 뒤 현재 로그인 세대를 확인한다', async () => {
  const retired = Promise.withResolvers();
  const services = [];
  let binding = { owner:'fixture-owner', generation:1 };
  const ignore = () => {};
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler:ignore });
    async loadURL() {}
    show() {}
    isDestroyed() { return false; }
    destroy() { this.emit('closed'); }
  }
  const windows = createEstimateWindow({
    BrowserWindow, ipcMain:{ handle:ignore },
    session:{ fromPartition:() => ({ setPermissionRequestHandler:ignore, setPermissionCheckHandler:ignore,
      webRequest:{ onBeforeRequest:ignore } }) },
    userData:'synthetic-vault', getParent:ignore, getBinding:() => binding,
    serviceFactory:options => {
      services.push(options);
      return { opened:ignore, close:() => retired.promise };
    },
  });
  assert.equal((await windows.open()).ok, true);
  binding = { ...binding, generation:2 };
  windows.sync();
  const staleOpen = windows.open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(services.length, 1);
  assert.equal(services[0].isCurrent(), false);
  binding = { ...binding, generation:3 };
  retired.resolve();
  assert.equal((await staleOpen).code, 'AUTH_CHANGED');
  assert.equal((await windows.open()).ok, true);
  assert.equal(services.length, 2);
  windows.close();
});

for (const side of ['before', 'after']) {
  test('로그인 종료와 첫 금고 커밋이 겹치면 원자적 승인 순서를 따른다 (' + side + ')', { timeout:15000 }, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-commit-permit-'));
    const atPermit = Promise.withResolvers(), latch = new Int32Array(new SharedArrayBuffer(4));
    const service = createBackgroundEstimateService({
      root, owner:'fixture-member', isCurrent:() => true, readConfig:async () => ({}),
      safe:{ isEncryptionAvailable:() => true, encryptString:() => Buffer.from('synthetic-wrapped-key') },
      makeWorker:data => {
        // Pause the actual background service on either side of its commit admission.
        const worker = new Worker(`
          const { workerData, parentPort } = require('node:worker_threads');
          const cas = Atomics.compareExchange;
          const pause = () => { parentPort.postMessage({atPermit:true}); Atomics.wait(workerData.latch,0,0,10000); };
          Atomics.compareExchange = (view, index, expected, next) => {
            const admission = view === workerData.live && expected === 1 && next === 2;
            if (admission && workerData.side === 'before') pause();
            const previous = cas(view,index,expected,next);
            if (admission && workerData.side === 'after') pause();
            return previous;
          };
          require(workerData.source);
        `, { eval:true, workerData:{ ...data, side, latch, source:require.resolve('../src/estimate-background.cjs') } });
        worker.on('message', packet => { if (packet.atPermit) atPermit.resolve(); });
        return worker;
      },
    });
    t.after(async () => {
      Atomics.store(latch,0,1); Atomics.notify(latch,0);
      await service.close();
      fs.rmSync(root,{ recursive:true, force:true, maxRetries:3 });
    });
    const first = service.snapshot();
    await atPermit.promise;
    const closed = service.close();
    assert.equal((await first).code, 'AUTH_CHANGED');
    Atomics.store(latch,0,1); Atomics.notify(latch,0);
    await closed;
    const db = new DatabaseSync(path.join(root,fs.readdirSync(root)[0],'work.sqlite'),{readOnly:true});
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE name='vault'").all();
      assert.equal(tables.length, side === 'before' ? 0 : 1);
      if (tables.length) assert.equal(db.prepare("SELECT count(*) AS n FROM vault WHERE k='key'").get().n, 1);
    } finally { db.close(); }
  });
}
