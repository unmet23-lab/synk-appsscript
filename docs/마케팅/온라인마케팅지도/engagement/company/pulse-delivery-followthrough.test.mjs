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
import {applyAddonAction,addonEvents,addonToday,addonCheckDue,addonCheckDate,addonRequestsView,ADDON_CHECK_DAYS} from './pulse-addons.mjs';
import {buildSceneRequests,closeSceneRequestsByRound,applySceneRequestAction} from './client-scene-requests.mjs';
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
  assert.equal(askSlot({label:'로고 파일',slot:'etc'},{kind:'food'}),'etc','담당자가 기타를 골랐으면 기타다(195 핵심 검수 GD2)');
  assert.equal(askSlot({label:'로고 파일',slot:'없는 칸'},{kind:'food'}),'logo');
  // 195 핵심 검수 GD1: 칸 이름의 한 갈래가 다른 칸에도 나오면 그 갈래로 고르지 않는다. 패션의 「로고」는 「원단 · 로고 · 디테일 사진」이 아니라 로고 칸이다.
  for(const [kind,label,slot] of [['fashion','브랜드 로고 원본(.ai)을 보내 주세요','logo'],['fashion','로고 소리','sound'],['fashion','원단 사진','detail'],['place','로고 파일','logo'],['place','서비스 사진',''],['app','로고 원본','logo'],['brand','로고','logo']])assert.equal(askSlot({label},{kind}),slot,kind+' '+label);
  // 두 칸을 함께 물으면 어느 칸의 파일이 올지 모른다.
  for(const [kind,label] of [['food','로고와 라벨 파일'],['food','제품 정면 사진과 로고 파일'],['brand','브랜드 가이드와 로고']])assert.equal(askSlot({label},{kind}),'',kind+' '+label);
  // 다시 검수 GA3: 같은 칸의 이름이 둘 걸려도 다른 칸 이름이 함께 있으면 칸을 정하지 않는다(디테일 사진 · 원단과 로고).
  for(const [kind,label] of [['fashion','원단 디테일 사진과 브랜드 로고 원본(.ai)을 보내 주세요'],['fashion','로고 원본이랑 원단 사진 부탁드려요']])assert.equal(askSlot({label},{kind}),'',kind+' '+label);
  // 다시 검수 GA2: 다른 말 속에 든 「로고」 두 글자(가로고 · 세로고)로는 로고 칸을 고르지 않는다. 낱말로 쓴 로고는 그대로 로고 칸이다.
  for(const label of ['보내 주신 건 가로고, 세로로 된 것도 부탁드려요.','세로고 가로고 둘 다 있으면 좋아요'])assert.equal(askSlot({label},{kind:'food'}),'',label);
  for(const label of ['(로고) 원본 파일','BI로고 원본','로고만 다시 보내 주세요'])assert.equal(askSlot({label},{kind:'food'}),'logo',label);
  // 두 번째 다시 검수 GA1 · GA2: 디테일 사진과 붙여 쓴 「브랜드로고」를 함께 물으면 두 칸이라 디테일 칸으로 정하지 않는다.
  for(const [kind,label] of [['fashion','디테일 사진과 브랜드로고 원본(.ai)을 보내 주세요'],['fashion','원단 사진이랑 브랜드로고 파일 부탁드려요']])assert.equal(askSlot({label},{kind}),'',kind+' '+label);
  for(const [kind,label,slot] of [['fashion','디테일 사진 다시 보내 주세요','detail'],['fashion','원단 · 로고 · 디테일 사진','detail']])assert.equal(askSlot({label},{kind}),slot,kind+' '+label);
  // 세 번째 다시 검수 뒤 Fable 설계 검토(닫힌 목록): 칸 이름이 꾸미는 말이나 다른 낱말의 일부로 쓰였으면 정하지 않는다. 모두 기타 칸에 남아 담당자가 옮긴다.
  for(const [kind,label] of [['food','로고가 잘 보이는 제품 사진 한 장 더 부탁드려요'],['food','로고 없는 제품 사진'],['food','라벨이 잘 보이는 제품 사진'],['food','내용물이 보이게 찍은 정면 사진'],['beauty','뚜껑 옆면에 적힌 성분표 사진'],
    ['food','로고 색상 코드를 알려 주세요'],['food','로고송 파일'],['food','로고타입 말고 심볼만'],['food','가로고 파일'],['fashion','옷에 달린 로고를 가까이 찍은 사진 부탁드려요'],['fashion','로고 사진'],['fashion','원단 혼용률 표기 라벨 사진'],['fashion','응원단 명단을 보내 주세요'],
    ['place','공간 도면 파일'],['place','간판 로고 사진'],['place','대표 메뉴 가격표'],['app','쓰는 순서대로 화면 캡처'],['brand','지난 광고에 쓰신 배경 음악 파일을 보내 주세요'],['brand','브랜드 로고 음악'],['food','로고 제품 사진'],['food','자사로고 원본'],['fashion','로고사진'],['food','로고도안 파일']])assert.equal(askSlot({label},{kind}),'',kind+' '+label);
  // 이음말 없이 쉼표나 띄어쓰기로 두 칸을 함께 물어도 정하지 않는다.
  for(const label of ['로고 파일, 라벨 파일','라벨 / 로고','옆면 사진 로고 파일'])assert.equal(askSlot({label},{kind:'food'}),'',label);
  // 칸 이름 앞의 꾸밈말, 조사, 요청하는 말, 영문과 숫자만 남으면 그 칸이다.
  for(const [kind,label,slot] of [['food','로고파일 좀 보내 주세요','logo'],['food','로고 파일이요','logo'],['food','로고 파일 png로','logo'],['food','라벨사진 한장 더','label'],['fashion','브랜드로고 원본만 다시 보내 주세요','logo'],['food','회사 로고 원본 파일 부탁드립니다','logo'],['food','로고 파일 2개 보내 주세요','logo'],['food','PNG 로고 파일','logo'],['food','로고 사진','logo'],['food','옆면 사진 한 장 더 부탁드려요','side']])assert.equal(askSlot({label},{kind}),slot,kind+' '+label);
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
  // 이미 칸을 달고 온 답 파일(새 화면은 물은 칸을 함께 보낸다)은 칸을 묻는 물음의 답이어도 옮기지 않는다. 칸이 없는 물음의 답도 그대로다.
  applyRequestAction({studio,row,input:{action:'request_ask',items:[{label:'로고 파일 원본',why:'흰 끝 화면에 얹어요'}]},staff:true,stamp:staffStamp});
  const again=studio.request.asks.at(-1);assert.equal(again.slot,'logo');
  for(const askId of [again.id,plain.id]){applyRequestAction({studio,row,input:{action:'request_answer',askId,text:'',fileId:'f-front'},staff:false,stamp:customerStamp});assert.equal(studio.request.files.find(item=>item.id==='f-front').slot,'front',askId);assert.equal(studio.assets.find(item=>item.id==='f-front').slot,'front',askId);}
  // 담당자가 「그 밖에 보낼 자료」를 골라 물은 것의 답은 그 칸에 그대로 둔다: 물음 글에 「로고」가 있어도 로고를 받은 것이 되지 않는다(195 핵심 검수 GD2).
  studio.request={...studio.request,files:[...studio.request.files,{...file,id:'f-extra',fileName:'extra.png'}]};studio.assets.push({...file,id:'f-extra',author:'customer'});row.intake.files.push({...file,id:'f-extra'});
  applyRequestAction({studio,row,input:{action:'request_ask',items:[{label:'로고가 들어간 매장 간판 사진',slot:'etc'}]},staff:true,stamp:staffStamp});const extra=studio.request.asks.at(-1);assert.equal(extra.slot,'etc');
  applyRequestAction({studio,row,input:{action:'request_answer',askId:extra.id,text:'',fileId:'f-extra'},staff:false,stamp:customerStamp});
  for(const list of [studio.request.files,studio.assets,row.intake.files])assert.equal(list.find(item=>item.id==='f-extra').slot,'etc');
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
  // 담당자 홈은 text를 손님 말로 보인다. 손님이 쓴 글은 text에, 지금 할 일을 설명하는 글은 guide에 둔다.
  const asked=f.workflow.workspace(f.owner).items.find(item=>item.id.endsWith(':ra'));assert.deepEqual([asked.text,asked.guide],['손을 더 가까이','고객이 장면에 남긴 수정 요청이에요.']);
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
  assert.equal(buildSceneRequests(row,{canEdit:true}).items[0].status,'in_progress');const before=structuredClone(row);
  const closed=closeSceneRequestsByRound(row,{round:2,sentAt:'2026-12-02T00:00:00.000Z',scenes:[{id:'sa',revision:2}]},{at:'2026-12-02T03:00:00.000Z'});
  assert.equal(closed?.ra?.status,'done','승인으로 닫힌다');
  assert.equal(closed.ra.history.length,100,'기록은 100줄을 넘지 않는다');
  assert.deepEqual([closed.ra.history[0].note,closed.ra.history.at(-1).action],['1','customer_round_approval'],'가장 오래된 한 줄을 덜고 닫힌 기록을 남긴다');
  assert.equal(buildSceneRequests({...row,sceneRequestWorkflows:closed},{canEdit:true}).items[0].status,'done');
  assert.deepEqual(row,before,'넘겨받은 프로젝트는 한 글자도 바꾸지 않는다');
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
    a4:['next','판매 숫자를 볼 날이에요','숫자 볼 날','2026-12-08'],
    a5:['waiting','추가 서비스 진행 중','진행 중','2026-12-20'],
  },'끝난 요청에는 일감이 없다');
  const a5=items().find(item=>item.id.endsWith(':a5'));assert.equal(a5.guide,'다음에 숫자 볼 날은 12월 20일이에요.');const open=new URL(a5.appHref,'https://company.example'),room=new URL(a5.href,'https://company.example');
  assert.deepEqual([open.pathname,open.searchParams.get('project'),open.searchParams.get('tab')],['/pulse-app/',row.id,'results'],'앱에서 여는 화면');
  assert.deepEqual([room.pathname,room.searchParams.get('section'),room.searchParams.get('project')],['/','clients',row.id],'홈과 비서 추천이 받는 고객 관리 주소');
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
  assert.ok(customerAssets.some(item=>item.id===asset.id),'손님이 올린 파일은 손님 보기에도 있다');
  assert.ok(customerAssets.every(item=>!Object.hasOwn(item,'author')),'손님 보기에는 올린 사람 칸을 내리지 않는다');

  // P1-3 · P2-8: 손님이 판매 추적을 요청하고 담당자가 진행으로 바꾼다.
  const shop=app.clientProjects.save(admin,{title:'합성 영상 광고',customerName:'합성 가게',stage:'producing',ownerId:admin.id}).project;
  const buyer=await open(shop.id);state=(await buyer.call('/pulse/api/project')).data;
  const requested=await buyer.call('/pulse/api/studio',{body:{action:'addon_request',revision:state.project.revision,addonId:'sales-tracking',note:'',storeUrl:'https://smartstore.naver.com/synth-shop'},csrf:buyer.csrf});assert.equal(requested.status,200,JSON.stringify(requested.data));
  const requestId=requested.data.project.studio.addons.requests[0].id;
  const started=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:requested.data.project.revision,requestId,status:'active',staffNote:'세팅을 시작했어요.',amount:0});assert.equal(started.status,200,JSON.stringify(started.data));
  const begun=started.data.project.studio.addons.requests[0],checkDate=begun.checkDate;assert.ok(Number.isFinite(Date.parse(begun.startedAt)));assert.equal(checkDate,later(addonToday(begun.startedAt),ADDON_CHECK_DAYS),'서버가 적은 시작 시각부터 센다');
  const addonNotes=async()=>((await buyer.call('/pulse/api/live')).data.notifications||[]).filter(item=>item.type==='addon_updated');
  const first=await addonNotes();assert.equal(first.length,1,JSON.stringify(first));assert.deepEqual([first[0].addonStatus,pulseMailMoment(null,first[0])],['active','addon_updated'],'시작 알림은 메일 순간이다');
  const bad=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:started.data.project.revision,requestId,status:'active',checkDate:'2026-13-01'});assert.equal(bad.status,400);assert.match(bad.data.error||bad.data.message||JSON.stringify(bad.data),/달력에 있는 날/);
  const moved=await staff(`/api/client-projects/${shop.id}/studio`,{action:'addon_update',revision:started.data.project.revision,requestId,status:'active',checkDate:later(checkDate,7)});assert.equal(moved.status,200,JSON.stringify(moved.data));
  const notes=await addonNotes();assert.equal(notes.length,2,JSON.stringify(notes));
  const still=notes.find(item=>item.id===first[0].id),dated=notes.find(item=>item.id!==first[0].id);
  assert.deepEqual([still.addonStatus,pulseMailMoment(null,still)],['active','addon_updated'],'시작 알림은 그대로다');
  assert.deepEqual([dated.addonStatus??null,pulseMailMoment(null,dated)],[null,null],'날만 고친 저장은 앱 알림만이고 메일 순간이 아니다');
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

