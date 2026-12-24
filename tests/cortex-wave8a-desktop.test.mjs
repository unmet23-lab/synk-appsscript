import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { loadWatch } from './_부하판정.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {createHash, randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import childProcess, {ChildProcess, execFileSync, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {performance} from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const src = path.join(root, 'desktop', 'src');
const rust = name => fs.readFileSync(path.join(src, '..', 'windows-pc-audit', 'src', name + '.rs'), 'utf8');
const native = require('../desktop/src/pc-audit-native.cjs');
const {scanProject, scanProjectAsync} = require('../desktop/src/harness-clean-scan.cjs');
const host = require('../desktop/src/office-feature-harness-clean-host.cjs');
const win = process.platform === 'win32' && process.arch === 'x64';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const env = mode => ({...process.env, SYNK_DESKTOP_NATIVE: mode, SYNK_PC_AUDIT_NATIVE: '1'});
const modes = win ? ['require', 'off'] : ['off', 'auto'];

function modeForTest(t, mode) {
  for (const [key, value] of Object.entries({SYNK_DESKTOP_NATIVE: mode, SYNK_PC_AUDIT_NATIVE: '1'})) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = value;
  }
}

function fixture(t) {
  const tmp = fs.realpathSync.native(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, 'solio-wave8a-'));
  t.after(() => {
    assert.equal(path.dirname(dir), tmp);
    assert.ok(path.basename(dir).startsWith('solio-wave8a-'));
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5});
  });
  return dir;
}

// Install before requiring the product modules so destructured sync calls are
// observed too. Only the test's own ACL queries use the original named import.
function watchChildren(t) {
  const seen = [];
  const original = ChildProcess.prototype.spawn;
  t.mock.method(ChildProcess.prototype, 'spawn', function (options) {
    seen.push(path.basename(options.file).toLowerCase());
    return original.call(this, options);
  });
  for (const method of ['spawnSync', 'execFileSync']) {
    const run = childProcess[method];
    t.mock.method(childProcess, method, function (file, ...args) {
      seen.push(path.basename(file).toLowerCase());
      return run.call(this, file, ...args);
    });
  }
  return seen;
}

test('desktop workspace is independent, pins match and both Node-API exports work', async t => {
  const workspace = fs.readFileSync(path.join(src, '..', 'Cargo.toml'), 'utf8');
  assert.match(workspace, /exclude\s*=\s*\["installer-hash"\]/);
  for (const crate of ['windows-pc-audit', 'windows-tray-memory']) {
    assert.match(fs.readFileSync(path.join(src, '..', crate, 'Cargo.toml'), 'utf8'), /desktop-napi-common/);
    assert.equal(fs.existsSync(path.join(src, '..', crate, 'Cargo.lock')), false);
  }
  assert.ok(fs.existsSync(path.join(src, '..', 'installer-hash', 'Cargo.lock')));
  for (const name of ['pc-audit', 'tray-memory']) {
    const base = path.join(src, 'native', name + '-win-x64');
    assert.equal(sha(fs.readFileSync(base + '.node')), fs.readFileSync(base + '.sha256', 'utf8').trim());
  }
  const common = fs.readFileSync(path.join(src, '..', 'desktop-napi-common', 'src', 'lib.rs'), 'utf8');
  assert.match(common, /napi_create_string_utf8/);
  assert.doesNotMatch(common, /napi_create_external/);
  if (!win) return;
  modeForTest(t, 'require');
  const tray = require('../desktop/src/platform-tray-memory.cjs').loadNative();
  assert.equal(tray('cancel'), 0);
  assert.equal(tray('next'), 2);
  assert.equal(typeof tray.cardDriveType, 'function');
  assert.equal(typeof native.verifyAndLoadNative().runAsync, 'function');
  assert.throws(() => native.runNativeCommand({cmd: 'harness_fast_inventory'}), {code: 'async-required'});
  assert.ok((await native.readProfileLightAsync()).drives.length > 0);
  assert.ok(Array.isArray(await native.readSecurityPortsAsync()));
  await assert.rejects(native.runNativeCommandAsync({cmd: 'not-a-command'}), {code: 'unknown-command'});
});

test('required mode exposes load, execution, timeout and cancellation errors, off never calls an addon', async () => {
  const options = {platform: 'win32', env: env('require'), addon: {runAsync: () => '{"ok":false,"error":"failed"}'}};
  const payload = {cmd: 'profile_light'};
  if (process.arch === 'x64') {
    await assert.rejects(native.runNativeCommandAsync(payload, options), {code: 'failed'});
    await assert.rejects(native.runNativeCommandAsync(payload, {...options, addon: {}}), {code: 'missing-async-export'});
    await assert.rejects(native.runNativeCommandAsync(payload, {...options, timeoutMs: 0}), {code: 'timeout'});
    assert.throws(() => native.runNativeCommand(payload, options), {code: 'missing-sync-export'});
  }
  await assert.rejects(native.runNativeCommandAsync(payload, {...options, platform: 'linux'}), {code: 'unavailable'});
  assert.equal(await native.runNativeCommandAsync(payload, {...options, env: env('auto')}), null);
  let calls = 0;
  for (const settings of [env('off'), {...env('auto'), SYNK_PC_AUDIT_NATIVE: '0'}]) {
    assert.equal(await native.runNativeCommandAsync(payload, {...options, env: settings, addon: {runAsync: () => ++calls}}), null);
  }
  assert.equal(calls, 0);
});

