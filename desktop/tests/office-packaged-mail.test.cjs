'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createPackagedMail}=require('../src/office-packaged-mail.cjs');
const {createOfficeMail}=require('../src/office-mail.cjs');
const {createFeatureClock}=require('../src/office-features-due.cjs');
const time=(h,m=0)=>+new Date(2026,11,14,h,m);
async function setup(t){
  const userData=await fs.mkdtemp(path.join(os.tmpdir(),'installed-mail-'));
  const a={synk_user_id:'company_member',sessionGeneration:1},dept={name:'운영부',id:'room01',compartment:'company'};
  const state={user:a,allowed:true,dept,reads:0,notify:0,ms:time(8)};
  let app,clock;
  const secrets={available:()=>true,encrypt:v=>Buffer.from(v),decrypt:b=>b.toString('utf8')};
  const office=async()=>({allowed:async()=>state.allowed,snapshot:async()=>({available:state.allowed,departments:[dept]})});
  function start(){
    app?.close();
    app=createPackagedMail({userData,office,current:()=>state.user,now:()=>state.ms,secrets,
      notify(partial,alerts){if(alerts)(state.alerts??=[]).push(alerts);else state.notify++;},openExternal:url=>{state.opened=url;},makeClock:opts=>(clock=createFeatureClock({...opts,schedule:()=>null})),
      makeMail:opts=>createOfficeMail({...opts,clients:async()=>({gmail:{id:'client'}}),
        authorize:async()=>({subject:'fixture',address:'sender@example.test',refreshToken:'fixture',scope:'test'}),
        refresh:async()=>({access:'fixture',refreshToken:'fixture',scope:'test'}),
        fetch:async(url,opts)=>{
          assert.equal(opts.method,'GET');
          const sent={id:'ab11',threadId:'aa11',labelIds:['SENT'],internalDate:String(time(7,30))};
          const inbox={id:'ab22',threadId:'aa11',labelIds:['INBOX'],internalDate:String(state.arrived||time(7))};
          if(url.pathname.endsWith('threads/aa11'))return Response.json({id:'aa11',messages:[inbox,sent]});
          const self=url.pathname.endsWith('messages/ab11');
          const body=self?'Studio | Founder & CEO | sender@example.test':state.incoming||'Please reply.';
          const payload={mimeType:'text/plain',body:{data:Buffer.from(body).toString('base64url'),size:Buffer.byteLength(body)}};
          return Response.json({...self?sent:inbox,payload});
        },
        search:async({brief,plan})=>{
          assert.ok(brief);if(plan.since)state.pollReads=(state.pollReads||0)+1;else state.reads++;await state.wait;
          if(state.failure)throw Error('offline');
          if(state.none)return {items:[]};
          const sent=plan.folder==='sent';
          return {items:[{id:sent?'send':state.receive||'receive',sourceId:sent?'ab11':'ab22',thread:'aa11',subject:state.title||'Product details',
            date:new Date(!sent&&state.arrived||time(7,sent?30:0)).toISOString(),from:sent?'sender@example.test':'buyer@example.test',
            snippet:sent?'Test Studio | Founder & CEO | sender@example.test':'Please reply.'}],more:false};
        }})});
  }
  start();t.after(async()=>{app.close();await fs.rm(userData,{recursive:true,force:true});});
  const base={departmentId:dept.id,feature:'auto-reply'};
  const action=(action,args={},data={})=>app.features.act(a,{...base,action,args,...data});
  const read=()=>app.features.snapshot(a,base);
  const tick=async(h,m=0)=>{state.ms=time(h,m);await clock.poll();};
  return {a,state,start,app:()=>app,read,action,tick,userData};
}
test('공개 설치판은 읽기 기능만 허용하고 회사 계정과 부서를 확인한다',async t=>{
  const {a,state,app,read,action}=await setup(t);
  assert.equal(app().submit,undefined);assert.equal(app().mailSend,undefined);
  assert.equal((await read()).brief.only,true);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  assert.equal((await read()).brief.providers[0].address,'sender@example.test');
  for(const act of ['draft-send','mail-brief-draft','check-now','mail-settings','draft-create','send-connect','unknown'])
    assert.equal((await action(act)).code,'NOT_ALLOWED');
  assert.equal((await action('mail-brief',{},{feature:'oss'})).code,'NOT_ALLOWED');
  assert.equal((await action('mail-brief',{},{departmentId:'room02'})).code,'NOT_ALLOWED');
  assert.deepEqual(await action('mail-brief'),{ok:true,total:1,urgent:0,replies:1,direct:0,optional:0,partial:false});
  const row=(await read()).brief.report.items[0];
  assert.equal(row.canDraft,false);assert.equal(row.status,'답장 필요');
  state.dept.compartment='personal';assert.equal((await read()).code,'NOT_ALLOWED');
  state.dept.compartment='company';state.dept.prohibitions=['금지: auto-reply/mail-brief'];
  assert.equal((await action('mail-brief')).code,'NOT_ALLOWED');
  state.dept.prohibitions=[];state.allowed=false;assert.equal((await read()).code,'NOT_ALLOWED');
  state.allowed=true;state.user={...a,sessionGeneration:2};assert.equal((await read()).code,'NOT_ALLOWED');
});
test('설치판 재시작 뒤 방을 열지 않아도 예약과 연결을 복원하고, 늦게 로그인하면 한 회차만 보고한다',async t=>{
  const {a,state,app,read,action,start,tick}=await setup(t);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  await tick(8,23);start();await tick(8,40);await tick(8,47);assert.equal(state.notify,0);
  state.incoming='비공개회차하나 '+('배경 안내. '.repeat(100))+'포털에 파일을 업로드하고 회신해 주세요.';
  await tick(9);await tick(9,3);assert.equal(state.notify,1);assert.equal(state.reads,2);
  const morning=(await read()).brief.report;
  assert.deepEqual(morning.originals,{read:2,total:2});
  assert.equal(morning.items[0].status,'직접 처리');assert.deepEqual(morning.items[0].tags,['답장 필요']);
  assert.doesNotMatch(JSON.stringify(morning),/비공개회차하나/);
  state.incoming='Please reply.';
  start();await tick(9,10);await tick(9,16);assert.equal(state.notify,1);
  state.ms=time(17);assert.ok((await action('mail-brief')).ok);assert.equal(state.notify,1);
  await tick(17);await tick(17,2);assert.equal(state.notify,2);
  assert.equal((await read()).brief.report.items[0].status,'답장 필요');
  state.user=null;await tick(18);assert.equal(state.notify,2);
  state.user=a;await tick(66);await tick(66,6);await tick(66,10);assert.equal(state.notify,3);
  assert.equal((await read()).brief.on,true);
  assert.ok((await action('mail-brief-schedule',{on:false})).ok);
  await tick(81);assert.equal(state.notify,3);
  assert.ok((await app().mail.disconnect(a,'gmail')).ok);
  const last=await read();assert.equal(last.brief.connected,false);assert.equal(last.brief.report,null);
});
test('조회 도중 부서가 금지되면 결과를 저장하지 않는다',async t=>{
  const {a,state,app,read,action}=await setup(t);
  await app().mail.connect(a,'gmail');
  let done;state.wait=new Promise(resolve=>{done=resolve;});
  const p=action('mail-brief');
  for(let i=0;i<100&&!state.reads;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(state.reads);
  state.dept.compartment='personal';done();assert.equal((await p).ok,false);
  state.dept.compartment='company';assert.equal((await read()).brief.report,null);
});

test('시험 대화는 원문을 읽어도 실제 집계와 치프에서 제외한다',async t=>{
  const {a,state,app,read,action}=await setup(t);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  state.title='Re: [솔리오 시험 781X9] 견적 요청';
  assert.deepEqual(await action('mail-brief'),{ok:true,total:0,urgent:0,replies:0,direct:0,optional:0,partial:false});
  const report=(await read()).brief.report;
  assert.equal(report.items[0].status,'시험 메일');
  assert.equal(report.originals.read,2);assert.deepEqual(report.followups,[]);
  state.title='[솔리오 시험] 실제 테스트 제품 견적';
  assert.equal((await action('mail-brief')).replies,1);
  assert.equal((await read()).brief.report.followups.length,1);
});
test('복합 요청은 따로 완료하며 동시 조회와 검색, 재시작, 7일이 지난 뒤에도 이전 원문을 연다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  state.incoming='개별본문 포털에 파일을 업로드하고 회신해 주세요.';
  assert.equal((await action('mail-brief')).direct,1);
  const tasks=async()=>(await read()).brief.report.followups;
  const list=await tasks();
  assert.equal(list.length,2);
  assert.doesNotMatch(JSON.stringify(list),/개별본문|ab22|example\.test|inquiry|sourceId|graphId/);
  const id=list.find(r=>r.kind==='직접 처리').id;
  assert.equal((await action('mail-brief-done',{id,done:false})).code,'VALUE');
  let release;state.wait=new Promise(resolve=>{release=resolve;});
  const running=action('mail-brief');
  while(state.reads<4)await new Promise(resolve=>setTimeout(resolve,2));
  try{assert.equal((await action('mail-brief-done',{id})).ok,true);}finally{release();}
  const res=await running;
  assert.equal(res.direct,0);assert.equal(res.replies,1);
  assert.equal((await action('mail-brief-done',{id})).ok,true);
  assert.equal((await app().features.mailCounts(a,'room01')).open,1);
  start();state.none=true;state.ms=time(24*9+9);
  assert.equal((await action('mail-brief',{query:'오늘 메일'})).total,0);
  assert.equal((await action('mail-brief')).total,0);
  assert.equal((await tasks()).filter(r=>!r.done&&r.carried).length,1);
  assert.ok((await action('mail-brief-open',{id})).ok);assert.match(state.opened,/mail\.google\.com/);
  assert.ok((await action('mail-brief-reopen',{id})).ok);
  assert.equal((await app().features.mailCounts(a,'room01')).open,2);
  state.dept.compartment='personal';assert.equal((await action('mail-brief-done',{id})).code,'NOT_ALLOWED');
  state.dept.compartment='company';
  assert.ok((await action('mail-brief-clear')).ok);
  assert.equal((await read()).brief.report,null);
  assert.equal((await action('mail-brief-reopen',{id})).code,'MAIL_NOT_FOUND');
});
test('정기 조회 실패 중에도 3일 전, 하루 전, 당일에만 미완료 건수로 알린다',async t=>{
  const {a,state,app,read,action,start,tick}=await setup(t);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  state.incoming='Please reply by December 17, 2026.';
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  await tick(9);await tick(9,5);start();await tick(10);
  assert.match((await read()).brief.report.followups[0].deadline,/2026-12-17 마감 3일 전/);
  state.failure=true;
  for(const h of [17,33,41,57,65,81,89,105])await tick(h);
  assert.deepEqual(state.alerts,[{today:0,tomorrow:0,three:1},{today:0,tomorrow:1,three:0},{today:1,tomorrow:0,three:0}]);
  assert.deepEqual(await app().features.mailCounts(a,'room01'),{open:1,overdue:1,due:0});
  assert.match((await read()).brief.report.followups[0].deadline,/기한 지남/);
});
test('긴급 수신은 원문으로 대조하고 기존 보고와 완료 이력을 지키며 재실행과 시험 메일을 건너뛴다',async t=>{
  const {a,state,app,read,action,tick,start}=await setup(t);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  await action('mail-brief-schedule',{on:true});
  state.incoming='포털에서 서류를 제출해 주세요.';
  await tick(8,5);await tick(9);
  const task=(await read()).brief.report.followups[0];
  assert.equal(task.kind,'직접 처리');
  assert.ok((await action('mail-brief-done',{id:task.id})).ok);
  const original=(await read()).brief.report;
  assert.equal(original.followups[0].done,true);
  state.arrived=time(9,1);state.incoming='긴급. 포털에서 서류를 제출해 주세요.';
  await tick(9,4);assert.equal(state.alerts,undefined);
  state.incoming='Urgent: could you send a quote?';
  state.failure=true;await tick(9,8);assert.equal(state.alerts,undefined);
  state.failure=false;await tick(9,9);assert.deepEqual(state.alerts,[{urgent:1}]);
  assert.ok(state.pollReads>0);assert.deepEqual((await read()).brief.report,original);
  start();await tick(9,10);await tick(9,16);
  assert.equal(state.alerts.length,1);
  state.title='[SOLIO TEST Ab991] request';state.arrived=time(10,1);
  await tick(10,3);assert.equal(state.alerts.length,1);
  await action('mail-brief-schedule',{on:false});const n=state.pollReads;
  await tick(11);assert.equal(state.pollReads,n);
});
test('페어링한 회사 부서에서만 발신자 설정과 완료 및 취소가 재시작 뒤에도 반영된다',async t=>{
  const {a,state,start,app,read,action,userData,tick}=await setup(t);
  const {digest}=require('../src/office-mail-insights.cjs');
  const {verify}=require('../src/office-mail-outbox.cjs');
  const {createFeatureStore}=require('../src/office-features.cjs');
  state.receive=require('crypto').randomUUID();
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  const folder=createFeatureStore(userData).dir(a.synk_user_id,'auto-reply',state.dept.id);
  const payload=JSON.parse(Buffer.from(JSON.parse(await fs.readFile(path.join(folder,'list.json'),'utf8')).brief,'base64'));
  const secret=digest('sample'),mail=digest('sender@example.test');
  await fs.writeFile(path.join(folder,'mail-pairing.bin'),JSON.stringify({secret,mail,key:payload.key,member:payload.member,department:payload.department}));
  const snap=async()=>verify(secret,mail,JSON.parse(await fs.readFile(path.join(folder,'mail-state.json'),'utf8')));
  assert.ok((await action('mail-brief')).ok);
  const report=(await read()).brief.report;
  assert.equal(report.week.replies,1);
  assert.equal(report.items[0].preference,'normal');
  assert.equal((await snap()).high.length,0);
  const id=report.items[0].id;
  assert.ok((await action('mail-brief-priority',{id,level:'high'})).ok);
  assert.equal((await snap()).high.length,1);
  assert.equal((await action('mail-brief-priority',{id,level:'high',email:'a@example.test'})).code,'VALUE');
  start();
  assert.equal((await read()).brief.report.items[0].preference,'high');
  const task={id:report.followups[0].id};
  assert.ok((await action('mail-brief-done',task)).ok);
  assert.equal((await snap()).done.length,1);
  assert.equal((await read()).brief.report.week.replies,0);
  assert.ok((await action('mail-brief-schedule',{on:false})).ok);
  assert.equal((await snap()).enabled,false);
  assert.deepEqual((await snap()).done,[]);
  assert.deepEqual((await snap()).high,[]);
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  assert.equal((await snap()).done.length,1);
  assert.equal((await snap()).high.length,1);
  assert.ok((await action('mail-brief-reopen',task)).ok);
  assert.equal((await snap()).done.length,0);
  assert.equal((await read()).brief.report.week.replies,1);
  assert.ok((await action('mail-brief-priority',{id,level:'normal'})).ok);
  assert.equal((await snap()).high.length,0);
  const previous=await snap();
  await tick(14,1);
  assert.ok((await snap()).at>previous.at);
  assert.equal((await snap()).enabled,true);
  assert.ok((await app().mail.disconnect(a,'gmail')).ok);
  await tick(14,7);
  assert.equal((await snap()).enabled,false);
  assert.ok((await action('mail-brief-clear')).ok);
  assert.equal((await snap()).enabled,false);
});
