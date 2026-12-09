# Run only the recovery for the local Claude LAB country-edition job.
[CmdletBinding()]
param([switch]$DryRun)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$launcher = Join-Path $repo 'tools\숨김실행.py'
$worker = Join-Path $repo 'tools\나라판본뜻복구.js'
$pythonw = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
$config = Join-Path $env:USERPROFILE '.config\synk\lab-meaning-review.json'
$defaultWinNode = 'C:\Program Files\nodejs\node.exe'
$hasDefaultWinNode = Test-Path -LiteralPath $defaultWinNode -PathType Leaf
$pathNodeCmd = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$pathNode = if ($pathNodeCmd) { $pathNodeCmd.Source } else { $null }
$node = if ($hasDefaultWinNode) { $defaultWinNode } elseif ($pathNode) { $pathNode } else { $defaultWinNode }
$nodePathForRust = if (-not $hasDefaultWinNode -and $pathNode) { $pathNode } else { '' }

$resolved = Resolve-SynkHiddenRunAction -RepoRoot $repo -ScriptPath $worker -LimitSeconds 14400 -ScriptArgs '예약' -PythonwPath $pythonw -NodePath $nodePathForRust
$expectedRustExe = Get-SynkHiddenRunDefaultExe
$expectedRustArguments = $resolved.RustArguments

function Resolve-RecoveryPrincipalSid {
    param([string]$UserId)
    $v = ([string]$UserId).Trim()
    if (-not $v) { return $null }
    if ($v -match '^S-1-[0-9-]+$') { return $v.ToUpperInvariant() }
    try {
        return ([Security.Principal.NTAccount]$v).Translate([Security.Principal.SecurityIdentifier]).Value.ToUpperInvariant()
    } catch {
        return $null
    }
}

function Test-RecoveryActionOwned {
    param(
        [string]$ActExecute,
        [string]$ActArguments,
        [string]$ExpectedRustExe,
        [string]$ExpectedRustArgs,
        [string]$ExpectedPythonw,
        [string]$ExpectedLauncher,
        [string]$ExpectedWorker,
        [string]$ExpectedRepoRoot = ''
    )
    $actTokens = Split-SynkTaskArguments $ActArguments
    if ($ExpectedRustExe -and (Test-SynkSameFullPath $ActExecute $ExpectedRustExe)) {
        $i = 0
        $seenLimit = $false
        $seenNode = $false
        $seenRoot = $false
        $validRust = $true
        while ($i -lt $actTokens.Count -and $actTokens[$i].StartsWith('-')) {
            if ($actTokens[$i] -ceq '--한도' -and -not $seenLimit -and $i + 1 -lt $actTokens.Count -and $actTokens[$i + 1] -ceq '14400') {
                $seenLimit = $true; $i += 2; continue
            }
            if ($actTokens[$i] -ceq '--노드' -and -not $seenNode -and $i + 1 -lt $actTokens.Count -and $actTokens[$i + 1] -match '(?i)(?:^|[\\/])node\.exe$') {
                $seenNode = $true; $i += 2; continue
            }
            if ($actTokens[$i] -ceq '--뿌리' -and -not $seenRoot -and $i + 1 -lt $actTokens.Count -and $actTokens[$i + 1]) {
                if ($ExpectedRepoRoot -and -not (Test-SynkSameFullPath $actTokens[$i + 1] $ExpectedRepoRoot)) { $validRust = $false; break }
                if (-not $ExpectedRepoRoot -and $actTokens[$i + 1] -notmatch '^(?:[A-Za-z]:[\\/]|\\\\)') { $validRust = $false; break }
                $seenRoot = $true; $i += 2; continue
            }
            $validRust = $false; break
        }
        if ($validRust -and $seenLimit -and $actTokens.Count -eq ($i + 2) -and
            (Test-SynkSameFullPath $actTokens[$i] $ExpectedWorker) -and ($actTokens[$i + 1] -ceq '예약')) {
            return $true
        }
    }
    $legacyTokens = @('-X', 'utf8', '-B', $ExpectedLauncher, '--한도', '14400', $ExpectedWorker, '예약')
    if ($ExpectedPythonw -and (Test-SynkSameFullPath $ActExecute $ExpectedPythonw) -and $actTokens.Count -eq $legacyTokens.Count) {
        $matchLegacy = $true
        for ($i = 0; $i -lt $legacyTokens.Count; $i++) {
            if ($i -eq 3 -or $i -eq 6) {
                if (-not (Test-SynkSameFullPath $actTokens[$i] $legacyTokens[$i])) { $matchLegacy = $false; break }
            } elseif ($actTokens[$i] -cne $legacyTokens[$i]) {
                $matchLegacy = $false; break
            }
        }
        if ($matchLegacy) { return $true }
    }
    return $false
}

function Test-RecoveryTaskOwned {
    param(
        $Task,
        [string]$CurrentSid,
        [string]$ExpectedRustExe,
        [string]$ExpectedRustArgs,
        [string]$ExpectedPythonw,
        [string]$ExpectedLauncher,
        [string]$ExpectedWorker,
        [string]$ExpectedRepoRoot = ''
    )
    if (-not $Task) { return $false }
    $ownerSid = Resolve-RecoveryPrincipalSid ([string]$Task.Principal.UserId)
    if (-not $ownerSid -or -not $CurrentSid -or $ownerSid -ne $CurrentSid.ToUpperInvariant()) { return $false }
    $acts = @($Task.Actions)
    if ($acts.Count -ne 1) { return $false }
    return (Test-RecoveryActionOwned `
        -ActExecute ([string]$acts[0].Execute) `
        -ActArguments ([string]$acts[0].Arguments) `
        -ExpectedRustExe $ExpectedRustExe `
        -ExpectedRustArgs $ExpectedRustArgs `
        -ExpectedPythonw $ExpectedPythonw `
        -ExpectedLauncher $ExpectedLauncher `
        -ExpectedWorker $ExpectedWorker `
        -ExpectedRepoRoot $ExpectedRepoRoot)
}

if ($MyInvocation.InvocationName -eq '.') { return }

$required = if ($resolved.Mode -eq 'rust') { @($resolved.Execute, $worker, $node) } else { @($resolved.Launcher, $worker, $resolved.Execute, $node) }
if (-not $DryRun) { $required += $config }
foreach ($file in $required) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Required file missing: $file" }
}
$name = 'SYNK LAB country meaning review recovery'
$execute = $resolved.Execute
$arguments = $resolved.Arguments
if ($DryRun) {
    Write-Output "[DryRun] $name (every 5 min, workdir $repo, mode $($resolved.Mode))"
    Write-Output "  $execute $arguments"
    exit 0
}
$currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$currentSid = $currentIdentity.User.Value
$existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
    $isOwned = Test-RecoveryTaskOwned `
        -Task $existing `
        -CurrentSid $currentSid `
        -ExpectedRustExe $expectedRustExe `
        -ExpectedRustArgs $expectedRustArguments `
        -ExpectedPythonw $pythonw `
        -ExpectedLauncher $launcher `
        -ExpectedWorker $worker `
        -ExpectedRepoRoot $repo
    if (-not $isOwned) {
        throw "Another action already owns this task name."
    }
}
$identity = $currentIdentity.Name
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 4)
$definition = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Resume pending meaning reviews in the actual Claude country-edition worktree after confirmed subscription exhaustion.'
Register-ScheduledTask -TaskName $name -InputObject $definition -Force:([bool]$existing) | Out-Null
Get-ScheduledTask -TaskName $name | Select-Object TaskName,State

