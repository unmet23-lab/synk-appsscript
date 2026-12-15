import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {operatorReport,snapshotForOperator} from '../tools/solio-operator.mjs';
import {transition,reportSource,poll,readRequest} from '../tools/solio-monitor.mjs';
const at=1800000000000;
const sample=()=>({freeMB:7100,...operatorReport([],[],at)});
const temp=t=>{
 const dir=mkdtempSync(join(tmpdir(),'operator-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return dir;
};
test('an overdue live claim alerts once, resets and never exposes order data',()=>{
 const row={mode:'LIVE',id:'solio_'+'3'.repeat(32),key:'private',phase:'paid',currency:'KRW',amount:490000,
  paidAt:at-3*86400000,tx:'a'.repeat(64),checks:[0],refund:{number:'2'.repeat(24),at:at-1800000,claimed:true}};
 const report={freeMB:6000,...operatorReport([row],[],at)};
 assert.equal(report.LIVE.delayed,1);assert.equal(report.LIVE.openReceipts,1);
 for(const text of [row.id,row.key,row.tx,row.refund.number])assert(!JSON.stringify(report).includes(text));
 const first=transition(null,report,at);
 assert(first.notify);assert.equal(first.flag,'delayed-1');
 const old={...first.snapshot,alert:first.flag,notifiedAt:at,incident:first.incident};
 assert(!transition(old,report,at+300000).notify);
 const healthy=transition(old,sample(),at+600000);
 assert(!healthy.notify);assert.equal(healthy.flag,'');
 assert(transition(healthy.snapshot,report,at+900000).notify);
 const stale=transition(old,null,at+1000000);
 assert(stale.notify);assert.equal(stale.snapshot.ok,false);assert.equal(stale.snapshot.successAt,at);
 assert.equal(stale.snapshot.report.LIVE.delayed,1);
});
test('never send a notification for test-only cases or label a corrupt reply as zero',()=>{
 const test=sample();test.TEST.exceptions++;
 assert(!transition(null,test,at).notify);
 for(const bad of [null,{}, {...test,extra:'sensitive'},{...test,freeMB:-1}]){
  const r=transition(null,bad,at);
  assert(r.notify);assert.equal(r.snapshot.report,null);assert.equal(r.snapshot.ok,false);
 }
 assert(transition(null,{...test,freeMB:571},at).notify);
});
test('the exact remote aggregation runs from one SQLite snapshot and cannot mutate the source',t=>{
 const dir=temp(t),db=join(dir,'company.sqlite');
 const s=new DatabaseSync(db);
 s.exec('CREATE TABLE documents(kind TEXT,body TEXT)');
 s.prepare('INSERT INTO documents VALUES(?,?)').run('different','not for export');
 const row={mode:'TEST',id:'solio_'+'a'.repeat(32),key:'never output',phase:'paid',amount:490000,currency:'KRW',
    paidAt:Date.now()-3600000,tx:'b'.repeat(64),checks:[0]};
 s.prepare('INSERT INTO documents VALUES(?,?)').run('solioStarterOrders',JSON.stringify(row));
 s.close();
 const before=readFileSync(db);
 const child=spawnSync(process.execPath,['--input-type=module','-',db],{cwd:fileURLToPath(new URL('..',import.meta.url)),input:reportSource(),encoding:'utf8',windowsHide:true});
 assert.equal(child.status,0,child.stderr);
 assert.deepEqual(JSON.parse(child.stdout),operatorReport([row],[]));
 assert.deepEqual(readFileSync(db),before);
 const attempt=reportSource().replace('PRAGMA query_only=ON; BEGIN','PRAGMA query_only=ON; BEGIN; DELETE FROM documents; COMMIT');
 const write=spawnSync(process.execPath,['--input-type=module','-',db],{cwd:fileURLToPath(new URL('..',import.meta.url)),input:attempt,encoding:'utf8',windowsHide:true});
 assert.notEqual(write.status,0);assert.match(write.stderr,/readonly/i);assert.deepEqual(readFileSync(db),before);
});


test('same count, different claim. Monitor offline, retry, recovery and valid live incidents despite bad surveys',async t=>{
 const dir=temp(t);
 const make=id=>({freeMB:5500,...operatorReport([{mode:'LIVE',id:'solio_'+id.repeat(32),key:'private',phase:'paid',
    paidAt:at-7200000,tx:'e'.repeat(64),checks:[],amount:490000,currency:'KRW',
    refund:{number:'3'.repeat(24),at:at-2000000,claimed:true}}],[{mode:'LIVE',rating:99,expiresAt:at+10}],at)});
 const report=make('a');assert.equal(report.LIVE.invalidAnswers,1);assert.equal(report.LIVE.delayed,1);
 const alerts=[];let fail=true;
 const check=data=>poll(dir,async()=>data,f=>{if(fail)throw Error('blocked');alerts.push(f)},()=>at);
 assert((await check(report)).notificationFailed);fail=false;
 await check(report);await check(report);await check(null);await check(report);
 assert.equal(alerts.length,2);assert.equal(alerts[1],'offline');
 await check(make('b'));assert.equal(alerts.length,3);
 assert(!readFileSync(join(dir,'솔리오 운영 현황.html'),'utf8').includes('private'));
 assert(readRequest().includes("['docker','exec','-i'"));
});

test('template failures raise a separate warning and a smaller backlog with a new incident still notifies',async t=>{
 const dir=temp(t),notes=[];
 mkdirSync(join(dir,'솔리오 운영 현황.html'));
 const run=()=>poll(dir,async()=>sample(),s=>notes.push(s),()=>at);
 await run();await run();assert.deepEqual(notes,['display']);
 const high=sample();high.LIVE.delayed=2;high.LIVE.incident=555;
 const low=sample();low.LIVE.delayed=1;low.LIVE.incident=777;
 const old={report:high,successAt:at,notifiedAt:at,alert:'delayed-2',incident:555};
 assert(transition(old,low,at+1000).notify);
 const stable={...old,report:low,alert:'delayed-1',incident:777};
 assert(!transition(stable,low,at+2000).notify);
 const corrupt=sample();corrupt.LIVE.invalidAnswers=1;
 assert.equal(transition(null,corrupt,at).flag,'survey-1');
});

test('a second reader skips the active poll and an unavailable transport has a safe diagnostic',async t=>{
 const dir=temp(t),alerts=[];
 let resume;
 const first=poll(dir,()=>new Promise(done=>{resume=done}),f=>alerts.push(f),()=>at);
 const second=await poll(dir,()=>{throw Error('overlap')},f=>alerts.push(f),()=>at);
 assert(second.skipped);resume(sample());await first;
 await poll(dir,()=>{throw Error('Transport unavailable')},f=>alerts.push(f),()=>at+1000);
 assert.equal(JSON.parse(readFileSync(join(dir,'status.json'),'utf8')).failure,'transport');
 assert.deepEqual(alerts,['offline']);
});
test('7 and 30 day answers, duplicate, refund reason and 90 day expiry from SQLite',t=>{
 const file=join(temp(t),'operator.sqlite'),db=new DatabaseSync(file);
 const day=86400000,paidAt=at-31*day;
 const order={mode:'LIVE',id:'solio_'+'3'.repeat(32),key:'private',phase:'paid',currency:'KRW',amount:490000,
   paidAt,tx:'a'.repeat(64),checks:[0,7,30],refund:{number:'2'.repeat(24),at:at-1800000,claimed:true}};
 const orderRef=createHash('sha256').update('solio/order/'+order.key+'/'+order.id).digest('hex');
 const feedback={orderRef,mode:'LIVE',at,expiresAt:paidAt+90*day,consentVersion:1,day:7,rating:4,used:true,reason:'none'};
 try{
   db.exec('CREATE TABLE documents(kind TEXT, body TEXT)');
   const put=db.prepare('INSERT INTO documents VALUES (?,?)');
   put.run('solioStarterOrders',JSON.stringify(order));
   for(const a of [feedback,feedback,{...feedback,day:30,rating:5},{...feedback,day:-1,reason:'price',rating:2,used:false}])
     put.run('solioStarterFeedback',JSON.stringify(a));
 }finally{db.close()}
 const b=snapshotForOperator(file,()=>at).LIVE;
 assert.deepEqual([b.scores,b.scoreSum,b.low,b.reasons.none,b.refundReasons.price,b.invalidAnswers],[3,11,1,2,1,1]);
 assert.deepEqual(b.windows.map(w=>[w.day,w.eligible,w.checks,w.answers,w.used]),
   [[0,1,1,0,0],[7,1,1,1,1],[30,1,1,1,1],[-1,1,0,1,0]]);
 const expired=snapshotForOperator(file,()=>paidAt+90*day).LIVE;
 assert(!expired.scores&&!expired.invalidAnswers&&expired.windows.every(w=>!w.eligible));
});

test('resolution alone stays quiet, new or replaced issues alert even after a net decrease',()=>{
 const make=ids=>({freeMB:5000,...operatorReport(ids.map(d=>({
   mode:'LIVE',id:'solio_'+d.repeat(32),key:'private',phase:'paid',currency:'KRW',amount:490000,
   paidAt:at-3*86400000,tx:d.repeat(64),checks:[0],refund:{number:d.repeat(24),at:at-1900000,claimed:true}
 })),[],at)});
 const prior=make(['1','2']);
 const old={report:prior,successAt:at,alert:'delayed-2',notifiedAt:at,incident:prior.LIVE.incident};
 assert(!transition(old,make(['1']),at+500).notify);
 assert(transition(old,make(['3']),at+500).notify);
 assert(transition(old,make(['1','3']),at+500).notify);
 for(const key of ['partial','review']){
   const prev=sample(),next=sample();
   prev.LIVE[key]=next.LIVE[key]=1;
   prev.LIVE.eventMarks=[10];next.LIVE.eventMarks=[11];
   assert(transition({...old,report:prev,alert:'review'},next,at+500).notify);
 }
});
