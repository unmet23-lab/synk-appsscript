import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAutoReplyRoom} from '../renderer/office-auto-reply-room.mjs';
import {createOfficeRoom} from '../renderer/office-room.mjs';

import {createMiniWindow,MiniEvent} from './fixtures/mini-dom.mjs';
import {createFeatureKit} from '../renderer/office-feature-kit.mjs';
import {mailBriefParts} from '../renderer/office-mail-brief-view.mjs';

async function panel(t) {
  const provider={id:'gmail',address:'first@example.test',configured:true,connected:true};
  const brief={only:true,on:true,providers:[provider,{...provider,id:'outlook',address:'second@example.test'}],connected:true};
  const calls=[],state={fail:false};
  const room=createAutoReplyRoom({changed(){},api:{
    async featureSnapshot(){
      if(state.fail)return {ok:false,code:'MAIL_NETWORK'};
      return {ok:true,brief:structuredClone(brief),list:{mail:{rules:[]},sns:{rules:[]}},drafts:[]};
    },
    async connectMail(id){
      calls.push(['connect',id]);
      if(state.reject)return {ok:false,code:state.reject};
      if(state.keep)return {ok:true,preserved:true,address:provider.address};
      brief.report=null;brief.on=false;
      const target=brief.providers.find(p=>p.id===id);target.connected=true;target.address=id+'@example.test';
      return {ok:true,address:target.address};
    },
    async disconnectMail(id){calls.push(id);return {ok:true};},
    async featureAction(_feature,_dept,action,args){
      calls.push([action,args]);
      if(action==='mail-brief-note'&&state.save)return state.save(args);
      return {ok:true};
    }
  }});
  t.after(()=>room.dispose());
  room.open('oper01');
  await new Promise(r=>setImmediate(r));
  return {brief,provider,room,state,calls,disconnect:arg=>room.handle({act:'ar-brief-disconnect',arg})};
}
test('해제 확인 취소, 다른 제공자와 연결 변경 뒤에는 해제할 수 없다',async t=>{
  const {room,calls,provider,disconnect}=await panel(t);
  await disconnect('ask:gmail');await disconnect('no');
  await disconnect('yes:gmail');await disconnect('gmail');
  await disconnect('ask:gmail');await disconnect('yes:outlook');
  await disconnect('ask:gmail');provider.address='changed@example.test';await room.reload();
  await disconnect('yes:gmail');
  assert.deepEqual(calls,[]);
  await disconnect('ask:gmail');await disconnect('yes:gmail');
  assert.deepEqual(calls,['gmail']);
});
test('다시 연결이 필요할 때도 예약은 끌 수 있고 성공 뒤 조회에 실패해도 꺼진 상태가 남는다',async t=>{
  const {room,calls,brief,state}=await panel(t);
  brief.providers.forEach(p=>p.reconnect=true);await room.reload();state.fail=true;
  await room.handle({act:'ar-brief-schedule'});
  assert.deepEqual(calls,[['mail-brief-schedule',{on:false}]]);
  assert.equal(room.scene(null,{deptName:'운영부'}).brief.on,false);
  await room.handle({act:'ar-brief-schedule'});
  assert.equal(calls.length,1);
});

test('연결 거절과 두 번째 메일함 연결을 구분하고 메일 읽기 권한만 안내한다',async t=>{
  const {room,brief,state,calls}=await panel(t);
  const connect=arg=>room.handle({act:'ar-brief-connect',arg});
  const show=()=>room.scene(null,{deptName:'운영부'});
  state.reject='MAIL_CHANGED';await connect('gmail');
  assert.equal(show().brief.on,true);
  assert.doesNotMatch(show().briefNotice,/계정이 바뀌었습니다|변경되었습니다/);
  assert.match(show().briefNotice,/기존|같은 계정|원래/);
  state.reject='MAIL_SCOPE';await connect('gmail');
  assert.match(show().briefNotice,/읽기|읽을/);assert.doesNotMatch(show().briefNotice,/발송/);
  state.reject=null;
  Object.assign(brief.providers[1],{connected:false,address:''});await room.reload();
  await connect('outlook');
  assert.equal(show().brief.on,false);
  assert.match(show().briefNotice,/정기 보고/);
  assert.deepEqual(calls,[['connect','gmail'],['connect','gmail'],['connect','outlook']]);
});
test('기본 선택에서 시험을 빼고 조회 결과가 없을 때도 이전 할 일을 열어 처리한다',async t=>{
  const {room,brief,calls}=await panel(t);
  const show=()=>room.scene(null,{deptName:'운영부'});
  const testItem={status:'시험 메일',subject:'테스트',id:'sample',canDraft:true};
  const pending={id:'task',subject:'등록 요청',kind:'직접 처리',carried:true,done:false};
  brief.report={items:[testItem,{status:'답장 필요',id:'live'}],followups:[pending]};
  await room.reload();
  assert.equal(show().briefId,'live');
  const select=arg=>room.handle({act:'ar-brief-filter',arg});
  await select('시험 메일');assert.equal(show().briefId,'sample');
  assert.equal(show().brief.report.items[0].canDraft,false);
  brief.report.items=[];await room.reload();
  await select('치프 할 일');assert.equal(show().briefId,'task');
  pending.done=true;
  await room.handle({act:'ar-brief-done',arg:'task'});
  assert.equal(show().briefId,null);
  await select('완료한 일');assert.equal(show().briefId,'task');
  pending.done=false;
  await room.handle({act:'ar-brief-reopen',arg:'task'});
  await select('치프 할 일');assert.equal(show().briefId,'task');
  assert.deepEqual(calls,[['mail-brief-done',{id:'task'}],['mail-brief-reopen',{id:'task'}]]);
});

