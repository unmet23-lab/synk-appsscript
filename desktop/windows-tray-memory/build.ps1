param([switch]$Verify)
$ErrorActionPreference = 'Stop'
$builder = Join-Path $PSScriptRoot "../tools/build-native.cjs"
$buildOptions = @()
if ($Verify) { $buildOptions += "--verify" }
node $builder @buildOptions
if ($LASTEXITCODE -ne 0) { throw "Native workspace build failed." }
if ($Verify) {
    $packaged = Join-Path $PSScriptRoot "../src/native/tray-memory-win-x64.node"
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
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const run = require(process.argv[2]);
const windowsPowerShell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
const command = [
"Add-Type -Namespace SynkTrayBuild -Name ProcessClock -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"kernel32.dll\", SetLastError=true)] public static extern bool GetProcessTimes(System.IntPtr process, out long created, out long exited, out long kernel, out long user);'",
'$p=Get-Process -Id ' + process.pid + ' -ErrorAction Stop',
'$created=0L; $exited=0L; $kernel=0L; $user=0L',
"if(![SynkTrayBuild.ProcessClock]::GetProcessTimes($p.Handle,[ref]$created,[ref]$exited,[ref]$kernel,[ref]$user)){throw 'Could not read the birth FILETIME'}",
'$created'
].join(';');
const ticks = BigInt(execFileSync(windowsPowerShell, ['-NoProfile', '-NonInteractive', '-Command', command], {
encoding: 'utf8', windowsHide: true, timeout: 30000
}).trim());
const born = (ticks - 116444736000000000n) / 10000n;
assert.ok(born > 0n && born <= BigInt(Date.now()));
assert.equal(typeof run, 'function');
assert.equal(run('cancel'), 0);
assert.equal(run('next'), 2);
assert.equal(run(process.pid + ':' + born), 3, 'A non-Platform host with a valid PID and creation time must be refused');
'@
    $probe | node - $packaged
    if ($LASTEXITCODE -ne 0) { throw 'The native module failed the Node-API load or host guard probe.' }
}
