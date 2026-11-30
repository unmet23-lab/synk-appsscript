'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { walkOdd, oddReads } = require('../engine/src/engine.cjs');

const options = { budgetMs: 60000, max: 200000 };
const batch = (names = [], dirs = [], retry = []) => ({ names, dirs, retry });
const sorted = result => ({ ...result, names: result.names.slice().sort(), unread: result.unread.slice().sort() });
const exact = path.toNamespacedPath;
async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swb-odd-'));
  t.after(() => fs.rm(exact(root), { recursive: true, force: true }));
  return root;
}

test('a batch can return names, other directories and directories for JS to retry', async t => {
  const root = await temporary(t);
  const wide = path.join(root, 'wide'), below = path.join(wide, 'below'), retry = path.join(root, 'retry');
  await fs.mkdir(below, { recursive: true });
  await fs.mkdir(retry);
  const names = [path.join(root, 'root.'), path.join(wide, 'wide '), path.join(below, 'deep.'), path.join(retry, 'retry ')];
  for (const name of names) await fs.writeFile(exact(name), 'x');
  const calls = [];
  const native = async (method, [dir, split]) => {
    calls.push({ method, dir, split });
    if (dir === root) return batch([names[0]], [wide], [retry]);
    if (dir === wide) return null; // A single directory exceeded the frame.
    if (dir === below) return batch([names[2]]);
    throw Error('unexpected native request');
  };
  const js = await walkOdd([root], options);
  const actual = await walkOdd([root], { ...options, native });
  assert.deepEqual(sorted(actual), sorted(js));
  assert.deepEqual(actual.names.sort(), names.sort());
  assert.deepEqual(calls.map(c => c.dir).sort(), [root, wide, below].sort());
  assert.ok(calls.every(c => c.method === 'files.walkOdd' && typeof c.split === 'boolean'));
  assert.equal(calls[0].split, true);
});

test('unavailable and malformed native replies finish the walk through JS', async t => {
  const root = await temporary(t);
  const nested = path.join(root, 'nested');
  await fs.mkdir(nested);
  await fs.writeFile(exact(path.join(nested, '한글.')), 'x');
  const missing = path.join(root, 'absent'), roots = [missing, root];
  const js = await walkOdd(roots, options);
  assert.deepEqual(js.unread, [missing]);
  assert.equal(js.failed, 1);
  for (const reply of [
    () => { throw Error('HOST_METHOD'); },
    () => ({ names: ['wrong.'], dirs: [], retry: [false] })
  ]) {
    const calls = [];
    const native = async (_method, [dir]) => { calls.push(dir); return reply(); };
    assert.deepEqual(sorted(await walkOdd(roots, { ...options, native })), sorted(js));
    assert.ok(calls.includes(root));
    assert.ok(!calls.includes(nested));
  }
});

test('a failed request for several directories retries every input within the same deadline', async t => {
  const root = await temporary(t);
  const dirs = [];
  for (let i = 0; i < 70; i++) {
    const dir = path.join(root, String(i));
    await fs.mkdir(dir);
    await fs.writeFile(exact(path.join(dir, 'lost.')), '');
    dirs.push(dir);
  }
  const expected = await walkOdd([root], options);
  assert.equal(expected.names.length, dirs.length);
  for (const failure of ['throw', 'null']) {
    const sizes = [], deadlines = new Set();
    const native = async (_method, [input, _split, deadline]) => {
      deadlines.add(deadline);
      if (input === root) return batch([], dirs);
      sizes.push(Array.isArray(input) ? input.length : 1);
      if (failure === 'throw') throw Error('HOST_BUSY');
      return null;
    };
    assert.deepEqual(sorted(await walkOdd([root], { ...options, native })), sorted(expected));
    assert.ok(sizes.some(n => n > 1) && sizes.every(n => n <= 32));
    assert.equal(deadlines.size, 1);
    assert.ok(Number.isSafeInteger([...deadlines][0]));
  }
});

test('a deadline keeps reported names and both unanswered host reads still occupy their slots', async t => {
  const root = await temporary(t);
  const first = path.join(root, 'first.'), late = path.join(root, 'late.');
  const pending = Promise.withResolvers();
  const calls = [];
  const native = async (_method, [dir]) => {
    calls.push(dir);
    if (dir === root) return batch([first], [path.join(root, 'one'), path.join(root, 'two')]);
    return pending.promise;
  };
  // Production timers are unref'ed. These synthetic pending requests have no OS handle.
  const keepAlive = setInterval(() => {}, 10000);
  try {
    const partial = await walkOdd([root], { ...options, native, budgetMs: 250 });
    assert.equal(partial.done, false);
    assert.deepEqual(partial.names, [first]);
    assert.equal(oddReads.size, 2);
    const another = await walkOdd([root], { ...options, native, slotWaitMs: 25 });
    assert.equal(another.done, false);
    assert.deepEqual(another.names, []);
    assert.equal(calls.length, 3);
    pending.resolve(batch([late]));
    await Promise.all([...oddReads]);
    assert.deepEqual(partial.names, [first]);
    assert.equal(oddReads.size, 0);
  } finally {
    pending.resolve(batch());
    await Promise.all([...oddReads]);
    clearInterval(keepAlive);
  }
});
