'use strict';
// 종이 영수증 사진에서 낱말과 그 자리를 읽는다(2026-12-24). 이 PC의 Windows가 가진 글자 인식만 쓴다. 사진을 인터넷이나 AI에 보내지 않는다.
// 카카오톡 캡처를 읽는 estimate-chat-ocr.cjs와 같은 엔진이다. 그쪽은 글줄만 주고 큰 휴대폰 사진과 HEIC, 옆으로 누운 사진을 받지 않아 영수증은 여기서 읽는다.
// 프로그램 하나(Windows PowerShell 5.1)를 켜 두고 줄 하나씩 부탁한다. 사진은 표준 입력으로만 넘기고, 명령줄과 임시 파일에는 아무것도 남기지 않는다. 맥에는 이 엔진이 없어 UNSUPPORTED로 답한다. 그때는 사진만 보관하고 손으로 적는다.
const {spawn} = require('node:child_process');
const {win32} = require('node:path');

const MAX_BYTES = 40 * 1024 * 1024, VIEW = 1100;
/* 영수증에만 나오는 말. 바로 선 사진에서는 어둡거나 구겨져도 다섯 개 넘게 잡힌다 */
const RECEIPT = /합계|금액|부가|세액|공급|카드|승인|영수|사업자|번호|대표|전화|주소|판매|결제|면세|과세|현금|단가|수량|품명|상호|일시|거래|매출|^\d{1,3}(?:,\d{3})+원?$|^20\d\d[-./년]|^\d{3}-\d\d-\d{5}$|^\d\d:\d\d/;
/* 부탁마다 답의 첫머리. 못 한 것은 e 하나로 답한다 */
const HEAD = {O: /^o \d+ \d+(?: |$)/, L: /^w \d+ \d+(?: |$)/, G: /^g \d+ \d+ /, R: /^w \d+ \d+(?: |$)/, V: /^v \d+ \d+ /};
const fail = code => Object.assign(new Error(code), {code});
/* 부탁에 맞는 답인가. 흑백 화소는 적힌 너비와 높이만큼 다 와야 한다. 모자라면 빈자리를 검은 글자로 보고 엉뚱한 것을 읽는다 */
const fitsAsk = (ask, v) => { if (!HEAD[ask[0]].test(v)) return false; if (ask[0] !== 'G') return true; const [, w, h, px = ''] = v.split(' '); return w * h > 0 && px.length % 4 === 0 && px.length / 4 * 3 - (px.endsWith('==') ? 2 : px.endsWith('=') ? 1 : 0) === w * h; };

