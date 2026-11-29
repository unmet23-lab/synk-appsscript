'use strict';

// node tools/windows-helper/verify-priority.cjs [--powershell]
// Test the real foreground hook on a disposable claude-code/claude.exe parent.
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hook = path.resolve(__dirname, '../세션우선순위.js');

function fixture(node, checkNative) {
  assert.equal(process.execPath.toLowerCase(), path.join(os.tmpdir(), 'claude-code', 'claude.exe').toLowerCase());
  assert.ok(fs.existsSync(path.join(os.tmpdir(), 'synk-세션우선순위.lock')));
  os.setPriority(0, os.constants.priority.PRIORITY_NORMAL);
  // One additional probe preloads this file. PowerShell fallback cannot satisfy it.
  const args = checkNative ? ['--require', __filename, hook] : [hook];
  const start = performance.now();
  const result = childProcess.spawnSync(node, args, { encoding: 'utf8', windowsHide: true });
  const elapsedMs = Math.round(performance.now() - start);
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
  assert.equal(os.getPriority(0), os.constants.priority.PRIORITY_BELOW_NORMAL);
  console.log(elapsedMs);
}

function measure(powershell) {
  if (process.platform !== 'win32') throw new Error('Windows에서 실행해 주세요.');
  if (!powershell) require('../lib/windows-helper.cjs').verifiedHelper();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-hook-fixture-'));
  const code = path.join(root, 'claude-code');
  const fakeClaude = path.join(code, 'claude.exe');
  const lock = path.join(root, 'synk-세션우선순위.lock');
  fs.mkdirSync(code);
  try {
    try { fs.linkSync(process.execPath, fakeClaude); }
    catch { fs.copyFileSync(process.execPath, fakeClaude, fs.constants.COPYFILE_EXCL); }
    const env = { ...process.env, TEMP: root, TMP: root };
    if (powershell) env.LOCALAPPDATA = path.join(root, 'empty-install');
    const times = [];
    for (let i = 0; i < (powershell ? 4 : 5); i++) {
      // Keep the real background worker away from all other processes.
      fs.writeFileSync(lock, 'fixture');
      const args = [__filename, '--fixture', process.execPath];
      if (i === 4) args.push('--check-native');
      const result = childProcess.spawnSync(fakeClaude, args, { env, encoding: 'utf8', windowsHide: true });
      if (result.error) throw result.error;
      assert.equal(result.status, 0, result.stderr);
      if (i < 4) times.push(Number(result.stdout.trim()));
    }
    const sorted = [...times].sort((a, b) => a - b);
    console.log(JSON.stringify({ mode: powershell ? 'PowerShell' : 'Rust', timesMs: times,
      medianMs: (sorted[1] + sorted[2]) / 2, applied: true }));
  } finally {
    // A late-starting worker also sees no writable temp directory after the rename.
    const finished = root + '-finished';
    fs.renameSync(root, finished);
    fs.rmSync(path.join(finished, path.basename(lock)), { force: true });
    fs.rmSync(path.join(finished, 'claude-code', 'claude.exe'), { force: true });
    fs.rmdirSync(path.join(finished, 'claude-code'));
    fs.rmdirSync(finished);
  }
}

if (require.main === module) {
  if (process.argv[2] === '--fixture') fixture(process.argv[3], process.argv.includes('--check-native'));
  else measure(process.argv.includes('--powershell'));
} else if (process.execArgv.includes(__filename)) {
  const exec = childProcess.execFileSync;
  childProcess.execFileSync = function (file, ...args) {
    if (path.basename(file).toLowerCase() === 'powershell.exe') throw new Error('Rust 경로 확인 중');
    return exec.call(this, file, ...args);
  };
}
