'use strict';
const fs=require('node:fs'),path=require('node:path');
const {CLIENTS,INSTALLABLE_CLIENTS,DEV_URLS,PLATFORM_ENTRY,MESSENGER_CLOUD_PREVIEW_ENTRY,WORLD_CLOUD_PREVIEW_ENTRY,identity}=require('../src/catalog.cjs');
const {safeEntry,inside}=require('../src/security.cjs');
const {configuration}=require('../src/auth-config.cjs');
const root=path.resolve(__dirname,'..'),DESKTOP_ROOT=root;
const {MOTIF_NODE_MAC_SIGN_IGNORE,MOTIF_ASAR_UNPACK,PC_AUDIT_NATIVE_MODULE,PC_AUDIT_NATIVE_SHA,isPcAuditNativeTarget,verifyPcAuditNative,pruneNonTargetPcAuditNative,verifyDeliveredPcAuditNative,motifNodeResourcesDir,createDeliveredMotifNodeGuard}=require('./motif-node-runtime.cjs');
// GE2: prepare()가 검증한 motif-node 준비 폴더 및 pc-audit 네이티브 해시 핀(electron-builder 설정에는 모르는 키를 넣을 수 없어 따로 기억한다)
const MOTIF_NODE_SOURCES=new WeakMap();
const PC_AUDIT_NATIVE_PINS=new WeakMap();
// GF1: prepare()가 검증한 숏폼 FFmpeg 준비 폴더와 그 해시(electron-builder 설정 밖에 기억한다)
const SHORTFORM_FFMPEG_SOURCES=new WeakMap();
const hashFile=p=>require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sourceHash=(dir=root)=>require('./source-hash.cjs').sourceHash(dir);
function verifyMemberActivity(desktopRoot=root){
  const entries=[['member-activity','atlas/member-activity.js'],['member-activity-data','experiences/synk-account/src/member-activity-data.mjs'],['member-understanding','atlas/member-understanding.js'],['member-understanding-data','experiences/synk-account/src/member-understanding-data.mjs']];
  const directory=path.join(desktopRoot,'renderer/generated'),entryNames=new Set(entries.map(([name])=>name+'.mjs'));
  const mismatch=()=>{throw Error('Member activity browser artifact differs from its build manifest.');};
  const safeName=name=>entryNames.has(name)||/^member-shared\/chunk-[A-Z0-9]{8}\.mjs$/.test(name);
  const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
  const digest=text=>require('node:crypto').createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex');
  const read=relative=>{
    const file=path.join(directory,relative);
    try{const info=fs.lstatSync(file);if(!info.isFile()||info.isSymbolicLink()||fs.realpathSync(file)!==path.resolve(fs.realpathSync(desktopRoot),'renderer/generated',relative))mismatch();return fs.readFileSync(file,'utf8');}catch{mismatch();}
  };
  let closedFiles=null;
  for(const [name,entry]of entries){
  const manifestPath=name+'.manifest.json';
  let manifest;try{manifest=JSON.parse(read(manifestPath));}catch{throw Error('Member activity build manifest is missing or invalid.');}
  if(manifest.version!==2||manifest.entry!==entry||!plain(manifest.sources)||!Object.hasOwn(manifest.sources,entry)||!Object.values(manifest.sources).every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))||!plain(manifest.files))mismatch();
  const names=Object.keys(manifest.files);
  if(!names.length||!names.every(safeName)||![...entryNames].every(file=>Object.hasOwn(manifest.files,file)))mismatch();
  for(const [file,record]of Object.entries(manifest.files)){
    if(!plain(record)||typeof record.sha256!=='string'||!/^[a-f0-9]{64}$/.test(record.sha256)||!Array.isArray(record.imports)||new Set(record.imports).size!==record.imports.length||!record.imports.every(dependency=>typeof dependency==='string'&&safeName(dependency)&&Object.hasOwn(manifest.files,dependency)))mismatch();
  }
  if(manifest.sha256!==manifest.files[name+'.mjs'].sha256||digest(read(name+'.mjs'))!==manifest.sha256)mismatch();
  const files=JSON.stringify(Object.fromEntries(Object.entries(manifest.files).sort(([a],[b])=>a.localeCompare(b,'en'))));
  if(closedFiles&&files!==closedFiles)mismatch();closedFiles=files;
  }
  const files=JSON.parse(closedFiles),reachable=new Set();
  const visit=name=>{if(reachable.has(name))return;reachable.add(name);for(const dependency of files[name].imports)visit(dependency);};
  for(const name of entryNames)visit(name);
  if(reachable.size!==Object.keys(files).length)mismatch();
  const esbuild=require(require.resolve('esbuild',{paths:[path.resolve(__dirname,'../../experiences/synk-account')]}));
  for(const [name,record]of Object.entries(files)){
    const text=read(name);if(digest(text)!==record.sha256)mismatch();
    // Parse the emitted modules as well: a self-consistent receipt must not
    // conceal a missing dependency that is still imported by the JavaScript.
    let imports;try{const parsed=esbuild.buildSync({stdin:{contents:text,sourcefile:name,resolveDir:directory},bundle:true,write:false,metafile:true,external:['*'],platform:'browser',format:'esm',logLevel:'silent'});
      imports=[...new Set(Object.values(parsed.metafile.inputs).flatMap(input=>input.imports).map(item=>{
        if(!['import-statement','dynamic-import'].includes(item.kind)||!/^\.\.?\//.test(item.path))mismatch();
        const dependency=path.posix.normalize(path.posix.join(path.posix.dirname(name),item.path));if(!safeName(dependency))mismatch();return dependency;
      }))].sort();
    }catch{mismatch();}
    if(JSON.stringify(imports)!==JSON.stringify([...record.imports].sort()))mismatch();
  }
  const shared=path.join(directory,'member-shared'),expected=Object.keys(files).filter(name=>name.startsWith('member-shared/')).map(name=>name.slice('member-shared/'.length)).sort();
  let actual=[];
  try{if(fs.existsSync(shared)){const info=fs.lstatSync(shared);if(!info.isDirectory()||info.isSymbolicLink())mismatch();actual=fs.readdirSync(shared).sort();}}catch{mismatch();}
  if(JSON.stringify(actual)!==JSON.stringify(expected))mismatch();
  // A frozen desktop-only release carries the build receipt; a source checkout
  // also verifies freshness against the canonical Atlas implementation.
  const sourceRoot=path.resolve(desktopRoot,'..');
  if(fs.existsSync(path.join(sourceRoot,'atlas/member-activity.js')))require(path.join(sourceRoot,'tools/build-member-activity.js')).buildMemberActivity({sourceRoot,check:true});
}
// H2 · GH5: prepare()가 주입받은 desktopRoot를 그대로 받아 출력 폴더 · 원본 해시 · 옛 판 기록을 같은 루트에서 읽는다
function previewReleases(options,desktopRoot=DESKTOP_ROOT) {
  const root=path.resolve(desktopRoot),entries=[];
  // 플랫폼 꾸러미에는 플랫폼이 깔 수 있는 하위 앱만 싣는다. Workspace 앱은 11-23에 거뒀다(4단계 구현 설계 14절)
  for(const id of INSTALLABLE_CLIENTS) {
    const c=identity(id,'development'),output=configFor(id,{...options,desktopRoot:root}).directories.output;
    const dir=options.platform==='win32'?path.join(output,options.arch==='arm64'?'win-arm64-unpacked':'win-unpacked'):path.join(output,options.arch==='arm64'?'mac-arm64':'mac',c.executableName+'.app');
    const resources=options.platform==='win32'?path.join(dir,'resources'):path.join(dir,'Contents','Resources');
    try {const metadata=JSON.parse(fs.readFileSync(path.join(resources,'synk-install.json'),'utf8'));if(metadata.sourceHash!==sourceHash(root))continue;
      const installer=path.join(output,c.productName+'-'+metadata.version+'-'+(options.platform==='win32'?'win':'mac')+'-'+options.arch+(options.platform==='win32'?'.exe':'.dmg'));
      const item={id,mode:'development',platform:options.platform,arch:options.arch,version:metadata.version,executableSHA256:hashFile(options.platform==='win32'?path.join(dir,c.executableName+'.exe'):path.join(dir,'Contents','MacOS',c.executableName)),asarSHA256:hashFile(path.join(resources,'app.asar'))};
      if(fs.existsSync(installer))item.installer={relativePath:id+(options.platform==='win32'?'.exe':'.dmg'),sha256:hashFile(installer),bytes:fs.statSync(installer).size};
      entries.push(item);
    }catch{}
  }
  const history=require('../src/local-releases.cjs').loadDevelopmentReleases({root,platform:options.platform,arch:options.arch});
  for(const release of history)if(!entries.some(r=>r.id===release.id&&r.version===release.version)){const {installer,...pin}=release;entries.push(pin);}
  return entries;
}
function configFor(id,{mode='development',platform='win32',arch='x64',desktopRoot=DESKTOP_ROOT}={}) {
  const root=path.resolve(desktopRoot);
  const c=identity(id,mode),suffix=mode==='development'?'preview':'release';
  return {appId:c.appId,productName:c.productName,executableName:c.executableName,asar:true,npmRebuild:false,
    directories:{app:path.join(root,'.stage',suffix,platform,arch,id),output:path.join(root,'dist',suffix,platform,arch,id)},
    files:['package.json','runtime.json','src/**','renderer/**','assets/**'],extraResources:[{from:path.join(root,'.stage',suffix,platform,arch,id,'synk-install.json'),to:'synk-install.json'}],
    artifactName:'${productName}-${version}-${os}-${arch}.${ext}',
    forceCodeSigning:mode==='release',
    win:{target:[{target:'nsis',arch:[arch]}],signExecutable:mode==='release',icon:path.join(root,'assets',id+'.ico')},
    nsis:{oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:false,runAfterFinish:false,deleteAppDataOnUninstall:false,createDesktopShortcut:true,createStartMenuShortcut:true},
    mac:{target:[{target:'dmg',arch:[arch]},{target:'zip',arch:[arch]}],category:id==='world'?'public.app-category.education':'public.app-category.productivity',minimumSystemVersion:'13.0',hardenedRuntime:mode==='release',gatekeeperAssess:false,icon:path.join(root,'assets',id+'.icns'),...(id==='platform'?{signIgnore:['/Contents/Resources/clients/(?:world|messenger)\\.dmg$',MOTIF_NODE_MAC_SIGN_IGNORE]}:{}),...(mode==='development'?{identity:'-',notarize:false,preAutoEntitlements:false}:{})},
    // platform 판은 업무 백업 호스트를 띄우는 부모라, 실행 파일로 임의 스크립트를 돌리는 두 길을 끈다(SOLIO_ONE_CLIENT.md 2.3).
    // electron-builder 26.15.3의 electronFuses(@electron/fuses 1.8.0)가 포장 뒤 실행 파일의 퓨즈를 바꾼다
    ...(id==='platform'?{electronFuses:{...PLATFORM_FUSES},asarUnpack:[...MOTIF_ASAR_UNPACK,'src/solio-design-mcp-server.cjs',...(isPcAuditNativeTarget({clientId:id,platform,arch})?[PC_AUDIT_NATIVE_MODULE]:[])]}:{}),
    publish:null,
  };
}
// 검사기(--inspect)는 켜 둔다. 포장 판 확인 도구(verify-windows-startup-native · connection-package-smoke 등)가 메인 검사기로 들어가기 때문이다(SOLIO_ONE_CLIENT.md 2.3 · 8장).
// GJ1: ASAR 무결성 검증(enableEmbeddedAsarIntegrityValidation)과 app.asar 전용 기동(onlyLoadAppFromAsar)까지 켜서 설치 후 변조를 기동 전에 차단한다.
const PLATFORM_FUSES=Object.freeze({runAsNode:false,enableNodeOptionsEnvironmentVariable:false,enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true});
// 외부 AI가 실행하는 모티프 MCP 서버와 그 의존(락 · 암호화 · 동봉 Node 핀 · 코어)은 asar 밖에서 읽혀야 한다(설계서 4절)
// MOTIF_ASAR_UNPACK은 motif-node-runtime.cjs에서 함께 쓴다(GE4: motif-node-pins.cjs는 app.asar 안에 봉인)
function previewEntry(id,options={}){
  const worldFlag=options.worldCloudPreview;
  if(worldFlag!==undefined&&worldFlag!==true)throw Error('WORLD cloud preview requires an explicit true flag.');
  if(worldFlag===true){if(options.mode!=='development'||id!=='world'||options.messengerCloudPreview!==undefined)throw Error('Cloud preview is restricted to the WORLD development client.');return WORLD_CLOUD_PREVIEW_ENTRY;}
  const flag=options.messengerCloudPreview;
  if(flag!==undefined&&flag!==true)throw Error('Messenger cloud preview requires an explicit true flag.');
  if(flag===true){if(options.mode!=='development'||id!=='messenger')throw Error('Cloud preview is restricted to the Messenger development client.');return MESSENGER_CLOUD_PREVIEW_ENTRY;}
  return DEV_URLS[id];
}
// desktopRoot · verifyRenderer · motifNodePins · renderBundle은 임시 폴더로 포장 준비를 시험하기 위한 주입점이다(명령줄 main은 쓰지 않는다)
function prepare(id,options,{freshStage,desktopRoot=DESKTOP_ROOT,verifyRenderer=verifyMemberActivity,motifNodePins,renderBundle=options=>require('./build-renderer-bundle.cjs').buildRendererBundle(options)}={}){
  const root=path.resolve(desktopRoot);
  const {platform,arch}=sfTarget(options);
  const config=configFor(id,{...options,platform,arch,desktopRoot:root}),c=identity(id,options.mode);let entry=previewEntry(id,options),releases=[],auth=null;
  if(id==='platform'&&['index.html','launcher.mjs','launcher.css'].some(file=>!fs.existsSync(path.join(root,'renderer',file))))throw Error('The native platform renderer must be built before packaging.');
  if(id==='platform')verifyRenderer(root);
  let pcAuditNative={verified:false,sha256:null};
  if(isPcAuditNativeTarget({clientId:id,platform,arch}))pcAuditNative=verifyPcAuditNative(root,{required:root===DESKTOP_ROOT,fsImpl:fs});
  if(options.authConfig){auth=JSON.parse(fs.readFileSync(options.authConfig,'utf8'));configuration(auth,id,options.mode);}
  if(options.mode==='development'&&id==='platform')releases=previewReleases(options,root);
  if(options.mode==='release') {
    if(!options.releaseConfig)throw Error('Release URLs and approved application hashes are not configured.');
    const release=JSON.parse(fs.readFileSync(options.releaseConfig,'utf8'));entry=id==='platform'?PLATFORM_ENTRY:release.entries?.[id];releases=release.releases||[];
    if(release.version!==1||release.approved!==true)throw Error('Release configuration is not approved.');
  }
  // 동봉 Node 런타임(GA17): 있으면 핀 · 해시를 검증해 싣고, 릴리스는 --allow-missing-motif-node=true 없이 빠뜨리지 못한다
  let motifNode=null;
  if(id==='platform')motifNode=require('./motif-node-runtime.cjs').resolveMotifNodeBundle({root,platform:options.platform,arch:options.arch,motifNodeDir:options.motifNodeDir||null,required:options.mode==='release',allowMissing:options.allowMissingMotifNode==='true',archivePath:options.motifNodeArchive?path.resolve(options.motifNodeArchive):null,...(motifNodePins?{pins:motifNodePins}:{})});
  if(!safeEntry(entry,options.mode,{clientId:id,messengerCloudPreview:options.messengerCloudPreview,worldCloudPreview:options.worldCloudPreview}))throw Error('Invalid entry URL for '+id);
  const stageRoot=path.resolve(root,'.stage');
  if(freshStage!==undefined){
    if(options.mode!=='development'||!path.isAbsolute(freshStage))throw Error('Invalid standalone preview stage');
    fs.mkdirSync(freshStage);
    config.directories.app=freshStage;
    config.extraResources[0].from=path.join(freshStage,'synk-install.json');
  }else{
    const defaultStage=path.resolve(config.directories.app);
    if(!inside(stageRoot,defaultStage))throw Error('Invalid staging directory');
    fs.rmSync(defaultStage,{recursive:true,force:true});
    fs.mkdirSync(defaultStage,{recursive:true});
  }
  const stage=config.directories.app;
  fs.cpSync(path.join(root,'src'),path.join(stage,'src'),{recursive:true});
  pruneNonTargetPcAuditNative(stage,{clientId:id,platform,arch,fsImpl:fs});
  const motifCoreSrc=path.resolve(root,'..','packages','motif','src');
  if(id==='platform'&&fs.existsSync(motifCoreSrc))fs.cpSync(motifCoreSrc,path.join(stage,'src','motif-core'),{recursive:true});
  const assertNoSymlinksUnder=dir=>{
    const stack=[dir];
    while(stack.length){
      const cur=stack.pop();
      for(const entry of fs.readdirSync(cur,{withFileTypes:true})){
        const full=path.join(cur,entry.name);
        if(entry.isSymbolicLink()||fs.lstatSync(full).isSymbolicLink())throw Error('Symlink inside staged source is not allowed: '+full);
        if(entry.isDirectory())stack.push(full);
      }
    }
  };
  for(const directory of ['renderer','assets']){
    const srcDir=path.join(root,directory);
    if(!fs.existsSync(srcDir))continue;
    if(fs.lstatSync(srcDir).isSymbolicLink())throw Error('Source '+directory+' must be a real directory');
    assertNoSymlinksUnder(srcDir);
    fs.cpSync(srcDir,path.join(config.directories.app,directory),{recursive:true});
  }
  // 트랙 2: 첫 화면 번들은 준비 폴더(stage/renderer/dist)에만 만든다. 원천 desktop/renderer는 건드리지 않고,
  // 복사돼 온 옛 dist는 먼저 지운다. esbuild가 없거나 묶기에 실패하면 번들 없이 싣고 앱은 원천 파일을 서빙한다
  if(id==='platform'&&fs.existsSync(path.join(stage,'renderer'))){
    const stagedRenderer=path.join(stage,'renderer');
    const stLst=fs.lstatSync(stagedRenderer);
    if(stLst.isSymbolicLink()||!stLst.isDirectory())throw Error('Staged renderer must be a real directory');
    const realStage=fs.realpathSync(stage),realRenderer=fs.realpathSync(stagedRenderer);
    if(!inside(realStage,realRenderer))throw Error('Staged renderer escapes staging directory');
    const stagedDist=path.join(stagedRenderer,'dist');
    let distLstat=null;
    try{distLstat=fs.lstatSync(stagedDist);}catch{}
    if(distLstat){
      if(distLstat.isSymbolicLink())fs.unlinkSync(stagedDist);
      else fs.rmSync(stagedDist,{recursive:true,force:true});
    }
    const bundle=renderBundle({rendererDir:stagedRenderer});
    if(!bundle.ok)process.stderr.write('Renderer bundle skipped ('+bundle.reason+(bundle.message?': '+bundle.message:'')+'); the package serves the individual renderer files.\n');
  }
  if(id==='platform'&&options.mode==='development')for(const release of releases){if(!release.installer)continue;const child=identity(release.id,'development'),output=configFor(release.id,{...options,desktopRoot:root}).directories.output;
    const installer=path.join(output,child.productName+'-'+release.version+'-'+(options.platform==='win32'?'win':'mac')+'-'+options.arch+(options.platform==='win32'?'.exe':'.dmg'));
    config.extraResources.push({from:installer,to:'clients/'+release.installer.relativePath});
  }
  // 가게 숏폼 제작(GF1 · GF2): FFmpeg · ffprobe는 extraResources로 넘기지 않는다. 준비 폴더(build/shortform-ffmpeg 또는 --shortform-ffmpeg-dir)의 pin.json과 실제 해시를 여기서 엄격히 검증하고,
  // runtime.json에 봉인한 뒤 guardShortformFfmpeg의 afterPack이 직접 복사 · 대조한다(Windows 자동 재서명 · 원본 바꿔치기 차단)
  let shortformFfmpeg=null;
  // GE5 · CE4: 1단계 숏폼 내보내기는 win32-x64만 싣는다(build-platform-release.cjs isShortformTarget · shortform-ffmpeg-runtime.cjs isShortformFfmpegTarget와 같은 판별).
  // macOS 미서명 ffmpeg를 signIgnore로 빼지 않고, 다른 대상에 숏폼 옵션을 주면 멈춘다
  const isShortformTarget=id==='platform'&&platform==='win32'&&arch==='x64';
  if(id==='platform'&&!isShortformTarget&&(options.shortformFfmpegDir||options.shortformFfmpegPins||options.shortformFfmpegExpectedPins!==undefined))throw Error('Shortform FFmpeg bundling supports win32-x64 only in phase 1');
  if(isShortformTarget){
    // GA3 · R3 GA2: 파일 핀(--shortform-ffmpeg-pins)과 직접 전달 핀(shortformFfmpegExpectedPins)은 독립적으로 읽고 검증해 둘 다 적용한다.
    // shortformFfmpegExpectedPins: null을 함께 넘겨도 명시된 핀 파일 검사를 건너뛰지 못한다.
    const filePins=readShortformExpectedPins(options.shortformFfmpegPins);
    const directPins=options.shortformFfmpegExpectedPins!==undefined?options.shortformFfmpegExpectedPins:null;
    const mergedExternal=[...sfPinList(filePins),...sfPinList(directPins)];
    const externalPins=mergedExternal.length?mergedExternal:null;
    // GA2 · A2 · CA3: 릴리스 판은 준비 폴더가 없으면 여기서 바로 멈추고(required), 서명된 src/shortform-ffmpeg-pins.cjs의 공식 핀 대조를 늘 강제한다.
    // 외부 핀(--shortform-ffmpeg-pins · shortformFfmpegExpectedPins)은 공식 핀을 대신하지 못하고 함께 맞아야 한다
    if(options.mode==='release')shortformFfmpeg=resolveShortformFfmpegBundle({root,platform,arch,dir:options.shortformFfmpegDir||null,required:true,signedPins:defaultShortformExpectedPins(platform,arch),expectedPins:externalPins});
    else shortformFfmpeg=resolveShortformFfmpegBundle({root,platform,arch,dir:options.shortformFfmpegDir||null,required:false,expectedPins:externalPins});
  }
  if(shortformFfmpeg)SHORTFORM_FFMPEG_SOURCES.set(config,shortformFfmpeg);
  // GE2: motif-node는 extraResources로 넘기지 않는다(Windows .exe 자동 재서명 노출 차단). guardMotifNode의 afterPack이 직접 복사 · 대조한다
  if(motifNode)MOTIF_NODE_SOURCES.set(config,motifNode.dir);
  if(id==='platform')PC_AUDIT_NATIVE_PINS.set(config,pcAuditNative.sha256);
  const version=require('../package.json').version;
  fs.writeFileSync(path.join(config.directories.app,'package.json'),JSON.stringify({name:'synk-'+id+(options.mode==='development'?'-preview':''),version,description:identity(id,options.mode).name+' desktop client',author:'SYNK',main:'src/main.cjs'},null,2));
  fs.writeFileSync(path.join(config.directories.app,'runtime.json'),JSON.stringify({clientId:id,mode:options.mode,entry,...(options.messengerCloudPreview?{messengerCloudPreview:true}:{}),...(options.worldCloudPreview?{worldCloudPreview:true}:{}),releases,auth,...(motifNode?{motifNodeSha256:motifNode.binarySha256}:{}),...(shortformFfmpeg?{shortformFfmpeg:{ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenses:[...shortformFfmpeg.licenses],...(Object.keys(shortformFfmpeg.libs).length?{libs:{...shortformFfmpeg.libs}}:{})}}:{})},null,2));
  fs.writeFileSync(path.join(config.directories.app,'synk-install.json'),JSON.stringify({clientId:id,mode:options.mode,appId:c.appId,version,arch:options.arch,platform:options.platform,sourceHash:sourceHash(root)},null,2));
  return config;
}
function parseOptions(args) {
  const allowed=['mode','platform','arch','client','release-config','auth-config','dir','messenger-cloud-preview','world-cloud-preview','motif-node-dir','allow-missing-motif-node','motif-node-archive','shortform-ffmpeg-dir','shortform-ffmpeg-pins'];const options={mode:'development',platform:process.platform,arch:process.arch};
  for(const arg of args){const m=/^--([a-z-]+)=(.+)$/.exec(arg);if(!m||!allowed.includes(m[1]))throw Error('Unknown argument');options[m[1]==='release-config'?'releaseConfig':m[1]==='auth-config'?'authConfig':m[1]==='messenger-cloud-preview'?'messengerCloudPreview':m[1]==='world-cloud-preview'?'worldCloudPreview':m[1]==='motif-node-dir'?'motifNodeDir':m[1]==='allow-missing-motif-node'?'allowMissingMotifNode':m[1]==='motif-node-archive'?'motifNodeArchive':m[1]==='shortform-ffmpeg-dir'?'shortformFfmpegDir':m[1]==='shortform-ffmpeg-pins'?'shortformFfmpegPins':m[1]]=m[2];}
  if(options.allowMissingMotifNode!==undefined&&options.allowMissingMotifNode!=='true')throw Error('Use --allow-missing-motif-node=true only when a release must ship without the bundled runtime.');
  if(!['development','release'].includes(options.mode)||!['win32','darwin'].includes(options.platform)||!['x64','arm64'].includes(options.arch))throw Error('Unsupported build target');
  if(options.messengerCloudPreview!==undefined){if(options.messengerCloudPreview!=='true'||options.mode!=='development'||options.client!=='messenger')throw Error('Use --client=messenger --mode=development --messenger-cloud-preview=true.');options.messengerCloudPreview=true;}
  if(options.worldCloudPreview!==undefined){if(options.worldCloudPreview!=='true'||options.mode!=='development'||options.client!=='world'||options.messengerCloudPreview!==undefined)throw Error('Use --client=world --mode=development --world-cloud-preview=true.');options.worldCloudPreview=true;}
  return options;
}
// 동봉 공식 Node(GC2 · CC1 · GE2): afterPack이 검증된 준비 폴더에서 resources/motif-node/로 직접 복사하고(extraResources 미사용),
// 서명 전후(afterPack · afterSign)와 빌드 직후에 node(.exe)가 runtime.json의 motifNodeSha256과 같은지 대조한다.
// macOS는 signIgnore로 재서명을 빼고 0o755를 보장한다. 바뀌면 이 대조가 빌드를 멈춘다
function guardMotifNode(config,options){
  const runtime=JSON.parse(fs.readFileSync(path.join(config.directories.app,'runtime.json'),'utf8'));
  if(!runtime.motifNodeSha256){
    // GH1: 플랫폼 릴리스 판은 --allow-missing-motif-node=true 없이 동봉 Node 핀을 빠뜨린 채 포장하지 않는다(fail-closed)
    if(options.mode==='release'&&runtime.clientId==='platform'&&options.allowMissingMotifNode!=='true')throw Error('Release builds must bundle the verified motif Node runtime (runtime.json has no motifNodeSha256).');
    return null;
  }
  const sourceDir=MOTIF_NODE_SOURCES.get(config)||null;
  if(!sourceDir)throw Error('Verified motif-node runtime directory is missing for this package configuration');
  const guard=createDeliveredMotifNodeGuard({platform:options.platform,binarySha256:runtime.motifNodeSha256,sourceDir,previousAfterPack:config.afterPack||null,previousAfterSign:config.afterSign||null});
  config.afterPack=guard.afterPack;config.afterSign=guard.afterSign;
  return guard;
}
// CA2 · A1: 플랫폼 산출물의 pc-audit-win-x64.node 언팩 · 해시 일치 및 .sha256 app.asar 봉인을 afterPack · afterSign · verifyBuilt에서 검증한다.
function guardPcAuditNative(config,options={},{verify=verifyDeliveredPcAuditNative,expectedSha256,asar=null}={}){
  const {platform,arch}=sfTarget(options);
  const hasPin=expectedSha256!==undefined||PC_AUDIT_NATIVE_PINS.has(config);
  const pin=expectedSha256!==undefined?expectedSha256:PC_AUDIT_NATIVE_PINS.get(config);
  if(!hasPin&&isPcAuditNativeTarget({clientId:'platform',platform,arch}))throw Error('Verified pc-audit native SHA-256 pin is missing for this package configuration');
  const resolvedPin=hasPin?pin:null;
  const outputs=new Map();
  const previousAfterPack=config.afterPack||null,previousAfterSign=config.afterSign||null;
  const check=context=>{
    const resourcesDir=motifNodeResourcesDir(context.appOutDir,platform,context.packager?.appInfo?.productFilename||config.executableName);
    outputs.set(context.appOutDir,resourcesDir);
    return verify({resourcesDir,platform,arch,expectedSha256:resolvedPin,...(asar?{asar}:{})});
  };
  config.afterPack=async context=>{if(previousAfterPack)await previousAfterPack(context);check(context);};
  config.afterSign=async context=>{if(previousAfterSign)await previousAfterSign(context);check(context);};
  return {
    verifyBuilt(){
      if(outputs.size===0)throw Error('Packaged pc-audit native module was never verified');
      return [...outputs.values()].map(resourcesDir=>verify({resourcesDir,platform,arch,expectedSha256:resolvedPin,...(asar?{asar}:{})}));
    },
  };
}
// ── 숏폼 FFmpeg 동봉(GF1 · GF2 · CF1 · CF2 · F1 · GE1~GE6 · CE1~CE4) ──
const SHA64=/^[a-f0-9]{64}$/;
const SF_LICENSE_KINDS=new Set(['LGPL','GPL','OpenH264']);
const sfBinNames=platform=>platform==='win32'?['ffmpeg.exe','ffprobe.exe']:['ffmpeg','ffprobe'];
// GE6 · CE3: LICENSE · COPYING · NOTICE 원문(예 COPYING.LGPLv2.1)을 모두 싣는다
const sfLicenseName=name=>/^(?:LICENSE|COPYING|NOTICE)[A-Za-z0-9._-]*$/i.test(name);
// GE4: 공유 빌드 DLL · dylib 이름은 경로 구분자 · 상위 경로 없는 평범한 파일명만
const sfLibName=(name,platform)=>typeof name==='string'&&name.length<=128&&/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)&&!name.includes('..')&&(platform==='win32'?/\.dll$/i:/\.dylib$/i).test(name)&&!sfLicenseName(name);
const sfPlainObject=v=>v&&typeof v==='object'&&!Array.isArray(v);
function sfRegularFile(file,what){
  let st;try{st=fs.lstatSync(file);}catch{throw Error('Shortform FFmpeg '+what+' is missing');}
  if(st.isSymbolicLink()||!st.isFile())throw Error('Shortform FFmpeg '+what+' must be a regular file (not a link)');
  return st;
}
// CA3: prepare()와 guardShortformFfmpeg()가 같은 platform · arch 유도식을 공유한다
const sfTarget=(options={})=>({platform:options.platform||'win32',arch:options.arch||'x64'});
// GE1 · CE1 · GA3: pin.json 자기 증명 밖의 외부 고정 해시(--shortform-ffmpeg-pins=<file>). 빈 배열 · [null] · null 파일도 즉시 거절한다
function readShortformExpectedPins(file){
  if(!file)return null;
  let pins;try{pins=JSON.parse(fs.readFileSync(path.resolve(file),'utf8'));}catch{throw Error('Shortform FFmpeg expected pins file is not readable JSON');}
  if(!sfPlainObject(pins)&&!(Array.isArray(pins)&&pins.length>0&&pins.every(sfPlainObject)))throw Error('Shortform FFmpeg expected pins need lowercase SHA-256 values for ffmpeg and ffprobe');
  return pins;
}
// 릴리스 판의 공식 핀: 서명된 src/shortform-ffmpeg-pins.cjs의 공식 빌드 ffmpeg · ffprobe · libs · 라이선스 종류 · 라이선스 원문 해시 전부(GA3 · CA2)
function defaultShortformExpectedPins(platform,arch){
  const pin=require('../src/shortform-ffmpeg-pins.cjs').SHORTFORM_FFMPEG_ARCHIVE_PINS[platform+'-'+arch];
  if(!pin||!SHA64.test(pin.ffmpegSha256||'')||!SHA64.test(pin.ffprobeSha256||'')||typeof pin.licenseFile!=='string'||!SHA64.test(pin.licenseSha256||'')||!Array.isArray(pin.licenses)||!pin.licenses.length||(pin.libs!==undefined&&!sfPlainObject(pin.libs)))throw Error('No signed shortform FFmpeg pin for this release target');
  return {ffmpeg:pin.ffmpegSha256,ffprobe:pin.ffprobeSha256,libs:{...(pin.libs||{})},licenses:[...pin.licenses],licenseFiles:{[pin.licenseFile]:pin.licenseSha256}};
}
const sfSameMap=(want,have)=>{const a=Object.keys(want).sort(),b=Object.keys(have).sort();return a.length===b.length&&a.every((k,i)=>k===b[i]&&want[k]===have[k]);};
function sfCheckExpectedPins(expectedPins,pin,libs,licenseFiles){
  if(expectedPins==null)return;
  if(!sfPlainObject(expectedPins)||!SHA64.test(String(expectedPins.ffmpeg||''))||!SHA64.test(String(expectedPins.ffprobe||'')))throw Error('Shortform FFmpeg expected pins need lowercase SHA-256 values for ffmpeg and ffprobe');
  if(expectedPins.ffmpeg!==pin.ffmpeg||expectedPins.ffprobe!==pin.ffprobe)throw Error('Shortform FFmpeg pin.json does not match the expected external pins');
  if(expectedPins.libs!==undefined){
    if(!sfPlainObject(expectedPins.libs))throw Error('Shortform FFmpeg expected pins libs must be an object');
    if(!sfSameMap(expectedPins.libs,libs))throw Error('Shortform FFmpeg pin.json libs do not match the expected external pins');
  }
  if(expectedPins.licenseFiles!==undefined){
    if(!sfPlainObject(expectedPins.licenseFiles))throw Error('Shortform FFmpeg expected pins licenseFiles must be an object');
    if(!sfSameMap(expectedPins.licenseFiles,licenseFiles))throw Error('Shortform FFmpeg license files do not match the expected external pins');
  }
  // GA3 · CA2: 라이선스 종류(LGPL · OpenH264 등)도 집합으로 같아야 한다(OpenH264 고지 누락 차단)
  if(expectedPins.licenses!==undefined){
    if(!Array.isArray(expectedPins.licenses)||!expectedPins.licenses.every(l=>typeof l==='string'))throw Error('Shortform FFmpeg expected pins licenses must be a list');
    const want=[...new Set(expectedPins.licenses)].sort(),have=[...new Set(pin.licenses)].sort();
    if(want.length!==expectedPins.licenses.length||JSON.stringify(want)!==JSON.stringify(have))throw Error('Shortform FFmpeg pin.json licenses do not match the expected external pins');
  }
}
// 준비 폴더가 없으면 null(prepare() 단독 시험 호환), required면 예외. 있으면 pin.json · 대상 · 실제 SHA-256 · 라이선스 원문이 하나라도 어긋날 때 예외다.
// signedPins(릴리스의 서명된 공식 핀)와 expectedPins(객체 하나 또는 배열)는 모두 맞아야 한다. 하나가 다른 하나를 대신하지 못한다
// GA3: 명시적으로 준 외부 핀이 [] · [null] · 비객체면 공식 핀과 합치기 전에 바로 거절한다(빈 배열로 외부 핀 검사가 사라지는 문제 차단)
function sfPinList(value){
  if(value===null||value===undefined)return [];
  if(Array.isArray(value)){
    if(!value.length||value.some(v=>!sfPlainObject(v)))throw Error('Shortform FFmpeg expected pins need lowercase SHA-256 values for ffmpeg and ffprobe');
    return value;
  }
  return [value];
}
function resolveShortformFfmpegBundle({root=DESKTOP_ROOT,platform,arch,dir=null,expectedPins=null,signedPins=null,required=false}={}){
  const base=path.resolve(dir||path.join(root,'build','shortform-ffmpeg'));
  let dst;try{dst=fs.lstatSync(base);}catch(error){if(error.code==='ENOENT'){if(dir)throw Error('Shortform FFmpeg directory does not exist: '+base);if(required)throw Error('Release builds must bundle the verified shortform FFmpeg (stage build/shortform-ffmpeg or pass --shortform-ffmpeg-dir).');return null;}throw error;}
  if(dst.isSymbolicLink()||!dst.isDirectory())throw Error('Shortform FFmpeg directory must be a real directory');
  sfRegularFile(path.join(base,'pin.json'),'pin.json');
  let pin;try{pin=JSON.parse(fs.readFileSync(path.join(base,'pin.json'),'utf8'));}catch{throw Error('Shortform FFmpeg pin.json is not valid JSON');}
  if(!sfPlainObject(pin))throw Error('Shortform FFmpeg pin.json must be an object');
  if(typeof pin.ffmpeg!=='string'||!SHA64.test(pin.ffmpeg)||typeof pin.ffprobe!=='string'||!SHA64.test(pin.ffprobe))throw Error('Shortform FFmpeg pin.json needs lowercase SHA-256 values for ffmpeg and ffprobe');
  if(!Array.isArray(pin.licenses)||!pin.licenses.length||!pin.licenses.every(l=>SF_LICENSE_KINDS.has(l))||new Set(pin.licenses).size!==pin.licenses.length)throw Error('Shortform FFmpeg pin.json licenses must be a non-empty LGPL/GPL/OpenH264 list');
  // GE3 · CE2: 대상 플랫폼과 아키텍처는 빠뜨릴 수 없다
  if(typeof pin.platform!=='string'||pin.platform!==platform)throw Error('Shortform FFmpeg pin.json platform does not match the build target');
  if(typeof pin.arch!=='string'||pin.arch!==arch)throw Error('Shortform FFmpeg pin.json arch does not match the build target');
  const [ffmpegName,ffprobeName]=sfBinNames(platform);
  for(const [name,want]of [[ffmpegName,pin.ffmpeg],[ffprobeName,pin.ffprobe]]){
    sfRegularFile(path.join(base,name),name);
    if(hashFile(path.join(base,name))!==want)throw Error('Shortform FFmpeg '+name+' does not match pin.json');
  }
  // GE4: 공유 빌드 DLL · dylib
  const libs={};
  if(pin.libs!==undefined){
    if(!sfPlainObject(pin.libs))throw Error('Shortform FFmpeg pin.json libs must be an object of file name to SHA-256');
    for(const [name,want]of Object.entries(pin.libs).sort(([a],[b])=>a<b?-1:a>b?1:0)){
      if(!sfLibName(name,platform)||name===ffmpegName||name===ffprobeName)throw Error('Shortform FFmpeg pin.json libs has an unsafe file name: '+name);
      if(typeof want!=='string'||!SHA64.test(want))throw Error('Shortform FFmpeg pin.json libs needs lowercase SHA-256 for '+name);
      sfRegularFile(path.join(base,name),name);
      if(hashFile(path.join(base,name))!==want)throw Error('Shortform FFmpeg '+name+' does not match pin.json');
      libs[name]=want;
    }
  }
  const licenseFiles={};
  for(const name of fs.readdirSync(base).filter(sfLicenseName).sort()){sfRegularFile(path.join(base,name),name);licenseFiles[name]=hashFile(path.join(base,name));}
  // GE6 · CE3: 라이선스 원문이 하나도 없으면 싣지 않는다. pin.licenseFiles가 있으면 이름과 해시까지 맞아야 한다
  if(!Object.keys(licenseFiles).length)throw Error('Shortform FFmpeg needs at least one license text file (LICENSE*, COPYING*, NOTICE*)');
  if(pin.licenseFiles!==undefined){
    if(!sfPlainObject(pin.licenseFiles))throw Error('Shortform FFmpeg pin.json licenseFiles must be an object');
    const a=Object.keys(pin.licenseFiles).sort(),b=Object.keys(licenseFiles);
    if(a.length!==b.length||a.some((k,i)=>k!==b[i]||pin.licenseFiles[k]!==licenseFiles[k]))throw Error('Shortform FFmpeg license files do not match pin.json licenseFiles');
  }
  const references=[...sfPinList(signedPins),...sfPinList(expectedPins)];
  if(required&&!references.length)throw Error('Release builds must verify the shortform FFmpeg against the signed pin');
  for(const reference of references)sfCheckExpectedPins(reference,pin,libs,licenseFiles);
  return {dir:base,platform,arch,ffmpegSha256:pin.ffmpeg,ffprobeSha256:pin.ffprobe,licenses:[...pin.licenses],licenseFiles,libs,expectedPins:references.length?references:null};
}
function sfNoLinkedComponents(appOutDir,target){
  const rootDir=path.resolve(appOutDir),rel=path.relative(rootDir,path.resolve(target));
  if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('Shortform FFmpeg target escaped the build output');
  let cur=rootDir;
  for(const part of ['',...rel.split(path.sep).filter(Boolean)]){
    cur=part?path.join(cur,part):cur;
    let st;try{st=fs.lstatSync(cur);}catch(error){if(error.code==='ENOENT')return;throw error;}
    if(st.isSymbolicLink())throw Error('Shortform FFmpeg delivery path contains a link: '+cur);
  }
}
function verifyDeliveredShortformFfmpeg({resourcesDir,platform,ffmpegSha256,ffprobeSha256,licenseFiles=null,libs=null}){
  const target=path.join(resourcesDir,'shortform-ffmpeg');
  let st;try{st=fs.lstatSync(target);}catch{throw Error('Delivered shortform FFmpeg directory is missing');}
  if(st.isSymbolicLink()||!st.isDirectory())throw Error('Delivered shortform FFmpeg directory must be a real directory');
  const [ffmpegName,ffprobeName]=sfBinNames(platform);
  // 기대 목록(ffmpeg · ffprobe · libs · licenseFiles) 밖의 항목이 하나라도 실리면 멈춘다(licenseFiles를 모르면 라이선스 원문 이름만 더 허용)
  const expected=new Set([ffmpegName,ffprobeName,...Object.keys(libs||{}),...Object.keys(licenseFiles||{})]);
  const names=fs.readdirSync(target);
  for(const name of names)if(!expected.has(name)&&!(!licenseFiles&&sfLicenseName(name)))throw Error('Delivered shortform FFmpeg directory contains an unexpected file: '+name);
  // GA11: licenseFiles를 모르는 호출도 라이선스 원문이 최소 1개 있어야 하고, 모두 링크 · 폴더가 아닌 일반 파일이어야 한다
  if(!licenseFiles){
    const licenses=names.filter(sfLicenseName);
    if(!licenses.length)throw Error('Delivered shortform FFmpeg license text is missing');
    for(const name of licenses)sfRegularFile(path.join(target,name),'delivered '+name);
  }
  for(const [name,want]of [[ffmpegName,ffmpegSha256],[ffprobeName,ffprobeSha256],...Object.entries(libs||{})]){
    sfRegularFile(path.join(target,name),'delivered '+name);
    if(hashFile(path.join(target,name))!==want)throw Error('Delivered shortform '+name+' does not match runtime.json');
  }
  if(licenseFiles)for(const [name,want]of Object.entries(licenseFiles)){sfRegularFile(path.join(target,name),'delivered '+name);if(hashFile(path.join(target,name))!==want)throw Error('Delivered shortform FFmpeg '+name+' changed');}
  return {resourcesDir,ffmpegSha256,ffprobeSha256};
}
function deliverShortformFfmpeg({appOutDir,platform,productFilename=null,source}){
  // 준비 뒤 원본이 링크로 바뀌거나 해시가 달라졌으면 복사하지 않는다
  const again=resolveShortformFfmpegBundle({platform,arch:source.arch,dir:source.dir,expectedPins:source.expectedPins});
  if(!again||again.ffmpegSha256!==source.ffmpegSha256||again.ffprobeSha256!==source.ffprobeSha256||JSON.stringify(again.licenseFiles)!==JSON.stringify(source.licenseFiles)||JSON.stringify(again.libs)!==JSON.stringify(source.libs))throw Error('Shortform FFmpeg source changed after staging');
  const resourcesDir=require('./motif-node-runtime.cjs').motifNodeResourcesDir(appOutDir,platform,productFilename);
  const target=path.join(resourcesDir,'shortform-ffmpeg');
  sfNoLinkedComponents(appOutDir,target);
  if(fs.existsSync(target)){const st=fs.lstatSync(target);if(st.isSymbolicLink()||!st.isDirectory())throw Error('Delivered shortform FFmpeg directory must be a real directory');fs.rmSync(target,{recursive:true,force:true});}
  fs.mkdirSync(target,{recursive:true});
  const [ffmpegName,ffprobeName]=sfBinNames(platform);
  const wants={[ffmpegName]:source.ffmpegSha256,[ffprobeName]:source.ffprobeSha256,...source.libs,...source.licenseFiles};
  for(const [name,want]of Object.entries(wants)){
    const bytes=fs.readFileSync(path.join(source.dir,name));
    if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==want)throw Error('Shortform FFmpeg '+name+' changed while copying');
    const file=path.join(target,name),binary=!sfLicenseName(name);
    fs.writeFileSync(file,bytes,{mode:binary?0o755:0o644});
    if(binary&&platform!=='win32')fs.chmodSync(file,0o755);
  }
  return resourcesDir;
}
// afterPack이 검증된 준비 폴더에서 resources/shortform-ffmpeg/로 직접 복사하고, 서명 전후(afterPack · afterSign)와 빌드 직후 runtime.json의 핀과 대조한다
function guardShortformFfmpeg(config,options){
  const runtime=JSON.parse(fs.readFileSync(path.join(config.directories.app,'runtime.json'),'utf8'));
  const pin=runtime.shortformFfmpeg;
  if(!pin){
    // GE2 · CA4 · CA3: win32-x64 플랫폼 릴리스 판은 숏폼 FFmpeg를 빠뜨린 채 포장하지 않는다(우회 옵션 없음, fail-closed). prepare()와 같은 sfTarget()으로 대상을 판별한다
    const target=sfTarget(options);
    if(options.mode==='release'&&runtime.clientId==='platform'&&target.platform==='win32'&&target.arch==='x64')throw Error('Release builds must bundle the verified shortform FFmpeg (runtime.json has no shortformFfmpeg).');
    return null;
  }
  if(typeof pin!=='object'||!SHA64.test(pin.ffmpegSha256||'')||!SHA64.test(pin.ffprobeSha256||'')||!Array.isArray(pin.licenses)||!pin.licenses.length)throw Error('runtime.json shortformFfmpeg pin is invalid');
  const source=SHORTFORM_FFMPEG_SOURCES.get(config)||null;
  if(!source)throw Error('Verified shortform FFmpeg directory is missing for this package configuration');
  if(source.ffmpegSha256!==pin.ffmpegSha256||source.ffprobeSha256!==pin.ffprobeSha256||JSON.stringify(source.libs)!==JSON.stringify(pin.libs||{}))throw Error('runtime.json shortformFfmpeg does not match the verified staging directory');
  const platform=options.platform,outputs=new Map();
  const resourcesOf=context=>require('./motif-node-runtime.cjs').motifNodeResourcesDir(context.appOutDir,platform,context.packager?.appInfo?.productFilename);
  const verify=resourcesDir=>verifyDeliveredShortformFfmpeg({resourcesDir,platform,ffmpegSha256:pin.ffmpegSha256,ffprobeSha256:pin.ffprobeSha256,licenseFiles:source.licenseFiles,libs:source.libs});
  const check=context=>{const resourcesDir=resourcesOf(context);outputs.set(context.appOutDir,resourcesDir);return verify(resourcesDir);};
  const previousAfterPack=config.afterPack||null,previousAfterSign=config.afterSign||null;
  const guard={
    async afterPack(context){
      if(previousAfterPack)await previousAfterPack(context);
      deliverShortformFfmpeg({appOutDir:context.appOutDir,platform,productFilename:context.packager?.appInfo?.productFilename,source});
      check(context);
    },
    async afterSign(context){if(previousAfterSign)await previousAfterSign(context);check(context);},
    verifyBuilt(){
      if(outputs.size===0)throw Error('Delivered shortform FFmpeg was never checked');
      return [...outputs.values()].map(verify);
    },
  };
  config.afterPack=guard.afterPack;config.afterSign=guard.afterSign;
  return guard;
}
// GJ1: 플랫폼 산출물은 motifNode 동봉 유무와 무관하게 서명 뒤(afterSign)와 빌드 직후(verifyBuilt)에 4개 퓨즈와 내장 ASAR 무결성을 대조한다.
function guardPlatformIntegrity(config,options,{verify=require('./motif-node-runtime.cjs').verifyPlatformAsarIntegrityAndFuses}={}){
  const outputs=new Map();
  const previousAfterSign=config.afterSign||null;
  const check=context=>{
    const productFilename=context.packager?.appInfo?.productFilename||config.executableName||'SYNKPlatformPreview';
    outputs.set(context.appOutDir,productFilename);
    return verify({appPath:context.appOutDir,platform:options.platform,productFilename});
  };
  config.afterSign=async context=>{if(previousAfterSign)await previousAfterSign(context);check(context);};
  return {
    verifyBuilt(){
      if(outputs.size===0)throw Error('Packaged platform ASAR integrity and fuses were never verified');
      return [...outputs.entries()].map(([appPath,productFilename])=>verify({appPath,platform:options.platform,productFilename}));
    },
  };
}
async function main(args=process.argv.slice(2)) {
  const options=parseOptions(args);
  if(options.platform==='darwin'&&process.platform!=='darwin'&&options.dir!=='true')throw Error('Create Mac DMG/ZIP installers on macOS; this host can only prepare an unsigned .app directory.');
  const ids=options.client?[options.client]:['world','messenger','platform'];
  const electronVersion=require('../package.json').devDependencies.electron;
  const {build,Platform,Arch}=require('electron-builder');
  for(const id of ids){const config=prepare(id,options);const target=options.platform==='win32'?Platform.WINDOWS:Platform.MAC;
    const guard=guardMotifNode(config,options);
    const pcAuditGuard=id==='platform'?guardPcAuditNative(config,options):null;
    const ffmpegGuard=guardShortformFfmpeg(config,options);
    const integrityGuard=id==='platform'?guardPlatformIntegrity(config,options):null;
    const artifacts=await build({targets:target.createTarget(options.dir==='true'?'dir':null,options.arch==='arm64'?Arch.arm64:Arch.x64),config:{...config,electronVersion},publish:'never'});
    if(guard)guard.verifyBuilt();
    if(pcAuditGuard)pcAuditGuard.verifyBuilt();
    if(ffmpegGuard)ffmpegGuard.verifyBuilt();
    if(integrityGuard)integrityGuard.verifyBuilt();
    process.stdout.write(JSON.stringify({client:id,mode:options.mode,platform:options.platform,arch:options.arch,artifacts})+'\n');
  }
}
if(require.main===module)main().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
module.exports={configFor,prepare,previewEntry,parseOptions,verifyMemberActivity,guardMotifNode,guardPcAuditNative,guardShortformFfmpeg,resolveShortformFfmpegBundle,verifyDeliveredShortformFfmpeg,guardPlatformIntegrity,PLATFORM_FUSES,MOTIF_ASAR_UNPACK,PC_AUDIT_NATIVE_MODULE,PC_AUDIT_NATIVE_SHA,verifyPcAuditNative,pruneNonTargetPcAuditNative};