/* 파일의 머리로 가른 사진의 꼴. 이름이 아니라 내용으로 본다. 모르는 것은 '' */
function kindOf(b) {
  const at = (i, n) => b.toString('latin1', i, i + n);
  if (b.length < 32) return '';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (at(0, 4) === 'RIFF' && at(8, 4) === 'WEBP') return 'webp';
  if (at(4, 4) === 'ftyp' && /^(?:heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(at(8, 4))) return 'heic';
  return '';
}

/* ── 그림 손질: 흑백 한 바이트짜리 화소 ── */
/* 글자가 작게 찍힌 큰 사진은 손질 한 번에 1초쯤 걸린다. 몇 줄씩 나눠 하며, 이만큼(ms) 일할 때마다 앱의 다른 일에 차례를 준다. 그동안 창이 굳지 않는다 */
const BREATH = 12;
function pace() {
  let at = performance.now();
  return async (count, step, work) => { for (let i = 0; i < count; i += step) { work(i, Math.min(count, i + step)); if (performance.now() - at >= BREATH) { await new Promise(r => setImmediate(r)); at = performance.now(); } } };
}
/* 그늘과 조명을 고르게 하고(종이를 희게), 흐린 획을 도로 또렷하게 한다. sigma: 흐린 정도, amount: 얼마나 세게 */
async function clean(src, w, h, sigma, amount) {
  const lines = pace(), size = Math.max(8, Math.round(Math.min(w, h) / 70)), cw = Math.ceil(w / size), ch = Math.ceil(h / size), n = w * h, light = new Float32Array(cw * ch), bins = new Uint32Array(256);
  // 칸마다 밝은 쪽 열에 하나의 밝기를 종이의 밝기로 본다
  await lines(ch, 4, (from, to) => { for (let cy = from; cy < to; cy++) for (let cx = 0; cx < cw; cx++) {
    bins.fill(0); let count = 0; const y1 = Math.min(h, (cy + 1) * size), x1 = Math.min(w, (cx + 1) * size);
    for (let y = cy * size; y < y1; y += 2) for (let i = y * w + cx * size, end = y * w + x1; i < end; i += 2) { bins[src[i]]++; count++; }
    let left = count * .1, v = 255; while (v > 0 && (left -= bins[v]) > 0) v--; light[cy * cw + cx] = v;
  } });
  // 글자가 빽빽한 칸은 어둡게 재어져, 이웃 칸의 밝은 값을 받아 부드럽게 편다. 사진 전체에서 가장 밝은 데의 열에 셋보다 어두운 데(책상)는 그대로 어둡게 둔다
  const spread = (from, pick) => { const to = new Float32Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let top = 0, sum = 0, k = 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= ch || xx >= cw) continue; const v = from[yy * cw + xx]; if (v > top) top = v; sum += v; k++; } to[y * cw + x] = pick ? top : sum / k; } return to; };
  const even = spread(spread(spread(light, true), false), false); let peak = 1; for (const v of even) if (v > peak) peak = v; const floor = peak * .3;
  const flat = new Float32Array(n), last = cw - 1, end = ch - 1;
  await lines(h, 16, (from, to) => { for (let y = from; y < to; y++) {
    const fy = Math.max(0, Math.min(end, (y + .5) / size - .5)), y0 = fy | 0, y1 = Math.min(end, y0 + 1), wy = fy - y0;
    for (let x = 0, i = y * w; x < w; x++, i++) {
      const fx = Math.max(0, Math.min(last, (x + .5) / size - .5)), x0 = fx | 0, x1 = Math.min(last, x0 + 1), wx = fx - x0;
      const a = even[y0 * cw + x0] * (1 - wx) + even[y0 * cw + x1] * wx, b = even[y1 * cw + x0] * (1 - wx) + even[y1 * cw + x1] * wx, v = src[i] * 250 / Math.max(floor, a * (1 - wy) + b * wy);
      flat[i] = v > 255 ? 255 : v;
    }
  } });
  const out = new Uint8Array(n), soft = amount ? await blur(flat, w, h, sigma, lines) : null;
  await lines(h, 16, (from, to) => { for (let i = from * w, stop = to * w; i < stop; i++) { const v = soft ? flat[i] + amount * (flat[i] - soft[i]) : flat[i]; out[i] = v < 0 ? 0 : v > 255 ? 255 : v; } });
  return out;
}
/* 상자 셋을 겹친 흐리기. 크기와 상관없이 화소마다 같은 품이 든다 */
async function blur(src, w, h, sigma, lines) {
  let from = src, to = new Float32Array(src.length); const wide = Math.sqrt(4 * sigma * sigma + 1), low = Math.max(1, (Math.floor(wide) - 1 | 1)), rs = [low, low, low + 2].map(v => v >> 1);
  const pass = async (r, count, step, many, gap) => { const k = 1 / (2 * r + 1), into = to, by = from; await lines(many, 16, (first, stop) => { for (let l = first; l < stop; l++) { const at = l * gap; let sum = by[at] * (r + 1); for (let i = 0; i < r; i++) sum += by[at + Math.min(count - 1, i) * step]; for (let i = 0; i < count; i++) { sum += by[at + Math.min(count - 1, i + r) * step] - (i ? by[at + Math.max(0, i - r - 1) * step] : by[at]); into[at + i * step] = sum * k; } } }); [from, to] = [to, from === src ? new Float32Array(src.length) : from]; };
  for (const r of rs) { await pass(r, w, 1, h, w); await pass(r, h, w, w, 1); }
  return from;
}
/* 시계 방향으로 90도씩 돌린다 */
function turn(src, w, h, times) {
  const t = ((times % 4) + 4) % 4; if (!t) return {px: src, w, h};
  const out = new Uint8Array(w * h), W = t === 2 ? w : h, H = t === 2 ? h : w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = t === 1 ? h - 1 - y : t === 2 ? w - 1 - x : y, Y = t === 1 ? x : t === 2 ? h - 1 - y : w - 1 - x; out[Y * W + X] = src[y * w + x]; }
  return {px: out, w: W, h: H};
}

/* ── Windows에 부탁하는 글 ──
   O<글자로 바꾼 사진> 열기, L<긴 변> 그 크기로 읽기, G<긴 변> 흑백 화소 받기, R<너비> <높이> <화소> 손질한 화소 읽기, V<긴 변> <시계 방향으로 돌릴 번수> 보일 작은 사진 받기 */
