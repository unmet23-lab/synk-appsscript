'use strict';

// This harness builds a tiny, uniquely identified installer. It never installs,
// uninstalls or rewrites the real SYNK Platform registration or application.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { createRequire } = require('node:module');

const repo = path.resolve(__dirname, '../../..');
const installerRoot = path.resolve(__dirname, '..');
const get = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
const builderRoot = path.resolve(get('builder') || path.join(repo, '.tmp/platform-performance-20261012/policy/.github/desktop-preview'));
const dependencies = createRequire(path.join(builderRoot, 'package.json'));
const assert = (value, message) => { if (!value) throw new Error(message); };
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const json = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

function execute(file, args, options = {}, outputFile) {
  const result = cp.spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 8e6, ...options });
  if (outputFile) fs.writeFileSync(outputFile, [result.stdout, result.stderr].filter(Boolean).join('\n'));
  assert(!result.error && result.status === 0, 'Command failed: ' + path.basename(file) +
    (outputFile ? '\nFixture output: ' + outputFile : '') + '\n' + (result.error || result.stderr || result.stdout));
  return result.stdout;
}

function fillToSize(file, bytes, block) {
  const fd = fs.openSync(file, 'a');
  try {
    let remaining = bytes - fs.fstatSync(fd).size;
    assert(remaining >= 0, 'Fixture file already exceeds the comparison size.');
    while (remaining > 0) remaining -= fs.writeSync(fd, block, 0, Math.min(remaining, block.length));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}

async function prepare() {
  assert(process.platform === 'win32', 'Native Windows is required for the installer integration test.');
  const token = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const guid = crypto.randomUUID();
  const name = 'SYNKSignalFixture' + token;
  const directory = path.join(path.resolve(get('work-root') || repo), '.tmp', 'signal-installer-test-' + token);
  assert(!fs.existsSync(directory), 'Refusing to reuse an existing test directory.');
  fs.mkdirSync(directory, { recursive: true });
  const payload = path.join(directory, 'payload');
  const project = path.join(directory, 'project');
  const output = path.join(directory, 'backend');
  fs.mkdirSync(path.join(payload, 'resources'), { recursive: true });
  fs.mkdirSync(project);
  json(path.join(project, 'package.json'), { name: name.toLowerCase(), version: '0.0.1', private: true, author: 'SYNK', description: 'Isolated signal installer acceptance fixture', main: 'index.js' });
  fs.writeFileSync(path.join(project, 'index.js'), '// Fixture; no Electron runtime is executed.\n');
  const fixtureSource = path.join(directory, 'Fixture.cs');
  fs.writeFileSync(fixtureSource, `using System; using System.IO; using System.Threading;
class Fixture { [STAThread] static int Main(string[] args) {
  if (args.Length == 2 && args[0] == "--hold") {
    Directory.CreateDirectory(args[1]); File.WriteAllText(Path.Combine(args[1], "ready"), "fixture ready");
    while (!File.Exists(Path.Combine(args[1], "stop"))) Thread.Sleep(40);
    return 0;
  }
  File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "fixture-launched"), String.Join(" ", args));
  return 0;
}}
`);
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execute(csc, ['/nologo', '/target:winexe', '/platform:x64', '/out:' + path.join(payload, name + '.exe'), fixtureSource]);
  // The pinned Platform archive is about 24 MiB. Back up, hash and restore real
  // written bytes, with a repeated block to keep the disposable NSIS package small.
  fillToSize(path.join(payload, 'resources/app.asar'), 24 * 1024 * 1024, crypto.randomBytes(64 * 1024));
  const metadata = { clientId: 'platform', mode: 'development', appId: 'im.synk.signal.fixture.' + token, version: '0.0.1', arch: 'x64', platform: 'win32', sourceHash: 'fixture-' + token };
  json(path.join(payload, 'resources/synk-install.json'), metadata);
  fs.writeFileSync(path.join(payload, 'LICENSE.fixture.txt'), 'Disposable test payload; no account or application data.\n');
  const safetyInclude = path.resolve(get('safety-include') || path.join(installerRoot, 'signal-safety.nsh'));
  assert(fs.existsSync(safetyInclude), 'Production NSIS safety include missing: ' + safetyInclude);
  const fixtureInclude = path.join(directory, 'fixture-shortcut.nsh');
  // Remove only this fixture's link, after the native backend has actually
  // started. The parent can no longer observe this deletion when choosing flags.
  fs.writeFileSync(fixtureInclude, [
    '!include "' + safetyInclude + '"', '!macro customInit', '  Push $R0',
    '  ReadEnvStr $R0 SYNK_FIXTURE_REMOVE_DESKTOP', '  ${If} $R0 == "' + token + '"',
    '    Delete "$DESKTOP\\' + name + '.lnk"', '  ${EndIf}', '  Pop $R0', '!macroend', ''
  ].join('\n'));
  const { build, Platform, Arch } = dependencies('electron-builder');
  const config = {
    appId: metadata.appId, productName: name, executableName: name,
    electronVersion: '44.10.0', npmRebuild: false, forceCodeSigning: false,
    directories: { app: project, output }, artifactName: 'signal-fixture-backend.exe',
    win: { target: [{ target: 'nsis', arch: ['x64'] }], signExecutable: false },
    nsis: { guid, include: fixtureInclude, oneClick: false, perMachine: false, allowElevation: false,
      allowToChangeInstallationDirectory: false, runAfterFinish: false,
      deleteAppDataOnUninstall: false, createDesktopShortcut: 'always', createStartMenuShortcut: true,
      shortcutName: name },
    publish: null
  };
  const artifacts = await build({ projectDir: project, prepackaged: payload, targets: Platform.WINDOWS.createTarget('nsis', Arch.x64), config, publish: 'never' });
  const backend = artifacts.find(file => file.endsWith('.exe'));
  assert(backend && fs.existsSync(backend), 'Fixture backend was not generated.');
  const files = [name + '.exe', 'resources/app.asar', 'resources/synk-install.json', 'LICENSE.fixture.txt'].map(relativePath => ({ path: relativePath, sha256: sha(path.join(payload, relativePath)), bytes: fs.statSync(path.join(payload, relativePath)).size }));
  const manifest = { fixture: true, token, guid, name, appId: metadata.appId, version: metadata.version, directory,
    payload, backend, backendSHA256: sha(backend), backendBytes: fs.statSync(backend).size,
    installDirectory: path.join(directory, 'installed'), executableName: name + '.exe',
    registryKey: 'Software\\' + guid, uninstallRegistryKey: 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + guid,
    shortcutName: name, csc, minFreeBytes: 16 * 1024 * 1024, files };
  json(path.join(directory, 'fixture.json'), manifest);
  json(path.join(directory, 'build-config.json'), config);
  const timeoutSource=path.join(directory,'TimeoutBackend.cs'),timeoutBackend=path.join(directory,'timeout-backend.exe');
  fs.writeFileSync(timeoutSource,`using System;using System.IO;using System.Diagnostics;using System.Threading;using Microsoft.Win32;
class TimeoutBackend { static void Main(string[] args) {
  string root=${JSON.stringify(manifest.installDirectory)},pulse=Environment.GetEnvironmentVariable("SYNK_TIMEOUT_PULSE")??${JSON.stringify(path.join(directory,'timeout-pulse.txt'))};
  Directory.CreateDirectory(Path.Combine(root,"resources"));
  if(args.Length==1&&args[0]=="--child") {
    while(true) { File.WriteAllText(Path.Combine(root,"resources","app.asar"),"unfinished child write");File.AppendAllText(pulse,".");Thread.Sleep(40); }
  }
  File.WriteAllText(Path.Combine(root,"resources","app.asar"),"unfinished parent write");
  File.WriteAllText(Path.Combine(root,"update-only.txt"),"partial installation");
  using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))using(var key=hive.CreateSubKey(${JSON.stringify(manifest.uninstallRegistryKey)}))key.SetValue("DisplayVersion","9.9.9");
  File.WriteAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),${JSON.stringify(name+'.lnk')}),"partial shortcut");
  Process.Start(new ProcessStartInfo(System.Reflection.Assembly.GetExecutingAssembly().Location,"--child"){UseShellExecute=false,CreateNoWindow=true});
  // Parent exits before the descendant. Completion must mean the whole job ended.
} }
`);
  execute(csc,['/nologo','/target:winexe','/platform:x64','/out:'+timeoutBackend,timeoutSource]);
  manifest.timeoutBackend=timeoutBackend;
  const upgradePayload=path.join(directory,'upgrade-payload'),upgradeProject=path.join(directory,'upgrade-project');
  fs.cpSync(payload,upgradePayload,{recursive:true});fs.mkdirSync(upgradeProject);
  json(path.join(upgradeProject,'package.json'),{name:name.toLowerCase(),version:'0.0.2',private:true,author:'SYNK',description:'Isolated automatic update fixture',main:'index.js'});
  fs.writeFileSync(path.join(upgradeProject,'index.js'),'// No Electron runtime is executed.\n');
  json(path.join(upgradePayload,'resources/synk-install.json'),{...metadata,version:'0.0.2'});
  fs.writeFileSync(path.join(upgradePayload,'resources/app.asar'),'updated synthetic fixture archive\n');
  fs.writeFileSync(path.join(upgradePayload,'update-only.txt'),'must disappear after failed update rollback\n');
  const upgradeConfig={...config,directories:{app:upgradeProject,output:path.join(directory,'upgrade-backend')}};
  const upgradeArtifacts=await build({projectDir:upgradeProject,prepackaged:upgradePayload,targets:Platform.WINDOWS.createTarget('nsis',Arch.x64),config:upgradeConfig,publish:'never'});
  const upgradeBackend=upgradeArtifacts.find(file=>file.endsWith('.exe'));
  const upgradeFiles=[...files.map(file=>file.path),'update-only.txt'].map(relativePath=>({path:relativePath,sha256:sha(path.join(upgradePayload,relativePath)),bytes:fs.statSync(path.join(upgradePayload,relativePath)).size}));
  const upgrade={...manifest,version:'0.0.2',product:'platform',shortName:'SYNK 테스트',backend:upgradeBackend,backendSHA256:sha(upgradeBackend),backendBytes:fs.statSync(upgradeBackend).size,files:upgradeFiles};
  const upgradeSpec=path.join(directory,'upgrade.json'),failedSpec=path.join(directory,'upgrade-bad.json');json(upgradeSpec,upgrade);json(failedSpec,{...upgrade,files:upgradeFiles.map(file=>file.path==='resources/app.asar'?{...file,sha256:'0'.repeat(64)}:file)});
  manifest.upgradeSpec = upgradeSpec;
  buildFixtureWrappers(manifest);
  json(path.join(directory, 'fixture.json'), manifest);
  return manifest;
}

function buildFixtureWrappers(manifest) {
  const { directory, csc, upgradeSpec } = manifest;
  assert(path.basename(directory) === 'signal-installer-test-' + manifest.token &&
    path.basename(path.dirname(directory)) === '.tmp', 'Unexpected fixture wrapper output directory.');
  const upgradeBackend = JSON.parse(fs.readFileSync(upgradeSpec, 'utf8')).backend;
  const failedSpec = path.join(directory, 'upgrade-bad.json');
  const framework=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
  function wrapper(specFile, outputFile, sourceRoot = installerRoot, omittedFont) {
    const signal = require(path.join(sourceRoot, 'build-signal.cjs'));
    if (omittedFont) assert(signal.FONTS.includes(omittedFont), 'Missing-font fixture must omit a production font.');
    const fonts = signal.FONTS.filter(file => file !== omittedFont).map(file => '/resource:' + path.join(sourceRoot, 'fonts', file) + ',font.' + file);
    execute(csc, ['/nologo', '/target:winexe', '/platform:x64', '/out:' + outputFile,
      '/win32manifest:' + path.join(sourceRoot, 'app.manifest'), '/r:System.Core.dll', '/r:System.Runtime.Serialization.dll', '/r:System.Xaml.dll',
      ...['PresentationFramework.dll', 'PresentationCore.dll', 'WindowsBase.dll'].map(file => '/r:' + path.join(framework, 'WPF', file)),
      '/resource:' + specFile + ',install.json', '/resource:' + upgradeBackend + ',backend.exe',
      '/resource:' + path.join(sourceRoot, 'art/poster-platform.png') + ',art.poster-platform.png',
      '/resource:' + path.join(sourceRoot, signal.SHADER) + ',shader.orb.ps', ...fonts,
      ...signal.SOURCES.map(file => path.join(sourceRoot, file))]);
  }
  manifest.autoSuccess=path.join(directory,'SYNKAutoUpdateSuccess.exe');manifest.autoFailure=path.join(directory,'SYNKAutoUpdateFailure.exe');
  wrapper(upgradeSpec,manifest.autoSuccess);wrapper(failedSpec,manifest.autoFailure);
  manifest.autoMissingFont = path.join(directory, 'SYNKAutoUpdateMissingFont.exe');
  wrapper(upgradeSpec, manifest.autoMissingFont, installerRoot, 'SYNKText-Light.ttf');
  // Exercise a release-sized self-hash even when no historical sources are available.
  const wrapperBytes = 384 * 1024 * 1024;
  const block = crypto.randomBytes(1024 * 1024);
  manifest.readyAfter = path.join(directory, 'readyAfter.exe');
  fs.copyFileSync(manifest.autoFailure, manifest.readyAfter);
  fillToSize(manifest.readyAfter, wrapperBytes, block);
  if (get('compare-ready')) {
    manifest.readyBefore = path.join(directory, 'readyBefore.exe');
    wrapper(failedSpec, manifest.readyBefore, path.resolve(get('compare-ready')));
    fillToSize(manifest.readyBefore, wrapperBytes, block);
  }
}

// Parent wall time includes process launch and pipe delivery. Phase durations use
// the installer's clock and may overlap. Historical wrappers can omit phase data.
function readyStatistics(samples) {
  const wall = samples.map(sample => sample.wallMs);
  function distribution(values) {
    return { meanMs: values.reduce((sum, value) => sum + value, 0) / values.length, maxMs: Math.max(...values) };
  }
  const phases = {};
  for (const stage of ['manifest', 'mutex', 'fonts', 'window', 'uiConstruct', 'show', 'installerHash', 'validation', 'installedHash']) {
    const durations = samples.map(sample => sample.traceEvents.find(e => e.stage === stage && e.state === 'end')?.elapsedMs);
    if (durations.every(Number.isInteger)) phases[stage] = distribution(durations);
  }
  return { runs: wall.length, wall: distribution(wall), phases };
}

async function main() {
  // A successful read after a rename cannot distinguish an OS-cached write from
  // a disk flush. Guard the ordering in the common writer as well as testing its
  // failure/rename behavior with real files in Tests.cs.
  const engineSource = path.join(installerRoot, 'InstallerEngine.cs');
  const source = fs.readFileSync(engineSource, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const stateWriter = source.split('internal static void WriteStateFile(')[1]?.split('internal static void WriteStateText(')[0] || '';
  const flush = stateWriter.indexOf('WriteAndFlush(stream, write)');
  assert(flush >= 0 && /write\(stream\);\s*stream\.Flush\(true\);/.test(stateWriter) &&
    flush < stateWriter.indexOf('MoveFileEx(temporary, destination, MoveFileWriteThrough)') && flush < stateWriter.indexOf('ReplaceWith(temporary, destination)'),
    'State content must be flushed to disk before either atomic publication mode.');
  const transaction = fs.readFileSync(path.join(installerRoot, 'InstallTransaction.cs'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const begin = transaction.split('internal void BeginTransaction(')[1].split('void EndTransaction(')[0];
  const confirmed = begin.indexOf('ConfirmRecoveryBarrier(backup,Path.GetDirectoryName(PendingPath),true)');
  assert(begin.indexOf('CreatePending(backup.Directory)') >= 0 && begin.indexOf('CreatePending(backup.Directory)') < confirmed &&
    confirmed < begin.indexOf('activeTransaction=backup.Directory') && [
      'FlushDirectory(backup.Directory, FileAddFile)', 'FlushDirectory(Path.GetDirectoryName(backup.Directory), FileAddSubdirectory)',
      'FlushDirectory(pendingDirectory, FileAddFile)', 'FlushDirectory(installerDirectory, FileAddSubdirectory, FileAddFile)',
      'FlushDirectory(Path.GetDirectoryName(installerDirectory), FileAddSubdirectory, FileAddFile)'
    ].every(sync => transaction.includes(sync)), 'A transaction must confirm its journal and Pending directory entries before app mutation.');
  let fixture = get('fixture') ? JSON.parse(fs.readFileSync(path.resolve(get('fixture')), 'utf8')) : await prepare();
  assert(fixture.fixture === true && /^SYNKSignalFixture[0-9a-f]{12}$/.test(fixture.name), 'Not an isolated fixture manifest.');
  assert(fixture.appId.startsWith('im.synk.signal.fixture.') && fixture.guid !== 'im.synk.platform.preview', 'Refusing a production application identity.');
  if (get('fixture')) {
    const configFile = path.join(fixture.directory, 'build-config.json');
    const config = fs.existsSync(configFile) && JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (fixture.upgradeSpec && config?.nsis?.createDesktopShortcut === 'always' &&
      path.basename(config.nsis.include) === 'fixture-shortcut.nsh') {
      buildFixtureWrappers(fixture);
      json(path.join(fixture.directory, 'fixture.json'), fixture);
    } else {
      console.log('Preparing a new fixture with the current NSIS shortcut policy.');
      fixture = await prepare();
    }
  }
  const fixtureFile = path.join(fixture.directory, 'fixture.json');
  if (process.argv.includes('--prepare-only')) { console.log(JSON.stringify({ prepared: true, fixtureFile })); return; }
  const testExe = path.join(fixture.directory, 'SignalInstallerTests.exe');
  execute(fixture.csc, ['/nologo', '/target:exe', '/platform:x64', '/out:' + testExe,
    '/r:System.Web.Extensions.dll', '/r:System.Core.dll', '/r:System.Runtime.Serialization.dll', engineSource, path.join(installerRoot, 'AutoUpdateEngine.cs'), path.join(installerRoot, 'BackendProcess.cs'), path.join(installerRoot, 'InstallTransaction.cs'), path.join(installerRoot, 'Handoff.cs'), path.join(__dirname, 'Tests.cs')]);
  // 자동 업데이트를 끝까지 도는 회차가 늘어(11-17 실패 주입 둘), CPU가 바쁜 PC에서 3분을 넘겼다. 검사마다 걸린 시간은 test-progress.txt에 남는다.
  // 12-04 CPU를 일부러 100%로 채운 회차에서는 되돌리기 실기 검사 하나가 112초, 시험 전체가 7분 가까이 걸려 15분으로 늘렸다
  // A historical comparison runs fifteen additional native rollback cycles.
  const stdout = execute(testExe, [fixtureFile], { timeout: fixture.readyBefore ? 1800000 : 900000 },
    path.join(fixture.directory, 'test-output.txt'));
  if (fixture.readyAfter) {
    const report = JSON.parse(fs.readFileSync(path.join(fixture.directory, 'test-results.json'), 'utf8'));
    const samples = report.readySamples;
    const expected = fixture.readyBefore
      ? ['system', 'software'].flatMap(renderer => ['Before', 'After', 'After', 'Before', 'After', 'Before', 'Before', 'After']
        .map(build => [renderer, 'ready' + build]))
      : [['software', 'readyAfter']];
    const measured = samples.filter(sample => sample.loadRun > 0);
    assert(measured.length === expected.length && measured.every((sample, index) => sample.loadRun === index + 1 &&
      sample.renderer === expected[index][0] && sample.variant === expected[index][1]), 'Missing or reordered READY comparison samples.');
    for (const sample of samples) {
      assert(Number.isInteger(sample.processStartReturnedMs) && sample.processStartReturnedMs >= 0 && Array.isArray(sample.traceEvents),
        'READY diagnostics must keep the parent launch interval and the original stderr events.');
      if (sample.variant === 'readyBefore') continue; // Historical binaries can lack newer trace events.
      assert(sample.deadlineMet && sample.wallMs <= 30000 && sample.outcome === 'completed' &&
        sample.traceEvents.some(e => e.stage === 'installedHash' && e.state === 'end' && Number.isInteger(e.elapsedMs) && e.elapsedMs >= 0),
        'The candidate must finish verified READY and the update or rollback, with timed hash diagnostics.');
    }
    if (fixture.readyBefore) {
      const comparison = {};
      for (const renderer of ['all', 'system', 'software']) {
        comparison[renderer] = {};
        for (const variant of ['readyBefore', 'readyAfter']) {
          const runs = measured.filter(s => s.variant === variant && (renderer === 'all' || s.renderer === renderer));
          // A baseline timeout has no READY latency. Keep it visible and exclude it from time statistics.
          const acknowledged = runs.filter(s => s.deadlineMet && Number.isInteger(s.wallMs));
          comparison[renderer][variant] = { missed: runs.length - acknowledged.length,
            ...(acknowledged.length ? readyStatistics(acknowledged) : {}) };
        }
      }
      report.readyComparison = comparison;
      json(path.join(fixture.directory, 'test-results.json'), report);
    }
  }
  console.log(stdout.trim());
  console.log(JSON.stringify({ fixtureFile, report: path.join(fixture.directory, 'test-results.json') }));
}

if (require.main === module) main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
module.exports = { prepare };
