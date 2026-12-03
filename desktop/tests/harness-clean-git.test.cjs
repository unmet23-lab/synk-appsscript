'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { verifyCleanup } = require('../src/harness-clean-verify.cjs');

function project(t, { attributes = '', source = 'export {};\n', format = 'sha1' } = {}) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-index-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const name = '지울 파일.mjs';
  const file = path.join(root, name);
  function git(args, input) {
    const proc = spawnSync('git', args, {
      cwd: root, env: { ...process.env, GIT_CONFIG_GLOBAL: path.join(root, 'empty-gitconfig'), GIT_CONFIG_NOSYSTEM: '1' },
      windowsHide: true, input, encoding: 'utf8'
    });
    assert.equal(proc.status, 0, proc.stderr);
    return proc.stdout;
  }
  git(['init', '-q', '--object-format=' + format]);
  git(['config', 'core.autocrlf', 'false']);
  fs.writeFileSync(path.join(root, 'index.cjs'), 'exports.ok = true;\n');
  fs.writeFileSync(path.join(root, '.gitattributes'), attributes);
  fs.writeFileSync(file, source);
  git(['add', '.']);
  const verify = () => verifyCleanup(root, {
    approved: [{ path: name, sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex') }],
    commands: [{ file: 'node', args: ['index.cjs'] }]
  });
  return { root, file, name, git, verify };
}

test('Git executable mode survives cached deletion and reverse application', async t => {
  const { git, verify, name } = project(t);
  git(['update-index', '--chmod=+x', '--', name]);
  const original = git(['ls-files', '--stage', '-z', '--', name]);
  const result = await verify();
  assert.equal(result.passed, true, result.reason);
  assert.match(result.patch, /deleted file mode 100755/);
  assert.equal(result.rollback.files[0].gitMode, '100755');
  assert.equal(git(['ls-files', '--stage', '-z', '--', name]), original);
  git(['apply', '--cached', '-'], result.patch);
  git(['apply', '--cached', '-R', '-'], result.patch);
  assert.equal(git(['ls-files', '--stage', '-z', '--', name]), original);
});

test('ident checkout uses its canonical blob for the patch and original bytes for rollback', async t => {
  const { git, verify, name, file } = project(t, { attributes: '*.mjs ident\n', source: '// $Id$\n' });
  fs.unlinkSync(file);
  git(['checkout-index', '--force', '--', name]);
  const bytes = fs.readFileSync(file);
  assert.match(bytes.toString(), /\$Id: [0-9a-f]+ \$/);
  const result = await verify();
  assert.equal(result.passed, true, result.reason);
  assert.match(result.patch, /-\/\/ \$Id\$\n/);
  assert.deepEqual(Buffer.from(result.rollback.files[0].content, 'base64'), bytes);
  git(['apply', '--check', '-'], result.patch);
  git(['apply', '-'], result.patch);
  git(['apply', '-R', '-'], result.patch);
  assert.deepEqual(fs.readFileSync(file), bytes);
});

test('Git CRLF checkout restores original bytes after applying the patch both ways', async t => {
  const { git, verify, name, file } = project(t, { attributes: '*.mjs text eol=crlf\n', source: 'const x = 1;\n' });
  fs.unlinkSync(file);
  git(['checkout-index', '--force', '--', name]);
  const bytes = fs.readFileSync(file);
  assert.ok(bytes.includes(Buffer.from('\r\n')));
  const result = await verify();
  assert.equal(result.passed, true, result.reason);
  git(['apply', '-'], result.patch);
  git(['apply', '-R', '-'], result.patch);
  assert.deepEqual(fs.readFileSync(file), bytes);
});

test('Git SHA-256 index uses 64-character blob identifiers', async t => {
  const { git, verify } = project(t, { format: 'sha256' });
  const result = await verify();
  assert.equal(result.passed, true, result.reason);
  assert.match(result.patch, /index [0-9a-f]{64}\.\.0{64}\n/);
  git(['apply', '--cached', '--check', '-'], result.patch);
});

test('refuses different staged content without editing the project or the index', async t => {
  const { git, verify, name, file } = project(t);
  fs.writeFileSync(file, '// uncommitted edit\n');
  const index = git(['ls-files', '--stage', '-z', '--', name]);
  const result = await verify();
  assert.equal(result.passed, false);
  assert.equal(result.patch, null);
  assert.equal(result.rollback, null);
  assert.equal(fs.readFileSync(file, 'utf8'), '// uncommitted edit\n');
  assert.equal(git(['ls-files', '--stage', '-z', '--', name]), index);
});

test('a custom checkout filter with no local configuration is still refused', async t => {
  const { verify } = project(t, { attributes: '*.mjs filter=external\n' });
  const result = await verify();
  assert.equal(result.passed, false);
  assert.match(result.reason, /attribute/);
  assert.equal(result.patch, null);
});

test('a linked Git metadata directory is never opened for index lookup', async t => {
  const { root, verify } = project(t);
  const other = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-index-target-'));
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  fs.renameSync(path.join(root, '.git'), path.join(other, 'original-index'));
  fs.symlinkSync(path.join(other, 'original-index'), path.join(root, '.git'), 'junction');
  const result = await verify();
  assert.equal(result.passed, false);
  assert.match(result.reason, /self-contained/);
  assert.equal(result.patch, null);
});
