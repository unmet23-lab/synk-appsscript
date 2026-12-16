import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientWorkflowService} from './client-workflow.mjs';
import {buildClientCloseout,clientDeliveryIdentity} from './client-closeout.mjs';
import {appendClientNotificationEvents} from './client-notifications.mjs';
import {askSlot,applyRequestAction} from './pulse-requests.mjs';
import {applyAddonAction,addonEvents,addonToday,addonCheckDue,ADDON_CHECK_DAYS} from './pulse-addons.mjs';
import {buildSceneRequests,closeSceneRequestsByRound} from './client-scene-requests.mjs';
import {pulseMailMoment} from './pulse-mail.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {deskChecks,deskModel,roomModel} from './public/pulse-app/room-view.mjs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';

// 195판: 손님 한 명을 의뢰부터 추가 서비스까지 걸어 본 점검에서 나온 납품 뒤 흠(P1-2 · P1-3 · P2-5)을 막는다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const AT='2026-12-07T16:30:00.000Z';   // 한국 시각 12월 8일 새벽
const staffStamp={author:'staff',authorId:'u1',authorName:'합성 담당자',at:AT},customerStamp={author:'customer',authorId:'customer',authorName:'합성 고객',at:AT};
const refuses=(fn,pattern,status=400)=>assert.throws(fn,error=>error.status===status&&pattern.test(error.message));
const later=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);

test('되묻기가 물은 칸(P1-2): 칸 이름이 든 물음은 그 칸으로, 담당자가 고른 칸은 그대로, 칸을 모르는 물음은 칸 없이',()=>{
  assert.equal(askSlot({label:'로고 파일'},{kind:'food'}),'logo');
  assert.equal(askSlot({label:'로고 파일을 다시 보내 주세요'},{kind:'food'}),'logo');
  assert.equal(askSlot({label:'제품 정면 사진 한 장 더'},{kind:'food'}),'front');
  assert.equal(askSlot({label:'라벨 파일'},{kind:'food'}),'label');
  assert.equal(askSlot({label:'매장 대표 메뉴 사진'},{kind:'place'}),'menu');
  assert.equal(askSlot({label:'영수증 사진'},{kind:'food'}),'');
  assert.equal(askSlot({label:'아무 말',slot:'label'},{kind:'food'}),'label','담당자가 고른 칸');
  assert.equal(askSlot({label:'로고 파일',slot:'etc'},{kind:'food'}),'logo','기타는 고른 칸으로 치지 않는다');
  assert.equal(askSlot({label:'로고 파일',slot:'없는 칸'},{kind:'food'}),'logo');
});

test('되묻기 답 파일(P1-2): 기타로 들어온 답 파일은 물은 칸으로 옮기고, 방의 「받은 자료」와 직원 점검이 그 칸을 찬 것으로 본다',()=>{
  const file={id:'f-logo',slot:'etc',fileName:'logo.png',mimeType:'image/png',byteSize:10,at:AT},kept={id:'f-front',slot:'front',fileName:'front.png',mimeType:'image/png',byteSize:10,at:AT};
  const studio={...emptyPulseStudio(),assets:[{...file,author:'customer'},{...kept,author:'customer'}],request:{schemaVersion:1,number:'P-1208-ABCD',status:'confirmed',submittedAt:AT,confirmedAt:AT,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[file,kept],asks:[],notes:[],rounds:[]}};
  const row={id:'p1',intake:{files:[{...file},{...kept}]}};
  const room=()=>({id:'p1',title:'오미톡',ownerName:'김하늘',stage:'planning',versions:[],messages:[],requestFlow:true,studio:{...studio,scenes:[],strategy:{revision:1,data:{}}}});
  const got=()=>roomModel(room()).brief.find(([key])=>key==='받은 자료')[1];
  assert.match(got(),/아직 없음: .*로고 파일/);assert.ok(deskChecks(room()).some(check=>check.label==='로고 파일이 없어요'));
  applyRequestAction({studio,row,input:{action:'request_ask',items:[{label:'로고 파일',why:'끝 화면에 얹어요'},{label:'출시일이 확정인가요?'}]},staff:true,stamp:staffStamp});
  const [ask,plain]=studio.request.asks;assert.equal(ask.slot,'logo');assert.equal(Object.hasOwn(plain,'slot'),false);
  applyRequestAction({studio,row,input:{action:'request_answer',askId:ask.id,text:'',fileId:'f-logo'},staff:false,stamp:customerStamp});
  assert.equal(studio.request.files.find(item=>item.id==='f-logo').slot,'logo');assert.equal(studio.assets.find(item=>item.id==='f-logo').slot,'logo');assert.equal(row.intake.files.find(item=>item.id==='f-logo').slot,'logo');
  assert.equal(studio.request.files.find(item=>item.id==='f-front').slot,'front','다른 파일은 그대로');
  assert.doesNotMatch(got(),/로고 파일/);assert.ok(deskChecks(room()).some(check=>check.ok&&check.label==='로고 파일 1개를 받았어요'));
  // 이미 칸을 달고 온 답 파일(새 화면은 물은 칸을 함께 보낸다)은 옮기지 않는다.
  applyRequestAction({studio,row,input:{action:'request_answer',askId:plain.id,text:'',fileId:'f-front'},staff:false,stamp:customerStamp});
  assert.equal(studio.request.files.find(item=>item.id==='f-front').slot,'front');
});

