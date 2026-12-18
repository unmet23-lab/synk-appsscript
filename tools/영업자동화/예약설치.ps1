# 영업 팔로업 매일 예약(PC). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/영업자동화/예약설치.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/영업자동화/예약설치.ps1 -Apply     「SYNK 영업 팔로업」을 매일 19:00(한국 시간)에 숨김실행.py로 건다
#   powershell -File tools/영업자동화/예약설치.ps1 -Remove    그 예약을 지운다
#   powershell -File tools/영업자동화/예약설치.ps1 -Outreach [-Apply | -Remove]
#       12-14 첫 연락 묶음: 「SYNK 첫 연락 묶음」을 매일 08:30부터 30분마다 21:30까지 건다(cli.mjs 첫연락 --실행).
#       그날 첫 회차가 묶음을 만들고, 나머지 회차는 승인함에서 받은 결정만 처리한다. 승인한 카드만 회사 메일로 나간다.
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/영업자동화/cli.mjs 동기화 --실행을 돌린다(AI 0토큰, 메일 발송 없음).
# 같은 이름의 남의 예약은 덮지 않는다. 이 PC의 시간대가 한국 표준시가 아니면 걸지 않는다.
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove, [switch]$Outreach)
$ErrorActionPreference = 'Stop'
$name = if ($Outreach) { 'SYNK 첫 연락 묶음' } else { 'SYNK 영업 팔로업' }
$marker = if ($Outreach) { '[synk-managed: sales-outreach v1]' } else { '[synk-managed: sales-followup v1]' }
$scriptArgs = if ($Outreach) { '첫연락 --실행' } else { '동기화 --실행' }
$ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/영업자동화/cli.mjs'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$currentUser = $identity.Name
$currentSid = $identity.User.Value
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
# 같은 마커라도 다른 Windows 사용자가 등록했거나 우리 스크립트를 돌리지 않는 작업이면 덮지도 지우지도 않는다(-Apply · -Remove 모두, GC8)
#   ① Principal.UserId를 SID로 정규화해 지금 사용자 SID와 견준다(DOMAIN\User · User · SID 꼴 모두)
#   ② Author가 비어 있지 않으면 같은 방식으로 지금 사용자여야 한다
#   ③ Actions가 모두 운영 사본의 영업자동화 cli.mjs(또는 팔로업예약.ps1)를 실행해야 한다
function Resolve-Sid([string]$value) {
    $v = ([string]$value).Trim()
    if (-not $v) { return $null }
    if ($v -match '^S-1-[0-9-]+$') { return $v.ToUpperInvariant() }
    try { return ([Security.Principal.NTAccount]$v).Translate([Security.Principal.SecurityIdentifier]).Value.ToUpperInvariant() } catch { return $null }
}
# GB9: SID 문자열이 지금 사용자 SID와 같거나 정확히 DOMAIN\User가 같을 때, 또는 이름을 SID로 풀었을 때 그 SID가 같을 때만 지금 사용자다
#   (이름을 SID로 풀었는데 다른 계정이면 짧은 이름이 같아도 지금 사용자가 아니다 — 짧은 이름 폴백은 쓰지 않는다)
function Test-CurrentUser([string]$value) {
    $v = ([string]$value).Trim()
    if (-not $v) { return $false }
    if (($v -ieq $currentSid) -or ($v -ieq $currentUser)) { return $true }
    $sid = Resolve-Sid $v
    if ($sid) { return [bool]($sid -ieq $currentSid) }
    return $false
}
# GB10 · GA15: 운영 사본의 cli.mjs · 팔로업예약.ps1만 우리 스크립트다(이 스크립트가 놓인 작업 사본 자리는 허용하지 않는다)
function ConvertTo-NormalPath([string]$p) {
    if (-not $p) { return $null }
    try { $full = [System.IO.Path]::GetFullPath($p) } catch { return $null }
    return ($full -replace '\\', '/').TrimEnd('/')
}
$opsCli = ConvertTo-NormalPath $script
$opsFollowupPs1 = ConvertTo-NormalPath (Join-Path $ops 'tools/영업자동화/팔로업예약.ps1')
$opsLauncher = ConvertTo-NormalPath $launcher
$localAppBase = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [Environment]::GetFolderPath('LocalApplicationData') }
$opsRustExe = if ($localAppBase) { ConvertTo-NormalPath (Join-Path $localAppBase 'SYNK/hidden-run/synk-hidden-run.exe') } else { $null }
$ourPaths = @($opsCli, $opsFollowupPs1) | Where-Object { $_ } | Select-Object -Unique
$runtimes = @('pythonw.exe', 'python.exe', 'node.exe', 'powershell.exe', 'pwsh.exe')
# 작업 인자 문자열 → 낱말(큰따옴표로 묶은 칸은 한 낱말, 따옴표는 뗀다)
function Split-ActionArguments([string]$s) {
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($m in [regex]::Matches([string]$s, '"([^"]*)"|(\S+)')) {
        if ($m.Groups[1].Success) { $out.Add($m.Groups[1].Value) } else { $out.Add($m.Groups[2].Value) }
    }
    return ,$out.ToArray()
}
function Test-SamePath([string]$a, [string]$b) {
    $x = ConvertTo-NormalPath $a
    return [bool]($x -and $b -and ($x -ieq $b))
}
# GA15: 실행 파일이 실제 런타임이고, 인자가 우리 실행 꼴과 정규화 경로로 정확히 맞을 때만 우리 작업이다
#   python(w).exe [-X 값 · -B …] <운영 숨김실행.py> [--한도 N] <운영 cli.mjs> …
#   node.exe [--옵션 …] <운영 cli.mjs> …
#   powershell.exe · pwsh.exe [-NoProfile · -ExecutionPolicy 값 …] -File <운영 팔로업예약.ps1> …
#   임의 실행 파일의 더미 인수로 운영 경로를 넣은 작업은 우리 작업이 아니다
# 예약이 돌리는 명령(숨김실행 Rust 실행 꼴은 이 낱말까지 맞아야 우리 작업이다). 소유 판정 함수들 곁에 두어,
#   이 구간만 떼어 도는 시험(tests/hidden-run-installers.test.cjs)에서도 -Outreach가 없으면 기본 「동기화」로 읽힌다
$command = if ($Outreach) { '첫연락' } else { '동기화' }
function Test-OurActionLine([string]$execute, [string]$arguments) {
    $exe = ([string]$execute).Trim().Trim('"')
    if (-not $exe) { return $false }
    if ($opsRustExe -and (Test-SamePath $exe $opsRustExe)) {
        $t = Split-ActionArguments $arguments
        $i = 0
        $seenLimit = $false
        $seenNode = $false
        while ($i -lt $t.Count -and $t[$i].StartsWith('-')) {
            if ($t[$i] -ceq '--한도' -and -not $seenLimit -and $i + 1 -lt $t.Count -and $t[$i + 1] -match '^\d+$') {
                $seenLimit = $true; $i += 2; continue
            }
            if ($t[$i] -ceq '--노드' -and -not $seenNode -and $i + 1 -lt $t.Count -and $t[$i + 1] -match '(?i)^(?:[A-Za-z]:[\\/]|\\\\)(?:.*[\\/])?node\.exe$' -and (Test-Path -LiteralPath $t[$i + 1] -PathType Leaf)) {
                $seenNode = $true; $i += 2; continue
            }
            return $false
        }
        return [bool]($t.Count -eq ($i + 3) -and (Test-SamePath $t[$i] $opsCli) -and $t[$i + 1] -ceq $command -and $t[$i + 2] -ceq '--실행')
    }
    $leaf = [System.IO.Path]::GetFileName($exe).ToLowerInvariant()
    if ($runtimes -notcontains $leaf) { return $false }
    $t = Split-ActionArguments $arguments
    $i = 0
    if ($leaf -eq 'python.exe' -or $leaf -eq 'pythonw.exe') {
        while ($i -lt $t.Count -and $t[$i].StartsWith('-')) {
            if ($t[$i] -ceq '-c' -or $t[$i] -ceq '-m') { return $false }
            if ($t[$i] -ceq '-X' -or $t[$i] -ceq '-W') { $i += 2 } else { $i += 1 }
        }
        if ($i -ge $t.Count -or -not (Test-SamePath $t[$i] $opsLauncher)) { return $false }
        $i += 1
        if ($i + 1 -lt $t.Count -and $t[$i] -ceq '--한도' -and $t[$i + 1] -match '^\d+$') { $i += 2 }
        return [bool]($i -lt $t.Count -and (Test-SamePath $t[$i] $opsCli))
    }
    if ($leaf -eq 'node.exe') {
        while ($i -lt $t.Count -and $t[$i].StartsWith('-')) {
            if ($t[$i] -notmatch '^--[A-Za-z0-9-]+$' -or $t[$i] -match '^--(eval|print|require|import|loader|experimental-loader)$') { return $false }
            $i += 1
        }
        return [bool]($i -lt $t.Count -and (Test-SamePath $t[$i] $opsCli))
    }
    # powershell.exe · pwsh.exe
    while ($i -lt $t.Count) {
        $w = $t[$i]
        if ($w -ieq '-File') { return [bool]($i + 1 -lt $t.Count -and (Test-SamePath $t[$i + 1] $opsFollowupPs1)) }
        if ($w -match '^-(ExecutionPolicy|ep|WindowStyle)$') { $i += 2; continue }
        if ($w -match '^-(NoProfile|NonInteractive|NoLogo|Sta|Mta)$') { $i += 1; continue }
        return $false
    }
    return $false
}
function Test-OurAction($task) {
    $actions = @($task.Actions)
    if ($actions.Count -lt 1) { return $false }
    $opsNormal = ConvertTo-NormalPath $ops
    foreach ($a in $actions) {
        if (-not (Test-OurActionLine ([string]$a.Execute) ([string]$a.Arguments))) { return $false }
        if (-not (Test-SamePath ([string]$a.WorkingDirectory) $opsNormal)) { return $false }
    }
    return $true
}
if ($existing) {
    $owner = [string]$existing.Principal.UserId
    $ownerSid = Resolve-Sid $owner
    $sameUser = (Test-CurrentUser $owner) -or ($ownerSid -and ($ownerSid -ieq $currentSid))
    if (-not $sameUser) { throw "The task '$name' belongs to another Windows user ($owner); not changing it." }
    $author = [string]$existing.Author
    $sameAuthor = (-not $author.Trim()) -or (Test-CurrentUser $author)
    if (-not $sameAuthor) { throw "The task '$name' was registered by another account ($author); not changing it." }
    $ourAction = Test-OurAction $existing
    if (-not $ourAction) { throw "The task '$name' does not run the SYNK sales follow-up script; not changing it." }
}
if ($Remove) {
    if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false; Write-Output "Removed: $name" }
    else { Write-Output "Not installed: $name" }
    return
}
$tz = [System.TimeZoneInfo]::Local
if ($tz.BaseUtcOffset -ne [TimeSpan]::FromHours(9)) { throw "This PC is not on Korea Standard Time (UTC+09:00): $($tz.Id)" }
$helperPath = Join-Path (Split-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) -Parent) 'lib\숨김실행찾기.ps1'
if (-not (Test-Path -LiteralPath $helperPath -PathType Leaf)) { $helperPath = Join-Path $ops 'tools\lib\숨김실행찾기.ps1' }
. $helperPath
# 첫 연락은 그날 첫 회차가 고칠 점이 달린 카드를 웹 카본으로 다시 쓰고, 웹 한 번이 최대 73분 걸린다(tools/lib/카본웹먼저.js).
#   그래서 12-18 다시 켜며 숨김 실행 한도를 90분, 작업 제한을 100분으로 늘렸다. 팔로업은 AI를 쓰지 않아 30분 그대로다.
$limitSeconds = if ($Outreach) { 5400 } else { 1800 }
$taskLimitMinutes = if ($Outreach) { 100 } else { 40 }
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds $limitSeconds -ScriptArgs $scriptArgs
if ($resolved.Mode -eq 'python') {
    if (-not (Test-SynkHiddenRunRegularFile -Path $resolved.Execute)) { throw "pythonw.exe not found: $($resolved.Execute)" }
    foreach ($f in @($resolved.Launcher, $script)) {
        if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "Missing file in the operations copy: $f" }
    }
} else {
    foreach ($f in @($resolved.Execute, $script)) {
        if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "Missing required file: $f" }
    }
}
$execute = $resolved.Execute
$arguments = $resolved.Arguments
if (-not $Apply) {
    if ($Outreach) { Write-Output "Preview: $name daily from 08:30 KST, every 30 minutes until 21:30" }
    else { Write-Output "Preview: $name daily at 19:00 KST" }
    Write-Output "  $execute $arguments"
    Write-Output "  (working directory $ops) — add -Apply to register."
    return
}
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
if ($Outreach) {
    # 매일 08:30에 시작해 30분마다 13시간(21:30까지) 되풀이한다. 겹치면 새 회차를 건너뛴다(MultipleInstances IgnoreNew)
    $trigger = New-ScheduledTaskTrigger -Daily -At '08:30'
    $trigger.Repetition = (New-ScheduledTaskTrigger -Once -At '08:30' -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration (New-TimeSpan -Hours 13)).Repetition
} else {
    $trigger = New-ScheduledTaskTrigger -Daily -At '19:00'
}
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
# 첫 연락은 놓친 회차를 밤늦게 몰아 돌리지 않는다(30분마다 도는 반복이 다음 회차를 맡는다)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable:(-not $Outreach) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes $taskLimitMinutes)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