// 195 재검수 GB4: 담당자가 남긴 메모는 손님이 판을 승인한 기록의 글로 옮겨 적히지 않는다(손님은 여기에 메모를 쓰지 않는다).
// 195 재검수 GB3: 기록이 100줄로 꽉 찬 요청에는 눌러도 늘 막히는 단추를 내놓지 않고 까닭을 적는다.
test('판 전체 승인(재검수 GB3 · GB4): 손님의 승인 기록에 담당자 메모가 붙지 않고, 기록이 꽉 찬 요청은 단추 대신 까닭을 보인다',()=>{
  const scenes=[{id:'sa',revision:2,title:'첫 컷',description:'캔을 딴다',visibility:'customer'}],round={round:2,sentAt:'2026-12-02T00:00:00.000Z',scenes:[{id:'sa',revision:2}]},at='2026-12-02T03:00:00.000Z';
  const review={id:'ra',sceneId:'sa',sceneRevision:1,title:'컷',status:'changes',text:'손을 더 가까이',author:'customer',at:'2026-12-01T01:00:00.000Z',round:1};
  const row=lines=>({id:'p1',ownerId:'u1',stage:'producing',studio:{scenes,sceneReviews:[review]},sceneRequestWorkflows:{ra:{status:'in_progress',action:'start',actor:'u1',updatedAt:'2026-12-01T02:00:00.000Z',note:'검토자 확인 필요',history:Array.from({length:lines},()=>({action:'start',actor:'u1',at:'2026-12-01T02:00:00.000Z',note:'검토자 확인 필요'}))}}});
  const closed=lines=>{const before=row(lines);return {...before,sceneRequestWorkflows:closeSceneRequestsByRound(before,round,{at})};},seen=value=>buildSceneRequests(value,{userId:'u1',canEdit:true}).items[0];
  const reopen=value=>applySceneRequestAction(value,{action:'reopen',revision:1,requestId:'ra'},{actor:'u1',at,canEdit:true});
  const short=closed(3),last=short.sceneRequestWorkflows.ra.history.at(-1);
  assert.deepEqual([last.action,last.actor,last.note],['customer_round_approval','customer','']);assert.equal(short.sceneRequestWorkflows.ra.history[0].note,'검토자 확인 필요','담당자 줄의 메모는 그대로다');
  assert.deepEqual(seen(short).actions.map(action=>action.action),['reopen']);assert.equal(reopen(short).ra.status,'open');
  // 99줄이던 요청은 승인으로 100줄이 된다. 다시 열 자리가 없으니 단추를 내놓지 않는다.
  for(const lines of [99,100]){
    const full=closed(lines),item=seen(full);assert.equal(full.sceneRequestWorkflows.ra.history.length,100);assert.equal(item.status,'done');
    assert.deepEqual(item.actions,[],lines+'줄');assert.equal(item.reason,'고객이 2판 전체를 승인해 닫혔어요. 이 요청의 기록이 100개예요. 새 요청으로 이어 주세요.');
    refuses(()=>reopen(full),/기록이 100개/,409);
  }
  assert.deepEqual(seen(closed(98)).actions.map(action=>action.action),['reopen'],'한 줄이라도 남으면 다시 열 수 있다');
  // 고치는 중에 기록이 꽉 찬 요청도 같다: 단추가 없으면 제출할 수 있다고도 하지 않는다(195 핵심 검수 아르곤 A2).
  assert.deepEqual([seen(row(99)).canSubmit,seen(row(99)).actions.map(action=>action.action)],[true,['submit']]);assert.deepEqual([seen(row(100)).canSubmit,seen(row(100)).actions],[false,[]]);
  refuses(()=>applySceneRequestAction(row(100),{action:'submit',revision:1,requestId:'ra',sceneRevision:2,confirmed:true},{actor:'u1',at,canEdit:true}),/기록이 100개/,409);
  // 검토만 하는 사람(195 셋째 검수 GA2): 기록이 꽉 차 통과와 되돌리기 단추가 사라진 까닭이 검토자에게도 보인다.
  const reviewed=lines=>{const base={...row(lines),reviewerId:'u2'};return {...base,sceneRequestWorkflows:applySceneRequestAction(base,{action:'submit',revision:1,requestId:'ra',sceneRevision:2,confirmed:true},{actor:'u1',at,canEdit:true})};},asReviewer=value=>buildSceneRequests(value,{userId:'u2',canReview:true}).items[0];
  assert.deepEqual(asReviewer(reviewed(98)).actions.map(action=>action.action),['accept','request_changes']);
  const fullReview=asReviewer(reviewed(99));assert.equal(fullReview.status,'review');assert.deepEqual(fullReview.actions,[]);assert.equal(fullReview.reason,'검토자가 고친 장면을 봐야 해요. 이 요청의 기록이 100개예요. 새 요청으로 이어 주세요.');
  assert.equal(buildSceneRequests(reviewed(99),{userId:'u3'}).items[0].reason,'검토자가 고친 장면을 봐야 해요.','보기만 하는 사람에게는 할 일을 말하지 않는다');
});

