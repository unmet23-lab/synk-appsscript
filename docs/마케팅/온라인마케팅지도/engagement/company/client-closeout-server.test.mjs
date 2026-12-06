import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {backupWorkspace} from './workspace-backup.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1cAAAAASUVORK5CYII=','base64');
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-closeout-http-'));
  let app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,schedule:false,backgroundJobsEnabled:false}),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const users={},tokens={};
  for(const [name,role,teamId]of [['owner','member','a'],['reviewer','member','a'],['other','member','b'],['viewer','viewer','a'],['manager','manager','a']]){users[name]=app.store.createUser({name,email:name+'@closeout.test',role,teamId});tokens[name]=app.store.mint('session',users[name].id,{csrfToken:'test-csrf'},60);}
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'synk-closeout-http-')));await rm(directory,{recursive:true,force:true});});
  async function request(path,{body,user='owner',customer,headers={},method=body===undefined?'GET':'POST'}={}){
    const response=await fetch(base+path,{method,headers:{...(customer?{Cookie:'synk_pulse_session='+customer.session}:user?{Cookie:'synk_company_session='+tokens[user]}:{}),...(body===undefined?{}:{Origin:app.origin,'X-CSRF-Token':'test-csrf',...(customer?{'X-Pulse-CSRF':customer.csrf}:{}),'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const bytes=Buffer.from(await response.arrayBuffer());return {status:response.status,bytes,text:bytes.toString(),data:response.headers.get('content-type')?.startsWith('application/json')&&bytes.length?JSON.parse(bytes):null};
  }
  let row=app.clientProjects.save(users.owner,{title:'합성 수령·마감 검증',customerName:'합성 고객',reviewerId:users.reviewer.id,internalNotes:'PRIVATE-CLOSEOUT-NOTES',contact:'PRIVATE-CLOSEOUT-CONTACT'}).project;
  row=app.clientProjects.addVersion(users.owner,row.id,{revision:row.revision,kind:'preview',label:'승인 시안',url:'https://example.test/approved.mp4'}).project;
  const invite=app.clientProjects.invite(users.owner,row.id,{revision:row.revision}),customer=app.clientProjects.open(invite.invite);
  app.clientProjects.customerAction(customer.session,customer.csrf,{revision:customer.project.revision,action:'approve',versionId:customer.project.versions.at(-1).id});
  const mediaId=randomUUID(),media={id:mediaId,diskName:mediaId+'.png',fileName:'최종 표지.png',mimeType:'image/png',byteSize:png.length,sha256:createHash('sha256').update(png).digest('hex')};
  await mkdir(join(directory,'studio-media'));await writeFile(join(directory,'studio-media',media.diskName),png);
  row=app.clientProjects.project(users.owner,row.id);
  row=app.clientProjects.addVersion(users.owner,row.id,{revision:row.revision,kind:'final',label:'최종 표지',guide:'표지 이미지 사용 안내입니다.'},media).project;
  const id=row.id,path='/api/client-projects/'+id+'/closeout';
  const current=()=>app.clientProjects.project(users.owner,id);
  async function staff(){const result=await request('/api/client-projects');assert.equal(result.status,200,result.text);const project=result.data.projects.find(project=>project.id===id);assert.ok(project.closeout,'Staff project must include the closeout projection');return project;}
  const mutate=(project,input,options={})=>request(path,{body:{revision:project.revision,deliveryKey:project.closeout.deliveryKey,...input},...options});
  async function confirm(input={},options={}){const response=await request('/pulse/api/project',{customer});if(response.status!==200)return response;const project=response.data.project;return request('/pulse/api/action',{customer,body:{action:'confirm_delivery',revision:project.revision,deliveryKey:project.closeout.deliveryKey,confirmed:true,...input},...options});}
  async function restart(dataDir=directory){await app.stop();app=createCompanyApp({dataDir,port:0,allowTestHost:true,schedule:false,backgroundJobsEnabled:false});address=await app.start();base='http://127.0.0.1:'+address.port;}
  return {directory,users,tokens,customer,id,path,media,request,current,staff,mutate,confirm,restart,get app(){return app;}};
}

test('closeout changes require current staff permission, company origin and CSRF',async t=>{
  const f=await fixture(t),project=await f.staff(),input={action:'set_reminder',remindAfterDays:5};
  assert.equal((await f.mutate(project,input,{user:null})).status,403);
  assert.equal((await f.mutate(project,input,{customer:f.customer})).status,403);
  assert.equal((await f.mutate(project,input,{user:'other'})).status,404);
  for(const user of ['reviewer','viewer'])assert.equal((await f.mutate(project,input,{user})).status,403,user);
  for(const headers of [{Origin:'https://evil.test'},{'X-CSRF-Token':'bad'}])assert.equal((await f.mutate(project,input,{headers})).status,403);
  const saved=await f.mutate(project,input,{user:'manager'});assert.equal(saved.status,200,saved.text);assert.equal(saved.data.project.closeout.remindAfterDays,5);
  f.app.store.put('users',f.users.owner.id,{...f.users.owner,role:'viewer'});
  assert.equal((await f.mutate(saved.data.project,{action:'set_reminder',remindAfterDays:3})).status,403);
});

test('viewing and downloading never confirm receipt; only the authenticated customer can confirm the current bundle',async t=>{
  const f=await fixture(t),before=await f.staff();assert.equal(before.closeout.status,'waiting_receipt');assert.equal(before.closeout.receipt,null);
  const view=await f.request('/pulse/api/project',{customer:f.customer}),download=await f.request('/pulse/api/media/'+f.media.id,{customer:f.customer});assert.equal(view.status,200);assert.equal(download.status,200);assert.deepEqual(download.bytes,png);assert.equal((await f.staff()).closeout.receipt,null);
  assert.equal((await f.mutate(before,{action:'confirm_delivery',confirmed:true})).status,400);
  assert.equal((await f.request('/pulse/api/action',{body:{action:'confirm_delivery',revision:before.revision,deliveryKey:before.closeout.deliveryKey,confirmed:true}})).status,401);
  assert.equal((await f.confirm({confirmed:false})).status,400);
  assert.equal((await f.confirm({}, {headers:{'X-Pulse-CSRF':'bad'}})).status,403);
  assert.equal((await f.confirm({}, {headers:{Origin:'https://evil.test'}})).status,403);
  assert.equal((await f.confirm({deliveryKey:'stale-bundle'})).status,409);
  const result=await f.confirm();assert.equal(result.status,200,result.text);assert.ok(result.data.project.closeout.receipt.confirmedAt);assert.equal(result.data.project.closeout.canConfirm,false);
  // 같은 묶음을 다시 누르면(휴대폰 재입장 · 응답 못 받은 재시도, 12-07) 기록을 더하지 않고 지금 화면을 돌려준다.
  const again=await f.confirm();assert.equal(again.status,200,again.text);assert.equal(again.data.project.closeout.receipt.confirmedAt,result.data.project.closeout.receipt.confirmedAt);assert.equal((await f.staff()).closeout.status,'ready');
});

test('customer receipt notifies the owner and reviewer once and never exposes internal closeout material',async t=>{
  const f=await fixture(t);let project=await f.staff();project=(await f.mutate(project,{action:'set_reminder',remindAfterDays:9})).data.project;
  const result=await f.confirm();assert.equal(result.status,200,result.text);
  for(const user of ['owner','reviewer']){const state=await f.request('/api/pulse-live',{user}),notices=state.data.notifications.filter(value=>value.type==='customer_delivery_receipt');assert.equal(notices.length,1,user);assert.equal(notices[0].projectId,f.id);assert.equal(notices[0].tab,'history');}
  assert.equal((await f.request('/api/pulse-live',{user:'other'})).data.notifications.some(value=>value.type==='customer_delivery_receipt'),false);
  const customer=await f.request('/pulse/api/project',{customer:f.customer});assert.doesNotMatch(customer.text,/PRIVATE-CLOSEOUT|summaryText|requestText|remindAfterDays|pendingRequests|lastClosure|internalNotes|nextContactDate|followUpHistory/);assert.ok(customer.data.project.closeout.receipt.confirmedAt);
  assert.equal((await f.confirm()).status,200);assert.equal((await f.request('/api/pulse-live')).data.notifications.filter(value=>value.type==='customer_delivery_receipt').length,1);
});

test('closure is explicit and retains the customer session, delivered files, invite and original records',async t=>{
  const f=await fixture(t);let project=await f.staff();assert.equal((await f.mutate(project,{action:'close',confirmed:true})).status,409);
  assert.equal((await f.confirm()).status,200);project=await f.staff();assert.equal(project.closeout.canClose,true);
  assert.equal((await f.mutate(project,{action:'close',confirmed:false})).status,400);
  const before=structuredClone(f.current()),result=await f.mutate(project,{action:'close',confirmed:true});assert.equal(result.status,200,result.text);assert.equal(result.data.project.closeout.status,'closed');assert.ok(result.data.project.closeout.closure);assert.equal(result.data.project.stage,'delivered');
  const after=f.current();assert.equal(after.inviteHash,before.inviteHash);assert.equal(after.inviteRevision,before.inviteRevision);assert.deepEqual(after.versions,before.versions);assert.deepEqual(after.messages,before.messages);
  const customer=await f.request('/pulse/api/project',{customer:f.customer});assert.equal(customer.status,200);assert.deepEqual((await f.request('/pulse/api/media/'+f.media.id,{customer:f.customer})).bytes,png);assert.doesNotMatch(customer.text,/PRIVATE-CLOSEOUT|summaryText|requestText|lastClosure/);
  assert.equal((await f.mutate(result.data.project,{action:'close',confirmed:true})).status,409);
});

test('new final files and a new preview cannot inherit receipt or closure from an older delivery',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);let project=await f.staff();project=(await f.mutate(project,{action:'close',confirmed:true})).data.project;
  const oldKey=project.closeout.deliveryKey,oldReceipt=project.closeout.receipt;
  f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:project.revision,kind:'final',label:'추가 자막',guide:'추가 파일 사용 안내',url:'https://example.test/final.srt'});
  let fresh=await f.staff();assert.notEqual(fresh.closeout.deliveryKey,oldKey);assert.equal(fresh.closeout.receipt,null);assert.equal(fresh.closeout.closure,null);assert.ok(fresh.closeout.lastClosure);assert.equal((await f.confirm({deliveryKey:oldKey})).status,409);assert.equal((await f.mutate(project,{action:'close',confirmed:true})).status,409);
  assert.equal((await f.confirm()).status,200);fresh=await f.staff();assert.ok(fresh.closeout.receipt.confirmedAt);assert.ok(oldReceipt.confirmedAt);
  f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:fresh.revision,kind:'preview',label:'새 검토 시안',url:'https://example.test/new.mp4'});
  fresh=await f.staff();assert.equal(fresh.closeout.status,'no_delivery');assert.equal(fresh.closeout.receipt,null);assert.equal(fresh.closeout.closure,null);assert.equal((await f.confirm()).status,409);
});

