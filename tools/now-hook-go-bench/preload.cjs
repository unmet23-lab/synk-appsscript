'use strict';

// This preload substitutes one call in the benchmark process only. Pin the
// implementation because a newly tracked event type could affect ordinary rows.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const minBytes = 64 * 1024;
const maxBytes = 24 * 1024 * 1024;
const sourceHash = 'ee1cd34f7454c502967132f17516920d421b0d0d52e4a4b98a720e4880bf8da7';

function trace(route, bytes, rows = 0, jsRows = 0) {
  if (process.env.SYNK_HOOK_GO_TRACE === '1')
    process.stderr.write(JSON.stringify({ phase: 'transcript', route, bytes, rows, jsRows }) + '\n');
}

function scan(buffer) {
  if (buffer.length < minBytes) {
    trace('node-small', buffer.length);
    return null;
  }
  const executable = process.env.SYNK_HOOK_GO_BINARY;
  if (!executable || !path.isAbsolute(executable) || buffer.length > maxBytes) {
    trace('node-fallback', buffer.length);
    return null;
  }
  const child = spawnSync(executable, [], { input: buffer, windowsHide: true,
    timeout: 5000, maxBuffer: 12 * 1024 * 1024 });
  const output = child.stdout;
  if (child.error || child.status !== 0 || !Buffer.isBuffer(output) || output.length < 12 ||
      (output.length - 12) % 12 || output.toString('ascii', 0, 4) !== 'JLR1' ||
      output.readUInt32LE(4) !== buffer.length) {
    trace('node-fallback', buffer.length);
    return null;
  }
  const rows = new Map();
  let previous = -1;
  for (let i = 12; i < output.length; i += 12) {
    const start = output.readUInt32LE(i);
    const length = output.readUInt32LE(i + 4);
    const units = output.readUInt32LE(i + 8);
    const end = start + length;
    if (start <= previous || (start !== 0 && buffer[start - 1] !== 10) || buffer[start] !== 123 ||
        end > buffer.length || (end < buffer.length && buffer[end] !== 10) ||
        units === 0 || units > length || units > 300 * 1024) {
      trace('node-fallback', buffer.length);
      return null;
    }
    rows.set(start, units);
    previous = end;
  }
  const lines = output.readUInt32LE(8);
  if (lines < rows.size || lines > buffer.length) {
    trace('node-fallback', buffer.length);
    return null;
  }
  trace('go', buffer.length, rows.size, lines - rows.size);
  return rows;
}

function install() {
  const filename = require.resolve('../lib/지금상태기록.js');
  const original = fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
  if (require.cache[filename] || createHash('sha256').update(original).digest('hex') !== sourceHash) {
    trace('node-source', 0);
    return;
  }
  const load = "const goRows = module.scanGo(새부분);\n  let i = 0;\n  while (i < 새부분.length)";
  const line = 'const 행 = 한줄(새부분.subarray(i, 끝), 시작 + i, 도구경로);';
  const body = original.replace('let i = 0;\n  while (i < 새부분.length)', load)
    .replace(line, 'const units = goRows?.get(i);\n      const 행 = units === undefined ? ' +
      '한줄(새부분.subarray(i, 끝), 시작 + i, 도구경로) : [시작 + i, 끝 - i, units];');
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod.scanGo = scan;
  mod._compile(body, filename);
  mod.loaded = true;
  require.cache[filename] = mod;
}

install();
