import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createCompanyApp} from './server.mjs';

async function fixture(t,{linked=false}={}){
  const root=await mkdtemp(join(tmpdir(),'synk-inquiry-http-'));
  let readHook=null,message='SYNTHETIC_HTTP_PRIVATE',receivedChannel;
  const reader={configured:()=>true,verify:async()=>({connected:true,verifiedAt:new Date().toISOString()}),async readPage(){
    const nextPage=await readHook?.();return {items:[{responseId:'synthetic-http-response',email:'synthetic@example.test',type:'LAB · 한국어 교육',
      message,receivedChannel,consent:'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
      createdAt:'2026-10-20T01:00:00Z',submittedAt:'2026-10-20T01:00:00Z'}],nextPageToken:typeof nextPage==='string'?nextPage:null};
  },responseState:async()=>'deleted'};
  const expectedAccount='11111111-1111-4111-8111-111111111111',password='synthetic-inquiry-funnel-password';
  const app=createCompanyApp({dataDir:root,port:0,allowTestHost:true,schedule:false,websiteInquiryReader:reader,
    ...(linked?{synkIdentityConfig:{accountApiUrl:'https://identity.example.test/functions/v1/synk-account',publishableKey:'synthetic'},
      synkIdentityVerifier:async()=>({synkUserId:expectedAccount,expiresAt:Date.now()+3600000})}:{})});
  const address=await app.start(),base='http://127.0.0.1:'+address.port,users={},tokens={},csrf={};
  for(const [name,role]of[['admin','admin'],['member','member'],['viewer','viewer']]){
    users[name]=app.store.createUser({name:'합성 '+name,email:name+'@inquiry.example.test',role,...(linked&&role==='admin'?{password}:{})});
    tokens[name]=app.store.mint('session',users[name].id,{csrfToken:'synthetic-csrf'},10);
  }
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(root)),resolve(tmpdir()));await rm(root,{recursive:true,force:true});});
  async function request(path,{body,user='admin',headers={},accountHeader=true}={}){
    const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{
      ...(user?{Cookie:'synk_company_session='+tokens[user]}:{}),
      ...(accountHeader&&linked&&path.startsWith('/api/website-inquiries/funnel')?{'X-SYNK-Expected-Account':expectedAccount}:{}),
      ...(body===undefined?{}:{Origin:app.origin,'X-CSRF-Token':csrf[user]||'synthetic-csrf','Content-Type':'application/json'}),...headers},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:response.status,data:await response.json(),cookies:response.headers.getSetCookie()};
  }
  if(linked){
    const begin=await request('/api/synk-id/challenge',{body:{action:'link',currentPassword:password,confirm:true}});
    assert.equal(begin.status,200);
    const flowCookie=begin.cookies.find(v=>v.startsWith('synk_company_flow=')).split(';')[0];
    const result=await request('/api/synk-id/exchange',{body:{challenge:begin.data.challenge,confirm:true},
      headers:{Cookie:'synk_company_session='+tokens.admin+'; '+flowCookie,Authorization:'Bearer synthetic-funnel-access'}});
    assert.equal(result.status,200);
    tokens.admin=result.cookies.find(v=>v.startsWith('synk_company_session=')).split(';')[0].split('=')[1];
    csrf.admin=result.data.csrfToken;
  }
  return {app,users,request,base,set readHook(value){readHook=value;},set message(value){message=value;},set receivedChannel(value){receivedChannel=value;}};
}
test('existing inbox route exposes registration metadata and email-free totals only to the current admin',async t=>{
  const f=await fixture(t);f.message='[TOPIK 4급 온라인 반 관심 등록]\n이름: 합성\n지금 급수: 3급\n4급이 필요한 때: 내년\n토요일 시간: 오후\n들어온 곳: http-test · 화면 언어 한국어';
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});await f.request('/api/website-inquiries/collect',{body:{}});
  const {data,status}=await f.request('/api/website-inquiries');assert.equal(status,200);assert.equal(data.items[0].registration.productId,'topik4');assert.equal(data.items[0].task,null);
  assert.equal(data.registrations.products[0].uniqueEmails,1);assert.doesNotMatch(JSON.stringify(data.registrations),/synthetic@example|합성/);
  for(const user of ['member','viewer'])assert.equal((await f.request('/api/website-inquiries',{user})).status,403);
  f.app.store.put('users',f.users.admin.id,{...f.users.admin,role:'member'});
  assert.equal((await f.request('/api/website-inquiries')).status,403,'existing session loses access after role revocation');
});
test('sales dates come from the admin, survive collection and sum once by the original receipt date',async t=>{
  const f=await fixture(t,{linked:true}),report='/api/website-inquiries/funnel?start=2026-10-20&end=2026-10-20';
  const unlinked=await fixture(t);
  assert.equal((await unlinked.request(report,{headers:{'X-SYNK-Expected-Account':'22222222-2222-4222-8222-222222222222'}})).status,403);
  for(const user of [null,'member','viewer'])assert.equal((await f.request(report,{user})).status,user?403:401);
  assert.equal((await f.request(report,{headers:{'X-SYNK-Expected-Account':'22222222-2222-4222-8222-222222222222'}})).status,403);
  assert.equal((await f.request(report,{headers:{'X-SYNK-Expected-Account':''}})).status,403);
  assert.equal((await f.request(report,{accountHeader:false})).status,403);
  assert.equal((await f.request(report+'&end=2026-10-21')).status,400);
  assert.equal((await f.request(report+'&demo=1')).status,403);
  assert.equal((await f.request(report)).data.상태,'미연결');
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  await f.request('/api/website-inquiries/collect',{body:{}});
  const load=async()=>(await f.request('/api/website-inquiries')).data.items[0];
  const pending=await load(),purpose='/api/website-inquiries/'+pending.id+'/purpose';
  assert.equal(pending.salesOutcome,null);assert.equal((await f.request(report)).data.용도확인대기,1);
  assert.equal((await f.request(purpose,{body:{revision:pending.revision,decision:'product'}})).status,200);
  const item=await load(),url='/api/website-inquiries/'+item.id+'/sales';
  const row=(await f.request(report)).data.채널별[0];
  assert.deepEqual(row,{채널:'경로 미확인',문의:1,상담:null,계약:null,상담미확인:1,계약미확인:1});
  const body={revision:item.revision,channel:'유튜브',consultation:'2026-10-21',contract:false};
  assert.equal((await f.request(url,{user:'member',body})).status,403);
  assert.equal((await f.request(url,{body,headers:{Origin:'https://external.example.test'}})).status,403);
  assert.equal((await f.request(url,{body:{...body,contract:'2026-10-15'}})).status,400);
  assert.equal((await f.request(url,{body})).status,200);
  assert.equal((await f.request(url,{body})).status,409);
  f.message='SYNTHETIC_EDITED_CONTENT';await f.request('/api/website-inquiries/collect',{body:{}});
  assert.equal((await f.request(report)).data.용도확인대기,1);
  assert.equal((await f.request(purpose,{body:{revision:(await load()).revision,decision:null}})).status,200);
  assert.deepEqual((await f.request(report)).data.채널별,[]);
  assert.equal((await f.request(purpose,{body:{revision:(await load()).revision,decision:'product'}})).status,200);
  const result=await f.request(report);
  assert.equal(result.status,200);assert.equal(result.data.기준,'접수일');
  assert.deepEqual(result.data.채널별,[{채널:'유튜브',문의:1,상담:1,계약:0,상담미확인:0,계약미확인:0}]);
  assert.doesNotMatch(JSON.stringify(result.data),/SYNTHETIC|example\.test|synthetic-http|[a-f0-9]{64}/);
  const latest=(await f.request('/api/website-inquiries')).data.items[0];
  assert.equal((await f.request(url,{body:{...body,revision:latest.revision,consultation:null,channel:null,contract:'2026-10-24'}})).status,200);
  assert.deepEqual((await f.request(report)).data.채널별,[{채널:'경로 미확인',문의:1,상담:null,계약:1,상담미확인:1,계약미확인:0}]);
  let pages=0;
  f.readHook=()=>'page-'+(++pages);
  assert.equal((await f.request('/api/website-inquiries/collect',{body:{}})).status,200);
  assert.equal(pages,10);
  const incomplete=(await f.request(report)).data;
  assert.equal(incomplete.양식상태,'못 읽음');assert.equal(incomplete.집계범위,'일부');
  f.readHook=()=>{throw Error('synthetic-source-error');};
  assert.ok((await f.request('/api/website-inquiries/collect',{body:{}})).status>=400);
  assert.equal((await f.request('/api/website-inquiries/verify',{body:{}})).status,200);
  const partial=(await f.request(report)).data;
  assert.equal(partial.양식상태,'못 읽음');assert.equal(partial.집계범위,'일부');
  const empty=(await f.request('/api/website-inquiries/funnel?start=2026-10-21&end=2026-10-21')).data;
  assert.equal(empty.상태,'못 읽음');assert.equal(empty.집계범위,'확인 불가');assert.deepEqual(empty.채널별,[]);
});
test('editing a form preserves exclusions and confirmed milestones until an authorized administrator reviews the new text',async t=>{
  const f=await fixture(t,{linked:true}),report='/api/website-inquiries/funnel?start=2026-10-20&end=2026-10-20';
  const collect=()=>f.request('/api/website-inquiries/collect',{body:{}});
  const load=async()=>(await f.request('/api/website-inquiries')).data.items[0];
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  f.message='개인정보 삭제 기능이 있나요? 도입 견적을 부탁드립니다.';await collect();
  let item=await load();const base='/api/website-inquiries/'+item.id;
  const purpose=async decision=>f.request(base+'/purpose',{body:{revision:(await load()).revision,decision}});
  assert.equal(item.salesPurpose.eligible,false);assert.equal(item.salesOutcome,null);
  assert.equal((await f.request(report)).data.용도확인대기,1);
  assert.equal((await purpose('product')).status,200);item=await load();
  assert.notEqual(item.classification.category,'privacy');assert.doesNotMatch(item.replyDraft,/개인정보 관련 요청/);
  assert.equal((await f.request(base+'/sales',{body:{revision:item.revision,channel:'유튜브',consultation:'2026-10-22',contract:'2026-10-25'}})).status,200);
  assert.equal((await purpose(null)).status,200);
  assert.equal((await purpose('product')).status,200);
  assert.equal((await load()).salesOutcome.contract,'2026-10-25');
  f.message+=' 참가 인원은 10명입니다.';await collect();
  assert.equal((await load()).salesOutcome,null);assert.deepEqual((await f.request(report)).data.채널별,[]);
  assert.equal((await purpose('product')).status,200);assert.equal((await load()).salesOutcome.contract,'2026-10-25');
  assert.equal((await purpose('privacy')).status,200);
  f.message='답변 부탁드립니다.';await collect();item=await load();
  assert.equal(item.salesPurpose.decision,'privacy');assert.equal(item.salesOutcome,null);assert.equal(item.classification.category,'privacy');
  assert.match(item.classification.reason,/담당자가/);
  assert.equal((await purpose('other')).status,200);f.message='수정한 기타 문의';await collect();
  assert.equal((await load()).salesPurpose.decision,'other');
  assert.equal((await f.request(report)).data.용도확인대기,0);
  assert.deepEqual((await f.request(report)).data.채널별,[]);
});
const hasDirectReceiver=existsSync(new URL('./social-inquiries.mjs',import.meta.url));
const directReceiverTest=hasDirectReceiver?
  'installed direct intake counts a verified event once and erasure removes its sales facts':
  'an absent direct receiver rejects configuration and reports direct intake as disconnected';
