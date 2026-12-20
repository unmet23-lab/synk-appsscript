# 현재 사용자의 운영 사본에서 두 초안만 준비한다. -DryRun은 설치와 제거 모두 변경 없이 표시한다.
[CmdletBinding()]
param([switch]$DryRun, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$tasks = @(
    @{ Name = 'SYNK 책 주간업데이트 초안'; File = '주간업데이트초안.mjs'; Args = '초안 --실행'; When = '매주 일요일 22:00'; Weekly = $true },
    @{ Name = 'SYNK 책 주문코드 초안'; File = '주문코드초안.mjs'; Args = '--실행'; When = '매시간'; Weekly = $false }
)
$marker = '[synk-managed: book-drafts v1]'
if ($DryRun) {
    $verb = if ($Remove) { '제거' } else { '설치' }
    foreach ($item in $tasks) {
        Write-Output ("{0} {1} ({2}) node tools/책자동화/{3} {4}" -f $verb,$item.Name,$item.When,$item.File,$item.Args)
    }
    return
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $Remove) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
    . (Join-Path $PSScriptRoot '../lib/숨김실행찾기.ps1')
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 55)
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
    $script = Join-Path $ops ('tools/책자동화/' + $item.File)
    if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw "운영 사본을 확인하세요. $script" }
    $hidden = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 3000 -ScriptArgs $item.Args
    foreach ($file in @($hidden.Execute, $hidden.Launcher)) {
        if (-not $file -or -not (Test-Path -LiteralPath $file -PathType Leaf)) { throw '숨김 실행기를 확인하세요.' }
    }
    $action = New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $ops
    if ($item.Weekly) {
        $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '22:00'
    } else {
        $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
    }
    $task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
    Register-ScheduledTask -TaskPath '\' -TaskName $item.Name -InputObject $task -Force:([bool]$old) | Out-Null
    Write-Output "$($item.Name) $($item.When)"
}
