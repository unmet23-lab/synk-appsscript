'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
// @electron/asar 3.4.1은 out.end() 직후 쓰기 스트림을 돌려준다. 마지막 파일까지 디스크에 쓴 뒤 읽는다.
const {finished}=require('node:stream/promises');
async function createTestAsar(asar,src,dest){
  const output=await asar.createPackage(src,dest);
  await finished(output);
}
const {freeze,inventory}=require('../tools/freeze-platform-release.cjs');
const {validateSnapshot,verifySignalPackage,sha,command}=require('../tools/build-platform-release.cjs');
// 숏폼 준비는 조상 링크를 거절한다(GA7). macOS /var → /private/var 같은 시스템 링크를 피하려고 실제 경로의 임시 폴더를 쓴다
const realTmp=()=>fs.realpathSync(os.tmpdir());
// 맥 흉내(asDarwin) 빌드의 경로 검사(normalizeOsRootSymlink)는 /tmp · /var · /etc 아래를 맥처럼 /private/...로 읽는다.
// 진짜 맥의 임시 폴더 실경로는 이미 /private/var/...라 그대로이고 Windows는 해당이 없지만, 리눅스 CI의 임시 폴더는 /tmp라
// 흉내 빌드가 없는 /private/tmp를 찾다 멈춘다(12-12 GG2 · GG3). 맥이 아닌 POSIX에서만 그 밖의 자리(러너 임시 폴더나 홈)에 만든다.
const macRootLinked=p=>/^\/(?:tmp|var|etc)(?:\/|$)/.test(p);
const darwinBuildTmp=()=>{const tmp=realTmp();if(process.platform==='win32'||process.platform==='darwin'||!macRootLinked(tmp))return tmp;
  const runner=process.env.RUNNER_TEMP,dir=path.join(runner&&path.isAbsolute(runner)&&!macRootLinked(runner)?runner:os.homedir(),'.synk-release-darwin-tmp');
  fs.mkdirSync(dir,{recursive:true});const real=fs.realpathSync(dir);assert(!macRootLinked(real),'맥 흉내 빌드 준비물 자리가 /tmp · /var · /etc 아래다: '+real);return real;};
function fixture(t,base=realTmp()){const root=fs.mkdtempSync(path.join(base,'synk-release-contract-')),source=path.join(root,'desktop'),output=path.join(root,'frozen');for(const dir of ['src','renderer','assets']){fs.mkdirSync(path.join(source,dir),{recursive:true});fs.writeFileSync(path.join(source,dir,'synthetic.txt'),dir+' source');}for(const name of ['main.cjs','program-root.cjs'])fs.copyFileSync(path.join(__dirname,'..','src',name),path.join(source,'src',name));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {source,output,definition:{schemaVersion:1,product:'platform',channel:'preview',version:'0.4.4',releaseId:'platform-preview-0.4.4',buildId:'20261014.1',manifestUrl:'https://synk.im/desktop/releases/preview.json'}};}
test('freeze is immutable and validates actual source bytes',t=>{const f=fixture(t),report=freeze(f);assert.equal(report.sourceFiles,5);assert.equal(validateSnapshot(f.output).sourceHash,report.sourceHash);assert.throws(()=>freeze(f),/Preserve/);fs.appendFileSync(path.join(f.output,'source/renderer/synthetic.txt'),'changed');assert.throws(()=>validateSnapshot(f.output),/Frozen source changed/);});
test('freeze does not include unrelated files and rejects credential content',t=>{const f=fixture(t);fs.writeFileSync(path.join(f.source,'private.txt'),'outside product roots');freeze(f);assert.equal(fs.existsSync(path.join(f.output,'source/private.txt')),false);const next={...f,output:f.output+'-bad'};fs.writeFileSync(path.join(f.source,'src/token.js'),'const key="sb_secret_syntheticOnly";');assert.throws(()=>freeze(next),/Private source content/);});
test('release identity cannot reuse a version with a mismatched release id',t=>{const f=fixture(t);f.definition.releaseId='platform-preview-0.4.3';assert.throws(()=>freeze(f),/identity mismatch/);});

test('release rejects missing and partially reverted Windows notification ownership even with fresh hashes',t=>{
  const f=fixture(t),file=path.join(f.source,'src/main.cjs'),owner=path.join(f.source,'src/program-root.cjs');
  const main=fs.readFileSync(file,'utf8'),root=fs.readFileSync(owner,'utf8');
  let i=0;
  function reject(reason){assert.throws(()=>freeze({...f,output:f.output+'-bad-'+(++i)}),reason);}
  for(const [from,to,reason] of [
    ['Notification:NativeNotification','Notification',/unguarded Electron/],
    ['nativeNotifications?NativeNotification','true?NativeNotification',/unguarded support/],
    ["smoke:smoke||process.argv.includes('--synk-smoke')",'smoke',/unguarded support/],
    ['nativeNotifications&&!!window','!!window',/unguarded WORLD/],
    ['=>callback(worldNotification(','=>callback(worldNotificationAllowed(',/unguarded WORLD/],
    ['=>worldNotification(contents','=>worldNotificationAllowed(contents',/unguarded WORLD/]
  ]){
    const changed=main.replace(from,to);assert.notEqual(changed,main);
    fs.writeFileSync(file,changed);reject(reason);
  }
  for(const bypass of [
    'NativeNotification.isSupported();',
    "function probe(){const {Notification}=require('electron');return Notification.isSupported();}",
    "const { Notification: B } = require('electron');",
    "function probe(){const electron=require('electron');const {Notification}=electron;return Notification.isSupported();}",
    "const B = require('electron')['Notification'];"
  ]){
    fs.writeFileSync(file,main+'\n'+bypass+'\n');reject(/unguarded Electron/);
  }
  fs.writeFileSync(file,main);
  fs.writeFileSync(owner,root.replace('if(!packaged||smoke','if(false'));reject(/unreviewed program-root/);
  fs.unlinkSync(owner);reject(/missing src\/program-root/);
});
test('bundled clients retain the shared source audit while platform snapshots always enforce the notification owner',t=>{
  const {audit}=require('../tools/freeze-platform-release.cjs');
  const {sourceHash}=require('../tools/source-hash.cjs');
  const f=fixture(t);freeze(f);
  const source=path.join(f.output,'source'),file=path.join(source,'src/program-root.cjs');
  fs.writeFileSync(file,'module.exports={resolveProgramRoot(){}};\n');
  const files=inventory(source);
  assert.doesNotThrow(()=>audit(source,files));
  const specFile=path.join(f.output,'release-input.json'),spec=JSON.parse(fs.readFileSync(specFile));
  fs.writeFileSync(specFile,JSON.stringify({...spec,sourceFiles:files,sourceHash:sourceHash(source)}));
  assert.throws(()=>validateSnapshot(f.output),/unreviewed program-root/);
  fs.writeFileSync(path.join(source,'src/secrets.pem'),'private');
  assert.throws(()=>audit(source,inventory(source)),/Private source filename/);
});
test('Windows launch verification rejects stale packaged bytes before starting the QA process',t=>{
  const {verifyNotificationOwner}=require('../tools/freeze-platform-release.cjs');
  const f=fixture(t);freeze(f);
  const {sourceFiles}=JSON.parse(fs.readFileSync(path.join(f.output,'release-input.json')));
  const read=name=>fs.readFileSync(path.join(f.output,'source',name));
  assert.equal(verifyNotificationOwner(read,sourceFiles),true);
  for(const name of ['src/main.cjs','src/program-root.cjs']){
    assert.throws(()=>verifyNotificationOwner(key=>key===name?Buffer.from('stale'):read(key),sourceFiles),/unexpected bytes/);
  }
  const verifier=fs.readFileSync(path.join(__dirname,'..','tools','verify-windows-startup-native.cjs'),'utf8');
  assert.match(verifier,/verifyNotificationOwner\([\s\S]*extractFile\(archive,name\),expected\.sourceFiles[\s\S]*const child=spawn/);
  assert.match(verifier,/&&notificationOwnerVerified&&shortcutUnchanged,/);
});
function signalFixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'synk-signal-evidence-')),signalOut=path.join(root,'signal'),payload=path.join(root,'payload'),version='0.4.6';
  fs.mkdirSync(path.join(signalOut,'backend'),{recursive:true});fs.mkdirSync(path.join(payload,'resources'),{recursive:true});
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value));
  fs.writeFileSync(path.join(payload,'SYNKPlatformPreview.exe'),'synthetic app');fs.writeFileSync(path.join(payload,'resources/app.asar'),'synthetic archive');
  const files=inventory(payload),pin={source:'unified-reviewed-payload',bytes:files.reduce((sum,row)=>sum+row.bytes,0),sha256:'a'.repeat(64),asarSHA256:sha(path.join(payload,'resources/app.asar')),executableSHA256:sha(path.join(payload,'SYNKPlatformPreview.exe'))};
  const name='SYNK-Platform-Preview-'+version+'-Signal-win-x64.exe',artifact=path.join(signalOut,name),backend=path.join(signalOut,'backend/signal-backend.exe');
  fs.writeFileSync(artifact,'synthetic signal installer');fs.writeFileSync(backend,'synthetic backend');
  const descriptor=file=>({bytes:fs.statSync(file).size,sha256:sha(file)}),report={ok:true,product:'platform',appVersion:version,baseline:pin,installer:{file:name,...descriptor(artifact)},backend:descriptor(backend),appPayloadUnchanged:true,payloadFiles:files.length};
  const spec={appId:'im.synk.platform.preview',product:'platform',version,executableName:'SYNKPlatformPreview.exe',backendBytes:report.backend.bytes,backendSHA256:report.backend.sha256,files};
  const reportFile=path.join(signalOut,'windows-signal-package.json'),specFile=path.join(signalOut,'install.json');
  const save=()=>{write(reportFile,report);write(specFile,spec);};save();
  return {root,signalOut,payload,version,files,pin,artifact,backend,report,spec,reportFile,specFile,save,verify:()=>verifySignalPackage({signalOut,version,pin,files,payload})};
}

test('Signal success evidence agrees with the final installer, backend and pinned payload',t=>{
  const f=signalFixture(t);assert.equal(f.verify(),f.artifact);
});

test('a zero-exit child with a leftover executable cannot pass without its final Signal success report',t=>{
  const f=signalFixture(t);fs.unlinkSync(f.reportFile);
  assert.equal(command(process.execPath,['-e','console.error("synthetic late payload assertion");process.exitCode=0;']),'');
  assert.equal(fs.existsSync(f.artifact),true);assert.throws(f.verify,/Signal success evidence missing/);
});

test('incomplete or mismatched Signal results cannot produce a release artifact',async t=>{
  const cases=[
    ['malformed JSON',f=>fs.writeFileSync(f.reportFile,'{')],
    ['null report',f=>fs.writeFileSync(f.reportFile,'null')],
    ['failure report',f=>{f.report.ok=false;f.save();}],
    ['wrong product',f=>{f.report.product='world';f.save();}],
    ['wrong version',f=>{f.report.appVersion='0.4.5';f.save();}],
    ['wrong artifact name',f=>{f.report.installer.file='../other.exe';f.save();}],
    ['wrong installer size',f=>{f.report.installer.bytes++;f.save();}],
    ['wrong installer hash',f=>{f.report.installer.sha256='b'.repeat(64);f.save();}],
    ['missing final installer',f=>fs.unlinkSync(f.artifact)],
    ['payload unchanged false',f=>{f.report.appPayloadUnchanged=false;f.save();}],
    ['wrong payload count',f=>{f.report.payloadFiles++;f.save();}],
    ['different payload pin',f=>{f.report.baseline={...f.pin,asarSHA256:'c'.repeat(64)};f.save();}],
    ['missing installation specification',f=>fs.unlinkSync(f.specFile)],
    ['wrong install identity',f=>{f.spec.version='0.4.5';f.save();}],
    ['wrong embedded backend hash',f=>{f.spec.backendSHA256='d'.repeat(64);f.save();}],
    ['wrong backend report size',f=>{f.report.backend.bytes++;f.save();}],
    ['backend modified after reporting',f=>fs.appendFileSync(f.backend,'changed')],
    ['missing backend',f=>fs.unlinkSync(f.backend)],
    ['different embedded inventory',f=>{f.spec.files=f.files.slice(1);f.save();}],
    ['extra payload file left by builder',f=>fs.writeFileSync(path.join(f.payload,'resources/elevate.exe'),'unexpected helper')],
    ['payload changed after reporting',f=>fs.appendFileSync(path.join(f.payload,'resources/app.asar'),'changed')],
  ];
  for(const [name,mutate]of cases)await t.test(name,t=>{const f=signalFixture(t);mutate(f);assert.throws(f.verify,/Signal /);});
});

// ── 3회차 검수 회귀(GA27 · GA10 모티프 코어 13개 전수 동결 · GA26 · CA10 공식 Node 아카이브 자동 준비) ──
const MOTIF_CORE_FILES=['index.mjs','constants.mjs','gate.mjs','persona.mjs','ledger.mjs','compiler.mjs','explore.mjs','mcp-handler.mjs','sync.mjs','eval-phase0.mjs','catalyst.mjs','edu-adapter.mjs','voice-vessel.mjs'];
function motifFixture(t,{omit=null}={}){const f=fixture(t),core=path.join(f.source,'..','packages','motif','src');fs.mkdirSync(core,{recursive:true});fs.writeFileSync(path.join(f.source,'src','solio-motif-mcp-server.cjs'),'// synthetic server\n');for(const name of MOTIF_CORE_FILES)if(name!==omit)fs.writeFileSync(path.join(core,name),'export const synthetic = 1;\n');return f;}
test('GA27 · GA10: 동결은 index.mjs가 내보내는 eval-phase0.mjs와 3단계 catalyst · edu-adapter · voice-vessel까지 모티프 코어 13개 파일이 모두 있어야 한다',t=>{
  const {MOTIF_CORE_REQUIRED}=require('../tools/freeze-platform-release.cjs');
  assert.deepEqual([...MOTIF_CORE_REQUIRED].sort(),[...MOTIF_CORE_FILES].sort());
  // D3: 상수끼리만 비교하지 않는다. 실제 packages/motif/src의 .mjs 전체 목록과 동결 필수 목록이 같아야 한다
  const coreDir=path.join(__dirname,'..','..','packages','motif','src');
  const actual=fs.readdirSync(coreDir,{withFileTypes:true}).filter(entry=>entry.isFile()&&entry.name.endsWith('.mjs')).map(entry=>entry.name).sort();
  assert.deepEqual([...MOTIF_CORE_REQUIRED].sort(),actual,'MOTIF_CORE_REQUIRED must list every packages/motif/src .mjs file');
  const exported=fs.readFileSync(path.join(__dirname,'..','..','packages','motif','src','index.mjs'),'utf8').match(/'\.\/[^']+'/g).map(s=>s.slice(3,-1));
  for(const name of exported)assert.ok(MOTIF_CORE_REQUIRED.includes(name),name+' must be frozen');
  const missing=motifFixture(t,{omit:'eval-phase0.mjs'});
  assert.throws(()=>freeze(missing),/missing eval-phase0\.mjs/);
  assert.equal(fs.existsSync(missing.output),false,'출력 폴더를 만들기 전에 멈춘다');
  const ok=motifFixture(t);freeze(ok);
  assert.ok(fs.existsSync(path.join(ok.output,'source','src','motif-core','eval-phase0.mjs')));
  assert.equal(MOTIF_CORE_REQUIRED.length,13);
  for(const name of ['catalyst.mjs','edu-adapter.mjs','voice-vessel.mjs']){
    const lacking=motifFixture(t,{omit:name});
    assert.throws(()=>freeze(lacking),new RegExp('missing '+name.replace('.','\\.')));
    assert.ok(fs.existsSync(path.join(ok.output,'source','src','motif-core',name)),name+' must be frozen into motif-core');
  }
});
function tarEntry(name,data){const header=Buffer.alloc(512,0);header.write(name,0,100,'utf8');header.write('0000755\0',100);header.write('0000000\0',108);header.write('0000000\0',116);header.write(data.length.toString(8).padStart(11,'0')+'\0',124);header.write('00000000000\0',136);header.write('        ',148);header.write('0',156);header.write('ustar\0',257);header.write('00',263);let sum=0;for(const b of header)sum+=b;header.write(sum.toString(8).padStart(6,'0')+'\0 ',148);return Buffer.concat([header,data,Buffer.alloc((512-(data.length%512))%512,0)]);}
test('GA26 · CA10: --motif-node-archive 없이도 공식 핀 아카이브를 out 아래로 내려받아 핀 대조 · 단일 바이너리 추출 · 검증 뒤 동봉한다',async t=>{
  const zlib=require('node:zlib'),crypto=require('node:crypto');
  const {prepareReleaseMotifNode}=require('../tools/build-platform-release.cjs');
  assert.equal(typeof prepareReleaseMotifNode,'function');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'synk-motif-node-auto-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file='node-v24.23.0-darwin-arm64.tar.gz',top='node-v24.23.0-darwin-arm64',binary=Buffer.from('#!/bin/sh\necho synthetic node\n');
  const archive=zlib.gzipSync(Buffer.concat([tarEntry(top+'/bin/node',binary),tarEntry(top+'/LICENSE',Buffer.from('MIT synthetic')),tarEntry(top+'/include/extra.h',Buffer.from('// skip')),Buffer.alloc(1024,0)]));
  const pins={'darwin-arm64':{file,sha256:crypto.createHash('sha256').update(archive).digest('hex'),format:'tar.gz'}};
  const calls=[];const downloader=async(url,dest)=>{calls.push({url,dest});fs.writeFileSync(dest,archive);};
  const out=path.join(root,'out');fs.mkdirSync(out);
  const node=await prepareReleaseMotifNode({},{platform:'darwin',arch:'arm64',out,downloader,root,pins});
  assert.deepEqual(calls.map(c=>c.url),['https://nodejs.org/dist/v24.23.0/'+file]);
  assert.equal(path.dirname(calls[0].dest),path.join(out,'motif-node-archive'));
  assert.equal(node.dir,path.join(out,'motif-node'));
  assert.equal(node.trust,'archive','공식 아카이브와 다시 대조');
  assert.equal(node.binarySha256,crypto.createHash('sha256').update(binary).digest('hex'));
  assert.deepEqual(fs.readdirSync(node.dir).sort(),['LICENSE','motif-node.json','node']);
  // 내려받은 바이트가 핀과 다르면 멈춘다
  const badOut=path.join(root,'bad');fs.mkdirSync(badOut);
  await assert.rejects(prepareReleaseMotifNode({},{platform:'darwin',arch:'arm64',out:badOut,root,pins,downloader:async(url,dest)=>fs.writeFileSync(dest,Buffer.concat([archive,Buffer.from('x')]))}),/digest differs/);
  assert.equal(fs.existsSync(path.join(badOut,'motif-node')),false);
  // 핀이 없는 대상 · 명시적 생략은 내려받지 않는다
  await assert.rejects(prepareReleaseMotifNode({},{platform:'linux',arch:'x64',out:path.join(root,'linux'),root,pins,downloader}),/No pinned official Node archive/);
  assert.equal(await prepareReleaseMotifNode({allowMissingMotifNode:'true'},{platform:'darwin',arch:'arm64',out:path.join(root,'skip'),root,pins,downloader}),null);
  // 이미 준비한 폴더(--motif-node-dir)를 주면 내려받지 않고 그 폴더를 검증한다
  const before=calls.length;
  const reuse=await prepareReleaseMotifNode({motifNodeDir:node.dir,motifNodeArchive:calls[0].dest},{platform:'darwin',arch:'arm64',out:path.join(root,'reuse'),root,pins,downloader});
  assert.equal(reuse.binarySha256,node.binarySha256);assert.equal(calls.length,before);
  // 기존 워크플로 호출(--motif-node-archive 없음)이 이 경로를 탄다
  const workflow=fs.readFileSync(path.join(__dirname,'..','..','.github','workflows','desktop-platform-unified.yml'),'utf8');
  const builds=workflow.split('\n').filter(line=>line.includes('build-platform-release.cjs'));
  assert.ok(builds.length>=2&&builds.every(line=>!line.includes('--motif-node-archive')&&!line.includes('--motif-node-dir')));
  assert.match(fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8'),/motifNode=await prepareReleaseMotifNode\(options/);
});

// ── 4회차 검수 회귀(GG2 · G1 동결 핀 · GG3 배타적 out · GH1 릴리스 fail-closed · GH2 · H1 쓰기 비트 · GH3 LICENSE · H2 · GH5 desktopRoot) ──
const sha256Hex=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
function syntheticNodeArchive(version,platform,arch){
  const top='node-'+version+'-'+platform+'-'+arch,file=top+'.tar.gz',binary=Buffer.from('#!/bin/sh\necho synthetic '+version+'\n'),license=Buffer.from('MIT synthetic '+version);
  const archive=require('node:zlib').gzipSync(Buffer.concat([tarEntry(top+'/bin/node',binary),tarEntry(top+'/LICENSE',license),Buffer.alloc(1024,0)]));
  return {file,archive,binary,license,pins:{[platform+'-'+arch]:{file,sha256:sha256Hex(archive),format:'tar.gz'}}};
}
// buildTarget은 원래 macOS · Windows 호스트에서만 돈다. 시험 동안만 process.platform을 darwin으로 보이게 한다
async function asDarwin(fn){const original=Object.getOwnPropertyDescriptor(process,'platform');Object.defineProperty(process,'platform',{...original,value:'darwin'});try{return await fn();}finally{Object.defineProperty(process,'platform',original);}}
function frozenBuildFixture(t){
  const f=fixture(t,darwinBuildTmp()),version='v24.99.0',node=syntheticNodeArchive(version,'darwin',process.arch);
  fs.writeFileSync(path.join(f.source,'src','motif-node-pins.cjs'),"'use strict';\nmodule.exports={MOTIF_NODE_VERSION:"+JSON.stringify(version)+",MOTIF_NODE_ARCHIVE_PINS:"+JSON.stringify(node.pins)+"};\n");
  // macOS 2단계: darwin 빌드도 동결본 숏폼 FFmpeg 핀을 읽는다(합성 darwin 아카이브 · 핀)
  const ff=sfMacArchive(t,process.arch==='arm64'?'arm64':'x64');
  fs.writeFileSync(path.join(f.source,'src','shortform-ffmpeg-pins.cjs'),"'use strict';\nmodule.exports={SHORTFORM_FFMPEG_VERSION:"+JSON.stringify(SF_VERSION)+",SHORTFORM_FFMPEG_ARCHIVE_PINS:"+JSON.stringify(ff.pins)+"};\n");
  f.definition.baselines=[{platform:'darwin',arch:process.arch,url:'https://example.invalid/baseline.dmg',bytes:1,sha256:'0'.repeat(64)}];
  freeze(f);
  const work=path.dirname(f.output),builder=path.join(work,'empty-builder');fs.mkdirSync(builder);
  return {...f,version,node,ff,builder,out:path.join(work,'builds','darwin-'+process.arch),shortformFfmpegDownloader:async(url,dest)=>fs.writeFileSync(dest,ff.archive)};
}
const signingVars=['CSC_LINK','CSC_KEY_PASSWORD','APPLE_ID','APPLE_API_KEY'];
test('GG2 · G1: buildTarget은 동봉 Node 판 · 핀을 저장소 핀이 아니라 검증된 동결본 source/src/motif-node-pins.cjs에서 읽는다',{skip:signingVars.some(name=>process.env[name])},async t=>{
  const {buildTarget,readFrozenMotifNodePins}=require('../tools/build-platform-release.cjs');
  const f=frozenBuildFixture(t),urls=[];
  const live=require('../src/motif-node-pins.cjs');assert.notEqual(live.MOTIF_NODE_VERSION,f.version,'합성 동결 핀은 저장소 핀과 달라야 시험이 뜻이 있다');
  const options={release:f.output,out:f.out,builder:f.builder,arch:process.arch,shortformFfmpegDownloader:f.shortformFfmpegDownloader,motifNodeDownloader:async(url,dest)=>{urls.push(url);fs.writeFileSync(dest,f.node.archive);}};
  // 동봉 Node 준비는 통과하고, 그 뒤의 고정 builder 확인(빈 builder 폴더)에서 멈춘다
  const error=await asDarwin(()=>buildTarget(options).then(()=>null,error=>error));
  assert.ok(error,'빈 builder로는 끝까지 갈 수 없다');
  assert.doesNotMatch(error.message,/digest differs|No pinned official Node archive/,'동결 핀으로 합성 아카이브를 검증해야 한다: '+error.message);
  assert.deepEqual(urls,['https://nodejs.org/dist/'+f.version+'/'+f.node.file]);
  const manifest=JSON.parse(fs.readFileSync(path.join(f.out,'motif-node','motif-node.json'),'utf8'));
  assert.equal(manifest.version,f.version);assert.equal(manifest.binarySha256,sha256Hex(f.node.binary));
  assert.deepEqual(readFrozenMotifNodePins(f.output),{version:f.version,pins:f.node.pins});
});
test('GG3: 같은 --out으로 동시에 들어온 빌드는 배타적 생성에서 멈추고, 남이 만든 out을 지우지 않는다',{skip:signingVars.some(name=>process.env[name])},async t=>{
  const {buildTarget}=require('../tools/build-platform-release.cjs');
  const f=frozenBuildFixture(t),failing={release:f.output,out:f.out,builder:f.builder,arch:process.arch,shortformFfmpegDownloader:f.shortformFfmpegDownloader,motifNodeDownloader:async()=>{throw Error('synthetic download failure');}};
  // 이 실행이 직접 만든 out은 실패 때 지운다(부모 폴더는 recursive로 만든다)
  await asDarwin(()=>assert.rejects(buildTarget(failing),/synthetic download failure/));
  assert.equal(fs.existsSync(f.out),false);assert.equal(fs.existsSync(path.dirname(f.out)),true);
  // 존재 확인과 생성 사이에 다른 빌드가 같은 out을 먼저 만든 경우를 흉내 낸다
  const original=fs.mkdirSync,marker=path.join(f.out,'other-build.txt');
  fs.mkdirSync=function(target,...rest){if(path.resolve(String(target))===f.out&&!fs.existsSync(f.out)){original.call(fs,f.out);fs.writeFileSync(marker,'concurrent build');}return original.call(fs,target,...rest);};
  try{await asDarwin(()=>assert.rejects(buildTarget(failing),error=>error.code==='EEXIST'));}finally{fs.mkdirSync=original;}
  assert.equal(fs.readFileSync(marker,'utf8'),'concurrent build','다른 빌드의 out은 그대로 남는다');
});
test('GH1: 플랫폼 릴리스 포장은 runtime.json에 motifNodeSha256이 없으면 guardMotifNode에서 멈춘다(fail-closed)',t=>{
  const {guardMotifNode}=require('../tools/package.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-guard-motif-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const config=clientId=>{const app=path.join(dir,clientId);fs.mkdirSync(app,{recursive:true});fs.writeFileSync(path.join(app,'runtime.json'),JSON.stringify({clientId,mode:'release',releases:[]}));return {directories:{app}};};
  assert.throws(()=>guardMotifNode(config('platform'),{mode:'release',platform:'win32'}),/motif Node runtime/);
  assert.equal(guardMotifNode(config('platform'),{mode:'release',platform:'win32',allowMissingMotifNode:'true'}),null,'명시적 생략만 허용');
  assert.equal(guardMotifNode(config('platform'),{mode:'development',platform:'win32'}),null,'개발 판은 그대로');
  assert.equal(guardMotifNode(config('world'),{mode:'release',platform:'win32'}),null,'motif-node를 싣지 않는 하위 앱은 그대로');
});
test('GH2 · H1: deliverMotifNode는 동봉 폴더를 0o755로 만들고, 검증은 그룹 · 타인 쓰기 비트를 거부한다',{skip:process.platform==='win32'},t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-deliver-mode-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const source=path.join(dir,'staged'),binary=Buffer.from('#!/bin/sh\necho synthetic\n');fs.mkdirSync(source);
  fs.writeFileSync(path.join(source,'node'),binary,{mode:0o755});fs.writeFileSync(path.join(source,'LICENSE'),'MIT synthetic');
  const licenseSha256=sha256Hex(Buffer.from('MIT synthetic'));fs.writeFileSync(path.join(source,'motif-node.json'),JSON.stringify({licenseSha256}));
  const appOutDir=path.join(dir,'mac-arm64'),resourcesDir=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources'),target=path.join(resourcesDir,'motif-node');
  fs.mkdirSync(target,{recursive:true});fs.chmodSync(target,0o777);
  const delivered=runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir:source,binarySha256:sha256Hex(binary)});
  assert.equal(fs.statSync(target).mode&0o777,0o755,'deliverMotifNode가 폴더 권한을 0o755로 맞춘다');
  assert.equal(fs.statSync(delivered).mode&0o777,0o755);
  fs.chmodSync(target,0o775);
  assert.throws(()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:sha256Hex(binary),licenseSha256}),/group or world writable/);
  fs.chmodSync(target,0o755);fs.chmodSync(delivered,0o757);
  assert.throws(()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:sha256Hex(binary),licenseSha256}),/group or world writable/);
  fs.chmodSync(delivered,0o755);
  assert.equal(runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:sha256Hex(binary),licenseSha256}),delivered);
});
test('GH3: 준비 manifest는 licenseSha256을 적고, deliverMotifNode는 바뀌거나 링크된 LICENSE를 싣지 않는다',t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-deliver-license-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const node=syntheticNodeArchive('v24.23.0','darwin','arm64'),archivePath=path.join(dir,'download',node.file);fs.mkdirSync(path.dirname(archivePath));fs.writeFileSync(archivePath,node.archive);
  const sourceDir=path.join(dir,'staged'),staged=runtime.stageBundledNodeRuntime({platform:'darwin',arch:'arm64',archivePath,destDir:sourceDir,pins:node.pins});
  assert.equal(staged.manifest.licenseSha256,sha256Hex(node.license));
  assert.equal(JSON.parse(fs.readFileSync(path.join(sourceDir,'motif-node.json'),'utf8')).licenseSha256,sha256Hex(node.license));
  const deliver=name=>{const appOutDir=path.join(dir,name);fs.mkdirSync(path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources'),{recursive:true});return runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir,binarySha256:staged.binarySha256});};
  const delivered=deliver('ok');
  assert.deepEqual(fs.readFileSync(path.join(path.dirname(delivered),'LICENSE')),node.license);
  const license=path.join(sourceDir,'LICENSE');
  fs.chmodSync(license,0o644);fs.writeFileSync(license,'tampered license');
  assert.throws(()=>deliver('tampered'),/LICENSE changed after staging/);
  fs.writeFileSync(license,node.license);
  if(process.platform!=='win32'){
    const elsewhere=path.join(dir,'elsewhere-LICENSE');fs.writeFileSync(elsewhere,node.license);fs.rmSync(license);fs.symlinkSync(elsewhere,license);
    assert.throws(()=>deliver('linked'),/LICENSE must be a regular file/);
  }
});
test('H2 · GH5: prepare()의 개발 판 하위 앱 목록(previewReleases)은 주입된 desktopRoot에서 읽는다',t=>{
  const pkg=require('../tools/package.cjs'),{identity}=require('../src/catalog.cjs'),{sourceHash}=require('../tools/source-hash.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-preview-root-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'desktop'),write=(rel,text)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),text);};
  write('src/main.cjs',"'use strict';\n");for(const name of ['index.html','launcher.mjs','launcher.css'])write('renderer/'+name,'/* synthetic */\n');write('assets/synthetic.txt','asset');
  const world=identity('world','development'),output=pkg.configFor('world',{mode:'development',platform:'win32',arch:'x64',desktopRoot:root}).directories.output;
  const unpacked=path.join(output,'win-unpacked');
  fs.mkdirSync(path.join(unpacked,'resources'),{recursive:true});
  fs.writeFileSync(path.join(unpacked,world.executableName+'.exe'),'synthetic world exe');fs.writeFileSync(path.join(unpacked,'resources','app.asar'),'synthetic world asar');
  fs.writeFileSync(path.join(unpacked,'resources','synk-install.json'),JSON.stringify({version:'9.9.97',sourceHash:sourceHash(root)}));
  const config=pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}});
  const runtime=JSON.parse(fs.readFileSync(path.join(config.directories.app,'runtime.json'),'utf8'));
  const row=runtime.releases.find(release=>release.id==='world'&&release.version==='9.9.97');
  assert.ok(row,'임시 desktopRoot의 dist에서 하위 앱 판을 읽어야 한다');
  assert.equal(row.asarSHA256,sha256Hex('synthetic world asar'));
});
test('GI1: 준비 manifest의 licenseSha256은 필수이고, 실린 LICENSE가 바뀌면 포장 뒤 검증이 멈춘다',t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-deliver-gi1-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const node=syntheticNodeArchive('v24.23.0','darwin','arm64'),archivePath=path.join(dir,'download',node.file);fs.mkdirSync(path.dirname(archivePath));fs.writeFileSync(archivePath,node.archive);
  const sourceDir=path.join(dir,'staged'),staged=runtime.stageBundledNodeRuntime({platform:'darwin',arch:'arm64',archivePath,destDir:sourceDir,pins:node.pins});
  const manifestFile=path.join(sourceDir,'motif-node.json'),manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  const deliver=name=>{const appOutDir=path.join(dir,name);fs.mkdirSync(path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources'),{recursive:true});return runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir,binarySha256:staged.binarySha256});};
  const resolve=()=>runtime.resolveMotifNodeBundle({root:dir,platform:'darwin',arch:'arm64',motifNodeDir:sourceDir,pins:node.pins,archivePath});
  assert.equal(resolve().licenseSha256,sha256Hex(node.license));
  for(const bad of [undefined,'','z'.repeat(64),'a'.repeat(63)]){
    const {licenseSha256:_drop,...rest}=manifest;fs.writeFileSync(manifestFile,JSON.stringify(bad===undefined?rest:{...rest,licenseSha256:bad}));
    assert.throws(()=>deliver('bad-'+String(bad).length),/LICENSE digest is invalid/,'licenseSha256 없거나 형식이 틀리면 복사하지 않는다');
    assert.throws(()=>resolve(),/no LICENSE digest/);
  }
  fs.writeFileSync(manifestFile,JSON.stringify(manifest));
  const delivered=deliver('ok'),resourcesDir=path.dirname(path.dirname(delivered));
  assert.equal(runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:staged.binarySha256,licenseSha256:manifest.licenseSha256}),delivered);
  assert.throws(()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:staged.binarySha256}),/LICENSE has no pinned digest/);
  const deliveredLicense=path.join(path.dirname(delivered),'LICENSE');fs.chmodSync(deliveredLicense,0o644);fs.writeFileSync(deliveredLicense,'tampered after copy');
  assert.throws(()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:staged.binarySha256,licenseSha256:manifest.licenseSha256}),/LICENSE hash mismatch/);
  const guard=runtime.createDeliveredMotifNodeGuard({platform:'darwin',binarySha256:staged.binarySha256,sourceDir});
  return assert.rejects(guard.afterSign({appOutDir:path.join(dir,'ok'),packager:{appInfo:{productFilename:'SYNKPlatformPreview'}}}),/LICENSE hash mismatch/);
});
test('GI2: 공유 설치에서 다른 사용자가 실행할 수 없는 0o700 폴더 · 바이너리는 포장 뒤 검증이 거부한다',{skip:process.platform==='win32'},t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-deliver-gi2-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const source=path.join(dir,'staged'),binary=Buffer.from('#!/bin/sh\necho synthetic\n');fs.mkdirSync(source);
  fs.writeFileSync(path.join(source,'node'),binary,{mode:0o755});fs.writeFileSync(path.join(source,'LICENSE'),'MIT synthetic');
  const licenseSha256=sha256Hex(Buffer.from('MIT synthetic'));fs.writeFileSync(path.join(source,'motif-node.json'),JSON.stringify({licenseSha256}));
  const appOutDir=path.join(dir,'mac-arm64'),resourcesDir=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources');fs.mkdirSync(resourcesDir,{recursive:true});
  const delivered=runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir:source,binarySha256:sha256Hex(binary)});
  const verify=()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:sha256Hex(binary),licenseSha256});
  assert.equal(verify(),delivered);
  fs.chmodSync(path.dirname(delivered),0o700);
  assert.throws(verify,/readable and executable by every user/,'폴더 0o700');
  fs.chmodSync(path.dirname(delivered),0o755);fs.chmodSync(delivered,0o700);
  assert.throws(verify,/readable and executable by every user/,'바이너리 0o700');
  fs.chmodSync(delivered,0o755);
  assert.equal(verify(),delivered);
});

