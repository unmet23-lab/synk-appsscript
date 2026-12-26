'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOps}=require('../src/solio-ops-host.cjs');
const {fromThread}=require('../src/estimate-gmail.cjs');
const {cakeNote,projectOrder}=require('../src/solio-cake-inquiry.cjs');
const {shopNote}=require('../src/solio-order-shop.cjs');
const box={id:'box',label:'shop@example.org',phase:'complete'};
const order='2026년 12월 23일 오후 3시 픽업, 피스타치오 케이크 1호 한 개, 레터링 없이 주문 가능할까요?';
const plan=()=>({ok:true,canon:{identity:{industry:'케이크 공방'},
  essence:{products:'딸기 케이크, 피스타치오 케이크, 쑥 케이크',pricing:'피스타치오 케이크 1호 42,000원;시간당 제작 한도: 1개;최소 준비시간: 24시간;휴무일: 월요일'},
  taste:{referenceNotes:'공고|2026-12-20|상점 모집|신청서|https://example.org/go;경쟁사|2026-12-10|상점|1호 4만원|https://example.org/shop;경쟁사|2026-12-12|상점|1호 5만원|https://example.org/shop'}}});
const subject='[케이크 주문 / 매장] 주문 가능 여부 및 진행 방법 문의드립니다';
test('예약 뒤 가게 가격이 바뀌어도 기존 합의를 재확인하고 준비시간이 시작된 뒤 처리한다',async t=>{
  const f=app(t);let d=await f.read();const id=find(d).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  f.input.plan.canon.essence.pricing='피스타치오 케이크 1호 55,000원;최소 준비시간: 24시간';
  d=await f.read();assert.ok(choice(d,'recheck'));assert.ok(!choice(d,'paid'));
  d=await f.read(d,id,'recheck');assert.match(find(d).title,/42,000원/);
  Object.assign(f.input.estimate.data.threads[0],{status:'review',orderRuleCheck:true});
  f.cfg.now=()=>new Date(2026,11,22,16);f.restart();
  d=await f.read();assert.ok(choice(d,'paid'));assert.ok(!choice(d,'picked'));
});
test('영업시간을 저장하거나 쉬는 날을 더해도 잡아 둔 메일 예약은 그대로고, 답을 기다리는 견적만 그날이 쉬는 날이 되었는지 알린다',async t=>{
  const f=app(t),hours={open:'10:00',close:'20:00',closed:[1],holidays:[],leadHours:24,dayLimit:5};
  f.input.plan.canon.essence.pricing='피스타치오 케이크 1호 42,000원\n영업시간: 10:00~20:00\n최소 준비시간: 24시간\n휴무일: 월요일';
  let d=await f.read();const id=find(d).id;
  d=await f.read(d,id,'quoted');assert.match(find(d).detail,/회신 대기/);
  f.input.hours=hours;d=await f.read();assert.match(find(d).detail,/회신 대기/,'같은 값을 저장했을 뿐이다');
  // 12월 23일 수요일에 받기로 한 견적이다
  for(const off of [{holidays:['2026-12-23']},{closed:[3]},{close:'14:00'}]){
    f.input.hours={...hours,...off};d=await f.read();
    assert.match(find(d).detail,/쉬는 날이 되었거나 받을 수 없는 시각/);assert.ok(!choice(d,'reserved'));
  }
  f.input.hours=hours;d=await f.read(await f.read(),id,'reserved');assert.ok(choice(d,'paid'));
  for(const now of [{...hours,holidays:['2026-12-23'],leadHours:48,dayLimit:1},{...hours,closed:[]},{unavailable:true}]){
    f.input.hours=now;d=await f.read();
    assert.ok(choice(d,'paid')&&!choice(d,'recheck'),JSON.stringify(find(d)));
  }
  f.input.plan.canon.essence.pricing+='\n시간당 제작 한도: 3개';
  assert.ok(choice(await f.read(),'recheck'),'가격 구조를 고치면 전처럼 다시 확인한다');
});
test('견적을 보낸 뒤 그날이 쉬는 날이 되면 없는 새 회신을 찾게 하지 않고 그 까닭을 바로 말한다',async t=>{
  const f=app(t),hours={open:'10:00',close:'20:00',closed:[1],holidays:[],leadHours:24,dayLimit:5},mail=f.input.estimate.data.threads[0];
  f.input.hours=hours;
  let d=await f.read();
  await f.read(d,find(d).id,'quoted');
  // 견적 비서는 받을 수 없게 된 주문을 다시 확인할 글로 돌려놓는다
  Object.assign(mail,{status:'review',orderRuleCheck:true});
  for(const off of [{holidays:['2026-12-23']},{closed:[3]},{close:'15:00'},{open:'16:00'}]){
    f.input.hours={...hours,...off};d=await f.read();
    assert.match(find(d).detail,/^견적을 보낸 뒤 그날이 쉬는 날이/m);assert.doesNotMatch(find(d).detail,/새로운 회신/);assert.ok(!choice(d,'reserved'));
  }
  // 쉬는 날 때문이 아니거나 손님이 정말 글을 더 보냈으면 전처럼 손님 글부터 보게 한다
  f.input.hours=hours;d=await f.read();assert.match(find(d).detail,/^기존 합의 이후 새로운 회신/m);
  f.input.hours={...hours,closed:[3]};mail.activityId='more';d=await f.read();assert.match(find(d).detail,/^기존 합의 이후 새로운 회신/m);
});
test('영업시간에 적어 둔 준비시간을 공방 기준에서 다시 저장해도 잡아 둔 예약을 다시 확인하라고 하지 않는다',async t=>{
  const f=app(t),hours={open:'10:00',close:'20:00',closed:[1],holidays:[],leadHours:24,dayLimit:5},mail=f.input.estimate.data.threads[0];
  f.input.hours=hours;
  let d=await f.read();const id=find(d).id;
  await f.read(await f.read(d,id,'quoted'),id,'reserved');
  const rules=async value=>{mail.orderRules=value;d=await f.read();return choice(d,'recheck')?'recheck':choice(d,'paid')?'paid':'';};
  assert.equal(await rules({leadHours:24,freeLetters:null}),'paid');
  assert.equal(await rules({leadHours:48,freeLetters:null}),'paid','영업시간에 적은 준비시간이 대신한다');
  assert.equal(await rules({leadHours:24,freeLetters:2}),'recheck','무료 글자 수를 새로 정하면 전처럼 다시 확인한다');
  await f.read(d,id,'recheck');
  assert.equal(await rules({leadHours:48,freeLetters:2}),'paid');
  // 영업시간을 저장하기 전이나 앞 판에서 잡은 예약에는 공방 기준의 준비시간까지 적혀 있다
  f.input.hours=null;assert.equal(await rules({leadHours:24,freeLetters:3}),'recheck');
  await f.read(d,id,'recheck');
  f.input.hours=hours;assert.equal(await rules({leadHours:24,freeLetters:3}),'paid');
});
test('답을 기다리는 견적은 지금 저장된 하루 한도와 준비시간으로 다시 보고, 영업시간을 읽지 못하면 예약으로 넘기지 않는다',async t=>{
  const f=app(t,[order,order.replace('3시','5시')]),hours={open:'10:00',close:'20:00',closed:[],holidays:[],leadHours:24,dayLimit:6};
  f.input.plan.canon.essence.pricing='피스타치오 케이크 1호 42,000원';f.input.hours=hours;
  let d=await f.read();
  const [first,second]=d.cards.filter(c=>c.choices.some(k=>k.id==='quoted')).sort((a,b)=>a.title.localeCompare(b.title)).map(c=>c.id);
  for(const id of [first,second])d=await f.read(d,id,'quoted');
  d=await f.read(d,first,'reserved');
  const card=id=>d.cards.find(c=>c.id===id),can=(id,k)=>card(id).choices.some(c=>c.id===k);
  assert.ok(can(first,'paid')&&can(second,'reserved'),JSON.stringify(card(second)));
  f.input.hours={...hours,dayLimit:1};d=await f.read();
  assert.match(card(second).detail,/하루/);assert.ok(!can(second,'reserved'),'낮춘 한도를 넘겨 받지 않는다');assert.ok(can(first,'paid'),'이미 잡은 예약은 그대로다');
  f.input.hours={...hours,leadHours:720};d=await f.read();
  assert.match(card(second).detail,/최소 준비시간/);assert.ok(!can(second,'reserved'));assert.ok(can(first,'paid'));
  f.input.hours={unavailable:true};d=await f.read();
  assert.match(card(second).detail,/영업시간을 읽지 못해/);assert.ok(!can(second,'reserved'),'쉬는 날인지 알 수 없다');assert.ok(can(first,'paid'));
  f.input.hours=hours;d=await f.read();assert.ok(can(second,'reserved'),'다시 저장하면 이어서 받을 수 있다');
  // 준비시간을 이틀로 늘리면 답을 기다리는 기한도 그만큼 당겨진다. 누른 뒤 적기 직전에 그 시각이 지나도 예약으로 넘기지 않는다
  let at=new Date(2026,11,21,10),reads=null;
  f.cfg.now=()=>at;f.cfg.readApp=async()=>{if(reads!==null&&++reads===2)at=new Date(2026,11,21,18);return f.input;};f.restart();
  f.input.hours={...hours,leadHours:48};d=await f.read();assert.ok(can(second,'reserved'));
  reads=0;const late=await f.api.run({action:'choose',revision:d.revision,id:second,choice:'reserved'});
  assert.deepEqual([reads,late.ok,late.code],[2,false,'STALE']);
  assert.match((d=await f.read(),card(second).detail),/최소 준비시간/);
});
test('동기화 중에는 과거 완료 메일 전체가 대기 목록에 나타나지 않는다',async t=>{
  const f=app(t);f.input.estimate.data.boxes=[{...box,phase:'scanning'}];
  const t0=f.input.estimate.data.threads[0];
  f.input.estimate.data.threads=[t0,{...t0,id:'ended',status:'done'},{...t0,id:'waiting',status:'waiting'}];
  const d=await f.read();
  assert.equal(d.cards.filter(c=>c.id.startsWith('inbox-')).length,1);
  f.input.estimate.data.closedAt=Date.now();
  assert.equal((await f.read()).cards.filter(c=>c.id.startsWith('inbox-')).length,1);
});
test('원본 ID가 충돌하면 파일 순서나 첫 메일의 주소 증거와 관계없이 두 건을 보류한다',()=>{
  const {addMail}=require('../src/solio-ops-sources.cjs');
  const file=(job,direction,body,extra='')=>({name:'메일/'+direction+'/'+job+'/in.eml',bytes:Buffer.from([
    'From: test@example.org','To: shop@example.org','Subject: '+subject,'Content-Type: text/plain; charset=utf-8',
    'Date: Mon, 14 Dec 2026 09:00:00 +0900','Message-ID: <mail@example.org>',extra,body].join('\r\n'))});
  const plain=file('A','수신',order);
  for(const other of [file('B','수신',order),file('A','수신','다른 내용'),file('B','발신',order),
      file('A','수신',order,'Content-Disposition: attachment\r\n')]){
    for(const files of [[plain,other],[other,plain]]){
      const ctx={files,state:{},tables:{}};
      addMail(ctx,[],[]);
      assert.ok(!ctx.tables.문의?.length&&!ctx.mailProof?.size);
      assert.ok(!ctx.fileMessages?.some(m=>m.valid));
    }
  }
  const ctx={files:[plain,plain],state:{},tables:{}};
  addMail(ctx,[],[]);assert.equal(ctx.tables.문의.length,1);
});
test('중복 증거는 두 번 답하지 않고 같은 건번호의 서로 다른 주문에 입금을 중복 적용하지 않는다',async t=>{
  const f=app(t);
  const rows=f.input.estimate.data.threads;
  rows.push({...rows[0],id:'different'});
  const d=await f.read();assert.ok(d.cards.filter(c=>c.id.startsWith('inbox-')).every(c=>c.blocked&&!c.draft));
  const {desk}=require('../src/solio-order-desk.cjs');
  const state={order_A:{ref:'C1',stage:'reserved',amount:42000},order_B:{ref:'C1',stage:'reserved',amount:42000}};
  const ctx={state,inbox:[],liveOrders:[],tables:{입금:[{건번호:'C1',금액:'42000'}]},canon:{}};
  const cards=[];desk(ctx,cards,[]);
  assert.ok(ctx.clashes.has('C1'));assert.equal(cards.filter(c=>c.settlement).length,0);
});
test('발신 뒤 원본 주문 항목이 바뀐 경우 진행을 보류한다',async t=>{
  const f=app(t);const row=f.input.estimate.data.threads[0];
  let d=await f.read();d=await f.read(d,find(d).id,'quoted');
  row.status='waiting';row.activityId='sent';row.orderFields.count='2개';
  d=await f.read();const card=d.cards.find(c=>c.stage||c.choices.some(k=>k.id==='forget'));
  assert.deepEqual(card.choices.map(k=>k.id),['forget']);assert.match(card.detail,/주문 항목이 바뀌/);
});
function conversation(sent,ack){
  const message=(id,minutes,from,to,text,outgoing)=>({
    id,internalDate:String(new Date(2026,11,14,9,minutes).valueOf()),labelIds:[outgoing?'SENT':'INBOX'],
    payload:{mimeType:'text/plain',headers:[['From',from],['To',to],['Subject',subject],['Message-ID','<'+id+'@example.org>']].map(([name,value])=>({name,value})),
      body:{data:Buffer.from(text).toString('base64url')}}});
  const user='test@example.org',messages=[message('mid0',0,user,box.label,order,false)];
  if(sent)messages.push(message('mid1',2,box.label,user,'주문 문의하신 피스타치오 케이크는 42,000원입니다. 이 조건으로 가능하세요?',true));
  if(ack)messages.push(message('mid2',5,user,box.label,ack,false));
  const t=fromThread(box,{id:'T0',messages});
  return {...projectOrder(t,true),orderFields:t.cakeOrder?.fields};
}
for(const folder of [false,true])test('발신과 회신 뒤 같은 주문을 재확인하고 유지한다 / 원본 파일 연결 '+folder,async t=>{
  const f=app(t);
  const set=(...p)=>f.input.estimate.data.threads=[conversation(...p)];
  set(false);
  let d=await f.read();
  if(folder){
    put(f.home,'메일/수신/DEMO1/in.eml',['From: test@example.org','To: shop@example.org','Subject: '+subject,
      'Content-Type: text/plain; charset=utf-8','Date: Mon, 14 Dec 2026 09:00:00 +0900','Message-ID: <mid0@example.org>','',order].join('\r\n'));
    d=await f.read(d,'connect');assert.match(find(d).detail,/건번호 DEMO1/);
  }
  d=await f.read(d,find(d).id,'quoted');
  set(true);
  d=await f.read();
  const stage=d=>d.cards.find(c=>c.choices.some(k=>k.id==='forget'));
  const verify=async data=>{
    const c=stage(data);
    assert.ok(!c.draft&&c.choices.some(k=>k.id==='verify'),JSON.stringify([c,f.input.estimate.data.threads[0]]));
    return f.read(data,c.id,'verify');
  };
  d=await verify(d);
  assert.ok(stage(d).choices.some(k=>k.id==='reserved'));
  set(true,'네, 그대로 진행해 주세요.');
  d=await verify(await f.read());
  d=await f.read(d,stage(d).id,'reserved');
  assert.match(stage(d).detail,/입금 여부 미확인/);
  set(true,'주문 취소할게요. 연락하지 말아주세요.');
  d=await f.read();assert.deepEqual(stage(d).choices.map(k=>k.id),['forget']);
});
test('가격표 별칭과 추가금, 준비시간, 휴무와 미완료 스캔을 구분한다',async t=>{
  const f=app(t,[order.replace('피스타치오','피스타').replace('레터링 없이','레터링 “축하해”')]);
  const shop=f.input.plan.canon.essence;
  shop.products+=';별칭: 피스타 = 피스타치오 케이크';
  shop.pricing+=';레터링 추가금: 3,000원';
  const d=await f.read();assert.match(find(d).title,/45,000원/);
  f.input.estimate.data.boxes=[{...box,phase:'partial'}];
  assert.equal(find(await f.read()).canExport,false);
});
test('쉼표로 이어 적은 가격과 추가금도 한 상품의 값과 추가금으로 셈하고, 조건이 붙은 줄은 셈하지 않는다',async t=>{
  const f=app(t,[order.replace('레터링 없이','레터링 “축하해”')]);
  const shop=f.input.plan.canon.essence,end=';최소 준비시간: 24시간';
  shop.products+=';딸기 케이크';
  const title=async pricing=>{shop.pricing=pricing+end;return find(await f.read()).title;};
  for(const fee of ['레터링 추가금 3,000원','레터링 추가금: 3,000원','레터링 추가금 : 3,000원'])
    assert.match(await title('피스타치오 케이크 1호 42,000원, 딸기 케이크 1호 39,000원, '+fee),/45,000원/,fee);
  for(const none of ['없음','무료','0원'])assert.match(await title('피스타치오 케이크 1호 42,000원;레터링 추가금 '+none),/42,000원/,none);
  // 값이 아닌 추가금과 조건이 붙은 추가금은 금액을 셈하지 않는다
  for(const rest of [';레터링 추가금 상담',';레터링 추가금: 3,000원, 5자 초과 시 5,000원',';레터링 추가금 3,000원, 5자 초과 시 5,000원',';레터링 추가금: 0원, 영문 2,000원',
    ', 주말 45,000원',', 당일 주문 50,000원',', 예약금 10,000원',', 딸기 케이크 1호 39,000원, 부가세 별도',', 크리스마스 추가금 5,000원'])
    assert.doesNotMatch(await title('피스타치오 케이크 1호 42,000원'+rest),/\d,000원/,rest);
  // 받는 날(12월 23일)은 수요일이다. 주말에 더 받는 값은 이 주문과 상관없고, 수요일에 더 받는 값이면 셈하지 않는다(2026-12-25)
  for(const rest of [', 딸기 케이크 1호 39,000원, 주말은 5,000원 추가',', 토요일 추가금 5,000원'])assert.match(await title('피스타치오 케이크 1호 42,000원'+rest),/42,000원/,rest);
  for(const rest of [', 평일은 5,000원 추가',', 수요일 추가금 5,000원'])assert.doesNotMatch(await title('피스타치오 케이크 1호 42,000원'+rest),/\d,000원/,rest);
});
test('추가금이 적힌 것을 부탁한 주문은 기본값만으로 금액을 셈하지 않는다',async t=>{
  const title=async text=>{
    const f=app(t,[text]),shop=f.input.plan.canon.essence;
    shop.products+=', 생화 장식';shop.pricing='피스타치오 케이크 1호 42,000원, 생화 장식 추가금 5,000원;최소 준비시간: 24시간';
    return find(await f.read()).title;
  };
  assert.match(await title(order),/42,000원/);
  assert.doesNotMatch(await title(order.replace('레터링 없이','생화 장식 올리고 레터링 없이')),/\d,000원/);
});
test('메일함 동기화 시간만 바뀐 경우는 허용하고 내용이나 상태가 바뀌면 저장을 막는다',async t=>{
  const f=app(t);const d=await f.read();const id=find(d).id;
  f.input.estimate.data.boxes=[{...box,checked:1}];
  const current=await f.read(d,id,'quoted');
  f.input.estimate.data.threads[0].evidenceId='changed';
  assert.equal((await f.api.run({action:'choose',id,revision:current.revision,choice:'reserved'})).code,'STALE');
});
function thread(text,id=0){
  const headers=[['From','Test <test@example.org>'],['To',box.label],['Subject',subject],['Message-ID','<test'+id+'@example.org>']];
  const t=fromThread(box,{id:'T'+id,messages:[{id:'mid'+id,internalDate:String(new Date(2026,11,14,9).valueOf()),labelIds:['INBOX'],
    payload:{mimeType:'text/plain',headers:headers.map(([name,value])=>({name,value})),body:{data:Buffer.from(text).toString('base64url')}}}]});
  return {...projectOrder(t,true),orderFields:t.cakeOrder?.fields};
}
function app(t,messages=[order]){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-journey-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}));
  const input={plan:plan(),estimate:{ok:true,data:{boxes:[box],threads:messages.map(thread)}}};
  const cfg={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:'test-owner'},sessionGeneration:1}),
    pick:async()=>({path:home,online:false}),open:async()=>'',now:()=>new Date(2026,11,14,10),
    readApp:async()=>input,checkSites:async()=>[]};
  let api=createOps(cfg);
  const read=async(data,id,choice)=>{
    const response=data?await api.run({action:choice?'choose':id,revision:data.revision,id,choice}):await api.snapshot();
    assert.ok(response.ok,JSON.stringify(response));return response.data;
  };
  return {read,home,cfg,input,restart:()=>{api=createOps(cfg);},get api(){return api;}};
}
const find=(d,id='inbox-')=>d.cards.find(c=>c.id.startsWith(id));
const choice=(d,id)=>find(d)?.choices.some(c=>c.id===id);
function put(home,file,data){
  const dest=path.join(home,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data);
}
test('등록 메뉴, 지난 날짜, 쉬는 날, 준비 시간, 시간대와 가격 모호성',()=>{
  const canon=plan().canon.essence;
  const note=(text,options={})=>shopNote(cakeNote(text),text,{canon,today:'2026-12-14',nowHHmm:'10:00',...options});
  assert.equal(note(order).amount,42000);
  for(const count of ['-2개','1~2개','1개 반','1000개']){
    const item=shopNote({fields:{...cakeNote(order).fields,count}},order,{canon,today:'2026-12-14'});
    assert.ok(item.review&&!item.amount);
  }
  for(const time of ['저녁 12시','오전 22시','오후 24시','저녁 0시']){
    const item=shopNote({fields:{...cakeNote(order).fields,time}},order,{canon,today:'2026-12-14'});
    assert.ok(item.review&&!item.amount);
  }
  assert.equal(note(order.replace('레터링 없이 주문 가능할까요?','레터링: 축하, 토퍼 추가')).amount,0);
  for(const count of ['-2개','1개 반,','한 개 반이요','1–2개','1.5개','1개 반이에요','1개 반은 되나요',
    '1개 반씩','2개에서 3개','2개나 3개','2∼3개','2〜3개','2‐3개','2―3개']){
    const item=note(order.replace('한 개',count));assert.ok(item.review&&!item.amount,count);
  }
  assert.equal(note(order.replace('레터링 없이 주문 가능할까요?','레터링: 축하 + 토퍼 추가')).amount,0);
  assert.equal(note(order.replace('피스타치오','쑥')).fields.flavor,'쑥 케이크');
  for(const text of [order.replace('2026','2025'),order.replace('23일','21일'),order.replace('23일 오후 3시','15일 오전 9시')])
    assert.equal(note(text).review,true,text);
  assert.ok(note(order,{tables:{예약가능:[{날짜:'2026-12-23',시작:'14:00',종료:'16:00',예약창:'마감'}]}}).review);
  assert.equal(note(order,{canon:{...canon,pricing:canon.pricing+';피스타치오 케이크 1호 49000원'}}).amount,0);
  assert.equal(note(order.replace('피스타치오 케이크','케이크').replace('레터링 없이','문구: 피스타치오 케이크')).amount,0);
});
test('주문에서 견적과 예약, 재실행, 완납과 픽업 후 당일 동의가 있는 경우만 재주문',async t=>{
  const f=app(t);let d=await f.read();const id=find(d).id;
  assert.ok(choice(d,'quoted'),JSON.stringify(find(d)));
  d=await f.read(d,id,'quoted');assert.match(find(d).detail,/회신 대기/);
  const before=d;
  d=await f.read(d,id,'reserved');assert.match(find(d).detail,/입금 여부 미확인/);
  assert.equal((await f.api.run({action:'choose',revision:before.revision,id,choice:'reserved'})).code,'STALE');
  f.restart();d=await f.read();assert.ok(choice(d,'paid'));
  d=await f.read(d,id,'paid');assert.ok(!choice(d,'picked'));
  f.cfg.now=()=>new Date(2026,11,23,16);f.restart();
  d=await f.read();assert.match(find(d,'order-day').detail,/픽업 1건/);
  d=await f.read(d,id,'picked');assert.ok(!find(d).draft);
  f.cfg.now=()=>new Date(2027,0,22,10);f.restart();
  d=await f.read();assert.ok(!find(d).draft);
  d=await f.read(d,id,'picked');assert.match(find(d).draft,/지난번과 같은 조건/);
  f.cfg.now=()=>new Date(2027,0,23);f.restart();
  d=await f.read();assert.ok(!find(d).draft);
  f.input.estimate.data.threads=[thread('연락하지 마세요. 수신 거부합니다.')];
  d=await f.read();assert.ok(!find(d)?.draft);
});
test('부분 입금, 완납, 환불 및 중복 금액을 같은 건에서 대조한다',async t=>{
  const f=app(t);put(f.home,'입금.csv','거래번호,건번호,날짜,구분,금액,통화,원거래번호\n');
  let d=await f.read(await f.read(),'connect');const id=find(d).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  const ref=/건번호 (\w+)/.exec(find(d).detail)[1];
  const write=rows=>put(f.home,'입금.csv','거래번호,건번호,날짜,구분,금액,통화,원거래번호\n'+rows.map(([key,type,n,r=''])=>[key,ref,'2026-12-14',type,n,'KRW',r].join(',')).join('\n'));
  const rows=[['T1','입금',20000]];write(rows);
  d=await f.read();assert.match(find(d).detail,/잔금 22,000원/);assert.ok(!choice(d,'paid'));
  rows.push(['T2','입금',22000]);write(rows);
  d=await f.read();assert.match(find(d).detail,/잔금 0원/);
  rows.push(['R','환불',10000,'T2']);write(rows);
  d=await f.read();assert.match(find(d).detail,/잔금 10,000원/);
  rows.push(['T3','입금',20000]);write(rows);
  d=await f.read();assert.match(find(d).detail,/중복 거래/);
});
test('제작 한도 안내는 영업시간 안에서 60분 경계를 지키는 같은 가격의 후보만 보여 준다',async t=>{
  const f=app(t,[order,order]);
  f.input.plan.canon.essence.pricing+=';영업시간: 14:30~16:30';
  let d=await f.read();
  const id=find(d).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  const next=()=>d.cards.find(c=>c.id.startsWith('inbox-')&&c.id!==id);
  assert.match(next().detail,/픽업 시각은 16:00입니다/);
  assert.ok(!next().draft&&!next().choices.length);
  f.input.plan.canon.essence.pricing+=';하루 제작 한도: 1개';
  d=await f.read();
  assert.doesNotMatch(next().detail,/픽업 시각은/);
});
test('한 자리 시각이 든 예약표는 제안한 시각으로 다시 주문해도 같은 금액을 확인한다',async t=>{
  const text=order.replace('오후 3시','오전 10시 30분');
  const f=app(t,[text,text,order.replace('오후 3시','오전 9시')]);
  f.input.plan.canon.essence.pricing+=';영업시간: 09:00~11:00';
  put(f.home,'예약가능.csv','날짜,시작,종료,예약창\n2026-12-23,9:00,10:00,공개\n2026-12-23,10:30,11:00,공개\n');
  let d=await f.read(await f.read(),'connect');
  const id=d.cards.find(c=>c.title.includes('10:30')&&c.choices.some(k=>k.id==='quoted')).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  assert.ok(d.cards.some(c=>c.detail.includes('픽업 시각은 09:30, 09:00입니다')));
  assert.ok(d.cards.some(c=>c.title.includes('09:00')&&c.title.includes('42,000원')&&c.choices.some(k=>k.id==='quoted')));
});
test('같은 사람의 다른 주문은 보존하고 한도, 가격 변경과 고객 원문 변경 시 다시 확인',async t=>{
  const f=app(t,[order,order]);let d=await f.read();const id=find(d).id;
  assert.equal(d.cards.filter(c=>c.id.startsWith('inbox-')).length,2);
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  assert.match(d.cards.find(c=>c.id.startsWith('inbox-')&&c.id!==id).detail,/한도/);
  f.input.plan.canon.essence.pricing='피스타치오 케이크 1호 43,000원';
  d=await f.read();assert.match(d.cards.find(c=>c.id===id).detail,/기존 합의/);
  f.input.plan=plan();f.input.estimate.data.threads[0]=thread(order.replace('한 개','두 개'));
  d=await f.read();assert.ok(!d.cards.find(c=>c.id===id).draft);
});
test('주소 선택 전 링크 없음, 링크 본문을 다시 읽고 실제 주문과 연결, 공고 체크와 경쟁 비교',async t=>{
  const f=app(t);let d=await f.read();const link=find(d,'order-link-'),notice=find(d,'order-notice-');
  assert.ok(!link.draft);assert.ok(notice);assert.match(find(d,'order-rival-').detail,/1호 5만원/);
  d=await f.read(d,notice.id,'ready');f.restart();d=await f.read();
  assert.match(find(d,'order-notice-').title,/완료/);
  d=await f.read(d,link.id,'select');
  const mail=new URL(find(d,'order-link-').draft.split('\n').find(s=>s.startsWith('mailto:')));
  const fields=['2026-12-23','오후 3시','피스타치오 케이크','1호','1개','없음'];
  const message=mail.searchParams.get('body').replace(/: /g,()=>': '+fields.shift());
  assert.equal(thread(message).orderFields.count,'1개');
  f.input.estimate.data.threads=[thread(message)];
  assert.match(find(await f.read()).title,/피스타치오 케이크.*42,000원/);
  f.input.estimate.data.boxes=[{...box,label:'shop@example.org\nbcc:x@example.org'}];
  assert.ok(!find(await f.read(),'order-link-'));
});
test('실시간 문의와 같은 원본 파일을 중복 집계하지 않고 가게 기준으로만 공지와 숏폼을 만든다',async t=>{
  const msgs=['주차 가능한가요? 손님가','손님나 주차 가능한가요?',order];
  const f=app(t,msgs);let d=await f.read();
  assert.match(find(d,'shop-faq').detail,/메시지 3건/);
  for(const [i,body] of msgs.entries())put(f.home,'메일/수신/T'+i+'/in.eml',[
    'From: Test <test@example.org>','To: shop@example.org','Subject: '+subject,'Content-Type: text/plain; charset=utf-8',
    'Date: Mon, 14 Dec 2026 09:00:00 +0900','Message-ID: <test'+i+'@example.org>','',body].join('\r\n'));
  put(f.home,'가게정보.csv','출처,항목,내용,확인일\n기준,주차,건물 지하 한 시간 무료,2026-12-13');
  d=await f.read(d,'connect');
  assert.equal(d.cards.filter(c=>c.kind==='lead'&&!c.blocked).length,3,JSON.stringify(d.notices));
  assert.match(find(d,'shop-faq').detail,/메시지 3건/);
  assert.match(find(d,'order-demand').detail,/최근 7일 2건/);
  const promo=find(d,'order-promo');
  assert.match(promo.draft,/건물 지하 한 시간 무료/);assert.doesNotMatch(promo.draft,/손님가|손님나|example\.org/);
});

