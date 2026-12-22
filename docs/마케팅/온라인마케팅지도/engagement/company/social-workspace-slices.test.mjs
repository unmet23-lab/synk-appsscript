import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCompanyApp} from './server.mjs';

const AT='2026-12-22T12:00:00.000Z',PATH='/api/social/workspace';
// 수백 줄을 deepEqual로 견주다 깨지면 글로 푸는 데 메모리를 다 쓴다. 같은지만 보고 이름만 말한다. 이 시험은 회사 판에도 실려 tests/lib을 부르지 않는다.
const same=(actual,expected,label)=>assert.ok(isDeepStrictEqual(actual,expected),label+'이 다르다');
async function fixture(t,count=600){
  const directory=mkdtempSync(join(tmpdir(),'synk-workspace-slices-'));
  const app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,origin:'http://127.0.0.1:4191',schedule:false,clock:()=>AT,synkIdentityConfig:null,teachingConfig:null,synkCustomerIdentityConfig:null,workNotificationsEnabled:false,webPushEnabled:false});
  t.after(async()=>{await app.stop();rmSync(directory,{recursive:true,force:true});});
  const {store}=app,writer=store.createUser({email:'writer@slices.test',name:'합성 작성자',role:'member',teamId:'a'});
  store.put('channels','ig',{id:'ig',displayName:'합성 계정',platform:'instagram',handle:'fixture',externalId:'account',ownerIds:[writer.id],teamId:'a',active:true});
  store.transaction(()=>{for(let i=0;i<count;i++){
    const id='c'+i,at=new Date(Date.parse(AT)-i*60000).toISOString();
    store.put('socialInbox',id,{id,channelId:'ig',source:'api:instagram',sourceAccountId:'account',externalId:'e'+i,nativePostId:'p'+i%7,...(i%3===0&&i?{parentExternalId:'e'+(i-1)}:{}),author:'합성 '+i,text:'합성 댓글 '.repeat(20)+i,status:i%2?'open':'answered',revision:1,remoteCreatedAt:at,createdAt:at,updatedAt:at});
    if(i%5===0)store.put('socialReplyAttempts','t'+i,{id:'t'+i,inboxId:id,channelId:'ig',sourceAccountId:'account',externalId:'e'+i,status:i%2?'sent':'unknown',remoteReplyId:i%2?'r'+i:null,text:'답글',createdAt:at,updatedAt:at});
  }});
  await app.start();const port=app.server.address().port,cookie='synk_company_session='+store.mint('session',writer.id,{csrfToken:'slices'},60);
  const get=(path=PATH,headers={})=>new Promise((resolve,reject)=>{const req=http.get({host:'127.0.0.1',port,path,headers:{cookie,...headers}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,raw:Buffer.concat(chunks)}));});req.on('error',reject);});
  return {app,store,writer,get};
}

test('나눠 만든 SNS 응답은 한 번에 만든 것과 같고 압축해도 같다',async t=>{
  const f=await fixture(t),plain=await f.get(),zipped=await f.get(PATH,{'accept-encoding':'gzip'});
  assert.equal(plain.status,200);assert.equal(plain.headers['content-encoding'],undefined);assert.equal(Number(plain.headers['content-length']),plain.raw.length);
  assert.equal(zipped.headers['content-encoding'],'gzip');assert.match(zipped.headers.vary,/Accept-Encoding/i);assert.match(plain.headers['content-type'],/application\/json/);assert.equal(plain.headers['cache-control'],'no-store');
  same(JSON.parse(gunzipSync(zipped.raw)),JSON.parse(plain.raw),'압축한 응답');
  const data=JSON.parse(plain.raw),clean=value=>JSON.parse(JSON.stringify(value));
  assert.equal(data.inbox.length,600);same(data.inbox,clean(f.app.socialMarketing.inbox(f.writer)),'답글함');
  same(data.replies,clean(f.app.socialReplies.workspace(f.writer)),'답장 목록');same(data.followups,clean(f.app.socialFollowups.list(f.writer)),'후속 업무');
  assert.ok(data.replies.attempts.length>100);assert.ok(Array.isArray(data.onboarding.channels));
});

