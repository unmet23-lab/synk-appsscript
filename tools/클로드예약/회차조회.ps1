#requires -Version 7.5
# 기존 PowerShell에서 등록된 작업 한 건만 조회한다. 실행하거나 설정을 변경하지 않는다.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]+$')][string]$Id)

$ErrorActionPreference = 'Stop'
$data = & node (Join-Path $PSScriptRoot '회차조회.js') $Id
if ($LASTEXITCODE -ne 0) { throw 'Schedule data unavailable' }
$summary = $data | ConvertFrom-Json -AsHashtable -DateKind String
$service = New-Object -ComObject Schedule.Service
$service.Connect()
$entry = $service.GetFolder('\').GetTask($summary.taskName)
$neverRun = $entry.LastTaskResult -eq 0x41303
if ($null -eq $summary.previousRunner -and !$neverRun) {
    throw 'Previous run state missing. Check the original records.'
}
$summary.windows = [ordered]@{
    state = @('Unknown', 'Disabled', 'Queued', 'Ready', 'Running')[[int]$entry.State]
    instances = $entry.GetInstances(0).Count
    last = if (!$neverRun) { ([DateTimeOffset]$entry.LastRunTime).ToString('o') }
    result = $entry.LastTaskResult
    next = ([DateTimeOffset]$entry.NextRunTime).ToString('o')
}
$summary | ConvertTo-Json -Compress -Depth 6
