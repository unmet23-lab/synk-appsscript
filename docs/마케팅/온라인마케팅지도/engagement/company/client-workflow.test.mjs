import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientWorkflowService} from './client-workflow.mjs';
import {buildNextAction,safeNextActionHref} from './assistant-next-action.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {roomStateOf} from './pulse-room-facts.mjs';

const draft={title:'왕복 검증 프로젝트',customerName:'합성 고객',summary:'시안 수정',internalNotes:'staff-secret'};
const rejects=(run,status)=>assert.throws(run,error=>error.status===status);
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-client-workflow-'));let store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const users={};for(const [name,role,teamId]of [['owner','member','a'],['reviewer','member','a'],['peer','member','a'],['manager','manager','a'],['outsider','member','b'],['admin','admin',null],['viewer','viewer','a']])users[name]=store.createUser({name,email:name+'@workflow.example',role,teamId});
  let now='2026-10-08T03:00:00.000Z',projects,workflow;
  function services(){projects=createClientProjectsService({store,clock:()=>now});workflow=createClientWorkflowService({store,clientProjects:projects,clock:()=>now});}services();
  let row=projects.save(users.owner,{...draft,reviewerId:users.reviewer.id}).project;
  const customer=projects.open(projects.invite(users.owner,row.id,{revision:row.revision}).invite);
  const read=()=>projects.project(users.owner,row.id);
  const version=label=>{now=new Date(Date.parse(now)+1000).toISOString();return projects.addVersion(users.owner,row.id,{revision:read().revision,label,kind:'preview',url:'https://files.example/'+label}).project.versions.at(-1);};
  const action=(action,extra={})=>projects.customerAction(customer.session,customer.csrf,{revision:read().revision,action,...extra});
  const update=(user,messageId,action,extra={})=>workflow.update(users[user],{projectId:row.id,messageId,action,revision:read().revision,...extra});
  return {users,customer,read,version,action,update,get store(){return store},get projects(){return projects},get workflow(){return workflow},restart(){store.close();store=new Store(directory);services();}};
}

test('customer request projects exactly once with scene link, survives restart, and follows reassignment',async t=>{
  const f=await fixture(t),v=f.version('v1');f.action('feedback',{versionId:v.id,text:'12초 자막 수정',seconds:12});
  const item=f.workflow.workspace(f.users.owner).items.find(item=>item.kind==='feedback');
  assert.equal(item.seconds,12);assert.equal(new URL(item.href,'https://company.example').searchParams.get('message'),item.messageId);
  assert.equal(f.workflow.workspace(f.users.owner).items.filter(row=>row.id===item.id&&row.kind==='feedback').length,1);
  f.restart();assert.equal(f.workflow.workspace(f.users.owner).items.find(x=>x.kind==='feedback').id,item.id);
  const current=f.read();f.projects.save(f.users.manager,{...draft,revision:current.revision,ownerId:f.users.peer.id,reviewerId:f.users.reviewer.id},current.id);
  assert.equal(f.workflow.workspace(f.users.owner).items.length,0);assert.equal(f.workflow.workspace(f.users.peer).items.find(x=>x.kind==='feedback').id,item.id);
  rejects(()=>f.workflow.update(f.users.owner,{projectId:current.id,messageId:item.messageId,action:'start',revision:current.revision+1}),404);
});

test('feedback passes revision, internal reviewer, correction and customer approval gates before delivery',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'수정 요청',seconds:12});
  const messageId=f.read().messages.at(-1).id;
  f.update('owner',messageId,'start');rejects(()=>f.update('owner',messageId,'submit_review',{versionId:v1.id}),409);
  const v2=f.version('v2');f.update('owner',messageId,'submit_review',{versionId:v2.id,note:'자막 수정'});
  assert.equal(f.workflow.workspace(f.users.reviewer).items[0].group,'review');
  rejects(()=>f.update('owner',messageId,'accept'),409);rejects(()=>f.update('reviewer',messageId,'request_changes'),400);
  f.update('reviewer',messageId,'request_changes',{note:'여백을 더 주세요.'});
  assert.equal(f.workflow.workspace(f.users.owner).items.find(x=>x.messageId===messageId).group,'reply');
  rejects(()=>f.update('owner',messageId,'submit_review',{versionId:v2.id}),409);
  const v3=f.version('v3');f.update('owner',messageId,'submit_review',{versionId:v3.id});f.update('reviewer',messageId,'accept');
  assert.equal(f.read().versions.at(-1).approvedAt,null,'internal acceptance must never become customer approval');
  assert.equal(f.workflow.workspace(f.users.owner).items.find(x=>x.messageId===messageId).status,'waiting_customer');
  rejects(()=>f.action('approve',{versionId:v2.id}),409);f.action('approve',{versionId:v3.id});
  assert.equal(f.read().messages.find(x=>x.id===messageId).resolved,true);assert.match(f.read().nextStep,/최종본과 사용 안내/);
  const after=f.workflow.workspace(f.users.owner).items;assert.equal(after.some(x=>x.group==='waiting'),false);assert.equal(after[0].kind,'delivery');
  f.projects.addVersion(f.users.owner,f.read().id,{revision:f.read().revision,label:'final',kind:'final',url:'https://files.example/final',guide:'최종 사용 안내'});
  assert.equal(f.workflow.workspace(f.users.owner).items.length,0);
});