test('진행 중인 일이나 완료 기록이 있으면 다시 연결과 추가 연결 직전에 확인을 받는다',async t=>{
  const {room,calls,brief,provider}=await panel(t);
  const connect=arg=>room.handle({act:'ar-brief-connect',arg});
  brief.report={at:1,items:[],followups:[{id:'one',done:false,kind:'직접 처리',subject:'신청'}]};
  Object.assign(brief.providers[1],{connected:false,address:''});
  await room.reload();
  await connect('gmail');assert.deepEqual(calls,[]);
  await connect('no');await connect('yes:gmail');assert.deepEqual(calls,[]);
  await connect('outlook');await connect('yes:gmail');assert.deepEqual(calls,[]);
  await connect('no');
  await connect('gmail');provider.address='changed@example.test';await room.reload();
  await connect('yes:gmail');assert.deepEqual(calls,[]);
  brief.report.followups[0].done=true;await room.reload();
  await connect('outlook');assert.deepEqual(calls,[]);
  await connect('yes:outlook');
  assert.deepEqual(calls,[['connect','outlook']]);
  assert.equal(room.scene(null,{deptName:'운영부'}).brief.report,null);
});
function fixture(available=true) {
  const department={id:'oper01',name:'운영부',compartment:'company',folder:'C:\\company'};
  const snap={ok:true,available:true,mailBriefOnly:available,departments:[department],sessions:[],assignments:{}};
  const requested=[];
  const brief={only:true,on:false,connected:false,report:null,providers:[{id:'gmail',configured:true,connected:false}]};
  const api={async featureSnapshot(feature,departmentId){
    requested.push([feature,departmentId]);
    return {ok:true,feature,departmentId,brief,list:{mail:{on:false,rules:[]},sns:{on:false,rules:[],pages:[]}},drafts:[],tones:[],pendingCount:0,running:false,mailConnected:false};
  }};
  const room=createOfficeRoom({api,tour:{scene:kind=>({kind})},snapshot:()=>snap,reread(){},changed(){}});
  const scene=()=>room.scene(snap,Date.now(),null);
  return {room,requested,scene,snap};
}

test('설치판 부서 목록에는 메일 비서만 추가되고 치프에서 연 방은 다시 그려도 유지된다',async()=>{
  const {room,requested,scene}=fixture();
  const row=scene().rows.find(x=>x.key==='d:oper01');
  assert.ok(row.more.some(x=>x[0]==='item'&&x[1]==='메일 비서'&&x[4]==='auto-reply'));
  assert.equal(JSON.stringify(row.more).includes('task-open'),false);
  assert.equal(room.openFeature('auto-reply','oper01',{strictDept:true}),true);
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(requested,[['auto-reply','oper01']]);
  for(let n=0;n<2;n++){
    const opened=scene().feature;
    assert.equal(opened.kind,'auto-reply');
    assert.equal(opened.tour,undefined);
    assert.equal(opened.briefOpen,true);
    assert.equal(opened.brief.providers[0].id,'gmail');
  }
});
test('회사 읽기 기능이 없는 사무실에서는 보고 전용 입구가 나타나지 않는다',()=>{
  const {scene}=fixture(false);
  assert.equal(JSON.stringify(scene().rows).includes('메일 비서'),false);
});

