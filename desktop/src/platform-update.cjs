'use strict';

const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),https=require('node:https');
const {createHash,randomUUID,randomBytes,createPublicKey,verify:verifySignature}=require('node:crypto');
const MANIFEST_URL='https://synk.im/desktop/releases/preview.json';
const MAX_MANIFEST_BYTES=64*1024,MAX_INSTALLER_BYTES=2*1024*1024*1024;
const VERSION=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const BUILD=/^\d{8}\.[1-9]\d{0,5}$/,HASH=/^[a-f0-9]{64}$/;
const fail=code=>{throw Object.assign(new Error(code),{updateCode:code});};
// The feed is trusted only after an Ed25519 signature by a key pinned below.
// Signing happens on the publisher's own PC at publication time; the private
// keys never enter the public site repository or its build workflow. The
// manifest's sha256 values are believed only after this signature verifies.
// The signed bytes are a fixed context line plus JSON.stringify of the feed
// without its `signature` member, in the feed's own member order.
const SIGNATURE_CONTEXT='SYNK-PLATFORM-UPDATE-MANIFEST-v1\n';
const KEY_ID=/^[a-f0-9]{16}$/,SIGNATURE_VALUE=/^[A-Za-z0-9+/]{86}==$/;
// keyId is the first 16 hex of sha256(SPKI DER). The operating key signs each
// release; the recovery key stays locked with the owner's backup passphrase and
// is only for replacing a lost or exposed operating key in a later release.
const UPDATE_SIGNING_KEYS=Object.freeze([
  Object.freeze({keyId:'5880c54d9101974c',spki:'MCowBQYDK2VwAyEAgXXUKVIiqrCpjpVPQV0I3bxgrMRXTavAXdAF0FhLZIM='}), // operating (2026-11-11)
  Object.freeze({keyId:'abf6839b1d81b2b3',spki:'MCowBQYDK2VwAyEAmWfekw3oPVkMyxmXU8njcSuWwCku99updTPXvIdNmFA='}), // recovery, passphrase-locked (2026-11-11)
]);
function signingKey(entry){
  if(!entry||typeof entry!=='object'||typeof entry.keyId!=='string'||!KEY_ID.test(entry.keyId)||typeof entry.spki!=='string')throw Error('Invalid update signing key');
  const der=Buffer.from(entry.spki,'base64'),key=createPublicKey({key:der,format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ed25519'||createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex').slice(0,16)!==entry.keyId)throw Error('Invalid update signing key');
  return Object.freeze({keyId:entry.keyId,key});
}
function trustedSigningKeys(entries){if(!Array.isArray(entries))throw Error('Invalid update signing keys');const keys=entries.map(signingKey);if(new Set(keys.map(item=>item.keyId)).size!==keys.length)throw Error('Duplicate update signing key');return Object.freeze(keys);}
const PINNED_KEYS=trustedSigningKeys(UPDATE_SIGNING_KEYS);
function signedManifestPayload(value){
  if(!value||typeof value!=='object'||Array.isArray(value))fail('UPDATE_SIGNATURE_INVALID');
  const {signature,...unsigned}=value;
  return Buffer.from(SIGNATURE_CONTEXT+JSON.stringify(unsigned),'utf8');
}
function verifyManifestSignature(value,{trustedKeys=PINNED_KEYS}={}){
  const signature=value&&typeof value==='object'&&!Array.isArray(value)?value.signature:null;
  if(!signature||typeof signature!=='object'||Array.isArray(signature)||Object.keys(signature).sort().join(',')!=='alg,keyId,value'||signature.alg!=='ed25519'||typeof signature.keyId!=='string'||!KEY_ID.test(signature.keyId)||typeof signature.value!=='string'||!SIGNATURE_VALUE.test(signature.value))fail('UPDATE_SIGNATURE_INVALID');
  const trusted=Array.isArray(trustedKeys)?trustedKeys.find(item=>item.keyId===signature.keyId):null;
  if(!trusted)fail('UPDATE_SIGNATURE_INVALID');
  // Only the one canonical base64 spelling of a 64-byte signature is accepted.
  const bytes=Buffer.from(signature.value,'base64');if(bytes.length!==64||bytes.toString('base64')!==signature.value)fail('UPDATE_SIGNATURE_INVALID');
  let valid=false;try{valid=verifySignature(null,signedManifestPayload(value),trusted.key,bytes);}catch{valid=false;}
  if(!valid)fail('UPDATE_SIGNATURE_INVALID');
  return signature.keyId;
}
function compareVersion(left,right){
  if(typeof left!=='string'||typeof right!=='string'||!VERSION.test(left)||!VERSION.test(right))fail('UPDATE_INVALID_VERSION');
  const a=left.split('.').map(Number),b=right.split('.').map(Number);
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1;
  return 0;
}
function cleanHttps(value){
  let url;try{url=new URL(value);}catch{fail('UPDATE_UNTRUSTED_URL');}
  if(typeof value!=='string'||url.protocol!=='https:'||url.username||url.password||url.port||url.hash||url.href!==value)fail('UPDATE_UNTRUSTED_URL');
  return url;
}
function artifactUrl(value,releaseId,platform){
  const url=cleanHttps(value),extension=platform==='win32'?'exe':'dmg';
  if(url.hostname!=='github.com'||url.search||!new RegExp('^/unmet23-lab/synk-policy/releases/download/'+releaseId.replace(/\./g,'\\.')+'/[A-Za-z0-9][A-Za-z0-9._-]*\\.'+extension+'$').test(url.pathname))fail('UPDATE_UNTRUSTED_URL');
  return url.href;
}
function validateManifest(value,{platform,arch,currentVersion,currentBuildId,now=Date.now()}={}){
  if(!value||typeof value!=='object'||Array.isArray(value)||value.schemaVersion!==1||value.product!=='platform'||value.channel!=='preview'||typeof value.version!=='string'||!VERSION.test(value.version)||typeof value.buildId!=='string'||!BUILD.test(value.buildId)||value.releaseId!==`platform-preview-${value.version}`)fail('UPDATE_INVALID_MANIFEST');
  const published=Date.parse(value.publishedAt);
  if(typeof value.publishedAt!=='string'||!Number.isFinite(published)||new Date(published).toISOString()!==value.publishedAt||published>now+10*60*1000)fail('UPDATE_INVALID_MANIFEST');
  if(!Array.isArray(value.artifacts)||!value.artifacts.length||value.artifacts.length>4)fail('UPDATE_INVALID_MANIFEST');
  const keys=new Set();
  const artifacts=value.artifacts.map(artifact=>{
    if(!artifact||typeof artifact!=='object'||!['win32','darwin'].includes(artifact.platform)||!['x64','arm64'].includes(artifact.arch)||!Number.isSafeInteger(artifact.bytes)||artifact.bytes<=0||artifact.bytes>MAX_INSTALLER_BYTES||typeof artifact.sha256!=='string'||!HASH.test(artifact.sha256)||typeof artifact.asarSHA256!=='string'||!HASH.test(artifact.asarSHA256))fail('UPDATE_INVALID_ARTIFACT');
    const key=`${artifact.platform}-${artifact.arch}`;if(keys.has(key))fail('UPDATE_INVALID_ARTIFACT');keys.add(key);
    return {platform:artifact.platform,arch:artifact.arch,bytes:artifact.bytes,sha256:artifact.sha256,asarSHA256:artifact.asarSHA256,url:artifactUrl(artifact.url,value.releaseId,artifact.platform)};
  });
  const compared=compareVersion(value.version,currentVersion);
  if(compared<0)fail('UPDATE_DOWNGRADE_REJECTED');
  if(compared===0&&value.buildId!==currentBuildId)fail('UPDATE_BUILD_MISMATCH');
  const artifact=artifacts.find(item=>item.platform===platform&&item.arch===arch);
  if(!artifact)fail('UPDATE_PLATFORM_UNAVAILABLE');
  return {version:value.version,buildId:value.buildId,releaseId:value.releaseId,publishedAt:value.publishedAt,artifact,current:compared===0};
}
function requestHttps(url,{signal}={}){
  return new Promise((resolve,reject)=>{
    const request=https.get(url,{signal,headers:{Accept:'application/octet-stream, application/json','Accept-Encoding':'identity','User-Agent':'SYNK-Platform-Preview-Updater'}},response=>resolve({status:response.statusCode,headers:response.headers,body:response}));
    request.setTimeout(30000,()=>request.destroy(Object.assign(new Error('Update request timed out'),{updateCode:'UPDATE_TIMEOUT'})));
    request.on('error',reject);
  });
}
const header=(response,name)=>response.headers?.get?response.headers.get(name):response.headers?.[name];
function discard(response){response?.body?.destroy?.();void response?.body?.cancel?.().catch?.(()=>{});}
async function responseFor(url,{request,signal,artifact=false}){
  const original=url;
  for(let redirects=0;redirects<=3;redirects++){
    if(signal.aborted)fail('UPDATE_CANCELLED');
    const response=await request(url,{signal});
    if(signal.aborted){discard(response);fail('UPDATE_CANCELLED');}
    if([301,302,303,307,308].includes(response.status)){
      const location=header(response,'location');discard(response);
      if(!artifact||redirects===3||typeof location!=='string')fail('UPDATE_UNTRUSTED_REDIRECT');
      let next;try{next=cleanHttps(new URL(location,url).href);}catch{fail('UPDATE_UNTRUSTED_REDIRECT');}
      if(next.href!==original&&(next.hostname!=='release-assets.githubusercontent.com'||!next.pathname.startsWith('/github-production-release-asset/')))fail('UPDATE_UNTRUSTED_REDIRECT');
      url=next.href;continue;
    }
    if(response.status!==200){discard(response);fail('UPDATE_HTTP_FAILED');}
    const encoding=header(response,'content-encoding');if(encoding&&encoding!=='identity'){discard(response);fail('UPDATE_INVALID_RESPONSE');}
    return response;
  }
  fail('UPDATE_UNTRUSTED_REDIRECT');
}
async function verifyFile(filename,artifact){
  const stat=await fsp.lstat(filename);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==artifact.bytes)fail('UPDATE_INTEGRITY_FAILED');
  const hash=createHash('sha256');let size=0;
  for await(const chunk of fs.createReadStream(filename)){size+=chunk.length;if(size>artifact.bytes)fail('UPDATE_INTEGRITY_FAILED');hash.update(chunk);}
  if(size!==artifact.bytes||hash.digest('hex')!==artifact.sha256)fail('UPDATE_INTEGRITY_FAILED');
}
// 받아 둔 새 판으로 저절로 바꿔도 되는 때(2026-12-25). 사람이 앱 창을 보고 있는 동안에는 닫지 않는다.
// 창이 모두 트레이에 숨은 지 5분쯤, 최소화한 지 30분이면 조용히 바꾼다. 창을 늘 켜 두는 PC도 언젠가는 새 판을 쓰도록,
// 이틀 넘게 기다렸으면 새벽 3시에서 6시 사이에, 나흘이 넘었으면 아무 때나, 20분 넘게 입력이 없을 때 창이 보여도 바꾼다.
const REST=Object.freeze({hiddenMs:4*60*1000,minimizedMs:30*60*1000,idleMs:20*60*1000,nightAfterMs:48*60*60*1000,anyAfterMs:96*60*60*1000,nightFrom:3,nightTo:6});
/* 창 상태를 모르거나 바쁘면(통화, 소리, 쓰다 만 글, 앱을 닫으면 멈추는 일) 거짓이다. 그동안 앱은 닫히지 않는다 */
function restful({visible,minimized,busy,idleMs,awayMs,waitedMs,hour}={},rest=REST){
  if(busy!==false||typeof visible!=='boolean')return false;
  if(!visible)return awayMs>=(minimized===true?rest.minimizedMs:rest.hiddenMs);
  return idleMs>=rest.idleMs&&(waitedMs>=rest.anyAfterMs||waitedMs>=rest.nightAfterMs&&hour>=rest.nightFrom&&hour<rest.nightTo);
}
// 받아 둔 판이 있을 때 뒤에서 하는 확인이 이 까닭으로 실패하면 받아 둔 판을 그대로 둔다. 서명이나 목록이 틀린 실패는 알린다
const OFFLINE=new Set(['UPDATE_NETWORK_FAILED','UPDATE_TIMEOUT','UPDATE_HTTP_FAILED','UPDATE_CANCELLED']);
const QUIT_NOTE='quit-after-install.json',QUIT_NOTE_MS=60*60*1000;
function createPlatformUpdater({enabled=false,config,currentVersion,currentBuildId=config?.buildId,platform=process.platform,arch=process.arch,cacheRoot,request=requestHttps,onChange=()=>{},requestQuit=()=>{},openInstaller=async()=>{},openDiskImage=async()=>'',prepareHandoff=async()=>{},onHandoffCancelled=()=>{},presence=()=>null,relaunch=()=>{},showInstaller=()=>{},onLeave=()=>{},rest=REST,exitHoldMs=20*1000,setInterval:repeat=setInterval,clearInterval:clearRepeat=clearInterval,checkIntervalMs=5*60*1000,timeoutMs=10*60*1000,now=Date.now,trustedKeys=PINNED_KEYS}={}){
  // Without a pinned key nothing could be verified, so the updater stays off.
  const valid=enabled&&Array.isArray(trustedKeys)&&trustedKeys.length>0&&config?.manifestUrl===MANIFEST_URL&&config?.channel==='preview'&&VERSION.test(currentVersion)&&BUILD.test(currentBuildId)&&config?.releaseId===`platform-preview-${currentVersion}`&&['win32','darwin'].includes(platform)&&['x64','arm64'].includes(arch)&&typeof cacheRoot==='string'&&path.isAbsolute(cacheRoot);
  let state=valid?'idle':'disabled',code=valid?null:'UPDATE_UNAVAILABLE',progress=0,candidate=null,readyPath=null,operation=null,controller=null,disposed=false,timer=null,started=false,handoff=false,automaticInstall=false,startupActive=false;
  let backgroundTask=null,backgroundEpoch=0,handoffToken=null;const deferredReleases=new Set();
  // held: 뒤에서 받아 두고 때를 기다리는 판. waitingSince는 처음 미룬 때(더 새 판으로 바뀌어도 그대로), awaySince는 창이 모두 안 보이기 시작한 때,
  // lookedAt은 마지막으로 창 상태를 본 때, used는 사람이 이 실행을 쓴 적이 있는지, leaving은 앱을 끄며 바꾸는 중인지다
  let held=null,waitingSince=null,awaySince=null,lookedAt=null,used=false,leaving=null;
  const limits={...REST,...rest},quitNote=valid?path.join(cacheRoot,QUIT_NOTE):null;
  // 가림막과 넘김 쪽지(1-가 구현 설계 2절, 6절)는 모양만 바꾼다. 앱 쪽 준비가 실패해도 넘김은 지금처럼 간다
  function handoffCancelled(reason){const token=handoffToken;handoffToken=null;try{onHandoffCancelled({reason,token});}catch{}}
  function snapshot(){return {ok:state!=='error'&&state!=='disabled',state,currentVersion:typeof currentVersion==='string'?currentVersion:'',currentBuildId:typeof currentBuildId==='string'?currentBuildId:'',latestVersion:candidate?.version||null,latestBuildId:candidate?.buildId||null,progress,code,automatic:automaticInstall,waiting:waits(),releaseId:candidate?.releaseId||null};}
  // 받아 두고 저절로 바꿀 때를 기다리는 판인지. 화면이 이 값을 보고 「앱을 쓰지 않을 때나 끌 때 저절로 바뀝니다」라고 말한다.
  // 사람이 설치 파일을 여는 Mac과, 끄기를 취소했거나 설치기가 뜨지 못해 미뤄 둔 판은 거짓이다. toldWaiting은 화면에 마지막으로 알린 값이다
  const waits=()=>platform==='win32'&&state==='ready'&&!!readyPath&&!deferredReleases.has(candidate?.releaseId);let toldWaiting=false;
  function publish(next,nextCode=null){if(disposed)return;state=next;code=nextCode;const value=snapshot();toldWaiting=value.waiting;try{onChange(value);}catch{}}
  function errorResult(error){const nextCode=error?.updateCode||(['ENOSPC','EACCES','EPERM','EROFS','EIO'].includes(error?.code)?'UPDATE_STORAGE_FAILED':'UPDATE_NETWORK_FAILED');automaticInstall=false;publish('error',nextCode);return snapshot();}
  const busy=()=>({...snapshot(),ok:false,code:'UPDATE_BUSY'});
  function run(kind,task){
    if(disposed)return Promise.resolve({...snapshot(),ok:false,code:'UPDATE_CANCELLED'});
    if(!valid)return Promise.resolve(snapshot());
    if(operation)return operation.kind===kind?operation.promise:Promise.resolve(busy());
    const record={kind,promise:null};operation=record;
    controller=new AbortController();const activeController=controller,signal=controller.signal;let timedOut=false;
    const timeout=setTimeout(()=>{timedOut=true;activeController.abort();},kind==='check'?Math.min(timeoutMs,15000):timeoutMs);timeout.unref?.();
    record.promise=Promise.resolve().then(()=>task(signal)).catch(error=>errorResult(timedOut?{updateCode:'UPDATE_TIMEOUT'}:signal.aborted?{updateCode:'UPDATE_CANCELLED'}:error)).finally(()=>{clearTimeout(timeout);if(operation===record){operation=null;controller=null;}});
    return record.promise;
  }
  async function cleanupInstalledCache(limit=currentVersion){
    try{
      const directory=await fsp.lstat(cacheRoot);if(!directory.isDirectory()||directory.isSymbolicLink())return;
      for(const name of await fsp.readdir(cacheRoot)){
        const match=/^platform-preview-((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))-\d{8}\.[1-9]\d{0,5}-(win32|darwin)-(x64|arm64)-[a-f0-9]{64}\.(exe|dmg)(\.[a-f0-9-]{36}\.partial)?$/.exec(name);
        // 받는 중에 앱이 끝나면 조각이 남는다. 받기는 한 번에 하나뿐이고 정리할 때 받고 있는 것은 없으니, 조각은 어느 판의 것이든 지운다
        if(!match||match[2]!==platform||match[3]!==arch||match[4]!== (platform==='win32'?'exe':'dmg')||!match[5]&&compareVersion(match[1],limit)>0)continue;
        const filename=path.join(cacheRoot,name);if(filename===readyPath)continue;
        try{const file=await fsp.lstat(filename);if(file.isFile()&&!file.isSymbolicLink())await fsp.unlink(filename);}catch{}
      }
    }catch{}
  }
  async function checkTask(signal,{quiet=false}={}){
    if(state==='opening')return busy();
    if(!quiet)publish('checking');
    const response=await responseFor(MANIFEST_URL,{request,signal});let size=0;const pieces=[];
    try{for await(const piece of response.body){const chunk=Buffer.from(piece);size+=chunk.length;if(size>MAX_MANIFEST_BYTES)fail('UPDATE_MANIFEST_TOO_LARGE');pieces.push(chunk);if(signal.aborted)fail('UPDATE_CANCELLED');}}
    finally{discard(response);}
    let parsed;try{parsed=JSON.parse(Buffer.concat(pieces).toString('utf8'));}catch{fail('UPDATE_INVALID_MANIFEST');}
    verifyManifestSignature(parsed,{trustedKeys});
    const latest=validateManifest(parsed,{platform,arch,currentVersion,currentBuildId,now:now()});
    if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
    const same=candidate?.artifact.sha256===latest.artifact.sha256&&candidate?.buildId===latest.buildId;
    candidate=latest;if(!same)readyPath=null;progress=readyPath?100:0;
    if(latest.current){waitingSince=null;await cleanupInstalledCache();}
    if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
    const next=latest.current?'current':readyPath?'ready':'available';
    if(!quiet||next!==state||code!==null||waits()!==toldWaiting)publish(next);return snapshot();
  }
  function checkForUpdate(){return run('check',signal=>checkTask(signal));}
  // 받아 둔 판이 있으면 바뀐 것이 있을 때만 알린다. 그래야 설정의 「앱 끄고 설치」가 5분마다 사라지지 않고, 인터넷이 잠깐 끊겨도 받아 둔 판이 남는다
  function recheck(){return run('check',signal=>checkTask(signal,{quiet:true}).catch(error=>{
    if(disposed||state!=='ready'||error?.updateCode&&!OFFLINE.has(error.updateCode))throw error;
    return {...snapshot(),ok:false,code:'UPDATE_NETWORK_FAILED'};
  }));}
  const fileOf=selected=>path.join(cacheRoot,`${selected.releaseId}-${selected.buildId}-${platform}-${arch}-${selected.artifact.sha256}.${platform==='win32'?'exe':'dmg'}`);
  /* 이 새 판의 파일을 이미 다 받아 두었는지. 해시는 설치하기 바로 앞에서 다시 본다 */
  async function hasDownloaded(){
    if(!candidate||candidate.current)return false;if(readyPath)return true;
    try{const file=await fsp.lstat(fileOf(candidate));return file.isFile()&&!file.isSymbolicLink()&&file.size===candidate.artifact.bytes;}catch{return false;}
  }
  async function downloadTask(signal){
    if(!candidate||candidate.current||state==='opening')return {...snapshot(),ok:false,code:'UPDATE_NOT_AVAILABLE'};
    const selected=candidate,artifact=selected.artifact;
    progress=0;publish('downloading');
    await fsp.mkdir(cacheRoot,{recursive:true,mode:0o700});
    const directory=await fsp.lstat(cacheRoot);if(!directory.isDirectory()||directory.isSymbolicLink())fail('UPDATE_INVALID_CACHE');
    const target=fileOf(selected);
    try{await verifyFile(target,artifact);if(disposed||signal.aborted)fail('UPDATE_CANCELLED');readyPath=target;progress=100;publish('ready');return snapshot();}
    catch(error){if(error.updateCode==='UPDATE_CANCELLED')throw error;if(error.code!=='ENOENT')await fsp.unlink(target);}
    // 쓸모없어진 앞 판과 받다 만 조각을 먼저 치운다. 받은 뒤에 치우면 저장 공간이 빠듯한 PC에서는 새 판을 영영 받지 못한다
    await cleanupInstalledCache(selected.version);
    const temporary=target+'.'+randomUUID()+'.partial';let file,response;
    try{
      response=await responseFor(artifact.url,{request,signal,artifact:true});
      const declared=header(response,'content-length');if(declared!==undefined&&declared!==null&&(!/^\d+$/.test(String(declared))||Number(declared)!==artifact.bytes))fail('UPDATE_INTEGRITY_FAILED');
      file=await fsp.open(temporary,'wx',0o600);let received=0;const hash=createHash('sha256');
      for await(const piece of response.body){
        if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
        const chunk=Buffer.from(piece);received+=chunk.length;if(received>artifact.bytes)fail('UPDATE_INTEGRITY_FAILED');
        hash.update(chunk);await file.writeFile(chunk);
        const next=Math.min(99,Math.floor(received/artifact.bytes*100));if(next!==progress){progress=next;publish('downloading');}
      }
      if(received!==artifact.bytes||hash.digest('hex')!==artifact.sha256)fail('UPDATE_INTEGRITY_FAILED');
      await file.sync();await file.close();file=null;
      if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
      await fsp.rename(temporary,target);readyPath=target;progress=100;publish('ready');return snapshot();
    }finally{discard(response);await file?.close().catch(()=>{});await fsp.unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  }
  function downloadUpdate({automatic=false}={}){return run('download',signal=>{automaticInstall=automatic===true&&platform==='win32';return downloadTask(signal);});}
  // 뒤에서 받아 둔 판은 「앱 끄고 설치」를 눌러도 저절로 바꾸고 다시 여는 길로 간다. 그 길이 막혔던 판과 손으로 받은 판은 설치 창을 연다
  function installUpdate({automatic,still=null}={}){
    // 뒤에서 확인하는 중에 단추를 눌렀으면 그 확인이 끝난 뒤 잇는다
    if(operation?.kind==='check'&&state==='ready')return operation.promise.then(()=>installUpdate({automatic,still}));
    return run('install',async signal=>{
    if(state==='opening')return snapshot();
    if(!candidate||candidate.current||!readyPath||state!=='ready')return {...snapshot(),ok:false,code:'UPDATE_NOT_READY'};
    // 받아 둔 파일이 상했으면 버린다. 다음 확인에서 새로 받는다
    try{await verifyFile(readyPath,candidate.artifact);}catch{readyPath=null;fail('UPDATE_INTEGRITY_FAILED');}if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
    automaticInstall=(automatic??held===candidate.releaseId)===true&&platform==='win32';publish('opening');
    if(platform==='darwin'){
      try{const error=await openDiskImage(readyPath);if(error)fail('UPDATE_OPEN_FAILED');}catch{fail('UPDATE_OPEN_FAILED');}
      publish('ready','UPDATE_MANUAL_INSTALL');
    }else{
      handoff=false;
      // 넘김 토큰은 끝내기 앞에 만들어 넘김 쪽지에 담고, 같은 토큰을 설치기의 --handoff-token으로 넘긴다
      if(automaticInstall){
        const token=randomBytes(32).toString('hex');handoffToken=token;
        try{await prepareHandoff({token,version:candidate.version,buildId:candidate.buildId,file:readyPath});}catch{}
        // 기다리는 동안 끝내기가 취소됐거나(초안 물음에서 돌아감) 다른 넘김이 시작됐으면 끝내기를 부르지 않는다. 방금 띄운 가림막은 앱 쪽이 거둔다
        if(disposed)fail('UPDATE_CANCELLED');
        if(state!=='opening'||handoffToken!==token)return snapshot();
        // 넘길 준비를 하는 사이 사람이 창을 열었으면 닫지 않고 다시 기다린다
        if(still&&!await still()&&state==='opening'&&handoffToken===token){automaticInstall=false;handoffCancelled('cancel');publish('ready');}
        if(state!=='opening'||handoffToken!==token)return snapshot();
      }
      if(disposed)fail('UPDATE_CANCELLED');
      try{requestQuit();}catch{handoffCancelled('failed');fail('UPDATE_OPEN_FAILED');}
    }
    return snapshot();
  });}
  // Called only after Electron's normal close/beforeunload guards have accepted.
  // The Windows wrapper waits for this process, then shows the usual installer.
  const installerOptions=()=>({automatic:automaticInstall,version:candidate.version,buildId:candidate.buildId,releaseId:candidate.releaseId,artifact:{...candidate.artifact},...(automaticInstall&&handoffToken?{token:handoffToken}:{})});
  function completeInstall(){if(leaving||readyOnQuit())return installOnQuit();return run('handoff',async signal=>{
    if(state!=='opening'||platform!=='win32'||handoff||!readyPath)return {...snapshot(),ok:false,code:'UPDATE_NOT_READY'};
    try{await verifyFile(readyPath,candidate.artifact);}catch{readyPath=null;fail('UPDATE_INTEGRITY_FAILED');}if(disposed||signal.aborted)fail('UPDATE_CANCELLED');
    try{await openInstaller(readyPath,installerOptions());}catch(error){held=null;deferredReleases.add(candidate.releaseId);handoffCancelled('failed');fail(error?.updateCode||'UPDATE_OPEN_FAILED');}
    handoff=true;return snapshot();
  });}
  /* 사람이 앱을 껐고 받아 둔 새 판이 있으면 끄면서 바꾼다. 사람이 쓴 적 없는 실행(화면 하나만 넘기고 끝나는 실행)과 되돌리거나 취소한 판은 걸지 않는다 */
  const readyOnQuit=()=>platform==='win32'&&used&&!leaving&&state==='ready'&&!!readyPath&&held===candidate?.releaseId&&!startupActive&&!operation&&!deferredReleases.has(held);
  /* 창이 모두 닫힌 뒤 will-quit에서 온다. 앱을 끄자마자 PC도 끄는 일이 잦아, 파일을 바꾸는 중에 PC가 꺼지지 않게 잠깐 지켜본 뒤 조용히 넘긴다.
     설치기는 끝나면 앱을 다시 켠다. 사람이 끈 앱이 켜진 채 남지 않게 표시를 남기고, 켜진 앱이 그 표시를 보고 바로 끝난다(quitAfterInstall).
     무엇이 잘못되어도 앱은 그대로 꺼져야 하므로 늘 ok로 답한다. 그 판은 다음에 켤 때 바꾼다 */
  function installOnQuit(){
    if(leaving)return leaving.done;
    const mine=leaving={done:null,wake:null,reopened:false,launched:false,args:[]};
    try{onLeave();}catch{}
    mine.done=run('handoff',async signal=>{
      const stopped=()=>mine.reopened||disposed||signal.aborted;
      await new Promise(resolve=>{const timer=setTimeout(resolve,exitHoldMs);mine.wake=()=>{clearTimeout(timer);resolve();};signal.addEventListener('abort',mine.wake,{once:true});});
      if(stopped())return snapshot();
      try{await verifyFile(readyPath,candidate.artifact);}catch{readyPath=null;fail('UPDATE_INTEGRITY_FAILED');}
      const token=randomBytes(32).toString('hex');handoffToken=token;automaticInstall=true;publish('opening');
      try{await prepareHandoff({token,version:candidate.version,buildId:candidate.buildId,file:readyPath});}catch{}
      if(stopped()){automaticInstall=false;handoffCancelled('cancel');publish('ready');return snapshot();}
      // 다시 열었는지 본 뒤 설치기를 띄울 때까지 틈을 두지 않는다. 틈이 있으면 옛 앱과 설치기가 함께 켜진다
      try{fs.writeFileSync(quitNote,JSON.stringify({schemaVersion:1,at:now()}),{mode:0o600});mine.launched=true;await openInstaller(readyPath,installerOptions());}
      catch(error){mine.launched=false;dropQuitNote();handoffCancelled('cancel');if(mine.reopened)reopen(()=>relaunch(mine.args));throw error;}
      handoff=true;if(mine.reopened)reopen(showInstaller);return snapshot();
    }).then(()=>({...snapshot(),ok:true}));
    return mine.done;
  }
  const dropQuitNote=()=>{try{fs.rmSync(quitNote,{force:true});}catch{}},reopen=open=>{try{open();}catch{}};
  /* 사람이 앱 창을 열거나 쓴다. 안 보인 시간을 처음부터 다시 잰다. 앱을 끄며 바꾸려던 참이면 그만두고 앱을 새로 켠다(켤 때 이어서 바꾼다).
     설치기를 이미 띄웠으면 새로 켜지 않는다(옛 실행 파일이 켜지면 바꾸지 못한다). 표시를 지워 다 바꾼 새 앱이 켜진 채 남게 하고, 설치 창을 앞으로 부른다.
     설치기는 뜰 때 앞선 부탁을 지우므로 답이 온 뒤에 부른다. 답 대신 실패가 오면 앱을 새로 켠다.
     둘 다 참을 돌려주고, 부른 쪽은 꺼지는 앱에 창을 만들지 않는다. args는 새로 켤 앱에 넘길 인자다(synk-solio: 주소로 부른 때) */
  function noticeUse(args=[]){
    used=true;awaySince=null;if(!leaving)return false;
    if(!leaving.reopened){leaving.reopened=true;leaving.args=args;if(leaving.launched){dropQuitNote();if(handoff)reopen(showInstaller);}else{reopen(()=>relaunch(args));leaving.wake?.();}}
    return true;
  }
  /* 설치기가 켠 앱이 시작할 때 한 번 묻는다. 사람이 끈 뒤에 바꾼 판이면 참이고 앱은 다시 끝난다. 바꾸는 사이 사람이 앱을 켰으면(앞으로 도착) 거짓이다. 표시는 한 번만 쓴다 */
  function quitAfterInstall(arrival){
    if(!valid)return false;
    let at=NaN;try{at=JSON.parse(fs.readFileSync(quitNote,'utf8')).at;}catch{}
    dropQuitNote();
    const age=now()-at;return arrival?.visibility==='hidden'&&age>-30000&&age<QUIT_NOTE_MS;
  }
  function cancelInstall(){if(state==='opening'&&!handoff){if(candidate)deferredReleases.add(candidate.releaseId);backgroundEpoch++;automaticInstall=false;handoffCancelled('cancel');publish('ready','UPDATE_EXIT_CANCELLED');}}
  /* 지금 앱을 닫고 바꿔도 되는지. 창이 안 보인 시간은 5분마다 오는 이 확인으로 잰다. 확인이 한참 끊겼다 이어졌으면 PC가 막 깨어난 것이라 처음부터 다시 잰다 */
  async function mayCloseNow(){
    const at=now(),woke=lookedAt!==null&&at-lookedAt>2*checkIntervalMs;lookedAt=at;if(waitingSince===null)waitingSince=at;
    let seen=null;try{seen=await presence();}catch{}
    if(seen?.visible!==false)awaySince=null;else if(awaySince===null||woke)awaySince=at;
    return !woke&&restful({...seen,awayMs:awaySince===null?0:at-awaySince,waitedMs:at-waitingSince,hour:new Date(at).getHours()},limits);
  }
  // One periodic owner advances check -> download -> guarded automatic quit.
  // A startup/reopen gate takes ownership synchronously before joining any
  // in-flight operation, so the two callers cannot both advance the chain.
  function checkInBackground(){
    if(disposed||!valid||startupActive||operation||state==='opening')return Promise.resolve(snapshot());
    if(backgroundTask)return backgroundTask;
    const epoch=backgroundEpoch,owns=()=>!disposed&&!startupActive&&epoch===backgroundEpoch;
    backgroundTask=(async()=>{
      let result=await (state==='ready'&&readyPath?recheck():checkForUpdate());
      if(!owns()||!result.ok||!['available','ready'].includes(result.state)||deferredReleases.has(candidate?.releaseId))return snapshot();
      // 받는 동안에는 저절로 닫는다고 알리지 않는다. 지금 바꿀지는 다 받은 뒤에 정한다
      if(result.state!=='ready')result=await downloadUpdate();
      if(!owns()||!result.ok||result.state!=='ready'||deferredReleases.has(candidate?.releaseId))return snapshot();
      // macOS keeps the verified DMG ready for the existing manual install UI.
      if(platform!=='win32')return snapshot();
      held=candidate.releaseId;
      return await mayCloseNow()&&owns()?await installUpdate({automatic:true,still:mayCloseNow}):snapshot();
    })().catch(error=>errorResult(error)).finally(()=>{backgroundTask=null;});
    return backgroundTask;
  }
  // 다시 열 때 미뤄 둔 판 목록을 비운다. 다만 아직 보이지 않은 실패 장면이 있는 다시 열기(keepDeferred)는 비우지 않는다. 그 판은 실패 장면의 「다시 시도」로만 다시 건다(1-가 구현 설계 2절).
  function setStartupActive(value,{keepDeferred=false}={}){const active=value===true;if(active&&!startupActive){backgroundEpoch++;if(!keepDeferred)deferredReleases.clear();}startupActive=active;}
  // 다시 열 때: 미뤄 둔 판 목록을 비우고 곧바로 뒤에서 확인한다(지금 다시 여는 관문이 하던 일, LIFECYCLE 「앱 재열기는 다시 설치할 수 있다」)
  function reopenCheck(){if(disposed||!valid||startupActive)return Promise.resolve(snapshot());awaySince=null;setStartupActive(true);setStartupActive(false);return checkInBackground();}
  function start({check=true}={}){if(started||!valid||disposed)return;started=true;if(check)void checkForUpdate();if(checkIntervalMs>0){timer=repeat(()=>{void checkInBackground();},checkIntervalMs);timer.unref?.();}}
  function dispose(){disposed=true;backgroundEpoch++;controller?.abort();if(timer!==null)clearRepeat(timer);timer=null;}
  function deferAutomaticRelease(releaseId){if(typeof releaseId==='string'&&/^platform-preview-\d+\.\d+\.\d+$/.test(releaseId))deferredReleases.add(releaseId);}
  return {snapshot,checkForUpdate,downloadUpdate,installUpdate,completeInstall,cancelInstall,cancelPending:()=>controller?.abort(),waitForIdle:()=>operation?.promise||Promise.resolve(snapshot()),isBusy:()=>!!operation,setStartupActive,deferAutomaticRelease,hasDownloaded,checkInBackground,reopenCheck,noticeUse,quitAfterInstall,needsInstallHandoff:()=>!handoff&&(state==='opening'&&platform==='win32'||readyOnQuit()),start,dispose};
}
module.exports={MANIFEST_URL,MAX_MANIFEST_BYTES,MAX_INSTALLER_BYTES,SIGNATURE_CONTEXT,UPDATE_SIGNING_KEYS,compareVersion,validateManifest,signedManifestPayload,verifyManifestSignature,trustedSigningKeys,restful,createPlatformUpdater};
