<#
SYNK 브리핑 라디오 자동 제작 예약(2026-12-05) — 월 · 수 · 금 17:30(한국 시각)에 tools/라디오제작/자동실행.mjs를 창 없이 돌려,
그날 받은 라디오 소재(GPT 07:30 · 그록 11:30 · Muse 16:00 수집 → 16:55 PC 수신)로 회차를 끝까지 만들고 @synkbrief에 비공개로 올린 뒤 무음 텔레그램으로 알린다.
공개 전환은 하지 않는다(초기 5편 자동 더빙 수동 검토).
코드는 운영 사본(tools/운영사본.js, origin/master만 따라감)의 것을 tools/숨김실행.py --한도 9600으로 돌린다. 마지막 출력은
<공용 git 폴더>/synk-숨김실행/라디오제작-자동실행.log에, 회차 결과는 <회차 폴더>/auto_result.json과 %LOCALAPPDATA%\synk\ops\logs\radio-auto-last.json에 남는다. pwsh 7로 돌린다.

  pwsh -NoProfile -File tools/라디오제작/자동예약.ps1           미리 보기(아무것도 바꾸지 않는다)
  pwsh -NoProfile -File tools/라디오제작/자동예약.ps1 -Apply    등록(같은 이름의 다른 작업이 있으면 멈춘다)
  pwsh -NoProfile -File tools/라디오제작/자동예약.ps1 -Remove   지움(이 스크립트가 등록한 작업만)
  -Days Monday,Wednesday,Friday -At 17:30                         요일과 시각을 바꿀 때

뿌리 작업 폴더(\)의 이 이름만 찾고 바꾼다. 같은 이름의 작업이 있으면 이 스크립트가 등록한 작업일 때만 덮거나 지운다(Test-OwnedTask).
#>
param([switch]$Apply, [switch]$Remove, [string[]]$Days = @('Monday', 'Wednesday', 'Friday'), [string]$At = '17:30')
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\숨김실행찾기.ps1')

$name = 'SYNK 브리핑 라디오 자동제작'
$taskFolder = '\'
$limitSec = '9600'
# 이 스크립트가 등록한 작업의 표식(작업 설명 끝에 둔다).
$marker = '[synk-managed: synkbrief-radio-auto v1]'
$description = '그날 받은 라디오 소재 카드로 SYNK 브리핑 라디오 회차를 무인 제작해 @synkbrief 유튜브에 비공개로 올리고 무음 텔레그램으로 알린다(공개 전환 없음). tools/라디오제작/자동예약.ps1 ' + $marker

# 이 스크립트가 등록하는 동작: synk-hidden-run.exe --한도 9600 "<운영 사본>\tools\라디오제작\자동실행.mjs"
# (없거나 SYNK_HIDDEN_RUN_LEGACY=1이면 <pythonw.exe> -X utf8 -B "<운영 사본>\tools\숨김실행.py" --한도 9600 "<운영 사본>\tools\라디오제작\자동실행.mjs"),
# 작업 폴더 <운영 사본>.
function Get-ExpectedAction([string]$Ops, [string]$LocalAppData, [string]$Python = $null) {
  $worker = Join-Path $Ops 'tools\라디오제작\자동실행.mjs'
  $pyExe = if ($Python) { $Python } else { Join-Path $LocalAppData 'Python\pythoncore-3.14-64\pythonw.exe' }
  $rustExe = Join-Path $LocalAppData 'SYNK\hidden-run\synk-hidden-run.exe'
  $resolved = Resolve-SynkHiddenRunAction -RepoRoot $Ops -ScriptPath $worker -LimitSeconds ([int]$limitSec) -PythonwPath $pyExe -HiddenRunExe $rustExe
  [pscustomobject]@{
    Mode = $resolved.Mode
    Execute = $resolved.Execute
    Arguments = $resolved.Arguments
    PythonExecute = $pyExe
    RustExe = $rustExe
    Runner = $resolved.LegacyLauncher
    Worker = $worker
    WorkingDirectory = $Ops
  }
}

# 등록하는 동작의 인자(Rust 3낱말 또는 레거시 Python 7낱말).
function Get-TaskArguments($Expected) {
  if ($Expected.PSObject.Properties['Mode'] -and $Expected.Mode -eq 'rust' -and $Expected.PSObject.Properties['Arguments']) {
    return $Expected.Arguments
  }
  '-X utf8 -B "{0}" --한도 {1} "{2}"' -f $Expected.Runner, $limitSec, $Expected.Worker
}

# 두 경로가 같은 곳인가: 전체 경로끼리만 견주고 대소문자와 빗금 꼴은 가리지 않는다. 파일이 있는지는 보지 않는다.
function Test-SamePath([string]$Path, [string]$Expected) {
  if (-not $Path -or -not $Expected -or -not [IO.Path]::IsPathFullyQualified($Path)) { return $false }
  try {
    return [string]::Equals([IO.Path]::GetFullPath($Path), [IO.Path]::GetFullPath($Expected), [StringComparison]::OrdinalIgnoreCase)
  } catch { return $false }
}

