'use strict';
// SYNK 솔리오's windowless host, `WorkBackup.exe --solio` (SOLIO_ONE_CLIENT.md 2.1 · 2.6), end to end: hello first, a
// call answered in the window's envelope, a line not in the table dropped, a second host told `busy`, and the end at
// `bye` or at the input's end. Needs a debug build in SWB_HOST_EXE (its `--test-mode` skips the parent check and keeps a
// test state folder; it reads resources from SWB_RESOURCES) and the pinned restic in SOLO_BACKUP_RESTIC, from which the
// resources are staged here. Test state lives in a temp folder only.
//   SWB_HOST_EXE=<debug WorkBackup.exe> SOLO_BACKUP_RESTIC=<restic 0.19.1> node --test tests/host-exe.test.cjs
// Hosted Windows supplies the debug host and its sibling run executable from the same Cargo build (S258).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { stage, UI_FILES } = require('../scripts/stage-resources.cjs');
const { setupLocal, restoreFromKit } = require('../test-support/run-setup.cjs');
const { instrumentUpload, keepProcessHandle, waitForRunChild } = require('../test-support/host-upload-gate.cjs');

const exe = process.env.SWB_HOST_EXE, restic = process.env.SOLO_BACKUP_RESTIC;
// The resource check hashes node and restic in a debug build at every start: slow on a busy PC (run-exe.test.cjs).
const WAIT = process.env.SOLO_BACKUP_SLOW_TEST === '1' ? 900000 : 240000;
// Probe --test-mode with its required state path absent. A debug build takes this path before
// it creates any directories or starts a worker. A release build rejects its arguments.
function checkDebugHost(env) {
  const runExe = path.join(path.dirname(exe), 'WorkBackupRun.exe');
  for (const file of [exe, runExe, restic]) {
    assert.ok(file && path.isAbsolute(file) && fs.lstatSync(file).isFile(), 'expected a regular executable at an absolute path: ' + file);
  }
  const probeEnv = { ...env };
  delete probeEnv.SOLO_BACKUP_TEST_STATE;
  const result = spawnSync(exe, ['--solio', '--test-mode'], { env: probeEnv, windowsHide: true, timeout: 30000, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 1);
  const lines = result.stdout.trim().split(/\r?\n/);
  assert.ok(lines.length === 2 && JSON.parse(lines[0]).hello?.v === 1
    && JSON.parse(lines[1]).failed === 'TEST_STATE_REQUIRED', 'SWB_HOST_EXE must be a debug WorkBackup.exe with test state isolation');
  const run = spawnSync(runExe, ['--run', 'test', '--test-mode'], { env: probeEnv, windowsHide: true, timeout: 30000 });
  if (run.error) throw run.error;
  assert.equal(run.status, 70, 'debug WorkBackupRun.exe reaches its missing test-state check; a release rejects --test-mode (64)');
}

const started = new Set();
function host(args, env) {
  const child = spawn(exe, args, { env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  started.add(child);
  child.stdin.on('error', () => {});
  let buffer = '';
  const lines = [], waiting = [];
  let finished = false;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (data) => {
    buffer += data;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const line = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
      lines.push(line);
      for (const w of [...waiting]) if (w.match(line)) { waiting.splice(waiting.indexOf(w), 1); w.ok(line); }
    }
  });
  const exited = new Promise((ok, no) => {
    child.once('error', no);
    // close arrives after the process and its pipes end (exit alone can lose a final line).
    child.once('close', (code) => {
      finished = true;
      for (const w of waiting.splice(0)) w.no(Error(`host closed (${code}): ${JSON.stringify(lines).slice(-400)}`));
      started.delete(child);
      ok(code);
    });
  });
  const next = (match) => {
    const seen = lines.find(match);
    if (seen) return Promise.resolve(seen);
    if (finished) return Promise.reject(Error('host closed before the expected line'));
    return within(new Promise((ok, no) => waiting.push({ match, ok, no })), WAIT, 'host line');
  };
  const send = (value) => child.stdin.write(`${typeof value === 'string' ? value : JSON.stringify(value)}\n`);
  return { child, lines, next, send, exited, rest: () => buffer };
}
async function within(promise, ms, what) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, no) => {
      timer = setTimeout(() => no(Error(`${what}: not within ${ms} ms`)), ms);
    })]);
  } finally { clearTimeout(timer); }
}