test('큰 응답을 만드는 동안 들어온 가벼운 요청이 먼저 끝난다',async t=>{
  const f=await fixture(t),steps=f.app.socialReplies.workspaceSteps,order=[];let started;const begun=new Promise(resolve=>{started=resolve;});
  f.app.socialReplies.workspaceSteps=function*(user){started();const until=performance.now()+400;while(performance.now()<until){const slice=performance.now()+4;while(performance.now()<slice);yield;}return yield* steps(user);};
  const big=f.get().then(result=>{order.push('큰 응답');return result;});await begun;
  const health=await f.get('/api/health');order.push('가벼운 응답');assert.equal(health.status,200);assert.equal((await big).status,200);assert.deepEqual(order,['가벼운 응답','큰 응답']);
});

test('만드는 사이 권한을 잃은 사람에게는 보내지 않고, 다음 사람 차례는 그대로 온다',async t=>{
  const f=await fixture(t,50),steps=f.app.socialReplies.workspaceSteps;
  f.app.socialReplies.workspaceSteps=function*(user){f.store.put('users',f.writer.id,{...f.store.get('users',f.writer.id),active:false});f.app.socialReplies.workspaceSteps=steps;return yield* steps(user);};
  assert.equal((await f.get()).status,401);
  f.store.put('users',f.writer.id,{...f.store.get('users',f.writer.id),active:true});
  f.app.socialReplies.workspaceSteps=function*(){f.app.socialReplies.workspaceSteps=steps;yield;throw Object.assign(new Error('합성 오류'),{status:409});};
  assert.equal((await f.get()).status,409);assert.equal((await f.get()).status,200);
});

test('목록을 만드는 사이 전송을 마친 답장을 만료로 되돌려 적지 않는다',async t=>{
  const f=await fixture(t),{store}=f,late='2026-12-22T11:59:00.000Z';
  const row={id:'late',inboxId:'c1',channelId:'ig',sourceAccountId:'account',externalId:'e1',status:'submitting',leaseUntil:late,remoteReplyId:null,text:'답글',createdAt:AT,updatedAt:AT};
  const removal={id:'gone',inboxId:'c2',channelId:'ig',sourceAccountId:'account',externalId:'e2',status:'submitting',leaseUntil:late,createdAt:AT,updatedAt:AT};
  store.put('socialReplyAttempts','late',row);store.put('socialReplyAttempts','noted',{...row,id:'noted',inboxId:'c4',externalId:'e4'});
  for(let i=0;i<64;i++)store.put('socialModerationAttempts','m'+i,{...removal,id:'m'+i,inboxId:'c3',externalId:'e3',status:'deleted',leaseUntil:null});store.put('socialModerationAttempts','gone',removal);store.put('socialModerationAttempts','marked',{...removal,id:'marked',inboxId:'c7',externalId:'e7'});
  let reading='';const view=store.view.bind(store),all=store.all.bind(store);
  t.mock.method(store,'view',kind=>{const rows=view(kind);if(kind==='socialReplyAttempts')reading=kind;return rows;});
  t.mock.method(store,'all',kind=>{const rows=all(kind);if(kind==='socialModerationAttempts')reading=kind;return rows;});
  const steps=f.app.socialReplies.workspaceSteps(f.writer);let step=steps.next();
  while(!step.done){
    if(reading==='socialModerationAttempts'){store.put(reading,'gone',{...removal,status:'deleted',leaseUntil:null});store.put(reading,'marked',{...store.get(reading,'marked'),submittedAt:AT});}
    if(reading==='socialReplyAttempts'){store.put(reading,'late',{...row,status:'sent',remoteReplyId:'r-late',leaseUntil:null});store.put(reading,'noted',{...store.get(reading,'noted'),submittedAt:AT});}
    reading='';step=steps.next();
  }
  assert.equal(store.get('socialModerationAttempts','gone').status,'deleted');
  const saved=store.get('socialReplyAttempts','late');assert.equal(saved.status,'sent');assert.equal(saved.remoteReplyId,'r-late');
  const shown=step.value.attempts.find(attempt=>attempt.id==='late');assert.equal(shown.status,'sent');assert.equal(shown.remoteReplyId,'r-late');
  // 임대는 그대로 끝났지만 그사이 다른 칸이 적힌 기록은 그 칸을 남긴 채 만료로 바뀐다.
  for(const [kind,id] of [['socialReplyAttempts','noted'],['socialModerationAttempts','marked']]){const kept=store.get(kind,id);assert.equal(kept.status,'unknown',kind);assert.equal(kept.submittedAt,AT,kind);}
});

