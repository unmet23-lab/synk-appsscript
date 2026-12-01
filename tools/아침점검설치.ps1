[CmdletBinding()]
param(
    [string]$TaskName = 'SYNK 아침 점검',
    [string]$DailyAt = '09:00',
    [ValidateRange(0, 10)][int]$Priority = 5,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
    Write-Output "Removed: $TaskName"
    exit 0
}

$opsRoot = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workRoot = if (Test-Path -LiteralPath (Join-Path $opsRoot 'tools\아침점검.js')) { $opsRoot } else { $repoRoot }

$launcher = Join-Path $workRoot 'tools\숨김실행.py'
$script = Join-Path $workRoot 'tools\아침점검.js'
$pythonw = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'

if (!(Test-Path -LiteralPath $launcher)) { throw "숨김실행.py missing: $launcher" }
if (!(Test-Path -LiteralPath $script)) { throw "아침점검.js missing: $script" }
if (!(Test-Path -LiteralPath $pythonw)) { throw "pythonw missing: $pythonw" }
if ($DailyAt -notmatch '^([01]\d|2[0-3]):[0-5]\d$') { throw "DailyAt must be HH:mm: $DailyAt" }

$arguments = '-X utf8 -B "{0}" "{1}"' -f $launcher, $script
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $pythonw -Argument $arguments -WorkingDirectory $workRoot
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::ParseExact($DailyAt, 'HH:mm', $null))
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority $Priority -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "SYNK morning lightweight health check at $DailyAt KST (no AI)."
Register-ScheduledTask -TaskName $TaskName -InputObject $task -Force:$([bool]$existing) -ErrorAction Stop | Out-Null
Write-Output "Installed: $TaskName (daily at $DailyAt, workdir $workRoot, priority $Priority)"
