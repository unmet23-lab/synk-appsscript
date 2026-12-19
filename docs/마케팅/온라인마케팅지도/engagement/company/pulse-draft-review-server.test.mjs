// 1차안 대표 검수와 보낸 판 고정(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/1차안_대표검수_설계_20261218.md)을 실제 회사 서버 길로.
// 직원은 검수 대기 판만 만들고, 손님 판은 대표가 승인할 때 생긴다. 보낸 판은 그 순간의 장면 사본이라 뒤에 장면을 고쳐도 손님이 본 판이 바뀌지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {recordWorkspaceOwner,draftApproverId} from './workspace-owner.mjs';
import {applyRequestAction,emptyRequestAnswers} from './pulse-requests.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {localizeCustomerProject,sourceHash} from './pulse-translations.mjs';
import {customerRoomFacts} from './pulse-room-facts.mjs';
import {roomModel} from './public/pulse-app/room-view.mjs';
import {previewApprovalState} from './public/pulse-app/production-context.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const ANSWERS={name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 병에 기포가 두 번 터진다',action:'buy',screenText:'두 번 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};
const scene=(extra={})=>({action:'save_scene',title:'컷 1',description:'벤치 위 병',narration:'',screenText:'',duration:3,visibility:'customer',...extra});

// owner: true면 관리자를 회사 주인으로 적는다(운영 서버처럼). false면 주인 기록 없이 관리자 하나(부팅 규칙과 같은 대표).
async function fixture(t,{owner=true,push=null}={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-draft-review-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,...(push?{origin:'https://workspace.example.test',webPushEnabled:true,webPushSend:async value=>{push.push(value);return {statusCode:201};}}:{})};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const boss=app.store.createUser({name:'대표',email:'boss@pulse-synthetic.test',role:'admin'});
  if(owner)recordWorkspaceOwner(app.store,boss,{at:new Date().toISOString(),setBy:'test'});
  const member=app.store.createUser({name:'담당',email:'member@pulse-synthetic.test',role:'member'});
  const tokens={boss:app.store.mint('session',boss.id,{csrfToken:'boss-csrf'},120),member:app.store.mint('session',member.id,{csrfToken:'member-csrf'},120)};
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{let data=null;try{data=JSON.parse(await response.text());}catch{}return {status:response.status,data};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const as=who=>async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+tokens[who],'X-CSRF-Token':who+'-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  const staff={boss:as('boss'),member:as('member')};
  const addStaff=(who,user)=>{tokens[who]=app.store.mint('session',user.id,{csrfToken:who+'-csrf'},120);staff[who]=as(who);};
  // 의뢰 하나: 접수 → 담당을 담당 직원으로 → 확인 → 방향(모델과 함께) → 손님이 고름.
  async function order(){
    const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
    const sent=await call('/pulse/api/request/submit',{body:{answers:ANSWERS},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
    const id=sent.data.projectId;
    app.store.put('clientProjects',id,{...app.store.get('clientProjects',id),ownerId:member.id});
    const read=async(who='boss')=>(await staff[who]('/api/client-projects/'+id+'/studio')).data.project;
    const act=async(body,{who='member',expected=200}={})=>{const row=await read(who);const result=await staff[who]('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));return result.data?.project;};
    const room=async()=>(await call('/pulse/api/project')).data;
    const customerCall=async(body,path='/pulse/api/studio')=>{const state=await room();return call(path,{body:{revision:state.project.revision,...body},csrf:state.csrf});};
    const customerAct=async body=>{const result=await customerCall(body);assert.equal(result.status,200,JSON.stringify(result.data));return result.data;};
    const upload=async(name,who='member',extra={})=>{const row=await read(who);const result=await staff[who](`/api/client-projects/${id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision),...extra}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.project.studio.assets.at(-1).id;};
    const media=assetId=>call('/pulse/api/studio/media/'+assetId);
    const events=type=>(app.store.get('clientProjects',id).notificationEvents||[]).filter(event=>event.type===type);
    await act({action:'request_confirm'});
    const a=await upload('a.png'),b=await upload('b.png');
    const kst=new Date(Date.now()+9*3600000);kst.setUTCDate(kst.getUTCDate()+10);
    const option=(assetId,name)=>({name,sentence:'기포가 두 번 터져요.',flow:[{at:'0:00',text:'운동이 끝나고'}],why:'소리로 풀려요.',assetId,recommended:name==='두 번'});
    await act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'두 번'),option(b,'톡')],modelId:'M11',price:290000,dueDate:kst.toISOString().slice(0,10),revisions:2});
    await customerAct({action:'answer_direction',optionId:(await room()).project.studio.request.directionProposal.options[0].id});
    return {id,read,act,room,customerCall,customerAct,upload,media,events};
  }
  return {app,boss,member,staff,addStaff,order};
}

test('직원이 검수를 요청하면 손님에게는 아무것도 안 가고, 대표가 손님 화면 그대로 보고 승인해야 판이 열린다',async t=>{
  const f=await fixture(t),o=await f.order();
  const c=await o.upload('c.png');
  await o.act(scene({assetId:c}));await o.act(scene({title:'컷 2',description:'병을 따는 소리'}));
  // 보내기 전: 「고객에게 보이기」 장면이어도 판에 들지 않았으면 손님 보기 · 자산 · 미디어 주소에 없다
  let room=await o.room();
  assert.deepEqual(room.project.studio.scenes,[],'보내기 전 장면은 손님 보기에 없다');
  assert.ok(!room.project.studio.assets.some(asset=>asset.id===c),'보내기 전 장면 그림은 손님 자산에 없다');
  assert.equal((await o.media(c)).status,404,'보내기 전 장면 그림의 손님 미디어 주소는 닫혀 있다');
  // 대표 판정은 직원 보기에 실린다
  assert.equal((await o.read('member')).draftReviewer,false);assert.equal((await o.read('boss')).draftReviewer,true);
  // 담당 직원: 바로 보내기는 403, 검수 요청은 된다
  await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:''},{expected:403});
  const staffRow=await o.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'첫 판이에요.'});
  const pending=staffRow.studio.request.pendingRound;
  assert.equal(pending.status,'waiting');assert.equal(pending.kind,'script');assert.equal(pending.submittedBy,'담당');assert.equal(pending.scenes.length,2);
  assert.equal(pending.scenes[0].title,'컷 1');assert.equal(pending.scenes[0].assetId,undefined,'글 콘티 판은 그림을 굳히지 않는다');
  room=await o.room();
  assert.deepEqual(room.project.studio.request.rounds,[]);assert.equal('pendingRound' in room.project.studio.request,false,'손님 보기에 검수 대기 판이 없다');
  assert.equal('pendingDraft' in room.project.studio,false);
  assert.equal(o.events('draft_ready').length,0,'검수 요청은 손님 알림을 내지 않는다');
  assert.deepEqual(o.events('draft_review_requested').map(event=>event.audiences),[['owner','reviewer','approver']]);
  // 대표 아닌 직원은 승인 · 돌려보내기 403, 손님은 직원 동작 403
  await o.act({action:'draft_release',pendingId:pending.id},{expected:403});
  await o.act({action:'draft_return',pendingId:pending.id,note:'다시'},{expected:403});
  for(const body of [{action:'draft_submit',oneLine:'손님'},{action:'draft_release',pendingId:pending.id},{action:'draft_return',pendingId:pending.id,note:'손님'}])assert.equal((await o.customerCall(body)).status,403,body.action);
  // 대표: 옛 표로는 409, 지금 표로 승인
  await o.act({action:'draft_release',pendingId:randomUUID()},{who:'boss',expected:409});
  const released=await o.act({action:'draft_release',pendingId:pending.id},{who:'boss'});
  assert.equal(released.studio.request.pendingRound,undefined,'승인하면 검수 대기 판이 사라진다');
  const round=released.studio.request.rounds[0];
  assert.equal(round.round,1);assert.equal(round.kind,'script');assert.equal(round.by,'담당');assert.equal(round.reviewedBy,'대표');assert.equal(round.note,'첫 판이에요.');
  assert.equal(o.events('draft_ready').length,1,'승인할 때 처음 손님 알림이 난다');
  room=await o.room();
  assert.equal(room.project.studio.request.rounds.length,1);assert.equal(room.project.studio.request.rounds[0].reviewedBy,undefined,'승인한 대표 이름은 손님 보기에 없다');
  assert.deepEqual(room.project.studio.scenes.map(card=>[card.title,card.visibility]),[['컷 1','customer'],['컷 2','customer']]);
  assert.ok(!room.project.studio.assets.some(asset=>asset.id===c),'글 콘티 판을 보낸 뒤에도 장면 그림은 결제 전 손님에게 열리지 않는다');
  assert.equal((await o.media(c)).status,404,'글 콘티 판을 보낸 뒤에도 장면 그림 주소는 닫혀 있다');
  // 보낸 뒤 장면을 고쳐도 손님이 본 판은 그대로
  const live=(await o.read()).studio.scenes[0];
  await o.act(scene({id:live.id,title:'고친 컷',description:'바뀐 설명',assetId:c}));
  room=await o.room();
  assert.equal(room.project.studio.request.rounds[0].scenes[0].title,'컷 1');assert.equal(room.project.studio.scenes[0].title,'컷 1');assert.equal(room.project.studio.scenes[0].description,'벤치 위 병');
  assert.ok(!room.project.studio.cardRevisions.some(card=>card.type==='scene'),'장면의 옛 판 기록은 손님에게 열지 않는다');
  // 손님이 스냅숏 판에 의견을 보낼 수 있다(지금 장면 판 번호와 달라도 판에 든 컷이면 받는다)
  await o.customerAct({action:'submit_draft_review',round:1,items:[{sceneId:live.id,status:'changes',text:'병을 더 크게'}]});
  room=await o.room();
  assert.equal(room.project.studio.sceneReviews.at(-1).text,'병을 더 크게');assert.equal(room.project.studio.sceneReviews.at(-1).title,'컷 1','의견에는 고친 제목이 아니라 보낸 판의 제목이 남는다');
  // 승인 뒤 직원이 장면을 고쳐도(판 번호 2) 손님은 자기가 본 판(사본 판 번호 1)의 장면에 댓글과 장면 의견을 남긴다(Fable 구현 검수 CB1)
  const sent=room.project.studio.scenes[0];assert.equal(sent.revision,1);
  await o.customerAct({action:'comment',targetType:'scene',targetId:live.id,targetRevision:sent.revision,text:'병 색이 좋아요'});
  await o.customerAct({action:'review_scene',sceneId:live.id,sceneRevision:sent.revision,status:'comment',text:'조금 더 밝게'});
  assert.equal((await o.customerCall({action:'comment',targetType:'scene',targetId:live.id,targetRevision:2,text:'아직 안 보낸 판'})).status,409,'보내지 않은 지금 판 번호로는 남기지 못한다');
});

test('승인한 장면 이미지 판은 장면 그림을 바꿔도 그대로이고, 새 그림은 손님에게 열리지 않으며, 제작 시작 승인이 지금처럼 된다',async t=>{
  const f=await fixture(t,{owner:false}),o=await f.order();
  assert.equal(draftApproverId(f.app.store),f.boss.id,'주인 기록이 없으면 하나뿐인 관리자가 대표다');
  await o.act({action:'payment_confirm'},{who:'boss'});
  // 장면 그림은 작업 소식 전용으로 올린 직원 캡처다 — 손님에게 열려도 직원이 붙인 파일 이름은 내리지 않는다(Fable 구현 검수 CA4)
  const c=await o.upload('비공개-장면캡처.png','member',{'X-Studio-Purpose':'progress'});await o.act(scene({assetId:c}));
  const pending=(await o.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:''})).studio.request.pendingRound;
  assert.equal(pending.kind,'images');assert.equal(pending.scenes[0].assetId,c);
  // 그림을 굳힌 대기 판이 떠 있어도 승인 전에는 손님 장면 · 자산 · 미디어 주소에 없다(Fable 구현 검수 CA1)
  let waiting=await o.room();
  assert.deepEqual(waiting.project.studio.scenes,[]);assert.ok(!waiting.project.studio.assets.some(asset=>asset.id===c));assert.equal((await o.media(c)).status,404);
  await o.act({action:'draft_release',pendingId:pending.id},{who:'boss'});
  let room=await o.room();
  assert.equal(room.project.studio.scenes[0].assetId,c);assert.ok(room.project.studio.assets.some(asset=>asset.id===c));assert.equal((await o.media(c)).status,200);
  assert.equal(room.project.studio.assets.find(asset=>asset.id===c).fileName,'progress.png','소식 전용 그림 이름은 형식만');assert.doesNotMatch(JSON.stringify(room),/비공개-장면캡처/);
  const live=(await o.read()).studio.scenes[0],d=await o.upload('d.png');
  await o.act(scene({id:live.id,assetId:d,title:'새 그림 컷'}));
  room=await o.room();
  assert.equal(room.project.studio.request.rounds[0].scenes[0].assetId,c,'보낸 판의 그림은 그대로');
  assert.equal(room.project.studio.scenes[0].assetId,c);assert.equal(room.project.studio.scenes[0].title,'컷 1');
  assert.ok(!room.project.studio.assets.some(asset=>asset.id===d),'보내지 않은 새 그림은 손님 자산에 없다');
  assert.equal((await o.media(d)).status,404);
  await o.customerAct({action:'approve_draft',round:1,terms:true});
  const row=await o.read();
  assert.equal(row.studio.request.approvedRound,1);assert.equal(row.stage,'producing');
});

test('제작을 승인한 뒤 고친 판을 보내면 손님 방 첫 화면이 그 판을 확인하는 차례가 되고, 의견을 보내고 다시 승인하면 제작으로 돌아간다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act({action:'payment_confirm'},{who:'boss'});
  await o.act(scene({assetId:await o.upload('c.png')}));
  // 손님 화면(room-view.mjs)과 서버(자동 답장 · 메일 · 일감)가 실제 손님 보기에서 같은 차례를 말하는지 함께 본다.
  const seen=async()=>{const {project}=await o.room(),server=customerRoomFacts(project),screen=roomModel(project);assert.equal(screen.state,server.state);return [server.state,server.turn,server.title,screen.reopened];};
  await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:''},{who:'boss'});
  assert.deepEqual(await seen(),['images','you','장면 이미지가 도착했어요',false]);
  await o.customerAct({action:'approve_draft',round:1,terms:true});
  assert.deepEqual(await seen(),['make','us','확인하신 컷으로 만들고 있어요',false]);
  // 검수를 기다리는 동안에는 손님에게 아무것도 바뀌지 않는다.
  const id=(await o.read()).studio.scenes[0].id;
  await o.act(scene({id,assetId:await o.upload('d.png'),title:'고친 컷'}));
  const pending=(await o.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'하늘을 밝게 고쳤어요.'})).studio.request.pendingRound;
  assert.deepEqual(await seen(),['make','us','확인하신 컷으로 만들고 있어요',false]);
  await o.act({action:'draft_release',pendingId:pending.id},{who:'boss'});
  assert.deepEqual(await seen(),['images','you','고친 장면 이미지가 도착했어요',true]);
  assert.equal(o.events('draft_ready').length,2,'새 판 알림도 한 번 더 간다');
  // 다시 확인받는 동안에는 제작 세부 단계를 넘길 수 없다(손님 방에 제작 띠가 없다).
  await o.act({action:'make_step',step:'cuts',from:'sound',since:''},{who:'boss',expected:409});
  await o.customerAct({action:'submit_draft_review',round:2,items:[{sceneId:id,status:'changes',text:'조금 더 밝게'}]});
  assert.deepEqual(await seen(),['revise','us','의견을 반영하고 있어요',true]);
  await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:''},{who:'boss'});
  assert.deepEqual(await seen(),['images','you','고친 장면 이미지가 도착했어요',true]);
  await o.customerAct({action:'approve_draft',round:3,terms:true});
  assert.deepEqual(await seen(),['make','us','확인하신 컷으로 만들고 있어요',false]);
  assert.equal((await o.read()).studio.request.approvedRound,3);
  await o.act({action:'make_step',step:'cuts',from:'sound',since:''},{who:'boss'});
});

test('시안 뒤에 고친 판을 보내면 새 시안이 올 때까지 앞 시안의 승인과 의견을 받지 않고, 결제를 거두면 결제 차례가 먼저다',async t=>{
  const f=await fixture(t),o=await f.order(),add=(id,extra={})=>{const row=f.app.store.get('clientProjects',o.id);f.app.store.put('clientProjects',o.id,{...row,stage:'review',versions:[...(row.versions||[]),{id,kind:'preview',label:id+' 시안',createdAt:new Date().toISOString(),...extra}]});};
  const wait=()=>new Promise(done=>setTimeout(done,5)),seen=async()=>{const {project}=await o.room(),state=customerRoomFacts(project).state;assert.equal(roomModel(project).state,state);return [state,project.previewApproval.status,project.studio.feedbackRounds.canDraft];};
  await o.act({action:'payment_confirm'},{who:'boss'});await o.act(scene({assetId:await o.upload('c.png')}));
  await o.act({action:'send_draft',oneLine:'첫 모금',note:''},{who:'boss'});await o.customerAct({action:'approve_draft',round:1,terms:true});
  await wait();add('v1');assert.deepEqual(await seen(),['review','ready',true]);
  await wait();await o.act({action:'send_draft',oneLine:'고친 첫 모금',note:''},{who:'boss'});assert.deepEqual(await seen(),['images','superseded',false]);
  const refused=async()=>{const late=await o.customerCall({action:'save_feedback_draft',draftId:'',versionId:'v1',itemId:'',text:'늦은 의견',seconds:1});assert.equal(late.status,409,JSON.stringify(late.data));const ok=await o.customerCall({action:'approve',versionId:'v1',text:''},'/pulse/api/action');assert.equal(ok.status,409,JSON.stringify(ok.data));assert.match(ok.data.error,/새 시안이 오면 승인해 주세요/);const {project}=await o.room();assert.equal(previewApprovalState(project).canApprove,false);};
  await refused();await o.customerAct({action:'approve_draft',round:2,terms:true});assert.deepEqual(await seen(),['make','superseded',false]);await refused();
  await o.act({action:'payment_cancel',note:'손님 요청'},{who:'boss'});assert.equal((await seen())[0],'pay');
  await o.act({action:'payment_confirm'},{who:'boss'});assert.equal((await seen())[0],'make');
  await wait();add('v2');assert.deepEqual(await seen(),['review','ready',true]);
  await o.customerAct({action:'save_feedback_draft',draftId:'',versionId:'v2',itemId:'',text:'새 시안 의견',seconds:1});
});

test('사진 상품: 결제를 거둔 사이 고친 첫 장을 승인해도 제작 중으로 돌아가지 않고, 결제를 다시 확인하면 승인한 그 판으로 제작한다',async t=>{
  const f=await fixture(t),o=await f.order(),row=f.app.store.get('clientProjects',o.id);
  f.app.store.put('clientProjects',o.id,{...row,studio:{...row.studio,request:{...row.studio.request,answers:{...row.studio.request.answers,package:'photo'}}}});
  await o.act(scene({assetId:await o.upload('c.png')}));
  const seen=async()=>{const {project}=await o.room(),state=customerRoomFacts(project).state;assert.equal(roomModel(project).state,state);return state;},approved=async()=>(await o.read()).studio.request.approvedRound;
  await o.act({action:'send_draft',oneLine:'첫 장',note:''},{who:'boss'});
  await o.act({action:'payment_confirm'},{who:'boss'});await o.customerAct({action:'approve_draft',round:1,terms:true});
  assert.deepEqual([await seen(),await approved()],['make',1]);
  await o.act({action:'send_draft',oneLine:'고친 첫 장',note:''},{who:'boss'});assert.equal(await seen(),'images');
  await o.act({action:'payment_cancel',note:'손님 요청'},{who:'boss'});assert.equal(await seen(),'pay');
  await o.customerAct({action:'approve_draft',round:2,terms:true});assert.deepEqual([await seen(),await approved()],['pay',1]);
  await o.act({action:'payment_confirm'},{who:'boss'});assert.deepEqual([await seen(),await approved()],['make',2]);
});

test('대기하는 사이 손님이 앞 판에 답하면 승인 409, 다시 요청하면 앞 표는 409, 돌려보낸 판은 승인 못 하고, 결제를 거두면 장면 이미지 판 승인 409',async t=>{
  const f=await fixture(t),o=await f.order();
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  // 대표는 바로 보낼 수 있다(대기 판이 있으면 지운다)
  await o.act({action:'draft_submit',oneLine:'첫 판',note:'',kind:'script'});
  let row=await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'},{who:'boss'});
  assert.equal(row.studio.request.rounds.length,1);assert.equal(row.studio.request.pendingRound,undefined);
  const first=(await o.act({action:'draft_submit',oneLine:'둘째 판',note:'',kind:'script'})).studio.request.pendingRound;
  await o.customerAct({action:'submit_draft_review',round:1,items:[{sceneId:row.studio.scenes[0].id,status:'changes',text:'더 밝게'}]});
  await o.act({action:'draft_release',pendingId:first.id},{who:'boss',expected:409});
  assert.equal((await o.read()).studio.request.pendingRound,undefined,'손님이 마지막 판에 답하면 그 앞에서 굳힌 대기 판은 지워진다(카본 구현 검수 A1)');
  // 손님 답 뒤에 다시 요청 → 앞 표는 409, 새 표로는 돌려보내기
  const second=(await o.act({action:'draft_submit',oneLine:'둘째 판',note:'밝게 고쳤어요.',kind:'script'})).studio.request.pendingRound;
  assert.notEqual(second.id,first.id);
  await o.act({action:'draft_release',pendingId:first.id},{who:'boss',expected:409});
  await o.act({action:'draft_return',pendingId:second.id,note:''},{who:'boss',expected:400});
  row=await o.act({action:'draft_return',pendingId:second.id,note:'2컷 하늘이 아직 어두워요.'},{who:'boss'});
  assert.equal(row.studio.request.pendingRound.status,'returned');assert.equal(row.studio.request.pendingRound.returnNote,'2컷 하늘이 아직 어두워요.');assert.equal(row.studio.request.pendingRound.returnedBy,'대표');
  assert.equal(o.events('draft_returned').length,1);assert.deepEqual(o.events('draft_returned')[0].audiences,['owner','reviewer','submitter']);assert.equal(o.events('draft_returned')[0].submitterId,f.member.id,'돌려보낸 알림은 요청한 직원에게도 간다');
  await o.act({action:'draft_release',pendingId:second.id},{who:'boss',expected:409});
  assert.equal((await o.room()).project.studio.request.rounds.length,1,'돌려보낸 판은 손님에게 가지 않는다');
  // 결제를 확인하고 장면 이미지 판을 요청한 뒤 결제를 거두면 승인 409
  await o.act({action:'payment_confirm'},{who:'boss'});
  const images=(await o.act({action:'draft_submit',oneLine:'둘째 판',note:''})).studio.request.pendingRound;
  assert.equal(images.kind,'images');
  await o.act({action:'payment_cancel',note:'시험 취소'},{who:'boss'});
  await o.act({action:'draft_release',pendingId:images.id},{who:'boss',expected:409});
  assert.equal(o.events('draft_ready').length,1,'손님 알림은 대표가 바로 보낸 첫 판 하나뿐');
});

test('주인이 있으면 주인이 아닌 관리자도 승인 · 돌려보내기 · 바로 보내기 403이고, 주인 없이 관리자가 둘이면 아무도 못 보내며 직원 보기에 대표 없음이 실린다',async t=>{
  const f=await fixture(t),o=await f.order();
  const other=f.app.store.createUser({name:'다른 관리자',email:'admin2@pulse-synthetic.test',role:'admin'});f.addStaff('other',other);
  await o.act(scene());
  const pending=(await o.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'',kind:'script'})).studio.request.pendingRound;
  const otherRow=await o.read('other');assert.equal(otherRow.draftReviewer,false);assert.equal(otherRow.draftApproverSet,true);
  await o.act({action:'draft_release',pendingId:pending.id},{who:'other',expected:403});
  await o.act({action:'draft_return',pendingId:pending.id,note:'다시'},{who:'other',expected:403});
  await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'},{who:'other',expected:403});
  await o.act({action:'draft_release',pendingId:pending.id},{who:'boss'});
  // 주인 기록 없이 관리자가 둘: 닫힌 채 실패
  const g=await fixture(t,{owner:false}),p=await g.order();
  const second=g.app.store.createUser({name:'둘째 관리자',email:'admin3@pulse-synthetic.test',role:'admin'});g.addStaff('second',second);
  await p.act(scene());
  const waiting=(await p.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'',kind:'script'})).studio.request.pendingRound;
  for(const who of ['boss','second']){
    const row=await p.read(who);assert.equal(row.draftReviewer,false,who);assert.equal(row.draftApproverSet,false,who);
    await p.act({action:'draft_release',pendingId:waiting.id},{who,expected:403});
    await p.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'},{who,expected:403});
  }
  assert.deepEqual((await p.room()).project.studio.request.rounds,[]);
});

test('배포 전에 보낸 옛 판(사본 없음)은 지금 장면으로 그대로 보이고, 그림 · 미디어 주소 · 컷 의견이 된다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act({action:'payment_confirm'},{who:'boss'});
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  const row=f.app.store.get('clientProjects',o.id),live=row.studio.scenes[0];
  f.app.store.put('clientProjects',o.id,{...row,revision:row.revision+1,studio:{...row.studio,request:{...row.studio.request,rounds:[{round:1,kind:'images',oneLine:'옛 판',note:'',sentAt:new Date().toISOString(),by:'담당',scenes:[{id:live.id,revision:live.revision}]}]}}});
  const room=await o.room();
  assert.deepEqual(room.project.studio.scenes.map(card=>[card.id,card.title,card.assetId]),[[live.id,'컷 1',c]]);
  assert.ok(room.project.studio.assets.some(asset=>asset.id===c));assert.equal((await o.media(c)).status,200);
  await o.customerAct({action:'submit_draft_review',round:1,items:[{sceneId:live.id,status:'changes',text:'병을 더 크게'}]});
  assert.equal((await o.room()).project.studio.sceneReviews.at(-1).title,'컷 1');
  // 보낸 뒤 직원이 같은 장면을 새 그림으로 고쳐도(대표 검수 전) 손님은 보낸 때의 판을 본다(아스트라 GA1).
  const d=await o.upload('d.png');await o.act(scene({assetId:d,id:live.id,title:'고친 컷'}));
  const after=await o.room();
  assert.deepEqual(after.project.studio.scenes.map(card=>[card.id,card.title,card.assetId,card.revision]),[[live.id,'컷 1',c,live.revision]]);
  assert.ok(!after.project.studio.assets.some(asset=>asset.id===d));assert.equal((await o.media(d)).status,404);
});

test('같은 장면을 새 그림으로 다시 보내도 앞 판의 그림은 손님에게 계속 열린다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act({action:'payment_confirm'},{who:'boss'});
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  await o.act({action:'send_draft',oneLine:'첫 판',note:''},{who:'boss'});
  const live=(await o.read()).studio.scenes[0];
  await o.customerAct({action:'submit_draft_review',round:1,items:[{sceneId:live.id,status:'changes',text:'병을 더 크게'}]});
  const d=await o.upload('d.png');await o.act(scene({id:live.id,assetId:d}));
  await o.act({action:'send_draft',oneLine:'둘째 판',note:''},{who:'boss'});
  const room=await o.room();
  assert.deepEqual(room.project.studio.request.rounds.map(round=>round.scenes[0].assetId),[c,d]);
  assert.equal(room.project.studio.scenes[0].assetId,d,'장면 카드는 가장 최근 판의 사본');
  for(const id of [c,d]){assert.ok(room.project.studio.assets.some(asset=>asset.id===id),id);assert.equal((await o.media(id)).status,200);}
});

test('알림은 담당이 아닌 대표(검수 요청)와 요청한 직원(돌려보냄)에게 실제 알림 목록과 프로젝트 소식으로 닿고, 상관없는 직원에게는 안 간다',async t=>{
  const f=await fixture(t),o=await f.order();
  // 담당은 「담당」 직원이고, 요청하는 사람은 담당도 검수자도 아닌 둘째 관리자다 — 대표와 요청자는 approver · submitter 판정만으로 받아야 한다(카본 구현 검수 A5)
  const helper=f.app.store.createUser({name:'둘째 관리자',email:'helper@pulse-synthetic.test',role:'admin'}),bystander=f.app.store.createUser({name:'옆 직원',email:'side@pulse-synthetic.test',role:'member'});
  f.addStaff('helper',helper);f.addStaff('side',bystander);
  await o.act(scene());
  const pending=(await o.act({action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'',kind:'script'},{who:'helper'})).studio.request.pendingRound;
  const live=async who=>(await f.staff[who]('/api/pulse-live')).data.notifications.filter(item=>item.projectId===o.id).map(item=>item.type);
  const news=async who=>(await f.staff[who](`/api/client-projects/${o.id}/news`)).data;
  assert.ok((await live('boss')).includes('draft_review_requested'),'대표는 담당이 아니어도 검수 요청을 받는다');
  assert.ok((await live('member')).includes('draft_review_requested'),'담당도 받는다');
  assert.equal((await live('side')).includes('draft_review_requested'),false,'상관없는 직원은 안 받는다');
  const bossNews=(await news('boss')).items.find(item=>item.type==='draft_review_requested');
  assert.equal(bossNews.title,'1차안 대표 검수를 기다려요');assert.match(bossNews.text,/승인하거나 돌려보내/);assert.match(bossNews.href,/tab=desk/);
  await o.act({action:'draft_return',pendingId:pending.id,note:'컷 2 말을 줄여 주세요'},{who:'boss'});
  assert.ok((await live('helper')).includes('draft_returned'),'요청한 사람은 담당이 아니어도 돌려받은 소식을 받는다');
  assert.equal((await live('side')).includes('draft_returned'),false);
  const helperNews=(await news('helper')).items.find(item=>item.type==='draft_returned');
  assert.equal(helperNews.title,'대표가 1차안을 돌려보냈어요');assert.match(helperNews.href,/tab=desk/);
});

// 12-19 리허설: AI가 대표 로그인으로 1차안을 준비하면 스스로 올린 판이 되어 대표 휴대폰에 알림이 가지 않았다.
test('대표가 「휴대폰으로 알림 받고 나중에 검수」로 올린 판은 대표 본인에게만 알리고, 고르지 않으면 지금처럼 알리지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act(scene());
  const live=async who=>(await f.staff[who]('/api/pulse-live')).data.notifications.filter(item=>item.projectId===o.id&&item.type==='draft_review_requested');
  assert.equal((await o.read('boss')).studio.request.draftNotify,true,'화면은 이 값이 있을 때만 단추를 둔다');
  const draft={action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'',kind:'script'};
  // 고르지 않은 때: 알림 없음
  await o.act(draft,{who:'boss'});
  assert.equal(o.events('draft_review_requested').length,0);assert.equal((await live('boss')).length,0);
  // 값은 true만 받는다
  for(const notify of [false,'1',1,null])await o.act({...draft,notify},{who:'boss',expected:400});
  // 고른 때: 대표 본인에게만
  const row=await o.act({...draft,notify:true},{who:'boss'});
  assert.equal(row.studio.request.pendingRound.byApprover,true);
  assert.deepEqual(o.events('draft_review_requested').map(event=>[event.audiences,event.actorId,event.selfNotify]),[[['approver'],f.boss.id,true]]);
  const [seen]=await live('boss'),mine=(await f.staff.boss(`/api/client-projects/${o.id}/news`)).data.items.find(item=>item.type==='draft_review_requested');
  assert.equal(seen.id,mine.id);
  assert.match(mine.href,/tab=desk/);assert.doesNotMatch(mine.text,/직원이/,'스스로 올린 판에도 맞는 글');
  assert.equal((await live('member')).length,0,'담당 직원에게는 가지 않는다');
  const customer=JSON.stringify(await o.room());assert.doesNotMatch(customer,/draft_review_requested|draftNotify|pendingRound|selfNotify/,'손님 보기에는 아무것도 없다');
  // 직원이 올린 판은 값을 보내도 지금까지와 같은 알림이다(올린 본인은 받지 않는다)
  const asked=await o.act({...draft,notify:true});
  assert.equal(asked.studio.request.pendingRound.notify,undefined);
  const last=o.events('draft_review_requested').at(-1);
  assert.deepEqual([last.audiences,last.selfNotify],[['owner','reviewer','approver'],undefined]);
  assert.ok((await live('boss')).some(item=>item.id===last.id));assert.equal((await live('member')).length,0);
});

test('대표가 알림으로 받아 두기로 한 판은 대표가 켜 둔 휴대폰까지 가고, 고르지 않은 판과 다른 직원의 휴대폰에는 가지 않는다',async t=>{
  const push=[],f=await fixture(t,{push}),o=await f.order();await o.act(scene());
  const device=who=>`https://fcm.googleapis.com/fcm/send/${who}`;
  for(const who of ['boss','member'])assert.equal((await f.staff[who]('/api/pulse-device-notifications',{body:{subscription:{endpoint:device(who)},label:who}})).status,201);
  const sent=async()=>{await f.app.deviceNotifications.tick();return push.splice(0).map(value=>value.endpoint??value.subscription?.endpoint);};await sent();
  const draft={action:'draft_submit',oneLine:'운동 끝 첫 모금',note:'',kind:'script'};
  await o.act(draft,{who:'boss'});assert.deepEqual(await sent(),[]);
  await o.act({...draft,notify:true},{who:'boss'});assert.deepEqual(await sent(),[device('boss')]);
});

test('대표 판정: 주인이 있으면 주인 한 명, 없으면 하나뿐인 활성 관리자, 관리자가 둘이거나 없으면 아무도 아니다',()=>{
  const users=new Map(),settings=new Map();
  const store={get:(kind,id)=>(kind==='users'?users:settings).get(id)??null,all:kind=>kind==='users'?[...users.values()]:[]};
  const add=(id,role,active=true)=>users.set(id,{id,role,active});
  assert.equal(draftApproverId(store),null,'관리자가 없으면 아무도 아니다');
  add('a','admin');add('m','member');
  assert.equal(draftApproverId(store),'a');
  add('b','admin');
  assert.equal(draftApproverId(store),null,'주인 없이 관리자가 둘이면 아무도 아니다(닫힌 채 실패)');
  settings.set('workspaceOwner',{userId:'b'});
  assert.equal(draftApproverId(store),'b','주인이 있으면 주인');
  users.set('b',{id:'b',role:'admin',active:false});
  assert.equal(draftApproverId(store),'a','주인이 쉬면 하나 남은 관리자');
});

test('영어 프로젝트: 보낸 판의 장면 번역은 보낼 때 굳혀, 보낸 뒤 장면과 번역을 고쳐도 손님은 보낸 판의 영어를 본다',()=>{
  const studio=emptyPulseStudio();
  studio.request={schemaVersion:1,number:'P-1',status:'confirmed',confirmedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyRequestAnswers(),modelChoice:'none',contactLocale:'en'},directionProposal:{round:1,status:'chosen',options:[]},files:[],asks:[],notes:[],rounds:[]};
  const sceneId=randomUUID();
  studio.scenes=[{id:sceneId,title:'첫 컷',description:'병을 따는 소리',narration:'',screenText:'',visibility:'customer',revision:1,duration:3}];
  const tr=(source,text)=>({sourceHash:sourceHash(source),sourceLocale:'ko',targetLocale:'en',text,status:'reviewed'});
  studio.translations={[`scene:${sceneId}:title`]:tr('첫 컷','First cut'),[`scene:${sceneId}:description`]:tr('병을 따는 소리','The bottle pops')};
  const row={id:'p1',studio,messages:[],versions:[],title:'합성',summary:'',terms:'',nextStep:''};
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장'},staff:true,stamp,locale:'en'}),err=>err.status===409,'한 문장 영어가 없으면 요청도 못 한다');
  applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장',translation:{oneLine:'One line'}},staff:true,stamp,locale:'en'});
  assert.deepEqual(studio.pendingDraft.scenes[0].tr,{title:'First cut',description:'The bottle pops',locale:'en'});
  applyRequestAction({studio,row,input:{action:'draft_release',pendingId:studio.pendingDraft.id},staff:true,reviewer:true,stamp:{...stamp,authorName:'대표'},locale:'en'});
  assert.equal(studio.translations['round:1:oneLine'].text,'One line','한 문장 번역은 승인할 때 판 번호 키로 들어간다');
  // 보낸 뒤 장면과 번역을 고친다
  studio.scenes=[{...studio.scenes[0],title:'고친 컷',description:'바뀐 소리',revision:2}];
  studio.translations={...studio.translations,[`scene:${sceneId}:title`]:tr('고친 컷','Edited cut'),[`scene:${sceneId}:description`]:tr('바뀐 소리','A new sound')};
  const sent=studio.request.rounds[0].scenes;
  const view=localizeCustomerProject({studio:{request:studio.request,scenes:sent.map(ref=>({...ref,visibility:'customer'}))}},{map:studio.translations,locale:'en',text:v=>v,producer:'P'});
  assert.equal(view.studio.request.rounds[0].scenes[0].title,'First cut');assert.equal(view.studio.request.rounds[0].scenes[0].description,'The bottle pops');
  assert.equal(view.studio.scenes[0].title,'First cut');assert.equal('tr' in view.studio.scenes[0],false,'굳힌 번역 칸은 손님 보기에 남기지 않는다');
  assert.equal(view.studio.request.rounds[0].oneLine,'One line');
  // 굳힌 번역은 그 언어로 볼 때만 쓰고, 어느 언어로 보든(한국어 포함) 손님 보기에서 뗀다(Fable 구현 검수 CB4)
  const cards=()=>({studio:{request:studio.request,scenes:sent.map(ref=>({...ref,visibility:'customer'}))}});
  const ja=localizeCustomerProject(cards(),{map:studio.translations,locale:'ja',text:v=>v,producer:'P'});
  assert.equal(ja.studio.scenes[0].title,'첫 컷','영어로 굳힌 번역을 일본어 손님에게 쓰지 않는다');assert.equal('tr' in ja.studio.scenes[0],false);assert.equal('tr' in ja.studio.request.rounds[0].scenes[0],false);
  const ko=localizeCustomerProject(cards(),{map:studio.translations,locale:'ko',text:v=>v,producer:'P'});
  assert.equal(ko.studio.scenes[0].title,'첫 컷');assert.equal('tr' in ko.studio.scenes[0],false);assert.equal('tr' in ko.studio.request.rounds[0].scenes[0],false);
  // 한국어로 요청한 뒤 손님 언어가 영어로 바뀌면, 굳힌 번역이 없는 판은 내보내지 않는다(카본 설계 검토 A3)
  applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'둘째 판'},staff:true,stamp,locale:'ko'});
  assert.equal(studio.pendingDraft.scenes[0].tr,undefined);
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'draft_release',pendingId:studio.pendingDraft.id},staff:true,reviewer:true,stamp,locale:'en'}),err=>err.status===409);
  assert.equal(studio.request.rounds.length,1);
});

