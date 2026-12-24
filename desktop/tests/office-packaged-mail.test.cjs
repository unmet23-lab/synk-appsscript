'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createPackagedMail}=require('../src/office-packaged-mail.cjs');
const {createOfficeMail}=require('../src/office-mail.cjs');
const {createFeatureClock}=require('../src/office-features-due.cjs');
const time=(h,m=0)=>+new Date(2026,11,14,h,m);
// 원문 번호는 짧은 조각이 UUID나 localKey에 섞여도 구별할 수 있게 실제 메일처럼 길게 둔다.
const source={sent:'ab11000000000001',inbox:'ab22000000000002',other:'ab33000000000003'};
const originalId=new RegExp(Object.values(source).join('|'),'i');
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
          const sent={id:source.sent,threadId:'aa11',labelIds:['SENT'],internalDate:String(time(7,30))};
          const inbox={id:source.inbox,threadId:'aa11',labelIds:['INBOX'],internalDate:String(state.arrived||time(7))};
          const other={...inbox,id:source.other,internalDate:String(time(7,10))};
          if(url.pathname.endsWith('threads/aa11'))return Response.json({id:'aa11',messages:state.two?[inbox,other,sent]:[inbox,sent]});
          if(url.pathname.endsWith('messages/'+source.other)){
            const data=Buffer.from('감사합니다.');
            return Response.json({...other,payload:{mimeType:'text/plain',body:{size:data.length,data:data.toString('base64url')}}});
          }
          const self=url.pathname.endsWith('messages/'+source.sent);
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
          return {items:[...(!sent&&state.two?[{id:state.two,sourceId:source.other,thread:'aa11',date:new Date(time(7,10)).toISOString(),subject:'Product details',from:'buyer@example.test',snippet:'감사합니다.'}]:[]),{id:sent?'send':state.receive||'receive',sourceId:sent?source.sent:source.inbox,thread:'aa11',subject:state.title||'Product details',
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
  const visible=JSON.stringify(list);
  assert.doesNotMatch(visible,/개별본문|example\.test|inquiry|sourceId|graphId/);
  assert.doesNotMatch(visible,originalId);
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
  // 화면용 번호에 원문 번호의 앞 네 글자가 우연히 겹친 경우도 확인한다.
  state.receive='12345678-ab22-4234-8234-123456789abc';
  state.two='12345678-ab33-4234-8234-123456789abd';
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
  const visible=JSON.stringify(shifted);
  assert.doesNotMatch(visible,/hiddenCorrections|sourceId|graphId/);
  assert.doesNotMatch(visible,originalId);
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

test('편집한 주문 초안만 복원하고 이전 세션, 부서, 원문과 늦은 쓰기는 분리한다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  const id=state.receive=require('node:crypto').randomUUID();
  state.title='주문 문의';
  state.incoming='딸기 케이크 1호 2개 주문 가능할까요? 답장 부탁드립니다.';
  await app().mail.connect(a,'gmail');
  const report=async()=>(await read()).brief.report;
  const save=(info,session,text='예약 가능 여부를 확인하겠습니다.',opt={})=>{
    const {token,id,kind,version}=info;
    return action('mail-brief-note',{token,id,kind,version,text,session},opt);
  };
  const note=r=>r.notes.find(n=>n.kind==='handoff:order');
  assert.ok((await action('mail-brief')).ok);
  assert.ok((await action('mail-brief-delegate',{id,target:'order'})).ok);
  const r=await report(), n=note(r);
  assert.ok(n);
  assert.equal((await save(n,r.localKey,'x'.repeat(4001))).code,'VALUE');
  assert.equal((await save(n,r.localKey,'글',{departmentId:'room02'})).code,'NOT_ALLOWED');
  const [first,second]=await Promise.all([save(n,r.localKey),save(n,r.localKey,'늦은 편집')]);
  assert.ok(first.ok);
  assert.equal(second.ok,false);
  assert.equal(note(await report()).version,first.version);
  start();
  const stored=await report();
  assert.equal(note(stored).text,'예약 가능 여부를 확인하겠습니다.');
  assert.notEqual(stored.localKey,r.localKey);
  assert.equal((await save(note(stored),r.localKey)).code,'MAIL_CHANGED');
  state.receive=require('node:crypto').randomUUID();
  state.ms+=300000;
  assert.ok((await action('mail-brief')).ok);
  const next=await report();
  assert.equal(note(next).text,note(stored).text);
  assert.equal((await save(note(stored),stored.localKey)).ok,false);
  const discarded=await save(note(next),next.localKey,null);
  assert.ok(discarded.ok);
  assert.equal((await save(note(next),next.localKey)).ok,false);
  start();
  const again=await report();
  assert.equal(note(again).text,undefined);
  assert.equal(note(again).version,discarded.version);
  assert.ok((await save(note(again),again.localKey)).ok);
  state.dept.prohibitions=['금지: order'];
  assert.equal(note(await report()),undefined);
  state.dept.prohibitions=[];
  state.incoming=state.incoming.replace('2개','3개');
  assert.ok((await action('mail-brief')).ok);
  assert.doesNotMatch(JSON.stringify(await report()),/예약 가능 여부를 확인하겠습니다/);
});

test('외부에서 처리한 직접 업무는 답장과 분리하고, 취소와 실측 기록을 다시 여는 부서에만 복구한다',async t=>{
  const {a,state,app,read,action,start}=await setup(t);
  state.receive=require('node:crypto').randomUUID();
  state.incoming='자료를 포털에 업로드하고 회신해 주세요.';
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief')).ok);
  const readBrief=async()=>(await read()).brief.report;
  const r=await readBrief(), session=r.localKey;
  const id=r.followups.find(i=>i.kind==='직접 처리').id;
  const reply=r.followups.find(i=>i.kind==='답장 필요').id;
  const mark=over=>action('mail-brief-verified',{session,id,method:'site',...over});
  assert.equal((await mark({method:'unknown'})).code,'VALUE');
  assert.equal((await mark({memo:'memo'})).code,'VALUE');
  assert.equal((await mark({id:reply})).ok,false);
  assert.ok((await mark()).ok);
  const measure=(manual,assisted)=>action('mail-brief-measure',{session,manual,assisted});
  assert.equal((await measure(10,null)).code,'VALUE');
  assert.equal((await measure(-1,5)).code,'VALUE');
  assert.ok((await measure(10,15)).ok);
  start();
  const saved=await readBrief();
  assert.equal(saved.checks.find(i=>i.id===id).method,'site');
  assert.ok(saved.followups.find(i=>i.id===id).done);
  assert.equal(saved.followups.find(i=>i.id===reply).done,false);
  assert.equal(saved.evaluation.manual,10);
  assert.equal(saved.evaluation.assisted,15);
  assert.equal((await measure(20,15)).code,'MAIL_CHANGED');
  assert.ok((await action('mail-brief-measure',{session:saved.localKey,manual:null,assisted:null})).ok);
  assert.ok((await action('mail-brief-reopen',{id})).ok);
  const open=await readBrief();
  assert.equal(open.checks.find(i=>i.id===id)?.method,undefined);
  assert.equal(open.followups.find(i=>i.id===id).done,false);
  assert.equal(open.evaluation.manual,null);
  state.partial=true;
  assert.ok((await action('mail-brief')).ok);
  assert.equal((await readBrief()).evaluation.partial,true);
});


test('메일 일정을 직접 확인하고 다시 열어도 보존한다. 업무를 자동 완료하거나 일정과 초안을 동기화하지 않는다',async t=>{
  const {a,state,app,read,action,start,userData}=await setup(t);
  const {digest}=require('../src/office-mail-insights.cjs');
  const {verify}=require('../src/office-mail-outbox.cjs');
  const {createFeatureStore}=require('../src/office-features.cjs');
  state.receive=require('node:crypto').randomUUID();
  state.title='소책자 미팅 일정';
  state.incoming='2026년 12월 18일 오후 3시에 미팅이 가능할까요? 답장 부탁드립니다.';
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief-schedule',{on:true})).ok);
  const folder=createFeatureStore(userData).dir(a.synk_user_id,'auto-reply',state.dept.id);
  const payload=JSON.parse(Buffer.from(JSON.parse(await fs.readFile(path.join(folder,'list.json'),'utf8')).brief,'base64'));
  const secret=digest('sample'),mail=digest('sender@example.test');
  await fs.writeFile(path.join(folder,'mail-pairing.bin'),JSON.stringify({secret,mail,key:payload.key,member:payload.member,department:payload.department}));
  const snap=async()=>verify(secret,mail,JSON.parse(await fs.readFile(path.join(folder,'mail-state.json'),'utf8')));
  assert.ok((await action('mail-brief')).ok);
  const r=async()=>(await read()).brief.report;
  const first=await r(),session=first.localKey,p=first.calendar.proposals[0];
  assert.equal(p.kind,'meeting');
  assert.equal(p.day,'2026-12-18');
  assert.equal(p.time,'15:00');
  const before=await snap();
  const add=opt=>action('mail-brief-event',{session,id:p.id,day:p.day,time:'16:30',...opt});
  for(const opt of [{time:'24:01'},{day:'2026-02-31'},{dd:'phone'}])assert.equal((await add(opt)).code,'VALUE');
  const both=await Promise.all([add(),add()]);
  assert.equal(both.filter(i=>i.ok).length,1);
  assert.deepEqual(await snap(),before);
  start();
  const second=await r(),event=second.calendar.events[0];
  assert.equal(second.calendar.events.length,1);
  assert.equal(event.time,'16:30');
  assert.equal(second.followups.filter(i=>!i.done).length,first.followups.filter(i=>!i.done).length);
  const args={session:second.localKey,id:event.id};
  assert.ok((await action('mail-brief-event-check',args)).ok);
  assert.ok((await action('mail-brief-cancel-event',args)).ok);
  assert.equal((await action('mail-brief-event-check',args)).ok,false);
  assert.equal((await r()).calendar.events.length,0);
  assert.ok((await action('mail-brief-clear')).ok);
  assert.equal((await read()).brief.report,null);
  assert.equal((await add()).ok,false);
});


test('설치판에서 다섯 기능의 입력 규칙은 화면과 본체가 각각 검사한다',async()=>{
  const bridge=[],sent=[];
  require('node:vm').runInNewContext(await fs.readFile(path.resolve(__dirname,'../src/preload.cjs'),'utf8'),{
    process:{argv:[]},require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge.push(v)},webUtils:{},
      ipcRenderer:{invoke:async(...args)=>{sent.push(args);return {ok:true};},send(){},on(){},removeListener(){}}})});
  const session='f'.repeat(64),id=require('node:crypto').randomUUID(),token='8'.repeat(64);
  const valid=require('../src/office-mail-local.cjs').valid;
  const run=async(action,args,allowed)=>{
    const prev=sent.length;
    await bridge[0].office.featureAction('auto-reply','dops01',action,args);
    assert.equal(prev<sent.length,allowed,action);
    assert.equal(valid(action,args),allowed);
  };
  const examples=[
    ['note',{id,kind:'suggestion',token,version:0,text:''}],
    ['note',{id,kind:'handoff:quote',token,version:4,text:null}],
    ['verified',{id,method:'phone'}],
    ['event',{id,day:'2026-12-17',time:'12:45'}],
    ['cancel-event',{id}],['event-check',{id}],['measure',{manual:12,assisted:20}]
  ];
  for(const [kind,args] of examples){
    const action='mail-brief-'+kind;
    await run(action,{...args,session},true);
    await run(action,args,false);
    await run(action,{...args,session,recipient:'friend@example.test'},false);
    await run(action,{...args,session:session.slice(1)},false);
  }
  for(const over of [{token:''},{text:'a'.repeat(4001)},{kind:'send'},{version:-1},{text:{secret:'s'}}])
    await run('mail-brief-note',{...examples[0][1],session,...over},false);
});


