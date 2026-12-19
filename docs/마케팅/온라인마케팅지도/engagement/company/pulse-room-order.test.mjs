// 손님 방 차례의 전수 검사(2026-12-19): 판 보내기 · 의견 · 승인 · 결제(요청 · 확인 · 취소) · 시안 · 시안 승인 · 최종본 · 수령을 서버가 받아 주는 순서라면 모두 만들어 본다.
// 차례는 저장본의 때를 견주어 정한다(pulse-room-facts.mjs roomStateOf · 화면 짝 room-view.mjs roomState). 순서 하나를 빠뜨리면 손님에게 거꾸로 말하게 되므로,
// 일어난 일을 그때그때 적어 둔 답(expected)과 모든 순서에서 같은지 본다. 조건을 바꾸면 여기서 어긋난 순서가 그대로 찍힌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientWorkflowService} from './client-workflow.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {customerRoomFacts,roomStateOf} from './pulse-room-facts.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {roomModel,roomState} from './public/pulse-app/room-view.mjs';
import {previewApprovalState} from './public/pulse-app/production-context.mjs';

const T=n=>new Date(Date.UTC(2026,10,1,0,n)).toISOString();
const start=photo=>({photo,tick:0,rounds:[],versions:[],payment:null,approvedRound:null,approvedAt:'',scriptApprovedAt:'',receipt:false,stale:false});
const last=s=>s.rounds.at(-1),preview=s=>s.versions.findLast(v=>v.kind==='preview'),paid=s=>s.payment?.status==='confirmed';
const delivered=s=>{const at=s.versions.findLastIndex(v=>v.kind==='preview');return s.versions.some((v,i)=>v.kind==='final'&&i>at);};
const projectOf=s=>({id:'p',title:'합성',ownerName:'김하늘',stage:s.versions.length?'review':s.approvedAt?'producing':'received',versions:s.versions,messages:[],...(s.receipt&&delivered(s)?{closeout:{receipt:{confirmedAt:T(999)}}}:{}),
  studio:{scenes:[],sceneReviews:[],assets:[],request:{number:'S-1',status:'confirmed',submittedAt:T(0),confirmedAt:T(0),answers:{product:'합성',package:s.photo?'photo':'s15'},directionProposal:{status:'settled',round:1,options:[],at:T(0),answeredAt:T(0)},rounds:s.rounds,
    ...(s.payment?{payment:s.payment}:{}),...(s.approvedAt?{approvedAt:s.approvedAt,approvedRound:s.approvedRound}:{}),...(s.scriptApprovedAt?{scriptApprovedAt:s.scriptApprovedAt}:{})}}});
