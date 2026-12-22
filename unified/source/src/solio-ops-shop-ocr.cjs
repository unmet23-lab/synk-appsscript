'use strict';

const { execFile } = require('node:child_process');
const { win32 } = require('node:path');
const { moneyTokens } = require('./office-page-money.cjs');

// tools/lib/글자인식.ps1과 같은 로컬 인식기. 파일 경로를 다시 열지 않고 메모리에 읽은
// 그림만 한 줄씩 받는다. 인식한 문장은 버리고 원화 금액 후보만 상위 코드에 전달한다.
const script = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'
})[0]
function Wait-Operation($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait()
  $task.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
if (!$engine) { exit 2 }
while ($null -ne ($line = [Console]::ReadLine())) {
  $memory = $stream = $bitmap = $null
  try {
    $memory = [IO.MemoryStream]::new([Convert]::FromBase64String($line), $false)
    $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
    $decoder = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    if ($decoder.PixelWidth -gt 4096 -or $decoder.PixelHeight -gt 4096 -or $decoder.PixelWidth * $decoder.PixelHeight -gt 10000000) { throw 'size' }
    $bitmap = Wait-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    if ($captureOnly) {
      foreach ($row in $result.Lines) { [Console]::WriteLine($row.Text) }
      break
    }
    $prices = foreach ($row in $result.Lines) {
      if ($row.Text -match '[\uC6D0\u20A9]') { $row.Text -replace '\s+','' }
    }
    [Console]::WriteLine(($prices -join '|'))
  } catch { [Console]::WriteLine('') }
  finally {
    if ($bitmap) { $bitmap.Dispose() }
    if ($stream) { $stream.Dispose() }
    if ($memory) { $memory.Dispose() }
  }
}
`;

async function windowsOcr(batch, signal, captureOnly=false) {
  if (process.platform !== 'win32') return '';
  const exe = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => {
    const child = execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', (captureOnly?'$captureOnly=$true;':'')+script],
      { windowsHide: true, timeout: 9000, maxBuffer: 256 * 1024, signal },
      (error, output) => resolve(error ? '' : output));
    child.stdin.on('error', () => {}); // 언어팩이 없거나 취소되면 파이프가 먼저 닫힌다.
    child.stdin.end(batch.map(f => f.bytes.toString('base64')).join('\n') + '\n');
  }).catch(() => '');
}

async function imagePrices(files, signal, recognize = windowsOcr) {
  const prices = new Map();
  if (signal?.aborted) return prices;
  let budget = 12 * 1024 * 1024;
  const batch = [];
  for (const file of files) {
    if (!file.bytes.length || file.bytes.length > budget || !/\.(png|jpe?g)$/i.test(file.name)) continue;
    budget -= file.bytes.length;
    batch.push(file);
    if (batch.length === 8) break;
  }
  if (!batch.length) return prices;
  const lines = (await recognize(batch, signal)).split(/\r?\n/);
  if (signal?.aborted) return prices;
  batch.forEach((file, i) => {
    const candidates = moneyTokens(lines[i] || '').map(t => t.value);
    if (candidates.length) prices.set(file.name, [...new Set(candidates)]);
  });
  return prices;
}

async function readCapture(encoded,signal){
  if(signal?.aborted||typeof encoded!=='string'||encoded.length>8*1024*1024||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded))return '';
  const bytes=Buffer.from(encoded,'base64');
  if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&
     !bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')))return '';
  const text=(await windowsOcr([{bytes}],signal,true)).trim();
  return !signal?.aborted&&text.length<=12000?text:'';
}
module.exports = { imagePrices,readCapture };
