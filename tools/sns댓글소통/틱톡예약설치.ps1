[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Apply,
    [switch]$Remove,
    [string]$RepoRoot = ''
)

# 틱톡 9개 채널 댓글 소통(tools/sns댓글소통/틱톡소통.js --실행 --작업실동기화)을 매일 8회(약 3시간 간격) 돌리는 Windows 예약.
# 매일 14:00 게시 · 월수금 17:30 라디오 · 21:00 스레드 Ego 시간대를 피해 00:55 · 03:55 · 06:55 · 09:55 · 12:55 · 16:15 · 20:10 · 22:55에 돈다.
# 바깥 한도 900초(숨김실행.py, 15분), 작업 스케줄러 한도 20분, IgnoreNew + OS 배타 잠금(tiktok-comment-auto.lock.sqlite).
# 비상 정지: SYNK_TIKTOK_COMMENT_AUTO=off (또는 SYNK_SNS_COMMENT_AUTO=off) 또는 -Remove.
# 아무 스위치도 없으면 미리보기다. -Apply일 때만 등록하고, -Remove일 때만 지운다.

$ErrorActionPreference = 'Stop'
if ($Apply -and $Remove) { throw '-Apply와 -Remove는 함께 쓸 수 없다' }
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')
$TaskName = 'SYNK 틱톡 댓글 소통'
$Times = @('00:55', '03:55', '06:55', '09:55', '12:55', '16:15', '20:10', '22:55')

if (-not $RepoRoot) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
    if (Test-Path -LiteralPath (Join-Path $ops 'tools\sns댓글소통\틱톡소통.js')) { $RepoRoot = $ops }
    else { $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path }
} else { $RepoRoot = [System.IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoRoot)) }
$script = Join-Path $RepoRoot 'tools\sns댓글소통\틱톡소통.js'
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
$defaultWinNode = 'C:\Program Files\nodejs\node.exe'
$hasDefaultWinNode = Test-Path -LiteralPath $defaultWinNode -PathType Leaf
$pathNodeCmd = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$pathNode = if ($pathNodeCmd) { $pathNodeCmd.Source } else { $null }
$node = if ($pathNode) { $pathNode } else { $defaultWinNode }
$nodePathForRust = if (-not $hasDefaultWinNode -and $pathNode) { $pathNode } else { '' }
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $RepoRoot -ScriptPath $script -LimitSeconds 900 -ScriptArgs '--실행 --작업실동기화' -PythonwPath ([string]$python) -NodePath $nodePathForRust
$launchMode = $resolved.Mode
if ($launchMode -eq 'rust') {
    if ($Apply -and -not ($hasDefaultWinNode -or ($pathNode -and (Test-Path -LiteralPath $pathNode -PathType Leaf)))) {
        throw 'synk-hidden-run.exe가 쓸 C:\Program Files\nodejs\node.exe도 PATH의 node.exe도 없다'
    }
    $exe = $resolved.Execute
    $arguments = $resolved.Arguments
} elseif ($python -and $hasDefaultWinNode) {
    $exe = $resolved.Execute
    $arguments = $resolved.Arguments
} else {
    # 숨김실행.py는 C:\Program Files\nodejs\node.exe만 쓴다 — 없으면 conhost + node.exe로 넘어간다. 둘 다 없으면 등록하지 않는다.
    $launchMode = 'conhost'
    if ($Apply -and -not ($node -and (Test-Path -LiteralPath $node -PathType Leaf))) { throw '숨김실행.py가 쓰는 C:\Program Files\nodejs\node.exe도 PATH의 node.exe도 없다' }
    $exe = Join-Path $env:WINDIR 'System32\conhost.exe'
    $arguments = '--headless "{0}" "{1}" --실행 --작업실동기화' -f $node, $script
}

if ($DryRun -or -not $Apply) {
    Write-Output "[DryRun] $TaskName (daily $($Times -join ', '), limit 20 min, hidden limit 900 s, IgnoreNew)"
    Write-Output "         `"$exe`" $arguments"
    Write-Output "미리보기다. 등록하려면 -Apply, 지우려면 -Remove. 저장소: $RepoRoot"
    exit 0
}

# 등록 직전 확인: 실행 파일 · 숨김 실행기(파이썬 경로일 때) · 진입점이 실제로 있어야 한다.
if (-not (Test-Path -LiteralPath $exe)) { throw "실행 파일이 없다: $exe" }
if ($launchMode -eq 'python' -and -not (Test-Path -LiteralPath $hidden)) { throw "숨김실행.py가 없다: $hidden" }
if ($launchMode -eq 'conhost' -and -not (Test-Path -LiteralPath $node)) { throw "node.exe가 없다: $node" }
if (-not (Test-Path -LiteralPath $script)) { throw "틱톡소통.js가 없다: $script" }
$triggers = @($Times | ForEach-Object { New-ScheduledTaskTrigger -Daily -At ([datetime]::ParseExact($_, 'HH:mm', $null)) })
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $RepoRoot
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
$task = New-ScheduledTask -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Description 'SYNK TikTok 9-channel comment auto-engagement via Ego (safe fail-closed, workspace sync).'
Register-ScheduledTask -TaskPath '\' -TaskName $TaskName -InputObject $task -Force | Out-Null
Write-Output "Installed: $TaskName (daily $($Times -join ', '), workdir $RepoRoot)"
