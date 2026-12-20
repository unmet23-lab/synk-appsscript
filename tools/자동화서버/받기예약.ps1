# 자동화 서버 받기 예약(PC). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/자동화서버/받기예약.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/자동화서버/받기예약.ps1 -Apply     「SYNK 자동화 서버 받기」를 30분마다 숨김실행.py로 건다
#   powershell -File tools/자동화서버/받기예약.ps1 -Remove    그 예약을 지운다
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/자동화서버/받기.cjs를 돌린다. 같은 이름의 남의 예약은 덮지 않는다.
# 대기패치처리.cjs를 detached: true 분리 자식으로 기동하므로 Job Object 종료 정리를 쓰는 synk-hidden-run.exe 대신 숨김실행.py를 유지한다.
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'SYNK 자동화 서버 받기'
$marker = '[synk-managed: auto-server-receive v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/자동화서버/받기.cjs'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
    else { Write-Output "Not installed: $name" }
    return
}
$python = (Get-Command pythonw.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $python) { throw 'pythonw.exe not found.' }
foreach ($f in @($launcher, $script)) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "Missing file in the operations copy: $f" }
}
# 바로올리기 95분에 체크아웃과 받기 여유 15분을 더한다.
$arguments = '-X utf8 -B "{0}" --한도 6600 "{1}"' -f $launcher, $script
if (-not $Apply) {
    Write-Output "Preview: $name every 30 minutes"
    Write-Output "  $python $arguments"
    Write-Output "  (working directory $ops) — add -Apply to register."
    return
}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$action = New-ScheduledTaskAction -Execute $python -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 120)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
