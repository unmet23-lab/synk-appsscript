[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Workspace,
    [switch]$Apply
)
$ErrorActionPreference = 'Stop'
$ops = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'SYNK\ops\SYNK-appsscript'))
$entry = Join-Path $ops 'tools\solio-maintenance.cjs'
$work = (Resolve-Path -LiteralPath $Workspace).Path.TrimEnd([char]'\')
if ($work -match '["\r\n]') { throw 'Invalid worktree' }
$who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Limited
. (Join-Path $PSScriptRoot 'lib\숨김실행찾기.ps1')
if ($Apply) {
    if (!(Test-Path -LiteralPath $entry -PathType Leaf)) { throw 'Missing operating script' }
    & node.exe -e "require(process.argv[1]).guard(process.argv[2])" (Join-Path $ops 'tools\lib\solio-index-refresh.cjs') $work
    if ($LASTEXITCODE -ne 0) { throw 'Unexpected worktree' }
}
$jobs = @(
    @{ Key='refresh'; At=@('03:15'); Limit=7200; Args=('refresh "{0}"' -f $work) },
    @{ Key='watch'; At=@('00:45','06:45','12:45','18:45'); Limit=900; Args='watch' }
)
$prepared = @()
foreach ($job in $jobs) {
    $name = 'SYNK-Solio-' + $job.Key
    $action = Resolve-SynkHiddenRunAction -RepoRoot $ops -ScriptPath $entry -LimitSeconds $job.Limit -ScriptArgs $job.Args
    if ($action.Mode -ne 'rust') { throw 'Missing SYNK hidden runner' }
    $spec = New-ScheduledTaskAction -Execute $action.Execute -Argument $action.Arguments -WorkingDirectory $ops
    $triggers = @($job.At | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ })
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds ($job.Limit + 120))
    # Match normal interactive measurements. Keep the build at its background priority.
    if ($job.Key -eq 'watch') { $settings.Priority = 5 }
    if (!$Apply) {
        Write-Output "$name priority=$($settings.Priority) $($job.At -join ',') $($action.Execute) $($action.Arguments)"
        continue
    }
    $existing = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
    if ($existing) {
        if ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Execute -ne $action.Execute -or
            $existing.Actions[0].Arguments -ne $action.Arguments -or $existing.State -eq 'Running') {
            throw "Existing task has different actions or is running: $name"
        }
        if ($existing.State -eq 'Disabled' -or !$existing.Settings.Enabled) {
            Write-Output "Keeping disabled task: $name"
            continue
        }
    }
    $prepared += @{ TaskName=$name; TaskPath='\'; Principal=$principal; Action=$spec; Trigger=$triggers; Settings=$settings }
}
foreach ($definition in $prepared) {
    Register-ScheduledTask @definition -Force
}

