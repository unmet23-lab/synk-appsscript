# Fixed command embedded in the host and runner. The executable path is a literal
# environment value so spaces and quotes in the installation path are never code.
$runner = $env:SWB_HANDOFF_RUNNER
$marker = [IO.Path]::Combine([IO.Path]::GetDirectoryName($runner), '.installing')
while ([IO.File]::Exists($marker)) {
    $age = [DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($marker)
    if ($age.TotalMinutes -lt 0 -or $age.TotalMinutes -ge 30) { break }
    Start-Sleep -Milliseconds 250
}
# A completed uninstall has no executable. Keep the checkpoint for a later installation.
if ([IO.File]::Exists($runner)) {
    $runArgs = @('--run', 'request', '--first-backup')
    if ($env:SWB_HANDOFF_TEST -eq '1') { $runArgs += '--test-mode' }
    Start-Process -FilePath $runner -ArgumentList $runArgs -WindowStyle Hidden
}
