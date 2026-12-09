# Run with Windows PowerShell 5.1 or PowerShell 7 while this user is signed in.
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')
$name = 'SYNK local card reconciliation'
$marker = '[synk-managed: local-card-reconciliation v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$reader = Join-Path $ops 'tools/돈장부.js'
$python = ''
$pythonFirst = ''
foreach ($c in @(Get-Command pythonw.exe -CommandType Application -All -ErrorAction SilentlyContinue)) {
    if ($c -and $c.Source -and (Test-SynkHiddenRunRegularFile -Path $c.Source)) {
        if (-not $pythonFirst) { $pythonFirst = $c.Source }
        $sibling = Join-Path (Split-Path -Parent $c.Source) 'python.exe'
        if (Test-SynkHiddenRunRegularFile -Path $sibling) { $python = $c.Source; break }
    }
}
if (-not $python) {
    $fallbackPyw = Get-SynkDefaultPythonwPath
    if (Test-SynkHiddenRunRegularFile -Path $fallbackPyw) {
        $sibling = Join-Path (Split-Path -Parent $fallbackPyw) 'python.exe'
        if (Test-SynkHiddenRunRegularFile -Path $sibling) { $python = $fallbackPyw }
        elseif (-not $pythonFirst) { $pythonFirst = $fallbackPyw }
    }
}
if (-not $python) { $python = $pythonFirst }
$console = Get-SynkDefaultPythonPath -PreferredPythonw $python
if (-not $console -or -not (Test-SynkHiddenRunRegularFile -Path $console)) { throw 'pythonw requires a companion python.exe.' }

$defaultWinNode = 'C:\Program Files\nodejs\node.exe'
$hasDefaultWinNode = Test-Path -LiteralPath $defaultWinNode -PathType Leaf
$pathNodeCmd = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$node = if ($hasDefaultWinNode) { $defaultWinNode } elseif ($pathNodeCmd) { $pathNodeCmd.Source } else { '' }
$nodePathForRust = if (-not $hasDefaultWinNode -and $node) { $node } else { '' }

$resolveParams = @{
    RepoRoot    = $ops
    ScriptPath  = $reader
    ScriptArgs  = '--카드대조 --저장'
    PythonwPath = [string]$python
    EnvVars     = @("SYNK_PYTHON=$console")
}
if ($nodePathForRust) { $resolveParams.NodePath = $nodePathForRust }
$resolved = Resolve-SynkHiddenRunAction @resolveParams
$expectedRustExe = Get-SynkHiddenRunDefaultExe
# Pin the card reader to this pythonw installation in legacy python mode even if the scheduler's PATH differs.
$bootstrap = "import os,runpy,sys; from pathlib import Path; os.environ['SYNK_PYTHON']=str(Path(sys.executable).with_name('python.exe')); del sys.argv[0]; runpy.run_path(sys.argv[0],run_name='__main__')"
$bootstrapArguments = '-X utf8 -B -c "{0}" "{1}" "{2}" --카드대조 --저장' -f $bootstrap, $launcher, $reader
$legacyArguments = '-X utf8 -B "{0}" "{1}" --카드대조 --저장' -f $launcher, $reader

