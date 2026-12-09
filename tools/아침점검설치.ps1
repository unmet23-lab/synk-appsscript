[CmdletBinding()]
param(
    [string]$TaskName = 'SYNK 아침 점검',
    [string]$DailyAt = '09:00',
    [ValidateRange(0, 10)][int]$Priority = 5,
    [switch]$DryRun,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($Remove) {
    if ($DryRun) { Write-Output "[DryRun] Would remove: $TaskName"; exit 0 }
    if ($existing) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
    Write-Output "Removed: $TaskName"
    exit 0
}

. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')

$opsRoot = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workRoot = if (Test-Path -LiteralPath (Join-Path $opsRoot 'tools\아침점검.js')) { $opsRoot } else { $repoRoot }

$script = Join-Path $workRoot 'tools\아침점검.js'
$pythonw = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'

# 숨김실행 기본 한도 280초로는 Claude 앱 예약 하루 요약(바쁜 PC에서 2분 남짓, 12-04)까지 기다리지 못해 아침 점검 전체가 끊길 수 있다.
# 예약 한도 15분 안에서 14분을 준다.
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $workRoot -ScriptPath $script -LimitSeconds 840 -PythonwPath $pythonw

if (!(Test-Path -LiteralPath $script)) { throw "아침점검.js missing: $script" }
if ($resolved.Mode -eq 'python') {
    if (!(Test-Path -LiteralPath $resolved.Launcher)) { throw "숨김실행.py missing: $($resolved.Launcher)" }
    if (!(Test-Path -LiteralPath $resolved.Execute)) { throw "pythonw missing: $($resolved.Execute)" }
} else {
    if (!(Test-Path -LiteralPath $resolved.Execute)) { throw "synk-hidden-run.exe missing: $($resolved.Execute)" }
}
if ($DailyAt -notmatch '^([01]\d|2[0-3]):[0-5]\d$') { throw "DailyAt must be HH:mm: $DailyAt" }

if ($DryRun) {
    Write-Output "[DryRun] $TaskName (daily at $DailyAt, workdir $workRoot, priority $Priority, mode $($resolved.Mode))"
    Write-Output "  $($resolved.Execute) $($resolved.Arguments)"
    exit 0
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $resolved.Execute -Argument $resolved.Arguments -WorkingDirectory $workRoot
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::ParseExact($DailyAt, 'HH:mm', $null))
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority $Priority -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "SYNK morning lightweight health check at $DailyAt KST (no AI)."
Register-ScheduledTask -TaskName $TaskName -InputObject $task -Force:$([bool]$existing) -ErrorAction Stop | Out-Null
Write-Output "Installed: $TaskName (daily at $DailyAt, workdir $workRoot, priority $Priority)"