test('그대로 만료된 전송은 지금처럼 확인이 필요한 답장으로 적는다',async t=>{
  const f=await fixture(t,50);f.store.put('socialReplyAttempts','late',{id:'late',inboxId:'c1',channelId:'ig',sourceAccountId:'account',externalId:'e1',status:'submitting',leaseUntil:'2026-12-22T11:59:00.000Z',text:'답글',createdAt:AT,updatedAt:AT});
  const data=JSON.parse((await f.get()).raw);assert.equal(data.replies.attempts.find(attempt=>attempt.id==='late').status,'unknown');assert.equal(f.store.get('socialReplyAttempts','late').status,'unknown');
});

test('만드는 사이 숨긴 계정의 댓글은 보내지 않는다',async t=>{
  const f=await fixture(t,80),steps=f.app.socialReplies.workspaceSteps;
  f.app.socialReplies.workspaceSteps=function*(user){f.app.socialReplies.workspaceSteps=steps;f.store.put('channels','ig',{...f.store.get('channels','ig'),hidden:true});return yield* steps(user);};
  const response=await f.get(),data=JSON.parse(response.raw);assert.equal(response.status,200);
  assert.deepEqual([data.inbox.length,data.replies.items.length,data.replies.attempts.length,data.followups.items.length],[0,0,0,0]);
});

test('만드는 사이 잠깐 열렸다 다시 숨긴 계정의 답장도 보내지 않는다',async t=>{
  const f=await fixture(t,80),steps=f.app.socialReplies.workspaceSteps,hide=hidden=>f.store.put('channels','ig',{...f.store.get('channels','ig'),hidden}),spin=()=>{const until=performance.now()+20;while(performance.now()<until);};
  let builds=0;hide(true);
  f.app.socialReplies.workspaceSteps=function*(user){
    builds++;if(builds>1){hide(true);return yield* steps(user);}
    hide(false);spin();yield;const result=yield* steps(user);hide(true);spin();yield;return result;
  };
  const response=await f.get(),data=JSON.parse(response.raw);assert.equal(response.status,200);
  assert.deepEqual([data.inbox.length,data.replies.items.length,data.replies.attempts.length],[0,0,0]);assert.equal(builds,3);
});

// 압축은 다른 줄에서 돌아, 압축을 맡긴 바로 뒤에 바뀐 것도 보내기 전에 걸러야 한다.
async function duringCompression(t,f,change){
  const concat=Buffer.concat,all=f.store.all.bind(f.store);let built=false,changed=0;
  t.mock.method(Buffer,'concat',(...args)=>{const out=concat.apply(Buffer,args);if(out.length>40000&&out[0]===123)built=true;return out;});
  t.mock.method(f.store,'all',kind=>{if(kind==='channels'&&built&&!changed++)queueMicrotask(change);return all(kind);});
  const response=await f.get(PATH,{'accept-encoding':'gzip'});assert.equal(changed>0,true);return response;
}
test('압축하는 사이 이용이 멈춘 사람에게는 보내지 않는다',async t=>{
  const f=await fixture(t);
  const response=await duringCompression(t,f,()=>f.store.put('users',f.writer.id,{...f.store.get('users',f.writer.id),active:false}));
  assert.equal(response.status,401);assert.ok(response.raw.length<2000);
});
test('압축하는 사이 숨긴 계정은 지금 권한으로 다시 만들어 보낸다',async t=>{
  const f=await fixture(t);
  const response=await duringCompression(t,f,()=>f.store.put('channels','ig',{...f.store.get('channels','ig'),hidden:true}));
  assert.equal(response.status,200);const data=JSON.parse(response.headers['content-encoding']==='gzip'?gunzipSync(response.raw):response.raw);assert.equal(data.inbox.length,0);assert.equal(data.replies.items.length,0);
});