const sheet=s=>s.rounds.findLast(r=>r.kind==='images'&&r.approvedAt);
// 서버가 받아 주는 일만 한다(pulse-requests.mjs draftCheck · submit_draft_review · approve_draft · payment_* · client-projects.mjs nextVersion · customerAction · pulse-studio.mjs approve).
// stale은 저장본에 없는 답이다: 시안을 보낸 뒤 고친 판이 나가면 새 시안이 올 때까지 그 시안은 지난 판이다. 제작을 승인하기 전에 올린 시안은 제작을 시작하는 때 본다: 마지막 판이 그 시안보다 뒤에 나갔으면 지난 판이다(손님이 그 판보다 나중에 시안을 승인했으면 그 승인이 더 새 일이다).
const begin=(s,round,at)=>{s.approvedRound=round;s.approvedAt=at;const sent=last(s).sentAt,video=preview(s);if(video&&!delivered(s)&&sent>video.createdAt&&sent>(video.approvedAt||''))s.stale=true;};
const EVENTS={
  '글 콘티 보냄':{can:()=>true,go:(s,at)=>{s.rounds.push({round:s.rounds.length+1,kind:'script',oneLine:'한 줄',sentAt:at,scenes:[]});if(s.approvedAt&&preview(s)&&!delivered(s))s.stale=true;}},
  '장면 이미지 보냄':{can:s=>paid(s)||s.photo&&!sheet(s),go:(s,at)=>{s.rounds.push({round:s.rounds.length+1,kind:'images',oneLine:'한 줄',sentAt:at,scenes:[]});if(s.approvedAt&&preview(s)&&!delivered(s))s.stale=true;}},
  '의견 보냄':{can:s=>!!last(s)&&!last(s).approvedAt&&!last(s).feedbackAt,go:(s,at)=>{Object.assign(last(s),{feedbackAt:at,changes:1});}},
  '좋아요만 보냄':{can:s=>!!last(s)&&!last(s).approvedAt&&!last(s).feedbackAt,go:(s,at)=>{Object.assign(last(s),{feedbackAt:at,changes:0});}},
  '판 확인':{can:s=>!!last(s)&&!last(s).approvedAt&&!last(s).changes&&(last(s).kind==='script'||s.photo||paid(s)),go:(s,at)=>{last(s).approvedAt=at;if(last(s).kind==='script')s.scriptApprovedAt=at;else if(paid(s))begin(s,last(s).round,at);}},
  '결제 요청':{can:s=>!paid(s)&&s.payment?.status!=='requested',go:(s,at)=>{s.payment={status:'requested',requestedAt:at,amount:390000,guide:'신한 000-000'};}},
  '결제 확인':{can:s=>!paid(s),go:(s,at)=>{s.payment={status:'confirmed',confirmedAt:at,amount:390000};if(s.photo&&sheet(s)&&sheet(s).round>(s.approvedRound||0))begin(s,sheet(s).round,at);}},
  '결제 취소':{can:s=>!!s.payment&&s.payment.status!=='cancelled',go:(s,at)=>{s.payment={...s.payment,status:'cancelled',cancelledAt:at};}},
  '시안 올림':{can:paid,go:(s,at)=>{s.versions.push({id:'v'+(s.versions.length+1),kind:'preview',label:'시안',createdAt:at,approvedAt:null});s.stale=false;s.receipt=false;}},
  '시안 승인':{can:s=>buildCustomerPreviewApproval(projectOf(s)).canApprove,go:(s,at)=>{preview(s).approvedAt=at;}},
  '최종본 올림':{can:s=>paid(s)&&!!preview(s)?.approvedAt&&!delivered(s),go:(s,at)=>{s.versions.push({id:'f'+(s.versions.length+1),kind:'final',label:'최종본',createdAt:at,approvedPreviewId:preview(s).id,guide:'안내'});s.stale=false;}},
  '수령 확인':{can:s=>delivered(s)&&!s.receipt,go:s=>{s.receipt=true;}},
};
// 제작을 시작한 뒤의 차례를 일어난 일만으로 정한 답. 제작을 시작하기 전은 전부터 있던 규칙이라 화면과 서버가 같은지만 본다.
function expected(s){
  if(delivered(s))return s.receipt?'done':'deliver';
  if(!s.approvedAt)return null;
  if(preview(s)&&!s.stale)return 'review';
  if(!paid(s))return 'pay';
  const round=last(s);
  if(round.kind==='images'&&round.approvedAt)return 'make';
  if(round.approvedAt)return 'prepare-images';
  return round.feedbackAt?'revise':round.kind;
}
// 판과 시안은 몇 번이고 더 보낼 수 있다. 차례를 정하는 것이 같은 방은 한 방으로 보아 끝이 있게 한다: 마지막 판과 최근 시안의 꼴, 그 둘의 앞뒤,
// 제작을 승인한 판보다 뒤인지, 결제, 앞 납품이 있었는지. 더 지난 판과 시안은 차례에 쓰이지 않는다.
function key(s){
  const round=last(s),video=preview(s),after=at=>!round||!at?null:round.sentAt>at;
  return JSON.stringify([s.photo,s.payment?.status,!!s.approvedAt,!!s.scriptApprovedAt,s.stale,s.receipt&&delivered(s),delivered(s),s.versions.some(v=>v.kind==='final'),
    round&&[round.kind,!!round.approvedAt,!!round.feedbackAt,!!round.changes,Math.sign(round.round-(s.approvedRound||0))],s.rounds.some(r=>r.kind==='images'),!!sheet(s),(sheet(s)?.round||0)>(s.approvedRound||0),
    video&&[!!video.approvedAt,after(video.createdAt),after(video.approvedAt)]]);
}
function walk(photo){
  const first=start(photo),rooms=new Map([[key(first),{state:first,path:[],next:[]}]]),queue=[...rooms.values()];
  for(let at=0;at<queue.length;at++){
    const here=queue[at];
    for(const [name,event] of Object.entries(EVENTS)){
      if(!event.can(here.state))continue;
      const state=structuredClone(here.state);state.tick++;event.go(state,T(state.tick));
      const id=key(state);let room=rooms.get(id);
      if(!room){room={state,path:[...here.path,name],next:[]};rooms.set(id,room);queue.push(room);}
      here.next.push(room);
    }
  }
  return queue;
}

