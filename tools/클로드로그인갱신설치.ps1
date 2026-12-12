[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Apply,
    [switch]$Remove,
    [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'
if ($Apply -and $Remove) { throw '-Apply와 -Remove는 함께 쓸 수 없습니다.' }
$TaskName = 'SYNK 클로드 로그인 갱신'
if ($Remove) {
    if ($DryRun) { Write-Output "[DryRun] Would remove $TaskName"; exit 0 }
    if (Get-ScheduledTask -TaskPath '\' -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskPath '\' -TaskName $TaskName -Confirm:$false
    }
    Write-Output "$TaskName 예약이 해제되었습니다."
    exit 0
}

. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')
if (-not $RepoRoot) {
    $ops = Join-Path (Get-SynkHiddenRunLocalBase) 'synk\ops\SYNK-appsscript'
    if (Test-Path -LiteralPath (Join-Path $ops 'tools\클로드로그인갱신.js') -PathType Leaf) { $RepoRoot = $ops }
    else { $RepoRoot = Join-Path $PSScriptRoot '..' }
}
$RepoRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoRoot)
$runner = Join-Path $RepoRoot 'tools\클로드로그인갱신.js'
$hidden = Resolve-SynkHiddenRunAction -RepoRoot $RepoRoot -ScriptPath $runner -LimitSeconds 1800
if ($DryRun -or -not $Apply) {
    Write-Output "[DryRun] $TaskName (weekly Sunday 04:20, 35 min, IgnoreNew)"
    Write-Output ('"{0}" {1}' -f $hidden.Execute, $hidden.Arguments)
    Write-Output '등록하려면 -Apply, 지우려면 -Remove를 사용하세요.'
    exit 0
}

foreach ($file in @($runner, $hidden.Execute, $hidden.Launcher)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "실행 파일을 찾을 수 없습니다. $file" }
}
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At ([datetime]::ParseExact('04:20', 'HH:mm', $null))
$action = New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $RepoRoot
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 35) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$task = New-ScheduledTask -Trigger $trigger -Action $action -Principal $principal -Settings $settings -Description '매주 일요일 클로드 구독 로그인을 갱신합니다.'
Register-ScheduledTask -TaskPath '\' -TaskName $TaskName -InputObject $task -Force | Out-Null
Write-Output "$TaskName 예약을 매주 일요일 04:20에 등록했습니다."
