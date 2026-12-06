[CmdletBinding(DefaultParameterSetName = 'Install')]
param(
    [Parameter(Mandatory = $true)][string]$TaskName,
    [Parameter(ParameterSetName = 'Install')][Parameter(ParameterSetName = 'Remove')][int]$Minutes = 120,
    [Parameter(Mandatory = $true, ParameterSetName = 'Remove')][switch]$Remove,
    [Parameter(Mandatory = $true, ParameterSetName = 'UpdateLimit')][switch]$UpdateLimit
)

# Registers the daily-content queue job (run-hidden.py: workspace registration of ready episodes + read-only server reconciliation
# and Telegram alert) as a hidden repeating Windows task. No AI. Mirrors tools/<post-performance task folder>/install-task.ps1.
#   pwsh -NoProfile -File tools/<queue task folder>/install-task.ps1 -TaskName "<task name>" [-Minutes 120] [-Remove]
#   For a previously registered queue, use -UpdateLimit to keep its trigger and update only its execution time limit.
# StartWhenAvailable catches up after sleep. Since 2026-12-04 registration schedules episodes that passed the pre-upload check and
# required final checks (episodes in scope) for automatic publishing, without waiting for a review link (no eye-check; both gates stay).
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'run-hidden.py'
$pythonw = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
$arguments = '-X utf8 -B "{0}"' -f $launcher
$limit = New-TimeSpan -Minutes 118
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    # The same launcher folder under the ops copy (tools/<ops copy tool>) or the main checkout is this task (2026-10-22).
    $tail = '\{0}\run-hidden.py"' -f (Split-Path $PSScriptRoot -Leaf)
    $owned = @($existing.Actions).Count -eq 1 -and ($existing.Actions[0].Arguments -eq $arguments -or $existing.Actions[0].Arguments.EndsWith($tail))
    if (!$owned) { throw 'A different task already uses this name. Refusing to modify it.' }
}
if ($UpdateLimit) {
    if (!$existing -or $existing.TaskName -ne $TaskName) { throw 'The existing queue task was not found.' }
    $before = [xml](Export-ScheduledTask -TaskName $TaskName -TaskPath '\')
    $next = ($existing | Get-ScheduledTaskInfo).NextRunTime
    $settings = $existing.Settings
    $changed = !$settings.ExecutionTimeLimit -or ([Xml.XmlConvert]::ToTimeSpan($settings.ExecutionTimeLimit) -ne $limit)
    if ($changed) {
        $settings.ExecutionTimeLimit = [Xml.XmlConvert]::ToString($limit)
        Set-ScheduledTask -TaskName $TaskName -TaskPath '\' -Settings $settings | Out-Null
    }
    $actual = Get-ScheduledTask -TaskName $TaskName -TaskPath '\'
    $after = [xml](Export-ScheduledTask -TaskName $TaskName -TaskPath '\')
    foreach ($part in 'Triggers','Actions','Principals') {
        if ($before.Task.$part.OuterXml -ne $after.Task.$part.OuterXml) { throw "Unexpected change in $part." }
    }
    if ([Xml.XmlConvert]::ToTimeSpan($actual.Settings.ExecutionTimeLimit) -ne $limit) { throw 'The time limit was not applied.' }
    [pscustomobject]@{ TaskName = $TaskName; Changed = $changed; ExecutionTimeLimit = $actual.Settings.ExecutionTimeLimit
        Interval = @($actual.Triggers | ForEach-Object { $_.Repetition.Interval }); PreviousNextRun = $next
        NextRun = ($actual | Get-ScheduledTaskInfo).NextRunTime; VerifiedAt = (Get-Date) }
    return
}
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $TaskName -Confirm:$false }
    Write-Output "Removed: $TaskName"
    exit 0
}
if (!(Test-Path -LiteralPath $launcher)) { throw 'run-hidden.py missing' }
if (!(Test-Path -LiteralPath $pythonw)) { throw "pythonw missing: $pythonw" }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $pythonw -Argument $arguments -WorkingDirectory (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes $Minutes)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
# Five bounded steps can take 115 minutes in total (5+65+10+23+12); 118 keeps room for cleanup and logging inside the 120-minute interval.
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit $limit
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "SYNK daily-content queue every $Minutes minutes. No AI: schedules ready episodes that passed the pre-upload check and required final checks (episodes in scope) for automatic publishing in the company workspace (no review-link wait) and reads the server read-only for the reserve alert."
Register-ScheduledTask -TaskPath '\' -TaskName $TaskName -InputObject $task -Force:$([bool]$existing) -ErrorAction Stop | Out-Null
Write-Output "Installed: $TaskName (every $Minutes min, current interactive user, no elevation)"
