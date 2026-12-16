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
        authorize:async()=>({subject:'fixture',address:'sender@example.test',refreshToken:'fixture',scope:'test',...state.identity}),
        refresh:async()=>({access:'fixture',refreshToken:'fixture',scope:'test'}),
        fetch:async(url,opts)=>{
          assert.equal(opts.method,'GET');
          if(state.extraFetch)return state.extraFetch(url);
          if(state.files&&url.pathname.endsWith('attachments/part')){
            state.downloads=(state.downloads||0)+1;
            return Response.json({size:10,data:Buffer.alloc(10).toString('base64url')});
          }
          const sent={id:'ab11',threadId:'aa11',labelIds:['SENT'],internalDate:String(time(7,30))};
          const inbox={id:'ab22',threadId:'aa11',labelIds:['INBOX'],internalDate:String(state.arrived||time(7))};
          const other={...inbox,id:'ab33',internalDate:String(time(7,10))};
          if(url.pathname.endsWith('threads/aa11'))return Response.json({id:'aa11',messages:state.two?[inbox,other,sent]:[inbox,sent]});
          if(url.pathname.endsWith('messages/ab33')){
            const data=Buffer.from('감사합니다.');
            return Response.json({...other,payload:{mimeType:'text/plain',body:{size:data.length,data:data.toString('base64url')}}});
          }
          const self=url.pathname.endsWith('messages/ab11');
          const body=self?'Studio | Founder & CEO | sender@example.test':state.incoming||'Please reply.';
          const payload={mimeType:'text/plain',body:{data:Buffer.from(body).toString('base64url'),size:Buffer.byteLength(body)}};
          if(!self&&state.files)return Response.json({...inbox,payload:{mimeType:'multipart/mixed',parts:[payload,
            {mimeType:'application/pdf',filename:'notice.pdf',body:{size:10,attachmentId:'part'}}]}});
          return Response.json({...self?sent:inbox,payload});
        },
        search:async({brief,plan})=>{
          assert.ok(brief);if(plan.since)state.pollReads=(state.pollReads||0)+1;else state.reads++;await state.wait;
          if(state.failure||state.partial&&plan.folder==='sent')throw Error('offline');
          if(state.extraSearch)return state.extraSearch(plan);
          if(state.none)return {items:[]};
          const sent=plan.folder==='sent';
          return {items:[...(!sent&&state.two?[{id:state.two,sourceId:'ab33',thread:'aa11',date:new Date(time(7,10)).toISOString(),subject:'Product details',from:'buyer@example.test',snippet:'감사합니다.'}]:[]),{id:sent?'send':state.receive||'receive',sourceId:sent?'ab11':'ab22',thread:'aa11',subject:state.title||'Product details',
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
  assert.equal(report.fileCheck,true);
  for(const query of ['지난달','긴급']){
    const response=await action('mail-brief',{query});
    assert.equal(response.ok,true,query);
    assert.equal((await read()).brief.report.fileCheck,false,query);
  }
  assert.ok((await action('mail-brief',{query:'오늘 메일'})).ok);
  assert.equal((await read()).brief.report.fileCheck,true);
  state.partial=true;
  assert.ok((await action('mail-brief')).ok);
  const partial=(await read()).brief.report;
  assert.equal(partial.partial,true);
  assert.equal(partial.fileCheck,true);
  state.partial=false;
  assert.ok((await action('mail-brief')).ok);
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
test('설치판에서 원문 분류 변경과 복원, 저장 실패, 완료와 새 조회가 서로 섞이지 않는다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  state.receive=require('crypto').randomUUID();
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  const scan=()=>action('mail-brief');
  const report=async()=> (await read()).brief.report;
  const item=async()=> (await report()).items[0];
  assert.ok((await scan()).ok);
  const id=state.receive;
  const classify=(value)=>action('mail-brief-classify',{id,value});
  assert.equal((await item()).correction,'auto');
  assert.equal((await report()).changes.open,1);
  assert.equal((await classify('bogus')).code,'VALUE');
  assert.ok((await classify('direct')).ok);
  assert.equal((await item()).status,'직접 처리');
  assert.equal((await report()).followups.length,1);
  start();
  assert.equal((await item()).correction,'direct');
  assert.ok((await scan()).ok);
  assert.equal((await report()).changes.reclassified,1);
  assert.equal((await report()).changes.completed,0);
  assert.equal((await report()).changes.added,0);
  state.failure=true;
  assert.ok(!(await classify('note')).ok);
  state.failure=false;
  assert.equal((await item()).correction,'direct');
  assert.ok((await classify('note')).ok);
  assert.equal((await item()).status,'참고');
  assert.equal((await report()).followups.length,0);
  assert.ok((await classify('auto')).ok);
  assert.equal((await item()).status,'답장 필요');
  const job=(await report()).followups[0].id;
  assert.ok((await action('mail-brief-done',{id:job})).ok);
  assert.ok((await scan()).ok);
  assert.equal((await report()).followups[0].done,true);
  assert.equal((await report()).changes.open,0);
  assert.ok((await action('mail-brief-reopen',{id:job})).ok);
  assert.ok((await scan()).ok);
  assert.equal((await report()).changes.reopened,1);
  assert.equal((await report()).changes.open,1);
});
test('다른 메일이 대화 대표가 된 뒤에도 원래 요청만 자동 판단으로 되돌린다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  state.receive=require('node:crypto').randomUUID();
  state.two=require('node:crypto').randomUUID();
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  const scan=()=>action('mail-brief');
  const report=async()=> (await read()).brief.report;
  const classify=(id,value)=>action('mail-brief-classify',{id,value});
  assert.ok((await scan()).ok);
  assert.equal((await report()).items[0].id,state.receive);
  assert.equal((await report()).fileCheck,false);
  assert.ok((await classify(state.receive,'note')).ok);
  const shifted=await report();
  assert.equal(shifted.items.length,1);
  assert.equal(shifted.items[0].id,state.two);
  assert.equal(shifted.items[0].correction,'auto');
  assert.equal(shifted.changes.open,0);
  assert.equal(shifted.restorable[0].id,state.receive);
  assert.equal(shifted.restorable[0].correction,'note');
  assert.doesNotMatch(JSON.stringify(shifted),/ab22|ab33|hiddenCorrections/);
  assert.equal((await classify(state.receive,'direct')).ok,false);
  assert.ok((await action('mail-brief',{query:'오늘'})).ok);
  assert.equal((await report()).restorable,undefined);
  assert.equal((await classify(state.receive,'auto')).ok,false);
  state.partial=true;
  assert.ok((await scan()).ok);
  assert.equal((await report()).partial,true);
  assert.equal((await report()).restorable,undefined);
  state.partial=false;
  state.none=true;
  assert.ok((await scan()).ok);
  assert.equal((await report()).restorable,undefined);
  state.none=false;
  start();assert.ok((await scan()).ok);
  const id=(await report()).restorable[0].id;
  assert.notEqual(id,state.receive);
  assert.equal((await classify(state.receive,'auto')).ok,false);
  assert.ok((await classify(id,'auto')).ok);
  const reset=await report();
  assert.equal(reset.items[0].status,'답장 필요');
  assert.equal(reset.items[0].correction,'auto');
  assert.equal(reset.followups.length,1);
  assert.equal(reset.restorable,undefined);
});

test('설치판에서 기한과 다시 알림을 따로 저장하고 재시작해도 복구한다',async t=>{
  const {a,state,start,app,read,action,tick}=await setup(t);
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief')).ok);
  const rep=async()=>(await read()).brief.report;
  const id=(await rep()).followups[0].id;
  const change=(field,date)=>action('mail-brief-plan',{id,field,date});
  assert.equal((await change('due','2026-12-99')).code,'VALUE');
  assert.equal((await change('wake','2026-12-14')).code,'VALUE');
  assert.equal((await change('x','2026-12-16')).code,'VALUE');
  assert.equal((await action('mail-brief-plan',{id,field:'due',date:'',extra:1})).code,'VALUE');
  assert.equal((await action('mail-brief-skip',{id,token:id})).code,'MAIL_NOT_FOUND');
  assert.ok((await change('due','2026-12-14')).ok);
  assert.ok((await change('wake','2026-12-15')).ok);
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  start();
  const current=await rep();
  assert.deepEqual(current.agenda.ids,[id]);
  assert.equal(current.followups[0].planning.wake,'2026-12-15');
  assert.equal(current.followups[0].planning.manual,true);
  await tick(8);await tick(9,5);
  assert.ok(state.alerts?.some(x=>x.today===1));
  assert.equal((await rep()).followups[0].remaining,0);
  assert.ok((await change('due','')).ok);
  assert.equal((await rep()).agenda.ids.length,0);
  assert.ok((await change('wake','')).ok);
  assert.deepEqual((await rep()).agenda.ids,[id]);
  assert.ok((await action('mail-brief-done',{id})).ok);
  assert.equal((await change('due','2026-12-15')).code,'MAIL_NOT_FOUND');
});


test('설치판 빠른 검사는 같은 부서의 연결이 확인된 경우만 첨부 파일을 읽어 긴급 건수를 알린다',async t=>{
  t.mock.method(require('../src/office-mail-files.cjs'),'extract',async()=>({text:'긴급! 오늘까지 결과를 회신해 주세요.',review:true}));
  for(const mode of ['unpaired','other','paired']){
    const {a,state,start,app,action,userData,tick}=await setup(t);
    const {digest}=require('../src/office-mail-insights.cjs');
    const {createFeatureStore}=require('../src/office-features.cjs');
    assert.ok((await app().mail.connect(a,'gmail')).ok);
    assert.ok((await action('mail-brief-schedule',{on:true})).ok);
    if(mode!=='unpaired'){
      const folder=createFeatureStore(userData).dir(a.synk_user_id,'auto-reply',state.dept.id);
      const payload=JSON.parse(Buffer.from(JSON.parse(await fs.readFile(path.join(folder,'list.json'),'utf8')).brief,'base64'));
      const secret=digest('sample'),mail=digest('sender@example.test');
      await fs.writeFile(path.join(folder,'mail-pairing.bin'),JSON.stringify({secret,mail,key:payload.key,member:payload.member,department:mode==='paired'?payload.department:'other'}));
    }
    state.arrived=time(8,1);state.incoming='안내입니다.';state.files=true;
    await tick(8,5);
    assert.ok(state.pollReads>0);
    assert.equal(state.downloads||0,mode==='paired'?1:0,mode);
    start();await tick(8,11);
    assert.deepEqual(state.alerts,mode==='paired'?[{urgent:1}]:undefined,mode);
  }
});

test('같은 계정을 다시 인증하면 예약과 완료를 이어 쓰고 별도 계정이나 명시 해제는 섞이지 않는다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  const connect=()=>app().mail.connect(a,'gmail');
  assert.ok((await connect()).ok);
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  assert.ok((await action('mail-brief')).ok);
  const task=(await read()).brief.report.followups[0];
  assert.ok((await action('mail-brief-done',{id:task.id})).ok);
  state.identity={subject:'changed'};
  assert.equal((await connect()).code,'MAIL_CHANGED');
  state.identity={address:'other@example.test'};
  assert.equal((await connect()).code,'MAIL_CHANGED');
  state.identity={address:'SENDER@example.test'};
  for(let i=0;i<2;i++){
    assert.ok((await connect()).ok);
    start();
    const {brief}=await read();
    assert.equal(brief.on,true);
    assert.equal(brief.report.followups.find(f=>f.id===task.id)?.done,true);
  }
  assert.ok((await app().mail.disconnect(a,'gmail')).ok);
  assert.ok((await connect()).ok);
  const next=await read();
  assert.equal(next.brief.on,false);assert.equal(next.brief.report,null);
});
test('인증 도중 시작했던 조회는 같은 계정 인증 후에도 커밋할 수 없다',async t=>{
  const {a,state,app,read,action}=await setup(t);
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief')).ok);
  const at=(await read()).brief.report.at;
  let go;
  state.ms+=1000;state.wait=new Promise(r=>{go=r;});
  state.reads=0;
  const run=action('mail-brief');
  for(let i=0;!state.reads&&i<250;++i)await new Promise(r=>setTimeout(r,5));
  assert.ok(state.reads);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  go();assert.equal((await run).ok,false);
  assert.equal((await read()).brief.report.at,at);
});

test('설치판 메일의 원본 한 건을 같은 부서의 두 비서에서 각각 검토하고 외부 발송과 중복 등록은 하지 않는다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  state.receive='12345678-1234-4234-8234-123456789abc';
  state.title='주문 문의';
  state.incoming='딸기 케이크 1호 2개 주문 가능할까요? 답장 부탁드립니다.';
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief')).ok);
  const fresh=async()=>(await read()).brief.report;
  const item=(await fresh()).items[0];
  assert.ok(item.delegate);
  const args={id:item.id,target:'order'};
  const send=opts=>action('mail-brief-delegate',{...args,...opts});
  assert.equal((await send({target:'wrong'})).code,'VALUE');
  assert.equal((await send({body:'주입'})).code,'VALUE');
  assert.equal((await action('mail-brief-delegate',args,{departmentId:'room02'})).code,'NOT_ALLOWED');
  assert.ok((await send()).ok);
  const r=(await fresh()).items[0];
  assert.equal(r.handoff.target,'order');
  assert.match(r.handoff.facts.join(' '),/딸기.*2개/);
  assert.ok((await send()).ok);start();
  assert.deepEqual((await fresh()).items[0].handoff,r.handoff);
  assert.ok((await action('mail-brief',{query:'지난달'})).ok);
  state.partial=true;
  assert.ok((await action('mail-brief')).ok);
  assert.equal((await fresh()).partial,true);
  state.partial=false;
  const freshId=require('node:crypto').randomUUID();
  state.receive=freshId;
  assert.ok((await action('mail-brief')).ok);
  args.id=(await fresh()).items[0].id;
  assert.equal(args.id,freshId);
  assert.deepEqual((await fresh()).items[0].handoff,r.handoff);
  state.dept.prohibitions=['금지: order'];
  assert.equal((await send()).code,'NOT_ALLOWED');
  assert.equal((await fresh()).items[0].handoff,undefined);
  assert.deepEqual((await fresh()).items[0].targets,['quote']);
  assert.ok((await send({target:'quote'})).ok);
  assert.equal((await fresh()).items[0].handoff.target,'quote');
  state.incoming=state.incoming.replace('2개','3개');
  assert.ok((await action('mail-brief')).ok);
  assert.equal((await fresh()).items[0].handoff,undefined);
  state.dept.prohibitions=[];
  assert.ok((await action('mail-brief-coach',{on:true})).ok);
  assert.equal((await fresh()).coach.on,true);
  assert.ok((await action('mail-brief-coach',{on:false})).ok);
  assert.deepEqual((await fresh()).coach,{on:false,samples:0,summary:''});
  assert.ok(!JSON.stringify(await fresh()).includes('sourceId'));
  assert.equal(state.opened,undefined);
  await app().mail.disconnect(a,'gmail');
  assert.equal((await send()).ok,false);
});

