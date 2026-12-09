[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Apply,
    [switch]$Remove,
    [string]$Only = '',
    [string]$RepoRoot = ''
)

# Claude 로컬 예약(tools/클로드예약/목록.json의 local-rotate)을 Windows 작업 스케줄러에 등록 · 삭제한다.
# 아무 스위치도 없으면 미리보기다. -Apply일 때만 등록하고, -Remove일 때만 지운다.
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\클로드예약\예약설치.ps1            (미리보기)
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\클로드예약\예약설치.ps1 -Apply     (등록)
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\클로드예약\예약설치.ps1 -Remove -Only synk-daily-threads
#
# 첫 설치 안전 연동: -Apply로 등록하는 작업의 정본(<상태>\skills\<id>\SKILL.md)이 아직 없으면 상태 폴더에
# restored-<id>.flag(pending-migration <ISO>)를 남겨, 이관.js --실행 전에 우연히 돈 회차가 실패 경보 없이 disabled로 끝나게 한다.
# 이관.js --실행이 앱 스텁 교체 직후 이 파일을 지워 한 번에 켠다. 정본이 이미 있으면 건드리지 않는다.
# 상태 폴더 권한은 여기서 바꾸지 않는다 — 이관.js가 ensurePrivateDir로 본인 전용으로 잠근다.

$ErrorActionPreference = 'Stop'
if ($Apply -and $Remove) { throw '-Apply와 -Remove는 함께 쓸 수 없다' }
if ($Only -and $Only -notmatch '^[a-z0-9-]+$') { throw "-Only 형식: $Only" }
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')

if (-not $RepoRoot) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
    if (Test-Path -LiteralPath (Join-Path $ops 'tools\클로드예약\실행.js')) { $RepoRoot = $ops }
    else { $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path }
} else { $RepoRoot = [System.IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoRoot)) }
$runner = Join-Path $RepoRoot 'tools\클로드예약\실행.js'
$hidden = Join-Path $RepoRoot 'tools\숨김실행.py'
$catalogPath = Join-Path $RepoRoot 'tools\클로드예약\목록.json'
if (-not (Test-Path -LiteralPath $catalogPath)) { throw "목록.json이 없다: $catalogPath" }
$catalog = Get-Content -LiteralPath $catalogPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($catalog.schema -ne 'synk-claude-sched/v1') { throw "목록 schema가 다르다: $($catalog.schema)" }

$deprecatedIds = @()
if ($catalog.deprecatedIds) {
    foreach ($did in @($catalog.deprecatedIds)) {
        $ds = [string]$did
        if ($ds -notmatch '^[a-z0-9-]+$') { throw "deprecatedIds 형식: $ds" }
        $deprecatedIds += $ds
    }
}

