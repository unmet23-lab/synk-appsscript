'use strict';
const {spawn}=require('node:child_process');
const {win32}=require('node:path');
const images=require('./estimate-chat-ocr.cjs');
const pdfScript=`$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
  $null = [Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ko'))
  if (!$engine) {exit 3}
  $methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1
  }
  $asTask = ($methods | Where-Object {$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
  $action = ($methods | Where-Object {$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'})[0]
  function Wait-Result($op,[Type]$type){
    $task = $asTask.MakeGenericMethod($type).Invoke($null,@($op))
    $task.Wait()
    $task.Result
  }
  $inputBytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
  $stream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream([IO.MemoryStream]::new($inputBytes,$false))
  $doc = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($stream)) ([Windows.Data.Pdf.PdfDocument])
  if ($doc.IsPasswordProtected -or !$doc.PageCount) {exit 4}
  $text = ''
  for($n=0;$n -lt [Math]::Min([int]$doc.PageCount,3);$n++){
    $page = $doc.GetPage($n)
    $target = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
    $scale = 1650.0/[Math]::Max([double]$page.Size.Width,[double]$page.Size.Height)
    $options.DestinationWidth = [uint32]($page.Size.Width*$scale)
    $options.DestinationHeight = [uint32]($page.Size.Height*$scale)
    if (!$options.DestinationWidth -or !$options.DestinationHeight) {exit 5}
    $task = $action.Invoke($null,@($page.RenderToStreamAsync($target,$options)))
    $task.Wait()
    $target.Seek(0)
    $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($target)) ([Windows.Graphics.Imaging.BitmapDecoder])
    if ($decoder.PixelWidth -gt 4096 -or $decoder.PixelHeight -gt 4096 -or $decoder.PixelWidth*$decoder.PixelHeight -gt 9000000) {exit 6}
    $bitmap = Wait-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-Result ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $text += ($result.Lines.Text -join [Environment]::NewLine) + [Environment]::NewLine
    $bitmap.Dispose()
    $page.Dispose()
    $target.Dispose()
  }
  $stream.Dispose()
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text)))
} catch {exit 8}`;
const restrict=`import ctypes as c,os,resource as r,sys
# No inherited environment, temporary files, network sockets or helper processes.
r.setrlimit(r.RLIMIT_AS,(384*1024*1024,)*2)
r.setrlimit(r.RLIMIT_CPU,(6,)*2)
for limit in (r.RLIMIT_FSIZE,r.RLIMIT_CORE): r.setrlimit(limit,(0,0))
lib=c.CDLL('libseccomp.so.2')
lib.seccomp_init.restype=c.c_void_p
ctx=c.c_void_p(lib.seccomp_init(0x7fff0000))
if not ctx: sys.exit(2)
for name in (b'socket',b'socketpair',b'connect',b'fork',b'vfork',b'clone',b'clone3',b'ptrace'):
    nr=lib.seccomp_syscall_resolve_name(name)
    if nr>=0 and lib.seccomp_rule_add(ctx,0x50001,nr,0)!=0: sys.exit(2)
if lib.seccomp_load(ctx)!=0: sys.exit(2)
os.execv(sys.argv[1],sys.argv[1:])`;
function pipe(exe,args,env,data,signal,limit=48000){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const p=spawn(exe,args,{shell:false,windowsHide:true,env,stdio:['pipe','pipe','ignore']});
    let size=0,failed=false;
    const parts=[];
    const stop=()=>{failed=true;if(p.pid&&p.exitCode===null)p.kill('SIGKILL');};
    p.once('error',()=>{failed=true;});
    p.stdout.on('error',stop);
    p.stdout.on('data',chunk=>{
      size+=chunk.length;
      if(size>limit)stop();
      else parts.push(chunk);
    });
    p.stdin.on('error',()=>{failed=true;});
    p.once('close',code=>{
      signal.removeEventListener('abort',stop);
      if(!failed&&code===0&&size>0)resolve(Buffer.concat(parts));
      else reject(Error('NO_TEXT'));
    });
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted)stop();
    else p.stdin.end(data);
  });
}
async function linux(bytes,pdf,signal){
  const env={LANG:'C.UTF-8',LC_ALL:'C.UTF-8',OMP_THREAD_LIMIT:'1',HOME:'/nonexistent',PATH:'/usr/bin'};
  const run=(cmd,args,data,limit)=>pipe('/usr/bin/python3',['-I','-c',restrict,'/usr/bin/'+cmd,...args],env,data,signal,limit);
  const ocr=async b=>(await run('tesseract',['stdin','stdout','-l','kor+eng','--psm','6'],b)).toString('utf8');
  if(!pdf)return {text:await ocr(bytes),review:true};
  const meta=(await run('pdfinfo',['-'],bytes)).toString();
  const n=Number(/^Pages:\s*(\d+)\s*$/m.exec(meta)?.[1]);
  if(!n||!/^Encrypted:\s*no\s*$/m.test(meta))throw Error('PDF');
  return readPages(n,signal,async pages=>
    (await run('pdftotext',[...pages,'-enc','UTF-8','-','-'],bytes)).toString(),
    async pages=>{
      const png=await run('pdftoppm',[...pages,'-singlefile','-scale-to','2100','-png','-'],bytes,12*1024*1024);
      if(!images.singlePng(png))throw Error('PDF_IMAGE');
      return ocr(png);
    });
}
async function readPages(n,signal,layer,scan){
  // Read the embedded text of every page first. OCR is supplemental and
  // cannot displace later pages from the character budget.
  const pages=Array.from({length:Math.min(n,3)},(_,i)=>['-f',String(i+1),'-l',String(i+1)]);
  const layers=[],supplements=[];
  const norm=s=>s.normalize('NFKC').replace(/\s+/gu,'');
  for(const p of pages){
    if(signal.aborted)break;
    let text='';
    try{text=(await layer(p)).trim();}catch{}
    layers.push(text.includes('\uFFFD')?'':text);
  }
  // Pages without text have priority over mixed pages.
  const order=pages.map((_,i)=>i).sort((i,j)=>(layers[i]?.length||0)-(layers[j]?.length||0));
  for(const i of order){
    if(signal.aborted)break;
    try{
      const text=(await scan(pages[i])).trim();
      if(text&&!norm(layers[i]||'').includes(norm(text)))supplements.push(text);
    }catch{}
  }
  return {text:[...layers,...supplements].filter(Boolean).join('\n'),review:true};
}
const miss=()=>({text:'',review:true});
let queue=Promise.resolve();
function extract(bytes,options={}){
  if(options.signal?.aborted||!Buffer.isBuffer(bytes)||bytes.length>4*1024*1024)return Promise.resolve(miss());
  const next=queue.then(()=>read(bytes,options));
  queue=next.catch(()=>{});
  return next;
}
// Worker receives just the attachment, never the mailbox credentials.
// The parser loads no external resources or Office applications.
async function documentText(bytes,kind,signal){
  if(signal.aborted||!['hwp','hwpx','doc','docx','xls','xlsx'].includes(kind))return miss();
  const {Worker}=require('node:worker_threads');
  const worker=new Worker(require.resolve('./office-mail-document-reader.cjs'),{
    workerData:{bytes:Uint8Array.from(bytes),kind},env:{},execArgv:[],stdout:true,stderr:true,
    resourceLimits:{maxOldGenerationSizeMb:96,maxYoungGenerationSizeMb:16,stackSizeMb:3}
  });
  const stop=AbortSignal.any([signal,AbortSignal.timeout(5000)]);
  return new Promise(resolve=>{
    let closed=false;
    const finish=result=>{
      if(closed)return;
      closed=true;
      stop.removeEventListener('abort',abort);
      worker.terminate().catch(()=>{});
      resolve(result);
    };
    const abort=()=>finish(miss());
    worker.once('message',result=>finish(stop.aborted?miss():result));
    worker.once('error',abort);
    worker.once('exit',abort);
    stop.addEventListener('abort',abort,{once:true});
    if(stop.aborted)abort();
  });
}
async function read(bytes,{mime,signal,kind}){
  if(signal?.aborted||!Buffer.isBuffer(bytes)||bytes.length<8||bytes.length>4*1024*1024)return miss();
  try{
    const timeout=AbortSignal.timeout(19000);
    const stop=signal?AbortSignal.any([signal,timeout]):timeout;
    if(kind)return await documentText(bytes,kind,stop);
    const pdf=mime==='application/pdf';
    const valid=pdf?bytes.subarray(0,5).toString('latin1')==='%PDF-'&&bytes.subarray(-1024).includes('%%EOF'):
      mime==='image/png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&images.singlePng(bytes):
      mime==='image/jpeg'&&images.singleJpeg(bytes);
    if(!valid)return miss();
    let output;
    if(process.platform==='linux')output=await linux(bytes,pdf,stop);
    else if(process.platform==='win32'){
      const {SystemRoot,TEMP,TMP}=process.env;
      if(!/^[a-z]:[\\/]/i.test(SystemRoot))return miss();
      const env={SystemRoot,TEMP,TMP};
      if(pdf){
        const data=await pipe(win32.join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
          ['-NoLogo','-NonInteractive','-NoProfile','-EncodedCommand',Buffer.from(pdfScript,'utf16le').toString('base64')],
          env,bytes.toString('base64'),stop);
        output={text:Buffer.from(data.toString('ascii'),'base64').toString(),review:true};
      }else{
        const read=images.createReader({launch:(exe,args,opt)=>spawn(exe,args,{...opt,env})});
        output={text:await read(bytes,{signal:stop}),review:true};
      }
    }else return miss();
    // An internal PDF timeout can leave usable pages. External cancellation always wins.
    signal?.throwIfAborted();
    const text=output.text.trim();
    return {text:text.slice(0,8000),review:!text||text.length>8000||output.review};
  }catch{return miss();}
}
module.exports={extract,readPages};
