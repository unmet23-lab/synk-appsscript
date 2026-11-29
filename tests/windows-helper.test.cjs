'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { sourceDigest } = require('../tools/lib/windows-helper.cjs');
const release = require('../tools/windows-helper/release.json');

test('the approved executable is paired with this checkout of the Rust sources and lockfile', () => {
  assert.equal(sourceDigest(), release.sourceSha256);
  assert.match(release.exeSha256, /^[0-9a-f]{64}$/);
});

test('installation rejects a foreign binary and the loader rejects a damaged copy', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-windows-helper-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.resolve(__dirname, '..');
  const run = (args) => spawnSync(process.execPath, args, {
    cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, LOCALAPPDATA: temp },
  });
  const source = path.join(temp, 'foreign.exe');
  fs.writeFileSync(source, 'wrong bytes');
  const attempt = run(['tools/windows-helper/install.cjs', '--from', source]);
  assert.equal(attempt.status, 1);
  assert.match(attempt.stderr, process.platform === 'win32' ? /배포 해시/ : /Windows 사용자/);
  const target = path.join(temp, 'SYNK', 'windows-helper', release.exeSha256 + '.exe');
  assert.equal(fs.existsSync(target), false);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  const check = run(['-e', "require('./tools/lib/windows-helper.cjs').verifiedHelper()"]);
  assert.equal(check.status, 1);
  assert.match(check.stderr, process.platform === 'win32' ? /SHA-256/ : /Windows 사용자/);
});
