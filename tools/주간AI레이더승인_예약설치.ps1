# 운영 사본만 예약한다. 미리보기와 제거는 운영 사본 없이도 가능하다.
[CmdletBinding()]
param([switch]$DryRun, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$marker = '[synk-managed: weekly-radar-approval v1]'
$tasks = @(
    @{ Name = 'SYNK 주간AI레이더 승인올리기'; Args = '올리기 --실행 --json'; When = '매주 일요일 23:20'; Sunday = $true },
    @{ Name = 'SYNK 주간AI레이더 승인반영'; Args = '반영 --실행 --json'; When = '매주 월요일 07:30'; Sunday = $false }
)
if ($DryRun) {
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $verb = if ($Remove) { '제거' } else { '설치' }
    foreach ($item in $tasks) {
        Write-Output ("{0} {1} ({2}, 한도 600초) node tools/주간AI레이더승인.mjs {3}" -f $verb,$item.Name,$item.When,$item.Args)
    }
    return
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $Remove) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
    $script = Join-Path $ops 'tools/주간AI레이더승인.mjs'
    if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw "운영 사본을 확인하세요. $script" }
    . (Join-Path $PSScriptRoot 'lib/숨김실행찾기.ps1')
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 600)
    $principal = New-ScheduledTaskPrincipal -UserId $user.Name -LogonType Interactive -RunLevel Limited
}
foreach ($item in $tasks) {
    $old = Get-ScheduledTask -TaskPath '\' -TaskName $item.Name -ErrorAction SilentlyContinue
    if ($old -and ($old.Description -cne $marker -or $old.Principal.UserId -notin @($user.Name,$user.User.Value,$env:USERNAME))) {
        throw "다른 예약과 이름이 겹칩니다. $($item.Name)"
    }
    if ($Remove) {
        if ($old) { Unregister-ScheduledTask -TaskPath '\' -TaskName $item.Name -Confirm:$false }
        continue
    }
    $hidden = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 600 -ScriptArgs $item.Args
    foreach ($file in @($hidden.Execute, $hidden.Launcher)) {
        if (-not $file -or -not (Test-Path -LiteralPath $file -PathType Leaf)) { throw '숨김 실행기를 확인하세요.' }
    }
    $action = New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $ops
    if ($item.Sunday) {
        $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '23:20'
    } else {
        $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At '07:30'
    }
    $task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
    Register-ScheduledTask -TaskPath '\' -TaskName $item.Name -InputObject $task -Force:([bool]$old) | Out-Null
    Write-Output "$($item.Name) $($item.When)"
}