test('stale replay, private/customer boundaries, disabled role and cross-team reviewer are enforced',async t=>{
  const f=await fixture(t);f.action('support',{text:'후속 문의'});const messageId=f.read().messages.at(-1).id,revision=f.read().revision;
  const input={projectId:f.read().id,messageId,revision,action:'start'};f.workflow.update(f.users.owner,input);rejects(()=>f.workflow.update(f.users.owner,input),409);
  for(const user of ['peer','outsider','viewer','manager'])assert.equal(f.workflow.workspace(f.users[user]).items.length,0);
  rejects(()=>f.workflow.update(f.users.manager,{...input,revision:revision+1}),403);
  rejects(()=>f.workflow.workspace({id:f.customer.session}),401);
  f.update('owner',messageId,'complete',{note:'PRIVATE-WORKFLOW-NOTE'});
  assert.doesNotMatch(JSON.stringify(f.projects.read(f.customer.session)),/workflow|reviewerId|PRIVATE-WORKFLOW-NOTE|staff-secret/);
  f.update('owner',messageId,'reopen');assert.equal(f.workflow.workspace(f.users.owner).items[0].status,'open');
  const current=f.read();rejects(()=>f.projects.save(f.users.owner,{...draft,revision:current.revision,reviewerId:f.users.outsider.id},current.id),403);
  f.store.put('users',f.users.owner.id,{...f.users.owner,active:false});rejects(()=>f.workflow.workspace(f.users.owner),401);
});

test('new preview invalidates previous approval and new reviewer alone receives pending review',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'새 결과 확인'});const messageId=f.read().messages.at(-1).id,v2=f.version('v2');
  f.update('owner',messageId,'submit_review',{versionId:v2.id});const current=f.read();
  f.projects.save(f.users.manager,{...draft,revision:current.revision,reviewerId:f.users.peer.id},current.id);
  assert.equal(f.workflow.workspace(f.users.reviewer).items.length,0);assert.equal(f.workflow.workspace(f.users.peer).items[0].group,'review');
  rejects(()=>f.update('reviewer',messageId,'accept'),404);
  f.update('peer',messageId,'accept');f.action('approve',{versionId:v2.id});assert.equal(f.workflow.workspace(f.users.owner).items[0].kind,'delivery');
  f.version('v3');assert.equal(f.workflow.workspace(f.users.owner).items.some(x=>x.kind==='delivery'),false);assert.equal(f.workflow.workspace(f.users.owner).items[0].kind,'customer_review');
});

test('reviewer grant cannot mutate source ownership, invitations or media; source resolve/final cannot bypass outstanding feedback',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'내부 검토가 필요한 수정'});const messageId=f.read().messages.at(-1).id;
  let row=f.read();
  rejects(()=>f.projects.save(f.users.reviewer,{...draft,revision:row.revision,ownerId:f.users.reviewer.id,reviewerId:null},row.id),403);
  rejects(()=>f.projects.invite(f.users.reviewer,row.id,{revision:row.revision}),403);
  rejects(()=>f.projects.addVersion(f.users.reviewer,row.id,{revision:row.revision,kind:'preview',label:'unauthorized',url:'https://files.example/unauthorized'}),403);
  rejects(()=>f.projects.resolveMessage(f.users.owner,row.id,messageId,{revision:row.revision}),409);
  const v2=f.version('v2');f.update('owner',messageId,'submit_review',{versionId:v2.id});f.action('approve',{versionId:v2.id});row=f.read();
  assert.ok(row.versions.at(-1).approvedAt,'customer decision is recorded separately even before internal acceptance');
  assert.equal(f.workflow.workspace(f.users.owner).items.some(item=>item.kind==='delivery'),false);
  rejects(()=>f.projects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'final',label:'final',url:'https://files.example/final',guide:'사용 안내'}),409);
  rejects(()=>f.projects.save(f.users.owner,{...draft,revision:row.revision,stage:'delivered'},row.id),409);
  f.update('reviewer',messageId,'accept');assert.equal(f.workflow.workspace(f.users.owner).items[0].kind,'delivery');
  row=f.read();f.projects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'final',label:'final',url:'https://files.example/final',guide:'사용 안내'});
});

test('ordinary message capacity cannot remove outstanding feedback or bypass the assigned review',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'보존해야 할 수정 요청'});
  const messageId=f.read().messages.at(-1).id,v2=f.version('v2');
  f.update('owner',messageId,'submit_review',{versionId:v2.id});f.action('approve',{versionId:v2.id});
  for(let i=0;i<299;i++)f.projects.message(f.users.owner,f.read().id,{revision:f.read().revision,text:'내부 검토 참고 '+i,visibility:'internal'});
  let row=f.read();const originalRequest=row.messages.find(message=>message.id===messageId);
  assert.equal(row.messages.length,301);assert.equal(originalRequest.resolved,false);assert.equal(originalRequest.workflow.status,'review');
  rejects(()=>f.projects.message(f.users.owner,row.id,{revision:row.revision,text:'history must not rotate'}),409);
  rejects(()=>f.projects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'final',label:'final',url:'https://files.example/final',guide:'사용 안내'}),409);
  assert.equal(f.workflow.workspace(f.users.reviewer).items.filter(item=>item.messageId===messageId).length,1);
  f.update('reviewer',messageId,'accept');row=f.read();
  assert.equal(row.messages.find(message=>message.id===messageId).resolved,true);
  row=f.projects.addVersion(f.users.owner,row.id,{revision:row.revision,kind:'final',label:'final',url:'https://files.example/final',guide:'사용 안내'}).project;
  assert.equal(row.stage,'delivered');assert.equal(row.messages.length,301);assert.ok(row.messages.some(message=>message.id===messageId));
});

