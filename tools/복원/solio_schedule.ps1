# Current user only. Install from the operational checkout after review.
$ErrorActionPreference = 'Stop'
$entry = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'solio_resume.py')).Path
$folder = [char]0xBCF5 + [string][char]0xC6D0
$ops = (Resolve-Path -LiteralPath "$env:LOCALAPPDATA\synk\ops\SYNK-appsscript\tools\$folder\solio_resume.py").Path
if ($entry -ne $ops) { throw 'Run the copy in the SYNK operational checkout.' }
$python = (& python -c 'import sys; print(sys.executable)').Trim()
$pythonw = (Resolve-Path -LiteralPath (Join-Path (Split-Path $python) 'pythonw.exe')).Path
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$owner = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
$origin = 'Solio Work Recovery 1'
foreach ($mode in 'backup','sync','check') {
    $name = "SYNK Solio Work $mode"
    $other = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
    if ($other -and $other.Description -ne $origin) { throw "Task name already used: $name" }
}
if (!(Test-Path -LiteralPath "$env:LOCALAPPDATA\SYNK\SolioWork\device.dpapi") -and
    !(Test-Path -Path "$env:LOCALAPPDATA\SYNK\SolioWork\vaults\*\device.dpapi")) {
    & $python -X utf8 -B $entry init
    if ($LASTEXITCODE -ne 0) { throw 'Solio setup failed.' }
}
$anchor = [DateTimeOffset]::Now.AddMinutes(1).ToUnixTimeSeconds()
$first = [DateTimeOffset]::FromUnixTimeSeconds($anchor).LocalDateTime
foreach ($mode in 'backup','sync','check') {
    $name = "SYNK Solio Work $mode"
    $command = $mode
    $options = @{}
    $retry = @{}
    if ($mode -eq 'check') {
        $options.Trigger = @(New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '08:15')
    } elseif ($mode -eq 'backup') {
        $command = "scheduled --anchor $anchor"
        $options.Trigger = @(
            New-ScheduledTaskTrigger -Once -At $first -RepetitionInterval (New-TimeSpan -Hours 12)
            New-ScheduledTaskTrigger -AtLogOn -User $me
        )
        $retry = @{ RestartInterval = (New-TimeSpan -Minutes 30); RestartCount = 3 }
    }
    # Keep sync available on demand, with no independent timer or logon trigger.
    $task = New-ScheduledTaskAction -Execute $pythonw -Argument ('-X utf8 -B "{0}" {1}' -f $entry,$command) -WorkingDirectory $PSScriptRoot
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 4) @retry
    # Use the same normal priority as the workstation's scheduled work-method backup.
    $settings.Priority = 5
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Description $origin -Action $task -Principal $owner -Settings $settings @options -Force | Select-Object TaskName,State
}
