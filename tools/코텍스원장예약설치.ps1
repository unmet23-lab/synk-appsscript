[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$Uninstall,
    [switch]$Status,
    [string]$RepoRoot = ''
)

# SYNK CORTEX 고유 엔진 학습 원장 예약 세 개를 등록 · 조회 · 제거한다(트랙 3, 2026-12-12).
#   SYNK 코텍스 원장드레인  매시간 :55   node tools/원장드레인.mjs --json         (보낼 스풀이나 자격이 없으면 조용히 0으로 건너뛴다, 12-12)
#   SYNK 코텍스 주간증류    매주 일요일 04:00   node tools/고유엔진주간증류.mjs --json  (자격이 없으면 드라이런으로 집계만)
#   SYNK 코텍스 원장스크럽  매일 04:15, 16:15   node tools/원장스크럽검증.mjs --json --서버동기화
# 콘솔 창이 뜨지 않게 pythonw + tools/숨김실행.py로 부른다(허깅페이스예약설치.ps1 · 티스토리세션예약설치.ps1과 같은 방식).
# pythonw나 C:\Program Files\nodejs\node.exe가 없으면 conhost --headless + PATH의 node.exe로 넘어간다.
# 저장소는 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)에 도구가 있으면 그것을, 없으면 이 스크립트의 저장소를 쓴다.
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\코텍스원장예약설치.ps1 [-WhatIf]
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\코텍스원장예약설치.ps1 -Uninstall [-WhatIf]
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\코텍스원장예약설치.ps1 -Status

$ErrorActionPreference = 'Stop'
if ($Uninstall -and $Status) { throw '-Uninstall과 -Status는 함께 쓸 수 없다' }

$Tasks = @(
    [pscustomobject]@{ Name = 'SYNK 코텍스 원장드레인'; Script = 'tools\원장드레인.mjs'; Limit = 280; Minutes = 10; Kind = 'Hourly'; At = '00:55'; Description = 'SYNK CORTEX ledger spool drain to Supabase every hour at :55 (no AI, no secrets in logs).' },
    [pscustomobject]@{ Name = 'SYNK 코텍스 주간증류'; Script = 'tools\고유엔진주간증류.mjs'; Limit = 600; Minutes = 15; Kind = 'Weekly'; At = '04:00'; Description = 'SYNK CORTEX weekly refinery: drain, expired bundle purge, per-engine readiness report every Sunday 04:00.' },
    [pscustomobject]@{ Name = 'SYNK 코텍스 원장스크럽'; Script = 'tools\원장스크럽검증.mjs'; Limit = 280; Minutes = 10; Kind = 'TwiceDaily'; At = '04:15'; Description = 'SYNK CORTEX ledger scrub and sovereign manifest refresh every 12 hours.' }
)

if ($Status) {
    foreach ($t in $Tasks) {
        $existing = Get-ScheduledTask -TaskPath '\' -TaskName $t.Name -ErrorAction SilentlyContinue
        if (-not $existing) { Write-Output "Not installed: $($t.Name)"; continue }
        $info = $existing | Get-ScheduledTaskInfo
        [pscustomobject]@{
            TaskName = $t.Name
            State = $existing.State
            NextRunTime = $info.NextRunTime
            LastRunTime = $info.LastRunTime
            LastTaskResult = $info.LastTaskResult
            Execute = $existing.Actions[0].Execute
            Arguments = $existing.Actions[0].Arguments
        } | Format-List
    }
    exit 0
}

if ($Uninstall) {
    foreach ($t in $Tasks) {
        $existing = Get-ScheduledTask -TaskPath '\' -TaskName $t.Name -ErrorAction SilentlyContinue
        if (-not $existing) { Write-Output "Not installed: $($t.Name)"; continue }
        if ($PSCmdlet.ShouldProcess($t.Name, 'Unregister-ScheduledTask')) {
            Unregister-ScheduledTask -TaskPath '\' -TaskName $t.Name -Confirm:$false
            Write-Output "Removed: $($t.Name)"
        }
    }
    exit 0
}

$evidenceScript = 'tools\폴백관측집계.mjs'
if (-not $RepoRoot) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk\ops\SYNK-appsscript'
    if ((Test-Path -LiteralPath (Join-Path $ops $evidenceScript) -PathType Leaf) -and -not ($Tasks | Where-Object { -not (Test-Path -LiteralPath (Join-Path $ops $_.Script) -PathType Leaf) })) { $RepoRoot = $ops }
    else { $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path }
} else { $RepoRoot = [System.IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoRoot)) }
$hidden = Join-Path $RepoRoot 'tools\숨김실행.py'