async function waitFor(check, what) {
  const end = Date.now() + WAIT;
  while (Date.now() < end) {
    const value = check();
    if (value) return value;
    await delay(30);
  }
  throw Error('timed out waiting for ' + what);
}

// Competing processes keep any successful lease until every contender reports. Whoever lost
// gets exactly one busy frame. All may legitimately lose to the host still closing.
async function reopenWhileClosing(closing, env) {
  const contenders = Array.from({ length: 4 }, () => host(['--solio', '--test-mode'], env));
  const hellos = await Promise.all(contenders.map(client => client.next(line => line.hello)));
  const winners = contenders.filter((_, i) => !hellos[i].hello.busy);
  assert.ok(winners.length <= 1, 'at most one UI host won the restart');
  await Promise.all(contenders.filter(client => !winners.includes(client)).map(async client => {
    assert.equal(await within(client.exited, WAIT, 'busy host'), 0);
    assert.deepEqual(client.lines, [{ hello: { v: 1, busy: true } }]);
  }));
  assert.equal(await within(closing.exited, WAIT, 'host with broken pipes'), 0);
  const next = winners[0] || host(['--solio', '--test-mode'], env);
  assert.equal((await next.next(line => line.hello)).hello.busy, undefined);
  await next.next(line => line.state);
  next.send({ id: 1, call: 'getState', args: [] });
  assert.equal((await next.next(line => line.id === 1)).result.ok, true);
  return next;
}

function breakPipes(client) {
  // A partial request never becomes a call. Replies to accepted requests can no longer be written.
  client.child.stdin.write('{"id":99,"call":"get');
  client.child.stdout.destroy();
  client.child.stdin.destroy();
}

