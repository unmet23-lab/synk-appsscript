'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { verifyCleanup } = require('../src/harness-clean-verify.cjs');
const {
  installedCommand, parseWindowsChildren, runCommand, settleWindowsChildren, stopWindowsDescendants, taskkillTree,
  waitForExit, windowsChildren, windowsChildrenScript,
} = require('../src/harness-clean-verify-command.cjs');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const node = source => ({ file: process.execPath, args: ['-e', source] });
const smoke = node("if (require('./app.cjs') !== 7) process.exit(2)");

function put(root, file, contents) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

function fakeProject(t, files = {}) {
  const parent = fs.realpathSync.native(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(parent, 'solio-harness-fixture-'));
  const root = path.join(scratch, '가짜 저장소');
  const data = { 'app.cjs': 'module.exports = 7;\n', 'old.cjs': 'module.exports = 1;\n', ...files };
  for (const [file, contents] of Object.entries(data)) put(root, file, contents);
  t.after(() => {
    assert.equal(path.dirname(scratch), parent);
    assert.ok(path.basename(scratch).startsWith('solio-harness-fixture-'));
    assert.equal(fs.realpathSync.native(scratch), scratch);
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  });
  const approve = file => ({ path: file, sha256: digest(fs.readFileSync(path.join(root, file))) });
  const run = (options = {}) => verifyCleanup(root, {
    approved: [approve('old.cjs')], entryPoints: ['app.cjs'], commands: [smoke], ...options,
  });
  return { root, scratch, run, approve };
}

function noArtifact(result) {
  assert.equal(result.passed, false);
  assert.equal(result.patch, null);
  assert.equal(result.rollback, null);
  assert.equal(typeof result.reason, 'string');
}

function git(cwd, args, input) {
  const result = spawnSync('git', args, { cwd, input, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
}

test('test and build run in order in two clean copies', async t => {
  const { run, root } = fakeProject(t);
  const build = node("const fs = require('node:fs'); fs.writeFileSync('built', 'ok', {flag:'wx'})");
  const checkBuild = node("if(require('node:fs').readFileSync('built','utf8') !== 'ok') process.exit(3)");
  const result = await run({ commands: [build, checkBuild] });
  assert.equal(result.passed, true, result.reason);
  assert.deepEqual(result.checks.map(x => [x.phase, x.index]), [
    ['baseline', 0], ['baseline', 1], ['cleaned', 0], ['cleaned', 1],
  ]);
  assert.equal(fs.existsSync(path.join(root, 'built')), false);
  assert.equal(fs.readFileSync(path.join(root, 'old.cjs'), 'utf8'), 'module.exports = 1;\n');
});

test('candidate is absent only in the cleaned stage', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node("console.log(require('node:fs').existsSync('old.cjs'))")] });
  assert.equal(result.passed, true, result.reason);
  assert.deepEqual(result.checks.map(x => x.stdout.trim()), ['true', 'false']);
});

test('rollback includes exactly approved bytes, mode, path and checksums', async t => {
  const { run, root } = fakeProject(t, { 'keep.cjs': '// not approved' });
  const result = await run();
  assert.equal(result.passed, true, result.reason);
  const bytes = fs.readFileSync(path.join(root, 'old.cjs'));
  assert.deepEqual(result.rollback, {
    version: 1, patchSha256: digest(result.patch), files: [{
      path: 'old.cjs', mode: fs.statSync(path.join(root, 'old.cjs')).mode & 0o777,
      size: bytes.length, sha256: digest(bytes), expected: 'absent', encoding: 'base64',
      content: bytes.toString('base64'),
    }],
  });
  assert.doesNotMatch(result.patch, /keep\.cjs/);
});

test('git applies and reverses a batch containing a Korean path, CRLF, BOM, and an empty file', async t => {
  const names = ['자료/이전 파일.js', 'empty.js', '마지막줄.cjs'];
  const { run, root, approve, scratch } = fakeProject(t, {
    [names[0]]: '\uFEFF// 첫째\r\n// 둘째\r\n',
    [names[1]]: '', [names[2]]: '// newline 없음',
  });
  const result = await run({ approved: names.map(approve) });
  assert.equal(result.passed, true, result.reason);
  const rehearsal = path.join(scratch, 'patch rehearsal');
  fs.cpSync(root, rehearsal, { recursive: true });
  git(rehearsal, ['init', '-q']);
  git(rehearsal, ['config', 'core.autocrlf', 'false']);
  git(rehearsal, ['add', '.']);
  git(rehearsal, ['apply', '--check', '-'], result.patch);
  git(rehearsal, ['apply', '-'], result.patch);
  for (const name of names) assert.equal(fs.existsSync(path.join(rehearsal, name)), false);
  git(rehearsal, ['apply', '-R', '-'], result.patch);
  for (const file of result.rollback.files) {
    assert.deepEqual(fs.readFileSync(path.join(rehearsal, file.path)), Buffer.from(file.content, 'base64'));
    assert.equal(digest(Buffer.from(file.content, 'base64')), file.sha256);
  }
});

