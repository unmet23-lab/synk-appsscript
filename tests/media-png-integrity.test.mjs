import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import zlib from 'node:zlib';
import {png} from '../tools/bench-media-native.mjs';
import batch from '../tools/media-gate-rs/batch.cjs';

function packed(raw, trailing = Buffer.alloc(0)) {
  const original = png(2, 2);
  const data = Buffer.concat([zlib.deflateSync(raw), trailing]);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length);
  chunk.write('IDAT', 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(zlib.crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([original.subarray(0, 33), chunk, original.subarray(-12)]);
}

test('PNG verification requires the exact number of filtered rows even with a valid CRC', () => {
  const valid = packed(Buffer.alloc(14));
  assert.ok(batch.hasPngData(valid));
  assert.equal(batch.hasPngData(packed(Buffer.alloc(14), Buffer.from([1,2,3]))),false);
  const empty = Buffer.alloc(12);
  empty.write('IDAT', 4);
  empty.writeUInt32BE(zlib.crc32(empty.subarray(4,8)),8);
  assert.ok(batch.hasPngData(Buffer.concat([valid.subarray(0,33),...Array(128).fill(empty),valid.subarray(33)])));
  const invalid = Buffer.from(valid);
  invalid[0] = 0;
  for (const item of [null, new Uint8Array(valid), invalid, packed(Buffer.alloc(0)),
      packed(Buffer.alloc(13)), packed(Buffer.alloc(15)), packed(Buffer.alloc(14, 5))]) {
    assert.equal(batch.hasPngData(item), false);
  }
});

test('auto groups small batches once, aborts on a failed group and rejects malformed forced input', t => {
  const require = createRequire(import.meta.url);
  const path = require.resolve('../tools/media-gate-rs/batch.cjs');
  const cached = require.cache[path];
  const env = { ...process.env };
  t.after(() => {
    require.cache[path] = cached;
    for (const key of ['SYNK_CORTEX_NATIVE','SYNK_MEDIA_GATE_BIN']) {
      if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key];
    }
  });
  const calls = [];
  let fail = false;
  t.mock.method(require('node:child_process'), 'spawnSync', (_, args, {input}) => {
    calls.push(args.length - 1);
    if (fail === 'corrupt') {
      const out = png(500, 31 * 64);
      out[43] ^= 1;
      return {status:0, stdout:out};
    }
    if (fail) return {status: 1, stderr: 'failed'};
    let pos = 0, height = 0;
    for (const size of args.slice(1)) {
      height += input.readUInt32BE(pos + 20);
      pos += Number(size);
    }
    return {status: 0, stdout: png(input.readUInt32BE(16), height)};
  });
  delete require.cache[path];
  const {joinPng} = require(path);
  process.env.SYNK_CORTEX_NATIVE = 'auto';
  process.env.SYNK_MEDIA_GATE_BIN = process.execPath;
  const parts = Array(66).fill(png(500, 31));
  assert.equal(joinPng(parts).readUInt32BE(20), 66 * 31);
  assert.deepEqual(calls, [64, 2, 2]);
  fail = true;
  assert.equal(joinPng(parts), null);
  assert.deepEqual(calls, [64, 2, 2, 64]);
  fail = 'corrupt';
  assert.equal(joinPng(parts), null);
  process.env.SYNK_CORTEX_NATIVE = 'require';
  assert.throws(() => joinPng(parts), /incomplete PNG/);
  assert.deepEqual(calls, [64, 2, 2, 64, 64, 64]);
  for (const input of [[Buffer.alloc(10)], [,parts[0]], [...parts,png(501,31)], [...parts,png(500,31,4)]]) {
    process.env.SYNK_CORTEX_NATIVE = 'auto';
    assert.equal(joinPng(input), null);
    process.env.SYNK_CORTEX_NATIVE = 'require';
    assert.throws(() => joinPng(input), /PNG header/);
  }
  assert.equal(joinPng([parts[0]]), null);
  assert.throws(() => joinPng([parts[0].subarray(0,33)]), /incomplete PNG/);
  assert.equal(calls.length, 6);
  for (const bad of [new Uint8Array(parts[0]), Buffer.alloc(10), Buffer.alloc(33)]) {
    process.env.SYNK_CORTEX_NATIVE = 'auto';
    assert.equal(joinPng([bad, parts[0]]), null);
    process.env.SYNK_CORTEX_NATIVE = 'require';
    assert.throws(() => joinPng([bad, parts[0]]), /PNG header/);
  }
});