// ── GJ1: PLATFORM_FUSES ASAR 무결성 퓨즈 4종 + 내장 ASAR 무결성 사후 검증 + 3-OS 스모크 개편 회귀 ──
function makeSyntheticFuseBuffer(slices){
  const sentinel=require('../tools/motif-node-runtime.cjs').FUSE_SENTINEL;
  const chunks=[];
  for(const states of slices){
    const wire=Buffer.from([1,states.length,...states]);
    chunks.push(Buffer.from('pad-before-slice-'),sentinel,wire,Buffer.from('-pad-after-slice'));
  }
  return Buffer.concat(chunks);
}
test('GJ1 (macOS · 유니버설 · 가짜 퓨즈 와이어): 4개 퓨즈와 Info.plist ElectronAsarIntegrity 일치 통과, 퓨즈 꺼짐 · 2슬라이스 불일치 · app.asar 변조 거부',async t=>{
  const runtime=require('../tools/motif-node-runtime.cjs'),asar=require('@electron/asar'),plist=require('plist');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-gj1-mac-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stage=path.join(dir,'stage'),appBundle=path.join(dir,'SYNKPlatformPreview.app');
  const fwDir=path.join(appBundle,'Contents','Frameworks','Electron Framework.framework'),resDir=path.join(appBundle,'Contents','Resources');
  fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(fwDir,{recursive:true});fs.mkdirSync(resDir,{recursive:true});
  fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'synk-gj1',version:'0.0.1',main:'main.cjs'}));
  fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=1;\n');
  const asarPath=path.join(resDir,'app.asar');
  await createTestAsar(asar,stage,asarPath);
  const hash=runtime.computeAsarHeaderSha256(asarPath,asar);
  const plistPath=path.join(appBundle,'Contents','Info.plist');
  fs.writeFileSync(plistPath,plist.build({CFBundleExecutable:'SYNKPlatformPreview',ElectronAsarIntegrity:{'Resources/app.asar':{algorithm:'SHA256',hash}}}));
  const goodSlice=[48,48,48,49,49,49,48,49,49]; // RunAsNode=0, NodeOptions=0, EmbeddedAsarIntegrity=1, OnlyLoadAppFromAsar=1
  const fwBin=path.join(fwDir,'Electron Framework');
  fs.writeFileSync(fwBin,makeSyntheticFuseBuffer([goodSlice,goodSlice]));
  const ok=runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist});
  assert.equal(ok.ok,true);assert.equal(ok.fuseSlices,2);assert.equal(ok.asarHeaderSha256,hash);

  // EnableEmbeddedAsarIntegrityValidation(index 4) 꺼짐 거부
  const badIntegrity=[...goodSlice];badIntegrity[4]=48;
  fs.writeFileSync(fwBin,makeSyntheticFuseBuffer([badIntegrity]));
  assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}),/EnableEmbeddedAsarIntegrityValidation/);

  // OnlyLoadAppFromAsar(index 5) 꺼짐 거부
  const badOnlyAsar=[...goodSlice];badOnlyAsar[5]=48;
  fs.writeFileSync(fwBin,makeSyntheticFuseBuffer([badOnlyAsar]));
  assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}),/OnlyLoadAppFromAsar/);

  // 유니버설 2번째 슬라이스만 퓨즈 꺼짐 거부
  fs.writeFileSync(fwBin,makeSyntheticFuseBuffer([goodSlice,badIntegrity]));
  assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}),/slice 1/);

  // 정상 퓨즈 복원 후 app.asar 1바이트(내용) 재패키징 변조 → 헤더 해시 불일치 거부
  fs.writeFileSync(fwBin,makeSyntheticFuseBuffer([goodSlice]));
  fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=2;\n');
  await createTestAsar(asar,stage,asarPath);
  assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}),/ASAR integrity hash mismatch/);
});

test('GJ1 (Windows PE · 실 electron.exe 또는 모의 resedit): 4개 퓨즈 + replaceWinAsarIntegrity 중복 제거 + 변조 거부',async t=>{
  const runtime=require('../tools/motif-node-runtime.cjs'),asar=require('@electron/asar');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-gj1-win-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stage=path.join(dir,'stage'),appDir=path.join(dir,'win-unpacked'),resDir=path.join(appDir,'resources');
  fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(resDir,{recursive:true});
  fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'synk-gj1-win',version:'0.0.1',main:'main.cjs'}));
  fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=1;\n');
  const asarPath=path.join(resDir,'app.asar');
  await createTestAsar(asar,stage,asarPath);
  const exePath=path.join(appDir,'SYNKPlatformPreview.exe');
  const realElectron=path.join(__dirname,'..','node_modules','electron','dist','electron.exe');
  if(fs.existsSync(realElectron)){
    const {flipFuses,FuseVersion,FuseV1Options}=require('@electron/fuses');
    const resedit=require('resedit');
    fs.copyFileSync(realElectron,exePath);
    await flipFuses(exePath,{
      version:FuseVersion.V1,
      [FuseV1Options.RunAsNode]:false,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]:false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]:true,
      [FuseV1Options.OnlyLoadAppFromAsar]:true,
    });
    // 2회 연속 replaceWinAsarIntegrity 호출해도 PE ELECTRONASAR 리소스는 중복 없이 정확히 1개 유지
    const first=runtime.replaceWinAsarIntegrity(exePath,asarPath,{asar,resedit});
    const second=runtime.replaceWinAsarIntegrity(exePath,asarPath,{asar,resedit});
    assert.equal(second.hash,first.hash);
    const verified=runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',productFilename:'SYNKPlatformPreview',asar,resedit});
    assert.equal(verified.ok,true);assert.equal(verified.asarHeaderSha256,first.hash);
    // app.asar 변조 → 헤더 해시 불일치 거부
    fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=99;\n');
    await createTestAsar(asar,stage,asarPath);
    assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',productFilename:'SYNKPlatformPreview',asar,resedit}),/ASAR integrity hash mismatch/);
    // 다시 replaceWinAsarIntegrity 갱신하면 통과
    runtime.replaceWinAsarIntegrity(exePath,asarPath,{asar,resedit});
    assert.equal(runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',productFilename:'SYNKPlatformPreview',asar,resedit}).ok,true);
    // EnableEmbeddedAsarIntegrityValidation 끄면 거부
    await flipFuses(exePath,{version:FuseVersion.V1,[FuseV1Options.EnableEmbeddedAsarIntegrityValidation]:false});
    assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',productFilename:'SYNKPlatformPreview',asar,resedit}),/EnableEmbeddedAsarIntegrityValidation/);
  }else{
    // electron.exe가 없는 비-Windows 호스트에서도 PE 리소스 중복 제거 · 검증 경로 실행 확인
    const goodSlice=[48,48,48,49,49,49,48,49,49];
    fs.writeFileSync(exePath,makeSyntheticFuseBuffer([goodSlice]));
    let stored=[{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from('[]')},{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from('[]')}];
    const mockResedit={
      NtExecutable:{from:buf=>({buf,generate:()=>buf})},
      NtExecutableResource:{from:()=>({entries:stored,outputResource(){stored=this.entries;}})},
      Resource:{VersionInfo:{fromEntries:()=>[{getAllLanguagesForStringValues:()=>[{lang:1033,codepage:1200}]}]}},
    };
    const updated=runtime.replaceWinAsarIntegrity(exePath,asarPath,{asar,resedit:mockResedit});
    assert.equal(stored.filter(e=>e.id==='ELECTRONASAR').length,1);
    assert.equal(runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',asar,resedit:mockResedit}).asarHeaderSha256,updated.hash);
  }
});

test('GJ1 (계약): guardPlatformIntegrity가 motifNode 없이도 검증하고 3-OS 스모크가 ASAR 무결성을 갱신한다',async()=>{
  const pkg=require('../tools/package.cjs');
  const calls=[];
  const config={executableName:'SYNKPlatformPreview'};
  const g=pkg.guardPlatformIntegrity(config,{platform:'win32'},{verify:arg=>{calls.push(arg);return {ok:true};}});
  assert.throws(()=>g.verifyBuilt(),/never verified/);
  await config.afterSign({appOutDir:'/tmp/fake-unpacked',packager:{appInfo:{productFilename:'SYNKPlatformPreview'}}});
  g.verifyBuilt();
  assert.equal(calls.length,2);
  const macQa=fs.readFileSync(path.join(__dirname,'../tools/mac-application-location-native-qa.cjs'),'utf8');
  assert.doesNotMatch(macQa,/Delete :ElectronAsarIntegrity/);
  assert.match(macQa,/parsedPlist\.ElectronAsarIntegrity=/);
  for(const name of ['workspace-connect-smoke.cjs','workspace-connect-final-smoke.cjs']){
    const src=fs.readFileSync(path.join(__dirname,'../tools',name),'utf8');
    assert.match(src,/applySmokeCandidate/,name);
  }
  const finalSmoke=fs.readFileSync(path.join(__dirname,'../tools/workspace-connect-final-smoke.cjs'),'utf8');
  assert.match(finalSmoke,/item\.name===basename\+'\.exe'.*copyFileSync/);
});