test('설치판 메일 비서가 복합 요청과 선택 회신을 각각 집계하고 상세 선택을 유지한다',async t=>{
  const {room,brief}=await panel(t);
  const {document}=createMiniWindow();
  const host=document.createElement('div');
  const kit=createFeatureKit(host,()=>{},document);
  const render=()=>{
    const scene=room.scene(null,{deptName:'운영부'});
    host.replaceChildren(...mailBriefParts(kit,scene));
    return scene;
  };
  brief.report={received:2,sent:1,items:[
    {id:'news',status:'회신 선택',subject:'기사 제안'},
    {id:'both',status:'긴급',tags:['답장 필요','직접 처리'],subject:'계약서 요청',reason:'서명 후 회신'}
  ],originals:{read:3,total:3}};
  await room.reload();render();
  assert.match(host.textContent,/메일 본문 3건 중 3건/);
  assert.match(host.textContent,/답장 필요\s*1건/);
  assert.match(host.textContent,/직접 처리\s*1건/);
  for(const [arg,id,inside,outside] of [
    ['직접 처리','both','계약서 요청','기사 제안'],
    ['답장 필요','both','계약서 요청','기사 제안'],
    ['회신 선택','news','기사 제안','계약서 요청']
  ]){
    await room.handle({act:'ar-brief-filter',arg});
    assert.equal(render().briefId,id);
    assert.ok(host.textContent.includes(inside));
    assert.ok(!host.textContent.includes(outside));
  }
  await room.handle({act:'ar-brief-filter',arg:''});
  for(const [originals,partial,check] of [
    [{read:2,total:3},true,/3건 중 2건/],
    [{read:4,total:3},false,/원문 확인 건수/],
    [null,false,/미리보기 기반/],
    [{read:3,total:3},false,/메일 본문 3건 중 3건/]
  ]){
    Object.assign(brief.report,{originals,partial});
    await room.reload();render();
    assert.match(host.textContent,check);
    assert.doesNotMatch(host.textContent,/3건 중 4건/);
    assert.equal(host.textContent.includes('미리보기에서 확인되지 않습니다.'),!originals);
  }
});