// 사무실 수정 검토 칸: 항목마다 version · versions · comments · ownerName
test('workflow item version: the version the request points to, else the latest one, with the uploaded file name and the staff media route',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'12초 자막 수정',seconds:12});
  const v2=f.version('v2');f.action('support',{text:'납품 일정이 궁금해요'});
  let items=f.workflow.workspace(f.users.owner).items;
  const feedback=items.find(item=>item.kind==='feedback'),support=items.find(item=>item.kind==='support');
  assert.deepEqual(feedback.version,{id:v1.id,label:'v1',kind:'preview',name:'',createdAt:v1.createdAt,url:'https://files.example/v1',media:null});
  assert.equal(support.versionId,null);assert.equal(support.version.id,v2.id,'versionId가 없으면 가장 최근 버전');
  const mediaId='0f0e0d0c-0b0a-4908-8706-050403020100';
  f.projects.addVersion(f.users.owner,f.read().id,{revision:f.read().revision,label:'v3',kind:'preview',url:''},{id:mediaId,diskName:mediaId+'.mp4',fileName:'빵집 숏폼 3차.mp4',mimeType:'video/mp4',byteSize:2048});
  const v3=f.read().versions.at(-1);items=f.workflow.workspace(f.users.owner).items;
  assert.deepEqual(items.find(item=>item.kind==='customer_review').version,{id:v3.id,label:'v3',kind:'preview',name:'빵집 숏폼 3차.mp4',createdAt:v3.createdAt,url:'',media:{url:'/api/client-media/'+mediaId,mimeType:'video/mp4'}});
  assert.equal(items.find(item=>item.kind==='feedback').version.id,v1.id,'새 버전이 올라와도 요청이 가리킨 버전은 그대로');
  assert.doesNotMatch(JSON.stringify(items),/diskName|byteSize|\/pulse\/api\/media/,'디스크 이름과 고객용 주소는 싣지 않는다');
});

test('workflow item versions: every version oldest first with its name, and only the item version marked now',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'3초 로고 크게',seconds:3});const v2=f.version('v2');
  const items=f.workflow.workspace(f.users.owner).items,feedback=items.find(item=>item.kind==='feedback');
  const expected=now=>[{id:v1.id,label:'v1',name:'',at:v1.createdAt,now:now===v1.id},{id:v2.id,label:'v2',name:'',at:v2.createdAt,now:now===v2.id}];
  assert.deepEqual(feedback.versions,expected(v1.id));
  assert.deepEqual(items.find(item=>item.kind==='customer_review').versions,expected(v2.id));
  f.update('owner',feedback.messageId,'submit_review',{versionId:v2.id});
  assert.deepEqual(f.workflow.workspace(f.users.reviewer).items.find(item=>item.messageId===feedback.messageId).versions,expected(v2.id),'고친 시안을 검토에 올리면 그 시안이 지금 버전');
});

test('workflow item comments: customer comments on the same version by time mark with untimed last, own comment kept after a fix, approvals and other versions left out',async t=>{
  const f=await fixture(t),v1=f.version('v1');
  f.action('feedback',{versionId:v1.id,text:'12초 자막 수정',seconds:12});
  f.action('feedback',{versionId:v1.id,text:'3.5초 로고 크게',seconds:3.5});
  f.action('support',{versionId:v1.id,text:'전체 분위기는 좋아요'});
  f.action('approve',{versionId:v1.id});
  const [late,early,general,approval]=f.read().messages.slice(-4);assert.equal(approval.action,'approve','시험 전제: 승인 표시도 고객 글로 남는다');
  const comment=(message,t)=>({messageId:message.id,t,text:message.text,by:'합성 고객',at:message.at});
  const onV1=[comment(early,3.5),comment(late,12),comment(general,null)];
  let items=f.workflow.workspace(f.users.owner).items;
  for(const message of [late,early,general])assert.deepEqual(items.find(item=>item.messageId===message.id).comments,onV1);
  assert.equal(items.find(item=>item.messageId===early.id).comments,items.find(item=>item.messageId===general.id).comments,'같은 버전을 가리키는 항목은 버전마다 한 번 만든 의견 목록을 함께 쓴다');
  const v2=f.version('v2');f.update('owner',late.id,'submit_review',{versionId:v2.id});
  f.action('feedback',{versionId:v2.id,text:'8초 컷을 짧게',seconds:8});const fresh=f.read().messages.at(-1);
  assert.deepEqual(f.workflow.workspace(f.users.reviewer).items.find(item=>item.messageId===late.id).comments,[comment(fresh,8),comment(late,12)],'고친 시안의 의견과 이 요청의 원래 의견');
  items=f.workflow.workspace(f.users.owner).items;
  assert.deepEqual(items.find(item=>item.messageId===fresh.id).comments,[comment(fresh,8)],'다른 버전의 의견은 빠진다');
  assert.deepEqual(items.find(item=>item.messageId===early.id).comments,onV1,'원래 버전의 의견 목록은 그대로');
});