// ── Desktop v3-r2 P1 회귀: GG1 · G1 · GG2 · GG3 · GH1 ──
test('GG1: 공식 아카이브와 대조할 때 LICENSE도 맞아야 한다(준비 폴더 LICENSE · manifest를 함께 바꿔도 거부)',t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-gg1-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const node=syntheticNodeArchive('v24.23.0','darwin','arm64'),archivePath=path.join(dir,'download',node.file);fs.mkdirSync(path.dirname(archivePath));fs.writeFileSync(archivePath,node.archive);
  const sourceDir=path.join(dir,'staged');runtime.stageBundledNodeRuntime({platform:'darwin',arch:'arm64',archivePath,destDir:sourceDir,pins:node.pins});
  const resolve=()=>runtime.resolveMotifNodeBundle({root:dir,platform:'darwin',arch:'arm64',motifNodeDir:sourceDir,pins:node.pins,archivePath});
  assert.equal(resolve().trust,'archive');
  const license=path.join(sourceDir,'LICENSE'),manifestFile=path.join(sourceDir,'motif-node.json');
  fs.chmodSync(license,0o644);fs.writeFileSync(license,'tampered but self-consistent license');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  fs.writeFileSync(manifestFile,JSON.stringify({...manifest,licenseSha256:sha256Hex(Buffer.from('tampered but self-consistent license'))}));
  assert.throws(resolve,/LICENSE differs from the pinned official archive/);
});
test('G1: deliverMotifNode는 motif-node 폴더의 남은 항목을 지우고, 검증은 바이너리와 LICENSE 밖의 항목을 거부한다',t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-g1-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const node=syntheticNodeArchive('v24.23.0','darwin','arm64'),archivePath=path.join(dir,'download',node.file);fs.mkdirSync(path.dirname(archivePath));fs.writeFileSync(archivePath,node.archive);
  const sourceDir=path.join(dir,'staged'),staged=runtime.stageBundledNodeRuntime({platform:'darwin',arch:'arm64',archivePath,destDir:sourceDir,pins:node.pins});
  const appOutDir=path.join(dir,'mac'),resourcesDir=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources'),target=path.join(resourcesDir,'motif-node');
  fs.mkdirSync(path.join(target,'old-dir'),{recursive:true});fs.writeFileSync(path.join(target,'old-dir','x'),'x');fs.writeFileSync(path.join(target,'npm'),'left over');
  if(process.platform!=='win32')fs.symlinkSync(path.join(dir,'download'),path.join(target,'link'));
  const delivered=runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir,binarySha256:staged.binarySha256});
  assert.deepEqual(fs.readdirSync(target).sort(),['LICENSE','node']);
  assert.ok(fs.existsSync(archivePath),'링크를 따라가 지우지 않는다');
  fs.writeFileSync(path.join(target,'extra.js'),'planted');
  assert.throws(()=>runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:staged.binarySha256,licenseSha256:staged.manifest.licenseSha256}),/unexpected files/);
  fs.rmSync(path.join(target,'extra.js'));
  assert.equal(runtime.verifyDeliveredMotifNode({resourcesDir,platform:'darwin',binarySha256:staged.binarySha256,licenseSha256:staged.manifest.licenseSha256}),delivered);
});
function gjWinRig(t,prefix){
  const runtime=require('../tools/motif-node-runtime.cjs'),asar=require('@electron/asar');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stage=path.join(dir,'stage');fs.mkdirSync(stage,{recursive:true});
  fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'synk-gg',version:'0.0.1',main:'main.cjs'}));fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=1;\n');
  const goodSlice=[48,48,48,49,49,49,48,49,49];
  const makeApp=async(appDir,rows)=>{
    fs.mkdirSync(path.join(appDir,'resources'),{recursive:true});
    const asarPath=path.join(appDir,'resources','app.asar');await createTestAsar(asar,stage,asarPath);
    const hash=runtime.computeAsarHeaderSha256(asarPath,asar);
    fs.writeFileSync(path.join(appDir,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([goodSlice]));
    return {hash,entries:[{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from(JSON.stringify(rows(hash)))}]};
  };
  const mockResedit=entries=>({NtExecutable:{from:buf=>({buf,generate:()=>buf})},NtExecutableResource:{from:()=>({entries,outputResource(){}})}});
  return {runtime,asar,dir,goodSlice,makeApp,mockResedit};
}
test('GG2: Windows PE ELECTRONASAR는 문자열 resources\\app.asar 행과 소문자 64-hex 문자열 값만 받는다',async t=>{
  const {runtime,asar,dir,makeApp,mockResedit}=gjWinRig(t,'synk-gg2-');
  const check=async(name,rows)=>{const appDir=path.join(dir,name),{entries}=await makeApp(appDir,rows);return ()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appDir,platform:'win32',asar,resedit:mockResedit(entries)});};
  assert.equal((await check('ok',h=>[{file:'resources\\app.asar',alg:'SHA256',value:h}]))().ok,true);
  assert.throws(await check('slash',h=>[{file:'resources/app.asar',alg:'SHA256',value:h}]),/found 0/);
  assert.throws(await check('array',h=>[{file:'resources\\app.asar',alg:'SHA256',value:[h]}]),/hash mismatch/);
  assert.throws(await check('upper',h=>[{file:'resources\\app.asar',alg:'SHA256',value:h.toUpperCase()}]),/hash mismatch/);
  assert.throws(await check('nonstring-file',h=>[{file:['resources\\app.asar'],alg:'SHA256',value:h}]),/found 0/);
});
test('GG3: macOS Info.plist ElectronAsarIntegrity 해시는 대문자면 거부한다',async t=>{
  const runtime=require('../tools/motif-node-runtime.cjs'),asar=require('@electron/asar'),plist=require('plist');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-gg3-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stage=path.join(dir,'stage'),appBundle=path.join(dir,'SYNKPlatformPreview.app'),resDir=path.join(appBundle,'Contents','Resources'),fwDir=path.join(appBundle,'Contents','Frameworks','Electron Framework.framework');
  for(const d of [stage,resDir,fwDir])fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'synk-gg3',version:'0.0.1',main:'main.cjs'}));fs.writeFileSync(path.join(stage,'main.cjs'),'module.exports=1;\n');
  const asarPath=path.join(resDir,'app.asar');await createTestAsar(asar,stage,asarPath);
  const hash=runtime.computeAsarHeaderSha256(asarPath,asar);
  fs.writeFileSync(path.join(fwDir,'Electron Framework'),makeSyntheticFuseBuffer([[48,48,48,49,49,49,48,49,49]]));
  const write=h=>fs.writeFileSync(path.join(appBundle,'Contents','Info.plist'),plist.build({ElectronAsarIntegrity:{'Resources/app.asar':{algorithm:'SHA256',hash:h}}}));
  write(hash);assert.equal(runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}).ok,true);
  write(hash.toUpperCase());assert.throws(()=>runtime.verifyPlatformAsarIntegrityAndFuses({appPath:appBundle,platform:'darwin',asar,plist}),/hash mismatch/);
});
test('GH1: 후보에 SYNKPlatformPreview.exe가 있으면 스모크는 후보 EXE 자체를 검증해 그대로 싣고, 변조 후보 EXE는 거부한다',async t=>{
  const {runtime,asar,dir,goodSlice,makeApp,mockResedit}=gjWinRig(t,'synk-gh1-');
  const candidate=path.join(dir,'candidate'),{entries}=await makeApp(candidate,h=>[{file:'resources\\app.asar',alg:'SHA256',value:h}]);
  fs.mkdirSync(path.join(candidate,'resources','motif-node'),{recursive:true});
  fs.writeFileSync(path.join(candidate,'resources','motif-node','node.exe'),'candidate node');
  fs.writeFileSync(path.join(candidate,'resources','motif-node','LICENSE'),'MIT');
  fs.mkdirSync(path.join(candidate,'resources','app.asar.unpacked','src'),{recursive:true});fs.writeFileSync(path.join(candidate,'resources','app.asar.unpacked','src','x.cjs'),'candidate unpacked');
  const native=path.join(dir,'native');fs.mkdirSync(path.join(native,'resources','motif-node'),{recursive:true});
  fs.copyFileSync(path.join(candidate,'resources','app.asar'),path.join(native,'resources','app.asar'));
  fs.writeFileSync(path.join(native,'SYNKPlatformPreview.exe'),'base exe');fs.writeFileSync(path.join(native,'resources','motif-node','node.exe'),'base node');
  const prepared=runtime.applySmokeCandidate({candidate,native,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:mockResedit(entries)});
  assert.equal(prepared.hasCandidateExe,true);
  assert.deepEqual(fs.readFileSync(path.join(native,'SYNKPlatformPreview.exe')),fs.readFileSync(path.join(candidate,'SYNKPlatformPreview.exe')),'후보 EXE를 그대로 싣는다');
  assert.equal(fs.readFileSync(path.join(native,'resources','motif-node','node.exe'),'utf8'),'candidate node');
  assert.equal(fs.readFileSync(path.join(native,'resources','app.asar.unpacked','src','x.cjs'),'utf8'),'candidate unpacked');
  // 퓨즈가 꺼진(변조 · 이전 판) 후보 EXE는 복사 전에 멈추고 native에 반쯤 덮지 않는다
  const bad=[...goodSlice];bad[4]=48;fs.writeFileSync(path.join(candidate,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([bad]));
  const native2=path.join(dir,'native2');fs.mkdirSync(path.join(native2,'resources'),{recursive:true});
  fs.writeFileSync(path.join(native2,'SYNKPlatformPreview.exe'),'base exe');
  assert.throws(()=>runtime.applySmokeCandidate({candidate,native:native2,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:mockResedit(entries)}),/EnableEmbeddedAsarIntegrityValidation/);
  assert.equal(fs.readFileSync(path.join(native2,'SYNKPlatformPreview.exe'),'utf8'),'base exe','변조 후보 EXE를 싣지 않는다');
  assert.equal(fs.existsSync(path.join(native2,'resources','motif-node')),false,'검증 실패 시 후보 리소스도 덮지 않는다');
  // ASAR 무결성 값이 후보 app.asar와 다르면 거부
  fs.writeFileSync(path.join(candidate,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([goodSlice]));
  const stale=[{...entries[0],bin:Buffer.from(JSON.stringify([{file:'resources\\app.asar',alg:'SHA256',value:'0'.repeat(64)}]))}];
  assert.throws(()=>runtime.applySmokeCandidate({candidate,native:native2,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:mockResedit(stale)}),/hash mismatch/);
  // 후보 motif-node에 허용 목록 밖 파일이 있으면 거부
  fs.writeFileSync(path.join(candidate,'resources','motif-node','extra.dll'),'unexpected');
  assert.throws(()=>runtime.applySmokeCandidate({candidate,native:native2,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:mockResedit(entries)}),/unexpected files/);
  fs.rmSync(path.join(candidate,'resources','motif-node','extra.dll'));
  // EXE 없는 ASAR 전용 후보는 베이스 EXE에 PE 무결성을 갱신하고 조립 뒤 검증까지 마친다
  const asarOnly=path.join(dir,'asar-only');fs.mkdirSync(path.join(asarOnly,'resources'),{recursive:true});
  const nativeAsarOnly=path.join(dir,'native-asar-only');fs.mkdirSync(path.join(nativeAsarOnly,'resources'),{recursive:true});
  fs.copyFileSync(path.join(candidate,'resources','app.asar'),path.join(nativeAsarOnly,'resources','app.asar'));
  fs.writeFileSync(path.join(nativeAsarOnly,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([goodSlice]));
  let peEntries=[{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from('[]')}];
  const rwResedit={NtExecutable:{from:buf=>({buf,generate:()=>buf})},NtExecutableResource:{from:()=>{const r={entries:[...peEntries],outputResource(){peEntries=r.entries;}};return r;}},Resource:{VersionInfo:{fromEntries:()=>[]}}};
  assert.equal(runtime.applySmokeCandidate({candidate:asarOnly,native:nativeAsarOnly,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:rwResedit}).hasCandidateExe,false);
  assert.equal(peEntries.length,1,'ASAR 전용 후보도 헬퍼 안에서 PE 무결성을 갱신·검증한다');
  for(const name of ['workspace-connect-smoke.cjs','workspace-connect-final-smoke.cjs']){
    const src=fs.readFileSync(path.join(__dirname,'../tools',name),'utf8');
    assert.match(src,/applySmokeCandidate\(/,name);
    assert.match(src,/candidateOwned\.has\(/,name);
  }
});

// ── Desktop v3-r3 P1 회귀: GA5 · GA6 · A2 · GA22 ──
test('GA5: deliverMotifNode는 Resources가 링크 · 정션이면 링크 너머 폴더를 지우지 않고 멈춘다',{skip:process.platform==='win32'},t=>{
  const runtime=require('../tools/motif-node-runtime.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-ga5-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const node=syntheticNodeArchive('v24.23.0','darwin','arm64'),archivePath=path.join(dir,'download',node.file);fs.mkdirSync(path.dirname(archivePath));fs.writeFileSync(archivePath,node.archive);
  const sourceDir=path.join(dir,'staged'),staged=runtime.stageBundledNodeRuntime({platform:'darwin',arch:'arm64',archivePath,destDir:sourceDir,pins:node.pins});
  const shared=path.join(dir,'shared-outside');fs.mkdirSync(path.join(shared,'motif-node'),{recursive:true});fs.writeFileSync(path.join(shared,'motif-node','keep-me.txt'),'shared');
  const appOutDir=path.join(dir,'mac'),contents=path.join(appOutDir,'SYNKPlatformPreview.app','Contents');fs.mkdirSync(contents,{recursive:true});
  fs.symlinkSync(shared,path.join(contents,'Resources'));
  assert.throws(()=>runtime.deliverMotifNode({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir,binarySha256:staged.binarySha256}),/link or junction/);
  assert.equal(fs.readFileSync(path.join(shared,'motif-node','keep-me.txt'),'utf8'),'shared','빌드 출력 밖 공유 폴더의 파일을 지우지 않는다');
  // *.app 자체가 링크여도 멈춘다
  const appOut2=path.join(dir,'mac2');fs.mkdirSync(appOut2);fs.symlinkSync(path.join(appOutDir,'SYNKPlatformPreview.app'),path.join(appOut2,'SYNKPlatformPreview.app'));
  assert.throws(()=>runtime.deliverMotifNode({appOutDir:appOut2,platform:'darwin',productFilename:'SYNKPlatformPreview',sourceDir,binarySha256:staged.binarySha256}),/link or junction/);
  assert.ok(fs.existsSync(path.join(shared,'motif-node','keep-me.txt')));
});
test('GA6: 스모크는 링크된 motif-node 폴더를 실제 폴더로 받지 않는다',{skip:process.platform==='win32'},async t=>{
  const {runtime,asar,dir,makeApp}=gjWinRig(t,'synk-ga6-');
  const outside=path.join(dir,'outside-node');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'node.exe'),'n');fs.writeFileSync(path.join(outside,'LICENSE'),'MIT');
  const candidate=path.join(dir,'candidate');fs.mkdirSync(path.join(candidate,'resources'),{recursive:true});
  fs.symlinkSync(outside,path.join(candidate,'resources','motif-node'));
  const native=path.join(dir,'native');await makeApp(native,h=>[{file:'resources\\app.asar',alg:'SHA256',value:h}]);
  assert.throws(()=>runtime.applySmokeCandidate({candidate,native,client:'messenger',basename:'SYNKPlatformPreview',asar}),/must be a real directory/);
});
test('A2 · GA22: 불완전한 플랫폼 전체 후보는 베이스의 app.asar.unpacked · motif-node를 물려받지 못하고, 핀이 있으면 Node 해시를 대조한다',async t=>{
  const {runtime,asar,dir,goodSlice,makeApp,mockResedit}=gjWinRig(t,'synk-ga22-');
  const crypto=require('node:crypto'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
  // 1) 스모크 스크립트의 베이스 복제 제외 목록: 전체 후보는 빠뜨린 폴더도 후보 소유다
  const empty=path.join(dir,'empty');fs.mkdirSync(path.join(empty,'resources'),{recursive:true});
  assert.deepEqual(runtime.smokeCandidateOwnedDirs(empty,{client:'platform',hasCandidateExe:true}).sort(),['app.asar.unpacked','motif-node']);
  assert.deepEqual(runtime.smokeCandidateOwnedDirs(empty,{client:'platform',hasCandidateExe:false}),[]);
  for(const name of ['workspace-connect-smoke.cjs','workspace-connect-final-smoke.cjs']){
    assert.match(fs.readFileSync(path.join(__dirname,'../tools',name),'utf8'),/smokeCandidateOwnedDirs\(candidate,\{client,hasCandidateExe\}\)/,name);
  }
  // 2) runtime.json에 motifNodeSha256이 적힌 후보 app.asar
  const goodNode=Buffer.from('pinned candidate node');
  const stagePinned=path.join(dir,'stage-pinned');fs.mkdirSync(stagePinned);
  fs.writeFileSync(path.join(stagePinned,'package.json'),JSON.stringify({name:'synk-ga22',version:'0.0.1',main:'main.cjs'}));fs.writeFileSync(path.join(stagePinned,'main.cjs'),'module.exports=1;\n');
  fs.writeFileSync(path.join(stagePinned,'runtime.json'),JSON.stringify({clientId:'platform',motifNodeSha256:sha(goodNode)}));
  const makePinned=async appDir=>{
    fs.mkdirSync(path.join(appDir,'resources'),{recursive:true});
    const asarPath=path.join(appDir,'resources','app.asar');await createTestAsar(asar,stagePinned,asarPath);
    const hash=runtime.computeAsarHeaderSha256(asarPath,asar);
    fs.writeFileSync(path.join(appDir,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([goodSlice]));
    return [{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from(JSON.stringify([{file:'resources\\app.asar',alg:'SHA256',value:hash}]))}];
  };
  const candidate=path.join(dir,'candidate'),entries=await makePinned(candidate);
  const native=()=>{const n=path.join(dir,'native-'+crypto.randomUUID());fs.mkdirSync(path.join(n,'resources','motif-node'),{recursive:true});fs.writeFileSync(path.join(n,'resources','motif-node','node.exe'),'stale base node');fs.writeFileSync(path.join(n,'resources','motif-node','LICENSE'),'MIT');return n;};
  const apply=n=>runtime.applySmokeCandidate({candidate,native:n,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:mockResedit(entries)});
  assert.throws(()=>apply(native()),/app\.asar\.unpacked/,'app.asar.unpacked가 없는 전체 후보는 거부');
  fs.mkdirSync(path.join(candidate,'resources','app.asar.unpacked'));
  assert.throws(()=>apply(native()),/motif-node directory is missing/,'핀이 있는데 motif-node가 없는 전체 후보는 거부');
  fs.mkdirSync(path.join(candidate,'resources','motif-node'));fs.writeFileSync(path.join(candidate,'resources','motif-node','LICENSE'),'MIT');
  fs.writeFileSync(path.join(candidate,'resources','motif-node','node.exe'),'tampered node');
  assert.throws(()=>apply(native()),/does not match runtime\.json motifNodeSha256/,'핀과 다른 후보 Node는 거부');
  fs.writeFileSync(path.join(candidate,'resources','motif-node','node.exe'),goodNode);
  const okNative=native();assert.equal(apply(okNative).hasCandidateExe,true);
  assert.deepEqual(fs.readFileSync(path.join(okNative,'resources','motif-node','node.exe')),goodNode);
  // 3) ASAR 전용 후보: 조립된 native의 낡은 베이스 Node는 runtime.json 핀에 막힌다
  const asarOnly=path.join(dir,'asar-only');fs.mkdirSync(path.join(asarOnly,'resources'),{recursive:true});
  const nativeAsarOnly=native();await createTestAsar(asar,stagePinned,path.join(nativeAsarOnly,'resources','app.asar'));
  fs.writeFileSync(path.join(nativeAsarOnly,'SYNKPlatformPreview.exe'),makeSyntheticFuseBuffer([goodSlice]));
  let peEntries=[{type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:1200,bin:Buffer.from('[]')}];
  const rwResedit={NtExecutable:{from:buf=>({buf,generate:()=>buf})},NtExecutableResource:{from:()=>{const r={entries:[...peEntries],outputResource(){peEntries=r.entries;}};return r;}},Resource:{VersionInfo:{fromEntries:()=>[]}}};
  assert.throws(()=>runtime.applySmokeCandidate({candidate:asarOnly,native:nativeAsarOnly,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:rwResedit}),/does not match runtime\.json motifNodeSha256/);
  fs.writeFileSync(path.join(nativeAsarOnly,'resources','motif-node','node.exe'),goodNode);
  assert.equal(runtime.applySmokeCandidate({candidate:asarOnly,native:nativeAsarOnly,client:'platform',basename:'SYNKPlatformPreview',asar,resedit:rwResedit}).hasCandidateExe,false);
});

// ── PC 점검 Rust N-API(pc-audit-win-x64.node) Electron ASAR 패키징 · 타깃 분리 · SHA-256 fail-closed 검증 ──
test('PC audit native addon: win32-x64 platform만 asarUnpack, .sha256은 app.asar 봉인 유지, 비-win32-x64 스테이징 제외 및 SHA-256 fail-closed',async t=>{
  const pkg=require('../tools/package.cjs');
  const buildRel=require('../tools/build-platform-release.cjs');
  const runtimeTools=require('../tools/motif-node-runtime.cjs');
  const asar=require('@electron/asar');
  const {sourceHash}=require('../tools/source-hash.cjs');

  // 1) asarUnpack 규칙: win32+x64 platform만 .node 언팩, .sha256은 어떤 타깃에서도 언팩 금지(GE4)
  for(const mode of ['development','release']){
    const winX64=pkg.configFor('platform',{mode,platform:'win32',arch:'x64'});
    assert.ok(winX64.asarUnpack.includes(pkg.PC_AUDIT_NATIVE_MODULE),mode+' win32-x64 must unpack pc-audit-win-x64.node');
    assert.equal(winX64.asarUnpack.includes(pkg.PC_AUDIT_NATIVE_SHA),false,mode+' .sha256 must stay sealed inside app.asar');
    for(const [platform,arch] of [['darwin','arm64'],['darwin','x64'],['win32','arm64']]){
      const other=pkg.configFor('platform',{mode,platform,arch});
      assert.equal(other.asarUnpack.includes(pkg.PC_AUDIT_NATIVE_MODULE),false,`${mode} ${platform}-${arch} must not unpack Windows .node`);
      assert.equal(other.asarUnpack.includes(pkg.PC_AUDIT_NATIVE_SHA),false,`${mode} ${platform}-${arch} must not unpack .sha256`);
    }
    for(const client of ['world','messenger']){
      assert.equal(pkg.configFor(client,{mode,platform:'win32',arch:'x64'}).asarUnpack,undefined);
    }
  }

  // 2) prepare() 스테이징 및 fail-closed 검증(원본 root/sourceHash 불변)
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-pc-audit-pkg-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'desktop');
  const write=(rel,data)=>{const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);};
  write('src/main.cjs',"'use strict';\n");
  for(const name of ['main.cjs','program-root.cjs'])fs.copyFileSync(path.join(__dirname,'..','src',name),path.join(root,'src',name));
  write('src/pc-audit-native.cjs',"'use strict';\n");
  const modBytes=Buffer.from('synthetic-pc-audit-win-x64-node-bytes');
  const modSha=sha256Hex(modBytes);
  write(pkg.PC_AUDIT_NATIVE_MODULE,modBytes);
  write(pkg.PC_AUDIT_NATIVE_SHA,modSha+'\n');
  for(const name of ['index.html','launcher.mjs','launcher.css'])write('renderer/'+name,'/* synthetic */\n');
  write('assets/synthetic.txt','asset');
  const initialSourceHash=sourceHash(root);

  // win32-x64 platform: SHA-256 일치 시 통과, 스테이지에 .node · .sha256 모두 포함
  const winCfg=pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}});
  assert.equal(fs.existsSync(path.join(winCfg.directories.app,pkg.PC_AUDIT_NATIVE_MODULE)),true);
  assert.equal(fs.existsSync(path.join(winCfg.directories.app,pkg.PC_AUDIT_NATIVE_SHA)),true);

  // GA2: platform/arch를 생략한 prepare()도 configFor()와 동일하게 win32/x64 기본값으로 검증·보존한다
  const defaultCfg=pkg.prepare('platform',{mode:'development'},{desktopRoot:root,verifyRenderer:()=>{}});
  assert.ok(defaultCfg.asarUnpack.includes(pkg.PC_AUDIT_NATIVE_MODULE));
  assert.equal(fs.existsSync(path.join(defaultCfg.directories.app,pkg.PC_AUDIT_NATIVE_MODULE)),true);

  // darwin arm64/x64 · win32 arm64 · world: 스테이지에서 Windows .node 제외, 원본과 sourceHash 유지
  for(const [client,platform,arch] of [['platform','darwin','arm64'],['platform','darwin','x64'],['platform','win32','arm64'],['world','win32','x64']]){
    const cfg=pkg.prepare(client,{mode:'development',platform,arch},{desktopRoot:root,verifyRenderer:()=>{}});
    assert.equal(fs.existsSync(path.join(cfg.directories.app,pkg.PC_AUDIT_NATIVE_MODULE)),false,`${client} ${platform}-${arch} stage must exclude Windows .node`);
  }
  assert.equal(sourceHash(root),initialSourceHash,'non-target pruning must not mutate source root or sourceHash');

  // GA1: stage/src/native가 심볼릭 링크/정션이면 삭제 전에 예외를 던지고 원본 .node를 절대 지우지 않는다
  const outsideNative=path.join(dir,'outside-native');
  fs.mkdirSync(outsideNative,{recursive:true});
  const outsideMod=path.join(outsideNative,'pc-audit-win-x64.node');
  fs.writeFileSync(outsideMod,modBytes);
  const linkedStage=path.join(dir,'linked-stage');
  fs.mkdirSync(path.join(linkedStage,'src'),{recursive:true});
  fs.symlinkSync(outsideNative,path.join(linkedStage,'src','native'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>pkg.pruneNonTargetPcAuditNative(linkedStage,{clientId:'platform',platform:'darwin',arch:'arm64'}),/real directory|link or junction/);
  assert.equal(fs.existsSync(outsideMod),true,'linked target .node must never be deleted');

  // 변조된 .node · 잘못된 .sha256 · 누락된 .node는 win32-x64(기본값 포함) platform prepare()에서 fail-closed 거부
  write(pkg.PC_AUDIT_NATIVE_MODULE,Buffer.from('tampered-node-bytes'));
  assert.throws(()=>pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}}),/SHA-256 mismatch/);
  assert.throws(()=>pkg.prepare('platform',{mode:'development'},{desktopRoot:root,verifyRenderer:()=>{}}),/SHA-256 mismatch/);
  write(pkg.PC_AUDIT_NATIVE_MODULE,modBytes);
  write(pkg.PC_AUDIT_NATIVE_SHA,'not-hex\n');
  assert.throws(()=>pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}}),/SHA-256 pin is invalid/);
  write(pkg.PC_AUDIT_NATIVE_SHA,modSha+'\n');
  fs.unlinkSync(path.join(root,pkg.PC_AUDIT_NATIVE_MODULE));
  assert.throws(()=>pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}}),/native module is missing/);
  write(pkg.PC_AUDIT_NATIVE_MODULE,modBytes);

  // 3) build-platform-release.cjs prepareTargetPcAuditNative · verifyDeliveredPcAuditNative · 실제 저장소 검증
  const frozenOut=path.join(dir,'frozen');
  const def={schemaVersion:1,product:'platform',channel:'preview',version:'0.4.9',releaseId:'platform-preview-0.4.9',buildId:'20261209.1',manifestUrl:'https://synk.im/desktop/releases/preview.json'};
  freeze({source:root,output:frozenOut,definition:def});
  const winStage=path.join(dir,'stage-win'),macStage=path.join(dir,'stage-mac');
  fs.cpSync(path.join(frozenOut,'source'),winStage,{recursive:true});
  fs.cpSync(path.join(frozenOut,'source'),macStage,{recursive:true});
  const winRes=buildRel.prepareTargetPcAuditNative(winStage,{platform:'win32',arch:'x64'});
  assert.deepEqual(winRes,{verified:true,sha256:modSha});
  assert.equal(fs.existsSync(path.join(winStage,pkg.PC_AUDIT_NATIVE_MODULE)),true);
  const macRes=buildRel.prepareTargetPcAuditNative(macStage,{platform:'darwin',arch:'arm64'});
  assert.deepEqual(macRes,{verified:false,sha256:null});
  assert.equal(fs.existsSync(path.join(macStage,pkg.PC_AUDIT_NATIVE_MODULE)),false);
  assert.equal(validateSnapshot(frozenOut).sourceHash,sourceHash(path.join(frozenOut,'source')),'frozen snapshot remains intact');

  // 변조된 winStage는 fail-closed
  fs.writeFileSync(path.join(winStage,pkg.PC_AUDIT_NATIVE_MODULE),'corrupted');
  assert.throws(()=>buildRel.prepareTargetPcAuditNative(winStage,{platform:'win32',arch:'x64'}),/SHA-256 mismatch/);

  // 4) CA2 · A1 · A2: guardPcAuditNative 및 verifyDeliveredPcAuditNative(null/''/undefined fail-closed + app.asar 봉인 .sha256 삼중 대조)
  const appOut=path.join(dir,'delivered');
  const resDir=path.join(appOut,'resources');
  const unpackedNative=path.join(resDir,'app.asar.unpacked','src','native');
  fs.mkdirSync(unpackedNative,{recursive:true});
  fs.writeFileSync(path.join(unpackedNative,'pc-audit-win-x64.node'),modBytes);

  // 경량 디렉터리(app.asar 없음): 정상 해시 통과, null(미동봉인데 .node 존재) · '' · undefined 모두 fail-closed
  assert.equal(runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:resDir,platform:'win32',arch:'x64',expectedSha256:modSha}).verified,true);
  assert.throws(()=>runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:resDir,platform:'win32',arch:'x64',expectedSha256:null}),/without an expected SHA-256 pin/);
  assert.throws(()=>runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:resDir,platform:'win32',arch:'x64',expectedSha256:''}),/invalid expected SHA-256/);
  assert.throws(()=>runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:resDir,platform:'win32',arch:'x64'}),/invalid expected SHA-256/);
  assert.throws(()=>runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:resDir,platform:'darwin',arch:'arm64'}),/Non-Windows-x64/);

  // null(명시 미동봉) + 언팩된 .node 부재 시에만 정상 통과
  const emptyRes=path.join(dir,'empty-delivered','resources');
  fs.mkdirSync(emptyRes,{recursive:true});
  assert.deepEqual(runtimeTools.verifyDeliveredPcAuditNative({resourcesDir:emptyRes,platform:'win32',arch:'x64',expectedSha256:null}),{verified:false,sha256:null});

  // 실제 app.asar 생성: 봉인된 .sha256 + expectedSha256 + 언팩된 .node 삼중 대조
  const asarSrc=path.join(dir,'asar-src');
  fs.mkdirSync(path.join(asarSrc,'src','native'),{recursive:true});
  fs.writeFileSync(path.join(asarSrc,'package.json'),JSON.stringify({name:'synk-pc-audit-test',version:'0.0.1',main:'src/main.cjs'}));
  fs.writeFileSync(path.join(asarSrc,'src','main.cjs'),'module.exports=1;\n');
  fs.writeFileSync(path.join(asarSrc,'src','native','pc-audit-win-x64.sha256'),modSha+'\n');
  const asarPath=path.join(resDir,'app.asar');
  await createTestAsar(asar,asarSrc,asarPath);

  const guardedCfg=pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}});
  const pcGuard=pkg.guardPcAuditNative(guardedCfg,{platform:'win32',arch:'x64'},{asar});
  assert.throws(()=>pcGuard.verifyBuilt(),/never verified/);
  const hookCtx={appOutDir:appOut,packager:{appInfo:{productFilename:'SYNKPlatformPreview'}}};
  await guardedCfg.afterPack(hookCtx);
  await guardedCfg.afterSign(hookCtx);
  const builtResults=pcGuard.verifyBuilt();
  assert.equal(builtResults.length,1);
  assert.equal(builtResults[0].verified,true);
  assert.equal(builtResults[0].sha256,modSha);

  // prepare()를 거치지 않은 config에 guardPcAuditNative를 걸면 pin 누락으로 fail-closed
  assert.throws(()=>pkg.guardPcAuditNative({executableName:'SYNKPlatformPreview'},{platform:'win32',arch:'x64'}),/pin is missing/);

  // 봉인된 app.asar 안의 .sha256이 언팩된 .node/expectedSha256과 다르면 삼중 대조에서 거부
  fs.writeFileSync(path.join(asarSrc,'src','native','pc-audit-win-x64.sha256'),'0'.repeat(64)+'\n');
  await createTestAsar(asar,asarSrc,asarPath);
  assert.throws(()=>pcGuard.verifyBuilt(),/Sealed app\.asar pc-audit SHA-256 pin differs/);
  fs.writeFileSync(path.join(asarSrc,'src','native','pc-audit-win-x64.sha256'),modSha+'\n');
  await createTestAsar(asar,asarSrc,asarPath);

  // .sha256이 언팩되면 거부(GE4), .node가 변조되면 거부
  fs.writeFileSync(path.join(unpackedNative,'pc-audit-win-x64.sha256'),modSha+'\n');
  await assert.rejects(guardedCfg.afterSign(hookCtx),/sealed inside app\.asar/);
  fs.unlinkSync(path.join(unpackedNative,'pc-audit-win-x64.sha256'));
  fs.writeFileSync(path.join(unpackedNative,'pc-audit-win-x64.node'),'tampered');
  await assert.rejects(guardedCfg.afterSign(hookCtx),/SHA-256 mismatch/);
  assert.throws(()=>pcGuard.verifyBuilt(),/SHA-256 mismatch/);

  // 실제 저장소 desktop/의 pc-audit-win-x64.node + .sha256 검증 통과
  const realCheck=pkg.verifyPcAuditNative(path.resolve(__dirname,'..'),{required:true});
  assert.equal(realCheck.verified,true);
  assert.match(realCheck.sha256,/^[a-f0-9]{64}$/);
});
// ── 가게 숏폼 공식 LGPL FFmpeg 자동 동봉(GF1 · GE1 · 12-09): 합성 ZIP(stored · deflate · ZIP64)으로 준비 · 검증 · 전달 · 빌드 연결을 본다 ──
const SF_FFMPEG=Buffer.from('MZ synthetic ffmpeg '+'x'.repeat(4096)),SF_FFPROBE=Buffer.from('MZ synthetic ffprobe '+'y'.repeat(2048)),SF_LICENSE=Buffer.from('GNU LESSER GENERAL PUBLIC LICENSE synthetic');
const SF_FILE='ffmpeg-n9.9.9-synthetic-win64-lgpl-9.9.zip',SF_VERSION='9.9.9-20991231';
// 최소 ZIP 작성기: entries=[{name,data,method,mode,flags,dir,crc}], 로컬 헤더(14)와 중앙 디렉터리(16)에 실제 CRC-32를 적는다(GA12, crc로 덮어쓰기). zip64면 EOCD 칸을 0xffff · 0xffffffff로 두고 ZIP64 레코드 · 로케이터를 단다
function sfZip(entries,{zip64=false}={}){
  const zlib=require('node:zlib'),locals=[],centrals=[];let offset=0;
  for(const e of entries){
    const name=Buffer.from(e.name),raw=e.data||Buffer.alloc(0),method=e.method??8,data=method===8?zlib.deflateRawSync(raw):raw,crc=e.crc??zlib.crc32(raw),flags=e.flags||0,hasDesc=(flags&8)!==0;
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(method,8);local.writeUInt32LE(e.localCrc??(hasDesc?0:crc),14);local.writeUInt32LE(hasDesc?0:data.length,18);local.writeUInt32LE(hasDesc?0:raw.length,22);local.writeUInt16LE(name.length,26);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE((3<<8)|20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(e.centralFlags??flags,8);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(((e.mode??(e.dir?0o040755:0o100644))*65536)>>>0,38);central.writeUInt32LE(offset,42);
    locals.push(local,name,data);centrals.push(central,name);offset+=30+name.length+data.length;
    if(hasDesc&&!e.omitDescriptor){
      const desc=Buffer.alloc(16);desc.writeUInt32LE(0x08074b50,0);desc.writeUInt32LE(e.descriptorCrc??crc,4);desc.writeUInt32LE(e.descriptorComp??data.length,8);desc.writeUInt32LE(e.descriptorSize??raw.length,12);
      locals.push(desc);offset+=16;
    }
  }
  const directory=Buffer.concat(centrals),eocd=Buffer.alloc(22);eocd.writeUInt32LE(0x06054b50,0);
  if(!zip64){eocd.writeUInt16LE(entries.length,8);eocd.writeUInt16LE(entries.length,10);eocd.writeUInt32LE(directory.length,12);eocd.writeUInt32LE(offset,16);return Buffer.concat([...locals,directory,eocd]);}
  const record=Buffer.alloc(56),locator=Buffer.alloc(20);
  record.writeUInt32LE(0x06064b50,0);record.writeBigUInt64LE(44n,4);record.writeUInt16LE(45,12);record.writeUInt16LE(45,14);record.writeBigUInt64LE(BigInt(entries.length),24);record.writeBigUInt64LE(BigInt(entries.length),32);record.writeBigUInt64LE(BigInt(directory.length),40);record.writeBigUInt64LE(BigInt(offset),48);
  locator.writeUInt32LE(0x07064b50,0);locator.writeBigUInt64LE(BigInt(offset+directory.length),8);locator.writeUInt32LE(1,16);
  eocd.writeUInt16LE(0xffff,8);eocd.writeUInt16LE(0xffff,10);eocd.writeUInt32LE(0xffffffff,12);eocd.writeUInt32LE(0xffffffff,16);
  return Buffer.concat([...locals,directory,record,locator,eocd]);
}
function sfEntries({method=8,extra=[]}={}){const top=SF_FILE.replace(/\.zip$/,'');return [{name:top+'/',dir:true},{name:top+'/bin/ffmpeg.exe',data:SF_FFMPEG,method},{name:top+'/bin/ffprobe.exe',data:SF_FFPROBE,method},{name:top+'/bin/ffplay.exe',data:Buffer.from('not shipped'),method},{name:top+'/LICENSE.txt',data:SF_LICENSE,method},...extra.map(e=>({...e,name:top+'/'+e.name}))];}
// 합성 아카이브를 새 폴더에 핀 이름으로 쓰고, 그 바이트에 맞춘 핀을 돌려준다(override로 핀 값 바꾸기)
function sfArchive(t,{entries=sfEntries(),zip64=false,override={}}={}){
  const dir=fs.mkdtempSync(path.join(realTmp(),'synk-shortform-zip-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const archive=sfZip(entries,{zip64}),file=path.join(dir,SF_FILE);fs.writeFileSync(file,archive);
  const pin={file:SF_FILE,url:'https://example.invalid/releases/download/synthetic/'+SF_FILE,sha256:sha256Hex(archive),format:'zip',ffmpegSha256:sha256Hex(SF_FFMPEG),ffprobeSha256:sha256Hex(SF_FFPROBE),licenseFile:'LICENSE.txt',licenseSha256:sha256Hex(SF_LICENSE),licenses:['LGPL','OpenH264'],...override};
  for(const key of Object.keys(pin))if(pin[key]===undefined)delete pin[key];
  return {dir,file,archive,pins:{'win32-x64':pin},version:SF_VERSION};
}
const sfTmp=t=>{const dir=fs.mkdtempSync(path.join(realTmp(),'synk-shortform-stage-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const sfRuntime=()=>require('../tools/shortform-ffmpeg-runtime.cjs');
// macOS 2단계: GitHub Actions 공식 빌드와 같은 꼴(shortform-ffmpeg-<판>-darwin-<arch>/bin/ffmpeg · bin/ffprobe · LICENSE.txt, 확장자 없음)의 합성 ZIP
const SF_MAC_FFMPEG=Buffer.from('\xcf\xfa\xed\xfe synthetic mac ffmpeg '+'m'.repeat(3000),'latin1'),SF_MAC_FFPROBE=Buffer.from('\xcf\xfa\xed\xfe synthetic mac ffprobe '+'p'.repeat(1500),'latin1');
const SF_MAC_LICENSE=Buffer.from('This package is free software; you can redistribute it under the terms of the GNU Lesser General Public\nLicense version 2.1 (synthetic)');
// GC2: 두 아키텍처의 합성 바이너리는 실제 배포본처럼 바이트가 서로 다르다
const sfMacBytes=arch=>arch==='arm64'?[SF_MAC_FFMPEG,SF_MAC_FFPROBE]:[Buffer.concat([SF_MAC_FFMPEG,Buffer.from(' '+arch)]),Buffer.concat([SF_MAC_FFPROBE,Buffer.from(' '+arch)])];
function sfMacArchive(t,arch,{extra=[],override={},version='8.1.4-20261209'}={}){
  const file='shortform-ffmpeg-8.1.4-darwin-'+arch+'.zip',top=file.replace(/\.zip$/,''),[ffmpegBytes,ffprobeBytes]=sfMacBytes(arch);
  const entries=[{name:top+'/',dir:true},{name:top+'/bin/',dir:true},{name:top+'/bin/ffmpeg',data:ffmpegBytes,mode:0o100755},{name:top+'/bin/ffprobe',data:ffprobeBytes,mode:0o100755},{name:top+'/bin/ffplay',data:Buffer.from('not shipped'),mode:0o100755},{name:top+'/LICENSE.txt',data:SF_MAC_LICENSE},...extra.map(e=>({...e,name:top+'/'+e.name}))];
  const dir=fs.mkdtempSync(path.join(realTmp(),'synk-shortform-mac-zip-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const archive=sfZip(entries),zip=path.join(dir,file);fs.writeFileSync(zip,archive);
  const pin={version,releaseTag:'shortform-ffmpeg-macos-8.1.4',file,url:'https://example.invalid/releases/download/shortform-ffmpeg-macos-8.1.4/'+file,sha256:sha256Hex(archive),format:'zip',ffmpegSha256:sha256Hex(ffmpegBytes),ffprobeSha256:sha256Hex(ffprobeBytes),licenseFile:'LICENSE.txt',licenseSha256:sha256Hex(SF_MAC_LICENSE),licenses:['LGPL','OpenH264'],...override};
  for(const key of Object.keys(pin))if(pin[key]===undefined)delete pin[key];
  return {dir,file:zip,archive,pins:{['darwin-'+arch]:pin},version:SF_VERSION};
}

test('숏폼 FFmpeg: 서명된 핀과 같은 공식 아카이브(stored · deflate · ZIP64)에서 세 파일만 꺼내 pin.json과 함께 준비하고 trust=pin으로 검증한다',t=>{
  const rt=sfRuntime();
  // macOS 2단계: win32-x64 · darwin-arm64 · darwin-x64만 대상이다
  for(const [platform,arch] of [['win32','x64'],['darwin','arm64'],['darwin','x64']])assert.equal(rt.isShortformFfmpegTarget({platform,arch}),true,platform+'-'+arch);
  for(const [platform,arch,clientId] of [['win32','arm64','platform'],['linux','x64','platform'],['win32','x64','world'],['darwin','arm64','world']])assert.equal(rt.isShortformFfmpegTarget({clientId,platform,arch}),false,clientId+' '+platform+'-'+arch);
  for(const [method,zip64] of [[0,false],[8,false],[8,true]]){
    const a=sfArchive(t,{entries:sfEntries({method}),zip64}),dest=path.join(sfTmp(t),'ff');
    const staged=rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
    assert.deepEqual(fs.readdirSync(dest).sort(),['LICENSE.txt','ffmpeg.exe','ffprobe.exe','pin.json'],'ffplay 등 다른 항목은 꺼내지 않는다');
    assert.deepEqual(fs.readFileSync(path.join(dest,'ffmpeg.exe')),SF_FFMPEG);
    const manifest=JSON.parse(fs.readFileSync(path.join(dest,'pin.json'),'utf8'));
    assert.deepEqual(manifest,{schemaVersion:1,version:SF_VERSION,platform:'win32',arch:'x64',archive:SF_FILE,archiveSha256:a.pins['win32-x64'].sha256,ffmpeg:sha256Hex(SF_FFMPEG),ffprobe:sha256Hex(SF_FFPROBE),licenses:['LGPL','OpenH264'],licenseFiles:{'LICENSE.txt':sha256Hex(SF_LICENSE)}});
    assert.deepEqual(staged.manifest,manifest);
    const bundle=rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version});
    assert.equal(bundle.trust,'pin',method+' '+zip64);
    assert.deepEqual({ffmpeg:bundle.ffmpegSha256,ffprobe:bundle.ffprobeSha256,licenses:bundle.licenses,licenseFiles:bundle.licenseFiles,libs:bundle.libs},{ffmpeg:sha256Hex(SF_FFMPEG),ffprobe:sha256Hex(SF_FFPROBE),licenses:['LGPL','OpenH264'],licenseFiles:{'LICENSE.txt':sha256Hex(SF_LICENSE)},libs:{}});
    assert.equal(rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version,archivePath:a.file}).trust,'pin');
  }
  // 핀에 바이너리 해시가 없으면 pin.json 자기 증명뿐이라 릴리스(required)는 거절하고, 공식 아카이브 재추출 · 외부 기대값이 있으면 받는다
  const loose=sfArchive(t,{override:{ffmpegSha256:undefined,ffprobeSha256:undefined,licenseSha256:undefined}}),dest=path.join(sfTmp(t),'ff');
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:loose.file,destDir:dest,pins:loose.pins,version:loose.version});
  const resolve=extra=>rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,pins:loose.pins,version:loose.version,...extra});
  assert.equal(resolve({}).trust,'manifest');
  assert.throws(()=>resolve({required:true}),/external reference/);
  assert.equal(resolve({required:true,archivePath:loose.file}).trust,'archive');
  assert.equal(resolve({required:true,expectedPins:{ffmpeg:sha256Hex(SF_FFMPEG),ffprobe:sha256Hex(SF_FFPROBE),licenseFiles:{'LICENSE.txt':sha256Hex(SF_LICENSE)}}}).trust,'expected');
  assert.throws(()=>resolve({expectedPins:{ffmpeg:sha256Hex(SF_FFMPEG),ffprobe:sha256Hex(SF_FFPROBE),licenseFiles:{'LICENSE.txt':'e'.repeat(64)}}}),/license files do not match the expected external pins/);
  assert.throws(()=>resolve({expectedPins:{ffmpeg:'e'.repeat(64),ffprobe:sha256Hex(SF_FFPROBE)}}),/expected external pins/);
  // 개발 저장소 기본 자리(build/shortform-ffmpeg → .stage/shortform-ffmpeg/win32-x64)를 차례로 찾고, 없으면 null · required면 예외
  const root=sfTmp(t);
  assert.equal(rt.resolveShortformFfmpegBundle({root,platform:'win32',arch:'x64',pins:loose.pins,version:loose.version}),null);
  assert.throws(()=>rt.resolveShortformFfmpegBundle({root,platform:'win32',arch:'x64',required:true,pins:loose.pins,version:loose.version}),/must bundle the verified shortform FFmpeg/);
  assert.throws(()=>rt.resolveShortformFfmpegBundle({root,platform:'win32',arch:'x64',dir:path.join(root,'nope'),pins:loose.pins,version:loose.version}),/does not exist/);
  fs.mkdirSync(path.join(root,'.stage','shortform-ffmpeg'),{recursive:true});fs.cpSync(dest,path.join(root,'.stage','shortform-ffmpeg','win32-x64'),{recursive:true});
  assert.equal(rt.resolveShortformFfmpegBundle({root,platform:'win32',arch:'x64',pins:loose.pins,version:loose.version}).dir,path.join(root,'.stage','shortform-ffmpeg','win32-x64'));
});