test('미리보기만 본 결과와 본문을 읽은 뒤 업무가 없는 결과를 구별한다',async t=>{
  const {room,brief}=await panel(t);
  const {document}=createMiniWindow();
  const host=document.createElement('div');
  const kit=createFeatureKit(host,()=>{},document);
  const render=(closed=false)=>{
    const scene=room.scene(null,{deptName:'운영부'});
    if(closed)Object.assign(scene,{briefOpen:false,briefOnly:false,brief:{...scene.brief,only:false}});
    host.replaceChildren(...mailBriefParts(kit,scene));
    return host.textContent;
  };
  brief.report={received:1,sent:0,items:[{id:'plain',subject:'소식',status:'참고'}]};
  await room.reload();
  for(const closed of [false,true])assert.doesNotMatch(render(closed),/직접 처리\s*0|회신 선택\s*0/);
  Object.assign(brief.report,{originals:{read:1,total:1}});
  await room.reload();
  for(const closed of [false,true])assert.match(render(closed),/직접 처리\s*0/);
  brief.report={received:0,sent:0,items:[],originals:{read:0,total:0}};
  await room.reload();
  assert.doesNotMatch(render(),/본문 0건 중 0건/);
  assert.match(render(),/정리할 메일이 없습니다/);
});
test('영업과 후속 연락은 미완료 고객 건만 골라 안전한 로컬 초안을 보여준다',async t=>{
  const {room,brief,calls}=await panel(t);
  const {document}=createMiniWindow(),host=document.createElement('div');
  const kit=createFeatureKit(host,()=>{},document);
  const render=async arg=>{
    await room.handle({act:'ar-brief-filter',arg});
    const scene=room.scene(null,{deptName:'운영부'});
    host.replaceChildren(...mailBriefParts(kit,scene));
    return scene;
  };
  const sample={status:'치프 할 일',kind:'답장 필요',done:false,canOpen:true,sales:'견적 문의',client:'라온',suggestion:'안녕하세요.\n문의 감사합니다.'};
  brief.report={received:2,sent:1,items:[{id:'test',status:'시험 메일',suggestion:'숨김'}],originals:{read:3,total:3},followups:[
    {...sample,id:'a',client:'하늘',subject:'발신건',chase:true,kind:'후속 연락'},
    {...sample,id:'b',client:'가을',subject:'인쇄 견적'},
    {...sample,id:'c',client:'여름',subject:'이미 완료',status:'완료한 일',done:true}
  ]};
  await room.reload();
  assert.equal((await render('영업 비서')).briefId,'b');
  assert.match(host.textContent,/인쇄 견적/);assert.match(host.textContent,/답장 초안/);assert.doesNotMatch(host.textContent,/이미 완료/);
  assert.equal((await render('후속 연락')).briefId,'a');
  assert.match(host.textContent,/후속 연락 초안/);assert.doesNotMatch(host.textContent,/인쇄 견적/);
  await room.handle({act:'ar-brief-draft',arg:'a'});assert.deepEqual(calls,[]);
  brief.report.followups.push({...sample,id:'d',party:'가을',client:'미확인',subject:'두 번째 견적'});
  await room.reload();
  await render('영업 비서');
  assert.match(host.textContent,/가을2건/);
  assert.doesNotMatch(host.textContent,/미확인1건/);
  for(const filter of ['완료한 일','시험 메일']){
    await render(filter);assert.doesNotMatch(host.textContent,/답장 초안|후속 연락 초안/);
  }
});
test('영업 첫 화면에서 고객명이 확인된 문의를 미확인 거래처보다 먼저 연다',async t=>{
  const {room,brief}=await panel(t);
  const sample={status:'치프 할 일',kind:'답장 필요',done:false,sales:'견적 문의'};
  brief.report={received:2,sent:0,items:[],originals:{read:2,total:2},followups:[
    {...sample,id:'unknown',client:'',party:'거래처 미확인',subject:'미확인 견적'},
    {...sample,id:'known',client:'파도 디자인',subject:'인쇄 견적'}
  ]};
  await room.reload();
  await room.handle({act:'ar-brief-filter',arg:'영업 비서'});
  assert.equal(room.scene(null,{deptName:'운영부'}).briefId,'known');
});
test('보류 태그가 들어온 할 일은 검토 문안을 보여주지 않고 설치판에서 긴급 알림의 조건을 설명한다',async t=>{
  const {room,brief}=await panel(t);
  const {document}=createMiniWindow(),host=document.createElement('div');
  const kit=createFeatureKit(host,()=>{},document);
  brief.report={received:1,sent:0,items:[],originals:{read:1,total:1},followups:[
    {id:'paused',kind:'답장 필요',status:'치프 할 일',tags:['판단 보류'],subject:'보류된 문의',done:false,suggestion:'초안을 감추세요'}
  ]};
  await room.reload();await room.handle({act:'ar-brief-filter',arg:'치프 할 일'});
  const scene=room.scene(null,{deptName:'운영부'});
  host.replaceChildren(...mailBriefParts(kit,scene));
  assert.match(host.textContent,/보류된 문의/);
  assert.doesNotMatch(host.textContent,/답장 초안|초안을 감추세요/);
  assert.match(host.textContent,/솔리오에 로그인/);
  const dev={...scene,briefOnly:false,brief:{...scene.brief,only:false}};
  host.replaceChildren(...mailBriefParts(kit,dev));
  assert.doesNotMatch(host.textContent,/긴급 메일을 확인/);
});

test('할 일이 없어도 보고서가 있는 회사 계정을 바꾸기 전에 발신자 설정 삭제를 확인한다',async t=>{
  const {room,calls,brief}=await panel(t);
  brief.report={at:1,items:[],followups:[]};
  Object.assign(brief.providers[1],{connected:false,address:''});
  await room.reload();
  const connect=arg=>room.handle({act:'ar-brief-connect',arg});
  await connect('gmail');assert.deepEqual(calls,[]);
  await connect('no');await connect('yes:gmail');assert.deepEqual(calls,[]);
  await connect('outlook');assert.deepEqual(calls,[]);
  await connect('yes:outlook');
  assert.deepEqual(calls,[['connect','outlook']]);
});

test('발신자 설정은 선택한 행의 id와 단계만 넘기고 저장 후 조회 실패를 구별한다',async t=>{
  const {room,calls,brief,state}=await panel(t);
  const id='11111111-2222-4333-8444-555555555555';
  brief.report={at:1,items:[{id,status:'답장 필요',preference:'normal',subject:'납기 문의'}],followups:[]};
  await room.reload();
  state.fail=true;
  await room.handle({act:'ar-brief-low',arg:id});
  assert.deepEqual(calls,[['mail-brief-priority',{id,level:'low'}]]);
  const sc=room.scene(null,{deptName:'운영부'});
  assert.match(sc.briefNotice,/저장.*(갱신|다시 |불러|새로)/);
});

