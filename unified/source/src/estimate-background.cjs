'use strict';

const { Worker, isMainThread, parentPort, workerData, MessageChannel, receiveMessageOnPort } = require('node:worker_threads');
const { secureAvailable } = require('./estimate-store.cjs');
const { createEstimateService, publicProblem } = require('./estimate-service.cjs');

const expired = { ok:false, code:'AUTH_CHANGED', message:'로그인이 바뀌어 기존 요청을 중단했어요.' };
const reopenWindow = { ok:false, code:'TEMPORARY', message:'메일함 확인을 이어가려면 견적 비서 창을 닫았다가 다시 열어 주세요.' };
const ACTIVE = 1, COMMITTING = 2;

// One private worker owns the service, SQLite connection and scans for this window.
// Electron's OS key storage and shell stay in the main process.
function createBackgroundEstimateService({ root, owner, safe, isCurrent, readConfig, openExternal, onChange = () => {},
  makeWorker = data => new Worker(__filename, { workerData:data }) }) {
  const live = new Int32Array(new SharedArrayBuffer(4));
  Atomics.store(live, 0, ACTIVE);
  let worker, stopping, sequence = 0, latestSnapshotSequence = 0;
  let opened = false, restarted = false, failed = false;
  const pending = new Map();
  const current = () => Boolean(Atomics.load(live, 0)) && isCurrent();

  async function hostCall(packet, instance) {
    const { method, value, port, wake } = packet;
    try {
      if (worker !== instance || !current()) throw expired;
      let result;
      switch (method) {
        case 'available': result = secureAvailable(safe); break;
        case 'wrap': result = safe.encryptString(value); break;
        case 'unwrap': result = safe.decryptString(Buffer.from(value)); break;
        case 'config': result = await readConfig(); break;
        case 'external': await openExternal(value); break;
        default: throw Error('Unknown estimate host method');
      }
      if (worker !== instance || !current()) throw expired;
      port.postMessage({ result });
    } catch (error) {
      port.postMessage({ error: publicProblem(error) });
    } finally {
      if (wake) { Atomics.store(wake, 0, 1); Atomics.notify(wake, 0); }
      port.close();
    }
  }
  function finish(value) {
    for (const resolve of pending.values()) resolve(value);
    pending.clear();
  }
  function call(method, args) {
    if (!current()) return Promise.resolve(expired);
    if (failed) {
      if (method !== 'opened' && !(method === 'action' && args[0] === 'scan')) return Promise.resolve(reopenWindow);
      failed = restarted = false;
    }
    try {
      if (!worker) {
        let instance;
        try { instance = makeWorker({ estimateService:true, root, owner, live }); }
        catch {
          failed = true;
          onChange();
          return Promise.resolve(reopenWindow);
        }
        worker = instance;
        const snapshotOffset = latestSnapshotSequence;
        instance.on('message', packet => {
          if (packet.port) { void hostCall(packet, instance); return; }
          if (worker !== instance) return;
          if (!current()) return close();
          if (packet.changed) { onChange(); return; }
          const resolve = pending.get(packet.id);
          pending.delete(packet.id);
          if (!resolve) return;
          const data = packet.result?.data;
          if (Number.isSafeInteger(data?.snapshotSequence) && data.snapshotSequence > 0) {
            // Preserve the order assigned when a snapshot starts, even if its reply arrives late.
            data.snapshotSequence += snapshotOffset;
            latestSnapshotSequence = Math.max(latestSnapshotSequence, data.snapshotSequence);
          }
          resolve(packet.result);
        });
        instance.on('error', () => { /* exit settles every pending call */ });
        instance.once('exit', () => {
          if (worker !== instance) return;
          worker = null;
          Atomics.compareExchange(live, 0, COMMITTING, ACTIVE);
          if (!current()) { finish(expired); return; }
          // Resume from durable cursors once. A persistent startup error waits for an explicit retry.
          if (opened && !restarted) {
            finish(publicProblem());
            restarted = true;
            void call('opened', []);
          } else {
            failed = true;
            finish(reopenWindow);
          }
          onChange();
        });
      }
      const id = ++sequence;
      const reply = Promise.withResolvers();
      worker.postMessage({ id, method, args });
      pending.set(id, reply.resolve);
      return reply.promise;
    } catch (error) {
      return Promise.resolve(publicProblem(error));
    }
  }
  function close() {
    Atomics.store(live, 0, 0);
    finish(expired);
    if (worker) {
      const instance = worker;
      worker = null;
      stopping = new Promise(resolve => {
        const timeout = setTimeout(() => { void instance.terminate(); }, 5000);
        timeout.unref();
        instance.once('exit', () => { clearTimeout(timeout); resolve(); });
        instance.postMessage({ close:true });
      });
    }
    return stopping;
  }
  return {
    opened: () => { opened = true; return call('opened', []); },
    action: (name, input) => call('action', [name, input]),
    snapshot: selection => call('snapshot', [selection]),
    close,
  };
}

function runService({ root, owner, live }) {
  const current = () => Boolean(Atomics.load(live, 0));
  // Claim one irrevocable commit or observe revocation, in a single atomic operation.
  // Window closure immediately denies new work and drains an already claimed write.
  function commitWrite(commit) {
    if (Atomics.compareExchange(live, 0, ACTIVE, COMMITTING) !== ACTIVE) throw expired;
    try { return commit(); }
    finally { Atomics.compareExchange(live, 0, COMMITTING, ACTIVE); }
  }
  function host(method, value, sync = false) {
    if (!current()) throw expired;
    const { port1, port2 } = new MessageChannel();
    const wake = sync ? new Int32Array(new SharedArrayBuffer(4)) : undefined;
    parentPort.postMessage({ method, value, port:port2, wake }, [port2]);
    function unwrap(reply) {
      if (!current()) throw expired;
      if (reply.error) throw reply.error;
      return reply.result;
    }
    if (wake) {
      // Only the worker waits. The vault needs a synchronous OS key wrapper
      // inside its transaction when opening or creating an existing-format vault.
      Atomics.wait(wake, 0, 0);
      const reply = receiveMessageOnPort(port1);
      port1.close();
      return unwrap(reply.message);
    }
    return new Promise(resolve => port1.once('message', resolve)).then(unwrap).finally(() => port1.close());
  }
  const service = createEstimateService({
    root, owner, isCurrent:current, commitWrite,
    safe:{
      isEncryptionAvailable: () => host('available', undefined, true),
      encryptString: value => Buffer.from(host('wrap', value, true)),
      decryptString: value => host('unwrap', value, true),
    },
    readConfig: () => host('config'),
    openExternal: url => host('external', url),
    onChange: () => { if (current()) parentPort.postMessage({ changed:true }); },
  });
  parentPort.on('message', async packet => {
    if (packet.close) { service.close(); parentPort.close(); return; }
    let result;
    try { result = current() ? await service[packet.method](...packet.args) : expired; }
    catch (error) { result = publicProblem(error); }
    if (current()) parentPort.postMessage({ id:packet.id, result });
  });
}

if (!isMainThread && workerData?.estimateService) runService(workerData);
module.exports = { createBackgroundEstimateService };
