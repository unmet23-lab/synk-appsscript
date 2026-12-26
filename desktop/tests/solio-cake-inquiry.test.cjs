'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {cakeShop,cakeNote,describe,fromMessage,projectOrder,caseNote}=require('../src/solio-cake-inquiry.cjs');
const {fromThread}=require('../src/estimate-gmail.cjs');
const {openVault}=require('../src/estimate-store.cjs');
const {createEstimateService}=require('../src/estimate-service.cjs');
const {createEstimateWindow}=require('../src/estimate-window.cjs');
const {addMail,fromApp}=require('../src/solio-ops-sources.cjs');
const {build}=require('../src/solio-ops-sales.cjs');

const input='12월 23일에 딸기 케이크 한 개,\n‘생일 축하해’라고 써 주세요.';
const plan={ok:true,canon:{identity:{industry:'주문제작 레터링 케이크'}}};
const complete="12월 23일 오후 3시 딸기 케이크 1호 한 개, 레터링 없이 주문할 수 있나요?";
const gmail=(body=input,id='m1',at=1,labels=[])=>({id,internalDate:String(at),labelIds:labels,
  payload:{mimeType:'text/plain',headers:[{name:'Subject',value:'예약 문의'},
    {name:'From',value:labels.length?'shop@example.org':'client@example.org'},
    {name:'To',value:labels.length?'client@example.org':'shop@example.org'}],body:{data:Buffer.from(body).toString('base64url')}}});
const thread=(...messages)=>fromThread({id:'box',label:'shop@example.org'},{id:'t1',messages});