test('같은 제목이어도 선택한 원문만 재분류하고 사라진 행에는 요청하지 않는다',async t=>{
  const {room,calls,brief}=await panel(t);
  const id='11111111-2222-4333-8444-555555555555';
  const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const item={id,status:'답장 필요',correction:'auto',subject:'납기 문의'};
  brief.report={at:1,items:[item,{...item,id:other}],followups:[],originals:{read:2,total:2}};
  await room.reload();
  await room.handle({act:'ar-brief-class-note',arg:other});
  assert.deepEqual(calls,[['mail-brief-classify',{id:other,value:'note'}]]);
  brief.report.items.pop();
  await room.reload();
  await room.handle({act:'ar-brief-class-direct',arg:other});
  assert.equal(calls.length,1);
  await room.handle({act:'ar-brief-class-reply',arg:id});
  assert.deepEqual(calls[1],['mail-brief-classify',{id,value:'reply'}]);
});

test('오늘 할 일에서 한 건의 마감과 재알림, 완료 제안만 정리하며 분류 추천은 선택하기 전까지 적용하지 않는다',async t=>{
  const {room,brief,calls}=await panel(t);
  const id='11111111-2222-4333-8444-555555555555',token='a1111111-2222-4333-8444-555555555555';
  const item={id:token,status:'답장 필요',correction:'auto',subject:'납기 문의',recommendation:{value:'direct',count:3}};
  const job={id,kind:'답장 필요',subject:'일정 문의',party:'다온상사',done:false,
    planning:{today:'2026-12-16',manual:true,due:'2026-12-20',original:'2026-12-19',wake:'2026-12-18'},
    completion:{reason:'상대가 해결을 확인했습니다.',at:'2026-12-16T00:00:00.000Z',token}};
  brief.report={at:1,agenda:{day:'2026-12-16',ids:[id]},items:[item],followups:[job],originals:{read:1,total:1}};
  await room.reload();
  const {document}=createMiniWindow(),host=document.createElement('div'),kit=createFeatureKit(host,()=>{},document);
  const render=()=>{host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'운영부'})));return host.textContent;};
  assert.match(render(),/오늘 할 일/);
  await room.handle({act:'ar-brief-filter',arg:'답장 필요'});
  assert.match(render(),/같은 발신자의 비슷한 메일을 3번/);
  await room.handle({act:'ar-brief-today',arg:id});
  assert.match(render(),/완료 제안/);
  await room.handle({act:'ar-brief-remind',arg:id+'|2026-12-16'});
  await room.handle({act:'ar-brief-skip',arg:token});
  assert.equal(calls.length,0);
  await room.handle({act:'ar-brief-remind',arg:id+'|2026-12-19'});
  await room.handle({act:'ar-brief-deadline',arg:id+'|2026-12-24'});
  await room.handle({act:'ar-brief-skip',arg:id});
  assert.deepEqual(calls,[['mail-brief-plan',{id,field:'wake',date:'2026-12-19'}],
    ['mail-brief-plan',{id,field:'due',date:'2026-12-24'}],['mail-brief-skip',{id,token}]]);
});

test('조회 오류가 있어도 연결된 메일의 일정은 바꾸고 실제 연결 만료나 보고 읽기 실패에서는 막는다',async t=>{
  const {room,brief,calls}=await panel(t);
  const id='11001100-2222-4333-8444-555555555555';
  brief.report={at:100,items:[],originals:{read:1,total:1},followups:[
    {id,kind:'답장 필요',subject:'일정',planning:{today:'2026-12-16',manual:false,due:'',wake:''},done:false}]};
  const save=async()=>{await room.reload();await room.handle({act:'ar-brief-today',arg:id});
    await room.handle({act:'ar-brief-deadline',arg:id+'|2026-12-20'});};
  brief.error='MAIL_NETWORK';await save();
  assert.deepEqual(calls,[['mail-brief-plan',{id,field:'due',date:'2026-12-20'}]]);
  brief.error='MAIL_RECONNECT';await save();
  delete brief.error;brief.reportLoadFailed=true;await save();
  delete brief.reportLoadFailed;brief.providers[0].reconnect=true;await save();
  assert.equal(calls.length,1);
});

