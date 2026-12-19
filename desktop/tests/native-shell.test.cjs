'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {PLATFORM_ENTRY,DEV_URLS}=require('../src/catalog.cjs');
const {safeEntry,trustedEntry,assertSender,allowedNavigation,nativeContentSecurityPolicy}=require('../src/security.cjs');
const {createNativeContent}=require('../src/native-content.cjs');
test('native platform uses its own exact bundled entry and never grants IPC to web or sibling custom origins',()=>{
  assert.equal(DEV_URLS.platform,PLATFORM_ENTRY);
  for(const mode of ['development','release'])assert.equal(safeEntry(PLATFORM_ENTRY,mode),true);
  assert.equal(trustedEntry(PLATFORM_ENTRY+'#library',PLATFORM_ENTRY,'platform'),true);
  const invalid=['synk-desktop://platform.evil/index.html','synk-desktop://world/index.html','synk-desktop://platform/assets/index.html','synk-desktop://user@platform/index.html','synk-desktop://platform/index.html?product=world','file:///index.html','http://127.0.0.1:4280/synk-account/platform.html'];
  for(const url of invalid){assert.equal(trustedEntry(url,PLATFORM_ENTRY,'platform'),false,url);assert.equal(allowedNavigation(url,PLATFORM_ENTRY,'platform'),false,url);}
  assert.equal(trustedEntry(PLATFORM_ENTRY,PLATFORM_ENTRY,'world'),false);
  const frame={url:PLATFORM_ENTRY},webContents={mainFrame:frame},window={webContents,isDestroyed:()=>false};
  assert.doesNotThrow(()=>assertSender({sender:webContents,senderFrame:frame},window,PLATFORM_ENTRY,'platform'));
  assert.throws(()=>assertSender({sender:webContents,senderFrame:{url:PLATFORM_ENTRY}},window,PLATFORM_ENTRY,'platform'),/UNTRUSTED_SENDER/);
  assert.match(nativeContentSecurityPolicy(),/connect-src 'none'/);assert.match(nativeContentSecurityPolicy(),/frame-src 'none'/);
});
test('native protocol serves only presentation assets with MIME and CSP and blocks main files, foreign hosts and path tricks',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'synk-native-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,'renderer'),{recursive:true});await fs.mkdir(path.join(root,'assets','launcher'),{recursive:true});await fs.mkdir(path.join(root,'src'));
  await fs.writeFile(path.join(root,'renderer','index.html'),'<h1>SYNK Platform</h1>');await fs.writeFile(path.join(root,'renderer','launcher.mjs'),'export const ready=true;');await fs.writeFile(path.join(root,'assets','launcher','mark.svg'),'<svg/>');await fs.writeFile(path.join(root,'src','main.cjs'),'secret-main');
  const serve=createNativeContent({appRoot:root});
  const page=await serve(PLATFORM_ENTRY);assert.equal(page.status,200);assert.match(page.headers.get('content-type'),/^text\/html/);assert.match(page.headers.get('content-security-policy'),/script-src 'self'/);assert.equal(await page.text(),'<h1>SYNK Platform</h1>');
  assert.equal((await serve('synk-desktop://platform/launcher.mjs')).headers.get('content-type'),'text/javascript; charset=utf-8');
  assert.equal((await serve('synk-desktop://platform/assets/launcher/mark.svg')).status,200);
  for(const value of ['synk-desktop://world/index.html','synk-desktop://user@platform/index.html','synk-desktop://platform/index.html?injected=1','synk-desktop://platform/src/main.cjs','synk-desktop://platform/%2e%2e/src/main.cjs','synk-desktop://platform/%252e%252e/src/main.cjs','synk-desktop://platform/assets/..%5c..%5csrc/main.cjs','synk-desktop://platform/assets/sources.json','file:///C:/Windows/System32/cmd.exe'])assert.equal((await serve(value)).status,404,value);
  assert.equal((await serve({url:PLATFORM_ENTRY,method:'POST'})).status,405);
});
// 앱 안의 영상(3D 사무실의 친구들)은 청한 자리만 나눠 준다. 이 답이 없으면 재생도 되풀이도 되지 않는다. 주소와 폴더의 울타리는 다른 파일과 같다
test('native protocol answers a video range with that part only, and a range outside the file with 416',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'synk-native-video-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,'assets','office3d'),{recursive:true});await fs.mkdir(path.join(root,'renderer'));await fs.mkdir(path.join(root,'src'));
  await fs.writeFile(path.join(root,'assets','office3d','a.webm'),'0123456789');await fs.writeFile(path.join(root,'assets','office3d','a.webp'),'0123456789');await fs.writeFile(path.join(root,'src','b.webm'),'secret');
  const serve=createNativeContent({appRoot:root}),url='synk-desktop://platform/assets/office3d/a.webm',ask=(range,at=url)=>serve(new Request(at,{headers:range?{range}:{}}));
  const whole=await ask('bytes=0-');assert.equal(whole.status,206);assert.equal(whole.headers.get('content-type'),'video/webm');assert.equal(whole.headers.get('content-range'),'bytes 0-9/10');assert.equal(whole.headers.get('accept-ranges'),'bytes');assert.match(whole.headers.get('content-security-policy'),/connect-src 'none'/);assert.equal(await whole.text(),'0123456789');
  const part=await ask('bytes=3-5');assert.equal(part.status,206);assert.equal(part.headers.get('content-range'),'bytes 3-5/10');assert.equal(part.headers.get('content-length'),'3');assert.equal(await part.text(),'345');
  const tail=await ask('bytes=8-99');assert.equal(tail.headers.get('content-range'),'bytes 8-9/10');assert.equal(await tail.text(),'89');
  for(const bad of ['bytes=10-','bytes=6-2']){const r=await ask(bad);assert.equal(r.status,416,bad);assert.equal(r.headers.get('content-range'),'bytes */10');}
  // 알아듣지 못한 꼴과 영상이 아닌 파일은 예전처럼 통째로 준다
  for(const [range,at] of [[null,url],['bytes=-3',url],['bytes=0-1,4-5',url],['bytes=0-3','synk-desktop://platform/assets/office3d/a.webp']]){const r=await ask(range,at);assert.equal(r.status,200,String(range));assert.equal(await r.text(),'0123456789');}
  for(const at of ['synk-desktop://platform/src/b.webm','synk-desktop://platform/assets/..%5csrc%5cb.webm','synk-desktop://platform/assets/%2e%2e/src/b.webm'])assert.notEqual((await ask('bytes=0-',at)).status,206,at);
});
test('native protocol rejects asset symlink resolutions escaping their packaged directory',async()=>{
  const root=path.resolve('synthetic-root'),serve=createNativeContent({appRoot:root,readFile:async()=>Buffer.from('should not read'),realpath:async file=>file.endsWith('escape.svg')?path.resolve('outside.svg'):file});
  assert.equal((await serve('synk-desktop://platform/assets/escape.svg')).status,404);
});