function Test-SynkHiddenRunEnvSupport {
    param([string]$ExePath, [string]$NodeExe)
    if (-not (Test-SynkHiddenRunRegularFile -Path $ExePath)) { return $false }
    if (-not $NodeExe -or -not (Test-Path -LiteralPath $NodeExe -PathType Leaf)) { return $false }
    $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ('synk-env-probe-' + [Guid]::NewGuid().ToString('N'))
    try {
        [void](New-Item -ItemType Directory -Path $tmpDir -Force)
        $probeJs = Join-Path $tmpDir 'probe.js'
        $markerFile = Join-Path $tmpDir 'ok.txt'
        $jsCode = "const fs=require('node:fs');if(process.env.SYNK_PYTHON_PROBE==='ok'){fs.writeFileSync(process.argv[2],'ok');process.exit(0);}process.exit(9);"
        [System.IO.File]::WriteAllText($probeJs, $jsCode, [System.Text.UTF8Encoding]::new($false))
        $argStr = '--뿌리 "{0}" --노드 "{1}" --환경 "SYNK_PYTHON_PROBE=ok" --한도 15 "{2}" "{3}"' -f $tmpDir, $NodeExe, $probeJs, $markerFile
        $proc = Start-Process -FilePath $ExePath -ArgumentList $argStr -PassThru -Wait -WindowStyle Hidden -ErrorAction Stop
        if ($proc.ExitCode -ne 0) { return $false }
        if (-not (Test-Path -LiteralPath $markerFile -PathType Leaf)) { return $false }
        return ([System.IO.File]::ReadAllText($markerFile).Trim() -ceq 'ok')
    } catch {
        return $false
    } finally {
        Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$activeMode = $resolved.Mode
if ($activeMode -eq 'rust') {
    if (-not $node -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Card reconciliation requires node.exe.' }
    if (Test-SynkHiddenRunEnvSupport -ExePath $resolved.Execute -NodeExe $node) {
        $execute = $resolved.Execute
        $arguments = $resolved.Arguments
    } elseif ($python -and (Test-SynkHiddenRunRegularFile -Path $python)) {
        # 구판 synk-hidden-run.exe(--환경 미지원)이면 Python 부트스트랩 모드로 안전 폴백(GA2).
        $activeMode = 'python'
        $execute = $python
        $arguments = $bootstrapArguments
    } else {
        throw 'Installed synk-hidden-run.exe does not support --환경 and no valid pythonw.exe fallback is available.'
    }
} else {
    if (-not $python -or -not (Test-SynkHiddenRunRegularFile -Path $python)) { throw 'pythonw.exe not found.' }
    $execute = $python
    $arguments = $bootstrapArguments
}

function Test-CardTokenSequence {
    param(
        [string[]]$Actual,
        [string[]]$Expected,
        [int[]]$PathIndices = @()
    )
    if ($Actual.Count -ne $Expected.Count) { return $false }
    for ($i = 0; $i -lt $Expected.Count; $i++) {
        if ($PathIndices -contains $i) {
            if (-not (Test-SynkSameFullPath $Actual[$i] $Expected[$i])) { return $false }
        } else {
            if ($Actual[$i] -cne $Expected[$i]) { return $false }
        }
    }
    return $true
}

function Test-CardRustArgsOwned {
    param([string]$ActualArgs, [string]$ReaderPath)
    $act = Split-SynkTaskArguments $ActualArgs
    $i = 0
    while ($i -lt $act.Count -and $act[$i].StartsWith('-')) {
        if ($act[$i] -ceq '--노드') {
            if ($i + 1 -ge $act.Count -or -not $act[$i + 1] -or ($act[$i + 1] -notmatch '(?i)(?:^|[\\/])node\.exe$' -and $act[$i + 1] -ine 'node')) { return $false }
            $i += 2; continue
        }
        if ($act[$i] -ceq '--환경') {
            if ($i + 1 -ge $act.Count -or $act[$i + 1] -cnotmatch '^SYNK_PYTHON=.+$') { return $false }
            $i += 2; continue
        }
        if ($act[$i] -ceq '--한도') {
            if ($i + 1 -ge $act.Count -or $act[$i + 1] -notmatch '^\d+$') { return $false }
            $i += 2; continue
        }
        return $false
    }
    if ($act.Count -ne ($i + 3)) { return $false }
    return (Test-SynkSameFullPath $act[$i] $ReaderPath) -and ($act[$i + 1] -ceq '--카드대조') -and ($act[$i + 2] -ceq '--저장')
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
    $owner = $existing.Principal.UserId
    if ($owner -notlike 'S-1-*') {
        $owner = ([Security.Principal.NTAccount]$owner).Translate([Security.Principal.SecurityIdentifier]).Value
    }
    $actions = @($existing.Actions)
    $legacyPyExe = if ($python) { $python } else { Get-SynkDefaultPythonwPath }
    $actTokens = if ($actions.Count -eq 1) { Split-SynkTaskArguments ([string]$actions[0].Arguments) } else { @() }
    $ownedRust = ($actions.Count -eq 1 -and $expectedRustExe -and
        (Test-SynkSameFullPath ([string]$actions[0].Execute) $expectedRustExe) -and
        (Test-CardRustArgsOwned -ActualArgs ([string]$actions[0].Arguments) -ReaderPath $reader))
    $ownedLegacy = ($actions.Count -eq 1 -and $legacyPyExe -and
        (Test-SynkSameFullPath ([string]$actions[0].Execute) $legacyPyExe) -and (
            (Test-CardTokenSequence -Actual $actTokens -Expected (Split-SynkTaskArguments $bootstrapArguments) -PathIndices @(5, 6)) -or
            (Test-CardTokenSequence -Actual $actTokens -Expected (Split-SynkTaskArguments $legacyArguments) -PathIndices @(3, 4))
        ))
    if ($existing.Description -cne $marker -or $owner -ne $identity.User.Value -or
        -not ($ownedRust -or $ownedLegacy) -or -not (Test-SynkSameFullPath ([string]$actions[0].WorkingDirectory) $ops)) {
        throw 'Another task already uses this name.'
    }
}
if ($activeMode -eq 'python') {
    $pythonCompanion = Join-Path (Split-Path -Parent $python) 'python.exe'
    if (-not (Test-SynkHiddenRunRegularFile -Path $pythonCompanion)) {
        throw "pythonw fallback requires a companion python.exe in the same directory: $pythonCompanion"
    }
    $console = $pythonCompanion
}
if (-not (Test-SynkHiddenRunRegularFile -Path $execute)) { throw "Missing launcher: $execute" }
if (-not $node -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Card reconciliation requires node.exe.' }
$required = @('tools/돈장부.js', 'tools/lib/돈장부카드보고.js', 'tools/lib/카드거래대조.js',
              'tools/lib/카드자료읽기.js', 'tools/lib/카드자료읽기.py', 'tools/lib/backup-primitives.cjs', 'docs/_ops/돈장부.json',
              'desktop/src/card-currency.cjs', 'desktop/src/card-reconcile.cjs')
if ($activeMode -eq 'python') { $required = @('tools/숨김실행.py') + $required }
foreach ($relative in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $ops $relative) -PathType Leaf)) {
        throw "Missing file in the operations copy: $relative"
    }
}
# Use the launcher's actual Node executable and verify SYNK_PYTHON pinning under a clean PATH
# (without Python on PATH) against a minimal generated Shinhan XLSX workbook.
$probe = @'
import os, pathlib, runpy, subprocess, sys, tempfile
from openpyxl import Workbook, load_workbook
mode, window, node, ops = sys.argv[1:]
if mode == 'python':
    subprocess.run([window, '-B', '-c', 'from openpyxl import load_workbook'], check=True)
    node = str(runpy.run_path(str(pathlib.Path(ops, 'tools/숨김실행.py')))['NODE'])
subprocess.run([node, '--check', 'tools/돈장부.js'], cwd=ops, check=True)
with tempfile.TemporaryDirectory() as tmpdir:
    stmt_dir = pathlib.Path(tmpdir, 'statements')
    stmt_dir.mkdir(parents=True, exist_ok=True)
    wb = Workbook()
    ws = wb.active
    ws.append(['거래일', '이용카드', '가맹점명', '승인번호', '금액', '매입구분', '거래통화', '최초결제일자', '해외이용금액', '취소상태'])
    ws.append(['2026-12-01', '1234', 'PROBE', '000001', '1000', '결제확정', 'KRW', '', '', ''])
    wb.save(stmt_dir / 'probe.xlsx')
    pinned_env = dict(os.environ)
    pinned_env['PATH'] = ''
    pinned_env['SYNK_PYTHON'] = str(pathlib.Path(window).with_name('python.exe')) if mode == 'python' else sys.executable
    ok_check = """require('./tools/lib/돈장부카드보고.js'); require('./docs/_ops/돈장부.json');
    const inputs = require('./tools/lib/카드자료읽기.js').readInputs(process.argv[1]);
    if (!Array.isArray(inputs.statements) || inputs.statements.length !== 1) process.exit(1);
    if (!Array.isArray(inputs.receipts) || inputs.coverage.files.failed !== 0) process.exit(1);"""
    subprocess.run([node, '-e', ok_check, tmpdir], cwd=ops, env=pinned_env, check=True)
'@
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$windowToken = if ($activeMode -eq 'python') { $python } else { '-' }
$runtimeReady = try {
    $probe | & $console -X utf8 -B - $activeMode $windowToken $node $ops *> $null
    $LASTEXITCODE -eq 0
} catch { $false }
if (-not $runtimeReady) { throw 'Card reconciliation runtime check failed. The task was not registered.' }
if (-not $Apply) {
    Write-Output "Preview: runtime checked. $name runs every 15 minutes from the operations copy."
    Write-Output "  $execute $arguments"
    return
}
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