test('내 답장 방식 초기화와 원문 검토는 선택한 비서로만 전달한다',async t=>{
  const {room,brief,calls}=await panel(t);
  const id='11111111-2222-4333-8444-555555555555';
  const item={id,status:'답장 필요',subject:'납기 문의',delegate:true,personal:'정중한 대안입니다.',
    handoff:{target:'quote',facts:['100부'],checks:['납기 확인'],draft:'조건을 확인하겠습니다.'}};
  brief.report={at:1,items:[item],coach:{on:true,samples:3,summary:'짧게 답하기'},
    longWait:{partial:false,items:[{id,subject:'과거 견적 요청',party:'가상회사'}]}};
  await room.reload();
  const {document}=createMiniWindow(),host=document.createElement('div'),kit=createFeatureKit(host,()=>{},document);
  const render=()=>{host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'운영부'})));return host.textContent;};
  await room.handle({act:'ar-brief-filter',arg:'답장 필요'});
  for(const part of ['장기 미회신','과거 견적 요청','견적 비서에게','주문 비서에게','납기 확인','내 답장 방식 대안','짧게 답하기'])assert.ok(render().includes(part),part);
  await room.handle({act:'ar-brief-delegate',arg:'send:'+id});
  await room.handle({act:'ar-brief-delegate',arg:'order:'+id});
  item.targets=['order'];
  await room.reload();
  assert.doesNotMatch(render(),/견적 비서에게/);
  await room.handle({act:'ar-brief-delegate',arg:'quote:'+id});
  await room.handle({act:'ar-brief-coach',arg:'off'});
  assert.match(render(),/초기화할까요/);
  await room.handle({act:'ar-brief-coach',arg:'cancel'});
  assert.doesNotMatch(render(),/초기화할까요/);
  await room.handle({act:'ar-brief-coach',arg:'confirm'});
  assert.equal(calls.length,1);
  await room.handle({act:'ar-brief-coach',arg:'off'});
  await room.handle({act:'ar-brief-coach',arg:'confirm'});
  assert.deepEqual(calls,[['mail-brief-delegate',{id,target:'order'}],['mail-brief-coach',{on:false}]]);
  brief.report.longWait.partial=true;
  await room.reload();
  assert.match(render(),/연락 추천을 보류/);
  assert.doesNotMatch(render(),/과거 견적 요청/);
});

test('같은 계정 확인을 거쳐 재연결하면 보고와 완료가 유지되며 원래 설정을 안내한다',async t=>{
  const {room,calls,brief,state}=await panel(t);
  const connect=arg=>room.handle({act:'ar-brief-connect',arg});
  state.keep=true;
  brief.report={at:1,items:[],followups:[{id:'one',done:true,kind:'직접 처리',subject:'신청'}]};
  Object.assign(brief.providers[1],{connected:false,address:''});
  await room.reload();
  await connect('gmail');assert.deepEqual(calls,[]);
  await connect('yes:gmail');
  const scene=room.scene(null,{deptName:'운영부'});
  assert.deepEqual(calls,[['connect','gmail']]);
  assert.ok(scene.brief.on);
  assert.ok(scene.brief.report.followups[0].done);
  assert.match(scene.briefNotice||scene.live||'',/유지/);
});

test('초안을 연속으로 고치면 앞선 저장의 결과를 기다린 뒤 마지막 문장만 다시 저장한다',async t=>{
  const {brief,room,calls,state}=await panel(t);
  const id='0b123456-1234-4234-8234-123456789abc';
  const note={id,kind:'longwait',token:'3'.repeat(64),version:0,text:'저장된 수정본'};
  brief.report={at:15,period:'최근 7일',items:[],localKey:'a'.repeat(64),notes:[note],
    calendar:{zone:'Asia/Seoul',events:[],proposals:[]},
    longWait:{partial:false,items:[{id,party:'가상 서점',subject:'도서 견적',suggestion:'처음 제안한 글'}]}};
  const win=createMiniWindow(),doc=win.document,host=doc.createElement('section');
  doc.body.append(host);
  const kit=createFeatureKit(host,()=>{},doc);
  const show=()=>host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'영업부'})));
  let release;
  const first=new Promise(resolve=>{release=resolve;});
  state.save=async args=>{
    if(!args.version)await first;
    assert.equal(args.version,note.version);
    if(args.text===null)delete note.text;
    else note.text=args.text;
    return {ok:true,version:++note.version};
  };
  await room.reload();show();
  const draft=()=>host.querySelector('.ar-brief-longwait textarea');
  assert.equal(draft()?.value,'저장된 수정본');
  const type=value=>{const box=draft();box.value=value;box.dispatchEvent(new MiniEvent('input',{bubbles:true}));};
  type('첫 문장');type('두 번째 문장');type('세 번째 문장');
  await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,1);
  release();await new Promise(r=>setImmediate(r));
  assert.deepEqual(calls.map(([op,u])=>[op,u.version,u.text]),[
    ['mail-brief-note',0,'첫 문장'],['mail-brief-note',1,'세 번째 문장']]);
  assert.ok(calls.every(([,u])=>u.session===brief.report.localKey&&u.token===note.token));
  await room.reload();show();
  assert.equal(draft().value,'세 번째 문장');
  host.querySelector('.ar-brief-note-clear').click();
  await new Promise(r=>setImmediate(r));
  assert.equal(note.version,3);
  assert.equal(draft().value,'처음 제안한 글');
});