test('a later customer question reopens the closeout checks and closure waits for resolution',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);let project=await f.staff();project=(await f.mutate(project,{action:'close',confirmed:true})).data.project;
  let result=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'support',revision:project.revision,text:'이 파일은 세로 화면에 사용해도 되나요?'}});assert.equal(result.status,200,result.text);
  project=await f.staff();assert.equal(project.closeout.status,'follow_up');assert.equal(project.closeout.pendingRequests,1);assert.equal(project.closeout.closure,null);assert.ok(project.closeout.lastClosure);assert.equal(project.closeout.canClose,false);assert.equal((await f.mutate(project,{action:'close',confirmed:true})).status,409);
  const question=f.current().messages.findLast(message=>message.action==='support');f.app.clientProjects.resolveMessage(f.users.owner,f.id,question.id,{revision:project.revision});project=await f.staff();assert.equal(project.closeout.pendingRequests,0);assert.equal(project.closeout.canClose,true);assert.equal(project.closeout.closure,null);assert.equal((await f.mutate(project,{action:'close',confirmed:true})).status,200);
});

test('reminder input and stale revisions are checked without manufacturing receipt or customer messages',async t=>{
  const f=await fixture(t);let project=await f.staff();const before=structuredClone(f.current());
  for(const remindAfterDays of [-1,31,1.5,'3',null])assert.equal((await f.mutate(project,{action:'set_reminder',remindAfterDays})).status,400,String(remindAfterDays));
  const saved=await f.mutate(project,{action:'set_reminder',remindAfterDays:0});assert.equal(saved.status,200,saved.text);assert.equal(saved.data.project.closeout.remindAfterDays,0);assert.equal(saved.data.project.closeout.overdue,false);
  assert.equal((await f.mutate(project,{action:'set_reminder',remindAfterDays:3})).status,409);project=await f.staff();assert.equal(project.closeout.receipt,null);assert.deepEqual(f.current().messages,before.messages);assert.deepEqual(f.current().notificationEvents,before.notificationEvents);
  f.app.clientProjects.revoke(f.users.owner,f.id,{revision:project.revision});assert.equal((await f.confirm()).status,401);
});

