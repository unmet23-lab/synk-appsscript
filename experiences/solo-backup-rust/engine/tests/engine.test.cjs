'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { BackupEngine, VERIFIED, DAY } = require('../src/engine.cjs');
const { overlap, directory } = require('../src/paths.cjs');
const resticPath = process.env.SOLO_BACKUP_RESTIC;
const key = crypto.randomBytes(32);
// Test-only secret store: production uses Windows DPAPI through Electron safeStorage.
const secretStore = {
  encrypt(value) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(value), c.final(), c.getAuthTag()]); },
  decrypt(value) { const d = crypto.createDecipheriv('aes-256-gcm', key, value.subarray(0, 12)); d.setAuthTag(value.subarray(-16)); return Buffer.concat([d.update(value.subarray(12, -16)), d.final()]).toString(); }
};
async function files(root) { const result = []; for (const entry of await fs.readdir(root, { withFileTypes: true })) { const p = path.join(root, entry.name); if (entry.isDirectory()) result.push(...await files(p)); else result.push(p); } return result; }
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

// GitHub Windows reached the 8-minute limit during restore step 26 of 28. A busy local PC has taken 19 minutes.
const restoreSuiteTimeout = (process.env.SOLO_BACKUP_SLOW_TEST === '1' ? 30 : 15) * 60_000;
test('real Windows restic: backup, changed files, new-PC recovery, failure preservation and exact retention', { skip: !resticPath, timeout: restoreSuiteTimeout }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'solo-backup-functional-'));
  const source = path.join(root, '작업 자료'); const target = path.join(root, '백업'); const keys = path.join(root, '별도 복구키'); const restore = path.join(root, '복구 결과');
  await Promise.all([source, target, keys, restore].map(p => fs.mkdir(p)));
  const content = { '한글 문서.txt': Buffer.from('업무 자료 첫 번째 판'), 'empty.txt': Buffer.alloc(0), 'binary.dat': crypto.randomBytes(12345) };
  for (const [name, data] of Object.entries(content)) await fs.writeFile(path.join(source, name), data);
  let clock = Date.now();
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath, secretStore, now: () => clock });
  await engine.open();
  await t.test('source/repository overlaps are rejected before repository creation', async () => {
    await assert.rejects(engine.setup({ sources: [source], parent: source }), /겹칩니다/);
    assert.equal(engine.config, null);
  });
  await engine.setup({ sources: [source], parent: target });
  await t.test('recovery key is mandatory and never in settings', async () => {
    await assert.rejects(engine.backupNow(), /복구 키/);
    await assert.rejects(engine.setAutomatic(true), /복구 키/);
    await assert.rejects(engine.saveRecoveryKit(path.join(source, 'bad.json')), /분리/);
    await engine.saveRecoveryKit(path.join(keys, 'kit.json'));
    const settings = await fs.readFile(path.join(root, 'state', 'settings.json'), 'utf8');
    assert.ok(!settings.includes(engine.secret));
    const credential = await fs.readFile(path.join(root, 'state', 'credential.bin'));
    assert.ok(!credential.includes(Buffer.from(engine.secret)));
    await assert.rejects(engine.saveRecoveryKit(path.join(keys, 'kit.json')), /다른 이름/);
  });
  await engine.backupNow();
  await t.test('lost local credential can be reconnected using the matching recovery kit', async () => {
    const connected = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath, secretStore: { ...secretStore, decrypt() { throw new Error('DPAPI failed'); } } });
    await assert.rejects(connected.open(), e => e.code === 'RECOVERY_REQUIRED');
    const kitText = await fs.readFile(path.join(keys, 'kit.json'), 'utf8');
    await connected.recoverCredential(kitText); await connected.identity();
    assert.equal(connected.secret, engine.secret);
  });
  const initial = engine.config.lastBackup.id;
  assert.equal(engine.config.health.status, 'ok');
  assert.equal(engine.config.lastBackup.files, 3);
  await t.test('sample check decrypts a real saved file with no plaintext temporary file or persisted content hash', async () => {
    const { selectSample, consumeSample } = require('../src/probe.cjs');
    assert.equal(engine.config.lastProbe.result, 'passed');
    assert.equal(engine.config.lastProbe.snapshotId, initial);
    const before = await fs.readdir(path.join(engine.stateDir, 'temp'));
    await engine.probeRestore();
    assert.equal(engine.config.lastProbe.files, 1);
    assert.deepEqual(await fs.readdir(path.join(engine.stateDir, 'temp')), before);
    assert.ok(!JSON.stringify(engine.config.lastProbe).includes('sha256'));
    let sample, observed;
    await engine.run(['ls', '--json', '--recursive', initial], { consumeStdout: async input => { sample = await selectSample(input, initial); } });
    await engine.run(['dump', initial, sample.path], { consumeStdout: async input => { observed = await consumeSample(input, sample.size); } });
    assert.equal(observed.sha256, digest(content[path.posix.basename(sample.path)]));
    assert.equal(observed.bytes, sample.size);
  });
  await t.test('restore never overwrites originals and exact byte hashes match', async () => {
    await assert.rejects(engine.restoreLatest({ parent: source }), /분리/);
    await engine.restoreLatest({ parent: restore });
    const restored = await files(engine.config.lastRestore.path);
    for (const [name, data] of Object.entries(content)) {
      const p = restored.find(f => path.basename(f) === name); assert.ok(p, name);
      assert.equal(digest(await fs.readFile(p)), digest(data));
      assert.equal(digest(await fs.readFile(path.join(source, name))), digest(data));
    }
  });
  await t.test('a restore writes its own failure and never the backups\'; the default place gets 「되살린 파일 (<날짜>)」 (화면 세션 부탁 2 · 4)', async () => {
    const before = { lastError: engine.config.lastError, health: engine.config.health.status };
    engine.config.lastError = '지난 백업 실패';
    // A restore that fails is the restore's failure: the backups' failure stays as it was, and so does it after a success.
    await assert.rejects(engine.restoreLatest({ parent: path.join(root, '없는 자리') }));
    assert.equal(engine.config.lastError, '지난 백업 실패');
    assert.equal(engine.config.lastRestoreError.code, 'ENOENT', 'the code the failure carried (a place that is gone)');
    assert.ok(Number.isFinite(Date.parse(engine.config.lastRestoreError.at)));
    assert.deepEqual(engine.getState().lastRestoreError, engine.config.lastRestoreError);
    await assert.rejects(engine.restoreLatest({ parent: source }), (e) => e.code === 'OUTPUT_UNSAFE');
    assert.equal(engine.config.lastRestoreError.code, 'OUTPUT_UNSAFE');
    const place = path.join(root, '다운로드'); await fs.mkdir(place);
    await engine.restoreLatest({ parent: place, named: true });
    assert.equal(engine.config.lastRestoreError, null, 'a restore that worked clears only its own failure');
    assert.equal(engine.config.lastError, '지난 백업 실패');
    const d = new Date(clock), name = `되살린 파일 (${d.getMonth() + 1}월 ${d.getDate()}일)`;
    assert.equal(engine.config.lastRestore.path, path.join(await fs.realpath(place), name));
    // Again the same day: beside it, never into it.
    await engine.restoreLatest({ parent: place, named: true });
    assert.equal(engine.config.lastRestore.path, path.join(await fs.realpath(place), `${name} 2`));
    assert.deepEqual((await fs.readdir(place)).sort(), [name, `${name} 2`].sort());
    engine.config.lastError = before.lastError; await engine.save();
  });
  await t.test('a running 「지금 상태」 restore stops when asked: restic ends by itself mid-stream and leaves no lock, the restore says stopped, the health stays (화면 세션 요청 16 · 카본 끝판 A3)', async () => {
    // Its own backup of 32 MB, so restic is still sending when the stop comes: that much cannot sit in the pipe.
    const big = path.join(root, '큰 자료'); await fs.mkdir(big);
    const bytes = 32 * 1024 * 1024; await fs.writeFile(path.join(big, 'big.bin'), crypto.randomBytes(bytes));
    const stopper = new BackupEngine({ stateDir: path.join(root, 'stop-state'), resticPath, secretStore }); await stopper.open();
    await fs.mkdir(path.join(root, 'stop-repo'));
    await stopper.setup({ sources: [big], parent: path.join(root, 'stop-repo') });
    await stopper.saveRecoveryKit(path.join(keys, 'stop-kit.json'));
    await stopper.backupNow();
    const before = { lastError: stopper.config.lastError, health: stopper.config.health.status, lastRestore: stopper.config.lastRestore };
    // Stopped when the first part of the tar stream arrives, while restic is still writing the rest.
    let answer, child, stoppedAt;
    stopper.run = function (args, options) {
      if (args[0] === 'dump' && options?.consumeStdout && !answer) {
        const consume = options.consumeStdout;
        options = { ...options, consumeStdout: (stream) => { stream.once('data', () => { child = this.child; stoppedAt = Date.now(); answer = this.cancelRestore(); }); return consume(stream); } };
      }
      return Object.getPrototypeOf(this).run.call(this, args, options);
    };
    const place = path.join(root, '그만둘 자리'); await fs.mkdir(place);
    try { await assert.rejects(stopper.restoreLatest({ parent: place }), (e) => e.code === 'CANCELED' && /그만두었습니다/.test(e.message)); }
    finally { delete stopper.run; }
    const settled = Date.now();
    assert.deepEqual(answer, { stopping: true });
    // restic ended on its own once its pipe was closed: well inside the 5 seconds, and not by a kill.
    assert.ok(child, 'restic was running when the stop came');
    assert.ok(settled - stoppedAt < 4500, `ended ${settled - stoppedAt} ms after the stop`);
    assert.equal(child.signalCode, null, 'not killed');
    const failed = stopper.config.lastRestoreError;
    assert.equal(failed.code, 'CANCELED');
    assert.ok(failed.path.startsWith(await fs.realpath(place)), 'the folder it made is named');
    // It stopped mid-stream: no whole copy of the file is there.
    const made = await files(failed.path);
    for (const p of made) assert.ok((await fs.stat(p)).size < bytes, `${p} is not whole`);
    assert.deepEqual([stopper.config.lastError, stopper.config.health.status, stopper.config.lastRestore], [before.lastError, before.health, before.lastRestore]);
    assert.equal(stopper.job, null); assert.equal(stopper.child, null);
    // restic removed its own lock: nothing is left for the next backup or check to wait on.
    assert.equal((await stopper.run(['list', 'locks'], { timeoutMs: 60000 })).trim(), '');
    await stopper.checkRepository();
    assert.deepEqual(stopper.cancelRestore(), { stopping: false });
    await stopper.stop?.();
  });
  const pinnedCatalog = await engine.openFileCatalog();
  const pinnedFile = engine.queryFileCatalog({ token: pinnedCatalog.token, query: '한글 문서', offset: 0 }).rows[0];
  engine.setFileSelection({ token: pinnedCatalog.token, revision: 0, action: 'add', ids: [pinnedFile.id] });
  const pinnedContents = Buffer.from(content['한글 문서.txt']);
  await t.test('changed and deleted source files produce a new latest backup; grace copy remains', async () => {
    content['한글 문서.txt'] = Buffer.from('수정한 두 번째 판 · 더욱 긴 내용');
    await fs.writeFile(path.join(source, '한글 문서.txt'), content['한글 문서.txt']);
    await fs.unlink(path.join(source, 'empty.txt'));
    await engine.backupNow();
    assert.notEqual(engine.config.lastBackup.id, initial);
    assert.equal((await engine.snapshots([VERIFIED])).length, 2);
    await engine.restoreSelected({ token: pinnedCatalog.token, revision: 1, parent: restore });
    const picked = await files(engine.config.lastSelectedRestore.path);
    assert.equal(engine.config.lastSelectedRestore.files, 1);
    assert.equal(digest(await fs.readFile(picked.find(f => path.basename(f) === '한글 문서.txt'))), digest(pinnedContents));
    assert.ok(!picked.some(f => path.basename(f) === 'binary.dat'));
    assert.equal(digest(await fs.readFile(path.join(source, '한글 문서.txt'))), digest(content['한글 문서.txt']));
    // Exercise the real spawned restic exit/consumer ordering, not only a
    // runner stub: a missing literal path exits nonzero; a truncated consumer
    // still lets restic exit zero and must fail the post-exit size check.
    const run = engine.run, priorSelected = { ...engine.config.lastSelectedRestore };
    engine.run = function(args, options) { return run.call(this, args[0] === 'dump' ? [args[0], args[1], '/__not_in_snapshot__'] : args, options); };
    try { await assert.rejects(engine.restoreSelected({ token: pinnedCatalog.token, revision: 1, parent: restore }), e => e.code === 'RESTORE_INCOMPLETE'); }
    finally { engine.run = run; }
    assert.equal(engine.config.health.status, 'ok'); assert.deepEqual(engine.config.lastSelectedRestore, priorSelected);
    engine.run = function(args, options) {
      if (args[0] !== 'dump') return run.call(this, args, options);
      const { Transform } = require('node:stream'), { pipeline } = require('node:stream/promises');
      let tail = Buffer.alloc(0);
      const truncate = new Transform({ transform(chunk, _encoding, done) { const data = Buffer.concat([tail, chunk]); tail = data.subarray(-1); done(null, data.subarray(0, -1)); }, flush(done) { done(); } });
      return run.call(this, args, { ...options, consumeStdout: input => pipeline(input, truncate, async stream => options.consumeStdout(stream)) });
    };
    try { await assert.rejects(engine.restoreSelected({ token: pinnedCatalog.token, revision: 1, parent: restore }), e => e.code === 'INTEGRITY_FAILED'); }
    finally { engine.run = run; }
    assert.equal(engine.config.health.status, 'attention'); assert.deepEqual(engine.config.lastSelectedRestore, priorSelected);
    await engine.checkRepository();
    await engine.probeRestore(); assert.equal(engine.config.lastProbe.snapshotId, engine.config.lastBackup.id);
    await engine.restoreLatest({ parent: restore });
    const restored = await files(engine.config.lastRestore.path);
    assert.ok(!restored.some(f => path.basename(f) === 'empty.txt'));
    assert.equal(digest(await fs.readFile(restored.find(f => path.basename(f) === '한글 문서.txt'))), digest(content['한글 문서.txt']));
  });
  const lastGood = engine.config.lastBackup.id;
  await t.test('missing source, partial exit and check failure never replace last complete backup', async () => {
    const run = engine.run;
    engine.config.sources = [path.join(root, 'missing')];
    await assert.rejects(engine.backupNow(), /백업할 폴더를 모두 찾을 수 없습니다/); assert.equal(engine.config.lastBackup.id, lastGood);
    assert.deepEqual(engine.getState().missingSources, [path.join(root, 'missing')]);
    engine.config.sources = [source];
    engine.run = async function (args, options) { const output = await run.call(this, args, options); if (args[0] === 'backup') { const e = new Error('일부 파일을 읽지 못했습니다.'); e.exitCode = 3; throw e; } return output; };
    await assert.rejects(engine.backupNow(), /일부 파일/); assert.equal(engine.config.lastBackup.id, lastGood);
    engine.run = async function (args, options) { if (args[0] === 'check') throw new Error('simulated failed structural check'); return run.call(this, args, options); };
    await assert.rejects(engine.backupNow(), /failed structural/); assert.equal(engine.config.lastBackup.id, lastGood);
    assert.equal(engine.config.health.status, 'attention');
    await assert.rejects(engine.retain(), /정리할 수 없습니다/);
    engine.run = run;
  });
  await t.test('repository substitution and wrong recovery key are rejected without changing state', async () => {
    const id = engine.config.repositoryId; engine.config.repositoryId = '0'.repeat(64);
    await assert.rejects(engine.restoreLatest({ parent: restore }), /다른 저장소/); engine.config.repositoryId = id;
    const other = new BackupEngine({ stateDir: path.join(root, 'new-pc-wrong'), resticPath, secretStore }); await other.open();
    const kit = JSON.parse(await fs.readFile(path.join(keys, 'kit.json'), 'utf8')); kit.password = crypto.randomBytes(32).toString('base64url');
    await assert.rejects(other.importRecoveryKit({ text: JSON.stringify(kit), repository: engine.config.repository }), /복구 키|password/i);
    assert.equal(other.config, null);
  });
  await t.test('new-PC import restores without local settings and cannot prune or auto-backup', async () => {
    const other = new BackupEngine({ stateDir: path.join(root, 'new-pc'), resticPath, secretStore }); await other.open();
    await other.importRecoveryKit({ text: await fs.readFile(path.join(keys, 'kit.json'), 'utf8'), repository: engine.config.repository });
    assert.equal(other.config.mode, 'restore');
    await assert.rejects(other.setAutomatic(true), /설정할 수 없습니다/);
    await assert.rejects(other.retain(), /정리할 수 없습니다/);
    await other.restoreLatest({ parent: path.join(root, '복구 결과') });
    assert.ok((await files(other.config.lastRestore.path)).some(f => path.basename(f) === 'binary.dat'));
    const catalog = await other.openFileCatalog();
    other.setFileSelection({ token: catalog.token, revision: 0, action: 'all', query: 'binary.dat' });
    await other.restoreSelected({ token: catalog.token, revision: 1, parent: restore });
    assert.equal(other.config.lastSelectedRestore.files, 1);
    assert.equal(digest(await fs.readFile((await files(other.config.lastSelectedRestore.path)).find(f => path.basename(f) === 'binary.dat'))), digest(content['binary.dat']));
  });
  await t.test('failed restore immediately revokes health and prevents retention', async subtest => {
    const run = engine.run;
    // A failed assertion must not leave the simulated corruption in subsequent restores.
    subtest.after(() => { engine.run = run; });
    for (const failed of ['ls', 'dump']) {
      await engine.checkRepository();
      engine.run = async function(args, options) { if (args[0] === failed) throw new Error('simulated corrupted repository data'); return run.call(this,args,options); };
      await assert.rejects(engine.restoreLatest({ parent: restore }), /corrupted repository/);
      assert.equal(engine.config.health.status, 'attention'); await assert.rejects(engine.retain(), /정리할 수 없습니다/);
      engine.run = run;
    }
    await engine.checkRepository();
    const before = await fs.readdir(restore);
    engine.run = async function(args, options) {
      if (args[0] === 'ls') return options.consumeStdout(require('node:stream').Readable.from([
        Buffer.from(JSON.stringify({ message_type: 'snapshot' }) + '\n' + JSON.stringify({ message_type: 'node', path: '/a/../escape', type: 'file', size: 1 }) + '\n')
      ]));
      return run.call(this, args, options);
    };
    // A listing that is no path at all (a link is left out and counted now — 4.6) still fails before anything is written.
    await assert.rejects(engine.restoreLatest({ parent: restore }), /복구 목록 형식/);
    assert.equal(engine.config.health.status, 'attention'); await assert.rejects(engine.retain(), /정리할 수 없습니다/);
    assert.deepEqual(await fs.readdir(restore), before);
  });
  await t.test('multiple source folders and hardlinks recover as independent readable files without an archive', async () => {
    const second = path.join(root, '두 번째 작업'); await fs.mkdir(second);
    await fs.writeFile(path.join(second, 'original.dat'), crypto.randomBytes(65536));
    await fs.link(path.join(second, 'original.dat'), path.join(second, 'hardlink.dat'));
    // NTFS file IDs above Number.MAX_SAFE_INTEGER can round to the same Number.
    const identity = file => fs.stat(file, { bigint: true });
    const source = path.join(second, 'original.dat');
    assert.equal((await identity(source)).ino, (await identity(path.join(second, 'hardlink.dat'))).ino);
    const expected = digest(await fs.readFile(source));
    engine.config.sources = [...engine.config.sources, second];
    await engine.backupNow(); await engine.restoreLatest({ parent: restore });
    const mapping = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8'));
    const folder = path.join(engine.config.lastRestore.path, mapping.find(m => m.original === second).restoredFolder);
    const original = path.join(folder, 'original.dat'), restoredLink = path.join(folder, 'hardlink.dat');
    assert.equal(digest(await fs.readFile(original)), expected);
    assert.equal(digest(await fs.readFile(restoredLink)), expected);
    const [a, b] = await Promise.all([identity(original), identity(restoredLink)]);
    assert.notEqual(a.ino, b.ino);
    assert.equal(a.nlink, 1n);
    assert.equal(b.nlink, 1n);
    assert.ok(!(await files(engine.config.lastRestore.path)).some(p => /\.(zip|tar)$/.test(p)));
  });
  await t.test('a failing streaming consumer settles the child and allows a subsequent repository check', async () => {
    const latest = (await engine.snapshots([VERIFIED]))[0];
    const subtree = '/' + latest.paths[0].replace(/^([A-Za-z]):/, '$1').replaceAll('\\', '/');
    for (const code of ['PROBE_LIMIT', 'PROBE_SIZE']) {
      await assert.rejects(engine.run(['dump', `${latest.id}:${subtree}`, '/', '--archive', 'tar'], { timeoutMs: 15000, consumeStdout: async stream => {
        for await (const _ of stream) throw Object.assign(new Error('simulated destination write failure'), { code });
      } }), e => e.code === code && /destination write failure/.test(e.message));
      assert.equal(engine.child, null); await engine.checkRepository();
    }
  });
  await t.test('protected source ACL and foreign SID are not imposed on recovered files', { skip: process.platform !== 'win32' }, async () => {
    const { execFileSync } = require('node:child_process');
    const protectedFile = path.join(source,'권한 문서.txt'); await fs.writeFile(protectedFile,'현재 사용자가 열 수 있는 복구 자료');
    const script = "$ErrorActionPreference='Stop'; $p=$env:SOLO_ACL_FIXTURE; if(-not $p.StartsWith($env:TEMP,[System.StringComparison]::OrdinalIgnoreCase)){throw 'outside fixture'}; $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; $old=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-21-111111111-222222222-333333333-9999'); $acl=[System.Security.AccessControl.FileSecurity]::new(); $acl.SetAccessRuleProtection($true,$false); $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','Allow')); $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($old,'Read','Allow')); [System.IO.File]::SetAccessControl($p,$acl)";
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,env:{...process.env,SOLO_ACL_FIXTURE:protectedFile}});
    await engine.backupNow(); await engine.restoreLatest({parent:restore});
    const result=(await files(engine.config.lastRestore.path)).find(p=>path.basename(p)==='권한 문서.txt'); assert.ok(result);
    assert.equal(await fs.readFile(result,'utf8'),'현재 사용자가 열 수 있는 복구 자료');
    const check="$a=[System.IO.File]::GetAccessControl($env:SOLO_ACL_FIXTURE); @{protected=$a.AreAccessRulesProtected; foreign=($a.Sddl -match '111111111-222222222-333333333-9999')} | ConvertTo-Json -Compress";
    const observed=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',check],{windowsHide:true,encoding:'utf8',env:{...process.env,SOLO_ACL_FIXTURE:result}}));
    assert.equal(observed.protected,false); assert.equal(observed.foreign,false);
  });
  await t.test('unfinished setup can be replaced without deleting repository or recovery material', async () => {
    const draft = new BackupEngine({ stateDir: path.join(root, 'draft'), resticPath, secretStore }); await draft.open();
    const run = draft.run; draft.run = async function(args, options) { if(args[0] === 'init') throw new Error('simulated init failure'); return run.call(this,args,options); };
    await assert.rejects(draft.setup({ sources: [source], parent: target }), /init failure/);
    const repository = draft.config.repository;
    await draft.resetUnfinishedSetup(); assert.equal(draft.config, null); await fs.access(repository);
    const archived = await fs.readdir(draft.stateDir); assert.ok(archived.some(n=>n.startsWith('unfinished-')&&n.endsWith('.bin')));
  });
  await t.test('retention keeps the newest complete snapshot and never forgets it', async () => {
    clock += 3 * DAY; await engine.backupNow();
    const remaining = await engine.snapshots();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, engine.config.lastBackup.id);
    await engine.restoreLatest({ parent: restore });
  });
  await t.test('a folder that cannot be found is left out; the backup that holds it is kept and restored with the rest (4.2)', async () => {
    const second = path.join(root, '두 번째 작업'), away = path.join(root, '빼 둔 드라이브');
    assert.equal(engine.config.sources.length, 2);
    const held = engine.config.lastBackup.id, original = digest(await fs.readFile(path.join(second, 'original.dat')));
    await fs.rename(second, away);
    try {
      await engine.backupNow();
      const [latest] = await engine.snapshots([VERIFIED]);
      assert.equal(latest.id, engine.config.lastBackup.id);
      assert.notEqual(latest.id, held);
      assert.deepEqual(latest.paths, [engine.config.sources[0]], 'restic records only the folder that is there');
      assert.deepEqual(engine.getState().missingSources, [engine.config.sources[1]]);
      assert.match(engine.config.warning, /폴더 1개를 찾을 수 없어/);
      clock += 3 * DAY; await engine.backupNow();
      const kept = await engine.snapshots();
      assert.equal(kept.length, 2);
      assert.ok(kept.some(s => s.id === held), 'the last backup with the missing folder stays');
      await engine.restoreLatest({ parent: restore });
      const mapping = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8'));
      const old = mapping.find(m => m.original === engine.config.sources[1]);
      assert.equal(old.backupAt, kept.find(s => s.id === held).time, 'from the backup that has it, and says when');
      assert.equal(digest(await fs.readFile(path.join(engine.config.lastRestore.path, old.restoredFolder, 'original.dat'))), original);
      assert.equal(mapping.length, 2);
    } finally { await fs.rename(away, second); }
    await engine.backupNow();
    assert.deepEqual(engine.getState().missingSources, []);
    clock += 3 * DAY; await engine.backupNow();
    assert.equal((await engine.snapshots()).length, 1, 'found again: the hold goes');
  });
  await t.test('a folder taken out keeps its last backup 30 days and comes back with a whole restore, saying when it was taken out (4.2 「폴더 더하기 · 빼기」)', async () => {
    const [first, second] = engine.config.sources, held = engine.config.lastBackup.id;
    const original = digest(await fs.readFile(path.join(second, 'original.dat')));
    try {
      await engine.changeSources([first]);
      await engine.backupNow();
      assert.deepEqual((await engine.snapshots([VERIFIED]))[0].paths, [first], 'only the folders chosen now');
      clock += 3 * DAY; await engine.backupNow();
      const kept = await engine.snapshots();
      assert.equal(kept.length, 2);
      assert.ok(kept.some(s => s.id === held), 'the last backup with the folder stays');
      await engine.restoreLatest({ parent: restore });
      const mapping = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8'));
      const out = mapping.find(m => m.original === second);
      assert.equal(out.removedAt, engine.config.removedSources[0].at, 'says when it was taken out');
      assert.equal(out.backupAt, kept.find(s => s.id === held).time);
      assert.equal(digest(await fs.readFile(path.join(engine.config.lastRestore.path, out.restoredFolder, 'original.dat'))), original);
      assert.equal(mapping.find(m => m.original === first).removedAt, undefined);
      clock += 31 * DAY; await engine.backupNow();
      assert.equal((await engine.snapshots()).length, 1, 'after 30 days it goes');
      assert.equal(engine.config.removedSources, null);
    } finally { await engine.changeSources([first, second]); }
    await engine.backupNow();
    assert.deepEqual([...(await engine.snapshots([VERIFIED]))[0].paths].sort(), [first, second].sort(), 'added again: backed up as before (restic sorts the paths)');
  });
  await t.test('scheduler waits for interval and does not overlap an active job', async () => {
    await engine.setAutomatic(true); let calls = 0; const backup = engine.backupNow;
    engine.backupNow = async () => { calls++; engine.lastAttempt = clock; };
    await engine.tick(); assert.equal(calls, 0);
    clock += engine.intervalMs + 1; engine.job = { kind: 'restore' }; await engine.tick(); assert.equal(calls, 0);
    engine.job = null; await engine.tick(); assert.equal(calls, 1); await engine.tick(); assert.equal(calls, 1);
    engine.backupNow = backup; await engine.setAutomatic(false);
  });
  await t.test('normal shutdown waits for the active operation and leaves no stale repository lock', async () => {
    const closing = new BackupEngine({ stateDir: path.join(root, 'closing-state'), resticPath, secretStore }); await closing.open();
    await closing.importRecoveryKit({ text: await fs.readFile(path.join(keys, 'kit.json'), 'utf8'), repository: engine.config.repository });
    const running = closing.checkRepository(); const stopped = closing.stop();
    await assert.rejects(closing.checkRepository(), /진행 중인 작업/);
    await Promise.all([running, stopped]); assert.equal(closing.job, null); assert.equal(closing.child, null);
    await engine.checkRepository();
  });
  await t.test('a file another program holds without sharing makes a partial snapshot with its list; the complete backup stays (4.2)', async () => {
    // restic 0.19.1, measured 11-14: exit 3, a JSON error line on stderr with the file as `item`, and a snapshot of the rest.
    const held = path.join(source, 'held-by-another-program.pst');
    await fs.writeFile(held, 'opened without sharing');
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${held}','Open','ReadWrite','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    const before = engine.config.lastBackup.id;
    try { await engine.backupNow(); } finally { holder.stdin.end('\n'); await new Promise((resolve) => holder.once('exit', resolve)); }
    assert.equal(engine.config.lastBackup.id, before, 'the complete backup stays the one restored');
    assert.equal(engine.config.lastPartial.unreadable, 1);
    assert.match(engine.config.warning, /파일 1개를 이번 백업에 담지 못했습니다/);
    const [partial] = await engine.snapshots(['partial']);
    assert.equal(partial.id, engine.config.lastPartial.id);
    const run = partial.tags.find((tag) => tag.startsWith('run:'));
    const lists = await engine.snapshots([run, 'meta']);
    assert.equal(lists.length, 1, 'its list, saved before it was marked partial');
    const list = JSON.parse(await engine.run(['dump', lists[0].id, '/workbackup-unreadable.json']));
    assert.deepEqual(list.unreadable.map((p) => path.basename(p)), ['held-by-another-program.pst']);
    const names = (await engine.run(['ls', '--json', partial.id])).split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)).filter((n) => n.type === 'file').map((n) => path.basename(n.path));
    assert.ok(!names.includes('held-by-another-program.pst') && names.length > 0, 'the rest of the files are in it');
    await fs.rm(held);
    await engine.backupNow();
    assert.equal(engine.config.lastPartial, null, 'a complete backup clears it');
  });
  await t.test('「지금 상태」: a newer partial backup restores with what it read, and what it could not read comes from the earlier one (4.2)', async () => {
    const before = engine.config.lastBackup;
    const changed = Buffer.from('부분 판에만 든 새 내용'), older = content['binary.dat'];
    // A folder no complete backup has: only the partial one holds it (GPT GA1).
    const third = path.join(root, '세 번째 작업'); await fs.mkdir(third); await fs.writeFile(path.join(third, 'only-here.txt'), 'only in the partial backup');
    engine.config.sources = [...engine.config.sources, third];
    await fs.writeFile(path.join(source, '한글 문서.txt'), changed);
    // Changed and then held: restic must read it and cannot. One held file is new, so no backup has it.
    const held = path.join(source, 'binary.dat'), fresh = path.join(source, 'new-and-held.pst');
    await fs.writeFile(held, crypto.randomBytes(20000)); await fs.writeFile(fresh, 'new and held');
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$a=[IO.File]::Open('${held}','Open','ReadWrite','None'); $b=[IO.File]::Open('${fresh}','Open','ReadWrite','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $a.Close(); $b.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    try {
      await engine.backupNow();
      assert.equal(engine.config.lastPartial.unreadable, 2);
      assert.equal(engine.config.lastBackup.id, before.id);
      await engine.restoreLatest({ parent: restore });
    } finally {
      holder.stdin.end('\n'); await new Promise((resolve) => holder.once('exit', resolve));
      // Whatever the checks below find, the next subtests start from the source as it now is.
      content['한글 문서.txt'] = changed; content['binary.dat'] = await fs.readFile(held); await fs.rm(fresh, { force: true });
    }
    const mapping = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8'));
    const entry = mapping.find(m => m.original === engine.config.sources[0]);
    assert.equal(entry.backupAt, engine.config.lastPartial.at, 'from the newer partial backup');
    assert.deepEqual(entry.fromEarlier, [{ path: 'binary.dat', backupAt: before.at }]);
    assert.deepEqual(entry.inNoBackup, ['new-and-held.pst']);
    const folder = path.join(engine.config.lastRestore.path, entry.restoredFolder);
    assert.equal(digest(await fs.readFile(path.join(folder, '한글 문서.txt'))), digest(changed), 'what it read is the newer content');
    assert.equal(digest(await fs.readFile(path.join(folder, 'binary.dat'))), digest(older), 'what it could not read, from the earlier backup');
    await assert.rejects(fs.access(path.join(folder, 'new-and-held.pst')));
    assert.equal(engine.config.lastRestore.fromEarlier, 1);
    assert.equal(engine.config.lastRestore.inNone, 1);
    const only = mapping.find(m => m.original === engine.config.sources[2]);
    assert.equal(only.backupAt, engine.config.lastPartial.at, 'a folder only the partial backup holds comes from it');
    assert.equal(await fs.readFile(path.join(engine.config.lastRestore.path, only.restoredFolder, 'only-here.txt'), 'utf8'), 'only in the partial backup');
    assert.equal(mapping.length, 3);
    await engine.backupNow();
    assert.equal(engine.config.lastPartial, null);
  });
  await t.test('a fill reads what a partial one could not, through the link root the helper made; 「지금 상태」 takes it from there and retain keeps it (4.2 채움 판)', async () => {
    const before = engine.config.lastBackup;
    const held = path.join(source, 'binary.dat'), volume = held.slice(0, 2).toUpperCase();
    const now = crypto.randomBytes(30000); // what the held file holds when the partial backup cannot read it
    await fs.writeFile(held, now);
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${held}','Open','ReadWrite','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    // The helper's shadow copy link, as a plain folder: the same path under a link root (T5 measured the real one, 11-15).
    const linkRoot = path.join(root, 'snap-T'), mirrored = linkRoot + held.slice(2);
    let fill, filled;
    try {
      await engine.backupNow();
      assert.equal(engine.config.lastPartial.unreadable, 1);
      assert.deepEqual(engine.config.lastPartial.volumes, [volume], 'the drive a fill asks the helper for');
      assert.deepEqual(engine.fillDue(), [volume]);
      // A scheduled run's result asks the run executable for the fill; that run made another partial snapshot (the
      // file is still held), which is now the newest, and the fill is for it.
      assert.deepEqual((await engine.runOnce({ force: true })).fill, [volume], 'the run result asks for a fill of that drive');
      assert.deepEqual(engine.fillDue(), [volume]);
      await assert.rejects(engine.fillNow({ links: [{ volume, root: '..\\snap' }] }), /FILL_INPUT/, 'a link root must be an absolute path');
      await fs.mkdir(path.dirname(mirrored), { recursive: true }); await fs.writeFile(mirrored, now);
      // A name the last backup could not hold (4.2 「이 백업에 담지 못하는 이름」) is still told once the fill is done.
      engine.config.leftOutNames = { at: engine.config.lastPartial.at, count: 1, names: [path.join(source, '메모.')], cut: false };
      const r = await engine.fillNow({ links: [{ volume, root: linkRoot }] });
      assert.equal(r.outcome, 'fill'); assert.equal(r.asked, 1); assert.equal(r.failed, 0);
      assert.equal(engine.config.lastFill.partial, engine.config.lastPartial.id);
      assert.equal(engine.fillDue(), null, 'this partial one is filled');
      assert.equal(engine.config.warning, '이름 끝에 점이나 칸이 있는 파일이나 폴더 1개를 이번 백업에 담지 못했습니다. Windows에서는 이런 이름을 백업할 수 없습니다. 이름을 바꾸면 다음 백업에 담깁니다.', 'nothing another program holds is left out any more');
      engine.config.leftOutNames = null; engine.config.warning = null;
      const [partial] = await engine.snapshots(['partial']);
      const run = partial.tags.find((tag) => tag.startsWith('run:')).slice(4);
      const fills = await engine.snapshots(['fill', `fills:${run}`]);
      assert.equal(fills.length, 1); fill = fills[0];
      const fillRun = fill.tags.find((tag) => tag.startsWith('run:'));
      const metas = await engine.snapshots([fillRun, 'meta']);
      assert.equal(metas.length, 1, 'its meta, saved before it was marked fill');
      const info = JSON.parse(await engine.run(['dump', metas[0].id, '/workbackup-fill.json']));
      assert.deepEqual(info.asked, [held]); assert.deepEqual(info.failed, []); assert.equal(info.fills, run);
      assert.deepEqual(info.roots, [{ from: linkRoot, to: volume }]);
      await engine.restoreLatest({ parent: restore });
      // An hour on the file is still held: another partial snapshot, not filled within the 4 hours (GPT workbackup-fill GA1).
      filled = partial.id;
      clock += 3600000;
      await engine.backupNow();
      assert.notEqual(engine.config.lastPartial.id, filled, 'a newer partial one');
      assert.equal(engine.fillDue(), null, 'not within the 4 hours');
    } finally {
      holder.stdin.end('\n'); await new Promise((resolve) => holder.once('exit', resolve));
      content['binary.dat'] = await fs.readFile(held);
    }
    const mapping = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8'));
    const entry = mapping.find(m => m.original === engine.config.sources[0]);
    assert.deepEqual(entry.fromEarlier, [{ path: 'binary.dat', backupAt: fill.time }], 'from the fill, not the older complete backup');
    assert.equal(digest(await fs.readFile(path.join(engine.config.lastRestore.path, entry.restoredFolder, 'binary.dat'))), digest(now), 'the content the shadow copy had');
    assert.equal(engine.config.lastBackup.id, before.id, 'a fill does not take the complete one\'s place');
    // A day on, the cleanup keeps the newest partial one, its fill and the fill's meta.
    clock += 2 * DAY;
    await engine.retain();
    const kept = await engine.snapshots();
    assert.ok(kept.some(s => s.id === fill.id), 'the fill stays with the partial one it fills');
    assert.ok(kept.some(s => s.tags.includes('meta') && s.tags.includes(fill.tags.find((tag) => tag.startsWith('run:')))), 'and its meta');
    assert.ok(kept.some(s => s.id === engine.config.lastPartial.id));
    // The older partial snapshot the fill is for stays too: a restore reaches the fill only through it (GPT GA1 — else
    // the newer partial one's restore took the file from the complete backup's older content).
    assert.ok(kept.some(s => s.id === filled), 'the partial one the fill is for');
    await engine.restoreLatest({ parent: restore });
    const again = JSON.parse(await fs.readFile(path.join(engine.config.lastRestore.path, '복구경로.json'), 'utf8')).find(m => m.original === engine.config.sources[0]);
    assert.deepEqual(again.fromEarlier, [{ path: 'binary.dat', backupAt: fill.time }], 'still from the fill after the cleanup');
    assert.equal(digest(await fs.readFile(path.join(engine.config.lastRestore.path, again.restoredFolder, 'binary.dat'))), digest(now));
    // A complete backup ends it: the next cleanup lets the fill go after its day.
    await engine.backupNow();
    assert.equal(engine.config.lastPartial, null);
    assert.equal(engine.fillDue(), null);
  });
  await t.test('a fill attempt without links still counts, so the next waits its 4 hours (4.2 「채움의 비용」)', async () => {
    const held = path.join(source, 'binary.dat'), volume = held.slice(0, 2).toUpperCase();
    // Changed, then held: restic must read it again and cannot (an unchanged held file is not opened — 4.2).
    await fs.writeFile(held, crypto.randomBytes(1000));
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${held}','Open','ReadWrite','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    try {
      await engine.backupNow();
      assert.deepEqual(engine.fillDue(), [volume]);
      const r = await engine.fillNow({ links: [] });
      assert.deepEqual(r, { outcome: 'skipped', reason: 'no-link' });
      assert.equal(engine.config.lastFill.outcome, 'no-link');
      clock += 3600000;
      await engine.backupNow();
      assert.equal(engine.fillDue(), null, 'a new partial one an hour later waits for the 4 hours');
      clock += 3 * 3600000 + 60000;
      assert.deepEqual(engine.fillDue(), [volume], 'then it is due');
    } finally { holder.stdin.end('\n'); await new Promise((resolve) => holder.once('exit', resolve)); content['binary.dat'] = await fs.readFile(held); }
    await engine.backupNow();
    assert.equal(engine.config.lastPartial, null);
  });
  // 대량 삭제 · 변경 멈춤 (4.4) with the real `restic diff`: most files of the folder go at once. The next clean-up compares
  // the backup it would forget with the newest, holds every backup and keeps the one before by number; 「지워지기 전으로
  // 되살리기」 brings the folder back from it; 「확인을 마침」 lets the clean-up go on from there. A handful of files here, so
  // the count threshold is lowered; the shares are the real ones.
  await t.test('a backup that lost most of its files holds the clean-up and keeps the one before; restoring from it and confirming (4.4)', async () => {
    engine.massLimits = { files: 10 };
    const many = path.join(source, '많은 기록');
    await fs.mkdir(many);
    for (let i = 0; i < 30; i++) await fs.writeFile(path.join(many, `기록 ${i}.txt`), `기록 ${i}`);
    clock += 3 * DAY; await engine.backupNow();
    const full = engine.config.lastBackup.id;
    assert.equal(engine.config.massHold ?? null, null, 'files added are no hold');
    // restic tells which folders a backup holds: the folder, the drive it is on (as a drive chosen whole is named), not a
    // path it lacks (Fable 후속 3).
    const tree = '/' + source.replace(/^([A-Za-z]):/, '$1').replaceAll('\\', '/').replace(/\/+$/, ''), drive = tree.slice(0, 2), lacks = tree + '/없는 폴더';
    const holds = await engine.massHas(full, [tree, drive, lacks], new Map());
    assert.deepEqual([holds(tree), holds(drive), holds(lacks)], [true, true, false]);
    // Every backup folder counts (this engine backs up two by now).
    let total = 0; for (const p of engine.config.sources) total += (await files(p)).length;
    for (let i = 0; i < 25; i++) await fs.rm(path.join(many, `기록 ${i}.txt`));
    assert.ok(25 >= total * 0.3, 'the share the threshold needs');
    clock += 3600000; await engine.backupNow();
    const hold = engine.config.massHold, gone = engine.config.lastBackup.id;
    assert.deepEqual([hold?.kind, hold?.removed, hold?.changed, hold?.beforeId, hold?.afterId, hold?.before], ['removed', 25, 0, full, gone, total]);
    assert.equal(hold.path, source);
    assert.equal(hold.left, (await files(source)).length, 'the files of that folder in the newest backup');
    assert.deepEqual(hold.folders, [{ path: source, removed: 25, changed: 0 }]);
    assert.ok(hold.list.some(i => i.name === '많은 기록/기록 0.txt' && i.kind === 'removed'));
    // Nothing goes while it waits, however late.
    clock += 3 * DAY; await engine.backupNow();
    assert.ok((await engine.snapshots()).some(s => s.id === full), 'the backup before is kept by number');
    // 「지워지기 전으로 되살리기」: that folder from the backup before, whole, into a new folder.
    await engine.restoreMassBefore({ parent: restore });
    const back = engine.config.lastRestore;
    assert.equal(back.mass.beforeId, full);
    const mapping = JSON.parse(await fs.readFile(path.join(back.path, '복구경로.json'), 'utf8'));
    assert.deepEqual(mapping.map(m => m.original), [source]);
    for (let i = 0; i < 30; i++) assert.equal(await fs.readFile(path.join(back.path, mapping[0].restoredFolder, '많은 기록', `기록 ${i}.txt`), 'utf8'), `기록 ${i}`);
    assert.ok(engine.config.massHold, 'the hold stays until the person says they are done');
    // 「확인을 마침」: the clean-up goes on; the next comparison starts from the backup the hold saw last.
    await engine.massConfirm();
    clock += 3600000; await engine.backupNow();
    assert.equal(engine.config.massHold ?? null, null);
    assert.ok(!(await engine.snapshots()).some(s => s.id === full), 'the backup before goes now');
    delete engine.massLimits;
    await fs.rm(many, { recursive: true });
    await engine.backupNow();
  });
  await t.test('a name ending in a dot or a space is told as one this backup cannot hold, and the backup stays complete (4.2 「이 백업에 담지 못하는 이름」)', async () => {
    // restic 0.19.1 on Windows drops those ends from the path it reads (measured 11-20): a name with nothing under the
    // name without its ends is left out — told only while counting, exit 0 — and one beside that name is saved with its
    // content. Both are told; nothing else changes. Every backup walks the folders for them.
    const long = p => '\\\\?\\' + p;
    const alone = path.join(source, '끝이 점인 메모.'), spaced = path.join(source, '끝에 칸 '), twin = path.join(source, '쌍 폴더.');
    await fs.writeFile(long(alone), 'a'); await fs.writeFile(long(spaced), 'b');
    await fs.mkdir(long(twin)); await fs.writeFile(long(path.join(twin, '속.txt')), 'c');
    await fs.mkdir(path.join(source, '쌍 폴더')); await fs.writeFile(path.join(source, '쌍 폴더', '다른.txt'), 'd');
    clock += 3600000; await engine.backupNow();
    assert.equal(engine.lastRun, 'complete');
    assert.equal(engine.config.lastPartial, null);
    assert.deepEqual(engine.config.leftOutNames, { at: engine.config.lastBackup.at, count: 3, names: [alone, spaced, twin].sort(), cut: false });
    assert.match(engine.config.warning, /이름 끝에 점이나 칸이 있는 파일이나 폴더 3개를 이번 백업에 담지 못했습니다/);
    // Renamed, they go into the next backup and the notice goes.
    await fs.rename(long(alone), path.join(source, '끝이 점인 메모.txt')); await fs.rename(long(spaced), path.join(source, '끝에 칸.txt'));
    await fs.rename(long(twin), path.join(source, '쌍 폴더 2'));
    clock += 3600000; await engine.backupNow();
    assert.equal(engine.config.leftOutNames, null);
    assert.doesNotMatch(engine.config.warning || '', /이름 끝에/);
    for (const p of ['끝이 점인 메모.txt', '끝에 칸.txt', '쌍 폴더 2', '쌍 폴더']) await fs.rm(path.join(source, p), { recursive: true });
  });
  await t.test('real pack corruption fails a full data check and disables pruning', async () => {
    const packs = (await files(path.join(engine.config.repository, 'data'))).filter(p => /^[a-f0-9]{64}$/.test(path.basename(p)));
    assert.ok(packs.length); const handle = await fs.open(packs[0], 'r+'); await handle.write(Buffer.from('CORRUPTED-FIXTURE'), 0, 17, 0); await handle.close();
    await assert.rejects(engine.checkRepository()); assert.equal(engine.config.health.status, 'attention');
    await assert.rejects(engine.retain(), /정리할 수 없습니다/);
  });
  engine.stop();
  console.log(`Fixture evidence retained at ${root}`);
});

