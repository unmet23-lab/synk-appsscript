[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Apply,
    [switch]$Remove,
    [string]$RepoRoot = ''
)

# 티스토리 카카오 간편로그인 세션 유지(tools/티스토리세션유지.js)를 매일 00:15 · 06:15 · 12:15 · 18:15에 돌리는 예약.
# 바깥 한도 240초(숨김실행.py) > 안쪽 합계 160초(aside host profiles 15초 + Aside 기동 25초 + 스크립트 120초). 작업 스케줄러 한도 10분.
# Aside를 detached: true 분리 자식으로 기동하므로 Job Object 종료 정리를 쓰는 synk-hidden-run.exe 대신 숨김실행.py를 유지한다.
# 아무 스위치도 없으면 미리보기다. -Apply일 때만 등록하고, -Remove일 때만 지운다.

$ErrorActionPreference = 'Stop'
if ($Apply -and $Remove) { throw '-Apply와 -Remove는 함께 쓸 수 없다' }
$TaskName = 'SYNK 티스토리 세션 유지'
$Times = @('00:15', '06:15', '12:15', '18:15')

if (-not $RepoRoot) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
    if (Test-Path -LiteralPath (Join-Path $ops 'tools\티스토리세션유지.js')) { $RepoRoot = $ops }
    else { $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path }
} else { $RepoRoot = [System.IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoRoot)) }
$script = Join-Path $RepoRoot 'tools\티스토리세션유지.js'
$hidden = Join-Path $RepoRoot 'tools\숨김실행.py'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $TaskName -ErrorAction SilentlyContinue

if ($Remove) {
    if ($DryRun) { Write-Output "[DryRun] Would remove: $TaskName"; exit 0 }
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $TaskName -Confirm:$false; Write-Output "Removed: $TaskName" }
    else { Write-Output "Not installed: $TaskName" }
    exit 0
}

$python = $null
$candidate = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
if (Test-Path -LiteralPath $candidate) { $python = $candidate }
else {
    $found = Get-Command pythonw.exe -ErrorAction SilentlyContinue
    if ($found) { $python = $found.Source }
}
$pathNode = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
# 숨김실행.py는 C:\Program Files\nodejs\node.exe만 쓴다 — 없으면 conhost + PATH의 node.exe로 넘어간다(GC7). 둘 다 없으면 등록하지 않는다.
if ($python -and -not (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe')) {
    $python = $null
    if ($Apply -and -not ($pathNode -and (Test-Path -LiteralPath $pathNode))) { throw '숨김실행.py가 쓰는 C:\Program Files\nodejs\node.exe도 PATH의 node.exe도 없다' }
}
if ($python) {
    $exe = $python
    $arguments = '-X utf8 -B "{0}" --한도 240 "{1}"' -f $hidden, $script
} else {
    $node = $pathNode
    if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
    $exe = Join-Path $env:WINDIR 'System32\conhost.exe'
    $arguments = '--headless "{0}" "{1}"' -f $node, $script
}

if ($DryRun -or -not $Apply) {
    Write-Output "[DryRun] $TaskName (daily $($Times -join ', '), limit 10 min, hidden limit 240 s, IgnoreNew)"
    Write-Output "         `"$exe`" $arguments"
    Write-Output "미리보기다. 등록하려면 -Apply, 지우려면 -Remove. 저장소: $RepoRoot"
    exit 0
}

# 등록 직전 확인: 실행 파일 · 숨김 실행기(파이썬 경로일 때) · 진입점이 실제로 있어야 한다.
if (-not (Test-Path -LiteralPath $exe)) { throw "실행 파일이 없다: $exe" }
if ($python -and -not (Test-Path -LiteralPath $hidden)) { throw "숨김실행.py가 없다: $hidden" }
if (-not $python -and -not (Test-Path -LiteralPath $node)) { throw "node.exe가 없다: $node" }
if (-not (Test-Path -LiteralPath $script)) { throw "티스토리세션유지.js가 없다: $script" }
$triggers = @($Times | ForEach-Object { New-ScheduledTaskTrigger -Daily -At ([datetime]::ParseExact($_, 'HH:mm', $null)) })
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $RepoRoot
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew
$task = New-ScheduledTask -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Description 'SYNK Tistory Kakao session keepalive (no password, no captcha bypass).'
Register-ScheduledTask -TaskPath '\' -TaskName $TaskName -InputObject $task -Force | Out-Null
Write-Output "Installed: $TaskName (daily $($Times -join ', '), workdir $RepoRoot)"
