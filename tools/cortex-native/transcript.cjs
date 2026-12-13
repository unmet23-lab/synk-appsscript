'use strict';

// The single-frame bridge caps stdout at 64 MiB. Keep a verified, read-only
// pipe per command and acknowledge each page before reading the next one.
// A mask request can run inside the consumer of an extraction page.
const { Worker, MessageChannel, receiveMessageOnPort, workerData } = require('node:worker_threads');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { parseNativeMode, verifyPinnedBinary, defaultNativeBinDir } = require('../lib/cortex-native-bridge.cjs');
const channels = new Map();
const timeoutMs = 180_000;

function serve({ cmd, binPath, port, signal }) {
  const child = spawn(binPath, [cmd, '--stdio-json-stream'], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    // 대기는 기본 네 일꾼이 각자 별도 연결을 연다.
    env: { ...process.env, RAYON_NUM_THREADS: process.env.RAYON_NUM_THREADS || '4' },
  });
  function reply(message) {
    port.postMessage(message);
    Atomics.store(signal, 0, 1);
    Atomics.notify(signal, 0);
  }
  const fail = () => {
    Atomics.store(signal, 0, -1);
    Atomics.notify(signal, 0);
    child.kill();
  };
  child.on('error', fail);
  child.stdin.on('error', fail);
  child.on('exit', fail);
  port.on('close', () => child.kill());
  const chunks = child.stdout[Symbol.asyncIterator]();
  let rest = Buffer.alloc(0);
  port.on('message', async (request) => {
    try {
      if (request) child.stdin.write(JSON.stringify(request) + '\n');
      const parts = [];
      for (;;) {
        const lf = rest.indexOf(10);
        if (lf >= 0) {
          parts.push(rest.subarray(0, lf));
          rest = rest.subarray(lf + 1);
          const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts));
          reply(JSON.parse(text));
          return;
        }
        if (rest.length) parts.push(rest);
        const chunk = await chunks.next();
        if (chunk.done) return fail();
        rest = chunk.value;
      }
    } catch { fail(); }
  });
}

function connect(cmd, binDir) {
  const verified = verifyPinnedBinary({ binDir });
  if (!verified.available) throw Error('CORTEX_NATIVE_REQUIRED_UNAVAILABLE: ' + verified.reason);
  const { port1, port2 } = new MessageChannel();
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(__filename, {
    workerData: { cmd, binPath: verified.binPath, port: port2, signal }, transferList: [port2],
  });
  worker.on('error', () => { Atomics.store(signal, 0, -1); Atomics.notify(signal, 0); });
  worker.unref();
  port1.unref();
  return { worker, port: port1, signal, version: verified.protocolVersion, binDir };
}

function read({ cmd, payload, isMutating, onPage, jsFallback }) {
  if (isMutating !== false || !['retro-extract', 'retro-mask'].includes(cmd)) throw Error('CORTEX_TRANSCRIPT_READ_ONLY');
  const mode = parseNativeMode();
  if (mode === 'off') return jsFallback();
  const requestId = randomUUID();
  let request = { cmd, payload, workspaceRoot: process.cwd(), requestId, timeoutMs };
  let channel = channels.get(cmd);
  let consumed = false;
  try {
    const binDir = defaultNativeBinDir();
    if (channel && channel.binDir !== binDir) {
      channel.port.close();
      channel.worker.terminate();
      channels.delete(cmd);
      channel = null;
    }
    if (!channel) {
      channel = connect(cmd, binDir);
      channels.set(cmd, channel);
    }
    const { port, signal, version } = channel;
    for (;;) {
      if (Atomics.load(signal, 0) === -1) throw Error('CORTEX_NATIVE_EXIT');
      port.postMessage(request);
      if (Atomics.wait(signal, 0, 0, timeoutMs) === 'timed-out') throw Error('CORTEX_NATIVE_TIMEOUT');
      if (Atomics.exchange(signal, 0, 0) !== 1) throw Error('CORTEX_NATIVE_EXIT');
      const frame = receiveMessageOnPort(port)?.message;
      if (frame?.requestId !== requestId || frame.meta?.protocolVersion !== version || frame.meta.engine !== 'rust' ||
          frame.ok !== true || frame.exitCode !== 0 || frame.error !== null) throw Error('CORTEX_NATIVE_RESPONSE_INVALID');
      if (!frame.result.more) return frame.result;
      consumed = true;
      onPage(frame.result);
      request = null;
    }
  } catch (error) {
    channels.delete(cmd);
    channel?.port.close();
    channel?.worker.terminate();
    if (mode === 'require') throw Object.assign(error, { nativeRequired: true });
    // A partial page may have affected the accumulator. Restart the whole
    // file with a fresh accumulator, never just the unread suffix.
    if (consumed) throw Object.assign(error, { retryTranscript: true });
    return jsFallback();
  }
}

if (require.main === module && workerData) serve(workerData);
module.exports = { read };
