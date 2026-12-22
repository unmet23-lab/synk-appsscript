$ErrorActionPreference='Stop'
$taskName='SYNK 그록 외주 독립 점검'
$ops=Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$worker='tools/그록마케팅/외주속보.mjs'
$entry=Join-Path $ops 'tools/숨김실행.py'
$common=Get-ScheduledTask -TaskName 'SYNK 수집' -TaskPath '\'
$exe=$common.Actions[0].Execute
if((Split-Path -Leaf $exe) -ne 'pythonw.exe' -or !(Test-Path -LiteralPath $exe) -or !(Test-Path -LiteralPath $entry) -or
  !(Select-String -LiteralPath (Join-Path $ops $worker) -Encoding utf8 -SimpleMatch '--독립예약' -Quiet)){throw '운영 사본과 숨김 실행기 확인'}
$argsText='-X utf8 -B "'+$entry+'" --한도 480 "'+$worker+'" --독립예약'
$old=Get-ScheduledTask -TaskName $taskName -TaskPath '\' -ErrorAction SilentlyContinue
if($old){
  if($old.Actions.Count -ne 1 -or $old.Actions[0].Execute -ne $exe -or $old.Actions[0].Arguments -ne $argsText){throw '이름이 같은 다른 작업 확인'}
  Write-Output '기존 독립 점검 유지'
  return
}
if((Get-TimeZone).Id -ne 'Korea Standard Time'){throw '한국 시각 예약 확인'}
$trigger=New-ScheduledTaskTrigger -Daily -At '08:12'
$trigger.Repetition=(New-ScheduledTaskTrigger -Once -At '08:12' -RepetitionInterval (New-TimeSpan -Minutes 15) -RepetitionDuration (New-TimeSpan -Minutes 886)).Repetition
$action=New-ScheduledTaskAction -Execute $exe -Argument $argsText -WorkingDirectory $ops
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskPath '\' -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description '08시부터 22시까지 매시 12분부터 15분 간격으로 외주 조사 누락 확인. 같은 시간대에 완료한 조사는 다시 하지 않음.'