test('verification of a read-only candidate preserves its source permissions in the manifest', async t => {
  const { root, run } = fakeProject(t);
  const file = path.join(root, 'old.cjs');
  fs.chmodSync(file, 0o444);
  try {
    const mode = fs.statSync(file).mode & 0o777;
    const result = await run();
    assert.equal(result.passed, true, result.reason);
    assert.equal(result.rollback.files[0].mode, mode);
    assert.equal(fs.statSync(file).mode & 0o777, mode);
  } finally {
    fs.chmodSync(file, 0o644);
  }
});

test('baseline failure returns the failing code and stderr without starting cleaned tests', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node("console.error('not ready'); process.exitCode=12"), smoke] });
  noArtifact(result);
  assert.equal(result.checks.length, 1);
  assert.equal(result.checks[0].phase, 'baseline');
  assert.equal(result.checks[0].code, 12);
  assert.match(result.checks[0].stderr, /not ready/);
});

test('failure only after deletion rejects the full batch and retains the original', async t => {
  const { run, root } = fakeProject(t);
  const result = await run({ commands: [node("if (!require('node:fs').existsSync('old.cjs')) process.exit(9)")] });
  noArtifact(result);
  assert.deepEqual(result.checks.map(x => x.code), [0, 9]);
  assert.ok(fs.statSync(path.join(root, 'old.cjs')).isFile());
});

test('passing build that regenerates the removed file still rejects the patch', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node("require('node:fs').writeFileSync('old.cjs', '// regenerated')")] });
  noArtifact(result);
  assert.match(result.reason, /regenerated/);
});

test('a later cleanup command cannot hide a candidate regenerated by an earlier build', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [
    node("require('node:fs').writeFileSync('old.cjs', '// new')"),
    node("require('node:fs').rmSync('old.cjs')"),
  ] });
  noArtifact(result);
  assert.match(result.reason, /regenerated/);
  assert.deepEqual(result.checks.map(x => [x.phase, x.index]), [
    ['baseline', 0], ['baseline', 1], ['cleaned', 0],
  ]);
});

test('regeneration under a different case follows the filesystem lookup rules', async t => {
  const { run, root } = fakeProject(t);
  const sameFile = fs.existsSync(path.join(root, 'OLD.CJS'));
  const result = await run({ commands: [node("require('node:fs').writeFileSync('OLD.CJS', '// rebuilt')")] });
  if (sameFile) {
    noArtifact(result);
    assert.match(result.reason, /regenerated/);
  } else {
    assert.equal(result.passed, true, result.reason);
  }
});

test('one orphan cannot be removed while another orphan imports it', async t => {
  const { run } = fakeProject(t, { 'dependent.js': "require('./old.cjs')" });
  const result = await run();
  noArtifact(result);
  assert.match(result.reason, /dependent\.js/);
  assert.equal(result.checks.length, 0);
});

test('an approved whole orphan cycle can be verified together', async t => {
  const { run, approve } = fakeProject(t, {
    'old.cjs': "require('./other.cjs')", 'other.cjs': "require('./old.cjs')",
  });
  const result = await run({ approved: ['old.cjs', 'other.cjs'].map(approve) });
  assert.equal(result.passed, true, result.reason);
  assert.equal(result.rollback.files.length, 2);
});

test('the scanner rechecks a newly reachable file even with its original digest', async t => {
  const { root, run, approve } = fakeProject(t);
  const approved = [approve('old.cjs')];
  put(root, 'app.cjs', "require('./old.cjs'); module.exports=7;");
  const result = await run({ approved });
  noArtifact(result);
  assert.equal(result.checks.length, 0);
});

test('editing approved bytes expires the approval', async t => {
  const { root, run, approve } = fakeProject(t);
  const approved = [approve('old.cjs')];
  put(root, 'old.cjs', 'module.exports = 400;');
  noArtifact(await run({ approved }));
});

test('source changes after the snapshot expire an in-flight approval', async t => {
  const { root, run } = fakeProject(t);
  const pending = run({ commands: [node('setTimeout(() => {}, 100)')] });
  put(root, 'app.cjs', "require('./old.cjs'); module.exports=7;");
  const result = await pending;
  noArtifact(result);
  assert.match(result.reason, /protected|referenc/i);
});

test('a change only to the source test program invalidates success from older copies', async t => {
  const { root, run } = fakeProject(t, { 'suite.test.cjs': 'setTimeout(() => {}, 100);' });
  const pending = run({ commands: [{ file: 'node', args: ['suite.test.cjs'] }] });
  put(root, 'suite.test.cjs', "throw new Error('new version fails');");
  const result = await pending;
  noArtifact(result);
  assert.deepEqual(result.checks.map(check => check.passed), [true, true]);
});

test('forged orphan labels cannot authorize a live entry point', async t => {
  const { run, approve } = fakeProject(t);
  const result = await run({ approved: [{ ...approve('app.cjs'), category: 'orphan' }] });
  noArtifact(result);
  assert.equal(result.checks.length, 0);
});

test('test-only files are never accepted as orphan candidates', async t => {
  const { run, approve } = fakeProject(t, { 'tests/suite.test.cjs': 'module.exports = 9;' });
  noArtifact(await run({ approved: [approve('tests/suite.test.cjs')] }));
});