test('workflow item ownerName: the project owner name on every item, for the owner, the reviewer and after reassignment',async t=>{
  const f=await fixture(t),v1=f.version('v1');f.action('feedback',{versionId:v1.id,text:'1초 글자 수정',seconds:1});
  const messageId=f.read().messages.at(-1).id,owned=f.workflow.workspace(f.users.owner).items;
  assert.ok(owned.length>=2);assert.ok(owned.every(item=>item.ownerName==='owner'));
  const v2=f.version('v2');f.update('owner',messageId,'submit_review',{versionId:v2.id});
  const reviewed=f.workflow.workspace(f.users.reviewer).items;
  assert.equal(reviewed.length,1);assert.equal(reviewed[0].ownerName,'owner','검토자에게도 담당자 이름');
  const current=f.read();f.projects.save(f.users.manager,{...draft,revision:current.revision,ownerId:f.users.peer.id,reviewerId:f.users.reviewer.id},current.id);
  const moved=f.workflow.workspace(f.users.peer).items;assert.ok(moved.length>=1);assert.ok(moved.every(item=>item.ownerName==='peer'));
});

// 195판 연동 점검: 새 의뢰가 들어와도 고객 관리의 「지금 할 일」이 비어 있던 것을 막는다. 의뢰서가 들어온 뒤 시안을 올리기 전까지
// 의뢰마다 담당자 일감 하나가 고객 방과 같은 단계로 서고, 주소는 다른 일감처럼 고객 관리, 앱에서 할 일은 appHref로 따로 준다.
const SENT='2026-10-08T02:00:00.000Z',SEEN='2026-10-08T02:30:00.000Z';
const script=(extra={})=>({round:1,kind:'script',oneLine:'한 문장',note:'',sentAt:SEEN,by:'담당',scenes:[],...extra}),images=extra=>script({kind:'images',...extra});
function putRequest(f,request,extra={}){const row=f.store.get('clientProjects',f.read().id),{answers,...rest}=request;f.store.put('clientProjects',row.id,{...row,...extra,studio:{...emptyPulseStudio(),...row.studio,request:{schemaVersion:1,number:'P-1008-ABCD',status:'confirmed',submittedAt:SENT,confirmedAt:SEEN,answers:{name:'합성 제품',kind:'food',package:'s15',...answers},files:[],asks:[],notes:[],rounds:[],...rest}}});return f.store.get('clientProjects',row.id);}
const requestItems=f=>f.workflow.workspace(f.users.owner).items.filter(item=>item.kind==='client_request');

