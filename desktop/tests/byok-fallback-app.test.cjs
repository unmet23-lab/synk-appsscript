'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createSolioByokApp} = require('../src/solio-byok-app.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'solio-byok-app-'));
  let id = 'm1', generation = 0, ask = () => ({ok:true});
  const verified = [];
  const app = createSolioByokApp({directory:dir,sessionDataPath:dir,accountStatus:() => ({
    signedIn:!!id,account:{synk_user_id:id},sessionGeneration:generation}),
    subscriptions:()=>({askText:(input,ctx)=>ask(input,ctx)}),
    adapters:{openai:{verifyKey:async key=>{verified.push(key);return true;}}},
    safeStorage:{isEncryptionAvailable:()=>true, encryptString:text=>Buffer.from(text), decryptString:buf=>buf.toString(),
      getSelectedStorageBackend:()=>'gnome_libsecret'}});
  t.after(()=>{app.close(); fs.rmSync(dir,{recursive:true,force:true});});
  const row = {provider:'openai',accountId:'a-1'};
  const call = (action,input={}) => app.call(action,{...row,...input});
  return {dir,call,app,verified,change:newId=>{id=newId;generation++;},setAsk:f=>{ask=f;}};
}
test('로그인 전에는 데이터베이스를 열지 않는다',async t=>{
  const f=fixture(t); f.change(null);
  assert.equal((await f.call('state')).code,'authentication_required');
  assert.deepEqual(fs.readdirSync(f.dir),[]);
});
test('같은 회원이 다시 로그인하면 예전 화면의 예산 변경을 거절한다',async t=>{
  const f=fixture(t); const {stamp}=await f.call('state'); f.change('m1');
  assert.equal((await f.call('policy',{stamp,enabled:true,dailyMicros:100,monthlyMicros:100})).code,'account_changed');
  assert.notEqual((await f.call('state')).stamp,stamp);
});
test('기능을 처음 열었을 때는 어떤 공급자에도 동의한 상태가 아니다',async t=>{
  const f=fixture(t);
  assert.equal(f.app.getByokContext({optedInOnly:true}),null);
  const {policy}=await f.call('state');
  assert.deepEqual(policy.enabledProviders,[]);
  assert.deepEqual(policy.registeredProviders,[]);
});
test('공급자별 동의는 기존 공급자를 보존하고 비용 상한은 회원별로 합산한다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');
  for(const provider of ['openai','gemini'])
    assert.deepEqual(await f.call('policy',{provider,stamp,enabled:true,dailyMicros:123,monthlyMicros:321}),{ok:true});
  const {policy}=await f.call('state');
  assert.deepEqual(policy.enabledProviders,['openai','gemini']);
  assert.deepEqual(policy.limits,{dailyMicros:123,monthlyMicros:321});
  const ctx=f.app.getByokContext({optedInOnly:true});
  assert.equal(ctx.memberId,'m1');
  assert.equal(ctx.tracksProvider('gemini'),true);
  assert.equal(ctx.tracksProvider('claude'),false);
});
test('다른 회원의 동의와 키 정보를 새 회원의 화면에서 볼 수 없다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');
  assert.ok((await f.call('policy',{stamp,enabled:true,dailyMicros:100,monthlyMicros:100})).ok);
  f.change('m2');
  assert.equal((await f.call('remove',{stamp})).code,'account_changed');
  assert.deepEqual(await f.call('state',{stamp}),{ok:false,code:'account_changed'});
  assert.deepEqual((await f.call('state')).policy.enabledProviders,[]);
});
test('조회 회차를 바꾼 뒤 수신한 관측과 개인 메시지 응답을 폐기한다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');const ctx=f.app.getByokContext();
  f.setAsk(async()=>{f.change('m2');return {ok:true,value:'earlier member reply'};});
  assert.deepEqual(await f.call('ask',{stamp,text:'hello',requestId:'r-1'}),{ok:false,code:'account_changed'});
  assert.equal(ctx.recordObservation({provider:'openai',accountId:'a-1'},{}),false);
});
test('화면 요청에서 회원, 증빙, 공급자 주소 또는 실행 함수를 교체할 수 없다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');let calls=0;
  f.setAsk((input,ctx)=>{calls++;assert.deepEqual(Object.keys(input).sort(),['accountId','provider','requestId','text']);
    assert.equal(ctx.memberId,'m1');assert.equal(ctx.runSubscription,undefined);return {ok:true};});
  assert.ok((await f.call('ask',{stamp,text:'hello',requestId:'r-1',memberId:'m2',url:'https://example.invalid',
    readObservation:'other',runSubscription:'other'})).ok);
  assert.equal(calls,1);
});
test('미결 정산과 회로 해제에는 회원의 명시적 확인이 필요하다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');
  assert.equal((await f.call('reconcile',{stamp,receiptId:'unknown'})).code,'invalid_request');
  assert.equal((await f.call('ack',{stamp})).ok,false);
  assert.equal((await f.call('reconcile',{stamp,receiptId:'unknown',confirmed:true})).ok,false);
});
test('허용하지 않은 명령과 잘못된 입력은 공급자에 도달하지 않는다',async t=>{
  const f=fixture(t);const {stamp}=await f.call('state');
  assert.equal((await f.call('unknown',{stamp})).code,'invalid_request');
  assert.equal((await f.call('ask',{stamp,requestId:'r',text:'x'.repeat(32769)})).code,'invalid_request');
  assert.equal((await f.call('state',{provider:'https://example.invalid'})).code,'invalid_request');
  assert.equal(f.verified.length,0);
});

test('[P2-5] 새 보류 사유는 화면까지 그대로 가고, 정산이 밀렸다는 표시도 함께 간다', async t => {
  const f = fixture(t); const {stamp} = await f.call('state');
  for (const code of ['settlement_pending_after_send', 'release_pending', 'awaiting_reset', 'settlement_pending',
    'clock_unavailable', 'confirming_recovery', 'daily_budget']) {
    f.setAsk(async () => ({ok:false, code, ...(code === 'settlement_pending_after_send' ? {settlementPending:true} : {})}));
    const reply = await f.call('ask', {stamp, text:'hello', requestId:'r-' + code.replaceAll('_', '-')});
    assert.equal(reply.code, code);
    assert.equal(reply.settlementPending, code === 'settlement_pending_after_send' ? true : undefined);
  }
  f.setAsk(async () => ({ok:false, code:'raw error with C:\\Users\\member\\path'}));
  assert.deepEqual(await f.call('ask', {stamp, text:'hello', requestId:'r-raw'}), {ok:false, code:'byok_unavailable'});
  f.setAsk(async () => ({ok:true, route:'byok', value:'paid', settlementPending:true, reason:'settlement_pending_after_send'}));
  assert.deepEqual(await f.call('ask', {stamp, text:'hello', requestId:'r-paid'}),
    {ok:true, route:'byok', value:'paid', settlementPending:true, reason:'settlement_pending_after_send'});
});