function series(rows,client='test@example.org'){
  const messages=rows.map((line,i)=>{
    const sent=line.startsWith('>');
    const from=sent?box.label:client,to=sent?client:box.label;
    const headers=[['From',from],['To',to],['Subject',(i?'Re: ':'')+subject],['Message-ID','<series'+i+'@example.org>']];
    return {id:'mid'+i,internalDate:String(+new Date(2026,11,14,9,i)),labelIds:[sent?'SENT':'INBOX'],
      payload:{mimeType:'text/plain',headers:headers.map(([name,value])=>({name,value})),
        body:{data:Buffer.from(sent?line.slice(1):line).toString('base64url')}}};
  });
  const t=fromThread(box,{id:'series0',messages});
  return {...projectOrder(t,true,plan().canon.essence),orderFields:t.cakeOrder?.fields};
}
test('실제 주문 링크의 메뉴와 보완 회신은 같은 검토본으로 연결하고 재발송 방지는 보존한다',async t=>{
  const f=app(t);
  // series의 메일 판독도 가게 업무와 같은 시각에서 준비시간을 계산한다.
  t.mock.timers.enable({apis:['Date'],now:f.cfg.now()});
  const first='피스타치오 케이크 한 개, 2026년 12월 23일에 레터링 없이 주문 가능할까요?';
  const ask='>픽업 시각과 크기를 알려 주세요.';
  const last='오후 세 시, 1호요.';
  const read=async(...rows)=>{
    const s=series(rows);f.input.estimate.data.threads=[s];
    return [s,find(await f.read())];
  };
  const [s,c]=await read(first,ask,last);
  assert.equal(s.repliedSinceRequest,true);
  assert.match(c.title,/피스타치오 케이크.*15:00.*42,000원/);
  assert.ok(c.choices.some(v=>v.id==='quoted'));
  assert.match((await read(first,last))[1].title,/42,000원/);
  assert.match((await read(first,ask+'\n\n2026년 12월 14일 (월) 오전 9:01, 손님 <test@example.org>님이 작성:\n> '+first,last))[1].title,/42,000원/);
  assert.ok(!(await read(first.replace('피스타치오','딸기케이크랑 고민했는데 피스타치오'),ask,last))[1]?.choices.some(k=>k.id==='quoted'));
  const basic=order.replace('피스타치오 케이크','케이크');
  const kind='>케이크 종류를 알려 주세요.';
  for(const value of ['피스타치오 케이크요.','피스타치오 케이크','피스타치오케이크예요','피스타치오 케이크로 할게요',
    '네, 피스타치오 케이크요','안녕하세요, 피스타치오 케이크요~','피스타치오요','피스타치오 케이크로 부탁드려요'])
    assert.match((await read(basic,kind,value))[1].title,/42,000원/,value);
  assert.match((await read(first,ask+'\n\n-- \n공방 이름\n\n2026년 12월 14일 오전 9:01, 손님 님이\n 작성:\n> '+first,last))[1].title,/42,000원/);
  assert.ok(!(await read(basic,kind,'새싹 케이크요.'))[1]?.choices.some(v=>v.id==='quoted'));
  for(const rows of [[first,'>견적 42000원입니다.',last],[first,ask,'취소합니다.'],[first,ask,'두 개로 바꿔주세요. '+last],
    [first,ask,'쑥 케이크로 '+last],[first.replace('한 개','토퍼 추가 한 개'),ask,last]]){
    const [,card]=await read(...rows);assert.ok(!card?.choices.some(v=>v.id==='quoted'),rows.join(' '));
  }
});
test('견적 후 2일, 확인 후 한 번만 안내하고 재실행과 후속 제외를 반영한다',async t=>{
  const f=app(t);let d=await f.read();const id=find(d).id;
  d=await f.read(d,id,'quoted');assert.ok(!choice(d,'follow'));
  f.cfg.now=()=>new Date(2026,11,16,10);f.restart();d=await f.read();
  assert.ok(choice(d,'follow'));assert.ok(!find(d).draft);
  d=await f.read(d,id,'follow');assert.match(find(d).draft,/견적/);
  d=await f.read(d,id,'followed');f.restart();d=await f.read();
  assert.ok(!choice(d,'follow')&&!find(d).draft&&choice(d,'reserved'));
});
test('같은 메일 주소의 이전 픽업만 내부에서 보이고 고객 초안에는 옮기지 않는다',async t=>{
  const f=app(t);let d=await f.read();const id=find(d).id;
  for(const stage of ['quoted','reserved','paid'])d=await f.read(d,id,stage);
  f.cfg.now=()=>new Date(2026,11,23,16);f.restart();
  d=await f.read(await f.read(),id,'picked');
  const next=order.replace('23일','26일');
  const rows=f.input.estimate.data.threads;
  rows.push(thread(next,2));d=await f.read();
  const current=d=>d.cards.find(c=>c.choices.some(k=>k.id==='quoted'));
  assert.match(current(d).detail,/이전 픽업 1건/);assert.doesNotMatch(current(d).draft,/이전 픽업|12-23/);
  t.mock.timers.enable({apis:['Date'],now:f.cfg.now()});
  rows[1]=series([next],'other@example.org');
  d=await f.read();assert.doesNotMatch(current(d).detail,/이전 픽업/);
});
test('시각 경계를 넘는 60분과 하루 한도를 각각 예약 시점에 다시 계산한다',async t=>{
  const f=app(t,[order.replace('3시','3시 50분'),order.replace('3시','4시 10분'),order.replace('3시','6시')]);
  f.input.plan.canon.essence.pricing+=';하루 제작 한도: 2개;영업시간: 14:00~19:00';
  let d=await f.read();
  const ids=d.cards.filter(c=>c.choices.some(k=>k.id==='quoted')).sort((a,b)=>a.title.localeCompare(b.title)).map(c=>c.id);
  assert.equal(ids.length,3);
  for(const id of ids)d=await f.read(d,id,'quoted');
  d=await f.read(d,ids[0],'reserved');
  const second=()=>d.cards.find(c=>c.id===ids[1]);
  assert.match(second().detail,/시간당/);assert.ok(!second().choices.some(c=>c.id==='reserved'));
  assert.match(second().detail,/픽업 시각은 17:10, 17:40, 14:40입니다/);
  d=await f.read(d,ids[2],'reserved');assert.match(second().detail,/하루/);
  assert.doesNotMatch(second().detail,/픽업 시각은/);
});
test('정산 CSV에서 같은 주문번호의 입금과 환불을 대조하고 다른 주문, 중복과 훼손은 보류한다',async t=>{
  const f=app(t);put(f.home,'입금.csv','거래번호,건번호,날짜,구분,금액,통화,원거래번호\n');
  let d=await f.read(await f.read(),'connect');const id=find(d).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  const ref=/건번호 (\w+)/.exec(find(d).detail)[1];
  const csv='결제번호,주문번호,처리일시,결제상태,결제금액,통화,원결제번호\n';
  const file='솔리오주문/정산/12월.csv';
  const rows='PA,'+ref+',2026-12-14 10:13:05,결제완료,"42,000",KRW,\nPB,OTHER,2026-12-14,입금,42000,KRW,\n';
  put(f.home,file,csv+rows);d=await f.read();
  assert.match(find(d).detail,/잔금 0원/);assert.match(d.notices.join(' '),/연결되지 않은 정산 내역 1건/);
  put(f.home,file,csv+rows+'R1,'+ref+',2026-12-14,환불,10000,KRW,PA');d=await f.read();
  assert.match(find(d).detail,/잔금 10,000원/);
  for(const value of [csv+rows+rows,'broken','']){
    put(f.home,file,value);d=await f.read();
    assert.match(find(d).detail,/중복 거래/);assert.ok(!choice(d,'paid'));
  }
});
test('카카오톡과 인스타그램 1대1 대화의 최신 질문만 정리하며 동일 대화와 그룹은 보류한다',async t=>{
  const f=app(t,[]);
  const file='솔리오주문/카카오톡/공방/대화.txt';
  const chat='--------------- 2026년 12월 14일 월요일 ---------------\n[공방] [오전 9:10] 안녕하세요\n[고객] [오전 9:12] 쑥 케이크 1개 12월 23일 문구 없이 주문할게요.';
  put(f.home,file,chat);
  const json='솔리오주문/인스타그램/공방/message_1.json';
  const ig={participants:[{name:'매장손님'},{name:'공방'}],messages:[
    {sender_name:'매장손님',timestamp_ms:+new Date('2026-12-14T10:00:00+09:00'),content:order},
    {sender_name:'공방',timestamp_ms:+new Date('2026-12-14T09:59:00+09:00'),content:'안녕하세요'}]};
  put(f.home,json,JSON.stringify(ig));
  let d=await f.read(await f.read(),'connect');
  const chats=()=>d.cards.filter(c=>c.id.startsWith('order-chat-')&&c.draft);
  assert.equal(chats().length,2,JSON.stringify(d.notices));
  assert.match(chats().find(c=>c.title.includes('카카오톡')).draft,/픽업 시각과 크기/);
  assert.match(chats().find(c=>c.title.includes('인스타그램')).detail,/여섯 항목/);
  put(f.home,file,chat+'\n[공방] [오전 9:13] 감사합니다');d=await f.read();assert.equal(chats().length,1);
  put(f.home,json.replace('_1','_2'),JSON.stringify(ig));d=await f.read();assert.equal(chats().length,0);
  put(f.home,file,chat+'\n[다른 사람] [오전 9:14] '+order);d=await f.read();assert.equal(chats().length,0);
});

