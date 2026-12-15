# 1기 접수 대조만 실행한다. 발송 승인 인수를 넣을 수 없는 예약이다.
$ErrorActionPreference='Stop'
$run = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript/tools/academy-cohort/daily.cjs'
if (!(Test-Path -LiteralPath $run -PathType Leaf)) { throw '운영 사본의 알림 도구를 찾지 못했습니다.' }
$here = Join-Path $PSScriptRoot 'daily.cjs'
foreach($part in @("daily.cjs","intake.cjs","matching.cjs","../../experiences/academy-cohort/core.js","../../experiences/academy-cohort/notices.cjs","../../experiences/academy-cohort/notices.json")) { if ((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $part)).Hash -ne (Get-FileHash -LiteralPath (Join-Path (Split-Path -Parent $run) $part)).Hash) { throw '운영 사본이 아직 이전 판입니다.' }
}
$zone = [TimeZoneInfo]::FindSystemTimeZoneById('Korea Standard Time')
$end = [TimeZoneInfo]::ConvertTimeToUtc([datetime]'2027-05-01T00:00:00',$zone).ToLocalTime()
$start = (Get-Date).AddMinutes(2)
if ($start -ge $end) { throw '1기 운영 기간이 지났습니다.' }
$name = 'SYNK SHIFT 1기 등록과 수업 보고'
if(Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue){ throw '같은 이름의 예약이 있습니다. 기존 예약을 확인하세요.' }
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $node -Argument ('"'+$run+'"') -WorkingDirectory (Split-Path -Parent $run)
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration ($end-$start)
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Hidden
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description '등록과 배정, 대기 안내 초안 및 수업 후 점검 보고 전용입니다. 발송하지 않습니다.' | Select-Object TaskName,State