test('unknown dynamic requires block approval of a possible target', async t => {
  const { run } = fakeProject(t, { 'app.cjs': "module.exports = require(process.argv[2]);" });
  noArtifact(await run());
});

test('an outside directory junction refuses verification without touching the outside file', async t => {
  const { root, scratch, run } = fakeProject(t);
  const outside = path.join(scratch, 'outside');
  put(outside, 'saved', 'untouched');
  fs.symlinkSync(outside, path.join(root, 'bridge'), process.platform === 'win32' ? 'junction' : 'dir');
  const result = await run();
  noArtifact(result);
  assert.equal(result.checks.length, 0);
  assert.equal(fs.readFileSync(path.join(outside, 'saved'), 'utf8'), 'untouched');
});

test('Git metadata and ambient credentials stay outside the verification environment', async t => {
  const { root, run } = fakeProject(t);
  put(root, '.git/config', '[private]');
  const envKey = 'SOLIO_HARNESS_FIXTURE_PRIVATE';
  const previous = process.env[envKey];
  process.env[envKey] = 'synthetic';
  try {
    const result = await run({ commands: [node(
      "const p=require('node:path'), fs=require('node:fs'); " +
      "if(fs.existsSync('.git') || process.env.SOLIO_HARNESS_FIXTURE_PRIVATE) process.exit(1); " +
      "if(process.env.GIT_CEILING_DIRECTORIES !== p.dirname(process.cwd())) process.exit(2); " +
      "if(process.env.HOME !== process.env.TEMP) process.exit(3);"
    )] });
    assert.equal(result.passed, true, result.reason);
  } finally {
    if (previous === undefined) delete process.env[envKey];
    else process.env[envKey] = previous;
  }
});

test('P2-5: a script run only by a local Git hook cannot be approved even though the copy has no .git', async t => {
  for (const [hook, config] of [
    ['.git/hooks/pre-commit', null],
    ['tools/git-hooks/pre-push', '[core]\n\thooksPath = tools/git-hooks\n'],
  ]) {
    const { root, run } = fakeProject(t);
    put(root, hook, '#!/bin/sh\nnode old.cjs\n');
    if (config) put(root, '.git/config', config);
    const result = await run();
    noArtifact(result);
    assert.equal(result.checks.length, 0, hook);
    assert.match(result.reason, /protected candidate: old\.cjs/, hook);
    assert.equal(fs.readFileSync(path.join(root, hook), 'utf8'), '#!/bin/sh\nnode old.cjs\n');
  }
});

test('bare node resolves to the host installation with literal arguments', async t => {
  const { run, root } = fakeProject(t);
  const result = await run({ commands: [{
    file: 'node', args: ['-e', 'console.log(process.argv[1])', '값 & echo > surprise'],
  }] });
  assert.equal(result.passed, true, result.reason);
  assert.equal(result.checks[0].stdout.trim(), '값 & echo > surprise');
  assert.equal(fs.existsSync(path.join(root, 'surprise')), false);
});

test('relative arguments that normalize inside the copy stay usable', async t => {
  const { run } = fakeProject(t, { 'sub/data.json': '{}' });
  const result = await run({ commands: [{ file: 'node', args: ['./sub/../app.cjs'] }] });
  assert.equal(result.passed, true, result.reason);
});

test('installed npm can run a package script without passing its launcher through a shell', async t => {
  const { run } = fakeProject(t, {
    'package.json': JSON.stringify({ private: true, scripts: { test: 'node app.cjs' } }),
  });
  const result = await run({ commands: [{ file: 'npm', args: ['test', '--silent'] }] });
  assert.equal(result.passed, true, result.reason + ': ' + result.checks[0]?.stderr);
  assert.equal(result.checks.length, 2);
});

test('an Electron host resolves Node from PATH and rejects its own executable', t => {
  const { root, scratch } = fakeProject(t);
  const app = path.join(scratch, process.platform === 'win32' ? 'Solio.exe' : 'Solio');
  fs.writeFileSync(app, 'mock desktop host', { mode: 0o755 });
  const runtime = { execPath: app, versions: { electron: 'mock' } };
  const nodeDir = path.dirname(process.execPath);
  const command = installedCommand('node', ['-p', 'process.release.name'], [nodeDir], root, runtime);
  assert.equal(command.file, fs.realpathSync.native(process.execPath));
  assert.equal(spawnSync(command.file, command.args, { cwd: root, encoding: 'utf8' }).stdout.trim(), 'node');
  assert.throws(() => installedCommand(app, [], [nodeDir], root, runtime), /Electron/);
  assert.throws(() => installedCommand('node', [], [], root, runtime), /not found/);
  if (process.platform === 'win32') {
    const npm = installedCommand('npm.cmd', ['test'], [nodeDir], root, runtime);
    assert.equal(npm.file, command.file);
    assert.equal(npm.args[0], path.join(path.dirname(command.file), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  }
});

test('a command timeout rejects the bundle', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node('setTimeout(() => {}, 10000)')], timeoutMs: 60 });
  noArtifact(result);
  assert.equal(result.checks[0].timedOut, true);
});