test('숏폼 FFmpeg: 아카이브 · 바이너리 · 라이선스 해시 불일치, 링크 · 중복 · 암호화 · 다른 압축 항목, 비어 있지 않은 준비 폴더는 거절한다',t=>{
  const rt=sfRuntime(),top=SF_FILE.replace(/\.zip$/,'');
  const stage=(a,dest=path.join(sfTmp(t),'ff'))=>rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
  const ok=sfArchive(t);
  fs.appendFileSync(ok.file,'x');assert.throws(()=>stage(ok),/archive digest differs from the signed pin/);
  assert.throws(()=>stage(sfArchive(t,{override:{ffmpegSha256:'e'.repeat(64)}})),/ffmpeg digest differs from the signed pin/);
  assert.throws(()=>stage(sfArchive(t,{override:{ffprobeSha256:'e'.repeat(64)}})),/ffprobe digest differs from the signed pin/);
  assert.throws(()=>stage(sfArchive(t,{override:{licenseSha256:'e'.repeat(64)}})),/license digest differs from the signed pin/);
  const swap=(name,change)=>sfEntries().map(e=>e.name===top+'/'+name?{...e,...change}:e);
  assert.throws(()=>stage(sfArchive(t,{entries:swap('bin/ffmpeg.exe',{mode:0o120777})})),/must not be a link/);
  assert.throws(()=>stage(sfArchive(t,{entries:swap('LICENSE.txt',{flags:1})})),/must not be encrypted/);
  assert.throws(()=>stage(sfArchive(t,{entries:swap('bin/ffprobe.exe',{method:12})})),/compression/);
  assert.throws(()=>stage(sfArchive(t,{entries:sfEntries({extra:[{name:'bin/ffmpeg.exe',data:Buffer.from('second copy')}]})})),/exactly one .*bin\/ffmpeg\.exe/);
  assert.throws(()=>stage(sfArchive(t,{entries:sfEntries().filter(e=>!e.name.endsWith('/LICENSE.txt'))})),/exactly one .*LICENSE\.txt/);
  // 아카이브 이름이 핀과 다르면(같은 바이트라도) 쓰지 않는다
  const renamed=sfArchive(t),other=path.join(renamed.dir,'renamed.zip');fs.renameSync(renamed.file,other);
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:other,destDir:path.join(sfTmp(t),'ff'),pins:renamed.pins,version:renamed.version}),/name differs from the pin/);
  // 준비 폴더는 비어 있는 실제 폴더여야 한다
  const busy=path.join(sfTmp(t),'busy');fs.mkdirSync(busy);fs.writeFileSync(path.join(busy,'leftover.exe'),'old');
  assert.throws(()=>stage(sfArchive(t),busy),/must be empty/);
  assert.equal(fs.readFileSync(path.join(busy,'leftover.exe'),'utf8'),'old');
  // win32-x64 · darwin-arm64 · darwin-x64만 준비하고, 대상이어도 그 대상의 핀이 없으면 멈춘다
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'win32',arch:'arm64',archivePath:ok.file,destDir:path.join(sfTmp(t),'ff'),pins:ok.pins,version:ok.version}),/supports win32-x64, darwin-arm64 and darwin-x64 only/);
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:ok.file,destDir:path.join(sfTmp(t),'ff'),pins:ok.pins,version:ok.version}),/No pinned shortform FFmpeg archive for this target/);
});

test('숏폼 FFmpeg: 준비 뒤 폴더의 바이너리 · pin.json 바꿔치기 · 예상 외 파일은 resolve가 거절한다',t=>{
  const rt=sfRuntime(),a=sfArchive(t);
  const fresh=()=>{const dest=path.join(sfTmp(t),'ff');rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});return dest;};
  const resolve=(dir,extra={})=>rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir,required:true,pins:a.pins,version:a.version,...extra});
  const tampered=fresh();fs.appendFileSync(path.join(tampered,'ffmpeg.exe'),'patched');
  assert.throws(()=>resolve(tampered),/ffmpeg\.exe does not match pin\.json/);
  // 바이너리와 pin.json을 함께 바꿔도 서명된 핀이 막는다
  const forged=fresh(),evil=Buffer.from('MZ forged ffmpeg');fs.writeFileSync(path.join(forged,'ffmpeg.exe'),evil);
  const manifest=JSON.parse(fs.readFileSync(path.join(forged,'pin.json'),'utf8'));fs.writeFileSync(path.join(forged,'pin.json'),JSON.stringify({...manifest,ffmpeg:sha256Hex(evil)}));
  assert.throws(()=>resolve(forged),/differs from the signed pin/);
  const extra=fresh();fs.writeFileSync(path.join(extra,'ffplay.exe'),'unexpected');
  assert.throws(()=>resolve(extra),/unexpected file: ffplay\.exe/);
  const license=fresh();fs.appendFileSync(path.join(license,'LICENSE.txt'),'edited');
  assert.throws(()=>resolve(license),/license files do not match pin\.json/);
  assert.throws(()=>resolve(fresh(),{arch:'arm64'}),/arch does not match/);
  assert.throws(()=>resolve(fresh(),{version:'1.0.0-20000101'}),/version differs/);
  assert.throws(()=>resolve(fresh(),{pins:{'win32-x64':{...a.pins['win32-x64'],sha256:'e'.repeat(64)}}}),/not staged from the pinned official archive/);
});

test('숏폼 FFmpeg: deliverShortformFfmpeg는 resources/shortform-ffmpeg에 pin.json 없이 직접 복사 · 대조하고, 검증은 예상 외 파일 · 변조를 거절한다',t=>{
  const rt=sfRuntime(),a=sfArchive(t),dest=path.join(sfTmp(t),'ff');
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
  const source=rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version});
  const appOutDir=path.join(sfTmp(t),'win-unpacked'),resources=path.join(appOutDir,'resources'),target=path.join(resources,'shortform-ffmpeg');
  fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,'stale.dll'),'old build leftover');
  rt.deliverShortformFfmpeg({appOutDir,platform:'win32',productFilename:'SYNKPlatformPreview',source});
  assert.deepEqual(fs.readdirSync(target).sort(),['LICENSE.txt','ffmpeg.exe','ffprobe.exe'],'pin.json · 남은 파일은 싣지 않는다');
  const verify=()=>rt.verifyDeliveredShortformFfmpeg({resourcesDir:resources,platform:'win32',ffmpegSha256:source.ffmpegSha256,ffprobeSha256:source.ffprobeSha256,licenseFiles:source.licenseFiles,libs:source.libs});
  assert.equal(verify().target,target);
  fs.writeFileSync(path.join(target,'pin.json'),'{}');assert.throws(verify,/unexpected file: pin\.json/);fs.rmSync(path.join(target,'pin.json'));
  fs.writeFileSync(path.join(target,'avcodec-62.dll'),'unpinned');assert.throws(verify,/unexpected file: avcodec-62\.dll/);fs.rmSync(path.join(target,'avcodec-62.dll'));
  fs.appendFileSync(path.join(target,'ffprobe.exe'),'resigned');assert.throws(verify,/ffprobe\.exe does not match runtime\.json/);
  fs.rmSync(path.join(target,'LICENSE.txt'));assert.throws(verify,/license text is missing|LICENSE\.txt is missing/);
  // 준비 폴더 원본이 바뀌었으면 복사하지 않는다
  fs.appendFileSync(path.join(dest,'ffmpeg.exe'),'swapped');
  assert.throws(()=>rt.deliverShortformFfmpeg({appOutDir,platform:'win32',source}),/ffmpeg\.exe changed after staging/);
});

test('숏폼 FFmpeg: deliverShortformFfmpeg는 resources가 링크면 링크(Windows는 정션)면 링크 너머를 지우지 않고 멈춘다',t=>{
  const rt=sfRuntime(),a=sfArchive(t),dest=path.join(sfTmp(t),'ff');
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
  const source=rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version});
  const work=sfTmp(t),outside=path.join(work,'outside'),appOutDir=path.join(work,'win-unpacked');
  fs.mkdirSync(path.join(outside,'shortform-ffmpeg'),{recursive:true});fs.writeFileSync(path.join(outside,'shortform-ffmpeg','keep.txt'),'keep');
  fs.mkdirSync(appOutDir);fs.symlinkSync(outside,path.join(appOutDir,'resources'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>rt.deliverShortformFfmpeg({appOutDir,platform:'win32',source}),/contains a link/);
  assert.equal(fs.readFileSync(path.join(outside,'shortform-ffmpeg','keep.txt'),'utf8'),'keep');
});

test('숏폼 FFmpeg: prepareReleaseShortformFfmpeg는 win32-x64에서 공식 핀 주소를 out 아래로 내려받아 검증하고, 우회 옵션 · 다른 대상 옵션은 거절한다',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs');
  const a=sfArchive(t),root=sfTmp(t),calls=[];
  const downloader=async(url,dest)=>{calls.push({url,dest});fs.writeFileSync(dest,a.archive);};
  const out=path.join(root,'out');fs.mkdirSync(out);
  const bundle=await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out,downloader,root,pins:a.pins,version:a.version});
  assert.deepEqual(calls.map(c=>c.url),[a.pins['win32-x64'].url]);
  // GA5: 내려받기는 같은 폴더의 배타적 .part 임시 파일로 받고, 핀 대조 뒤에만 핀 이름으로 rename한다
  assert.equal(path.dirname(calls[0].dest),path.join(out,'shortform-ffmpeg-archive'));
  const partPrefix='.'+SF_FILE+'.'+process.pid+'.',partName=path.basename(calls[0].dest);
  assert.ok(partName.startsWith(partPrefix)&&/^[a-f0-9]{12}\.part$/.test(partName.slice(partPrefix.length)),partName);
  assert.deepEqual(fs.readdirSync(path.join(out,'shortform-ffmpeg-archive')),[SF_FILE],'.part는 남지 않는다');
  assert.equal(bundle.dir,path.join(out,'shortform-ffmpeg'));assert.equal(bundle.trust,'pin');
  assert.deepEqual(fs.readdirSync(bundle.dir).sort(),['LICENSE.txt','ffmpeg.exe','ffprobe.exe','pin.json']);
  // 내려받은 바이트가 핀과 다르면 멈추고 준비 폴더를 만들지 않는다
  const bad=path.join(root,'bad');fs.mkdirSync(bad);
  await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:bad,root,pins:a.pins,version:a.version,downloader:async(url,dest)=>fs.writeFileSync(dest,Buffer.concat([a.archive,Buffer.from('x')]))}),/archive digest differs/);
  assert.equal(fs.existsSync(path.join(bad,'shortform-ffmpeg')),false);
  // 우회 옵션은 값과 무관하게 거절한다(fail-closed)
  for(const value of ['true','false',''])await assert.rejects(prepareReleaseShortformFfmpeg({allowMissingShortformFfmpeg:value},{platform:'win32',arch:'x64',out:path.join(root,'skip'),root,pins:a.pins,version:a.version,downloader}),/no option to skip/);
  // 비대상(win32-arm64 등)은 싣지 않고(null), 숏폼 옵션을 주면 멈춘다(darwin-arm64 · darwin-x64는 macOS 2단계부터 대상이다)
  const before=calls.length;
  assert.equal(await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'arm64',out:path.join(root,'arm'),root,pins:a.pins,version:a.version,downloader}),null);
  await assert.rejects(prepareReleaseShortformFfmpeg({shortformFfmpegDir:bundle.dir},{platform:'win32',arch:'arm64',out:path.join(root,'arm'),root,pins:a.pins,version:a.version,downloader}),/supports win32-x64 only on Windows \(macOS: darwin-arm64 and darwin-x64\)$/);
  await assert.rejects(prepareReleaseShortformFfmpeg({shortformFfmpegArchive:a.file},{platform:'linux',arch:'x64',out:path.join(root,'linux'),root,pins:a.pins,version:a.version,downloader}),/supports win32-x64 only on Windows \(macOS: darwin-arm64 and darwin-x64\)$/);
  // 이미 준비한 폴더(--shortform-ffmpeg-dir)나 기본 build/shortform-ffmpeg가 있으면 내려받지 않고 검증한다
  const reuse=await prepareReleaseShortformFfmpeg({shortformFfmpegDir:bundle.dir,shortformFfmpegArchive:path.join(out,'shortform-ffmpeg-archive',SF_FILE)},{platform:'win32',arch:'x64',out:path.join(root,'reuse'),root,pins:a.pins,version:a.version,downloader});
  assert.equal(reuse.ffmpegSha256,bundle.ffmpegSha256);assert.equal(reuse.trust,'pin');
  fs.cpSync(bundle.dir,path.join(root,'build','shortform-ffmpeg'),{recursive:true});
  assert.equal((await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:path.join(root,'staged'),root,pins:a.pins,version:a.version,downloader})).dir,path.join(root,'build','shortform-ffmpeg'));
  fs.appendFileSync(path.join(root,'build','shortform-ffmpeg','ffprobe.exe'),'x');
  await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:path.join(root,'staged2'),root,pins:a.pins,version:a.version,downloader}),/does not match pin\.json/);
  assert.equal(calls.length,before);
  // buildTarget은 out 생성 직후 같은 try 안에서 준비하고, runtime.json 봉인 · afterPack 전달 · 빌드 뒤 대조에 연결한다
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/shortformFfmpeg=await prepareReleaseShortformFfmpeg\(options/);
  assert.match(src,/shortformRuntime\(\)\.deliverShortformFfmpeg\(\{appOutDir:context\.appOutDir,platform,productFilename:'SYNKPlatformPreview',source:shortformFfmpeg\}\)/);
  assert.match(src,/verifyDeliveredRuntime\(\{resources,platform,motifNode,shortformFfmpeg,runtimeFile/);
  assert.doesNotMatch(src,/to:'shortform-ffmpeg/,'extraResources로 넘기지 않는다');
});

test('숏폼 FFmpeg: verifyDeliveredRuntime은 runtime.json 봉인값과 실린 폴더를 대조하고, 싣지 않은 판에는 폴더가 없어야 한다',t=>{
  const {verifyDeliveredRuntime}=require('../tools/build-platform-release.cjs'),rt=sfRuntime(),a=sfArchive(t),work=sfTmp(t),dest=path.join(work,'ff');
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
  const shortformFfmpeg=rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version});
  const appOutDir=path.join(work,'win-unpacked'),resources=path.join(appOutDir,'resources');fs.mkdirSync(resources,{recursive:true});
  const runtimeFile=path.join(work,'runtime.json'),writeRuntime=value=>fs.writeFileSync(runtimeFile,JSON.stringify(value));
  writeRuntime({});
  assert.equal(verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,runtimeFile}),null);
  rt.deliverShortformFfmpeg({appOutDir,platform:'win32',source:shortformFfmpeg});
  assert.throws(()=>verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,runtimeFile}),/shortform FFmpeg was not verified/);
  assert.throws(()=>verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,shortformFfmpeg,runtimeFile}),/runtime\.json shortform FFmpeg pin differs/);
  writeRuntime({shortformFfmpeg:{ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenses:shortformFfmpeg.licenses}});
  assert.equal(verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,shortformFfmpeg,runtimeFile}),null);
  fs.writeFileSync(path.join(resources,'shortform-ffmpeg','extra.exe'),'unexpected');
  assert.throws(()=>verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,shortformFfmpeg,runtimeFile}),/unexpected file: extra\.exe/);
});

