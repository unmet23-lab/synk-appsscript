#Requires -Version 5.1
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference='Stop'
$name='SYNK Solio Daily Marketing'
$mark='SYNK / Solio / daily local marketing v1'
$dir=Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
$file=Join-Path $dir 'tools\솔리오마케팅\매일.cjs'
$identity=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$old=Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if($old -and ($old.Description -ne $mark -or $old.Principal.UserId.Split('\')[-1] -ne $identity.Split('\')[-1])){throw 'Task name already used'}
if([TimeZoneInfo]::Local.Id -ne 'Korea Standard Time'){throw 'KST required'}
if(!$Apply){Write-Output "$name 08:30 KST, interactive, $file";return}
if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw 'Update the operations checkout first'}
# node를 바로 등록하면 돌 때마다 검은 창이 맨 앞에 뜬다(12-22). 창 없는 실행기로 등록한다.
. (Join-Path $dir 'tools\lib\숨김실행찾기.ps1')
$hidden=Resolve-SynkHiddenRunAction -RepoRoot $dir -ScriptPath $file -LimitSeconds 900
$action=New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $dir
$daily=New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(8).AddMinutes(30))
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 15) -Hidden
$principal=New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -TaskPath '\' -Description $mark -Action $action -Trigger $daily -Settings $settings -Principal $principal -Force | Select-Object TaskName,State
