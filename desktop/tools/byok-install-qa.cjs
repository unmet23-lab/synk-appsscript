'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {createHash} = require('node:crypto');
const {createRequire} = require('node:module');

const desktop = path.resolve(__dirname, '..');
const workspace = fs.realpathSync(path.join(desktop, '..'));
const privateRoot = path.join(workspace, '.tmp');
const qaRoot = path.join(privateRoot, 'byok-install-qa');
const testIdentity = {name: 'solio-byok-qa', productName: 'Solio BYOK Offline QA', appId: 'im.synk.solio.offline-byok-qa',
  executableName: 'SolioByokQa'};
const fixtureName = 'solio-byok-qa-phase.cjs';
// The QA package starts here instead of src/main.cjs; only this installer copies it.
const entryName = 'solio-byok-qa-entry.cjs';
const expectedFiles = ['src/main.cjs', 'src/preload.cjs', 'src/solio-byok-app.cjs', 'src/solio-byok-host.cjs',
  'src/solio-byok-providers.cjs', 'src/solio-byok-storage-ready.cjs', 'src/ai-subscriptions.cjs', 'src/office-schema-turn.cjs',
  'src/office-task-codex.cjs', `src/${fixtureName}`, `src/${entryName}`,
  'src/byok-fallback-ledger.cjs', 'src/byok-fallback-status.cjs', 'src/byok-fallback-router.cjs',
  'src/byok-fallback-routing-state.cjs', 'src/byok-fallback-store.cjs', 'src/byok-fallback-sqlite-ledger.cjs',
  'src/byok-fallback-vault.cjs', 'src/byok-fallback-subscription-text.cjs',
  'src/subscription-adapters/claude.cjs', 'src/subscription-adapters/gemini.cjs',
  'src/subscription-adapters/gpt.cjs', 'renderer/index.html', 'renderer/launcher.mjs', 'renderer/launcher.css',
  'renderer/portal-entry.mjs', 'renderer/portal-entry.css', 'renderer/solio-byok.mjs',
  'renderer/solio-rooms.mjs', 'renderer/orb-rooms.mjs'];

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const samePath = (a, b) => fs.realpathSync(a).toLowerCase() === fs.realpathSync(b).toLowerCase();

async function digest(file) {
  const hash = createHash('sha256');
  for await (const block of fs.createReadStream(file, {highWaterMark: 1024 * 1024})) hash.update(block);
  return hash.digest('hex');
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return Boolean(relative) && !path.isAbsolute(relative) && !relative.split(path.sep).includes('..');
}

function makeRun() {
  fs.mkdirSync(privateRoot, {recursive: true});
  assert.ok(inside(workspace, fs.realpathSync(privateRoot)), 'QA parent must stay inside the D: worktree');
  fs.mkdirSync(qaRoot, {recursive: true});
  assert.ok(inside(fs.realpathSync(privateRoot), fs.realpathSync(qaRoot)), 'QA output must stay inside the D: worktree');
  return fs.mkdtempSync(path.join(qaRoot, 'run-'));
}

async function withBuildDirectory(run, work) {
  const parent = fs.realpathSync(run);
  assert.ok(inside(workspace, parent) && path.dirname(parent) === fs.realpathSync(qaRoot));
  const directory = fs.mkdtempSync(path.join(parent, 'build-'));
  const created = fs.lstatSync(directory, {bigint: true});
  let failed = false;
  try {
    return await work(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // Only discard the directory this invocation created. The installed app,
    // reports, and earlier runs are siblings or outside the current run.
    try {
      const current = fs.lstatSync(directory, {bigint: true});
      assert.ok(current.isDirectory() && current.dev === created.dev && current.ino === created.ino &&
        fs.realpathSync(directory) === directory && path.dirname(directory) === parent);
      fs.rmSync(directory, {recursive: true, maxRetries: 3, retryDelay: 100});
    } catch (cleanupError) {
      // A leftover builder process can hold files after a failed build; keep that build error visible.
      if (!failed) throw cleanupError;
      console.error(`QA build directory cleanup failed: ${directory}: ${cleanupError.message}`);
    }
  }
}

function cacheFile(directory, filename) {
  const candidates = [path.join(directory, filename)];
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    if (entry.isDirectory()) candidates.push(path.join(directory, entry.name, filename));
  }
  const file = candidates.find(candidate => fs.existsSync(candidate));
  assert.ok(file, `Offline build cache does not contain ${filename}`);
  return fs.realpathSync(file);
}