for(const photo of [false,true])test(`${photo?'사진':'영상'} 상품: 서버가 받아 주는 모든 순서에서 손님 방의 차례가 맞고, 화면 · 서버 · 승인 판정 · 담당자 일감이 같은 말을 한다`,async t=>{
  const rooms=walk(photo);assert.ok(rooms.length>100,String(rooms.length));
  const directory=await mkdtemp(join(tmpdir(),'synk-room-order-')),store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const owner=store.createUser({name:'담당',email:'owner@room-order.example',role:'member',teamId:'a'}),projects=createClientProjectsService({store}),workflow=createClientWorkflowService({store,clientProjects:projects});
  const base=projects.save(owner,{title:'합성',customerName:'합성 고객',summary:'시안'}).project,stored=store.get('clientProjects',base.id);
  const taskKinds=p=>{
    store.put('clientProjects',base.id,{...stored,stage:p.stage,versions:p.versions,studio:{...emptyPulseStudio(),...stored.studio,request:p.studio.request},...(p.closeout?{closeout:p.closeout}:{})});
    return workflow.workspace(owner).items.filter(item=>['client_request','customer_review','delivery'].includes(item.kind)).map(item=>item.kind==='client_request'?item.status==='seat'?'seat':item.id.split(':').at(-1):item.kind);
  };
  for(const {state,path} of rooms){
    const p=projectOf(state),where=path.join(' → '),server=roomStateOf(p),approval=buildCustomerPreviewApproval(p),screen=previewApprovalState(p),want=expected(state),facts=customerRoomFacts(p),model=roomModel(p);
    // 화면과 서버가 같다.
    assert.equal(roomState(p),server,where);assert.deepEqual([screen.status,screen.reason,screen.canApprove],[approval.status,approval.reason,approval.canApprove],where);
    if(want)assert.equal(server,want,where);
    // 시안을 승인할 수 있는 방은 「영상 확인」이고, 「영상 확인」인 방의 시안은 지난 판이 아니다.
    if(approval.canApprove)assert.equal(server,'review',where);
    if(server==='review')assert.notEqual(approval.status,'superseded',where);
    // 만드는 중이라고 하면 담당자가 시안을 올릴 수 있고, 판을 확인해 달라고 하면 손님이 확인할 수 있다.
    if(state.approvedAt&&server==='make')assert.ok(paid(state),where);
    if(['script','images'].includes(server)&&state.approvedAt)assert.ok(facts.turn==='you'&&EVENTS['판 확인'].can(state)&&model.reopened,where);
    // 손님 차례라고 하면 손님이 할 수 있는 일이 실제로 열려 있다(시안을 승인할 수 있거나, 결제 안내를 받았거나, 거둔 결제를 다시 부탁하거나, 확인할 판이 있거나, 받은 것을 확인할 수 있다).
    if(facts.turn==='you')assert.ok({review:approval.canApprove,pay:['requested','cancelled'].includes(state.payment?.status),script:EVENTS['판 확인'].can(state),images:EVENTS['판 확인'].can(state),deliver:!state.receipt}[server],where+' '+server);
    // 지난 시안은 첫 화면에 걸지 않는다.
    assert.equal(model.pastPreview,state.approvedAt?state.stale:model.pastPreview,where);
    // 담당자 일감은 한 번에 하나다. 납품한 뒤에는 없다.
    {const kinds=taskKinds(p);assert.equal(kinds.length,['deliver','done'].includes(server)?0:1,where+' '+JSON.stringify(kinds));if(server==='review')assert.equal(kinds[0],approval.status==='approved'?'delivery':'customer_review',where);}
  }
  // 막다른 방이 없다: 어느 방에서든 납품까지 갈 수 있다.
  const back=new Map(rooms.map(room=>[room,[]]));for(const room of rooms)for(const next of room.next)back.get(next).push(room);
  const reach=new Set(rooms.filter(room=>delivered(room.state))),queue=[...reach];
  for(const room of queue)for(const from of back.get(room))if(!reach.has(from)){reach.add(from);queue.push(from);}
  for(const room of rooms)assert.ok(reach.has(room),'막다른 방: '+room.path.join(' → '));
  t.diagnostic(`${rooms.length}개 방`);
});

// 전수 검사에 넣지 않은 두 길: 시안에 보낸 수정 의견(메시지)과 다시 확인하는 동안 담당자가 되묻는 것.
test('시안에 수정 의견을 보낸 뒤 고친 판이 오가도 차례와 승인 판정이 맞고, 다시 확인하는 동안의 되묻기는 답할 칸이 먼저 나온다',()=>{
  const run=(...names)=>{const s=start(false);for(const name of names){assert.ok(EVENTS[name].can(s),name);s.tick++;EVENTS[name].go(s,T(s.tick));}return s;};
  const said=[{id:'m1',author:'customer',action:'feedback',versionId:'v1',text:'색을 더 밝게',resolved:false}],see=(s,messages,asks)=>{const p=projectOf(s);p.messages=messages;if(asks)p.studio.request.asks=asks;const approval=buildCustomerPreviewApproval(p);assert.equal(roomState(p),roomStateOf(p));assert.equal(previewApprovalState(p).status,approval.status);return [roomStateOf(p),customerRoomFacts(p).turn,approval.status];};
  const made=['결제 확인','장면 이미지 보냄','판 확인','시안 올림'];
  assert.deepEqual(see(run(...made),said),['review','us','feedback_pending']);
  assert.deepEqual(see(run(...made,'장면 이미지 보냄'),said),['images','you','superseded']);
  assert.deepEqual(see(run(...made,'장면 이미지 보냄','판 확인'),said),['make','us','superseded']);
  const again=run(...made,'장면 이미지 보냄','판 확인','시안 올림');
  assert.deepEqual(see(again,said),['review','us','team_review'],'새 시안은 담당자가 의견 반영을 확인한 뒤에 승인한다');
  assert.deepEqual(see(again,[{...said[0],workflow:{status:'waiting_customer',resultVersionId:'v2'}}]),['review','you','ready']);
  const ask=[{id:'a1',status:'open',question:'로고 파일이 있을까요?',at:T(90)}];
  assert.deepEqual(see(run(...made,'장면 이미지 보냄'),[],ask),['ask','you','superseded']);
  assert.deepEqual(see(run(...made,'장면 이미지 보냄','판 확인'),[],ask),['make','us','superseded']);
});
