'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LIMITS, inventory, readFileChecked, validateRelative, copySnapshot, sha256, gitHookSources } =
  require('../src/harness-clean-fs.cjs');

function project(t) {
  const temp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-fs-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, '원래 프로젝트');
  const dest = path.join(temp, '검증 사본');
  fs.mkdirSync(root);
  fs.mkdirSync(dest);
  return { root, dest, temp };
}

const invalid = new Map([
  ['parent traversal', '../other.js'],
  ['embedded parent', 'src/../test.js'],
  ['Windows traversal', 'src\\..\\outside.js'],
  ['drive-relative name', 'C:other.js'],
  ['absolute name', '/tmp/tool.js'],
  ['UNC share', '\\\\server\\share\\a.js'],
  ['NTFS alternate stream', 'src/a.js:hidden'],
  ['empty segment', 'src//a.js'],
  ['current directory', './a.js'],
  ['nested Git metadata', 'sub/.GIT/config'],
  ['DOS device with extension', 'src/nul.cjs'],
  ['Win32 trailing dot alias', 'src/ascii./a.ts'],
  ['trailing space', 'src/a.js '],
  ['control character', 'src/c\node'],
  ['DOS device superscript', 'LPT¹.ts'],
  ['empty name', '']
]);
for (const [label, name] of invalid) {
  test('rejects ' + label, t => {
    const { root } = project(t);
    assert.throws(() => readFileChecked(root, name), /path/i);
    assert.throws(() => validateRelative(name));
  });
}

test('copies Unicode, spaces, empty directories and exact bytes independently', t => {
  const { root, dest } = project(t);
  const relative = '작업 방/오래된 도구.ts';
  const bytes = Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a]);
  fs.mkdirSync(path.join(root, '작업 방', '빈 폴더'), { recursive: true });
  fs.writeFileSync(path.join(root, relative), bytes);
  const report = inventory(root);
  assert.deepEqual(report.issues, []);
  assert.equal(report.files[0].path, relative);
  assert.equal(report.files[0].size, bytes.length);
  assert.equal(sha256(readFileChecked(root, relative)), sha256(bytes));
  copySnapshot(root, dest);
  assert.ok(fs.statSync(path.join(dest, '작업 방/빈 폴더')).isDirectory());
  assert.deepEqual(fs.readFileSync(path.join(dest, relative)), bytes);
  fs.writeFileSync(path.join(dest, relative), 'changed');
  assert.deepEqual(fs.readFileSync(path.join(root, relative)), bytes);
});

test('worktree Git pointer is excluded from the copy', t => {
  const { root, dest } = project(t);
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: ../external');
  fs.writeFileSync(path.join(root, '.gitignore'), 'tmp/');
  copySnapshot(root, dest);
  assert.deepEqual(fs.readdirSync(dest), ['.gitignore']);
});

test('a pre-existing destination is never overwritten', t => {
  const { root, dest } = project(t);
  fs.writeFileSync(path.join(dest, 'keep'), 'before');
  assert.throws(() => copySnapshot(root, dest), /empty/);
  assert.equal(fs.readFileSync(path.join(dest, 'keep'), 'utf8'), 'before');
});

test('rejects a destination within its own source', t => {
  const { root } = project(t);
  const child = path.join(root, 'nested');
  fs.mkdirSync(child);
  assert.throws(() => copySnapshot(root, child), /disjoint/);
  assert.throws(() => copySnapshot(root, root), /disjoint/);
});

test('rejects a source below its destination', t => {
  const { root, temp } = project(t);
  assert.throws(() => copySnapshot(root, temp), /disjoint/);
});

test('does not inventory or read through an external directory junction', t => {
  const { root, dest, temp } = project(t);
  const outside = path.join(temp, '별도 폴더');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'data.js'), 'outside');
  fs.symlinkSync(outside, path.join(root, 'escape'), 'junction');
  const report = inventory(root);
  assert.deepEqual(report.issues, [{ path: 'escape', kind: 'symlink' }]);
  assert.deepEqual(report.files, []);
  assert.throws(() => readFileChecked(root, 'escape/data.js'));
  assert.throws(() => copySnapshot(root, dest), /symlink/);
  assert.deepEqual(fs.readdirSync(dest), []);
  assert.equal(fs.readFileSync(path.join(outside, 'data.js'), 'utf8'), 'outside');
});

