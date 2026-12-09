'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {freeze,inventory}=require('../tools/freeze-platform-release.cjs');
const {validateSnapshot,verifySignalPackage,sha,command}=require('../tools/build-platform-release.cjs');
// 숏폼 준비는 조상 링크를 거절한다(GA7). macOS /var → /private/var 같은 시스템 링크를 피하려고 실제 경로의 임시 폴더를 쓴다
const realTmp=()=>fs.realpathSync(os.tmpdir());
function fixture(t){const root=fs.mkdtempSync(path.join(realTmp(),'synk-release-contract-')),source=path.join(root,'desktop'),output=path.join(root,'frozen');for(const dir of ['src','renderer','assets']){fs.mkdirSync(path.join(source,dir),{recursive:true});fs.writeFileSync(path.join(source,dir,'synthetic.txt'),dir+' source');}t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {source,output,definition:{schemaVersion:1,product:'platform',channel:'preview',version:'0.4.4',releaseId:'platform-preview-0.4.4',buildId:'20261014.1',manifestUrl:'https://synk.im/desktop/releases/preview.json'}};}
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

test('숏폼 FFmpeg: 서명된 핀과 같은 공식 아카이브(stored · deflate · ZIP64)에서 세 파일만 꺼내 pin.json과 함께 준비하고 trust=pin으로 검증한다',t=>{
  const rt=sfRuntime();
  assert.equal(rt.isShortformFfmpegTarget({platform:'win32',arch:'x64'}),true);
  for(const [platform,arch,clientId] of [['darwin','arm64','platform'],['win32','arm64','platform'],['win32','x64','world']])assert.equal(rt.isShortformFfmpegTarget({clientId,platform,arch}),false);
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
  // 1단계는 win32-x64만 준비한다
  assert.throws(()=>rt.stageBundledShortformFfmpeg({platform:'darwin',arch:'arm64',archivePath:ok.file,destDir:path.join(sfTmp(t),'ff'),pins:ok.pins,version:ok.version}),/win32-x64 only/);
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
  // darwin 등은 싣지 않고(null), 숏폼 옵션을 주면 멈춘다
  const before=calls.length;
  assert.equal(await prepareReleaseShortformFfmpeg({},{platform:'darwin',arch:'arm64',out:path.join(root,'mac'),root,pins:a.pins,version:a.version,downloader}),null);
  await assert.rejects(prepareReleaseShortformFfmpeg({shortformFfmpegDir:bundle.dir},{platform:'darwin',arch:'arm64',out:path.join(root,'mac'),root,pins:a.pins,version:a.version,downloader}),/win32-x64 only/);
  await assert.rejects(prepareReleaseShortformFfmpeg({shortformFfmpegArchive:a.file},{platform:'darwin',arch:'x64',out:path.join(root,'mac'),root,pins:a.pins,version:a.version,downloader}),/win32-x64 only/);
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

test('CA6: buildTarget · prepareReleaseShortformFfmpeg는 비대상(darwin · win32-arm64)에서 숏폼 준비 도구를 읽지 않는다',async t=>{
  const {prepareReleaseShortformFfmpeg}=require('../tools/build-platform-release.cjs'),key=require.resolve('../tools/shortform-ffmpeg-runtime.cjs');
  const cached=require.cache[key];delete require.cache[key];
  try{
    for(const [platform,arch] of [['darwin','arm64'],['darwin','x64'],['win32','arm64']])assert.equal(await prepareReleaseShortformFfmpeg({},{platform,arch,out:sfTmp(t)}),null);
    assert.equal(require.cache[key],undefined,'비대상에서는 shortform-ffmpeg-runtime.cjs를 require하지 않는다');
  }finally{if(cached)require.cache[key]=cached;}
  const src=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(src,/const isShortformTarget=\(platform,arch\)=>platform==='win32'&&arch==='x64';/);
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
