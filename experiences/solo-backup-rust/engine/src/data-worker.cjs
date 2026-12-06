'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const moduleBytes = fs.readFileSync(path.join(__dirname, 'data-worker.wasm'));
const compiled = new WebAssembly.Module(moduleBytes);
const instance = () => new WebAssembly.Instance(compiled).exports;
const scheduleWorker = instance();
const truncated = () => new Error('복구 데이터의 끝이 잘렸습니다.');

function exchange(worker, bytes, evaluate, error) {
  const address = worker.allocate(bytes.length);
  if (!address) throw new Error(error);
  new Uint8Array(worker.memory.buffer, address, bytes.length).set(bytes);
  const result = evaluate();
  if (!result) throw new Error(error);
  return Buffer.from(worker.memory.buffer, result, worker.output_len()).toString('utf8');
}

function decideRun(input) {
  return JSON.parse(exchange(scheduleWorker, Buffer.from(JSON.stringify(input)),
    () => scheduleWorker.decide_run(), 'RUN_GATE'));
}

function planRun(input) {
  const result = JSON.parse(exchange(scheduleWorker, Buffer.from(JSON.stringify(input ?? null)),
    () => scheduleWorker.plan_run(), 'RUN_INPUT'));
  if (result.error) throw Error(result.error);
  return result;
}

class ArchiveInput {
  constructor(input) {
    this.source = input[Symbol.asyncIterator]();
    this.chunk = Buffer.alloc(0);
  }
  async take(limit) {
    while (!this.chunk.length) {
      const item = await this.source.next();
      if (item.done) return null;
      this.chunk = Buffer.isBuffer(item.value) ? item.value : Buffer.from(item.value);
    }
    const part = this.chunk.subarray(0, limit);
    this.chunk = this.chunk.subarray(part.length);
    return part;
  }
  async *body(size) {
    while (size) {
      const chunk = await this.take(size);
      if (!chunk) throw truncated();
      size -= chunk.length;
      yield chunk;
    }
  }
  async exact(size) {
    const chunks = [];
    for await (const part of this.body(size)) chunks.push(part);
    return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, size);
  }
}

async function readArchive(input, visit) {
  const worker = instance();
  const reader = new ArchiveInput(input);
  const decode = (bytes, metadata) => JSON.parse(exchange(worker, bytes, () => worker.decode(metadata),
    '복구 데이터 머리글을 읽지 못했습니다.'));
  try {
    for (;;) {
      const header = decode(await reader.exact(512), false);
      if (!header) {
        if ((await reader.exact(512)).some(Boolean)) throw truncated();
        let extra = 0;
        for (let tail; (tail = await reader.take(65536)) !== null;) {
          if (tail.some(Boolean)) throw truncated();
          extra = (extra + tail.length) % 512;
        }
        if (extra) throw truncated();
        return;
      }
      if (header.metadata) {
        decode(await reader.exact(header.size), true);
      } else {
        header.mtime = new Date(header.mtime * 1000);
        const stream = Readable.from(reader.body(header.size), { objectMode: false });
        try {
          await visit(header, stream);
          // A visitor may inspect only the header. Finish its body before reading the next block.
          if (!stream.readableEnded) for await (const _ of stream) { /* discard */ }
        } finally { stream.destroy(); }
      }
      await reader.exact((512 - header.size % 512) % 512);
    }
  } finally {
    await reader.source.return?.();
  }
}

function createDispatcher(mode) {
  const worker = instance();
  const modes = { app: 0, run: 1, mcp: 2 };
  if (!Object.hasOwn(modes, mode)) throw Error('WORKER_MODE');
  return {
    action(method) {
      return exchange(worker, Buffer.from(method), () => worker.route(modes[mode]), 'INVALID_METHOD');
    },
    ready() { if (!worker.boot_ready()) throw Error('NOT_READY'); },
    finishRun() { worker.finish_run(); },
    stopping() { return !!worker.stopping(); }
  };
}

module.exports = { readArchive, scheduleWorker, createDispatcher, decideRun, planRun };
