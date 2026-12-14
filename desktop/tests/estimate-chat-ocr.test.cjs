'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {execFileSync} = require('node:child_process');
const {win32} = require('node:path');
const {createReader, readChatImage} = require('../src/estimate-chat-ocr.cjs');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
// Test only the preflight framing here. Real compressed images use WinRT below.
const jpeg = Buffer.from('ffd8ffe000040000ffc2000b080001000101011100ffda0008010100003f0001ff00ffffd001ffd9','hex');
const encode = text => Buffer.from(text).toString('base64');
const windows = {platform:'win32', root:'C:\\Windows'};

function childStub() {
  const child = Object.assign(new EventEmitter(), {
    pid:12345, exitCode:null, stdin:new PassThrough(), stdout:new PassThrough(),
    kill() { this.killed = true; setImmediate(() => this.emit('close', null)); },
  });
  return child;
}

test('인식기에 전달하기 전 형식, 장수, 용량, 가로와 세로, 전체 픽셀을 모두 제한한다', async () => {
  let starts = 0;
  const read = createReader({...windows, launch(){ starts++; throw Error('unexpected'); }});
  const size = (w,h) => {
    const b = Buffer.from(png);
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  const frame = Buffer.from(jpeg);
  frame.writeUInt16BE(4097,13);
  for (const b of [
    null, png.toString('base64'), new Uint16Array(64), {}, new Uint8Array(), Buffer.from('GIF89a'),
    Buffer.concat([png, Buffer.alloc(8 * 1024 * 1024)]), png.subarray(0, 27), size(0,9),
    size(4097,1), size(1,4097), size(2001,4000), size(0xffffffff,0xffffffff),
    Buffer.concat([png,png]), Buffer.concat([jpeg,jpeg]), frame, jpeg.subarray(0,-2),
    Buffer.from('ffd8ffff','hex'), Buffer.from('ffd8ffe0ffff01ffd9','hex'),
    Buffer.concat([png.subarray(0,33),Buffer.from('000000006163544c00000000','hex'),png.subarray(33)]),
  ]) await assert.rejects(read(b), {code:'IMAGE'});
  assert.equal(starts,0);
});

test('고정된 실행 파일을 호출하고 이미지 한 장은 stdin으로만 전달한다', async () => {
  const calls = [];
  const read = createReader({...windows, launch(exe,args,options) {
    const child = childStub();
    const call = {exe,args,options,input:''};
    calls.push(call);
    child.stdin.on('data', chunk => {call.input += chunk.toString('ascii');});
    child.stdin.on('end', () => {
      child.stdout.write(encode('케이크\r\n주문'));
      child.emit('close', 0);
    });
    return child;
  }});
  // A paste may arrive as a typed array view with a nonzero byte offset.
  const padded = Buffer.concat([png,jpeg]);
  for (const b of [png,jpeg]) {
    const offset = b === png ? 0 : png.length;
    const view = new Uint8Array(padded.buffer, padded.byteOffset + offset, b.length);
    assert.equal(await read(view), '케이크\n주문');
    const {exe,args,options,input} = calls.at(-1);
    assert.equal(exe, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    assert.equal(options.shell,false);
    assert.equal(options.windowsHide,true);
    assert.deepEqual(options.stdio,['pipe','pipe','ignore']);
    assert.ok(args.includes('-NoProfile') && args.includes('-NonInteractive'));
    assert.equal(input,b.toString('base64'));
    assert.ok(!args.join(' ').includes(input));
  }
  assert.deepEqual(calls[0].args,calls[1].args);
});

test('중복 요청은 줄 세우지 않고, 취소 또는 시간 초과 뒤에는 다음 요청을 받는다', async () => {
  const children = [];
  const read = createReader({...windows,timeoutMs:30,launch() {
    const child = childStub();
    children.push(child);
    return child;
  }});
  const owner = new AbortController();
  const pending = read(png,{signal:owner.signal});
  await assert.rejects(read(png), {code:'BUSY'});
  owner.abort();
  assert.equal(children[0].killed,true);
  children[0].stdout.write(encode('다른 주문'));
  await assert.rejects(read(png), {code:'BUSY'});
  await assert.rejects(pending, {code:'CANCELLED'});
  await assert.rejects(read(png,{signal:owner.signal}), {code:'CANCELLED'});
  assert.equal(children.length,1);
  await assert.rejects(read(png), {code:'TIMEOUT'});
  assert.equal(children.length,2);
  assert.equal(children[1].killed,true);
});

test('인식 불가, 지원하지 않는 환경과 손상된 입력을 구별하고 원문이나 예외를 노출하지 않는다', async () => {
  const secret = '보여 주면 안 되는 예시';
  for (const opts of [
    {platform:'darwin'}, {root:'relative'}, {launch(){throw Error(secret);}},
  ]) await assert.rejects(createReader({...windows,...opts})(png), {code:'UNSUPPORTED',message:'UNSUPPORTED'});
  for (const [status,body,expected] of [
    [3,'','UNSUPPORTED'],[4,'','IMAGE'],[5,encode(secret),'OCR'],[0,'','OCR'],
    [0,'?','OCR'],[0,encode('가'.repeat(6001)),'OCR'],[0,encode('a'.repeat(6001)),'OCR'],
  ]) {
    const read = createReader({...windows,launch() {
      const child = childStub();
      setImmediate(() => {
        if (body) child.stdout.write(body);
        child.emit('close',status);
      });
      return child;
    }});
    await assert.rejects(read(png),{code:expected,message:expected});
  }
});

test('Windows 한국어 OCR이 가상 케이크 문의를 PNG와 JPEG에서 읽는다', {
  skip:process.platform !== 'win32',timeout:65000,
},async t => {
  const exe = win32.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const fixture = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Drawing
    $b = [Drawing.Bitmap]::new(1100,310)
    $g = [Drawing.Graphics]::FromImage($b)
    $font = [Drawing.Font]::new('Malgun Gothic',34)
    $g.Clear([Drawing.Color]::White)
    $g.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.DrawString('딸기 케이크 한 개 주문합니다', $font, [Drawing.Brushes]::Black, 30, 34)
    $g.DrawString('12월 23일 오후 3시 픽업', $font, [Drawing.Brushes]::Black, 30, 120)
    $g.Dispose()
    $font.Dispose()
    foreach ($format in @([Drawing.Imaging.ImageFormat]::Png,[Drawing.Imaging.ImageFormat]::Jpeg)) {
      $memory = [IO.MemoryStream]::new()
      $b.Save($memory,$format)
      [Console]::Out.WriteLine([Convert]::ToBase64String($memory.ToArray()))
      $memory.Dispose()
    }
    $b.Dispose()
  `;
  const images = execFileSync(exe,['-NoProfile','-NonInteractive','-Command',fixture],
    {windowsHide:true,timeout:15000,encoding:'ascii'}).trim().split(/\r?\n/);
  assert.equal(images.length,2);
  for (const data of images) {
    let value;
    try { value = await readChatImage(Buffer.from(data,'base64')); }
    catch (error) {
      if (error.code === 'UNSUPPORTED') return t.skip('Windows 한국어 인식기가 없는 환경입니다.');
      throw error;
    }
    const compact = value.replace(/\s/g,'');
    assert.ok(compact.includes('딸기케이크'));
    assert.ok(compact.includes('12월23일'));
  }
});
