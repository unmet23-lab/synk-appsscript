param([switch]$Verify)
$ErrorActionPreference = 'Stop'
$builder = Join-Path $PSScriptRoot "../tools/build-native.cjs"
$buildOptions = @()
if ($Verify) { $buildOptions += "--verify" }
node $builder @buildOptions
if ($LASTEXITCODE -ne 0) { throw "Native workspace build failed." }
if ($Verify) {
    $packaged = Join-Path $PSScriptRoot "../src/native/pc-audit-win-x64.node"
    $dumpbin = Get-Command dumpbin.exe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
    if (!$dumpbin) {
        $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
        $dumpbin = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -find 'VC/Tools/MSVC/*/bin/Hostx64/x64/dumpbin.exe' | Select-Object -Last 1
    }
    if (!$dumpbin) { throw 'MSVC dumpbin.exe is required to verify the actual PE imports.' }
    $imports = & $dumpbin /nologo /dependents $packaged
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the packaged PE imports.' }
    & (Join-Path $PSScriptRoot 'assert-system-imports.ps1') -Report $imports
    $probe = @'
const assert = require('node:assert/strict');
const path = require('node:path');
const addon = require(process.argv[2]);
assert.equal(typeof addon, 'function');
assert.equal(typeof addon.run, 'function');
assert.equal(typeof addon.runAsync, 'function');
const call = req => JSON.parse(addon.run(JSON.stringify(req)));
const callAsync = async req => JSON.parse(await addon.runAsync(JSON.stringify(req)));
const notepad = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'notepad.exe');
let probeCompleted = false;
process.on('exit', code => {
  if (code === 0 && !probeCompleted) {
console.error('Async probe exited before completion');
process.exit(1);
  }
});
(async () => {
  assert.equal(JSON.parse(addon('{invalid')).ok, false);
  assert.equal(call({ cmd: 'unknown_cmd' }).ok, false);
  assert.equal((await callAsync({ cmd: 'startup_run_keys', timeoutMs: 0 })).error, 'timeout');
  const light = await callAsync({ cmd: 'profile_light', timeoutMs: 20000 });
  assert.equal(light.ok, true, 'profile_light failed');
  assert.ok(Array.isArray(light.data.drives) && light.data.drives.length > 0);
  const slow = await callAsync({ cmd: 'profile_slow', timeoutMs: 20000 });
  assert.equal(slow.ok, true, 'profile_slow failed');
  assert.ok(Number.isInteger(slow.data.adapters));
  const ports = await callAsync({ cmd: 'security_ports', timeoutMs: 20000 });
  assert.equal(ports.ok, true, 'security_ports failed');
  assert.ok(Array.isArray(ports.data));
  const lock = await callAsync({ cmd: 'security_screen_lock', timeoutMs: 20000 });
  assert.equal(lock.ok, true, 'security_screen_lock failed');
  const sleep = await callAsync({ cmd: 'security_sleep', timeoutMs: 20000 });
  assert.equal(sleep.ok, true, 'security_sleep failed');
  const fw = await callAsync({ cmd: 'security_firewall', timeoutMs: 20000 });
  assert.ok(
(fw.ok === true && Array.isArray(fw.data) && fw.data.length === 3) ||
  (fw.ok === false && fw.error === 'policy-store-fallback'),
'security_firewall unexpected reply: ' + JSON.stringify(fw)
  );
  assert.equal((await callAsync({ cmd: 'uninstall_key', key: 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', timeoutMs: 15000 })).ok, false);
  const missing = await callAsync({ cmd: 'uninstall_key', key: 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\__SYNK_SMOKE_MISSING__', timeoutMs: 15000 });
  assert.equal(missing.ok, true);
  assert.deepEqual(missing.data, {});
  const auth = await callAsync({ cmd: 'verify_authenticode', paths: [notepad], timeoutMs: 20000 });
  assert.equal(auth.ok, true);
  assert.equal(auth.data[0].signature, 'signed');
  assert.equal(auth.data[0].sha256.length, 64);
  const startup = await callAsync({ cmd: 'startup_run_keys', timeoutMs: 20000 });
  assert.equal(startup.ok, true);
  assert.ok(Array.isArray(startup.data['run-user'].items));
  assert.ok(Array.isArray(startup.data['run-machine'].items));
  probeCompleted = true;
})().catch(err => { console.error(err); process.exit(1); });
'@
    $probe | node - $packaged
    if ($LASTEXITCODE -ne 0) { throw 'The native module failed the Node-API load or smoke probe.' }
}