$tasks = @($catalog.tasks | Where-Object { $_.mode -eq 'local-rotate' })
$deprecatedRemove = @()
if ($Only) {
    $tasks = @($tasks | Where-Object { $_.id -eq $Only })
    if ($tasks.Count -eq 0) {
        if ($Remove -and ($deprecatedIds -contains $Only)) {
            $deprecatedRemove = @($Only)
        } else {
            throw "목록에 없는 local-rotate id: $Only"
        }
    }
} elseif (-not $Remove) {
    # 전체 설치(-Apply) · 미리보기에서는 목록.json deprecatedIds(예: 구 origin-build)에 남은 옛 Windows 예약도 정리 대상으로 잡는다(P1-16 · P3-1).
    $deprecatedRemove = @($deprecatedIds)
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
$rustProbe = Resolve-SynkHiddenRunAction -RepoRoot $RepoRoot -ScriptPath $runner -LimitSeconds 3600 -PythonwPath ([string]$python) -NodePath $nodePathForRust
$launchMode = $rustProbe.Mode
if ($launchMode -eq 'rust') {
    if ($Apply -and -not ($hasDefaultWinNode -or ($pathNode -and (Test-Path -LiteralPath $pathNode -PathType Leaf)))) {
        throw 'synk-hidden-run.exe가 쓸 C:\Program Files\nodejs\node.exe도 PATH의 node.exe도 없다'
    }
} else {
    # 숨김실행.py는 C:\Program Files\nodejs\node.exe만 쓴다 — 없으면 conhost + node.exe로 넘어간다(GB7). 둘 다 없으면 등록하지 않는다.
    if (-not $python -or -not $hasDefaultWinNode) {
        $launchMode = 'conhost'
        $python = $null
        if ($Apply -and -not ($node -and (Test-Path -LiteralPath $node -PathType Leaf))) { throw '숨김실행.py가 쓰는 C:\Program Files\nodejs\node.exe도 PATH의 node.exe도 없다' }
    }
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name

# 상태 폴더 — SYNK_CLAUDE_SCHED_DIR > %LOCALAPPDATA%\synk\claude-sched (tools/클로드예약/lib/공통.js defaultStateDir와 같다)
if ($env:SYNK_CLAUDE_SCHED_DIR) { $stateDir = [System.IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($env:SYNK_CLAUDE_SCHED_DIR)) }
else { $stateDir = Join-Path $env:LOCALAPPDATA 'synk\claude-sched' }

if ($Apply) {
    # 등록 직전 확인: 진입점 · 실행 파일 · 숨김 실행기(파이썬 경로일 때)가 실제로 있어야 한다.
    if (-not (Test-Path -LiteralPath $runner)) { throw "실행.js가 없다: $runner" }
    if ($launchMode -eq 'rust') {
        if (-not (Test-Path -LiteralPath $rustProbe.Execute)) { throw "synk-hidden-run.exe가 없다: $($rustProbe.Execute)" }
    } elseif ($launchMode -eq 'python') {
        if (-not (Test-Path -LiteralPath $python)) { throw "pythonw.exe가 없다: $python" }
        if (-not (Test-Path -LiteralPath $hidden)) { throw "숨김실행.py가 없다: $hidden" }
    } else {
        if (-not (Test-Path -LiteralPath $node)) { throw "node.exe가 없다: $node" }
        $conhost = Join-Path $env:WINDIR 'System32\conhost.exe'
        if (-not (Test-Path -LiteralPath $conhost)) { throw "conhost.exe가 없다: $conhost" }
    }
}

foreach ($t in $tasks) {
    $id = [string]$t.id
    if ($id -notmatch '^[a-z0-9-]+$') { throw "id 형식: $id" }
    $name = [string]$t.taskName
    $timeoutMin = [int]$t.timeoutMin
    # 바깥 한도(숨김실행) = 작업 한도 + 60분(슬롯 기다림 45분 + 정리 몫 15분, 실행.js OUTER_EXTRA_MIN · hardDeadlineMs와 맞춤).
    # 작업 스케줄러 한도는 그보다 5분 길게.
    $timeoutSec = ($timeoutMin + 60) * 60
    $limitMin = $timeoutMin + 65
    if ($launchMode -eq 'rust' -or $launchMode -eq 'python') {
        $resolved = Resolve-SynkHiddenRunAction -RepoRoot $RepoRoot -ScriptPath $runner -LimitSeconds $timeoutSec -ScriptArgs $id -PythonwPath ([string]$python) -NodePath $nodePathForRust
        $exe = $resolved.Execute
        $arguments = $resolved.Arguments
    } else {
        $exe = Join-Path $env:WINDIR 'System32\conhost.exe'
        $arguments = '--headless "{0}" "{1}" {2}' -f $node, $runner, $id
    }

    $times = @($t.schedule.times)
    $triggers = @()
    foreach ($tm in $times) {
        if ($tm -notmatch '^([01]\d|2[0-3]):[0-5]\d$') { throw "$id 시각 형식: $tm" }
        $at = [datetime]::ParseExact($tm, 'HH:mm', $null)
        if ($t.schedule.type -eq 'daily') {
            $triggers += New-ScheduledTaskTrigger -Daily -At $at
        } elseif ($t.schedule.type -eq 'weekly') {
            $days = @($t.schedule.days | ForEach-Object { [System.DayOfWeek]$_ })
            $triggers += New-ScheduledTaskTrigger -Weekly -DaysOfWeek $days -At $at
        } else { throw "$id schedule.type: $($t.schedule.type)" }
    }
    $when = if ($t.schedule.type -eq 'weekly') { "weekly $(@($t.schedule.days) -join ',') $($times -join ',')" } else { "daily $($times -join ',')" }
    $existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue

    if ($Remove) {
        if ($DryRun) { Write-Output "[DryRun] Would remove: $name"; continue }
        if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
        else { Write-Output "Not installed: $name" }
        continue
    }
    if ($DryRun -or -not $Apply) {
        Write-Output "[DryRun] $name ($when, limit $limitMin min, hidden limit $timeoutSec s, IgnoreNew, group $($t.concurrencyGroup))"
        Write-Output "         `"$exe`" $arguments"
        continue
    }

    if (-not (Test-Path -LiteralPath $exe)) { throw "실행 파일이 없다: $exe" }
    if ($launchMode -eq 'python' -and -not (Test-Path -LiteralPath $hidden)) { throw "숨김실행.py가 없다: $hidden" }
    if (-not (Test-Path -LiteralPath $runner)) { throw "실행.js가 없다: $runner" }

    # 정본이 아직 없으면(이관 전) 원복 정지 파일로 우연한 회차를 조용히 막는다. 이미 있으면 정본 · 정지 파일 모두 건드리지 않는다.
    # skillFrom(origin-build 2트랙)이면 그 id의 정본을 함께 쓴다.
    $skillId = if ($t.skillFrom) { [string]$t.skillFrom } else { $id }
    if ($skillId -notmatch '^[a-z0-9-]+$') { throw "skillFrom 형식: $skillId" }
    $canon = Join-Path $stateDir (Join-Path 'skills' (Join-Path $skillId 'SKILL.md'))
    $restoredFlag = Join-Path $stateDir "restored-$id.flag"
    if (-not (Test-Path -LiteralPath $canon) -and -not (Test-Path -LiteralPath $restoredFlag)) {
        if (-not (Test-Path -LiteralPath $stateDir)) { New-Item -ItemType Directory -Path $stateDir -Force | Out-Null }
        $stamp = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
        [System.IO.File]::WriteAllText($restoredFlag, "pending-migration $stamp`n", (New-Object System.Text.UTF8Encoding($false)))
        Write-Output "Pending migration flag: restored-$id.flag (이관.js --실행이 지운다)"
    }

    $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $RepoRoot
    $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes $limitMin) -MultipleInstances IgnoreNew
    $task = New-ScheduledTask -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Description "SYNK Claude scheduled task $id via opus worker account rotation ($when)."
    Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force | Out-Null
    Write-Output "Installed: $name ($when)"
}

foreach ($did in $deprecatedRemove) {
    $dname = "SYNK 클로드예약 $did"
    $dexisting = Get-ScheduledTask -TaskPath '\' -TaskName $dname -ErrorAction SilentlyContinue
    if ($Remove) {
        if ($DryRun) { Write-Output "[DryRun] Would remove deprecated: $dname"; continue }
        if ($dexisting) { Unregister-ScheduledTask -TaskPath '\' -TaskName $dname -Confirm:$false; Write-Output "Removed deprecated: $dname" }
        else { Write-Output "Not installed (deprecated): $dname" }
    } elseif ($DryRun -or -not $Apply) {
        if ($dexisting) { Write-Output "[DryRun] Would remove deprecated: $dname" }
    } elseif ($Apply) {
        if ($dexisting) { Unregister-ScheduledTask -TaskPath '\' -TaskName $dname -Confirm:$false; Write-Output "Removed deprecated: $dname" }
    }
}
if (($DryRun -or -not $Apply) -and -not $Remove) { Write-Output "미리보기다. 등록하려면 -Apply, 지우려면 -Remove. 저장소: $RepoRoot" }
if ($Apply) { Write-Output "다음 단계: node tools\클로드예약\이관.js --실행 (앱 예약을 정지 스텁으로 바꾸고 상태 폴더를 본인 전용으로 잠근다)" }