// Reads can fall back to PowerShell. Locks and access changes cannot, so a full
// pool must delay them, never fail them and never start them after their owner gave up.
test('a full worker pool delays locks and access changes and refuses reads at once', async () => {
  if (process.arch !== 'x64') return;
  let busy = 0, calls = 0;
  const addon = {runAsync: async () => {
    calls += 1;
    return busy-- > 0 ? '{"ok":false,"error":"busy"}' : '{"ok":true,"data":{"ok":true}}';
  }};
  const session = native.nativeSession({platform: 'win32', env: env('require'), addon});
  for (const cmd of ['winlock_acquire', 'winlock_write', 'winlock_setup_start', 'winlock_setup_wait', 'dacl_restrict_current_user']) {
    busy = 3;
    calls = 0;
    assert.deepEqual(await session.callAsync({cmd, token: '1'}), {ok: true}, cmd);
    assert.equal(calls, 4, cmd);
  }
  busy = 3;
  calls = 0;
  await assert.rejects(session.callAsync({cmd: 'profile_light'}), {code: 'busy'});
  assert.equal(calls, 1);
  busy = Infinity;
  await assert.rejects(session.callAsync({cmd: 'winlock_write', token: '1'}, {timeoutMs: 120}), {code: 'timeout'});
  busy = calls = 0;
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(calls, 0);

  busy = Infinity;
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 40);
  await assert.rejects(session.callAsync({cmd: 'winlock_setup_start', token: '1'}, {signal: stop.signal}), {code: 'cancelled'});
  // The event loop stalls from 60 to 300 ms. The retry due at about 75 ms must notice the 100 ms deadline.
  const start = performance.now();
  let last = 0;
  addon.runAsync = async () => { last = performance.now() - start; return '{"ok":false,"error":"busy"}'; };
  setTimeout(() => { while (performance.now() - start < 300); }, 60);
  await assert.rejects(session.callAsync({cmd: 'winlock_write', token: '1'}, {timeoutMs: 100}), {code: 'timeout'});
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.ok(last < 300, 'started again ' + Math.round(last) + ' ms after the call');

  // A later start gets only the time that is left.
  const limits = [];
  addon.runAsync = async input => {
    limits.push(JSON.parse(input).timeoutMs);
    return limits.length < 3 ? '{"ok":false,"error":"busy"}' : '{"ok":true,"data":{"ok":true}}';
  };
  await session.callAsync({cmd: 'winlock_write', token: '1'}, {timeoutMs: 5000});
  assert.equal(limits[0], 5000);
  assert.ok(limits[1] < 5000 && limits[2] < limits[1] && limits.every(Number.isSafeInteger), String(limits));
});

test('a setup check that runs out of time is told to stop', async () => {
  if (process.arch !== 'x64') return;
  const sent = [];
  const addon = {
    run: input => { sent.push(JSON.parse(input)); return '{"ok":true,"data":{"cancelled":true}}'; },
    runAsync: input => { sent.push(JSON.parse(input)); return new Promise(() => {}); },
  };
  const session = native.nativeSession({platform: 'win32', env: env('require'), addon});
  await assert.rejects(session.callAsync({cmd: 'winlock_acquire', kind: 'setup', path: 'C:\\setup.exe'}, {timeoutMs: 30}), {code: 'timeout'});
  assert.deepEqual(sent.map(x => x.cmd), ['winlock_acquire', 'cancel']);
  assert.ok(sent[0].cancelId);
  assert.equal(sent[1].cancelId, sent[0].cancelId);
});

// The 100 ms target is judged only when the machine was quiet before, during and after the measurements, as S390
// (tests/_부하판정.cjs). On 12-20 a busy PC held this probe for 112 ms and blocked an unrelated push. The verdict waits
// for every other check of the test, because a check that fails after t.skip is reported as skipped, not failed.
function responsiveWatch(t) {
  const watch = loadWatch();
  const blocked = [];
  return {
    async run(label, operation) {
      let last = performance.now(), max = 0, ticks = 0;
      const start = last;
      const tick = () => {
        const now = performance.now();
        max = Math.max(max, now - last - 10);
        last = now;
      };
      // Queue a turn before starting the worker. A fast reply need not span two
      // Windows timer intervals, but synchronous work must still fail this probe.
      let yielded = false;
      const turn = setImmediate(() => { yielded = true; });
      const timer = setInterval(() => { ticks++; tick(); }, 10);
      let result;
      try {
        result = await operation();
        tick(); // Include message deserialization at the end of the last turn.
      } finally { clearImmediate(turn); clearInterval(timer); }
      t.diagnostic(label + ' ' + Math.round(last - start) + ' ms, ' + ticks + ' ticks, max delay ' + max.toFixed(1) + ' ms');
      assert.ok(yielded, label + ' must yield while the scan is running');
      if (!(max < 100)) { blocked.push(label + ' blocked for ' + max.toFixed(1) + ' ms'); watch.missed(); }
      return result;
    },
    /** Call last, after every other check of the test. */
    judge() {
      if (blocked.length && !watch.skipIfLoaded(t, 'event loop 100 ms target (' + blocked.join(', ') + ')')) {
        assert.fail('blocked in a quiet run: ' + blocked.join(', '));
      }
    },
  };
}