// buildTarget은 Windows 호스트에서 돈다. 시험 동안만 process.platform을 win32로 보이게 한다(x64 호스트만)
async function asWin32(fn){const original=Object.getOwnPropertyDescriptor(process,'platform');Object.defineProperty(process,'platform',{...original,value:'win32'});try{return await fn();}finally{Object.defineProperty(process,'platform',original);}}
function winFrozenBuildFixture(t,{shortformPins=true}={}){
  const f=fixture(t),nodeVersion='v24.99.0',nodeFile='node-'+nodeVersion+'-win-x64.zip',nodeTop=nodeFile.replace(/\.zip$/,'');
  const nodeArchive=sfZip([{name:nodeTop+'/node.exe',data:Buffer.from('MZ synthetic node '+nodeVersion)},{name:nodeTop+'/LICENSE',data:Buffer.from('MIT synthetic node')}]);
  const nodePins={'win32-x64':{file:nodeFile,sha256:sha256Hex(nodeArchive),format:'zip'}};
  fs.writeFileSync(path.join(f.source,'src','motif-node-pins.cjs'),"'use strict';\nmodule.exports={MOTIF_NODE_VERSION:"+JSON.stringify(nodeVersion)+",MOTIF_NODE_ARCHIVE_PINS:"+JSON.stringify(nodePins)+"};\n");
  const ff=sfArchive(t);
  if(shortformPins)fs.writeFileSync(path.join(f.source,'src','shortform-ffmpeg-pins.cjs'),"'use strict';\nmodule.exports={SHORTFORM_FFMPEG_VERSION:"+JSON.stringify(SF_VERSION)+",SHORTFORM_FFMPEG_ARCHIVE_PINS:"+JSON.stringify(ff.pins)+"};\n");
  f.definition.baselines=[{platform:'win32',arch:'x64',url:'https://example.invalid/baseline.exe',bytes:1,sha256:'0'.repeat(64)}];
  freeze(f);
  const work=path.dirname(f.output),builder=path.join(work,'empty-builder');fs.mkdirSync(builder);
  return {...f,nodeArchive,ff,builder,out:path.join(work,'builds','win32-x64')};
}
// GA10: 어떤 호스트 · 아키텍처에서도 건너뛰지 않도록 process.platform · process.arch를 win32 · x64로 보이게 하고 서명 변수를 잠시 비운다(끝나면 원복)
async function asWin32X64(fn){
  const platform=Object.getOwnPropertyDescriptor(process,'platform'),arch=Object.getOwnPropertyDescriptor(process,'arch'),saved={};
  for(const name of signingVars)if(Object.hasOwn(process.env,name)){saved[name]=process.env[name];delete process.env[name];}
  Object.defineProperty(process,'platform',{...platform,value:'win32'});Object.defineProperty(process,'arch',{...arch,value:'x64'});
  try{return await fn();}finally{Object.defineProperty(process,'platform',platform);Object.defineProperty(process,'arch',arch);Object.assign(process.env,saved);}
}
test('숏폼 FFmpeg: buildTarget(win32-x64)은 동결본 source/src/shortform-ffmpeg-pins.cjs의 판 · 핀으로 공식 아카이브를 받아 out에 준비하고, 실패하면 만든 out을 지운다',async t=>{
  const asWin32=asWin32X64;
  const {buildTarget,readFrozenShortformFfmpegPins}=require('../tools/build-platform-release.cjs');
  const f=winFrozenBuildFixture(t),urls=[];
  const live=require('../src/shortform-ffmpeg-pins.cjs');assert.notEqual(live.SHORTFORM_FFMPEG_VERSION,SF_VERSION,'합성 동결 핀은 저장소 핀과 달라야 시험이 뜻이 있다');
  assert.deepEqual(readFrozenShortformFfmpegPins(f.output),{version:SF_VERSION,pins:f.ff.pins});
  const options={release:f.output,out:f.out,builder:f.builder,arch:'x64',motifNodeDownloader:async(url,dest)=>fs.writeFileSync(dest,f.nodeArchive),shortformFfmpegDownloader:async(url,dest)=>{urls.push(url);fs.writeFileSync(dest,f.ff.archive);}};
  // 동봉 Node · 숏폼 FFmpeg 준비는 통과하고, 그 뒤의 고정 builder 확인(빈 builder 폴더)에서 멈춘다
  const error=await asWin32(()=>buildTarget(options).then(()=>null,error=>error));
  assert.ok(error,'빈 builder로는 끝까지 갈 수 없다');
  assert.doesNotMatch(error.message,/digest differs|No pinned official|shortform/i,'동결 핀으로 합성 아카이브를 검증해야 한다: '+error.message);
  assert.deepEqual(urls,[f.ff.pins['win32-x64'].url]);
  const manifest=JSON.parse(fs.readFileSync(path.join(f.out,'shortform-ffmpeg','pin.json'),'utf8'));
  assert.equal(manifest.version,SF_VERSION);assert.equal(manifest.ffmpeg,sha256Hex(SF_FFMPEG));
  // 내려받기가 실패하면 이 실행이 만든 out을 지운다(부모는 남긴다)
  const failing={...options,out:f.out+'-fail',shortformFfmpegDownloader:async()=>{throw Error('synthetic shortform download failure');}};
  await asWin32(()=>assert.rejects(buildTarget(failing),/synthetic shortform download failure/));
  assert.equal(fs.existsSync(failing.out),false);assert.equal(fs.existsSync(path.dirname(failing.out)),true);
  // 우회 옵션도 out을 남기지 않고 멈춘다
  const skipping={...options,out:f.out+'-skip',allowMissingShortformFfmpeg:'true'};
  await asWin32(()=>assert.rejects(buildTarget(skipping),/no option to skip/));
  assert.equal(fs.existsSync(skipping.out),false);
  // 동결본에 숏폼 핀이 없으면 out을 만들기 전에 멈춘다
  const missing=winFrozenBuildFixture(t,{shortformPins:false});
  await asWin32(()=>assert.rejects(buildTarget({...options,release:missing.output,out:missing.out}),/Frozen shortform FFmpeg pins missing/));
  assert.equal(fs.existsSync(missing.out),false);
});
test('숏폼 FFmpeg: readFrozenShortformFfmpegPins는 형식이 틀린 동결 핀을 거절하고, 저장소 핀은 app.asar 안에 봉인된다',t=>{
  const {readFrozenShortformFfmpegPins}=require('../tools/build-platform-release.cjs'),root=sfTmp(t),file=path.join(root,'source','src','shortform-ffmpeg-pins.cjs');
  assert.throws(()=>readFrozenShortformFfmpegPins(root),/Frozen shortform FFmpeg pins missing/);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  for(const body of ["module.exports={SHORTFORM_FFMPEG_VERSION:'latest',SHORTFORM_FFMPEG_ARCHIVE_PINS:{}};","module.exports={SHORTFORM_FFMPEG_VERSION:'8.1.3-20261130'};"]){
    fs.writeFileSync(file,"'use strict';\n"+body+"\n");
    assert.throws(()=>readFrozenShortformFfmpegPins(root),/Frozen shortform FFmpeg pins invalid/);
  }
  const live=require('../src/shortform-ffmpeg-pins.cjs');
  assert.deepEqual(Object.keys(live).sort(),['SHORTFORM_FFMPEG_ARCHIVE_PINS','SHORTFORM_FFMPEG_RELEASE_TAG','SHORTFORM_FFMPEG_VERSION','sha256File','shortformFfmpegBinaryNames']);
  assert.deepEqual(live.shortformFfmpegBinaryNames('win32'),['ffmpeg.exe','ffprobe.exe']);assert.deepEqual(live.shortformFfmpegBinaryNames('darwin'),['ffmpeg','ffprobe']);
  const pin=live.SHORTFORM_FFMPEG_ARCHIVE_PINS['win32-x64'];
  assert.ok(Object.isFrozen(live.SHORTFORM_FFMPEG_ARCHIVE_PINS)&&Object.isFrozen(pin)&&Object.isFrozen(pin.licenses));
  assert.ok(pin.url.endsWith('/releases/download/'+live.SHORTFORM_FFMPEG_RELEASE_TAG+'/'+pin.file)&&pin.url.startsWith('https://github.com/'));
  for(const key of ['sha256','ffmpegSha256','ffprobeSha256','licenseSha256'])assert.match(pin[key],/^[a-f0-9]{64}$/,key);
  const {MOTIF_ASAR_UNPACK}=require('../tools/motif-node-runtime.cjs');
  assert.equal(MOTIF_ASAR_UNPACK.some(p=>/shortform-ffmpeg-pins/.test(p)),false);
  assert.equal(live.sha256File(file),sha256Hex(fs.readFileSync(file)));
});

// ── R1 교차 검수 회귀(GA1 · CA1 · A1 · GA4 · A3 · GA5 · GA6 · GA7 · GA8 · GA9 · GA12 · CA6) ──
// 디렉터리 링크: Windows는 관리자 권한 없이 만들 수 있는 정션, 그 밖은 dir 심볼릭 링크
const sfLinkDir=(target,link)=>fs.symlinkSync(target,link,process.platform==='win32'?'junction':'dir');
function sfStaged(t,a=sfArchive(t)){const dest=path.join(sfTmp(t),'ff');sfRuntime().stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});return {a,dest};}
const sfEditManifest=(dir,change)=>{const file=path.join(dir,'pin.json');fs.writeFileSync(file,JSON.stringify(change(JSON.parse(fs.readFileSync(file,'utf8')))));};

test('GA12: ZIP 항목의 CRC-32(중앙 디렉터리 · 로컬 헤더)가 실제 바이트와 다르면 크기가 같아도 거절한다',t=>{
  const rt=sfRuntime(),top=SF_FILE.replace(/\.zip$/,''),zlib=require('node:zlib');
  const swap=change=>sfEntries().map(e=>e.name===top+'/bin/ffmpeg.exe'?{...e,...change}:e);
  // 같은 크기의 손상 바이트 + 원래 CRC(stored · deflate 모두)
  const corrupt=Buffer.from(SF_FFMPEG);corrupt[corrupt.length-1]^=0xff;
  for(const method of [0,8]){
    const a=sfArchive(t,{entries:swap({data:corrupt,crc:zlib.crc32(SF_FFMPEG),method})});
    assert.throws(()=>rt.readPinnedFfmpegArchiveEntries(a.file,a.pins['win32-x64']),/CRC-32 mismatch/,'method '+method);
  }
  // 로컬 헤더 CRC만 다른 항목도 거절한다
  const local=sfArchive(t,{entries:swap({localCrc:0x12345678})});
  assert.throws(()=>rt.readPinnedFfmpegArchiveEntries(local.file,local.pins['win32-x64']),/CRC-32 mismatch/);
  // GA4 · R3 GA3: 데이터 서술자(비트 3) 항목은 2MiB 이상 큰 32비트 항목도 safeNumber 오버플로 없이 통과하고, 서술자가 빠지거나 CRC가 다르면 거절한다
  const described=sfArchive(t,{entries:swap({flags:8,localCrc:0})});
  assert.equal(rt.readPinnedFfmpegArchiveEntries(described.file,described.pins['win32-x64']).ffmpegSha256,sha256Hex(SF_FFMPEG));
  const big2MiB=Buffer.alloc(2*1024*1024+17,0x41);
  const describedBig=sfArchive(t,{entries:swap({data:big2MiB,flags:8,localCrc:0}),override:{ffmpegSha256:sha256Hex(big2MiB)}});
  assert.equal(rt.readPinnedFfmpegArchiveEntries(describedBig.file,describedBig.pins['win32-x64']).ffmpegSha256,sha256Hex(big2MiB));
  const noDesc=sfArchive(t,{entries:swap({flags:8,localCrc:0,omitDescriptor:true})});
  assert.throws(()=>rt.readPinnedFfmpegArchiveEntries(noDesc.file,noDesc.pins['win32-x64']),/zip data descriptor mismatch/);
  const badDesc=sfArchive(t,{entries:swap({flags:8,localCrc:0,descriptorCrc:0xdeadbeef})});
  assert.throws(()=>rt.readPinnedFfmpegArchiveEntries(badDesc.file,badDesc.pins['win32-x64']),/zip data descriptor mismatch/);
  // 정상 CRC는 통과한다
  const ok=sfArchive(t);assert.equal(rt.readPinnedFfmpegArchiveEntries(ok.file,ok.pins['win32-x64']).ffmpegSha256,sha256Hex(SF_FFMPEG));
  assert.match(fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8'),/zlib\.crc32\(data\) === entry\.crc32/);
});

test('GA1 · CA1 · A1: pin.json에 적은 추가 DLL · 추가 라이선스 파일은 서명된 핀 · 공식 아카이브 재추출 대조가 거절한다',t=>{
  const rt=sfRuntime();
  const resolve=(a,dir,extra={})=>rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir,required:true,pins:a.pins,version:a.version,...extra});
  const DLL=Buffer.from('MZ extra dll');
  // 공식 세 파일 + extra.dll(pin.json libs에도 적음)
  const withDll=sfStaged(t);fs.writeFileSync(path.join(withDll.dest,'extra.dll'),DLL);sfEditManifest(withDll.dest,m=>({...m,libs:{'extra.dll':sha256Hex(DLL)}}));
  assert.throws(()=>resolve(withDll.a,withDll.dest),/libs differ from the signed pin/);
  assert.throws(()=>resolve(withDll.a,withDll.dest,{archivePath:withDll.a.file}),/libs differ from the (?:signed pin|pinned official archive)/);
  // 공식 세 파일 + NOTICE.txt(pin.json licenseFiles에도 적음)
  const NOTICE=Buffer.from('extra notice');
  const withNotice=sfStaged(t);fs.writeFileSync(path.join(withNotice.dest,'NOTICE.txt'),NOTICE);sfEditManifest(withNotice.dest,m=>({...m,licenseFiles:{...m.licenseFiles,'NOTICE.txt':sha256Hex(NOTICE)}}));
  assert.throws(()=>resolve(withNotice.a,withNotice.dest),/license files differ from the signed pin/);
  // 핀에 라이선스 해시가 없어도 공식 아카이브 재추출 대조가 추가 라이선스 파일을 막는다
  const loose=sfArchive(t,{override:{licenseSha256:undefined}}),looseStage=sfStaged(t,loose);
  fs.writeFileSync(path.join(looseStage.dest,'NOTICE.txt'),NOTICE);sfEditManifest(looseStage.dest,m=>({...m,licenseFiles:{...m.licenseFiles,'NOTICE.txt':sha256Hex(NOTICE)}}));
  assert.throws(()=>resolve(loose,looseStage.dest,{archivePath:loose.file}),/license files differ from the pinned official archive/);
  // 손대지 않은 준비본은 그대로 통과한다
  const clean=sfStaged(t);assert.equal(resolve(clean.a,clean.dest,{archivePath:clean.a.file}).trust,'pin');
});

test('GA5: --archive-dir의 정상 ZIP은 내려받지 않고 재사용하고, 해시가 다른 ZIP · 링크는 덮어쓰지 않고 거절하며, 실패한 내려받기는 .part만 정리한다',async t=>{
  const rt=sfRuntime(),a=sfArchive(t),work=sfTmp(t);
  let calls=0;
  const good=async(url,dest)=>{calls++;fs.writeFileSync(dest,a.archive);};
  const cli=(name,archiveDir,downloader=good)=>rt.runShortformFfmpegCli(['--download','--out='+path.join(work,name),'--archive-dir='+archiveDir],{downloader,pins:a.pins,version:a.version});
  // 1) 이미 있는 정상 ZIP: 다운로더 0회
  const reuseDir=path.join(work,'reuse');fs.mkdirSync(reuseDir);fs.writeFileSync(path.join(reuseDir,SF_FILE),a.archive);
  const reused=await cli('out-reuse',reuseDir);
  assert.equal(calls,0);assert.equal(reused.trust,'pin');assert.deepEqual(fs.readdirSync(reuseDir),[SF_FILE]);
  // 2) 해시가 다른 기존 ZIP: 덮어쓰지 않고 멈춘다(out도 남기지 않는다)
  const otherDir=path.join(work,'other');fs.mkdirSync(otherDir);const other=Buffer.from('someone else zip');fs.writeFileSync(path.join(otherDir,SF_FILE),other);
  await assert.rejects(cli('out-other',otherDir),/Existing shortform FFmpeg archive differs from the signed pin/);
  assert.equal(calls,0);assert.deepEqual(fs.readFileSync(path.join(otherDir,SF_FILE)),other);assert.equal(fs.existsSync(path.join(work,'out-other')),false);
  // 3) 핀 이름 자리가 링크(정션)면 따라가지 않고 멈춘다
  const linkDir=path.join(work,'linked'),elsewhere=path.join(work,'elsewhere');fs.mkdirSync(linkDir);fs.mkdirSync(elsewhere);fs.writeFileSync(path.join(elsewhere,'keep.txt'),'keep');
  sfLinkDir(elsewhere,path.join(linkDir,SF_FILE));
  await assert.rejects(cli('out-linked',linkDir),/archive path must be a regular file \(not a link\)/);
  assert.equal(calls,0);assert.equal(fs.readFileSync(path.join(elsewhere,'keep.txt'),'utf8'),'keep');
  // 4) 내려받다 실패: 기존 파일 무손상 · .part 정리 · 핀 이름 파일 없음
  const failDir=path.join(work,'fail');fs.mkdirSync(failDir);fs.writeFileSync(path.join(failDir,'keep.txt'),'keep');
  await assert.rejects(cli('out-fail',failDir,async(url,dest)=>{fs.writeFileSync(dest,a.archive.subarray(0,100));throw Error('synthetic partial download');}),/synthetic partial download/);
  assert.deepEqual(fs.readdirSync(failDir),['keep.txt']);assert.equal(fs.existsSync(path.join(work,'out-fail')),false);
  // 5) 받은 바이트가 핀과 다르면 rename하지 않는다
  await assert.rejects(cli('out-bad',failDir,async(url,dest)=>fs.writeFileSync(dest,Buffer.concat([a.archive,Buffer.from('x')]))),/archive digest differs from the signed pin/);
  assert.deepEqual(fs.readdirSync(failDir),['keep.txt']);
  // 6) 정상 내려받기는 .part를 거쳐 핀 이름으로 원자 확정(linkSync)된다
  const fresh=path.join(work,'fresh'),seen=[];
  await cli('out-fresh',fresh,async(url,dest)=>{seen.push(path.basename(dest));fs.writeFileSync(dest,a.archive);});
  assert.ok(seen[0].endsWith('.part')&&seen[0].startsWith('.'+SF_FILE+'.'),seen[0]);assert.deepEqual(fs.readdirSync(fresh),[SF_FILE]);
  // 7) R2 GA5 동시 경합: 내려받는 도중 다른 작업이 같은 이름에 다른 파일을 두면 linkSync(EEXIST)가 덮어쓰지 않고 거절한다
  const raceBad=path.join(work,'race-bad');fs.mkdirSync(raceBad);const concurrentOther=Buffer.from('concurrent other zip');
  await assert.rejects(cli('out-race-bad',raceBad,async(url,dest)=>{
    fs.writeFileSync(dest,a.archive);
    fs.writeFileSync(path.join(raceBad,SF_FILE),concurrentOther);
  }),/Existing shortform FFmpeg archive differs from the signed pin/);
  assert.deepEqual(fs.readFileSync(path.join(raceBad,SF_FILE)),concurrentOther,'동시 경합 기존 파일은 덮어쓰지 않는다');
  assert.deepEqual(fs.readdirSync(raceBad),[SF_FILE],'.part 임시 파일만 정리한다');
  // 8) R2 GA5 동시 경합(정상 ZIP): 내려받는 도중 같은 핀의 정상 ZIP이 먼저 확정되면 덮어쓰지 않고 재사용해 성공한다
  const raceGood=path.join(work,'race-good');fs.mkdirSync(raceGood);
  const raceOk=await cli('out-race-good',raceGood,async(url,dest)=>{
    fs.writeFileSync(dest,a.archive);
    fs.writeFileSync(path.join(raceGood,SF_FILE),a.archive);
  });
  assert.equal(raceOk.trust,'pin');assert.deepEqual(fs.readdirSync(raceGood),[SF_FILE]);
  // prepareReleaseShortformFfmpeg도 같은 방식이다: out 아래 기존 정상 ZIP 재사용, 다른 ZIP은 거절, 기본 build/shortform-ffmpeg 깨진 링크는 즉시 거절(R2 GA2)
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs'),root=sfTmp(t);
  const out1=path.join(root,'o1');fs.mkdirSync(path.join(out1,'shortform-ffmpeg-archive'),{recursive:true});fs.writeFileSync(path.join(out1,'shortform-ffmpeg-archive',SF_FILE),a.archive);
  const before=calls;
  assert.equal((await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:out1,downloader:good,root,pins:a.pins,version:a.version})).trust,'pin');assert.equal(calls,before);
  const out2=path.join(root,'o2');fs.mkdirSync(path.join(out2,'shortform-ffmpeg-archive'),{recursive:true});fs.writeFileSync(path.join(out2,'shortform-ffmpeg-archive',SF_FILE),other);
  await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:out2,downloader:good,root,pins:a.pins,version:a.version}),/Existing shortform FFmpeg archive differs/);
  assert.deepEqual(fs.readFileSync(path.join(out2,'shortform-ffmpeg-archive',SF_FILE)),other);
  // R2 GA2: 기본 build/shortform-ffmpeg가 대상이 사라진 깨진 링크이면 다운로드로 우회하지 않고 즉시 거절한다
  const rootDangling=sfTmp(t),goneTarget=path.join(rootDangling,'gone-ff');
  fs.mkdirSync(path.join(rootDangling,'build'),{recursive:true});fs.mkdirSync(goneTarget);
  sfLinkDir(goneTarget,path.join(rootDangling,'build','shortform-ffmpeg'));fs.rmSync(goneTarget,{recursive:true,force:true});
  assert.equal(fs.existsSync(path.join(rootDangling,'build','shortform-ffmpeg')),false);
  let danglingDownloadCalls=0;
  await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:path.join(rootDangling,'out'),downloader:async(u,d)=>{danglingDownloadCalls++;fs.writeFileSync(d,a.archive);},root:rootDangling,pins:a.pins,version:a.version}),/must be a real directory/);
  assert.equal(danglingDownloadCalls,0);
  // R2 CA1: 작업 폴더 위쪽이 정션이어도 out(신뢰 기준 base) 아래가 깨끗하면 prepareReleaseShortformFfmpeg가 통과한다
  const realWorkspace=sfTmp(t),juncWorkspace=path.join(sfTmp(t),'ws-link');
  sfLinkDir(realWorkspace,juncWorkspace);
  const outUnderJunc=path.join(juncWorkspace,'build-out');
  assert.equal((await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:outUnderJunc,downloader:good,root:sfTmp(t),pins:a.pins,version:a.version})).trust,'pin');
});

test('GA6 · A1 · CA4 · GA1: 실행별 전용 임시 폴더에서 준비 · 확정해 동시 실행 완성본과 정션 너머 데이터를 절대 지우지 않는다',async t=>{
  const rt=sfRuntime(),a=sfArchive(t),work=sfTmp(t);
  const bad=sfArchive(t,{override:{ffmpegSha256:'e'.repeat(64)}});
  const stage=(out,pins=a.pins)=>rt.runShortformFfmpegCli(['--stage','--archive='+a.file,'--out='+out],{pins,version:a.version});
  // 비어 있지 않은 기존 폴더: 손대지 않고 멈춘다
  const busy=path.join(work,'busy');fs.mkdirSync(busy);fs.writeFileSync(path.join(busy,'finished.exe'),'other run');
  await assert.rejects(stage(busy),/must be empty/);
  assert.equal(fs.readFileSync(path.join(busy,'finished.exe'),'utf8'),'other run');
  // 비어 있는 기존 폴더: 실패해도 폴더를 남긴다
  const empty=path.join(work,'empty');fs.mkdirSync(empty);
  await assert.rejects(stage(empty,bad.pins),/digest differs/);
  assert.equal(fs.existsSync(empty),true);
  // --download도 같다
  const dl=path.join(work,'dl');fs.mkdirSync(dl);fs.writeFileSync(path.join(dl,'finished.exe'),'other run');
  await assert.rejects(rt.runShortformFfmpegCli(['--download','--out='+dl,'--archive-dir='+path.join(work,'zips')],{downloader:async(url,dest)=>fs.writeFileSync(dest,a.archive),pins:a.pins,version:a.version}),/must be empty/);
  assert.equal(fs.readFileSync(path.join(dl,'finished.exe'),'utf8'),'other run');
  // 새로 만드는 out이 실패하면 out을 만들지 않고 자기 임시 폴더만 지운다
  const mine=path.join(work,'mine');
  await assert.rejects(stage(mine,bad.pins),/digest differs/);assert.equal(fs.existsSync(mine),false);
  assert.deepEqual(fs.readdirSync(work).filter(n=>n.endsWith('.staging')),[]);
  // 빈 기존 폴더로도 정상 준비는 된다
  const ready=path.join(work,'ready');fs.mkdirSync(ready);
  assert.equal((await stage(ready)).trust,'pin');
  // R2 A1 · CA4 · GA6 동시 실행(신규 out): A가 내려받기 대기 중 B가 같은 --out에 먼저 완성해도 A 실패가 B의 완성본을 지우지 못한다
  const raceOut=path.join(work,'race-out');
  let releaseA,aEntered;
  const aWaiting=new Promise(r=>{aEntered=r;}),aGate=new Promise(r=>{releaseA=r;});
  const runA=rt.runShortformFfmpegCli(['--download','--out='+raceOut,'--archive-dir='+path.join(work,'zips-a')],{
    downloader:async(url,dest)=>{aEntered();await aGate;fs.writeFileSync(dest,a.archive);},
    pins:a.pins,version:a.version,
  });
  await aWaiting;
  assert.equal(fs.existsSync(raceOut),false,'A가 대기하는 동안 빈 out 폴더를 미리 만들지 않는다');
  const resB=await rt.runShortformFfmpegCli(['--download','--out='+raceOut,'--archive-dir='+path.join(work,'zips-b')],{
    downloader:async(url,dest)=>fs.writeFileSync(dest,a.archive),
    pins:a.pins,version:a.version,
  });
  assert.equal(resB.trust,'pin');
  releaseA();
  await assert.rejects(runA,/must be empty|already exists/);
  // B의 완성본 4파일이 그대로 살아 있어야 한다(실패한 실행 A는 경로 기반 폴더 · 파일 삭제를 하지 않아 B의 완성본과 교체된 객체를 절대 건드리지 않는다)
  assert.deepEqual(fs.readdirSync(raceOut).sort(),['LICENSE.txt','ffmpeg.exe','ffprobe.exe','pin.json']);
  assert.equal(rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:raceOut,required:true,pins:a.pins,version:a.version}).trust,'pin');
  // R4 GA1 · GA2 · GA4 계약 확인: stageInto와 runShortformFfmpegCli에는 경로 기반 삭제(rmSync · rmdirSync · unlinkSync · safeUnlinkOwnedFile)가 없고, commitExclusiveFile에 copyFileSync 대체도 없다
  const rtSrc=fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8');
  const stageSlice=rtSrc.slice(rtSrc.indexOf('async function stageInto('),rtSrc.indexOf('function checkExistingArchive('));
  const cliSlice=rtSrc.slice(rtSrc.indexOf('async function runShortformFfmpegCli('),rtSrc.indexOf('if (require.main === module)'));
  assert.ok(stageSlice.length>50&&cliSlice.length>50);
  assert.doesNotMatch(stageSlice,/\b(?:rmSync|rmdirSync|unlinkSync|safeUnlinkOwnedFile|safeRemoveOwnedDir)\s*\(/,'stageInto는 경로 기반 삭제를 호출하지 않는다');
  assert.doesNotMatch(cliSlice,/\b(?:rmSync|rmdirSync|unlinkSync|safeUnlinkOwnedFile|safeRemoveOwnedDir)\s*\(/,'runShortformFfmpegCli는 임시 아카이브 경로 기반 삭제를 호출하지 않는다');
  assert.doesNotMatch(rtSrc,/COPYFILE_EXCL/,'부분 파일 노출이 있는 copyFileSync 대체는 사용하지 않는다');
  // R4 GA2: --archive-dir 생략 다운로드 중 임시 아카이브 경로가 같은 이름의 ZIP을 가진 다른 폴더로 교체돼 실패해도 교체된 폴더의 ZIP을 삭제하지 않는다
  let seenTempArchiveDir=null,movedTempArchiveDir=null;
  const swappedZip=Buffer.from('swapped folder precious zip');
  await assert.rejects(rt.runShortformFfmpegCli(['--download','--out='+path.join(work,'own-temp-swap')],{
    downloader:async(url,dest)=>{
      seenTempArchiveDir=path.dirname(dest);
      movedTempArchiveDir=seenTempArchiveDir+'-moved';
      fs.writeFileSync(dest,a.archive);
      fs.renameSync(seenTempArchiveDir,movedTempArchiveDir);
      fs.mkdirSync(seenTempArchiveDir);
      fs.writeFileSync(path.join(seenTempArchiveDir,SF_FILE),swappedZip);
      throw Error('synthetic swap failure');
    },
    pins:a.pins,version:a.version,
  }),/synthetic swap failure/);
  assert.ok(seenTempArchiveDir);
  t.after(()=>{for(const d of [seenTempArchiveDir,movedTempArchiveDir])if(d&&fs.existsSync(d))fs.rmSync(d,{recursive:true,force:true});});
  assert.deepEqual(fs.readFileSync(path.join(seenTempArchiveDir,SF_FILE)),swappedZip,'교체된 임시 아카이브 폴더의 ZIP은 삭제되지 않는다');
  // R2 A1 · CA4 · GA6 동시 실행(미리 만든 빈 out): A가 대기 중 B가 빈 out에 완성해도 A 실패가 B의 완성본을 지우지 못한다
  const raceEmpty=path.join(work,'race-empty');fs.mkdirSync(raceEmpty);
  let releaseA2,a2Entered;
  const a2Waiting=new Promise(r=>{a2Entered=r;}),a2Gate=new Promise(r=>{releaseA2=r;});
  const runA2=rt.runShortformFfmpegCli(['--download','--out='+raceEmpty,'--archive-dir='+path.join(work,'zips-a2')],{
    downloader:async(url,dest)=>{a2Entered();await a2Gate;fs.writeFileSync(dest,a.archive);},
    pins:a.pins,version:a.version,
  });
  await a2Waiting;
  assert.equal((await rt.runShortformFfmpegCli(['--download','--out='+raceEmpty,'--archive-dir='+path.join(work,'zips-b2')],{
    downloader:async(url,dest)=>fs.writeFileSync(dest,a.archive),pins:a.pins,version:a.version,
  })).trust,'pin');
  releaseA2();
  await assert.rejects(runA2,/must be empty|busy/);
  assert.deepEqual(fs.readdirSync(raceEmpty).sort(),['LICENSE.txt','ffmpeg.exe','ffprobe.exe','pin.json']);
  // R2 GA1: --download 대기 중 out의 상위 폴더가 정션으로 교체돼도 실패 정리에서 정션 너머의 기존 데이터를 절대 삭제하지 않는다
  const swapParent=path.join(work,'swap-parent'),movedParent=path.join(work,'swap-moved'),victim=path.join(work,'victim');
  fs.mkdirSync(swapParent);fs.mkdirSync(path.join(victim,'target-out'),{recursive:true});
  fs.writeFileSync(path.join(victim,'target-out','precious.txt'),'do not delete');
  await assert.rejects(rt.runShortformFfmpegCli(['--download','--out='+path.join(swapParent,'target-out'),'--archive-dir='+path.join(work,'zips-swap')],{
    downloader:async(url,dest)=>{
      fs.writeFileSync(dest,a.archive);
      fs.renameSync(swapParent,movedParent);
      sfLinkDir(victim,swapParent);
    },
    pins:a.pins,version:a.version,
  }),/contains a link or junction/);
  assert.equal(fs.readFileSync(path.join(victim,'target-out','precious.txt'),'utf8'),'do not delete','정션 너머 기존 데이터는 삭제되지 않는다');
  // R2 CA1: macOS 시스템 루트 링크(/tmp · /var · /etc)만 정규화하고 그 아래 사용자 링크는 유지한다
  assert.equal(rt.normalizeOsRootSymlink('/tmp/ff','darwin'),'/private/tmp/ff');
  assert.equal(rt.normalizeOsRootSymlink('/var/folders/x/ff','darwin'),'/private/var/folders/x/ff');
  assert.equal(rt.normalizeOsRootSymlink('/tmp/ff','linux'),'/tmp/ff');
});

