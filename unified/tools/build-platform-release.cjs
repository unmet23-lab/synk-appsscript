'use strict';
// Build one immutable Platform release target from a reviewed source snapshot.
// Existing signed-out/public runtime and Signal child installers come from one pinned public baseline.
// No profile, installed app, release upload, signature purchase, or automatic publication is touched.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {createRequire}=require('node:module');
const {sourceHash}=require('./source-hash.cjs');
const {verifyArchive}=require('./archive-verification.cjs');
const {inventory,auditPlatform}=require('./freeze-platform-release.cjs');
// GE3: 동결된 unified/tools에 motif-node-runtime.cjs가 없어도(격리 적재 시험 등) 모듈 적재 자체는 죽지 않도록 쓸 때 읽는다
const motifRuntime=()=>require('./motif-node-runtime.cjs');
// 가게 숏폼 FFmpeg 준비 도구도 같은 까닭으로 쓸 때 읽는다
const shortformRuntime=()=>require('./shortform-ffmpeg-runtime.cjs');
// CA6 · macOS 2단계: 숏폼 FFmpeg 대상(win32-x64 · darwin-arm64 · darwin-x64) 판별은 준비 도구를 읽지 않고 여기서 한다(shortform-ffmpeg-runtime.cjs isShortformFfmpegTarget와 같다)
const isShortformTarget=(platform,arch)=>(platform==='win32'&&arch==='x64')||(platform==='darwin'&&(arch==='arm64'||arch==='x64'));
// GA9: 깨진 심볼릭 링크도 '있음'으로 본다(fs.existsSync는 링크 대상을 따라가 깨진 링크를 없다고 한다)
const existsEntry=p=>{try{fs.lstatSync(p);return true;}catch(e){if(e?.code==='ENOENT')return false;throw e;}};
const assert=(value,message)=>{if(!value)throw Error(message);};
// 플랫폼이 싣는 하위 앱 설치 파일. 따로 설치하는 Workspace 앱(messenger)은 11-23에 거뒀다(4단계 구현 설계 14절).
// 고정 바탕 설치본에는 아직 Workspace 설치 파일이 있어도 옮겨 싣지 않고, 실행 정보의 판 목록에서도 Workspace 줄을 모두 뺀다
const BUNDLED_CHILDREN=Object.freeze(['world']),RETIRED_CHILDREN=Object.freeze(['messenger']);
// 바탕 실행 정보의 판 목록에서 실을 하위 앱 설치 파일을 고르고, 거둔 앱의 줄(설치 파일과 옛 판 승인 모두)을 뺀 목록을 돌려준다
function selectBundledChildren(releases){
  assert(Array.isArray(releases),'Baseline releases missing');
  const pinned=releases.filter(row=>row?.installer);
  assert(pinned.length>=1&&pinned.length<=2&&pinned.some(row=>row.id==='world')&&pinned.every(row=>[...BUNDLED_CHILDREN,...RETIRED_CHILDREN].includes(row.id))&&new Set(pinned.map(row=>row.id)).size===pinned.length,'Expected the WORLD child installer');
  return {children:pinned.filter(row=>BUNDLED_CHILDREN.includes(row.id)),releases:releases.filter(row=>!RETIRED_CHILDREN.includes(row?.id))};
}
const sha=file=>{const hash=crypto.createHash('sha256'),buffer=Buffer.allocUnsafe(8<<20),fd=fs.openSync(file,'r');try{let count;while((count=fs.readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,count));}finally{fs.closeSync(fd);}return hash.digest('hex');};
const json=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');};
// Pinned installers can still contain OAuth registrations for retired products.
// Keep the selected clients and their vault fingerprints; remove only the two
// registrations retired from Platform before validating the new source contract.
function removeRetiredAuthClients(auth){
  if(auth==null)return auth;
  const result=structuredClone(auth);
  if(result.clients)for(const id of ['rehearsal','family-album'])delete result.clients[id];
  return result;
}
// 발송 전용 메일 OAuth 앱(office-auto-reply-mail-send.cjs readSendClients의 셋째 차례)을 빌드 환경 변수에서만 읽어 runtime.json에 싣는다.
// 값은 stage/runtime.json 밖(release-input · build-report · 로그 · git 추적 파일)에 남기지 않고, 오류 글에도 값을 넣지 않는다. 변수가 없으면 null(옛 빌드와 같다)
const MAIL_SEND_GOOGLE_ID=/^[0-9]+-[a-zA-Z0-9_-]+.apps.googleusercontent.com$/,MAIL_SEND_MS_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function mailSendFromEnv(env=process.env){
  const blank=v=>v==null||v==='';
  const gid=env.SYNK_MAIL_SEND_GOOGLE_CLIENT_ID,gsecret=env.SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET,mid=env.SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID;
  if(blank(gid)&&blank(gsecret)&&blank(mid))return null;
  const result={};
  if(!blank(gid)||!blank(gsecret)){
    assert(typeof gid==='string'&&MAIL_SEND_GOOGLE_ID.test(gid),'SYNK_MAIL_SEND_GOOGLE_CLIENT_ID has an invalid format');
    assert(blank(gsecret)||(typeof gsecret==='string'&&gsecret.length<=512&&!/[\x00-\x20\x7f]/.test(gsecret)),'SYNK_MAIL_SEND_GOOGLE_CLIENT_SECRET has an invalid format');
    result.gmail=blank(gsecret)?{clientId:gid}:{clientId:gid,clientSecret:gsecret};
  }
  if(!blank(mid)){assert(typeof mid==='string'&&MAIL_SEND_MS_ID.test(mid),'SYNK_MAIL_SEND_MICROSOFT_CLIENT_ID has an invalid format');result.outlook={clientId:mid};}
  return result;
}
// 출시 판의 동봉 Node 런타임(설계서 4절 · GA17): --motif-node-dir 또는 기본 .stage/motif-node/<platform>-<arch>를 핀 · 해시로 검증한다
function resolveReleaseMotifNode(options={},{platform,arch,root=path.resolve(__dirname,'..'),pins,version}={}){
  assert(options.allowMissingMotifNode===undefined||options.allowMissingMotifNode==='true','Use --allow-missing-motif-node=true only when a release must ship without the bundled runtime.');
  return motifRuntime().resolveMotifNodeBundle({root,platform,arch,...(pins?{pins}:{}),...(version?{version}:{}),motifNodeDir:options.motifNodeDir?path.resolve(options.motifNodeDir):null,required:true,allowMissing:options.allowMissingMotifNode==='true',archivePath:options.motifNodeArchive?path.resolve(options.motifNodeArchive):null});
}
// GA26 · CA10: --motif-node-dir · --motif-node-archive도 없고 기본 .stage/motif-node/<platform>-<arch>도 없으면
// 서명된 핀(motif-node-pins.cjs)의 공식 nodejs.org 아카이브를 out 아래로 내려받아 핀 SHA-256 대조 · 단일 바이너리 추출 뒤 검증한다.
// --allow-missing-motif-node=true면 내려받지 않는다. downloader(url, file)는 시험에서 바꿔 끼울 수 있다(기본은 curl)
function defaultMotifNodeDownloader(url,file){command(process.platform==='win32'?'curl.exe':'curl',['--fail','--location','--retry','2','--output',file,url]);}
async function prepareReleaseMotifNode(options={},{platform,arch,out,downloader=defaultMotifNodeDownloader,root=path.resolve(__dirname,'..'),pins,version}={}){
  const runtime=motifRuntime(),defaultDir=path.join(root,'.stage','motif-node',platform+'-'+arch);
  const auto=options.allowMissingMotifNode!=='true'&&!options.motifNodeDir&&!options.motifNodeArchive&&!fs.existsSync(defaultDir);
  if(!auto)return resolveReleaseMotifNode(options,{platform,arch,root,pins,version});
  // GG2 · G1: 호출자가 준 판 · 핀(동결본 source/src/motif-node-pins.cjs)이 있으면 그것만 쓰고, 없을 때만 도구 옆 핀을 읽는다
  const loaded=pins&&version?null:runtime.loadMotifNodePins(),nodeVersion=version||loaded.MOTIF_NODE_VERSION,pin=(pins||loaded.MOTIF_NODE_ARCHIVE_PINS)[platform+'-'+arch];
  assert(pin&&typeof pin.file==='string'&&/^node-v[0-9.]+-[a-z0-9-]+\.(?:zip|tar\.gz)$/.test(pin.file),'No pinned official Node archive for this target');
  assert(typeof out==='string'&&out,'Build output directory required');
  const downloads=path.join(out,'motif-node-archive');fs.mkdirSync(downloads,{recursive:true});
  const archivePath=path.join(downloads,pin.file),destDir=path.join(out,'motif-node');
  await downloader('https://nodejs.org/dist/'+nodeVersion+'/'+pin.file,archivePath);
  runtime.stageBundledNodeRuntime({platform,arch,archivePath,destDir,...(pins?{pins}:{}),...(version?{version}:{})});
  return resolveReleaseMotifNode({...options,motifNodeDir:destDir,motifNodeArchive:archivePath},{platform,arch,root,pins,version});
}
// GG2 · G1: validateSnapshot으로 검증한 동결본의 핀 파일에서 판 · 아카이브 핀을 읽는다(require 캐시를 거치지 않고 매번 새로 읽는다)
function readFrozenMotifNodePins(root){
  const file=path.join(path.resolve(root),'source','src','motif-node-pins.cjs');
  assert(fs.existsSync(file)&&fs.lstatSync(file).isFile(),'Frozen motif-node pins missing');
  delete require.cache[require.resolve(file)];
  const loaded=require(file);delete require.cache[require.resolve(file)];
  assert(typeof loaded?.MOTIF_NODE_VERSION==='string'&&/^v\d+\.\d+\.\d+$/.test(loaded.MOTIF_NODE_VERSION)&&loaded.MOTIF_NODE_ARCHIVE_PINS&&typeof loaded.MOTIF_NODE_ARCHIVE_PINS==='object','Frozen motif-node pins invalid');
  return {version:loaded.MOTIF_NODE_VERSION,pins:loaded.MOTIF_NODE_ARCHIVE_PINS};
}
// 가게 숏폼 FFmpeg(GF1 · GE1): 판 · 핀도 검증된 동결본(source/src/shortform-ffmpeg-pins.cjs)에서 매번 새로 읽는다
function readFrozenShortformFfmpegPins(root){
  const file=path.join(path.resolve(root),'source','src','shortform-ffmpeg-pins.cjs');
  assert(fs.existsSync(file)&&fs.lstatSync(file).isFile(),'Frozen shortform FFmpeg pins missing');
  delete require.cache[require.resolve(file)];
  const loaded=require(file);delete require.cache[require.resolve(file)];
  assert(typeof loaded?.SHORTFORM_FFMPEG_VERSION==='string'&&/^\d+\.\d+(?:\.\d+)?-\d{8}$/.test(loaded.SHORTFORM_FFMPEG_VERSION)&&loaded.SHORTFORM_FFMPEG_ARCHIVE_PINS&&typeof loaded.SHORTFORM_FFMPEG_ARCHIVE_PINS==='object','Frozen shortform FFmpeg pins invalid');
  return {version:loaded.SHORTFORM_FFMPEG_VERSION,pins:loaded.SHORTFORM_FFMPEG_ARCHIVE_PINS};
}
// 출시 판의 숏폼 FFmpeg(win32-x64 · darwin-arm64 · darwin-x64): --shortform-ffmpeg-dir · --shortform-ffmpeg-archive도, 기본 build/shortform-ffmpeg ·
// .stage/shortform-ffmpeg/<platform>-<arch>도 없으면 서명된 핀의 공식 아카이브를 out 아래로 내려받아 핀 대조 · 세 파일 추출 뒤 검증한다.
// 우회 옵션은 없다(fail-closed). 다른 대상은 싣지 않고, 그 대상에 숏폼 옵션을 주면 멈춘다
async function prepareReleaseShortformFfmpeg(options={},{platform,arch,out,downloader=defaultMotifNodeDownloader,root=path.resolve(__dirname,'..'),pins,version}={}){
  // CA6: 비대상(win32-arm64 등)은 준비 도구를 읽지 않고 지나간다(숏폼 옵션을 주면 멈춘다)
  if(!isShortformTarget(platform,arch)){
    assert(!options.shortformFfmpegDir&&!options.shortformFfmpegArchive,'Shortform FFmpeg bundling supports win32-x64 only on Windows (macOS: darwin-arm64 and darwin-x64)');
    return null;
  }
  const rt=shortformRuntime();
  assert(options.allowMissingShortformFfmpeg===undefined,'Release builds must bundle the verified shortform FFmpeg; there is no option to skip it.');
  const dir=options.shortformFfmpegDir?path.resolve(options.shortformFfmpegDir):null,archive=options.shortformFfmpegArchive?path.resolve(options.shortformFfmpegArchive):null;
  // GA2: 기본 준비 폴더도 lstat(existsEntry)으로 확인해 대상이 사라진 깨진 링크가 다운로드 대체로 넘어가지 않고 즉시 거절되게 한다
  // GB4: 대상별 준비 폴더(.stage/shortform-ffmpeg/<platform>-<arch>)를 공용 build/shortform-ffmpeg보다 먼저 고르고 그 자리를 명시해 넘긴다
  // (Windows build/shortform-ffmpeg가 남아 있어도 macOS 판은 .stage/shortform-ffmpeg/darwin-*를 쓴다)
  const targetStaged=path.join(root,'.stage','shortform-ffmpeg',platform+'-'+arch),sharedStaged=path.join(root,'build','shortform-ffmpeg');
  // D5 · E3: 보관본(--shortform-ffmpeg-archive)을 명시했으면 두 준비 폴더를 모두 건너뛰고 그 보관본에서 꺼내 검증한다.
  // 공용 build/shortform-ffmpeg는 그 pin.json이 다른 지원 대상의 온전한 준비본(예: Windows 준비본)일 때만 고르지 않고 공식 다운로드로 내려간다.
  // 링크 · 폴더가 아닌 자리(깨진 링크 포함), pin.json이 링크 · 손상 · platform/arch가 빠졌거나 모르는 대상이면 골라서 즉시 거절되게 둔다(fail-closed)
  const sharedFits=()=>{
    let st;try{st=fs.lstatSync(sharedStaged);}catch{return false;}
    if(st.isSymbolicLink()||!st.isDirectory())return true;
    const pinFile=path.join(sharedStaged,'pin.json');
    let pin;try{if(fs.lstatSync(pinFile).isSymbolicLink())return true;pin=JSON.parse(fs.readFileSync(pinFile,'utf8'));}catch{return true;}
    if(!pin||typeof pin!=='object'||Array.isArray(pin)||typeof pin.platform!=='string'||typeof pin.arch!=='string'||!isShortformTarget(pin.platform,pin.arch))return true;
    return pin.platform===platform&&pin.arch===arch;
  };
  const stagedDir=dir||archive?null:existsEntry(targetStaged)?targetStaged:sharedFits()?sharedStaged:null;
  if(dir||stagedDir)return rt.resolveShortformFfmpegBundle({root,platform,arch,dir:dir||stagedDir,required:true,...(pins?{pins}:{}),...(version?{version}:{}),archivePath:archive});
  const loaded=pins&&version?null:rt.loadShortformFfmpegPins(),pin=(pins||loaded.SHORTFORM_FFMPEG_ARCHIVE_PINS)[platform+'-'+arch];
  assert(pin&&typeof pin.file==='string'&&/^(?:shortform-)?ffmpeg-[A-Za-z0-9._-]+\.zip$/.test(pin.file)&&typeof pin.url==='string'&&pin.url.startsWith('https://')&&pin.url.endsWith('/'+pin.file),'No pinned official shortform FFmpeg archive for this target');
  assert(typeof out==='string'&&out,'Build output directory required');
  // CA1: out을 신뢰 기준 폴더(base)로 넘겨, 작업 폴더 위쪽의 시스템 링크 · 정션 때문에 막히지 않으면서 out 안쪽의 링크 · 정션은 차단한다
  const baseOut=path.resolve(out);fs.mkdirSync(baseOut,{recursive:true});
  const destDir=path.join(baseOut,'shortform-ffmpeg');
  let archivePath=archive;
  // GA5: 내려받기는 같은 폴더의 배타적 .part 임시 파일 → 일반 파일 · 핀 SHA-256 확인 → linkSync(EEXIST) 원자 확정 순서다(이미 있는 정상 ZIP은 재사용, 다르거나 링크면 덮어쓰지 않고 멈춘다)
  if(!archivePath)({archivePath}=await rt.obtainPinnedShortformFfmpegArchive({pin,archiveDir:path.join(baseOut,'shortform-ffmpeg-archive'),downloader,base:baseOut}));
  rt.stageBundledShortformFfmpeg({platform,arch,archivePath,destDir,...(pins?{pins}:{}),...(version?{version}:{}),base:baseOut});
  return rt.resolveShortformFfmpegBundle({root,platform,arch,dir:destDir,required:true,...(pins?{pins}:{}),...(version?{version}:{}),archivePath});
}
// 빌드 직후 최종 산출물의 resources/motif-node/node(.exe)가 runtime.json에 실은 motifNodeSha256과 같은지 대조한다(GC2 · CC1).
// 재서명 · 교체가 있었다면 여기서 멈춘다. motifNode가 없으면(--allow-missing-motif-node=true) 동봉본이 없어야 한다.
// 숏폼 FFmpeg도 runtime.json shortformFfmpeg 봉인값과 resources/shortform-ffmpeg의 실제 바이트 · 파일 목록을 대조한다(없으면 폴더도 없어야 한다)
// macOS 2단계: 내보내기 불변 잠금 도우미는 runtime.json shortformMaclockSha256 봉인값과 resources/shortform-maclock의 실제 바이트를 대조한다(없으면 봉인값 · 폴더가 모두 없어야 한다)
// GB2: macOS 판은 도우미가 반드시 있어야 하고(없으면 멈춘다), 싣지 않는 판(Windows)만 봉인값 · 폴더가 모두 없음을 확인한다
function verifyDeliveredMaclockRuntime({resources,platform,shortformMaclock=null,runtimeFile}){
  if(platform==='darwin')assert(shortformMaclock&&typeof shortformMaclock.sha256==='string','macOS release build requires verified shortform-maclock');
  const runtime=JSON.parse(fs.readFileSync(runtimeFile,'utf8'));
  if(platform!=='darwin'&&!shortformMaclock){assert(runtime.shortformMaclockSha256===undefined&&!existsEntry(path.join(resources,'shortform-maclock')),'Delivered shortform maclock was not verified');return null;}
  assert(runtime.shortformMaclockSha256===shortformMaclock.sha256,'Delivered runtime.json shortform maclock pin differs');
  return shortformRuntime().verifyDeliveredShortformMaclock({resourcesDir:resources,platform,sha256:shortformMaclock.sha256}).binaryPath;
}
// GB8: 마운트한 DMG의 app.asar 안 runtime.json이 준비 단계 runtime.json(봉인값의 원본)과 바이트 그대로 같은지 대조한다(없거나 다르면 멈춘다)
function verifyMountedRuntimeJson({resources,asar,runtimeFile}){
  const want=fs.readFileSync(runtimeFile,'utf8');
  let have;
  try{have=asar.extractFile(path.join(resources,'app.asar'),'runtime.json');}catch(error){throw Error('Mounted DMG app.asar runtime.json is missing: '+error.message);}
  assert(have&&Buffer.from(have).toString('utf8')===want,'Mounted DMG app.asar runtime.json differs from the staged runtime.json');
  return JSON.parse(want);
}
function verifyDeliveredRuntime({resources,platform,motifNode,shortformFfmpeg=null,runtimeFile}){
  const runtime=JSON.parse(fs.readFileSync(runtimeFile,'utf8'));
  if(!shortformFfmpeg)assert(runtime.shortformFfmpeg===undefined&&!existsEntry(path.join(resources,'shortform-ffmpeg')),'Delivered shortform FFmpeg was not verified');
  else{
    // GA8: runtime.json 봉인값의 ffmpeg · ffprobe · 라이선스 종류 · libs 전 항목을 검증한 준비본과 엄격히 대조한다
    const sealed=runtime.shortformFfmpeg,plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v),sorted=list=>JSON.stringify([...list].sort());
    assert(plain(sealed)&&sealed.ffmpegSha256===shortformFfmpeg.ffmpegSha256&&sealed.ffprobeSha256===shortformFfmpeg.ffprobeSha256,'Delivered runtime.json shortform FFmpeg pin differs');
    assert(Array.isArray(sealed.licenses)&&Array.isArray(shortformFfmpeg.licenses)&&sorted(sealed.licenses)===sorted(shortformFfmpeg.licenses),'Delivered runtime.json shortform FFmpeg licenses differ');
    const wantLibs=shortformFfmpeg.libs||{},wantKeys=Object.keys(wantLibs);
    if(!wantKeys.length)assert(sealed.libs===undefined||(plain(sealed.libs)&&Object.keys(sealed.libs).length===0),'Delivered runtime.json shortform FFmpeg libs differ');
    else assert(plain(sealed.libs)&&sorted(Object.keys(sealed.libs))===sorted(wantKeys)&&wantKeys.every(name=>sealed.libs[name]===wantLibs[name]),'Delivered runtime.json shortform FFmpeg libs differ');
    shortformRuntime().verifyDeliveredShortformFfmpeg({resourcesDir:resources,platform,ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenseFiles:shortformFfmpeg.licenseFiles,libs:sealed.libs||{}});
  }
  if(!motifNode){assert(runtime.motifNodeSha256===undefined&&!existsEntry(path.join(resources,'motif-node')),'Delivered motif-node runtime was not verified');return null;}
  assert(runtime.motifNodeSha256===motifNode.binarySha256,'Delivered runtime.json motif-node pin differs');
  return motifRuntime().verifyDeliveredMotifNode({resourcesDir:resources,platform,binarySha256:motifNode.binarySha256,licenseSha256:motifNode.licenseSha256});
}
function prepareTargetPcAuditNative(stage,{platform,arch}){
  const rt=motifRuntime();
  if(rt.isPcAuditNativeTarget({clientId:'platform',platform,arch}))return rt.verifyPcAuditNative(stage);
  rt.pruneNonTargetPcAuditNative(stage,{clientId:'platform',platform,arch});
  return {verified:false,sha256:null};
}
function command(exe,args,options={}){const result=cp.spawnSync(exe,args,{encoding:'utf8',windowsHide:true,maxBuffer:16<<20,timeout:600000,...options});assert(result.status===0,'Command failed: '+exe+' '+(result.error?.message||result.stderr||result.stdout));return result.stdout;}
function validateSnapshot(root){const spec=JSON.parse(fs.readFileSync(path.join(root,'release-input.json'))),source=path.join(root,'source');assert(spec.schemaVersion===1&&spec.product==='platform'&&spec.channel==='preview','Unsupported release');assert(spec.releaseId==='platform-preview-'+spec.version&&/^\d+\.\d+\.\d+$/.test(spec.version)&&/^\d{8}\.\d+$/.test(spec.buildId),'Invalid release identity');assert(JSON.stringify(inventory(source))===JSON.stringify(spec.sourceFiles),'Frozen source changed');auditPlatform(source,spec.sourceFiles);assert(sourceHash(source)===spec.sourceHash,'Frozen source hash changed');return spec;}