function runProcess(file, args, {cwd, env, timeout, log, interruptWhen}) {
  return new Promise((resolve, reject) => {
    const handle = fs.openSync(log, 'w');
    const child = spawn(file, args, {cwd, env, windowsHide: true, stdio: ['ignore', handle, handle]});
    fs.closeSync(handle);
    let expired = false;
    let interrupted = false;
    const timer = setTimeout(() => { expired = true; child.kill(); }, timeout);
    const watcher = interruptWhen && setInterval(() => {
      if (!interruptWhen(child.pid)) return;
      clearInterval(watcher);
      interrupted = child.kill('SIGKILL');
    }, 100);
    const cleanup = () => { clearTimeout(timer); clearInterval(watcher); };
    child.once('error', error => { cleanup(); reject(error); });
    child.once('close', (code, signal) => {
      cleanup();
      if (expired) reject(new Error(`${path.basename(file)} timed out. ${log}`));
      else resolve({pid: child.pid, code, signal, log, ...(interrupted ? {interrupted: true} : {})});
    });
  });
}

async function packagePreview(buildDirectory, toolchain, electronDist) {
  assert.ok(inside(fs.realpathSync(qaRoot), fs.realpathSync(buildDirectory)), 'Worker must use an isolated QA build directory');
  const stage = path.join(buildDirectory, 'stage');
  const output = path.join(buildDirectory, 'package');
  const {prepare} = require('./package.cjs');
  const mainSource = fs.readFileSync(path.join(desktop, 'src', 'main.cjs'), 'utf8');
  assert.ok(!mainSource.includes(fixtureName), 'The normal entry point must never load the QA fixture');
  const entrySource = fs.readFileSync(path.join(__dirname, entryName), 'utf8');
  assert.ok(entrySource.includes('solioByokQa') && entrySource.includes(`require('./${fixtureName}').start()`),
    'The QA entry must check the isolated QA package before starting the fixture');
  assert.ok(fs.statSync(path.join(__dirname, fixtureName)).isFile());
  const cli = createRequire(path.join(toolchain, 'desktop', 'package.json'));
  const {build, Platform, Arch} = cli('electron-builder');
  const options = {mode: 'development', platform: 'win32', arch: 'x64'};
  const config = prepare('platform', options, {freshStage: stage});
  const manifest = path.join(stage, 'package.json');
  writeJson(manifest, {...readJson(manifest), name: testIdentity.name, productName: testIdentity.productName,
    main: `src/${entryName}`, solioByokQa: {schema: 1}});
  const installMetadata = path.join(stage, 'synk-install.json');
  const sourceMetadata = readJson(installMetadata);
  assert.equal(sourceMetadata.sourceHash, require('./source-hash.cjs').sourceHash(stage),
    'Solio changed while the isolated stage was being copied');
  writeJson(installMetadata, {...sourceMetadata, appId: testIdentity.appId, solioByokQa: {schema: 1}});
  fs.copyFileSync(path.join(__dirname, fixtureName), path.join(stage, 'src', fixtureName));
  fs.copyFileSync(path.join(__dirname, entryName), path.join(stage, 'src', entryName));
  const electronVersion = readJson(path.join(desktop, 'package.json')).devDependencies.electron;
  assert.equal(path.basename(electronDist), `electron-v${electronVersion}-win32-x64.zip`);
  assert.ok(fs.statSync(electronDist).isFile(), 'Electron must come from the exact local archive');
  await build({projectDir: stage, targets: Platform.WINDOWS.createTarget('dir', Arch.x64), publish: 'never', config: {
    ...config, productName: testIdentity.productName, appId: testIdentity.appId,
    executableName: testIdentity.executableName, electronVersion, electronDist,
    directories: {app: stage, output}, extraResources: [config.extraResources[0]],
    win: {...config.win, signAndEditExecutable: false},
  }});
}