test('receipt and closure survive server restart and a complete workspace backup while customer files remain accessible',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);let project=await f.staff();project=(await f.mutate(project,{action:'set_reminder',remindAfterDays:7})).data.project;project=(await f.mutate(project,{action:'close',confirmed:true})).data.project;
  const before=structuredClone(project.closeout);await f.restart();assert.deepEqual((await f.staff()).closeout,before);assert.equal((await f.request('/pulse/api/project',{customer:f.customer})).status,200);
  const backupRoot=await mkdtemp(join(tmpdir(),'synk-closeout-backup-'));t.after(async()=>{assert.equal(dirname(resolve(backupRoot)),resolve(tmpdir()));await rm(backupRoot,{recursive:true,force:true});});
  await f.app.stop();const baseline=await backupWorkspace({destination:backupRoot,companyDataDir:f.directory,messengerDataDir:join(f.directory,'messenger')});assert.equal((await readFile(join(baseline,'COMPLETE'),'utf8')).length>0,true);assert.deepEqual(await readFile(join(baseline,'company','studio-media',f.media.diskName)),png);
  await f.restart(join(baseline,'company'));assert.deepEqual((await f.staff()).closeout,before);assert.deepEqual((await f.request('/pulse/api/media/'+f.media.id,{customer:f.customer})).bytes,png);
});