test('a PULSE request is one owner task whose step, wording and app tab follow the customer room',async t=>{
  const f=await fixture(t),paid={status:'confirmed',confirmedAt:SEEN,dueDate:'2026-10-20'},direction=(status,round=1)=>({round,status,at:SEEN,answeredAt:SEEN,options:[]}),chosen=direction('chosen');
  const steps=[
    ['write',{status:'writing',submittedAt:'',confirmedAt:''},'waiting','waiting_customer','고객이 의뢰서를 쓰고 있어요','고객 차례','desk'],
    ['check',{status:'submitted',confirmedAt:''},'reply','check','새 의뢰가 왔어요','새 의뢰','desk'],
    ['ask',{status:'submitted',confirmedAt:'',asks:[{id:'a1',label:'로고',status:'open',at:SEEN}]},'waiting','waiting_customer','고객 답을 기다려요','고객 차례','desk'],
    ['check',{status:'submitted',confirmedAt:'',asks:[{id:'a1',label:'로고',status:'answered',at:SEEN,answeredAt:SEEN}]},'reply','check','고객 답이 왔어요','답 확인 전','desk'],
    ['prepare',{},'next','prepare','방향 두 안을 보낼 차례예요','방향 제안 전','desk'],
    ['direction',{directionProposal:direction('open')},'waiting','waiting_customer','고객이 방향을 고르고 있어요','고객 차례','desk'],
    ['redirect',{directionProposal:direction('declined')},'next','redirect','두 번째 방향을 보낼 차례예요','방향 다시 제안 전','desk'],
    ['redirect',{directionProposal:direction('declined',2)},'next','redirect','고객에게 연락해 방향을 정해 주세요','직접 연락 필요','desk'],
    ['model',{directionProposal:chosen,modelProposal:{status:'open',at:SEEN}},'waiting','waiting_customer','고객이 모델을 고르고 있어요','고객 차례','desk'],
    ['prepare',{directionProposal:chosen},'next','prepare','글 콘티를 보낼 차례예요','글 콘티 준비 중','desk'],
    ['script',{directionProposal:chosen,rounds:[script()]},'waiting','waiting_customer','고객이 글 콘티를 보고 있어요','고객 차례','desk'],
    ['revise',{directionProposal:chosen,rounds:[script({feedbackAt:SEEN,changes:1})]},'next','revise','고객 의견을 반영할 차례예요','의견 반영 중','desk'],
    ['pay',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})]},'next','pay','결제 안내를 보낼 차례예요','결제 안내 전','desk'],
    ['pay',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:{status:'requested',requestedAt:SEEN}},'next','pay','결제 안내를 다시 보낼 차례예요','결제 안내 다시 보내기 전','desk'],
    ['pay',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:{status:'requested',requestedAt:SEEN,guide:'합성 은행 000'}},'waiting','waiting_customer','고객이 결제 안내를 보고 있어요','고객 차례','desk'],
    ['pay',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:{status:'cancelled',cancelledAt:SEEN}},'waiting','waiting_customer','결제가 취소됐어요','고객 차례','desk'],
    ['prepare-images',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:paid},'next','prepare-images','장면 이미지를 보낼 차례예요','장면 이미지 준비 중','desk'],
    ['images',{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN}),images({round:2})],payment:paid},'waiting','waiting_customer','고객이 장면 이미지를 보고 있어요','고객 차례','desk'],
    ['make',{directionProposal:chosen,scriptApprovedAt:SEEN,approvedAt:SEEN,rounds:[script({approvedAt:SEEN}),images({round:2,approvedAt:SEEN})],payment:paid},'next','make','시안 영상을 올릴 차례예요','제작 중','review'],
    // 제작을 승인한 뒤 고쳐 보낸 판(12-19): 손님이 다시 확인할 때까지 일감도 「시안 영상을 올릴 차례」가 아니다.
    ['images',{directionProposal:chosen,scriptApprovedAt:SEEN,approvedAt:SEEN,approvedRound:2,rounds:[script({approvedAt:SEEN}),images({round:2,approvedAt:SEEN}),images({round:3})],payment:paid},'waiting','waiting_customer','고객이 장면 이미지를 보고 있어요','고객 차례','desk'],
    ['revise',{directionProposal:chosen,scriptApprovedAt:SEEN,approvedAt:SEEN,approvedRound:2,rounds:[script({approvedAt:SEEN}),images({round:2,approvedAt:SEEN}),images({round:3,feedbackAt:SEEN,changes:1})],payment:paid},'next','revise','고객 의견을 반영할 차례예요','의견 반영 중','desk'],
    ['prepare-images',{directionProposal:chosen,scriptApprovedAt:SEEN,approvedAt:SEEN,approvedRound:2,rounds:[script({approvedAt:SEEN}),images({round:2,approvedAt:SEEN}),script({round:3,approvedAt:SEEN})],payment:paid},'next','prepare-images','장면 이미지를 보낼 차례예요','장면 이미지 준비 중','desk'],
    ['pay',{answers:{package:'photo'},approvedAt:SEEN,approvedRound:1,rounds:[images({approvedAt:SEEN}),images({round:2,approvedAt:SEEN})],payment:{status:'cancelled',cancelledAt:SEEN}},'waiting','waiting_customer','결제가 취소됐어요','고객 차례','desk'],
    ['make',{directionProposal:chosen,scriptApprovedAt:SEEN,approvedAt:SEEN,approvedRound:3,rounds:[script({approvedAt:SEEN}),images({round:2,approvedAt:SEEN}),images({round:3,approvedAt:SEEN})],payment:paid},'next','make','시안 영상을 올릴 차례예요','제작 중','review'],
    ['prepare',{answers:{package:'photo'}},'next','prepare','첫 장을 보낼 차례예요','첫 장 준비 중','desk'],
    ['images',{answers:{package:'photo'},rounds:[images()]},'waiting','waiting_customer','고객이 첫 장을 보고 있어요','고객 차례','desk'],
    ['make',{answers:{package:'photo'},approvedAt:SEEN,rounds:[images({approvedAt:SEEN})],payment:paid},'next','make','나머지 사진을 올릴 차례예요','제작 중','review'],
  ];
  for(const [state,request,group,status,title,statusLabel,tab]of steps){
    const row=putRequest(f,request),list=requestItems(f),label=state+' '+title;assert.equal(roomStateOf(row),state,label);
    assert.equal(list.length,1,label);const item=list[0],app=new URL(item.appHref,'https://company.example');
    assert.deepEqual([item.group,item.status,item.title,item.statusLabel],[group,status,title+' · '+row.title,statusLabel]);
    assert.equal(item.id,'client:'+row.id+':request');assert.ok(item.guide&&!/undefined|NaN/.test(item.guide),label);
    // 홈, 비서 추천, 주간 요약, 운영 점검은 고객 관리 주소만 받는다. 앱 주소를 href에 넣으면 단추가 눌리지 않고 비서 추천에서 고객 일 전체가 빠진다.
    assert.equal(safeNextActionHref(item.href),item.href,label);assert.equal(new URL(item.href,'https://company.example').searchParams.get('project'),row.id);
    assert.equal(app.pathname,'/pulse-app/');assert.deepEqual([...app.searchParams],[['mode','staff'],['project',row.id],['tab',tab]],label);
    assert.ok(typeof item.updatedAt==='string'&&Number.isFinite(Date.parse(item.createdAt)),label);
  }
  // 기한은 일정 칸과 프로젝트 요약이 보이는 합의한 전달일 하나다: 프로젝트에 적은 날이 먼저고, 없으면 결제를 확인하며 정한 받으실 날이다.
  putRequest(f,{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:paid},{dueDate:'2026-10-30'});assert.equal(requestItems(f)[0].dueDate,'2026-10-30');
  const agreed=()=>f.projects.workspace(f.users.owner).projects.find(row=>row.id===f.read().id).schedule.agreedDueDate;assert.equal(agreed(),'2026-10-30');
  putRequest(f,{directionProposal:chosen,scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:paid},{dueDate:''});assert.equal(requestItems(f)[0].dueDate,'2026-10-20');assert.equal(agreed(),'2026-10-20');
  putRequest(f,{},{dueDate:''});assert.equal(requestItems(f)[0].dueDate,'','정한 날이 없으면 기한도 없다');
});