test('첫 1대1 문의는 명시한 상대가 있는 대화만 열고 오늘 요약에 집계한다',async t=>{
  const f=app(t,[order,'쑥 케이크 1개 주문하고 싶어요.']);
  const file='솔리오주문/카카오톡/공방/첫문의.txt';
  put(f.home,file,'가상손님 님과 카카오톡 대화\n2026년 12월 14일 오전 9:05\n2026년 12월 14일 오전 9:05, 가상손님 : 안녕하세요\n[주문 양식]\n'+order);
  put(f.home,'솔리오주문/카카오톡/공방/제목없음.txt','2026년 12월 14일 오전 9:05, 다른분 : '+order);
  const ig={participants:[{name:'고객'},{name:'공방'}],messages:[
    {sender_name:'고객',timestamp_ms:+new Date('2026-12-14T09:00:00+09:00'),content:order}]};
  put(f.home,'솔리오주문/인스타그램/공방/message_1.json',JSON.stringify(ig));
  const d=await f.read(await f.read(),'connect');
  assert.match(find(d,'order-day').detail,/견적 검토 1건 \/ 빠진 정보 요청 1건/);
  assert.match(find(d,'order-day').detail,/대화 파일 답장 검토 2건/);
  assert.ok(d.cards.find(c=>c.detail?.includes('첫문의.txt')&&c.draft));
  put(f.home,file,'손님님과 카카오톡 대화\n2026년 12월 14일 오전 9:05, 다른분 : '+order);
  const after=await f.read();
  assert.equal(after.cards.filter(c=>c.id.startsWith('order-chat-')&&c.draft).length,1);
  assert.match(after.notices.join(' '),/카카오톡/);
});

