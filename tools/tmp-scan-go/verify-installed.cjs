'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 고르기 } = require('../tmp자동정리.js');
const { installation, scanBatch, verifiedHelper } = require('./batch.cjs');
const { withLockedExecutable } = require('./locked-executable.cjs');

// Exercise the standard daily candidate selection with the installed, pinned executable.
// Every directory and file used by the selection is confined to the new fixture.
function verifyInstalled(stagedFile) {
  const target = installation();
  if (stagedFile !== undefined) target.file = stagedFile;
  verifiedHelper(target);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tmp-scan-installed-'));
  try {
    const root = path.join(temp, '.tmp');
    fs.mkdirSync(root);
    const doc = path.join(temp, 'track.md');
    fs.writeFileSync(doc, '');
    const now = Date.now();
    const old = new Date(now - 21 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < 128; i++) {
      const dir = path.join(root, 'item-' + String(i).padStart(3, '0'));
      const file = path.join(dir, 'sample.bin');
      fs.mkdirSync(dir);
      fs.writeFileSync(file, Buffer.alloc(i === 31 ? 256 * 1024 : i + 1));
      fs.utimesSync(file, old, old);
      fs.utimesSync(dir, old, old);
    }
    const options = { 임시: root, 대기: path.join(temp, 'near'), 먼대기: path.join(temp, 'far'),
      저장소: path.join(temp, 'repo'), 장부: path.join(temp, 'ledger.jsonl'), 문서들: [doc],
      지금: now, 명령줄들: () => '' };
    const baseline = 고르기({ ...options, 집계: 'node' });
    const events = [];
    const actual = 고르기({ ...options, 집계기록: event => events.push(event),
      ...(stagedFile === undefined ? {} : { 묶음훑기: (paths, expected) => scanBatch(paths, expected, stagedFile) }) });
    assert.equal(baseline.옮길.length, 128);
    assert.ok(baseline.옮길.some(row => row.이름 === 'item-031' && row.MB > 0 && row.파일 === 1));
    assert.deepEqual(actual, baseline);
    assert.ok(events.some(e => e.구간 === '임시' && e.폴더수 === 128 && e.방식 === 'go'),
      'The installed scanner must run successfully via --tmp-scan-batch-stdin.');

    // Swap two ordinary fixture directories for the duration of the real Rust
    // scan, then restore the original before Node's final identity check.
    const chosen = path.join(root, 'item-031'), saved = path.join(temp, 'saved'), other = path.join(temp, 'other');
    fs.mkdirSync(other);
    let withheld = false;
    const changed = 고르기({ ...options, 묶음훑기(paths, expected) {
      const i = paths.indexOf(chosen);
      assert.ok(i >= 0 && expected?.[i]?.ino > 0n);
      fs.renameSync(chosen, saved);
      fs.renameSync(other, chosen);
      try {
        const rows = scanBatch(paths, expected, stagedFile);
        withheld = rows?.[i]?.없음 === true;
        return rows;
      } finally {
        fs.renameSync(chosen, other);
        fs.renameSync(saved, chosen);
      }
    } });
    assert.equal(withheld, true, 'a different directory was scanned at the original path');
    assert.ok(changed.멈춤);
    assert.deepEqual(changed.옮길, []);

    // A normal text fixture is readable but cannot be opened for writing while held.
    withLockedExecutable(doc, () => {
      assert.equal(fs.readFileSync(doc, 'utf8'), '');
      assert.throws(() => {
        const fd = fs.openSync(doc, 'r+');
        fs.closeSync(fd);
      }, err => ['EPERM', 'EACCES', 'EBUSY'].includes(err.code));
    });
    fs.closeSync(fs.openSync(doc, 'r+'));
    return { candidates: actual.옮길.length, engine: 'rust' };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function verifyFailedStage() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tmp-scan-install-order-'));
  try {
    const source = verifiedHelper();
    const result = spawnSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict'), fs = require('node:fs');
      const { file } = require('./batch.cjs').installation();
      const mkdtemp = fs.mkdtempSync;
      let tested = false;
      fs.mkdtempSync = function(prefix, ...args) {
        if (!prefix.endsWith('synk-tmp-scan-installed-')) return mkdtemp.call(this, prefix, ...args);
        assert.equal(fs.existsSync(file), false);
        tested = true;
        throw Error('fixture: cannot start installation check');
      };
      assert.throws(() => require('./install.cjs').install(['--from', process.argv[1]]), /fixture: cannot start/);
      assert.equal(tested, true);
      assert.equal(fs.existsSync(file), false);
    `, source], { cwd: __dirname, env: { ...process.env, LOCALAPPDATA: temp }, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const result = verifyInstalled();
  verifyFailedStage();
  console.log(JSON.stringify(result));
}
module.exports = { verifyInstalled };