async function makeInstaller(run, buildDirectory, compiler) {
  const setup = path.join(run, 'Solio-BYOK-QA-Setup.exe');
  const installed = path.join(run, 'installed');
  const source = path.join(buildDirectory, 'package', 'win-unpacked');
  const config = path.join(run, 'qa-install.nsi');
  for (const filename of [setup, installed, source]) assert.ok(!/[\r\n"$]/.test(filename));
  // A disposable installer has one fixed destination and only extracts files.
  fs.writeFileSync(config, [
    'Unicode true', 'Name "Solio BYOK QA"', `OutFile "${setup}"`, `InstallDir "${installed}"`,
    'RequestExecutionLevel user', 'SilentInstall silent', 'SetCompressor /FINAL zlib',
    'Section', `  StrCpy $INSTDIR "${installed}"`, '  IfFileExists "$INSTDIR\\*" exists',
    '  SetOutPath "$INSTDIR"', `  File /r "${path.join(source, '*.*')}"`, '  Goto finished',
    '  exists:', '    SetErrorLevel 22', '    Quit', '  finished:', 'SectionEnd', '',
  ].join('\n'));
  const compiled = await runProcess(compiler, ['/V2', config], {cwd: run, timeout: 600_000,
    env: isolatedEnvironment(run), log: path.join(run, 'installer-build.log')});
  assert.equal(compiled.code, 0, compiled.log);
  assert.ok(fs.statSync(setup).size > 0);
  const executed = await runProcess(setup, [], {cwd: run, timeout: 300_000,
    env: isolatedEnvironment(run), log: path.join(run, 'install.log')});
  assert.equal(executed.code, 0, executed.log);
  return {setup, installed, source, stage: path.join(buildDirectory, 'stage'), executed};
}

async function verifyInstalled(run, toolchain, {installed, source, stage = path.join(run, 'stage')}) {
  assert.ok(inside(fs.realpathSync(qaRoot), fs.realpathSync(run)), 'Only an isolated QA installation can boot');
  const cli = createRequire(path.join(toolchain, 'desktop', 'package.json'));
  const asar = cli('@electron/asar');
  const resources = path.join(installed, 'resources');
  const archive = path.join(resources, 'app.asar');
  const exeName = `${testIdentity.executableName}.exe`;
  const executable = path.join(installed, exeName);
  assert.ok(inside(fs.realpathSync(run), fs.realpathSync(installed)));
  const [executableSha256, archiveSha256, sourceExeHash, sourceAsarHash] = await Promise.all([
    digest(executable), digest(archive), digest(path.join(source, exeName)), digest(path.join(source, 'resources', 'app.asar')),
  ]);
  assert.equal(executableSha256, sourceExeHash);
  assert.equal(archiveSha256, sourceAsarHash);
  const verifiedFiles = expectedFiles.filter(entry => entry !== 'renderer/solio-byok.mjs' ||
    fs.existsSync(path.join(stage, entry)));
  for (const entry of verifiedFiles) {
    assert.deepEqual(asar.extractFile(archive, path.normalize(entry)), fs.readFileSync(path.join(stage, entry)), entry);
  }
  const manifest = JSON.parse(asar.extractFile(archive, 'package.json'));
  const runtime = JSON.parse(asar.extractFile(archive, 'runtime.json'));
  const metadata = readJson(path.join(resources, 'synk-install.json'));
  assert.equal(manifest.name, testIdentity.name);
  assert.equal(manifest.main, `src/${entryName}`);
  assert.equal(manifest.solioByokQa.schema, 1);
  assert.equal(runtime.clientId, 'platform');
  assert.equal(runtime.mode, 'development');
  assert.equal(metadata.appId, testIdentity.appId);
  assert.equal(metadata.solioByokQa.schema, 1);
  assert.deepEqual(metadata, readJson(path.join(stage, 'synk-install.json')));
  const [fixtureSha256, entrySha256] = await Promise.all([
    digest(path.join(stage, 'src', fixtureName)), digest(path.join(stage, 'src', entryName))]);
  return {executable, executableSha256, archiveSha256, fixtureSha256, entrySha256, verifiedFiles, manifest, metadata};
}

function isolatedEnvironment(run) {
  const env = {};
  // Pass only the Windows process essentials. Inherited credentials and proxy settings stay out.
  for (const [name, value] of Object.entries(process.env)) {
    if (/^(?:systemroot|windir|systemdrive|comspec|path|pathext|os|processor_architecture)$/i.test(name)) env[name] = value;
  }
  return {...env, TEMP: path.join(run, 'temp'), TMP: path.join(run, 'temp'),
    APPDATA: path.join(run, 'appdata'), LOCALAPPDATA: path.join(run, 'localappdata')};
}

async function boot(executable, run, profile, phase) {
  const reportPath = path.join(run, `${phase}.json`);
  const env = {...isolatedEnvironment(run), SOLIO_BYOK_QA_PHASE: phase,
    SOLIO_BYOK_QA_PROFILE: profile, SOLIO_BYOK_QA_REPORT: reportPath};
  const flags = [`--user-data-dir=${profile}`, '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--dns-prefetch-disable', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>'];
  let windowsProtectionWritten = false;
  function hasReachedInterruptedDispatch(pid) {
    try {
      const report = readJson(reportPath);
      const reached = report.ok === true && report.phase === 'prepare' && report.pid === pid &&
        report.checks?.awaitingTerminationInsidePaidAdapter === true && samePath(report.execPath, executable) &&
        samePath(report.profile, profile);
      if (reached) {
        // Record the state before terminating. A missing key must not postpone the interruption.
        try {
          const encrypted = readJson(path.join(profile, 'Session', 'Local State')).os_crypt?.encrypted_key;
          windowsProtectionWritten = typeof encrypted === 'string' && encrypted.length > 0;
        } catch {}
      }
      return reached;
    } catch {
      return false;
    }
  }
  const launched = await runProcess(executable, flags, {cwd: path.dirname(executable), env, timeout: 45_000,
    log: path.join(run, `${phase}.log`), interruptWhen: phase === 'prepare' ? hasReachedInterruptedDispatch : undefined});
  if (phase === 'prepare') {
    assert.equal(launched.interrupted, true, `Prepare did not reach forced interruption. ${reportPath}`);
    assert.equal(launched.signal, 'SIGKILL', `Prepare was not terminated by its runner. ${launched.log}`);
  } else assert.equal(launched.code, 0, `${phase} process exit. ${reportPath}`);
  const report = readJson(reportPath);
  assert.equal(report.ok, true, reportPath);
  assert.equal(report.phase, phase);
  assert.equal(report.pid, launched.pid);
  assert.ok(samePath(report.execPath, executable), 'QA phase came from a different executable');
  assert.ok(samePath(report.profile, profile), 'QA phase came from a different data profile');
  assert.equal(report.checks.packagedSecurePreload, true, reportPath);
  assert.equal(report.checks.osEncryption, true, reportPath);
  assert.equal(report.checks.noNetwork, true, reportPath);
  assert.equal(report.calls.external, 0, reportPath);
  assert.equal(phase === 'prepare' ? report.checks.awaitingTerminationInsidePaidAdapter : report.checks.settledExactlyOnce, true, reportPath);
  const pathChecks = Object.fromEntries(['actualDialogWithHiddenKey', 'questionSubmittedFromDialog',
    'keyRegisteredFromAccountRow', 'paidReplyFromAccountRow', 'explicitConservativeSettlement', 'explicitAcknowledgement']
    .filter(name => report.checks[name] === true).map(name => [name, true]));
  return {...launched, report: reportPath, checks: Object.keys(report.checks).length, externalCalls: report.calls.external,
    ...(windowsProtectionWritten ? {windowsProtectionWritten: true} : {}), ...pathChecks};
}

function verifyProfileDatabase(profile) {
  const {DatabaseSync} = require('node:sqlite');
  const file = path.join(profile, 'solio-byok.sqlite');
  const db = new DatabaseSync(file, {readOnly: true});
  let encryptedKeys, pending, paidMicros;
  try {
    encryptedKeys = db.prepare("SELECT COUNT(*) AS count FROM solio_byok_v1 WHERE bucket='ciphertext' AND typeof(value)='blob' AND length(value)>0").get().count;
    pending = db.prepare("SELECT COUNT(*) AS count FROM solio_byok_receipt WHERE phase='reserved'").get().count;
    paidMicros = db.prepare("SELECT SUM(spent) AS total FROM solio_byok_period WHERE length(period)=7").get().total;
  } finally {
    db.close();
  }
  assert.equal(encryptedKeys, 3);
  assert.equal(pending, 0);
  assert.equal(paidMicros, 130);
  const bytes = fs.readFileSync(file);
  assert.ok(!bytes.includes('SYNTHETIC_fixture_only') && !bytes.includes('AI' + 'za' + 'T'.repeat(35)));
  return {file, encryptedKeys, pending, paidMicros};
}

async function main(args) {
  assert.equal(process.platform, 'win32');
  assert.equal(process.arch, 'x64');
  assert.equal(path.parse(workspace).root.toUpperCase(), 'D:\\');
  if (args[0] === '--pack') return packagePreview(args[1], args[2], args[3]);
  assert.equal(args.length, 1, 'Use --toolchain=<local checkout with build dependencies>');
  assert.ok(args[0].startsWith('--toolchain='));
  const toolchain = fs.realpathSync(args[0].slice('--toolchain='.length));
  const electronVersion = readJson(path.join(desktop, 'package.json')).devDependencies.electron;
  const local = process.env.LOCALAPPDATA;
  assert.ok(local, 'Local build-cache directory is unavailable');
  const electronDist = cacheFile(path.join(local, 'electron', 'Cache'), `electron-v${electronVersion}-win32-x64.zip`);
  const compiler = cacheFile(path.join(local, 'electron-builder', 'Cache', 'nsis-3.0.4.1'), 'makensis.exe');
  const run = makeRun();
  for (const directory of ['profile', 'temp', 'appdata', 'localappdata']) fs.mkdirSync(path.join(run, directory));
  console.log(`Solio BYOK QA evidence: ${run}`);
  const {installation, verified} = await withBuildDirectory(run, async buildDirectory => {
    const stage = await runProcess(process.execPath, [__filename, '--pack', buildDirectory, toolchain, electronDist], {
      cwd: run, env: {...process.env, TEMP: path.join(run, 'temp'), TMP: path.join(run, 'temp'),
        NODE_PATH: path.join(toolchain, 'experiences', 'synk-account', 'node_modules')},
      timeout: 300_000, log: path.join(run, 'package-build.log'),
    });
    assert.equal(stage.code, 0, stage.log);
    const installation = await makeInstaller(run, buildDirectory, compiler);
    return {installation, verified: await verifyInstalled(run, toolchain, installation)};
  });
  return bootVerifiedRun(run, installation, verified);
}

async function verifyRun(run, toolchain, installation) {
  return bootVerifiedRun(run, installation, await verifyInstalled(run, toolchain, installation));
}

async function bootVerifiedRun(run, installation, verified) {
  assert.ok(['prepare', 'recover'].every(phase => !fs.existsSync(path.join(run, `${phase}.json`))),
    'A QA profile already used for booting cannot be reused');
  const electronVersion = readJson(path.join(desktop, 'package.json')).devDependencies.electron;
  const {executable, executableSha256, archiveSha256, fixtureSha256, entrySha256, verifiedFiles, manifest, metadata} = verified;
  const profile = path.join(run, 'profile');
  const prepare = await boot(executable, run, profile, 'prepare');
  const recover = await boot(executable, run, profile, 'recover');
  assert.notEqual(prepare.pid, recover.pid);
  assert.equal(prepare.windowsProtectionWritten, true, 'Encrypted Windows profile key was absent at forced interruption');
  if (verifiedFiles.includes('renderer/solio-byok.mjs')) {
    assert.equal(prepare.actualDialogWithHiddenKey, true);
    assert.equal(prepare.questionSubmittedFromDialog, true);
    assert.equal(prepare.keyRegisteredFromAccountRow, true);
    assert.equal(prepare.paidReplyFromAccountRow, true);
    assert.equal(recover.explicitConservativeSettlement, true);
    assert.equal(recover.explicitAcknowledgement, true);
  }
  const database = verifyProfileDatabase(profile);
  const summary = {ok: true, run, installer: installation.setup, installerSha256: await digest(installation.setup),
    installerExit: installation.executed.code, executable, executableSha256,
    appAsarSha256: archiveSha256, sourceSha256: metadata.sourceHash, fixtureSha256, entrySha256, version: manifest.version,
    electronVersion, profile, database, verifiedFiles, processes: {prepare, recover}};
  const output = path.join(run, 'summary.json');
  writeJson(output, summary);
  console.log(JSON.stringify({ok: true, evidence: output}));
}

module.exports = {verifyRun, withBuildDirectory};

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
