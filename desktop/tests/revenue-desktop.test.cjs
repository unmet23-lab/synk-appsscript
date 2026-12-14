'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {createRevenue}=require('../src/revenue-desktop.cjs');
const {header}=require('../src/revenue-ledger.cjs');

function setup(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rev-user-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const state={id:'a',generation:'g1',folder:'',valid:true};
  const options={
    userData:root,getAuthState:()=>({signedIn:!!state.id,sessionGeneration:state.generation,account:{synk_user_id:state.id}}),
    openPath:async folder=>{state.folder=folder;state.onOpen?.();return '';},
    clock:()=>new Date(2026,11,14,9)
  };
  const service=createRevenue(options);
  const call=(action,input={},owner='a')=>service.request(action,owner,input,()=>state.valid);
  return {root,state,service,call,options};
}
const record=header+'\nI01,A01,매출,2026-12-10,도서,KRW,19000,,2026-12-11\n';

test('회원과 세대가 맞아야 동작하고 파일 경로는 본체에서 결정한다',async t=>{
  const {root,state,call}=setup(t);
  assert.equal((await call('folder',{path:path.dirname(root)},'b')).ok,false);
  assert.equal(state.folder,'');
  assert.equal((await call('folder')).ok,true);
  const a=state.folder;
  assert.ok(a.startsWith(root+path.sep));
  fs.writeFileSync(path.join(a,'첫.csv'),record);
  assert.equal((await call('scan')).totalEntries,1);
  state.id='b';
  assert.equal((await call('snapshot')).ok,false);
  assert.equal((await call('snapshot',{},'b')).totalEntries,0);
  assert.equal((await call('folder',{},'b')).ok,true);
  assert.notEqual(state.folder,a);
  state.id='a';
  state.onOpen=()=>{state.generation='g2';};
  assert.equal((await call('folder')).code,'AUTH_CHANGED');
  state.valid=false;
  assert.equal((await call('snapshot')).ok,false);
  state.valid=true;state.id='';
  assert.equal((await call('scan')).code,'SIGN_IN_REQUIRED');
});

test('자동 점검은 명시적으로 켠 회원의 자료만 처리하고 재실행과 끄기를 지킨다',async t=>{
  const {call,options,state,service,root}=setup(t);
  await service.tick();
  assert.deepEqual(fs.readdirSync(root),[]);
  await call('folder');
  const dir=state.folder;
  fs.writeFileSync(path.join(dir,'도서.csv'),record);
  await service.tick();
  assert.equal((await call('snapshot')).totalEntries,0);
  assert.equal((await call('settings',{auto:true,leadDays:2})).ok,true);
  await createRevenue(options).tick();
  assert.equal((await call('snapshot')).totalEntries,1);
  assert.ok((await call('snapshot')).lastCheck);
  fs.writeFileSync(path.join(dir,'추가.csv'),record.replace('I01,A01','I02,A02'));
  state.id='b';await service.tick();state.id='a';
  assert.equal((await call('snapshot')).totalEntries,1);
  await call('settings',{auto:false,leadDays:0});
  await service.tick();
  assert.equal((await call('snapshot')).totalEntries,1);
  assert.equal((await call('scan')).totalEntries,2);
  for(const input of [{auto:'false',leadDays:0},{auto:true,leadDays:-1},{auto:true,leadDays:31}]){
    assert.equal((await call('settings',input)).ok,false);
  }
  assert.equal((await call('snapshot')).auto,false);
});

test('회사 자료와 예약 도구는 제품 경로에서 참조하지 않는다',()=>{
  for(const name of ['ledger','desktop']){
    const code=fs.readFileSync(path.join(__dirname,'..','src','revenue-'+name+'.cjs'),'utf8');
    assert.doesNotMatch(code,/SYNK-보관함|돈장부|STUDIOS|ACADEMY|매출점검/);
  }
});
