'use strict';
/**
 * 워커 지시문에 살아있는 현장 카드를 붙이는 비대기 하드 타임박스 주입기 (설계서 6-1절).
 *
 * - 카드 추출(`tools/현장주입.js`의 `뽑기`·`줄글`)은 `worker_threads` 별도 스레드에서 돈다.
 * - `timeoutMs`(기본·상한 180ms) 타이머가 먼저 울리면 `worker.terminate()`를 절대 await 하지 않고
 *   `void worker.terminate().catch(() => {})`만 발행한 뒤 즉시 원본 지시문을 돌려준다.
 *   워커가 동기 블로킹(Atomics.wait·네이티브 I/O)에 묶여 있어도 부모는 ~200ms 안에 복귀한다.
 * - 어떤 실패도 원본 지시문을 그대로 돌려준다(주입은 덤이지 관문이 아니다).
 */

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const MAX_TIMEOUT_MS = 180;
const 현장주입경로 = path.join(__dirname, '..', '현장주입.js');

const WORKER_SOURCE = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
try {
  if (workerData.hangMs > 0) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.hangMs);
  }
  const m = require(workerData.modulePath);
  const 옵션 = { 명령: workerData.command, 파일: workerData.files.join(','), 최대: workerData.maxCards, 강제: true };
  if (workerData.cardsRoot) 옵션.뿌리 = workerData.cardsRoot;
  const 카드들 = m.뽑기(옵션);
  parentPort.postMessage({ ok: true, ids: 카드들.map((c) => c.id), text: m.줄글(카드들) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.message) || e) });
}
`;

function switchedOff(env = process.env) {
  return env.SYNK_AGENT_LOOP_V1 === 'off' || env.SYNK_FIELD_CARDS === 'off';
}

function clampTimeout(timeoutMs) {
  const n = Number(timeoutMs);
  if (!Number.isFinite(n) || n <= 0) return MAX_TIMEOUT_MS;
  return Math.min(n, MAX_TIMEOUT_MS);
}

/**
 * @returns {Promise<{prompt:string, injected:boolean, reason?:string, timedOut?:boolean, elapsedMs:number, cardIds?:string[]}>}
 */
function injectWorkerMemory({
  prompt,
  command = '',
  files = [],
  maxCards = 5,
  timeoutMs = MAX_TIMEOUT_MS,
  cardsRoot,
  __testForceHangMs = 0,
  __testModulePath,
} = {}) {
  const original = typeof prompt === 'string' ? prompt : String(prompt ?? '');
  if (switchedOff()) return Promise.resolve({ prompt: original, injected: false, reason: 'switch_off', elapsedMs: 0 });

  const started = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e6;
  const limit = clampTimeout(timeoutMs);

  return new Promise((resolve) => {
    let settled = false;
    let worker = null;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.removeAllListeners('message');
        worker.removeAllListeners('error');
        worker.removeAllListeners('exit');
        worker.on('error', () => {});
        // 핵심 불변식: terminate()의 Promise를 기다리지 않는다.
        void worker.terminate().catch(() => {});
      }
      resolve({ ...result, elapsedMs: Math.round(elapsed() * 10) / 10 });
    };

    timer = setTimeout(() => finish({ prompt: original, injected: false, timedOut: true, reason: 'timeout' }), limit);

    try {
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: {
          modulePath: __testModulePath || 현장주입경로,
          command: String(command || ''),
          files: (Array.isArray(files) ? files : [files]).filter(Boolean).map(String),
          maxCards: Number.isInteger(maxCards) && maxCards > 0 ? maxCards : 5,
          cardsRoot: cardsRoot ? path.resolve(cardsRoot) : '',
          hangMs: Math.max(0, Number(__testForceHangMs) || 0),
        },
        stdout: true,
        stderr: true,
      });
      worker.unref();
    } catch (e) {
      finish({ prompt: original, injected: false, reason: `worker_start_failed: ${e.message}` });
      return;
    }

    worker.once('message', (msg) => {
      if (!msg || !msg.ok) return finish({ prompt: original, injected: false, reason: `worker_error: ${msg && msg.error}` });
      if (!msg.text) return finish({ prompt: original, injected: false, reason: 'no_cards', cardIds: [] });
      finish({ prompt: `${msg.text}\n\n${original}`, injected: true, cardIds: msg.ids });
    });
    worker.once('error', (e) => finish({ prompt: original, injected: false, reason: `worker_error: ${e && e.message}` }));
    worker.once('exit', (code) => finish({ prompt: original, injected: false, reason: `worker_exit_${code}` }));
  });
}

module.exports = { injectWorkerMemory, MAX_TIMEOUT_MS };
