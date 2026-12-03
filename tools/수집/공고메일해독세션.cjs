'use strict';

const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { Worker, MessageChannel, receiveMessageOnPort, workerData } = require('node:worker_threads');

const TIMEOUT_MS = 30_000;
const IDLE_MS = 30_000;
const MAX_MAIL_BYTES = 2 * 1024 * 1024;
const MAX_BATCH_MAILS = 32;
const MAX_BATCH_BYTES = 4 * 1024 * 1024;
const MAX_DECODER_OUTPUT = 1024 * 1024;
// JSON 행의 인덱스, 괄호, 쉼표, 공백과 줄바꿈.
const BATCH_FRAME_BYTES = 7;

function decoderFailure() {
  return Object.assign(new Error('PC의 Python 3 메일 해독기를 실행할 수 없습니다.'), { code: 'MAIL_RUNTIME' });
}

// 호출자는 동기 API를 사용한다. 파이프를 읽는 워커는 호출자가 기다리는 동안에도 실행된다.
function receive(session, deadline) {
  for (;;) {
    const before = Atomics.load(session.wake, 0);
    const reply = receiveMessageOnPort(session.port);
    if (reply) {
      if (reply.message?.failed) throw decoderFailure();
      return reply.message;
    }
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw decoderFailure();
    Atomics.wait(session.wake, 0, before, remaining);
  }
}

function createDecoder({ maxMail, maxOutput, decoder = path.join(__dirname, '공고메일해독.py'),
  python = process.platform === 'win32' ? 'python' : 'python3', timeoutMs = TIMEOUT_MS }) {
  let current;
  let idleTimer;

  function close() {
    clearTimeout(idleTimer);
    if (current) current.port.close(); // 워커가 자신이 시작한 Python을 닫는다.
    current = undefined;
  }

  function open(deadline) {
    const { port1, port2 } = new MessageChannel();
    const wake = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
    let worker;
    try {
      worker = new Worker(__filename, {
        workerData: { mailDecoderWorker: true, port: port2, wake, python, decoder, maxMail, maxOutput },
        transferList: [port2],
      });
    } catch (error) {
      port1.close();
      port2.close();
      throw error;
    }
    const session = { port: port1, wake };
    current = session;
    const ended = () => { if (current === session) close(); };
    worker.on('error', ended);
    worker.once('exit', ended);
    port1.unref();
    worker.unref();
    if (receive(session, deadline)?.ready !== true) throw decoderFailure();
    return session;
  }

  function read(input, count, perMailOutput) {
    const deadline = performance.now() + count * timeoutMs;
    clearTimeout(idleTimer);
    try {
      const session = current || open(deadline);
      if (performance.now() >= deadline) throw decoderFailure();
      const limit = count * perMailOutput;
      session.port.postMessage({ input, maxOutput: limit });
      const reply = receive(session, deadline);
      if (!(reply?.output instanceof Uint8Array) || reply.output.length > limit) throw decoderFailure();
      idleTimer = setTimeout(close, IDLE_MS);
      idleTimer.unref();
      return Buffer.from(reply.output.buffer, reply.output.byteOffset, reply.output.byteLength);
    } catch {
      close();
      throw decoderFailure();
    }
  }

  return { read, close };
}

const mailDecoder = createDecoder({
  maxMail: 4 + 4 * MAX_BATCH_MAILS + MAX_BATCH_BYTES,
  maxOutput: MAX_BATCH_MAILS * (MAX_DECODER_OUTPUT + BATCH_FRAME_BYTES),
});

module.exports = { createDecoder, mailDecoder, decoderFailure, MAX_MAIL_BYTES, MAX_BATCH_MAILS,
  MAX_BATCH_BYTES, MAX_DECODER_OUTPUT, BATCH_FRAME_BYTES };

if (require.main === module && workerData?.mailDecoderWorker) {
  // 메인 스레드가 동기 요청 중이면 워커의 'error' 콜백은 나중에야 실행된다.
  // 설치 파일 누락 등 로딩 실패도 준비 신호와 같은 통로로 즉시 알린다.
  try { require('./공고메일해독-worker.cjs'); }
  catch {
    workerData.port.postMessage({ failed: true });
    Atomics.add(workerData.wake, 0, 1);
    Atomics.notify(workerData.wake, 0);
    workerData.port.close();
  }
}
