'use strict';
// BLAKE2b-512 직접 셈(src/blake2b.cjs)의 시험. RFC 7693의 시험 값과 Node(OpenSSL)의 blake2b512를 기준으로 삼는다.
// Electron 안에서 같은 셈이 도는지는 solio-backup-electron.test.cjs가 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBlake2b512 } = require('../src/blake2b.cjs');

const openssl = data => crypto.createHash('blake2b512').update(data).digest('hex');
function isolatedModule(t) {
  const root = fs.realpathSync(os.tmpdir());
  const temp = fs.mkdtempSync(path.join(root, 'solio-hash-fallback-'));
  const file = path.join(temp, 'blake2b.cjs');
  fs.copyFileSync(require.resolve('../src/blake2b.cjs'), file);
  t.after(() => {
    delete require.cache[file];
    const resolved = fs.realpathSync(temp);
    if (resolved === temp && path.dirname(resolved) === root) fs.rmSync(resolved, { recursive: true, force: true });
  });
  return file;
}

function contract(title, run) {
  for (const mode of ['WASM', 'JS fallback']) {
    test(mode + ': ' + title, t => {
      const create = mode === 'WASM' ? createBlake2b512 : require(isolatedModule(t)).createBlake2b512;
      const original = WebAssembly.Instance;
      let completed = 0;
      const instances = t.mock.method(WebAssembly, 'Instance', function (...args) {
        const instance = new original(...args);
        completed++;
        return instance;
      });
      run(create, data => create().update(data).digest('hex'));
      if (mode === 'WASM') assert.ok(completed > 0);
      else assert.equal(instances.mock.callCount(), 0);
    });
  }
}

contract('RFC 7693 Appendix A: BLAKE2b-512("abc")', (create, mine) => {
  assert.equal(mine(Buffer.from('abc')),
    'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d1' +
    '7d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923');
  assert.equal(create().update('abc').digest().length, 64, 'a Buffer of 64 bytes without an encoding');
});

contract('the same digest as OpenSSL at the empty input and around the 128-byte block edge', (_create, mine) => {
  for (const size of [0, 1, 64, 127, 128, 129, 255, 256, 257, 383, 384, 385]) {
    const data = crypto.randomBytes(size);
    assert.equal(mine(data), openssl(data), `${size} bytes`);
  }
});

contract('the same digest as OpenSSL for several megabytes fed in uneven pieces, as a file stream does', create => {
  const data = crypto.randomBytes(5 * 1024 * 1024 + 77);
  const hash = create();
  // 블록 경계에 맞지 않는 조각과 빈 조각, 64KiB 조각을 섞는다
  const sizes = [0, 1, 127, 128, 129, 65536, 3, 0, 1000003];
  for (let at = 0, i = 0; at < data.length; i++) {
    const size = Math.min(sizes[i % sizes.length], data.length - at);
    hash.update(data.subarray(at, at + size));
    at += size;
  }
  assert.equal(hash.digest('hex'), openssl(data));
});

contract('a view into a larger buffer is read from its own offset', (_create, mine) => {
  const backing = crypto.randomBytes(1000);
  const view = backing.subarray(333, 333 + 500);
  assert.equal(mine(view), openssl(Buffer.from(view)));
  assert.equal(mine(new Uint8Array(backing.buffer, backing.byteOffset + 7, 300)), openssl(backing.subarray(7, 307)));
});

contract('digest once; non-byte input is refused', create => {
  const hash = create().update(Buffer.from('x'));
  hash.digest();
  assert.throws(() => hash.digest(), /already/);
  assert.throws(() => hash.update(Buffer.from('y')), /already/);
  assert.throws(() => create().update(12), /bytes/);
});

contract('interleaved hashes stay independent across 64 KiB input boundaries', create => {
  const a = create(), b = create();
  const chunk = crypto.randomBytes(65537);
  a.update(chunk);
  b.update(chunk.subarray(1)).update('한글');
  a.update(chunk);
  assert.equal(b.digest('hex'), openssl(Buffer.concat([chunk.subarray(1), Buffer.from('한글')])));
  assert.equal(a.digest('hex'), openssl(Buffer.concat([chunk, chunk])));
});

test('a damaged kernel or blocked WebAssembly uses the compatible JS digest', t => {
  const isolated = isolatedModule(t);
  const data = crypto.randomBytes(128 * 1024 + 1);
  const check = () => {
    delete require.cache[isolated];
    assert.equal(require(isolated).createBlake2b512().update(data).digest('hex'), openssl(data));
  };
  const native = path.join(path.dirname(isolated), 'native');
  fs.mkdirSync(native);
  const file = path.join(native, 'solio-install-blake2b.wasm');
  fs.writeFileSync(file, Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]));
  check();
  fs.copyFileSync(path.join(__dirname, '../src/native/solio-install-blake2b.wasm'), file);
  t.mock.method(WebAssembly, 'Instance', function () { throw Error('WebAssembly disabled'); });
  check();
});
