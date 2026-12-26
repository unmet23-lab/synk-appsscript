'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=fs.promises,os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {Readable}=require('node:stream'),{createHash}=require('node:crypto');
const {MANIFEST_URL,MAX_MANIFEST_BYTES,MAX_INSTALLER_BYTES,UPDATE_SIGNING_KEYS,compareVersion,validateManifest,verifyManifestSignature,trustedSigningKeys,createPlatformUpdater}=require('../src/platform-update.cjs');
const {signManifest,keyEntry}=require('../tools/update-signing.cjs');
// Synthetic feed key: every served feed is signed the way the publisher signs it.
const testKey=require('node:crypto').generateKeyPairSync('ed25519'),otherKey=require('node:crypto').generateKeyPairSync('ed25519'),trustedKeys=trustedSigningKeys([keyEntry(testKey.publicKey)]);
const {createStartupUpdateGate}=require('../src/platform-startup-update.cjs');
const payload=Buffer.from('synthetic public Signal installer'),sha=value=>createHash('sha256').update(value).digest('hex');
const now=Date.parse('2026-10-14T12:00:00.000Z');
function manifest({version='0.4.5',buildId='20261015.1',platform='win32',arch='x64',bytes=payload.length,hash=sha(payload),key=testKey.privateKey}={}){
  const releaseId=`platform-preview-${version}`;
  return signManifest({schemaVersion:1,product:'platform',channel:'preview',version,buildId,releaseId,publishedAt:'2026-10-14T11:00:00.000Z',artifacts:[{platform,arch,url:`https://github.com/unmet23-lab/synk-policy/releases/download/${releaseId}/SYNK-Platform-Preview-${version}.${platform==='win32'?'exe':'dmg'}`,bytes,sha256:hash,asarSHA256:'a'.repeat(64)}]},key);
}
const options={platform:'win32',arch:'x64',currentVersion:'0.4.4',currentBuildId:'20261014.1',now};
function response(data,{status=200,headers={}}={}){return {status,headers,body:Readable.from(Array.isArray(data)?data:[Buffer.isBuffer(data)?data:Buffer.from(typeof data==='string'?data:JSON.stringify(data))])};}
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const settled=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
// 따로 적지 않으면 트레이에 숨어 쉬는 앱이다(presence, rest). 창이 보이는 앱은 아래 person()으로 시험한다
async function fixture(t,{platform='win32',arch='x64',enabled=true,document=manifest({platform,arch}),request:customRequest,config:customConfig,...overrides}={}){
  const directory=await fsp.mkdtemp(path.join(os.tmpdir(),'synk-platform-update-')),cacheRoot=path.join(directory,'updates'),requests=[],changes=[],installed=[],opened=[];let quits=0;
  const config=customConfig||{manifestUrl:MANIFEST_URL,channel:'preview',releaseId:'platform-preview-0.4.4',buildId:'20261014.1'};
  const request=async(url,requestOptions)=>{requests.push(url);return customRequest?customRequest(url,requestOptions):url===MANIFEST_URL?response(document):response(payload,{headers:{'content-length':String(payload.length)}});};
  const updater=createPlatformUpdater({enabled,config,currentVersion:'0.4.4',platform,arch,cacheRoot,request,now:()=>now,presence:()=>({visible:false,minimized:false,busy:false,idleMs:0}),rest:{hiddenMs:0},exitHoldMs:0,onChange:value=>changes.push(value),requestQuit:()=>{quits++;},openInstaller:async file=>{installed.push(file);},openDiskImage:async file=>{opened.push(file);return '';},trustedKeys,...overrides});
  t.after(async()=>{updater.dispose();await fsp.rm(directory,{recursive:true,force:true});});
  return {updater,cacheRoot,directory,requests,changes,installed,opened,quits:()=>quits,document};
}
test('canonical versions compare numerically without accepting prereleases, coercion or leading zeroes',()=>{
  assert.equal(compareVersion('0.10.0','0.9.9'),1);assert.equal(compareVersion('0.4.4','0.4.4'),0);assert.equal(compareVersion('0.4.3','0.4.4'),-1);
  for(const version of ['v0.4.4','0.4.4-beta','00.4.4','0.4','0.4.4.1',null,[],{toString:()=> '0.4.4'}])assert.throws(()=>compareVersion(version,'0.4.4'));
});
test('manifest requires the matching product, channel, release, platform and canonical build',()=>{
  assert.equal(validateManifest(manifest(),options).current,false);
  assert.equal(validateManifest(manifest({version:'0.4.4',buildId:'20261014.1'}),options).current,true);
  const invalid=[{schemaVersion:2},{product:'world'},{channel:'stable'},{releaseId:'platform-preview-0.4.3'},{version:['0.4.5']},{buildId:['20261015.1']},{buildId:'../elsewhere'},{publishedAt:'tomorrow'},{publishedAt:'2026-10-20T00:00:00.000Z'},{artifacts:[]},{artifacts:Array(5).fill(manifest().artifacts[0])}];
  for(const patch of invalid)assert.throws(()=>validateManifest({...manifest(),...patch},options));
  assert.throws(()=>validateManifest(manifest({arch:'arm64'}),options),{updateCode:'UPDATE_PLATFORM_UNAVAILABLE'});
});
test('a feed is believed only when a pinned Ed25519 key signed exactly these members',()=>{
  const signed=manifest();assert.equal(verifyManifestSignature(signed,{trustedKeys}),signed.signature.keyId);
  const {signature,...unsigned}=signed;
  const rejected=[unsigned,{...signed,signature:null},{...signed,signature:{...signature,alg:'rsa'}},{...signed,signature:{...signature,extra:1}},{...signed,signature:{...signature,value:signature.value.slice(0,10)+(signature.value[10]==='A'?'B':'A')+signature.value.slice(11)}},{...signed,signature:{...signature,value:signature.value.slice(0,-3)+(signature.value.at(-3)==='A'?'B':'A')+'=='}},
    {...signed,version:'0.4.9'},{...signed,artifacts:[{...signed.artifacts[0],sha256:'b'.repeat(64)}]},{...signed,artifacts:[{...signed.artifacts[0],url:signed.artifacts[0].url.replace('.exe','-x.exe')}]},{...signed,added:true},manifest({key:otherKey.privateKey}),[],null,'feed'];
  for(const value of rejected)assert.throws(()=>verifyManifestSignature(value,{trustedKeys}),{updateCode:'UPDATE_SIGNATURE_INVALID'},JSON.stringify(value)?.slice(0,80));
  assert.throws(()=>verifyManifestSignature(signed,{trustedKeys:[]}),{updateCode:'UPDATE_SIGNATURE_INVALID'});
  // Member order is part of the signed text, and the signature member may sit anywhere in the file.
  const reordered={signature,...unsigned};assert.equal(verifyManifestSignature(reordered,{trustedKeys}),signature.keyId);
  const {schemaVersion,...rest}=unsigned;assert.throws(()=>verifyManifestSignature({...rest,schemaVersion,signature},{trustedKeys}),{updateCode:'UPDATE_SIGNATURE_INVALID'});
  // A feed parsed from its published text verifies the same way, and re-signing gives the same bytes.
  assert.equal(verifyManifestSignature(JSON.parse(JSON.stringify(signed,null,2)),{trustedKeys}),signature.keyId);
  assert.deepEqual(signManifest(signed,testKey.privateKey),signed);
});
test('pinned signing keys are well-formed Ed25519 public keys named by their own hash',()=>{
  assert.ok(Array.isArray(UPDATE_SIGNING_KEYS));assert.doesNotThrow(()=>trustedSigningKeys(UPDATE_SIGNING_KEYS));
  for(const bad of [[{keyId:'0'.repeat(16),spki:keyEntry(testKey.publicKey).spki}],[keyEntry(testKey.publicKey),keyEntry(testKey.publicKey)],[{...keyEntry(require('node:crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).publicKey)}],'keys'])assert.throws(()=>trustedSigningKeys(bad));
});
test('unsigned, foreign-key or altered feeds stop before any installer download',async t=>{
  const {signature,...unsigned}=manifest();
  for(const document of [unsigned,manifest({key:otherKey.privateKey}),{...manifest(),artifacts:[{...manifest().artifacts[0],sha256:'c'.repeat(64)}]}]){
    const f=await fixture(t,{document});const result=await f.updater.checkForUpdate();
    assert.equal(result.state,'error');assert.equal(result.code,'UPDATE_SIGNATURE_INVALID');
    assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_NOT_AVAILABLE');
    await f.updater.checkInBackground();assert.deepEqual(f.requests,[MANIFEST_URL,MANIFEST_URL]);assert.equal(f.quits(),0);assert.deepEqual(f.installed,[]);
  }
  const none=await fixture(t,{trustedKeys:[]});none.updater.start();assert.equal((await none.updater.checkForUpdate()).state,'disabled');assert.equal(none.requests.length,0);
});
test('downgrades and same-version different builds cannot become install candidates',()=>{
  assert.throws(()=>validateManifest(manifest({version:'0.4.3'}),options),{updateCode:'UPDATE_DOWNGRADE_REJECTED'});
  assert.throws(()=>validateManifest(manifest({version:'0.4.4',buildId:'20261014.2'}),options),{updateCode:'UPDATE_BUILD_MISMATCH'});
});
test('artifact metadata rejects invalid size, hashes, duplicate target and URL injection',()=>{
  const original=manifest(),artifact=original.artifacts[0];
  const invalid=[{bytes:0},{bytes:-1},{bytes:1.2},{bytes:'32'},{bytes:MAX_INSTALLER_BYTES+1},{sha256:'A'.repeat(64)},{sha256:[sha(payload)]},{asarSHA256:'bad'},{platform:'linux'},{arch:'ia32'},
    ...['http://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.exe','https://github.com.evil.test/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.exe','https://github.com/other/repo/releases/download/platform-preview-0.4.5/a.exe','https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.4/a.exe','https://user@github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.exe','https://github.com:443/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.exe','https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.exe?redirect=evil','https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/a.cmd','https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.5/%2e%2e/a.exe'].map(url=>({url}))];
  for(const patch of invalid)assert.throws(()=>validateManifest({...original,artifacts:[{...artifact,...patch}]},options),JSON.stringify(patch));
  assert.throws(()=>validateManifest({...original,artifacts:[artifact,artifact]},options));
});
test('initial check stays explicit and five-minute background timer automatically prepares the next update',async t=>{
  let repeat,unrefs=0,clears=0;
  const f=await fixture(t,{setInterval:(fn,ms)=>{repeat=fn;assert.equal(ms,5*60*1000);return {unref(){unrefs++;}};},clearInterval:()=>clears++});
  f.updater.start();f.updater.start();await f.updater.checkForUpdate();
  assert.deepEqual(f.requests,[MANIFEST_URL]);assert.equal(f.updater.snapshot().state,'available');assert.equal(unrefs,1);assert.equal(f.quits(),0);assert.deepEqual(f.installed,[]);
  assert.equal(JSON.stringify(f.updater.snapshot()).includes('https://'),false);assert.equal(JSON.stringify(f.updater.snapshot()).includes(f.directory),false);
  await f.updater.checkInBackground();assert.equal(f.requests.length,3);assert.equal(f.quits(),1);assert.equal(f.updater.snapshot().automatic,true);
  repeat();await settled();assert.equal(f.requests.length,3,'opening installer is not displaced by periodic checking');
  f.updater.dispose();assert.equal(clears,1);
});
test('development, unknown OS and tampered runtime configuration remain disabled without network or cache writes',async t=>{
  for(const extra of [{enabled:false},{platform:'linux'},{config:{manifestUrl:'https://evil.test/preview.json',channel:'preview',releaseId:'platform-preview-0.4.4',buildId:'20261014.1'}},{config:{manifestUrl:MANIFEST_URL,channel:'stable',releaseId:'platform-preview-0.4.4',buildId:'20261014.1'}}]){
    const f=await fixture(t,extra);f.updater.start();assert.equal((await f.updater.checkForUpdate()).state,'disabled');assert.equal((await f.updater.downloadUpdate()).state,'disabled');assert.equal((await f.updater.installUpdate()).state,'disabled');assert.equal(f.requests.length,0);assert.equal(fs.existsSync(f.cacheRoot),false);assert.equal(f.quits(),0);
  }
});
test('an offline check can be retried explicitly and never starts a download',async t=>{
  let online=false;const f=await fixture(t,{request:async()=>{if(!online)throw Error('synthetic offline');return response(manifest());}});
  assert.equal((await f.updater.checkForUpdate()).code,'UPDATE_NETWORK_FAILED');online=true;
  assert.equal((await f.updater.checkForUpdate()).state,'available');assert.equal(f.requests.length,2);assert.equal(f.quits(),0);assert.deepEqual(f.installed,[]);
});
test('a stalled check is aborted within its bound and can be explicitly retried',async t=>{
  let stalled=true;const hold=setTimeout(()=>{},1000);t.after(()=>clearTimeout(hold));
  const f=await fixture(t,{timeoutMs:10,request:async(_url,{signal})=>{if(!stalled)return response(manifest());return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('synthetic aborted')),{once:true});});}});
  assert.equal((await f.updater.checkForUpdate()).code,'UPDATE_TIMEOUT');stalled=false;
  assert.equal((await f.updater.checkForUpdate()).state,'available');assert.equal(f.requests.length,2);
});
test('checking locks duplicate operations to one request and accepts no caller-supplied endpoint',async t=>{
  const wait=deferred();const f=await fixture(t,{request:async()=>{await wait.promise;return response(manifest());}});
  const first=f.updater.checkForUpdate('https://evil.test/'),second=f.updater.checkForUpdate();assert.equal(first,second);
  assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_BUSY');wait.resolve();await first;assert.deepEqual(f.requests,[MANIFEST_URL]);
});
test('manifest response is bounded, rejects malformed JSON, and never follows a manifest redirect',async t=>{
  for(const [reply,code]of [[response('x'.repeat(MAX_MANIFEST_BYTES+1)),'UPDATE_MANIFEST_TOO_LARGE'],[response('{broken'),'UPDATE_INVALID_MANIFEST'],[response('',{status:302,headers:{location:'https://evil.test/manifest'}}),'UPDATE_UNTRUSTED_REDIRECT'],[response('',{status:503}),'UPDATE_HTTP_FAILED']]){
    const f=await fixture(t,{request:async()=>reply});assert.equal((await f.updater.checkForUpdate()).code,code);assert.equal(f.requests.length,1);
  }
});
test('download verifies the public installer bytes before ready and reuses only verified cached content',async t=>{
  const f=await fixture(t);assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_NOT_AVAILABLE');await f.updater.checkForUpdate();
  assert.equal((await f.updater.downloadUpdate('C:\\untrusted.exe')).state,'ready');assert.equal(f.updater.snapshot().progress,100);
  assert.deepEqual(f.requests,[MANIFEST_URL,f.document.artifacts[0].url]);assert.equal(f.quits(),0);assert.deepEqual(f.installed,[]);
  const files=await fsp.readdir(f.cacheRoot);assert.equal(files.length,1);assert.match(files[0],/\.exe$/);assert.equal(sha(await fsp.readFile(path.join(f.cacheRoot,files[0]))),sha(payload));
  await f.updater.downloadUpdate();assert.equal(f.requests.length,2);
});
test('only a validated GitHub release asset redirect is downloaded',async t=>{
  const redirect='https://release-assets.githubusercontent.com/github-production-release-asset/123/synthetic?sig=synthetic';
  const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(manifest()):url.includes('github.com/')?response('',{status:302,headers:{location:redirect}}):response(payload)});
  await f.updater.checkForUpdate();assert.equal((await f.updater.downloadUpdate()).state,'ready');assert.equal(f.requests[2],redirect);
});
test('malicious redirects, response encodings and redirect loops never create a ready installer',async t=>{
  for(const location of ['http://release-assets.githubusercontent.com/github-production-release-asset/1/a','https://evil.test/a.exe','https://release-assets.githubusercontent.com.evil.test/github-production-release-asset/1/a','https://user@release-assets.githubusercontent.com/github-production-release-asset/1/a','https://release-assets.githubusercontent.com/arbitrary/a','https://github.com/evil/repo/releases/download/tag/file.exe']){
    const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(manifest()):response('',{status:302,headers:{location}})});
    await f.updater.checkForUpdate();assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_UNTRUSTED_REDIRECT');assert.equal(f.requests.length,2);assert.deepEqual(await fsp.readdir(f.cacheRoot),[]);
  }
  const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(manifest()):response(payload,{headers:{'content-encoding':'gzip'}})});
  await f.updater.checkForUpdate();assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_INVALID_RESPONSE');
  const loop=await fixture(t,{request:async url=>url===MANIFEST_URL?response(manifest()):response('',{status:302,headers:{location:url}})});
  await loop.updater.checkForUpdate();assert.equal((await loop.updater.downloadUpdate()).code,'UPDATE_UNTRUSTED_REDIRECT');assert.equal(loop.requests.length,5);
});
test('truncated, oversized, wrong-hash and wrong-length transfers delete partial files and can be retried',async t=>{
  for(const bad of [()=>response(payload.subarray(0,3)),()=>response(Buffer.concat([payload,Buffer.from('extra')])),()=>response(Buffer.alloc(payload.length)),()=>response(payload,{headers:{'content-length':'1'}})]){
    let broken=true;const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(manifest()):broken?bad():response(payload)});
    await f.updater.checkForUpdate();assert.equal((await f.updater.downloadUpdate()).code,'UPDATE_INTEGRITY_FAILED');assert.deepEqual(await fsp.readdir(f.cacheRoot),[]);assert.equal(f.quits(),0);
    broken=false;assert.equal((await f.updater.downloadUpdate()).state,'ready');
  }
});
test('concurrent downloads share one stream and cannot race a manifest refresh or installation',async t=>{
  const wait=deferred();const f=await fixture(t,{request:async url=>{if(url===MANIFEST_URL)return response(manifest());await wait.promise;return response(payload);}});
  await f.updater.checkForUpdate();const first=f.updater.downloadUpdate(),second=f.updater.downloadUpdate();assert.equal(first,second);
  assert.equal((await f.updater.checkForUpdate()).code,'UPDATE_BUSY');assert.equal((await f.updater.installUpdate()).code,'UPDATE_BUSY');wait.resolve();assert.equal((await first).state,'ready');assert.equal(f.requests.length,2);
});

