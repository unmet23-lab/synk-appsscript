'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { inspectRepository, inspectNewObjects, remoteIdentity, codeContentReason, acquireLock, requestArchiveTransfer, onlyArchiveTransferPending, deferNewSinceApply,
  replaceFile, oneDriveBackupEnabled, PREFIX } = require('../tools/GitHub백업.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'github-backup-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'source'), remote = path.join(root, 'remote.git');
  const raw = (args, cwd, input) => execFileSync('git', args, { cwd, input, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  raw(['init', '--bare', remote]); raw(['init', '-b', 'special-default', repo]);
  const g = (args, input) => raw(['-c', 'core.quotepath=false', ...args], repo, input);
  g(['config', 'user.name', 'Synthetic backup test']); g(['config', 'user.email', 'test@example.invalid']);
  g(['remote', 'add', 'origin', remote]);
  function commit(file, content) {
    fs.writeFileSync(path.join(repo, file), content); g(['add', '--', file]); g(['commit', '-m', 'synthetic fixture']);
    return g(['rev-parse', 'HEAD']).toString().trim();
  }
  const base = commit('README.md', '# base\n'); g(['push', 'origin', 'special-default']);
  const calls = [], url = 'https://github.com/unmet23-lab/fixture.git';
  const git = (args, input) => {
    calls.push(args);
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from(url + '\n');
    return g(args.map(value => value === url ? remote : value), input);
  };
  const info = { private: true, default_branch: 'special-default', full_name: 'unmet23-lab/fixture' };
  return { repo, remote, url, g, git, calls, base, commit, info };
}
test('private history is pinned and remotely verified without altering HEAD, index, or the default branch', t => {
  const f = fixture(t), sha = f.commit('source.js', 'module.exports = 7;\n');
  fs.writeFileSync(path.join(f.repo, 'README.md'), '# concurrent unsaved working state\n');
  const index = fs.readFileSync(path.join(f.repo, '.git', 'index'));
  let remote;
  const result = inspectRepository(f.repo, { apply: true, git: f.git, github: f.info, onRemote: value => { remote = value; } });
  assert.equal(result.status, 'success');
  assert.equal(result.refs[0].status, 'remote-verified');
  // 방금 올린 ref도 이 회차의 묶기와 확인이 보는 목록에 든다(12-26).
  assert.deepEqual([remote.refs.at(-1), remote.tips.at(-1)], [{ sha, ref: PREFIX + sha }, sha]);
  assert.match(f.g(['ls-remote', '--refs', 'origin', PREFIX + sha]).toString(), new RegExp('^' + sha));
  assert.match(f.g(['ls-remote', '--refs', 'origin', 'refs/heads/special-default']).toString(), new RegExp('^' + f.base));
  assert.equal(f.g(['rev-parse', 'HEAD']).toString().trim(), sha);
  assert.deepEqual(fs.readFileSync(path.join(f.repo, '.git', 'index')), index);
  assert.equal(fs.readFileSync(path.join(f.repo, 'README.md'), 'utf8'), '# concurrent unsaved working state\n');
  assert.equal(f.calls.some(args => args.includes('--force') || args[0] === 'commit' || args[0] === 'checkout'), false);
  const again = inspectRepository(f.repo, { apply: true, git: f.git, github: f.info });
  assert.equal(again.refs.length, 0);
});
test('a media blob added and removed in unpublished history still blocks the entire immutable ref', t => {
  const f = fixture(t); f.commit('movie.mp4', 'synthetic video fixture');
  f.g(['rm', 'movie.mp4']); f.g(['commit', '-m', 'remove synthetic media']);
  const result = inspectRepository(f.repo, { apply: true, git: f.git, github: f.info });
  assert.equal(result.status, 'attention');
  assert.equal(result.refs[0].check.violations[0].code, 'excluded-binary');
  assert.equal(f.calls.some(args => args[0] === 'push'), false);
});
test('new marketing episode media in unpublished history is held back by the same storage rule (2026-12-03)', t => {
  // The working-copy policy is passed in: inspectRepository reads HEAD's policy, which predates the rule until it is committed.
  const f = fixture(t), policy = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'git-storage-policy.json'), 'utf8'));
  fs.mkdirSync(path.join(f.repo, 'docs', '마케팅', 'LAB_가', 'vo'), { recursive: true });
  const voice = f.commit('docs/마케팅/LAB_가/vo/s1.wav', 'synthetic voice fixture');
  assert.deepEqual(inspectNewObjects(f.git, voice, [f.base], policy).violations.map(row => [row.code, row.path]),
    [['marketing-media', 'docs/마케팅/LAB_가/vo/s1.wav']]);
  const sheet = f.commit('docs/마케팅/LAB_가/컷표.json', '{"cut":1}\n');
  assert.deepEqual(inspectNewObjects(f.git, sheet, [voice], policy).violations, []);
});
test('secret-bearing text fails closed and never copies its bytes into diagnostic output', t => {
  const f = fixture(t), secret = 'synthetic-private-value';
  f.commit('config.json', JSON.stringify({ password: secret }));
  const result = inspectRepository(f.repo, { apply: true, git: f.git, github: f.info });
  assert.equal(result.refs[0].check.violations[0].code, 'secret-literal');
  assert.equal(JSON.stringify(result).includes(secret), false);
  assert.equal(f.calls.some(args => args[0] === 'push'), false);
});
test('public origins report unpublished history and remain read-only', t => {
  const f = fixture(t); f.commit('private-draft.md', '# not published\n');
  const result = inspectRepository(f.repo, { apply: true, git: f.git, github: { ...f.info, private: false } });
  assert.equal(result.refs[0].status, 'public-origin-unpublished');
  assert.equal(f.calls.some(args => args[0] === 'push'), false);
});
test('origin allowlist rejects credential URLs, another owner, and ambiguous hostnames', () => {
  assert.equal(remoteIdentity('git@github.com:unmet23-lab/source.git'), 'unmet23-lab/source');
  for (const value of ['https://user:secret@github.com/unmet23-lab/source.git', 'https://github.com.evil/unmet23-lab/source',
    'https://github.com/another/source.git']) assert.equal(remoteIdentity(value), null);
});
test('a repository without any remote preserves all local history through the encrypted archive route', t => {
  const f = fixture(t); f.g(['remote', 'remove', 'origin']);
  const head = f.commit('draft.md', '# only stored locally\n');
  f.g(['update-ref', 'refs/stash', f.base]); f.g(['switch', '--detach', head]);
  const calls = [], git = (args, input) => { calls.push(args); return f.g(args, input); };
  const result = inspectRepository(f.repo, { apply: true, git });
  assert.equal(result.localOnly, true); assert.equal(result.private, null);
  assert.match(result.repository, /^local\/[a-f0-9]{64}$/);
  assert.equal(result.status, 'attention'); assert.equal(result.unpublishedCommits, 2);
  assert.deepEqual(new Set(result.refs.map(row => row.sha)), new Set([head, f.base]));
  assert.ok(result.refs.every(row => row.status === 'local-only-unpublished'));
  assert.equal(calls.some(args => ['push', 'ls-remote'].includes(args[0]) || args.includes('get-url')), false);
  f.g(['remote', 'add', 'upstream', f.remote]);
  assert.throws(() => inspectRepository(f.repo, { git }), 'an unsupported remote must not be treated as a local-only repository');
});
test('blank env templates and source maps are allowed but a later real value is blocked', () => {
  assert.equal(codeContentReason('.env.example', Buffer.from('# template\nAPI_KEY=\nENABLED=false\n')), null);
  assert.equal(codeContentReason('.env.example', Buffer.from('API_KEY=synthetic-private-value\n')), 'credential-path');
  assert.equal(codeContentReason('.env.example', Buffer.from('# ' + 'ghp_' + 'X'.repeat(30) + '\nAPI_KEY=\n')), 'secret-signature');
  assert.equal(codeContentReason('supabase/functions/auth/동봉.json', Buffer.from('{"auth.mjs":"lib/auth.js"}')), null);
  assert.equal(codeContentReason('supabase/functions/auth/동봉.json', Buffer.from('{"password":"synthetic-private-value"}')), 'credential-path');
});
test('source images require their actual binary signature and do not bypass the secret file guard', () => {
  assert.equal(codeContentReason('assets/logo.png', Buffer.from('89504e470d0a1a0a00000000', 'hex')), null);
  assert.equal(codeContentReason('assets/logo.png', Buffer.from([255, 0, 1])), 'unrecognized-binary');
  assert.equal(codeContentReason('assets/logo.png', Buffer.from('synthetic private text')), 'unrecognized-binary');
  assert.equal(codeContentReason('secrets/logo.png', Buffer.from('89504e470d0a1a0a', 'hex')), 'credential-path');
  assert.equal(codeContentReason('assets/logo.png', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'),
    Buffer.from('ghp_' + 'X'.repeat(30))])), 'secret-signature');
});
test('a live owner lock prevents a concurrent backup and release removes only its own lock', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'github-backup-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'run.lock'), release = acquireLock(file);
  assert.equal(typeof release, 'function');
  assert.equal(acquireLock(file), null);
  release();
  assert.equal(fs.existsSync(file), false);
});
test('a lock left by a run the wrapper killed is taken over even after Windows gives its PID to another live process (10-21)', t => {
  // 10-21 09:30 실행은 24분 제한에 끊겨 PID 45096 잠금을 남겼다. 그 PID를 살아 있는 다른 프로세스(여기서는 이 시험 프로세스)가 받은 꼴을 만든다.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'github-backup-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const receipt = path.join(dir, 'status.json'), file = receipt + '.lock', now = Date.now();
  const ago = minutes => new Date(now - minutes * 60000).toISOString();
  const leave = (startedMinutesAgo, beatMinutesAgo, pid = process.pid) => {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: ago(startedMinutesAgo) }));
    if (beatMinutesAgo === undefined) fs.rmSync(receipt, { force: true });
    else fs.writeFileSync(receipt, JSON.stringify({ pid, status: 'running', checkedAt: ago(beatMinutesAgo), heartbeatAt: ago(beatMinutesAgo) }));
  };
  leave(30, 1); assert.equal(acquireLock(file), null, 'a fresh heartbeat keeps the lock');
  leave(30); assert.equal(acquireLock(file), null, 'a young lock without a receipt is kept');
  leave(120, 96, process.pid + 4); assert.equal(acquireLock(file), null, 'a receipt written by another PID is no evidence');
  leave(120, 96);
  const taken = acquireLock(file); assert.equal(typeof taken, 'function', 'the 11:30 run takes over the 09:30 lock'); taken();
  leave(5 * 60);
  const old = acquireLock(file); assert.equal(typeof old, 'function', 'no run holds a lock for four hours'); old();
  assert.equal(fs.existsSync(file), false);
});
test('only apply with existing unverified ciphertext requests the durable transfer task', () => {
  const calls = [];
  const invoke = mode => { calls.push(mode); return { status: 'running', active: true, enabled: true }; };
  const report = { repositories: [], protectedSources: { files: [{ relativePath: 'protected/file.source.enc', status: 'awaiting-drive-verification' }] } };
  assert.equal(requestArchiveTransfer(report, { apply: false, invoke }).status, 'running');
  assert.deepEqual(calls, [{ apply: false }]);
  assert.equal(requestArchiveTransfer(report, { apply: true, invoke }).status, 'running');
  assert.deepEqual(calls, [{ apply: false }, { apply: true }]);
  assert.equal(requestArchiveTransfer({ repositories: [] }, { apply: true, invoke }).status, 'not-needed');
  assert.equal(calls.length, 2);
  assert.equal(requestArchiveTransfer(report, { apply: true, invoke: () => ({ status: 'failed', code: 'GIT_ARCHIVE_TRANSFER_TASK_MISSING' }) }).code,
    'GIT_ARCHIVE_TRANSFER_TASK_MISSING');
});
test('시작 직후 Ready로 돌아온 정상 전송을 인정하고 확인 모드에서는 예약을 깨우지 않는다', () => {
  const report = { repositories: [{ refs: [{ fallback: { ok: false, code: 'GIT_ARCHIVE_AWAITING_DRIVE' } }] }] };
  const calls = [];
  const runPowerShell = (file, args, options) => {
    calls.push({ file, args, options });
    if (process.platform === 'win32') {
      // 실제 예약 명령을 호출하지 않고 두 번째 폴링에 완료되는 예약으로 바꿔 실행한다.
      const stub = `
        $script:poll = -1
        function Get-ScheduledTask($TaskName) {
          $script:poll++
          @{TaskName="mock";State="Ready";Settings=@{Enabled=$true}}
        }
        function Get-ScheduledTaskInfo($TaskName) {
          $at = [DateTime]::Now.AddHours(-1)
          if ($script:poll -ge 2) { $at = [DateTime]::Now }
          @{LastRunTime=$at;LastTaskResult=0}
        }
        function Start-ScheduledTask($TaskName) { if ($TaskName -ne "mock") { throw "unexpected task" } }
      `;
      return execFileSync(file, [...args.slice(0, -1), stub + args.at(-1)], { ...options, windowsHide: true });
    }
    return Buffer.from(JSON.stringify(calls.length === 1
      ? { status: 'started', completedFast: true, active: true, enabled: true }
      : { status: 'failed', code: 'GIT_ARCHIVE_TRANSFER_NOT_RUNNING' }));
  };
  const applied = requestArchiveTransfer(report, { apply: true, runPowerShell });
  assert.deepEqual([applied.status, applied.completedFast], ['started', true]);
  assert.equal(calls[0].file, 'powershell.exe');
  assert.equal(calls[0].options.timeout, 35000);
  const script = calls[0].args.at(-1);
  assert.match(script, /\$before = \[DateTime\]::Now\s+Start-ScheduledTask/);
  assert.match(script, /\$n -lt 20 .*ElapsedMilliseconds -lt 5000/);
  assert.match(script, /Start-Sleep -Milliseconds 250/);
  assert.doesNotMatch(script, /267009/);
  assert.match(script, /\$prevRunTime = \$i.LastRunTime\s+\$before =/);
  assert.match(script, /\$started -and \$t.State.ToString\(\) -eq "Ready" -and\s+\$i.LastTaskResult -eq 0 -and \$i.LastRunTime -gt \$prevRunTime -and \$i.LastRunTime -ge \$before.AddSeconds\(-5\)/);
  assert.match(script, /\$age -lt -0.02 -or \$age -gt 6/);
  assert.equal(requestArchiveTransfer(report, { apply: false, runPowerShell }).code, 'GIT_ARCHIVE_TRANSFER_NOT_RUNNING');
  assert.doesNotMatch(calls[1].args.at(-1), /Start-ScheduledTask|Start-Sleep/);
  for (const invoke of [() => { throw Error('RAW_PRIVATE_TEXT'); }, () => ({ status: 'invalid' })]) {
    const failure = requestArchiveTransfer(report, { apply: true, invoke });
    assert.equal(failure.code, 'GIT_ARCHIVE_TRANSFER_START_FAILED');
    assert.doesNotMatch(JSON.stringify(failure), /RAW_PRIVATE_TEXT/);
  }
});