test('권한이 계속 바뀌면 옛 목록을 보내지 않고 다시 열어 달라고 답한다',async t=>{
  const f=await fixture(t,50),steps=f.app.socialReplies.workspaceSteps;let turns=0;
  f.app.socialReplies.workspaceSteps=function*(user){f.store.put('channels','ig',{...f.store.get('channels','ig'),hidden:++turns%2===1});return yield* steps(user);};
  const response=await f.get();assert.equal(response.status,409);assert.equal(turns,3);
});

test('역할마다 보이는 줄과 고칠 수 있는지가 정해진 값과 같다',async t=>{
  const f=await fixture(t,40),{store}=f,read=async user=>{const cookie='synk_company_session='+store.mint('session',user.id,{csrfToken:'slices'},60);return JSON.parse((await f.get(PATH,{cookie})).raw);};
  const viewer=store.createUser({email:'viewer@slices.test',name:'합성 열람자',role:'viewer',teamId:'a'}),other=store.createUser({email:'other@slices.test',name:'합성 다른 팀',role:'member',teamId:'b'});
  // c1은 답장할 수 있는 댓글, c2는 보낸 결과를 모르는 답장이 남은 댓글이다.
  for(const [id,externalId] of [['c1','301'],['c2','302']])store.put('socialInbox',id,{...store.get('socialInbox',id),sourceAccountId:'100',externalId,nativePostId:'200',kind:'comment',importedAt:AT,status:'open'});
  store.put('socialReplyAttempts','unsure',{id:'unsure',inboxId:'c2',channelId:'ig',sourceAccountId:'100',externalId:'302',status:'unknown',remoteReplyId:null,text:'답글',createdAt:AT,updatedAt:AT});
  store.put('channels','ig',{...store.get('channels','ig'),externalId:'100',connectionVersion:1});store.setSecret('channel:ig',{accessToken:'synthetic',authType:'instagram-login',apiVersion:'v26.0',scope:'instagram_business_basic instagram_business_manage_comments'});
  const mine=await read(f.writer),seen=await read(viewer),none=await read(other),can=data=>Object.fromEntries(data.replies.items.map(row=>[row.inboxId,row]));
  assert.deepEqual([can(mine).c1.canReply,can(mine).c1.canReconcile,can(mine).c1.canDelete,can(mine).c2.canReply,can(mine).c2.canReconcile,can(mine).c2.canDelete],[true,false,true,false,true,false]);assert.equal(can(mine).c2.latestAttempt.id,'unsure');
  assert.deepEqual([mine.inbox.length,mine.replies.items.length,mine.followups.items.length],[40,40,40]);assert.ok(mine.inbox.every(row=>row.canEdit===true));assert.ok(mine.followups.items.every(row=>row.canCreate===true));
  assert.deepEqual([seen.inbox.length,seen.replies.items.length],[40,40]);assert.ok(seen.inbox.every(row=>row.canEdit===false));assert.ok(seen.replies.items.every(row=>row.canReply===false&&row.canReconcile===false));assert.equal(seen.followups.items.length,40);assert.ok(seen.followups.items.every(row=>row.canCreate===false));
  assert.deepEqual([none.inbox.length,none.replies.items.length,none.replies.attempts.length,none.followups.items.length],[0,0,0,0]);
  assert.equal(mine.replies.attempts.find(row=>row.id==='t5').status,'sent');assert.equal(mine.replies.attempts.find(row=>row.id==='t10').status,'unknown');
});
