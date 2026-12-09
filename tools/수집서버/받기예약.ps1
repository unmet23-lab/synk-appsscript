<#
수집 서버 받기 예약(2026-12-03, docs/수집서버_24시간_설계.md 6-11) — PC가 켜져 있는 동안 30분마다 tools/수집서버/받기.cjs를
창 없이 돌려, 수집 서버(예비 노드) exports/에서 아직 받지 않은 공모 보고서 · PATH · 콘텐츠 글 · 라디오 소재 · 오리진 벤치마킹을 PC 일이 읽는 자리에 둔다.
공모 지도 갱신(09:30 · 15:30 · 21:00), PATH 원천(03:30 · 15:30), 초보 · 수요 원천(07:30 · 13:30 · 18:30)은 받아 둔 파일을 읽는다. 그 일들이 모두
30분에 돌아서, 받기는 그 5분 앞인 매시 25분 · 55분에 돈다(02:00 · 14:00 서버 정보 회차가 늦게 끝나도 03:30 · 15:30 앞에 받는다).
코드는 운영 사본(tools/운영사본.js, origin/master만 따라감)의 것을 tools/숨김실행.py로 돌린다. 마지막 출력은
<공용 git 폴더>/synk-숨김실행/수집서버-받기.log에 남는다. pwsh 7로 돌린다.

  pwsh -NoProfile -File tools/수집서버/받기예약.ps1           미리 보기(아무것도 바꾸지 않는다)
  pwsh -NoProfile -File tools/수집서버/받기예약.ps1 -Apply    등록(같은 이름의 다른 작업이 있으면 멈춘다)
  pwsh -NoProfile -File tools/수집서버/받기예약.ps1 -Remove   지움(이 스크립트가 등록한 작업만)

뿌리 작업 폴더(\)의 이 이름만 찾고 바꾼다. 같은 이름의 작업이 있으면 이 스크립트가 등록한 작업일 때만 덮거나 지운다(Test-OwnedTask).
#>
param([switch]$Apply, [switch]$Remove)
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')

$name = 'SYNK 수집 서버 받기'
$taskFolder = '\'
# 이 스크립트가 등록한 작업의 표식(작업 설명 끝에 둔다). 실행 파일을 치운 뒤에도 작업에 남아, 등록한 작업인지 알아보는 데 쓴다.
$marker = '[synk-managed: collect-server-receive v1]'
$description = '수집 서버(예비 노드) exports/의 새 공모 보고서 · PATH · 콘텐츠 글 · 라디오 소재 · 오리진 벤치마킹을 PC 일이 읽는 자리로 받아 온다(읽기 전용 SSH, 서버에 쓰지 않음). tools/수집서버/받기예약.ps1 ' + $marker

# 이 스크립트가 등록하는 동작: synk-hidden-run.exe "<운영 사본>\tools\수집서버\받기.cjs" (없거나 SYNK_HIDDEN_RUN_LEGACY=1이면
# <LOCALAPPDATA>\Python\pythoncore-3.14-64\pythonw.exe -X utf8 -B "<운영 사본>\tools\숨김실행.py" "<운영 사본>\tools\수집서버\받기.cjs"),
# 작업 폴더 <운영 사본>\tools\수집서버.
function Get-ExpectedAction([string]$Ops, [string]$LocalAppData) {
  $worker = Join-Path $Ops 'tools\수집서버\받기.cjs'
  $pyExe = Join-Path $LocalAppData 'Python\pythoncore-3.14-64\pythonw.exe'
  $rustExe = Join-Path $LocalAppData 'SYNK\hidden-run\synk-hidden-run.exe'
  $resolved = Resolve-SynkHiddenRunAction -RepoRoot $Ops -ScriptPath $worker -PythonwPath $pyExe -HiddenRunExe $rustExe
  [pscustomobject]@{
    Mode = $resolved.Mode
    Execute = $resolved.Execute
    Arguments = $resolved.Arguments
    PythonExecute = $pyExe
    RustExe = $rustExe
    Runner = $resolved.LegacyLauncher
    Worker = $worker
    WorkingDirectory = Split-Path $worker -Parent
  }
}