async function firstBackupHandoff(root, baseEnv, graceful) {
  const state = path.join(root, 'state');
  const env = { ...baseEnv, SOLO_BACKUP_TEST_STATE: state };
  const gate = path.join(state, 'upload-gate');
  fs.mkdirSync(gate, { recursive: true });
  const data = path.join(root, 'source'), repo = path.join(root, 'repo'), keys = path.join(root, 'keys');
  for (const dir of [data, repo, keys]) fs.mkdirSync(dir);
  const keyFile = path.join(keys, 'recovery.json');
  const contents = randomBytes(24 * 1024 * 1024);
  fs.writeFileSync(path.join(data, 'handoff.bin'), contents);
  await setupLocal({ state, restic, data: [data], repoParent: repo, keyFile });
  const settingsFile = path.join(state, 'vault', 'settings.json');
  const settings = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  const packs = path.join(settings().repository, 'data');
  const hasPack = () => fs.readdirSync(packs, { recursive: true }).some(name => /^[a-f0-9]{64}$/.test(path.basename(name)));
  assert.equal(hasPack(), false, 'the new repository starts without a data pack');
  const log = path.join(state, 'runs.jsonl');
  const completed = () => {
    if (!fs.existsSync(log)) return null;
    const [first, rest] = fs.readFileSync(log, 'utf8').split('\n');
    return rest === undefined ? null : JSON.parse(first);
  };
  const events = () => fs.readFileSync(path.join(gate, 'restic.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  let reopened, releaseHandle;
  const owner = host(['--solio', '--test-mode'], env);
  try {
    const processExit = new Promise(ok => owner.child.once('exit', ok));
    const stdoutEnd = new Promise(ok => owner.child.stdout.once('end', ok));
    await owner.next(line => line.state);
    owner.send({ id: 7, call: 'protectNow', args: [] });
    assert.equal((await owner.next(line => line.id === 7)).result.ok, true);
    // A live stream with no EOF cannot commit a snapshot, however late this test next gets CPU.
    await waitFor(() => {
      assert.ok(!fs.existsSync(path.join(gate, 'restic-closed')), 'restic closed before the live upload gate');
      return hasPack();
    }, 'an actual data pack from the live restic child');
    const started = settings();
    assert.equal(started.firstBackupCheckpoint?.repositoryId, started.repositoryId);
    assert.equal(started.lastBackup, null);
    assert.ok(!fs.existsSync(path.join(gate, 'restic-closed')));
    if (!graceful) {
      const upload = events().find(row => row.source === 'host' && row.command === 'backup' && row.event === 'start');
      releaseHandle = await keepProcessHandle(upload.pid);
      fs.writeFileSync(path.join(gate, 'with-handle'), '');
    }
    if (graceful) owner.send({ bye: true }); else breakPipes(owner);
    await waitFor(() => fs.existsSync(path.join(gate, 'restic-closed')), 'canceled restic to close');
    const closed = JSON.parse(fs.readFileSync(path.join(gate, 'restic-closed'), 'utf8'));
    assert.ok(closed.signal || (Number.isInteger(closed.code) && closed.code !== 0), 'the original restic child actually closed on cancellation');
    const waiting = host(['--solio', '--test-mode'], env);
    try {
      assert.equal((await waiting.next(line => line.hello)).hello.busy, true, 'old host still owns the UI until worker receives close');
      assert.equal(await within(waiting.exited, WAIT, 'busy host before close delivery'), 0);
    } finally { waiting.child.stdin.end(); }
    fs.writeFileSync(path.join(gate, 'deliver-close'), '');
    await waitFor(() => fs.existsSync(path.join(gate, 'runner-waiting')), 'the handed-off runner');
    if (graceful) {
      assert.equal(await within(processExit, 10000, 'host exit while the runner waits'), 0);
      await within(stdoutEnd, 10000, 'host stdout EOF while the runner waits');
    }
    reopened = await reopenWhileClosing(owner, env);
    assert.ok(!fs.existsSync(path.join(state, 'runs.jsonl')), 'new host answered before the runner finished');
  } finally {
    owner.child.stdin.end();
    fs.writeFileSync(path.join(gate, 'deliver-close'), '');
    fs.writeFileSync(path.join(gate, 'release'), '');
    // A detached runner outlives its host even on assertion failure. Let it finish
    // using this private repository before the enclosing test removes its directory.
    if (releaseHandle) {
      try {
        if (reopened) await waitFor(() => fs.existsSync(path.join(gate, 'lock-busy')) || completed(), 'the exited process lock');
      } finally {
        await releaseHandle();
        fs.writeFileSync(path.join(gate, 'handle-released'), '');
      }
    }
    await within(owner.exited, WAIT, 'host shutdown during fixture cleanup');
    if (reopened) await waitFor(completed, 'the detached request runner');
    else waitForRunChild(owner.child.pid);
  }
  // Keep using the new UI host while the independently started runner owns the first backup.
  const record = completed();
  assert.deepEqual([record.trigger, record.outcome, record.profiles?.local?.outcome], ['request', 'complete', 'complete'],
    JSON.stringify(record) + '\n' + fs.readFileSync(path.join(gate, 'restic.jsonl'), 'utf8'));
  if (!graceful) {
    const exits = events().filter(row => row.source === 'runner' && row.event === 'exit');
    const busy = exits.findIndex(row => row.command === 'check' && row.code === 11);
    assert.ok(busy >= 0 && exits.slice(0, busy).some(row => row.command === 'unlock' && row.code === 0),
      'the first normal unlock returned success while the old process handle kept its lock live: ' + JSON.stringify(exits));
    assert.deepEqual(exits.slice(busy + 1, busy + 3).map(row => [row.command, row.code]), [['unlock', 0], ['check', 0]],
      'after handle release, a normal unlock and exactly one retry complete the repository check');
    assert.equal(exits.filter(row => row.command === 'check' && row.readData === exits[busy].readData).length, 2);
    const oldUpload = events().find(row => row.source === 'host' && row.command === 'backup');
    assert.equal(exits[busy].lockOwner, oldUpload.pid, 'restic identified the same canceled process as the lock owner');
    assert.equal(exits.filter(row => row.command === 'backup').length, 1, 'the completed upload was not repeated');
  }
  const final = settings();
  assert.ok(final.lastBackup?.id);
  assert.equal(final.protectRun.phase, 'done');
  assert.equal(final.firstBackupCheckpoint, undefined);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1);
  // A newly connected app can read the snapshot with its recovery kit, byte for byte.
  reopened.send({ bye: true });
  assert.equal(await within(reopened.exited, WAIT, 'reopened host'), 0);
  const output = path.join(root, 'restore');
  fs.mkdirSync(output);
  const restored = await restoreFromKit({ state: path.join(root, 'new-pc'), restic, keyFile, repository: final.repository, output, timeoutMs: WAIT });
  const found = fs.readdirSync(restored, { recursive: true }).filter(name => path.basename(name) === 'handoff.bin');
  assert.equal(found.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(restored, found[0])), contents);
}

