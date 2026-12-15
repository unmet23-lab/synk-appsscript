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
foreach ($mode in 'backup','sync','check') {
    $name = "SYNK Solio Work $mode"
    $task = New-ScheduledTaskAction -Execute $pythonw -Argument ('-X utf8 -B "{0}" {1}' -f $entry,$mode) -WorkingDirectory $PSScriptRoot
    if ($mode -eq 'check') {
        $triggers = @(New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '08:15')
    } else {
        $delay = if ($mode -eq 'backup') { 1 } else { 3 }
        $triggers = @(
            New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes($delay) -RepetitionInterval (New-TimeSpan -Minutes 5)
            New-ScheduledTaskTrigger -AtLogOn -User $me
        )
    }
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 4)
    # Use the same normal priority as the workstation's scheduled work-method backup.
    $settings.Priority = 5
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Description $origin -Trigger $triggers -Action $task -Principal $owner -Settings $settings -Force | Select-Object TaskName,State
}