test('직원 보기 자료(P1-2): 손님이 올린 그림은 「받은 자료」로, 저희가 올린 그림은 따로 둔다',()=>{
  const p={id:'p1',title:'오미톡',stage:'planning',versions:[],messages:[],requestFlow:true,studio:{assets:[{id:'a1',mimeType:'image/png',fileName:'logo.png',url:'/api/x/a1',author:'customer',slot:'logo'},{id:'a2',mimeType:'image/png',fileName:'scene.png',url:'/api/x/a2',author:'staff'}],scenes:[],strategy:{revision:1,data:{}},request:{status:'confirmed',number:'P-1208-ABCD',submittedAt:AT,confirmedAt:AT,answers:{...emptyAnswers(),name:'오미톡',kind:'food'},files:[],asks:[],notes:[],rounds:[]}}};
  const desk=deskModel(p);
  assert.deepEqual([desk.files.length,desk.staffFiles.length],[1,1]);
});

test('판 전체 승인(P2-5): 그 판에 든 장면의 열린 수정 요청이 함께 닫히고 직원 일감에서 빠진다. 판에 없는 장면의 요청은 남는다',async t=>{
  const f=await storeFixture(t,'2026-12-02T03:00:00.000Z');
  const scenes=[{id:'sa',revision:2,title:'첫 컷',description:'캔을 딴다',visibility:'customer'},{id:'sb',revision:1,title:'둘째 컷',description:'마신다',visibility:'customer'}];
  const review=(id,sceneId)=>({id,sceneId,sceneRevision:1,title:'컷',status:'changes',text:'손을 더 가까이',author:'customer',at:'2026-12-01T01:00:00.000Z',round:1});
  const rounds=[{round:1,kind:'script',oneLine:'한 문장',note:'',sentAt:'2026-12-01T00:00:00.000Z',by:'담당',scenes:[{id:'sa',revision:1},{id:'sb',revision:1}],feedbackAt:'2026-12-01T01:00:00.000Z',changes:2},{round:2,kind:'script',oneLine:'한 문장',note:'',sentAt:'2026-12-02T00:00:00.000Z',by:'담당',scenes:[{id:'sa',revision:2}]}];
  const row=f.put({studio:{...emptyPulseStudio(),scenes,sceneReviews:[review('ra','sa'),review('rb','sb')],request:{schemaVersion:1,number:'P-1201-ABCD',status:'confirmed',confirmedAt:'2026-12-01T00:00:00.000Z',answers:{kind:'food',name:'오미톡'},files:[],asks:[],notes:[],rounds}}});
  const sceneItems=()=>f.workflow.workspace(f.owner).items.filter(item=>item.kind==='scene_request').map(item=>item.id.split(':').at(-1)).sort();
  assert.deepEqual(sceneItems(),['ra','rb']);
  const stored=f.store.get('clientProjects',row.id),studio=structuredClone(stored.studio),next={...stored};
  applyRequestAction({studio,row:next,input:{action:'approve_draft',round:2},staff:false,stamp:{...customerStamp,at:'2026-12-02T03:00:00.000Z'}});
  f.store.put('clientProjects',row.id,{...next,studio});
  assert.deepEqual(sceneItems(),['rb'],'승인한 판에 든 장면의 요청만 닫힌다');
  const report=buildSceneRequests(f.store.get('clientProjects',row.id),{userId:f.owner.id,canEdit:true});
  const closed=report.items.find(item=>item.id==='ra');assert.equal(closed.status,'done');assert.equal(closed.reason,'고객이 2판 전체를 승인해 닫혔어요.');
  assert.ok(closed.actions.some(action=>action.action==='reopen'),'담당자는 다시 열 수 있다');
  const workflows=f.store.get('clientProjects',row.id).sceneRequestWorkflows;assert.equal(workflows.ra.action,'customer_round_approval');assert.equal(workflows.ra.history.at(-1).actor,'customer');
  // 닫을 것이 없으면 그대로 돌려준다. 장면 목록이 없거나 빈 판은 어느 장면이 들었는지 모르니 보낸 때와 상관없이 아무 요청도 닫지 않는다(195 검수 GA6).
  const after=f.store.get('clientProjects',row.id);
  assert.equal(closeSceneRequestsByRound(after,rounds[1],{at:'2026-12-02T04:00:00.000Z'}),after.sceneRequestWorkflows);
  const legacy={...after,sceneRequestWorkflows:undefined};
  assert.equal(closeSceneRequestsByRound(legacy,{round:3,sentAt:'2026-12-01T00:30:00.000Z'},{at:'2026-12-02T04:00:00.000Z'}),undefined,'판을 보낸 뒤에 남긴 요청은 닫지 않는다');
  assert.equal(closeSceneRequestsByRound(legacy,{round:3,sentAt:'2026-12-03T00:00:00.000Z'},{at:'2026-12-03T01:00:00.000Z'}),undefined,'장면 목록이 없는 옛 판은 보내기 전에 남긴 요청도 닫지 않는다');
  // 장면 이미지 판(사진 상품의 결제 전 승인)도 같다. 승인이 막히면(취소 · 환불 안내를 확인하지 않음) 아무것도 닫지 않는다.
  const images=rounds.map(item=>({...item,kind:'images'})),photo=f.put({studio:{...emptyPulseStudio(),scenes,sceneReviews:[review('pa','sa'),review('pb','sb')],request:{schemaVersion:1,number:'P-1201-EFGH',status:'confirmed',confirmedAt:'2026-12-01T00:00:00.000Z',answers:{kind:'food',name:'오미톡',package:'photo'},files:[],asks:[],notes:[],rounds:images}}});
  // 195 검수 GB8: 막힌 승인이 저장을 건너뛰어도 넘겨받은 프로젝트와 의뢰서를 먼저 바꿨는지는 그 사본으로 본다.
  let attempt=null;
  const approve=input=>{const current=f.store.get('clientProjects',photo.id),draft=structuredClone(current.studio),moved={...current};attempt={draft,moved};applyRequestAction({studio:draft,row:moved,input:{action:'approve_draft',round:2,...input},staff:false,stamp:{...customerStamp,at:'2026-12-02T03:00:00.000Z'}});f.store.put('clientProjects',photo.id,{...moved,studio:draft});return moved;};
  refuses(()=>approve({}),/취소 · 환불 안내/);
  assert.equal(f.store.get('clientProjects',photo.id).sceneRequestWorkflows,undefined);
  assert.equal(Object.hasOwn(attempt.moved,'sceneRequestWorkflows'),false,'막힌 승인은 장면 요청을 먼저 닫지 않는다');
  assert.deepEqual(attempt.draft.request.rounds.map(item=>item.approvedAt??null),[null,null],'막힌 승인은 판에 승인 표시도 남기지 않는다');
  const approved=approve({terms:true});assert.equal(approved.sceneRequestWorkflows.pa.action,'customer_round_approval');assert.equal(Object.hasOwn(approved.sceneRequestWorkflows,'pb'),false);
});