// ── 화면(12-18): 데스크 단추 갈래 · 대표 검수 칸 · 검수 창 · 보드 줄 · 손님 1차안의 사본 읽기 ──
test('화면: 직원은 검수 요청, 대표는 검수하고 보내기, 돌려받은 판은 까닭과 다시 요청, 손님 1차안은 보낸 판의 사본을 그린다',async()=>{
  globalThis.location??=new URL('http://localhost/pulse-app/');
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const {deskModel,draftModel,staffBoard}=await import('./public/pulse-app/room-view.mjs');
  const {deskView}=await import('./public/pulse-app/desk-view.mjs');
  const {dialogContent}=await import('./public/pulse-app/views.mjs');
  const at=new Date(Date.now()-3600000).toISOString();
  const scenes=[{id:'s1',revision:2,duration:2.5,title:'운동 끝',description:'지금 설명',visibility:'customer'},{id:'s2',revision:1,duration:3,title:'첫 기포',description:'뚜껑을 딴다',narration:'톡.',visibility:'customer'}];
  const pending=(extra={})=>({id:'pd1',kind:'script',oneLine:'운동 끝 첫 모금',note:'세 컷으로 짰어요.',scenes:[{id:'s1',revision:1,title:'운동 끝',description:'올린 때 설명',duration:2.5},{id:'s2',revision:1,title:'첫 기포',description:'뚜껑을 딴다',narration:'톡.',duration:3}],submittedAt:at,submittedBy:'김담당',status:'waiting',...extra});
  const project=(request={},extra={})=>({id:'p1',title:'합성 탄산수',stage:'received',revision:3,versions:[],messages:[],requestFlow:true,...extra,
    studio:{assets:[],scenes,comments:[],sceneReviews:[],strategy:{revision:1,data:{},request:null,confirmation:null},feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:true,maxItems:20,nextNumber:1},
      request:{status:'confirmed',number:'P-1218-AB12',submittedAt:at,answers:{...emptyAnswers(),name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',modelChoice:'none'},files:[],asks:[],notes:[],rounds:[],directionProposal:{round:1,status:'chosen',options:[{id:'o1',name:'두 번',sentence:'',flow:[],why:''}],chosenId:'o1'},draftReview:true,...request}}});
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  // 대기 판 없음: 직원은 「1차안 검수 요청」, 대표는 「1차안 보내기」
  assert.match(desk(project()),/data-action="desk-send"><span>1차안 검수 요청/);
  assert.match(desk(project({},{draftReviewer:true})),/data-action="desk-send"><span>1차안 보내기/);
  // 서버가 검수 흐름을 모르면 옛 단추 그대로
  assert.match(desk(project({draftReview:undefined})),/data-action="desk-send"><span>1차안 보내기/);
  // 기다리는 판: 직원은 고쳐 올리기, 대표는 검수하고 보내기. 칸에 올린 사람과 고친 컷 수.
  const waiting=project({pendingRound:pending()});
  assert.match(desk(waiting),/data-action="desk-send" >검수 요청 고쳐 올리기/);assert.doesNotMatch(desk(waiting),/data-action="desk-review"/);
  assert.match(desk(waiting),/김담당님이 올렸어요\. 대표 확인을 기다려요/);assert.match(desk(waiting),/올린 뒤 고친 컷 1개/);
  const boss=project({pendingRound:pending()},{draftReviewer:true});
  assert.match(desk(boss),/data-action="desk-review"><span>검수하고 보내기/);
  // 휴대폰(12-19): 대표에게 기다리는 판이 있으면 제목 바로 아래에도 검수 단추를 두고, 좁은 화면에서 본문을 목록보다 먼저 세운다
  assert.match(desk(boss),/<h1>[^<]*<\/h1><section class="desk-now"[\s\S]*?data-action="desk-review"/);assert.match(desk(boss),/class="desk-grid is-review"/);
  assert.equal(desk(boss).split('data-action="desk-review"').length,3,'제목 아래와 단추 줄, 두 곳');
  for(const p of [waiting,project(),project({},{draftReviewer:true}),project({pendingRound:pending({status:'returned',returnNote:'줄여 주세요',returnedAt:at,returnedBy:'대표'})},{draftReviewer:true})])assert.doesNotMatch(desk(p),/desk-now|is-review/);
  assert.doesNotMatch(deskView({...deskModel(boss),queue:[],canEdit:false},{bar:false}),/desk-now|is-review/,'보기만 하는 사람에게는 없다');
  // 돌려받은 판: 까닭과 다시 요청
  const back=project({pendingRound:pending({status:'returned',returnNote:'2컷 대사를 줄여 주세요.',returnedBy:'양대표',returnedAt:at})});
  assert.match(desk(back),/돌려받았어요/);assert.match(desk(back),/양대표: 2컷 대사를 줄여 주세요\./);assert.match(desk(back),/고쳐서 다시 검수 요청/);
  // 보드 줄
  const line=p=>JSON.stringify(staffBoard([p]));
  assert.match(line(waiting),/대표 검수 대기/);assert.match(line(back),/대표가 돌려보냈어요/);
  // 검수 창: 손님 방 순서, 올린 때 모습, 고친 컷 표시, 승인 · 돌려보내기 단추, 손님 언어 번역
  const model=deskModel(boss);
  const review=dialogContent('desk-review',{pending:model.pending,round:1,tr:{locale:'en'}});
  const one=review.indexOf('1. 운동 끝'),two=review.indexOf('2. 첫 기포');assert.ok(one>=0&&two>one,'두 컷 제목이 화면 순서대로 있다(아스트라 GA10)');assert.match(review,/올린 때 설명/);assert.doesNotMatch(review,/지금 설명/);
  assert.match(review,/class="is-changed"/);assert.match(review,/value="release">승인하고 보내기/);assert.match(review,/value="return">돌려보내기/);assert.match(review,/name="pendingId" value="pd1"/);
  const en=deskModel(project({pendingRound:pending({translation:{oneLine:'First sip after the workout',note:''},scenes:[{id:'s1',revision:2,title:'운동 끝',description:'올린 때 설명',duration:2.5,tr:{title:'After the run',description:'A towel on the bench'}}]})},{draftReviewer:true})).pending;
  const enReview=dialogContent('desk-review',{pending:en,round:1,tr:{locale:'en'}});
  assert.match(enReview,/First sip after the workout/);assert.match(enReview,/After the run/);assert.match(enReview,/A towel on the bench/);
  // 기다리는 사이 손님이 앞 판에 답했으면 「다시 요청할 판」(Fable 구현 검수 CA6)
  const sentRound={round:1,kind:'script',oneLine:'첫 판',sentAt:at,scenes:pending().scenes};
  const stale=project({rounds:[{...sentRound,feedbackAt:at}],pendingRound:pending({basedOn:{round:1,feedbackAt:'',approvedAt:''}})});
  assert.match(line(stale),/손님 답 반영 뒤 다시 요청/);assert.match(desk(stale),/손님 답 반영해 다시 검수 요청/);assert.match(desk(stale),/손님에게 가지 않아요/);
  const staleBoss=project({rounds:[{...sentRound,feedbackAt:at}],pendingRound:pending({basedOn:{round:1,feedbackAt:'',approvedAt:''}})},{draftReviewer:true});
  assert.doesNotMatch(desk(staleBoss),/data-action="desk-review"/);assert.match(desk(staleBoss),/data-action="desk-send"><span>새 판 만들기/);
  const fresh=project({rounds:[sentRound],pendingRound:pending({basedOn:{round:1,feedbackAt:'',approvedAt:''}})},{draftReviewer:true});
  assert.match(desk(fresh),/data-action="desk-review"><span>검수하고 보내기/);
  // 승인할 대표가 정해져 있지 않으면 그렇게 알린다(Fable 구현 검수 CA9)
  assert.match(desk(project({pendingRound:pending()},{draftApproverSet:false})),/승인할 대표가 정해져 있지 않아/);
  // 대표의 보내기 창은 손님 화면 확인으로 이어진다(설계 2절 4항)
  assert.match(dialogContent('desk-send',{count:2,kind:'script',preview:true,oneLine:'a'}),/손님 화면으로 확인/);
  // 검수 창은 제목에 초점을 두고 연다 — 휴대폰에서 맨 아래 글칸부터 열리지 않게
  assert.match(dialogContent('desk-review',{pending:deskModel(boss).pending,round:1}),/<h2 id="dialog-title" tabindex="-1" autofocus>/);
  // 나중에 검수: 서버가 아는 때(later)의 대표 창에만 있고, 첫 제출 단추(엔터)는 지금 바로 검수하는 쪽이다
  const laterSend=dialogContent('desk-send',{count:2,kind:'script',preview:true,later:true,oneLine:'a'});
  assert.match(laterSend,/name="later" value="1" data-mutate>휴대폰으로 알림 받고 나중에 검수/);assert.ok(laterSend.indexOf('손님 화면으로 확인')<laterSend.indexOf('name="later"'));
  for(const extra of [{preview:true},{review:true,later:true},{later:true}])assert.doesNotMatch(dialogContent('desk-send',{count:2,kind:'script',oneLine:'a',...extra}),/name="later"/);
  // 보내기 창: 직원에게는 검수 요청 말
  assert.match(dialogContent('desk-send',{count:2,kind:'script',review:true,oneLine:'a'}),/대표에게 글 콘티 검수를 요청할까요\?[\s\S]*2컷을 올려요[\s\S]*대표 검수 요청/);
  assert.match(dialogContent('desk-send',{count:2,kind:'script',oneLine:'a'}),/고객에게 글 콘티를 보낼까요\?[\s\S]*고객에게 보내기/);
  // 손님 1차안: 보낸 판의 사본(올린 때 설명)을 그리고, 사본이 없는 옛 판만 지금 장면
  const sent=project({rounds:[{round:1,kind:'script',oneLine:'운동 끝 첫 모금',sentAt:at,scenes:pending().scenes}]});
  assert.deepEqual(draftModel(sent).cuts.map(cut=>cut.what),['올린 때 설명','뚜껑을 딴다']);
  const legacy=project({rounds:[{round:1,kind:'script',oneLine:'옛 판',sentAt:at,scenes:[{id:'s1',revision:2}]}]});
  assert.deepEqual(draftModel(legacy).cuts.map(cut=>cut.what),['지금 설명']);
});
