param([switch]$Wait)
# Opens Task Manager as a small always-on-top performance view (2026-12-12 owner request: show temperature,
# CPU and memory on screen instead of reading logs). Task Manager runs elevated, so nothing can click it;
# the only way to set it is to edit its settings.json while it is closed, then start it.
#   -Wait : if Task Manager is already open, wait until it closes, then apply and reopen it once.
# Windows Task Scheduler runs this at logon (task "SYNK task manager overlay") with Windows PowerShell 5.1,
# so this file stays ASCII-only.
$ErrorActionPreference = 'Stop'
$running = Get-Process Taskmgr -ErrorAction SilentlyContinue
if ($running) {
    if (!$Wait) { exit 0 }
    while (Get-Process Taskmgr -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 2 }
    Start-Sleep -Seconds 2
}
$file = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\TaskManager\settings.json'
if (Test-Path -LiteralPath $file) {
    $json = Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json
} else {
    $json = New-Object psobject
}
# Task Manager stores window positions in physical pixels, so read the screen as a DPI-aware process.
Add-Type -Namespace SynkTm -Name Dpi -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
'@
[void][SynkTm.Dpi]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
# Task Manager will not go narrower than about 774 px; a smaller width pushes its right edge off screen.
$width = 780; $height = 600; $margin = 24
$pos = New-Object psobject -Property ([ordered]@{ Left = $area.Right - $width - $margin; Top = $area.Top + $margin; Right = $area.Right - $margin; Bottom = $area.Top + $margin + $height })
foreach ($pair in @(@('AlwaysOnTop', $true), @('DefaultStartPage', 1), @('IsNavigationMenuOpened', $false), @('FullPosition', $pos))) {
    $json | Add-Member -NotePropertyName $pair[0] -NotePropertyValue $pair[1] -Force
}
if ($json.PSObject.Properties['StartUpTab']) { $json.PSObject.Properties.Remove('StartUpTab') }
[IO.File]::WriteAllText($file, ($json | ConvertTo-Json -Depth 20 -Compress), (New-Object Text.UTF8Encoding $false))
Start-Process taskmgr.exe
