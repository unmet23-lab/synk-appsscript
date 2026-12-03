[CmdletBinding()]
param(
    [string]$TaskName = 'SYNK 허깅페이스 매일 자동',
    [string]$Time = '06:10',
    [switch]$Status,
    [switch]$Remove,
    [switch]$DryRun
)

# 매일 허깅페이스 자동 운영(tools/허깅페이스자동.py --실행) 예약을 등록 · 조회 · 삭제한다.
# 숨김실행.py는 무엇이든 node로 돌리므로 .py에는 쓸 수 없다. pythonw는 원래 창이 없어 바로 부른다.

$ErrorActionPreference = 'Stop'
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue

if ($Status) {
    if (!$existing) { Write-Output "Not installed: $TaskName"; exit 0 }
    $info = $existing | Get-ScheduledTaskInfo
    [pscustomobject]@{
        TaskName = $TaskName
        State = $existing.State
        NextRunTime = $info.NextRunTime
        LastRunTime = $info.LastRunTime
        LastTaskResult = $info.LastTaskResult
        Execute = $existing.Actions[0].Execute
        Arguments = $existing.Actions[0].Arguments
    } | Format-List
    exit 0
}
if ($Remove) {
    # 남은 마지막 회차 기록 때문에 아침 점검이 「동기화 멈춤」을 알리지 않게 이름을 바꿔 둔다.
    $stateDir = if ($env:SYNK_HF_STATE) { $env:SYNK_HF_STATE } else { Join-Path $env:LOCALAPPDATA 'synk\허깅페이스' }
    $snapshot = Join-Path $stateDir '자동운영.json'
    $hasSnapshot = Test-Path -LiteralPath $snapshot -PathType Leaf
    if ($DryRun) {
        Write-Output "Would remove: $TaskName"
        if ($hasSnapshot) { Write-Output "Would rename: $snapshot -> $snapshot.removed" }
        exit 0
    }
    if ($existing) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
    Write-Output "Removed: $TaskName"
    if ($hasSnapshot) {
        Move-Item -LiteralPath $snapshot -Destination "$snapshot.removed" -Force
        Write-Output "Renamed: $snapshot -> $snapshot.removed"
    }
    exit 0
}

if ($Time -notmatch '^([01]\d|2[0-3]):[0-5]\d$') { throw "Time must be HH:mm: $Time" }
$workRoot = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
$script = Join-Path $workRoot 'tools\허깅페이스자동.py'
$python = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
if (!(Test-Path -LiteralPath $python)) {
    $found = Get-Command pythonw -ErrorAction SilentlyContinue
    if (!$found) { $found = Get-Command python -ErrorAction SilentlyContinue }
    if (!$found) { throw 'pythonw / python not found' }
    $python = $found.Source
}
$arguments = '-X utf8 -B "{0}" --실행' -f $script

if ($DryRun) {
    Write-Output "Task:    $TaskName (daily at $Time, limit 30 min, IgnoreNew)"
    Write-Output "Workdir: $workRoot"
    Write-Output "Command: `"$python`" $arguments"
    if (!(Test-Path -LiteralPath $script)) { Write-Output "Note: script is not in the ops copy yet: $script" }
    exit 0
}

if (!(Test-Path -LiteralPath $script)) { throw "허깅페이스자동.py missing in ops copy: $script" }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $python -Argument $arguments -WorkingDirectory $workRoot
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::ParseExact($Time, 'HH:mm', $null))
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority 5 -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "SYNK Hugging Face daily sync and Space check at $Time KST (no AI)."
Register-ScheduledTask -TaskName $TaskName -InputObject $task -Force:$([bool]$existing) -ErrorAction Stop | Out-Null
Write-Output "Installed: $TaskName (daily at $Time, workdir $workRoot)"