test('GA7: 준비 · 내려받기 폴더의 조상이 심볼릭 링크 · Windows 정션이면 만들거나 쓰기 전에 거절한다',async t=>{
  const rt=sfRuntime(),a=sfArchive(t),work=sfTmp(t),real=path.join(work,'real'),link=path.join(work,'link');
  fs.mkdirSync(real);sfLinkDir(real,link);
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:path.join(link,'nested','ff'),pins:a.pins,version:a.version}),/contains a link or junction/);
  assert.deepEqual(fs.readdirSync(real),[],'링크 너머에 아무것도 만들지 않는다');
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:a.file,destDir:link,pins:a.pins,version:a.version}),/link/);
  assert.throws(()=>rt.assertNoLinkedAncestors(path.join(link,'x')),/contains a link or junction/);
  let calls=0;const downloader=async(url,dest)=>{calls++;fs.writeFileSync(dest,a.archive);};
  await assert.rejects(rt.runShortformFfmpegCli(['--stage','--archive='+a.file,'--out='+path.join(link,'out')],{pins:a.pins,version:a.version}),/contains a link or junction/);
  await assert.rejects(rt.runShortformFfmpegCli(['--download','--out='+path.join(link,'out'),'--archive-dir='+path.join(work,'zips')],{downloader,pins:a.pins,version:a.version}),/contains a link or junction/);
  await assert.rejects(rt.runShortformFfmpegCli(['--download','--out='+path.join(work,'out'),'--archive-dir='+path.join(link,'zips')],{downloader,pins:a.pins,version:a.version}),/contains a link or junction/);
  assert.equal(calls,0);assert.deepEqual(fs.readdirSync(real),[]);
  // 링크 없는 경로는 그대로 통과한다
  assert.doesNotThrow(()=>rt.assertNoLinkedAncestors(path.join(real,'not','yet')));
});

test('GA8 · GA9: verifyDeliveredRuntime은 runtime.json의 licenses · libs까지 대조하고, 미동봉 판의 깨진 링크도 남은 항목으로 본다',t=>{
  const {verifyDeliveredRuntime}=require('../tools/build-platform-release.cjs'),rt=sfRuntime(),{a,dest}=sfStaged(t),work=sfTmp(t);
  const shortformFfmpeg=rt.resolveShortformFfmpegBundle({platform:'win32',arch:'x64',dir:dest,required:true,pins:a.pins,version:a.version});
  const appOutDir=path.join(work,'win-unpacked'),resources=path.join(appOutDir,'resources');fs.mkdirSync(resources,{recursive:true});
  rt.deliverShortformFfmpeg({appOutDir,platform:'win32',source:shortformFfmpeg});
  const runtimeFile=path.join(work,'runtime.json'),sealed={ffmpegSha256:shortformFfmpeg.ffmpegSha256,ffprobeSha256:shortformFfmpeg.ffprobeSha256,licenses:shortformFfmpeg.licenses};
  const verify=value=>{fs.writeFileSync(runtimeFile,JSON.stringify({shortformFfmpeg:value}));return verifyDeliveredRuntime({resources,platform:'win32',motifNode:null,shortformFfmpeg,runtimeFile});};
  assert.equal(verify(sealed),null);
  assert.equal(verify({...sealed,licenses:[...sealed.licenses].reverse()}),null,'순서만 다른 종류 목록은 같다');
  assert.equal(verify({...sealed,libs:{}}),null);
  assert.throws(()=>verify({...sealed,licenses:['LGPL']}),/licenses differ/);
  assert.throws(()=>verify({...sealed,licenses:undefined}),/licenses differ/);
  assert.throws(()=>verify({...sealed,libs:{'avcodec-62.dll':'e'.repeat(64)}}),/libs differ/);
  assert.throws(()=>verify({...sealed,libs:['avcodec-62.dll']}),/libs differ/);
  // GA9: 싣지 않은 판에 깨진 링크(shortform-ffmpeg · motif-node)가 남아도 멈춘다
  const bare=path.join(work,'bare'),gone=path.join(work,'gone');fs.mkdirSync(bare);
  for(const leaf of ['shortform-ffmpeg','motif-node']){
    fs.mkdirSync(gone);sfLinkDir(gone,path.join(bare,leaf));fs.rmSync(gone,{recursive:true,force:true});
    assert.equal(fs.existsSync(path.join(bare,leaf)),false,'existsSync는 깨진 링크를 없다고 한다');
    fs.writeFileSync(runtimeFile,JSON.stringify({}));
    assert.throws(()=>verifyDeliveredRuntime({resources:bare,platform:'darwin',motifNode:null,runtimeFile}),/was not verified/,leaf);
    fs.rmSync(path.join(bare,leaf),{recursive:true,force:true});
  }
  fs.writeFileSync(runtimeFile,JSON.stringify({}));
  assert.equal(verifyDeliveredRuntime({resources:bare,platform:'darwin',motifNode:null,runtimeFile}),null);
});

test('CA6: buildTarget · prepareReleaseShortformFfmpeg는 비대상(win32-arm64 · linux)에서 숏폼 준비 도구를 읽지 않는다',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs'),key=require.resolve('../tools/shortform-ffmpeg-runtime.cjs');
  const cached=require.cache[key];delete require.cache[key];
  try{
    for(const [platform,arch] of [['win32','arm64'],['linux','x64'],['linux','arm64']])assert.equal(await prepareReleaseShortformFfmpeg({},{platform,arch,out:sfTmp(t)}),null);
    assert.equal(require.cache[key],undefined,'비대상에서는 shortform-ffmpeg-runtime.cjs를 require하지 않는다');
  }finally{if(cached)require.cache[key]=cached;}
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/const isShortformTarget=\(platform,arch\)=>\(platform==='win32'&&arch==='x64'\)\|\|\(platform==='darwin'&&\(arch==='arm64'\|\|arch==='x64'\)\);/);
  assert.match(src,/const frozenShortformPins=isShortformTarget\(platform,arch\)\?readFrozenShortformFfmpegPins\(root\):null;/);
});

test('GA4 · A3: 설치본 검증기는 서명된 핀 · runtime.json · resources/shortform-ffmpeg 목록(1:1) · LICENSE까지 스트리밍 해시로 대조한다',t=>{
  const source=fs.readFileSync(path.join(__dirname,'..','tools','verify-windows-startup-native.cjs'),'utf8');
  const begin=source.indexOf('function verifyPackagedShortformFfmpeg('),end=source.indexOf('// SHORTFORM-VERIFY-END');
  assert.ok(begin>0&&end>begin,'verifyPackagedShortformFfmpeg 블록이 있어야 한다');
  const observe=source.slice(source.indexOf('function observe(config){'),source.indexOf('\nconst env='));
  assert.ok(observe.includes(source.slice(begin,end)),'observe() 안에 있어야 설치본 메인 프로세스에서 돈다');
  assert.match(observe,/require\(app\.getAppPath\(\)\+'\/src\/shortform-ffmpeg-pins\.cjs'\)\.SHORTFORM_FFMPEG_ARCHIVE_PINS\['win32-x64'\]/);
  assert.match(observe,/check\('packaged shortform FFmpeg sealed and delivered',shortform\.ok,shortform\)/);
  const block=source.slice(begin,end);
  assert.doesNotMatch(block,/spawn|exec|readFileSync/,'실행하지 않고 통째로 읽지 않는다');
  assert.match(block,/Buffer\.allocUnsafe\(1<<20\)/);
  const verify=new Function(block+'\nreturn verifyPackagedShortformFfmpeg;')();
  const LIB=Buffer.from('MZ synthetic lib');
  const signedPin={ffmpegSha256:sha256Hex(SF_FFMPEG),ffprobeSha256:sha256Hex(SF_FFPROBE),licenseFile:'LICENSE.txt',licenseSha256:sha256Hex(SF_LICENSE),licenses:['LGPL','OpenH264']};
  const runtime={shortformFfmpeg:{ffmpegSha256:signedPin.ffmpegSha256,ffprobeSha256:signedPin.ffprobeSha256,licenses:['OpenH264','LGPL']}};
  const fresh=(extra={})=>{const dir=path.join(sfTmp(t),'shortform-ffmpeg');fs.mkdirSync(dir);for(const [name,data] of Object.entries({'ffmpeg.exe':SF_FFMPEG,'ffprobe.exe':SF_FFPROBE,'LICENSE.txt':SF_LICENSE,...extra}))fs.writeFileSync(path.join(dir,name),data);return dir;};
  const run=(dir,over={})=>verify({runtime,signedPin,dir,fs,path,crypto:require('node:crypto'),...over});
  assert.deepEqual(run(fresh()),{ok:true,files:['LICENSE.txt','ffmpeg.exe','ffprobe.exe'],kinds:['OpenH264','LGPL']});
  for(const name of ['extra.dll','pin.json','NOTICE.txt']){const r=run(fresh({[name]:'x'}));assert.equal(r.ok,false,name);assert.match(r.reason,/folder listing differs/,name);}
  const sub=fresh();fs.mkdirSync(path.join(sub,'nested'));assert.match(run(sub).reason,/folder listing differs/);
  const lic=fresh();fs.appendFileSync(path.join(lic,'LICENSE.txt'),'edited');assert.match(run(lic).reason,/LICENSE\.txt differs from the signed pin/);
  const probe=fresh();fs.appendFileSync(path.join(probe,'ffprobe.exe'),'x');assert.match(run(probe).reason,/ffprobe\.exe differs from the signed pin/);
  const noLicense=fresh();fs.rmSync(path.join(noLicense,'LICENSE.txt'));assert.match(run(noLicense).reason,/folder listing differs/);
  const licDir=fresh();fs.rmSync(path.join(licDir,'LICENSE.txt'));fs.mkdirSync(path.join(licDir,'LICENSE.txt'));assert.match(run(licDir).reason,/LICENSE\.txt is not a regular file/);
  // runtime.json 봉인값이 서명된 핀과 다르면(해시 · 종류 · libs) 멈춘다
  assert.match(run(fresh(),{runtime:{shortformFfmpeg:{...runtime.shortformFfmpeg,ffmpegSha256:'e'.repeat(64)}}}).reason,/hashes differ from the signed pin/);
  assert.match(run(fresh(),{runtime:{shortformFfmpeg:{...runtime.shortformFfmpeg,licenses:['LGPL']}}}).reason,/licenses differ from the signed pin/);
  assert.match(run(fresh(),{runtime:{shortformFfmpeg:{...runtime.shortformFfmpeg,libs:{'a.dll':sha256Hex(LIB)}}}}).reason,/libs differ from the signed pin/);
  assert.match(run(fresh(),{signedPin:null}).reason,/signed win32-x64 shortform FFmpeg pin/);
  assert.match(run(fresh(),{runtime:{}}).reason,/no valid shortformFfmpeg pin/);
  // 핀에 libs가 있으면 그 DLL까지 목록 · 해시가 맞아야 한다
  const libPin={...signedPin,libs:{'avcodec-62.dll':sha256Hex(LIB)}},libRuntime={shortformFfmpeg:{...runtime.shortformFfmpeg,libs:{'avcodec-62.dll':sha256Hex(LIB)}}};
  assert.equal(run(fresh({'avcodec-62.dll':LIB}),{signedPin:libPin,runtime:libRuntime}).ok,true);
  assert.match(run(fresh({'avcodec-62.dll':'swapped'}),{signedPin:libPin,runtime:libRuntime}).reason,/avcodec-62\.dll differs from the signed pin/);
  assert.match(run(fresh(),{signedPin:libPin,runtime:libRuntime}).reason,/folder listing differs/);
});

// ── macOS 2단계: 공식 LGPL FFmpeg 8.1.4(darwin-arm64 · darwin-x64) 동봉 · shortform-maclock 빌드 · 전달 · 검증 ──
test('macOS 2단계: 서명된 darwin-arm64 · darwin-x64 핀은 GitHub 공식 릴리스 형식(64자 hex · https · LGPL+OpenH264 · 대상별 판)이고 win32-x64 핀은 그대로다',()=>{
  const live=require('../src/shortform-ffmpeg-pins.cjs');
  assert.equal(live.SHORTFORM_FFMPEG_VERSION,'8.1.3-20261130');assert.equal(live.SHORTFORM_FFMPEG_RELEASE_TAG,'autobuild-2026-11-30-12-45');
  assert.deepEqual(Object.keys(live.SHORTFORM_FFMPEG_ARCHIVE_PINS).sort(),['darwin-arm64','darwin-x64','win32-x64']);
  const win=live.SHORTFORM_FFMPEG_ARCHIVE_PINS['win32-x64'];
  assert.equal(win.sha256,'a38f0e8a61686838186ac51e7b81afe3e23a5950b5e9346b38114689da8e02bc');assert.equal(win.version,undefined,'win32-x64는 공통 판을 쓴다');
  for(const arch of ['arm64','x64']){
    const pin=live.SHORTFORM_FFMPEG_ARCHIVE_PINS['darwin-'+arch];
    assert.ok(Object.isFrozen(pin)&&Object.isFrozen(pin.licenses));
    assert.equal(pin.version,'8.1.4-20261209');assert.equal(pin.releaseTag,'shortform-ffmpeg-macos-8.1.4');
    assert.equal(pin.file,'shortform-ffmpeg-8.1.4-darwin-'+arch+'.zip');assert.equal(pin.format,'zip');
    assert.equal(pin.url,'https://github.com/unmet23-lab/synk-policy/releases/download/shortform-ffmpeg-macos-8.1.4/'+pin.file);
    for(const key of ['sha256','ffmpegSha256','ffprobeSha256','licenseSha256'])assert.match(pin[key],/^[a-f0-9]{64}$/,arch+' '+key);
    assert.equal(pin.licenseFile,'LICENSE.txt');assert.deepEqual([...pin.licenses],['LGPL','OpenH264']);
    // 내려받기 도구의 파일명 · 주소 규칙도 통과한다
    assert.match(pin.file,/^(?:shortform-)?ffmpeg-[A-Za-z0-9._-]+\.zip$/);
  }
  assert.equal(live.SHORTFORM_FFMPEG_ARCHIVE_PINS['darwin-arm64'].sha256,'377282202a34471fe6bf496ec080e4212f7029797d771d6f6914437c81946382');
  assert.equal(live.SHORTFORM_FFMPEG_ARCHIVE_PINS['darwin-x64'].sha256,'82fc149d4af97528ff8d52959c0f9eddda1e838deb9f0f67b3ff6fe29f270731');
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/\/\^\(\?:shortform-\)\?ffmpeg-\[A-Za-z0-9\._-\]\+\\\.zip\$\/\.test\(pin\.file\)/);
});

test('macOS 2단계: darwin 합성 ZIP(bin/ffmpeg · bin/ffprobe · LICENSE.txt)을 준비 · 대상별 판으로 검증 · .app/Contents/Resources로 전달(0755) · 대조하고, win32 이름 항목은 꺼내지 않는다',t=>{
  const rt=sfRuntime();
  for(const arch of ['arm64','x64']){
    const a=sfMacArchive(t,arch),dest=path.join(sfTmp(t),'ff'),pin=a.pins['darwin-'+arch];
    // 기존 2인자 호출은 win32 이름(bin/ffmpeg.exe)을 찾으므로 darwin 아카이브에서는 멈춘다(하위 호환 기본값)
    assert.throws(()=>rt.readPinnedFfmpegArchiveEntries(a.file,pin),/exactly one .*bin\/ffmpeg\.exe/);
    const entries=rt.readPinnedFfmpegArchiveEntries(a.file,pin,{platform:'darwin'});
    assert.deepEqual([entries.ffmpeg,entries.ffprobe,entries.license],[...sfMacBytes(arch),SF_MAC_LICENSE]);
    const staged=rt.stageBundledShortformFfmpeg({platform:'darwin',arch,archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
    assert.deepEqual(fs.readdirSync(dest).sort(),['LICENSE.txt','ffmpeg','ffprobe','pin.json'],'ffplay는 꺼내지 않는다');
    if(process.platform!=='win32')for(const name of ['ffmpeg','ffprobe'])assert.equal(fs.statSync(path.join(dest,name)).mode&0o777,0o755,name);
    assert.equal(staged.manifest.version,'8.1.4-20261209','핀의 대상별 판을 적는다(공통 판 '+a.version+'이 아니다)');
    assert.deepEqual({platform:staged.manifest.platform,arch:staged.manifest.arch,archive:staged.manifest.archive},{platform:'darwin',arch,archive:pin.file});
    const bundle=rt.resolveShortformFfmpegBundle({platform:'darwin',arch,dir:dest,required:true,pins:a.pins,version:a.version,archivePath:a.file});
    assert.equal(bundle.trust,'pin');assert.deepEqual(bundle.licenses,['LGPL','OpenH264']);
    // pin.json 판이 공통 판이면(대상별 판과 다르면) 거절한다
    const forged=path.join(sfTmp(t),'forged');fs.cpSync(dest,forged,{recursive:true});
    const manifest=JSON.parse(fs.readFileSync(path.join(forged,'pin.json'),'utf8'));fs.writeFileSync(path.join(forged,'pin.json'),JSON.stringify({...manifest,version:a.version}));
    assert.throws(()=>rt.resolveShortformFfmpegBundle({platform:'darwin',arch,dir:forged,required:true,pins:a.pins,version:a.version}),/version differs from the signed pin/);
    // C2 · GC2: 실제 핀처럼 같은 판의 두 아키텍처 핀이 모두 있고 바이트는 서로 다르다. 다른 아키텍처로 넘긴 준비본은 판이 아니라 아키텍처 대조가 막는다
    const otherArch=arch==='arm64'?'x64':'arm64',other=sfMacArchive(t,otherArch),both={...a.pins,...other.pins};
    assert.equal(both['darwin-arm64'].version,both['darwin-x64'].version);
    assert.notEqual(both['darwin-arm64'].ffmpegSha256,both['darwin-x64'].ffmpegSha256,'두 아키텍처의 바이트가 다르다');
    assert.throws(()=>rt.resolveShortformFfmpegBundle({platform:'darwin',arch:otherArch,dir:dest,required:true,pins:both,version:a.version}),/pin\.json arch does not match the build target/);
    // pin.json의 arch만 고쳐 쓴 준비본은 그 아키텍처의 서명된 핀과 바이트가 달라 막힌다
    const relabeled=path.join(sfTmp(t),'relabeled');fs.cpSync(dest,relabeled,{recursive:true});
    fs.writeFileSync(path.join(relabeled,'pin.json'),JSON.stringify({...manifest,arch:otherArch}));
    assert.throws(()=>rt.resolveShortformFfmpegBundle({platform:'darwin',arch:otherArch,dir:relabeled,required:true,pins:both,version:a.version}),/signed pin|pinned official archive/);
    // .app/Contents/Resources/shortform-ffmpeg 전달 · 대조
    const appOutDir=path.join(sfTmp(t),'mac-'+arch),resources=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources');fs.mkdirSync(resources,{recursive:true});
    const delivered=rt.deliverShortformFfmpeg({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source:bundle});
    assert.equal(delivered.target,path.join(resources,'shortform-ffmpeg'));
    assert.deepEqual(fs.readdirSync(delivered.target).sort(),['LICENSE.txt','ffmpeg','ffprobe']);
    const verify=()=>rt.verifyDeliveredShortformFfmpeg({resourcesDir:resources,platform:'darwin',ffmpegSha256:bundle.ffmpegSha256,ffprobeSha256:bundle.ffprobeSha256,licenseFiles:bundle.licenseFiles,libs:bundle.libs});
    assert.equal(verify().target,delivered.target);
    if(process.platform!=='win32'){fs.chmodSync(path.join(delivered.target,'ffprobe'),0o644);assert.throws(verify,/ffprobe must be mode 0755/);fs.chmodSync(path.join(delivered.target,'ffprobe'),0o755);}
    fs.writeFileSync(path.join(delivered.target,'ffmpeg.exe'),'wrong name');assert.throws(verify,/unexpected file: ffmpeg\.exe/);fs.rmSync(path.join(delivered.target,'ffmpeg.exe'));
    fs.appendFileSync(path.join(delivered.target,'ffmpeg'),'resigned');assert.throws(verify,/ffmpeg does not match runtime\.json/);
  }
  // win32 아카이브(ffmpeg.exe)를 darwin 핀 자리로 준비하면 darwin 이름이 없어 멈춘다
  const win=sfArchive(t),dest=path.join(sfTmp(t),'ff');
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:win.file,destDir:dest,pins:{'darwin-arm64':win.pins['win32-x64']},version:win.version}),/exactly one .*bin\/ffmpeg$/);
});

test('macOS 2단계: prepareReleaseShortformFfmpeg는 darwin-arm64 · darwin-x64도 공식 핀 주소를 out 아래로 내려받아 검증하고(fail-closed), 우회 옵션은 거절한다',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs');
  for(const arch of ['arm64','x64']){
    const a=sfMacArchive(t,arch),root=sfTmp(t),urls=[];
    const out=path.join(root,'out');fs.mkdirSync(out);
    const bundle=await prepareReleaseShortformFfmpeg({},{platform:'darwin',arch,out,root,pins:a.pins,version:a.version,downloader:async(url,dest)=>{urls.push(url);fs.writeFileSync(dest,a.archive);}});
    assert.deepEqual(urls,[a.pins['darwin-'+arch].url]);
    assert.equal(bundle.trust,'pin');assert.equal(bundle.manifest.version,'8.1.4-20261209');
    assert.deepEqual(fs.readdirSync(bundle.dir).sort(),['LICENSE.txt','ffmpeg','ffprobe','pin.json']);
    await assert.rejects(prepareReleaseShortformFfmpeg({allowMissingShortformFfmpeg:'true'},{platform:'darwin',arch,out:path.join(root,'skip'),root,pins:a.pins,version:a.version}),/no option to skip/);
    const bad=path.join(root,'bad');fs.mkdirSync(bad);
    await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'darwin',arch,out:bad,root,pins:a.pins,version:a.version,downloader:async(url,dest)=>fs.writeFileSync(dest,Buffer.concat([a.archive,Buffer.from('x')]))}),/archive digest differs/);
    assert.equal(fs.existsSync(path.join(bad,'shortform-ffmpeg')),false);
  }
});