test(directReceiverTest,async t=>{
  const f=await fixture(t,{linked:true}),store=f.app.store;
  store.put('channels','sales-channel',{id:'sales-channel',platform:'youtube',active:true,ownerIds:[f.users.admin.id]});
  const origin='https://synk.im',context={origin,client:'synthetic-fixture'};
  assert.equal(Boolean(f.app.socialInquiries),hasDirectReceiver);
  if(!hasDirectReceiver){
    assert.equal((await f.request('/api/social/inquiries/configure',{body:{revision:0,enabled:true,channelId:'sales-channel'}})).status,404);
    const absent=(await f.request('/api/website-inquiries/funnel?start=2026-10-20&end=2026-10-20')).data;
    assert.equal(absent.직접접수기간,'미연결');assert.equal(absent.집계범위,'확인 불가');
    return;
  }
  f.app.socialTracking.configure(f.users.admin,{enabled:true,allowedOrigins:[origin]});
  const post=f.app.socialPublishing.savePost(f.users.admin,{title:'합성',body:'합성',variants:[{channelId:'sales-channel',text:'합성'}]}).post;
  const link=f.app.socialTracking.createLink(f.users.admin,{postId:post.id,channelId:'sales-channel',destination:origin+'/lab/'}).link;
  f.app.socialInquiries.configure(f.users.admin,{revision:0,enabled:true,channelId:'sales-channel'});
  const submission={requestId:'12345678-1234-4234-8234-123456789012',email:'private@example.invalid',message:'개인정보 삭제 기능이 있나요? 기업 도입 견적도 부탁드립니다.',consent:true,website:'',clickId:f.app.socialTracking.click(link.id).clickId};
  const accepted=f.app.socialInquiries.submit(submission,context),id=accepted.receiptId,url='/api/website-inquiries/'+id+'/sales';
  const receipt=store.get('socialInquiryReceipts',id);
  const day=new Date(Date.parse(receipt.createdAt)+9*3600000).toISOString().slice(0,10),report='/api/website-inquiries/funnel?start='+day+'&end='+day;
  assert.equal(f.app.socialInquiries.submit(submission,context).duplicate,true);
  const purpose='/api/website-inquiries/'+id+'/purpose',initial=(await f.request(report)).data;
  assert.deepEqual(initial.채널별,[]);assert.equal(initial.용도확인대기,1);
  assert.equal((await f.request(url,{body:{revision:1,channel:null,consultation:day,contract:day}})).status,404);
  assert.equal((await f.request(purpose,{user:'member',body:{revision:1,decision:'product'}})).status,403);
  assert.equal((await f.request(purpose,{body:{revision:1,decision:'product'}})).status,200);
  assert.equal((await f.request(report)).data.채널별[0].문의,1);
  assert.equal((await f.request(url,{body:{revision:2,channel:null,consultation:day,contract:day}})).status,200);
  assert.deepEqual((await f.request(report)).data.채널별,[{채널:'유튜브',문의:1,상담:1,계약:1,상담미확인:0,계약미확인:0}]);
  assert.equal((await f.request(purpose,{body:{revision:3,decision:null}})).status,200);
  assert.equal(store.get('socialInquiryReceipts',id).salesOutcome.contract,day);
  assert.equal((await f.request(report)).data.용도확인대기,1);
  assert.equal((await f.request(purpose,{body:{revision:4,decision:'privacy'}})).status,200);
  assert.equal((await f.request(report)).data.용도확인대기,0);
  assert.deepEqual((await f.request(report)).data.채널별,[]);
  assert.equal((await f.request(purpose,{body:{revision:5,decision:'product'}})).status,200);
  assert.equal((await f.request(url,{body:{revision:6,channel:null,consultation:day,contract:false}})).status,200);
  const recorded=store.get('socialInquiryReceipts',id);store.put('socialInquiryReceipts',id,{id});
  assert.equal((await f.request(report)).data.직접접수시각누락,true);
  store.put('socialInquiryReceipts',id,recorded);
  assert.ok(store.get('socialInquiryReceipts',id).salesOutcome);
  f.app.socialInquiries.remove({receiptId:id,deleteToken:accepted.deleteToken},context);
  assert.equal(store.get('socialInquiryReceipts',id).salesOutcome,undefined);
  assert.deepEqual((await f.request(report)).data.채널별,[]);
  assert.equal((await f.request(url,{body:{revision:2,channel:null,consultation:day,contract:day}})).status,404);
  store.put('socialInquiryReceipts','missing-date',{id:'missing-date'});
  const invalid=(await f.request(report)).data;
  assert.equal(invalid.직접접수시각누락,false);
});
test('a disconnected direct receiver leaves ordinary inbox and Forms available without exposing or counting legacy receipts',async t=>{
  const f=await fixture(t,{linked:true}),{store,socialMarketing,socialTracking,socialInquiries}=f.app,admin=f.users.admin;
  store.put('channels','sales-channel',{id:'sales-channel',platform:'youtube',active:true,ownerIds:[admin.id]});
  const manual=socialMarketing.saveInbox(admin,{channelId:'sales-channel',text:'일반 문의'}).item;
  const imported={...manual,id:'existing-import',source:'meta-comment',author:'합성 작성자',text:'기존 수집 문의'};
  store.put('socialInbox',imported.id,imported);
  const persisted=socialMarketing.saveInbox(admin,{revision:imported.revision,author:imported.author,text:imported.text,replyDraft:'합성 초안'},imported.id).item;
  assert.equal(persisted.text,imported.text);assert.equal(persisted.author,imported.author);
  assert.throws(()=>socialMarketing.saveInbox(admin,{revision:persisted.revision,text:'원문 변경'},imported.id),error=>error.status===400);

  const id='web-'+'a'.repeat(64),at=new Date().toISOString(),day=new Date(Date.parse(at)+9*3600000).toISOString().slice(0,10);
  store.put('socialInbox',id,{...manual,id,source:'website-inquiry',inquiryOrigin:'https://synk.im',createdAt:at,updatedAt:at});
  store.put('socialInquiryReceipts',id,{id,createdAt:at,salesPurpose:'product',salesOutcome:{channel:'유튜브',consultation:day,contract:false}});
  store.setSecret('social-inquiry:'+id,{name:'합성 문의자',message:'SYNTHETIC_RECEIPT',email:'synthetic@example.test'});
  if(socialInquiries)socialInquiries.configure(admin,{revision:0,enabled:true,channelId:'sales-channel'});
  socialTracking.configure(admin,{enabled:true,allowedOrigins:['https://example.test']});
  const inbox=socialMarketing.inbox(admin),legacy=inbox.find(row=>row.id===id);
  assert.ok(inbox.some(row=>row.id===manual.id));assert.ok(inbox.some(row=>row.id===imported.id));
  if(socialInquiries){assert.match(legacy.text,/SYNTHETIC_RECEIPT/);assert.equal(legacy.salesPurpose,undefined);}
  else{
    assert.equal(legacy,undefined);
    for(const actor of [admin,f.users.member])for(const revision of [0,1]){
      assert.throws(()=>socialMarketing.saveInbox(actor,{revision,status:'resolved'},id),error=>error.status===404);
    }
  }
  assert.equal((await f.request('/api/website-inquiries/'+id+'/purpose',{body:{revision:1,decision:'product'}})).status,404);
  const report='/api/website-inquiries/funnel?start='+day+'&end='+day;
  const disconnected=(await f.request(report)).data;
  assert.equal(disconnected.직접접수기간,'미연결');assert.equal(disconnected.집계범위,'확인 불가');
  assert.equal(disconnected.용도확인대기,0);assert.deepEqual(disconnected.채널별,[]);
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  assert.equal((await f.request('/api/website-inquiries/collect',{body:{}})).status,200);
  assert.ok((await f.request('/api/website-inquiries')).data.items.length);
  const forms=(await f.request(report)).data;
  assert.equal(forms.양식상태,'됨');assert.equal(forms.직접접수기간,'미연결');assert.equal(forms.집계범위,'일부');
});
test('company HTTP routes enforce admin, CSRF and live sessions while collection links a single task',async t=>{
  const f=await fixture(t);
  assert.equal((await f.request('/api/website-inquiries',{user:null})).status,401);
  for(const user of ['member','viewer'])assert.equal((await f.request('/api/website-inquiries',{user})).status,403);
  for(const headers of [{'X-CSRF-Token':'bad'},{Origin:'https://external.example.test'}])
    assert.equal((await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0},headers})).status,403);
  const enabled=await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});assert.equal(enabled.status,200);
  assert.equal((await f.request('/api/website-inquiries/collect',{body:{}})).status,200);
  assert.equal((await f.request('/api/website-inquiries/collect',{body:{}})).status,200);
  const inbox=await f.request('/api/website-inquiries');assert.equal(inbox.status,200);assert.equal(inbox.data.items.length,1);
  const row=inbox.data.items[0];assert.equal(row.task.state,'linked');
  const saved=await f.request('/api/website-inquiries/'+row.id,{body:{revision:row.revision,replyDraft:'검토한 합성 답변',status:'reviewing'}});
  assert.equal(saved.status,200);assert.equal(saved.data.item.status,'reviewing');
  assert.equal((await f.request('/api/website-inquiries/'+row.id,{user:'member'})).status,403);
  // 첫 화면 묶음(/ws-bundle.js · /ws-bundle.css) 안에 문의 화면 파일이 그대로 들어 있다
  const html=await (await fetch(f.base+'/')).text();
  for(const [kind,file] of [['js','website-inquiries.js'],['css','website-inquiries.css']]){
    const link=new RegExp(`(?:src|href)="(/ws-bundle\\.${kind}\\?v=[A-Za-z0-9_-]{43})"`).exec(html);assert.ok(link,'ws-bundle.'+kind);
    const bundled=await (await fetch(f.base+link[1])).text();assert.ok(bundled.includes(`/* /${file} */\n`+readFileSync(new URL('./public/'+file,import.meta.url),'utf8')),file);
  }
  assert.equal((await fetch(f.base+'/website-inquiries.js')).status,200);
});
test('HTTP erase is admin-only, needs its check first, audits the row number and the time, and keeps the response out',async t=>{
  const f=await fixture(t),PRIVATE=/SYNTHETIC_HTTP_PRIVATE|synthetic@example|synthetic-http-response/,tasks=()=>f.app.messenger.db.prepare('SELECT COUNT(*) AS n FROM message_tasks').get().n;
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});await f.request('/api/website-inquiries/collect',{body:{}});
  const row=(await f.request('/api/website-inquiries')).data.items[0],base='/api/website-inquiries/'+row.id;assert.equal(tasks(),1);
  for(const user of ['member','viewer'])assert.equal((await f.request(base+'/erase-check',{body:{revision:row.revision},user})).status,403);
  for(const headers of [{'X-CSRF-Token':'bad'},{Origin:'https://external.example.test'}])assert.equal((await f.request(base+'/erase-check',{body:{revision:row.revision},headers})).status,403);
  assert.equal((await f.request(base+'/erase',{body:{revision:row.revision}})).status,409,'no check, no erasure');
  const check=await f.request(base+'/erase-check',{body:{revision:row.revision}});assert.equal(check.status,200);
  assert.equal(check.data.erasure.google,'deleted');assert.equal(check.data.erasure.task,'linked');assert.doesNotMatch(JSON.stringify(check.data),PRIVATE);
  const confirm={revision:row.revision,token:check.data.erasure.token};
  assert.equal((await f.request(base+'/erase',{body:confirm,user:'member'})).status,403);assert.equal((await f.request(base+'/erase',{body:confirm,headers:{'X-CSRF-Token':'bad'}})).status,403);
  assert.equal(f.app.store.count('websiteInquiries'),1);
  const erased=await f.request(base+'/erase',{body:confirm});assert.equal(erased.status,200);assert.equal(erased.data.erased.task,'removed');assert.equal(tasks(),0);
  const audit=()=>f.app.store.all('audit').filter(entry=>entry.action==='website-inquiry-erased');
  assert.equal(audit().length,1);assert.deepEqual(Object.keys(audit()[0]).sort(),['action','at','id','subject','userId']);assert.equal(audit()[0].subject,row.id);assert.equal(audit()[0].userId,f.users.admin.id);
  assert.equal((await f.request(base+'/erase',{body:confirm})).data.erased.repeated,true);assert.equal(audit().length,1,'a repeat is not a second erasure');
  assert.equal((await f.request('/api/website-inquiries/collect',{body:{}})).status,200);
  assert.equal((await f.request('/api/website-inquiries')).data.items.length,0,'the next collection does not bring it back');assert.equal((await f.request(base)).status,404);
  assert.doesNotMatch(JSON.stringify(f.app.store.db.prepare("SELECT kind,body FROM documents WHERE kind<>'users'").all()),PRIVATE);
});
test('HTTP revocation during Google read rejects the response and stores no customer data',async t=>{
  const f=await fixture(t);await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  f.readHook=()=>f.app.store.put('users',f.users.admin.id,{...f.users.admin,role:'viewer'});
  const result=await f.request('/api/website-inquiries/collect',{body:{}});
  assert.equal(result.status,403);assert.equal(f.app.store.count('websiteInquiries'),0);assert.doesNotMatch(JSON.stringify(result.data),/SYNTHETIC_HTTP_PRIVATE/);
});

