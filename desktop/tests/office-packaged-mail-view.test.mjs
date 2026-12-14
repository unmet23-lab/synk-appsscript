import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAutoReplyRoom} from '../renderer/office-auto-reply-room.mjs';
import {createOfficeRoom} from '../renderer/office-room.mjs';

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
      brief.report=null;brief.on=false;
      const target=brief.providers.find(p=>p.id===id);target.connected=true;target.address=id+'@example.test';
      return {ok:true,address:target.address};
    },
    async disconnectMail(id){calls.push(id);return {ok:true};},
    async featureAction(_feature,_dept,action,args){calls.push([action,args]);return {ok:true};}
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
