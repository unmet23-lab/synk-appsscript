'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const powershell = () => path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// This function is embedded in the temporary debug worker only. Keep the real restic
// process, OS pipes, lock and child 'close' event. The producer keeps stdin open
// until cancellation, so a busy test machine cannot miss the live upload.
function gateBackupChild() {
  const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
  const gate = path.join(process.env.SWB_ROOT, 'upload-gate');
  const spawn = cp.spawn;
  function waitForFile(file, ms) {
    const sleeper = new Int32Array(new SharedArrayBuffer(4)), until = Date.now() + ms;
    while (!fs.existsSync(path.join(gate, file))) {
      if (Date.now() >= until) throw Error('timed out waiting for ' + file);
      Atomics.wait(sleeper, 0, 0, 25);
    }
  }
  cp.spawn = function (exe, args, options) {
    if (exe !== process.env.SWB_RESTIC || !Array.isArray(args) || !fs.existsSync(gate))
      return spawn(exe, args, options);
    const command = args[args.indexOf('--retry-lock') + 2];
    function observed(argv, opts) {
      const child = spawn(exe, argv, opts);
      const trace = path.join(gate, 'restic.jsonl');
      const source = process.env.SWB_MODE === 'run' ? 'runner' : 'host';
      const readData = command === 'check' ? argv.includes('--read-data') : undefined;
      const record = detail => fs.appendFileSync(trace, JSON.stringify({ at: Date.now(), source, command, pid: child.pid, readData, ...detail }) + '\n');
      record({ event: 'start' });
      let lockOwner;
      child.stderr?.on('data', bytes => {
        const id = /locked[^\n]*?\bPID (\d+)/i.exec(bytes.toString())?.[1];
        if (id) lockOwner = Number(id);
      });
      child.once('exit', (code, signal) => {
        record({ event: 'exit', code, signal, lockOwner });
        if (source === 'runner' && code === 11 && fs.existsSync(path.join(gate, 'with-handle')))
          fs.writeFileSync(path.join(gate, 'lock-busy'), command);
      });
      return child;
    }
    if (command === 'unlock' && fs.existsSync(path.join(gate, 'lock-busy')))
      waitForFile('handle-released', 30000);
    const end = args.lastIndexOf('--');
    if (command !== 'backup' || end < 0) return observed(args, options);

    if (process.env.SWB_MODE === 'run') {
      // The host must finish and its pipe must reach EOF even when its runner is busy.
      fs.writeFileSync(path.join(gate, 'runner-waiting'), String(process.pid));
      waitForFile('release', 120000);
      // The runner reads the actual source tree and makes the restorable snapshot.
      return observed(args, options);
    }

    // Restic reads a real stream and writes encrypted data packs to the same repository.
    // The test observes a completed pack before requesting shutdown. No restic result is mocked.
    const input = fs.createReadStream(path.join(args[end + 1], 'handoff.bin'));
    const child = observed([...args.slice(0, end), '--pack-size', '4', '--stdin', '--stdin-filename', 'handoff.bin'],
      { ...options, stdio: ['pipe', ...options.stdio.slice(1)] });
    child.stdin.on('error', () => {});
    input.on('error', error => child.stdin.destroy(error));
    input.pipe(child.stdin, { end: false });
    // Observe the actual OS close. Hold delivery to the engine's listeners so the
    // test can distinguish "sent kill" from "awaited close" on a fast Windows PC.
    const emit = child.emit;
    child.emit = function (event, ...values) {
      if (event !== 'close') return emit.call(this, event, ...values);
      input.destroy();
      const closed = path.join(gate, 'restic-closed');
      fs.writeFileSync(closed + '.tmp', JSON.stringify({ code: values[0], signal: values[1] }));
      fs.renameSync(closed + '.tmp', closed);
      const until = Date.now() + 30000;
      const poll = setInterval(() => {
        if (!fs.existsSync(path.join(gate, 'deliver-close')) && Date.now() < until) return;
        clearInterval(poll);
        emit.call(child, event, ...values);
      }, 20);
      return true;
    };
    return child;
  };
}

// A debug build reads the test's private manifest. Only its disposable copy gets the
// gate and an updated integrity entry; the distributed engine and manifests never do.
function instrumentUpload(resources) {
  const file = 'worker/dispatcher.cjs', worker = path.join(resources, file);
  const bytes = Buffer.concat([Buffer.from(`'use strict';\n(${gateBackupChild.toString()})();\n`), fs.readFileSync(worker)]);
  fs.writeFileSync(worker, bytes);
  const manifestFile = path.join(resources, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.files[file] = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
}

// Windows can keep a terminated process visible by PID while an observer has its
// process handle open. This fixture holds that handle until restic reports the lock.
async function keepProcessHandle(pid) {
  const child = spawn(powershell(), ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $p=[Diagnostics.Process]::GetProcessById([int]$env:SWB_QA_RESTIC_PID); " +
    "try { [void]$p.Handle; [Console]::WriteLine('held'); [Console]::In.ReadToEnd() | Out-Null } finally { $p.Dispose() }"],
  { env: { ...process.env, SWB_QA_RESTIC_PID: String(pid) }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let output = '', errors = '';
  child.stdin.on('error', () => {});
  child.stderr.setEncoding('utf8').on('data', data => { errors += data; });
  const closed = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  const ready = new Promise(resolve => child.stdout.setEncoding('utf8').on('data', data => {
    output += data;
    if (output.includes('held\n') || output.includes('held\r\n')) resolve();
  }));
  const prematureExit = closed.then(code => { throw Error('Could not hold restic process handle (' + code + '): ' + errors); });
  const timer = setTimeout(() => child.kill(), 30000);
  try { await Promise.race([ready, prematureExit]); }
  finally { clearTimeout(timer); }
  return async () => {
    child.stdin.end();
    if (await closed !== 0) throw Error('Could not release restic process handle: ' + errors);
  };
}

// After an early assertion, the host may have launched a runner that has not yet
// opened the test gate. Once this specific host has exited it can spawn no more.
function waitForRunChild(hostPid) {
  const run = spawnSync(powershell(), ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter (\"ParentProcessId = {0} AND Name = 'WorkBackupRun.exe'\" -f [int]$env:SWB_QA_HOST_PID) | " +
    "ForEach-Object { $p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; if ($null -ne $p) { try { if (!$p.WaitForExit(120000)) { throw 'test runner did not exit' } } finally { $p.Dispose() } } }"],
  { env: { ...process.env, SWB_QA_HOST_PID: String(hostPid) }, windowsHide: true, timeout: 130000, encoding: 'utf8' });
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Could not await the private runner: ' + run.stderr);
}

module.exports = { instrumentUpload, keepProcessHandle, waitForRunChild };