test('주문 네 가지를 정리하고 적지 않은 두 항목만 묻는다',()=>{
  assert.ok(cakeShop(plan.canon.identity));
  assert.ok(!cakeShop({industry:'촬영 스튜디오'}));
  const note=cakeNote(input);
  assert.deepEqual(note.fields,{date:'12월 23일',flavor:'딸기 케이크',count:'1개',lettering:'생일 축하해'});
  const {missing,draft}=describe(note);
  assert.deepEqual(missing,['픽업 시각','크기']);
  assert.match(draft,/픽업 시각과 크기/);
  assert.doesNotMatch(draft,/수량|날짜|수령일|딸기|생일|문구|레터링|예약 확정/);
});
test('날짜, 시각, 크기, 케이크 수량과 문구 속 숫자를 구별한다',()=>{
  const note=cakeNote("2026-12-24 16:30 픽업 2호 초코 케이크 두 개에 ‘1월 1일 3시 1호 1개’라고 적어 주세요.");
  assert.deepEqual(note.fields,{date:'2026년 12월 24일',time:'16시 30분',size:'2호',flavor:'초코 케이크',count:'2개',lettering:'1월 1일 3시 1호 1개'});
  assert.equal(note.review,false);
  assert.equal(cakeNote(complete).fields.lettering,'없음');
  const result=describe(cakeNote(complete));
  assert.ok(result.draft);
  assert.deepEqual(result.missing,[]);
  assert.doesNotMatch(result.draft,/\?|확정|원입니다|알려 주/);
  assert.deepEqual(describe(cakeNote("오후 3시 픽업으로 2호 초코 케이크에 '졸업 축하해요' 문구를 넣어 예약하고 싶어요.")).missing,['수령일','수량']);
});
test('잘못된 날짜, 복수 조건, 변경, 거절과 민감 조건은 초안을 보류한다',()=>{
  for(const issue of ['2월 30일','12월 23일 또는 12월 24일','오후 14시','16:64','3시 픽업','1호나 2호','딸기 혹은 초코','두 개 또는 한 개','취소','변경','환불','연락하지 마세요','알레르기','배송']){
    assert.equal(describe(cakeNote('케이크 주문 문의 '+issue)).draft,'',issue);
  }
  assert.equal(cakeNote('촬영 견적 부탁드립니다.'),null);
  assert.equal(cakeNote('감사합니다.\n> '+complete),null);
  assert.equal(cakeNote('사양 문의\n-----Original Message-----\n'+input),null);
  assert.ok(!JSON.stringify(cakeNote("케이크에 '010-0000-0000'이라고 적어 주세요.")).includes('010-0000'));
  for(const key of ['partialBody','hasAttachments','automatic','copied','outgoing','draft','bulk','uncertain','possibleSelf','excluded'])
    assert.equal(fromMessage({text:input,[key]:true}),null);
});
test('소수 금액과 개수 범위, 초와 케이크를 섞지 않는다',()=>{
  for(const amount of ['예산 3.5만원','가격 3.5만 원','35000원','3.5만원']){
    const note=cakeNote('딸기 케이크 한 개 주문, '+amount);
    assert.equal(note.fields.date,undefined);
    assert.match(describe(note).draft,/수령일/);
  }
  for(const range of ['1/2 사이즈','1-2개','2~3개','1~2호','15~16시','3:00','12월 23일 또는 24일','12월 23일이나 24일']){
    const note=cakeNote('딸기 케이크 주문 '+range);
    assert.equal(note.fields.date,undefined,range);
    assert.equal(describe(note).draft,'',range);
  }
  assert.equal(cakeNote('딸기 케이크 하나, 초 2개 부탁드려요.').fields.count,'1개');
  assert.equal(cakeNote('케이크 예약 문의 레터링: 생일 축하해 12월 23일 오후 3시 픽업').review,true);
  assert.equal(cakeNote('케이크 예약 문의 레터링은 필요 없어요.').review,false);
  for(const faq of ['케이크 보관은 어떻게 하나요?','딸기 케이크 보관법 문의','케이크 픽업 위치가 어디인가요?','케이크 주문 방법이 궁금합니다.'])
    assert.equal(cakeNote(faq,'케이크 주문 문의'),null,faq);
});
test('Gmail 본문 전체를 읽고 진행 상태와 업종을 지킨다',()=>{
  const original=thread(gmail());
  const ready=projectOrder(original,true);
  assert.match(ready.reason,/12월 23일/);
  assert.match(ready.replyDraft,/픽업 시각과 크기/);
  assert.equal(ready.evidence,original.evidence);
  assert.equal(ready.evidenceId,original.evidenceId);
  assert.equal(ready.cakeOrder,undefined);
  const other=projectOrder(original,false);
  assert.equal(other.cakeOrder,undefined);
  assert.equal(other.replyDraft,original.replyDraft);
  for(const flags of [{sentQuoteReply:true},{awaitingEvidence:true},{orderUncertain:true},{needsReceiptReview:true},{status:'done'},{status:'review',reason:'발신자 확인'}])
    assert.equal(projectOrder({...original,...flags},true).replyDraft,original.replyDraft);
  for(const label of ['SENT','DRAFT']){
    const after=thread(gmail(),gmail('안녕하세요.','m2',2,[label]));
    assert.doesNotMatch(projectOrder(after,true).replyDraft,/픽업 시각/);
  }
  const review=projectOrder(thread(gmail('12월 24일 또는 25일 중 케이크 주문 가능할까요? 12월 23일도 괜찮아요.')),true);
  assert.equal(review.status,'review');
  assert.equal(review.replyDraft,'');
});
test('Gmail에서 발신자가 일치한 보완 답변만 직전 주문과 합친다',()=>{
  const follow=gmail("오후 3시 픽업, 1호로 해주세요.",'m3',3);
  const first=gmail(),asked=gmail('시각과 크기를 알려 주세요.','m2',2,['SENT']);
  const ready=projectOrder(thread(first,asked,follow),true);
  assert.match(ready.reason,/여섯 항목/);
  assert.doesNotMatch(ready.replyDraft,/알려 주/);
  const named=gmail('케이크는 1호로, 오후 3시 픽업할게요.','m3',3);
  named.payload.headers[0].value='Re: 케이크 예약 문의';
  assert.match(projectOrder(thread(first,asked,named),true).reason,/여섯 항목/);
  const conflict=gmail('케이크 수령일은 12월 24일로 해 주세요.','m3',3);
  assert.equal(projectOrder(thread(first,asked,conflict),true).replyDraft,'');
  follow.payload.headers.find(h=>h.name==='From').value='someone@example.org';
  assert.doesNotMatch(projectOrder(thread(first,asked,follow),true).reason,/딸기/);
  const other=gmail("오후 3시 픽업, 1호로 해주세요.",'m4',10*86400000);
  assert.doesNotMatch(projectOrder(thread(first,other),true).reason,/딸기/);
  assert.equal(cakeNote('케이크 보관법이 궁금해요.'),null);
});
for(const provider of ['naver','outlook'])test(provider+' 새 메일 수신, 부분 검사, 재열기 및 처리 완료',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cake-order-'));
  const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
  const open=()=>openVault({root,owner:'cake-fixture',safe});
  let vault=open();
  t.after(()=>{vault.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:3});});
  const box=vault.register({provider,label:'shop@example.org',subject:'test',credential:{}});
  const m={id:'in1',evidenceId:'in1',threadId:'one',at:1,subject:'주문 문의',text:input,
    originalRef:{folder:'INBOX',uidvalidity:1,uid:1}};
  vault.commit(box,{reset:true,messages:[m],cursor:{provider,phase:'scan'}});
  const pending=vault.snapshot({}).threads[0];
  assert.doesNotMatch(projectOrder(pending,true).replyDraft,/픽업 시각/);
  vault.commit(box,{complete:true,cursor:{provider,phase:'done'}});
  vault.close();
  const saved=fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>e.isFile());
  assert.ok(saved.length);
  for(const entry of saved){
    const bytes=fs.readFileSync(path.join(entry.parentPath,entry.name));
    for(const value of ['생일 축하해','딸기 케이크','cakeOrder'])assert.equal(bytes.includes(Buffer.from(value)),false);
  }
  vault=open();
  const ready=projectOrder(vault.snapshot({}).threads[0],true);
  assert.match(ready.replyDraft,/픽업 시각과 크기/);
  assert.match(ready.reason,/딸기/);
  vault.runAction('mark',{threadId:ready.id,evidenceId:ready.evidenceId});
  assert.equal(projectOrder(vault.snapshot({}).threads[0],true).status,'done');
  vault.commit(box,{messages:[{...m,id:'in2',evidenceId:'in2',at:2,text:'케이크는 오후 3시 1호로 부탁드려요.'}],
    complete:true,cursor:{provider,phase:'done'}});
  const later=projectOrder(vault.snapshot({}).threads[0],true);
  assert.equal(later.status,'review');
  assert.equal(later.replyDraft,'');
});
test('실제 동기화 서비스에서 확인 중인 메일함은 겹쳐 읽지 않는다',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cake-watch-'));
  const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
  const owner='watch-fixture',vault=openVault({root,owner,safe});
  vault.register({provider:'naver',label:'shop@example.org',subject:'test',credential:{}});
  vault.close();
  const wait=Promise.withResolvers(),started=Promise.withResolvers();
  let scans=0;
  const service=createEstimateService({root,owner,safe,isCurrent:()=>true,readConfig:async()=>({}),
    fetcher:async()=>{throw Error('offline');},naver:{scanNaver:async({commit})=>{
      scans++;started.resolve();await wait.promise;
      await commit({reset:true,complete:true,cursor:{},messages:[{id:'m1',at:1,threadId:'t1',text:input,subject:'케이크 예약 문의'}]});
    }}});
  t.after(()=>{service.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:3});});
  await service.opened();await started.promise;
  await service.action('scan',{});await service.action('scan',{});
  assert.equal(scans,1);
  wait.resolve();await settle();
  const result=await service.snapshot();
  assert.match(projectOrder(result.data.threads[0],true).replyDraft,/픽업 시각과 크기/);
  await service.action('scan',{});
  await settle();assert.equal(scans,2);
});
function folder(...entries){
  const ctx={canon:plan.canon.identity,files:[],today:'2026-12-14',state:{},tables:{}};
  entries.forEach(([direction,text,sender='client'],i)=>{
    const bytes=Buffer.from('From: Shop <'+sender+'@example.org>\r\nSubject: Booking\r\nContent-Type: text/plain; charset=utf-8\r\nDate: Thu, 10 Dec 2026 1'+i+':00:00 +0900\r\nMessage-ID: <'+i+'@example.org>\r\n\r\n'+text+'\r\n');
    ctx.files.push({name:'메일/'+direction+'/R1/'+i+'.eml',bytes});
  });
  addMail(ctx,[],[]);
  return build(ctx).filter(c=>c.kind==='lead'&&!c.blocked);
}
test('엑셀 없이 같은 고객의 원본 메일만으로 보완 답변을 반영한다',()=>{
  const first=['수신',input],last=['수신','오후 3시 픽업, 1호로 해주세요.'];
  assert.match(folder(first)[0].draft,/픽업 시각과 크기/);
  const card=folder(first,['발신','시각과 크기를 알려 주세요.','shop'],last)[0];
  assert.match(card.detail,/여섯 항목/);
  assert.doesNotMatch(card.draft,/알려 주/);
  assert.equal(card.outputs.length,2);
  assert.ok(!folder(first,['수신','예약 취소해 주세요.'])[0]?.draft);
  assert.ok(!folder(first,['발신','답장입니다.','shop'])[0]?.draft);
  assert.ok(!folder(first,[...last,'different']).some(c=>c.draft||c.detail?.includes('딸기')));
  assert.equal(caseNote([input,'초코로 바꿔 주세요.']).review,true);
  assert.match(folder(first,['수신','케이크는 1호로, 오후 3시 픽업할게요.'])[0].detail,/여섯 항목/);
  assert.equal(caseNote([input,'케이크 수령일은 12월 24일로 해 주세요.']).review,true);
});
function fixture(readPlan,device={}){
  const ignore=()=>{},handlers={},actions=[];
  let binding={owner:'test-member',generation:1},instance,rows=[];
  class BrowserWindow extends EventEmitter{
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:ignore});
    async loadURL(url){instance=this;this.webContents.mainFrame={url};}
    show(){} isDestroyed(){return false;} destroy(){this.emit('closed');}
  }
  const boxes=[{id:'box',label:'shop@example.org',provider:'naver',phase:'complete'}];
  const snapshot=()=>({ok:true,data:{threads:rows,selectedThreads:rows,boxes}});
  const windows=createEstimateWindow({BrowserWindow,ipcMain:{handle:(id,f)=>{handlers[id]=f;}},
    session:{fromPartition:()=>({setPermissionRequestHandler:ignore,setPermissionCheckHandler:ignore,webRequest:{onBeforeRequest:ignore}})},
    userData:'synthetic-vault',getBinding:()=>binding,getParent:ignore,readPlan,...device,
    serviceFactory:()=>({opened:ignore,close:ignore,snapshot,action:name=>{actions.push(name);rows=[thread(gmail())];return snapshot();}})});
  return {windows,actions,boxes,hide:()=>instance.destroy(),expire(){binding=null;windows.sync();},read:()=>handlers['synk:estimate-read']({sender:instance.webContents,senderFrame:instance.webContents.mainFrame})};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('창이 열린 동안 자동 재확인한 새 문의가 견적 비서와 가게 업무에 표시되고 닫으면 멈춘다',async t=>{
  // 문의에 적힌 픽업 날(12월 23일)이 지나면 초안을 내지 않으므로 시계도 그 앞에 세운다
  t.mock.timers.enable({apis:['setTimeout','Date'],now:new Date('2026-12-14T10:00:00+09:00')});
  const app=fixture(async()=>plan);
  await app.windows.open();
  assert.deepEqual((await app.read()).data.threads,[]);
  t.mock.timers.tick(299999);await settle();
  assert.deepEqual(app.actions,[]);
  t.mock.timers.tick(1);await settle();
  assert.deepEqual(app.actions,['scan']);
  const view=await app.read();
  assert.match(view.data.selectedThreads[0].replyDraft,/픽업 시각과 크기/);
  const card=fromApp({estimate:await app.windows.opsSnapshot(),plan},[]).cards[0];
  assert.equal(card.draft,view.data.threads[0].replyDraft);
  assert.match(card.detail,/딸기 케이크/);
  app.windows.close();t.mock.timers.tick(300000);await settle();
  assert.deepEqual(app.actions,['scan']);
});
test('다른 업종, 계획 읽기 실패, 로그인 전환 중에는 추가로 스캔하지 않는다',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const read of [async()=>({ok:true,canon:{identity:{industry:'의류'}}}),async()=>{throw Error('unavailable');}]){
    const app=fixture(read);await app.windows.open();
    t.mock.timers.tick(300000);await settle();app.windows.close();
    assert.deepEqual(app.actions,[]);
  }
  const wait=Promise.withResolvers(),app=fixture(()=>wait.promise);
  await app.windows.open();t.mock.timers.tick(300000);app.expire();wait.resolve(plan);await settle();
  assert.deepEqual(app.actions,[]);
});

