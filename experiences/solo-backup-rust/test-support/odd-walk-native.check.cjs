'use strict';
// S133 runs this in its own process so every comparison uses the real Windows host.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { walkOdd } = require('../engine/src/engine.cjs');
const { moveHost } = require('../tests/move-host.cjs');

const options = { budgetMs: 60000, max: 200000 };
const exact = path.toNamespacedPath;
const sorted = result => ({ ...result, names: result.names.slice().sort(), unread: result.unread.slice().sort() });

async function compare(temp, host) {
  const root = path.join(temp, 'source'), outside = path.join(temp, 'outside');
  await fs.mkdir(root);
  await fs.mkdir(outside);
  const native = (method, args) => host(method, args);
  const oddFile = path.join(root, 'twin.'), oddSpace = path.join(root, '공백 '), oddDir = path.join(root, '폴더.');
  await fs.writeFile(oddFile.slice(0, -1), 'ordinary sibling');
  await fs.writeFile(exact(oddFile), 'different file');
  await fs.writeFile(exact(oddSpace), 'x');
  await fs.mkdir(exact(oddDir));
  await fs.writeFile(exact(path.join(oddDir, 'do not enter.')), 'x');
  await fs.writeFile(exact(path.join(outside, 'do not follow.')), 'x');
  const links = path.join(root, 'links');
  await fs.mkdir(links);
  await fs.symlink(outside, path.join(links, 'junction'), 'junction');
  let deep = root;
  while (deep.length < 275) deep = path.join(deep, 'a-long-part-0123456789');
  await fs.mkdir(exact(deep), { recursive: true });
  const deepName = path.join(deep, '한글.');
  await fs.writeFile(exact(deepName), 'x');
  const missing = path.join(temp, 'missing'), roots = [root, missing];
  const js = await walkOdd(roots, options);
  assert.deepEqual(js.names.slice().sort(), [oddFile, oddSpace, oddDir, deepName].sort());
  assert.deepEqual(js.unread, [missing]);
  assert.deepEqual(sorted(await walkOdd(roots, { ...options, native })), sorted(js));
  const read = (dirs, split = false, until = Date.now() + 60000) => host('files.walkOdd', [dirs, split, until]);
  const direct = await read(root);
  // This directory itself has no reparse points: its odd siblings must come from Rust.
  assert.deepEqual(direct.names.slice().sort(), [oddFile, oddSpace, oddDir].sort());
  assert.ok(direct.dirs.includes(links)); // Report these names before a later directory can block.
  const expired = await read([root, deep], false, Date.now() - 1);
  assert.deepEqual(expired.names, []);
  assert.deepEqual(expired.dirs.sort(), [root, deep].sort());

  const wide = path.join(temp, 'wide');
  await fs.mkdir(wide);
  const many = [];
  for (let i = 0; i < 340; i++) {
    const file = path.join(wide, '긴'.repeat(150) + i + '.');
    await fs.writeFile(exact(file), '');
    many.push(file);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(many)) > 131072);
  const clean = path.join(temp, 'clean');
  await fs.mkdir(path.join(clean, 'child'), { recursive: true });
  const oversized = await read([clean, wide, deep]);
  assert.deepEqual(oversized.retry, [wide]);
  assert.deepEqual(oversized.dirs, [deep]);
  const full = await walkOdd([wide], { ...options, native });
  assert.deepEqual(sorted(full), sorted(await walkOdd([wide], options)));
  assert.deepEqual(full.names.slice().sort(), many.sort());
  const limited = await walkOdd([wide], { ...options, native, max: 3 });
  assert.equal(limited.more, true);
  assert.equal(limited.done, true);
  assert.equal(limited.names.length, 3);
}

async function main() {
  assert.equal(process.platform, 'win32', 'This check requires Windows');
  assert.ok(process.env.SWB_MOVE_HOST, 'SWB_MOVE_HOST is required');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'swb-native-odd-'));
  const host = moveHost({});
  try {
    await compare(temp, host);
  } finally {
    await host.close();
    await fs.rm(exact(temp), { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
