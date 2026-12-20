[CmdletBinding()]
param([switch]$Remove, [switch]$DryRun)

$ErrorActionPreference = 'Stop'
$taskName = 'SYNK SNS 최종확인 카본우회'
$times = @('00:45', '03:45', '06:45', '09:45', '12:45', '15:45', '18:45', '21:45')
if ($Remove) {
    if ($DryRun) { Write-Output "해제 예정 $taskName"; return }
    if (Get-ScheduledTask -TaskPath '\' -TaskName $taskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskPath '\' -TaskName $taskName -Confirm:$false
    }
    return
}

. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')
if (-not $DryRun -and -not $env:LOCALAPPDATA) { throw '운영 사본의 위치를 확인할 수 없습니다. LOCALAPPDATA를 확인하세요.' }
$root = Join-Path (Get-SynkHiddenRunLocalBase) 'synk\ops\SYNK-appsscript'
$scriptPath = Join-Path $root 'tools\최종확인카본우회.mjs'
if (-not $DryRun -and -not (Test-SynkHiddenRunRegularFile -Path $scriptPath)) {
    throw "운영 사본에 최종확인 도구가 없어 예약을 등록할 수 없습니다. $scriptPath"
}
$launcher = Resolve-SynkHiddenRunAction -RepoRoot $root -ScriptPath $scriptPath -LimitSeconds 10200 -ScriptArgs '--실행 --json'
if ($DryRun) {
    Write-Output "등록 예정 $taskName 매일 $($times -join ', ')"
    Write-Output "$($launcher.Execute) $($launcher.Arguments)"
    return
}
foreach ($file in @($scriptPath, $launcher.Execute, $launcher.Launcher)) {
    if (-not (Test-SynkHiddenRunRegularFile -Path $file)) { throw "실행 파일을 찾지 못했습니다. $file" }
}
if ($launcher.Mode -eq 'python' -and -not (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe' -PathType Leaf)) {
    throw '숨김실행.py에서 사용하는 node.exe가 없습니다.'
}
$action = New-ScheduledTaskAction -Execute $launcher.Execute -Argument $launcher.Arguments -WorkingDirectory $root
$triggers = foreach ($time in $times) {
    New-ScheduledTaskTrigger -Daily -At ([DateTime]::ParseExact($time, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture))
}
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 175) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskPath '\' -TaskName $taskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force