const script = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapEncoder, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
  if ($null -eq $engine) { exit 3 }
  $tasks = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
  $asTask = ($tasks | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
  $asPlain = ($tasks | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
  function Await($op, [Type]$type) { $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $task.Wait(); $task.Result }
  function Done($op) { $task = $asPlain.Invoke($null, @($op)); $null = $task.Wait() }
} catch { exit 3 }
$read = [Console]::In; $write = [Console]::Out
$gray = [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8; $color = [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8
$plain = [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied; $turned = [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation; $raw = [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage
function Fit([double]$side, [double]$most) {
  $side = [Math]::Min($side, [Windows.Media.Ocr.OcrEngine]::MaxImageDimension); $k = [Math]::Min($most, $side / [Math]::Max($decoder.PixelWidth, $decoder.PixelHeight)); $t = [Windows.Graphics.Imaging.BitmapTransform]::new()
  $t.ScaledWidth = [uint32][Math]::Max(1, [Math]::Round($decoder.PixelWidth * $k)); $t.ScaledHeight = [uint32][Math]::Max(1, [Math]::Round($decoder.PixelHeight * $k)); $t.InterpolationMode = [Windows.Graphics.Imaging.BitmapInterpolationMode]::Fant; $t
}
function Pixels($t) { Await ($decoder.GetSoftwareBitmapAsync($color, $plain, $t, $turned, $raw)) ([Windows.Graphics.Imaging.SoftwareBitmap]) }
function Words($bitmap) {
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult]); $list = [Text.StringBuilder]::new(); $n = 0
  foreach ($line in $result.Lines) { foreach ($word in $line.Words) { $b = $word.BoundingRect; $null = $list.Append([int]$b.X).Append(' ').Append([int]$b.Y).Append(' ').Append([int]$b.Width).Append(' ').Append([int]$b.Height).Append(' ').Append($n).Append(' ').Append($word.Text).Append([char]10) }; $n++ }
  'w ' + $bitmap.PixelWidth + ' ' + $bitmap.PixelHeight + ' ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($list.ToString()))
}
$write.WriteLine('ready'); $write.Flush(); $decoder = $null; $stream = $null
while ($null -ne ($line = $read.ReadLine())) {
  $answer = 'e'
  try {
    $what = $line.Substring(0, 1); $rest = $line.Substring(1)
    if ($what -eq 'O') {
      if ($stream) { $stream.Dispose() }; $decoder = $null
      $stream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream([IO.MemoryStream]::new([Convert]::FromBase64String($rest), $false)); $rest = $null
      $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
      if ([double]$decoder.PixelWidth * $decoder.PixelHeight -gt 120000000) { $decoder = $null; throw 'big' }
      $taken = ''
      try { foreach ($pair in (Await ($decoder.BitmapProperties.GetPropertiesAsync([string[]]@('System.Photo.DateTaken'))) ([Windows.Graphics.Imaging.BitmapPropertySet]))) { $taken = ([DateTimeOffset]$pair.Value.Value).LocalDateTime.ToString('yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture) } } catch {}
      $answer = 'o ' + $decoder.OrientedPixelWidth + ' ' + $decoder.OrientedPixelHeight + ' ' + $taken
    } elseif ($what -eq 'L') { $bitmap = Pixels (Fit ([double]$rest) 3); try { $answer = Words $bitmap } finally { $bitmap.Dispose() } }
    elseif ($what -eq 'G') {
      $bitmap = Pixels (Fit ([double]$rest) 3); $flat = $null
      try {
        $flat = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bitmap, $gray); $bytes = [byte[]]::new($flat.PixelWidth * $flat.PixelHeight); $flat.CopyToBuffer([System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes))
        $answer = 'g ' + $flat.PixelWidth + ' ' + $flat.PixelHeight + ' ' + [Convert]::ToBase64String($bytes)
      } finally { $bitmap.Dispose(); if ($flat) { $flat.Dispose() } }
    } elseif ($what -eq 'R') {
      $at = $rest.Split([char[]]@(' '), 3); $bytes = [Convert]::FromBase64String($at[2])
      $bitmap = [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer([System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes), $gray, [int]$at[0], [int]$at[1]); try { $answer = Words $bitmap } finally { $bitmap.Dispose() }
    } elseif ($what -eq 'V') {
      $at = $rest.Split([char[]]@(' '), 2); $bitmap = Pixels (Fit ([double]$at[0]) 1); $memory = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
      try {
        $encoder = Await ([Windows.Graphics.Imaging.BitmapEncoder]::CreateAsync([Windows.Graphics.Imaging.BitmapEncoder]::JpegEncoderId, $memory)) ([Windows.Graphics.Imaging.BitmapEncoder])
        $encoder.SetSoftwareBitmap($bitmap); $encoder.BitmapTransform.Rotation = [Windows.Graphics.Imaging.BitmapRotation][int]$at[1]; Done ($encoder.FlushAsync()); $memory.Seek(0)
        $copy = [IO.MemoryStream]::new(); $from = [IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($memory); $from.CopyTo($copy)
        $answer = 'v ' + $bitmap.PixelWidth + ' ' + $bitmap.PixelHeight + ' ' + [Convert]::ToBase64String($copy.ToArray())
      } finally { $bitmap.Dispose(); $memory.Dispose() }
    }
  } catch { $answer = 'e' }
  $line = $null; $rest = $null; $write.WriteLine($answer); $write.Flush()
}
`;

/* 읽는 자리 하나. 여러 장은 차례로 읽는다. idle: 이만큼 놀면 프로그램을 끈다. wait: 부탁 하나를 기다리는 시간, start: 켜지기를 기다리는 시간. 바쁜 PC에서는 켜는 데만 40초가 걸리기도 한다, soon: 부탁을 넣던 길이 끊긴 뒤 프로그램이 끝나기를 기다리는 시간 */
function createEyes({platform = process.platform, root = process.env.SystemRoot, launch = spawn, wait = 45000, start = 120000, idle = 20000, soon = 2000} = {}) {
  const able = platform === 'win32' && /^[a-z]:[\\/]/i.test(root || '');
  let host = null, line = Promise.resolve(), closed = false, rest = null, busy = 0;
  /* 켜 둔 프로그램. ask: 줄 하나를 보내고 답 한 줄을 받는다 */
  function hire() {
    clearTimeout(rest); if (host) return host;
    let child; try { child = launch(win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore']}); } catch { throw fail('UNSUPPORTED'); }
    let chunks = [], waiting = null, over = '';
    const me = {
      stop(code) { if (over) return; over = code; if (host === me) host = null; try { child.kill(); } catch {} waiting?.(null); },
      /* 답은 부탁의 차례로 한 줄씩 온다. 부탁과 맞지 않는 줄이 하나라도 끼면 그 뒤로 한 줄씩 밀려 앞 사진의 답을 다음 사진의 것으로 받게 되니, 그 프로그램을 버리고 다음부터 새로 켠다 */
      ask: text => new Promise((resolve, reject) => {
        if (over) return reject(fail(over));
        const timer = setTimeout(() => me.stop('TIMEOUT'), text === null ? start : wait);
        waiting = v => {
          if (v !== null && text === null && v !== 'ready') return; // 켜지기 전에 Windows가 낸 글은 건너뛴다
          if (v !== null && text !== null && v !== 'e' && !fitsAsk(text, v)) return me.stop('UNREAD');
          waiting = null; clearTimeout(timer); if (v === null) reject(fail(over || 'UNSUPPORTED')); else resolve(v);
        };
        if (text !== null) child.stdin.write(text + '\n');
      }),
    };
    child.on('error', () => me.stop('UNSUPPORTED')); child.on('close', code => me.stop(code === 3 ? 'UNSUPPORTED' : closed ? 'CLOSED' : 'UNREAD'));
    // 부탁을 넣던 길이 끊겼으면 프로그램이 끝난 것이다. 까닭은 곧 올 끝 번호가 말하니 잠깐 기다린다. 답이 오던 길이 끊겼으면 더 기다릴 것이 없다
    child.stdin.on('error', () => { try { child.kill(); } catch {} setTimeout(() => me.stop('UNREAD'), soon).unref?.(); }); child.stdout.on('error', () => me.stop('UNREAD'));
    child.stdout.setEncoding('latin1');
    // 화소 글은 천만 자가 넘는다. 줄이 끝날 때 한 번만 잇는다
    child.stdout.on('data', s => { for (let at; (at = s.indexOf('\n')) >= 0; s = s.slice(at + 1)) { chunks.push(s.slice(0, at)); const all = chunks.join('').trim(); chunks = []; if (over) return; if (waiting) waiting(all); else if (all) me.stop('UNREAD'); } if (s) chunks.push(s); });
    me.ready = me.ask(null); me.ready.catch(() => {});
    return (host = me);
  }
  const words = text => { const [k, w, h, b] = text.split(' '); if (k !== 'w') throw fail('UNREAD'); return {w: Number(w), h: Number(h), words: Buffer.from(b || '', 'base64').toString('utf8').split('\n').filter(Boolean).map(l => { const m = l.match(/^(-?\d+) (-?\d+) (\d+) (\d+) (\d+) (.*)$/); return m && [m[6], ...m.slice(1, 6).map(Number)]; }).filter(Boolean)}; };
  /* 영수증다운 말이 몇 개나 있는가. 누운 사진에서도 글자는 많이 잡히지만 「합계」나 「38,500」 같은 말은 나오지 않는다 */
  const sense = l => l.words.reduce((a, [t]) => a + (RECEIPT.test(t) ? 1 : 0), 0);
  async function see(bytes, {enough = () => true} = {}) {
    const kind = kindOf(bytes); if (!kind || bytes.length > MAX_BYTES) throw fail('IMAGE');
    const eyes = hire(); await eyes.ready;
    const [k, w, h, taken = ''] = (await eyes.ask('O' + Buffer.from(bytes).toString('base64'))).split(' '); if (k !== 'o') throw fail(kind === 'heic' ? 'HEIC' : 'IMAGE');
    const long = Math.max(Number(w), Number(h)), one = Math.min(1600, long * 2), out = {w: Number(w), h: Number(h), taken, view: null, looks: [], turned: 0};
    const look = async n => words(await eyes.ask('L' + Math.round(n)));
    let first = await look(one);
    // 영수증다운 말이 거의 없으면 옆으로 누웠거나 거꾸로 찍힌 것일 수 있다. 돌려 보고 가장 잘 읽히는 쪽으로 읽는다
    let pixels = null; const grays = async n => { const [g, a, b, c] = (await eyes.ask('G' + Math.round(n))).split(' '); if (g !== 'g') throw fail('UNREAD'); return turn(Buffer.from(c, 'base64'), Number(a), Number(b), out.turned); };
    const read = async ({px, w, h}) => words(await eyes.ask(`R${w} ${h} ${Buffer.from(px.buffer, px.byteOffset, px.byteLength).toString('base64')}`));
    if (sense(first) < 3) { const flat = await grays(one); let best = [sense(first), 0, first]; for (const t of [1, 3, 2]) { const l = await read(turn(flat.px, flat.w, flat.h, t)), n = sense(l); if (n > best[0] + 1) best = [n, t, l]; if (best[0] >= 5) break; } out.turned = best[1]; first = best[2]; }
    // 화면에 보일 사진도 읽은 쪽으로 바로 세운다
    const view = (await eyes.ask(`V${VIEW} ${out.turned}`)).split(' '); if (view[0] === 'v') out.view = Buffer.from(view[3], 'base64');
    out.looks.push(first);
    // 긴 영수증은 글자가 작게 찍힌다. 글자의 키가 서른두 화소쯤 되는 크기로 한 번 더 읽는다. 같은 크기로 두 번 읽으면 같은 데를 똑같이 틀리니, 둘째는 늘 첫째와 다른 크기다. 원본의 세 배보다 크게 늘리지는 않는다
    const tall = [...first.words].map(x => x[4]).sort((a, b) => a - b)[first.words.length >> 1] || 24, next = Math.min(long * 3, tall < 19 ? Math.min(6000, one * 32 / tall) : tall > 60 ? one * .6875 : one * 1.375);
    out.looks.push(out.turned ? await read(await grays(next)) : await look(next));
    // 확실하지 않으면 그늘을 고르게 하고 흐린 글자를 또렷하게 손질해 더 읽는다
    const base = tall < 19 ? next * .8 : one;
    for (const [n, sigma, amount] of [[base, 1.5, 1.6], [base * .74, 2.2, 3], [base, 2.4, 3.4]]) { if (enough(out.looks)) break; if (!pixels || pixels.n !== n) pixels = {n, ...await grays(n)}; out.looks.push(await read({px: await clean(pixels.px, pixels.w, pixels.h, sigma, amount), w: pixels.w, h: pixels.h})); }
    return out;
  }
  return {
    able,
    /* 사진 하나를 읽는다. enough(looks): 이만하면 확실한가. → {w, h, taken(찍은 날), view(보일 작은 JPEG), looks}. 못 읽으면 code를 붙여 던진다 */
    async look(bytes, more) {
      if (closed) throw fail('CLOSED'); if (!able) throw fail('UNSUPPORTED');
      const now = line.then(() => { if (closed) throw fail('CLOSED'); return see(bytes, more); }); line = now.catch(() => {}); busy++;
      // 차례를 기다리는 사진이 있으면 끄는 때를 재지 않는다. 다음 장을 읽는 사이에 꺼진다
      try { return await now; } finally { clearTimeout(rest); if (!--busy) { rest = setTimeout(() => host?.stop('CLOSED'), idle); rest.unref?.(); } }
    },
    close() { closed = true; clearTimeout(rest); host?.stop('CLOSED'); },
  };
}

module.exports = {createEyes, kindOf, clean, turn, MAX_BYTES, script};