test('closing a form moves verified counts once and permanently drops individual marketing data even after reopening or reimport',async t=>{
  const f=await fixture(t,{linked:true}),report='/api/website-inquiries/funnel?start=2026-10-20&end=2026-10-20';
  f.receivedChannel='유튜브';f.message='개인정보 삭제 기능이 있나요? 교육 도입 견적을 부탁드립니다.';
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  const collect=()=>f.request('/api/website-inquiries/collect',{body:{}});
  const load=async()=>(await f.request('/api/website-inquiries')).data.items[0];
  await collect();
  let item=await load();const base='/api/website-inquiries/'+item.id;
  const unresolved=await f.request(base,{body:{revision:item.revision,status:'closed'}});
  assert.equal(unresolved.status,409);
  assert.equal((await load()).revision,item.revision);
  assert.equal((await f.request(report)).data.용도확인대기,1);
  await f.request(base+'/purpose',{body:{revision:item.revision,decision:'product'}});
  item=await load();
  await f.request(base+'/sales',{body:{revision:item.revision,channel:null,consultation:'2026-10-21',contract:false}});
  item=await load();const operationalDraft=item.replyDraft;assert.equal(item.classification.category,'other');
  const expected=[{채널:'유튜브',문의:1,상담:1,계약:0,상담미확인:0,계약미확인:0}];
  const results=await Promise.all([1,2].map(()=>f.request(base,{body:{revision:item.revision,status:'closed'}})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.deepEqual((await f.request(report)).data.채널별,expected);
  item=await load();
  assert.equal(item.salesOutcome,null);assert.equal(item.salesPurpose,null);assert.equal(item.receivedChannel,undefined);
  assert.equal(item.classification.category,'other');assert.equal(item.replyDraft,operationalDraft);
  const stored=f.app.store.get('websiteInquiries',item.id);
  assert.equal(f.app.store.decrypt(stored.payload).receivedChannel,undefined);
  assert.equal(stored.salesOutcome,undefined);assert.equal(stored.salesPurpose,undefined);
  assert.deepEqual(f.app.store.all('websiteInquiryFinalCounts'),expected);
  assert.equal((await f.request(base+'/purpose',{body:{revision:item.revision,decision:'product'}})).status,404);
  assert.equal((await f.request(base,{body:{revision:item.revision,status:'reviewing'}})).status,200);
  f.message='수정한 일반 문의';f.receivedChannel='네이버';await collect();
  item=await load();assert.equal(item.receivedChannel,undefined);assert.equal(item.salesPurpose,null);
  assert.deepEqual((await f.request(report)).data.채널별,expected);
  const check=(await f.request(base+'/erase-check',{body:{revision:item.revision}})).data.erasure;
  assert.equal((await f.request(base+'/erase',{body:{revision:item.revision,token:check.token}})).status,200);
  await collect();assert.deepEqual((await f.request(report)).data.채널별,expected);
});

test('a direct personal erasure request receives a reviewable privacy draft and no automatic marketing decision',async t=>{
  const f=await fixture(t,{linked:true});f.message='제 연락처 좀 지워 주세요.';
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  await f.request('/api/website-inquiries/collect',{body:{}});
  const item=(await f.request('/api/website-inquiries')).data.items[0];
  assert.equal(item.classification.category,'privacy');assert.match(item.replyDraft,/개인정보/);
  assert.equal(item.salesPurpose.pending,true);assert.equal(item.salesOutcome,null);
});


test('pre-ledger closures migrate on startup once, retain reply classification and allow pending historical cases to be resolved',async t=>{
  const f=await fixture(t,{linked:true}),store=f.app.store,report='/api/website-inquiries/funnel?start=2026-10-20&end=2026-10-20';
  f.message='개인정보 삭제 기능이 있나요? 교육 도입 견적을 부탁드립니다.';
  f.receivedChannel='유튜브';
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  await f.request('/api/website-inquiries/collect',{body:{}});
  let item=(await f.request('/api/website-inquiries')).data.items[0];
  const base='/api/website-inquiries/'+item.id;
  await f.request(base+'/purpose',{body:{revision:item.revision,decision:'product'}});
  item=(await f.request(base)).data;
  assert.equal(item.classification.category,'other');
  const draft=item.replyDraft;
  const original=store.get('websiteInquiries',item.id);
  const outcome={channel:'유튜브',consultation:'2026-10-20',contract:false};
  store.put('websiteInquiries',item.id,{...original,status:'closed',salesOutcome:outcome});
  store.put('websiteInquiries','b'.repeat(64),{...original,id:'b'.repeat(64),status:'closed',salesPurpose:null,salesOutcome:outcome});
  const {createWebsiteInquiryService}=await import('./website-inquiry-service.mjs');
  const restart=()=>createWebsiteInquiryService({store,reader:{},tasks:Object.fromEntries(['options','create','find','get','remove'].map(k=>[k,()=>{}]))}).close();
  await restart();await restart();
  const snapshot=async()=>(await f.request(base)).data;
  item=await snapshot();assert.equal(item.classification.category,'other');assert.equal(item.replyDraft,draft);assert.equal(item.salesPurpose,null);
  assert.deepEqual((await f.request(report)).data.채널별,[{채널:'유튜브',문의:1,상담:1,계약:0,상담미확인:0,계약미확인:0}]);
  assert.equal((await f.request(report)).data.용도확인대기,1);
  assert.deepEqual((await f.request(report)).data.과거종결당시용도미확인,[{채널:'유튜브',건수:1}]);
  assert.deepEqual(store.all('websiteInquiryHistoricalUnconfirmed'),[{채널:'유튜브',건수:1}]);
  const pending=(await f.request('/api/website-inquiries/'+'b'.repeat(64))).data;
  assert.equal(pending.salesPurpose.pending,true);assert.equal(pending.receivedChannel,undefined);assert.equal(pending.salesOutcome,null);
  assert.equal((await f.request('/api/website-inquiries/'+'b'.repeat(64)+'/purpose',{body:{revision:pending.revision,decision:'product'}})).status,200);
  const unknown=(await f.request(report)).data.채널별.find(x=>x.채널==='경로 미확인');
  assert.equal(unknown.상담,1);assert.equal(unknown.계약,0);assert.equal((await f.request(report)).data.용도확인대기,0);
  assert.equal(store.get('websiteInquiries','b'.repeat(64)).salesOutcome,undefined);
  f.message='개인정보 삭제 기능이 있나요? 교육 도입 견적을 부탁드립니다. 추가 설명';await f.request('/api/website-inquiries/collect',{body:{}});
  item=await snapshot();assert.equal(item.classification.category,'other');assert.equal(item.replyDraft,draft);assert.equal(item.receivedChannel,undefined);
  assert.equal((await f.request(report)).data.채널별.reduce((sum,row)=>sum+row.문의,0),2);
  f.message='상담 신청을 취소합니다. 이제 연락처를 삭제해 주세요.';
  await f.request('/api/website-inquiries/collect',{body:{}});
  item=await snapshot();assert.equal(item.classification.reviewNeeded,true);assert.doesNotMatch(item.replyDraft,/교육 과정/);
  f.message='제 연락처를 삭제해 주세요.';await f.request('/api/website-inquiries/collect',{body:{}});
  assert.equal((await snapshot()).classification.category,'privacy');
  f.message='한국어 수업 일정이 궁금합니다. 개인정보 열람은 어디서 신청하나요?';
  await f.request('/api/website-inquiries/collect',{body:{}});
  item=await snapshot();assert.equal(item.classification.reviewNeeded,true);assert.doesNotMatch(item.replyDraft,/본인 확인/);
  assert.deepEqual((await f.request(report)).data.과거종결당시용도미확인,[{채널:'유튜브',건수:1}]);
});
test('Korean compound nouns do not become first-person erasure requests',async()=>{
  const {classifyWebsiteInquiry}=await import('./website-inquiry-service.mjs');
  assert.equal(classifyWebsiteInquiry({type:'LAB · 한국어 교육',message:'상담 신청을 취소합니다. 이제 연락처를 삭제해 주세요.'}).reviewNeeded,true);
  for(const message of ['제 연락처를\n삭제해 주세요.','제 이메일 주소를 삭제해 주세요.','제 정보를 삭제해 주세요.','제 연락처를 삭제하고 싶어요.','마케팅 수신 동의를 철회합니다.','개인정보 열람을 요청합니다.','개인정보 수집 동의를 철회합니다.']){
    assert.equal(classifyWebsiteInquiry({type:'LAB · 한국어 교육',message}).category,'privacy');
  }
  for(const message of ['제 이메일 test@example.invalid을 삭제해 주세요.','학생이 “안녕하세요. 제 이메일 주소를 삭제해 주세요.”라고 보내면 관리자에게 전달하는 기능이 있나요?','강사 연락처를 삭제해 주세요.','학생 연락처를 삭제해 달라고 관리자에게 요청하는 기능이 있나요?','제 이메일로 오는 알림을 중단하는 기능이 있나요?','사내 이메일 알림을 중단하는 기능이 있나요?','과제 정보를 삭제하는 기능이 있나요?','국내 연락처 삭제 기능이 있나요?']){
    const hint=classifyWebsiteInquiry({type:'LAB · 한국어 교육',message});
    assert.equal(hint.reviewNeeded,true);assert.equal(hint.category,'other');assert.doesNotMatch(hint.draft,/본인 확인|학습 목표/);
  }
});

test('a reopened legacy inquiry remains editable through fresh verification and its next closure',async t=>{
  const f=await fixture(t,{linked:true}),store=f.app.store;
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  await f.request('/api/website-inquiries/collect',{body:{}});
  const original=(await f.request('/api/website-inquiries')).data.items[0];
  const base='/api/website-inquiries/'+original.id;
  const prior=store.get('websiteInquiries',original.id);
  store.put('websiteInquiries',prior.id,{...prior,status:'closed'});
  const {createWebsiteInquiryService}=await import('./website-inquiry-service.mjs');
  await createWebsiteInquiryService({store,reader:{},tasks:Object.fromEntries(['options','create','find','get','remove'].map(k=>[k,()=>{}]))}).close();
  const get=async()=>(await f.request(base)).data;
  const write=async(suffix,body)=>assert.equal((await f.request(base+suffix,{body:{...body,revision:(await get()).revision}})).status,200);
  await write('',{status:'reviewing'});await write('/purpose',{decision:'product'});
  await write('/sales',{channel:'네이버',consultation:'2026-10-20',contract:false});
  assert.equal((await get()).salesOutcome.consultation,'2026-10-20');
  await write('',{status:'closed'});assert.equal((await get()).salesOutcome,null);
  assert.deepEqual(store.all('websiteInquiryFinalCounts'),[{채널:'네이버',문의:1,상담:1,계약:0,상담미확인:0,계약미확인:0}]);
});

test('explicit inbox rights routing survives closure and recollection, including prior snapshots with the manager-confirmed reason',async t=>{
  const f=await fixture(t,{linked:true});
  await f.request('/api/website-inquiries/configure',{body:{enabled:true,revision:0}});
  await f.request('/api/website-inquiries/collect',{body:{}});
  let item=(await f.request('/api/website-inquiries')).data.items[0];const base='/api/website-inquiries/'+item.id;
  const load=async()=>(await f.request(base)).data;
  assert.equal((await f.request(base+'/purpose',{body:{revision:item.revision,decision:'privacy'}})).status,200);
  item=await load();const manualDraft=item.replyDraft;
  assert.equal((await f.request(base,{body:{revision:item.revision,status:'closed'}})).status,200);
  const stored=()=>f.app.store.get('websiteInquiries',item.id);
  assert.equal(stored().replyPrivacyConfirmed,true);assert.equal(stored().salesPurpose,undefined);
  for(const [message,legacy] of [['한국어 학원 과정 문의',false],['기업 교육을 시작하려고 합니다.',true]]){
    if(legacy){
      const old={...stored()};delete old.replyPrivacyConfirmed;
      f.app.store.put('websiteInquiries',item.id,old);
    }
    f.message=message;await f.request('/api/website-inquiries/collect',{body:{}});
    item=await load();
    assert.equal(item.classification.category,'privacy');assert.equal(item.replyDraft,manualDraft);
    assert.equal(stored().replyPrivacyConfirmed,true);
  }
});