test('예약의 중단 잔류, 직전 성공과 새 고속 완료를 실제 PowerShell 분기에서 구분한다', t => {
    // PowerShell이 없는 보조 서버에서만 PC 재검사로 넘긴다. GitHub에서는 설치 누락도 실패다.
    if (process.platform !== 'win32' && !process.env.GITHUB_ACTIONS) {
      try { execFileSync('pwsh', ['-Version'], { timeout: 10000 }); }
      catch (e) {
        if (e.code === 'ENOENT') return t.skip('pwsh 미설치, Windows에서 실행');
        throw e;
      }
    }
    const report = { repositories: [{ refs: [{ fallback: { ok: false, code: 'GIT_ARCHIVE_AWAITING_DRIVE' } }] }] };
    function simulate(lastResult, nextState, updated) {
      return requestArchiveTransfer(report, { apply: true, runPowerShell(file, args, options) {
        const stub = `
          $script:at = [DateTime]::Now.AddSeconds(-2)
          $script:launched = $false
          function Start-Sleep($Milliseconds) {}
          function Start-ScheduledTask($TaskName) { $script:launched = $true }
          function Get-ScheduledTask($TaskName) {
            $state = if ($script:launched) { "${nextState}" } else { "Ready" }
            @{TaskName="mock";State=$state;Settings=@{Enabled=$true}}
          }
          function Get-ScheduledTaskInfo($TaskName) {
            $at = $script:at
            $code = ${lastResult}
            if ($script:launched -and $${updated}) { $at = [DateTime]::Now; $code = 0 }
            @{LastRunTime=$at;LastTaskResult=$code}
          }
        `;
        // 예약 명령은 위 함수들로 대체하고 Linux CI에서도 같은 판정 스크립트를 실행한다.
        assert.equal(file, 'powershell.exe');
        const shell = process.platform === 'win32' ? file : 'pwsh';
        return execFileSync(shell, [...args.slice(0, -1), stub + args.at(-1)], { ...options, windowsHide: true });
      } });
    }
    assert.equal(simulate(267009, 'Running', false).status, 'started');
    assert.equal(simulate(267009, 'Ready', false).code, 'GIT_ARCHIVE_TRANSFER_NOT_RUNNING');
    assert.equal(simulate(0, 'Ready', false).code, 'GIT_ARCHIVE_TRANSFER_NOT_RUNNING');
    const fresh = simulate(0, 'Ready', true);
    assert.deepEqual([fresh.status, fresh.completedFast], ['started', true]);
  });

