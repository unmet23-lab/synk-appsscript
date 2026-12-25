param(
    [string]$BackupRoot = '',
    [string]$EvidenceRoot = '',
    # 이 id만 예약을 등록한다(설정 파일은 전부 쓴다). 11-09 복원 체계를 더할 때 다른 예약의 시작 시각을 건드리지 않으려고 넣었다.
    [string[]]$Only = @()
)
$ErrorActionPreference = 'Stop'
# 백업 대상(작업 폴더)·볼트·증거는 공용 작업본 기준이다. 운영 사본(tools/운영사본.js)에서 돌려도 도구 경로만 그 사본이고
# 대상은 공용 작업본 — 공용 git 폴더의 부모(10-22).
$codeRepo = Split-Path $PSScriptRoot -Parent
$common = & git -C $codeRepo rev-parse --path-format=absolute --git-common-dir 2>$null
$repo = if ($LASTEXITCODE -eq 0 -and $common -and (Split-Path $common -Leaf) -eq '.git') { [IO.Path]::GetFullPath((Split-Path $common -Parent)) } else { $codeRepo }
if (-not $BackupRoot) { $BackupRoot = Join-Path (Split-Path $repo -Parent) 'SYNK_원본창고' }
if (-not $EvidenceRoot) { $EvidenceRoot = Join-Path $repo '.tmp/backup-four-20261018/schedules' }
$root = [IO.Path]::GetFullPath($BackupRoot)
$dailyName = 'SYNK 매일 백업'
$daily = Get-ScheduledTask -TaskName $dailyName -ErrorAction SilentlyContinue
$pythonw = if ($daily) { $daily.Actions[0].Execute } else { (Get-Command pythonw.exe -ErrorAction Stop).Source }
$taskUser = if ($daily) { $daily.Principal.UserId } else { [Security.Principal.WindowsIdentity]::GetCurrent().Name }
$python = Join-Path (Split-Path $pythonw -Parent) 'python.exe'
$node = (Get-Command node -ErrorAction Stop).Source
$configFile = Join-Path $root 'backup-health-config.json'
$components = @(
    # afterBootMinutes: 켠 지 이만큼 안 됐으면 감싸개(backup-command.py)가 기다린다. 밤에 굳었다 켠 날 놓친 회차가 한꺼번에 시작해 노트북이 눌리지 않게(12-26).
    # 10-21 유호님 결정: GitHub 커밋 백업은 우선순위 5로 올리고 45분 오프셋으로 시작. 2026-12-02 OneDrive 백업 제거.
    @{ id='github'; taskName='SYNK GitHub 커밋 백업'; receipt='github-backup-status.json'; maxAgeHours=6; maxRunHours=0.4; intervalMinutes=120; taskPriority=5; startOffsetMinutes=45; scope='비공개 커밋의 전용 ref, 공개 미게시 이력의 암호화 보존'; command=@($node,(Join-Path $PSScriptRoot 'GitHub백업.cjs'),'--apply'); workingDirectory=$repo },
    @{ id='server'; taskName=$dailyName; receipt='backup-status.json'; maxAgeHours=36; maxRunHours=6; dailyTime='04:20'; scope='서버·DB 암호화 사본'; command=@($python,'-X','utf8','-B',(Join-Path $root '매일백업.py')); workingDirectory=$root },
    # 날마다 부르지만 이틀에 한 번만 돈다. 그날 매일 백업이 끝난 뒤에 이어서 돌아, 감시 기준은 72시간이다(12-24).
    @{ id='media'; taskName='SYNK 미디어 원본 백업'; receipt='media-backup-status.json'; maxAgeHours=72; maxRunHours=12; dailyTime='05:00'; scope='77yuhbs 20TB, 변경된 원본 새 버전 보존'; command=@($python,'-X','utf8','-B',(Join-Path $root '원본백업.py')); workingDirectory=$root },
    @{ id='archive'; taskName='SYNK 기존 Drive 보관 점검'; receipt='archive-audit-status.json'; maxAgeHours=192; maxRunHours=1; weeklyTime='14:00'; scope='unmet23 5TB 기존 보관 원본 무결성 확인'; command=@($python,'-X','utf8','-B',(Join-Path $root '기존보관점검.py')); workingDirectory=$root },
    # 3시간 주기, 회차 실행 한도 45분과 시작 여유 15분까지 성공 영수증을 기다린다.
    @{ id='workmethod'; installedAt='2026-11-09T10:36:52+00:00'; taskName='SYNK 작업 방식 백업'; receipt='상태/복원꾸러미/작업방식.json'; maxAgeHours=4; maxRunHours=0.75; intervalMinutes=180; startOffsetMinutes=10; afterBootMinutes=20; taskPriority=5; scope='메모·설정·스킬·문서를 비공개 GitHub와 두 드라이브로, 열쇠 암호문'; command=@($node,(Join-Path $PSScriptRoot '복원\작업방식.cjs')); workingDirectory=$repo },
    # 비공개 문서·창고 장부·작업 기록·릴리스 계보·대화 기록을 암호문 증분으로. 첫 회는 약 65GB라 몇 시간 걸린다(조각마다 끝나 끊겨도 이어진다). 휴대폰 핫스팟에서는 쉰다.
    @{ id='restorebundle'; installedAt='2026-11-09T10:36:52+00:00'; taskName='SYNK 복원 묶음 백업'; receipt='상태/복원꾸러미/묶음.json'; maxAgeHours=36; maxRunHours=12; dailyTime='02:00'; afterBootMinutes=120; scope='비공개 문서·창고 장부·작업 기록·릴리스 계보·대화 기록 암호문 증분'; command=@($python,'-X','utf8','-B',(Join-Path $PSScriptRoot '복원\암호묶음.py'),'전부'); workingDirectory=$repo }
)
$auxiliaryTasks = @(
    @{ id='gitarchive'; component='github'; taskName='SYNK Git 암호문 백업'; maxRunHours=3; scope='Git 변경 직후 암호화 이력·보호 소스의 Drive 전송과 재검증'; command=@($python,'-X','utf8','-B',(Join-Path $root 'Git보관백업.py')); workingDirectory=$root }
)
foreach ($item in $components + $auxiliaryTasks) {
    foreach ($required in @($item.command[0],($item.command | Where-Object { $_ -match '\.(cjs|py)$' }))) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Backup command missing: $required" }
    }
}
foreach ($required in @('backup-health.py','backup-command.py','backup-task-status.ps1','backup-notify.ps1','보존점검.cjs')) {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $required))) { throw "Backup helper missing: $required" }
}
New-Item -ItemType Directory -Path $EvidenceRoot -Force | Out-Null
$capture = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$oldConfig = if (Test-Path -LiteralPath $configFile) { Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json } else { $null }
if ($oldConfig) { Copy-Item -LiteralPath $configFile -Destination (Join-Path $EvidenceRoot "config-before-$capture.json") }
$oldWorkspaceCheck = @($oldConfig.additionalChecks | Where-Object { $_.id -eq 'workspace' }) | Select-Object -First 1
$additionalChecks = @(
    @{ id='workspace'; taskName=$dailyName; receipt='workspace-backup-status.json'; maxAgeHours=36; maxRunHours=6; installedAt=if ($oldWorkspaceCheck) { $oldWorkspaceCheck.installedAt } else { [DateTimeOffset]::UtcNow.ToString('o') }; scope='기존 일일 예약의 업무 문서·등록 첨부·조사 서버 상태 수집과 20TB 원격 대조' }
)
$config = @{ schemaVersion=1; installedAt=if ($oldConfig) { $oldConfig.installedAt } else { [DateTimeOffset]::UtcNow.ToString('o') }; updatedAt=[DateTimeOffset]::UtcNow.ToString('o'); components=$components; auxiliaryTasks=$auxiliaryTasks; additionalChecks=$additionalChecks }
$config | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath "$configFile.$capture.tmp" -Encoding utf8
Move-Item -LiteralPath "$configFile.$capture.tmp" -Destination $configFile -Force
$principal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel Limited
foreach ($item in $components + $auxiliaryTasks) {
    if ($Only.Count -and $item.id -notin $Only) { continue }
    $existing = Get-ScheduledTask -TaskName $item.taskName -ErrorAction SilentlyContinue
    if ($existing) { Export-ScheduledTask -TaskName $item.taskName | Set-Content -LiteralPath (Join-Path $EvidenceRoot "$($item.id)-before-$capture.xml") -Encoding utf8 }
    if ($item.id -eq 'server' -and $daily) { continue }
    $action = New-ScheduledTaskAction -Execute $pythonw -Argument "-X utf8 -B `"$(Join-Path $PSScriptRoot 'backup-command.py')`" --config `"$configFile`" --id $($item.id)" -WorkingDirectory $repo
    if ($item.intervalMinutes) {
        # GitHub(2시간)은 OneDrive(30분)보다 15분 늦게 시작해 둘이 같은 시각에 돌지 않게 한다(10-21 09:30 겹침에 24분 제한, 유호님 승인).
        $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes($(if ($item.startOffsetMinutes) { $item.startOffsetMinutes } else { 30 })) -RepetitionInterval (New-TimeSpan -Minutes $item.intervalMinutes)
        $logon = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
        $triggers = @($trigger,$logon)
    } elseif ($item.dailyTime) {
        $triggers = @(New-ScheduledTaskTrigger -Daily -At $item.dailyTime)
    } elseif ($item.weeklyTime) {
        $triggers = @(New-ScheduledTaskTrigger -Weekly -WeeksInterval 1 -DaysOfWeek Sunday -At $item.weeklyTime)
    } else {
        $triggers = @()
    }
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes ($item.maxRunHours*60+1)) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 30) -Priority $(if ($item.taskPriority) { $item.taskPriority } else { 7 })
    $registration = @{ TaskName=$item.taskName; Action=$action; Settings=$settings; Principal=$principal; Description=$item.scope; Force=$true }
    if ($triggers.Count) { $registration.Trigger=$triggers }
    Register-ScheduledTask @registration | Out-Null
}
if ($Only.Count) {
    # 새 예약만 더할 때는 감시 예약을 다시 만들지 않는다(설정 파일은 위에서 이미 썼다).
    @{ registeredAt=[DateTimeOffset]::UtcNow.ToString('o'); only=$Only } | ConvertTo-Json
    return
}
$monitorName = 'SYNK 백업 상태 확인'
$existing = Get-ScheduledTask -TaskName $monitorName -ErrorAction SilentlyContinue
if ($existing) { Export-ScheduledTask -TaskName $monitorName | Set-Content -LiteralPath (Join-Path $EvidenceRoot "monitor-before-$capture.xml") -Encoding utf8 }
$preservation = New-ScheduledTaskAction -Execute $pythonw -Argument "-X utf8 -B `"$(Join-Path $root '백업상태.py')`" --node `"$node`" --preservation-script `"$(Join-Path $PSScriptRoot '보존점검.cjs')`"" -WorkingDirectory $root
$health = New-ScheduledTaskAction -Execute $pythonw -Argument "-X utf8 -B `"$(Join-Path $PSScriptRoot 'backup-health.py')`" --root `"$root`" --notify" -WorkingDirectory $repo
$monitorMinutes = 180
# 한 회차가 아침 점검(tools/아침점검설치.ps1의 $DailyAt 09:00) 10분 전에 돌게 시작 시각을 08:50에 고정한다(12-05). 설치 시각에서 2분 뒤로
# 두었더니 07:02 · 10:02에 돌아, 아침 점검이 07시쯤 끝나는 04:20 매일 백업을 하루 늦게 보고 되살리기도 두 시간 묵은 상태로 골랐다.
# 지난 시각이면 Windows가 거기서 3시간씩 더한 다음 차례(02:50 · 05:50 · 08:50 · 11:50 …)부터 돌린다.
$monitorAnchor = '08:50'
$trigger = New-ScheduledTaskTrigger -Once -At ([datetime]::ParseExact($monitorAnchor, 'HH:mm', $null)) -RepetitionInterval (New-TimeSpan -Minutes $monitorMinutes)
$logon = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 4) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $monitorName -Action @($preservation,$health) -Trigger @($trigger,$logon) -Settings $settings -Principal $principal -Description 'Four-store receipts, disabled/missed schedules, integrity and Windows failure/recovery notifications; no AI.' -Force | Out-Null
$result = @{ registeredAt=[DateTimeOffset]::UtcNow.ToString('o'); backupTasks=@($components | ForEach-Object { $_.taskName }); auxiliaryTasks=@($auxiliaryTasks | ForEach-Object { $_.taskName }); monitorTask=$monitorName; monitorMinutes=$monitorMinutes; dailyServerScheduleUnchanged=[bool]$daily; startedByInstaller=$false }
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $EvidenceRoot 'installed.json') -Encoding utf8
$result | ConvertTo-Json -Depth 5
