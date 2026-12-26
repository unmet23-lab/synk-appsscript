# 홈페이지 문의 답장 30분 예약(PC, 2026-12-12). Windows PowerShell 5.1 또는 PowerShell 7에서 이 사용자로 로그인한 채 돌린다.
#   powershell -File tools/문의답장/예약설치.ps1            미리 보기(무엇을 걸지 보인다, 바꾸지 않음)
#   powershell -File tools/문의답장/예약설치.ps1 -Apply     「SYNK 문의 답장」을 30분마다 숨김 실행으로 건다
#   powershell -File tools/문의답장/예약설치.ps1 -Remove    그 예약을 지운다
# 운영 사본(%LOCALAPPDATA%\synk\ops\SYNK-appsscript)의 tools/문의답장/cli.mjs 동기화 --실행을 돌린다.
#   답할 문의마다 카본으로 초안을 써서 운영 승인함에 올리고, 승인 결정이 남은 카드(견적 답장, 메일 중계가 꺼져 있던 답장)만 보낸다(승인 없는 발송 없음). 보통 답장은 누르는 순간 회사 서버가 보낸다.
# 같은 이름의 남의 예약은 덮지 않는다. 이 PC의 시간대가 한국 표준시가 아니면 걸지 않는다(영업 팔로업 예약설치.ps1과 같은 소유 검사).
[CmdletBinding()]
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'SYNK 문의 답장'
$marker = '[synk-managed: inquiry-reply v1]'
# LOCALAPPDATA가 비어 있는 세션에서도 이 사용자의 로컬 앱 폴더로 운영 사본 자리를 잡는다(12회차 카본 E)
$localAppBase = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [Environment]::GetFolderPath('LocalApplicationData') }
if (-not $localAppBase) { throw 'Cannot find the local application data folder' }
$ops = Join-Path $localAppBase 'synk/ops/SYNK-appsscript'
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/문의답장/cli.mjs'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$currentUser = $identity.Name
$currentSid = $identity.User.Value
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -cne $marker) { throw "Another task already uses this name: $name" }
# 같은 마커라도 다른 Windows 사용자가 등록했거나 우리 스크립트를 돌리지 않는 작업이면 덮지도 지우지도 않는다(-Apply · -Remove 모두, GC8)
#   ① Principal.UserId를 SID로 정규화해 지금 사용자 SID와 견준다(DOMAIN\User · User · SID 꼴 모두)
#   ② Author가 비어 있지 않으면 같은 방식으로 지금 사용자여야 한다
#   ③ Actions가 모두 운영 사본의 문의답장 cli.mjs를 실행해야 한다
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
# 운영 사본의 cli.mjs만 우리 스크립트다(이 스크립트가 놓인 작업 사본 자리는 허용하지 않는다)
function ConvertTo-NormalPath([string]$p) {
    if (-not $p) { return $null }
    try { $full = [System.IO.Path]::GetFullPath($p) } catch { return $null }
    return ($full -replace '\\', '/').TrimEnd('/')
}
$opsCli = ConvertTo-NormalPath $script
$opsLauncher = ConvertTo-NormalPath $launcher
$opsRustExe = if ($localAppBase) { ConvertTo-NormalPath (Join-Path $localAppBase 'SYNK/hidden-run/synk-hidden-run.exe') } else { $null }
$runtimes = @('pythonw.exe', 'python.exe', 'node.exe')
# 작업 인자 문자열 → 낱말(큰따옴표로 묶은 칸은 한 낱말, 따옴표는 뗀다). 따옴표 칸 뒤에 빈칸 없이 글이 붙었거나("경로"동기화) 낱말 가운데 따옴표가 있으면
# Windows가 나누는 낱말과 달라지니 나누지 않고 $null을 돌려준다(그런 작업은 우리 작업으로 보지 않는다, 11회차 GPT)
function Split-ActionArguments([string]$s) {
    # 따옴표 앞의 역슬래시(\")는 Windows가 그 따옴표를 글자로 읽게 하는 표시라 이 함수의 낱말 나누기와 달라진다. 그런 인자는 나누지 않는다(12회차 GPT)
    if ([string]$s -match '\\"') { return $null }
    # 낱말 사이 구분은 빈칸과 탭만 본다. Windows 명령줄은 줄 바꿈 없는 빈칸(U+00A0) 같은 다른 빈칸 글자로 낱말을 나누지 않는다(13회차 GPT)
    if ([string]$s -notmatch '^[ \t]*(?:(?:"[^"]*"|[^ \t"]+)(?:[ \t]+|$))*$') { return $null }
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($m in [regex]::Matches([string]$s, '"([^"]*)"|([^ \t"]+)')) {
        if ($m.Groups[1].Success) { $out.Add($m.Groups[1].Value) } else { $out.Add($m.Groups[2].Value) }
    }
    return ,$out.ToArray()
}
# 절대 경로(드라이브 글자와 구분자로 시작하거나 \\서버 꼴)만 견준다. 상대 경로는 작업의 시작 폴더 기준으로 풀려 이 설치기가 푼 경로와 다른 파일을
# 가리킬 수 있으니 우리 작업으로 보지 않는다(12회차 GPT)
function Test-FullPath([string]$p) { return [bool]([string]$p -match '^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])') }
function Test-SamePath([string]$a, [string]$b) {
    if (-not (Test-FullPath $a)) { return $false }
    $x = ConvertTo-NormalPath $a
    return [bool]($x -and $b -and ($x -ieq $b))
}
# GA15: 실행 파일이 실제 런타임이고, 인자가 우리 실행 꼴과 정규화 경로로 정확히 맞을 때만 우리 작업이다
#   python(w).exe [-X utf8] [-B] <운영 숨김실행.py> [--한도 N] <운영 cli.mjs> 동기화 --실행
#   node.exe <운영 cli.mjs> 동기화 --실행
#   임의 실행 파일의 더미 인수로 운영 경로를 넣은 작업, 다른 옵션(--check, -c 등)이나 다른 인자로 cli.mjs를 부르는 작업은 우리 작업이 아니다(12-14 GPT GD5)
function Test-OurActionLine([string]$execute, [string]$arguments) {
    $exe = ([string]$execute).Trim().Trim('"')
    if (-not $exe) { return $false }
    # 양끝을 뗀 뒤에도 따옴표나 경로에 쓸 수 없는 글자가 남으면 우리 작업이 아니다(Windows PowerShell 5.1의 경로 함수가 멈추지 않게, 13회차 카본 F4)
    if ($exe -match '["<>|\x00-\x1f]') { return $false }
    if ($opsRustExe -and (Test-SamePath $exe $opsRustExe)) {
        $t = Split-ActionArguments $arguments
        if ($null -eq $t) { return $false }
        $i = 0
        $seenLimit = $false
        $seenNode = $false
        while ($i -lt $t.Count -and $t[$i].StartsWith('-')) {
            if ($t[$i] -ceq '--한도' -and -not $seenLimit -and $i + 1 -lt $t.Count -and $t[$i + 1] -match '^\d+$') {
                $seenLimit = $true; $i += 2; continue
            }
            # node.exe 자리는 꼴(절대 경로의 node.exe)만 본다. Node를 올리거나 옮겨 옛 경로가 없어져도 우리 작업으로 알아보고 고쳐 쓴다(12-12 카본 B4)
            if ($t[$i] -ceq '--노드' -and -not $seenNode -and $i + 1 -lt $t.Count -and $t[$i + 1] -match '(?i)^(?:[A-Za-z]:[\\/]|\\\\)(?:.*[\\/])?node\.exe$') {
                $seenNode = $true; $i += 2; continue
            }
            return $false
        }
        return [bool]($t.Count -eq ($i + 3) -and (Test-SamePath $t[$i] $opsCli) -and $t[$i + 1] -ceq '동기화' -and $t[$i + 2] -ceq '--실행')
    }
    # 파이썬과 노드 실행 파일도 절대 경로일 때만 본다. 상대 경로나 이름만 있으면 작업의 시작 폴더나 PATH로 풀려 다른 실행 파일일 수 있다(13회차 GPT)
    if (-not (Test-FullPath $exe)) { return $false }
    $leaf = [System.IO.Path]::GetFileName($exe).ToLowerInvariant()
    if ($runtimes -notcontains $leaf) { return $false }
    $t = Split-ActionArguments $arguments
    if ($null -eq $t) { return $false }
    $i = 0
    if ($leaf -eq 'python.exe' -or $leaf -eq 'pythonw.exe') {
        # 파이썬 옵션은 숨김 실행기가 쓰는 두 가지(-X utf8, -B)만 받는다
        $seenX = $false
        $seenB = $false
        while ($i -lt $t.Count -and $t[$i].StartsWith('-')) {
            if ($t[$i] -ceq '-X' -and -not $seenX -and $i + 1 -lt $t.Count -and $t[$i + 1] -ceq 'utf8') { $seenX = $true; $i += 2; continue }
            if ($t[$i] -ceq '-B' -and -not $seenB) { $seenB = $true; $i += 1; continue }
            return $false
        }
        if ($i -ge $t.Count -or -not (Test-SamePath $t[$i] $opsLauncher)) { return $false }
        $i += 1
        if ($i + 1 -lt $t.Count -and $t[$i] -ceq '--한도' -and $t[$i + 1] -match '^\d+$') { $i += 2 }
        return [bool]($t.Count -eq ($i + 3) -and (Test-SamePath $t[$i] $opsCli) -and $t[$i + 1] -ceq '동기화' -and $t[$i + 2] -ceq '--실행')
    }
    if ($leaf -eq 'node.exe') {
        # node.exe는 옵션 없이 운영 cli.mjs 동기화 --실행만 우리 작업이다(--check처럼 문의 답장을 돌리지 않는 실행을 우리 것으로 보지 않게)
        return [bool]($t.Count -eq 3 -and (Test-SamePath $t[0] $opsCli) -and $t[1] -ceq '동기화' -and $t[2] -ceq '--실행')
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
    if (-not $ourAction) { throw "The task '$name' does not run the SYNK inquiry reply script; not changing it." }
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
$resolved = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 1800 -ScriptArgs '동기화 --실행'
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
    Write-Output "Preview: $name every 30 minutes"
    Write-Output "  $execute $arguments"
    Write-Output "  (working directory $ops) — add -Apply to register."
    return
}
$action = New-ScheduledTaskAction -Execute $execute -Argument $arguments -WorkingDirectory $ops
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 40)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
Register-ScheduledTask -TaskPath '\' -TaskName $name -InputObject $task -Force:([bool]$existing) | Out-Null
Write-Output "Installed: $name"
