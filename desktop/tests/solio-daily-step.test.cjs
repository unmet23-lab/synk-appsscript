'use strict';
// 가게 업무의 「지금 할 일」 판정, 되돌리기, 오늘 목록에 올리는 줄(본체 solio-daily-ledger.cjs, solio-daily-brief.cjs)
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const ledger=require('../src/solio-daily-ledger.cjs');
const {brief,purse}=require('../src/solio-daily-brief.cjs');
const service=require('../src/solio-studio-service.cjs');
const growth=require('../src/solio-daily-growth.cjs');
const {marks}=require('../src/solio-daily-marks.cjs');
const finance=require('../src/solio-daily-finance.cjs');
const {makeLink}=require('../src/solio-studio-confirm.cjs');
const {createOps}=require('../src/solio-ops-host.cjs');
const {addMail}=require('../src/solio-ops-sources.cjs');
const {shop,mail,FOLDER,shopOf}=require('./fixtures/solio-work-shop.cjs');
const day=86400000,now=Date.UTC(2026,11,22),today='2026-12-22';
const id='a1234567890abcde',version=1;
function fixture(over={}){
  const o={id,version,item:'머그컵',count:2,date:'2026-12-24',time:'14:00',terms:'',image:'',price:15000,amount:30000,rate:0,expires:now+6*day,...over};
  const ctx={today,nowHHmm:'09:00',state:{},tables:{},canon:{}},data={orders:[o],daily:{}};
  const row=(at=now)=>ledger.view(ctx,data,at).rows[0];
  return {o,ctx,data,row,step:at=>row(at).step,edit:(op,values={},at=now)=>ledger.modify(ctx,data,{id,version,op,...values},at),
    undo:()=>ledger.modify(ctx,data,{op:'undo',token:data.daily.undo?.token},now)};
}
const yes={approved:true};
test('견적은 보내기, 기다리기, 다시 연락, 지난 것 차례로 지금 할 일이 하나씩만 나온다',()=>{
  const f=fixture();
  assert.equal(f.step(),'unsent');
  assert.equal(f.step(now+6*day),'over','보내지 않은 견적도 기한이 지나면 지난 것이다');
  f.edit('sent',yes);
  assert.equal(f.step(now+2*day-1),'wait');
  assert.equal(f.step(now+2*day),'quiet');
  assert.equal(f.step(now+6*day),'over');
  f.edit('follow',{...yes,result:'skip'},now+2*day);
  assert.equal(f.step(now+3*day),'wait','연락했거나 넘긴 견적을 다시 재촉하지 않는다');
  const c=fixture({change:true});
  assert.equal(c.step(),'change');
  assert.equal(c.step(now+9*day),'change','손님이 바꿔 달라고 한 견적은 기한이 지나도 답할 일이다');
});
test('확정한 주문은 받은 돈, 잔금 날, 건네는 날을 차례대로 본다',()=>{
  const f=fixture({confirmed:true}),pay=(paid,due='')=>f.edit('payment',{...yes,paid,due});
  assert.equal(f.step(),'paid','받은 돈을 아직 적지 않았다');
  pay(0);
  assert.equal(f.step(),'booked','0원도 적은 것이다. 날을 정하지 않은 잔금은 오늘 재촉하지 않는다');
  pay(10000,'2026-12-23');assert.equal(f.step(),'booked');
  f.ctx.today='2026-12-23';assert.equal(f.step(),'due');
  f.ctx.today='2026-12-24';assert.equal(f.step(),'today');
  f.ctx.today='2026-12-25';assert.equal(f.step(),'late');
  pay(30000);f.edit('deliver',yes);
  assert.equal(f.step(),'done');
  const c=fixture({confirmed:true});c.edit('cancel',yes);
  assert.equal(c.step(),'off');
  // 건넸어도 받을 돈이 남았으면 끝난 주문이 아니다
  const h=fixture({confirmed:true});
  h.edit('deliver',{...yes,date:today});
  assert.equal(h.step(),'paid','건넨 주문도 받은 돈을 안 적었으면 적을 일이 남았다');
  h.edit('deposit',{...yes,amount:10000,due:''});
  assert.equal(h.step(),'due','건넸는데 받을 날을 정하지 않은 돈은 지금 챙긴다');
  h.edit('correct',{...yes,paid:10000,due:'2026-12-24',reason:'받을 날 정함'});
  assert.equal(h.step(),'owing');
  h.ctx.today='2026-12-24';assert.equal(h.step(),'due');
  h.edit('deposit',{...yes,amount:20000,due:''});
  assert.equal(h.step(),'done');
});
const HELLO='안녕하세요, 약속한 날이 다가와 한 번 더 확인드립니다.',ASK='그대로 준비해도 괜찮을까요? 바뀐 점이 있으면 편하게 말씀해 주세요.';
test('받는 날 하루 앞 낮부터 확인 글을 보낼 때가 된다. 확인했다고 적으면 끝나고, 날이나 시각을 옮기면 다시 묻는다',()=>{
  const f=fixture({confirmed:true,confirmedAt:now-2*day}),at=(on,hhmm)=>{Object.assign(f.ctx,{today:on,nowHHmm:hhmm});const r=f.row();return [r.eve,r.can.includes('eve'),!!r.draft];};
  const none=['',false,false],ask=['ask',true,true],done=['done',false,false],check=()=>f.edit('eve',yes,now+day);
  assert.deepEqual([at('2026-12-22','23:59'),at('2026-12-23','11:59')],[none,none]);
  assert.throws(check,/최신 주문/,'아직 때가 아니면 적지 않는다');
  assert.deepEqual(at('2026-12-23','12:00'),ask);
  assert.equal(f.step(),'paid','지금 할 일의 걸음은 바꾸지 않는다');
  assert.throws(()=>f.edit('eve'),/최신 주문/);
  check();
  assert.deepEqual(at('2026-12-23','12:01'),done);
  assert.throws(check,/최신 주문/,'두 번 적지 않는다');
  f.undo();
  assert.deepEqual(at('2026-12-23','12:02'),ask,'되돌리면 다시 묻는다');
  // 조건을 바꿔 다시 확정하면 그때를 적는다(solio-studio-flow.cjs). 확인한 것은 앞의 약속이다
  const move=over=>{Object.assign(f.o,over);(f.data.daily.records[id].changes??=[]).push({at:now+day+60000});};
  check();move({time:'16:00'});
  assert.deepEqual(at('2026-12-23','13:00'),none,'오늘 다시 정한 약속이다');
  move({date:'2026-12-25'});
  assert.deepEqual([at('2026-12-23','14:00'),at('2026-12-24','14:00')],[none,ask]);
  assert.deepEqual([at('2026-12-25','09:00'),at('2026-12-26','14:00')],[none,none],'그날이 되면 건네는 일이 맡는다');
  assert.throws(check,/최신 주문/);
  // 시계를 모르면 앞당겨 묻지 않는다
  assert.deepEqual(at('2026-12-24',undefined),none);
  // 견적과 취소한 주문, 바꾸는 조건이 있는 주문, 건넨 주문은 묻지 않는다
  for(const over of [{confirmed:false},{cancelled:true,confirmed:false},{pending:{version:2,item:'머그컵',count:3,price:15000,amount:45000,date:'2026-12-24',time:'14:00',terms:'',expires:now+6*day}}]){
    const g=fixture({confirmed:true,confirmedAt:now-2*day,...over});Object.assign(g.ctx,{today:'2026-12-23',nowHHmm:'15:00'});
    assert.equal(g.row().eve,'',JSON.stringify(Object.keys(over)));
  }
  const g=fixture({confirmed:true,confirmedAt:now-2*day});Object.assign(g.ctx,{today:'2026-12-23',nowHHmm:'15:00'});
  g.edit('deliver',{...yes,date:'2026-12-23'});assert.equal(g.row().eve,'');
});
test('오늘 막 정한 약속은 오늘 다시 묻지 않고, 하루 앞이 쉬는 날이면 그 앞의 여는 날부터 묻는다',()=>{
  const eve=(over,canon,on,hhmm)=>{const f=fixture({confirmed:true,confirmedAt:now-2*day,...over});Object.assign(f.ctx,{today:on,nowHHmm:hhmm,canon});return f.row().eve;};
  const noon=Date.UTC(2026,11,23,3);
  assert.deepEqual([eve({confirmedAt:noon},{},'2026-12-23','15:00'),eve({confirmedAt:undefined,issuedAt:noon},{},'2026-12-23','15:00'),eve({confirmedAt:noon-day},{},'2026-12-23','15:00')],['','','ask']);
  // 조건을 바꿔 다시 확정한 주문은 처음 확정한 때가 그대로 남는다. 바꾼 때를 함께 본다. 확인한 뒤에 옮겼다가 처음 날과 시각으로 돌아와도 새 약속이다
  const again=(eve,at)=>{const f=fixture({confirmed:true,confirmedAt:now-5*day});f.data.daily.records={[id]:{version,eve,changes:[{at}]}};Object.assign(f.ctx,{today:'2026-12-23',nowHHmm:'15:00'});return f.row().eve;};
  assert.deepEqual([again(noon-2*day,noon),again(noon-2*day,noon-day),again(noon-day+1,noon-day)],['','ask','done']);
  // 받는 날은 목요일이다. 수요일에 쉬면 화요일 낮부터, 화요일도 쉬면 월요일 낮부터 묻는다
  const shut=pricing=>['2026-12-21 13:00','2026-12-22 11:00','2026-12-22 13:00','2026-12-23 09:00'].map(s=>eve({},{pricing},...s.split(' ')));
  assert.deepEqual(shut('휴무일: 수요일'),['','','ask','ask']);
  assert.deepEqual(shut('휴무일: 화요일, 2026-12-23'),['ask','ask','ask','ask']);
  assert.deepEqual(shut('휴무일: 연중무휴'),['','','','']);
  assert.deepEqual(shut('휴무일: 그때그때 다름'),['','','',''],'쉬는 날을 읽지 못하면 하루 앞만 본다');
  // 제작 한도나 준비시간을 읽지 못해도 쉬는 날은 안다
  for(const other of ['시간당 제작 한도: 3-4개','시간당 제작 한도: 3개;시간당 제작 한도: 4개','최소 준비시간: 입금 4시간 뒤','영업시간: 아침부터 저녁까지'])assert.deepEqual(shut('휴무일: 수요일;'+other),['','','ask','ask'],other);
  assert.deepEqual([{unavailable:true},{planUnavailable:true}].map(orderRules=>eve({},{pricing:'휴무일: 수요일',orderRules},'2026-12-22','13:00')),['ask','ask']);
  // 보름 넘게 쉬어도 마지막으로 여는 날 낮부터 묻는다
  const long='휴무일: '+Array.from({length:16},(_,i)=>new Date(Date.UTC(2026,11,8+i)).toISOString().slice(0,10)).join(', ');
  assert.deepEqual(['2026-12-06 13:00','2026-12-07 11:00','2026-12-07 13:00','2026-12-08 09:00','2026-12-23 09:00'].map(s=>eve({confirmedAt:now-30*day},{pricing:long},...s.split(' '))),['','','ask','ask','ask']);
});
test('확인 글에는 날과 시각, 품목과 수량, 그날까지 받을 돈만 든다',()=>{
  const say=(over={},act=()=>{},canon={})=>{
    const f=fixture({confirmed:true,confirmedAt:now-2*day,...over});f.ctx.canon=canon;act(f);
    Object.assign(f.ctx,{today:'2026-12-23',nowHHmm:'13:00'});
    const text=f.row().draft.split('\n');
    assert.deepEqual([text[0],text.at(-1)],[HELLO,ASK]);
    return text.slice(1,-1);
  },when='12월 24일 목요일 오후 2시, ',pay=(paid,due='')=>f=>f.edit('payment',{...yes,paid,due});
  assert.deepEqual(say(),[when+'머그컵 2개입니다.'],'받은 돈을 아직 적지 않았으면 돈을 말하지 않는다');
  assert.deepEqual([say({},pay(0)),say({},pay(10000)),say({},pay(30000))].map(x=>x.slice(1)),[['금액은 30,000원입니다.'],['남은 금액은 20,000원입니다.'],[]]);
  assert.deepEqual([say({},pay(10000,'2026-12-24')),say({},pay(10000,'2026-12-25'))].map(x=>x.slice(1)),[['남은 금액은 20,000원입니다.'],[]],'받는 날 뒤에 받기로 한 돈은 꺼내지 않는다');
  const plan=(...days)=>f=>{f.edit('payment',{...yes,paid:9000,due:''});f.edit('plan',{...yes,plan:days.map((date,i)=>({rate:[30,30,40][i],date}))});};
  assert.deepEqual(say({},plan('2026-12-20','2026-12-24','2026-12-30')).slice(1),['그날까지 보내 주실 금액은 9,000원입니다.']);
  assert.deepEqual(say({},plan('2026-12-20','2026-12-22','2026-12-24')).slice(1),['남은 금액은 21,000원입니다.']);
  assert.deepEqual(say({},plan('2026-12-20','2026-12-26','2026-12-30')).slice(1),[]);
  // 이름 끝의 「1개」는 세는 말이라 수를 한 번만 말한다. 옛 주문에도, 낱개와 묶음을 함께 파는 가게에도 그런 이름이 있다. 「1호」는 규격이고 「1시간」은 곱하지 않는다
  const both='수제 쿠키 1개 3,000원;수제 쿠키 1박스 12,000원',photo='증명사진 1장 3,000원;증명사진 4장 10,000원',seats='디너 1부 50,000원;디너 2부 60,000원';
  const call=([item,count,pricing=item+' 3,000원'])=>say({item,count,price:3000,amount:3000*count},()=>{},{pricing})[0].slice(when.length,-'입니다.'.length);
  assert.deepEqual([['티셔츠 1벌',5],['프로필 촬영 1인',5],['딸기 케이크 1호',5],['스튜디오 대여 1시간',3],['수제 쿠키',5,both],['수제 쿠키 1개',5,both],['수제 쿠키 1박스',2,both],['증명사진 1장',3,photo]].map(call),
    ['티셔츠 5벌','프로필 촬영 5명','딸기 케이크 1호 5개','스튜디오 대여 1시간 3개','수제 쿠키 5개','수제 쿠키 5개','수제 쿠키 2박스','증명사진 3장']);
  // 1이 차례이거나 말할 수가 가격표의 다른 상품이면 이름 그대로 둔다. 하나일 때도 그렇다
  assert.deepEqual([['디너 1부',2,seats],['디너 1부',3,seats],['디너 (1부)',2,seats.replace(/(\d부)/g,'($1)')],['증명사진 1장',4,photo],['수제 쿠키 1박스',1,both]].map(call),['디너 1부 2개','디너 1부 3개','디너 (1부) 2개','증명사진 1장 4개','수제 쿠키 1박스']);
  // 가격표가 그 수를 달리 적었거나(쉼표, 천, 명과 인, ea) 뒤에 말을 붙였어도 다른 상품이다. 「10장 이상」은 값의 조건이고, 사람과 장은 차례가 될 수 없다
  const shop=(item,...more)=>[item+' 3,000원',...more.map(x=>x+' 9,000원')].join(';');
  assert.deepEqual([['전단지 1장',1000,shop('전단지 1장','전단지 1,000장')],['A4 전단지 1장',1000,shop('A4 전단지 1장','A4 전단지 1천장 (양면)')],['프로필 촬영 1인',3,shop('프로필 촬영 1인','프로필 촬영 3명')],['수제 쿠키 1개',5,shop('수제 쿠키 1개','수제 쿠키 5ea')],['증명사진 1장',4,shop('증명사진 1장','증명사진 4장 (보정 포함)')],['디너 1부',2,shop('디너 1부','디너 2부 심야')]].map(call),
    ['전단지 1장 1,000개','A4 전단지 1장 1,000개','프로필 촬영 1인 3개','수제 쿠키 1개 5개','증명사진 1장 4개','디너 1부 2개']);
  assert.deepEqual([['티셔츠 1장',10,shop('티셔츠 1장','티셔츠 10장 이상')],['프로필 촬영 1인',5,shop('프로필 촬영 1인','프로필 촬영 2인')],['사진 1장',3,shop('사진 1장','사진 2장')],['제본 1부',50,shop('제본 1부','제본 10부')]].map(call),['티셔츠 10장','프로필 촬영 5명','사진 3장','제본 50부']);
  const lines=[{item:'머그컵',price:15000,count:2},{item:'접시',price:8000,count:1},{item:'배달',price:5000,count:1,fee:true}];
  assert.deepEqual(say({lines,count:3,amount:43000}),[when+'아래 내용입니다.','머그컵 2개','접시']);
  assert.deepEqual(say({item:'티셔츠',count:30,time:'11:30'},()=>{},{pricing:'티셔츠 1벌 15,000원'}),['12월 24일 목요일 오전 11시 30분, 티셔츠 30벌입니다.']);
});
test('일부를 먼저 건넨 주문은 남은 것으로 여쭙고, 남은 약속을 오늘 옮겼으면 오늘은 묻지 않는다',()=>{
  const f=fixture({confirmed:true,confirmedAt:now-2*day}),at=(on,hhmm='13:00')=>{Object.assign(f.ctx,{today:on,nowHHmm:hhmm});return f.row();};
  f.edit('part',{...yes,date:'2026-12-21',qty:[1],nextDate:'2026-12-23',nextTime:'15:00'});
  assert.equal(at(today).eve,'','어제 건넨 것을 오늘 적으며 남은 날을 정했다');
  f.edit('fixPart',{...yes,index:0,date:'2026-12-20',qty:[1],reason:'날짜 고침'});
  assert.equal(at(today).eve,'','건넨 날을 고쳐도 남은 날을 정한 때는 그대로다');
  const [had]=f.data.daily.records[id].parts;f.data.daily.records[id].parts=[{date:had.date,qty:had.qty}];
  assert.equal(at(today).eve,'ask','앞 판에서 적어 적은 때가 없으면 건넨 날로 본다');
  f.data.daily.records[id].parts=[had];
  f.edit('visit',{...yes,nextDate:'2026-12-24',nextTime:'15:30',reason:'손님 부탁'});
  const r=at('2026-12-23');
  assert.deepEqual([r.eve,r.draft.split('\n')[1]],['ask','12월 24일 목요일 오후 3시 30분, 앞서 드리고 남은 머그컵입니다.']);
  f.edit('eve',yes,now+day);assert.equal(at('2026-12-23').eve,'done');
  f.edit('visit',{...yes,nextDate:'2026-12-24',nextTime:'17:00',reason:'손님 부탁'},now+day+60000);
  assert.equal(at('2026-12-23').eve,'','방금 다시 정한 약속이다');
  f.edit('visit',{...yes,nextDate:'2026-12-26',nextTime:'17:00',reason:'손님 부탁'},now+day+60000);
  assert.equal(at('2026-12-25').eve,'ask');
});
test('확인할 주문은 오늘 줄 하나로 모인다. 돈을 적을 주문도 함께 서고, 끝낸 것은 셈에 남는다',()=>{
  const f=fixture({confirmed:true,confirmedAt:now-2*day}),b={...f.o,id:'b1234567890abcde',item:'접시',time:'11:00'},c={...f.o,id:'c1234567890abcde',item:'그릇',date:'2026-12-28'};
  f.data.orders.push(b,c);f.data.daily.customers=[{code:'단골',memo:''}];
  f.edit('link',{code:'단골'});
  Object.assign(f.ctx,{today:'2026-12-23',nowHHmm:'13:00'});
  const cards=()=>brief({ledger:ledger.view(f.ctx,f.data,now),finance:finance.view(f.ctx,f.data),routine:{jobs:[]},growth:{people:[]}}),eve=()=>cards().find(x=>x.id.startsWith('day-eve-'));
  const first=eve();
  assert.deepEqual([first.id,first.kind,first.title,first.ids,first.open],['day-eve-20261223','delivery','곧 건넬 주문 2건 확인 글 보내기',[b.id,id],{tab:'orders',id:b.id}]);
  assert.deepEqual(first.jobs.map(j=>[j.id,j.step,j.code,j.draft.includes(j.item)]),[[b.id,'paid',undefined,true],[id,'paid','단골',true]]);
  assert.equal(cards().filter(x=>x.ids?.includes(id)).length,2,'받은 돈을 적는 줄은 그대로 선다');
  assert.doesNotMatch(first.title+first.detail,/[·—]|내일/);
  ledger.modify(f.ctx,f.data,{op:'eve',id:b.id,version,...yes},now);
  assert.equal(eve().title,'머그컵 확인 글 보내기');
  f.edit('eve',yes,now+day);
  assert.equal(eve(),undefined);
  const did=()=>marks(f.data,ledger.view(f.ctx,f.data,now).rows,f.ctx.today).did;
  assert.deepEqual([did()['eve:'+id],did()['eve:'+c.id]],[1,undefined]);
  f.undo();assert.equal(did()['eve:'+id],undefined,'되돌리면 셈도 돌아온다');
});
test('메일로 보낸 견적은 보낸 때를 저절로 알고, 답이 왔으면 재촉하지 않고 그 답부터 보게 한다',()=>{
  const f=fixture({issuedAt:now-3*day,expires:now+day}),link=makeLink(f.o),mail={time:now-3*day+1000,answered:false,jobs:[],all:[]};
  assert.equal(f.step(),'unsent');
  f.ctx.sentLinks=new Map([[link,mail]]);
  assert.equal(f.step(),'quiet','보냈다고 적지 않아도 이틀이 지나면 다시 연락할 때다');
  assert.equal(f.row().mail,true);
  assert.throws(()=>f.edit('sent',yes),undefined,'이미 보낸 것을 아는데 또 적지 않는다');
  mail.answered=true;
  assert.equal(f.step(),'heard');
  assert.deepEqual(['sent','follow'].filter(k=>f.row().can.includes(k)),[]);
  assert.ok(f.row().can.includes('answer'),'온 답을 그대로 적을 수 있다');
  assert.throws(()=>f.edit('follow',{...yes,result:'done'}));
  f.o.expires=now-1;
  assert.equal(f.step(),'over');
});
test('메일로 온 답은 글까지 주문에 싣고, 우리가 다시 답장했으면 또 손님을 기다린다',()=>{
  const f=fixture({issuedAt:now-3*day,expires:now+day}),link=makeLink(f.o);
  const mail=(folder,n,ago,text)=>({name:'메일/'+folder+'/A/'+n+'.eml',bytes:Buffer.from(['Message-ID: <'+n+'@example.org>','From: hello@example.org','Date: '+new Date(now-ago).toUTCString(),
    'Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: 8bit','',text].join('\r\n'))});
  const read=(...files)=>{f.ctx.files=files;f.ctx.tables={};addMail(f.ctx,[],[]);const r=f.row();return [r.step,r.reply,r.job];};
  const quote=mail('발신',1,3*day-5000,link),yes=mail('수신',2,2*day,'네, 이대로 할게요.'),more=mail('수신',3,day,'초도 넣어 주세요.');
  assert.deepEqual(read(quote),['quiet','','A']);
  assert.deepEqual(read(more,yes,quote),['heard','네, 이대로 할게요.\n\n초도 넣어 주세요.','A'],'그 뒤에 온 글을 온 차례로 잇는다');
  assert.deepEqual(read(quote,yes,more,mail('발신',4,3600000,'초 두 개 넣겠습니다.')),['wait','','A']);
  assert.equal(f.row().sentAt,now-3*day+5000,'다시 답장해도 견적을 보낸 날은 그대로다');
  assert.deepEqual(read(quote,yes,mail('발신',4,3600000,'초 두 개 넣겠습니다.'),mail('수신',5,60000,'감사합니다.')),['heard','감사합니다.','A']);
  // 답이 길면 마지막에 한 말을 남긴다
  const [,long]=read(quote,mail('수신',2,2*day,'가'.repeat(2500)),mail('수신',3,day,'앞의 요청은 취소해 주세요.'));
  assert.match(long,/^\(글이 길어 앞부분을 줄였습니다[\s\S]+앞의 요청은 취소해 주세요\.$/);
  assert.ok(long.length<=2000);
  // 기한이 지난 뒤에 더 보낸 메일이 보낸 기록을 지우지 않는다. 견적 성사율은 보낸 견적으로 셈한다
  const g=fixture({issuedAt:now-5*day,expires:now-2*day});
  g.ctx.files=[mail('발신',1,4*day,makeLink(g.o)),mail('발신',2,day,'다시 견적을 드릴까요?')];addMail(g.ctx,[],[]);
  assert.deepEqual([g.step(),g.row().mail,g.row().sentAt],['over',true,now-4*day]);
});
// 메일 원본 하나. 같은 주소가 두 번 든 글(글자와 연결 주소)도 한 번 보낸 것이다
const eml=(job,folder,n,at,text)=>({name:'메일/'+folder+'/'+job+'/'+n+'.eml',bytes:Buffer.from(['Message-ID: <'+job+n+'@example.org>','From: hello@example.org','Date: '+new Date(at).toUTCString(),
  'Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: 8bit','',text].join('\r\n'))});
test('한 메일 대화로 견적을 둘 보냈으면 온 답이 어느 견적의 것인지 모른다는 것을 하나를 정한 뒤에도 알린다',()=>{
  const f=fixture({issuedAt:now-4*day,expires:now+day}),other={...f.o,id:'b1234567890abcde',item:'접시'},third={...f.o,id:'c1234567890abcde',item:'화병'};
  f.data.orders.push(other,third);
  const read=(...files)=>{f.ctx.files=files;f.ctx.tables={};addMail(f.ctx,[],[]);return ledger.view(f.ctx,f.data,now).rows.map(r=>[r.step,r.shared]);};
  const mails=[eml('A','발신',1,now-3*day,makeLink(f.o)),eml('A','발신',2,now-3*day+60000,makeLink(other)+'\n<'+makeLink(other)+'>'),eml('A','수신',3,now-2*day,'둘째 것으로 할게요.'),
    eml('B','발신',4,now-3*day,makeLink(third)),eml('B','수신',5,now-2*day,'네, 할게요.')];
  assert.deepEqual(read(...mails),[['heard',2],['heard',2],['heard',1]]);
  other.confirmed=true;
  assert.deepEqual(read(...mails),[['heard',2],['paid',0],['heard',1]],'하나를 확정해도 같은 답이 남은 견적의 것이라고 말할 수 없다');
  other.confirmed=false;other.cancelled=true;
  assert.deepEqual(read(...mails)[0],['heard',2]);
  f.data.orders=[f.o,third];
  assert.deepEqual(read(...mails),[['heard',2],['heard',1]],'지운 견적도 보낸 것은 보낸 것이다');
  // 같은 주문을 조건만 바꿔 다시 보낸 것은 하나이고, 앞 견적의 기한이 끝난 뒤에 보낸 견적은 저 혼자 답을 기다린다
  const again={...f.o,version:2,terms:'초 포함'};
  f.data.orders=[again];
  assert.deepEqual(read(eml('A','발신',1,now-3*day,makeLink(f.o)),eml('A','발신',2,now-2*day,makeLink(again)),eml('A','수신',3,now-day,'네, 할게요.')),[['heard',1]]);
  const old={...other,expires:now-3*day-1};
  f.data.orders=[f.o];
  assert.deepEqual(read(eml('A','발신',1,now-9*day,makeLink(old)),eml('A','발신',2,now-3*day,makeLink(f.o)),eml('A','수신',3,now-day,'네, 할게요.')),[['heard',1]]);
  // 서로 다른 주문의 견적은 한 통에 함께 적어 보내도 저마다 보낸 것이다
  const pair={...other,cancelled:false,confirmed:false},both=eml('A','발신',1,now-3*day,'1안 '+makeLink(f.o)+'\n2안 '+makeLink(pair));
  f.data.orders=[f.o,pair];
  assert.deepEqual(read(both),[['quiet',0],['quiet',0]]);
  assert.deepEqual(read(both,eml('A','수신',2,now-2*day,'2안으로 할게요.')),[['heard',2],['heard',2]]);
});
test('온 답은 바로 그 대화의 문의 줄만 맡고, 문의표와 번호가 겹치는 대화의 줄은 맡지 않는다',()=>{
  const f=fixture({issuedAt:now-4*day,expires:now+day}),again={...f.o,version:2,terms:'초 포함'},doc={studio:{version:2,lessons:[],shops:{unlinked:{orders:[again],rules:[],daily:{}}}}};
  const seen=(files,table)=>{f.ctx.files=files;f.ctx.tables=table?{문의:table}:{};addMail(f.ctx,[],[]);const b=service.brief(f.ctx,doc,now),[r]=service.view(f.ctx,doc,now).daily.ledger.rows;
    return {step:r.step,hears:r.hears,takes:(ref,remind=false)=>b.takes({ref,remind,received:today})};};
  // 처음 견적은 A 대화로, 조건을 바꾼 견적은 B 대화로 보냈고 답은 B에서 왔다
  const mails=[eml('A','발신',1,now-3*day,makeLink(f.o)),eml('A','수신',2,now-day,'주차 되나요?'),eml('B','발신',3,now-2*day,makeLink(again)),eml('B','수신',4,now-day,'네, 할게요.')],s=seen(mails);
  assert.deepEqual([s.step,s.hears,s.takes('B'),s.takes('A')],['heard','B',true,false],'다른 대화에서 온 답이 이 대화의 새 문의를 숨기지 않는다');
  assert.equal(s.takes('A',true),true,'같은 주문을 두 대화에서 재촉하지 않는다');
  // 손으로 적은 문의표에 같은 건번호가 있으면 그 줄은 다른 손님의 것일 수 있다. 온 답은 주문에서 알리되 그 줄은 그대로 둔다
  const t=seen(mails,[{문의번호:'M1',건번호:'B',고객:'다른 손님',날짜:today,방향:'수신',동의:'',내용:'케이크 되나요?'}]);
  assert.deepEqual([t.step,t.hears,t.takes('B'),t.takes('B',true)],['heard','',false,false]);
  // 한 대화에 지운 견적과 다른 폴더에 적은 견적이 함께 있으면, 남은 견적의 처지를 모르니 재촉할 줄을 접지 않는다
  const gone={...f.o,id:'b1234567890abcde'},far={...f.o,id:'c1234567890abcde'},sent=[eml('A','수신',1,now-4*day,'견적 부탁드려요.'),eml('A','발신',2,now-3*day,makeLink(gone)),eml('A','발신',3,now-2*day,makeLink(far))],two=orders=>{
    const place=shops=>{const c={...f.ctx,files:sent,tables:{}};addMail(c,[],[]);return service.brief(c,{studio:{version:2,lessons:[],shops}},now).takes({ref:'A',remind:true,received:'2026-12-18'});};
    return [place({unlinked:{orders,rules:[],daily:{}}}),place({unlinked:{orders,rules:[],daily:{}},B:{orders:[far],rules:[],daily:{}}})];};
  assert.deepEqual(two([]),[true,false],'모두 지운 견적이면 접고, 다른 폴더에 살아 있으면 접지 않는다');
  assert.deepEqual(two([gone]),[true,true],'이 폴더의 견적이 답을 기다리며 재촉을 맡고 있으면 접는다');
  assert.deepEqual(two([{...gone,confirmed:true}]),[true,false]);
});
test('다시 연락하지 않기로 한 대화는 견적을 맡은 주문도 재촉하지 않는다',()=>{
  const f=fixture({issuedAt:now-3*day,expires:now+day});
  f.ctx.sentLinks=new Map([[makeLink(f.o),{time:now-3*day+1000,last:now-3*day+1000,job:'A',jobs:['A'],all:['A'],answered:false,reply:''}]]);
  assert.equal(f.step(),'quiet');
  f.ctx.hush=new Set(['A']);
  assert.deepEqual([f.step(),f.row().pending,f.row().can.includes('follow')],['wait',false,false]);
  assert.throws(()=>f.edit('follow',{...yes,result:'done'}));
});
test('한 번 더 연락한 견적도 손님이 다시 말을 걸면 거기서부터 새로 챙기고, 이대로 두기로 한 견적은 끝까지 재촉하지 않는다',()=>{
  const hour=day/24;
  // 메일로 재촉함, 앱에서 연락했다고 적음, 손님의 말이 들어오기 조금 전에 적음, 그때까지 온 말을 적지 않던 앞 판(0.6.31까지)의 기록, 이대로 두기
  for(const [how,result,end] of [['메일','','quiet'],['앱','done','quiet'],['엇갈림','done','quiet'],['앞 판','done','quiet'],['두기','skip','wait']]){
    const f=fixture({issuedAt:now-7*day,expires:now+6*day}),read=(...mails)=>{f.ctx.files=mails;addMail(f.ctx,[],[]);};
    const sent=[eml('A','발신',1,now-6*day,'견적 보내드려요. '+makeLink(f.o))],later=[eml('A','수신',3,now-3*day+hour,'포장도 되나요?'),eml('A','발신',4,now-3*day+2*hour,'네, 됩니다.')];
    read(...sent);
    if(result)f.edit('follow',{...yes,result},now-3*day+(how==='엇갈림'?1.5*hour:0));
    else sent.push(eml('A','발신',2,now-3*day,'보내드린 견적을 확인하셨을까요?'));
    if(how==='앞 판')delete f.data.daily.records[id].followAsked;
    read(...sent);
    assert.equal(f.step(now),'wait',how+': 손님이 조용하면 또 재촉하지 않는다');
    read(...sent,...later);
    assert.deepEqual([f.step(now-2*day),f.row(now-2*day).waits,f.step(now)],['wait',result==='skip'?[]:['A'],end],how);
    if(end==='wait')continue;
    f.edit('follow',{...yes,result:'done'});
    assert.equal(f.step(now),'wait',how+': 다시 연락했다고 적으면 조용해진다');
  }
});
test('연락했다고 적은 뒤에 손님이 부탁해 견적을 메일이나 다른 대화로 다시 보냈으면 거기서부터 새로 챙긴다',()=>{
  const hour2=day/12,old=[eml('A','수신',1,now-9*day,'견적 되나요?'),eml('A','발신',2,now-9*day+60000,'네, 됩니다.')];
  // 카톡으로 보내고 「보냈어요」를 누른 견적을 메일로 처음 보냄, A로 보낸 견적을 B로 다시 보냄. 앞 판(0.6.31까지)의 기록에는 그때까지 온 말이 없다
  for(const [how,job,first] of [['카톡','A',[]],['다른 대화','B',o=>eml('A','발신',3,now-7*day+60000,'견적 보내드려요. '+makeLink(o))]])for(const before of [false,true])for(const result of ['done','skip']){
    const f=fixture({issuedAt:now-7*day,expires:now+6*day}),read=(...mails)=>{f.ctx.files=mails;addMail(f.ctx,[],[]);},sent=[...old,...(typeof first==='function'?[first(f.o)]:first)],name=[how,before,result].join(' ');
    read(...sent);
    if(how==='카톡')f.edit('sent',yes,now-7*day+60000);
    f.edit('follow',{...yes,result},now-5*day+hour2);
    if(before)delete f.data.daily.records[id].followAsked;
    assert.equal(f.step(now-4*day),'wait',name+': 손님이 조용하면 또 재촉하지 않는다');
    sent.push(eml(job,'수신',4,now-4*day,'이 메일로 견적을 다시 부탁드려요.'),eml(job,'발신',5,now-3*day,'다시 보내드려요. '+makeLink(f.o)));
    read(...sent);
    assert.deepEqual([f.step(now-2*day),f.step(now)],['wait',result==='skip'?'wait':'quiet'],name);
  }
});
test('문의표에 적은 재촉은 날만 알 수 있어서, 같은 날 다른 메일로 다시 보낸 견적은 챙길 줄을 세우고 이튿날부터의 재촉만 센다',()=>{
  const f=fixture({issuedAt:now-7*day,expires:now+6*day}),on=n=>{const x=new Date(now-n*day);return [x.getFullYear(),x.getMonth()+1,x.getDate()].map(v=>String(v).padStart(2,'0')).join('-');};
  const mails=[eml('A','발신',1,now-6*day,'견적 보내드려요. '+makeLink(f.o)),eml('B','수신',2,now-4*day,'주소가 안 열려요. 이 메일로 다시 보내 주세요.'),eml('B','발신',3,now-4*day+60000,'다시 보내드려요. '+makeLink(f.o))];
  const step=chased=>{f.ctx.files=mails;f.ctx.tables={};addMail(f.ctx,[],[]);f.ctx.chased=new Map([['A',chased]]);return f.step(now);};
  assert.deepEqual([step(on(4)),step(on(3))],['quiet','wait']);
});
test('견적을 메일로 보낸 대화는 오늘 목록에 한 줄로 서고, 주문에 답을 적으면 같은 메일로 또 묻지 않는다',async t=>{
  const s=shop('one-line',FOLDER);
  t.after(s.done);
  s.on('2026-12-18',10);
  await s.run({action:'connect'});
  await s.studio('issue',{item:'딸기 케이크 1호',price:42000,count:1,date:'2026-12-28',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'메일',approved:true,checkedDifference:'',replace:false});
  const o=(await s.studio('open')).model.orders[0],link=(await s.studio('link',{id:o.id,version:o.version})).response.link;
  const lines=async()=>(await s.api.snapshot()).data.cards.filter(c=>c.kind==='lead'&&!c.blocked).map(c=>c.title);
  mail(s,'T1','수신',new Date(2026,11,18,9),'딸기 케이크 1호 되나요?');
  mail(s,'T1','발신',new Date(2026,11,18,11),link);
  s.on('2026-12-20',12);
  assert.deepEqual(await lines(),[],'다시 연락해도 되는지 모르는 손님은 이틀이 지나도 재촉하지 않는다');
  s.on('2026-12-22',9);
  assert.deepEqual(await lines(),['Guest님 재연락 동의 확인'],'사흘째에 먼저 묻는다');
  const ask=(await s.api.snapshot()).data.cards.find(c=>/동의 확인/.test(c.title));
  await s.run({action:'choose',id:ask.id,choice:'consent'});
  assert.deepEqual(await lines(),['딸기 케이크 1호 견적 다시 연락하기'],'확인하면 주문의 줄 하나로 선다. 재촉하는 줄이 둘 서지 않는다');
  mail(s,'T1','수신',new Date(2026,11,22,8),'네, 이대로 부탁드립니다.');
  assert.deepEqual(await lines(),['딸기 케이크 1호 견적에 온 답 보기']);
  const agree=()=>s.studio('accept',{id:o.id,version:o.version,manual:true,approved:true});
  const {model}=await agree();
  assert.deepEqual(await lines(),[],'답을 적었으면 그 메일은 끝난 것이다');
  await s.daily('ledger',{op:'undo',token:model.daily.ledger.undo.token});
  assert.deepEqual(await lines(),['딸기 케이크 1호 견적에 온 답 보기'],'되돌리면 답을 다시 본다');
  const kept=()=>JSON.parse(fs.readFileSync(fs.readdirSync(s.home,{recursive:true}).map(f=>path.join(s.home,f)).find(f=>f.endsWith('.json')&&fs.readFileSync(f,'utf8').includes('"studio"')),'utf8'));
  assert.deepEqual(Object.keys(kept().state).filter(k=>k.startsWith('sales_lead_')),[],'함께 끝낸 메일의 표시도 앞 모습으로 돌아간다');
  await agree();
  assert.equal(Object.keys(kept().state).filter(k=>k.startsWith('sales_lead_')).length,1);
  mail(s,'T1','수신',new Date(2026,11,22,8,30),'주차 되나요?');
  assert.deepEqual(await lines(),['Guest님 문의에 답변이 필요합니다'],'확정한 뒤 새로 물어 온 것은 놓치지 않는다');
});
test('카톡이나 전화로 끝난 견적은 메일 대화에서 다시 재촉하지 않고, 끝난 뒤에 새로 물은 것은 새 문의로 본다',async t=>{
  for(const [name,end,at] of [['confirm',(s,k)=>s.studio('accept',{...k,manual:true,approved:true}),'2026-12-22'],['decline',(s,k)=>s.daily('ledger',{...k,op:'cancel',approved:true}),'2026-12-22'],
    ['tidy',async(s,k)=>{await s.daily('ledger',{...k,op:'cancel',approved:true});await s.studio('remove',{...k,approved:true,confirmed:false,change:false});},'2026-12-22'],
    ['rewrite',(s,k)=>s.studio('issue',{id:k.id,version:k.version,item:'딸기 케이크 1호',price:42000,count:2,date:'2026-12-31',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'메일',approved:true,checkedDifference:'',replace:false}),'2026-12-22'],
    ['leave',async(s,k)=>{const c=(await s.api.snapshot()).data.cards.find(c=>/동의 확인/.test(c.title));await s.run({action:'choose',id:c.id,choice:'consent'});await s.daily('ledger',{...k,op:'follow',result:'skip',approved:true});},'2026-12-22'],
    ['expire',async()=>{},'2026-12-29']]){
    const s=shop('ended-'+name,FOLDER);
    t.after(s.done);
    s.on('2026-12-18',10);
    await s.run({action:'connect'});
    await s.studio('issue',{item:'딸기 케이크 1호',price:42000,count:1,date:'2026-12-31',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'메일',approved:true,checkedDifference:'',replace:false});
    const o=(await s.studio('open')).model.orders[0],link=(await s.studio('link',{id:o.id,version:o.version})).response.link;
    const lines=async()=>(await s.api.snapshot()).data.cards.filter(c=>c.kind==='lead'&&!c.blocked).map(c=>c.title);
    mail(s,'T1','수신',new Date(2026,11,18,9),'딸기 케이크 1호 되나요?');
    mail(s,'T1','발신',new Date(2026,11,18,11),link);
    s.on('2026-12-22',9);
    await end(s,{id:o.id,version:o.version});
    s.on(at,10);
    assert.deepEqual(await lines(),name==='rewrite'?['딸기 케이크 1호 견적 보내기']:[],name+': 끝낸 견적을 다시 재촉하지 않는다');
    if(name==='rewrite')continue;
    s.on('2026-12-30',9);
    mail(s,'T1','수신',new Date(2026,11,30,8),'다음 달에도 주문 되나요?');
    assert.deepEqual(await lines(),['Guest님 문의에 답변이 필요합니다'],name+': 새로 물어 온 것은 놓치지 않는다');
  }
});
test('답이 온 견적이 둘이면 하나를 정해도 메일 문의를 끝내지 않고, 따로 약속한 연락은 답을 적어도 남는다',async t=>{
  const s=shop('two-quotes',{...FOLDER,후속:'건번호,고객,상태,약속일,재주문일,안내자료\nT1,Guest,진행,2026-12-22,,\n'});
  t.after(s.done);
  s.on('2026-12-20',10);
  await s.run({action:'connect'});
  const issue=async(item,price)=>(await s.studio('issue',{item,price,count:1,date:'2026-12-28',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'메일',approved:true,checkedDifference:'',replace:false})).model.orders.at(-1);
  const a=await issue('딸기 케이크 1호',42000),b=await issue('치즈 케이크 1호',39000),c=await issue('치즈 케이크 1호',39000),key=o=>({id:o.id,version:o.version});
  const send=async(o,job,minute,day=20)=>{const {link}=(await s.studio('link',key(o))).response,dir=path.join(s.data,'메일','발신',job);fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,minute+'.eml'),['From: Guest <guest@example.com>','Subject: Booking','Date: '+new Date(2026,11,day,11,minute).toUTCString(),'Message-ID: <'+job+minute+'@example.com>','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: 8bit','',link,''].join('\r\n'));};
  for(const job of ['T1','T2']){mail(s,job,'수신',new Date(2026,11,20,9),'케이크 되나요?');}
  await send(a,'T2',1);await send(b,'T2',2);await send(c,'T1',5);
  s.on('2026-12-22',9);
  mail(s,'T1','수신',new Date(2026,11,21,9),'네, 할게요.');
  mail(s,'T2','수신',new Date(2026,11,22,8),'네, 그걸로 할게요. 주차 되나요?');
  const row=(m,o)=>m.daily.ledger.rows.find(r=>r.id===o.id),home=()=>fs.readFileSync(fs.readdirSync(s.home,{recursive:true}).map(f=>path.join(s.home,f)).find(f=>f.endsWith('.json')&&fs.readFileSync(f,'utf8').includes('"studio"')),'utf8');
  const leads=()=>Object.keys(JSON.parse(home()).state).filter(k=>k.startsWith('sales_lead_')).length;
  let m=(await s.studio('open')).model;
  assert.deepEqual([row(m,a).step,row(m,b).step,row(m,a).shared],['heard','heard',2]);
  assert.match(row(m,b).draft,/답변/);
  m=(await s.studio('accept',{...key(a),manual:true,approved:true})).model;
  assert.deepEqual([row(m,b).step,row(m,b).shared,leads()],['heard',2,0],'남은 견적의 답을 정하기 전에는 메일이 끝난 것이 아니다');
  assert.match(row(m,b).draft,/답변/,'손님이 함께 물은 것에 답할 글이 남아 있다');
  m=(await s.daily('ledger',{...key(b),op:'cancel',approved:true})).model;
  assert.equal(leads(),1,'마지막 견적까지 정하면 그 메일은 끝난 것이다');
  // 답이 온 견적을 정하지 않고 지우면 손님의 메일이 다시 문의로 선다
  const d=await issue('치즈 케이크 1호',39000),out=(await s.api.snapshot()).data.cards.filter(x=>/문의에 답변/.test(x.title)).length;
  await send(d,'T3',30,22);
  s.on('2026-12-23',9);
  mail(s,'T3','수신',new Date(2026,11,23,8),'네, 그걸로 할게요. 주차 되나요?');
  const asked=async()=>(await s.api.snapshot()).data.cards.filter(x=>/문의에 답변/.test(x.title)).length;
  assert.equal(row((await s.studio('open')).model,d).step,'heard');
  assert.equal(await asked(),out,'온 답은 주문의 줄이 맡는다');
  await s.studio('remove',{...key(d),approved:true,confirmed:false,change:false});
  assert.equal(await asked(),out+1);
  // 약속한 연락은 견적의 답과 다른 일이다
  const lines=async()=>(await s.api.snapshot()).data.cards.filter(x=>x.kind==='lead'&&!x.blocked).map(x=>x.title+(/약속한 연락일/.test(x.detail)?' 약속':''));
  const seen=await lines();
  assert.ok(seen.some(x=>/약속$/.test(x)),JSON.stringify(seen));
  await s.studio('accept',{...key(c),manual:true,approved:true});
  assert.ok((await lines()).some(x=>/약속$/.test(x)),'답을 적어도 약속한 연락은 그대로 남는다');
  assert.equal(leads(),1);
});
test('견적 비서와 가져온 예약은 자리만 정한다',()=>{
  const f=fixture();
  f.ctx.dailyMail=[{id:'inbox-1',ref:'M1',followDue:true},{id:'inbox-2',ref:'M2'}];
  const put=(key,stage,over)=>{f.ctx.state['order_'+key]={...f.o,ref:'M'+key,stage,...over};};
  put(1,'quoted');put(2,'quoted',{date:'2026-12-20'});put(3,'reserved',{date:'2026-12-20'});put(4,'paid',{date:today});put(5,'picked');
  f.ctx.dailyBookings=[{...f.o,id:'R1',date:today},{...f.o,id:'R2',date:'2026-12-21'},{...f.o,id:'R3'}];
  assert.deepEqual(ledger.view(f.ctx,f.data,now).external.map(x=>x.id+' '+x.step),
    ['M1 quiet','M2 over','M3 late','M4 today','M5 done','R1 today','R2 done','R3 booked']);
});
test('되돌리기는 적기 전 모습으로 정확히 돌아가고 한 번만 된다',()=>{
  // 비어 있는 칸(receipts [], records {})은 없는 것과 같다. 칸 차례와 상관없이 값만 견준다
  const empty=v=>v===undefined||v&&typeof v==='object'&&!Object.keys(v).length;
  const plain=v=>Array.isArray(v)?v.map(plain):v&&typeof v==='object'?
    Object.fromEntries(Object.keys(v).sort().filter(k=>k!=='undo').map(k=>[k,plain(v[k])]).filter(([,x])=>!empty(x))):v;
  const shape=f=>plain(JSON.parse(JSON.stringify(f.data)));
  const cases=[
    ['보냄',{},[],f=>f.edit('sent',yes)],
    ['다시 연락',{},[f=>f.edit('sent',yes,now-3*day)],f=>f.edit('follow',{...yes,result:'done'})],
    ['처음 받은 돈',{confirmed:true},[],f=>f.edit('payment',{...yes,paid:12000,due:'2026-12-24'})],
    ['같은 날 더 받은 돈',{confirmed:true},[f=>f.edit('payment',{...yes,paid:12000,due:''})],f=>f.edit('payment',{...yes,paid:30000,due:''})],
    ['전날에 이어 받은 돈',{confirmed:true},[f=>f.edit('payment',{...yes,paid:12000,due:'',received:'2026-12-20'})],f=>f.edit('payment',{...yes,paid:30000,due:''})],
    ['금액이 그대로인 잔금 날',{confirmed:true},[f=>f.edit('payment',{...yes,paid:12000,due:''})],f=>f.edit('payment',{...yes,paid:12000,due:'2026-12-23'})],
    ['돌려준 취소',{confirmed:true,leadMinutes:60},[f=>f.edit('payment',{...yes,paid:12000,due:''})],f=>f.edit('cancel',{...yes,refundChecked:true,refund:5000})],
    ['받은 돈 없는 취소',{},[],f=>f.edit('cancel',yes)],
    ['건넴',{confirmed:true},[f=>f.edit('payment',{...yes,paid:30000,due:''})],f=>f.edit('deliver',yes)],
    ['손님 잇기',{},[f=>f.edit('customer',{code:'단골',memo:'',edit:false})],f=>f.edit('link',{code:'단골'})],
    ['이번에 받은 돈',{confirmed:true},[f=>f.edit('deposit',{...yes,amount:12000,due:'',received:'2026-12-20'})],f=>f.edit('deposit',{...yes,amount:5000,due:'2026-12-24'})],
    ['받은 돈 고침',{confirmed:true},[f=>f.edit('deposit',{...yes,amount:12000,due:''})],f=>f.edit('correct',{...yes,paid:2000,due:'',reason:'잘못 적음'})],
    ['덜 받고 건넴',{confirmed:true},[f=>f.edit('deposit',{...yes,amount:12000,due:''})],f=>f.edit('deliver',{...yes,date:'2026-12-21'})],
    ['남은 돈을 받고 지난 날짜에 건넴',{confirmed:true},[f=>f.edit('deposit',{...yes,amount:12000,due:'',received:'2026-12-20'})],f=>f.edit('deliver',{...yes,rest:true,date:'2026-12-21'})],
    ['건넨 날 고침',{confirmed:true},[f=>f.edit('deliver',{...yes,rest:true})],f=>f.edit('correctDate',{...yes,date:'2026-12-21',reason:'날짜를 잘못 적음'})],
  ];
  for(const [name,over,first,act] of cases){
    const f=fixture(over);
    for(const step of first)step(f);
    delete f.data.daily.undo;
    // 저장했다 다시 읽은 자료에서도 같은 지문이 나와야 한다
    const before=shape(f);
    act(f);
    f.data.daily=JSON.parse(JSON.stringify(f.data.daily));
    assert.notDeepEqual(shape(f),before,name);
    const token=f.data.daily.undo.token;
    assert.throws(()=>ledger.modify(f.ctx,f.data,{op:'undo',token:'0'.repeat(16)},now),/되돌릴/,name);
    f.undo();
    assert.deepEqual(shape(f),before,name);
    assert.throws(()=>ledger.modify(f.ctx,f.data,{op:'undo',token},now),/되돌릴/,name+' 두 번째');
  }
});
test('적기와 되돌리기를 아무렇게나 섞어도 입금 줄의 합은 받은 돈에서 돌려준 돈을 뺀 것과 같다',()=>{
  let seed=7;
  const pick=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
  for(let round=0;round<200;round++){
    const f=fixture({confirmed:true});
    for(let i=0;i<12;i++){
      try{
        const k=pick(12),some=()=>pick(31)*1000,when=()=>['2026-12-20','2026-12-21',today][pick(3)];
        if(k<2)f.edit('payment',{...yes,paid:some(),due:'',received:when()});
        else if(k<5)f.edit('deposit',{...yes,amount:some(),due:'',received:when()});
        else if(k<7)f.edit('correct',{...yes,paid:some(),due:'',received:when(),reason:'잘못 적음'});
        else if(k===7)f.edit('cancel',{...yes,refundChecked:true,refund:some()});
        else if(k===8)f.edit('deliver',{...yes,date:when(),rest:pick(2)===0});
        else if(k===9)f.edit('correctDate',{...yes,date:when(),reason:'날짜를 잘못 적음'});
        else f.undo();
      }catch{}
      const r=f.data.daily.records?.[id]||{},sum=(f.data.daily.receipts||[]).reduce((n,e)=>n+e.delta,0);
      assert.equal(sum,(r.paid||0)-(f.o.cancelled?r.refunded||0:0));
    }
  }
});
const canon={industry:'케이크 공방',pricing:'딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;시간당 제작 한도: 1개'};
const input={item:'딸기 케이크 1호',price:42000,count:1,date:'2026-12-27',time:'15:00',terms:'',image:'',leadMinutes:null,rush:false,rate:0,approved:true};
const reply=link=>{const d=link.split('#')[1],o=JSON.parse(Buffer.from(d,'base64url').toString());return '솔리오 조건 확인 '+o.id+' '+o.version+'판\n'+createHash('sha256').update(d).digest('hex').slice(0,32);};
test('답을 받은 확정도 되돌리고, 다른 것을 저장하면 되돌리기를 버린다',async()=>{
  const doc={},ctx={today,nowHHmm:'09:00',tables:{},state:{},canon},clock=new Date(2026,11,22,9).getTime();
  const run=(cmd,value)=>service.handle({current:{ctx},doc,payload:{cmd,value},now:clock,verify:async()=>{},guard(){},save:async()=>{}});
  const shop=()=>doc.studio.shops.unlinked,act=v=>run('daily',{section:'ledger',input:v});
  const {link}=await run('issue',input),o=()=>shop().orders[0],key=()=>({id:o().id,version:o().version});
  const before=structuredClone(o());
  await run('accept',{...key(),reply:reply(link),approved:true});
  assert.equal(o().confirmed,true);
  assert.equal(service.view(ctx,doc,clock).daily.ledger.undo.op,'accept');
  await act({op:'undo',token:shop().daily.undo.token});
  assert.deepEqual(o(),before);
  await run('accept',{...key(),reply:reply(link),approved:true});
  for(const other of [()=>act({op:'customer',code:'단골',memo:'',edit:false}),
    ()=>run('daily',{section:'finance',input:{op:'balance',balance:1000,date:today}}),
    ()=>run('daily',{section:'routine',input:{op:'add',industry:'공방',title:'발주',steps:['주문'],date:today,every:7}}),
    ()=>run('issue',{...input,time:'17:00'})]){
    await act({op:'payment',...key(),paid:shop().daily.records?.[o().id]?.paid===1000?2000:1000,due:'',approved:true});
    const {token}=shop().daily.undo;
    await other();
    assert.equal(shop().daily.undo,undefined);
    await assert.rejects(act({op:'undo',token}),/되돌릴/);
    if(shop().orders[0].id!==before.id)shop().orders.reverse();
  }
  await act({op:'payment',...key(),paid:42000,due:'',approved:true});
  const kept=shop().daily.undo.token;
  await run('open');
  assert.equal(shop().daily.undo.token,kept,'보기만 해서는 버리지 않는다');
});
test('오늘 줄은 종류마다 하나이고 해당이 없으면 서지 않는다. 글에 저절로 바뀌는 말이 없다',()=>{
  const row=(step,over={})=>({id:step+'1',step,item:'머그컵',date:today,time:'14:00',amount:30000,paid:null,source:'직접 접수',...over});
  const none={shortage:null,overdue:0},make=(rows,finance=none,jobs=[],external=[],people=[])=>brief({ledger:{rows,external,today},finance,routine:{jobs},growth:{people}});
  const person=(code,why)=>({code,call:why?{why,short:'지난 주문 2026-12-01',draft:'글'}:null});
  assert.deepEqual(make([row('wait'),row('booked'),row('done'),row('off'),row('over'),row('owing',{paid:10000,delivered:true})],none,[],[],[person('단골')]),[]);
  const cards=make(['late','today','paid','due','change','heard','quiet','unsent'].map(s=>row(s,s==='late'?{date:'2026-12-20',paid:30000}:s==='due'?{paid:10000,delivered:true}:{})),
    {shortage:{date:'2026-12-28',balance:-120000},overdue:2},[{id:'j1',title:'발주',next:today,steps:['가','나'],checked:[0]}],[],[person('단골 01','보통 10일마다 주문하셨고, 지난 주문은 2026-12-01입니다.')]);
  assert.deepEqual(cards.map(c=>c.id),[...['hand','change','reply','money','quiet','send','cash','job'].map(k=>'day-'+k+'-20261222'),'day-people-20261221'],'손님께 연락하는 줄은 번호가 그 주의 월요일이다');
  assert.deepEqual(cards.map(c=>c.open.tab+' '+c.open.id),['orders late1','orders change1','orders heard1','orders paid1','orders quiet1','orders unsent1','money cash','routine j1','data people']);
  const [hand,,,money]=cards;
  assert.equal(hand.title,'건넬 주문 2건 챙기기');
  assert.equal(hand.detail,'오늘 14:00에 주문을 건넵니다. 날짜가 지난 1건은 건넸는지 적어 주세요.\n머그컵  2026-12-20 14:00, 다 받음\n머그컵  14:00, 받은 돈을 아직 적지 않음');
  assert.equal(money.detail,'지금 받을 돈이 20,000원 있습니다.\n머그컵  받은 돈을 아직 적지 않음\n머그컵  건넨 주문, 남은 돈 20,000원');
  assert.match(cards[6].detail,/2026-12-28에 120,000원이 모자랄/);
  // 모자란다는 카드만 그렇다고 표시한다. 지난 수입과 지출을 적으시라는 카드와 갈라야, 통장 파일로 본 줄이 설 때 이것만 거른다
  assert.equal(cards[6].short,true);assert.equal('short' in make([],{shortage:null,overdue:2})[0],false);
  assert.deepEqual([cards[8].title,cards[8].detail],['단골 01 손님께 연락하기','보통 10일마다 주문하셨고, 지난 주문은 2026-12-01입니다.']);
  const many=make([],none,[],[],Array.from({length:8},(_,i)=>person('손님'+i,'까닭')));
  assert.deepEqual([many.length,many[0].title,many[0].detail.split('\n').length,many[0].detail.split('\n').at(-1)],[1,'연락해 볼 손님 8명 챙기기',8,'그 밖에  2명']);
  assert.equal(make([row('today')])[0].title,'머그컵 오늘 건네기');
  assert.equal(make([row('late',{date:'2026-12-21'})])[0].title,'머그컵 건넸는지 적기');
  assert.deepEqual(make([],none,[{id:'j',title:'쉼',next:today,steps:['가'],checked:[],paused:true},{id:'k',title:'내일',next:'2026-12-23',steps:['가'],checked:[]}]),[]);
  const booked={id:'R1',step:'today',item:'예약 케이크',date:today,time:'11:00',amount:1,source:'가져온 예약'};
  assert.match(make([row('today')],none,[],[booked,{...booked,id:'M1',source:'견적 비서'}])[0].detail,/첫 주문을.+\n예약 케이크 {2}11:00, 받은 돈은 원래 장부에서 확인\n머그컵/);
  assert.equal(make(Array.from({length:9},(_,i)=>row('unsent',{id:'u'+i})))[0].detail.split('\n').length,8);
  for(const c of cards){assert.ok(c.title.length<=60&&/(하기|기)$/.test(c.title),c.title);assert.doesNotMatch(c.title+c.detail,/[·—]|일째|시간 전/);}
});
test('내 가게의 돈 요약은 오늘의 돈 줄, 돈 탭의 예상 잔액과 같은 값이다',()=>{
  const f=fixture({confirmed:true}),make=(n,over={})=>({...f.o,id:'b'+n+'34567890abcde',...over}),won=n=>n.toLocaleString('ko-KR')+'원';
  // 차례로 받은 돈을 안 적은 것, 오늘 받을 것, 나중에 받을 것, 다 받은 것, 조건을 바꾸는 중인데 오늘 받을 것, 아직 견적인 것
  const [due,later,paid,amend]=[1,2,3,4].map(n=>make(n)),quote=make(5,{confirmed:false});
  f.data.orders.push(due,later,paid,amend,quote);
  const pay=(o,sum,on='')=>ledger.modify(f.ctx,f.data,{op:'payment',id:o.id,version:1,...yes,paid:sum,due:on},now);
  const views=()=>({ledger:ledger.view(f.ctx,f.data,now),finance:finance.view(f.ctx,f.data)}),card=v=>brief({...v,routine:{jobs:[]},growth:{people:[]}}).find(c=>c.id.startsWith('day-money-'));
  assert.deepEqual(purse({ledger:ledger.view(f.ctx,{orders:[],daily:{}},now),finance:finance.view(f.ctx,{orders:[],daily:{}})}),{owed:{count:0,sum:0,blank:0,id:''},cash:null,orders:0});
  // 주문도 일정도 없이 통장 잔액만 적은 가게는 적은 날의 잔액이 그대로 선다
  const alone={orders:[],daily:{}};
  finance.modify(f.ctx,alone,{op:'balance',date:today,balance:50000});
  assert.deepEqual(purse({ledger:ledger.view(f.ctx,alone,now),finance:finance.view(f.ctx,alone)}).cash,{date:today,balance:50000,ahead:false,short:null,overdue:0});
  pay(due,10000,today);pay(later,0,'2026-12-23');pay(paid,30000);pay(amend,5000,today);
  // 돈을 적은 뒤에 손님이 조건을 바꿔 달라고 했다
  amend.pending={...amend,version:2,change:true};
  let v=views(),p=purse(v);
  assert.deepEqual(v.ledger.rows.map(o=>o.money||o.step),['paid','due','booked','booked','due','unsent']);
  assert.deepEqual(p,{owed:{count:2,sum:45000,blank:1,id:f.o.id},cash:null,orders:5});
  // 오늘 줄이 말하는 건수와 금액, 여는 주문이 같다
  assert.deepEqual([card(v).ids.length,card(v).open.id],[p.owed.count+p.owed.blank,p.owed.id]);
  // 장부에 적은 차례와 상관없이 이른 주문부터 서고, 같은 때면 받은 돈을 적지 않은 것, 받을 날이 된 것, 조건을 바꾸는 것의 차례다
  const inLine=[f.o.id,due.id,amend.id];
  assert.deepEqual(card(v).ids,inLine);
  f.data.orders.reverse();
  assert.deepEqual([card(views()).ids,purse(views()).owed.id],[inLine,f.o.id]);
  const at=amend.time;amend.time='00:30';
  assert.deepEqual([card(views()).ids,purse(views()).owed.id],[[amend.id,f.o.id,due.id],amend.id]);
  amend.time=at;f.data.orders.reverse();
  // 다 받은 주문은 조건을 바꾸는 중이어도 돈 줄에 서지 않는다
  paid.pending={...paid,version:2,change:true};
  assert.deepEqual([views().ledger.rows.find(o=>o.id===paid.id).step,card(views()).ids],['amend',inLine]);
  delete paid.pending;
  assert.match(card(v).detail,new RegExp('지금 받을 돈이 '+won(p.owed.sum)));
  // 통장 잔액을 적으면 돈 탭의 마지막 날과 그날의 잔액이 그대로 온다
  finance.modify(f.ctx,f.data,{op:'balance',date:today,balance:50000});
  v=views();p=purse(v);
  const last=v.finance.flow.at(-1);
  assert.deepEqual(p.cash,{date:last.date,balance:last.balance,ahead:true,short:null,overdue:0});
  assert.equal(last.date,'2026-12-23');
  finance.modify(f.ctx,f.data,{op:'event',date:'2026-12-23',kind:'지출',amount:900000,title:'임대료'});
  v=views();p=purse(v);
  assert.deepEqual(p.cash.short,v.finance.shortage);
  assert.ok(p.cash.short.balance<0);
  // 남은 일정이 지난날뿐이면 앞날을 본 것처럼 말하지 않는다
  f.ctx.today='2026-12-24';
  assert.deepEqual([purse(views()).cash.ahead,purse(views()).cash.overdue],[false,1]);
});
test('오늘 건네거나 건네는 날이 지난 주문의 잔금도 내 가게에서는 지금 받을 돈이다',()=>{
  const f=fixture({confirmed:true}),pay=(sum,on='')=>ledger.modify(f.ctx,f.data,{op:'payment',id:f.o.id,version:1,...yes,paid:sum,due:on},now);
  const seen=()=>{const v={ledger:ledger.view(f.ctx,f.data,now),finance:finance.view(f.ctx,f.data)};return [v.ledger.rows[0].step,purse(v).owed,brief({...v,routine:{jobs:[]},growth:{people:[]}}).map(c=>c.id.split('-')[1])];};
  const none={count:0,sum:0,blank:0,id:''},one={count:1,sum:20000,blank:0,id:f.o.id};
  // 오늘 목록에서는 건네기 줄 하나가 맡고 돈 줄은 서지 않는다
  for(const [date,step] of [[today,'today'],['2026-12-20','late']]){
    f.data.daily={};f.o.date=date;
    assert.deepEqual(seen(),[step,{...none,blank:1,id:f.o.id},['hand']],'받은 돈을 아직 적지 않았다');
    pay(10000,today);assert.deepEqual(seen(),[step,one,['hand']],'오늘 받기로 했다');
    pay(10000);assert.deepEqual(seen(),[step,one,['hand']],'받을 날을 정하지 않았다');
    pay(10000,'2026-12-24');assert.deepEqual(seen(),[step,none,['hand']],'모레 받기로 했다');
    pay(30000,today);assert.deepEqual(seen(),[step,none,['hand']],'다 받았다');
  }
  // 여는 주문은 돈 줄의 것과 섞어 가장 이른 것이다
  f.data.daily={};f.o.date='2026-12-24';
  const early={...f.o,id:'b134567890abcdef',date:today};f.data.orders.push(early);
  assert.deepEqual(seen()[1],{count:0,sum:0,blank:2,id:early.id});
});
test('폴더를 연결하지 않아도 오늘 줄이 서고, 저장한 답에 새 카드와 주문이 같은 판으로 함께 온다',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-step-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let clock=new Date(2026,11,22,9);
  const api=createOps({userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:'owner'},sessionGeneration:1}),now:()=>clock,
    readApp:async()=>({plan:{ok:true,canon:{essence:canon}},estimate:{ok:true,data:{boxes:[],threads:[]}}})});
  let revision=(await api.snapshot()).data.revision;
  const run=async(cmd,value,old=revision)=>{const r=await api.run({action:'studio',revision:old,payload:JSON.stringify({cmd,value,shop:await shopOf(api)})});if(r.ok)revision=r.revision;return r;};
  const days=r=>r.data.cards.filter(c=>c.open).map(c=>c.id.slice(4,-9)+' '+c.open.id);
  const issued=await run('issue',input),o=issued.model.orders[0],key={id:o.id,version:1};
  assert.equal(issued.data.revision,issued.revision);
  assert.deepEqual(days(issued),['send '+o.id]);
  assert.deepEqual(days(await api.snapshot()),['send '+o.id]);
  const old=revision,act=v=>run('daily',{section:'ledger',input:{...key,...v}});
  const sent=await act({op:'sent',approved:true});
  assert.deepEqual(days(sent),[]);
  const late=await run('daily',{section:'ledger',input:{...key,op:'cancel',approved:true}},old);
  assert.equal(late.code,'STALE');
  assert.equal((await run('open')).model.daily.ledger.rows[0].step,'wait','판이 맞지 않으면 아무것도 저장하지 않는다');
  const back=await run('daily',{section:'ledger',input:{op:'undo',token:sent.model.daily.ledger.undo.token}});
  assert.deepEqual(days(back),['send '+o.id]);
  await run('accept',{...key,reply:reply(issued.response.link),approved:true});
  assert.deepEqual(days(await act({op:'payment',paid:0,due:'2026-12-26',approved:true})),[]);
  clock=new Date(2026,11,26,9);
  const owing=await api.snapshot();
  assert.deepEqual(days(owing),['money '+o.id]);
  assert.deepEqual(owing.data.money,{owed:{count:1,sum:o.amount,blank:0,id:o.id},cash:null,orders:1},'켤 때 읽는 판에도 같은 요약이 실린다');
  clock=new Date(2026,11,27,9);
  assert.deepEqual(days(await api.snapshot()),['hand '+o.id]);
});
test('본체가 알려 주는 할 수 있는 일은 눌러 보면 되고, 알려 주지 않은 일은 거절한다',()=>{
  const orders=require('../src/solio-studio-orders.cjs'),mobile=require('../src/solio-daily-mobile.cjs'),flow=require('../src/solio-studio-flow.cjs'),advisor=require('../src/solio-daily-advisor.cjs');
  const amend=(f,over={})=>{f.o.confirmed=true;f.o.pending={...f.o,version:2,price:20000,amount:40000,rush:false,confirmed:undefined,...over};};
  const answer=o=>{const d=makeLink(o).split('#')[1];return '솔리오 조건 확인 '+o.id+' '+o.version+'판\n'+createHash('sha256').update(d).digest('hex').slice(0,32);};
  const states={
    '방금 만듦':f=>f,'보냄':f=>f.edit('sent',yes,now),'이틀째 답 없음':f=>f.edit('sent',yes,now-3*day),
    '기한 지남':f=>{f.o.expires=now-1;},'바꿔 달라고 함':f=>{f.o.change=true;},
    '메일로 답이 옴':f=>{f.o.issuedAt=now-3*day;f.ctx.sentLinks=new Map([[makeLink(f.o),{time:now-3*day+1000,answered:true,jobs:[],all:[]}]]);},
    '확정':f=>{f.o.confirmed=true;},'일부 받음':f=>{f.o.confirmed=true;f.edit('deposit',{...yes,amount:10000,due:''});},
    '다 받음':f=>{f.o.confirmed=true;f.edit('deposit',{...yes,amount:30000,due:''});},
    '못 받았다고 적음':f=>{f.o.confirmed=true;f.edit('payment',{...yes,paid:0,due:'2026-12-24'});},
    '받았다가 0원으로 고침':f=>{f.o.confirmed=true;f.edit('deposit',{...yes,amount:10000,due:''});f.edit('correct',{...yes,paid:0,due:'',reason:'다른 주문의 돈'});},
    '건넴':f=>{f.o.confirmed=true;f.edit('deliver',{...yes,rest:true});},
    '덜 받고 건넴':f=>{f.o.confirmed=true;f.edit('deposit',{...yes,amount:10000,due:''});f.edit('deliver',{...yes,date:today});},
    '받은 돈을 안 적고 건넴':f=>{f.o.confirmed=true;f.edit('deliver',{...yes,date:today});},
    '바꾸는 중':f=>amend(f),'덜 받고 바꾸는 중':f=>{amend(f);f.edit('deposit',{...yes,amount:10000,due:''});},'바꾼 조건을 또 바꿔 달라고 함':f=>amend(f,{change:true}),'바꾼 조건의 기한이 지남':f=>amend(f,{expires:now-1}),
    '취소':f=>f.edit('cancel',yes),'돈 받고 취소':f=>{f.o.confirmed=true;f.edit('deposit',{...yes,amount:10000,due:''});f.edit('cancel',{...yes,refundChecked:true,refund:0});},
  };
  const key=f=>({id,version}),quote=f=>({...key(f),item:'머그컵',count:2,date:'2026-12-25',time:'14:00',terms:'',image:'',price:15000,rush:false,rate:0,leadMinutes:60,approved:true,replace:true,checkedDifference:''});
  const acts={
    // 견적 글은 회신을 기다리는 견적에만 만든다(solio-studio-service.cjs의 link와 같은 조건)
    copy:f=>{const q=f.o.pending||f.o;assert.ok(!f.o.cancelled&&!q.confirmed&&!q.change&&q.expires>now);},
    sent:f=>f.edit('sent',yes),follow:f=>f.edit('follow',{...yes,result:'done'}),
    answer:f=>{const q=f.o.pending||f.o,v={id,version:q.version,reply:answer(q),approved:true};if(flow.amendment(orders,f.ctx,f.data,'accept',v,now))return;ledger.before(f.data,'accept',v);orders.modify(f.ctx,f.data,'accept',v,now);},
    mobile:f=>mobile.modify(f.ctx,f.data,{...key(f),op:'export',approved:true},now),
    // 확정한 주문은 변경안으로 만든다. 답을 기다리던 변경안이 있으면 그 판을 함께 보내 갈아 끼운다
    edit:f=>{const v={...quote(f),...(f.o.confirmed?{amend:true,over:f.o.pending?.version}:{})};if(flow.amendment(orders,f.ctx,f.data,'issue',v,now))return;ledger.before(f.data,'issue',v);orders.modify(f.ctx,f.data,'issue',v,now);},
    drop:f=>flow.amendment(orders,f.ctx,f.data,'remove',{id,version:f.o.pending?.version,discard:true,approved:true},now),
    plan:f=>f.edit('plan',{...yes,verifiedEmpty:true,plan:[{rate:50,date:'2026-12-23'},{rate:50,date:'2026-12-24'}]}),
    revision:f=>growth.modify(f.ctx,f.data,{...key(f),op:'revision',free:2,price:10000},now),
    delay:f=>advisor.delay(f.ctx,f.data,{...key(f),minutes:60}),
    deposit:f=>f.edit('deposit',{...yes,amount:1000,due:''}),payment:f=>f.edit('payment',{...yes,paid:5000,due:''}),
    correct:f=>f.edit('correct',{...yes,paid:3000,due:'',reason:'잘못 적음'}),deliver:f=>f.edit('deliver',{...yes,date:'2026-12-21'}),
    correctDate:f=>f.edit('correctDate',{...yes,date:'2026-12-20',reason:'날짜를 잘못 적음'}),
    cost:f=>growth.modify(f.ctx,f.data,{...key(f),op:'cost',material:1000,minutes:30,revision:0,hour:12000,extra:0}),
    step:f=>growth.modify(f.ctx,f.data,{...key(f),op:'step',step:'제작',checked:true}),
    tag:f=>growth.modify(f.ctx,f.data,{...key(f),op:'tag',channel:'지인 소개'}),
    cancel:f=>f.edit('cancel',{...yes,refundChecked:true,refund:0}),link:f=>f.edit('link',{code:''}),
    remove:f=>{ledger.before(f.data,'remove',key(f));orders.modify(f.ctx,f.data,'remove',{...key(f),approved:true,confirmed:!!f.o.confirmed,change:!!f.o.change},now);},
  };
  const seen=new Set();
  for(const [name,make] of Object.entries(states)){
    for(const [act,run] of Object.entries(acts)){
      const f=fixture({rush:false});f.data.rules=[];make(f);
      const can=f.row().can;
      if(can.includes(act)){seen.add(act);assert.doesNotThrow(()=>run(f),name+'에서 '+act);}
      else assert.throws(()=>run(f),undefined,name+'에서 '+act+'은 거절해야 한다');
    }
  }
  assert.deepEqual([...seen].sort(),Object.keys(acts).sort(),'모든 일을 한 번은 눌러 보았다');
});
test('손님이 말로 하겠다고 한 답도 기한과 자리, 입금 조건을 똑같이 보고 확정한다',()=>{
  const orders=require('../src/solio-studio-orders.cjs');
  const agree=(f,v={},action='accept',at=now)=>{ledger.before(f.data,action,{id,version});return orders.modify(f.ctx,f.data,action,{id,version,manual:true,approved:true,...v},at);};
  const f=fixture();
  assert.throws(()=>agree(f,{approved:false}),/대조/);
  assert.throws(()=>agree(f,{},'check'),/회신/,'맞춰 보기만 하는 요청은 말로 받은 답을 쓰지 않는다');
  assert.throws(()=>agree(f,{},'accept',now+6*day),/기한/);
  assert.equal(agree(f).reply.status,'confirmed');
  assert.equal(f.step(),'paid');
  assert.throws(()=>agree(f),/이미 처리/);
  for(const [terms,pick] of [['예약금 10,000원 입금 뒤 제작',{paymentChecked:true}],['픽업 시간은 예약금 입금 후 확정',{paymentChecked:true}],['예약금 없이 픽업 시 전액 결제',{payLater:true}]]){
    const f=fixture({terms});
    assert.equal(f.row().payAsk,true);
    assert.throws(()=>agree(f),/돈/,terms+': 어느 쪽인지 고르지 않으면 확정하지 않는다');
    agree(f,pick);
    assert.equal(f.o.confirmed,true);
  }
  const full=fixture();
  full.ctx.canon={pricing:'시간당 제작 한도: 2개'};
  full.data.orders.push({...full.o,id:'b1234567890abcde',confirmed:true});
  assert.throws(()=>agree(full),/./,'자리가 찼으면 말로 받은 답도 확정하지 않는다');
  assert.ok(!full.o.confirmed);
});
test('이번에 받은 돈은 본체가 더하고, 건네면서 남은 돈을 받은 것은 한 번에 적고 한 번에 되돌린다',()=>{
  const f=fixture({confirmed:true}),paid=()=>f.row().paid,sum=()=>(f.data.daily.receipts||[]).reduce((n,e)=>n+e.delta,0);
  f.edit('deposit',{...yes,amount:10000,due:'2026-12-24'});
  f.edit('deposit',{...yes,amount:5000,due:''});
  assert.equal(paid(),15000,'앞서 적은 돈이 깎이지 않는다');
  for(const amount of [0,-1000,1.5,15001,'5000'])assert.throws(()=>f.edit('deposit',{...yes,amount,due:''}));
  assert.throws(()=>f.edit('deliver',yes),/납품한 날짜/,'남은 돈이 있으면 언제 건넸는지까지 적어야 한다');
  f.edit('deliver',{...yes,rest:true});
  assert.deepEqual([paid(),f.row().step,sum()],[30000,'done',30000]);
  f.undo();
  assert.deepEqual([paid(),f.row().step,sum()],[15000,'booked',15000]);
  const first=fixture({confirmed:true});
  first.edit('deliver',{...yes,rest:true});
  assert.deepEqual([first.row().paid,first.data.daily.receipts],[30000,[{id,date:today,delta:30000}]],'받은 돈을 한 번도 안 적은 주문도 한 번에 끝난다');
  assert.deepEqual(first.row().history.map(h=>[h.op,h.before,h.after,h.date]),[['deposit',null,30000,today],['deliver',null,today,today]],'받은 것과 건넨 것이 이력에 따로 남는다');
});
test('약속한 날에 건넨 것을 며칠 뒤에 적어도 그날의 돈과 그날의 납품이 되고, 기준 잔고는 달라지지 않는다',()=>{
  const f=fixture({confirmed:true,date:'2026-12-20'});
  f.data.daily.finance={base:{balance:500000,date:today},events:[],tests:[]};
  f.edit('deliver',{...yes,rest:true,date:'2026-12-20'});
  assert.deepEqual([f.row().done,f.row().step,f.data.daily.receipts],['2026-12-20','done',[{id,date:'2026-12-20',delta:30000}]]);
  const view=finance.view(f.ctx,f.data);
  assert.deepEqual([view.base.balance,view.flow.at(-1)?.balance??500000,view.oldCount],[500000,500000,1],'기준일 전에 받은 돈은 기준 잔고에 이미 들어 있다');
  const late=fixture({confirmed:true,date:'2026-12-20'});
  late.edit('deposit',{...yes,amount:10000,due:'',received:'2026-12-21'});
  late.edit('deliver',{...yes,rest:true,date:'2026-12-20'});
  assert.deepEqual(late.data.daily.receipts,[{id,date:'2026-12-21',delta:10000},{id,date:'2026-12-20',delta:20000}],'건네며 받은 돈은 건넨 날에 적고, 다른 날에 적은 입금은 그대로 둔다');
  assert.deepEqual([late.row().done,late.row().paid,late.row().step],['2026-12-20',30000,'done']);
  late.data.daily.finance={base:{balance:500000,date:'2026-12-21'},events:[],tests:[]};
  assert.equal(finance.view(late.ctx,late.data).oldCount,1,'기준일 전에 받은 돈을 기준 잔고에 또 더하지 않는다');
  late.undo();
  assert.deepEqual([late.row().paid,late.row().step,late.data.daily.receipts],[10000,'late',[{id,date:'2026-12-21',delta:10000}]]);
});
test('조건을 바꿔 다시 보내도 누구의 주문인지, 어디서 알고 왔는지는 그대로다',()=>{
  const orders=require('../src/solio-studio-orders.cjs'),f=fixture({rush:false});f.data.rules=[];
  f.edit('customer',{code:'단골',memo:'',edit:false});f.edit('link',{code:'단골'});
  growth.modify(f.ctx,f.data,{op:'tag',id,version,channel:'지인 소개'});
  const next={id,version,item:'머그컵',count:3,date:'2026-12-25',time:'14:00',terms:'',image:'',price:15000,rush:false,rate:0,leadMinutes:60,approved:true,checkedDifference:''};
  ledger.before(f.data,'issue',next);orders.modify(f.ctx,f.data,'issue',next,now);ledger.after(f.data,'issue',next,now);
  const r=f.row();
  assert.deepEqual([r.version,r.count,r.code,r.channel,r.step],[2,3,'단골','지인 소개','unsent']);
});
test('손님께 연락할 때는 한 번 알리고, 연락했다고 적으면 한 달 동안 다시 알리지 않는다',()=>{
  const f=fixture({confirmed:true,date:'2026-11-10'}),call=()=>growth.view(f.ctx,f.data,{ledger:ledger.view(f.ctx,f.data,now),finance:finance.view(f.ctx,f.data)}).people[0].call;
  f.edit('customer',{code:'단골',memo:'',edit:false});
  const days=['2026-11-20','2026-11-30','2026-12-10'];
  f.data.orders=days.map((date,i)=>({...f.o,id:'b'.repeat(15)+i,date}));
  f.data.daily.records=Object.fromEntries(f.data.orders.map((o,i)=>[o.id,{version,code:'단골',delivered:true,done:days[i],paid:30000}]));
  assert.match(call().why,/보통 10일마다.+지난 주문은 2026-12-10/);
  assert.match(call().draft,/머그컵/);
  f.ctx.today='2026-12-19';assert.equal(call(),null,'아직 때가 아니다');
  f.ctx.today=today;
  assert.throws(()=>growth.modify(f.ctx,f.data,{op:'asked',code:'단골'}),undefined,'누르지 않은 연락을 적지 않는다');
  growth.modify(f.ctx,f.data,{op:'asked',code:'단골',approved:true});
  assert.equal(call(),null);
  f.edit('customer',{code:'단골',memo:'초는 두 개',edit:true});
  assert.equal(call(),null,'메모를 고쳐도 연락한 날은 남는다');
  f.ctx.today='2027-01-21';assert.match(call().why,/줄었습니다/,'한 달이 지나도 오지 않으면 한 번 더 알린다');
  f.ctx.today='2027-02-25';assert.equal(call(),null,'한참 지난 손님은 줄로 올리지 않는다');
  growth.modify(f.ctx,f.data,{op:'retention',code:'단골',issues:0,renewal:'2027-02-20'});
  assert.match(call().why,/재계약하기로 한 날이 2027-02-20/);
});
test('옛 판에서 폴더 안팎에 따로 적어 둔 주문은 연결하고 끊는 대로 둘 다 다시 볼 수 있다',()=>{
  const f=fixture(),inside=f.o,outside={...f.o,id:'b1234567890abcde'},keep=o=>({orders:[o],rules:[],daily:{}});
  const doc={folder:null,studio:{version:2,lessons:[],shops:{A:keep(inside),unlinked:keep(outside)}}},ids=()=>service.view(f.ctx,doc,now).orders.map(o=>o.id);
  assert.deepEqual(ids(),[outside.id]);
  for(let n=0;n<2;n++){
    service.adopt(doc,{stamp:'A'});assert.deepEqual(ids(),[inside.id]);
    service.leave(doc);doc.folder=null;assert.deepEqual(ids(),[outside.id],'폴더 없이 적은 주문을 잃지 않는다');
  }
});
test('폴더를 보던 중에 빈 폴더를 이으면 폴더 없이 적은 주문을 묻지 않고 옮기지 않는다',()=>{
  const f=fixture(),outside={...f.o,id:'b1234567890abcde'},keep=o=>({orders:[o],rules:[],daily:{}});
  const doc={folder:{stamp:'A'},studio:{version:2,lessons:[],shops:{A:keep(f.o),unlinked:keep(outside)}}},view=()=>service.view(f.ctx,doc,now);
  assert.equal(service.adopt(doc,{stamp:'B'}),1,'보던 폴더의 주문 한 건이 다른 자리에 있다고 알린다');
  assert.deepEqual([view().orders,view().elsewhere.map(s=>s.count)],[[],[1,1]],'둘 다 제자리에 있고, 옮길지는 사람이 고른다');
});
test('폴더를 처음 연결해도, 끊어도 적던 주문이 그대로 보이고 다른 폴더의 주문과 섞이지 않는다',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-shop-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let folder='A';
  for(const f of ['A','B']){fs.mkdirSync(path.join(home,f));fs.writeFileSync(path.join(home,f,'가격표.csv'),'품목,단가\n쿠키,3500\n');}
  const api=createOps({userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:'owner'},sessionGeneration:1}),now:()=>new Date(2026,11,22,9),
    pick:async()=>({path:path.join(home,folder),online:false}),readApp:async()=>({plan:{ok:true,canon:{essence:canon}},estimate:{ok:true,data:{boxes:[],threads:[]}}})});
  let revision=(await api.snapshot()).data.revision;
  const send=async(cmd,value,shop)=>{const r=await api.run({action:'studio',revision,payload:JSON.stringify({cmd,value,shop:shop||await shopOf(api)})});if(r.ok)revision=r.revision;return r;};
  let said='';
  const move=async(action,to)=>{folder=to;const r=await api.run({action,revision});assert.ok(r.ok,r.message);said=r.data.message;revision=r.data.revision;return (await send('open')).model;};
  const pick=o=>({id:o.id,version:o.version}),act=async(v,to)=>{await move('connect',to);await send('accept',{id:v.id,version:v.version,manual:true,approved:true});assert.ok((await send('daily',{section:'ledger',input:v})).ok);await move('connect','B');};
  const first=(await send('issue',input)).model,mine=first.orders[0].id,ids=m=>m.orders.map(o=>o.id);
  let m=await move('connect','A');
  assert.deepEqual(ids(m),[mine],'폴더 없이 적은 주문이 처음 연결한 폴더로 따라온다');
  assert.notEqual(m.shop,first.shop);
  const wrong=await send('daily',{section:'ledger',input:{op:'sent',id:mine,version:1,approved:true}},first.shop);
  assert.equal(wrong.ok,false,'누를 때의 폴더와 다르면 적지 않는다');
  assert.match(wrong.message,/폴더가 바뀌었습니다/);
  assert.deepEqual(ids(await move('disconnect')),[mine],'연결을 끊어도 주문은 남는다');
  await send('issue',{...input,time:'17:00'});
  m=await move('connect','A');
  assert.equal(m.orders.length,2,'끊은 동안 적은 주문도 다시 연결한 폴더에 있다');
  const b=await move('connect','B');
  assert.deepEqual([ids(b),b.elsewhere.map(s=>[s.count,s.bring])],[[],[[2,true]]],'다른 폴더는 다른 가게다. 적어 둔 주문이 있다는 것만 알린다');
  assert.match(said,/^업무 폴더를 연결했습니다\. 앞에서 보던 주문 2건은 .*따로/,'보던 주문이 왜 안 보이는지 연결한 자리에서 말한다');
  await act({op:'payment',...pick(first.orders[0]),paid:1000,due:'',approved:true},'A');
  assert.equal((await send('bring',{key:b.elsewhere[0].key},b.shop)).ok,false,'묻지 않고 옮기지 않는다');
  const moved=(await send('bring',{key:b.elsewhere[0].key,approved:true},b.shop)).model;
  assert.deepEqual([moved.orders.length,moved.elsewhere,moved.daily.ledger.undo],[2,[],null],'앞 폴더에서 적은 일은 옮긴 뒤에 되돌리지 않는다');
  assert.equal(moved.daily.ledger.rows.find(r=>r.id===mine).paid,1000);
  assert.equal((await send('bring',{key:b.elsewhere[0].key,approved:true},b.shop)).ok,false);
  const back=await move('connect','A');
  assert.deepEqual([back.orders.length,back.elsewhere.map(s=>s.count)],[0,[2]],'잘못 옮겼으면 앞 폴더에서 다시 가져올 수 있다');
  await send('issue',input);
  const own=(await send('open')).model;
  assert.deepEqual(own.elsewhere.map(s=>[s.count,s.bring]),[[2,false]],'이 가게에 주문이 있으면 섞지 않지만, 다른 폴더에 있다는 것은 보인다');
  assert.equal((await send('bring',{key:own.elsewhere[0].key,approved:true})).ok,false);
  assert.equal((await send('open')).model.orders.length,1);
  // 적었던 주문을 지워 다시 비었으면 옮겨 올 수 있다
  const extra=(await send('open')).model.orders[0];
  await send('remove',{...pick(extra),approved:true,confirmed:false,change:false});
  const empty=(await send('open')).model;
  assert.deepEqual(empty.elsewhere.map(s=>s.bring),[true]);
  assert.equal((await send('bring',{key:empty.elsewhere[0].key,approved:true},empty.shop)).model.orders.length,2);
});
test('되돌리기는 적은 그날에만 되고, 폴더를 잇거나 끊으면 버린다',()=>{
  const f=fixture({confirmed:true});
  f.edit('deposit',{...yes,amount:10000,due:''});
  const seen=at=>ledger.view(f.ctx,f.data,at).undo;
  assert.equal(seen(now).op,'deposit');
  f.ctx.today='2026-12-23';
  assert.equal(seen(now+day),null,'다음 날 단축키 한 번에 어제 받은 돈이 풀리지 않는다');
  assert.throws(()=>ledger.modify(f.ctx,f.data,{op:'undo',token:f.data.daily.undo.token},now+day),/되돌릴/);
  const undo=()=>({token:'t',id,version,op:'sent',at:now}),keep=o=>({orders:[o],rules:[],daily:{undo:undo()}});
  const doc={folder:null,studio:{version:2,lessons:[],shops:{A:keep(f.o),unlinked:keep({...f.o,id:'b1234567890abcde'})}}};
  service.adopt(doc,{stamp:'A'});
  assert.deepEqual(Object.values(doc.studio.shops).map(x=>x.daily.undo),[undefined,undefined]);
  doc.studio.shops.A.daily.undo=undo();
  service.leave(doc);
  assert.equal(doc.studio.shops.A.daily.undo,undefined);
});