// 195 재검수 GC4: 숫자 볼 날이라는 칸이 생기기 전에 시작한 판매 추적 · 월간 점검에는 날이 없다. 시작한 날부터 한 달 뒤로 보고, 조회와 저장이 같은 날을 쓴다.
test('숫자 볼 날(재검수 GC4): 날이 없는 옛 진행 요청은 시작한 날부터 한 달 뒤로 보고, 메모만 고쳐 저장해도 오늘부터 다시 세지 않는다',async t=>{
  const old=(extra={})=>({id:randomUUID(),addonId:'sales-tracking',name:'무료 판매 추적 세팅',status:'active',note:'',storeUrl:'',amount:0,staffNote:'',at:'2026-12-01T03:00:00.000Z',updatedAt:'2026-12-07T03:00:00.000Z',startedAt:'2026-12-07T03:00:00.000Z',trail:[{kind:'sent',at:'2026-12-01T03:00:00.000Z',by:'customer'},{kind:'active',at:'2026-12-07T03:00:00.000Z',by:'staff'}],...extra});
  const item=old();assert.equal(addonCheckDate(item),'2027-01-06');assert.equal(addonCheckDue(item,'2027-01-05'),false);assert.equal(addonCheckDue(item,'2027-01-06'),true);
  assert.equal(addonCheckDate(old({startedAt:undefined})),'2027-01-06','시작한 때가 없으면 기록의 첫 진행 줄');
  // 옛 기록은 진행 줄이 kind가 아니라 status에만 적혀 있기도 하다(195 핵심 검수 GB1).
  assert.equal(addonCheckDate(old({startedAt:undefined,trail:[{status:'sent',at:'2026-12-01T03:00:00.000Z'},{status:'active',at:'2026-12-07T03:00:00.000Z'}]})),'2027-01-06');
  assert.equal(addonCheckDate(old({checkDate:'2026-12-20'})),'2026-12-20','잡아 둔 날이 먼저다');
  for(const other of [old({startedAt:undefined,trail:[]}),old({addonId:'detail-boost'}),old({status:'quoted'}),old({status:'done'}),null])assert.equal(addonCheckDate(other),'');
  // 직원 칸과 손님 방에도 같은 날이 선다.
  const studio={addons:{schemaVersion:1,requests:[item]}};
  for(const staff of [true,false])assert.equal(addonRequestsView(studio,{staff}).requests[0].checkDate,'2027-01-06',staff?'직원':'손님');
  assert.equal(Object.hasOwn(item,'checkDate'),false,'보기만으로 저장 기록을 바꾸지 않는다');
  // 12월 16일에 메모만 고쳐 저장해도 저장한 날부터 다시 세지 않고, 날이 바뀐 것으로 알리지 않는다.
  const before=structuredClone(studio),row={stage:'delivered',versions:[{id:'v1',kind:'final'}]},save=input=>applyAddonAction({studio,row,input:{action:'addon_update',requestId:item.id,status:'active',...input},staff:true,stamp:{...staffStamp,at:'2026-12-16T03:00:00.000Z'}});
  save({});assert.equal(studio.addons.requests[0].checkDate,'2027-01-06');assert.deepEqual(addonEvents(before,studio),[],'아무것도 바뀌지 않은 저장');
  save({staffNote:'숫자 정리 중이에요.'});assert.equal(studio.addons.requests[0].checkDate,'2027-01-06');
  // 시작한 때를 적지 않은 옛 요청은 저장할 때 저장한 날이 아니라 기록의 첫 진행 시각을 시작한 때로 적는다.
  const bare=old({startedAt:undefined,trail:[{status:'sent',at:'2026-12-01T03:00:00.000Z'},{status:'active',at:'2026-12-07T03:00:00.000Z'}]});studio.addons.requests=[bare];
  applyAddonAction({studio,row,input:{action:'addon_update',requestId:bare.id,status:'active',staffNote:'메모만 고침'},staff:true,stamp:{...staffStamp,at:'2026-12-16T03:00:00.000Z'}});
  assert.deepEqual([studio.addons.requests[0].startedAt,studio.addons.requests[0].checkDate],['2026-12-07T03:00:00.000Z','2027-01-06']);
  // 담당자 일감도 그 날에 올라온다.
  const f=await storeFixture(t,'2027-01-05T03:00:00.000Z'),project=f.put(f.delivered({studio:{...emptyPulseStudio(),addons:{schemaVersion:1,requests:[old()]}}}));
  const task=()=>f.workflow.workspace(f.owner).items.find(entry=>entry.projectId===project.id&&entry.kind==='client_addon');
  assert.deepEqual([task().group,task().dueDate],['waiting','2027-01-06']);f.at('2027-01-06T03:00:00.000Z');assert.deepEqual([task().group,task().statusLabel],['next','숫자 볼 날']);
});
