'use strict';

// node desktop/tools/benchmark-estimate-imap-frame.cjs [comparison desktop/src directory]
const assert = require('node:assert/strict');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const source = path.resolve(process.argv[2] || path.join(__dirname, '../src'));
const { createReader } = require(path.join(source, 'estimate-naver.cjs'));

const chunkBytes = 4096;
const repetitions = 8;
function measure(literalBytes) {
  const frame = Buffer.concat([
    Buffer.from('* 1 FETCH (BODY[] {' + literalBytes + '}\r\n'),
    Buffer.alloc(literalBytes, 97),
    Buffer.from(')\r\n'),
  ]);
  const chunks = [];
  for (let at = 0; at < frame.length; at += chunkBytes) chunks.push(frame.subarray(at, at + chunkBytes));

  function pass() {
    const reader = createReader();
    let result;
    for (const chunk of chunks) {
      reader.push(chunk);
      result = reader.next();
    }
    assert.deepEqual(result, frame);
    assert.equal(reader.next(), null);
  }
  pass();
  const start = performance.now();
  for (let i = 0; i < repetitions; i++) pass();
  return { literalBytes, msPerFrame: Number(((performance.now() - start) / repetitions).toFixed(3)) };
}
console.log(JSON.stringify({ chunkBytes, repetitions, rows: [65536, 524288, 1048576].map(measure) }));