// 195 검수 GA6: 장면 목록이 없는 옛 판이나 장면이 빈 판을 승인해도 보낸 때만으로 다른 장면의 요청을 닫지 않는다(요청 시각이 없어도 같다).
test('판 전체 승인(GA6): 장면 목록이 없거나 빈 판의 승인은 어떤 장면 요청도 닫지 않는다',()=>{
  const scenes=[{id:'sa',revision:1,title:'첫 컷',description:'캔을 딴다',visibility:'customer'},{id:'sb',revision:1,title:'둘째 컷',description:'마신다',visibility:'customer'}];
  const review=(id,sceneId,at)=>({id,sceneId,sceneRevision:1,title:'컷',status:'changes',text:'손을 더 가까이',author:'customer',...(at?{at}:{}),round:1});
  // 장면 B의 수정 요청이 12월 1일에 생기고, B가 들지 않은 옛 판이 12월 2일에 나갔다.
  const row={id:'p1',ownerId:'u1',stage:'planning',studio:{scenes,sceneReviews:[review('rb','sb','2026-12-01T01:00:00.000Z'),review('rn','sa')]}};
  for(const round of [{round:2,sentAt:'2026-12-02T00:00:00.000Z'},{round:2,sentAt:'2026-12-02T00:00:00.000Z',scenes:[]}]){
    assert.equal(closeSceneRequestsByRound(row,round,{at:'2026-12-02T03:00:00.000Z'}),undefined,JSON.stringify(round));
  }
  assert.deepEqual(buildSceneRequests(row,{canEdit:true}).items.map(item=>[item.id,item.status]),[['rb','open'],['rn','open']]);
  // 장면 목록이 있는 판은 그대로 그 장면의 요청만 닫는다.
  assert.deepEqual(Object.keys(closeSceneRequestsByRound(row,{round:2,sentAt:'2026-12-02T00:00:00.000Z',scenes:[{id:'sb',revision:1}]},{at:'2026-12-02T03:00:00.000Z'})),['rb']);
});