test('timeout also terminates a long-running child launched by the check', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node(
    "const p=require('node:child_process').spawn(process.execPath, ['-e','setTimeout(()=>{},30000)'],{stdio:'ignore'});" +
    "console.log(p.pid); setTimeout(()=>{},30000);"
  )], timeoutMs: 8000 }); // A busy Windows PC took over 2 s just to start Node.
  noArtifact(result);
  const check = result.checks[0];
  const pid = Number(check.stdout.trim());
  assert.ok(Number.isSafeInteger(pid) && pid > 0, 'child PID must be reported before timeout');
  const alive = () => {
    try {
      process.kill(pid, 0);
      if (process.platform === 'linux') return !/^State:\s*Z/m.test(fs.readFileSync('/proc/' + pid + '/status', 'utf8'));
      return true;
    } catch (error) {
      if (error.code === 'ESRCH' || error.code === 'ENOENT') return false;
      throw error;
    }
  };
  // On Unix the check sends SIGKILL to the whole process group and returns at once; on a busy CI runner the kernel
  // can take a few milliseconds to tear the grandchild down after run() resolves (12-12 wide desktop flake), so poll briefly.
  const goneWithin = async ms => {
    const end = Date.now() + ms;
    while (alive()) {
      if (Date.now() > end) return false;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return true;
  };
  try {
    assert.equal(check.timedOut, true);
    assert.equal(check.stoppedTree, true);
    assert.equal(await goneWithin(3000), true, 'the timed-out descendant should have stopped');
  } catch (failure) {
    // Only clean up after a failed check. The child may exit between the probe and the signal.
    try { if (alive()) process.kill(pid, 'SIGKILL'); }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
    throw failure;
  }
});

test('Unix group cleanup detects a descendant after its parent exits even when every pipe is closed', async t => {
  const { run, root } = fakeProject(t);
  if (process.platform !== 'win32') {
    const result = await run({ commands: [node(
      "const p=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},5000)'],{stdio:'ignore'});" +
      "p.unref();"
    )] });
    noArtifact(result);
    assert.equal(result.checks[0].code, 0);
    assert.equal(result.checks[0].leakedGroup, true);
    assert.equal(result.checks[0].stoppedTree, true);
    return;
  }
  // Drive the Unix signal contract on a host without POSIX process groups.
  const calls = [];
  const command = node('console.log(process.pid)');
  const options = { phase: 'baseline', index: 0, cwd: root, env: { SystemRoot: process.env.SystemRoot }, timeoutMs: 5000 };
  const leaked = await runCommand(command, options, (id, signal) => calls.push([id, signal]));
  const group = -Number(leaked.stdout.trim());
  assert.deepEqual(calls, [[group, 0], [group, 0], [group, 'SIGKILL']]);
  assert.equal(leaked.code, 0);
  assert.equal(leaked.leakedGroup, true);
  assert.equal(leaked.passed, false);
  assert.equal(leaked.stoppedTree, true);
  const ended = await runCommand(command, options, () => { throw Object.assign(new Error('gone'), { code: 'ESRCH' }); });
  assert.equal(ended.leakedGroup, false);
  assert.equal(ended.passed, true);
});

test('Windows descendant cleanup ignores an already-ended root and reclaims surviving children', async () => {
  const fake = lists => {
    const calls = [];
    return {
      calls,
      tools: {
        kill: async pids => { calls.push(['kill', pids]); },
        list: async (pid, since) => { calls.push(['list', pid, since]); return lists.shift() ?? []; },
        wait: async () => {},
      },
    };
  };
  // Normal exit: taskkill on the ended root is a quiet no-op and nothing else remains.
  const clean = fake([[]]);
  assert.equal(await stopWindowsDescendants(42, 1000, clean.tools), false);
  assert.deepEqual(clean.calls, [['kill', [42]], ['list', 42, 1000]]);
  // A helper that finishes during the grace period is not treated as a leak.
  const helper = fake([[7], []]);
  assert.equal(await stopWindowsDescendants(42, 1000, helper.tools), false);
  assert.deepEqual(helper.calls.filter(x => x[0] === 'kill'), [['kill', [42]]]);
  // An orphan that outlives its parent is killed with its own tree and reported.
  const orphan = fake([[7, 8], [7, 8], []]);
  assert.equal(await stopWindowsDescendants(42, 1000, orphan.tools), true);
  assert.deepEqual(orphan.calls.filter(x => x[0] === 'kill'), [['kill', [42]], ['kill', [7, 8]]]);
  // A child that lags briefly in WMI after taskkill is retried and cleared cleanly.
  const lagged = fake([[7], [7], [7], []]);
  assert.equal(await stopWindowsDescendants(42, 1000, lagged.tools), true);
  assert.deepEqual(lagged.calls.filter(x => x[0] === 'kill'), [['kill', [42]], ['kill', [7]], ['kill', [7]]]);
  // A survivor cannot be hidden behind a successful exit status.
  const stubborn = fake([[7], [7], [7], [7], [7], [7]]);
  await assert.rejects(stopWindowsDescendants(42, 1000, stubborn.tools), /survived cleanup: 7/);
  assert.equal(stubborn.calls.filter(x => x[0] === 'list').length, 6, 'injected tools with wait retry up to three times');
  const strictLists = [[7], [7], [7]];
  const strictCalls = [];
  await assert.rejects(stopWindowsDescendants(42, 1000, {
    kill: async pids => { strictCalls.push(['kill', pids]); },
    list: async (pid, since) => { strictCalls.push(['list', pid, since]); return strictLists.shift() ?? []; },
  }), /survived cleanup: 7/);
  assert.equal(strictCalls.filter(x => x[0] === 'list').length, 3, 'injected tools without settle or wait list exactly three times');
});