test('the answer shown on the task is the one that arrived last, not the last one asked',async t=>{
  const f=await fixture(t),early='2026-10-08T01:00:00.000Z',late='2026-10-08T05:00:00.000Z',ask=(id,answeredAt,answer)=>({id,label:id,status:'answered',at:SENT,answeredAt,answer});
  for(const asks of [[ask('a1',late,'나중에 온 답'),ask('a2',early,'먼저 온 답')],[ask('a1',early,'먼저 온 답'),ask('a2',late,'나중에 온 답')]]){
    putRequest(f,{status:'submitted',confirmedAt:'',asks});const item=requestItems(f)[0];
    assert.deepEqual([item.statusLabel,item.text,item.createdAt],['답 확인 전','나중에 온 답',late]);
  }
});

// 사무실(홈)은 일감의 text를 고객 이름 아래 고객이 한 말로 보인다. 담당자에게 하는 설명이 그 칸에 들어가면 고객이 한 말처럼 읽힌다.
test('a request or add-on task puts only the customer own words in text and keeps staff guidance apart',async t=>{
  const f=await fixture(t),declined=(round,answer)=>({round,status:'declined',at:SEEN,answeredAt:SEEN,options:[],answer}),read=request=>{putRequest(f,request);const item=requestItems(f)[0];assert.ok(item.guide&&item.guide!==item.text);return item.text;};
  assert.equal(read({status:'submitted',confirmedAt:'',answers:{oneThing:'  한 캔에 맛이 다섯 번 바뀐다 '}}),'한 캔에 맛이 다섯 번 바뀐다');
  assert.equal(read({status:'submitted',confirmedAt:'',answers:{}}),'','적은 말이 없으면 비운다');
  assert.equal(read({status:'submitted',confirmedAt:'',answers:{oneThing:'처음 말'},asks:[{id:'a1',label:'로고',status:'answered',at:SEEN,answeredAt:SEEN,answer:'로고는 흰색만 써 주세요'}]}),'로고는 흰색만 써 주세요');
  assert.equal(read({directionProposal:declined(1,'조금 더 밝게')}),'조금 더 밝게');assert.equal(read({directionProposal:declined(2,'전화로 이야기해요')}),'전화로 이야기해요');
  assert.equal(read({answers:{oneThing:'처음 말'}}),'','우리가 만들 차례에는 고객 말을 지어 붙이지 않는다');
  // 방향이나 모델을 고르며 남긴 말은 다음 일감에 이어진다. 늦게 온 말을 쓰고, 담당자가 정리한 글(settled)은 고객 말로 싣지 않는다.
  const later='2026-10-08T05:00:00.000Z',picked=(status,answer)=>({round:1,status,at:SEEN,answeredAt:SEEN,options:[],answer}),model=(status,answer,answeredAt=SEEN)=>({status,at:SEEN,answeredAt,answer});
  assert.equal(read({directionProposal:picked('chosen','밤 장면이 좋아요')}),'밤 장면이 좋아요');assert.equal(read({directionProposal:picked('settled','통화로 1안으로 정함')}),'');
  assert.equal(read({directionProposal:picked('chosen','밤 장면이 좋아요'),modelProposal:model('accepted','머리는 묶어 주세요',later)}),'머리는 묶어 주세요');
  assert.equal(read({answers:{package:'photo'},modelProposal:model('declined','조금 더 어린 분이면 좋겠어요')}),'조금 더 어린 분이면 좋겠어요');assert.equal(read({answers:{package:'photo'},modelProposal:model('replaced','옛 답')}),'');
  // 장면 이미지를 준비하는 차례에도 이어진다. 확인을 마치기 전에 모델을 답했으면 의뢰서의 한마디보다 그 말이 먼저다.
  const approved={directionProposal:picked('chosen','밤 장면이 좋아요'),scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})],payment:{status:'confirmed',confirmedAt:SEEN}};
  assert.equal(read(approved),'밤 장면이 좋아요');assert.equal(read({...approved,modelProposal:model('accepted','머리는 묶어 주세요',later)}),'머리는 묶어 주세요');assert.equal(requestItems(f)[0].status,'prepare-images');
  assert.equal(read({status:'submitted',confirmedAt:'',answers:{oneThing:'처음 말'},modelProposal:model('accepted','머리는 묶어 주세요')}),'머리는 묶어 주세요');
  assert.equal(read({status:'submitted',confirmedAt:'',asks:[{id:'a1',label:'로고',status:'answered',at:SEEN,answeredAt:SEEN,answer:'로고는 흰색만'}],modelProposal:model('accepted','머리는 묶어 주세요',later)}),'머리는 묶어 주세요');
  // 컷마다 남긴 의견은 지금 판의 것만 모은다.
  const scene=(id,round,text,extra={})=>({id,sceneId:id,sceneRevision:1,title:'컷',status:'changes',author:'customer',round,text,at:SEEN,...extra}),say=reviews=>{const row=putRequest(f,{directionProposal:picked('chosen',''),rounds:[script({round:2,feedbackAt:SEEN,changes:reviews.length})]});f.store.put('clientProjects',row.id,{...row,studio:{...row.studio,sceneReviews:reviews}});return requestItems(f)[0];};
  const one=say([scene('s0',1,'지난 판 의견'),scene('s1',2,' 손을 더 가까이 '),scene('s2',2,'좋아요',{status:'approved'})]);assert.deepEqual([one.status,one.text],['revise','손을 더 가까이']);assert.doesNotMatch(one.guide,/가지/);
  const two=say([scene('s1',2,'손을 더 가까이'),scene('s2',2,'자막은 빼 주세요')]);assert.equal(two.text,'손을 더 가까이 / 자막은 빼 주세요');assert.match(two.guide,/고객이 남긴 의견 2가지/);
  const many=say(Array.from({length:8},(_,i)=>scene('s'+i,2,'가'.repeat(200)+i)));assert.ok(many.text.length<=606);assert.ok(many.text.split(' / ').every(text=>text.length===201),'잘린 의견이 없다');assert.match(many.guide,/8가지/);
  // 컷 의견을 보낸 뒤 모델을 고르며 남긴 말이 있으면 함께 싣는다. 그 전에 남긴 말은 이미 지난 판에 담겼다.
  const both=when=>{const row=putRequest(f,{directionProposal:picked('chosen',''),modelProposal:model('accepted','머리는 묶어 주세요',when),rounds:[script({round:2,feedbackAt:'2026-10-08T04:00:00.000Z',changes:1})]});f.store.put('clientProjects',row.id,{...row,studio:{...row.studio,sceneReviews:[scene('s1',2,'손을 더 가까이')]}});return requestItems(f)[0];};
  const joined=both(later);assert.deepEqual([joined.status,joined.text],['revise','머리는 묶어 주세요 / 손을 더 가까이']);assert.match(joined.guide,/의견 2가지/);assert.equal(both(SEEN).text,'손을 더 가까이');
  putRequest(f,{});const row0=f.store.get('clientProjects',f.read().id);f.store.put('clientProjects',row0.id,{...row0,studio:{...row0.studio,sceneReviews:[]}});
  const addon=(status,extra={})=>{const row=f.store.get('clientProjects',f.read().id);f.store.put('clientProjects',row.id,{...row,studio:{...row.studio,addons:{schemaVersion:1,requests:[{id:'ad1',addonId:'sales-tracking',name:'무료 판매 추적 세팅',status,note:'스마트스토어에 붙여 주세요',amount:0,staffNote:'사흘 안에 붙여 드릴게요',at:SENT,updatedAt:SENT,trail:[],...extra}]}}});const item=f.workflow.workspace(f.users.owner).items.find(value=>value.kind==='client_addon');assert.ok(item.guide&&item.guide!==item.text,status);return item.text;};
  assert.equal(addon('sent'),'스마트스토어에 붙여 주세요');assert.equal(addon('sent',{note:''}),'');assert.equal(addon('reviewing'),'스마트스토어에 붙여 주세요');
  for(const status of ['quoted','active'])assert.equal(addon(status),'','담당자가 쓴 안내를 고객 말 칸에 넣지 않는다 '+status);
});