// 195 검수 GA8: 기록이 꽉 찬(100줄) 열린 요청도 그 장면이 든 판을 승인하면 닫힌다. 가장 오래된 기록 한 줄을 덜고 닫힌 기록을 남겨 100줄을 넘지 않는다.
test('판 전체 승인(GA8): 기록이 100줄인 열린 요청도 판 승인으로 닫히고 기록은 100줄을 지킨다',()=>{
  const scenes=[{id:'sa',revision:2,title:'첫 컷',description:'캔을 딴다',visibility:'customer'}];
  const review={id:'ra',sceneId:'sa',sceneRevision:1,title:'컷',status:'changes',text:'손을 더 가까이',author:'customer',at:'2026-12-01T01:00:00.000Z',round:1};
  const history=Array.from({length:100},(_,index)=>({action:index%2?'reopen':'start',actor:'u1',at:'2026-12-01T02:00:00.000Z',note:String(index)}));
  const row={id:'p1',ownerId:'u1',stage:'producing',studio:{scenes,sceneReviews:[review]},sceneRequestWorkflows:{ra:{status:'in_progress',action:'start',actor:'u1',updatedAt:'2026-12-01T02:00:00.000Z',note:'',history}}};
  assert.equal(buildSceneRequests(row,{canEdit:true}).items[0].status,'in_progress');
  const closed=closeSceneRequestsByRound(row,{round:2,sentAt:'2026-12-02T00:00:00.000Z',scenes:[{id:'sa',revision:2}]},{at:'2026-12-02T03:00:00.000Z'});
  assert.equal(closed?.ra?.status,'done','승인으로 닫힌다');
  assert.equal(closed.ra.history.length,100,'기록은 100줄을 넘지 않는다');
  assert.deepEqual([closed.ra.history[0].note,closed.ra.history.at(-1).action],['1','customer_round_approval'],'가장 오래된 한 줄을 덜고 닫힌 기록을 남긴다');
  assert.equal(buildSceneRequests({...row,sceneRequestWorkflows:closed},{canEdit:true}).items[0].status,'done');
  assert.equal(row.sceneRequestWorkflows.ra.history.length,100,'넘겨받은 기록은 바꾸지 않는다');
});

test('숫자 볼 날(P1-3): 판매 추적 · 월간 점검을 진행으로 바꾸면 한 달 뒤가 잡히고, 담당자가 고칠 수 있으며, 다른 추가 서비스에는 잡지 않는다',()=>{
  const studio={},row={stage:'delivered',versions:[{id:'v1',kind:'final'}]};
  const run=(input,staff=false,at=AT)=>applyAddonAction({studio,row,input,staff,stamp:{...(staff?staffStamp:customerStamp),at}});
  const find=addonId=>studio.addons.requests.find(item=>item.addonId===addonId);
  run({action:'addon_request',addonId:'sales-tracking',note:'',storeUrl:''});run({action:'addon_request',addonId:'detail-boost',note:'',storeUrl:''});run({action:'addon_request',addonId:'monthly-hooks',note:'',storeUrl:''});
  const today=addonToday(AT);assert.equal(today,'2026-12-08','한국 날짜로 센다');
  let before=structuredClone(studio);
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',staffNote:'',amount:0},true);
  assert.equal(find('sales-tracking').checkDate,later(today,ADDON_CHECK_DAYS));assert.equal(find('sales-tracking').checkDate,'2027-01-07');
  assert.deepEqual(addonEvents(before,studio).map(event=>[event.kind,event.statusChanged]),[['active',true]]);
  before=structuredClone(studio);
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2026-12-20'},true);
  assert.equal(find('sales-tracking').checkDate,'2026-12-20');
  assert.deepEqual(addonEvents(before,studio).map(event=>[event.kind,event.statusChanged]),[['active',false]],'날만 바꾼 저장은 상태가 바뀐 것이 아니다');
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2026-02-30'},true),/달력에 있는 날/);
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2026-12-01'},true),/오늘부터 1년 안/);
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2028-01-01'},true),/오늘부터 1년 안/);
  // 지난 날을 그대로 둔 채 메모만 고쳐 저장하는 것은 막지 않는다.
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2026-12-20',staffNote:'숫자 정리 중이에요.'},true,'2026-12-25T03:00:00.000Z');
  assert.equal(find('sales-tracking').checkDate,'2026-12-20');
  refuses(()=>run({action:'addon_update',requestId:find('detail-boost').id,status:'reviewing',checkDate:'2026-12-20'},true),/판매 추적과 월간 점검에만/);
  run({action:'addon_update',requestId:find('detail-boost').id,status:'active',amount:150000},true);assert.equal(Object.hasOwn(find('detail-boost'),'checkDate'),false);
  run({action:'addon_update',requestId:find('monthly-hooks').id,status:'active',amount:390000},true);assert.equal(find('monthly-hooks').checkDate,'2027-01-07');
});