test('macOS 2단계: package.cjs · build-platform-release.cjs의 플랫폼 macOS signIgnore에 ffmpeg · ffprobe · shortform-maclock이 들어가고(재서명 차단), WORLD · Windows는 그대로다',()=>{
  const pkg=require('../tools/package.cjs'),rt=sfRuntime();
  assert.equal(rt.SHORTFORM_FFMPEG_MAC_SIGN_IGNORE,'/Contents/Resources/shortform-ffmpeg/(?:ffmpeg|ffprobe|[^/]+\\.dylib)$');
  assert.equal(rt.SHORTFORM_MACLOCK_MAC_SIGN_IGNORE,'/Contents/Resources/shortform-maclock/shortform-maclock$');
  const ff=new RegExp(rt.SHORTFORM_FFMPEG_MAC_SIGN_IGNORE),ml=new RegExp(rt.SHORTFORM_MACLOCK_MAC_SIGN_IGNORE),app='/x/SYNKPlatformPreview.app';
  assert.ok(ff.test(app+'/Contents/Resources/shortform-ffmpeg/ffmpeg')&&ff.test(app+'/Contents/Resources/shortform-ffmpeg/ffprobe'));
  assert.ok(!ff.test(app+'/Contents/Resources/shortform-ffmpeg/LICENSE.txt')&&!ff.test(app+'/Contents/Resources/shortform-ffmpeg/ffplay'));
  // D4: 공유 빌드의 동적 라이브러리(.dylib)도 재서명하지 않는다(봉인 해시 유지). 하위 폴더 · 다른 폴더의 dylib는 아니다
  assert.ok(ff.test(app+'/Contents/Resources/shortform-ffmpeg/libavcodec.61.dylib')&&ff.test(app+'/Contents/Resources/shortform-ffmpeg/libx264.dylib'));
  assert.ok(!ff.test(app+'/Contents/Resources/shortform-ffmpeg/sub/libavcodec.dylib')&&!ff.test(app+'/Contents/Resources/other/libavcodec.dylib')&&!ff.test(app+'/Contents/Resources/shortform-ffmpeg/libavcodec.dylib.txt'));
  assert.ok(ml.test(app+'/Contents/Resources/shortform-maclock/shortform-maclock')&&!ml.test(app+'/Contents/Resources/shortform-maclock/other'));
  for(const mode of ['development','release'])for(const arch of ['arm64','x64']){
    const ignore=pkg.configFor('platform',{mode,platform:'darwin',arch}).mac.signIgnore;
    assert.ok(ignore.includes(rt.SHORTFORM_FFMPEG_MAC_SIGN_IGNORE)&&ignore.includes(rt.SHORTFORM_MACLOCK_MAC_SIGN_IGNORE),mode+' '+arch);
  }
  assert.equal(pkg.configFor('world',{mode:'release',platform:'darwin',arch:'arm64'}).mac.signIgnore,undefined);
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/config\.mac\.signIgnore\.push\(SHORTFORM_FFMPEG_MAC_SIGN_IGNORE,SHORTFORM_MACLOCK_MAC_SIGN_IGNORE\);/);
  // 마운트한 DMG에서도 숏폼 FFmpeg · maclock을 대조한다
  assert.match(src,/if\(shortformFfmpeg\)shortformRuntime\(\)\.verifyDeliveredShortformFfmpeg\(\{resourcesDir:path\.join\(delivered,'Contents\/Resources'\),platform,/);
  // GB2: 마운트한 DMG의 maclock 대조는 if(shortformMaclock)로 건너뛸 수 없고 macOS 판이면 늘 실행한다
  assert.match(src,/if\(platform==='darwin'\)verifyDeliveredMaclockRuntime\(\{resources:path\.join\(delivered,'Contents\/Resources'\),platform,shortformMaclock,runtimeFile:path\.join\(stage,'runtime\.json'\)\}\);/);
  assert.doesNotMatch(src,/if\(shortformMaclock\)shortformRuntime\(\)\.verifyDeliveredShortformMaclock/);
  // macOS만 도우미를 빌드 · 봉인 · 전달한다(Windows는 null)
  assert.match(src,/const shortformMaclock=platform==='darwin'\?await /);
  assert.match(src,/delete runtime\.shortformMaclockSha256;if\(shortformMaclock\)runtime\.shortformMaclockSha256=shortformMaclock\.sha256;/);
  assert.match(src,/shortformRuntime\(\)\.deliverShortformMaclock\(\{appOutDir:context\.appOutDir,platform,productFilename:'SYNKPlatformPreview',source:shortformMaclock\}\)/);
});

test('macOS 2단계: compileShortformMaclock은 clang(-Werror · 12.0 · 단일 아키텍처) → lipo · otool(시스템 dylib만) → ad-hoc 서명 · 검증 → 실증 순서로만 통과한다',async t=>{
  const rt=sfRuntime(),src=path.join(__dirname,'..','src','native','shortform-maclock.c');
  const run=async({arch='arm64',lipo,otool,smoke}={})=>{
    // GB2: 명령 · 실증을 한 공유 기록(log)에 순서대로 남겨 서명 → 검증 → 실증 순서와 전체 인자를 함께 본다
    const outDir=path.join(sfTmp(t),'maclock'),calls=[],log=[];
    const commandImpl=(exe,args)=>{
      calls.push([exe,...args]);log.push([exe,...args]);
      if(exe==='clang'){fs.writeFileSync(args[args.indexOf('-o')+1],Buffer.from('\xcf\xfa\xed\xfe synthetic maclock '+args[args.indexOf('-arch')+1],'latin1'));return '';}
      if(exe==='lipo')return (lipo??(arch==='arm64'?'arm64':'x86_64'))+'\n';
      if(exe==='otool')return otool??(args[1]+':\n\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1345.0.0)\n');
      // GC3: 실제 codesign처럼 서명이 실행 파일 바이트를 바꾼다(서명 전에 잰 해시를 봉인하면 시험이 실패한다)
      if(exe==='codesign'&&args[0]==='--force')fs.appendFileSync(args.at(-1),'\nsignature:'+args[2]);
      return '';
    };
    const smokes=[];
    const result=await rt.compileShortformMaclock({sourceFile:src,outDir,arch,commandImpl,smokeImpl:async(bin,opts)=>{smokes.push([bin,opts.sha256]);log.push(['smoke',bin,opts.sha256]);if(smoke)await smoke(bin);}});
    return {result,calls,smokes,outDir,log};
  };
  for(const [arch,name] of [['arm64','arm64'],['x64','x86_64']]){
    const {result,calls,smokes,outDir,log}=await run({arch});
    assert.equal(result.binaryPath,path.join(outDir,'shortform-maclock'));assert.equal(result.sha256,sha256Hex(fs.readFileSync(result.binaryPath)));
    // GF4: 컴파일 · 검사 · 서명은 outDir 안의 이 실행만의 임시 폴더에서 하고, 게시한 최종 자리로만 실증한다
    const built=calls[0][calls[0].indexOf('-o')+1];
    assert.equal(path.dirname(path.dirname(built)),outDir);assert.notEqual(path.dirname(built),outDir);assert.equal(path.basename(built),'shortform-maclock');
    assert.deepEqual(calls[0],['clang','-O2','-Wall','-Wextra','-Werror','-mmacosx-version-min=12.0','-arch',name,'-o',built,src]);
    assert.deepEqual(calls.slice(1).map(c=>c.slice(0,3).join(' ')),['lipo -archs '+built,'otool -L '+built,'otool -l '+built,'codesign --force --sign','codesign --verify --strict']);
    assert.match(fs.readFileSync(result.binaryPath,'latin1'),/signature:-$/,'서명까지 끝난 바이트를 게시했다');
    // 서명은 ad-hoc 서명자(-)로 대상 바이너리 전체 경로에, 검증도 같은 경로에, 실증은 그 뒤 같은 바이트(해시)로
    assert.deepEqual(log.slice(-3),[
      ['codesign','--force','--sign','-',built],
      ['codesign','--verify','--strict','--verbose=2',built],
      ['smoke',result.binaryPath,result.sha256]],'서명 → 검증 → 실증 순서');
    assert.deepEqual(smokes,[[result.binaryPath,result.sha256]],'서명까지 끝난 바이트의 해시로 실증한다');
    assert.deepEqual(fs.readdirSync(outDir),['shortform-maclock']);
  }
  await assert.rejects(run({lipo:'x86_64 arm64'}),/CPU architecture differs/);
  await assert.rejects(run({otool:'bin:\n\t/usr/lib/libSystem.B.dylib (x)\n\t/opt/homebrew/lib/libcrypto.3.dylib (y)\n'}),/must link only system libraries: \/opt\/homebrew\/lib\/libcrypto\.3\.dylib/);
  await assert.rejects(run({smoke:async()=>{throw Error('Shortform maclock smoke test: UF_IMMUTABLE did not block another writer');}}),/did not block/);
  await assert.rejects(run({smoke:async bin=>fs.appendFileSync(bin,'x')}),/changed during the smoke test/);
  await assert.rejects(rt.compileShortformMaclock({sourceFile:src,outDir:sfTmp(t),arch:'universal',commandImpl:()=>''}),/darwin arm64 and x64 only/);
  const busy=sfTmp(t);fs.writeFileSync(path.join(busy,'leftover'),'x');
  await assert.rejects(rt.compileShortformMaclock({sourceFile:src,outDir:busy,arch:'arm64',commandImpl:()=>''}),/new or empty real directory/);
  assert.deepEqual(rt.foreignDylibs('x:\n\t/usr/lib/libSystem.B.dylib (a)\n\t/System/Library/Frameworks/Security.framework/Versions/A/Security (b)\n'),[]);
  // GF2 · F3: 데이터 볼륨 경로 · .. 섞인 경로 · 정규화하면 달라지는 경로는 외부 의존이고, 의존을 하나도 못 읽으면 통과시키지 않는다
  const only=dep=>rt.foreignDylibs('x:\n\t/usr/lib/libSystem.B.dylib (a)\n\t'+dep+' (b)\n',{libs:['libavcodec.61.dylib']});
  for(const dep of ['/System/Volumes/Data/Users/build/libExample.dylib','/usr/lib/../../opt/homebrew/lib/libx264.dylib','/usr/lib//libz.1.dylib','/usr/lib/./libz.1.dylib','/System/Library/../Volumes/Data/x.dylib','@rpath/libother.dylib','@loader_path/../libavcodec.61.dylib','@executable_path/libavcodec.61.dylib'])assert.deepEqual(only(dep),[dep]);
  for(const dep of ['@rpath/libavcodec.61.dylib','@loader_path/libavcodec.61.dylib','/usr/lib/libc++.1.dylib'])assert.deepEqual(only(dep),[]);
  for(const empty of ['','x:\n',undefined])assert.throws(()=>rt.foreignDylibs(empty),/no linked libraries/);
  await assert.rejects(run({otool:'bin:\n'}),/no linked libraries/);
});

test('F1 · GF1 · GF3 · GF4: 정식 판 도우미는 Developer ID(Hardened Runtime · 타임스탬프)로 서명 · 검증한 바이트만 봉인하고, 동시 빌드는 배타 게시하며, 링크를 타고 밖의 폴더 권한을 바꾸지 않는다',async t=>{
  const rt=sfRuntime(),src=path.join(__dirname,'..','src','native','shortform-maclock.c'),ID='Developer ID Application: SYNK Inc. (ABCDE12345)';
  const display=({arch='arm64',chain=[ID,'Developer ID Certification Authority','Apple Root CA'],flags='0x10000(runtime)',time='Timestamp=Dec 9, 2026 at 10:00:00 AM'}={})=>['Executable=/x','Format=Mach-O thin ('+arch+')','CodeDirectory v=20500 size=1 flags='+flags+' hashes=1+7 location=embedded','Signature size=9000',...chain.map(c=>'Authority='+c),time].join('\n');
  const runner=(arch,show=display({arch}))=>{
    const calls=[];
    const commandImpl=(exe,args,opts)=>{
      calls.push([exe,...args]);
      if(exe==='clang'){fs.writeFileSync(args[args.indexOf('-o')+1],'mach-o '+args[args.indexOf('-arch')+1]);return '';}
      if(exe==='lipo')return arch+'\n';
      if(exe==='otool')return args[1]+':\n\t/usr/lib/libSystem.B.dylib (x)\n';
      if(args[0]==='--force')fs.appendFileSync(args.at(-1),' signed-by '+args[2]);
      if(args[0]==='-dvv'){assert.deepEqual(opts,{withStderr:true},'서명 정보는 stderr로 나온다');return show;}
      return '';
    };
    return {calls,commandImpl};
  };
  const compile=(extra,r=runner('arm64'))=>rt.compileShortformMaclock({sourceFile:src,outDir:path.join(sfTmp(t),'m'),arch:'arm64',releaseMode:true,signIdentity:ID,commandImpl:r.commandImpl,smokeImpl:async()=>{},...extra});
  const r=runner('arm64'),ok=await compile({},r);
  assert.match(fs.readFileSync(ok.binaryPath,'utf8'),/signed-by Developer ID Application: SYNK/);assert.equal(ok.sha256,sha256Hex(fs.readFileSync(ok.binaryPath)));
  const sign=r.calls.filter(c=>c[0]==='codesign'),built=sign[0].at(-1);
  assert.deepEqual(sign,[['codesign','--force','--sign',ID,'--options','runtime','--timestamp',built],['codesign','--verify','--strict','--verbose=2','-R='+rt.DEVELOPER_ID_REQUIREMENT,built],['codesign','-dvv','--architecture','arm64',built]]);
  assert.equal(rt.DEVELOPER_ID_REQUIREMENT,'anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists');
  // 서명자가 없거나 ad-hoc이면 컴파일도 하지 않는다
  for(const signIdentity of ['-','',' - ',null,undefined]){const q=runner('arm64');await assert.rejects(compile({signIdentity},q),/must be signed with a Developer ID/,String(signIdentity));assert.deepEqual(q.calls,[]);}
  for(const [show,re] of [[display({chain:[ID,'SYNK Internal CA','SYNK Root']}),/incomplete Apple Developer ID certificate chain/],[display({flags:'0x0(none)'}),/Hardened Runtime/],[display({time:'Signed Time=now'}),/timestamp/],[display({arch:'x86_64'}),/embedded arm64 Mach-O/]])await assert.rejects(compile({},runner('arm64',show)),re);
  // 실패한 빌드는 임시 폴더도 결과도 남기지 않는다
  const failed=path.join(sfTmp(t),'m');await assert.rejects(compile({outDir:failed},runner('arm64',display({flags:'0x0(none)'}))));assert.deepEqual(fs.readdirSync(failed),[]);
  // GF4: 같은 outDir에서 겹친 두 아키텍처 빌드는 한쪽만 게시한다. 늦은 쪽이 앞선 바이트를 덮거나 봉인하지 못한다
  const shared=path.join(sfTmp(t),'shared'),outer=runner('arm64');
  const outerImpl=(exe,args,opts)=>{const out=outer.commandImpl(exe,args,opts);if(exe==='codesign'&&args[0]==='-dvv')fs.writeFileSync(path.join(shared,'shortform-maclock'),'other arch won the race');return out;};
  await assert.rejects(compile({outDir:shared,commandImpl:outerImpl}),/already published to this directory/);
  assert.equal(fs.readFileSync(path.join(shared,'shortform-maclock'),'utf8'),'other arch won the race','덮어쓰지 않았다');
  assert.deepEqual(fs.readdirSync(shared),['shortform-maclock'],'진 쪽의 임시 폴더는 치웠다');
  // GF3: 상위 경로가 링크면 만들거나 권한을 바꾸기 전에 멈춘다
  const work=sfTmp(t),outside=path.join(work,'outside'),link=path.join(work,'link');fs.mkdirSync(path.join(outside,'out'),{recursive:true});
  if(process.platform!=='win32')fs.chmodSync(path.join(outside,'out'),0o700);
  fs.symlinkSync(outside,link,process.platform==='win32'?'junction':'dir');
  const q=runner('arm64');await assert.rejects(compile({outDir:path.join(link,'out')},q),/contains a link or junction/);await assert.rejects(compile({outDir:path.join(link,'new','deep')},q),/contains a link or junction/);
  assert.deepEqual(q.calls,[]);assert.deepEqual(fs.readdirSync(outside),['out']);assert.deepEqual(fs.readdirSync(path.join(outside,'out')),[]);
  if(process.platform!=='win32'){
    assert.equal(fs.statSync(path.join(outside,'out')).mode&0o7777,0o700,'밖의 폴더 권한은 그대로다');
    // F2: umask 0002에서도 새로 만든 중간 폴더까지 0755다
    const base=sfTmp(t),old=process.umask(0o002);let made;
    try{made=await compile({outDir:path.join(base,'stage','maclock-arm64')});}finally{process.umask(old);}
    for(const d of [path.dirname(made.dir),made.dir])assert.equal(fs.statSync(d).mode&0o7777,0o755,d);
  }
});

test('r6 F1 · F2 · GF3 · GF10 · F6',{skip:process.platform==='win32'},async t=>{
  const rt=sfRuntime(),work=sfTmp(t),res=path.join(work,'Resources'),dir=path.join(res,'shortform-ffmpeg');
  fs.mkdirSync(dir,{recursive:true});fs.chmodSync(dir,0o755);
  const files={ffmpeg:'a',ffprobe:'b','libavcodec.61.dylib':'l','LICENSE.txt':'c'},h=b=>sha256Hex(Buffer.from(b));
  for(const [n,b] of Object.entries(files)){fs.writeFileSync(path.join(dir,n),b);fs.chmodSync(path.join(dir,n),n==='LICENSE.txt'?0o644:0o755);}
  const args={resourcesDir:res,platform:'darwin',ffmpegSha256:h('a'),ffprobeSha256:h('b'),licenseFiles:{'LICENSE.txt':h('c')},libs:{'libavcodec.61.dylib':h('l')}};
  assert.ok(rt.verifyDeliveredShortformFfmpeg(args));
  fs.chmodSync(path.join(dir,'libavcodec.61.dylib'),0o775);
  assert.throws(()=>rt.verifyDeliveredShortformFfmpeg(args),/libavcodec\.61\.dylib must be mode 0755/);
  fs.chmodSync(path.join(dir,'libavcodec.61.dylib'),0o755);fs.chmodSync(path.join(dir,'LICENSE.txt'),0o666);
  assert.throws(()=>rt.verifyDeliveredShortformFfmpeg(args),/LICENSE\.txt must be mode 0644/);
  const lc=p=>'  cmd LC_RPATH\n  cmdsize 32\n  path '+p+' (offset 12)\n';
  assert.deepEqual(rt.parseMacRpaths(lc('@loader_path/')+lc('/opt/x')),['@loader_path/','/opt/x']);
  const L='x:\n\t/usr/lib/libSystem.B.dylib (a)\n\t@rpath/libavcodec.61.dylib (b)\n',libs=['libavcodec.61.dylib'];
  assert.deepEqual(rt.foreignDylibs(L,{libs,rpaths:['@loader_path']}),[]);
  for(const rpaths of [[],['@loader_path','/usr/local/lib']])assert.deepEqual(rt.foreignDylibs(L,{libs,rpaths}),['@rpath/libavcodec.61.dylib']);
  assert.deepEqual(rt.verifyMacBinaryDependencies('/b',{libs,run:(exe,a)=>(a[0]==='-L'?L:lc('/opt/x'))}),['@rpath/libavcodec.61.dylib']);
  const cmd=(exe,a)=>{if(exe==='clang'){fs.writeFileSync(a[a.indexOf('-o')+1],'bin');return'';}if(exe==='lipo')return'arm64\n';if(exe==='otool')return a[1]+':\n\t/usr/lib/libSystem.B.dylib (x)\n';return'';};
  const own=path.join(work,'own');fs.mkdirSync(own);fs.chmodSync(own,0o700);
  await rt.compileShortformMaclock({sourceFile:path.join(__dirname,'..','src','native','shortform-maclock.c'),outDir:own,arch:'arm64',commandImpl:cmd,smokeImpl:async()=>{}});
  assert.equal(fs.statSync(own).mode&0o7777,0o700);
  assert.match(fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8'),/!lstatOrNull\(cur\) && path\.dirname\(cur\) !== cur/);
});

test('GF5: 배달본 검증은 Contents/Resources 자체가 링크면 거절한다(숏폼 FFmpeg · shortform-maclock)',t=>{
  const rt=sfRuntime(),work=sfTmp(t),real=path.join(work,'real'),linked=path.join(work,'Resources');
  fs.mkdirSync(path.join(real,'shortform-maclock'),{recursive:true});fs.mkdirSync(path.join(real,'shortform-ffmpeg'));
  fs.writeFileSync(path.join(real,'shortform-maclock','shortform-maclock'),'helper');
  for(const [name,body] of [['ffmpeg','a'],['ffprobe','b'],['LICENSE.txt','c']])fs.writeFileSync(path.join(real,'shortform-ffmpeg',name),body);
  if(process.platform!=='win32')for(const d of ['shortform-maclock','shortform-ffmpeg']){fs.chmodSync(path.join(real,d),0o755);for(const n of fs.readdirSync(path.join(real,d)))fs.chmodSync(path.join(real,d,n),n==='LICENSE.txt'?0o644:0o755);}
  fs.symlinkSync(real,linked,process.platform==='win32'?'junction':'dir');
  const ml=resourcesDir=>rt.verifyDeliveredShortformMaclock({resourcesDir,platform:'darwin',sha256:sha256Hex(Buffer.from('helper'))});
  const ffArgs=resourcesDir=>({resourcesDir,platform:'darwin',ffmpegSha256:sha256Hex(Buffer.from('a')),ffprobeSha256:sha256Hex(Buffer.from('b')),licenseFiles:{'LICENSE.txt':sha256Hex(Buffer.from('c'))},libs:{}});
  assert.ok(ml(real));assert.ok(rt.verifyDeliveredShortformFfmpeg(ffArgs(real)));assert.ok(require('../tools/package.cjs').verifyDeliveredShortformFfmpeg(ffArgs(real)));
  for(const run of [()=>ml(linked),()=>rt.verifyDeliveredShortformFfmpeg(ffArgs(linked)),()=>require('../tools/package.cjs').verifyDeliveredShortformFfmpeg(ffArgs(linked))])assert.throws(run,/resources directory must be a real directory/);
});

test('GF6 · E3 · GE9: 기본 탐색은 대상별 .stage를 공용 폴더보다 먼저 보고, 공용 pin.json이 손상 · 링크 · 필수 칸 누락이면 다운로드로 넘어가지 않고 멈추며, 보관본을 주면 두 준비 폴더를 모두 건너뛴다',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs'),rt=sfRuntime();
  const root=sfTmp(t),win=sfArchive(t),mac=sfMacArchive(t,'arm64'),shared=path.join(root,'build','shortform-ffmpeg'),target=path.join(root,'.stage','shortform-ffmpeg','darwin-arm64');
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:win.file,destDir:shared,pins:win.pins,version:win.version});
  rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:mac.file,destDir:target,pins:mac.pins,version:mac.version});
  assert.equal(rt.resolveShortformFfmpegBundle({root,platform:'darwin',arch:'arm64',required:true,pins:mac.pins,version:mac.version}).dir,target);
  assert.equal(rt.resolveShortformFfmpegBundle({root,platform:'win32',arch:'x64',required:true,pins:win.pins,version:win.version}).dir,shared,'Windows는 공용 폴더 그대로');
  // 보관본을 명시하면 대상별 준비 폴더가 이미 있어도(손상돼 있어도) 그 보관본에서 꺼낸다
  fs.appendFileSync(path.join(target,'ffmpeg'),'stale');
  let n=0;const prepare=(options,extra={})=>prepareReleaseShortformFfmpeg(options,{platform:'darwin',arch:'arm64',out:path.join(root,'out'+(++n)),root,pins:mac.pins,version:mac.version,downloader:async()=>{throw Error('must not download');},...extra});
  const viaArchive=await prepare({shortformFfmpegArchive:mac.file});
  assert.equal(viaArchive.dir,path.join(root,'out'+n,'shortform-ffmpeg'));assert.equal(viaArchive.trust,'pin');
  await assert.rejects(prepare({}),/does not match pin\.json/,'보관본이 없으면 대상별 준비본을 그대로 검사한다');
  fs.rmSync(target,{recursive:true});
  // 공용 pin.json: 온전한 다른 대상이면 건너뛰고(다운로드), 손상됐으면 다운로드로 가리지 않고 멈춘다
  const pinFile=path.join(shared,'pin.json'),good=JSON.parse(fs.readFileSync(pinFile,'utf8'));
  await assert.rejects(prepare({}),/must not download/);
  for(const [body,re] of [['{broken',/not valid JSON/],['[]',/must be an object/],['{}',/needs lowercase SHA-256/],[JSON.stringify({...good,arch:undefined}),/pin\.json/],[JSON.stringify({...good,platform:undefined}),/pin\.json/],[JSON.stringify({...good,platform:'plan9',arch:'mips'}),/pin\.json/]]){
    fs.writeFileSync(pinFile,body);await assert.rejects(prepare({}),re,body.slice(0,60));
  }
  const elsewhere=path.join(root,'pin-elsewhere.json');fs.writeFileSync(elsewhere,JSON.stringify(good));fs.rmSync(pinFile);
  let linked=false;try{fs.symlinkSync(elsewhere,pinFile,'file');linked=true;}catch{/* 파일 링크를 못 만드는 PC */}
  if(linked)await assert.rejects(prepare({}),/must be a regular file \(not a link\)/);
});

test('macOS 2단계: deliverShortformMaclock · verifyDeliveredShortformMaclock은 Contents/Resources/shortform-maclock/shortform-maclock 하나(0755 · 일반 파일 · 봉인 해시)만 받고 나머지는 fail-closed로 거절한다',t=>{
  const rt=sfRuntime(),work=sfTmp(t),bin=path.join(work,'built','shortform-maclock');
  fs.mkdirSync(path.dirname(bin));fs.writeFileSync(bin,Buffer.from('\xcf\xfa\xed\xfe synthetic maclock','latin1'));
  const source={dir:path.dirname(bin),binaryPath:bin,sha256:sha256Hex(fs.readFileSync(bin))};
  const appOutDir=path.join(work,'mac-arm64'),resources=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources');fs.mkdirSync(resources,{recursive:true});
  const target=path.join(resources,'shortform-maclock');fs.mkdirSync(target);fs.writeFileSync(path.join(target,'stale'),'old build');
  const delivered=rt.deliverShortformMaclock({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source});
  assert.equal(delivered.binaryPath,path.join(target,'shortform-maclock'));
  assert.deepEqual(fs.readdirSync(target),['shortform-maclock'],'남은 파일은 싣지 않는다');
  const verify=(extra={})=>rt.verifyDeliveredShortformMaclock({resourcesDir:resources,platform:'darwin',sha256:source.sha256,...extra});
  assert.equal(verify().sha256,source.sha256);
  assert.throws(()=>verify({platform:'win32'}),/macOS only/);
  assert.throws(()=>verify({sha256:'A'.repeat(64)}),/no sealed digest/);
  assert.throws(()=>verify({sha256:'e'.repeat(64)}),/does not match runtime\.json/);
  if(process.platform!=='win32'){fs.chmodSync(delivered.binaryPath,0o700);assert.throws(verify,/mode 0755/);fs.chmodSync(delivered.binaryPath,0o755);}
  fs.writeFileSync(path.join(target,'extra'),'x');assert.throws(verify,/only the helper/);fs.rmSync(path.join(target,'extra'));
  fs.appendFileSync(delivered.binaryPath,'resigned');assert.throws(verify,/does not match runtime\.json/);
  fs.rmSync(target,{recursive:true});assert.throws(verify,/directory is missing/);
  // 빌드 뒤 원본이 바뀌었거나 Windows 대상이면 전달하지 않는다
  fs.appendFileSync(bin,'x');assert.throws(()=>rt.deliverShortformMaclock({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source}),/changed after it was built/);
  assert.throws(()=>rt.deliverShortformMaclock({appOutDir,platform:'win32',source}),/macOS only/);
  // Resources가 링크면 링크 너머를 지우지 않고 멈춘다
  const outside=path.join(work,'outside'),linked=path.join(work,'linked-app');fs.mkdirSync(path.join(outside,'shortform-maclock'),{recursive:true});fs.writeFileSync(path.join(outside,'shortform-maclock','keep'),'keep');
  fs.mkdirSync(path.join(linked,'SYNKPlatformPreview.app','Contents'),{recursive:true});fs.symlinkSync(outside,path.join(linked,'SYNKPlatformPreview.app','Contents','Resources'),process.platform==='win32'?'junction':'dir');
  fs.writeFileSync(bin,Buffer.from('fresh'));
  assert.throws(()=>rt.deliverShortformMaclock({appOutDir:linked,platform:'darwin',productFilename:'SYNKPlatformPreview',source:{...source,sha256:sha256Hex(Buffer.from('fresh'))}}),/contains a link/);
  assert.equal(fs.readFileSync(path.join(outside,'shortform-maclock','keep'),'utf8'),'keep');
});

test('macOS 2단계: verifyDeliveredMaclockRuntime은 runtime.json shortformMaclockSha256과 실린 도우미를 대조하고, 싣지 않은 판(Windows)에는 봉인값 · 폴더가 모두 없어야 한다',t=>{
  const {verifyDeliveredMaclockRuntime:verify,verifyDeliveredRuntime}=require('../tools/build-platform-release.cjs'),rt=sfRuntime(),work=sfTmp(t);
  const bin=path.join(work,'built','shortform-maclock');fs.mkdirSync(path.dirname(bin));fs.writeFileSync(bin,'synthetic maclock');
  const shortformMaclock={dir:path.dirname(bin),binaryPath:bin,sha256:sha256Hex(fs.readFileSync(bin))};
  const appOutDir=path.join(work,'mac'),resources=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources');fs.mkdirSync(resources,{recursive:true});
  const runtimeFile=path.join(work,'runtime.json'),writeRuntime=value=>fs.writeFileSync(runtimeFile,JSON.stringify(value));
  writeRuntime({});
  // GB2: macOS 판은 도우미 없이 통과하지 못한다(봉인값 · 폴더가 모두 없어도 멈춘다). 싣지 않는 Windows 판만 null
  assert.throws(()=>verify({resources,platform:'darwin',runtimeFile}),/macOS release build requires verified shortform-maclock/);
  assert.throws(()=>verify({resources,platform:'darwin',runtimeFile,shortformMaclock:{binaryPath:bin}}),/macOS release build requires verified shortform-maclock/);
  assert.equal(verify({resources,platform:'win32',runtimeFile}),null,'Windows 미동봉 판');
  writeRuntime({shortformMaclockSha256:shortformMaclock.sha256});
  assert.throws(()=>verify({resources,platform:'win32',runtimeFile}),/shortform maclock was not verified/);
  rt.deliverShortformMaclock({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source:shortformMaclock});
  assert.equal(verify({resources,platform:'darwin',runtimeFile,shortformMaclock}),path.join(resources,'shortform-maclock','shortform-maclock'));
  // 기존 motif · FFmpeg 대조 함수는 maclock 봉인값을 건드리지 않는다(기존 호출 모양 그대로)
  assert.equal(verifyDeliveredRuntime({resources,platform:'darwin',motifNode:null,runtimeFile}),null);
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/verifyDeliveredMaclockRuntime\(\{resources,platform,shortformMaclock,runtimeFile:path\.join\(stage,'runtime\.json'\)\}\);/);
  writeRuntime({shortformMaclockSha256:'e'.repeat(64)});
  assert.throws(()=>verify({resources,platform:'darwin',runtimeFile,shortformMaclock}),/runtime\.json shortform maclock pin differs/);
  writeRuntime({});
  assert.throws(()=>verify({resources,platform:'win32',runtimeFile}),/shortform maclock was not verified/,'봉인값 없이 폴더만 남아도 멈춘다');
  assert.throws(()=>verify({resources,platform:'darwin',runtimeFile,shortformMaclock}),/runtime\.json shortform maclock pin differs/,'macOS 판은 봉인값이 빠지면 멈춘다');
});

