param([Parameter(Mandatory=$true)][string]$ConfigPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$config = [IO.File]::ReadAllText($ConfigPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
$items = @($config.components) + @($config.auxiliaryTasks | Where-Object { $null -ne $_ }) + @($config.additionalChecks | Where-Object { $null -ne $_ })
$rootTasks = @{}
# One batch can establish that an ordinary name belongs to exactly one task in the root.
# Keep the original cmdlets for patterns, ambiguous paths, and incomplete queries.
$names = @(foreach ($item in $items) {
    if ($item.taskName -is [string] -and $item.taskName -match '^[\p{L}\p{M}\p{N} .()_-]+$') { $item.taskName }
})
if ($names.Count -gt 1 -and $names.Count -eq $items.Count) {
    try {
        $matchesByName = Get-ScheduledTask -TaskName ($names | Sort-Object -Unique) -ErrorAction Stop
        foreach ($match in $matchesByName) {
            $name = $match.TaskName
            if ($match.TaskPath -ne '\' -or $rootTasks.ContainsKey($name)) { $rootTasks[$name] = $null }
            else { $rootTasks[$name] = $match }
        }
    } catch { $rootTasks.Clear() }
}
$rows = foreach ($item in $items) {
    $task = $null
    $info = $null
    if ($rootTasks.Count -gt 0) {
        $task = $rootTasks[$item.taskName]
        if ($task) {
            try { $info = Get-ScheduledTaskInfo -InputObject $task -ErrorAction Stop }
            catch { $info = $null }
        }
    }
    if (-not $info) {
        $task = Get-ScheduledTask -TaskName $item.taskName -ErrorAction SilentlyContinue
        if (-not $task) { @{ id=$item.id; exists=$false }; continue }
        $info = Get-ScheduledTaskInfo -TaskName $item.taskName
    }
    @{
        id=$item.id; exists=$true; enabled=[bool]$task.Settings.Enabled
        state=$task.State.ToString(); result=[long]$info.LastTaskResult
        lastRunAt=if ($info.LastRunTime.Year -gt 2000) { ([DateTimeOffset]$info.LastRunTime).ToUniversalTime().ToString('o') } else { $null }
        nextRunAt=if ($info.NextRunTime.Year -gt 2000) { ([DateTimeOffset]$info.NextRunTime).ToUniversalTime().ToString('o') } else { $null }
    }
}
ConvertTo-Json -InputObject @($rows) -Depth 4 -Compress
