# SYNK 예약 결과 기록 예약(PC, 2026-12-12). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/예약결과설치.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/예약결과설치.ps1 -Apply     「SYNK 예약 결과 기록」을 30분마다 숨김실행으로 건다
#   powershell -File tools/예약결과설치.ps1 -Remove    그 예약을 지운다
# 작업 스케줄러는 마지막 결과 하나만 남기고 이 PC는 작업 기록이 꺼져 있어, 회차마다 실패하는 예약을 아침 점검이 보지 못했다.
# 이 예약이 SYNK 예약의 마지막 실행 시각과 결과를 이력(%LOCALAPPDATA%\synk\예약결과\이력.json)에 덧붙이고, 아침 점검이 연속 실패만 알린다.
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/예약결과.js를 돌린다. 같은 이름의 남의 예약은 덮지 않는다.
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'SYNK 예약 결과 기록'
$marker = '[synk-managed: sched-task-results v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$script = Join-Path $ops 'tools/예약결과.js'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
    else { Write-Output "Not installed: $name" }
    return
}
. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 120 -ScriptArgs '기록'
if ($resolved.Mode -eq 'python') {
    if (-not (Test-SynkHiddenRunRegularFile -Path $resolved.Execute)) { throw "pythonw.exe not found: $($resolved.Execute)" }
    foreach ($f in @($resolved.Launcher, $script)) {
        if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "Missing file in the operations copy: $f" }
    }
} else {
    foreach ($f in @($resolved.Execute, $script)) {
        if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "Missing required file: $f" }
    }
}
$execute = $resolved.Execute
$arguments = $resolved.Arguments
if (-not $Apply) {
    Write-Output "Preview: $name every 30 minutes"
    Write-Output "  $execute $arguments"
    Write-Output "  (working directory $ops) — add -Apply to register."
    return
}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