test('Windows cleanup waits for killed PIDs to end and ignores a listing that still shows an ended child', async () => {
  // A fake clock: every sleep advances time, so the 3000 ms deadline is reached without real waiting.
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async ms => { t += ms; } };
  };
  // taskkill returns before the process is gone; taskkillTree polls until ESRCH.
  const exitsAfter = (polls) => {
    const seen = new Map();
    return pid => { const n = (seen.get(pid) ?? 0) + 1; seen.set(pid, n); return n <= polls; };
  };
  const c1 = clock();
  assert.deepEqual(await waitForExit([8720], { running: exitsAfter(4), ...c1 }), []);
  assert.equal(c1.now(), 4 * 50, 'polls every 50 ms until the PID reports ESRCH');
  // A process that never ends is still reported after the 3000 ms deadline.
  const c2 = clock();
  assert.deepEqual(await waitForExit([7, 8720], { running: pid => pid === 7, ...c2 }), [7]);
  assert.ok(c2.now() >= 3000 && c2.now() < 3100, String(c2.now()));

  const ran = [];
  const waited = [];
  await taskkillTree([7, 8], {
    file: 'taskkill.exe',
    run: async (file, args) => { ran.push([file, args]); throw Object.assign(new Error('ended'), { code: 128 }); },
    wait: async pids => { waited.push(pids); return []; },
  });
  assert.deepEqual(ran, [['taskkill.exe', ['/T', '/F', '/PID', '7', '/PID', '8']]]);
  assert.deepEqual(waited, [[7, 8]], 'an exit status still waits for the PIDs to end');
  await assert.rejects(taskkillTree([7], { file: 'taskkill.exe', run: async () => { throw new Error('spawn ENOENT'); } }),
    /ENOENT/, 'a missing tool is not hidden');

  // Default tools: Win32_Process still lists 8720 right after taskkill, but the PID has already ended.
  const lingering = (lists, running) => {
    const calls = [];
    return {
      calls,
      tools: {
        kill: async pids => { calls.push(['kill', pids]); },
        list: async (pid, since) => { calls.push(['list', pid, since]); return lists.shift() ?? []; },
        settle: (pid, since, listed) => settleWindowsChildren(pid, since, listed, {
          running,
          list: async (p, s) => { calls.push(['relist', p, s]); return lists.shift() ?? []; },
          wait: (pids, opts) => waitForExit(pids, { ...opts, ...clock() }),
        }),
      },
    };
  };
  const ended = lingering([[8720], [8720], [8720], [8720]], () => false);
  assert.equal(await stopWindowsDescendants(42, 1000, ended.tools), true);
  assert.deepEqual(ended.calls.map(x => x[0]), ['kill', 'list', 'list', 'kill', 'list', 'relist']);
  // A child that is really still running fails after the grace, even behind a clean relisting of others.
  const alive = lingering([[8720], [8720], [8720], [8720, 9000]], pid => pid === 8720);
  await assert.rejects(stopWindowsDescendants(42, 1000, alive.tools), /survived cleanup: 8720$/);
  // A child that appears after the kill and is running is caught by the relisting.
  const late = lingering([[8720], [8720], [8720], [9000]], pid => pid === 9000);
  await assert.rejects(stopWindowsDescendants(42, 1000, late.tools), /survived cleanup: 9000$/);
});

test('an already-ended child that Win32_Process keeps listing is not a leak and is not killed (GA2)', async t => {
  const ghost = () => {
    const calls = [];
    const alive = [];
    return {
      calls,
      alive,
      tools: {
        kill: async pids => { calls.push(['kill', pids]); },
        list: async (pid, since) => { calls.push(['list', pid, since]); return [8720]; },
        isAlive: pid => { alive.push(pid); return false; },
      },
    };
  };
  const direct = ghost();
  assert.equal(await stopWindowsDescendants(42, 1000, direct.tools), false);
  assert.deepEqual(direct.calls.filter(x => x[0] === 'kill'), [['kill', [42]]], 'only the root is asked to stop');
  assert.ok(direct.alive.includes(8720));
  // A real child that is still alive is reclaimed as before.
  let killed = false;
  const real = {
    kill: async pids => { if (pids.includes(8720)) killed = true; },
    list: async () => (killed ? [] : [8720]),
    isAlive: pid => pid === 8720 && !killed,
  };
  assert.equal(await stopWindowsDescendants(42, 1000, real), true);
  assert.equal(killed, true);

  // End to end: a command that exits 0 while a stale listing still shows 8720 passes.
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: {}, timeoutMs: 20000 };
  if (process.platform === 'win32') options.env.SystemRoot = process.env.SystemRoot;
  const command = ghost();
  const result = await runCommand(node('process.exitCode=0'), options, null,
    (pid, since) => stopWindowsDescendants(pid, since, command.tools));
  assert.equal(result.code, 0);
  assert.equal(result.error, null, result.error);
  assert.equal(result.leakedGroup, false);
  assert.equal(result.passed, true);
  assert.equal(command.calls.filter(x => x[0] === 'kill').length, 1, 'taskkill never runs for the ghost child');
  assert.ok(command.calls.every(x => x[0] !== 'kill' || !x[1].includes(8720)));
});