test('조회 중에 바뀐 처리 방법과 초안, 당일 일정이 남고 재시작해도 일정 알림은 한 번만 온다',async t=>{
  // This scenario runs the PC's 09:00 slot in Seoul, before a 15:00 KST
  // deadline. A UTC runner's 08:00 is already 17:00 in Seoul.
  const zone=process.env.TZ;
  t.after(()=>{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone;});
  process.env.TZ='Asia/Seoul';
  assert.equal(time(8),Date.parse('2026-12-14T08:00:00+09:00'));
  const {a,state,app,read,action,start,tick}=await setup(t);
  state.receive=require('node:crypto').randomUUID();
  state.incoming='오늘 오후 3시까지 포털에 자료를 제출하고 회신해 주세요.';
  await app().mail.connect(a,'gmail');
  await action('mail-brief-schedule',{on:true});
  assert.ok((await action('mail-brief')).ok);
  const r=(await read()).brief.report,session=r.localKey;
  const p=r.calendar.proposals[0],task=r.followups.find(t=>t.kind==='직접 처리');
  assert.ok(p);assert.ok(task);
  const n=r.notes.find(n=>n.kind==='suggestion');
  assert.ok(n);
  let release;
  state.wait=new Promise(resolve=>{release=resolve;});
  const initial=state.reads;
  state.ms+=500;
  const scanning=action('mail-brief');
  try{
    for(let i=0;i<300&&initial===state.reads;i++)await new Promise(r=>setTimeout(r,10));
    assert.ok(state.reads>initial);
    assert.ok((await action('mail-brief-note',{...n,session,text:'조회 도중 편집'})).ok);
    assert.ok((await action('mail-brief-verified',{session,id:task.id,method:'app'})).ok);
    assert.ok((await action('mail-brief-event',{session,id:p.id,day:p.day,time:p.time})).ok);
  }finally{release();await scanning;}
  assert.ok((await scanning).ok);
  start();
  const after=(await read()).brief.report;
  assert.ok(after.notes.some(n=>n.text==='조회 도중 편집'));
  assert.equal(after.calendar.events.length,1);
  assert.equal(after.checks.find(c=>c.id===task.id)?.method,'app');
  await tick(9,1);
  assert.equal(state.alerts.length,1);
  assert.equal(after.followups.filter(t=>!t.done&&t.kind==='답장 필요').length,1);
  assert.equal(state.alerts[0].today,1);
  assert.equal(state.alerts[0].agenda,1);
  start();await tick(9,5);
  assert.equal(state.alerts.length,1);
});
test('신청 번호가 같은 후속 메일만 근거 원문으로 열고 직접 처리한 뒤에는 다시 열지 않는다',async t=>{
  const {a,state,app,action,read}=await setup(t);
  const rows=[];
  const add=(sourceId,body)=>{
    const when=time(7,rows.length*5),from='buyer@example.test',to='sender@example.test',thread='cc11',subject='신청번호 ABC123';
    const headers=Object.entries({from,to,subject}).map(([name,value])=>({name,value}));
    rows.push({view:{id:require('node:crypto').randomUUID(),sourceId,thread,subject,from,to,date:new Date(when).toISOString(),snippet:body},
      meta:{id:sourceId,threadId:thread,labelIds:['INBOX'],internalDate:String(when)},
      payload:{mimeType:'text/plain',headers,body:{size:Buffer.byteLength(body),data:Buffer.from(body).toString('base64url')}}});
  };
  state.extraSearch=plan=>({items:plan.folder==='inbox'?rows.map(r=>r.view):[],more:false});
  state.extraFetch=url=>{
    const id=url.pathname.split('/').at(-1);
    if(url.pathname.includes('/threads/'))return Response.json({id,messages:rows.map(r=>r.meta)});
    const r=rows.find(r=>r.meta.id===id);
    return Response.json({...r.meta,payload:r.payload});
  };
  add('aa31','포털에 서류를 업로드해 주세요.');
  await app().mail.connect(a,'gmail');
  assert.ok((await action('mail-brief')).ok);
  add('aa32','정상적으로 접수되었습니다.');
  state.ms+=500;
  assert.ok((await action('mail-brief')).ok);
  const r=(await read()).brief.report;
  const check=r.checks.find(c=>c.proof);
  assert.ok(check);
  assert.equal(r.followups.find(t=>t.id===check.id).done,false);
  const open=()=>action('mail-brief-open',{id:check.proof.id});
  assert.ok((await open()).ok);
  assert.match(state.opened,/aa32/);
  assert.ok((await action('mail-brief-verified',{session:r.localKey,id:check.id,method:'phone'})).ok);
  assert.equal((await open()).ok,false);
});