// ── 2단계 교차 검수 GB2 · GB3 · GB4 · GB5 · B1 ──
test('GB2: macOS 릴리스 빌드는 shortform-maclock을 반드시 컴파일 · 검증하고(없으면 멈춤), 마운트한 DMG에서도 무조건 다시 대조한다',async t=>{
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/if\(platform==='darwin'\)assert\(shortformMaclock&&typeof shortformMaclock\.binaryPath==='string'&&\/\^\[a-f0-9\]\{64\}\$\/\.test\(shortformMaclock\.sha256\),'macOS release build requires verified shortform-maclock'\);/);
  const iCompile=src.indexOf('compileShortformMaclock)({sourceFile'),iCheck=src.lastIndexOf("'macOS release build requires verified shortform-maclock');");
  assert.ok(iCompile>=0,'컴파일 호출이 있다');assert.ok(iCheck>=0,'확인이 있다');
  assert.ok(iCheck>iCompile,'컴파일 직후 확인');
  // GC4: 자격 증명을 받지 않는 프리뷰 도구는 ad-hoc임을 명시하고, 정식 판(package.cjs)은 releaseMode · 서명자를 실제 컴파일 호출에 넘긴다
  assert.match(src,/compileShortformMaclock\)\(\{sourceFile:[^;]*releaseMode:false,signIdentity:'-'/);
  const pkg=require('../tools/package.cjs'),ID='Developer ID Application: SYNK Inc. (ABCDE12345)',asked=[];
  const compileImpl=async options=>{asked.push(options);return {binaryPath:'/built/shortform-maclock',sha256:'a'.repeat(64)};};
  const opts=pkg.parseOptions(['--mode=release','--platform=darwin','--arch=x64','--client=platform','--shortform-maclock-sign-identity='+ID]);
  const built=await pkg.compileReleaseShortformMaclock(opts,{desktopRoot:path.join(__dirname,'..'),compileImpl});
  assert.equal(built.binaryPath,'/built/shortform-maclock');
  assert.deepEqual(asked.map(o=>[o.releaseMode,o.signIdentity,o.arch]),[[true,ID,'x64']]);
  assert.ok(asked[0].sourceFile.endsWith(path.join('src','native','shortform-maclock.c'))&&fs.existsSync(asked[0].sourceFile));
  for(const o of [{...opts,mode:'development'},{...opts,platform:'win32'},{...opts,shortformMaclockSignIdentity:undefined}])assert.equal(await pkg.compileReleaseShortformMaclock(o,{compileImpl}),null);
  assert.equal(asked.length,1);
  for(const bad of [['--mode=development'],['--mode=release','--shortform-maclock=/x']])assert.throws(()=>pkg.parseOptions(['--platform=darwin','--arch=arm64','--shortform-maclock-sign-identity='+ID,...bad]),/only with --platform=darwin --mode=release/);
  const main=fs.readFileSync(path.join(__dirname,'..','tools','package.cjs'),'utf8').split('async function main(')[1];
  assert.ok(main.indexOf('await compileReleaseShortformMaclock(options)')>=0&&main.indexOf('await compileReleaseShortformMaclock(options)')<main.indexOf('prepare(id,options)'),'준비 단계 전에 서명본을 만든다');
  assert.match(src,/function verifyDeliveredMaclockRuntime\(\{resources,platform,shortformMaclock=null,runtimeFile\}\)\{\s*if\(platform==='darwin'\)assert\(shortformMaclock&&typeof shortformMaclock\.sha256==='string','macOS release build requires verified shortform-maclock'\);/);
  const {verifyDeliveredMaclockRuntime}=require('../tools/build-platform-release.cjs');
  assert.throws(()=>verifyDeliveredMaclockRuntime({resources:sfTmp(t),platform:'darwin',shortformMaclock:{binaryPath:'/x'},runtimeFile:'/none'}),/macOS release build requires verified shortform-maclock/);
});

test('GB4: prepareReleaseShortformFfmpeg는 대상별 준비 폴더(.stage/shortform-ffmpeg/<platform>-<arch>)를 공용 build/shortform-ffmpeg보다 먼저 쓴다(Windows 준비본이 남아 있어도 macOS 판이 멈추지 않는다)',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs'),rt=sfRuntime();
  const root=sfTmp(t),win=sfArchive(t),mac=sfMacArchive(t,'arm64',{version:SF_VERSION});
  rt.stageBundledShortformFfmpeg({platform:'win32',arch:'x64',archivePath:win.file,destDir:path.join(root,'build','shortform-ffmpeg'),pins:win.pins,version:win.version});
  const noDownload=async()=>{throw Error('must not download');};
  // D5: 대상별 준비본이 없고 공용 폴더가 다른 대상(win32)의 준비본이면 그 폴더를 고르지 않고 공식 다운로드로 내려간다
  await assert.rejects(prepareReleaseShortformFfmpeg({},{platform:'darwin',arch:'arm64',out:path.join(root,'out0'),root,pins:mac.pins,version:mac.version,downloader:noDownload}),/must not download/);
  const viaDownload=await prepareReleaseShortformFfmpeg({},{platform:'darwin',arch:'arm64',out:path.join(root,'out0b'),root,pins:mac.pins,version:mac.version,downloader:async(url,dest)=>fs.copyFileSync(mac.file,dest)});
  assert.equal(viaDownload.dir,path.join(root,'out0b','shortform-ffmpeg'),'공식 다운로드 경로로 준비했다');
  // D5: 보관본(--shortform-ffmpeg-archive)을 명시하면 공용 폴더가 같은 대상이어도 고르지 않고 그 보관본으로 준비한다
  const viaArchive=await prepareReleaseShortformFfmpeg({shortformFfmpegArchive:win.file},{platform:'win32',arch:'x64',out:path.join(root,'out0c'),root,pins:win.pins,version:win.version,downloader:noDownload});
  assert.equal(viaArchive.dir,path.join(root,'out0c','shortform-ffmpeg'),'공용 build/shortform-ffmpeg가 아니라 보관본에서 준비했다');
  const target=path.join(root,'.stage','shortform-ffmpeg','darwin-arm64');
  rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:mac.file,destDir:target,pins:mac.pins,version:mac.version});
  const bundle=await prepareReleaseShortformFfmpeg({},{platform:'darwin',arch:'arm64',out:path.join(root,'out1'),root,pins:mac.pins,version:mac.version,downloader:noDownload});
  assert.equal(bundle.dir,target);
  assert.equal(bundle.trust,'pin');
  // Windows 판은 여전히 공용 폴더를 쓴다
  assert.equal((await prepareReleaseShortformFfmpeg({},{platform:'win32',arch:'x64',out:path.join(root,'out2'),root,pins:win.pins,version:win.version,downloader:noDownload})).dir,path.join(root,'build','shortform-ffmpeg'));
  // --shortform-ffmpeg-dir이 있으면 자동 검색 자리(.stage/shortform-ffmpeg/darwin-arm64)보다 그것이 우선이다(따로 준비한 전용 폴더로 증명)
  const custom=path.join(root,'custom-ffmpeg');
  rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:mac.file,destDir:custom,pins:mac.pins,version:mac.version});
  assert.notEqual(custom,target);
  assert.equal((await prepareReleaseShortformFfmpeg({shortformFfmpegDir:custom},{platform:'darwin',arch:'arm64',out:path.join(root,'out3'),root,pins:mac.pins,version:mac.version,downloader:noDownload})).dir,custom);
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/const stagedDir=dir\|\|archive\?null:existsEntry\(targetStaged\)\?targetStaged:sharedFits\(\)\?sharedStaged:null;/);
  assert.match(src,/if\(st\.isSymbolicLink\(\)\|\|!st\.isDirectory\(\)\)return true;\s*const pinFile=/,'깨진 링크는 지금처럼 골라 거절한다(GA2)');
});

test('GB3: 전달된 macOS ffmpeg · ffprobe · shortform-maclock과 그 폴더는 권한 0o7777 전체가 정확히 0755여야 한다(setuid · setgid · sticky · 그룹/타인 쓰기 거절)',{skip:process.platform==='win32'?'POSIX 권한 비트가 없는 Windows':false},t=>{
  const rt=sfRuntime(),a=sfMacArchive(t,'arm64'),dest=path.join(sfTmp(t),'ff');
  rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:a.file,destDir:dest,pins:a.pins,version:a.version});
  // 준비본 권한은 전달 때 다시 0755로 쓰므로(복사 · chmod) 대조는 전달된 산출물에서 한다
  const bundle=rt.resolveShortformFfmpegBundle({platform:'darwin',arch:'arm64',dir:dest,required:true,pins:a.pins,version:a.version});
  const appOutDir=path.join(sfTmp(t),'mac'),resources=path.join(appOutDir,'SYNKPlatformPreview.app','Contents','Resources');fs.mkdirSync(resources,{recursive:true});
  const delivered=rt.deliverShortformFfmpeg({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source:bundle});
  const verify=()=>rt.verifyDeliveredShortformFfmpeg({resourcesDir:resources,platform:'darwin',ffmpegSha256:bundle.ffmpegSha256,ffprobeSha256:bundle.ffprobeSha256,licenseFiles:bundle.licenseFiles,libs:bundle.libs});
  assert.ok(verify());
  // C1: macOS의 비-root는 일반 파일에 sticky(EFTYPE)를, 소속하지 않은 그룹 파일에 setgid(EPERM)를 걸 수 없다.
  // 그룹 · 타인 쓰기는 어디서나 반드시 확인하고, 특수 비트는 커널이 실제로 걸어 준 경우에만 더 확인한다
  const special=(file,mode,check)=>{try{fs.chmodSync(file,mode);}catch(error){assert.ok(['EFTYPE','EPERM','EINVAL'].includes(error.code)||error.errno===-79,String(error));return false;}
    if((fs.statSync(file).mode&0o7777)!==mode){fs.chmodSync(file,0o755);return false;}check();fs.chmodSync(file,0o755);return true;};
  const ffprobe=path.join(delivered.target,'ffprobe');
  for(const mode of [0o775,0o777]){fs.chmodSync(ffprobe,mode);assert.throws(verify,/ffprobe must be mode 0755/,mode.toString(8));fs.chmodSync(ffprobe,0o755);}
  assert.equal(special(ffprobe,0o4755,()=>assert.throws(verify,/ffprobe must be mode 0755/)),true,'setuid는 자기 파일이면 늘 걸린다');
  for(const mode of [0o2755,0o1755])special(ffprobe,mode,()=>assert.throws(verify,/ffprobe must be mode 0755/,mode.toString(8)));
  fs.chmodSync(delivered.target,0o775);assert.throws(verify,/directory must be mode 0755/);fs.chmodSync(delivered.target,0o755);
  // maclock 전달본
  const helper=path.join(sfTmp(t),'shortform-maclock');fs.writeFileSync(helper,'\xcf\xfa\xed\xfe synthetic maclock');
  const source={binaryPath:helper,sha256:sha256Hex(fs.readFileSync(helper))};
  const out=rt.deliverShortformMaclock({appOutDir,platform:'darwin',productFilename:'SYNKPlatformPreview',source});
  const verifyMl=()=>rt.verifyDeliveredShortformMaclock({resourcesDir:resources,platform:'darwin',sha256:source.sha256});
  assert.equal(out.binaryPath,verifyMl().binaryPath);
  for(const mode of [0o775,0o757,0o777]){fs.chmodSync(out.binaryPath,mode);assert.throws(verifyMl,/shortform maclock must be mode 0755/,mode.toString(8));fs.chmodSync(out.binaryPath,0o755);}
  for(const mode of [0o4755,0o2755,0o1755])special(out.binaryPath,mode,()=>assert.throws(verifyMl,/shortform maclock must be mode 0755/,mode.toString(8)));
  fs.chmodSync(path.dirname(out.binaryPath),0o775);assert.throws(verifyMl,/directory must be mode 0755/);fs.chmodSync(path.dirname(out.binaryPath),0o755);
  assert.ok(verifyMl());
});

test('B1: compileShortformMaclock은 이 호스트에서 실행할 수 없는 아키텍처면 기본 실증을 돌리지 않고 분명한 메시지로 멈춘다(arm64 호스트의 x64는 Rosetta로 허용)',async t=>{
  const rt=sfRuntime(),src=path.join(__dirname,'..','src','native','shortform-maclock.c');
  assert.deepEqual([['arm64','arm64'],['x64','x64'],['arm64','x64'],['x64','arm64']].map(([h,a])=>rt.canExecuteMaclockArch(h,a)),[true,true,true,false]);
  const commandImpl=(exe,args)=>{
    if(exe==='clang'){fs.writeFileSync(args[args.indexOf('-o')+1],Buffer.from('\xcf\xfa\xed\xfe synthetic maclock','latin1'));return '';}
    if(exe==='lipo')return (args[1].includes('x64')?'x86_64':'arm64')+'\n';
    if(exe==='otool')return args[1]+':\n\t/usr/lib/libSystem.B.dylib (x)\n';
    return '';
  };
  const lipoFor=arch=>(exe,args)=>(exe==='lipo'?(arch==='x64'?'x86_64':'arm64')+'\n':commandImpl(exe,args));
  await assert.rejects(rt.compileShortformMaclock({sourceFile:src,outDir:path.join(sfTmp(t),'m'),arch:'arm64',hostArch:'x64',commandImpl:lipoFor('arm64')}),
    /Cannot execute darwin-arm64 shortform-maclock smoke test on x64 host; build on a native arm64 macOS host/);
  // 주입한 실증(시험 · 사전 검증)은 호스트 아키텍처와 무관하게 돌릴 수 있다
  const smokes=[];
  const r=await rt.compileShortformMaclock({sourceFile:src,outDir:path.join(sfTmp(t),'m'),arch:'arm64',hostArch:'x64',commandImpl:lipoFor('arm64'),smokeImpl:async bin=>smokes.push(bin)});
  assert.deepEqual(smokes,[r.binaryPath]);
  const code=fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8');
  assert.ok(code.indexOf('canExecuteMaclockArch(hostArch, arch)')<code.indexOf('await smokeImpl(binaryPath'),'실증 바로 앞에서 확인');
});

test('GB5 · GD4: 도우미 실증은 실제 크래시(SIGKILL)로 남은 잠금을 dev만 · ino만 · ctime만 다르거나 ctime이 없는 식별값으로는 풀지 않고, 잠근 직후 ctime까지 맞는 식별값으로 푼 뒤 같은 (dev, ino, size) · 같은 SHA-256인지 대조한다',()=>{
  const code=fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8');
  const start=code.indexOf('async function smokeTestShortformMaclock'),end=code.indexOf('function canExecuteMaclockArch');
  assert.ok(start>=0&&end>start);
  const fn=code.slice(start,end);
  const order=['const crashWritten = await lock.writeBytesAndSync(crash.handle,','const id = { dev: cst.dev, ino: cst.ino, ctimeSec: crashWritten.ctimeSec, ctimeNsec: crashWritten.ctimeNsec };',
    'await killWorker(worker);','const orig = identityOf(crashFile);','const origSha256 = sha256File(crashFile);',
    '{ ...id, dev: String(BigInt(cst.dev) + 1n) }','{ ...id, ino: String(BigInt(cst.ino) + 1n) }','{ ...id, ctimeNsec: String((BigInt(id.ctimeNsec) + 1n) % 1000000000n) }','{ ...id, ctimeSec: String(BigInt(id.ctimeSec) + 1n) }',
    '{ dev: cst.dev, ino: cst.ino }','const cleared = await lock.clearImmutableByIdentity(crashFile, id);',
    'after.dev === orig.dev && after.ino === orig.ino && after.size === orig.size','sha256File(crashFile) === origSha256'];
  order.reduce((at,part)=>{const i=fn.indexOf(part);assert.ok(i>=0&&i>at,part);return i;},-1);
  for(const re of [/devMismatch\.ok && devMismatch\.cleared === false && devMismatch\.reason === 'IDENTITY_MISMATCH' && blockedForWrite\(crashFile\)/,
    /inoMismatch\.ok && inoMismatch\.cleared === false && inoMismatch\.reason === 'IDENTITY_MISMATCH' && blockedForWrite\(crashFile\)/,
    /ctimeMismatch\.ok && ctimeMismatch\.cleared === false && ctimeMismatch\.reason === 'IDENTITY_MISMATCH' && blockedForWrite\(crashFile\)/,
    /ctimeSecMismatch\.ok && ctimeSecMismatch\.cleared === false && ctimeSecMismatch\.reason === 'IDENTITY_MISMATCH' && blockedForWrite\(crashFile\)/,
    /const closed = await lock\.close\(created\.handle\);\s*assert\(closed && closed\.ok === true,/,
    /noCtime\.ok === false && noCtime\.code === 'EINVAL' && blockedForWrite\(crashFile\)/])assert.match(fn,re);
  // 옛 (dev, ino)만 넘기는 해제(clearImmutableByIdentity(file, st))는 남아 있지 않다
  assert.doesNotMatch(fn,/clearImmutableByIdentity\(file, st\)/);
  // GD4: LOCK_BROKEN 닫기 직후 · chflags nouchg 전에 사용자의 재잠금이 남아 있는지 본다
  const g=['const closedBroken = await lock.close(relock.handle);',"closedBroken.ok === false && closedBroken.code === 'LOCK_BROKEN'","assert(blockedForWrite(relockFile), 'Shortform maclock smoke test: close on LOCK_BROKEN must preserve user relock');",/commandImpl\('\/usr\/bin\/chflags', \['nouchg', relockFile\]\);\r?\n\s*relockCleared = true;/];
  // GC7: 줄바꿈이 CRLF로 체크아웃돼도 같은 순서를 확인한다
  for(const body of [fn.replace(/\r\n/g,'\n'),fn.replace(/\r?\n/g,'\r\n')])g.reduce((at,part)=>{const i=typeof part==='string'?body.indexOf(part):body.search(part);assert.ok(i>=0&&i>at,String(part));return i;},body.indexOf("commandImpl('/usr/bin/chflags', ['uchg', relockFile]);"));
});

test('P2 #3: 도우미 실증은 외부 해제 · 재잠금(chflags nouchg → uchg, ctime 변경)을 LOCK_BROKEN으로, 조상 심볼릭 링크를 ELOOP로 실제로 확인한다(모의 도우미로 끝까지 실행)',async t=>{
  const rt=sfRuntime(),dir=sfTmp(t),state=path.join(dir,'state');
  fs.mkdirSync(state);
  const MOCK=path.join(__dirname,'fixtures','shortform-maclock-mock.cjs');
  const bin=path.join(dir,'shortform-maclock');
  fs.copyFileSync(MOCK,bin);
  if(process.platform!=='win32')fs.chmodSync(bin,0o644);
  // 실제 모듈에 모의 워커 띄우기만 끼운다(잠금 약속 · 검증은 실제 solio-shortform-maclock.cjs 그대로)
  const wrapper=path.join(dir,'maclock-wrapper.cjs');
  fs.writeFileSync(wrapper,`const real=require(${JSON.stringify(path.join(__dirname,'..','src','solio-shortform-maclock.cjs'))});const {spawn}=require('node:child_process');
module.exports={...real,createMacLock:o=>real.createMacLock({...o,spawnImpl:(f,a,opt)=>spawn(process.execPath,[f,${JSON.stringify(state)}],{...opt,env:process.env})})};`);
  const flagsFile=path.join(state,'flags.json');
  // GC8: 아직 없을 때(ENOENT)만 빈 표다. 손상 · 읽기 오류를 「걸린 플래그 없음」으로 읽지 않는다
  const readFlags=()=>{let text;try{text=fs.readFileSync(flagsFile,'utf8');}catch(error){if(error.code==='ENOENT')return {};throw error;}return JSON.parse(text);};
  fs.writeFileSync(flagsFile,'{"1:2":');assert.throws(readFlags,SyntaxError);fs.rmSync(flagsFile);assert.deepEqual(readFlags(),{});
  const keyOf=f=>{const st=fs.statSync(f,{bigint:true});return String(st.dev)+':'+String(st.ino);};
  const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
  const calls=[];
  // chflags 흉내: 플래그를 상태 파일에 적고, APFS처럼 플래그를 바꿀 때마다 ctime이 바뀐다
  const commandImpl=(exe,args)=>{
    calls.push([exe,...args.map(a=>path.isAbsolute(a)?path.relative(dir,a)||'.':a)]);
    assert.equal(exe,'/usr/bin/chflags');
    const flags=readFlags();
    if(args[0]==='-R'){for(const k of Object.keys(flags))delete flags[k];fs.writeFileSync(flagsFile,JSON.stringify(flags));return '';}
    const [flag,file]=args;
    pause(15);
    // GB9: APFS chflags처럼 ctime만 바꾸고 mtime은 그대로 둔다(도우미가 ctime 단독 대조로 외부 재잠금을 잡는지 본다)
    const m0=fs.statSync(file,{bigint:true}).mtimeNs;
    if(process.platform==='win32'){
      // NTFS는 같은 모드 chmod로 ctime이 안 바뀌고 utimes는 mtime도 바꾸므로, 모의 도우미의 ctime 늦춤 기록으로 ctime만 옮긴다
      const bumpFile=path.join(state,'ctime-bump.json');let bump={};try{bump=JSON.parse(fs.readFileSync(bumpFile,'utf8'));}catch{}
      const k=keyOf(file);bump[k]=String(BigInt(bump[k]||'0')+1000n);fs.writeFileSync(bumpFile,JSON.stringify(bump));
    }
    else{const st=fs.statSync(file);fs.chmodSync(file,st.mode&0o7777);}
    assert.equal(fs.statSync(file,{bigint:true}).mtimeNs,m0,'mtime은 그대로');
    if(flag==='uchg')flags[keyOf(file)]=1;else if(flag==='nouchg')delete flags[keyOf(file)];else throw new Error('flag '+flag);
    fs.writeFileSync(flagsFile,JSON.stringify(flags));
    return '';
  };
  const openForWriteImpl=file=>{if(readFlags()[keyOf(file)])throw Object.assign(new Error('EPERM'),{code:'EPERM'});fs.closeSync(fs.openSync(file,'r+'));};
  assert.deepEqual(await rt.smokeTestShortformMaclock(bin,{maclockModule:wrapper,commandImpl,openForWriteImpl}),{ok:true});
  // GF7: 플래그는 풀렸지만 정상 닫기가 {ok:false}로 답하는 도우미는 실증에서 떨어진다
  const badClose=path.join(dir,'bad-close.cjs');
  fs.writeFileSync(badClose,`const w=require(${JSON.stringify(wrapper)});module.exports={...w,createMacLock:o=>{const l=w.createMacLock(o);let n=0;return {...l,close:async h=>{const r=await l.close(h);return ++n===1&&r.ok?{ok:false,code:'EIO'}:r;}};}};`);
  await assert.rejects(rt.smokeTestShortformMaclock(bin,{maclockModule:badClose,commandImpl,openForWriteImpl}),/close must succeed/);
  // GF8: ctime의 초를 대조하지 않고 푸는 도우미도 떨어진다
  const looseSec=path.join(dir,'loose-sec.cjs');
  fs.writeFileSync(looseSec,`const w=require(${JSON.stringify(wrapper)}),fs=require('node:fs');module.exports={...w,createMacLock:o=>{const l=w.createMacLock(o);return {...l,clearImmutableByIdentity:async(f,id)=>{if(id.ctimeSec===undefined)return l.clearImmutableByIdentity(f,id);const now=fs.statSync(f,{bigint:true}).ctimeNs;return l.clearImmutableByIdentity(f,{...id,ctimeSec:String(now/1000000000n)});}};}};`);
  await assert.rejects(rt.smokeTestShortformMaclock(bin,{maclockModule:looseSec,commandImpl,openForWriteImpl}),/ctimeSec mismatch must not clear/);
  calls.length=0;assert.deepEqual(await rt.smokeTestShortformMaclock(bin,{maclockModule:wrapper,commandImpl,openForWriteImpl}),{ok:true});
  const chflags=calls.map(c=>c.slice(1).join(' '));
  const relock=chflags.filter(c=>c.endsWith('relock.bin')).map(c=>c.split(' ')[0]);
  assert.deepEqual(relock,['nouchg','uchg','nouchg'],'밖에서 풀고 → 다시 걸고 → 확인 뒤 정리로 푼다');
  assert.deepEqual(readFlags(),{},'실증이 끝나면 걸린 플래그가 없다');
  // 재잠금이 LOCK_BROKEN이 아니면(=ctime을 보지 않는 도우미) 실증이 실패해야 한다: ctime을 되돌리는 chflags 흉내로 확인
  const sameCtime=(exe,args)=>{
    if(args[0]==='-R'||!String(args[1]||'').endsWith('relock.bin'))return commandImpl(exe,args);
    const flags=readFlags();
    if(args[0]==='uchg')flags[keyOf(args[1])]=1;else delete flags[keyOf(args[1])];
    fs.writeFileSync(flagsFile,JSON.stringify(flags));
    return '';
  };
  await assert.rejects(rt.smokeTestShortformMaclock(bin,{maclockModule:wrapper,commandImpl:sameCtime,openForWriteImpl}),/external unlock\/relock must be LOCK_BROKEN/);
  const code=fs.readFileSync(path.join(__dirname,'..','tools','shortform-ffmpeg-runtime.cjs'),'utf8');
  const fn=code.slice(code.indexOf('async function smokeTestShortformMaclock'),code.indexOf('function canExecuteMaclockArch'));
  for(const part of ["commandImpl('/usr/bin/chflags', ['nouchg', relockFile]);","commandImpl('/usr/bin/chflags', ['uchg', relockFile]);","broken.ok === false && broken.code === 'LOCK_BROKEN'",
    "fs.symlinkSync(realDir, linkDir,","lock.openParent(path.join(linkDir, 'sub'))","looped.ok === false && looped.code === 'ELOOP'"])assert.ok(fn.includes(part),part);
});

test('GB8: 마운트한 DMG 안 app.asar의 runtime.json이 빌드 준비본 runtime.json과 바이트까지 같아야 하고, 없거나 다르면 막는다(DMG 확인 블록에서 부른다)',()=>{
  const {verifyMountedRuntimeJson}=require('../tools/build-platform-release.cjs');
  const dir=fs.mkdtempSync(path.join(realTmp(),'sf-gb8-'));
  try{
    const runtimeFile=path.join(dir,'runtime.json'),resources=path.join(dir,'Resources'),text=JSON.stringify({shortformFfmpeg:{ffmpegSha256:'a'.repeat(64)},shortformMaclock:{sha256:'b'.repeat(64)}});
    fs.writeFileSync(runtimeFile,text);
    const asked=[];
    const asarOf=reply=>({extractFile:(archive,name)=>{asked.push([archive,name]);if(reply instanceof Error)throw reply;return reply;}});
    assert.deepEqual(verifyMountedRuntimeJson({resources,asar:asarOf(Buffer.from(text)),runtimeFile}),JSON.parse(text));
    assert.deepEqual(asked,[[path.join(resources,'app.asar'),'runtime.json']]);
    assert.throws(()=>verifyMountedRuntimeJson({resources,asar:asarOf(new Error('ENOENT runtime.json')),runtimeFile}),/runtime\.json is missing/);
    assert.throws(()=>verifyMountedRuntimeJson({resources,asar:asarOf(Buffer.from(text.replace('a','c'))),runtimeFile}),/differs/);
    assert.throws(()=>verifyMountedRuntimeJson({resources,asar:asarOf(Buffer.from(text+' ')),runtimeFile}),/differs/,'공백 한 칸도 다르면 막는다');
    assert.throws(()=>verifyMountedRuntimeJson({resources,asar:asarOf(undefined),runtimeFile}),/differs/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  const dmg=src.slice(src.indexOf("command('hdiutil',['attach'"),src.indexOf("command('hdiutil',['detach',mount])"));
  assert.match(dmg,/verifyMountedRuntimeJson\(\{resources:path\.join\(delivered,'Contents\/Resources'\),asar,runtimeFile:path\.join\(stage,'runtime\.json'\)\}\)/,'마운트한 DMG 확인 블록 안에서 부른다');
});