test('waitForExit ends within the 3000 ms limit even when the clock jumps 60 s back (GA5)', async () => {
  let t = 100_000;
  let reads = 0;
  let sleeps = 0;
  const now = () => {
    reads += 1;
    // Right after the wait starts, the wall clock is set back by a minute.
    if (reads === 2) t -= 60_000;
    return t;
  };
  const sleep = async ms => { sleeps += 1; t += ms; };
  const pending = await waitForExit([7], { running: () => true, now, sleep });
  assert.deepEqual(pending, [7]);
  assert.ok(sleeps <= 3000 / 50, 'finite polls: ' + sleeps);
  assert.ok(sleeps * 50 <= 3050, 'virtual time spent: ' + sleeps * 50);
  // A clock that never moves still stops after the poll cap instead of spinning forever.
  let frozenSleeps = 0;
  assert.deepEqual(await waitForExit([7], { running: () => true, now: () => 0, sleep: async () => { frozenSleeps += 1; } }), [7]);
  assert.equal(frozenSleeps, 3000 / 50);
  // The default clock is monotonic: real waiting is bounded near the 3000 ms limit.
  const started = performance.now();
  assert.deepEqual(await waitForExit([7], { running: () => true, intervalMs: 200 }), [7]);
  const spent = performance.now() - started;
  assert.ok(spent >= 2900 && spent < 6000, String(spent));
});

test('Windows child listing reads raw DMTF times and keeps only children created at or after the command start', () => {
  // US Eastern DST end: 01:30 happens twice. -240 is the first (EDT, 05:30Z), -300 the second (EST, 06:30Z).
  const dst = ['21 20261101013000.000000-240', '22 20261101013000.000000-300'].join('\r\n');
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T05:29:59.000Z')), [21, 22]);
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T05:30:00.000Z')), [21, 22]);
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T05:30:01.000Z')), [22]);
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T06:29:59.000Z')), [22]);
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T06:30:00.000Z')), [22]);
  assert.deepEqual(parseWindowsChildren(dst, Date.parse('2026-11-01T06:30:01.000Z')), []);

  // Positive offset: 09:00 KST (+540) is 00:00Z.
  const kst = '31 20261205090000.000000+540';
  assert.deepEqual(parseWindowsChildren(kst, Date.parse('2026-12-05T00:00:00.000Z')), [31]);
  assert.deepEqual(parseWindowsChildren(kst, Date.parse('2026-12-05T00:00:00.001Z')), []);
  assert.deepEqual(parseWindowsChildren('32 20261205093341.123456+540', Date.parse('2026-12-05T00:33:41.123Z')), [32]);
  assert.deepEqual(parseWindowsChildren('32 20261205093341.123456+540', Date.parse('2026-12-05T00:33:41.124Z')), []);

  // Microsecond boundary: sinceMs is floored to whole milliseconds.
  const sinceMs = Date.parse('2026-12-05T00:00:00.000Z');
  const micro = ['41 20261204235959.999999+000', '42 20261205000000.000000+000', '43 20261205000000.000999+000'].join('\n');
  assert.deepEqual(parseWindowsChildren(micro, sinceMs), [42, 43]);
  assert.deepEqual(parseWindowsChildren(micro, sinceMs + 0.9), [42, 43]);
  assert.deepEqual(parseWindowsChildren(micro, sinceMs + 1), []);

  // Impossible dates, out-of-range offsets, CRLF and noise lines.
  const noisy = [
    '51 20260230000000.000000+000', // February 30th
    '52 20261305000000.000000+000', // month 13
    '53 20261205250000.000000+000', // hour 25
    '54 20261205000000.000000+841', // beyond UTC+14
    '55 20261205000000.000000-999',
    ` 56 20261205000000.000000+000 \r`,
    '',
    'garbage line',
    '57 133000000000000000', // the old FILETIME form is not accepted any more
    '58 20261205000000.000000+000 extra',
    '59 20261205000000.000000+00',
    '60 20261205000000.000000+840',
    '61 20261205000000.000000-720',
  ].join('\r\n');
  assert.deepEqual(parseWindowsChildren(noisy, Date.parse('2026-12-04T00:00:00.000Z')), [56, 60, 61]);
  assert.deepEqual(parseWindowsChildren('', sinceMs), []);
  for (const bad of [NaN, Infinity, -Infinity, undefined, '1000']) {
    assert.throws(() => parseWindowsChildren(dst, bad), /Invalid sinceMs/, String(bad));
  }
});