test('실제 가게 업무에서 명시적으로 시작한 범위만 넘기고 지연 중지는 허용한다',async t=>{
  const f=app(t);
  const data=f.input.estimate.data;
  const calls=[];
  const device={};
  f.cfg.setupMail=async()=>device;
  let moved=false;
  f.cfg.setWatch=async (enable,key)=>{if(moved)return false;calls.push([enable,key]);data.watch.enabled=enable==='on';return enable==='on'?'켜 두었습니다.':true;};
  f.restart();
  assert.ok(!find(await f.read(),'order-watch'));
  data.watch={key:'key',enabled:false};data.scope='key';device.can=true;
  let d=await f.read();
  const send=(d,choice)=>f.api.run({action:'choose',id:'order-watch',choice,revision:d.revision});
  data.watch.key=data.scope='another';
  assert.equal((await send(d,'on')).code,'STALE');assert.deepEqual(calls,[]);
  d=await f.read();
  // 살핀 바로 뒤에 메일함이 달라졌으면 견적 비서가 켜지 않는다. 새로 살피고 다시 누르시게 한다
  moved=true;assert.equal((await send(d,'on')).code,'STALE');assert.equal(data.watch.enabled,false);
  moved=false;d=await f.read();
  data.boxes[0]={...data.boxes[0],checked:123456};
  const on=await send(d,'on');
  assert.ok(on.ok);assert.equal(on.data.message,'켜 두었습니다.');assert.equal(on.data.mail.on,true);
  assert.deepEqual(calls,[['on','another']],'누르실 때 보신 메일함을 함께 넘긴다');
  assert.ok((await send(d,'stop')).ok);
  assert.deepEqual(calls.at(-1),[false,undefined]);
});
test('카카오톡 여러 줄과 미디어 파일이 있어도 정산 확인을 분리한다',async t=>{
  const f=app(t);const base='솔리오주문/카카오톡/공방/';
  put(f.home,base+'대화.txt','2026년 12월 14일 오전 9:00, 공방 : 안녕하세요\n2026년 12월 14일 오전 9:12, 고객 : 쑥 케이크 1개\n12월 23일 문구 없이 주문할게요.');
  put(f.home,base+'사진.jpg','placeholder');
  let d=await f.read(await f.read(),'connect');
  assert.match(find(d,'order-chat-').draft,/픽업 시각과 크기/);
  const id=find(d).id;
  d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
  const ref=/건번호 (\w+)/.exec(find(d).detail)[1];
  put(f.home,'입금.csv','거래번호,건번호,날짜,구분,금액,통화,원거래번호\nT1,'+ref+',2026-12-14,입금,20000,KRW,');
  put(f.home,base+'다른 파일.txt','');
  d=await f.read();
  assert.match(find(d).detail,/잔금 22,000원/);
  assert.match(d.notices.join(' '),/카카오톡/);
});