test('reopening during a manual download joins the existing stream then automatically hands off without a busy dead-end',async t=>{
  const wait=deferred(),started=deferred();let gate;
  const f=await fixture(t,{request:async url=>{if(url===MANIFEST_URL)return response(manifest());return {status:200,headers:{},body:Readable.from((async function*(){yield payload.subarray(0,3);started.resolve();await wait.promise;yield payload.subarray(3);})())};},onChange:state=>gate?.observe(state)});
  await f.updater.checkForUpdate();const manual=f.updater.downloadUpdate();await started.promise;
  gate=createStartupUpdateGate({updater:f.updater,platform:'win32'});const pending=gate.start();await settled();assert.equal(gate.snapshot().state,'downloading');wait.resolve();await manual;await pending;
  assert.equal(gate.snapshot().state,'installing');assert.equal(f.quits(),1);assert.equal(f.requests.length,2);assert.equal(f.updater.snapshot().state,'opening');
});

test('automatic installer mode is passed only when explicitly requested and periodic checks never opt in',async t=>{
  const modes=[];const f=await fixture(t,{openInstaller:async(_file,options)=>modes.push(options)});await f.updater.checkForUpdate();await f.updater.downloadUpdate();await f.updater.installUpdate({automatic:true});await f.updater.completeInstall();assert.equal(modes[0].automatic,true);assert.equal(modes[0].artifact.sha256,sha(payload));assert.equal(modes[0].version,'0.4.5');
});

// 인터넷 실패(UPDATE_NETWORK_FAILED)는 확인 단계에서 글 없이 지금 판을 연다(1-가 구현 설계 5절). 실패 장면을 기다리게 하려고 피드 주소 실패(503)를 쓴다
test('periodic checking pauses while a reopen gate waits for an error choice and resumes after current-version choice',async t=>{
  let tick,online=true,gate;const f=await fixture(t,{setInterval:fn=>{tick=fn;return {unref(){}};},clearInterval:()=>{},request:async()=>{if(!online)return response('',{status:503});return response(manifest({version:'0.4.4',buildId:'20261014.1'}));},onChange:value=>gate?.observe(value)});
  f.updater.start();await f.updater.waitForIdle();online=false;gate=createStartupUpdateGate({updater:f.updater});await gate.start();assert.equal(gate.snapshot().state,'error');const count=f.requests.length;online=true;tick();await settled();assert.equal(f.requests.length,count);assert.equal(gate.snapshot().canOpenCurrent,true);gate.openCurrent();tick();await f.updater.waitForIdle();assert.equal(f.requests.length,count+1);
});

test('successful current-version check removes old/current updater cache files and the pieces of cut-off downloads, only for this target',async t=>{
  const f=await fixture(t,{document:manifest({version:'0.4.4',buildId:'20261014.1'})});await fsp.mkdir(f.cacheRoot);
  const name=(version,platform='win32',arch='x64',ext='exe')=>`platform-preview-${version}-20261014.1-${platform}-${arch}-${'a'.repeat(64)}.${ext}`;
  // 받는 중에 앱이나 PC를 끄면 조각이 남는다. 어느 판을 받다 만 것이든 쓸 데가 없다
  const piece=file=>file+'.01234567-89ab-cdef-0123-456789abcdef.partial';
  const removed=[name('0.4.3'),name('0.4.4'),piece(name('0.4.3')),piece(name('0.4.5'))],preserved=[name('0.4.5'),name('0.4.3','darwin','arm64','dmg'),piece(name('0.4.3','darwin','arm64','dmg')),'user-document.txt','pending-auto-update.json',name('0.4.3')+'.partial'];
  for(const file of [...removed,...preserved])await fsp.writeFile(path.join(f.cacheRoot,file),'synthetic');
  const directory=name('0.4.2');await fsp.mkdir(path.join(f.cacheRoot,directory));await f.updater.checkForUpdate();
  assert.deepEqual((await fsp.readdir(f.cacheRoot)).sort(),[...preserved,directory].sort());
});