test('답장 목록과 치프 업무가 같은 초안을 가리킬 때 편집본과 저장 순서를 함께 유지한다',async t=>{
  const {brief,room,calls,state}=await panel(t);
  const u='bb123456-1234-4234-8234-123456789abc',v='cc123456-1234-4234-8234-123456789abc';
  const common={subject:'견적 회신 요청',party:'다온',suggestion:'기본 답장입니다.',date:'2026-12-15T00:00:00Z'};
  const notes=[u,v].map(id=>({id,kind:'suggestion',version:0,token:'3'.repeat(64)}));
  brief.report={at:45,period:'최근 7일',localKey:'a'.repeat(64),notes,
    items:[{...common,id:u,status:'답장 필요',tags:[]}],
    followups:[{...common,id:v,status:'치프 할 일',kind:'답장 필요',done:false}]};
  state.save=async args=>{
    if(args.version!==notes[0].version)return {ok:false,code:'MAIL_CHANGED'};
    for(const note of notes){note.version++;note.text=args.text;}
    return {ok:true,version:notes[0].version};
  };
  const win=createMiniWindow(),doc=win.document,host=doc.createElement('section');
  doc.body.append(host);
  const kit=createFeatureKit(host,()=>{},doc);
  const open=async arg=>{
    await room.handle({act:'ar-brief-filter',arg});
    host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'영업부'})));
    const area=host.querySelector('.ar-brief-suggest textarea');
    assert.ok(area,arg);
    return area;
  };
  const input=async(area,value)=>{
    area.value=value;
    area.dispatchEvent(new MiniEvent('input',{bubbles:true}));
    await new Promise(r=>setImmediate(r));
  };
  await room.reload();
  const first=await open('답장 필요');
  await input(first,'수량을 확인했어요.');
  const other=await open('치프 할 일');
  assert.equal(other.value,'수량을 확인했어요.');
  await input(other,'수량과 날짜를 확인했어요.');
  assert.equal((await open('답장 필요')).value,'수량과 날짜를 확인했어요.');
  assert.deepEqual(calls.map(([,args])=>args.version),[0,1]);
});

test('저장 중 보고를 전환해도 다른 세션에는 초안이 넘어가지 않고 원 보고에 돌아오면 마지막 문장을 복원한다',async t=>{
  const {brief,room,calls,state}=await panel(t);
  const id='0b123456-1234-4234-8234-123456789abc';
  const original={at:15,period:'최근 7일',items:[],localKey:'a'.repeat(64),
    notes:[{id,kind:'longwait',token:'3'.repeat(64),version:0}],
    longWait:{partial:false,items:[{id,party:'가상 서점',subject:'도서 견적',suggestion:'처음 제안한 글'}]}};
  const other={...structuredClone(original),at:16,localKey:'b'.repeat(64)};
  other.notes[0].token='4'.repeat(64);
  const {document:doc}=createMiniWindow(),host=doc.createElement('section');
  doc.body.append(host);
  const kit=createFeatureKit(host,()=>{},doc);
  const box=()=>host.querySelector('.ar-brief-longwait textarea');
  const open=async report=>{
    brief.report=report;await room.reload();
    host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'영업부'})));
    await new Promise(r=>setImmediate(r));
    assert.ok(box());
  };
  let release;
  const pending=new Promise(r=>{release=r;});
  state.save=async args=>{
    await pending;
    const note=original.notes[0];
    if(args.session!==original.localKey||args.version!==note.version)return {ok:false,code:'MAIL_CHANGED'};
    note.text=args.text;
    return {ok:true,version:++note.version};
  };
  await open(original);
  for(const v of ['편집 중','주문 수량은 백 권입니다.']){
    box().value=v;box().dispatchEvent(new MiniEvent('input',{bubbles:true}));
  }
  await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,1);
  await open(other);
  release();await new Promise(r=>setImmediate(r));
  assert.equal(box().value,'처음 제안한 글');
  await open(original);
  assert.equal(box().value,'주문 수량은 백 권입니다.');
  assert.ok(calls.every(([,a])=>a.session===original.localKey&&a.token===original.notes[0].token));
});

