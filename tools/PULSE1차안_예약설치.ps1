# 운영 사본만 예약한다. 미리보기와 제거는 운영 사본 없이도 가능하다.
[CmdletBinding()]
param([switch]$DryRun, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$marker = '[synk-managed: pulse-first-draft v1]'
$tasks = @(
    @{ Name = 'SYNK PULSE 1차안 자동준비'; Args = '자동준비 --실행 --최대 2 --json'; When = '매시간' }
)
if ($DryRun) {
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $verb = if ($Remove) { '제거' } else { '설치' }
    foreach ($item in $tasks) {
        Write-Output ("{0} {1} ({2}, 한도 1200초) node tools/PULSE1차안자동화.mjs {3}" -f $verb,$item.Name,$item.When,$item.Args)
    }
    return
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $Remove) {
    $ops = Join-Path $env:LOCALAPPDATA 'synk/ops/SYNK-appsscript'
    $script = Join-Path $ops 'tools/PULSE1차안자동화.mjs'
    if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw "운영 사본을 확인하세요. $script" }
    . (Join-Path $PSScriptRoot 'lib/숨김실행찾기.ps1')
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 1200)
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
    $hidden = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $script -LimitSeconds 1200 -ScriptArgs $item.Args
    foreach ($file in @($hidden.Execute, $hidden.Launcher)) {
        if (-not $file -or -not (Test-Path -LiteralPath $file -PathType Leaf)) { throw '숨김 실행기를 확인하세요.' }
    }
    $action = New-ScheduledTaskAction -Execute $hidden.Execute -Argument $hidden.Arguments -WorkingDirectory $ops
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours 1)
    $task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description $marker
    Register-ScheduledTask -TaskPath '\' -TaskName $item.Name -InputObject $task -Force:([bool]$old) | Out-Null
    Write-Output "$($item.Name) $($item.When)"
}