test('대화 파일에서 만든 연락문만 저장하고 파일 이름, 원문과 참여자를 내보내지 않는다',async t=>{
  const f=app(t,[]);
  put(f.home,'솔리오주문/카카오톡/공방/내부파일.txt','손님님과 카카오톡 대화\n2026년 12월 14일 오전 9:05, 손님 : 쑥 케이크 1개 12월 23일 문구 없이 주문할게요.');
  const d=await f.read(await f.read(),'connect');
  const c=find(d,'order-chat-');
  assert.ok(c.canExport);
  const result=await f.api.run({action:'export',id:c.id,revision:d.revision});
  assert.equal(result.ok,true,result.message);
  const txt=fs.readdirSync(f.home,{recursive:true}).filter(p=>p.endsWith('안내문.txt'));
  assert.equal(txt.length,1);
  const text=fs.readFileSync(path.join(f.home,txt[0]),'utf8').trim();
  assert.equal(text,c.draft);assert.doesNotMatch(text,/내부파일|손님|12월/);
});

test('같은 채널의 미디어와 두 번에 나눠 보낸 질문은 대화별로 분리한다',async t=>{
  const f=app(t,[]);
  const name='솔리오주문/카카오톡/공방/상담.txt';
  const chat='2026년 12월 14일 월요일\n[고객] [오전 9:10] 피스타치오케이크 1개 12월 23일 문구 없이 주문할게요.\n[공방] [오전 9:12] 안녕하세요\n[공방] [오전 9:13] 픽업 시각과 크기를 알려 주세요.\n[고객] [오전 9:14] 오후 3시, 1호요.';
  put(f.home,name,chat);
  for(const [client,msg] of [['다른분',{photos:[{}]}],['손님',{content:order}]]){
    const item={participants:[{name:client},{name:'공방'}],messages:[{sender_name:client,timestamp_ms:+new Date('2026-12-14T09:00:00+09:00'),...msg}]};
    put(f.home,'솔리오주문/인스타그램/공방/'+client+'.json',JSON.stringify(item));
  }
  const d=await f.read(await f.read(),'connect');
  assert.equal(d.cards.filter(c=>c.id.startsWith('order-chat-')&&c.draft).length,2);
  assert.match(d.cards.find(c=>c.title.includes('카카오톡')).detail,/여섯 항목/);
  put(f.home,name,chat.replace('안녕하세요','금액 3만원에 확정'));
  assert.ok(!(await f.read()).cards.some(c=>c.title.includes('카카오톡')&&c.draft));
});
test('붙여 쓴 메뉴와 기호 옆의 이름을 읽고 여러 메뉴는 견적을 막는다',()=>{
  const canon=plan().canon.essence;
  for(const flavor of ['피스타치오케이크입니다','피스타치오케이크예요','(피스타치오케이크)','피스타치오케이크']){
    const text=order.replace('피스타치오 케이크',flavor);
    assert.equal(shopNote(cakeNote(text),text,{canon,today:'2026-12-14',nowHHmm:'09:00'}).amount,42000,flavor);
  }
  const two=order.replace('피스타치오 케이크','쑥케이크랑 피스타치오케이크');
  assert.ok(shopNote(cakeNote(two),two,{canon}).review);
});

