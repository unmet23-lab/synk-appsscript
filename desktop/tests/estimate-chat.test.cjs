'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs');
const {EventEmitter}=require('node:events');
const {ruleStore,suggest}=require('../src/estimate-chat-rules.cjs');
const {chatAction,organize}=require('../src/estimate-chat.cjs');
const {createEstimateWindow}=require('../src/estimate-window.cjs');
const {cakeNote}=require('../src/solio-cake-inquiry.cjs');
const now={today:'2026-12-15',nowHHmm:'15:00'};
const rule={leadHours:48,freeLetters:10};
const short='12월 23일 딸기 케이크 한 개, ‘생일 축하해’라고 써 주세요.';
const complete='12월 17일 오후 3시 픽업, 딸기 케이크 1호 한 개, 레터링 없음';
function tmp(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'solio-chat-fixture-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
function create(t){
  const root=tmp(t), store=ruleStore(root,'fixture-cake');
  const app={store,settings:async()=>({}),valid:()=>true,changed:()=>{}};
  return {root,store,call:(name,input={},opts={})=>chatAction(name,input,{...app,...opts})};
}

test('카톡 내보내기에서 말풍선의 보낸 시각은 빼고 픽업 시각과 크기만 묻는다',()=>{
  const result=organize('[주문 문의] [오전 10:13] '+short,{},rule,now);
  assert.deepEqual(result.missing,['픽업 시각','크기']);
  assert.equal(result.fields.lettering,'생일 축하해');
  assert.match(result.draft,/픽업 시각과 크기만/);
  assert.doesNotMatch(result.draft,/수령일|수량|주문 문의/);
  assert.equal(organize('[문의] [오후 1:30] '+short+'\n[문의] [오후 1:32] 오후 3시 1호로요',{},rule,now).missing.length,0);
});
test('인스타에서 복사한 문장도 여섯 항목으로 나누고 예약이나 금액은 약속하지 않는다',()=>{
  const result=organize("12/20 오후 3시, 생크림 1호 1개, 문구 '축하해' 가능할까요?",{},rule,now);
  assert.deepEqual(result.fields,{flavor:'생크림 케이크',size:'1호',count:'1개',date:'12월 20일',time:'오후 3시',lettering:'축하해'});
  assert.equal(result.review,false);
  assert.match(result.draft,/확인한 뒤/);
  assert.doesNotMatch(result.draft,/확정|예약 완료|\d+원/);
});
test('모바일 대화의 작성 날짜와 시각은 주문 날짜나 픽업 시각이 아니다',()=>{
  for(const head of ['2026년 12월 15일 오후 2:10, ','2026. 12. 15. 오후 2:10, ','오후 2:10, ']){
    const line=head+'가상손님 : 초코 1호 1개';
    const r=organize(line,{},rule,now);
    assert.equal(r.fields.date,undefined);assert.equal(r.fields.time,undefined);
    assert.ok(r.missing.includes('픽업 시각'));assert.ok(r.missing.includes('수령일'));
    assert.equal(organize(line+'\n'+head+'다른 사람 : 12월 23일',{},rule,now).draft,'');
  }
  assert.equal(organize('다른 날짜 형식 오후 2:10, 손님 : 초코 1호 1개',{},rule,now).draft,'');
});
test('주문 맨 앞 시각과 문구, 두 번째 시각을 모바일 발신자 이름으로 지우지 않는다',()=>{
  for(const line of ['오후 3:00, 문구: 축하해','오후 3:00, 문구 : 축하해']){
    const r=organize(line+'\n12월 20일 딸기 케이크 1호 1개',{},rule,now);
    assert.equal(r.fields.time,'오후 3시');assert.equal(r.fields.lettering,'축하해');
    assert.ok(r.review);assert.equal(r.draft,'');
  }
  for(const text of ['오후 2:00, 주문: 12월 20일 오후 3시 딸기 케이크 1호 1개 레터링 없음',
      '2026. 12. 20. 오후 2:00, 오후 3:00 딸기 케이크 1호 1개 레터링 없음']){
    assert.equal(organize(text,{},rule,now).draft,'');
  }
});
test('복수 발신자, 주문 변경, 모호한 두 시간, 수량 충돌, 알레르기와 비주문은 수동 검토한다',()=>{
  for(const text of [
    '[고객] [오후 2:02] '+short+'\n[나] [오후 2:04] 오후 4시 1호 드릴까요?',
    complete+' 2호로 바꿔 주세요.',complete+' 또는 오후 4시',complete+' 2개',
    complete+' 알레르기가 있어요.', '오늘 오후 3시 딸기 케이크 한 개', '감사합니다', '케이크 가격만 알려주세요.',
    '12월 16일 딸기 케이크 1호 1개를 두 분이 각각 받아갈게요.', complete+' 환불'
  ]){
    const r=organize(text,{},rule,now);
    assert.equal(r.review,true,text);assert.equal(r.draft,'',text);
  }
});
test('주인 기준은 승인 전에는 제안일 뿐이다. 단위 변환, 부분 제안과 예외를 구분한다',async t=>{
  const {root,call}=create(t);
  const text='당일 주문은 받지 않고 최소 이틀 전에 예약받아요. 레터링은 10자까지 무료고요.';
  assert.deepEqual((await call('chatSuggest',{text})).data,rule);
  assert.deepEqual(suggest('최소 2일 전 예약, 레터링 10자까지 무료'),rule);
  assert.deepEqual(suggest('최소 준비시간: 72시간'),{leadHours:72,freeLetters:null});
  assert.deepEqual(suggest('문구는 0자까지 무료'),{leadHours:null,freeLetters:0});
  for(const bad of ['12월 20일 전까지 예약해 주세요','2, 3일 전에 주문','2 또는 3일 전에 예약'])assert.throws(()=>suggest(bad),/AMBIGUOUS/);
  for(const bad of ['최소 24시간 전 예약, 48시간 전에도 예약', '레터링은 12자까지 무료가 아니에요','레터링 99자까지 무료','최소 45일 전 예약','1~2일 전 주문','취소는 1일 전까지','입금은 2일 전까지','주문은 1.5일 전까지']){
    assert.throws(()=>suggest(bad),undefined,bad);
  }
  await call('chatOrganize',{revision:'0',text:short+' 규칙 저장: '+text});
  assert.deepEqual(fs.readdirSync(root),[]);
});
test('48시간 경계와 공방의 실제 준비시간이 다르면 두 기준을 임의로 합치지 않는다',()=>{
  assert.equal(organize(complete,{},rule,now).review,false);
  const early=organize(complete.replace('3시','2시 59분'),{},rule,now);
  assert.ok(early.review);assert.equal(early.draft,'');assert.ok(early.warnings.includes('최소 준비시간이 부족합니다.'));
  const mismatch=organize(complete,{pricing:'최소 준비시간: 24시간'},rule,now);
  assert.equal(mismatch.draft,'');assert.match(mismatch.summary,/사업계획서/);
  assert.equal(organize(complete,{pricing:'최소 준비시간: 48시간'},rule,now).review,false);
});
test('공백과 결합 이모지, 무료 글자 수의 경계와 기존 레터링 추가금을 구분한다',()=>{
  const text=complete.replace('레터링 없음',"문구 '축하 👨‍👩‍👧‍👦'");
  const good=organize(text,{},{...rule,freeLetters:4},now);
  assert.equal(good.review,false);assert.match(good.summary,/레터링 4자/);
  const extra=organize(text,{},{...rule,freeLetters:3},now);
  assert.equal(extra.draft,'');assert.match(extra.summary,/추가 비용/);
  assert.equal(organize(text,{pricing:'레터링 추가금: 3,000원'},rule,now).review,true);
  for(const order of [complete,complete.replace('레터링 없음',''),text]){
    for(const [freeLetters,price] of [[10,'3,000'],[0,'0'],[5,'0']]){
      const r=organize(order,{pricing:'레터링 추가금: '+price+'원'},{...rule,freeLetters},now);
      assert.equal(r.draft,'');assert.match(r.summary,/사업계획서의 레터링 추가금/);
    }
  }
  assert.equal(organize(complete,{pricing:'레터링 추가금: 3,000원'},{...rule,freeLetters:0},now).review,false);
  // 콜론 없이 적은 추가금은 레터링이 있는 주문에서만 무료 기준과 대조한다
  const plain=order=>organize(order,{pricing:'레터링 추가금 3,000원'},{...rule,freeLetters:5},now).review;
  assert.deepEqual([plain(complete),plain(text)],[false,true]);
});
test('이번 주문에 적용한 기준은 다른 주문과 재시작에 남지 않는다',async t=>{
  const {root,call}=create(t);
  const text=short.replace('12월 23일','2099년 12월 23일');
  const item=await call('chatOrganize',{text,revision:'0',once:{leadHours:48,freeLetters:2}});
  assert.equal(item.data.review,true);assert.equal(item.data.draft,'');
  assert.equal((await call('chatOrganize',{text,revision:'0'})).data.review,false);
  assert.equal((await call('chatOrganize',{text,revision:'0',once:{leadHours:null,freeLetters:null}})).code,'LIMITS');
  assert.equal(ruleStore(root,'fixture-cake').snapshot().freeLetters,null);
  assert.deepEqual(fs.readdirSync(root),[]);
});
test('손상된 기준 파일은 보존하고 정리 결과만 보여 준다. 복구하면 옛 화면의 저장을 거부한다',async t=>{
  const {call,root}=create(t);
  const saved=(await call('chatSave',{revision:'0',...rule})).data;
  const file=path.join(root,fs.readdirSync(root)[0],'order-rules.sqlite');
  const original=fs.readFileSync(file);
  fs.writeFileSync(file,'unreadable bytes');
  const broken=(await call('chatRules')).data;
  assert.equal(broken.unavailable,true);
  const text=short.replace('12월 23일','2099년 12월 23일');
  const check=await call('chatOrganize',{text,revision:broken.revision});
  assert.equal(check.data.review,true);
  assert.equal(check.data.draft,'');assert.equal(check.data.fields.count,'1개');
  assert.match(check.data.summary,/공방 기준을 읽지/);
  const once=await call('chatOrganize',{text,revision:broken.revision,once:{leadHours:48,freeLetters:2}});
  assert.match(once.data.summary,/공방 기준을 읽지/);assert.match(once.data.summary,/무료 기준 2자/);
  assert.equal(once.data.draft,'');
  assert.equal((await call('chatClear',{revision:broken.revision})).code,'STORE');
  assert.equal(fs.readFileSync(file,'utf8'),'unreadable bytes');
  fs.writeFileSync(file,original);
  assert.equal((await call('chatSave',{revision:broken.revision,...rule})).code,'STORE');
  assert.equal((await call('chatOrganize',{revision:broken.revision,text})).code,'STALE');
  assert.deepEqual((await call('chatRules')).data,saved);
});
test('계획서 읽기 실패는 미설정과 다르며 초기 생성 중 빈 파일은 다음 저장에서 회복한다',async t=>{
  const {call,root}=create(t);
  const text=short.replace('12월 23일','2099년 12월 23일');
  const revision=(await call('chatSave',{revision:'0',...rule})).data.revision;
  const r=(await call('chatOrganize',{revision,text},{settings:async()=>null})).data;
  assert.ok(r.review);assert.equal(r.draft,'');assert.match(r.summary,/사업계획서를 읽지/);
  assert.doesNotMatch(r.summary,/최소 준비시간 48시간/);
  fs.truncateSync(path.join(root,fs.readdirSync(root)[0],'order-rules.sqlite'));
  assert.equal((await call('chatRules')).data.revision,'0');
  assert.equal((await call('chatSave',{revision:'0',...rule})).data.leadHours,48);
});
test('회원 삭제 중이거나 삭제 전에 열었던 작업에서는 공방 기준을 다시 저장할 수 없다',t=>{
  const guard=require('../src/write-guard.cjs');
  const home=tmp(t),owner='fixture-cake',root=path.join(home,'Estimate');
  const store=ruleStore(root,owner);
  guard.configure({classifyPath:require('../src/storage-roots.cjs').classifyPath(home)});
  t.after(()=>guard.resetForTest());
  const before=guard.capture({member:owner,product:'estimate'});
  const write=()=>store.change('chatSave',{revision:'0',...rule},()=>true);
  const lock=guard.beginWipe({member:owner,product:'estimate'});
  try{
    assert.throws(write,{code:'DATA_DELETING'});
    assert.equal(fs.existsSync(root),false);
  }finally{lock.unlock();}
  assert.throws(()=>guard.run(before,write),{code:'DATA_DELETING'});
  assert.equal(store.snapshot().revision,'0');
  assert.equal(write().leadHours,48);
});

test('회원별 보존, 수정, 같은 내용 재저장, 한 단계 복원과 이전본 포함 삭제',async t=>{
  const {store,call,root}=create(t);
  const save=await call('chatSave',{...rule,revision:'0'});
  const revision=save.data.revision;
  assert.notEqual(revision,'0');
  assert.deepEqual(ruleStore(root,'fixture-cake').snapshot(),save.data);
  assert.equal(ruleStore(root,'fixture-two').snapshot().revision,'0');
  const next=(await call('chatSave',{revision,leadHours:24,freeLetters:null})).data;
  assert.deepEqual((await call('chatSave',{revision:next.revision,leadHours:24,freeLetters:null})).data,next);
  assert.equal((await call('chatClear',{revision})).code,'STALE');
  const undo=await call('chatUndo',{revision:next.revision});
  assert.equal(undo.data.canUndo,false);
  assert.equal(undo.data.leadHours,48);
  assert.equal(undo.data.freeLetters,10);
  assert.equal((await call('chatUndo',{revision:undo.data.revision})).code,'UNDO');
  const clear=await call('chatClear',{revision:undo.data.revision});
  assert.equal(clear.data.freeLetters,null);assert.equal(clear.data.leadHours,null);
  assert.equal(clear.data.canUndo,false);assert.deepEqual(store.snapshot(),clear.data);
  assert.equal((await call('chatSave',{...rule,revision:'0'})).code,'STALE');
});
test('저장 직전 계정이 바뀌면 복원하고, 입력·오래된 정리 결과에 원문이 새지 않는다',async t=>{
  const {call,store}=create(t);
  let count=0;
  assert.throws(()=>store.change('chatSave',{revision:'0',...rule},()=>++count===1),/AUTH_CHANGED/);
  assert.equal(store.snapshot().revision,'0');
  for(const obj of [{...rule,owner:'another'}, {...rule,text:short},{...rule,freeLetters:51},{...rule,leadHours:-1},{...rule,leadHours:2.5},{...rule,leadHours:'48'},{leadHours:null,freeLetters:null}]){
    assert.equal((await call('chatSave',{revision:'0',...obj})).ok,false);
  }
  const pending=Promise.withResolvers();
  const order=call('chatOrganize',{text:short,revision:'0'},{settings:()=>pending.promise});
  await call('chatSave',{revision:'0',...rule});pending.resolve({});
  assert.equal((await order).code,'STALE');
  assert.equal((await call('chatOrganize',{text:'x'.repeat(6001),revision:'0'})).code,'VALUE');
  const failed=await call('chatOcr',{bytes:new Uint8Array([1])},{readImage:async()=>{throw Error(short);}});
  assert.equal(failed.code,'OCR');assert.ok(!JSON.stringify(failed).includes(short));
  const wait=Promise.withResolvers();let active=true;
  const read=call('chatOcr',{bytes:new Uint8Array([1])},{valid:()=>active,readImage:()=>wait.promise});
  active=false;wait.resolve(short);
  assert.equal((await read).code,'AUTH_CHANGED');
  assert.equal((await call('chatOcr',{bytes:new Uint8Array(8*1024*1024+1)})).code,'IMAGE');
});
test('실제 견적 IPC에서 다른 창을 거부하고 승인한 기준은 같은 회원의 메일과 오늘에 적용된다',async t=>{
  const root=tmp(t),handlers=new Map();
  let panel,owner='fixture-cake',generation=1;
  const text=short.replace('12월 23일','2099년 12월 23일');
  const thread={status:'reply',id:'x',boxId:'box',request:text,cakeOrder:cakeNote(text),reading:{complete:true}};
  class Window extends EventEmitter{
    constructor(){super();panel=this;}
    webContents={mainFrame:{},getURL:()=>this.webContents.mainFrame.url,send(){},setWindowOpenHandler(){},on(){}};
    isDestroyed(){return false;}
    async loadURL(url){this.webContents.mainFrame.url=url;}
    show(){} destroy(){this.emit('closed');}
  }
  const local=process.env.LOCALAPPDATA;process.env.LOCALAPPDATA=root;
  t.after(()=>{if(local===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=local;});
  const safeStorage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v).reverse(),decryptString:v=>Buffer.from(v).reverse().toString()};
  const w=createEstimateWindow({BrowserWindow:Window,userData:root,getParent:()=>null,deviceEnabled:true,safeStorage,notify(){},
    getBinding:()=>({owner,generation}),readPlan:async()=>({ok:true,canon:{identity:{industry:'케이크 공방'}}}),
    ipcMain:{handle:(k,v)=>handlers.set(k,v)}, session:{fromPartition:()=>({setPermissionRequestHandler(){},setPermissionCheckHandler(){},webRequest:{onBeforeRequest(){}}})},
    serviceFactory:()=>({opened(){},close(){},snapshot:async()=>({ok:true,data:{
      boxes:[{id:'box',label:'연습',provider:'naver',phase:'complete'}],threads:[thread]}})})});
  t.after(()=>w.close());
  const action=handlers.get('synk:estimate-action');
  const evt=()=>({sender:panel.webContents,senderFrame:panel.webContents.mainFrame});
  await w.open();const first=evt();
  assert.equal((await action({...first,senderFrame:{}},'chatRules',{})).ok,false);
  assert.equal((await action(first,'chatSave',{revision:'0',leadHours:48,freeLetters:2})).ok,true);
  const mail=await handlers.get('synk:estimate-read')(evt());
  assert.equal(mail.data.threads[0].status,'review');assert.equal(mail.data.threads[0].replyDraft,'');
  assert.match(mail.data.threads[0].reason,/추가 비용/);
  const initial=(await w.opsSnapshot()).data;
  assert.equal(initial.threads[0].orderRules.freeLetters,2);
  assert.equal(initial.watch.enabled,false);
  assert.equal(await w.setWatch('on'),require('../src/solio-customer-copy.json').on);
  panel.destroy();
  const background=(await w.opsSnapshot()).data;
  assert.equal(background.watch.enabled,true);
  assert.equal(background.threads[0].orderRules.freeLetters,2);
  assert.equal(background.threads[0].status,'review');
  assert.equal((await action(first,'chatRules',{})).ok,false);
  await w.open();
  assert.equal((await action(first,'chatRules',{})).ok,false);
  assert.equal((await action(evt(),'chatRules',{})).data.freeLetters,2);
  assert.equal(await w.setWatch(false),true);
  owner='fixture-next';generation++;w.sync();await w.open();
  assert.equal((await action(first,'chatClear',{revision:'0'})).ok,false);
  assert.equal((await action(evt(),'chatRules',{})).data.freeLetters,null);
  assert.equal((await w.opsSnapshot()).data.threads[0].status,'reply');
  owner='fixture-cake';generation++;w.sync();await w.open();
  assert.equal((await action(evt(),'chatRules',{})).data.freeLetters,2);
});

