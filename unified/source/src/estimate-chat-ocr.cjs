'use strict';

const {spawn} = require('node:child_process');
const {win32} = require('node:path');
const {isUint8Array} = require('node:util').types;

const maxBytes = 8 * 1024 * 1024;
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const failure = code => Object.assign(new Error(code), {code});
const fits = (w, h) => w > 0 && h > 0 && w <= 4096 && h <= 4096 && w * h <= 8000000;

// Check the compressed container before invoking any decoder. WinRT does a second
// dimension/frame check before allocating pixels. Only one still image is allowed.
function singlePng(b) {
  if (b.length < 45 || b.readUInt32BE(8) !== 13 || b.toString('latin1', 12, 16) !== 'IHDR' ||
      !fits(b.readUInt32BE(16), b.readUInt32BE(20))) return false;
  let pixels = false;
  for (let i = 33; i + 12 <= b.length;) {
    const size = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    i += 12 + size;
    if (type === 'IHDR' || type === 'acTL' || type === 'fcTL' || type === 'fdAT') return false;
    if (type === 'IDAT' && size) pixels = true;
    if (type === 'IEND') return pixels && !size && i === b.length;
  }
  return false;
}

function singleJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return false;
  let frame = false, scan = false;
  for (let i = 2; i + 1 < b.length;) {
    if (b[i++] !== 0xff) return false;
    while (b[i] === 0xff) i++;
    const marker = b[i++];
    if (marker === 0xd9) return frame && scan && i === b.length;
    if (scan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) {
      i = b.indexOf(0xff, i);
      if (i < 0) return false;
      continue;
    }
    if (!marker || marker === 0xd8 || marker === 0xdc || i + 2 > b.length) return false;
    const len = b.readUInt16BE(i);
    if (len < 2 || i + len > b.length) return false;
    // SOF0, SOF1 or SOF2. Other frame types, repeated SOF and deferred height
    // are outside the screenshot format. APP/EXIF markers can precede the SOF.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (frame || marker > 0xc2 || len < 11 || len !== 8 + 3 * b[i + 7] ||
          !fits(b.readUInt16BE(i + 5), b.readUInt16BE(i + 3))) return false;
      frame = true;
    }
    i += len;
    if (marker === 0xda) {
      if (!frame || len < 8) return false;
      scan = true;
      i = b.indexOf(0xff, i);
      if (i < 0) return false;
    }
  }
  return false;
}

// Windows PowerShell 5.1 runs the WinRT calls in-process. No child programs,
// temporary files, dynamic script fragments, or customer data in arguments.
const script = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
  if ($null -eq $engine) { exit 3 }
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]
  function Await($op, [Type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    $task.Wait()
    $task.Result
  }
} catch { exit 3 }
try {
  $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
  $memory = [IO.MemoryStream]::new($bytes, $false)
  $stream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
  $codec = if ($bytes[0] -eq 137) { [Windows.Graphics.Imaging.BitmapDecoder]::PngDecoderId } else { [Windows.Graphics.Imaging.BitmapDecoder]::JpegDecoderId }
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($codec, $stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  if ($decoder.FrameCount -ne 1 -or $decoder.PixelWidth -gt 4096 -or $decoder.PixelHeight -gt 4096 -or
      $decoder.PixelWidth * $decoder.PixelHeight -gt 8000000) { exit 4 }
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap])
} catch { exit 4 }
try {
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $text = ($result.Lines.Text -join [Environment]::NewLine).Trim()
  if (!$text -or $text.Length -gt 6000) { exit 5 }
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text)))
} catch { exit 5 }
finally {
  $bitmap.Dispose()
  $stream.Dispose()
  $memory.Dispose()
}
`;

let active = false;
function createReader({platform = process.platform, root = process.env.SystemRoot,
                       launch = spawn, timeoutMs = 20000} = {}) {
  return async function readChatImage(bytes, {signal} = {}) {
    if (signal?.aborted) throw failure('CANCELLED');
    if (active) throw failure('BUSY');
    if (!isUint8Array(bytes) || !bytes.byteLength || bytes.byteLength > maxBytes) throw failure('IMAGE');
    const b = Buffer.from(bytes);
    if (!(b.subarray(0, 8).equals(png) ? singlePng(b) : singleJpeg(b))) throw failure('IMAGE');
    if (platform !== 'win32' || !/^[a-z]:[\\/]/i.test(root)) throw failure('UNSUPPORTED');

    active = true;
    try {
      return await new Promise((resolve, reject) => {
        let child;
        try {
          child = launch(win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
            ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
            {windowsHide:true, shell:false, stdio:['pipe','pipe','ignore']});
        } catch { return reject(failure('UNSUPPORTED')); }
        let output = '', stopped;
        // Do not release the single slot until the one OS process and its pipes
        // have closed, even if the owning window closed during recognition.
        function stop(code) {
          if (stopped) return;
          stopped = code;
          child.stdin?.destroy();
          if (child.pid && child.exitCode === null) child.kill();
        }
        const cancel = () => stop('CANCELLED');
        const timer = setTimeout(() => stop('TIMEOUT'), timeoutMs);
        signal?.addEventListener('abort', cancel, {once:true});
        child.once('error', () => { stopped ||= 'UNSUPPORTED'; });
        child.stdin?.on('error', () => {}); // EPIPE when PowerShell exits early.
        child.stdout?.on('error', () => stop('OCR'));
        child.stdout?.on('data', chunk => {
          if (stopped) return;
          if (output.length + chunk.length > 24000) return stop('OCR');
          output += chunk.toString('ascii');
        });
        child.once('close', code => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', cancel);
          if (stopped) return reject(failure(stopped));
          if (code !== 0) return reject(failure(code === 3 ? 'UNSUPPORTED' : code === 4 ? 'IMAGE' : 'OCR'));
          const raw = Buffer.from(output, 'base64').toString('utf8');
          const value = raw.replace(/\r\n/g, '\n').trim();
          if (!value || value.length > 6000 || Buffer.from(raw).toString('base64') !== output)
            return reject(failure('OCR'));
          resolve(value);
        });
        if (signal?.aborted) return cancel();
        child.stdin?.end(b.toString('base64'), 'ascii');
      });
    } finally {
      active = false;
    }
  };
}

module.exports = {readChatImage:createReader(), createReader, singleJpeg, singlePng};
