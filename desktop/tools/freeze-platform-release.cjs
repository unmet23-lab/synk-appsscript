'use strict';
// Freeze reviewed product source once. Does not build, publish or inspect a profile.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {sourceHash}=require('./source-hash.cjs');
const assert=(value,message)=>{if(!value)throw Error(message);};
// GA27 · GA10: packages/motif/src/index.mjs가 내보내는 12개 모듈 + index.mjs 자신(13개) 전부(3단계 catalyst · edu-adapter · voice-vessel 포함)
const MOTIF_CORE_REQUIRED=Object.freeze(['index.mjs','constants.mjs','gate.mjs','persona.mjs','ledger.mjs','compiler.mjs','explore.mjs','mcp-handler.mjs','sync.mjs','eval-phase0.mjs','catalyst.mjs','edu-adapter.mjs','voice-vessel.mjs']);
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
function inventory(root,relative='') { return fs.readdirSync(path.join(root,relative),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en')).flatMap(entry=>{const name=path.posix.join(relative,entry.name),file=path.join(root,name);assert(!entry.isSymbolicLink(),'Source links are forbidden');return entry.isDirectory()?inventory(root,name):[{path:name,bytes:fs.statSync(file).size,sha256:digest(fs.readFileSync(file))}];}); }
// Electron on Windows can replace a real Start Menu link even on isSupported().
// Keep this check outside the selectively updated release source. A change to
// the small path/ownership module needs review together with its regression tests.
function verifyNotificationOwner(read,files) {
  const fail=reason=>{throw Error('Windows notification owner: '+reason);};
  function source(name){
    const item=files.find(row=>row.path===name);
    if(!item)fail('missing '+name);
    const bytes=read(name);
    if(digest(bytes)!==item.sha256)fail('unexpected bytes in '+name);
    return bytes.toString('utf8').replaceAll('\r\n','\n').trim();
  }
  const main=source('src/main.cjs'),owner=source('src/program-root.cjs');
  if(digest(owner)!=='9a02c9c0573a6539b798b75da864760cb39654269347d5946e599e70b85ef6fb')fail('unreviewed program-root.cjs');
  if(!/^const \{[^}\n]*\bNotification:NativeNotification\b[^}\n]*\}=require\('electron'\);$/m.test(main) ||
     !/^const \{resolveProgramRoot,ownsNativeNotifications\}=require\('\.\/program-root\.cjs'\);$/m.test(main) ||
     (main.match(/\bNativeNotification\b/g)||[]).length!==2 ||
     /\{[^{}]*\bNotification\b[^{}]*\}\s*=/.test(main.replace('Notification:NativeNotification','')) ||
     /(?:\.\s*Notification\b|\[\s*['"]Notification['"]\s*\])/.test(main))fail('unguarded Electron import');
  const guard=[
    'const nativeNotifications=ownsNativeNotifications({',
    "  platform:process.platform,packaged,smoke:smoke||process.argv.includes('--synk-smoke'),",
    "  executable:process.execPath,executableName:current.executableName,env:process.env,getHome:()=>app.getPath('home')",
    '});',
    'const Notification=nativeNotifications?NativeNotification:Object.freeze({isSupported:()=>false});'
  ].join('\n');
  if(!main.includes('\n'+guard+'\n'))fail('unguarded support probe');
  if(!/^  const worldNotification=\(contents,permission,url,isMainFrame\)=>nativeNotifications&&!!window&&/m.test(main) ||
     !/^  ownSession\.setPermissionRequestHandler\(.+=>callback\(worldNotification\(/m.test(main) ||
     !/^  ownSession\.setPermissionCheckHandler\(.+=>worldNotification\(/m.test(main))fail('unguarded WORLD permission');
  return true;
}
// WORLD and Workspace are distinct products with their own verified baselines.
function auditPlatform(root,files) {
  audit(root,files);
  verifyNotificationOwner(name=>fs.readFileSync(path.join(root,name)),files);
}
function audit(root,files) {
  const patterns=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/gh[pousr]_[A-Za-z0-9_]{20,}/,/sb_secret_[A-Za-z0-9_-]+/,/C:\\Users\\[^\\\s"']+/i];
  for(const item of files){assert(!/(?:\.env$|\.log$|\.pem$|\.pfx$|\.p12$|\.key$|\.sqlite|\.db$|auth\.json$|cookies|vault\.json|credentials)/i.test(item.path),'Private source filename: '+item.path);if(/\.(?:cjs|mjs|js|json|html|txt)$/.test(item.path)){const contents=fs.readFileSync(path.join(root,item.path),'utf8');assert(!patterns.some(pattern=>pattern.test(contents)),'Private source content: '+item.path);}}
}
function freeze({source,output,definition}) {
  assert(!fs.existsSync(output),'Preserve existing frozen release');
  assert(definition.schemaVersion===1&&definition.product==='platform'&&definition.channel==='preview'&&/^\d+\.\d+\.\d+$/.test(definition.version),'Invalid preview definition');
  assert(definition.releaseId==='platform-preview-'+definition.version&&/^\d{8}\.\d+$/.test(definition.buildId),'Release/build identity mismatch');
  // 모티프 코어(형제 packages/motif/src)가 있으면 src/motif-core로 함께 동결한다(설계서 4절).
  // MCP 서버(src/solio-motif-mcp-server.cjs)를 싣는 원본인데 코어가 없으면 출시 판이 깨지므로 멈춘다(CC5). 서버도 없는 합성 픽스처만 건너뛴다
  const motifCore=path.resolve(source,'..','packages','motif','src'),needsMotifCore=fs.existsSync(path.join(source,'src','solio-motif-mcp-server.cjs'));
  const hasMotifCore=fs.existsSync(motifCore)&&fs.lstatSync(motifCore).isDirectory()&&!fs.lstatSync(motifCore).isSymbolicLink();
  assert(hasMotifCore||!needsMotifCore,'Motif core (packages/motif/src) is required to freeze the motif MCP server');
  // GE6: 폴더가 비어 있지 않은 것만으로는 부족하다. MCP 서버가 불러오는 핵심 모듈이 모두 실제 파일로 있어야 한다(출력 폴더를 만들기 전에 확인)
  const missingCore=name=>{const file=path.join(motifCore,name);return !(fs.existsSync(file)&&fs.lstatSync(file).isFile());};
  if(needsMotifCore)for(const name of MOTIF_CORE_REQUIRED)assert(!missingCore(name),'Motif core (packages/motif/src) is required to freeze the motif MCP server (missing '+name+')');
  const stage=path.join(output,'source');fs.mkdirSync(stage,{recursive:true});
  for(const dir of ['src','renderer','assets'])fs.cpSync(path.join(source,dir),path.join(stage,dir),{recursive:true});
  if(hasMotifCore){
    const core=path.join(stage,'src','motif-core');
    try{fs.cpSync(motifCore,core,{recursive:true,errorOnExist:true,force:false});}catch(error){throw Error('Motif core could not be frozen: '+error.message);}
    // GE6: 동결본에도 핵심 모듈이 모두 실제 파일로 들어갔는지 다시 확인한다
    if(needsMotifCore)for(const name of MOTIF_CORE_REQUIRED){const file=path.join(core,name);assert(fs.existsSync(file)&&fs.lstatSync(file).isFile(),'Motif core file missing: '+name);}
  }
  // 사무실의 봇 기능 목록(개발 PC의 git 무시 파일)이 실을 폴더에 새지 않았는지 대조한다. 사무실을 싣는 원본인데 목록이 없으면 멈춘다(사무실 설계 7절)
  require('./solio-office-leak.cjs').guardStage(stage,{root:path.resolve(source,'..')});
  const files=inventory(stage);auditPlatform(stage,files);
  const contract={...definition,electronVersion:'44.10.0',sourceHash:sourceHash(stage),sourceFiles:files};
  fs.writeFileSync(path.join(output,'release-input.json'),JSON.stringify(contract,null,2)+'\n');
  return {ok:true,releaseId:contract.releaseId,buildId:contract.buildId,sourceHash:contract.sourceHash,sourceFiles:files.length,sourceBytes:files.reduce((sum,file)=>sum+file.bytes,0)};
}
if(require.main===module){try{const args=Object.fromEntries(process.argv.slice(2).map(arg=>{const match=/^--(source|out|definition)=(.+)$/.exec(arg);assert(match,'Unsupported argument');return [match[1],path.resolve(match[2])];}));assert(args.source&&args.out&&args.definition,'Use --source=desktop --out=release --definition=definition.json');console.log(JSON.stringify(freeze({source:args.source,output:args.out,definition:JSON.parse(fs.readFileSync(args.definition))})));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={freeze,inventory,audit,auditPlatform,digest,verifyNotificationOwner,MOTIF_CORE_REQUIRED};