test('rejects a project reached through a linked ancestor', t => {
  const { root, dest, temp } = project(t);
  const nested = path.join(root, 'src');
  fs.mkdirSync(nested);
  const alias = path.join(temp, 'alias');
  fs.symlinkSync(root, alias, 'junction');
  assert.throws(() => inventory(path.join(alias, 'src')));
  assert.throws(() => copySnapshot(path.join(alias, 'src'), dest));
});

test('a destination junction cannot redirect the copy', t => {
  const { root, dest, temp } = project(t);
  fs.writeFileSync(path.join(root, 'a.js'), 'data');
  const alias = path.join(temp, 'alias');
  fs.symlinkSync(dest, alias, 'junction');
  assert.throws(() => copySnapshot(root, alias));
  assert.deepEqual(fs.readdirSync(dest), []);
});

test('a linked directory cycle ends with evidence', t => {
  const { root } = project(t);
  fs.symlinkSync(root, path.join(root, 'loop'), 'junction');
  assert.deepEqual(inventory(root).issues, [{ path: 'loop', kind: 'symlink' }]);
});

test('refuses hard-linked inputs', t => {
  const { root, dest, temp } = project(t);
  const original = path.join(temp, 'other.js');
  fs.writeFileSync(original, 'shared');
  fs.linkSync(original, path.join(root, 'a.js'));
  assert.deepEqual(inventory(root).issues, [{ path: 'a.js', kind: 'hardlink' }]);
  assert.throws(() => readFileChecked(root, 'a.js'));
  assert.throws(() => copySnapshot(root, dest));
});

test('rejects an oversized binary before copying any files', t => {
  const { root, dest } = project(t);
  const file = path.join(root, 'recording.bin');
  fs.writeFileSync(file, '');
  fs.truncateSync(file, LIMITS.maxFileBytes + 1);
  assert.throws(() => readFileChecked(root, 'recording.bin'), /oversized/);
  assert.throws(() => copySnapshot(root, dest), /byte limit/);
  assert.deepEqual(fs.readdirSync(dest), []);
});

test('preserves small binary assets without text decoding', t => {
  const { root, dest } = project(t);
  const bytes = Buffer.from([0, 255, 10, 13, 7]);
  fs.writeFileSync(path.join(root, 'asset.bin'), bytes);
  copySnapshot(root, dest);
  assert.deepEqual(fs.readFileSync(path.join(dest, 'asset.bin')), bytes);
});

test('source-byte limit covers the empty file and exact boundary', t => {
  const { root } = project(t);
  const file = path.join(root, 'a.js');
  fs.writeFileSync(file, '');
  assert.equal(readFileChecked(root, 'a.js', 0).length, 0);
  fs.writeFileSync(file, 'ab');
  assert.equal(readFileChecked(root, 'a.js', 2).toString(), 'ab');
  assert.throws(() => readFileChecked(root, 'a.js', 1));
  assert.throws(() => readFileChecked(root, 'a.js', Infinity));
});

test('streams an installed native binary beyond the project-file limit', t => {
  const { root, dest } = project(t);
  const name = 'node_modules/compiler/native.node';
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  const fd = fs.openSync(path.join(root, name), 'w');
  fs.writeSync(fd, Buffer.from('tail'), 0, 4, LIMITS.maxFileBytes + 4);
  fs.closeSync(fd);
  copySnapshot(root, dest);
  const copied = fs.openSync(path.join(dest, name), 'r');
  const tail = Buffer.alloc(4);
  assert.equal(fs.fstatSync(copied).size, LIMITS.maxFileBytes + 8);
  fs.readSync(copied, tail, 0, 4, LIMITS.maxFileBytes + 4);
  fs.closeSync(copied);
  assert.equal(tail.toString(), 'tail');
});

