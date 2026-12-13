# 서버 운영 자동화 받기 예약(PC). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/서버자동화/받기예약.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/서버자동화/받기예약.ps1 -Apply     「SYNK 서버 자동화 받기」를 60분마다 숨김실행.py로 건다
#   powershell -File tools/서버자동화/받기예약.ps1 -Remove    그 예약을 지운다
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/서버자동화/받기.cjs를 돌린다. 같은 이름의 남의 예약은 덮지 않는다.
# 한도는 45분(숨김실행 --한도 2700) · 예약 50분이다(12-13). 받기는 장부와 생성물(요약)을 따로 올리고, 올릴 때마다 관련 시험이
# 자리 기다림 2분 · 시험 한도 15분까지 걸린다. 12-13 04:23 회차는 요약 올리기의 관련 시험 18개가 바쁜 PC에서 5분 걸린 뒤 origin이
# 움직여 다시 쌓다가 9분(540초) 한도에 끊겼다(0x7c). 60분마다 돌고 같은 회차가 겹치면 새 회차를 건너뛰니 50분 안이면 된다.
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'SYNK 서버 자동화 받기'
$marker = '[synk-managed: server-ops-receive v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/서버자동화/받기.cjs'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
    else { Write-Output "Not installed: $name" }
    return
}
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 2700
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
    Write-Output "Preview: $name every 60 minutes"
    Write-Output "  $execute $arguments"
    Write-Output "  (working directory $ops) — add -Apply to register."
    return
}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 60)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 50)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