# 작업 인자를 pythonw가 받는 낱말 목록으로 나눈다(Windows 명령줄 규칙, tools/수집서버/받기예약.ps1과 같다).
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

# 이 스크립트가 등록한 작업인가: 뿌리 폴더의 이 이름이고, 설명이 표식으로 끝나고, 동작이 하나이며 실행기 · 인자 일곱 낱말
# (-X utf8 -B <Runner> --한도 9600 <Worker>) · 작업 폴더가 Get-ExpectedAction과 정확히 같을 때만이다.
function Test-OwnedTask($Task, $Expected) {
  if (-not $Task -or $Task.TaskPath -ne $taskFolder -or $Task.TaskName -ne $name) { return $false }
  if (-not ([string]$Task.Description).EndsWith($marker, [StringComparison]::Ordinal)) { return $false }
  $acts = @($Task.Actions)
  if ($acts.Count -ne 1) { return $false }
  $words = Split-TaskArguments ([string]$acts[0].Arguments)
  $pyExe = if ($Expected.PSObject.Properties['PythonExecute'] -and $Expected.PythonExecute) { $Expected.PythonExecute } else { $Expected.Execute }
  $rustExe = if ($Expected.PSObject.Properties['RustExe']) { $Expected.RustExe } else { $null }
  $isPython = $words.Count -eq 7 -and $words[0] -ceq '-X' -and $words[1] -ceq 'utf8' -and $words[2] -ceq '-B' -and
    (Test-SamePath $words[3] $Expected.Runner) -and $words[4] -ceq '--한도' -and $words[5] -ceq $limitSec -and
    (Test-SamePath $words[6] $Expected.Worker) -and
    (Test-SamePath ([string]$acts[0].Execute) $pyExe)
  $isRust = [bool]$rustExe -and $words.Count -eq 3 -and
    $words[0] -ceq '--한도' -and $words[1] -ceq $limitSec -and
    (Test-SamePath $words[2] $Expected.Worker) -and
    (Test-SamePath ([string]$acts[0].Execute) $rustExe)
  return ($isPython -or $isRust) -and
    (Test-SamePath ([string]$acts[0].WorkingDirectory) $Expected.WorkingDirectory)
}

# 시험은 이 파일을 점(.)으로 불러 위 값과 함수를 가짜 작업 객체로 쓴다. 그때는 아래를 돌지 않는다.
if ($MyInvocation.InvocationName -eq '.') { return }

$validDays = 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
$Days = @($Days | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
foreach ($d in $Days) { if ($validDays -notcontains $d) { throw "모르는 요일: $d (Monday ~ Sunday)" } }
if ($At -notmatch '^([01]?\d|2[0-3]):[0-5]\d$') { throw "-At은 HH:mm 꼴입니다: $At" }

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
# 정해진 Python이 없으면 PATH의 pythonw.exe를 쓴다.
$python = Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.14-64\pythonw.exe'
if (-not (Test-Path -LiteralPath $python)) { $found = Get-Command pythonw.exe -ErrorAction SilentlyContinue; if ($found) { $python = $found.Source } }
$expected = Get-ExpectedAction -Ops $ops -LocalAppData $env:LOCALAPPDATA -Python $python
if ($existing -and -not (Test-OwnedTask $existing $expected)) { throw "같은 이름의 다른 작업이 등록되어 있다(이 스크립트가 등록한 동작이 아니다): $name" }

if ($Remove) {
  if ($existing) { Unregister-ScheduledTask -TaskPath $taskFolder -TaskName $name -Confirm:$false; "지움: $name" } else { "없음: $name" }
  return
}

$required = if ($expected.Mode -eq 'rust') { @($expected.Execute, $expected.Worker) } else { @($expected.Runner, $expected.Worker, $expected.Execute) }
foreach ($p in $required) { if (-not (Test-Path -LiteralPath $p)) { throw "없다: $p" } }
$arguments = Get-TaskArguments $expected

$plan = [ordered]@{ 작업 = $name; 실행 = $expected.Execute; 인자 = $arguments; 폴더 = $expected.WorkingDirectory; 주기 = "매주 $($Days -join ', ') $At(PC가 켜져 있을 때, 놓친 회차는 켜지면 한 번, 최대 3시간)"; 이미있음 = [bool]$existing }
if (-not $Apply) { $plan; '미리 보기만 했다. 등록은 -Apply'; return }

$action = New-ScheduledTaskAction -Execute $expected.Execute -Argument $arguments -WorkingDirectory $expected.WorkingDirectory
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Days -At $At
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $description
Register-ScheduledTask -TaskPath $taskFolder -TaskName $name -InputObject $task -Force:$([bool]$existing) | Out-Null
Get-ScheduledTaskInfo -TaskPath $taskFolder -TaskName $name | Select-Object TaskName, NextRunTime, LastTaskResult
