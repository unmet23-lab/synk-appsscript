# Run only on a fresh hosted Windows runner. Both packages use the same toolchain, Node, restic and options.
param([Parameter(Mandatory)][string] $BaseCheckout, [Parameter(Mandatory)][string] $BaseRevision)
$ErrorActionPreference = 'Stop'
$install = Join-Path $env:ProgramFiles 'SYNK 업무 백업'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or (Test-Path -LiteralPath $install)) {
  throw 'A fresh hosted Windows runner is required for the two machine-wide installs.'
}
$work = Join-Path $env:RUNNER_TEMP 'workbackup-footprint'
New-Item -ItemType Directory -Path $work | Out-Null
$base = Join-Path $work 'source'
foreach ($relative in 'experiences/solo-backup-rust','experiences/solo-backup/ui','tools/lib/브랜드폰트.js','docs/브랜드_폰트/SUIT') {
  $dest = Join-Path $base $relative
  New-Item -Force -ItemType Directory -Path (Split-Path -Parent $dest) | Out-Null
  Copy-Item -Recurse -LiteralPath (Join-Path $BaseCheckout $relative) -Destination $dest
}
$baseApp = Join-Path $base 'experiences/solo-backup-rust'
foreach ($dir in $baseApp,(Join-Path $baseApp 'engine')) {
  npm ci --ignore-scripts --no-audit --no-fund --prefix $dir
  if ($LASTEXITCODE) { throw 'Baseline npm installation failed.' }
}
function Install-AndMeasure($app, $label) {
  $out = Join-Path $work $label
  & (Join-Path $app 'scripts/build.ps1') -ResticPath $env:SWB_RESTIC -OutputDirectory $out -TargetDirectory (Join-Path $env:RUNNER_TEMP 'wb-target') -InventoryBinDirectory (Join-Path $env:RUNNER_TEMP 'wb-inventory/release') | Out-Host
  $receipt = Get-Content -Raw -LiteralPath (Join-Path $out 'build-receipt.json') | ConvertFrom-Json
  $setup = Get-Item -LiteralPath (Join-Path $out $receipt.setup)
  $process = Start-Process -FilePath $setup.FullName -ArgumentList '/S' -PassThru -Wait -WindowStyle Hidden
  if ($process.ExitCode) { throw "$label installation returned $($process.ExitCode)" }
  if ((Get-FileHash -LiteralPath (Join-Path $install 'WorkBackup.exe')).Hash -ne $receipt.exeSha256) { throw 'Installed version mismatch.' }
  $files = @(Get-ChildItem -Force -Recurse -File -LiteralPath $install)
  return [pscustomobject]@{ setupBytes = $setup.Length; installedBytes = [long]($files | Measure-Object Length -Sum).Sum; files = $files.Count }
}
# Build output is written to the host so that the return values contain only the measurements.
$before = Install-AndMeasure $baseApp 'before'
$after = Install-AndMeasure $env:SWB_APP 'after'
if (Test-Path -LiteralPath (Join-Path $install 'resources/engine/node_modules/tar-stream/package.json')) { throw 'Old runtime dependency survived the upgrade.' }
$result = [ordered]@{ base = $BaseRevision; candidate = $env:GITHUB_SHA; before = $before; after = $after;
  installedSavingBytes = $before.installedBytes - $after.installedBytes; setupSavingBytes = $before.setupBytes - $after.setupBytes }
$result | ConvertTo-Json | Tee-Object -FilePath (Join-Path $work 'result.json')