// 195 검수 GB3 · GB5: 검토 중에 잡아 둔 날이 지난 뒤 처음 진행으로 바꾸면 지난 날을 굳히지 않고 시작한 날부터 한 달 뒤로 다시 잡는다. 1년 상한은 달력의 같은 날까지다.
test('숫자 볼 날(GB3 · GB5): 처음 진행으로 바꿀 때 지난 날은 다시 잡고, 「오늘부터 1년 안」은 달력으로 센다',()=>{
  const studio={},row={stage:'delivered',versions:[{id:'v1',kind:'final'}]};
  const run=(input,at=AT)=>{const staff=input.action!=='addon_request';return applyAddonAction({studio,row,input,staff,stamp:{...(staff?staffStamp:customerStamp),at}});};
  const find=addonId=>studio.addons.requests.find(item=>item.addonId===addonId);
  run({action:'addon_request',addonId:'monthly-hooks',note:'',storeUrl:''});run({action:'addon_request',addonId:'sales-tracking',note:'',storeUrl:''});
  // 12월 8일 검토 중에 12월 10일을 잡아 두고 12월 15일에 처음 진행으로 바꾼다(직원 칸은 잡아 둔 날을 그대로 다시 보낸다).
  run({action:'addon_update',requestId:find('monthly-hooks').id,status:'reviewing',checkDate:'2026-12-10'});
  assert.equal(find('monthly-hooks').checkDate,'2026-12-10');
  const started='2026-12-15T03:00:00.000Z';
  run({action:'addon_update',requestId:find('monthly-hooks').id,status:'active',amount:390000,checkDate:'2026-12-10'},started);
  assert.equal(find('monthly-hooks').checkDate,later('2026-12-15',ADDON_CHECK_DAYS),'지난 날은 시작한 날부터 한 달 뒤로');
  assert.equal(addonCheckDue(find('monthly-hooks'),addonToday(started)),false,'시작한 날에 바로 기한 지난 일감이 되지 않는다');
  // 아직 오지 않은 날을 잡아 두었으면 처음 진행으로 바꿀 때도 그 날을 지킨다.
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'reviewing',checkDate:'2026-12-20',amount:0});
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',amount:0,checkDate:'2026-12-20'},started);
  assert.equal(find('sales-tracking').checkDate,'2026-12-20');
  // 1년 상한(GB5): 12월 8일에는 다음 해 12월 8일까지 고를 수 있고 12월 9일은 넘는다.
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2027-12-08'});
  assert.equal(find('sales-tracking').checkDate,'2027-12-08');
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2027-12-09'}),/오늘부터 1년 안/);
  // 윤년을 지나는 1년은 366일이다(2027년 3월 1일에서 2028년 3월 1일까지).
  const march='2027-03-01T03:00:00.000Z';
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2028-03-01'},march);
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2028-03-02'},march),/오늘부터 1년 안/);
  // 윤날에는 다음 해 2월 28일까지(그 해에는 2월 29일이 없다).
  const leap='2028-02-29T03:00:00.000Z';
  run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2029-02-28'},leap);
  refuses(()=>run({action:'addon_update',requestId:find('sales-tracking').id,status:'active',checkDate:'2029-03-01'},leap),/오늘부터 1년 안/);
});