test('harness inventory, analysis and host summary agree across engines, including ordered limits and link rejection', async t => {
  const base = fixture(t);
  const dir = path.join(base, 'project');
  const vendor = path.join(dir, 'node_modules');
  const outside = path.join(base, 'outside');
  fs.mkdirSync(vendor, {recursive: true});
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'escaped.js'), 'throw 1');
  fs.symlinkSync(outside, path.join(dir, 'redirect'), win ? 'junction' : 'dir');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'ignored.cjs'), 'throw 1');
  fs.writeFileSync(path.join(dir, 'index.js'), "require('./한글')");
  fs.writeFileSync(path.join(dir, '한글.js'), 'module.exports = 1;');
  fs.writeFileSync(path.join(dir, 'unused.js'), 'module.exports = 0;');
  fs.writeFileSync(path.join(dir, 'one.txt'), 'hardlink');
  fs.linkSync(path.join(dir, 'one.txt'), path.join(dir, 'two.txt'));
  const stress = process.env.SYNK_WAVE8A_STRESS === '1';
  const files = stress ? 149999 : 6000;
  for (let i = 0; i < files; i++) fs.writeFileSync(path.join(vendor, 'module-' + i + '.txt'), '');
  if (stress) {
    // Six project entries above plus 49,994 files. node_modules counts toward the vendor limit.
    for (let i = 0; i < 49994; i++) fs.writeFileSync(path.join(dir, 'asset-' + i + '.txt'), '');
  }
  if (win) {
    // Dispatch registers the cancel flag before the dedicated thread starts.
    const addon = native.verifyAndLoadNative();
    const cancelId = randomBytes(16).toString('hex');
    const work = addon.runAsync(JSON.stringify({cmd: 'harness_fast_inventory', root: dir, cancelId}));
    const cancel = () => JSON.parse(addon.run(JSON.stringify({cmd: 'cancel', cancelId}))).data.cancelled;
    const pending = cancel();
    const reply = JSON.parse(await work);
    if (pending) assert.equal(reply.error, 'cancelled');
    else assert.equal(reply.data.files.length, files + 3 + (stress ? 49994 : 0));
    assert.equal(cancel(), false);
  }
  let previous, summary;
  const ctx = {
    member: 'wave8a', dept: {id: 'dev', folder: dir}, action: 'scan', args: {}, current: () => true,
    store: {dir: () => base, line: (_, job) => job(), writeJson: async () => {}, readJson: async () => null},
  };
  t.after(() => host.keepOnly(null));
  modeForTest(t, modes[0]);
  const loop = responsiveWatch(t);
  for (const mode of modes) {
    process.env.SYNK_DESKTOP_NATIVE = mode;
    const {engine, inventory} = await loop.run(mode + ' inventory', () => native.harnessFastInventory(dir));
    assert.equal(engine, mode === 'require' ? 'rust' : 'js');
    assert.equal(inventory.files.length, files + 3 + (stress ? 49994 : 0));
    assert.deepEqual(inventory.directories, ['node_modules']);
    assert.equal(inventory.issues.filter(i => i.kind === 'hardlink').length, 2);
    assert.ok(inventory.issues.some(i => i.kind === 'symlink' && i.path === 'redirect'));
    assert.equal(inventory.files.some(f => /escaped|ignored/.test(f.path)), false);
    if (previous) 큰견줌(inventory, previous);
    previous = inventory;
    const current = await loop.run(mode + ' host', () => host.act(ctx));
    assert.equal(current.ok, true);
    assert.equal(current.issues, 3);
    assert.equal(current.counts.protected, files + (stress ? 49994 : 0));
    if (summary) assert.deepEqual(current, summary);
    summary = current;
    await assert.rejects(native.harnessFastInventory(path.join(dir, 'redirect')));
    const controller = new AbortController();
    // Abort on the first batch acknowledgement, before the worker can
    // send the next batch. There is no timer racing with a fast scan.
    const send = Worker.prototype.postMessage;
    const gate = t.mock.method(Worker.prototype, 'postMessage', function (message, ...args) {
      if (message === 'next') return controller.abort();
      return send.call(this, message, ...args);
    });
    try {
      await assert.rejects(native.harnessFastInventory(dir, {signal: controller.signal}), {name: 'AbortError'});
      assert.ok(controller.signal.aborted);
    } finally { gate.mock.restore(); }
  }
  if (stress) {
    fs.writeFileSync(path.join(vendor, 'overflow.txt'), '');
    const {inventory} = await native.harnessFastInventory(dir, {env: env(modes[0])});
    assert.equal(inventory.files.length, files + 3 + 49994);
    assert.equal(inventory.issues.at(-1).kind, 'limit');
    assert.match(inventory.issues.at(-1).path, /^node_modules\//);
  }
  const clean = path.join(base, 'clean');
  fs.mkdirSync(clean);
  fs.writeFileSync(path.join(clean, 'index.js'), "require('./used.js')");
  fs.writeFileSync(path.join(clean, 'used.js'), 'exports.value = 2');
  fs.writeFileSync(path.join(clean, 'orphan.js'), 'exports.value = 3');
  fs.mkdirSync(path.join(clean, 'nested'));
  fs.writeFileSync(path.join(clean, 'nested', 'file.ts'), 'export const file = 1;');
  const original = scanProject(clean);
  for (const mode of modes) assert.deepEqual(await scanProjectAsync(clean, {env: env(mode)}), original);
  assert.ok(original.files.some(f => f.path === 'orphan.js' && f.category === 'orphan'));
  loop.judge();
});