test('long progress output stays bounded and split UTF-8 survives', () => {
  const { ProcessOutput } = require('../src/process-output.cjs');
  let overflows = 0, progress = 0;
  const output = new ProcessOutput({ structured: false, overflow: () => overflows++, progress: () => progress++ });
  const line = Buffer.from(JSON.stringify({ message_type: 'status', percent_done: .5, current_files: ['한글'.repeat(100)] }) + '\n');
  for (let i = 0; i < 40000; i++) output.accept(line);
  assert.equal(overflows, 0); assert.ok(output.end().length <= 65536); assert.equal(progress, 40000);
  const data = new ProcessOutput({ structured: true }); const bytes = Buffer.from('{"파일":"한글"}');
  for (const b of bytes) data.accept(Buffer.from([b]));
  assert.deepEqual(JSON.parse(data.end()), { 파일: '한글' });
});

test('path boundary is component-aware and rejects Windows junctions', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'solo-backup-paths-'));
  assert.equal(overlap(path.join(root, 'work'), path.join(root, 'work-2')), false);
  assert.equal(overlap(path.join(root, 'work'), path.join(root, 'work', 'child')), true);
  const target = path.join(root, 'target'); const link = path.join(root, 'link'); await fs.mkdir(target);
  await fs.symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(directory(link), /정션/);
});

test('restore paths reject traversal, ADS and Windows device names', () => {
  const { entryPath } = require('../src/restore-tar.cjs'); const root=path.resolve(os.tmpdir(),'solo-backup-tar-boundary');
  for (const name of ['../escape','/absolute','C:/evil','a:stream','a/../evil','a\\evil','CON.txt','a/NUL','x.','x ']) assert.throws(()=>entryPath(root,name));
  assert.equal(entryPath(root,'한글/문서.txt'),path.join(root,'한글','문서.txt'));
});
