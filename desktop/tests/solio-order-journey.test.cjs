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
  d=await f.read(d,id,'picked');assert.match(find(d).draft,/동일한 조건/);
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