// Creating 50,000 files is setup, not the work under test. On a busy Windows
// system disk it alone outlasted the related-test runner's 120 s per-test
// default (12-18). Each scan keeps 120 s, the deadline the product gives one
// harness inventory call, so a slow or stuck engine still fails. Only the
// fixture may take up to 14 minutes, just under the runner's 15-minute batch
// limit, which still bounds the whole run.
test('the first entry beyond the project limit returns the complete allowed prefix', {timeout: 840000}, async t => {
  const dir = fixture(t);
  const {LIMITS} = require('../desktop/src/harness-clean-fs.cjs');
  const max = LIMITS.maxEntries;
  const made = performance.now();
  for (let i = 0; i < max; i++) fs.writeFileSync(path.join(dir, i + '.txt'), '');
  t.diagnostic('limit fixture ' + max + ' files ' + Math.round(performance.now() - made) + ' ms');
  const scanned = performance.now();
  const scan = async mode =>
    (await native.harnessFastInventory(dir, {env: env(mode), signal: AbortSignal.timeout(120000)})).inventory;
  const full = await scan(modes[0]);
  assert.equal(full.files.length, max);
  assert.deepEqual(full.issues, []);
  fs.writeFileSync(path.join(dir, 'overflow.txt'), '');
  const names = fs.readdirSync(dir);
  assert.equal(names.length, max + 1);
  for (const mode of modes) {
    const partial = await scan(mode);
    assert.equal(partial.files.length, max);
    assert.equal(partial.issues.length, 1);
    assert.equal(partial.issues[0].kind, 'limit');
    const accepted = new Set(partial.files.map(f => f.path));
    assert.equal(accepted.size, max);
    assert.deepEqual(names.filter(name => !accepted.has(name)), [partial.issues[0].path]);
  }
  t.diagnostic('limit scans ' + Math.round(performance.now() - scanned) + ' ms');
});

test('verify ignores control messages and aborts without consuming cancel as a check', {timeout: 30000}, async t => {
  const dir = fixture(t);
  const content = 'exports.orphan = 1;';
  fs.writeFileSync(path.join(dir, 'index.js'), 'module.exports = 1;');
  fs.writeFileSync(path.join(dir, 'orphan.js'), content);
  const options = {approved: [{path: 'orphan.js', sha256: sha(content)}], commands: [{file: 'node', args: ['-v']}]};
  const worker = new Worker(path.join(src, 'harness-clean-worker-entry.cjs'), {
    workerData: {harnessClean: true, task: 'verify', root: dir, options},
  });
  t.after(() => worker.terminate());
  const [first] = await once(worker, 'message');
  assert.equal(first.settings?.phase, 'baseline', first.result?.reason);
  worker.postMessage('next');
  worker.postMessage({key: 'unrelated'});
  worker.postMessage({check: {passed: true}});
  const [second] = await once(worker, 'message');
  assert.equal(second.settings?.phase, 'cleaned', second.result?.reason);
  worker.postMessage('cancel');
  const [{result}] = await once(worker, 'message');
  assert.equal(result.passed, false);
  assert.deepEqual(result.checks, [{passed: true}]);
  assert.match(result.reason, /abort/i);
});

function locked(file) {
  for (const operation of [() => fs.writeFileSync(file, 'wrong'), () => fs.unlinkSync(file),
    () => fs.renameSync(file, file + '.moved')]) {
    assert.throws(operation, error => ['EBUSY', 'EPERM'].includes(error.code), 'Windows must exclude writes and deletes');
  }
}