test('a check run defers only commits first seen after the last apply and keeps earlier gaps strict', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(x => x.repeat(40));
  const report = () => ({ repositories: [
    { name: 'source', status: 'attention', refs: [{ sha: a, status: 'blocked-by-content-policy' }, { sha: b, status: 'ready' },
      { sha: c, status: 'encrypted-drive-verified' }] },
    { name: 'other', status: 'failed', code: 'GIT_COMMAND_FAILED' }] });
  const strict = report();
  assert.equal(deferNewSinceApply(strict, { heads: { source: [a] } }), 1);
  assert.deepEqual(strict.repositories[0].refs.map(row => row.status), ['blocked-by-content-policy', 'awaiting-next-apply', 'encrypted-drive-verified']);
  assert.equal(strict.repositories[0].status, 'attention');
  assert.equal(strict.repositories[1].status, 'failed');
  const fresh = report();
  assert.equal(deferNewSinceApply(fresh, { heads: { source: [c, d] } }), 2);
  assert.equal(fresh.repositories[0].status, 'success');
  const untouched = report();
  assert.equal(deferNewSinceApply(untouched, null), 0);
  assert.equal(untouched.repositories[0].refs[1].status, 'ready');
});
test('only a confirmed active transfer turns pure verification waiting into pending', () => {
  const report = { repositories: [{ status: 'attention' }], archiveTransfer: { status: 'running', active: true, enabled: true },
    issues: [{ code: 'GIT_ARCHIVE_AWAITING_DRIVE' }, { code: 'GIT_ARCHIVE_DRIVE_VERIFICATION_NOT_CURRENT' }] };
  assert.equal(onlyArchiveTransferPending(report), true);
  for (const code of ['GIT_ARCHIVE_DRIVE_FILE_MISMATCH', 'GIT_ARCHIVE_DRIVE_EVIDENCE_INVALID', 'PROTECTED_SOURCE_CHANGED_DURING_CHECK',
    'GIT_ARCHIVE_NOT_CREATED', 'GIT_ARCHIVE_TRANSFER_OVERDUE', 'GIT_ARCHIVE_TRANSFER_TASK_DISABLED'])
    assert.equal(onlyArchiveTransferPending({ ...report, issues: [...report.issues, { code }] }), false);
  assert.equal(onlyArchiveTransferPending({ ...report, archiveTransfer: { status: 'running' } }), false);
  assert.equal(onlyArchiveTransferPending({ ...report, archiveTransfer: { status: 'failed', active: true, enabled: true } }), false);
  assert.equal(onlyArchiveTransferPending({ ...report, issues: [] }), false);
  assert.equal(onlyArchiveTransferPending({ ...report, repositories: [] }), false);
  assert.equal(onlyArchiveTransferPending({ ...report, repositories: [{ status: 'failed' }] }), false);
});
test('a receipt rename that Windows refuses for a moment is retried, while other errors still fail at once (10-19)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-rename-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const temp = path.join(dir, 'status.json.tmp'), file = path.join(dir, 'status.json');
  fs.writeFileSync(file, 'old'); fs.writeFileSync(temp, 'new');
  const original = fs.renameSync; let calls = 0;
  const mocked = t.mock.method(fs, 'renameSync', function (...args) {
    // 백신·색인기가 파일을 여는 동안의 거절을 두 번 흉내 낸다.
    if (++calls <= 2) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
    return original.apply(this, args);
  });
  replaceFile(temp, file);
  mocked.mock.restore();
  assert.equal(calls, 3); assert.equal(fs.readFileSync(file, 'utf8'), 'new'); assert.equal(fs.existsSync(temp), false);
  assert.throws(() => replaceFile(path.join(dir, 'missing.tmp'), file), error => error.code === 'ENOENT');
});
test('a refused retry stops before overwriting a target that another process wrote while it held the lock (10-23)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-rename-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const temp = path.join(dir, 'b.txt.tmp'), file = path.join(dir, 'b.txt');
  fs.writeFileSync(file, 'old'); fs.writeFileSync(temp, 'new');
  const original = fs.renameSync; let calls = 0, asked = 0;
  const mocked = t.mock.method(fs, 'renameSync', function (...args) {
    // 편집기가 파일을 잡고 있다가 저장하며 놓는다 — 첫 rename은 거절, 다음은 될 테지만 그 저장을 덮으면 안 된다.
    if (++calls === 1) { fs.writeFileSync(file, 'editor'); throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' }); }
    return original.apply(this, args);
  });
  assert.throws(() => replaceFile(temp, file, { beforeRetry: () => { asked++; return fs.readFileSync(file, 'utf8') === 'old'; } }), error => error.code === 'REPLACE_TARGET_CHANGED' && error.cause?.code === 'EPERM');
  mocked.mock.restore();
  assert.equal(calls, 1); assert.equal(asked, 1); assert.equal(fs.readFileSync(file, 'utf8'), 'editor'); assert.equal(fs.readFileSync(temp, 'utf8'), 'new', 'the caller decides what to do with the staged bytes');
});
test('GitHub에 못 닿은 부름은 몇 분에 걸쳐 다시 하되 한 회차에 모두 합쳐 6분까지만 쓰고, 이 PC 안의 일은 다시 하지 않는다 (2026-12-25)', t => {
  const f = fixture(t), child = require('node:child_process'), file = require.resolve('../tools/GitHub백업.cjs');
  const sha = f.commit('source.js', 'module.exports = 7;\n'), real = child.execFileSync;
  let waits = [], tried = {}, broken = () => null, clock = 0, meanwhile = () => {}, fresh;
  t.mock.method(Date, 'now', () => clock);
  t.mock.method(Atomics, 'wait', (_cell, _index, _value, ms) => { waits.push(ms); clock += ms; meanwhile(); return 'timed-out'; });
  t.mock.method(child, 'execFileSync', (name, args, options) => {
    const kind = name === 'gh' ? 'gh' : ['ls-remote', 'push', 'for-each-ref'].find(word => args.includes(word)) || 'other';
    tried[kind] = (tried[kind] || 0) + 1;
    const answer = name === 'gh' ? Buffer.from(JSON.stringify(f.info))
      : args.includes('get-url') ? Buffer.from(f.url + '\n') : real(name, args.map(value => value === f.url ? f.remote : value), options);
    const error = broken(kind, tried[kind]);             // 일은 됐는데 답만 못 받은 경우까지 함께 본다
    if (error) { clock += error.took; throw error; }
    return answer;
  });
  const round = () => { delete require.cache[file]; fresh = require(file); };       // 예약 회차마다 새 프로세스다
  t.after(() => { delete require.cache[file]; });
  const once = kinds => { waits = []; tried = {}; broken = kinds; try { return fresh.inspectRepository(f.repo, { apply: true }).status; }
    catch (error) { return error.message; } };
  const lost = Object.assign(new Error('TLS handshake timeout'), { status: 1, took: 11000 });
  const slow = Object.assign(new Error('TLS handshake timeout'), { status: 1, took: 40000 });
  const late = Object.assign(new Error('spawnSync ETIMEDOUT'), { code: 'ETIMEDOUT', took: 300000 });
  const slept = Object.assign(new Error('connection was forcibly closed'), { status: 1, took: 3600000 });

  // 저장소 물음, 원격 목록, 올리기와 그 확인이 저마다 처음 한 번 못 닿는다.
  round();
  assert.equal(once((kind, n) => ['gh', 'push'].includes(kind) && n === 1 || kind === 'ls-remote' && [1, 3].includes(n) ? lost : null), 'success');
  assert.deepEqual([tried.gh, tried.push, tried['ls-remote'], waits], [2, 2, 4, [5000, 5000, 5000, 5000]]);
  assert.match(f.g(['ls-remote', '--refs', 'origin', PREFIX + sha]).toString(), new RegExp('^' + sha));
  // 네 번 잇따라 못 닿아도 그 몇 분 뒤에 닿으면 성공이다.
  round();
  assert.equal(once((kind, n) => kind === 'gh' && n < 5 ? lost : null), 'success');
  assert.deepEqual([tried.gh, waits], [5, [5000, 20000, 60000, 120000]]);
  // 실패 하나가 오래 걸려 다음 기다림이 남은 시간보다 길면, 남은 만큼만 기다리고 한 번 더 묻는다.
  round();
  assert.equal(once((kind, n) => kind === 'gh' && n < 5 ? slow : null), 'success');
  assert.deepEqual([tried.gh, waits], [5, [5000, 20000, 60000, 115000]]);
  // GitHub가 통째로 막힌 회차: 저장소를 거듭해도 다시 묻는 시간은 모두 합쳐 6분에서 멈추고, 그 뒤로는 한 번씩만 묻는다.
  round();
  const down = [1, 2, 3].map(() => [once(kind => kind === 'gh' ? lost : null), tried.gh, waits]);
  assert.deepEqual(down, [['GITHUB_API_FAILED', 5, [5000, 20000, 60000, 120000]], ['GITHUB_API_FAILED', 4, [5000, 20000, 42000]], ['GITHUB_API_FAILED', 1, []]]);
  // 5분 한도를 다 쓴 부름도 그 6분 안에서만 다시 한다.
  round();
  assert.equal(once(kind => kind === 'ls-remote' ? late : null), 'GIT_COMMAND_FAILED');
  assert.deepEqual([tried['ls-remote'], waits], [2, [5000]]);
  // 묻는 사이 PC가 한 시간 잠들었다 깨면 그 부름만 끊긴다. 잠든 시간은 세지 않고 곧 다시 묻는다.
  for (const word of ['gh', 'ls-remote']) {
    round();
    assert.equal(once((kind, n) => kind === word && n === 1 ? slept : null), 'success');
    assert.deepEqual([tried[word] > 1, waits], [true, [5000]]);
  }
  // 이 PC 안의 git은 다시 하지 않는다.
  round();
  assert.equal(once(kind => kind === 'for-each-ref' ? lost : null), 'GIT_COMMAND_FAILED');
  assert.deepEqual([tried['for-each-ref'], waits], [1, []]);
  // 올리기가 끊겨 다시 하려고 기다리는 사이 다른 작업이 origin을 바꿔도, 처음 확인한 저장소에만 올리고 거기서 대조한다.
  const other = path.join(path.dirname(f.repo), 'other.git'), moved = f.commit('later.js', 'module.exports = 8;\n');
  f.g(['init', '--bare', other]);
  round();
  meanwhile = () => f.g(['remote', 'set-url', 'origin', other]);
  assert.equal(once((kind, n) => kind === 'push' && n === 1 ? lost : null), 'success');
  assert.deepEqual([tried.push, waits], [2, [5000]]);
  assert.equal(f.g(['ls-remote', '--refs', other]).toString(), '');
  assert.match(f.g(['ls-remote', '--refs', f.remote, PREFIX + moved]).toString(), new RegExp('^' + moved));
});
test('oneDriveBackupEnabled reflects whether onedrive is present in backup-health-config.json (12-02)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'github-backup-cfg-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(oneDriveBackupEnabled(dir), false);
  fs.writeFileSync(path.join(dir, 'backup-health-config.json'), JSON.stringify({ components: [{ id: 'github' }] }));
  assert.equal(oneDriveBackupEnabled(dir), false);
  fs.writeFileSync(path.join(dir, 'backup-health-config.json'), JSON.stringify({ components: [{ id: 'github' }, { id: 'onedrive' }] }));
  assert.equal(oneDriveBackupEnabled(dir), true);
});

test('GC8: a zero-byte lock left by a crash right after creation is reclaimed once it is older than the stale limit', () => {
  const { LOCK_EMPTY_STALE_MS } = require('../tools/lib/backup-primitives.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-lock-empty-'));
  try {
    const file = path.join(dir, 'run.lock');
    fs.writeFileSync(file, '');
    assert.equal(acquireLock(file), null, 'a fresh empty lock may be a writer that has not written yet');
    assert.equal(fs.existsSync(file), true);
    const old = new Date(Date.now() - LOCK_EMPTY_STALE_MS - 60000);
    fs.utimesSync(file, old, old);
    const release = acquireLock(file);
    assert.equal(typeof release, 'function', 'an old empty lock is reclaimed');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid);
    release();
    assert.equal(fs.existsSync(file), false);
    // whitespace-only counts as empty; a corrupt non-empty lock is still kept
    fs.writeFileSync(file, '  \n');
    fs.utimesSync(file, old, old);
    const again = acquireLock(file); assert.equal(typeof again, 'function'); again();
    fs.writeFileSync(file, '{"pid":');
    fs.utimesSync(file, old, old);
    assert.equal(acquireLock(file), null, 'a non-empty unreadable lock is not guessed away');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
