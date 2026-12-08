param([switch]$Verify)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
$originalFlags = $env:CARGO_ENCODED_RUSTFLAGS
try {
    $env:CARGO_ENCODED_RUSTFLAGS = @(
        '-C', 'target-feature=+crt-static',
        '-C', 'link-arg=/Brepro',
        '-C', 'link-arg=/PDBALTPATH:%_PDB%',
        ('--remap-path-prefix=' + $PSScriptRoot + '=synk-pc-audit')
    ) -join [char]31
    $rust = rustc -vV
    if ($LASTEXITCODE -ne 0 -or $rust -notcontains 'release: 1.99.1' -or $rust -notcontains 'host: x86_64-pc-windows-msvc') {
        throw 'Build with Rust 1.99.1 for x86_64-pc-windows-msvc.'
    }
    cargo build --release --locked --target x86_64-pc-windows-msvc --target-dir target
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the Windows PC audit native addon.' }
    $built = Join-Path $PSScriptRoot 'target/x86_64-pc-windows-msvc/release/synk_pc_audit.dll'
    $directory = Join-Path (Split-Path $PSScriptRoot) 'src/native'
    $packaged = Join-Path $directory 'pc-audit-win-x64.node'
    $pin = Join-Path $directory 'pc-audit-win-x64.sha256'
    if ($Verify) {
        if (!(Test-Path -LiteralPath $packaged) -or (Get-FileHash -LiteralPath $built).Hash -ne (Get-FileHash -LiteralPath $packaged).Hash) {
            throw 'Packaged native module differs from this build.'
        }
        if ((Get-Content -Raw -LiteralPath $pin).Trim() -cne (Get-FileHash -LiteralPath $built).Hash.ToLowerInvariant()) {
            throw 'Invalid native module hash.'
        }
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
    } else {
        New-Item -ItemType Directory -Force -Path $directory | Out-Null
        $newHash = (Get-FileHash -LiteralPath $built).Hash.ToLowerInvariant()
        if (!(Test-Path -LiteralPath $packaged) -or (Get-FileHash -LiteralPath $packaged).Hash -ine $newHash) {
            try { Copy-Item -LiteralPath $built -Destination $packaged -ErrorAction Stop }
            catch { throw ('Could not replace the development module. Close any development process using this copy and retry. ' + $_.Exception.Message) }
        }
        [System.IO.File]::WriteAllText($pin, $newHash + [char]10)
    }
    (Get-FileHash -LiteralPath $packaged).Hash
} finally {
    $env:CARGO_ENCODED_RUSTFLAGS = $originalFlags
    Pop-Location
}
