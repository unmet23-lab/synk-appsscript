# 2차 GCS 암호 백업 예약(PC). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/복원/GCS백업예약설치.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/복원/GCS백업예약설치.ps1 -Apply     「SYNK 2차 GCS 암호백업」을 매일 04:20(KST)에 숨김실행.py로 건다
#   powershell -File tools/복원/GCS백업예약설치.ps1 -Remove    그 예약을 지운다
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/복원/GCS백업.mjs를 돌린다. 같은 이름의 남의 예약은 덮지 않는다.
# 버킷은 처음 한 번 node tools/복원/GCS백업.mjs --버킷준비로 만든다. 파일 한도는 기본 16384MB다. 결과는 %LOCALAPPDATA%\synk\gcs-backup\latest.json에 남고 아침 점검이 읽는다.
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'SYNK 2차 GCS 암호백업'
$marker = '[synk-managed: gcs-vault-backup v1]'
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/복원/GCS백업.mjs'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
    else { Write-Output "Not installed: $name" }
    return
}
# 예약은 PC 시각으로 돈다 — KST(UTC+9)가 아니면 04:20 KST에 맞춰 바꾼다.
$offset = [TimeZoneInfo]::Local.GetUtcOffset((Get-Date))
$kst = [TimeSpan]::FromHours(9)
$at = (Get-Date -Hour 4 -Minute 20 -Second 0).Add($offset - $kst)
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')
# 하루에 몇 GB에서 십몇 GB까지 올라갈 수 있어 한도를 넉넉히(3시간) 둔다. 16GB 조각 하나를 올리는 데 40분쯤 걸린다(12-25 속도로 셈함).
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 10800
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
    Write-Output ("Preview: {0} daily at {1:HH:mm} local (= 04:20 KST)" -f $name, $at)
    Write-Output "  $execute $arguments"
    Write-Output "  (working directory $ops) - add -Apply to register."
    return
}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Daily -At $at
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 4)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
