'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {createOps}=require('../src/solio-ops-host.cjs');
const {readReply,makeLink}=require('../src/solio-studio-confirm.cjs');
const {shopOf}=require('./fixtures/solio-work-shop.cjs');
const {production}=require('../src/solio-studio-production.cjs');
const {training}=require('../src/solio-studio-lessons.cjs');
const {insights,campaigns}=require('../src/solio-studio-insights.cjs');
const {parse,preview,modify,proposals,catalog,payFirst}=require('../src/solio-studio-orders.cjs');
const now=new Date(2026,11,22,9);
const canon={products:'딸기 케이크, 치즈 케이크',industry:'케이크 공방',pricing:'딸기 케이크 1호 42,000원;치즈 케이크 1호 39,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;시간당 제작 한도: 2개;휴무일: 월요일'};
function ctx(){return {today:'2026-12-22',nowHHmm:'09:00',canon,tables:{},state:{},files:[]};}
const v={item:'딸기 케이크 1호',price:42000,count:2,date:'2026-12-23',time:'15:00',terms:'레터링 없음',image:'',leadMinutes:null,rush:true,rate:20,approved:true};
function reply(link){
  const data=link.split('#')[1],o=JSON.parse(Buffer.from(data,'base64url').toString());
  return '솔리오 조건 확인 '+o.id+' '+o.version+'판\n'+createHash('sha256').update(data).digest('hex').slice(0,32);
}
function fresh(){return {orders:[],rules:[]};}
test('가게 업무에서 고른 실적만 실제 사업계획서에 저장하고 다시 적용하지 않는다',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-plan-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const dir=path.join(home,'sales');fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'홍보성과.csv'),[
    '실험,상품,채널,시작일,종료일,안,노출,방문,문의,구매,매출,비교확인',
    '첫 글,딸기 케이크,블로그,2026-12-08,2026-12-14,A,100,50,25,10,50000,예',
    '첫 글,딸기 케이크,블로그,2026-12-15,2026-12-21,A,100,50,33,11,60000,예'
  ].join('\n'));
  const cfg={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:'fake-owner'},sessionGeneration:1})};
  const plan=require('../src/solio-canon.cjs').createSolioCanon(cfg);
  const start=await plan.snapshot(),goal='월 매출 100,000원, 문의 20건';
  const init=await plan.save({expectedVersion:0,sessionStamp:start.sessionStamp,canon:{identity:{brandName:'작은 공방'},audience:{conversionGoal:goal}}});
  assert.ok(init.ok,init.code);
  const api=createOps({...cfg,now:()=>now,readApp:async()=>({plan:await plan.snapshot()}),savePlan:plan.save,pick:async()=>({path:dir,online:false})});
  const linked=await api.run({action:'connect',revision:(await api.snapshot()).data.revision});assert.ok(linked.ok,linked.message);
  const kept=await shopOf(api),call=(cmd,value)=>api.run({action:'studio',revision:linked.data.revision,payload:JSON.stringify({cmd,value,shop:kept})});
  const preview=await call('open');assert.ok(preview.ok,preview.message);
  const option=preview.model.options.find(o=>o.key==='conversionGoal');
  assert.match(option.reason,/수치 20/);
  assert.equal((await call('plan',option)).ok,false);
  const saved=await call('plan',{...option,approved:true});assert.ok(saved.ok,saved.message);
  const {canon}=await plan.snapshot();
  assert.equal(canon.identity.brandName,'작은 공방');assert.equal(canon.audience.conversionGoal,option.after);
  assert.equal(canon.audience.channels,'');assert.equal((await call('plan',{...option,approved:true})).code,'STALE');
});
test('캡처 취소, 크기 초과, 잘못된 파일은 판독하지 않고 도중에 계정이 바뀌면 저장하지 않는다',async t=>{
  const {readCapture}=require('../src/solio-ops-shop-ocr.cjs');
  assert.equal(await readCapture('iVBORw0KGgo=',AbortSignal.abort()),'');
  assert.equal(await readCapture('A'.repeat(8*1024*1024+1)),'');
  assert.equal(await readCapture('ZmFrZQ=='),'');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-race-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let member='fake-owner',untilSwitch=-1;
  const api=createOps({userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:member},sessionGeneration:1}),
    now:()=>now,readApp:async()=>{if(--untilSwitch===0)member='new-owner';return {plan:{ok:true,canon:{essence:canon}}};}});
  const {data}=await api.snapshot(),kept=await shopOf(api);untilSwitch=2;
  const result=await api.run({action:'studio',revision:data.revision,payload:JSON.stringify({cmd:'issue',value:v,shop:kept})});
  assert.equal(result.code,'AUTH_CHANGED');
  member='fake-owner';assert.equal((await api.snapshot()).data.revision,data.revision);
});
test('확정할 때 늘어난 준비시간을 반영하고 휴일에는 대체 상품과 홍보를 보류한다',()=>{
  const c=ctx(),s=fresh(),link=modify(c,s,'issue',v,+now).link;
  c.canon={...canon,pricing:canon.pricing.replace('4시간','6시간').replace('휴무일:','휴무일 :')};
  modify(c,s,'accept',{id:s.orders[0].id,version:1,reply:reply(link),approved:true},+now);
  assert.equal(s.orders[0].leadMinutes,360);
  const date='2026-12-28';
  c.tables.예약가능=[{날짜:date,시작:'13:00',종료:'17:00',예약창:'공개'}];
  c.tables.홍보소재=[{상품:'딸기 케이크',질문:'어떤 날인가요?',설명:'딸기를 준비합니다.',행동:'문의하세요.'}];
  assert.equal(preview(c,s,{...v,date}).others.length,0);assert.equal(campaigns(c,[]).length,0);
});
test('영업진행의 단계와 사유를 두 주에 나눠 확인한다',()=>{
  const c=ctx();c.tables.영업진행=[{건번호:'D0001',변경일:'2026-12-10',단계:'문의'},{건번호:'D0002',변경일:'2026-12-21',단계:'계약'}];
  c.tables.영업사유=[{건번호:'D0002',사유:'일정'}];
  assert.match(insights(c).report,/문의 1건[\s\S]+계약 1건[\s\S]+일정 1건/);
});
test('입금 조건과 공개 주소를 확인하고 변경 문의에서 제외된 상품을 다시 선택하지 않는다',()=>{
  const c=ctx(),s=fresh();
  assert.equal(parse(c,'딸기 케이크 1호 말고 바나나 케이크로 변경').fields.item,'');
  assert.throws(()=>preview(c,s,{...v,image:'https://example.org/010_1234_5678.png'}));
  assert.throws(()=>preview(c,s,{...v,rate:0}));
  assert.ok(preview(c,s,{...v,terms:'레터링 없음\n초 포함'}).order);
  assert.ok(preview(c,s,{...v,item:'딸기케이크1호',price:4200}).priceWarning);
  const link=modify(c,s,'issue',{...v,terms:'2026-12-23 10:00까지 예약금 입금'},+now).link;
  const data={id:s.orders[0].id,version:1,approved:true,reply:reply(link)};
  assert.throws(()=>modify(c,s,'accept',data,+now),/돈/);
  modify(c,s,'accept',{...data,paymentChecked:true},+now);assert.ok(s.orders[0].confirmed);
});
test('조건에 돈 이야기가 있으면 글을 짐작하지 않고 확정할 때 사람이 고르게 한다',()=>{
  const {payAsk}=require('../src/solio-studio-orders.cjs');
  // 먼저 받을 돈인지 나중에 받을 돈인지는 어느 단추를 앞에 세울지에만 쓴다. 틀리게 읽어도 막거나 그냥 지나가지 않는다
  const first=['제작 전 100% 수금','제작 전 100퍼센트','100% 먼저 보내 주세요','수금 확인 후 제작','예약금 10,000원 입금 뒤 제작','입금 받은 뒤 제작','받는 시간 전 입금','선금은 받는 날 전까지','입금 확인 후 제작 시작','제작 전 전액 결제','제작하기 전 전액 이체','결제 후 작업을 시작합니다','선결제','선불입니다','착수금 30%','예약금 1만 원 입금, 픽업 때 잔금 입금','23일까지 입금','픽업 시간은 예약금 입금 후 확정','행사 시간 전 입금',
    '입금 완료 후 제작','입금 안 되면 취소','방문 시 예약금 결제','배송 시작 전 입금','행사 당일 전까지 입금','5만원 먼저 주시면 시작합니다','상담 완료 후 예약금 입금','카카오페이로 먼저 보내 주세요','50% deposit','픽업 날짜는 입금 확인 후 확정'];
  const later=['픽업 후 잔금 입금','잔금은 받는 날 계산','찾으시는 날 결제','받을 때 현금으로','수령하실 때 결제','잔금은 배송 뒤 입금','제작 완료 후 이체','현장에서 카드 결제','예약금 없이 픽업 시 전액 결제','입금은 픽업 후에 해 주세요','선금은 안 받습니다. 받으실 때 결제해 주세요','결제는 픽업 때','돈은 나중에','후불 결제','픽업 때 잔금 5만원','수령시 현금 결제','제작 완료 후 이체, 계산은 현장에서','금액은 픽업하시는 날 결제','만나서 결제'];
  for(const terms of first)assert.deepEqual([payAsk(terms),payFirst(terms)],[true,true],terms);
  for(const terms of later)assert.deepEqual([payAsk(terms),payFirst(terms)],[true,false],terms);
  for(const terms of ['월말에 한꺼번에 청구','외상 가능','통장으로 보내 주세요','현장 수납','수납 완료 후 발송','절반 먼저 보내 주세요','5만원 먼저 주시면 시작합니다','30% 먼저','계좌로 보내 주시면 확정됩니다','착수금은 추후 협의','현금으로 주세요','５０％ 선납','보증금 있음','계산은 나중에','10만 보내 주세요','토스로 보내 주세요','비용 별도','카드 일시불만 가능합니다','무이자 할부 가능','카드로 받습니다','카드만 돼요'])assert.equal(payAsk(terms),true,terms);
  for(const terms of ['','레터링 없음','초 2개 포함','꽃 색은 분홍, 카드 문구는 생일 축하해','돈까스 소스 따로','지름 15 원형 상자','1호 원하는 색으로','100% 우유 크림','수납 가방 안감은 분홍','수납장 위에 두기','페이스트리 6개','토스트용 식빵','배송비 착불','생일 카드 동봉','메시지 카드만 넣어 주세요','카드로 만든 토퍼',undefined])assert.equal(payAsk(terms),false,String(terms));
  const c=ctx(),s=fresh(),agree=(o,pick={})=>modify(c,s,'accept',{id:o.id,version:1,manual:true,approved:true,...pick},+now);
  modify(c,s,'issue',{...v,terms:'픽업 후 잔금 입금'},+now);
  assert.throws(()=>agree(s.orders[0]),/돈/);
  assert.throws(()=>agree(s.orders[0],{payLater:'네'}),/돈/);
  assert.throws(()=>agree(s.orders[0],{payLater:true,paymentChecked:true}),/돈/,'들어왔다와 나중에 받는다를 함께 적지 않는다');
  agree(s.orders[0],{payLater:true});assert.ok(s.orders[0].confirmed);
  modify(c,s,'issue',{...v,time:'17:00',terms:'제작 전 전액 결제'},+now);
  assert.throws(()=>agree(s.orders[1]),/돈/);
  agree(s.orders[1],{paymentChecked:true});assert.ok(s.orders[1].confirmed);
});
test('같은 계정에서도 폴더별 주문을 구분하고 저장 직전 검증이 실패하면 이전 기록을 보존한다',async()=>{
  const studio=require('../src/solio-studio-service.cjs'),c=ctx(),doc={folder:{stamp:'shop1'}};
  const args={doc,current:{ctx:c},now:+now,guard(){},verify(){},save(){}};
  await studio.handle({...args,payload:{cmd:'issue',value:v}});
  const first=studio.view(c,doc).orders[0];assert.ok(first);
  doc.folder={stamp:'shop2'};assert.equal(studio.view(c,doc).orders.length,0);
  doc.folder={stamp:'shop1'};
  await assert.rejects(studio.handle({...args,payload:{cmd:'remove',value:{id:first.id,version:1,approved:true,confirmed:false,change:false}},
    verify(){throw Error('자료 변경');}}));
  assert.equal(studio.view(c,doc).orders[0].id,first.id);
});
test('단가 질문은 개수에서 빼고 기본 상품과 세부 상품이 겹치면 세부 상품을 읽는다',()=>{
  const c=ctx();c.canon={...canon,pricing:'딸기 케이크:38000원;'+canon.pricing};
  for(const q of ['1판에 얼마인가요?','1개에 ₩42,000 맞죠?','한 개당 42,000원인가요?']){
    const r=parse(c,'조그만 딸기 케이크 1호 '+q);
    assert.equal(r.stop,false);assert.equal(r.fields.count,null);assert.equal(r.fields.price,42000);
  }
  assert.equal(parse(c,'딸기 케이크 1호 2개와 딸기 케이크 1개').fields.item,'');
});
test('한 줄에 쉼표로 이어 적은 가격은 모두 가게 상품과 추가금일 때만 나누고, 조건이나 모르는 이름이 끼면 값을 읽지 않는다',async()=>{
  const read=(pricing,products='가족사진, 웨딩 스냅, 컵, 접시, 그릇, 딸기 케이크, 치즈 케이크, 토퍼')=>catalog({canon:{pricing,products}});
  assert.deepEqual(read('가족사진 250,000원, 웨딩 스냅 400,000원'),[{item:'가족사진',price:250000},{item:'웨딩 스냅',price:400000}]);
  assert.deepEqual(read('컵 12,000원 , 접시:9,000원,그릇 8000원').map(v=>v.price),[12000,9000,8000]);
  assert.deepEqual(read('딸기 케이크 1호 42,000원, 딸기 케이크 2호 52,000원, 토퍼 추가금 3,000원').map(v=>v.price),[42000,52000]);
  for(const line of ['가족사진 250,000원, 4인 기준','가족사진 250,000원, 4인 기준, 웨딩 스냅 400,000원','가족사진 250,000원, 가족사진 6인 300,000원',
    '컵 12,000원, 접시 9,000원, 부가세 별도','컵 12,000원, 10개 이상 10,000원','컵 12,000원, 현금가 11,000원','컵 12,000원, 1인당 추가금 500원','컵 12,000원, 크리스마스 추가금 5,000원','토퍼 추가금 3,000원, 컵 12,000원',
    '1호 42,000원, 2호 52,000원','딸기 케이크 1호 약 42,000원, 치즈 케이크 1호 39,000원'])assert.deepEqual(read(line),[],line);
  // 요일만 다른 값은 나누고, 받는 날로 그날의 값을 고른다(solio-shop-line.test.mjs). 더 받는다는 말은 상품이 되지 않는다(2026-12-25)
  assert.deepEqual(read('가족사진 250,000원, 가족사진 주말 300,000원'),[{item:'가족사진',price:250000},{item:'가족사진 주말',price:300000}]);
  assert.deepEqual(read('컵 12,000원, 주말 15,000원'),[{item:'컵',price:12000},{item:'주말 컵',price:15000}]);
  assert.deepEqual(read('컵 12,000원, 주말 추가금 3,000원'),[{item:'컵',price:12000}]);
  // 떨어져 나온 크기가 상품이 되어 다른 상품에 값을 붙이지 않는다. 앞의 상품에 이어 적은 크기는 그 상품의 것이다
  assert.deepEqual(read('1호 42,000원, 2호 52,000원;치즈 케이크 1호 39,000원'),[{item:'치즈 케이크 1호',price:39000}]);
  assert.deepEqual(read('딸기 케이크 1호 42,000원, 2호 52,000원;치즈 케이크 1호 39,000원').map(v=>v.item),['딸기 케이크 1호','딸기 케이크 2호','치즈 케이크 1호']);
  assert.deepEqual(read('10000원권 상품권 10,000원;5,000원 쿠폰 세트 4,500원').map(v=>v.price),[10000,4500],'이름에 든 값은 그대로 이름이다');
  assert.deepEqual(read(canon.pricing),[{item:'딸기 케이크 1호',price:42000},{item:'치즈 케이크 1호',price:39000}]);
  // 웹에서 넣은 견적이 첫 할 일을 거쳐 저장된 글도 그대로 읽는다
  const {canonFillOf}=await import('../renderer/solio-today-list.mjs');
  for(const [industry,product,price,option] of [['cake','딸기 케이크 1호',42000,'토퍼'],['flower','장미 다발 중형',35000,'포장'],['nail','단색 젤',45000,'아트'],['photo','증명사진 4장',60000,'추가 인화 1장'],['cup','각인 컵',12000,'선물 포장']]){
    const web=canonFillOf({industry,product,price,quantity:1,option,extra:3000});
    assert.deepEqual(read(web.pricing,web.products),[{item:product,price}],industry);
  }
});
test('추가금이 적힌 것을 부탁한 주문에는 기본값을 단가로 넣지 않는다',()=>{
  const price=(text,pricing='딸기 케이크 1호 42,000원, 토퍼 추가금 1,000원, 레터링 추가금 3,000원')=>parse({...ctx(),canon:{products:'딸기 케이크, 토퍼',industry:'케이크 공방',pricing}},text).fields.price;
  const say=(more)=>'2026년 12월 28일 오후 3시 픽업, 딸기 케이크 1호 한 개, '+more+' 주문 가능할까요?';
  assert.deepEqual([price(say('레터링 없이')),price(say('레터링 없이 토퍼 올려서')),price(say('레터링 “축하해”'))],[42000,null,null]);
  assert.equal(price(say('레터링 “축하해”'),'딸기 케이크 1호 42,000원;레터링 추가금: 0원'),42000,'덧붙일 값이 없으면 기본값이다');
});
test('상품 이름에 든 숫자는 수량으로 세지 않는다',()=>{
  const c={...ctx(),canon:{products:'증명사진 4장, 가족사진',industry:'사진관',pricing:'증명사진 4장 60,000원;가족사진 250,000원'}};
  const count=text=>parse(c,text).fields.count;
  assert.deepEqual([count('증명사진 4장 찍고 싶어요'),count('증명사진4장 2세트 부탁드려요'),count('가족사진 2건이요')],[null,2,2]);
  assert.equal(parse(c,'증명사진 4장 2세트 부탁드려요').fields.price,60000);
  // 이름이 단위 낱말 하나면 그 이름에 이어 적은 수인지 가릴 수 없다. 채우되 확인을 받는다
  const of=(name,text)=>{const {fields:f,maybe}=parse({...ctx(),canon:{products:name,industry:'가게',pricing:name+' 12,000원'}},text);return [f.item,f.count,maybe.count||null];};
  assert.deepEqual([of('세트','세트 3세트 주세요'),of('장','포스터 장 5장 주세요'),of('장미 다발','12/27 장미 다발 부탁드려요'),of('장미 다발','12/27 장미 다발 2개요')],[['세트',null,3],['장',null,5],['장미 다발',null,null],['장미 다발',2,null]]);
});
test('공방 준비시간에 회신을 마감하고 기존 확정과 단가 차이는 별도 확인한다',()=>{
  const c=ctx(),s=fresh();
  c.canon={...canon,orderRules:{leadHours:5}};
  assert.throws(()=>preview(c,s,v),/준비시간/);
  c.canon.pricing=canon.pricing.replace('최소 준비시간: 4시간;','');
  assert.throws(()=>modify(c,s,'issue',{...v,price:1},+now),/단가표/);
  const link=modify(c,s,'issue',v,+now).link,o=s.orders[0];
  assert.equal(o.expires,+new Date(2026,11,23,10));
  const text=reply(link),value={...v,id:o.id,version:1,reply:text};
  for(const space of [' ','\u00a0 '])
    assert.equal(readReply(o,text.replace('조건 확인','수정 요청')+'\r\n내 요청'+space+'시간 변경',+now).message,'시간 변경');
  modify(c,s,'accept',value,+now);
  assert.throws(()=>modify(c,s,'remove',{...value,confirmed:false,change:false},+now));
  assert.throws(()=>modify(c,s,'issue',{...value,replace:'false'},+now));
  for(const data of [{terms:'현장 연락 010) 1234-5678'},{image:'https://example.org/x%40example.org'}])
    assert.throws(()=>preview(c,s,{...v,...data}));
});
test('대화의 잘못된 단가와 수량 변경을 구분하고 사진 판독이 틀린 취소 문구도 보류한다',()=>{
  const text='12월 26일 오후 3시 픽업 가능할까요?\n딸기 케이크 1호 2개, 레터링 없이\n한 개에 41,000원 맞죠?';
  const r=parse(ctx(),text);
  assert.equal(r.fields.price,42000);assert.equal(r.fields.count,2);assert.equal(r.fields.time,'15:00');
  const change=parse(ctx(),text+'\n아까 2개 말고 3개로 바꿔 주세요');
  assert.equal(change.change,true);assert.equal(change.fields.count,null);
  for(const word of ['취소','쥐소','환불'])assert.deepEqual(parse(ctx(),text+'\n주문 '+word+'할게요').fields,{});
});
test('날짜와 시각은 케이크가 아닌 물건과 바꿔 달라는 답에서도 읽고, 12월에 받은 1월 날짜는 다가오는 해로 본다',()=>{
  const c={...ctx(),today:'2026-12-22',nowHHmm:'16:00'},when=text=>{const {fields:f,maybe}=parse(c,text);return `${f.date} ${f.time} ${f.count||maybe.count||''}`.trim();};
  // 카카오톡과 문자에서 여러 줄을 복사하면 보낸 날짜와 시각이 함께 딸려 온다. 손님이 받겠다는 때로 읽지 않는다
  assert.equal(when('[김하나] [오후 3:25] 케이크 2개 12월 28일 오후 5시에 찾을게요'),'2026-12-28 17:00 2');
  assert.equal(when('[김하나] [오후 3:25] 케이크 2개 12월 28일에 찾을게요'),'2026-12-28  2');
  assert.equal(when('--------------- 2026년 12월 22일 화요일 ---------------\n[김하나] [오전 10:05] 케이크 하나 12월 28일 오후 2시요'),'2026-12-28 14:00 1');
  assert.equal(when('2026년 12월 22일 오후 3:25, 김하나 : 케이크 2개 12월 28일 오후 5시요'),'2026-12-28 17:00 2');
  assert.equal(when('김하나\n케이크 하나 12월 28일 오후 3시요\n오후 1:25'),'2026-12-28 15:00 1');
  assert.equal(when('2026년 12월 22일 화요일\n2026. 12. 22. 오후 3:25, 김하나 : 케이크 2개 12월 28일 오후 5시요'),'2026-12-28 17:00 2');
  // 손님이 받을 날을 제 줄에 따로 적은 것은 딸려 온 날짜가 아니다
  assert.equal(when('케이크 2개요\n2026년 12월 26일 토요일\n오후 3시에 찾을게요'),'2026-12-26 15:00 2');
  assert.equal(when('[김하나] [오후 3:25] 케이크 2개요\n2026년 12월 26일 토요일\n[김하나] [오후 3:26] 오후 3시에 찾을게요'),'2026-12-26 15:00 2');
  assert.equal(when('머그컵 10개 1월 5일 오후 2시에 찾으러 갈게요'),'2027-01-05 14:00 10');
  assert.equal(when('딸기 케이크 1호 1개 1월 5일 오후 2시요'),'2027-01-05 14:00 1');
  assert.deepEqual([when('12월 26일로 바꿔 주세요'),when('두 시간 일찍 받을 수 있을까요?'),when('26일이나 27일 오후 3시')],['2026-12-26','','15:00']);
  const change=text=>{const {fields,unread,unsure}=parse(c,text,{...v,item:'딸기 케이크 1호',price:42000,date:'2026-12-25',time:'14:00',amount:84000});return [fields,unread,unsure];};
  assert.deepEqual(change('2026년 12월 26일 토요일\n오후 3시로 변경해 주세요.'),[{date:'2026-12-26',time:'15:00'},[],false]);
  assert.deepEqual(change('- 2026년 12월 26일 토요일'),[{date:'2026-12-26'},[],true]);
  // 날짜와 시각이 함께 적힌 줄도 지난 때일 때만 보낸 시각이다
  for(const line of ['2026년 12월 26일 오후 3:00','2026. 12. 26. 오후 3:00','2026년 12월 26일 오후 3:00, 장소 : 정문'])
    assert.deepEqual(change(line+'\n3개로 변경 부탁드립니다.'),[{count:3,date:'2026-12-26',time:'15:00'},[],true],line);
  assert.deepEqual(change('2026년 12월 22일 오후 6:30\n3개로 변경 부탁드립니다.'),[{count:3,date:'2026-12-22',time:'18:30'},[],true],'오늘이어도 아직 오지 않은 시각은 받을 시각이다');
  c.nowHHmm='15:24';
  assert.deepEqual(change('2026년 12월 22일 오후 3:25, 김하나 : 3개로 변경 부탁드립니다.'),[{count:3},[],false],'방금 받은 톡이면 PC 시계가 조금 느려도 보낸 시각이다');
  c.nowHHmm='16:00';
  for(const line of [c.today.replace(/(\d+)-(\d+)-(\d+)/,'$1년 $2월 $3일')+' 오전 8:10\n','2026. 12. 20. 오후 11:50, 김하나 : '])
    assert.deepEqual(change(line+'3개로 변경 부탁드립니다.'),[{count:3},[],false],line);
  // 다른 품목으로 바꾸면서 지금 단가를 다시 말했으면 등록된 단가를 말없이 넣지 않는다
  assert.deepEqual(change('치즈 케이크 1호로 바꿔 주세요'),[{item:'치즈 케이크 1호',price:39000},[],false]);
  assert.deepEqual(change('치즈 케이크 1호로 바꿔 주세요. 단가 42,000원 부탁드려요.'),[{item:'치즈 케이크 1호'},['price'],true]);
  assert.deepEqual([when('2026년 1월 5일 오후 2시'),when('12월 20일 오후 3시')],['2026-01-05 14:00','2026-12-20 15:00'],'연도를 적었거나 막 지난 날짜는 그대로 두어 사장님이 본다');
});
test('이름이 이름을 품은 품목은 긴 이름부터 맞춰 읽고, 묶음 견적을 함께 붙여 넣어도 지금 값을 바꿔 달라는 말로 보지 않는다',()=>{
  const {asks}=require('../src/solio-studio-asks.cjs');
  const read=(items,before,text,lines=null)=>{const {fields,unread,unsure}=asks(text,{...before,date:'2026-12-26',time:'14:00'},{items,today:'2026-12-22',lines});return [fields,unread,unsure];};
  const mac=[{item:'마카롱',price:3000},{item:'마카롱 6개',price:15000}],few={item:'마카롱',count:4,price:3000,amount:12000};
  assert.deepEqual(read(mac,{item:'마카롱 6개',count:1,price:15000,amount:15000},'마카롱 6개로 진행하고 오후 5시로 변경 부탁드립니다.'),[{time:'17:00'},[],false]);
  assert.deepEqual(read(mac,few,'마카롱 8개로 바꿔 주세요'),[{count:8},[],false]);
  assert.deepEqual(read(mac,few,'마카롱 6개로 바꿔 주세요'),[{item:'마카롱 6개',price:15000},[],true],'6개들이 상품인지 여섯 개인지 받은 글과 견주어 보게 한다');
  const set=[{item:'쿠키',price:3000},{item:'쿠키 세트',price:15000}],one={item:'쿠키 세트',count:1,price:15000,amount:15000};
  assert.deepEqual(read(set,one,'주문한 쿠키 세트 3개로 변경 부탁드립니다.'),[{count:3},[],false]);
  assert.deepEqual(read(set,one,'쿠키 3개로 변경 부탁드립니다.'),[{item:'쿠키',count:3,price:3000},[],false]);
  const line=(item,price,count)=>({item,price,count,amount:price*count}),lines=[line('딸기 케이크 1호',42000,1),line('치즈 케이크 1호',39000,2),{...line('배송비',4000,1),fee:true}];
  const cakes=[...lines.slice(0,2),{item:'초코 케이크 1호',price:45000}],all={...lines[0],amount:124000};
  assert.deepEqual(read(cakes,all,'2026년 12월 26일 토요일 14:00에 준비하는 조건으로 모두 124,000원입니다.\n딸기 케이크 1호 1개 42,000원\n치즈 케이크 1호 2개 78,000원\n배송비 4,000원\n오후 5시로 변경 부탁드립니다.',lines).slice(0,2),[{time:'17:00'},[]]);
  assert.deepEqual(read(cakes,all,'딸기 케이크 1호 1개, 치즈 케이크 1호 2개 12월 28일로 바꿔 주세요',lines),[{date:'2026-12-28'},[],false]);
  assert.deepEqual(read(cakes,all,'치즈 케이크 1호 3개로 바꿔 주세요',lines),[{},['count'],true],'어느 줄의 수량인지는 사장님이 고른다');
  assert.deepEqual(read(cakes,all,'치즈 케이크 1호 말고 초코 케이크 1호로 바꿔 주세요',lines),[{},['item'],true]);
  // 다른 품목에 같은 수나 값이 있다고 해서 바꿔 달라는 말을 넘기지 않는다. 품목을 적지 않았으면 어느 줄의 말인지 묻는다
  const pair=[line('쿠키',3000,2),line('마카롱',2500,5)],box={...pair[0],amount:18500},late=text=>read(pair,box,text+' 오후 5시로 변경 부탁드립니다.',pair);
  for(const [text,unread] of [['쿠키 5개 부탁드려요.',['count']],['마카롱 2개 부탁드려요.',['count']],['5개 부탁드려요.',['count']],['쿠키랑 마카롱 5개 부탁드려요.',['count']],['쿠키는 2,500원에 부탁드려요.',['price']]])
    assert.deepEqual(late(text),[{time:'17:00'},unread,true],text);
  for(const text of ['쿠키 2개, 마카롱 5개는 그대로요.','쿠키 2개 6,000원, 마카롱 5개 12,500원 모두 18,500원이고요.','쿠키 2개 6,000원\n마카롱 5개 12,500원\n'])assert.deepEqual(late(text).slice(0,2),[{time:'17:00'},[]],text);
});
test('계좌, 시안 인증 정보, 단가와 할인 범위 이상은 거절하고 고객 회신을 원 판과 대조한다',()=>{
  for(const bad of [{price:-1},{count:0},{rate:101},{image:'https://example.org/?token=x'},{terms:'010-1234-5678'}])
    assert.throws(()=>preview(ctx(),fresh(),{...v,...bad}));
  const s=fresh(),link=modify(ctx(),s,'issue',v,+now).link,o=s.orders[0];
  const text=reply(link);
  assert.equal(o.amount,100800);assert.equal(readReply(o,text,+now).status,'confirmed');
  assert.throws(()=>readReply({...o,amount:1},text,+now));
  assert.throws(()=>readReply(o,text,o.expires));
  assert.ok(!JSON.parse(Buffer.from(makeLink({...o,secret:'never'}).split('#')[1],'base64url')).secret);
  assert.equal(readReply(o,text.replace('조건 확인','수정 요청')+'\n내 요청  시간을 바꿔 주세요',+now).status,'change');
  modify(ctx(),s,'issue',{...v,id:o.id,version:o.version,count:1},+now);
  assert.throws(()=>readReply(s.orders[0],text,+now));
});
test('모호한 회신과 중복 확정은 거절하고 이미 잡은 수량을 다음 견적에서 제외한다',()=>{
  const s=fresh(),link=modify(ctx(),s,'issue',v,+now).link,o=s.orders[0];
  const value={id:o.id,version:1,reply:reply(link),approved:true};
  assert.throws(()=>modify(ctx(),s,'accept',{...value,approved:false},+now));
  modify(ctx(),s,'accept',value,+now);
  assert.throws(()=>modify(ctx(),s,'accept',value,+now));
  const r=preview(ctx(),s,v);
  assert.match(r.reason,/한도/);assert.equal(r.options[0].time,'16:00');
  assert.match(preview(ctx(),s,{...v,date:'2026-12-28'}).reason,/휴무/);
});
test('직접 고친 급행료만 세고 같은 건 재발급, 승인과 철회를 구분한다',()=>{
  const s=fresh();
  for(let i=0;i<2;i++)modify(ctx(),s,'issue',v,+now);
  modify(ctx(),s,'issue',{...s.orders[0],approved:true},+now);
  assert.equal(proposals(s).length,0);
  modify(ctx(),s,'issue',v,+now);
  assert.equal(proposals(s)[0].n,3);
  const spec={item:v.item,rate:20};
  modify(ctx(),s,'rule',{...spec,enable:true});assert.deepEqual(s.rules,[spec]);
  modify(ctx(),s,'issue',v,+now);assert.equal(proposals(s)[0].total,3);
  modify(ctx(),s,'rule',{...spec,enable:false});assert.deepEqual(s.rules,[]);
});
test('내일 준비표는 소수량을 합산하고 현재고를 차감한다. 손익에 수정 시간을 더한다',()=>{
  const c=ctx(),o={...v,id:'D01',amount:100800,leadMinutes:240};
  c.tables.원가=[{메뉴:v.item,재료:'크림',단위:'g',매입금액:'10000',매입수량:'500',사용수량:'100.25'}];
  c.tables.재고=[{재료:'크림',현재고:'100',단위:'g'}];
  c.tables.작업비=[{건번호:'D01',작업분:'30',수정분:'15',시간당비용:'20000',기타비용:'1000'}];
  const result=production(c,[o]);
  assert.match(production(c,[{...o,time:''}]).profit,/보류/);
  assert.match(result.tomorrow,/11:00 준비/);assert.match(result.tomorrow,/부족 100.5g/);
  // 화면은 같은 셈을 칸으로 받는다. 재고 단위가 다르면 셈하지 않고 확인하라고 한다
  assert.deepEqual(result.prep.jobs,[{id:'D01',item:v.item,count:v.count,time:v.time,recipe:true,start:{day:v.date,time:'11:00'}}]);
  assert.deepEqual(result.prep.needs,[{name:'크림',need:'200.5g',state:'short',left:'100.5g 모자람'}]);
  assert.deepEqual(production(c,[{...o,leadMinutes:null}]).prep.jobs[0].start,null);
  assert.match(result.profit,/80,790원/);
  c.tables.원가[0].매입금액='';
  assert.match(production(c,[o]).tomorrow,/부족 100.5g/);
  assert.match(production(c,[{...o,id:'D02',time:'16:00',leadMinutes:300},o]).tomorrow,/15:00 전달[\s\S]+16:00 전달/);
  c.tables.작업비[0].수정분='';
  assert.match(production(c,[o]).profit,/보류/);
  // 재료표는 g, 재고표는 kg으로 적는 일이 흔하다. 바꿔 셈하고, 셈하지 못하면 적지 않은 것과 나눠 말한다
  const need=(stock,recipe)=>{if(recipe)c.tables.원가=recipe;c.tables.재고=stock;const r=production(c,[o]);return [...r.prep.needs.map(x=>[x.need,x.state,x.left]),/확인/.test(r.tomorrow.split('재료와 발주 준비')[1])];};
  assert.deepEqual(need([{재료:'크림',현재고:'0.5',단위:'kg'}]),[['200.5g','ok','쓰고 299.5g 남음'],false]);
  assert.deepEqual(need([{재료:'크림',현재고:'0.1',단위:' KG '}]),[['200.5g','short','100.5g 모자람'],false]);
  assert.deepEqual(need([{재료:'크림',현재고:'2',단위:'통'}]),[['200.5g','check','재고는 통 단위로 적혀 있음'],true]);
  assert.deepEqual(need([{재료:'크림',현재고:'2',단위:' L '}]),[['200.5g','check','재고는 L 단위로 적혀 있음'],true],'셈하려고 바꾼 단위가 아니라 표에 적은 단위로 말한다');
  assert.deepEqual(need([]),[['200.5g','check','재고를 적지 않음'],true]);
  assert.deepEqual(need([{재료:'크림',현재고:'',단위:'g'}]),[['200.5g','check','재고를 적지 않음'],true]);
  assert.deepEqual(need([{재료:'크림',현재고:'넉넉함',단위:'g'}]),[['200.5g','check','재고를 숫자로 읽지 못함'],true]);
  assert.deepEqual(need([{재료:'크림',현재고:'100',단위:'g'},{재료:'크림',현재고:'300',단위:'g'}]),[['200.5g','check','재고가 두 번 적혀 있음'],true]);
  const milk=(unit,amount)=>({메뉴:v.item,재료:'우유',단위:unit,매입금액:'3000',매입수량:'1',사용수량:amount});
  assert.deepEqual(need([{재료:'우유',현재고:'1500',단위:'ml'}],[milk('L','0.6')]),[['1200ml','ok','쓰고 300ml 남음'],false]);
  assert.deepEqual(need([{재료:'우유',현재고:'2',단위:'L'}],[milk('L','0.6')]),[['1.2L','ok','쓰고 0.8L 남음'],false]);
});
test('연속 기간만 비교하고 공개 문구로 다음 홍보물을 만든다',()=>{
  const c=ctx(),last={상품:'딸기 케이크',채널:'블로그',실험:'첫 글',안:'A',노출:'100',방문:'50',문의:'25',구매:'10',매출:'50000',비교확인:'예',시작일:'2026-12-08',종료일:'2026-12-14'};
  c.tables.홍보성과=[last,{...last,시작일:'2026-12-15',종료일:'2026-12-21',문의:'33',구매:'5',매출:'40000'}];
  c.tables.홍보소재=[{상품:'딸기 케이크',질문:'기념일 준비 중이신가요?',설명:'딸기와 생크림으로 준비합니다.',행동:'날짜를 문의하세요.'}];
  assert.match(insights(c).report,/문의당 구매/);assert.ok(insights(c).options.length);
  c.canon={...canon,conversionGoal:'최근 30일 재구매 늘리기'};
  const option=insights(c).options[0];
  assert.ok(option.after.startsWith(c.canon.conversionGoal+'\n'));assert.match(option.after,/첫 글 A안/);
  c.canon.conversionGoal=option.after;
  assert.ok(!insights(c).options.some(o=>o.key==='conversionGoal'));
  const first=campaigns(c,[])[0];assert.match(first.detail,/25건에서 33건/);assert.ok(!first.make);
  c.tables.홍보성과[1].매출='';assert.equal(insights(c).options.length,0);
  c.tables.재고=[{재료:'크림',단위:'kg',현재고:'0.7'}];
  c.tables.원가=[{메뉴:'딸기 케이크',재료:'크림',단위:'kg',사용수량:'0.07'}];
  assert.match(campaigns(c,[])[0].detail,/재고/);
  c.tables.재고[0].단위=c.tables.원가[0].단위='';
  assert.equal(campaigns(c,[]).length,0);
});
test('표 필터, 합계와 반복 요일을 저장하고 잘못된 행, 중지 및 삭제를 처리한다',()=>{
  const c=ctx();c.tables.주문=[{주문번호:'01',거래처:'가게',품목:'쿠키',단위:'개',수량:'3',상태:'접수'}];
  const spec={sheet:'주문',filter:'접수',value:'수량',group:'품목',sort:'높은 순',day:2,period:'전체'};
  const {stamp}=training(c,[],{op:'preview',spec}).view;
  assert.throws(()=>training(c,[],{op:'preview',spec:{...spec,sheet:['주문']}}));
  assert.throws(()=>training(c,[],{op:'save',spec,stamp:'x'}));
  const x=training(c,[],{op:'save',spec,stamp});
  assert.match(x.cards[0].detail,/쿠키   3개/);assert.doesNotMatch(JSON.stringify(x.lessons),/쿠키|가게/);
  c.tables.주문[0].수량='';
  assert.ok(training(c,x.lessons).cards[0].blocked);
  for(const op of ['toggle','delete'])assert.equal(training(c,x.lessons,{op,id:x.lessons[0].id}).cards.length,0);
});
test('실제 가게 업무에서 저장 후 재시작, 구판 요청 차단 및 계정 격리',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-studio-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let member='fake-owner';
  const cfg={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:member},sessionGeneration:1}),
    now:()=>now,readApp:async()=>({plan:{ok:true,canon:{essence:canon}},estimate:{ok:true,data:{boxes:[],threads:[]}}})};
  let api=createOps(cfg);
  const call=(revision,cmd,value,shop=kept)=>api.run({action:'studio',revision,payload:JSON.stringify({cmd,value,shop})});
  const d=await api.snapshot(),kept=await shopOf(api);assert.ok(d.ok,d.message);
  // 누른 사람이 보던 가게를 함께 보내지 않으면 어느 폴더의 장부인지 몰라 적지 않는다
  for(const cmd of ['issue','accept','rule','remove','train','plan','daily','bring'])assert.equal((await call(d.data.revision,cmd,v,null)).ok,false,cmd);
  const res=await call(d.data.revision,'issue',v);
  assert.ok(res.ok,res.message);assert.ok(res.response.link);
  const {id,version}=res.model.orders[0];
  assert.equal((await call(res.revision,'link',{id,version})).response.link,res.response.link);
  assert.equal((await call(res.revision,'capture',{image:'ZmFrZQ=='})).ok,false);
  assert.equal((await call(d.data.revision,'issue',v)).code,'STALE');
  api=createOps(cfg);
  assert.equal((await call((await api.snapshot()).data.revision,'open')).model.orders.length,1);
  member='other-owner';api.accountChanged();
  assert.equal((await call(res.revision,'open')).code,'STALE');
  assert.equal((await call((await api.snapshot()).data.revision,'open')).model.orders.length,0);
});