// 12-07 Track 1: 작품 소개 공개 동의는 수령 확인과 따로 고르고, 같은 묶음을 다시 눌러도(휴대폰 재입장 · 옛 판 번호) 수령 기록 · 알림은 한 번뿐이다.
test('portfolio consent stays separate from the receipt and a repeated receipt with a stale revision records nothing twice',async t=>{
  const f=await fixture(t);
  const before=(await f.request('/pulse/api/project',{customer:f.customer})).data.project;
  assert.equal(before.closeout.portfolioConsent,'');
  assert.equal((await f.confirm({portfolioConsent:'maybe'})).status,400);
  const first=await f.confirm();assert.equal(first.status,200,first.text);assert.equal(first.data.project.closeout.portfolioConsent,'','고르지 않아도 수령 확인은 된다');
  // 옛 화면 판 번호로 다시 누른 같은 묶음 요청은 지금 상태를 그대로 돌려준다 — 수령 기록도, 동의도 새로 쓰지 않는다(GA1). 동의는 portfolio_consent로 고른다.
  const again=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'confirm_delivery',revision:before.revision,deliveryKey:before.closeout.deliveryKey,confirmed:true,portfolioConsent:'allow'}});
  assert.equal(again.status,200,again.text);assert.equal(again.data.project.closeout.portfolioConsent,'','옛 중복 요청은 동의를 쓰지 않는다');
  assert.equal(again.data.project.closeout.receipt.confirmedAt,first.data.project.closeout.receipt.confirmedAt);assert.equal(again.data.project.revision,first.data.project.revision);
  const staff=await f.staff();assert.equal(staff.closeout.portfolioConsent,'');
  assert.equal((await f.request('/api/pulse-live')).data.notifications.filter(value=>value.type==='customer_delivery_receipt').length,1,'수령 알림은 한 번');
  // 수령 확인 뒤에 따로 바꾼다. 같은 값이면 아무것도 쓰지 않는다.
  const project=(await f.request('/pulse/api/project',{customer:f.customer})).data.project;
  const changed=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'decline',deliveryKey:project.closeout.deliveryKey,revision:project.revision}});assert.equal(changed.status,200,changed.text);assert.equal(changed.data.project.closeout.portfolioConsent,'decline');
  const same=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'decline',deliveryKey:project.closeout.deliveryKey,revision:changed.data.project.revision}});assert.equal(same.status,200);assert.equal(same.data.project.revision,changed.data.project.revision,'같은 값은 쓰지 않는다');
  assert.equal((await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'yes',deliveryKey:project.closeout.deliveryKey,revision:changed.data.project.revision}})).status,400);
  assert.equal((await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'allow',extra:1,deliveryKey:project.closeout.deliveryKey,revision:changed.data.project.revision}})).status,400);
  assert.ok(changed.data.project.revision>project.revision);
  // GA1(v3): 화면이 본 판 번호를 실은 오래된 「허락」 중복 요청은 그 뒤 저장된 거절을 덮지 못한다(409).
  const stale=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'allow',deliveryKey:project.closeout.deliveryKey,revision:project.revision}});
  assert.equal(stale.status,409,stale.text);assert.equal((await f.staff()).closeout.portfolioConsent,'decline','거절이 그대로');
  const fresh=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'allow',deliveryKey:project.closeout.deliveryKey,revision:changed.data.project.revision}});
  assert.equal(fresh.status,200,fresh.text);assert.equal(fresh.data.project.closeout.portfolioConsent,'allow');
  // GA1(v4): 판 번호가 빠지면 400, 옛 판 번호면 409 — 판 번호 없는 요청이 저장된 고름을 덮지 못한다.
  const missing=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'decline',deliveryKey:project.closeout.deliveryKey}});assert.equal(missing.status,400,missing.text);
  const old=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'decline',deliveryKey:project.closeout.deliveryKey,revision:changed.data.project.revision}});assert.equal(old.status,409,old.text);
  assert.equal((await f.staff()).closeout.portfolioConsent,'allow','허락이 그대로');
});