test('추가 서비스 알림(P1-3 · P2-8): 진행 상태가 바뀐 저장만 손님 알림에 상태를 싣고, 그 알림만 메일 순간이 된다',()=>{
  const item=(status,extra={})=>({id:'ad-1',addonId:'sales-tracking',name:'무료 판매 추적 세팅',status,note:'',amount:0,staffNote:'',at:AT,trail:[],...extra});
  const history=(id,action)=>({id,action:`PULSE 제작 ${action}`,actor:'u1',at:AT});
  const step=(beforeItem,afterItem)=>{const previous={id:'p1',revision:3,history:[history('h1','addon_update')],studio:{addons:{requests:[beforeItem]}}};return appendClientNotificationEvents(previous,{...previous,revision:4,updatedAt:AT,history:[...previous.history,history('h2','addon_update')],studio:{addons:{requests:[afterItem]}}}).notificationEvents.filter(event=>event.type==='addon_updated');};
  const started=step(item('reviewing'),item('active',{checkDate:'2027-01-07'}));
  assert.equal(started.length,1);assert.equal(started[0].addonStatus,'active');assert.deepEqual(started[0].audiences,['customer']);
  const moved=step(item('active',{checkDate:'2027-01-07'}),item('active',{checkDate:'2027-01-14'}));
  assert.equal(moved.length,1);assert.equal(Object.hasOwn(moved[0],'addonStatus'),false);
  assert.equal(pulseMailMoment(null,started[0]),'addon_updated');assert.equal(pulseMailMoment(null,moved[0]),null);
});