test('the request task belongs to its owner and leaves once a version, delivery or withdrawal takes over',async t=>{
  const f=await fixture(t);putRequest(f,{});
  assert.equal(requestItems(f).length,1);assert.equal(f.workflow.workspace(f.users.reviewer).items.length,0,'검토자의 일이 아니다');
  f.restart();assert.equal(requestItems(f).length,1,'다시 읽어도 하나다');
  putRequest(f,{status:'retired'});assert.equal(requestItems(f).length,0,'거둔 의뢰');
  putRequest(f,{approvedAt:SEEN,payment:{status:'confirmed',confirmedAt:SEEN}});assert.equal(requestItems(f)[0].status,'make');f.version('v1');const items=f.workflow.workspace(f.users.owner).items;
  assert.deepEqual(items.map(item=>item.kind),['customer_review'],'시안을 올린 뒤는 시안 확인이 맡는다');
  const row=f.store.get('clientProjects',f.read().id);f.store.put('clientProjects',row.id,{...row,versions:[],stage:'delivered'});assert.equal(requestItems(f).length,0,'납품한 뒤');
  f.store.put('clientProjects',row.id,{...row,versions:[],stage:'archived'});assert.equal(f.workflow.workspace(f.users.owner).items.length,0,'보관한 뒤');
  f.store.put('clientProjects',row.id,{...row,versions:[],studio:{...row.studio,request:null}});assert.equal(requestItems(f).length,0,'의뢰서가 없는 프로젝트');
});

