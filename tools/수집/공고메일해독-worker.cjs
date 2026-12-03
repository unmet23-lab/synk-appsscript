'use strict';

const { spawn } = require('node:child_process');
const { workerData } = require('node:worker_threads');

const { port, wake, python, decoder, maxMail, maxOutput } = workerData;
let child;
let state = 'starting';

function reply(message, transfer) {
  port.postMessage(message, transfer);
  Atomics.add(wake, 0, 1);
  Atomics.notify(wake, 0);
}

function stop(failed) {
  if (state === 'closed') return;
  state = 'closed';
  if (child) {
    child.stdin.destroy();
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
  if (failed) reply({ failed: true });
  port.close();
}

// stdout은 헤더와 본문 어디서나 나뉠 수 있다. 부모가 직렬로 요청하므로 응답 뒤의 추가 바이트는 오류다.
const header = Buffer.alloc(8);
let headerBytes = 0;
let requestId = 0;
let output;
let outputBytes = 0;
let responseLimit = 0;

function receive(chunk) {
  if (state === 'starting') {
    if (chunk.length !== 1 || chunk[0] !== 0x52) return stop(true);
    state = 'idle';
    reply({ ready: true });
    return;
  }
  if (state !== 'reading') return stop(true);
  let offset = 0;
  if (headerBytes < header.length) {
    offset = chunk.copy(header, headerBytes, 0, header.length - headerBytes);
    headerBytes += offset;
    if (headerBytes < header.length) return;
    const length = header.readUInt32BE(4);
    if (header.readUInt32BE(0) !== requestId || !length || length > responseLimit) return stop(true);
    output = new Uint8Array(length);
  }
  if (chunk.length - offset > output.length - outputBytes) return stop(true);
  output.set(chunk.subarray(offset), outputBytes);
  outputBytes += chunk.length - offset;
  if (outputBytes === output.length) {
    state = 'idle';
    reply({ output }, [output.buffer]);
    output = undefined;
  }
}

port.on('close', () => stop(false));
port.on('messageerror', () => stop(true));
port.on('message', message => {
  const raw = message?.input;
  const limit = message?.maxOutput;
  if (state !== 'idle' || !(raw instanceof Uint8Array) || !raw.length || raw.length > maxMail ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > maxOutput) return stop(true);
  state = 'reading';
  responseLimit = limit;
  headerBytes = 0;
  outputBytes = 0;
  requestId = (requestId + 1) >>> 0;
  const frame = Buffer.allocUnsafe(header.length + raw.length);
  frame.writeUInt32BE(requestId, 0);
  frame.writeUInt32BE(raw.length, 4);
  frame.set(raw, header.length);
  child.stdin.write(frame);
});

try {
  child = spawn(python, ['-I', '-S', '-B', '-X', 'utf8', decoder, '--stream'], {
    stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
  });
  child.on('error', () => stop(true));
  child.stdin.on('error', () => stop(true));
  child.stdout.on('error', () => stop(true));
  child.stdout.on('end', () => stop(true));
  child.stdout.on('data', receive);
  child.on('close', () => stop(true));
} catch {
  stop(true);
}