test('추가 서비스 일감과 마감(P1-3): 요청 · 검토 · 견적 · 진행 · 숫자 볼 날마다 담당자 일감이 서고, 열린 요청이 있으면 마감할 차례가 아니다',async t=>{
  const f=await storeFixture(t,'2026-12-08T03:00:00.000Z');
  const add=(id,addonId,status,extra={})=>({id,addonId,name:addonId,status,note:'',storeUrl:'',amount:0,staffNote:'',at:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',trail:[],...extra});
  const requests=[add('a1','detail-boost','sent',{note:'상단 보강 부탁해요'}),add('a2','influencer-spread','reviewing'),add('a3','goods-print-kit','quoted',{staffNote:'견적 보내 드렸어요.'}),add('a4','sales-tracking','active',{checkDate:'2026-12-08'}),add('a5','monthly-hooks','active',{checkDate:'2026-12-20'}),add('a6','cs-sticker-pack','done')];
  const row=f.put(f.delivered({studio:{...emptyPulseStudio(),addons:{schemaVersion:1,requests}}}));
  const items=()=>f.workflow.workspace(f.owner).items.filter(item=>item.projectId===row.id);
  const addons=()=>Object.fromEntries(items().filter(item=>item.kind==='client_addon').map(item=>[item.id.split(':').at(-1),[item.group,item.title.split(' · ')[0],item.statusLabel,item.dueDate]]));
  assert.deepEqual(addons(),{
    a1:['reply','추가 서비스 요청이 왔어요','새 요청',''],
    a2:['next','추가 서비스를 검토하고 있어요','검토 중',''],
    a3:['waiting','추가 서비스 안내에 고객 답을 기다려요','고객 차례',''],
    a4:['next','판매 숫자를 볼 날이에요','오늘 숫자 보기','2026-12-08'],
    a5:['waiting','추가 서비스 진행 중','진행 중','2026-12-20'],
  },'끝난 요청에는 일감이 없다');
  const a5=items().find(item=>item.id.endsWith(':a5'));assert.equal(a5.text,'다음에 숫자 볼 날은 12월 20일이에요.');assert.equal(new URL(a5.href,'https://company.example').searchParams.get('tab'),'results');
  assert.equal(items().find(item=>item.id.endsWith(':a1')).text,'상단 보강 부탁해요');
  f.at('2026-12-09T03:00:00.000Z');assert.equal(addons().a4[2],'숫자 볼 날 지남');
  // 마감: 받았다고 했어도 열린 추가 서비스가 있으면 「마감할 차례」가 아니다.
  let closeout=buildClientCloseout(f.store.get('clientProjects',row.id),{now:f.now()});
  assert.equal(closeout.canClose,false);assert.equal(closeout.pendingAddons,5);
  assert.deepEqual(closeout.checks.find(check=>check.id==='addons'),{id:'addons',label:'추가 서비스',status:'missing',text:'진행 중인 추가 서비스가 5개 있어요. 끝내거나 닫은 뒤 마감해 주세요.'});
  assert.ok(!items().some(item=>item.kind==='client_closeout'));
  const stored=f.store.get('clientProjects',row.id);
  f.store.put('clientProjects',row.id,{...stored,studio:{...stored.studio,addons:{schemaVersion:1,requests:requests.map(item=>({...item,status:item.status==='sent'?'closed':'done'}))}}});
  closeout=buildClientCloseout(f.store.get('clientProjects',row.id),{now:f.now()});
  assert.equal(closeout.canClose,true);assert.equal(closeout.checks.find(check=>check.id==='addons').text,'진행 중인 추가 서비스가 없어요.');
  assert.ok(items().some(item=>item.kind==='client_closeout'),'다 끝내면 마감할 차례');
  assert.ok(!items().some(item=>item.kind==='client_addon'));
  // 추가 서비스를 한 번도 요청하지 않은 프로젝트에는 칸이 서지 않는다(옛 마감 기록이 그대로 맞는다).
  const plain=f.put(f.delivered({}));
  assert.equal(buildClientCloseout(f.store.get('clientProjects',plain.id),{now:f.now()}).checks.some(check=>check.id==='addons'),false);
});

test('서버 끝까지(P1-2 · P1-3): 답 파일이 물은 칸에 들고 직원 보기에 손님 자료로 보이며, 추가 서비스 시작은 숫자 볼 날과 함께 손님 알림 · 메일 순간이 된다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-followthrough-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const admin=app.store.createUser({name:'담당자',email:'owner@pulse-followthrough.test',role:'admin'}),token=app.store.mint('session',admin.id,{csrfToken:'staff-csrf'},120);
  const json=async response=>{const text=await response.text();try{return {status:response.status,data:JSON.parse(text),headers:response.headers};}catch{return {status:response.status,data:null,headers:response.headers};}};
  const staff=(path,body)=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}).then(json);
  const customer=jar=>(path,{body,raw,headers={},csrf=''}={})=>fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{...(jar.cookie?{Cookie:jar.cookie}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}).then(async response=>{const cookies=response.headers.getSetCookie?.()||[];if(cookies.length)jar.cookie=[...new Map([...(jar.cookie||'').split('; ').filter(Boolean).map(pair=>pair.split('=')),...cookies.map(line=>line.split(';')[0].split('='))]).entries()].filter(([,value])=>value).map(([name,value])=>`${name}=${value}`).join('; ');return json(response);});
  const open=async projectId=>{const row=app.store.get('clientProjects',projectId),invite=app.clientProjects.invite(admin,projectId,{revision:row.revision}).invite,jar={},call=customer(jar);const opened=await call('/pulse/api/open',{body:{invite}});assert.equal(opened.status,200,JSON.stringify(opened.data));return {call,csrf:opened.data.csrf};};

  // P1-2: 담당자가 로고를 묻고, 손님이 옛 화면처럼 칸 없이(기타) 올린 파일로 답한다.
  const made=app.clientProjects.save(admin,{title:'합성 음료 광고',customerName:'합성 가게',stage:'planning',ownerId:admin.id}).project,stored=app.store.get('clientProjects',made.id);
  app.store.put('clientProjects',made.id,{...stored,studio:{...emptyPulseStudio(),request:{schemaVersion:1,number:'P-1216-ABCD',status:'confirmed',submittedAt:new Date().toISOString(),confirmedAt:new Date().toISOString(),answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],notes:[],rounds:[]}}});
  let view=(await staff('/api/client-projects/'+made.id+'/studio')).data.project;
  const asked=await staff('/api/client-projects/'+made.id+'/studio',{revision:view.revision,action:'request_ask',items:[{label:'로고 파일',why:'끝 화면에 얹어요'}]});assert.equal(asked.status,200,JSON.stringify(asked.data));
  assert.equal(asked.data.project.studio.request.asks[0].slot,'logo');
  const room=await open(made.id);let state=(await room.call('/pulse/api/project')).data;
  const askId=state.project.studio.request.asks[0].id;assert.equal(state.project.studio.request.asks[0].slot,'logo','손님 화면도 물은 칸을 안다(답 칸이 그 칸으로 올린다)');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const file=await room.call('/pulse/api/studio/request-file',{raw:png,csrf:room.csrf,headers:{'Content-Type':'image/png','X-File-Name':'logo.png','X-Request-Slot':'etc'}});assert.equal(file.status,201,JSON.stringify(file.data));
  const answered=await room.call('/pulse/api/studio',{body:{revision:file.data.project.revision,action:'request_answer',askId,text:'',fileId:file.data.file.id},csrf:room.csrf});assert.equal(answered.status,200,JSON.stringify(answered.data));
  view=(await staff('/api/client-projects/'+made.id+'/studio')).data.project;
  assert.equal(view.studio.request.files.find(item=>item.id===file.data.file.id).slot,'logo');
  const asset=view.studio.assets.find(item=>item.id===file.data.file.id);
  assert.equal(asset.author,'customer');assert.equal(asset.slot,'logo');
  assert.equal(deskModel(view).files.some(item=>item.src.includes(asset.id)),true,'직원 화면은 손님 로고를 받은 자료에 둔다');
  const customerAssets=(await room.call('/pulse/api/project')).data.project.studio.assets||[];
  assert.ok(customerAssets.every(item=>!Object.hasOwn(item,'author')),'손님 보기에는 올린 사람 칸을 내리지 않는다');

  // P1-3 · P2-8: 손님이 판매 추적을 요청하고 담당자가 진행으로 바꾼다.
  const shop=app.clientProjects.save(admin,{title:'합성 영상 광고',customerName:'합성 가게',stage:'producing',ownerId:admin.id}).project;
  const buyer=await open(shop.id);state=(await buyer.call('/pulse/api/project')).data;
  const requested=await buyer.call('/pulse/api/studio',{body:{action:'addon_request',revision:state.project.revision,addonId:'sales-tracking',note:'',storeUrl:'https://smartstore.naver.com/synth-shop'},csrf:buyer.csrf});assert.equal(requested.status,200,JSON.stringify(requested.data));
  const requestId=requested.data.project.studio.addons.requests[0].id;
  const started=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:requested.data.project.revision,requestId,status:'active',staffNote:'세팅을 시작했어요.',amount:0});assert.equal(started.status,200,JSON.stringify(started.data));
  const checkDate=started.data.project.studio.addons.requests[0].checkDate;assert.equal(checkDate,later(addonToday(new Date().toISOString()),ADDON_CHECK_DAYS));
  const bad=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:started.data.project.revision,requestId,status:'active',checkDate:'2026-13-01'});assert.equal(bad.status,400);assert.match(bad.data.error||bad.data.message||JSON.stringify(bad.data),/달력에 있는 날/);
  const moved=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:started.data.project.revision,requestId,status:'active',checkDate:later(checkDate,7)});assert.equal(moved.status,200,JSON.stringify(moved.data));
  const live=(await buyer.call('/pulse/api/live')).data,notes=(live.notifications||[]).filter(item=>item.type==='addon_updated');
  assert.equal(notes.length,2,JSON.stringify(live.notifications));
  assert.deepEqual(notes.map(item=>item.addonStatus??null).sort(),['active',null]);
  assert.deepEqual(notes.map(item=>pulseMailMoment(null,item)).sort(),['addon_updated',null],'상태가 바뀐 저장만 메일 순간');
  const room2=(await buyer.call('/pulse/api/project')).data.project.studio.addons.requests[0];assert.equal(room2.checkDate,later(checkDate,7),'손님 방에도 숫자 볼 날이 내려간다');
});