test('켜 둔 확인은 창을 닫아도 현재 로그인과 연결한 메일함에서만 이어지며 늦은 응답을 무시한다',async t=>{
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-watch-')),local=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=userData;
  t.after(()=>{if(local===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=local;fs.rmSync(userData,{recursive:true,force:true});});
  const safeStorage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v).reverse(),decryptString:v=>Buffer.from(v).reverse().toString()};
  // 기기 설정을 파일에서 읽는 동안은 실제 시간으로 기다린다
  const later=setTimeout,settle=()=>new Promise(resolve=>later(resolve,60));
  t.mock.timers.enable({apis:['setTimeout']});
  for(const mode of ['off','expire','stop','late','fail','changed','enabled']){
    let read=async()=>plan;
    const f=fixture(()=>read(),{userData:path.join(userData,mode),safeStorage,deviceEnabled:true,notify(){}});
    await f.windows.open();
    const watch=(await f.windows.opsSnapshot()).data.watch;
    assert.equal(watch.enabled,false);
    if(mode!=='off')assert.equal(await f.windows.setWatch('on'),require('../src/solio-customer-copy.json').on);
    f.hide();
    if(mode==='expire')f.expire();
    if(mode==='stop')await f.windows.setWatch(false);
    if(mode==='changed')f.boxes[0].label='another@example.org';
    if(mode==='fail')read=async()=>null;
    const wait=Promise.withResolvers();
    if(mode==='late')read=()=>wait.promise;
    t.mock.timers.tick(300000);await settle();
    if(mode==='late'){await f.windows.setWatch(false);wait.resolve(plan);await settle();}
    assert.deepEqual(f.actions,mode==='enabled'?['scan']:[],mode);
    if(mode==='enabled'){
      assert.ok((await f.windows.opsSnapshot()).data.watch.enabled);
      await f.windows.open();f.hide();
      t.mock.timers.tick(300000);await settle();
      assert.equal(f.actions.length,2);
      await f.windows.setWatch(false);
      t.mock.timers.tick(300000);await settle();
      assert.equal(f.actions.length,2);
      const closed=await f.windows.opsSnapshot();
      assert.ok(closed.data.closedAt&&closed.data.watchStopped);
      assert.ok(!closed.data.threads.some(c=>c.replyDraft||c.request||c.evidence));
    }
    if(mode==='changed')assert.ok((await f.windows.opsSnapshot()).data.watchStopped);
    // 가게 정보를 잠깐 읽지 못한 것으로는 끄지 않고 다시 본다
    if(mode==='fail')assert.ok((await f.windows.opsSnapshot()).data.watch.retrying);
    f.windows.close();
  }
});

test('크기 뒤 명시 수량과 레터링 제외를 구분하며 질문과 상충하는 요청은 확정하지 않는다',()=>{
  const read=s=>cakeNote(s,'케이크 주문');
  const one=read('5월 20일 딸기 1호 하나요. 레터링은 빼 주세요.');
  assert.equal(one.fields.count,'1개');
  assert.equal(one.fields.lettering,'없음');
  const two=read('12월 24일 오후 6시에 딸기 1호 2개, 레터링은 빼 주세요.');
  assert.equal(two.fields.count,'2개');
  assert.equal(two.fields.lettering,'없음');
  assert.equal(two.review,false);
  assert.equal(read('딸기 1호 하나요? 레터링은 빼 주세요?').fields.count,undefined);
  assert.equal(read('딸기 1호 하나요. 문구는 빼 주세요 말고 다시 넣어주세요').review,true);
  assert.equal(read('딸기 1호 하나요. 2개요.').review,true);
  assert.equal(read('레터링은 “1호 하나요” 부탁해요. 딸기 케이크 2호').fields.count,undefined);
  assert.equal(read('딸기 1호 초 하나요. 레터링은 빼주세요').fields.count,undefined);
});
