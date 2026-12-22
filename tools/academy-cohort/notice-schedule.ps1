# 1기 접수 대조만 실행한다. 발송 승인 인수를 넣을 수 없는 예약이다.
$ErrorActionPreference='Stop'
$run = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript/tools/academy-cohort/notice-run.cjs'
if (!(Test-Path -LiteralPath $run -PathType Leaf)) { throw '운영 사본의 알림 도구를 찾지 못했습니다.' }
$here = Join-Path $PSScriptRoot 'notice-run.cjs'
if ((Get-FileHash -LiteralPath $here).Hash -ne (Get-FileHash -LiteralPath $run).Hash) { throw '운영 사본이 아직 이전 판입니다.' }
$zone = [TimeZoneInfo]::FindSystemTimeZoneById('Korea Standard Time')
$end = [TimeZoneInfo]::ConvertTimeToUtc([datetime]'2027-03-30T00:00:00',$zone).ToLocalTime()
$start = (Get-Date).AddMinutes(2)
if ($start -ge $end) { throw '1기 운영 기간이 지났습니다.' }
$name = 'SYNK SHIFT 1기 신청 대조'
if(Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue){ throw '같은 이름의 예약이 있습니다. 기존 예약을 확인하세요.' }
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
. (Join-Path $ops 'tools/lib/숨김실행찾기.ps1')
# node를 바로 등록하면 돌 때마다 검은 창이 맨 앞에 뜬다(12-22). 창 없는 실행기로 등록한다.
$hidden = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $run -LimitSeconds 280
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration ($end-$start)
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Hidden
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description '회사 문의함에서 1기 신청을 확인하고 승인 전 안내문만 준비합니다. 고객에게 발송하지 않습니다.' | Select-Object TaskName,State
