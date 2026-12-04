[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$TaskName,
    [int]$Hours = 3,
    [switch]$FollowersOnly,
    [string]$At = '10:34',
    [switch]$Remove
)

# Registers the post performance judgment (node tools/<post-performance>.js --run via run-hidden.py) as a hidden repeating Windows task.
# No AI: it reads the company server read-only, judges, writes the ledger and the episode folders, and pushes only those paths.
#   pwsh -NoProfile -File tools/<post-performance task folder>/install-task.ps1 -TaskName "<task name>" [-Hours 3] [-Remove]
#   pwsh -NoProfile -File tools/<post-performance task folder>/install-task.ps1 -TaskName "<task name>" -FollowersOnly [-At 10:34]
# StartWhenAvailable catches up after the PC was asleep; the judgment itself never depends on running exactly on time
# (the server records the 24h/72h checkpoints and the daily numbers on its own).
# -FollowersOnly (2026-12-04): the spare node unit synk-ops-post-perf judges every 3 hours and the PC receive task
# (tools/<server ops folder>/<receive>.cjs) merges and pushes its lines, so the PC only re-measures followers once a day
# (run-hidden.py with the followers flag, then the account health summary). Run without -FollowersOnly to bring back the PC judgment.
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'run-hidden.py'
$pythonw = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
# The followers flag of run-hidden.py is Korean; it is built from code points so this file stays ASCII for Windows PowerShell 5.1.
$followersFlag = '--' + (-join [char[]](0xD314, 0xB85C, 0xC6CC))
$plainArguments = '-X utf8 -B "{0}"' -f $launcher
$arguments = if ($FollowersOnly) { '{0} {1}' -f $plainArguments, $followersFlag } else { $plainArguments }
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    # The same launcher folder under the ops copy (tools/<ops copy tool>) or the main checkout is this task (2026-10-22),
    # with or without the followers flag (2026-12-04).
    $tail = '\{0}\run-hidden.py"' -f (Split-Path $PSScriptRoot -Leaf)
    $current = [string]$existing.Actions[0].Arguments
    $owned = @($existing.Actions).Count -eq 1 -and ($current -eq $plainArguments -or $current -eq ('{0} {1}' -f $plainArguments, $followersFlag) -or $current.EndsWith($tail) -or $current.EndsWith('{0} {1}' -f $tail, $followersFlag))
    if (!$owned) { throw 'A different task already uses this name. Refusing to modify it.' }
}
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
    Write-Output "Removed: $TaskName"
    exit 0
}
if (!(Test-Path -LiteralPath $launcher)) { throw 'run-hidden.py missing' }
if (!(Test-Path -LiteralPath $pythonw)) { throw "pythonw missing: $pythonw" }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $pythonw -Argument $arguments -WorkingDirectory (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ($FollowersOnly) {
    $trigger = New-ScheduledTaskTrigger -Daily -At $At
    $description = "SYNK follower re-measure once a day at $At. No AI: the post performance judgment runs on the spare node (synk-ops-post-perf) and the PC receive task merges it."
    $summary = "daily at $At, followers only"
} else {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours $Hours)
    $description = "SYNK post performance judgment every $Hours hours. No AI: reads the company server read-only and writes the ledger and episode folders."
    $summary = "every $Hours h"
}
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $description
Register-ScheduledTask -TaskName $TaskName -InputObject $task -Force:$([bool]$existing) -ErrorAction Stop | Out-Null
Write-Output "Installed: $TaskName ($summary, current interactive user, no elevation)"
