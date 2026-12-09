'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {freeze,inventory}=require('../tools/freeze-platform-release.cjs');
const {validateSnapshot,verifySignalPackage,sha,command}=require('../tools/build-platform-release.cjs');
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-contract-')),source=path.join(root,'desktop'),output=path.join(root,'frozen');for(const dir of ['src','renderer','assets']){fs.mkdirSync(path.join(source,dir),{recursive:true});fs.writeFileSync(path.join(source,dir,'synthetic.txt'),dir+' source');}t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {source,output,definition:{schemaVersion:1,product:'platform',channel:'preview',version:'0.4.4',releaseId:'platform-preview-0.4.4',buildId:'20261014.1',manifestUrl:'https://synk.im/desktop/releases/preview.json'}};}
test('freeze is immutable and validates actual source bytes',t=>{const f=fixture(t),report=freeze(f);assert.equal(report.sourceFiles,3);assert.equal(validateSnapshot(f.output).sourceHash,report.sourceHash);assert.throws(()=>freeze(f),/Preserve/);fs.appendFileSync(path.join(f.output,'source/renderer/synthetic.txt'),'changed');assert.throws(()=>validateSnapshot(f.output),/Frozen source changed/);});
test('freeze does not include unrelated files and rejects credential content',t=>{const f=fixture(t);fs.writeFileSync(path.join(f.source,'private.txt'),'outside product roots');freeze(f);assert.equal(fs.existsSync(path.join(f.output,'source/private.txt')),false);const next={...f,output:f.output+'-bad'};fs.writeFileSync(path.join(f.source,'src/token.js'),'const key="sb_secret_syntheticOnly";');assert.throws(()=>freeze(next),/Private source content/);});
test('release identity cannot reuse a version with a mismatched release id',t=>{const f=fixture(t);f.definition.releaseId='platform-preview-0.4.3';assert.throws(()=>freeze(f),/identity mismatch/);});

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
  const workflow=fs.readFileSync(path.join(__dirname,'..','platform-release.workflow.yml'),'utf8');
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
  const f=fixture(t),version='v24.99.0',node=syntheticNodeArchive(version,'darwin',process.arch);
  fs.writeFileSync(path.join(f.source,'src','motif-node-pins.cjs'),"'use strict';\nmodule.exports={MOTIF_NODE_VERSION:"+JSON.stringify(version)+",MOTIF_NODE_ARCHIVE_PINS:"+JSON.stringify(node.pins)+"};\n");
  f.definition.baselines=[{platform:'darwin',arch:process.arch,url:'https://example.invalid/baseline.dmg',bytes:1,sha256:'0'.repeat(64)}];
  freeze(f);
  const work=path.dirname(f.output),builder=path.join(work,'empty-builder');fs.mkdirSync(builder);
  return {...f,version,node,builder,out:path.join(work,'builds','darwin-'+process.arch)};
}
const signingVars=['CSC_LINK','CSC_KEY_PASSWORD','APPLE_ID','APPLE_API_KEY'];
test('GG2 · G1: buildTarget은 동봉 Node 판 · 핀을 저장소 핀이 아니라 검증된 동결본 source/src/motif-node-pins.cjs에서 읽는다',{skip:signingVars.some(name=>process.env[name])},async t=>{
  const {buildTarget,readFrozenMotifNodePins}=require('../tools/build-platform-release.cjs');
  const f=frozenBuildFixture(t),urls=[];
  const live=require('../src/motif-node-pins.cjs');assert.notEqual(live.MOTIF_NODE_VERSION,f.version,'합성 동결 핀은 저장소 핀과 달라야 시험이 뜻이 있다');
  const options={release:f.output,out:f.out,builder:f.builder,arch:process.arch,motifNodeDownloader:async(url,dest)=>{urls.push(url);fs.writeFileSync(dest,f.node.archive);}};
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
  const f=frozenBuildFixture(t),failing={release:f.output,out:f.out,builder:f.builder,arch:process.arch,motifNodeDownloader:async()=>{throw Error('synthetic download failure');}};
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
  await asar.createPackage(stage,asarPath);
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
  await asar.createPackage(stage,asarPath);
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
  await asar.createPackage(stage,asarPath);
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
    await asar.createPackage(stage,asarPath);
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
    const asarPath=path.join(appDir,'resources','app.asar');await asar.createPackage(stage,asarPath);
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
  const asarPath=path.join(resDir,'app.asar');await asar.createPackage(stage,asarPath);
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
    const asarPath=path.join(appDir,'resources','app.asar');await asar.createPackage(stagePinned,asarPath);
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
  const nativeAsarOnly=native();await asar.createPackage(stagePinned,path.join(nativeAsarOnly,'resources','app.asar'));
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
  await asar.createPackage(asarSrc,asarPath);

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
  await asar.createPackage(asarSrc,asarPath);
  assert.throws(()=>pcGuard.verifyBuilt(),/Sealed app\.asar pc-audit SHA-256 pin differs/);
  fs.writeFileSync(path.join(asarSrc,'src','native','pc-audit-win-x64.sha256'),modSha+'\n');
  await asar.createPackage(asarSrc,asarPath);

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
