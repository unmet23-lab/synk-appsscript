'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {Readable}=require('node:stream');
const {RecommendedBackup,RecommendedEngine,approval,estimate,candidates,exclusionPattern,native}=require('../src/recommended.cjs');
const {BackupEngine}=require('../src/engine.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('cost approval binds scope, price and storage cap; incomplete scans never upload',()=>{
 const plan={hash:'a',complete:true,bytes:1e9,sources:['C:\\work'],exclusions:[]};
 const input={planHash:'a',destination:'b2',maxBytes:2e9,monthlyUSD:1};const a=approval(plan,input);
 assert.notEqual(a.hash,approval(plan,{...input,maxBytes:3e9}).hash);assert.throws(()=>approval({...plan,complete:false},input));assert.throws(()=>approval(plan,{...input,planHash:'stale'}));assert.throws(()=>approval(plan,{...input,maxBytes:1}));assert.ok(estimate(1e12).month12USD>estimate(1e12).month1USD);
});
test('recommendations remove overlap and visibly exclude sensitive/manual/cache paths',{skip:process.platform!=='win32'&&'Windows 경로 규칙을 보는 시험 — GitHub Windows에서 돈다(tools/conditional-qa)'},()=>{
 const rows=[['C:\\work','irreplaceable'],['C:\\work\\sub','ai_settings'],['C:\\work\\secrets','credential_location'],['C:\\manual','external_manual']];
 const p=candidates({scan_complete:false,candidates:rows.map(([raw,category])=>({path:{raw},category,state:'present'}))},['C:\\state']);
 assert.deepEqual(p.sources,['C:\\work']);assert.ok(p.exclusions.includes('C:\\work\\secrets'));assert.equal(p.discoveryComplete,false);assert.deepEqual(p.manual,['C:\\manual']);
});
test('no destructive commands are reachable in the recommendation engine',async()=>{
 const e=new RecommendedEngine({stateDir:os.tmpdir(),secretStore:{},runner:()=>{throw Error('must not run');}});
 for(const cmd of ['forget','prune','unlock'])await assert.rejects(e.run([cmd]),/삭제/);
 assert.equal(exclusionPattern('C:\\work\\[keep]'),'C:/work/[[]keep]');assert.throws(()=>exclusionPattern('C:\\bad\nname'));
});
test('changed exclusions, partial scans and growth stop the schedule',()=>{
 const m=new RecommendedBackup({root:os.tmpdir()});const permit={sources:['C:\\work'],exclusions:[],sourceBytes:100,maxBytes:200,growth:1.2};const fresh={complete:true,errors:[],sources:permit.sources,exclusions:[],bytes:100};
 assert.doesNotThrow(()=>m.checkFresh(fresh,permit));assert.throws(()=>m.checkFresh({...fresh,bytes:150},permit));assert.throws(()=>m.checkFresh({...fresh,exclusions:[{path:'new',reason:'reparse'}]},permit));assert.throws(()=>m.checkFresh({...fresh,errors:['unreadable']},permit));
});
test('deferred cloud expansion never starts a provider operation',async()=>{
 const e=new RecommendedEngine({stateDir:os.tmpdir(),secretStore:{},providerType:'b2',runner:()=>assert.fail('provider must not run')});
 await assert.rejects(e.initialize({}),/클라우드 확장은 보류/);await assert.rejects(e.backupPlan({},{}),/클라우드 확장은 보류/);
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-deferred-'));let scanned=false;
 const m=new RecommendedBackup({root,scan:()=>{scanned=true;assert.fail('no scan before rejection');}});m.preview={hash:'p',complete:true,bytes:1,sources:['C:\\work'],exclusions:[]};
 await assert.rejects(m.start({planHash:'p',destination:'b2',maxBytes:1e9,monthlyUSD:1}),/클라우드 확장은 보류/);assert.equal(scanned,false);assert.equal(m.state().cloudReady,false);assert.equal(m.state().cloudDeferred,true);await assert.rejects(fs.access(path.join(root,'plan.json')));
});
test('exclusive operation lock never removes an existing owner lock',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-lock-'));await fs.writeFile(path.join(root,'operation.lock'),'owner');const m=new RecommendedBackup({root});await assert.rejects(m.operation(()=>assert.fail('must not execute')),/잠금/);assert.equal(await fs.readFile(path.join(root,'operation.lock'),'utf8'),'owner');
});
test('dead operation lock is preserved and a new process can continue',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-dead-lock-'));await fs.writeFile(path.join(root,'operation.lock'),JSON.stringify({pid:2147483647,at:'2000-01-01'}));const m=new RecommendedBackup({root});assert.equal(await m.operation(async()=>42),42);assert.ok((await fs.readdir(root)).some(x=>x.startsWith('stale-operation-')));
});
test('native UTF-8 output survives split multibyte boundaries',async()=>{
 const value='한글 경로 👩‍💻'.repeat(10000);const out=await native(process.execPath,['-e',"const b=Buffer.from('한글 경로 👩‍💻'.repeat(10000));for(let i=0;i<b.length;i+=65537)process.stdout.write(b.subarray(i,i+65537));"]);assert.equal(out,value);
});
test('native plan -> append-only backup -> fresh independent restore, original and earlier snapshots retained',{skip:!process.env.SWB_RECOMMENDED_RESTIC,timeout:240000},async()=>{
 const root=await fs.mkdtemp(path.join(process.env.SWB_TEST_TMPDIR||os.tmpdir(),'recommend-native-'));
 for(const d of ['source','store','state','fresh','keys','restores'])await fs.mkdir(path.join(root,d));
 const originals={'한글.md':Buffer.from('# 업무 자료\nAI instructions'),'settings.json':Buffer.from('{"theme":"light"}'),'model.safetensors':crypto.randomBytes(2048)};
 for(const [n,b]of Object.entries(originals))await fs.writeFile(path.join(root,'source',n),b);
 await fs.mkdir(path.join(root,'source','node_modules'));await fs.writeFile(path.join(root,'source','package.json'),'{}');await fs.writeFile(path.join(root,'source','node_modules','skip.txt'),'regenerable');
 await fs.writeFile(path.join(root,'single.md'),'single file');
 await fs.writeFile(path.join(root,'source','[private].txt'),'must remain excluded');
 const request={sources:[path.join(root,'source'),path.join(root,'single.md')],exclusions:[path.join(root,'source','[private].txt').toUpperCase()],manual:['C:\\manual-export'],discoveryComplete:false};
 // Synthetic test-only key wrapper. Production uses native DPAPI.
 const secretStore={encrypt:async x=>Buffer.from(x),decrypt:async x=>x.toString()};
 const m=new RecommendedBackup({root:path.join(root,'state'),resticPath:process.env.SWB_RECOMMENDED_RESTIC,plannerPath:process.env.SWB_RECOMMENDED_PLANNER,secretStore,registerStartup:async()=>false});await m.open();const plan=await m.previewRequest(request);assert.equal(plan.complete,true);assert.ok(plan.exclusions.some(x=>x.reason==='node_modules_with_package_json'));
 await m.start({planHash:plan.hash,destination:'local',maxBytes:1e9,monthlyUSD:1},{parent:path.join(root,'store'),keyFile:path.join(root,'keys','kit.json')});const e=m.engine,first=e.config.lastBackup.id;await m.backup();assert.equal((await e.snapshots()).length,2);assert.ok((await e.snapshots()).some(x=>x.id===first));
 const fresh=new BackupEngine({stateDir:path.join(root,'fresh'),resticPath:process.env.SWB_RECOMMENDED_RESTIC,secretStore});await fresh.open();await fresh.importRecoveryKit({text:await fs.readFile(path.join(root,'keys','kit.json'),'utf8'),repository:e.config.repository});fresh.config.readOnly=true;await fresh.save();
 const result=(await fresh.restoreLatest({parent:path.join(root,'restores')})).lastRestore;assert.equal(result.files,5);
 const restored=path.join(result.path,...path.join(root,'source').replace(':','').split(path.sep));
 for(const [n,b]of Object.entries(originals)){assert.equal(sha(await fs.readFile(path.join(root,'source',n))),sha(b));assert.equal(sha(await fs.readFile(path.join(restored,n))),sha(b));}
 await assert.rejects(fs.access(path.join(restored,'node_modules','skip.txt')));
 await assert.rejects(fs.access(path.join(restored,'[private].txt')));
 // The window's default place: the dated folder holds it too (GPT workbackup-restoreplace GA1).
 const d=new Date(),dated=path.join(await fs.realpath(path.join(root,'restores')),`되살린 파일 (${d.getMonth()+1}월 ${d.getDate()}일)`);
 const named=(await fresh.restoreLatest({parent:path.join(root,'restores'),named:true})).lastRestore;assert.equal(path.dirname(named.path),dated);assert.equal(named.files,5);
 assert.equal((await e.snapshots()).length,2);await m.stop();await fresh.stop();
});
// Waits for a condition, but never forever: a start that never comes fails the test instead of hanging it (GPT GA5).
const until=async(ok,what,ms=5000)=>{const end=Date.now()+ms;while(!ok()){if(Date.now()>end)assert.fail(what+' did not happen within '+ms+' ms');await new Promise(r=>setTimeout(r,20));}};
// A stand-in inventory or planner that never finishes by itself, started through the real native() so a real process is ended.
const endless=(started,code='setInterval(()=>{},1000)')=>(_exe,_args,_input,options)=>native(process.execPath,['-e',code],undefined,{onChild:(c,alive)=>{if(alive)started.push(c);options?.onChild?.(c,alive);}});
const ended=c=>c.exitCode!==null||c.signalCode!==null;
test('closing ends a running inventory or planner instead of waiting out its limit, and one started while closing ends at once',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-close-'));const started=[];
  const m=new RecommendedBackup({root,scan:endless(started)});
 const finding=assert.rejects(m.discover(),/자료 진단을 마치지 못했습니다/);
 await until(()=>m.children.size>0,'the inventory start');
 const t0=Date.now();await m.stop();
 assert.ok(Date.now()-t0<10000,'stop does not wait for the inventory to finish by itself');
 await finding;
 assert.equal(started.length,1);assert.notEqual(started[0].exitCode===null&&started[0].signalCode===null,true,'the inventory process ended');
 assert.equal(m.children.size,0,'nothing is left tracked');
 // One that starts after the window began closing is ended as it starts.
 const late={killed:0,kill(){this.killed++;}};m.track(late,true);assert.equal(late.killed,1);m.track(late,false);assert.equal(m.children.size,0);
 await fs.rm(root,{recursive:true,force:true});
});
test('closing ends a running planner that measure() started',async(t)=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-measure-'));const started=[];
 // endless() keeps the handle of every stand-in it starts, so a failure below (nothing tracked) still ends it at once instead of
 // leaving it to its 370-second limit: the clean-up is registered before anything can fail (GPT GA4). Never through a process id
 // read from a file: an empty one gives process.kill(0), which ends this test process itself on Windows (GPT 3차 GA3).
 const m=new RecommendedBackup({root,scan:endless(started)});
 t.after(async()=>{
  for(const c of started){try{c.kill();}catch{}}
  await m.stop().catch(()=>{});await fs.rm(root,{recursive:true,force:true}).catch(()=>{});
 });
 const measuring=assert.rejects(m.measure({sources:['C:\work'],exclusions:[]}),/자료 진단을 마치지 못했습니다/);measuring.catch(()=>{});
 // Without measure() telling its planner to the owner nothing is tracked and this fails.
 await until(()=>m.children.size>0,'the planner being tracked');
 const t0=Date.now();await m.stop();await measuring;
 assert.ok(Date.now()-t0<5000,'stop does not wait for the planner to finish by itself');
 assert.equal(started.length,1);await until(()=>ended(started[0]),'the planner process ending',2000);
 assert.equal(m.children.size,0);
});
test('closing the window during the daily run leaves the daily backup on and records no failure (GPT GA1)',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-tick-'));const started=[],saves=[];let changes=0;
 const m=new RecommendedBackup({root,scan:endless(started)});
 m.engine={config:{automatic:true,lastBackup:{verifiedAt:new Date(Date.now()-3*86400000).toISOString()}},clean:x=>x,save:async()=>{saves.push(structuredClone(m.engine.config));},stop:async()=>{},backupPlan:async()=>assert.fail('nothing is backed up')};
 m.saved={request:{sources:['C:\work'],exclusions:[]},permit:{}};m.onChange=()=>{changes++;};
 const ticking=m.tick();
 await until(()=>m.children.size>0,'the daily run starting its planner');
 await m.stop();await ticking;
 assert.equal(m.engine.config.automatic,true,'the daily backup stays on');
 assert.equal(m.engine.config.lastError,undefined,'no failure is recorded');
 assert.ok(!saves.some(c=>c.automatic===false),'nothing saves it off');
 assert.equal(m.error,null,'no failure is shown');
 assert.ok(ended(started[0]));
 // A real failure, not while closing, still turns it off as before.
 const failing=new RecommendedBackup({root,scan:async()=>{throw Error('자료 진단을 마치지 못했습니다. boom');}});
 failing.engine={config:{automatic:true},clean:x=>x,save:async()=>{saves.push(structuredClone(failing.engine.config));},stop:async()=>{}};
 failing.saved=m.saved;let told=0;failing.onChange=()=>{told++;};
 await failing.tick();
 assert.equal(failing.engine.config.automatic,false);assert.match(failing.engine.config.lastError,/자료 진단을 마치지 못했습니다/);
 assert.equal(saves.at(-1).automatic,false);assert.ok(told>0);
 await fs.rm(root,{recursive:true,force:true});
});
test('a real failure of the daily run turns it off even when closing begins while its lock is let go (GPT GA3)',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-tick-race-'));const saves=[];
 // A planner that finishes and reports a partial reading: a real failure, not one closing caused.
 const partial=JSON.stringify({schema:1,complete:false,bytes:0,files:0,sources:['C:\\work'],exclusions:[],errors:['unreadable']});
 const m=new RecommendedBackup({root,scan:async()=>partial});
 m.engine={config:{automatic:true,lastBackup:{verifiedAt:new Date(Date.now()-3*86400000).toISOString()}},clean:x=>x,save:async()=>{saves.push(structuredClone(m.engine.config));},stop:async()=>{},backupPlan:async()=>assert.fail('nothing is backed up')};
 m.saved={request:{sources:['C:\\work'],exclusions:[]},permit:{sources:['C:\\work'],exclusions:[],sourceBytes:1,maxBytes:10,growth:1.2}};
 // The window closes exactly while operation() lets its lock go, after the failure was already thrown.
 const promises=require('node:fs/promises'),unlink=promises.unlink;let stopping=null;
 promises.unlink=async(file,...rest)=>{if(String(file).endsWith('operation.lock')&&!stopping)stopping=m.stop();return unlink.call(promises,file,...rest);};
 try{await m.tick();}finally{promises.unlink=unlink;}
 assert.ok(stopping,'closing began during the lock release');assert.equal(m.closing,true);await stopping;
 assert.equal(m.engine.config.automatic,false,'the daily backup is turned off');
 assert.match(m.engine.config.lastError,/읽지 못한 자료가 있어 백업을 보류했습니다/);
 assert.equal(saves.at(-1)?.automatic,false,'and saved off');
 await fs.rm(root,{recursive:true,force:true});
});
test('closing waits for the daily run to save its failure, not only for the operation to let go (GPT 3차 GA2)',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-tick-save-'));const saved=[];let saving=false;
 const partial=JSON.stringify({schema:1,complete:false,bytes:0,files:0,sources:['C:\\work'],exclusions:[],errors:['unreadable']});
 const m=new RecommendedBackup({root,scan:async()=>partial});
 // A slow disk: the failure takes 120 ms to save.
 m.engine={config:{automatic:true,lastBackup:{verifiedAt:new Date(Date.now()-3*86400000).toISOString()}},clean:x=>x,
  save:async()=>{saving=true;await new Promise(r=>setTimeout(r,120));saved.push(structuredClone(m.engine.config));saving=false;},
  stop:async()=>{},backupPlan:async()=>assert.fail('nothing is backed up')};
 m.saved={request:{sources:['C:\\work'],exclusions:[]},permit:{sources:['C:\\work'],exclusions:[],sourceBytes:1,maxBytes:10,growth:1.2}};
 const ticking=m.tick();
 // The operation has let go and the failure is being saved: the window closes now.
 await until(()=>saving,'the failure being saved');
 assert.equal(m.busy,false,'the operation already let go');
 await m.stop();
 assert.equal(saving,false,'stop returned only after the save finished');
 assert.equal(saved.length,1);assert.equal(saved[0].automatic,false);assert.match(saved[0].lastError,/읽지 못한 자료가 있어 백업을 보류했습니다/);
 assert.equal(m.engine.config.automatic,false);assert.equal(m.ticking,null);
 await ticking;await fs.rm(root,{recursive:true,force:true});
});
test('closing does not wait for a grandchild that holds the inventory output open (GPT GA4)',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'recommend-grandchild-'));const started=[];const pidFile=path.join(root,'grandchild.pid');
 // The inventory starts a process of its own on the same output (as its PowerShell does) that lives 4 seconds, then waits forever.
 // Detached, so it outlives the stand-in as the real one does (Node puts what it starts in a job that ends with it).
 const code=`const {spawn}=require('child_process');const g=spawn(process.execPath,['-e','setTimeout(()=>{},4000)'],{stdio:['ignore','inherit','inherit'],windowsHide:true,detached:true});require('fs').writeFileSync(${JSON.stringify(pidFile)},String(g.pid));setInterval(()=>{},1000);`;
 const m=new RecommendedBackup({root,scan:endless(started,code)});
 const finding=assert.rejects(m.discover(),/자료 진단을 마치지 못했습니다/);
 await until(()=>m.children.size>0,'the inventory start');
 await until(()=>{try{return require('node:fs').readFileSync(pidFile,'utf8').length>0;}catch{return false;}},'the grandchild start');
 const grandchild=Number(await fs.readFile(pidFile,'utf8'));
 assert.ok(Number.isInteger(grandchild)&&grandchild>0,'a real process id, never 0 (GPT 3차 GA3)');
 const alive=()=>{try{process.kill(grandchild,0);return true;}catch{return false;}};
 try{
  assert.ok(alive(),'the grandchild holds the output while the inventory is ended');
  const t0=Date.now();await m.stop();const took=Date.now()-t0;await finding;
  assert.ok(took<1500,`stop took ${took} ms`);
  assert.equal(m.children.size,0);
 }finally{
  // The grandchild and what it started go too, so nothing outlives the test.
  if(process.platform==='win32')require('node:child_process').spawnSync('taskkill.exe',['/T','/F','/PID',String(grandchild)],{windowsHide:true,stdio:'ignore'});
  else try{process.kill(grandchild);}catch{}
 }
 await until(()=>!alive(),'the grandchild ending',3000);
 await fs.rm(root,{recursive:true,force:true});
});
