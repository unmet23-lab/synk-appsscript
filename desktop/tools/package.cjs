'use strict';
const fs=require('node:fs'),path=require('node:path');
const {CLIENTS,INSTALLABLE_CLIENTS,DEV_URLS,PLATFORM_ENTRY,MESSENGER_CLOUD_PREVIEW_ENTRY,WORLD_CLOUD_PREVIEW_ENTRY,identity}=require('../src/catalog.cjs');
const {safeEntry,inside}=require('../src/security.cjs');
const {configuration}=require('../src/auth-config.cjs');
const root=path.resolve(__dirname,'..'),DESKTOP_ROOT=root;
const {MOTIF_NODE_MAC_SIGN_IGNORE,MOTIF_ASAR_UNPACK,createDeliveredMotifNodeGuard}=require('./motif-node-runtime.cjs');
// GE2: prepare()가 검증한 motif-node 준비 폴더(electron-builder 설정에는 모르는 키를 넣을 수 없어 따로 기억한다)
const MOTIF_NODE_SOURCES=new WeakMap();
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
    ...(id==='platform'?{electronFuses:{...PLATFORM_FUSES},asarUnpack:[...MOTIF_ASAR_UNPACK,'src/solio-design-mcp-server.cjs']}:{}),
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
  const config=configFor(id,{...options,desktopRoot:root}),c=identity(id,options.mode);let entry=previewEntry(id,options),releases=[],auth=null;
  if(id==='platform'&&['index.html','launcher.mjs','launcher.css'].some(file=>!fs.existsSync(path.join(root,'renderer',file))))throw Error('The native platform renderer must be built before packaging.');
  if(id==='platform')verifyRenderer(root);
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
  // GE2: motif-node는 extraResources로 넘기지 않는다(Windows .exe 자동 재서명 노출 차단). guardMotifNode의 afterPack이 직접 복사 · 대조한다
  if(motifNode)MOTIF_NODE_SOURCES.set(config,motifNode.dir);
  const version=require('../package.json').version;
  fs.writeFileSync(path.join(config.directories.app,'package.json'),JSON.stringify({name:'synk-'+id+(options.mode==='development'?'-preview':''),version,description:identity(id,options.mode).name+' desktop client',author:'SYNK',main:'src/main.cjs'},null,2));
  fs.writeFileSync(path.join(config.directories.app,'runtime.json'),JSON.stringify({clientId:id,mode:options.mode,entry,...(options.messengerCloudPreview?{messengerCloudPreview:true}:{}),...(options.worldCloudPreview?{worldCloudPreview:true}:{}),releases,auth,...(motifNode?{motifNodeSha256:motifNode.binarySha256}:{})},null,2));
  fs.writeFileSync(path.join(config.directories.app,'synk-install.json'),JSON.stringify({clientId:id,mode:options.mode,appId:c.appId,version,arch:options.arch,platform:options.platform,sourceHash:sourceHash(root)},null,2));
  return config;
}
function parseOptions(args) {
  const allowed=['mode','platform','arch','client','release-config','auth-config','dir','messenger-cloud-preview','world-cloud-preview','motif-node-dir','allow-missing-motif-node','motif-node-archive'];const options={mode:'development',platform:process.platform,arch:process.arch};
  for(const arg of args){const m=/^--([a-z-]+)=(.+)$/.exec(arg);if(!m||!allowed.includes(m[1]))throw Error('Unknown argument');options[m[1]==='release-config'?'releaseConfig':m[1]==='auth-config'?'authConfig':m[1]==='messenger-cloud-preview'?'messengerCloudPreview':m[1]==='world-cloud-preview'?'worldCloudPreview':m[1]==='motif-node-dir'?'motifNodeDir':m[1]==='allow-missing-motif-node'?'allowMissingMotifNode':m[1]==='motif-node-archive'?'motifNodeArchive':m[1]]=m[2];}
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
    const integrityGuard=id==='platform'?guardPlatformIntegrity(config,options):null;
    const artifacts=await build({targets:target.createTarget(options.dir==='true'?'dir':null,options.arch==='arm64'?Arch.arm64:Arch.x64),config:{...config,electronVersion},publish:'never'});
    if(guard)guard.verifyBuilt();
    if(integrityGuard)integrityGuard.verifyBuilt();
    process.stdout.write(JSON.stringify({client:id,mode:options.mode,platform:options.platform,arch:options.arch,artifacts})+'\n');
  }
}
if(require.main===module)main().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
module.exports={configFor,prepare,previewEntry,parseOptions,verifyMemberActivity,guardMotifNode,guardPlatformIntegrity,PLATFORM_FUSES,MOTIF_ASAR_UNPACK};