test('Windows child listing uses the built-in WMI searcher, prints raw DMTF times and refuses an invalid parent PID', async () => {
  const script = windowsChildrenScript('4242');
  assert.equal(script, "([wmisearcher]'SELECT ProcessId,CreationDate FROM Win32_Process WHERE ParentProcessId=4242').Get() | " +
    "ForEach-Object { if ($_.CreationDate) { '{0} {1}' -f $_.ProcessId, $_.CreationDate } }");
  assert.doesNotMatch(script, /Get-CimInstance|ManagementDateTimeConverter|ToUniversalTime|ToFileTimeUtc/);
  for (const pid of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2, '1 OR 1=1', "1' OR '1'='1", undefined, null]) {
    assert.throws(() => windowsChildrenScript(pid), /Invalid parent PID/, String(pid));
    await assert.rejects(windowsChildren(pid, 0), /Invalid parent PID/, String(pid));
  }
});

test('Windows exits reclaim a detached descendant on success, failure and leaked pipes', { skip: process.platform !== 'win32' }, async t => {
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: { SystemRoot: process.env.SystemRoot }, timeoutMs: 20000 };
  const alive = pid => {
    try { process.kill(pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; }
  };
  const cases = [
    ['success', "'ignore'", 0],
    ['failure', "'ignore'", 3],
    ['leaked pipes', "['ignore','inherit','inherit']", 0],
  ];
  for (const [name, stdio, code] of cases) {
    const result = await runCommand(node(
      "const p=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},30000)']," +
      "{stdio:" + stdio + ",detached:true,windowsHide:true}); p.unref(); console.log(p.pid); process.exitCode=" + code
    ), options);
    const pid = Number(result.stdout.trim().split(/\s+/)[0]);
    try {
      assert.ok(Number.isSafeInteger(pid) && pid > 0, name + ': descendant PID must be reported');
      assert.equal(result.code, code, name);
      assert.equal(result.error, null, name + ': ' + result.error);
      assert.equal(result.leakedGroup, true, name);
      assert.equal(result.stoppedTree, true, name);
      assert.equal(result.passed, false, name);
      assert.equal(alive(pid), false, name + ': the orphaned descendant should have stopped');
    } finally {
      if (pid > 0 && alive(pid)) process.kill(pid, 'SIGKILL');
    }
  }
  const quiet = await runCommand(node('process.exitCode=0'), options);
  assert.equal(quiet.passed, true, quiet.error);
  assert.equal(quiet.leakedGroup, false);
  assert.equal(quiet.stoppedTree, null);
});

test('what a command leaves behind may finish by itself after an exit but not after a timeout', async t => {
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: { SystemRoot: process.env.SystemRoot } };
  const lingers = [];
  const sweep = async (pid, since, tools, lingerMs) => { lingers.push(lingerMs); return false; };
  const ended = await runCommand(node('process.exitCode=0'), { ...options, timeoutMs: 20000 }, null, sweep);
  assert.equal(ended.passed, true, String(ended.error));
  const late = await runCommand(node('setTimeout(()=>{},30000)'), { ...options, timeoutMs: 300 }, null, sweep);
  assert.equal(late.timedOut, true);
  assert.equal(lingers.length, 2);
  assert.ok(lingers[0] > 5000 && lingers[0] <= 10000, String(lingers[0]));
  assert.equal(lingers[1], 0);
});

test('Windows exits wait for the console host of a finished command instead of reporting a leak', { skip: process.platform !== 'win32' }, async t => {
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: { SystemRoot: process.env.SystemRoot }, timeoutMs: 20000 };
  const ops = [];
  let ended = 0;
  t.mock.method(require('../src/pc-audit-native.cjs'), 'nativeSession', () => ({
    call({ op }) {
      ops.push(op);
      if (op !== 'active') return true;
      ended ||= performance.now();
      return performance.now() - ended < 1500;
    },
  }));
  const result = await runCommand(node('process.exitCode=0'), options);
  assert.equal(result.error, null, String(result.error));
  assert.equal(result.leakedGroup, false);
  assert.equal(result.stoppedTree, null);
  assert.equal(result.passed, true);
  assert.equal(ops.includes('stop'), false, 'a helper that ends by itself is never stopped');
});

test('Windows exits reclaim a detached descendant even when its job cannot be stopped', { skip: process.platform !== 'win32' }, async t => {
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: { SystemRoot: process.env.SystemRoot }, timeoutMs: 20000 };
  t.mock.method(require('../src/pc-audit-native.cjs'), 'nativeSession', () => ({
    call({ op }) {
      if (op === 'attach' || op === 'close') return true;
      throw new Error('job query failed');
    },
  }));
  const result = await runCommand(node(
    "const p=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},30000)']," +
    "{stdio:'ignore',detached:true,windowsHide:true}); p.unref(); console.log(p.pid)"
  ), options);
  const pid = Number(result.stdout.trim());
  let alive = true;
  try { process.kill(pid, 0); } catch (error) { alive = error.code !== 'ESRCH'; }
  try {
    assert.ok(Number.isSafeInteger(pid) && pid > 0, 'descendant PID must be reported');
    assert.equal(result.error, 'job query failed');
    assert.equal(result.passed, false);
    assert.equal(alive, false, 'the orphaned descendant should have stopped');
  } finally {
    if (pid > 0 && alive) process.kill(pid, 'SIGKILL');
  }
});