test('only ERROR_CANCELLED means declined and the native setup wait observes abort and timeout', async () => {
  const setup = rust('setup');
  assert.match(setup, /ShellExecuteExW\(&mut exec\);\s*let err = GetLastError\(\);\s*CoUninitialize\(\);/);
  assert.match(setup, /if started == 0\s*\{\s*return if err == ERROR_CANCELLED\s*\{\s*Ok\(None\)\s*\} else \{\s*Err\(format!\("setup-launch-failed:\{err\}"\)\)/);
  assert.doesNotMatch(setup, /\bINFINITE\b/);
  assert.match(setup, /fMask: [^,]*\bSEE_MASK_FLAG_NO_UI\b/);
  assert.match(rust('winlock'), /\.contains_key\(&token\)/);
  if (!win) return;
  // Never trigger a real elevation prompt in an unattended test. Exercise the
  // N-API error envelope and JS wait cancellation with a controlled addon.
  const request = {cmd: 'winlock_setup_start', token: '1'};
  for (const err of [2, 5, 193, 1260]) {
    const code = 'setup-launch-failed:' + err;
    const addon = {runAsync: () => JSON.stringify({ok: false, error: code})};
    await assert.rejects(native.runNativeCommandAsync(request, {env: env('require'), addon}), {code});
  }
  const declined = {ok: true, outcome: 'declined'};
  const addon = {runAsync: () => JSON.stringify({ok: true, data: declined})};
  assert.deepEqual(await native.runNativeCommandAsync(request, {env: env('require'), addon}), declined);
  const calls = [];
  const pending = native.nativeSession({env: env('require'), addon: {
    runAsync(encoded) { calls.push(JSON.parse(encoded)); return new Promise(() => {}); },
    run(encoded) { calls.push(JSON.parse(encoded)); return '{"ok":true,"data":{"cancelled":true}}'; },
  }});
  const wait = {cmd: 'winlock_setup_wait', token: '2'};
  const controller = new AbortController();
  const work = pending.callAsync(wait, {signal: controller.signal, timeoutMs: 5000});
  controller.abort();
  await assert.rejects(work, {code: 'cancelled'});
  assert.equal(calls[0].timeoutMs, 5000);
  assert.ok(calls[0].cancelId);
  assert.deepEqual(calls[1], {cmd: 'cancel', cancelId: calls[0].cancelId});
  await assert.rejects(pending.callAsync(wait, {timeoutMs: 0}), {code: 'timeout'});
  assert.equal(calls.length, 2);
});

test('cloud placeholders are distinguished from name surrogates on the open handle', () => {
  const handle = rust('file_handle');
  assert.match(handle, /GetFileInformationByHandleEx\(\s*file\.as_raw_handle\(\),\s*FileAttributeTagInfo/);
  const mask = Number(handle.match(/ReparseTag & (0x[0-9a-f_]+) != 0/i)[1].replaceAll('_', ''));
  for (const tag of [0x9000001A, 0x9000F01A]) assert.equal(tag & mask, 0);
  for (const tag of [0xA0000003, 0xA000000C]) assert.notEqual(tag & mask, 0);
  const dacl = rust('dacl');
  assert.match(dacl, /SetSecurityInfo\(\s*file\.as_raw_handle\(\)/);
  assert.doesNotMatch(dacl, /SetNamedSecurityInfoW|final_path/);
  assert.match(dacl, /is_name_surrogate\(&file,/);
  const scan = rust('inventory');
  assert.match(scan, /is_name_surrogate\(&dir,/);
  assert.match(scan, /is_name_surrogate\(&file,/);
  assert.doesNotMatch(scan, /final_path/);
});

if (win) {
  test('verification attaches only a fresh direct child and tracks it by its open handle', async t => {
    modeForTest(t, 'require');
    const child = childProcess.spawn(process.execPath, ['-e', 'process.stdin.resume()'], {
      windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'],
    });
    const closed = once(child, 'close');
    const job = (op, pid, sinceMs) => native.runNativeCommand({cmd: 'harness_verify_job', op, pid, sinceMs});
    let attached = false;
    try {
      await once(child, 'spawn');
      assert.equal(job('attach', process.pid, 0), false);
      assert.equal(job('attach', child.pid, Number.MAX_SAFE_INTEGER), false);
      const list = await native.runNativeCommandAsync({cmd: 'harness_verify_children', pid: process.pid, sinceMs: 0});
      assert.ok(list.includes(child.pid));
      attached = job('attach', child.pid, 0);
      assert.equal(attached, true);
      assert.equal(job('active', child.pid), true);
    } finally {
      child.stdin.end();
      await closed;
      if (attached) assert.equal(job('close', child.pid), true);
    }
  });

  test('native shortform and backup holders pin the real bytes, release immediately and never spawn PowerShell', async t => {
    modeForTest(t, 'require');
    const dir = fixture(t);
    const seen = watchChildren(t);
    const {createWinLock} = require('../desktop/src/solio-shortform-winlock.cjs');
    const {holdSetup} = require('../desktop/src/solio-backup.cjs');
    const lock = createWinLock();
    const bytes = randomBytes(320000);
    const file = path.join(dir, 'new.bin');
    try {
      const parent = await lock.openParent(dir);
      assert.equal(parent.reparse, false);
      const created = await lock.createRelative(parent.handle, 'new.bin');
      assert.equal(created.ok, true);
      assert.equal((await lock.createRelative(parent.handle, 'new.bin')).code, 'EEXIST');
      assert.equal((await lock.writeBytesAndSync(created.handle, bytes)).ok, true);
      assert.equal((await lock.fstat(created.handle)).size, bytes.length);
      assert.deepEqual(await lock.readSha256AndSize(created.handle), {ok: true, size: bytes.length, sha256: sha(bytes)});
      locked(file);
      await lock.close(created.handle);
      fs.writeFileSync(file, 'ok');
      fs.unlinkSync(file);
      const fromFile = await lock.createRelative(parent.handle, 'new.bin');
      const stage = path.join(dir, 'stage.bin');
      fs.writeFileSync(stage, bytes);
      assert.equal((await lock.writeFromFileAndSync(fromFile.handle, stage)).ok, true);
      assert.equal((await lock.readSha256AndSize(fromFile.handle)).sha256, sha(bytes));
    } finally { await lock.dispose(); }
    assert.equal(lock.openCount(), 0);
    const second = createWinLock();
    try {
      const left = await second.openParent(dir);
      const target = await second.createRelative(left.handle, 'racing.bin');
      const pending = second.writeBytesAndSync(target.handle, bytes);
      await second.dispose();
      await pending;
      fs.unlinkSync(path.join(dir, 'racing.bin'));
    } finally { await second.dispose(); }
    const held = await holdSetup(file);
    try {
      assert.equal(held.sha256, sha(bytes));
      assert.deepEqual(fs.readFileSync(file), bytes);
      locked(file);
    } finally { await held.release(); }
    await held.release();
    fs.writeFileSync(file, 'ok');
    fs.unlinkSync(file);
    assert.deepEqual(seen, []);
  });

  const system = path.join(process.env.SystemRoot, 'System32');
  const query = (name, args) => execFileSync(path.join(system, name + '.exe'), args, {windowsHide: true});
  const ownSid = () => query('whoami', ['/user', '/fo', 'csv', '/nh']).toString().match(/S-1-[0-9-]+/)[0];
  function readDacl(target, base) {
    const saved = path.join(base, 'descriptor.acl');
    query('icacls', [target, '/save', saved]);
    // icacls writes the built-in administrator, the account of GitHub's runners, as LA.
    const sid = ownSid();
    const line = fs.readFileSync(saved, 'utf16le').split(/\r?\n/)[1];
    return sid.endsWith('-500') ? line.replaceAll(';LA)', ';' + sid + ')') : line;
  }

  // A pipe that never ends stands in for a drive or share that is too slow.
  async function endlessPipe() {
    const name = '\\\\.\\pipe\\synk-wave8a-' + process.pid + '-' + randomBytes(4).toString('hex');
    const sockets = new Set();
    const server = net.createServer(socket => {
      const drip = setInterval(() => socket.write(Buffer.alloc(1024, 1)), 20);
      sockets.add(socket);
      socket.on('error', () => {}).on('close', () => { clearInterval(drip); sockets.delete(socket); });
    });
    server.listen(name);
    await once(server, 'listening');
    return {name, close() {
      for (const socket of sockets) socket.destroy();
      return new Promise(resolve => server.close(resolve));
    }};
  }
  async function eventually(check, limit = 10000) {
    for (const end = performance.now() + limit; ;) {
      try { return await check(); } catch (error) { if (performance.now() >= end) throw error; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  test('an export that runs out of time stops its native copy and frees the unfinished file', async t => {
    modeForTest(t, 'auto');
    const dir = fixture(t);
    const {createWinLock} = require('../desktop/src/solio-shortform-winlock.cjs');
    const slow = await endlessPipe();
    const lock = createWinLock({opTimeoutMs: 4000});
    try {
      const parent = await lock.openParent(dir);
      const target = await lock.createRelative(parent.handle, 'slow.bin');
      assert.equal(target.ok, true, target.code);
      assert.deepEqual(await lock.writeFromFileAndSync(target.handle, slow.name), {ok: false, code: 'ETIMEDOUT'});
      assert.equal(lock.openCount(), 0);
      await eventually(() => fs.unlinkSync(path.join(dir, 'slow.bin')));
    } finally {
      await lock.dispose();
      await slow.close();
    }
  });

  test('a setup check stops at its own time limit and frees the file, even when nobody cancels it', async t => {
    const file = path.join(fixture(t), 'setup.exe');
    fs.writeFileSync(file, '');
    fs.truncateSync(file, 2 ** 30);
    const reply = await native.verifyAndLoadNative().runAsync(
      JSON.stringify({cmd: 'winlock_acquire', kind: 'setup', path: file, timeoutMs: 20}));
    assert.deepEqual(JSON.parse(reply), {ok: false, error: 'timeout'});
    fs.unlinkSync(file);
  });

  test('an export and an access change wait while other work holds every native slot', async t => {
    modeForTest(t, 'auto');
    const dir = fixture(t);
    const {createWinLock} = require('../desktop/src/solio-shortform-winlock.cjs');
    const {restrictWindowsAcl} = require('../desktop/src/solio-design-binder.cjs');
    const seen = watchChildren(t);
    const addon = native.verifyAndLoadNative();
    const lock = createWinLock();
    const others = [], pipes = [];
    try {
      for (let i = 0; i < 8; i++) {
        const slow = await endlessPipe();
        pipes.push(slow);
        const other = createWinLock({opTimeoutMs: 60000, disposeTimeoutMs: 50});
        others.push(other);
        const parent = await other.openParent(dir);
        const target = await other.createRelative(parent.handle, 'held-' + i + '.bin');
        assert.equal(target.ok, true, target.code);
        void other.writeFromFileAndSync(target.handle, slow.name);
      }
      await eventually(async () => assert.equal(JSON.parse(await addon.runAsync('{"cmd":"profile_slow"}')).error, 'busy'));
      const file = path.join(dir, 'token.json');
      fs.writeFileSync(file, 'fixture');
      let settled = 0;
      const narrowed = restrictWindowsAcl(file).finally(() => { settled += 1; });
      const opened = lock.openParent(dir).finally(() => { settled += 1; });
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.equal(settled, 0);
      await others.pop().dispose();
      assert.equal(await narrowed, true);
      const parent = await opened;
      assert.equal(parent.ok, true, parent.code);
      assert.equal((await lock.createRelative(parent.handle, 'after.bin')).ok, true);
      assert.deepEqual(seen, []);
    } finally {
      // End the copies before the fixture is removed. They still hold its files.
      for (const each of [lock, ...others]) await each.dispose();
      for (const pipe of pipes) await pipe.close();
    }
  });

  test('binder narrows a settings file on a network share as the earlier release did', async t => {
    modeForTest(t, 'auto');
    const base = fixture(t);
    // Inherited access, as under a customer's profile folder. icacls takes that away.
    const dir = path.join(base, 'profile');
    fs.mkdirSync(dir);
    query('icacls', [dir, '/inheritance:r', '/grant:r', '*' + ownSid() + ':(OI)(CI)F', '/grant:r', '*S-1-5-18:(OI)(CI)F']);
    const file = path.join(dir, 'token.json');
    fs.writeFileSync(file, 'fixture');
    const share = '\\\\localhost\\' + file[0] + '$' + file.slice(2);
    if (!fs.existsSync(share)) return t.skip('this account cannot reach the administrative share');
    const {restrictWindowsAcl} = require('../desktop/src/solio-design-binder.cjs');
    assert.match(readDacl(file, base), /;SY\)/);
    assert.equal(await restrictWindowsAcl(share), true);
    assert.match(readDacl(file, base), new RegExp('^D:P(?:AI)?\\(A;;FA;;;' + ownSid() + '\\)$'));
  });

  test('binder protects an open folder and propagates one user ACE to existing and new files', async t => {
    modeForTest(t, 'require');
    const dir = fixture(t);
    const folder = path.join(dir, 'folder');
    const file = path.join(dir, 'file.txt');
    fs.mkdirSync(folder);
    fs.writeFileSync(file, 'fixture');
    const sid = query('whoami', ['/user', '/fo', 'csv', '/nh']).toString().match(/S-1-[0-9-]+/)[0];
    const seen = watchChildren(t);
    const {restrictWindowsAcl} = require('../desktop/src/solio-design-binder.cjs');
    const linked = path.join(dir, 'WAVE8A~1');
    fs.symlinkSync(folder, linked, 'junction');
    await assert.rejects(restrictWindowsAcl(linked), {code: 'acl-unsafe-path'});
    const inside = path.join(folder, 'private.txt');
    fs.writeFileSync(inside, 'fixture');
    assert.equal(await restrictWindowsAcl(path.join(linked, 'private.txt')), true);
    await assert.rejects(native.runNativeCommandAsync({cmd: 'harness_fast_inventory', root: linked}),
      {code: 'invalid-root'});
    fs.unlinkSync(linked);
    const alias = path.join(dir, 'alias.txt');
    fs.linkSync(file, alias);
    await assert.rejects(restrictWindowsAcl(alias), {code: 'acl-unsafe-path'});
    fs.unlinkSync(alias);
    for (const target of [file, inside]) {
      // The binder still holds its writer while the ACL is being set.
      const writer = target === file ? fs.openSync(file, 'r+') : undefined;
      try {
        assert.equal(await restrictWindowsAcl(target), true);
      } finally {
        if (writer !== undefined) fs.closeSync(writer);
      }
      assert.deepEqual(seen, []);
      assert.match(readDacl(target, dir), new RegExp('^D:P(?:AI)?\\(A;;FA;;;' + sid + '\\)$'));
    }
    const existing = path.join(folder, 'existing.txt');
    const created = path.join(folder, 'created.txt');
    fs.writeFileSync(existing, 'before');
    assert.match(readDacl(existing, dir), /^D:(?:AI)?(?:\([^;]+;ID;[^)]+\))+$/);
    const dirHandle = fs.opendirSync(folder);
    try {
      assert.equal(await restrictWindowsAcl(folder), true);
    } finally {
      dirHandle.closeSync();
    }
    assert.match(query('icacls', [folder]).toString(), /\(OI\)\(CI\)\(F\)/);
    assert.match(readDacl(folder, dir), new RegExp('^D:P(?:AI)?\\(A;OICI;FA;;;' + sid + '\\)$'));
    fs.writeFileSync(created, 'after', {flag: 'wx'});
    for (const [child, initial] of [[existing, 'before'], [created, 'after']]) {
      assert.match(readDacl(child, dir), new RegExp('^D:(?:AI)?\\(A;ID;FA;;;' + sid + '\\)$'));
      fs.appendFileSync(child, '!');
      assert.equal(fs.readFileSync(child, 'utf8'), initial + '!');
    }
    assert.equal(fs.readFileSync(inside, 'utf8'), 'fixture');
    assert.deepEqual(seen, []);
  });

  // A dotfiles tool gives a settings file a second name (mklink /H). The change goes into a new file that takes over
  // one name, so the refusal of linked files above never meets the customer's own file.
  for (const mode of modes) test('a settings file with a second name can still be changed, native ' + mode, async t => {
    modeForTest(t, mode);
    const dir = fixture(t);
    const file = path.join(dir, '.cursor', 'mcp.json');
    const other = path.join(dir, 'dotfiles.json');
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '{}');
    fs.linkSync(file, other);
    const {mutateHostConfig} = require('../desktop/src/solio-design-binder.cjs');
    const result = await mutateHostConfig('cursor', () => '{"mcpServers":{}}', {homeDir: dir});
    assert.deepEqual(result, {ok: true, changed: true, fileLabel: '.cursor/mcp.json'});
    assert.equal(fs.readFileSync(file, 'utf8'), '{"mcpServers":{}}');
    assert.equal(fs.readFileSync(other, 'utf8'), '{}');
  });

  test('native DACL rejects drive roots and relative paths without changing the working directory ACL', async t => {
    modeForTest(t, 'require');
    const base = fixture(t);
    const cwd = path.join(base, 'cwd');
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd, 'file.txt'), 'fixture');
    const before = readDacl(cwd, base);
    const original = process.cwd();
    const drive = path.parse(cwd).root.slice(0, 2);
    try {
      process.chdir(cwd);
      // The binder resolves relative inputs. Test raw strings at the native boundary.
      for (const input of [drive + '\\', drive + '/', drive, drive + 'file.txt', 'file.txt', '\\file.txt', '.']) {
        await assert.rejects(native.runNativeCommandAsync({cmd: 'dacl_restrict_current_user', path: input}),
          {code: 'acl-unsafe-path'}, input);
        assert.equal(readDacl(cwd, base), before, input);
      }
    } finally {
      process.chdir(original);
    }
  });

  test('DACL and inventory accept lowercase drives, Unicode case, trailing separators and NTFS 8.3 aliases', async t => {
    modeForTest(t, 'require');
    const base = fixture(t);
    const dir = path.join(base, 'Long Project Folder');
    const nested = 'Étage한글';
    fs.mkdirSync(path.join(dir, nested), {recursive: true});
    fs.writeFileSync(path.join(dir, nested, 'File.txt'), 'ok');
    const lower = dir[0].toLowerCase() + dir.slice(1);
    assert.match(lower, /^[a-z]:/);
    const shortName = cwd => execFileSync(process.env.ComSpec, ['/d', '/u', '/c', 'for %I in (.) do @echo %~fsI'],
      {cwd, windowsHide: true, encoding: 'utf16le'}).trim();
    const short = shortName(dir);
    const aliases = [lower, lower.toUpperCase(), lower + '\\'];
    if (short.toLowerCase() !== dir.toLowerCase()) {
      assert.equal(fs.realpathSync.native(short), dir);
      aliases.push(short);
    } else {
      // Volumes with short-name creation disabled may still have aliases
      // for pre-existing directories. Only ever scan these read-only.
      t.diagnostic('No 8.3 alias was assigned to the writable DACL fixture');
      const bin = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin');
      if (fs.existsSync(bin)) {
        const oldAlias = shortName(bin);
        if (oldAlias.toLowerCase() !== bin.toLowerCase()) {
          const scan = root => native.runNativeCommandAsync({cmd: 'harness_fast_inventory', root});
          const long = await scan(bin), abbreviated = await scan(oldAlias);
          assert.ok(long.files.length > 0);
          assert.deepEqual(abbreviated.files, long.files);
          assert.deepEqual(abbreviated.issues, long.issues);
          assert.deepEqual((await native.harnessFastInventory(oldAlias)).inventory.files, long.files);
          t.diagnostic('Read-only inventory verified on an existing NTFS 8.3 alias');
        }
      }
    }
    const {restrictWindowsAcl} = require('../desktop/src/solio-design-binder.cjs');
    for (const alias of aliases) {
      assert.equal(await restrictWindowsAcl(path.join(alias, nested.toLowerCase(), 'file.TXT')), true);
      assert.equal(await native.runNativeCommandAsync({cmd: 'dacl_restrict_current_user', path: alias}), true);
      const raw = await native.runNativeCommandAsync({cmd: 'harness_fast_inventory', root: alias});
      assert.deepEqual(raw.issues, []);
      assert.deepEqual(raw.directories, [nested]);
      assert.deepEqual(raw.files.map(file => file.path), [nested + '/File.txt']);
      const {engine, inventory} = await native.harnessFastInventory(alias);
      assert.equal(engine, 'rust');
      assert.deepEqual(inventory.files, raw.files);
    }
  });
}

test('customer desktop stays isolated from company code', () => {
  const result = spawnSync(process.execPath, ['tools/check-solio-isolation.mjs', '--json'],
    {cwd: root, windowsHide: true, encoding: 'utf8', timeout: 180000});
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.deepEqual(report.violations, []);
});