test("rebuilds an npm .bin link to the copy's executable", t => {
  const { root, dest } = project(t);
  const shim = 'node_modules/.bin/build';
  const script = 'node_modules/compiler/bin.cjs';
  fs.mkdirSync(path.dirname(path.join(root, shim)), { recursive: true });
  fs.mkdirSync(path.dirname(path.join(root, script)), { recursive: true });
  fs.writeFileSync(path.join(root, script), 'one');
  fs.symlinkSync('../compiler/bin.cjs', path.join(root, shim), 'file');
  copySnapshot(root, dest);
  assert.equal(fs.realpathSync.native(path.join(dest, shim)), fs.realpathSync.native(path.join(dest, script)));
  fs.writeFileSync(path.join(dest, shim), 'two');
  assert.equal(fs.readFileSync(path.join(root, script), 'utf8'), 'one');
});

test('refuses a vendor shim that crosses the node_modules boundary', t => {
  const { root, dest } = project(t);
  const shim = 'node_modules/.bin/build';
  fs.mkdirSync(path.dirname(path.join(root, shim)), { recursive: true });
  fs.writeFileSync(path.join(root, 'other.cjs'), 'data');
  fs.symlinkSync('../../other.cjs', path.join(root, shim), 'file');
  assert.throws(() => copySnapshot(root, dest), /symlink/);
  assert.deepEqual(fs.readdirSync(dest), []);
});

test('P2-5: local hooks and core.hooksPath are read from .git without writing to it', t => {
  const { root } = project(t);
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  };
  put('.git/hooks/pre-commit', 'node tools/a.js');
  put('.git/hooks/commit-msg.sample', 'node tools/sample.js');
  put('.git/hooks/lib/helper.sh', 'node tools/helper.js');
  put('.git/team/pre-push', 'node tools/b.js');
  put('.git/config', '[core]\n\thooksPath = .githooks/local\n[remote "origin"]\n\turl = https://example.invalid/x.git\n');
  put('.git/config.worktree', '[core]\n  hooksPath = "' + path.join(root, '.git', 'team').replaceAll('\\', '\\\\') + '"\n');
  const stamp = () => fs.readdirSync(path.join(root, '.git'), { recursive: true }).sort().map(name => {
    const full = path.join(root, '.git', name);
    const stat = fs.statSync(full);
    return name + ':' + stat.mtimeMs + ':' + (stat.isFile() ? sha256(fs.readFileSync(full)) : '');
  });
  const before = stamp();
  const result = gitHookSources(root);
  assert.deepEqual(stamp(), before);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.hookDirectories, ['.githooks/local']);
  assert.deepEqual(result.hooks.map(hook => [hook.path, hook.data.toString()]).sort(), [
    ['.git/hooks/pre-commit', 'node tools/a.js'], ['.git/team/pre-push', 'node tools/b.js'],
  ]);
});

test('P2-5: hooks Git reads from outside the project are reported instead of followed', t => {
  const { root, temp } = project(t);
  for (const [config, pattern] of [
    ['[core]\n\thooksPath = ' + path.join(temp, 'shared').replaceAll('\\', '/'), /core\.hooksPath/],
    ['[core]\n\thooksPath = ../hooks', /core\.hooksPath/],
    ['[core]\n\thooksPath = ~/.hooks', /core\.hooksPath/],
    ['[includeIf "gitdir:~/work/"]\n\tpath = ~/work.gitconfig', /include/],
    ['[core]\n\thooksPath = "unclosed', /core\.hooksPath/],
  ]) {
    fs.mkdirSync(path.join(root, '.git'), { recursive: true });
    fs.writeFileSync(path.join(root, '.git', 'config'), config);
    const result = gitHookSources(root);
    assert.ok(result.issues.some(issue => issue.path === '.git/config' && pattern.test(issue.reason)), config);
    assert.deepEqual(result.hooks, []);
  }
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: ../elsewhere');
  assert.deepEqual(gitHookSources(root).issues.map(issue => issue.path), ['.git']);
});

test('refuses a broken npm .bin link instead of validating an incomplete copy', t => {
  const { root, dest } = project(t);
  const shim = 'node_modules/.bin/build';
  fs.mkdirSync(path.dirname(path.join(root, shim)), { recursive: true });
  fs.symlinkSync('../absent/bin.js', path.join(root, shim), 'file');
  assert.throws(() => copySnapshot(root, dest), /unsafe-bin-link/);
});
