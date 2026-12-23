param([Parameter(Mandatory=$true)][string]$PlanPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=New-Object Windows.Forms.Form
$form.Text='SYNK 백업 복원 시험'
$form.ClientSize=New-Object Drawing.Size(510,200)
$form.StartPosition='CenterScreen'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$label=New-Object Windows.Forms.Label
$label.Location=New-Object Drawing.Point(18,16)
$label.Size=New-Object Drawing.Size(475,55)
$label.Text="원본창고 백업을 잠글 때 정하신 암호를 입력해 주세요. 맞으면 창이 닫히고, 틀리면 다시 묻습니다.`n암호는 채팅·파일·명령줄에 저장하지 않고, 이 PC의 격리 복원에만 사용합니다."
$box=New-Object Windows.Forms.TextBox
$box.Location=New-Object Drawing.Point(20,82)
$box.Size=New-Object Drawing.Size(465,28)
$box.UseSystemPasswordChar=$true
$button=New-Object Windows.Forms.Button
$button.Location=New-Object Drawing.Point(355,132)
$button.Size=New-Object Drawing.Size(130,34)
$button.Text='복원 시험 시작'
$button.Add_Click({
 if($box.Text.Length -eq 0){return}
 $button.Enabled=$false
 $box.Enabled=$false
 try {
  $psi=New-Object Diagnostics.ProcessStartInfo
  $psi.FileName=(Get-Command node.exe).Source
  $psi.ArgumentList.Add((Join-Path $PSScriptRoot 'decrypt-plan.cjs'))
  $psi.ArgumentList.Add($PlanPath)
  $psi.UseShellExecute=$false
  $psi.CreateNoWindow=$true
  $psi.RedirectStandardInput=$true
  # 기본값은 콘솔 코드 페이지(CP949)라 한글이 든 암호가 깨진다. 받는 쪽(node)은 UTF-8로 읽는다.
  $psi.StandardInputEncoding=New-Object Text.UTF8Encoding($false)
  $psi.RedirectStandardOutput=$true
  $psi.RedirectStandardError=$true
  $p=[Diagnostics.Process]::Start($psi)
  $script:restoreProcess=$p
  $p.StandardInput.WriteLine($box.Text)
  $p.StandardInput.Close()
  $box.Clear()
  $label.Text='암호를 확인하고 있습니다.'
  $script:firstLine=$p.StandardOutput.ReadLineAsync()
  $timer.Start()
 } catch {
  $box.Clear()
  $box.Enabled=$true
  $button.Enabled=$true
  $label.Text='입력창 실행에 실패했습니다. 암호는 저장되지 않았습니다.'
 }
})
# 첫 줄 KEY_ACCEPTED면 암호가 맞은 것이라 창을 닫고 뒤에서 마저 푼다. 끝 코드 3은 암호가 틀린 것이다.
$timer=New-Object Windows.Forms.Timer
$timer.Interval=200
$timer.Add_Tick({
 if(-not $script:firstLine.IsCompleted){return}
 $timer.Stop()
 if($script:firstLine.Result -eq 'KEY_ACCEPTED'){$form.Close();return}
 $script:restoreProcess.WaitForExit()
 $code=$script:restoreProcess.ExitCode
 $script:restoreProcess.Dispose()
 $script:restoreProcess=$null
 $box.Enabled=$true
 $button.Enabled=$true
 $label.Text=if($code -eq 3){'암호가 맞지 않습니다. 다시 입력해 주세요.'}else{'복원을 시작하지 못했습니다. 암호는 저장되지 않았습니다. 창을 닫아 주세요.'}
 [void]$box.Focus()
})
$form.Controls.AddRange(@($label,$box,$button))
$form.AcceptButton=$button
$form.Add_Shown({$box.Focus()})
[void]$form.ShowDialog()
if($script:restoreProcess){$script:restoreProcess.WaitForExit();$script:restoreProcess.Dispose()}