test('고객별 대화는 새벽 메일의 날짜를 PC 현지 기준으로 보여 준다',async t=>{
  const {brief,room}=await panel(t);
  const ids=['aa123456-1234-4234-8234-123456789abc','bb123456-1234-4234-8234-123456789abc'];
  const sample='2026-12-14T23:30:00.000Z',date=new Date(sample);
  const day=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  const items=ids.map((id,i)=>({id,subject:'가상 견적 '+i,party:'테스트상사',status:'답장 필요',date:sample}));
  brief.report={at:45,period:'최근 7일',localKey:'a'.repeat(64),items,contacts:[{party:'테스트상사',ids}]};
  await room.reload();
  const {document}=createMiniWindow(),host=document.createElement('div'),kit=createFeatureKit(host,()=>{},document);
  host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'운영부'})));
  const group=host.querySelector('.ar-brief-contacts');
  assert.ok(group);
  assert.ok(group.textContent.includes(day),group.textContent);
});

test('기록 지우기와 연결 변경은 메일 일정과 초안, 실측 삭제 및 회사 일정 보존을 알린다',async t=>{
  const {room,brief,calls}=await panel(t);
  brief.report={at:1,items:[],followups:[]};
  Object.assign(brief.providers[1],{connected:false,address:''});
  await room.reload();
  const {document}=createMiniWindow(),host=document.createElement('div'),kit=createFeatureKit(host,()=>{},document);
  for(const [act,arg] of [['ar-brief-clear','ask'],['ar-brief-disconnect','ask:gmail'],['ar-brief-connect','outlook']]){
    await room.handle({act,arg});
    host.replaceChildren(...mailBriefParts(kit,room.scene(null,{deptName:'운영부'})));
    const message=host.querySelector('.ar-brief-cleartext')?.textContent||'';
    for(const part of ['메일 일정','당일 알림','고친 초안','실측 시간','회사 일정 비서에 따로 추가한 일정은 남습니다'])assert.ok(message.includes(part),act+' '+part+' / '+message);
    await room.handle({act,arg:'no'});
  }
  assert.deepEqual(calls,[]);
});

test('초안 자동 저장 뒤 같은 화면을 그릴 때 한글 조합과 초점, 선택 범위를 유지한다',async t=>{
  const {brief,room,state}=await panel(t);
  const id='4b123456-1234-4234-8234-123456789abc';
  const note={id,kind:'longwait',token:'7'.repeat(64),version:0};
  brief.report={at:35,period:'최근 7일',items:[],localKey:'b'.repeat(64),notes:[note],
    longWait:{partial:false,items:[{id,party:'종이 가게',subject:'인쇄 확인',suggestion:'처음 제안'}]}};
  const {document:doc}=createMiniWindow(),host=doc.createElement('section');
  doc.body.append(host);
  const create=doc.createElement.bind(doc);
  doc.createElement=tag=>{
    const node=create(tag);
    if(tag==='textarea')node.setSelectionRange=(start,end,dir)=>Object.assign(node,{selectionStart:start,selectionEnd:end,selectionDirection:dir});
    return node;
  };
  const kit=createFeatureKit(host,()=>{},doc);
  const render=async(extra={})=>{
    kit.render({...room.scene(null,{deptName:'영업부'}),...extra},sc=>mailBriefParts(kit,sc),'fx ar');
    await new Promise(r=>setImmediate(r));
    return host.querySelector('.ar-brief-longwait textarea');
  };
  state.save=async args=>{note.text=args.text;return {ok:true,version:++note.version};};
  await room.reload();
  const area=await render();
  host.querySelector('.ar-brief-longwait').setAttribute('open','');
  area.focus();
  area.value='인쇄 수량 확인';
  area.dispatchEvent(new MiniEvent('input',{bubbles:true}));
  await new Promise(r=>setImmediate(r));
  assert.equal(note.text,'인쇄 수량 확인');
  area.setSelectionRange(3,5,'backward');
  area.dispatchEvent(new MiniEvent('compositionstart',{bubbles:true}));
  const tick=await render();
  assert.ok(tick===area,'자동 저장만으로 조합 중인 입력칸을 바꾸지 않는다');
  assert.ok(doc.activeElement===area);
  area.dispatchEvent(new MiniEvent('compositionend',{bubbles:true}));
  await new Promise(r=>setImmediate(r));
  area.setSelectionRange(3,5,'backward');
  const fresh=await render({tickReason:'changed'});
  assert.ok(fresh!==area);
  assert.ok(doc.activeElement===fresh);
  assert.equal(fresh.value,'인쇄 수량 확인');
  assert.deepEqual([fresh.selectionStart,fresh.selectionEnd,fresh.selectionDirection],[3,5,'backward']);
});