async function storeFixture(t,start){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-followthrough-store-'));const store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  let now=start;const clock=()=>now;
  const owner=store.createUser({name:'담당',email:'owner@followthrough.test',role:'member',teamId:'a'});
  const projects=createClientProjectsService({store,clock}),workflow=createClientWorkflowService({store,clientProjects:projects,clock});
  const put=(patch={})=>{const row=projects.save(owner,{title:'합성 프로젝트',customerName:'합성 고객',summary:'합성'}).project,stored=store.get('clientProjects',row.id),next={...stored,...patch};if(next.stage==='delivered'&&next.versions?.length)next.deliveryReceipts=[{id:randomUUID(),actor:'customer',deliveryKey:clientDeliveryIdentity(next).deliveryKey,confirmedAt:'2026-12-03T00:00:00.000Z'}];store.put('clientProjects',row.id,next);return next;};
  // 받았다고 한 납품 하나(승인한 시안 + 그 시안에 묶인 최종본 — 수령 확인은 put이 단다).
  const delivered=patch=>{const preview={id:randomUUID(),kind:'preview',label:'시안',url:'https://example.test/p.mp4',createdAt:'2026-12-01T00:00:00.000Z',approvedAt:'2026-12-01T01:00:00.000Z'},final={id:randomUUID(),kind:'final',label:'최종본',url:'https://example.test/f.mp4',createdAt:'2026-12-02T00:00:00.000Z',approvedPreviewId:preview.id,guide:'안내'};return {stage:'delivered',versions:[preview,final],messages:[],...patch};};
  return {store,owner,projects,workflow,put,delivered,at:value=>{now=value;},now:()=>now};
}