test('files left from an earlier version or a cut-off download are removed before the new download needs the room',async t=>{
  // 받은 뒤에 치우면 저장 공간이 빠듯한 PC에서는 새 판을 영영 받지 못한다
  let at=null;const name=(version,hash,tail='')=>`platform-preview-${version}-20261015.1-win32-x64-${hash.repeat(64)}.exe${tail}`,piece='.01234567-89ab-cdef-0123-456789abcdef.partial';
  const f=await fixture(t,{request:url=>{if(url===MANIFEST_URL)return response(manifest());at=fs.readdirSync(f.cacheRoot);return response(payload,{headers:{'content-length':String(payload.length)}});}});
  await fsp.mkdir(f.cacheRoot);const newer=name('0.4.6','b');
  for(const file of [name('0.4.4','a'),name('0.4.4','a',piece),name('0.4.5','a',piece),newer])await fsp.writeFile(path.join(f.cacheRoot,file),'synthetic');
  await f.updater.checkForUpdate();assert.equal((await f.updater.downloadUpdate()).state,'ready');
  assert.deepEqual(at,[newer],'받기 시작할 때 남은 파일');
});
test('background tick downloads then requests guarded automatic installation without launching the wrapper early',async t=>{
  let tick;const f=await fixture(t,{setInterval:(fn,ms)=>{assert.equal(ms,300000);tick=fn;return {unref(){}};},clearInterval:()=>{}});
  f.updater.start({check:false});tick();await settled();await f.updater.checkInBackground();
  for(let i=0;i<20&&f.updater.snapshot().state!=='opening';i++){await f.updater.waitForIdle();await settled();}
  assert.equal(f.updater.snapshot().state,'opening');assert.equal(f.updater.snapshot().automatic,true);assert.equal(f.quits(),1);assert.equal(f.installed.length,0);assert.deepEqual(f.requests,[MANIFEST_URL,f.document.artifacts[0].url]);
  await f.updater.completeInstall();assert.equal(f.installed.length,1);
});

test('cancelling a background quit keeps checking but never repeats installation of the same release in this session',async t=>{
  let latest=manifest();const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(latest):response(payload)});
  await f.updater.checkInBackground();f.updater.cancelInstall();assert.equal(f.updater.snapshot().automatic,false);
  await f.updater.checkInBackground();await f.updater.checkInBackground();assert.equal(f.quits(),1);assert.equal(f.requests.filter(url=>url===MANIFEST_URL).length,3);assert.equal(f.updater.snapshot().state,'ready');
  latest=manifest({version:'0.4.6',buildId:'20261016.1'});await f.updater.checkInBackground();assert.equal(f.quits(),2);assert.equal(f.updater.snapshot().latestVersion,'0.4.6');
});

test('explicit reopen rechecks and can install a release deferred by a background draft cancellation',async t=>{
  let gate;const f=await fixture(t,{onChange:value=>gate?.observe(value)});await f.updater.checkInBackground();f.updater.cancelInstall();await f.updater.checkInBackground();assert.equal(f.quits(),1);
  gate=createStartupUpdateGate({updater:f.updater});await gate.start();assert.equal(gate.snapshot().state,'installing');assert.equal(f.quits(),2);
});

test('background network and download failures retry on a later tick without an immediate retry loop',async t=>{
  let phase='offline';const f=await fixture(t,{request:async url=>{if(phase==='offline')throw Error('synthetic offline');if(url===MANIFEST_URL)return response(manifest());return response(phase==='bad-download'?Buffer.from('invalid'):payload);}});
  await f.updater.checkInBackground();assert.equal(f.updater.snapshot().code,'UPDATE_NETWORK_FAILED');assert.equal(f.requests.length,1);assert.equal(f.quits(),0);
  phase='bad-download';await f.updater.checkInBackground();assert.equal(f.updater.snapshot().code,'UPDATE_INTEGRITY_FAILED');assert.equal(f.quits(),0);
  phase='online';await f.updater.checkInBackground();assert.equal(f.updater.snapshot().state,'opening');assert.equal(f.quits(),1);
});

test('failed READY handoff never repeatedly closes the app for the same release, while later releases remain eligible',async t=>{
  let latest=manifest();const f=await fixture(t,{request:async url=>url===MANIFEST_URL?response(latest):response(payload),openInstaller:async()=>{throw Object.assign(Error('synthetic blocked'),{updateCode:'UPDATE_HANDOFF_FAILED'});}});
  await f.updater.checkInBackground();await f.updater.completeInstall();assert.equal(f.updater.snapshot().state,'error');await f.updater.checkInBackground();assert.equal(f.quits(),1);assert.equal(f.updater.snapshot().state,'ready');
  latest=manifest({version:'0.4.6',buildId:'20261016.1'});await f.updater.checkInBackground();assert.equal(f.quits(),2);
});

test('a gate inherits an in-flight background download without duplicate transfer or installation',async t=>{
  const waiting=deferred(),started=deferred();let gate;
  const f=await fixture(t,{onChange:value=>gate?.observe(value),request:async url=>url===MANIFEST_URL?response(manifest()):{status:200,headers:{},body:Readable.from((async function*(){yield payload.subarray(0,2);started.resolve();await waiting.promise;yield payload.subarray(2);})())}});
  const background=f.updater.checkInBackground();await started.promise;gate=createStartupUpdateGate({updater:f.updater});const pending=gate.start();waiting.resolve();await Promise.all([background,pending]);assert.equal(f.quits(),1);assert.equal(f.requests.length,2);assert.equal(gate.snapshot().state,'installing');
});

test('a gate joins an already-opening background install and does not request a second quit',async t=>{
  let gate;const f=await fixture(t,{onChange:value=>gate?.observe(value)});await f.updater.checkInBackground();assert.equal(f.quits(),1);gate=createStartupUpdateGate({updater:f.updater});await gate.start();assert.equal(f.quits(),1);assert.equal(gate.snapshot().state,'installing');
});

test('verified rollback release stays deferred after opening the current version until an explicit new gate',async t=>{
  let gate;const f=await fixture(t,{onChange:value=>gate?.observe(value)});
  gate=createStartupUpdateGate({updater:f.updater,recoveryCode:'UPDATE_RECOVERED',recoveryReleaseId:'platform-preview-0.4.5'});await gate.start();gate.openCurrent();await f.updater.checkInBackground();assert.equal(f.quits(),0);assert.equal(f.requests.length,1);assert.equal(f.updater.snapshot().state,'available');
  gate=createStartupUpdateGate({updater:f.updater});let behind;const again=f.updater.checkInBackground;f.updater.checkInBackground=()=>behind=again();await gate.start();assert.equal(gate.isBlocking(),false);await behind;assert.equal(f.quits(),1);
});

test('hasDownloaded answers only for a complete file of the newer version',async t=>{
  const f=await fixture(t);assert.equal(await f.updater.hasDownloaded(),false,'before a check');await f.updater.checkForUpdate();assert.equal(await f.updater.hasDownloaded(),false,'nothing received');
  await f.updater.downloadUpdate();assert.equal(await f.updater.hasDownloaded(),true);
  const [name]=(await fsp.readdir(f.cacheRoot)).filter(value=>value.endsWith('.exe')),again=createPlatformUpdater({enabled:true,config:{manifestUrl:MANIFEST_URL,channel:'preview',releaseId:'platform-preview-0.4.4',buildId:'20261014.1'},currentVersion:'0.4.4',platform:'win32',arch:'x64',cacheRoot:f.cacheRoot,request:async()=>response(manifest()),now:()=>now,requestQuit(){},openInstaller:async()=>{},trustedKeys});
  t.after(()=>again.dispose());await again.checkForUpdate();assert.equal(await again.hasDownloaded(),true,'a file kept by the previous run');
  await fsp.writeFile(path.join(f.cacheRoot,name),'part');assert.equal(await again.hasDownloaded(),false,'a file of another size');
});

