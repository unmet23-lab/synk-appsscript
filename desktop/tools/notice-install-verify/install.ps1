$ErrorActionPreference='Stop'
if($env:RUNNER_ENVIRONMENT -ne 'github-hosted'){throw 'Only disposable hosts'}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$app=Join-Path $env:LOCALAPPDATA 'Programs\SYNKPlatformPreview\SYNKPlatformPreview.exe'
if(Test-Path -LiteralPath $app){throw 'Not fresh'}
$installer=Start-Process -FilePath "$env:RUNNER_TEMP\notice.exe" -WindowStyle Hidden -PassThru
$root=[System.Windows.Automation.AutomationElement]::RootElement
$scope=[System.Windows.Automation.TreeScope]
$pidFilter=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$installer.Id)
$label=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'설치')
for($i=0;$i -lt 100;$i++){
  Start-Sleep -Milliseconds 400
  $window=$root.FindFirst($scope::Children,$pidFilter)
  if(!$window){continue}
  $button=$window.FindFirst($scope::Descendants,$label)
  if($button -and $button.Current.IsEnabled){break}
}
if(!$button){$installer.Refresh();throw "Install button missing $($installer.HasExited) $($installer.MainWindowTitle)"}
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Write-Output 'Selected 설치 on verified installer'
for($i=0;$i -lt 150;$i++){
  Start-Sleep -Seconds 1
  $started=Get-Process -Name SYNKPlatformPreview -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $app}
  if($started -and (Test-Path "$env:LOCALAPPDATA\Programs\SYNKPlatformPreview\resources\app.asar")){break}
}
if(!(Test-Path $app)){throw 'Installation missing'}
Start-Sleep -Seconds 9
foreach($p in $started){if(!$p.HasExited -and $p.MainWindowHandle){$p.CloseMainWindow() | Out-Null}}
Start-Sleep -Seconds 3
Get-Process -Name SYNKPlatformPreview -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $app} | Stop-Process -ErrorAction SilentlyContinue
"QA_EXE=$app" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8
