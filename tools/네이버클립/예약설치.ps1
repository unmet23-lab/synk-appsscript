<#
  네이버 클립 영구 자동화 예약 설치
    - SYNK 네이버 클립 카드삽입 : 매일 19:12  node tools/네이버클립/카드삽입.js
    - SYNK 네이버 클립 주간예약 : 매주 월·목 15:30  node tools/네이버클립/자동예약.js
  실행 로그는 <저장소>/.tmp/naver-clip-auto/<작업>_<날짜>.log 에 날짜별로 쌓인다.

  사용:
    powershell -ExecutionPolicy Bypass -File tools/네이버클립/예약설치.ps1 -DryRun   # 등록할 내용만 보여 준다
    powershell -ExecutionPolicy Bypass -File tools/네이버클립/예약설치.ps1           # 등록(같은 이름은 덮어씀)
    powershell -ExecutionPolicy Bypass -File tools/네이버클립/예약설치.ps1 -Remove   # 두 작업 지우기
    -RepoRoot <경로> 로 운영 사본을 직접 지정할 수 있다(기본: 이 스크립트 기준 저장소 루트).
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$Remove,
  [string]$RepoRoot = ''
)
$ErrorActionPreference = 'Stop'

if (-not $RepoRoot) {
  $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}
if (-not (Test-Path (Join-Path $RepoRoot 'tools\네이버클립\카드삽입.js'))) {
  throw "저장소 루트에서 tools\네이버클립\카드삽입.js를 찾지 못했습니다: $RepoRoot"
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
$logDir = Join-Path $RepoRoot '.tmp\naver-clip-auto'

function New-RunCommand([string]$script, [string]$tag, [string]$extraArgs = '') {
  # cmd 한 줄: 날짜별 로그 파일에 표준 출력과 오류를 함께 덧붙인다.
  $log = "$logDir\${tag}_%date:~0,4%%date:~5,2%%date:~8,2%.log"
  $tail = if ($extraArgs) { " $extraArgs" } else { '' }
  return "/c chcp 65001 >nul & if not exist `"$logDir`" mkdir `"$logDir`" & cd /d `"$RepoRoot`" & `"$node`" `"$script`"$tail >> `"$log`" 2>&1"
}

$tasks = @(
  @{
    Name    = 'SYNK 네이버 클립 카드삽입'
    Script  = 'tools\네이버클립\카드삽입.js'
    Args    = ''
    Tag     = 'card'
    Trigger = { New-ScheduledTaskTrigger -Daily -At '19:12' }
    When    = '매일 19:12'
  },
  @{
    Name    = 'SYNK 네이버 클립 주간예약'
    Script  = 'tools\네이버클립\자동예약.js'
    Args    = '--제작포함'
    Tag     = 'schedule'
    Trigger = { New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Thursday -At '15:30' }
    When    = '매주 월·목 15:30'
  }
)

foreach ($t in $tasks) {
  $arg = New-RunCommand $t.Script $t.Tag $t.Args
  if ($Remove) {
    if ($DryRun) { Write-Host "[드라이런] 지울 작업: $($t.Name)"; continue }
    if (Get-ScheduledTask -TaskName $t.Name -ErrorAction SilentlyContinue) {
      Unregister-ScheduledTask -TaskName $t.Name -Confirm:$false
      Write-Host "지움: $($t.Name)"
    } else {
      Write-Host "없음: $($t.Name)"
    }
    continue
  }
  if ($DryRun) {
    Write-Host "[드라이런] $($t.Name) · $($t.When)"
    Write-Host "           cmd.exe $arg"
    continue
  }
  $action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $arg -WorkingDirectory $RepoRoot
  $trigger = & $t.Trigger
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $t.Name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
  Write-Host "등록: $($t.Name) · $($t.When) · 로그 $logDir"
}