function verifySignalPackage({signalOut,version,pin,files,payload}){
  const read=(name)=>{const file=path.join(signalOut,name);assert(fs.existsSync(file)&&fs.lstatSync(file).isFile(),'Signal success evidence missing: '+name);try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw Error('Signal success evidence invalid: '+name);}};
  const report=read('windows-signal-package.json'),spec=read('install.json'),name='SYNK-Platform-Preview-'+version+'-Signal-win-x64.exe',artifact=path.join(signalOut,name),backend=path.join(signalOut,'backend/signal-backend.exe');
  const matchesFile=(file,descriptor)=>!!descriptor&&Number.isSafeInteger(descriptor.bytes)&&descriptor.bytes>0&&/^[a-f0-9]{64}$/.test(descriptor.sha256)&&fs.existsSync(file)&&fs.lstatSync(file).isFile()&&fs.statSync(file).size===descriptor.bytes&&sha(file)===descriptor.sha256;
  assert(report?.ok===true&&report.product==='platform'&&report.appVersion===version,'Signal package did not confirm this release');
  assert(report.appPayloadUnchanged===true&&report.payloadFiles===files.length,'Signal package did not preserve the payload');
  assert(report.baseline&&Object.keys(pin).every(key=>report.baseline[key]===pin[key]),'Signal package used a different payload pin');
  assert(report.installer?.file===name&&matchesFile(artifact,report.installer),'Signal installer bytes differ from its success report');
  assert(spec?.appId==='im.synk.platform.preview'&&spec.product==='platform'&&spec.version===version&&spec.executableName==='SYNKPlatformPreview.exe','Signal install identity differs');
  assert(matchesFile(backend,report.backend)&&spec.backendBytes===report.backend.bytes&&spec.backendSHA256===report.backend.sha256,'Signal backend bytes differ from its success report');
  assert(JSON.stringify(spec.files)===JSON.stringify(files)&&JSON.stringify(inventory(payload))===JSON.stringify(files),'Signal builder changed the pinned payload');
  return artifact;
}
async function buildTarget(options){
  const root=path.resolve(options.release),out=path.resolve(options.out),builder=path.resolve(options.builder),platform=options.platform||process.platform,arch=options.arch||process.arch;
  assert(platform===process.platform&&arch===process.arch&&(['win32','darwin'].includes(platform)),'Native matching build host required');
  assert(platform!=='win32'||arch==='x64','Windows target is x64');
  assert(!process.env.CSC_LINK&&!process.env.CSC_KEY_PASSWORD&&!process.env.APPLE_ID&&!process.env.APPLE_API_KEY,'Preview builds must not receive signing credentials');
  assert(!fs.existsSync(out),'Immutable build target already exists');const spec=validateSnapshot(root),pin=spec.baselines.find(row=>row.platform===platform&&row.arch===arch);assert(pin,'Target baseline missing');
  // 동봉 Node 런타임(GA17): 출시 판은 검증된 motif-node 없이 만들지 않는다(--allow-missing-motif-node=true만 예외)
  // GA26 · CA10: out을 먼저 만들고, 동봉본이 준비돼 있지 않으면 공식 핀 아카이브를 그 아래로 내려받아 검증한다(실패하면 만든 out을 지운다)
  // GG2 · G1: 동봉 Node 판 · 핀은 검증된 동결본(source/src/motif-node-pins.cjs)에서 읽는다(살아 있는 저장소 핀을 쓰지 않는다)
  const frozenPins=readFrozenMotifNodePins(root);
  // 가게 숏폼 FFmpeg(win32-x64 · darwin-arm64 · darwin-x64): 판 · 핀도 동결본(source/src/shortform-ffmpeg-pins.cjs)에서 읽는다
  const frozenShortformPins=isShortformTarget(platform,arch)?readFrozenShortformFfmpegPins(root):null;
  // GG3: out은 배타적으로 만든다(부모만 recursive). 동시에 같은 --out으로 들어온 다른 빌드는 여기서 EEXIST로 멈추고,
  // 실패 때 지우는 것도 이 실행이 실제로 만든 out뿐이다
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.mkdirSync(out);let motifNode,shortformFfmpeg;
  try{
    motifNode=await prepareReleaseMotifNode(options,{platform,arch,out,version:frozenPins.version,pins:frozenPins.pins,root:path.join(root,'source'),...(typeof options.motifNodeDownloader==='function'?{downloader:options.motifNodeDownloader}:{})});
    shortformFfmpeg=await prepareReleaseShortformFfmpeg(options,{platform,arch,out,root:path.join(root,'source'),...(frozenShortformPins?{version:frozenShortformPins.version,pins:frozenShortformPins.pins}:{}),...(typeof options.shortformFfmpegDownloader==='function'?{downloader:options.shortformFfmpegDownloader}:{})});
  }
  catch(error){fs.rmSync(out,{recursive:true,force:true});throw error;}
  const {MOTIF_ASAR_UNPACK,MOTIF_NODE_MAC_SIGN_IGNORE,PC_AUDIT_NATIVE_MODULE,isPcAuditNativeTarget,deliverMotifNode,verifyDeliveredMotifNode,verifyDeliveredPcAuditNative}=motifRuntime();
  const deps=createRequire(path.join(builder,'package.json'));assert(deps('electron-builder/package.json').version==='26.15.3','Pinned builder required');const asar=deps('@electron/asar');
  const baseline=options.baseline?path.resolve(options.baseline):path.join(out,'baseline'+(platform==='win32'?'.exe':'.dmg'));
  if(!fs.existsSync(baseline))command(platform==='win32'?'curl.exe':'curl',['--fail','--location','--retry','2','--output',baseline,pin.url]);
  assert(fs.statSync(baseline).size===pin.bytes&&sha(baseline)===pin.sha256,'Baseline download digest mismatch');
  let oldResources,mounted=false;const baselineRoot=path.join(out,'baseline-content');fs.mkdirSync(baselineRoot);
  if(platform==='win32'){
    const backend=path.join(out,'baseline-backend.exe');
    const script=path.join(out,'extract-resource.ps1');fs.writeFileSync(script,"param([string]$Source,[string]$Output)\n$ErrorActionPreference='Stop'\n$assembly=[Reflection.Assembly]::LoadFile([IO.Path]::GetFullPath($Source))\n$inputStream=$assembly.GetManifestResourceStream('backend.exe')\nif($null -eq $inputStream){throw 'Missing embedded backend'}\n$outputStream=[IO.File]::Open($Output,[IO.FileMode]::CreateNew)\ntry{$inputStream.CopyTo($outputStream)}finally{$inputStream.Dispose();$outputStream.Dispose()}\n");
    const powershell=options.powershell||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe');command(powershell,['-NoProfile','-NonInteractive','-File',script,'-Source',baseline,'-Output',backend]);assert(sha(backend)===pin.backendSHA256,'Embedded baseline backend changed');
    const seven=await deps('app-builder-lib/out/toolsets/7zip').getPath7za();command(seven,['x',backend,'-o'+baselineRoot,'-y','resources/app.asar','resources/clients/*']);oldResources=path.join(baselineRoot,'resources');
  }else{command('hdiutil',['attach','-readonly','-nobrowse','-noautoopen','-mountpoint',baselineRoot,baseline]);mounted=true;oldResources=path.join(baselineRoot,'SYNKPlatformPreview.app/Contents/Resources');}
  let runtime,children,childReports=[],childDirectory=path.join(out,'children');
  try{
    assert(sha(path.join(oldResources,'app.asar'))===pin.asarSHA256,'Baseline archive changed');runtime=JSON.parse(asar.extractFile(path.join(oldResources,'app.asar'),'runtime.json'));
    assert(runtime.clientId==='platform'&&runtime.mode==='development'&&runtime.entry==='synk-desktop://platform/index.html','Unexpected baseline runtime');
    ({children,releases:runtime.releases}=selectBundledChildren(runtime.releases));
    fs.mkdirSync(path.join(out,'children'));
    for(const child of children){assert(child.platform===platform&&child.arch===arch&&child.installer.relativePath===child.id+(platform==='win32'?'.exe':'.dmg'),'Invalid child pin');const src=path.join(oldResources,'clients',child.installer.relativePath);assert(sha(src)===child.installer.sha256&&fs.statSync(src).size===child.installer.bytes,'Bundled child changed');fs.copyFileSync(src,path.join(out,'children',child.installer.relativePath));}
  }finally{if(mounted)command('hdiutil',['detach',baselineRoot]);}
  // Only this invocation's newly-created extraction is disposable; keep the pinned input and evidence.
  if(platform==='win32')for(const leaf of ['baseline-content','baseline-backend.exe']){const target=path.resolve(out,leaf);assert(path.dirname(target)===out&&target!==out,'Cleanup escaped the build output');fs.rmSync(target,{recursive:leaf==='baseline-content',force:false});}
  const stage=path.join(out,'stage');fs.cpSync(path.join(root,'source'),stage,{recursive:true});
  const pcAuditNative=prepareTargetPcAuditNative(stage,{platform,arch});
  // macOS 2단계: 내보내기 불변 잠금 도우미를 동결본 원문(stage/src/native/shortform-maclock.c)에서 대상 아키텍처로 빌드하고
  // 시스템 dylib만 링크 · ad-hoc 서명 · 실제 UF_IMMUTABLE 차단까지 실증한 바이트만 싣는다(Windows는 null, 기존 동작 그대로).
  // 이 도구는 서명 자격 증명을 받지 않는 프리뷰 판 전용이다(위 CSC_LINK 확인): releaseMode false · ad-hoc을 명시한다. Developer ID 판은 package.cjs가 만든다
  const shortformMaclock=platform==='darwin'?await (typeof options.shortformMaclockCompiler==='function'?options.shortformMaclockCompiler:shortformRuntime().compileShortformMaclock)({sourceFile:path.join(stage,'src','native','shortform-maclock.c'),outDir:path.join(out,'shortform-maclock'),base:out,arch,releaseMode:false,signIdentity:'-',maclockModule:path.join(stage,'src','solio-shortform-maclock.cjs')}):null;
  // GB2: macOS 판은 검증된 도우미(경로 · 64자 SHA-256) 없이는 더 진행하지 않는다(주입한 컴파일러가 빈 값을 돌려줘도 멈춘다)
  if(platform==='darwin')assert(shortformMaclock&&typeof shortformMaclock.binaryPath==='string'&&/^[a-f0-9]{64}$/.test(shortformMaclock.sha256),'macOS release build requires verified shortform-maclock');
  // 트랙 2: 출시 스테이징 폴더(stage/renderer/dist)에 첫 화면 번들(launcher.bundle.mjs·css + bundle-manifest.json)을 생성해 app.asar에 함께 봉인한다
  const stagedRenderer=path.join(stage,'renderer');
  if(fs.existsSync(path.join(stagedRenderer,'launcher.mjs'))){
    let esbuildImpl;try{esbuildImpl=deps('esbuild');}catch{}
    const bundle=require('./build-renderer-bundle.cjs').buildRendererBundle({rendererDir:stagedRenderer,esbuildImpl});
    if(!bundle.ok)process.stderr.write('Renderer bundle skipped ('+bundle.reason+(bundle.message?': '+bundle.message:'')+'); the release serves the individual renderer files.\n');
  }
  for(const legacy of spec.additionalLegacyPins||[]){
    assert(!legacy.installer&&[...BUNDLED_CHILDREN,...RETIRED_CHILDREN].includes(legacy.id)&&legacy.mode==='development'&&/^\d+\.\d+\.\d+$/.test(legacy.version)&&/^[a-f0-9]{64}$/.test(legacy.executableSHA256)&&/^[a-f0-9]{64}$/.test(legacy.asarSHA256),'Invalid reviewed legacy pin');
    // 공개 release-input에 남은 거둔 앱(Workspace 0.4.0)의 옛 판 승인은 싣지 않는다(4단계 구현 설계 14절)
    if(RETIRED_CHILDREN.includes(legacy.id)||legacy.platform!==platform||legacy.arch!==arch)continue;
    const same=runtime.releases.find(row=>row.id===legacy.id&&row.version===legacy.version);
    assert(!same||same.executableSHA256===legacy.executableSHA256&&same.asarSHA256===legacy.asarSHA256,'Conflicting existing approval for '+legacy.id+' '+legacy.version);
    if(!same)runtime.releases.push(legacy);
  }
  runtime.update={manifestUrl:spec.manifestUrl,channel:spec.channel,releaseId:spec.releaseId,buildId:spec.buildId};
  delete runtime.motifNodeSha256;if(motifNode)runtime.motifNodeSha256=motifNode.binarySha256;
  // GF1: 검증한 숏폼 FFmpeg 해시를 app.asar 안 runtime.json에 봉인한다(같은 폴더 pin.json은 싣지 않는다)
  delete runtime.shortformMaclockSha256;if(shortformMaclock)runtime.shortformMaclockSha256=shortformMaclock.sha256;
  delete runtime.shortformFfmpeg;if(shortformFfmpeg)runtime.shortformFfmpeg={ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenses:[...shortformFfmpeg.licenses],...(Object.keys(shortformFfmpeg.libs||{}).length?{libs:{...shortformFfmpeg.libs}}:{})};
  runtime.auth=removeRetiredAuthClients(runtime.auth);
  {const mailSend=mailSendFromEnv(process.env);delete runtime.mailSend;if(mailSend)runtime.mailSend=mailSend;}
  require(path.join(stage,'src/auth-config.cjs')).configuration(runtime.auth,runtime.clientId,runtime.mode);
  json(path.join(stage,'runtime.json'),runtime);json(path.join(stage,'package.json'),{name:'synk-platform-preview',version:spec.version,description:'SYNK Platform desktop client',author:'SYNK',main:'src/main.cjs'});
  const metadata={clientId:'platform',mode:'development',appId:'im.synk.platform.preview',version:spec.version,arch,platform,sourceHash:spec.sourceHash,releaseId:spec.releaseId,buildId:spec.buildId,channel:spec.channel};json(path.join(stage,'synk-install.json'),metadata);
  const dist=path.join(out,'dist'),config={appId:metadata.appId,productName:'SYNK Platform Preview',executableName:'SYNKPlatformPreview',electronVersion:spec.electronVersion,asar:true,npmRebuild:false,forceCodeSigning:false,directories:{app:stage,output:dist,buildResources:path.join(stage,'assets')},files:['package.json','runtime.json','src/**','renderer/**','assets/**'],extraResources:[{from:path.join(stage,'synk-install.json'),to:'synk-install.json'},...children.map(child=>({from:path.join(out,'children',child.installer.relativePath),to:'clients/'+child.installer.relativePath}))],artifactName:'SYNK-Platform-Preview-'+spec.version+'-Signal-'+(platform==='win32'?'win':'mac')+'-'+arch+'.${ext}',publish:null,asarUnpack:[...MOTIF_ASAR_UNPACK,'src/solio-design-mcp-server.cjs'],
    // 업무 백업 호스트의 부모라 실행 파일로 임의 스크립트를 돌리는 두 길을 끄고 ASAR 무결성 · app.asar 전용 기동을 켠다. package.cjs의 PLATFORM_FUSES와 같아야 한다(SOLIO_ONE_CLIENT.md 2.3 · GJ1, 시험 solio-launch.test.cjs)
    electronFuses:{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true}};
  if(platform==='win32'){
    if(isPcAuditNativeTarget({clientId:'platform',platform,arch}))config.asarUnpack.push(PC_AUDIT_NATIVE_MODULE);
    config.win={target:[{target:'dir',arch:['x64']}],signExecutable:false,icon:path.join(stage,'assets/platform.ico')};
    if(options.electronChecksums){const name='electron-v'+spec.electronVersion+'-win32-x64.zip',line=fs.readFileSync(options.electronChecksums,'utf8').split(/\r?\n/).find(row=>row.endsWith(' '+name)||row.endsWith(' *'+name));assert(line,'Electron official checksum missing');const expected=line.split(/\s+/)[0],cache=path.join(process.env.LOCALAPPDATA,'electron/Cache'),zips=fs.readdirSync(cache).map(dir=>path.join(cache,dir,name)).filter(file=>fs.existsSync(file));assert(zips.length&&zips.every(file=>sha(file)===expected),'Cached Electron checksum mismatch');config.electronDownload={isVerifyChecksum:false};}
  }else{
    const background=path.resolve(options.background||path.join(builder,'mac-dmg-signal/background.png'));assert(fs.existsSync(background),'Signal background required');
    config.mac={target:[{target:'dmg',arch:[arch]}],icon:path.join(stage,'assets/platform.icns'),category:'public.app-category.productivity',minimumSystemVersion:'13.0',identity:'-',hardenedRuntime:false,preAutoEntitlements:false,gatekeeperAssess:false,strictVerify:true,notarize:false,signIgnore:['/Contents/Resources/clients/world\\.dmg$']};
    // 동봉 공식 Node(이미 Apple 공증됨)는 다시 서명하지 않는다(GC2)
    config.mac.signIgnore.push(MOTIF_NODE_MAC_SIGN_IGNORE);
    // 동봉 숏폼 ffmpeg · ffprobe(각자 ad-hoc 서명)와 shortform-maclock도 다시 서명하지 않는다(봉인 SHA-256 유지)
    const {SHORTFORM_FFMPEG_MAC_SIGN_IGNORE,SHORTFORM_MACLOCK_MAC_SIGN_IGNORE}=shortformRuntime();
    config.mac.signIgnore.push(SHORTFORM_FFMPEG_MAC_SIGN_IGNORE,SHORTFORM_MACLOCK_MAC_SIGN_IGNORE);
    config.dmg={format:'UDZO',sign:false,writeUpdateInfo:false,title:'SYNK Platform Preview '+spec.version+' '+arch,background,icon:path.join(stage,'assets/platform.icns'),window:{width:660,height:448},iconSize:112,iconTextSize:13,contents:[{x:180,y:200,type:'file'},{x:480,y:200,type:'link',path:'/Applications'}]};
    if(arch==='x64')config.afterPack=context=>{const source=path.join(builder,'native-libs/x64'),provenance=JSON.parse(fs.readFileSync(path.join(source,'provenance.json'))),library=path.join(source,'libvulkan.dylib');assert(sha(library)===provenance.sha256,'Intel graphics loader mismatch');const app=path.join(context.appOutDir,'SYNKPlatformPreview.app');fs.copyFileSync(library,path.join(app,'Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libvulkan.dylib'));const notices=path.join(app,'Contents/Resources/Vulkan-Loader');fs.mkdirSync(notices,{recursive:true});for(const name of ['provenance.json','Vulkan-Loader-LICENSE.txt','LICENSES'])fs.cpSync(path.join(source,name),path.join(notices,name),{recursive:true});};
  }
  if(spec.refreshBundledClients){
    assert(spec.refreshBundledClients.version===spec.version,'Bundled clients must share the common release version');
    const {buildChild}=require('./build-child-release.cjs');
    const originalChildren=children;childDirectory=path.join(out,'refreshed-children');fs.mkdirSync(childDirectory);
    for(const child of originalChildren){
      const report=await buildChild({child,baseline:path.join(out,'children',child.installer.relativePath),root,out:path.join(out,'child-'+child.id),builder,platform,arch,version:spec.version,buildId:spec.buildId,releaseId:spec.releaseId,deps,sha,command,signal:path.resolve(options.signal||path.join(__dirname,'../installer')),powershell:options.powershell||path.join(process.env.USERPROFILE||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe'),electronDownload:config.electronDownload,backgroundDirectory:path.dirname(path.resolve(options.background||path.join(builder,'mac-dmg-signal/background.png')))});
      childReports.push(report);fs.copyFileSync(report.artifactFile,path.join(childDirectory,report.release.installer.relativePath));
    }
    // Preserve approvals for installed older clients, while selecting only the
    // newly built installers for preparation and future updates.
    runtime.releases=runtime.releases.map(row=>{const previous=originalChildren.find(child=>child.id===row.id&&child.version===row.version);if(!previous)return row;const {installer,...legacy}=row;return legacy;});
    children=childReports.map(report=>report.release);runtime.releases.unshift(...children);json(path.join(stage,'runtime.json'),runtime);
    config.extraResources=[{from:path.join(stage,'synk-install.json'),to:'synk-install.json'},...children.map(child=>({from:path.join(childDirectory,child.installer.relativePath),to:'clients/'+child.installer.relativePath}))];
  }
  // GE2: motif-node는 extraResources로 넘기지 않고(Windows .exe 자동 재서명 노출 차단) afterPack에서 검증된 준비 폴더로부터 직접 복사한다.
  // macOS는 signIgnore로 Apple 공증 서명을 보존하고 0o755를 보장하며, 복사 직후 해시 · 실행 비트를 대조한다
  if(motifNode){const previousAfterPack=config.afterPack||null;config.afterPack=async context=>{if(previousAfterPack)await previousAfterPack(context);deliverMotifNode({appOutDir:context.appOutDir,platform,productFilename:'SYNKPlatformPreview',sourceDir:motifNode.dir,binarySha256:motifNode.binarySha256});};}
  // GF1 · CF2: 숏폼 FFmpeg도 extraResources(Windows .exe 자동 재서명 노출)로 넘기지 않고 afterPack에서 검증된 준비 폴더로부터 직접 복사 · 대조한다
  if(shortformFfmpeg){const previousAfterPack=config.afterPack||null;config.afterPack=async context=>{if(previousAfterPack)await previousAfterPack(context);shortformRuntime().deliverShortformFfmpeg({appOutDir:context.appOutDir,platform,productFilename:'SYNKPlatformPreview',source:shortformFfmpeg});};}
  if(shortformMaclock){const previousAfterPack=config.afterPack||null;config.afterPack=async context=>{if(previousAfterPack)await previousAfterPack(context);shortformRuntime().deliverShortformMaclock({appOutDir:context.appOutDir,platform,productFilename:'SYNKPlatformPreview',source:shortformMaclock});};}
  const {build,Platform,Arch}=deps('electron-builder');const built=await build({projectDir:builder,targets:(platform==='win32'?Platform.WINDOWS:Platform.MAC).createTarget(platform==='win32'?'dir':'dmg',arch==='arm64'?Arch.arm64:Arch.x64),config,publish:'never'});
  const app=platform==='win32'?path.join(dist,'win-unpacked'):path.join(dist,arch==='arm64'?'mac-arm64':'mac','SYNKPlatformPreview.app'),resources=platform==='win32'?path.join(app,'resources'):path.join(app,'Contents/Resources'),archive=path.join(resources,'app.asar');const memberCount=verifyArchive(asar,stage,archive);
  assert(JSON.stringify(JSON.parse(fs.readFileSync(path.join(resources,'synk-install.json'))))===JSON.stringify(metadata),'Delivered metadata differs');for(const child of children)assert(sha(path.join(resources,'clients',child.installer.relativePath))===child.installer.sha256,'Delivered child changed');
  verifyDeliveredRuntime({resources,platform,motifNode,shortformFfmpeg,runtimeFile:path.join(stage,'runtime.json')});verifyDeliveredMaclockRuntime({resources,platform,shortformMaclock,runtimeFile:path.join(stage,'runtime.json')});
  verifyDeliveredPcAuditNative({resourcesDir:resources,platform,arch,expectedSha256:pcAuditNative.sha256,asar});
  motifRuntime().verifyPlatformAsarIntegrityAndFuses({appPath:app,platform,productFilename:'SYNKPlatformPreview',asar,resedit:platform==='win32'?deps('resedit'):null,plist:platform==='darwin'?deps('plist'):null});
  let artifact;
  if(platform==='win32'){
    const files=inventory(app),inventoryFile=path.join(out,'payload-files.json'),pinFile=path.join(out,'payload-pin.json'),payloadPin={source:'unified-reviewed-payload',bytes:files.reduce((sum,file)=>sum+file.bytes,0),sha256:crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex'),asarSHA256:sha(archive),executableSHA256:sha(path.join(app,'SYNKPlatformPreview.exe'))};json(inventoryFile,files);json(pinFile,payloadPin);
    const signal=path.resolve(options.signal||path.join(__dirname,'../installer')),signalOut=path.join(out,'signal');command(process.execPath,[path.join(signal,'build-signal.cjs'),'--from-payload','--product=platform','--version='+spec.version,'--pin='+pinFile,'--inventory='+inventoryFile,'--payload='+app,'--builder='+builder,'--out='+signalOut]);
    // A child can leave an executable and return zero despite a late assertion.
    // Require its final success evidence and unchanged bytes before publishing a build report.
    artifact=verifySignalPackage({signalOut,version:spec.version,pin:payloadPin,files,payload:app});
  }else{
    command('codesign',['--verify','--deep','--strict','--verbose=2',app]);assert(command('lipo',['-archs',path.join(app,'Contents/MacOS/SYNKPlatformPreview')]).trim()===arch.replace('x64','x86_64'),'CPU mismatch');artifact=built.find(file=>file.endsWith('.dmg'));assert(artifact,'Missing DMG');command('hdiutil',['verify',artifact]);const mount=path.join(out,'verify-dmg');fs.mkdirSync(mount);try{command('hdiutil',['attach','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,artifact]);const delivered=path.join(mount,'SYNKPlatformPreview.app');assert(sha(path.join(delivered,'Contents/Resources/app.asar'))===sha(archive),'Mounted DMG differs');if(motifNode)verifyDeliveredMotifNode({resourcesDir:path.join(delivered,'Contents/Resources'),platform,binarySha256:motifNode.binarySha256,licenseSha256:motifNode.licenseSha256});if(shortformFfmpeg)shortformRuntime().verifyDeliveredShortformFfmpeg({resourcesDir:path.join(delivered,'Contents/Resources'),platform,ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenseFiles:shortformFfmpeg.licenseFiles,libs:shortformFfmpeg.libs||{}});if(platform==='darwin')verifyDeliveredMaclockRuntime({resources:path.join(delivered,'Contents/Resources'),platform,shortformMaclock,runtimeFile:path.join(stage,'runtime.json')});verifyMountedRuntimeJson({resources:path.join(delivered,'Contents/Resources'),asar,runtimeFile:path.join(stage,'runtime.json')});motifRuntime().verifyPlatformAsarIntegrityAndFuses({appPath:delivered,platform:'darwin',productFilename:'SYNKPlatformPreview',asar,plist:deps('plist')});command('codesign',['--verify','--deep','--strict',delivered]);assert(fs.readlinkSync(path.join(mount,'Applications'))==='/Applications','DMG Applications link missing');}finally{command('hdiutil',['detach',mount]);}
  }
  const descriptor={platform,arch,url:'https://github.com/unmet23-lab/synk-policy/releases/download/'+spec.releaseId+'/'+path.basename(artifact),bytes:fs.statSync(artifact).size,sha256:sha(artifact),asarSHA256:sha(archive)};
  if(platform==='darwin'){
    const relative=file=>path.relative(builder,file).split(path.sep).join('/');
    const packages=children.map(child=>({client:child.id,version:child.version,metadata:{version:child.version},executable:{sha256:child.executableSHA256},asar:{sha256:child.asarSHA256},installer:{path:relative(path.join(childDirectory,child.installer.relativePath)),bytes:child.installer.bytes,sha256:child.installer.sha256}}));
    packages.push({client:'platform',version:spec.version,metadata,executable:{sha256:sha(path.join(app,'Contents/MacOS/SYNKPlatformPreview'))},asar:{sha256:descriptor.asarSHA256},installer:{path:relative(artifact),bytes:descriptor.bytes,sha256:descriptor.sha256}});
    json(path.join(out,'mac-package-'+arch+'.json'),{ok:true,platform,arch,version:spec.version,packages});
  }
  const report={ok:true,schemaVersion:1,product:'platform',channel:spec.channel,version:spec.version,releaseId:spec.releaseId,buildId:spec.buildId,builtAt:new Date().toISOString(),sourceHash:spec.sourceHash,artifact:descriptor,artifactFile:artifact,memberCount,bundled:children.map(child=>({id:child.id,version:child.version,platform:child.platform,arch:child.arch,installer:child.installer,asarSHA256:child.asarSHA256})),metadata,unsignedPreview:platform==='win32',adHocSigned:platform==='darwin',notarized:false,installedStateTouched:false,published:false};json(path.join(out,'build-report.json'),report);json(path.join(out,'artifact.json'),descriptor);fs.writeFileSync(path.join(out,'SHA256SUMS.txt'),descriptor.sha256+'  '+path.basename(artifact)+'\n');validateSnapshot(root);return report;
}
if(require.main===module){const options={};for(const arg of process.argv.slice(2)){const match=/^--([a-z-]+)=(.+)$/.exec(arg);assert(match,'Unsupported argument');options[match[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]=match[2];}buildTarget(options).then(report=>console.log(JSON.stringify(report))).catch(error=>{console.error(error.stack);process.exitCode=1;});}
module.exports={buildTarget,readFrozenMotifNodePins,readFrozenShortformFfmpegPins,resolveReleaseMotifNode,prepareReleaseMotifNode,prepareReleaseShortformFfmpeg,verifyDeliveredRuntime,verifyDeliveredMaclockRuntime,verifyMountedRuntimeJson,prepareTargetPcAuditNative,mailSendFromEnv,validateSnapshot,verifyArchive,verifySignalPackage,removeRetiredAuthClients,selectBundledChildren,BUNDLED_CHILDREN,sha,command};