test('WorkBackup.exe --solio: hello first, calls as the window answers them, busy for a second host, the end at bye or the input end', { skip: process.platform !== 'win32' || !exe, timeout: 5 * WAIT }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swb-host-'));
  t.after(async () => {
    await Promise.all([...started].map(child => new Promise(ok => { child.once('close', ok); child.kill(); })));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  });
  const state = path.join(root, 'state'), inventory = path.join(root, 'inventory'), resources = path.join(root, 'resources');
  const env = { ...process.env, APPDATA: path.join(root, 'roaming'), LOCALAPPDATA: path.join(root, 'local'),
    SOLO_BACKUP_TEST_STATE: state, SWB_RESOURCES: resources };
  delete env.SOLO_BACKUP_TEST_DIALOGS;
  checkDebugHost(env);
  for (const d of [state, inventory]) fs.mkdirSync(d, { recursive: true });
  // The host does not start the inventory tools; stand-ins keep the manifest whole.
  for (const name of ['WorkBackupInventory.exe', 'WorkBackupPlanner.exe']) fs.writeFileSync(path.join(inventory, name), 'stand-in');
  // Stand-ins for stage-ui's dist/: the host serves no screen, but its resource check reads them by the manifest.
  const ui = path.join(root, 'ui');
  for (const name of UI_FILES) { const file = path.join(ui, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `stand-in ${name}`); }
  const staged = await stage({ node: process.execPath, restic, output: resources, client: '--none', inventoryBin: inventory, ui });
  assert.ok(staged.files > 0);

  // Its parent is this test's Node, not SYNK 솔리오's PC app: without the test switch nothing is written, exit 77.
  const refused = host(['--solio'], env);
  assert.equal(await within(refused.exited, 60000, 'the refused host'), 77);
  assert.deepEqual([refused.lines, refused.rest()], [[], ''], 'not one byte before the parent check');

  const first = host(['--solio', '--test-mode'], env);
  const hello = await first.next((l) => l.hello);
  assert.equal(first.lines[0], hello, 'the first line');
  assert.deepEqual(Object.keys(hello), ['hello']);
  assert.equal(hello.hello.v, 1);
  assert.match(hello.hello.version, /^\d+\.\d+\.\d+$/);
  assert.equal(hello.hello.busy, undefined);
  // The first state is the worker's $boot, sent as a state line.
  const booted = await first.next((l) => 'state' in l);
  assert.equal(typeof booted.state, 'object');
  assert.ok(booted.state && booted.state.profiles, JSON.stringify(booted).slice(0, 200));

  // A window started while the host holds the window lock has no window to wake: it ends 75 (no window opens), so SYNK
  // 솔리오's 「백업 창 따로 열기」 tries again rather than taking it for a woken window (GPT workbackup-solio-one-be-20261127-r3 GA1).
  const kept = host(['--window', '--test-mode'], env);
  assert.equal(await within(kept.exited, WAIT, 'the window kept out by the host'), 75);

  // A second host while the first holds the window lock: busy, and its end.
  const second = host(['--solio', '--test-mode'], env);
  assert.equal(await within(second.exited, WAIT, 'the busy host'), 0);
  assert.deepEqual(second.lines, [{ hello: { v: 1, busy: true } }]);

  first.send({ id: 1, call: 'getState', args: [] });
  const answer = await first.next((l) => l.id === 1);
  assert.deepEqual(Object.keys(answer).sort(), ['id', 'result']);
  assert.equal(answer.result.ok, true, JSON.stringify(answer).slice(0, 300));
  // Not a method of the contract: the window's refusal, in the same envelope.
  first.send({ id: 2, call: 'secret.encrypt', args: ['x'] });
  assert.deepEqual((await first.next((l) => l.id === 2)).result, { ok: false, error: '이 화면에서는 실행할 수 없습니다.', code: 'INVALID_REQUEST' });
  // Lines not in the table are dropped: a field too many, a line over 128 KB, not JSON, an id of 0. The next call still goes.
  first.send({ id: 3, call: 'getState', args: [], extra: true });
  first.send(`{"id":4,"call":"getState","args":["${'x'.repeat(131072)}"]}`);
  first.send('not a line of the table');
  first.send({ id: 0, call: 'getState', args: [] });
  // An answer to no ask and a window that is not the parent's are taken and change nothing.
  first.send({ answer: 9, ok: true });
  first.send({ window: '123' });
  first.send({ id: 5, call: 'getState', args: [] });
  assert.equal((await first.next((l) => l.id === 5)).result.ok, true);

  // A call still going at `bye` is answered before the worker stops (GPT workbackup-solio-one-be-20261127 C2).
  first.send({ id: 6, call: 'getState', args: [] });
  first.send({ bye: true });
  assert.equal(await within(first.exited, WAIT, 'the host after bye'), 0);
  // Only once the host has ended and its output is read to the end: no answer to a dropped line ever came
  // (GPT workbackup-solio-one-be-20261127 GD3 — one look right after id 5 could miss a later one).
  assert.equal(first.rest(), '', 'no part line left');
  assert.ok(!first.lines.some((l) => l.id === 3 || l.id === 4 || l.id === 0), 'no answer to a dropped line');
  assert.equal(first.lines.find((l) => l.id === 6)?.result?.ok, true, 'the call sent just before bye was answered');
  assert.ok(!first.lines.some((l) => 'failed' in l), JSON.stringify(first.lines.filter((l) => 'failed' in l)));
  for (const line of first.lines) assert.equal(Object.keys(line).length, line.id ? 2 : 1, JSON.stringify(line).slice(0, 120));

  // The lock went with it; the input's end is a bye too.
  const orphan = path.join(state, `screen2-restore-${randomBytes(16).toString('hex')}.receiver`);
  fs.writeFileSync(orphan, '', { flag: 'wx' });
  const third = host(['--test-mode', '--solio'], env);
  assert.equal((await third.next((l) => l.hello)).hello.busy, undefined);
  await third.next((l) => 'state' in l);
  await waitFor(() => !fs.existsSync(orphan), 'restarted Solio host reclaims an older standalone receipt');
  third.child.stdin.end();
  assert.equal(await within(third.exited, WAIT, 'the host after its input ended'), 0);
  await t.test('several restarts race a forced pipe loss with pending calls', async () => {
    let active = host(['--solio', '--test-mode'], env);
    await active.next(line => line.state);
    for (let round = 0; round < 3; round++) {
      for (let id = 10; id < 18; id++) active.send({ id, call: 'getState', args: [] });
      breakPipes(active);
      active = await reopenWhileClosing(active, env);
    }
    active.child.stdin.end();
    assert.equal(await within(active.exited, WAIT, 'final restart'), 0);
  });
  instrumentUpload(resources);
  for (const [end, graceful] of [['pipe failure', false], ['bye', true]]) {
    await t.test(`${end} during a live restic upload hands a restorable snapshot to one detached runner`,
      () => firstBackupHandoff(path.join(root, graceful ? 'graceful' : 'abrupt'), env, graceful));
  }
});
