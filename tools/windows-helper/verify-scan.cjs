'use strict';

// Windows: node tools/windows-helper/verify-scan.cjs (installed pinned helper and pwsh)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const child = require('node:child_process');
const { execFileSync } = child;
const calls = [];
let damageOutput;

// Observe the actual process choice. For the JS validation cases only, change
// the JSON returned by a successful native call before the caller sees it.
child.execFileSync = (command, args, options) => {
  if (args[0] === 'worktree-scan') {
    calls.push('rust');
    const output = execFileSync(command, args, options);
    return damageOutput ? JSON.stringify(damageOutput(JSON.parse(output))) : output;
  }
  if (args.includes(path.resolve(__dirname, '../onedrive-worktree-scan.ps1'))) calls.push('pwsh');
  return execFileSync(command, args, options);
};
const { scanWorktrees } = require('../onedrive-backup.cjs');
const { installation, verifiedHelper } = require('../lib/windows-helper.cjs');
const { GENERATED_DIRECTORY } = require('../이어하기꾸러미.js');
const fallback = path.resolve(__dirname, '../onedrive-worktree-scan.ps1');
const installed = process.env.LOCALAPPDATA;
const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'synk-verify-scan-'));
const roots = Array.from({ length: 4 }, (_, n) => path.join(temp, '편 ' + n));

function reference() {
  const input = JSON.stringify({ roots, skip: GENERATED_DIRECTORY.source });
  return JSON.parse(execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', fallback],
    { input, encoding: 'utf8', windowsHide: true }));
}

function verify(label, expected, processes) {
  calls.length = 0;
  const rows = [...scanWorktrees(roots.map(root => ({ root }))).values()];
  assert.deepEqual(calls, processes, label);
  assert.deepEqual(rows, expected, label);
}

try {
  verifiedHelper();
  for (const root of roots) {
    for (let d = 0; d < 12; d++) {
      const folder = path.join(root, '폴더' + d);
      fs.mkdirSync(folder, { recursive: true });
      for (let n = 0; n < 25; n++) fs.writeFileSync(path.join(folder, '문서' + n + (n % 5 ? '.txt' : '.MD')), String(d + n));
    }
    fs.mkdirSync(path.join(root, 'nOdE_mOdUlEs'));
    fs.writeFileSync(path.join(root, 'nOdE_mOdUlEs', 'ignore.md'), 'ignored');
    fs.symlinkSync(path.join(root, '폴더0'), path.join(root, '정션'), 'junction');
  }
  const expected = reference();
  assert.equal(expected.length, 4);
  for (const row of expected) {
    assert.equal(row.files, 300);
    assert.equal(row.md.length, 60);
  }
  verify('installed', expected, ['rust']);
  process.env.LOCALAPPDATA = path.join(temp, 'isolated-app-data');
  verify('missing executable', expected, ['pwsh']);
  const { file } = installation();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'corrupt test fixture', { flag: 'wx' });
  verify('wrong hash', expected, ['pwsh']);
  process.env.LOCALAPPDATA = installed;

  for (const [label, corrupt] of [
    ['missing row', rows => rows.slice(1)],
    ['wrong root', rows => rows.toReversed()],
    ['invalid count', rows => [{ ...rows[0], files: 0 }, ...rows.slice(1)]],
    ['bad fingerprint', rows => [{ ...rows[0], fingerprint: '' }, ...rows.slice(1)]],
    ['unsafe path', rows => [{ ...rows[0], md: ['../outside.md'] }, ...rows.slice(1)]],
  ]) {
    damageOutput = corrupt;
    verify(label, expected, ['rust', 'pwsh']);
  }
  damageOutput = undefined;
  // Rust and .NET differ on long s (ſ) in case-insensitive directory names.
  const unusual = path.join(roots[0], 'diſt-abc');
  fs.mkdirSync(unusual);
  fs.writeFileSync(path.join(unusual, 'real.md'), 'keep');
  const rescued = reference();
  assert.ok(rescued[0].md.includes('diſt-abc/real.md'));
  verify('native process error', rescued, ['rust', 'pwsh']);
  console.log('작업트리 4개, 파일 1,200개, MD 240개 일치. 미설치, 해시 오류, 응답 오류 5종, 실행 오류 복귀 통과.');
} finally {
  child.execFileSync = execFileSync;
  if (installed === undefined) delete process.env.LOCALAPPDATA;
  else process.env.LOCALAPPDATA = installed;
  fs.rmSync(temp, { recursive: true, force: true });
}