// 시안을 올린 뒤 고친 판을 다시 보내면(12-19) 일감은 그 판의 것 하나다. 앞 시안의 「고객이 시안을 보고 있어요」나 「최종본 보내기」가 나란히 서면 담당자에게 서로 다른 차례를 말한다.
test('a round sent again after a preview is the only task until the customer settles it or a newer preview takes over',async t=>{
  const f=await fixture(t),paid={status:'confirmed',confirmedAt:SEEN},again='2026-10-08T05:00:00.000Z',last='2026-10-08T06:00:00.000Z';
  const made={approvedAt:SEEN,approvedRound:1,payment:paid},rounds=(...third)=>[images({approvedAt:SEEN}),...third],tasks=()=>f.workflow.workspace(f.users.owner).items.map(item=>[item.kind,item.status]);
  putRequest(f,{...made,rounds:rounds()});const v1=f.version('v1');assert.deepEqual(tasks(),[['customer_review','waiting_customer']]);
  putRequest(f,{...made,rounds:rounds(images({round:2,sentAt:again}))});assert.deepEqual(tasks(),[['client_request','waiting_customer']],'고친 판을 보는 중');
  putRequest(f,{...made,rounds:rounds(images({round:2,sentAt:again,feedbackAt:last,changes:1}))});assert.deepEqual(tasks(),[['client_request','revise']],'의견을 반영할 차례');
  putRequest(f,{...made,approvedAt:last,approvedRound:2,rounds:rounds(images({round:2,sentAt:again,approvedAt:last}))});assert.deepEqual(tasks(),[['client_request','make']],'다시 확인하면 그 판대로 새 시안을 올릴 차례다');
  { const row=f.store.get('clientProjects',f.read().id);f.store.put('clientProjects',row.id,{...row,versions:[...row.versions,{...row.versions.at(-1),id:'v2',label:'v2',createdAt:last}]});assert.deepEqual(tasks(),[['customer_review','waiting_customer']],'새 시안을 올리면 시안 확인이 맡는다');f.store.put('clientProjects',row.id,row); }
  // 고친 판을 확인하지 않고 시안을 바로 승인했으면 승인이 더 새 일이다: 최종본을 보낼 차례로 간다. 승인한 뒤에 고친 판을 보냈으면 다시 그 판의 차례다.
  const settle=(approvedAt,sentAt)=>{const row=putRequest(f,{...made,rounds:rounds(images({round:2,sentAt}))});f.store.put('clientProjects',row.id,{...row,versions:row.versions.map(version=>version.id===v1.id?{...version,approvedAt}:version)});return tasks();};
  // 글 콘티를 다시 확인한 때와 결제를 다시 확인한 때 가운데 늦은 쪽부터 장면 이미지를 보낼 차례다.
  const since=(approvedAt,confirmedAt)=>{const row=putRequest(f,{...made,payment:{status:'confirmed',confirmedAt},rounds:rounds(script({round:2,sentAt:'2026-10-08T04:00:00.000Z',approvedAt}))});const item=requestItems(f)[0];assert.equal(item.status,'prepare-images',row.id);return item.createdAt;};
  assert.equal(since(again,SEEN),again);assert.equal(since(again,last),last);
  assert.deepEqual(settle(last,again),[['delivery','ready']]);assert.deepEqual(settle(again,last),[['client_request','waiting_customer']]);
});

test('a request waiting for a production seat is neither my task nor the customer turn',async t=>{
  const f=await fixture(t);f.store.put('pulseCapacity','main',{seats:{video:0,photo:0,queue:6}});
  putRequest(f,{directionProposal:{round:1,status:'chosen',answeredAt:SEEN},scriptApprovedAt:SEEN,rounds:[script({approvedAt:SEEN})]});
  const item=requestItems(f)[0],group=f.workflow.workspace(f.users.owner).projectGroups[0];
  assert.deepEqual([item.group,item.status,item.statusLabel],['waiting','seat','제작 자리 대기']);
  assert.equal(group.primary,null);assert.equal(group.reason,'때가 되면 할 일이 1건 있어요. 지금 내가 할 일은 없어요.');
  f.store.put('pulseCapacity','main',{seats:{video:3,photo:5,queue:6}});assert.equal(requestItems(f)[0].title.split(' · ')[0],'결제 안내를 보낼 차례예요','자리가 나면 할 일로 올라온다');
});

test('the assistant keeps recommending customer work while a request and an add-on are open',async t=>{
  const f=await fixture(t);putRequest(f,{status:'submitted',confirmedAt:''});
  const row=f.store.get('clientProjects',f.read().id);f.store.put('clientProjects',row.id,{...row,studio:{...row.studio,addons:{schemaVersion:1,requests:[{id:'ad1',addonId:'sales-tracking',name:'무료 판매 추적 세팅',status:'sent',note:'',amount:0,staffNote:'',at:SENT,updatedAt:SENT,trail:[]}]}}});
  const value=f.workflow.workspace(f.users.owner),day={date:'2026-10-08',today:{groups:{reply:[],due:[],review:[],recovery:[]}},remaining:{groups:{upcoming:[],undated:[],waiting:[]}}};
  assert.deepEqual(value.items.map(item=>item.kind).sort(),['client_addon','client_request']);for(const item of value.items)assert.equal(safeNextActionHref(item.href),item.href,item.kind);
  const result=buildNextAction({now:'2026-10-08T03:00:00.000Z',sources:{messenger:{ok:true,value:day},client:{ok:true,value},publication:{ok:true,value:{items:[]}}}});
  assert.equal(result.status,'ready');assert.deepEqual([result.coverage.client.status,result.coverage.client.count],['ok',2]);assert.equal(result.next.source,'client');
});