test('Mac background tick downloads a verified DMG without quitting or opening it automatically',async t=>{
  const f=await fixture(t,{platform:'darwin',arch:'arm64'});await f.updater.checkInBackground();assert.equal(f.updater.snapshot().state,'ready');assert.equal(f.updater.snapshot().automatic,false);assert.equal(f.quits(),0);assert.equal(f.opened.length,0);await f.updater.checkInBackground();assert.equal(f.requests.length,3);assert.equal(f.opened.length,0);
});
// ── 받아 둔 새 판으로 언제 바꾸는가(2026-12-25) ── 사람이 창을 보고 있는 동안에는 받아만 두고 닫지 않는다. 창이 모두 숨거나 최소화된 채
// 쉬고 있을 때, 앱을 끌 때, 다음에 켤 때 바꾼다. 아래 시험은 앱이 하듯 5분마다 확인을 부르고 시계와 창 상태를 함께 돌린다.
const MINUTE=60*1000,HOUR=60*MINUTE,QUIT_NOTE='quit-after-install.json';
async function person(t,view={},overrides={}){
  const seen={visible:true,minimized:false,busy:false,idleMs:0,...view},clock={at:now};
  const f=await fixture(t,{now:()=>clock.at,presence:()=>seen,rest:undefined,...overrides});
  const check=()=>f.updater.checkInBackground(),pass=async ms=>{for(const end=clock.at+ms;clock.at<end;){clock.at+=5*MINUTE;await check();}};
  return {...f,view:seen,clock,check,pass,downloads:()=>f.requests.filter(url=>url!==MANIFEST_URL).length};
}
const feedOf=latest=>async url=>url===MANIFEST_URL?response(latest()):response(payload);
test('a window somebody can see is never closed: the new version is only kept ready and the install button stays usable',async t=>{
  const f=await person(t);await f.check();
  const {state,automatic,code}=f.updater.snapshot();assert.equal(f.quits(),0,'the app closed under the person using it');assert.deepEqual({state,automatic,code},{state:'ready',automatic:false,code:null});
  assert.equal(f.changes.some(value=>value.automatic),false,'the screen was told that the app closes by itself after the download');
  // 화면은 waiting을 보고 「앱을 쓰지 않을 때 저절로 바뀝니다」라고 말한다. 다 받았다고 알리는 그 판에 들어 있어야 옛 글이 남지 않는다
  assert.deepEqual(f.changes.filter(value=>value.waiting).map(value=>value.state),['ready']);assert.equal(f.changes.at(-1).waiting,true);
  const told=f.changes.length;await f.pass(8*HOUR);
  assert.equal(f.quits(),0);assert.equal(f.changes.length,told,'the install button must not blink every five minutes');assert.equal(f.downloads(),1);
});
test('a hidden app updates by itself after a few minutes and a minimized one after half an hour',async t=>{
  for(const [view,early] of [[{visible:false},0],[{visible:false,minimized:true},25*MINUTE]]){
    const f=await person(t,view),label=JSON.stringify(view);await f.check();await f.pass(early);assert.equal(f.quits(),0,label);
    await f.pass(10*MINUTE);assert.equal(f.quits(),1,label);assert.equal(f.updater.snapshot().state,'opening',label);assert.equal(f.updater.snapshot().automatic,true,label);
  }
});
test('the screen is told that a version waits to change by itself only while that is true',async t=>{
  // Mac은 받아 두기만 하고 사람이 설치 파일을 연다
  const mac=await fixture(t,{platform:'darwin',arch:'arm64'});await mac.updater.checkInBackground();assert.equal(mac.updater.snapshot().state,'ready');assert.equal(mac.updater.snapshot().waiting,false);
  // 끄기를 취소했거나 설치기가 뜨지 못한 판은 앱을 다시 열 때까지 저절로 바꾸지 않는다. 그동안은 사람이 할 일로 알린다
  const f=await person(t),last=()=>f.changes.at(-1);await f.check();await f.updater.installUpdate();assert.equal(last().waiting,false,'an install on its way no longer waits');
  f.updater.cancelInstall();assert.deepEqual([last().state,last().code,last().waiting],['ready','UPDATE_EXIT_CANCELLED',false]);
  await f.pass(10*MINUTE);assert.deepEqual([last().state,last().code,last().waiting],['ready',null,false]);const told=f.changes.length;await f.pass(HOUR);assert.equal(f.changes.length,told);
  await f.updater.reopenCheck();assert.deepEqual([last().state,last().waiting,f.changes.length],['ready',true,told+1],'the screen kept asking for an install the app now does by itself');
  await f.pass(HOUR);assert.equal(f.changes.length,told+1);
});
test('using the app again starts the wait over',async t=>{
  for(const touch of [f=>f.updater.noticeUse(),f=>f.updater.reopenCheck(),async f=>{f.view.visible=true;await f.check();f.view.visible=false;}]){
    const f=await person(t,{visible:false,minimized:true});await f.check();await f.pass(25*MINUTE);
    await touch(f);await f.pass(20*MINUTE);assert.equal(f.quits(),0);await f.pass(20*MINUTE);assert.equal(f.quits(),1);
  }
});
test('a call, an unsaved draft or an unknown window state keeps even a hidden app open',async t=>{
  for(const presence of [()=>({visible:false,minimized:false,busy:true,idleMs:9*HOUR}),()=>null,()=>{throw Error('synthetic');},()=>({busy:false,idleMs:9*HOUR}),()=>({visible:false,minimized:false}),undefined]){
    const f=await person(t,{},{presence});await f.check();await f.pass(HOUR);assert.equal(f.quits(),0,String(presence));assert.equal(f.updater.snapshot().state,'ready');
  }
});
test('an app whose window stays open for days still moves on, at dawn or later whenever nobody touches the PC',async t=>{
  // 시각은 그 PC의 시각이다. 새 판을 받은 날이 14일, 이틀을 넘긴 새벽이 17일, 나흘을 넘긴 낮이 19일이다
  const local=(day,hour)=>new Date(2026,9,day,hour).getTime();
  for(const [at,idleMs,want] of [[local(15,4),HOUR,0],[local(17,4),HOUR,1],[local(17,4),5*MINUTE,0],[local(17,14),HOUR,0],[local(19,14),HOUR,1],[local(19,14),5*MINUTE,0]]){
    let latest=manifest();const f=await person(t,{},{request:feedOf(()=>latest)}),label=new Date(at)+' '+idleMs;await f.check();
    // 날마다 더 새 판이 나와도 처음 미룬 때부터 잰다
    f.clock.at+=6*HOUR;latest=manifest({version:'0.4.6',buildId:'20261016.1'});await f.check();assert.equal(f.updater.snapshot().latestVersion,'0.4.6');
    f.clock.at=at-10*MINUTE;await f.check();f.view.idleMs=idleMs;await f.pass(10*MINUTE);assert.equal(f.quits(),want,label);
  }
});
test('a PC that has just woken up does not lose the app in its first minutes',async t=>{
  const f=await person(t,{visible:false});await f.check();f.clock.at+=9*HOUR;await f.check();assert.equal(f.quits(),0,'the hours the PC slept are not hours the app rested');
  await f.pass(5*MINUTE);assert.equal(f.quits(),1);
});
test('a newer version replaces the kept one, its superseded file is removed, and a withdrawn version is not installed',async t=>{
  let latest=manifest();const f=await person(t,{},{request:feedOf(()=>latest)});await f.check();
  latest=manifest({version:'0.4.6',buildId:'20261016.1'});await f.pass(5*MINUTE);
  const files=await fsp.readdir(f.cacheRoot);assert.equal(files.length,1);assert.match(files[0],/^platform-preview-0\.4\.6-/);assert.equal(f.updater.snapshot().state,'ready');assert.equal(f.quits(),0);
  latest=manifest({version:'0.4.4',buildId:'20261014.1'});await f.pass(5*MINUTE);assert.equal(f.updater.snapshot().state,'current');
  f.updater.noticeUse();assert.equal(f.updater.needsInstallHandoff(),false);f.view.visible=false;await f.pass(HOUR);assert.equal(f.quits(),0);
});
test('a short internet loss keeps the downloaded version ready, while an untrusted feed is still reported',async t=>{
  let reply=()=>response(manifest());const f=await person(t,{visible:false},{request:async url=>url===MANIFEST_URL?reply():response(payload)});await f.check();const told=f.changes.length;
  for(const lost of [()=>{throw Error('synthetic offline');},()=>response('',{status:503})]){
    reply=lost;await f.pass(30*MINUTE);assert.equal(f.updater.snapshot().state,'ready');assert.equal(f.changes.length,told);
    assert.equal(f.quits(),0,'without a fresh answer it is not known that this is still the newest version');
  }
  reply=()=>response(manifest({key:otherKey.privateKey}));await f.pass(5*MINUTE);assert.equal(f.updater.snapshot().code,'UPDATE_SIGNATURE_INVALID');
});
test('a kept file that was damaged is downloaded again instead of failing every time',async t=>{
  const f=await person(t,{visible:false});await f.check();await fsp.writeFile(path.join(f.cacheRoot,(await fsp.readdir(f.cacheRoot))[0]),Buffer.alloc(payload.length));
  await f.pass(5*MINUTE);assert.equal(f.updater.snapshot().code,'UPDATE_INTEGRITY_FAILED');assert.equal(f.quits(),0);
  await f.pass(5*MINUTE);assert.equal(f.downloads(),2);assert.equal(f.quits(),1);
});
test('the install button hands a kept version over at once on the automatic path, and opens the setup window only after that path failed',async t=>{
  const tokens=[],opened=[];let broken=true;
  const f=await person(t,{},{prepareHandoff:async info=>{tokens.push(info.token);},openInstaller:async(_file,options)=>{opened.push(options);if(broken)throw Object.assign(Error('synthetic'),{updateCode:'UPDATE_HANDOFF_FAILED'});}});
  await f.check();assert.equal((await f.updater.installUpdate()).state,'opening');assert.equal(f.quits(),1);assert.equal(f.updater.snapshot().automatic,true);
  await f.updater.completeInstall();assert.equal(opened[0].automatic,true);assert.equal(opened[0].token,tokens[0]);
  broken=false;await f.pass(5*MINUTE);assert.equal(f.updater.snapshot().state,'ready');await f.updater.installUpdate();await f.updater.completeInstall();
  assert.equal(opened[1].automatic,false);assert.equal(opened[1].token,undefined);
});
test('pressing the install button during a background check waits for that check instead of being ignored',async t=>{
  let hold=null;const f=await person(t,{},{request:async url=>{if(url!==MANIFEST_URL)return response(payload);await hold?.promise;return response(manifest());}});
  await f.check();hold=deferred();const checking=f.check(),pressed=f.updater.installUpdate();assert.equal(f.updater.snapshot().state,'ready');
  hold.resolve();assert.equal((await pressed).state,'opening');await checking;assert.equal(f.quits(),1);
});
test('a window opened while the quiet handoff is being prepared stays open, and the version is not given up',async t=>{
  const cancelled=[];let opens=1,f=null;
  f=await person(t,{visible:false},{prepareHandoff:async()=>{if(opens-->0)f.view.visible=true;},onHandoffCancelled:info=>cancelled.push(info.reason)});
  await f.check();await f.pass(5*MINUTE);assert.equal(f.quits(),0);assert.equal(f.updater.snapshot().state,'ready');assert.equal(f.updater.snapshot().automatic,false);assert.deepEqual(cancelled,['cancel']);
  f.view.visible=false;await f.pass(10*MINUTE);assert.equal(f.quits(),1);
});
test('quitting the app installs the kept version silently, and the app the installer reopens closes again',async t=>{
  const tokens=[],opened=[];const f=await person(t,{},{prepareHandoff:async info=>{tokens.push(info.token);},openInstaller:async(_file,options)=>{opened.push(options);}});
  await f.check();assert.equal(f.updater.needsInstallHandoff(),false,'a run nobody used (it only passed one screen on) must not start an install when it ends');
  f.updater.noticeUse();assert.equal(f.updater.needsInstallHandoff(),true);
  assert.equal((await f.updater.completeInstall()).ok,true);assert.equal(f.updater.needsInstallHandoff(),false);assert.equal(f.quits(),0);
  assert.equal(opened.length,1);assert.equal(opened[0].automatic,true);assert.equal(opened[0].token,tokens[0]);
  const reopen=(arrival,at=now+MINUTE)=>createPlatformUpdater({enabled:true,config:{manifestUrl:MANIFEST_URL,channel:'preview',releaseId:'platform-preview-0.4.5',buildId:'20261015.1'},currentVersion:'0.4.5',platform:'win32',arch:'x64',cacheRoot:f.cacheRoot,now:()=>at,trustedKeys}).quitAfterInstall(arrival);
  const note=await fsp.readFile(path.join(f.cacheRoot,QUIT_NOTE));
  assert.equal(reopen({kind:'updated',visibility:'hidden'}),true);assert.equal(reopen({kind:'updated',visibility:'hidden'}),false,'the note counts once');
  // 바꾸는 사이 사람이 앱을 켰거나(앞으로 도착), 사람이 직접 켠 실행이거나, 오래된 표시면 켜 둔다
  for(const [arrival,at] of [[{kind:'updated',visibility:'front'}],[null],[{kind:'updated',visibility:'hidden'},now+2*HOUR]]){
    await fsp.writeFile(path.join(f.cacheRoot,QUIT_NOTE),note);assert.equal(reopen(arrival,at),false);assert.equal(fs.existsSync(path.join(f.cacheRoot,QUIT_NOTE)),false);
  }
});
test('an install on quit that fails never brings the app back',async t=>{
  const damage=async f=>fsp.writeFile(path.join(f.cacheRoot,(await fsp.readdir(f.cacheRoot))[0]),Buffer.alloc(payload.length)),blockNote=f=>fsp.mkdir(path.join(f.cacheRoot,QUIT_NOTE));
  for(const [name,before,overrides] of [['installer',async()=>{},{openInstaller:async()=>{throw Error('synthetic');}}],['damaged file',damage,{}],['no room for the note',blockNote,{}],['preparation',async()=>{},{prepareHandoff:async()=>{throw Error('synthetic');}}]]){
    const f=await person(t,{},overrides);await f.check();f.updater.noticeUse();await before(f);assert.equal(f.updater.needsInstallHandoff(),true,name);
    assert.equal((await f.updater.completeInstall()).ok,true,name);assert.equal(f.updater.needsInstallHandoff(),false,name);
    assert.equal(f.installed.length,name==='preparation'?1:0,name);if(name==='installer')assert.equal(fs.existsSync(path.join(f.cacheRoot,QUIT_NOTE)),false);
  }
});
test('reopening the app in the pause after quitting restarts it, and a second quit or a disposed updater simply ends it',async t=>{
  let restarts=0,left=0;const f=await person(t,{},{exitHoldMs:HOUR,relaunch:()=>{restarts++;},onLeave:()=>{left++;}});await f.check();assert.equal(f.updater.noticeUse(),false);
  const leaving=f.updater.completeInstall();await settled();assert.equal(f.updater.needsInstallHandoff(),false);assert.equal(left,1,'the tray icon must go as soon as the person has quit');
  assert.equal(f.updater.noticeUse(),true);assert.equal(f.updater.noticeUse(),true);assert.equal((await leaving).ok,true);assert.equal(restarts,1);assert.equal(f.installed.length,0);
  const g=await person(t,{},{exitHoldMs:HOUR,relaunch:()=>{restarts++;}});await g.check();g.updater.noticeUse();
  const closing=g.updater.completeInstall();await settled();g.updater.dispose();assert.equal((await closing).ok,true);assert.equal(restarts,1);assert.equal(g.installed.length,0);
});
test('an address that calls the app back while it quits goes to the next run, also when that run starts late',async t=>{
  const seen=[],address=['--','synk-solio:backup?topic=status'],relaunch=args=>seen.push(args);
  const f=await person(t,{},{exitHoldMs:HOUR,relaunch});await f.check();assert.equal(f.updater.noticeUse(address),false,'an app that stays open reads the address itself');
  const leaving=f.updater.completeInstall();await settled();assert.equal(f.updater.noticeUse(address),true);assert.equal(f.updater.noticeUse(),true);assert.equal((await leaving).ok,true);assert.deepEqual(seen,[address]);
  // 설치기가 뜨지 못해 뒤늦게 켤 때
  const launching=deferred(),g=await person(t,{},{relaunch,openInstaller:async()=>{await launching.promise;throw Error('synthetic');}});await g.check();g.updater.noticeUse();
  const closing=g.updater.completeInstall(),note=path.join(g.cacheRoot,QUIT_NOTE);while(!fs.existsSync(note))await settled();await settled();
  assert.equal(g.updater.noticeUse(address),true);assert.equal(seen.length,1);launching.resolve();assert.equal((await closing).ok,true);assert.deepEqual(seen,[address,address]);
  // 주소 없이 부르면 옛 인자를 잇지 않는다
  const h=await person(t,{},{exitHoldMs:HOUR,relaunch});await h.check();h.updater.noticeUse();const ending=h.updater.completeInstall();await settled();h.updater.noticeUse();await ending;assert.deepEqual(seen.at(-1),[]);
});
test('reopening the app while the installer is already starting keeps the updated app open instead of starting the old one',async t=>{
  let restarts=0;const launching=deferred(),f=await person(t,{},{relaunch:()=>{restarts++;},openInstaller:()=>launching.promise});await f.check();f.updater.noticeUse();
  const leaving=f.updater.completeInstall(),note=path.join(f.cacheRoot,QUIT_NOTE);while(!fs.existsSync(note))await settled();await settled();
  assert.equal(f.updater.needsInstallHandoff(),true,'a second quit waits for the installer');assert.equal(f.updater.noticeUse(),true);
  assert.equal(restarts,0,'the old program must not start while its files are being replaced');assert.equal(fs.existsSync(note),false);
  launching.resolve();assert.equal((await leaving).ok,true);assert.equal(f.updater.needsInstallHandoff(),false);
});
test('a person who reopens the app during those seconds always gets a window: the installer comes forward, or the app starts again when the installer did not',async t=>{
  for(const starts of [true,false]){
    const seen=[],launching=deferred();const f=await person(t,{},{relaunch:()=>seen.push('app'),showInstaller:()=>seen.push('installer'),openInstaller:async()=>{await launching.promise;if(!starts)throw Error('synthetic');}});
    await f.check();f.updater.noticeUse();const leaving=f.updater.completeInstall(),note=path.join(f.cacheRoot,QUIT_NOTE);while(!fs.existsSync(note))await settled();await settled();
    f.updater.noticeUse();assert.deepEqual(seen,[],'an installer that has not answered yet would drop the request');
    launching.resolve();assert.equal((await leaving).ok,true);f.updater.noticeUse();assert.deepEqual(seen,[starts?'installer':'app']);
  }
  // 설치기가 답한 뒤 앱이 끝나기 바로 앞에 열어도 같다
  const late=[],g=await person(t,{},{showInstaller:()=>late.push('installer')});await g.check();g.updater.noticeUse();await g.updater.completeInstall();assert.deepEqual(late,[]);
  assert.equal(g.updater.noticeUse(),true);assert.deepEqual(late,['installer']);assert.equal(fs.existsSync(path.join(g.cacheRoot,QUIT_NOTE)),false);
});
test('whenever a person reopens the app while it hands over, either the old app starts again or the installer runs, never both',async t=>{
  for(let turns=0;turns<16;turns++){
    const seen=[];let prepared=false;
    const f=await person(t,{},{relaunch:()=>seen.push('app'),showInstaller:()=>seen.push('installer'),prepareHandoff:async()=>{prepared=true;}});
    await f.check();f.updater.noticeUse();const leaving=f.updater.completeInstall();while(!prepared)await new Promise(setImmediate);
    for(let i=0;i<turns;i++)await new Promise(setImmediate);
    f.updater.noticeUse();assert.equal((await leaving).ok,true);assert.deepEqual([seen,f.installed.length],seen[0]==='app'?[['app'],0]:[['installer'],1],turns+'번째 차례에 다시 열었을 때');
  }
});
test('quitting a tray app nobody opened while it prepares a quiet update ends it instead of bringing a window up',async t=>{
  const found=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replace(/\r\n/g,'\n').match(/app\.on\('will-quit',event=>\{\n[\s\S]*?\n\}\);\n/);assert.ok(found,'will-quit handler moved');
  const preparing=deferred();let quitting=false;
  const f=await person(t,{},{presence:()=>({visible:false,minimized:false,busy:quitting,idleMs:0}),prepareHandoff:()=>preparing.promise});
  const handlers={},calls=[],context={app:{on:(name,fn)=>{handlers[name]=fn;},quit:()=>calls.push('quit')},curtain:null,quitSequence:{hold:()=>false,reset(){}},platformUpdate:f.updater,handoffVisibility:null,waitingForFirstWindow:true,quittingRequested:true,
    startupGate:null,startupWindow:null,platformTray:null,window:null,createWindow:()=>calls.push('window'),endHandoff(){},endHandoffWhenShown(){},Promise};
  vm.createContext(context);vm.runInContext(found[0],context);
  await f.check();f.clock.at+=5*MINUTE;const checking=f.check();while(f.updater.snapshot().state!=='opening')await settled();
  // 준비하는 몇 초 사이에 트레이에서 「완전히 종료」를 눌렀다
  quitting=true;handlers['will-quit']({preventDefault(){}});preparing.resolve();await checking;await settled();
  assert.deepEqual(calls,['quit']);assert.equal(f.installed.length,0);
});
test('a version whose quit was cancelled for a draft, and a Mac, are not installed on quit',async t=>{
  const f=await person(t);await f.check();f.updater.noticeUse();await f.updater.installUpdate();f.updater.cancelInstall();assert.equal(f.updater.needsInstallHandoff(),false);
  const mac=await person(t,{},{platform:'darwin',arch:'arm64'});await mac.check();mac.updater.noticeUse();assert.equal(mac.updater.snapshot().state,'ready');assert.equal(mac.updater.needsInstallHandoff(),false);
});
test('the main process answers for its windows: one visible window, a call, a sound or an unsaved draft keeps the app open',async()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replace(/\r\n/g,'\n'),found=main.match(/(?:const workSeen=new Map\(\);\n)?(?:async function officeAtWork\(\)\{[\s\S]*?)?async function updatePresence\(\)\{\n[\s\S]*?\n\}\n/);assert.ok(found,'updatePresence moved');
  const win=shape=>({isDestroyed:()=>shape==='closed',isVisible:()=>shape!=='hidden',isMinimized:()=>shape==='minimized'});
  const stage=({own=null,others=[],draft=false,sound=false,call=false,space=false,quitting=false,signedIn=true,tasks=null,idea=null,bizplan=null,design=null,shortform=null,chief=null,clock=Date}={})=>{
    const window=own?win(own):null,asked=[];
    const context={Date:{now:()=>clock.now()},officeEmployeeTasks:tasks&&{snapshot:tasks},ideaOffice:idea&&{snapshot:idea},solioBizplanService:bizplan&&{isBusy:bizplan},solioDesignService:design&&{isBusy:design},solioShortformService:shortform&&{ops:{isBusy:shortform}},solioChiefService:chief&&{unfinishedAt:chief},accountStatus:()=>({signedIn}),officeLoginOf:state=>state.signedIn?{synk_user_id:'synthetic'}:null,setTimeout:run=>setImmediate(run),clearTimeout:clearImmediate,window,quittingRequested:quitting,pulseView:{busy:()=>sound,hasSurface:()=>space},workspaceView:null,workspaceApp:{busy:()=>call},BrowserWindow:{getAllWindows:()=>[...(window?[window]:[]),...others.map(win)]},draftsUnsaved:async value=>{asked.push(value);return draft;},require:name=>{assert.equal(name,'electron');return {powerMonitor:{getSystemIdleTime:()=>90}};}};
    vm.createContext(context);vm.runInContext(found[0],context);return async()=>{const {visible,minimized,busy,idleMs}=await context.updatePresence();return {visible,minimized,busy,idleMs,asked:asked.length};};
  };
  const look=options=>stage(options)();
  assert.deepEqual(await look({own:'open'}),{visible:true,minimized:false,busy:false,idleMs:90000,asked:1});
  assert.deepEqual(await look({own:'minimized'}),{visible:false,minimized:true,busy:false,idleMs:90000,asked:1});
  assert.deepEqual(await look({own:'hidden'}),{visible:false,minimized:false,busy:false,idleMs:90000,asked:1});
  assert.deepEqual(await look(),{visible:false,minimized:false,busy:false,idleMs:90000,asked:0},'a tray app without a window has no draft to ask about');
  assert.equal((await look({own:'hidden',others:['open']})).visible,true,'an estimate window left open counts as in use');
  assert.equal((await look({own:'hidden',others:['closed']})).visible,false);
  // 조용히 바꿀 수 없는 앱은 설치 창이 하던 일 위로 뜬다. 숨어 있어도 사람이 없는 때까지 기다린다
  for(const loud of [{others:['minimized']},{others:['hidden']},{space:true}])assert.equal((await look({own:'hidden',...loud})).visible,true,JSON.stringify(loud));
  for(const busy of [{draft:true},{sound:true},{call:true},{quitting:true}])assert.equal((await look({own:'hidden',...busy})).busy,true,JSON.stringify(busy));
  // 앱을 닫으면 맡긴 일과 아이디어 회의가 거기서 멈춘다. 도는 동안에는 숨어 있어도 기다리고, 하루 넘게 움직임이 없는 일은 기다리지 않는다
  const row=(status,minutes)=>async()=>({ok:true,tasks:[{status:'completed',updatedAt:Date.now()},{status,updatedAt:Date.now()-minutes*60000}]});
  for(const [name,busy]of Object.entries({'도는 일':{tasks:row('running',5)},'창을 따로 열고 도는 일':{tasks:row('terminal',600)},'도는 회의':{idea:async()=>({active:true})},'답이 없음':{tasks:()=>new Promise(()=>{})}}))assert.equal((await look({own:'hidden',...busy})).busy,true,name);
  for(const [name,free]of Object.entries({'끝난 일':{tasks:row('completed',5)},'멈춘 일':{tasks:row('paused',5)},'하루 넘게 잊은 일':{tasks:row('terminal',1500)},'끝난 회의':{idea:async()=>({active:false})},'읽지 못함':{tasks:()=>{throw Error('synthetic');}},'로그인하지 않음':{signedIn:false,tasks:row('running',5)}}))assert.equal((await look({own:'hidden',...free})).busy,false,name);
  // 사업계획서 심사, 디자인 만들기, 숏폼 만들기도 앱을 닫으면 거기서 멈춘다. 직원 서비스를 연 적이 없어도 묻고, 이미 만든 서비스에만 묻는다
  for(const kind of ['bizplan','design','shortform']){
    assert.equal((await look({own:'hidden',[kind]:()=>true})).busy,true,kind);assert.equal((await look({own:'hidden',tasks:row('completed',5),[kind]:()=>true})).busy,true,kind);
    for(const free of [()=>false,()=>undefined,()=>{throw Error('synthetic');}])assert.equal((await look({own:'hidden',[kind]:free})).busy,false,kind+' '+free);
    assert.equal((await look({own:'hidden',signedIn:false,[kind]:()=>true})).busy,false,kind);
  }
  // 치프에 맡긴 목표는 앱이 다시 켜지면 확인을 기다리던 것까지 「중단됨」이 된다. 마지막으로 나아간 때부터 하루를 기다린다
  for(const [name,chief,busy]of [['방금 나아감',()=>Date.now()-60000,true],['하루 가까이 확인을 기다림',()=>Date.now()-23*60*60000,true],['하루 넘게 잊음',()=>Date.now()-25*60*60000,false],['맡긴 목표 없음',()=>null,false],['읽지 못함',()=>{throw Error('synthetic');},false]])assert.equal((await look({own:'hidden',chief})).busy,busy,name);
  assert.equal((await look({own:'hidden',signedIn:false,chief:()=>Date.now()})).busy,false);
  // 하루 넘게 도는 중으로만 남은 일은 잊는다. 잊은 일이 있어도 새로 도는 다른 일은 기다리고, 한 번 쉰 일은 처음부터 다시 잰다
  const clock={at:Date.now(),now(){return this.at;}},on={design:true,idea:false,shortform:false},made=stage({own:'hidden',clock,design:()=>on.design,shortform:()=>on.shortform,idea:async()=>({active:on.idea})}),busyAfter=async hours=>{clock.at+=hours*60*60*1000;return (await made()).busy;};
  assert.deepEqual([await busyAfter(0),await busyAfter(23),await busyAfter(2)],[true,true,false],'a job that never ends must not keep the old version forever');
  on.shortform=true;assert.equal(await busyAfter(1),true,'a forgotten job does not take the wait away from a new one');on.shortform=on.design=false;assert.equal(await busyAfter(1),false);
  on.design=on.idea=true;assert.deepEqual([await busyAfter(1),await busyAfter(23),await busyAfter(2)],[true,true,false]);
  // 답이 없는 것도 하루까지만 도는 중으로 본다
  const silent=stage({own:'hidden',clock,idea:()=>new Promise(()=>{})});assert.equal((await silent()).busy,true);clock.at+=25*60*60*1000;assert.equal((await silent()).busy,false);
});
test('main wires the wait, the reopen and the closing of an app that was updated after it was quit',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replace(/\r\n/g,'\n');
  assert.match(main,/platformUpdate=createPlatformUpdater\(\{[\s\S]*?presence:\(\)=>updatePresence\(\),relaunch:args=>app\.relaunch\(\{args\}\),showInstaller:\(\)=>writeShowRequest\(\{localAppData:process\.env\.LOCALAPPDATA\}\),onLeave:\(\)=>platformTray\?\.dispose\(\),[\s\S]*?openInstaller:/);
  assert.match(main,/app\.on\('browser-window-focus',\(\)=>\{platformUpdate\?\.noticeUse\?\.\(\);\}\);/);
  // 끈 뒤 바꿔 켜진 앱은 되돌림 기록을 소비한 뒤, 시작 화면을 만들기 전에 끝난다
  const quit=main.indexOf('platformUpdate.quitAfterInstall?.(arrival)');assert.ok(quit>main.indexOf('recovery=await updateRecovery.consume(process.argv)')&&quit<main.indexOf('await beginPlatformStartup(recovery?.code'));
  assert.match(main,/if\(platformUpdate\.quitAfterInstall\?\.\(arrival\)&&!openBeforeStartupGate\)\{quietQuit=true;app\.quit\(\);return;\}/);
  // 끄는 중에 다시 부르면 새로 켜는 일은 업데이터가 맡고, 이 앱은 창을 만들지 않는다
  const body=main.match(/function requestPlatformWindow\(action\)\{([\s\S]*?)\n\}/)[0],calls=[];
  const context={window:null,trayMemory:null,mainWindowReady:false,startupAllowed:true,startupGate:null,unseenFailure:null,pendingDesktopAction:null,quittingRequested:true,showKeptFailure:()=>false,showPlatformMain:()=>calls.push('main'),platformUpdate:{noticeUse:()=>true,snapshot:()=>({state:'ready'})}};
  vm.createContext(context);vm.runInContext(body,context);context.requestPlatformWindow();assert.deepEqual(calls,[]);
  context.platformUpdate.noticeUse=()=>false;context.requestPlatformWindow();assert.deepEqual(calls,['main']);
});
test('installer remains unlaunched until normal quit guards accept; draft cancellation leaves verified download ready',async t=>{
  const f=await fixture(t);await f.updater.checkForUpdate();await f.updater.downloadUpdate();
  assert.equal((await f.updater.installUpdate()).state,'opening');assert.equal(f.quits(),1);assert.equal(f.installed.length,0);assert.equal(f.updater.needsInstallHandoff(),true);
  f.updater.cancelInstall();assert.equal(f.updater.snapshot().state,'ready');assert.equal(f.updater.snapshot().code,'UPDATE_EXIT_CANCELLED');assert.equal(f.updater.needsInstallHandoff(),false);
  assert.equal((await f.updater.completeInstall()).code,'UPDATE_NOT_READY');assert.equal(f.installed.length,0);
  await f.updater.installUpdate();assert.equal((await f.updater.completeInstall()).ok,true);assert.equal(f.installed.length,1);assert.equal(f.updater.needsInstallHandoff(),false);
  await f.updater.completeInstall();await f.updater.installUpdate();assert.equal(f.installed.length,1);assert.equal(f.quits(),2);
});
test('post-download tampering blocks quit and post-quit-guard tampering blocks installer execution',async t=>{
  const f=await fixture(t);await f.updater.checkForUpdate();await f.updater.downloadUpdate();const file=path.join(f.cacheRoot,(await fsp.readdir(f.cacheRoot))[0]);
  await fsp.writeFile(file,Buffer.alloc(payload.length));assert.equal((await f.updater.installUpdate()).code,'UPDATE_INTEGRITY_FAILED');assert.equal(f.quits(),0);
  await f.updater.downloadUpdate();await f.updater.installUpdate();await fsp.writeFile(file,Buffer.alloc(payload.length));
  assert.equal((await f.updater.completeInstall()).code,'UPDATE_INTEGRITY_FAILED');assert.equal(f.installed.length,0);
});
test('automatic Windows install makes one handoff token before quitting, passes it to the installer, and drops it when cancelled',async t=>{
  const events=[],tokens=[];
  const f=await fixture(t,{prepareHandoff:async info=>{events.push('prepare');tokens.push(info);},onHandoffCancelled:info=>{events.push('cancelled:'+info.reason);},requestQuit:()=>{events.push('quit');},openInstaller:async(_file,options)=>{events.push('open');tokens.push(options.token);}});
  await f.updater.checkForUpdate();await f.updater.downloadUpdate();
  assert.equal((await f.updater.installUpdate({automatic:true})).state,'opening');
  assert.deepEqual(events,['prepare','quit']);
  assert.match(tokens[0].token,/^[a-f0-9]{64}$/);assert.equal(tokens[0].version,'0.4.5');assert.ok(tokens[0].file.endsWith('.exe'));
  f.updater.cancelInstall();assert.deepEqual(events,['prepare','quit','cancelled:cancel']);
  await f.updater.installUpdate({automatic:true});await f.updater.completeInstall();
  assert.deepEqual(events.slice(3),['prepare','quit','open']);
  assert.notEqual(tokens[1].token,tokens[0].token,'a new handoff makes a new token');assert.equal(tokens[2],tokens[1].token,'the installer gets the same token as the note');
});
test('a failing handoff preparation never stops the update, and manual installs make no token',async t=>{
  const seen=[];
  const f=await fixture(t,{prepareHandoff:async()=>{throw Error('synthetic curtain failure');},openInstaller:async(_file,options)=>{seen.push(options);}});
  await f.updater.checkForUpdate();await f.updater.downloadUpdate();
  assert.equal((await f.updater.installUpdate({automatic:true})).state,'opening');assert.equal(f.quits(),1);
  assert.equal((await f.updater.completeInstall()).ok,true);assert.match(seen[0].token,/^[a-f0-9]{64}$/);
  const prepared=[];const manual=await fixture(t,{prepareHandoff:async()=>{prepared.push(1);},openInstaller:async(_file,options)=>{seen.push(options);}});
  await manual.updater.checkForUpdate();await manual.updater.downloadUpdate();await manual.updater.installUpdate();await manual.updater.completeInstall();
  assert.deepEqual(prepared,[]);assert.equal('token' in seen[1],false);
});
test('a quit cancelled while the handoff is being prepared never quits the app afterwards',async t=>{
  const gate=deferred();let prepared=0;
  const f=await fixture(t,{prepareHandoff:async()=>{prepared++;await gate.promise;}});
  await f.updater.checkForUpdate();await f.updater.downloadUpdate();
  const installing=f.updater.installUpdate({automatic:true});for(let i=0;i<400&&!prepared;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(prepared,1);assert.equal(f.updater.snapshot().state,'opening');
  f.updater.cancelInstall();assert.equal(f.updater.snapshot().state,'ready');
  gate.resolve();const result=await installing;
  assert.equal(f.quits(),0,'the draft question kept the app, so it must not quit after the curtain appears');assert.equal(result.state,'ready');
  assert.equal(f.updater.needsInstallHandoff(),false);
});
test('a handoff that fails at the installer cancels the curtain',async t=>{
  const cancelled=[];
  const f=await fixture(t,{prepareHandoff:async()=>{},onHandoffCancelled:info=>{cancelled.push(info.reason);},openInstaller:async()=>{throw Object.assign(Error('synthetic'),{updateCode:'UPDATE_HANDOFF_TIMEOUT'});}});
  await f.updater.checkForUpdate();await f.updater.downloadUpdate();await f.updater.installUpdate({automatic:true});
  assert.equal((await f.updater.completeInstall()).code,'UPDATE_HANDOFF_TIMEOUT');assert.deepEqual(cancelled,['failed']);
});
test('a failed installer handoff remains recoverable and never reports a completed installation',async t=>{
  let broken=true,launched=0;const f=await fixture(t,{openInstaller:async()=>{if(broken)throw Error('synthetic OS failure');launched++;}});
  await f.updater.checkForUpdate();await f.updater.downloadUpdate();await f.updater.installUpdate();
  assert.equal((await f.updater.completeInstall()).code,'UPDATE_OPEN_FAILED');assert.equal(f.updater.needsInstallHandoff(),false);
  broken=false;await f.updater.downloadUpdate();await f.updater.installUpdate();assert.equal((await f.updater.completeInstall()).ok,true);assert.equal(launched,1);
});
test('Mac opens the verified disk image for user installation without closing the app or claiming an automatic update',async t=>{
  const f=await fixture(t,{platform:'darwin',arch:'arm64'});await f.updater.checkForUpdate();await f.updater.downloadUpdate();
  assert.equal((await f.updater.installUpdate()).code,'UPDATE_MANUAL_INSTALL');assert.equal(f.opened.length,1);assert.match(f.opened[0],/\.dmg$/);assert.equal(f.quits(),0);assert.equal(f.installed.length,0);assert.equal(f.updater.needsInstallHandoff(),false);
});
test('current and same-version-conflicting manifests never download or quit',async t=>{
  for(const buildId of ['20261014.1','20261014.2']){
    const f=await fixture(t,{document:manifest({version:'0.4.4',buildId})});const status=await f.updater.checkForUpdate();assert.equal(status.state,buildId==='20261014.1'?'current':'error');
    assert.equal((await f.updater.downloadUpdate()).ok,false);assert.equal(f.requests.length,1);assert.equal((await f.updater.installUpdate()).ok,false);assert.equal(f.quits(),0);
  }
});
test('disposing aborts a pending transfer and prevents late UI writes or a ready installer',async t=>{
  const gate=deferred(),started=deferred();let aborted=false;const f=await fixture(t,{request:async(url,{signal})=>{if(url===MANIFEST_URL)return response(manifest());signal.addEventListener('abort',()=>{aborted=true;gate.resolve();},{once:true});started.resolve();await gate.promise;return response(payload);}});
  await f.updater.checkForUpdate();const pending=f.updater.downloadUpdate();await started.promise;const changes=f.changes.length;f.updater.dispose();await pending;
  assert.equal(aborted,true);assert.equal(f.changes.length,changes);assert.deepEqual(await fsp.readdir(f.cacheRoot),[]);assert.equal(f.quits(),0);
});
test('updater preload exposes fixed no-argument IPC only and a removable status subscription',()=>{
  let api;const calls=[],listeners=new Map();const ipcRenderer={invoke:(...args)=>{calls.push(args);return Promise.resolve({ok:true});},on:(name,fn)=>listeners.set(name,fn),removeListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/preload.cjs'),'utf8'),{require:name=>{assert.equal(name,'electron');return {contextBridge:{exposeInMainWorld:(_name,value)=>{api=value;}},ipcRenderer};}});
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(calls.splice(0),[['synk:auth-key']]);
  for(const method of ['updateStatus','checkForUpdate','downloadUpdate','installUpdate'])api[method]('https://evil.test/','C:\\arbitrary.exe');
  assert.deepEqual(calls,[['synk:update-status'],['synk:check-for-update'],['synk:download-update'],['synk:install-update']]);
  let observed;const stop=api.onUpdateChanged(value=>{observed=value;});listeners.get('synk:update-changed')({}, {state:'ready'});assert.equal(observed.state,'ready');stop();assert.deepEqual([...listeners.keys()],['synk:auth-changed']);
});
test('main updater is platform-packaged only, uses existing trusted sender checks, and installs only after will-quit',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/if\(runtime\.clientId==='platform'\)\{[\s\S]*?platformUpdate=createPlatformUpdater\(\{enabled:packaged&&!smoke,config:runtime\.update/);
  // will-quit 블록과 그 안의 넘김 분기 블록을 먼저 잘라 낸 뒤 분기 안에서만 본다. completeInstall()이 분기나 will-quit 밖으로 빠지면 실패한다
  const willQuit=main.replace(/\r\n/g,'\n').match(/app\.on\('will-quit',event=>\{\n[\s\S]*?\n\}\);\n/);assert.ok(willQuit,'will-quit handler moved');
  const branch=willQuit[0].match(/\n  (if\(platformUpdate\?\.needsInstallHandoff\(\)\)\{\n[\s\S]*?\n  \}\n)/);assert.ok(branch,'install handoff branch moved out of will-quit');
  assert.match(branch[1],/^if\(platformUpdate\?\.needsInstallHandoff\(\)\)\{\n(?:[ \t]*(?:\/\/[^\n]*)?\n)*[ \t]*event\.preventDefault\(\);/);
  assert.match(branch[1],/platformUpdate\.completeInstall\(\)/);
  assert.match(main,/launchWindowsUpdate\(\{spawn,file,pid:process\.pid,automatic:options\.automatic,nonce\}\)/);
  assert.match(main,/contents\.on\('will-prevent-unload',event=>\{if\(!event\.defaultPrevented\)\{quittingRequested=false;if\(isPlatform\)\{startupWindow\?\.cancelQuit\(\);platformUpdate\?\.cancelInstall\(\);startupGate\?\.cancelInstall\(\);\}\}\}\)/);
  assert.match(main,/ipcMain\.handle\(channel,async\(event,\.\.\.args\)=>\{assertSender\(event,window,entry,runtime\.clientId\)/);
  for(const operation of ['check-for-update','download-update','install-update'])assert.match(main,new RegExp("'synk:"+operation+"':\\(\\)=>platformUpdate\\?\\."));
});
// 넘김의 단계마다(창 상태 읽기, 조용한 업데이트 판정, 쪽지 쓰기, 덮는 창, 가림막 깔기) 일부러 예외를 던져도 옛 길이 그대로 돈다:
// 넘김 준비는 거절되지 않고 가림막이나 조용한 끝내기를 남기지 않으며, 앱은 끝내기를 부르고 설치기를 같은 토큰으로 연다(가림막 없이 설치기가 뜨고 새 판으로 바뀐다).
// 0.4.96에 든 넘김 코드가 깨지면 그 판을 깐 PC는 업데이트로 고침을 받을 수 없으므로, 이 시험이 그 떨어지는 길을 묶는다(맡긴 세션 11-17 조건 1)
function mainHandoffSource(){
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replace(/\r\n/g,'\n');
  const found=main.match(/async function prepareUpdateHandoff\(\{token,version,file\}=\{\}\)\{[\s\S]*?\n\}\n/);
  assert.ok(found,'prepareUpdateHandoff is no longer where this test reads it');
  return found[0];
}
function handoffContext(fail,{visible=true,focused=true,startup=false,others=0,onDrafts=null}={}){
  const calls=[],boom=name=>{if(fail===name)throw Error('synthetic '+name);},view={visible};
  const win={isDestroyed:()=>false,isVisible:()=>view.visible,isMinimized:()=>false,getNormalBounds:()=>({x:10,y:10,width:1440,height:940}),isMaximized:()=>false,getNativeWindowHandle:()=>{boom('handle');return Buffer.alloc(8);}};
  const extra=Array.from({length:others},()=>({...win}));
  const context={
    process:{env:{LOCALAPPDATA:'C:\Users\fixture\AppData\Local'},platform:'win32',pid:4321},
    smoke:false,handoffGen:0,window:win,curtain:null,quietQuit:false,handoffCover:null,quittingRequested:false,pulseView:null,workspaceView:null,
    startupWindow:startup?{isVisible:()=>true,browserWindow:()=>win}:null,
    endHandoff:()=>{calls.push('end');boom('end');},
    BrowserWindow:{getAllWindows:()=>{boom('windows');return [win,...extra];},getFocusedWindow:()=>{boom('focus');return focused?win:null;}},
    draftsUnsaved:async()=>{boom('drafts');onDrafts?.(view);return false;},
    windowPlacement:{restore:()=>{boom('placement');return {x:10,y:10,width:1440,height:940,maximized:false};}},
    screen:{dipToScreenRect:(_window,rect)=>{boom('screen');return rect;}},
    writeHandoffNote:note=>{calls.push(note.quiet?'quiet-note':'note');boom('note');return true;},
    createStartupUpdateWindow:()=>{boom('cover');calls.push('cover');return {show(){boom('cover-show');},whenShown:()=>fail==='cover-shown'?Promise.reject(Error('synthetic cover-shown')):Promise.resolve(),browserWindow:()=>win};},
    session:{},ipcMain:{},app:{getAppPath:()=>'C:\app',getVersion:()=>'0.4.96'},path,
    curtainEventName:()=>{boom('event');return 'Local\SYNK.Curtain.'+'a'.repeat(32);},windowHandle:()=>{boom('handle');return 1;},
    platformUpdate:{needsInstallHandoff:()=>true},
    launchCurtain:async()=>{calls.push('curtain');boom('curtain');return {cancel(){},closing(){}};},
    spawn:()=>{},setTimeout,Promise,Date,Buffer,
  };
  vm.createContext(context);vm.runInContext(mainHandoffSource(),context);
  return {context,calls};
}
test('every handoff step that throws falls back to the old path: the app still quits and opens the installer with no curtain left',async t=>{
  const cases=[
    ['windows',{}],['focus',{}],['end',{}],['handle',{}],['screen',{}],['event',{}],['note',{}],['curtain',{}],['cover',{}],['cover-show',{}],['cover-shown',{}],
    ['windows',{visible:false}],['drafts',{visible:false}],['placement',{visible:false}],['screen',{visible:false}],['note',{visible:false}],
    ['handle',{startup:true}],['curtain',{startup:true}],['note',{focused:false}],
  ];
  for(const [fail,shape] of cases){
    const label=fail+' '+JSON.stringify(shape);
    const {context,calls}=handoffContext(fail,shape);
    const seen=[];
    const f=await fixture(t,{prepareHandoff:info=>context.prepareUpdateHandoff(info),openInstaller:async(_file,options)=>{seen.push(options);}});
    await f.updater.checkForUpdate();await f.updater.downloadUpdate();
    assert.equal((await f.updater.installUpdate({automatic:true})).state,'opening',label);
    assert.equal(f.quits(),1,label+': the app did not ask to quit');
    assert.equal(context.curtain,null,label+': a curtain was left behind');
    assert.equal(context.quietQuit,false,label+': a quiet quit was left behind');
    if(fail==='note')assert.equal(calls.includes('curtain'),false,label+': a curtain was laid without a note');
    assert.equal((await f.updater.completeInstall()).ok,true,label);
    assert.equal(seen.length,1,label+': the installer was not opened');assert.equal(seen[0].automatic,true,label);assert.match(seen[0].token,/^[a-f0-9]{64}$/,label);
  }
  // 깨뜨리지 않으면 같은 대역에서 가림막과 조용한 끝내기가 실제로 남는다(위 단언이 아무것도 안 보는 시험이 아님을 확인한다)
  const visible=handoffContext(null);await visible.context.prepareUpdateHandoff({token:'a'.repeat(64),version:'0.4.97',file:'x.exe'});
  assert.notEqual(visible.context.curtain,null);assert.deepEqual(visible.calls.filter(c=>c!=='end'),['cover','note','curtain']);
  const hidden=handoffContext(null,{visible:false});await hidden.context.prepareUpdateHandoff({token:'a'.repeat(64),version:'0.4.97',file:'x.exe'});
  assert.equal(hidden.context.quietQuit,true);assert.deepEqual(hidden.calls.filter(c=>c!=='end'),['quiet-note']);
  // 초안을 묻는 사이 사람이 창을 열면 조용히 가지 않고 보이는 넘김(덮는 창, 쪽지, 가림막)으로 간다(0.4.96 카본 C5)
  const reopened=handoffContext(null,{visible:false,onDrafts:view=>{view.visible=true;}});await reopened.context.prepareUpdateHandoff({token:'a'.repeat(64),version:'0.4.97',file:'x.exe'});
  assert.equal(reopened.context.quietQuit,false);assert.deepEqual(reopened.calls.filter(c=>c!=='end'),['cover','note','curtain']);
  // 초안을 묻는 사이 창 안의 PULSE가 열리면(최소화된 창에 초대가 온 따위) 조용히 가지 않는다(3단계 GPT 엔진 검수 GA1)
  const late={};const opened=handoffContext(null,{visible:false,onDrafts:()=>{late.context.pulseView={hasSurface:()=>true};}});late.context=opened.context;
  await opened.context.prepareUpdateHandoff({token:'a'.repeat(64),version:'0.4.97',file:'x.exe'});
  assert.equal(opened.context.quietQuit,false);assert.deepEqual(opened.calls.filter(c=>c!=='end'),['note']);
  // 창 안의 Workspace가 그 사이에 열려도 같다(4단계 구현 설계 3.1)
  const lateWs={};const openedWs=handoffContext(null,{visible:false,onDrafts:()=>{lateWs.context.workspaceView={hasSurface:()=>true};}});lateWs.context=openedWs.context;
  await openedWs.context.prepareUpdateHandoff({token:'a'.repeat(64),version:'0.4.97',file:'x.exe'});
  assert.equal(openedWs.context.quietQuit,false);assert.deepEqual(openedWs.calls.filter(c=>c!=='end'),['note']);
});
test('a curtain handle that throws while the last window closes still hands the update to the installer',async()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replace(/\r\n/g,'\n');
  const found=main.match(/app\.on\('will-quit',event=>\{\n[\s\S]*?\n\}\);\n/);assert.ok(found,'will-quit handler moved');
  const handlers={},calls=[];
  const context={app:{on:(name,fn)=>{handlers[name]=fn;},quit:()=>calls.push('quit')},curtain:{closing(){throw Error('synthetic closing');}},quitSequence:{hold:()=>false,reset(){}},
    platformUpdate:{needsInstallHandoff:()=>calls.filter(c=>c==='complete').length===0,isBusy:()=>false,waitForIdle:async()=>{},completeInstall:async()=>{calls.push('complete');return {ok:true};}},Promise};
  vm.createContext(context);vm.runInContext(found[0],context);
  let prevented=false;handlers['will-quit']({preventDefault(){prevented=true;}});
  await settled();
  assert.equal(prevented,true);assert.deepEqual(calls,['complete','quit']);
  // 넘길 업데이트가 없으면 끝내기를 붙잡지 않고 설치기도 열지 않는다(정리만 하고 그대로 끝난다)
  const idle={};for(const name of ['startupGate','startupWindow','companyEntry','companyDestinations','pulseApp','workspaceApp','workspaceFollower','workspaceAuth','workspaceTeacher','careNotifications','desktopPreferences','unbindTeacher','teacherService','suiteFollower','suitePublisher','auth','installations','connectionRecovery','trayAppsTick','trayAppsTimer','hiddenAuthRetry'])idle[name]=null;
  const idleHandlers={},idleCalls=[];
  Object.assign(idle,{app:{on:(name,fn)=>{idleHandlers[name]=fn;},quit:()=>idleCalls.push('quit')},curtain:null,quitSequence:{hold:()=>false,reset(){}},
    platformUpdate:{needsInstallHandoff:()=>false,isBusy:()=>false,waitForIdle:async()=>{},completeInstall:async()=>{idleCalls.push('complete');return {ok:true};},dispose:()=>{}},Promise});
  vm.createContext(idle);vm.runInContext(found[0],idle);
  let idlePrevented=false;idleHandlers['will-quit']({preventDefault(){idlePrevented=true;}});
  await settled();
  assert.equal(idlePrevented,false);assert.deepEqual(idleCalls,[]);
});
// 시작 관문 단계(앱 창이 아직 없음)에서 새 판을 받아 넘길 때: 시작 창은 앱 창 자리이고 쓸 초안이 없다(0.4.96 카본 D1, Fable F1).
// 숨은 채 시작한 길(시작 창이 없음)은 조용히 바뀌고, 사람이 시작 창을 최소화해 두었으면 새 앱도 최소화로 켜진다. 다른 창이 있거나,
// 사람이 켠 실행에서 시작 창이 아직 그려지기 전(보이지도 최소화되지도 않음)이면 조용히 가지 않는다(공개 후보 카본 D1 2차)
function gateHandoffContext({startup=null,others=0,arrival=null,pulse=false,workspace=false}={}){
  const notes=[],asked=[];
  const startupWin=startup?{isDestroyed:()=>false,isVisible:()=>startup==='minimized',isMinimized:()=>startup==='minimized'}:null;
  const extra=Array.from({length:others},()=>({isDestroyed:()=>false,isVisible:()=>false,isMinimized:()=>false}));
  const context={
    process:{env:{LOCALAPPDATA:'C:\Users\fixture\AppData\Local'},platform:'win32',pid:4321},
    smoke:false,handoffGen:0,window:null,curtain:null,quietQuit:false,handoffCover:null,quittingRequested:false,pulseView:pulse?{hasSurface:()=>true}:null,workspaceView:workspace?{hasSurface:()=>true}:null,arrivalShow:arrival,
    startupWindow:startupWin?{isVisible:()=>false,browserWindow:()=>startupWin}:null,
    endHandoff:()=>{},
    BrowserWindow:{getAllWindows:()=>[...(startupWin?[startupWin]:[]),...extra],getFocusedWindow:()=>null},
    draftsUnsaved:async win=>{asked.push(win);return false;},
    windowPlacement:{restore:()=>({x:10,y:10,width:1440,height:940,maximized:false})},
    screen:{dipToScreenRect:(_window,rect)=>rect},
    writeHandoffNote:note=>{notes.push(note);return true;},
    createStartupUpdateWindow:()=>{throw Error('no cover in the hidden path');},
    session:{},ipcMain:{},app:{getAppPath:()=>'C:\app',getVersion:()=>'0.4.96'},path,
    curtainEventName:()=>'Local\SYNK.Curtain.'+'a'.repeat(32),windowHandle:()=>1,
    platformUpdate:{needsInstallHandoff:()=>true},launchCurtain:async()=>({cancel(){},closing(){}}),
    spawn:()=>{},setTimeout,Promise,Date,Buffer,
  };
  vm.createContext(context);vm.runInContext(mainHandoffSource(),context);
  return {context,notes,asked};
}
test('a handoff from the startup gate, before the app window exists, is quiet only when no window was asked for and keeps the minimized state',async()=>{
  const shapes=[
    [{},{quiet:true,visibility:'hidden'}],
    [{startup:'unshown'},{quiet:false,visibility:'hidden'}],
    [{startup:'minimized'},{quiet:true,visibility:'minimized'}],
    [{arrival:'minimized'},{quiet:true,visibility:'minimized'}],
    [{startup:'unshown',arrival:'minimized'},{quiet:false,visibility:'hidden'}],
    [{others:1},{quiet:false,visibility:'hidden'}],
    // 창 안의 PULSE 뷰는 창 목록에 없지만, 살아 있으면 쓰던 글을 미리 물을 수 없으니 조용히 가지 않는다(3단계 구현 설계 2.3)
    [{pulse:true},{quiet:false,visibility:'hidden'}],
    // 창 안의 Workspace 뷰도 같다. 통화나 쓰던 글이 있을 수 있다(4단계 구현 설계 3.1)
    [{workspace:true},{quiet:false,visibility:'hidden'}],
  ];
  for(const [shape,want] of shapes){
    const label=JSON.stringify(shape);
    const {context,notes,asked}=gateHandoffContext(shape);
    await context.prepareUpdateHandoff({token:'t'.repeat(32),version:'0.4.97',file:'C:\setup.exe'});
    assert.equal(notes.length,1,label);
    assert.equal(notes[0].quiet,want.quiet,label);
    assert.equal(notes[0].visibility,want.visibility,label);
    assert.equal(context.quietQuit,want.quiet,label);
    assert.equal(asked.length,0,label+': there is no app window whose drafts could be asked');
  }
});