# 등록하는 동작의 인자: Rust 모드는 "<Worker>", 레거시 Python 모드는 -X utf8 -B와 두 스크립트의 전체 경로.
function Get-TaskArguments($Expected) {
  if ($Expected.PSObject.Properties['Mode'] -and $Expected.Mode -eq 'rust' -and $Expected.PSObject.Properties['Arguments']) {
    return $Expected.Arguments
  }
  '-X utf8 -B "{0}" "{1}"' -f $Expected.Runner, $Expected.Worker
}

# 두 경로가 같은 곳인가: 전체 경로끼리만 견주고(상대 경로는 같은 곳으로 보지 않는다) 대소문자와 빗금 꼴은 가리지 않는다.
# 파일이 있는지는 보지 않는다.
function Test-SamePath([string]$Path, [string]$Expected) {
  if (-not $Path -or -not $Expected -or -not [IO.Path]::IsPathFullyQualified($Path)) { return $false }
  try {
    return [string]::Equals([IO.Path]::GetFullPath($Path), [IO.Path]::GetFullPath($Expected), [StringComparison]::OrdinalIgnoreCase)
  } catch { return $false }
}

# 작업 인자를 pythonw가 받는 낱말 목록으로 나눈다(Windows 명령줄 규칙). 빈칸 · 탭으로 나누되 큰따옴표 안의 빈칸은 잇고,
# 큰따옴표 앞의 역빗금은 둘을 하나로 읽으며, 따옴표 안의 "" 는 따옴표 글자 하나다. 따옴표 조각과 바로 붙은 글은 한 낱말이다
# ("…\받기.cjs"-백업.cjs는 …\받기.cjs-백업.cjs 한 낱말).
function Split-TaskArguments([string]$Text) {
  $words = [Collections.Generic.List[string]]::new()
  $n = $Text.Length
  $i = 0
  while ($true) {
    while ($i -lt $n -and ($Text[$i] -eq [char]' ' -or $Text[$i] -eq [char]"`t")) { $i++ }
    if ($i -ge $n) { break }
    $word = [Text.StringBuilder]::new()
    $quoted = $false
    while ($i -lt $n) {
      $ch = $Text[$i]
      if (-not $quoted -and ($ch -eq [char]' ' -or $ch -eq [char]"`t")) { break }
      if ($ch -eq [char]'\') {
        $k = 0
        while ($i + $k -lt $n -and $Text[$i + $k] -eq [char]'\') { $k++ }
        if ($i + $k -lt $n -and $Text[$i + $k] -eq [char]'"') {
          [void]$word.Append([char]'\', [int][Math]::Floor($k / 2))
          $i += $k
          if ($k % 2 -eq 1) { [void]$word.Append([char]'"'); $i++ }
        } else {
          [void]$word.Append([char]'\', $k)
          $i += $k
        }
        continue
      }
      if ($ch -eq [char]'"') {
        if ($quoted -and $i + 1 -lt $n -and $Text[$i + 1] -eq [char]'"') { [void]$word.Append([char]'"'); $i += 2; continue }
        $quoted = -not $quoted
        $i++
        continue
      }
      [void]$word.Append($ch)
      $i++
    }
    $words.Add($word.ToString())
  }
  return ,$words.ToArray()
}

# 이 스크립트가 등록한 작업인가: 뿌리 작업 폴더의 이 이름이고, 설명이 표식으로 끝나고(뒤에 글을 덧붙인 작업은 사람이 손댄 것으로 본다), 동작이 하나이며 그 실행기 · 인자 · 작업 폴더가
# Get-ExpectedAction과 정확히 같을 때만이다. 인자는 낱말로 나눠 -X utf8 -B와 두 스크립트를 하나하나 전체 경로로 견주므로,
# 부분만 같은 작업(…\받기.cjs-백업.cjs를 부름, 인자를 덧붙임, 다른 실행기 · 작업 폴더)은 남의 작업이다.
# 파일이 지금 있는지는 보지 않으므로 운영 사본이나 Python을 치운 뒤에도 -Remove로 지울 수 있다.
function Test-OwnedTask($Task, $Expected) {
  if (-not $Task -or $Task.TaskPath -ne $taskFolder -or $Task.TaskName -ne $name) { return $false }
  if (-not ([string]$Task.Description).EndsWith($marker, [StringComparison]::Ordinal)) { return $false }
  $acts = @($Task.Actions)
  if ($acts.Count -ne 1) { return $false }
  $words = Split-TaskArguments ([string]$acts[0].Arguments)
  $pyExe = if ($Expected.PSObject.Properties['PythonExecute'] -and $Expected.PythonExecute) { $Expected.PythonExecute } else { $Expected.Execute }
  $rustExe = if ($Expected.PSObject.Properties['RustExe']) { $Expected.RustExe } else { $null }
  $isPython = $words.Count -eq 5 -and $words[0] -ceq '-X' -and $words[1] -ceq 'utf8' -and $words[2] -ceq '-B' -and
    (Test-SamePath $words[3] $Expected.Runner) -and (Test-SamePath $words[4] $Expected.Worker) -and
    (Test-SamePath ([string]$acts[0].Execute) $pyExe)
  $isRust = [bool]$rustExe -and $words.Count -eq 1 -and
    (Test-SamePath $words[0] $Expected.Worker) -and
    (Test-SamePath ([string]$acts[0].Execute) $rustExe)
  return ($isPython -or $isRust) -and
    (Test-SamePath ([string]$acts[0].WorkingDirectory) $Expected.WorkingDirectory)
}

# 시험은 이 파일을 점(.)으로 불러 위 값($name · $taskFolder · $description)과 함수를 가짜 작업 객체로 쓴다. 그때는 아래를 돌지 않는다
# (예약을 읽지도 바꾸지도 않는다).
if ($MyInvocation.InvocationName -eq '.') { return }

# 견줄 동작은 운영 사본 가리킴과 LOCALAPPDATA로만 정한다(실행 파일이 있는지는 등록 · 미리 보기에서만 본다).
$codeRepo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$common = & git -C $codeRepo rev-parse --path-format=absolute --git-common-dir
if ($LASTEXITCODE -ne 0 -or -not $common) { throw 'git 공용 폴더를 못 찾았다' }
$opsFile = Join-Path ([IO.Path]::GetFullPath($common)) 'synk-ops-path'
$existing = Get-ScheduledTask -TaskPath $taskFolder -TaskName $name -ErrorAction SilentlyContinue
if (-not (Test-Path -LiteralPath $opsFile)) {
  if ($Remove -and -not $existing) { "없음: $name"; return }
  throw "운영 사본 가리킴이 없어 등록할 동작을 정할 수 없다(node tools/운영사본.js로 먼저 만든다): $opsFile"
}
$ops = [IO.Path]::GetFullPath((Get-Content -LiteralPath $opsFile -Raw).Trim())
$expected = Get-ExpectedAction -Ops $ops -LocalAppData $env:LOCALAPPDATA
if ($existing -and -not (Test-OwnedTask $existing $expected)) { throw "같은 이름의 다른 작업이 등록되어 있다(이 스크립트가 등록한 동작이 아니다): $name" }

if ($Remove) {
  if ($existing) { Unregister-ScheduledTask -TaskPath $taskFolder -TaskName $name -Confirm:$false; "지움: $name" } else { "없음: $name" }
  return
}

# 등록 · 미리 보기에만 실행 파일이 있는지 본다.
$required = if ($expected.Mode -eq 'rust') { @($expected.Execute, $expected.Worker) } else { @($expected.Runner, $expected.Worker, $expected.Execute) }
foreach ($p in $required) { if (-not (Test-Path -LiteralPath $p)) { throw "없다: $p" } }
$arguments = Get-TaskArguments $expected

$plan = [ordered]@{ 작업 = $name; 실행 = $expected.Execute; 인자 = $arguments; 폴더 = $expected.WorkingDirectory; 주기 = '30분(매시 25분 · 55분, PC가 켜져 있을 때, 놓친 회차는 켜지면 한 번)'; 이미있음 = [bool]$existing }
if (-not $Apply) { $plan; '미리 보기만 했다. 등록은 -Apply'; return }

$action = New-ScheduledTaskAction -Execute $expected.Execute -Argument $arguments -WorkingDirectory $expected.WorkingDirectory
$trigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddMinutes(25)) -RepetitionInterval (New-TimeSpan -Minutes 30)
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $description
Register-ScheduledTask -TaskPath $taskFolder -TaskName $name -InputObject $task -Force:$([bool]$existing) | Out-Null
Get-ScheduledTaskInfo -TaskPath $taskFolder -TaskName $name | Select-Object TaskName, NextRunTime, LastTaskResult