# 등록 전에 모든 대상 도구를 한 번에 확인한다 — 하나라도 없으면 어떤 예약도 건드리지 않고 멈춘다
$missing = @($Tasks | Where-Object { -not (Test-Path -LiteralPath (Join-Path $RepoRoot $_.Script) -PathType Leaf) } | ForEach-Object { $_.Script })
if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot $evidenceScript) -PathType Leaf)) { $missing += $evidenceScript }
if ($missing.Count -gt 0) { throw ("도구가 없다(예약을 하나도 등록하지 않음): " + ($missing -join ', ')) }

# Microsoft\WindowsApps 아래의 앱 실행 별칭(0바이트 스텁)은 진짜 Python이 아니므로 채택하지 않는다
function Test-RealPythonw([string]$Path) {
    if (-not $Path) { return $false }
    if ($Path -like '*\Microsoft\WindowsApps\*') { return $false }
    $item = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
    if (-not $item -or $item.PSIsContainer) { return $false }
    return ($item.Length -gt 0)
}
$python = $null
$candidate = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
if (Test-RealPythonw $candidate) { $python = $candidate }
else {
    foreach ($found in @(Get-Command pythonw.exe -All -CommandType Application -ErrorAction SilentlyContinue)) {
        if (Test-RealPythonw $found.Source) { $python = $found.Source; break }
    }
}
$pathNode = $null
$foundNode = Get-Command node.exe -ErrorAction SilentlyContinue
if ($foundNode) { $pathNode = $foundNode.Source }
# 숨김실행.py는 C:\Program Files\nodejs\node.exe만 쓴다 — 없으면 conhost + PATH의 node.exe로 넘어간다.
if ($python -and -not (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe')) { $python = $null }
if ($python -and -not (Test-Path -LiteralPath $hidden)) { $python = $null }
$node = $pathNode
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }

if (-not $python -and -not (Test-Path -LiteralPath $node)) { throw "node.exe가 없다: $node" }

$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
foreach ($t in $Tasks) {
    $script = Join-Path $RepoRoot $t.Script
    if ($python) {
        $exe = $python
        $arguments = '-X utf8 -B "{0}" --한도 {1} "{2}" --json' -f $hidden, $t.Limit, $script
    } else {
        $exe = Join-Path $env:WINDIR 'System32\conhost.exe'
        $arguments = '--headless "{0}" "{1}" --json' -f $node, $script
    }
    if ($t.Name -eq 'SYNK 코텍스 원장스크럽') { $arguments += ' --서버동기화' }
    # 같은 예약에서 별도 프로세스로 실행한다. 스크럽의 관리 자격을 서버로 보내지 않는다.
    $actions = @($arguments)
    if ($t.Kind -eq 'TwiceDaily') {
        $collector = Join-Path $RepoRoot $evidenceScript
        $actions += $arguments.Replace($script, $collector).Replace(' --서버동기화', '')
    }
    $when = if ($t.Kind -eq 'Hourly') { "hourly at :55" }
        elseif ($t.Kind -eq 'TwiceDaily') { "every 12 hours from $($t.At)" }
        else { "weekly Sunday $($t.At)" }
    if (-not $PSCmdlet.ShouldProcess("$($t.Name) ($when): `"$exe`" $($actions -join ' | ')", 'Register-ScheduledTask')) { continue }
    if (-not (Test-Path -LiteralPath $exe)) { throw "실행 파일이 없다: $exe" }
    if (-not $python -and -not (Test-Path -LiteralPath $node)) { throw "node.exe가 없다: $node" }
    if (-not (Test-Path -LiteralPath $script)) { throw "도구가 없다: $script" }
    $at = [datetime]::ParseExact($t.At, 'HH:mm', $null)
    if ($t.Kind -eq 'Hourly') {
        $trigger = New-ScheduledTaskTrigger -Once -At $at -RepetitionInterval (New-TimeSpan -Hours 1)
    } elseif ($t.Kind -eq 'TwiceDaily') {
        $trigger = New-ScheduledTaskTrigger -Once -At $at -RepetitionInterval (New-TimeSpan -Hours 12)
    } else {
        $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At $at
    }
    $action = foreach ($commandArgs in $actions) {
        New-ScheduledTaskAction -Execute $exe -Argument $commandArgs -WorkingDirectory $RepoRoot
    }
    $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority 7 -ExecutionTimeLimit (New-TimeSpan -Minutes $t.Minutes)
    $task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $t.Description
    Register-ScheduledTask -TaskPath '\' -TaskName $t.Name -InputObject $task -Force | Out-Null
    Write-Output "Installed: $($t.Name) ($when, workdir $RepoRoot)"
}
exit 0