test('문장이 많은 문의에서도 등록 메뉴와 가격을 보존한다',()=>{
  const canon=plan().canon.essence;
  const para='안녕하세요 사장님 지인 추천으로 기념일 케이크 예약 문의드립니다.\n지난번에 친구 생일 케이크를 여기서 먹어봤는데 정말 맛있더라고요. 매장 안내 글을 읽고 생각난 내용도 있어요. ';
  const text=para.repeat(3)+order;
  assert.equal(shopNote(cakeNote(text),text,{canon,today:'2026-12-14',nowHHmm:'09:00'}).amount,42000);
});
test('대화 디렉터리가 바깥 폴더로 연결되어 있으면 읽지 않는다',async t=>{
  const f=app(t,[]);
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),'solio-boundary-'));
  t.after(()=>fs.rmSync(outside,{recursive:true,force:true,maxRetries:3}));
  put(outside,'공방/비공개.txt','고객 님과 카카오톡 대화\n2026년 12월 14일 오전 9:05, 고객 : '+order);
  put(f.home,'입금.csv','거래번호,건번호,날짜,구분,금액,통화,원거래번호\n');
  fs.mkdirSync(path.join(f.home,'솔리오주문'));
  fs.symlinkSync(outside,path.join(f.home,'솔리오주문','카카오톡'),process.platform==='win32'?'junction':'dir');
  const d=await f.read(await f.read(),'connect');
  assert.ok(!find(d,'order-chat-'));assert.match(d.notices.join(' '),/카카오톡/);
});
test('알려진 제작 시간 없이는 후보 보류',async t=>{
 const f=app(t,[order,order]);
 f.input.plan.canon.essence.pricing=f.input.plan.canon.essence.pricing.replace('최소 준비시간: 24시간','영업시간: 09:00~18:00');
 let d=await f.read();const id=find(d).id;
 d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
 assert.doesNotMatch(d.cards.find(c=>c.id.startsWith('inbox-')&&c.id!==id).detail,/픽업 시각은/);
});
test('공개 시각과 취소 대기자, 메일 동기화',async t=>{
 const f=app(t,[order,order]);
 put(f.home,'예약가능.csv','날짜,시작,종료,예약창\n2026-12-23,14:30,16:30,공개\n2026-12-23,16:30,17:00,마감\n');
 let d=await f.read(await f.read(),'connect');const id=find(d).id;
 d=await f.read(await f.read(d,id,'quoted'),id,'reserved');
 const peek=()=>d.cards.find(c=>c.id.startsWith('inbox-')&&c.id!==id)?.detail||'';
 assert.match(peek(),/픽업 시각은 16:00입니다/);
 put(f.home,'취소자리.csv','자리번호,날짜,시작,종료,상태\nQ21,2026-12-23,16:00,16:30,입금대기\n');
 d=await f.read();
 assert.doesNotMatch(peek(),/픽업 시각은/);
 put(f.home,'취소자리.csv','자리번호,날짜,시작,종료,상태\n');
 d=await f.read();assert.match(peek(),/픽업 시각은 16:00입니다/);
 f.input.estimate.data.boxes=[{...box,phase:'partial'}];
 d=await f.read();assert.ok(peek());assert.doesNotMatch(peek(),/픽업 시각은/);
});
test('견적 후 겹쳤을 때',async t=>{
 const f=app(t,[order,order]);
 f.input.plan.canon.essence.pricing+=';영업시간: 13:00~17:30';
 let d=await f.read();const ids=d.cards.filter(c=>c.choices.some(k=>k.id==='quoted')).map(c=>c.id);
 for(const id of ids)d=await f.read(d,id,'quoted');
 d=await f.read(d,ids[0],'reserved');
 assert.match(d.cards.find(c=>c.id===ids[1]).detail,/픽업 시각은 16:00, 14:00, 16:30입니다/);
});
