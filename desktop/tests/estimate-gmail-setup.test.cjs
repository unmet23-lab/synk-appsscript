'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOps}=require('../src/solio-ops-host.cjs');
const {copy}=require('../src/estimate-order-events.cjs');
const labels=require('../src/solio-customer-copy.json');

function setup(t,device,{cake=false,withUI=true}={}){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'solio-first-pc-'));
  t.after(()=>fs.rmSync(userData,{recursive:true,force:true}));
  const selected=[],watch=[];
  const opts={userData,getAuthState:()=>({signedIn:true,account:{synk_user_id:'test-owner'},sessionGeneration:1}),
    readApp:async()=>({plan:{ok:true,canon:{identity:{industry:cake?'레터링 케이크 공방':'디자인 사무소',brandName:'시험'},essence:{products:cake?'주문제작 케이크':'로고'}}}}),
    checkSites:async()=>[],setWatch:async(...args)=>watch.push(args)};
  if(withUI)opts.setupMail=async install=>{if(!install)return device;selected.push(true);return copy.setupCancel;};
  return {api:createOps(opts),selected,watch};
}
async function screen(api){
  const s=await api.snapshot();
  assert.equal(s.ok,true,s.message);
  return s.data;
}
const install=d=>d.cards.find(c=>c.id==='order-gmail');
test('새 PC에서는 업종과 무관하게 설정을 준비할 수 있고 파일 선택을 취소해도 연결하지 않는다',async t=>{
  for(const cake of [false,true]){
    const {api,selected,watch}=setup(t,{setup:true},{cake});
    const d=await screen(api),card=install(d);
    assert.ok(card);
    assert.equal(card.title,copy.setupTitle);
    assert.equal(card.choices.length,1);
    assert.equal(card.choices[0].id,'install');
    assert.match(card.detail,/설정 파일/);
    assert.match(card.detail,/암호화/);
    assert.deepEqual(selected,[]);
    const r=await api.run({action:'choose',revision:d.revision,id:card.id,choice:'install'});
    assert.equal(r.ok,true,r.message);
    assert.equal(r.data.message,copy.setupCancel);
    assert.deepEqual(selected,[true]);
    assert.deepEqual(watch,[]);
    assert.ok(install(await screen(api)));
  }
});
test('기기 설정이 준비됐거나 파일 선택을 제공하지 않는 환경에 준비 단추가 생기지 않는다',async t=>{
  for(const d of [{setup:false},{error:true},null]){
    const {api,selected,watch}=setup(t,d,{withUI:d!==null});
    const s=await screen(api);
    assert.equal(install(s),undefined);
    await api.run({action:'choose',revision:s.revision,id:'order-gmail',choice:'install'});
    assert.deepEqual(selected,[]);
    assert.deepEqual(watch,[]);
  }
});
test('빠른 연결에서 사용하는 Gmail 안내에는 첫 조회와 별도 주기, 읽을 위치와 중단 조건이 함께 있다',()=>{
  for(const word of ['본문','스팸','휴지통','보관','5분','읽기','발송','삭제','미인증'])assert.ok(labels.consent.includes(word),word);
  assert.match(labels.consent,/동의|연결/);
  assert.match(labels.office,/설정/);
});