test('등록한 설치판은 같은 계정 재인증 뒤에도 지난 제안의 보관 답장을 대조하며 개인 설정과 본문은 전송하지 않는다',async t=>{
  const {a,state,app,read,action,userData}=await setup(t);
  const {digest}=require('../src/office-mail-insights.cjs');
  const {createFeatureStore}=require('../src/office-features.cjs');
  const uuid=require('node:crypto').randomUUID;
  await app().mail.connect(a,'gmail');
  await action('mail-brief-schedule',{on:true});
  const folder=createFeatureStore(userData).dir(a.synk_user_id,'auto-reply',state.dept.id);
  const local=async()=>JSON.parse(Buffer.from(JSON.parse(await fs.readFile(path.join(folder,'list.json'),'utf8')).brief,'base64'));
  const {key,member,department}=await local();
  await fs.writeFile(path.join(folder,'mail-pairing.bin'),JSON.stringify({secret:digest('sample'),mail:digest('sender@example.test'),key,member,department}));
  const day=86400000,mail='sender@example.test',other='buyer@example.test',archive=[];
  const add=(thread,sourceId,ago,out,body)=>{
    const when=time(7)-ago*day,from=out?mail:other,to=out?other:mail;
    const subject=ago>7?'Business proposal':'거래 문의';
    const meta={id:sourceId,threadId:thread,labelIds:out?['SENT']:[],internalDate:String(when)};
    const headers=Object.entries({from,to,subject}).map(([name,value])=>({name,value}));
    archive.push({meta,ago,out,view:{id:uuid(),sourceId,thread,subject,from,to,date:new Date(when).toISOString(),snippet:body},
      payload:{mimeType:'text/plain',headers,body:{size:Buffer.byteLength(body),data:Buffer.from(body).toString('base64url')}}});
  };
  add('aaaa','a111',15,true,'Please review the attached proposal and reply with any questions.');
  for(let i=0;i<3;i++){
    add('ccc'+i,'b11'+i,4,false,'제작 가능할까요?');
    add('ccc'+i,'c11'+i,3,true,'문의하신 일정과 수량을 확인해 드릴게요.');
  }
  add('ddd1','b121',2,false,'딸기 케이크 1호 2개 주문 가능할까요? 답장 부탁드립니다.');
  const queries=[];
  state.extraSearch=plan=>{
    if(plan.before)queries.push(plan.folder);
    return {items:archive.filter(x=>!!plan.before===(x.ago>7)&&x.out===(plan.folder==='sent')&&!x.hidden).map(x=>x.view),more:false};
  };
  state.extraFetch=url=>{
    const id=url.pathname.split('/').at(-1);
    if(url.pathname.includes('/threads/'))return Response.json({id,messages:archive.filter(x=>x.meta.threadId===id).map(x=>x.meta)});
    const x=archive.find(x=>x.meta.id===id);
    return Response.json({...x.meta,payload:x.payload});
  };
  const scan=async()=>{assert.ok((await action('mail-brief')).ok);return (await read()).brief.report;};
  const report=await scan();
  assert.equal(report.fileCheck,true);
  assert.deepEqual(queries,['sent']);
  assert.equal(report.coach.samples,3);
  assert.equal(report.longWait.items.length,1);
  const id=report.longWait.items[0].id;
  assert.ok((await action('mail-brief-open',{id})).ok);
  assert.match(state.opened,/a111/);
  const item=report.items.find(x=>x.delegate);
  assert.ok(item);
  assert.ok((await action('mail-brief-delegate',{id:item.id,target:'order'})).ok);
  const saved=await local();
  assert.ok(saved.desk.input[item.id].handoff);
  assert.match(saved.desk.input[item.id].body,/딸기/);
  assert.equal(saved.replyProfile.samples,3);
  assert.doesNotMatch(JSON.stringify(require('../src/office-mail-outbox.cjs').packet('a'.repeat(64),'b'.repeat(64),saved,state.ms)),/딸기|구매|proposal|example\.test|replyProfile|handoff|longWait|짧게 답하기/);
  add('aaaa','e112',1,false,'다른 경로로 처리했습니다.');
  archive.at(-1).hidden=true;
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  const latest=await scan();
  assert.equal(latest.fileCheck,true);
  assert.equal(latest.longWait.partial,false);
  assert.equal(latest.longWait.items.length,0);
  assert.equal((await action('mail-brief-open',{id})).ok,false);
  assert.ok((await action('mail-brief-coach',{on:false})).ok);
  assert.equal((await local()).replyProfile,undefined);
  assert.equal((await scan()).coach.on,false);
  state.identity={subject:'other',address:'different@example.test'};
  assert.equal((await app().mail.connect(a,'gmail')).code,'MAIL_CHANGED');
  assert.ok((await app().mail.disconnect(a,'gmail')).ok);
  assert.ok((await app().mail.connect(a,'gmail')).ok);
  assert.equal((await read()).brief.report,null);
  const isolated=await scan();
  assert.equal(isolated.fileCheck,false);assert.equal(isolated.longWait,undefined);
});
