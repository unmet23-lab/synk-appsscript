# Run with Windows PowerShell 5.1 or PowerShell 7 while this user is signed in.
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$name = 'SYNK local card reconciliation'
$marker = '[synk-managed: local-card-reconciliation v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$reader = Join-Path $ops 'tools/돈장부.js'
$python = (Get-Command pythonw.exe -CommandType Application | Select-Object -First 1).Source
$console = Join-Path (Split-Path -Parent $python) 'python.exe'
# Pin the card reader to this pythonw installation even if the scheduler's PATH differs.
$bootstrap = "import os,runpy,sys; from pathlib import Path; os.environ['SYNK_PYTHON']=str(Path(sys.executable).with_name('python.exe')); del sys.argv[0]; runpy.run_path(sys.argv[0],run_name='__main__')"
$arguments = '-X utf8 -B -c "{0}" "{1}" "{2}" --카드대조 --저장' -f $bootstrap, $launcher, $reader
$legacyArguments = '-X utf8 -B "{0}" "{1}" --카드대조 --저장' -f $launcher, $reader
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
    $owner = $existing.Principal.UserId
    if ($owner -notlike 'S-1-*') {
        $owner = ([Security.Principal.NTAccount]$owner).Translate([Security.Principal.SecurityIdentifier]).Value
    }
    $actions = @($existing.Actions)
    if ($existing.Description -cne $marker -or $owner -ne $identity.User.Value -or
        $actions.Count -ne 1 -or $actions[0].Execute -ne $python -or
        $actions[0].Arguments -cnotin @($arguments, $legacyArguments) -or $actions[0].WorkingDirectory -ne $ops) {
        throw 'Another task already uses this name.'
    }
}
if (-not (Test-Path -LiteralPath $console -PathType Leaf)) { throw 'pythonw requires a companion python.exe.' }
$required = @('tools/숨김실행.py', 'tools/돈장부.js', 'tools/lib/돈장부카드보고.js', 'tools/lib/카드거래대조.js',
              'tools/lib/카드자료읽기.js', 'tools/lib/카드자료읽기.py', 'tools/lib/backup-primitives.cjs', 'docs/_ops/돈장부.json',
              'desktop/src/card-currency.cjs', 'desktop/src/card-reconcile.cjs')
foreach ($relative in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $ops $relative) -PathType Leaf)) {
        throw "Missing file in the operations copy: $relative"
    }
}
# Use the launcher's actual Node executable. Load the JS dependencies and exercise its
# Python reader with an empty local directory; this never needs card files or credentials.
$probe = @'
import os, pathlib, runpy, subprocess, sys, tempfile
from openpyxl import load_workbook
window, ops = sys.argv[1:]
subprocess.run([window, '-B', '-c', 'from openpyxl import load_workbook'], check=True)
node = runpy.run_path(str(pathlib.Path(ops, 'tools/숨김실행.py')))['NODE']
subprocess.run([node, '--check', 'tools/돈장부.js'], cwd=ops, check=True)
os.environ['SYNK_PYTHON'] = sys.executable
with tempfile.TemporaryDirectory() as empty:
    check = """require('./tools/lib/돈장부카드보고.js'); require('./docs/_ops/돈장부.json');
    const inputs = require('./tools/lib/카드자료읽기.js').readInputs(process.argv[1]);
    if (!Array.isArray(inputs.statements) || !Array.isArray(inputs.receipts)) process.exit(1);"""
    subprocess.run([node, '-e', check, empty], cwd=ops, check=True)
'@
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$runtimeReady = try {
    $probe | & $console -X utf8 -B - $python $ops *> $null
    $LASTEXITCODE -eq 0
} catch { $false }
if (-not $runtimeReady) { throw 'Card reconciliation runtime check failed. The task was not registered.' }
if (-not $Apply) {
    Write-Output "Preview: runtime checked. $name runs every 15 minutes from the operations copy."
    return
}
$action = New-ScheduledTaskAction -Execute $python -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