// GA1 · GA2 · GA3 · CA1 · CA5: 거절로 바꾼 동의가 처음 수령 요청의 재전송으로 되살아나지 않고, 동의는 그 납품 묶음에만 묶이며, 값 · CSRF · 납품 전 상태를 서버가 가려낸다.
test('portfolio consent: a resent first receipt cannot revive a declined consent, consent stays with its delivery bundle, and bad input is rejected',async t=>{
  const f=await fixture(t);
  const before=(await f.request('/pulse/api/project',{customer:f.customer})).data.project;
  const currentProject=async()=>(await f.request('/pulse/api/project',{customer:f.customer})).data.project;
  const consent=async(value,customer=f.customer,deliveryKey)=>{const now=await currentProject(),revision=now.revision;deliveryKey??=now.closeout.deliveryKey;return f.request('/pulse/api/action',{customer,body:value===undefined?{action:'portfolio_consent',deliveryKey,revision}:{action:'portfolio_consent',value,deliveryKey,revision}});};
  // 값이 빠지거나 null · 글자가 아니면 400.
  for(const value of [undefined,null,1,true])assert.equal((await consent(value)).status,400,String(value));
  // 잘못된 CSRF는 403.
  assert.equal((await consent('allow',{...f.customer,csrf:'wrong-csrf'})).status,403);
  const first=await f.confirm({portfolioConsent:'allow'});assert.equal(first.status,200,first.text);assert.equal(first.data.project.closeout.portfolioConsent,'allow');
  const declined=await consent('decline');assert.equal(declined.status,200,declined.text);assert.equal(declined.data.project.closeout.portfolioConsent,'decline');
  // 처음 「허락」 수령 요청이 늦게 다시 와도(응답을 못 받은 재전송) 거절이 그대로다.
  const resent=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'confirm_delivery',revision:before.revision,deliveryKey:before.closeout.deliveryKey,confirmed:true,portfolioConsent:'allow'}});
  assert.equal(resent.status,200,resent.text);assert.equal(resent.data.project.closeout.portfolioConsent,'decline');assert.equal(resent.data.project.revision,declined.data.project.revision);
  assert.equal((await f.staff()).closeout.portfolioConsent,'decline');
  // 기록 사유에 고른 값이 남는다(거절이 동의로 읽히지 않게).
  const history=f.current().history.map(entry=>entry.action||entry.text||entry.summary||JSON.stringify(entry)).join(' | ');
  assert.match(history,/작품 소개 동의를 허락함|고객이 최종본 받음/);assert.match(history,/작품 소개 동의를 거절함/);
  const cleared=await consent('');assert.equal(cleared.status,200);assert.equal(cleared.data.project.closeout.portfolioConsent,'');
  assert.match(f.current().history.map(entry=>JSON.stringify(entry)).join(' | '),/미선택으로 되돌림/);
  assert.equal((await consent('allow')).status,200,'다시 허락');
  // 새 최종 파일이 붙어 묶음이 바뀌면 앞 동의는 새 묶음에 물려 가지 않는다(GA2).
  let row=f.current();row=f.app.clientProjects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'final',label:'추가 최종본',url:'https://example.test/extra.mp4',guide:'추가 안내'}).project;
  const after=(await f.request('/pulse/api/project',{customer:f.customer})).data.project;
  assert.notEqual(after.closeout.deliveryKey,before.closeout.deliveryKey);assert.equal(after.closeout.portfolioConsent,'','새 묶음은 아직 고르지 않음');
  assert.equal((await f.staff()).closeout.portfolioConsent,'');
  // GA1(12-07): 앞 납품 화면의 열쇠로 보낸 동의는 409이고 새 묶음에 저장되지 않는다. 새 묶음도 수령 확인 전에는 409, 열쇠가 빠져도 409.
  assert.equal((await consent('allow',f.customer,before.closeout.deliveryKey)).status,409);
  assert.equal((await consent('decline')).status,409,'새 묶음 수령 확인 전');
  assert.equal((await f.request('/pulse/api/action',{customer:f.customer,body:{action:'portfolio_consent',value:'allow',revision:f.current().revision}})).status,409);
  assert.equal(f.current().portfolioConsent.deliveryKey,before.closeout.deliveryKey,'새 묶음에 저장되지 않음');
  assert.equal((await f.request('/pulse/api/project',{customer:f.customer})).data.project.closeout.portfolioConsent,'');
  // 납품 전(승인되지 않은 새 시안이 마지막)에는 409.
  row=f.current();f.app.clientProjects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'preview',label:'새 시안',url:'https://example.test/next.mp4'});
  assert.equal((await consent('allow')).status,409);
});

// GA6: 수령 확인 기록이 배열이 아닌 깨진 저장값이어도 TypeError(500) 대신 409로 답한다.
test('a malformed receipt history answers 409 instead of throwing',async t=>{
  const f=await fixture(t);
  const stored=f.app.store.get('clientProjects',f.id);f.app.store.put('clientProjects',f.id,{...stored,deliveryReceipts:{broken:true}});
  const result=await f.confirm({portfolioConsent:'allow'});assert.equal(result.status,409,result.text);
});