test('Windows verification removes its temporary copies after a descendant outlives the command', { skip: process.platform !== 'win32' }, async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node(
    "const p=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},30000)']," +
    "{stdio:'ignore',detached:true,windowsHide:true,cwd:process.cwd()}); p.unref(); console.log(process.cwd())"
  )] });
  noArtifact(result);
  assert.doesNotMatch(result.reason, /Temporary cleanup failed/);
  assert.equal(result.checks[0].leakedGroup, true);
  assert.equal(fs.existsSync(result.checks[0].stdout.trim()), false);
});

test('a helper completing shortly after its parent is allowed to finish without a kill signal', async t => {
  const { root } = fakeProject(t);
  const options = { phase: 'baseline', index: 0, cwd: root, env: {}, timeoutMs: 5000 };
  if (process.platform === 'win32') options.env.SystemRoot = process.env.SystemRoot;
  const signals = [];
  let firstProbe;
  const result = await runCommand(node('process.exitCode=0'), options, (group, signal) => {
    signals.push([group, signal]);
    if (firstProbe === undefined) firstProbe = performance.now();
    if (performance.now() - firstProbe >= 25) throw Object.assign(new Error('helper finished'), { code: 'ESRCH' });
  });
  assert.equal(result.passed, true, result.error);
  assert.equal(result.leakedGroup, false);
  assert.equal(result.stoppedTree, null);
  assert.deepEqual(signals.map(x => x[1]), [0, 0]);
  assert.equal(signals[0][0], signals[1][0]);
});

test('verbose output is drained and capped without dropping test status', async t => {
  const { run } = fakeProject(t);
  const result = await run({ commands: [node("process.stdout.write('x'.repeat(100000))")] });
  assert.equal(result.passed, true, result.reason);
  assert.match(result.checks[0].stdout, /output truncated/);
  assert.ok(result.checks[0].stdout.length < 34000);
});

test('temporary generation directories are removed on both success and failure', async t => {
  const { run } = fakeProject(t);
  for (const code of [0, 1]) {
    const result = await run({ commands: [node('console.log(process.cwd()); process.exitCode=' + code)] });
    assert.equal(result.passed, code === 0, result.reason);
    for (const check of result.checks) assert.equal(fs.existsSync(check.stdout.trim()), false);
  }
});

const invalidOptions = [
  ['empty approval', () => ({ approved: [] })],
  ['duplicate approval', ({ approve }) => ({ approved: [approve('old.cjs'), approve('old.cjs')] })],
  ['unknown path in a mixed bundle', ({ approve }) => ({ approved: [approve('old.cjs'), { path: 'absent.js', sha256: '0'.repeat(64) }] })],
  ['invalid digest', () => ({ approved: [{ path: 'old.cjs', sha256: 'x' }] })],
  ['relative parent escape', () => ({ approved: [{ path: '../old.cjs', sha256: '0'.repeat(64) }] })],
  ['absolute file name', ({ root }) => ({ approved: [{ path: path.join(root, 'old.cjs'), sha256: '0'.repeat(64) }] })],
  ['empty command list', () => ({ commands: [] })],
  ['shell command in the executable field', () => ({ commands: [{ file: 'node app.cjs', args: [] }] })],
  ['command with non-array arguments', () => ({ commands: [{ file: 'node', args: '-e noop' }] })],
  ['missing executable', () => ({ commands: [{ file: 'solio-no-such-fixture-tool-1234', args: [] }] })],
  ['escape in executable path', () => ({ commands: [{ file: '../node', args: [] }] })],
  ['absolute source argument', ({ root }) => ({ commands: [{ file: 'node', args: [path.join(root, 'app.cjs')] }] })],
  ['source path in a flag', ({ root }) => ({ commands: [{ file: 'node', args: ['--require=' + path.join(root, 'app.cjs')] }] })],
  ['parent escape in command argument', () => ({ commands: [{ file: 'node', args: ['../old.cjs'] }] })],
  ['normalized parent escape in command argument', () => ({ commands: [{ file: 'node', args: ['a/../../old.cjs'] }] })],
  ['sibling baseline in output flag', () => ({ commands: [{ file: 'node', args: ['--output=./../baseline/result'] }] })],
  ['invalid timeout', () => ({ timeoutMs: 0 })],
];
for (const [name, options] of invalidOptions) {
  test(name + ' refuses a patch before commands run', async t => {
    const project = fakeProject(t);
    const result = await project.run(options(project));
    noArtifact(result);
    assert.equal(result.checks.length, 0);
  });
}
