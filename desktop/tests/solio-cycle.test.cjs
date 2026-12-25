'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const service=require('../src/solio-studio-service.cjs');
const flow=require('../src/solio-studio-flow.cjs');
const advisor=require('../src/solio-daily-advisor.cjs');
const ledger=require('../src/solio-daily-ledger.cjs');
const quote={item:'사진',price:10000,count:100,date:'2026-12-26',time:'15:00',terms:'',image:'',rush:false,rate:0,approved:true};
function shop(){
  const doc={},ctx={today:'2026-12-23',nowHHmm:'09:00',tables:{원가:[{메뉴:'사진',재료:'종이',단위:'장',사용수량:'1',매입수량:'10',매입금액:'200'}],재고:[{재료:'종이',단위:'장',현재고:'0'}]},state:{},canon:{pricing:'영업시간: 09:00~20:00;최소 준비시간: 1시간;하루 제작 한도: 500개;사진 10,000원'}};
  const now=()=>+new Date(ctx.today+'T09:00');
  const run=(cmd,value={},extra={})=>service.handle({current:{ctx},doc,now:now(),payload:{cmd,value},guard(){},verify:async()=>{},save:async()=>{},...extra});
  const state=()=>flow.unpack(doc.studio.shops.unlinked,doc.studio.version);
  const act=(op,input={},extra={})=>run('daily',{section:'ledger',input:{op,approved:true,...input}},extra);
  const book=async(v={})=>{
    const encoded=(await run('issue',{...quote,...v})).link.split('#')[1],{id,version}=JSON.parse(Buffer.from(encoded,'base64url'));
    await run('accept',{id,version,approved:true,reply:'솔리오 조건 확인 '+id+' '+version+'판\n'+createHash('sha256').update(encoded).digest('hex').slice(0,32)});
    return {id,version};
  };
  const rows=()=>ledger.view(ctx,state(),now()).rows;
  return {doc,ctx,run,state,act,book,rows,buy:()=>advisor.purchase(ctx,state()),view:()=>service.view(ctx,doc,now())};
}
const split={date:'2026-12-23',qty:[60],nextDate:'2026-12-27',nextTime:'13:00'};
test('재료는 필요할 때 맞춰 오는 수량만 쓴다',async()=>{
  const {book,act,buy}=shop();await book();
  await act('buy',{ref:'LATE',item:'종이',qty:'100',unit:'장',eta:'2026-12-30'});
  assert.equal(buy().items[0].short,'100장');
  await act('buy',{ref:'EARLY',item:'종이',qty:'40',unit:'장',eta:'2026-12-25'});
  assert.equal(buy().items[0].short,'60장');
});
test('다음달에 새로 받은 주문의 빈 금액이 지난달 정산을 막지 않는다',async()=>{
  const {book,ctx,act}=shop(),code='가',first=await book();
  await act('customer',{code,edit:false,memo:''});
  await act('link',{...first,code});await act('deposit',{...first,amount:1000000,due:''});await act('deliver',{...first,date:ctx.today});
  const report=month=>act('monthEnd',{code,month}),original=await report('2026-12');
  ctx.today='2027-01-03';
  const second=await book({date:'2027-01-07'});
  await act('link',{...second,code});
  assert.deepEqual(await report('2026-12'),original);
  assert.equal((await report('2027-01')).complete,false);
  await act('deposit',{...second,amount:100000,due:'',received:'2026-12-31'});
  assert.equal((await report('2026-12')).closing,'-100000');
});
test('추가 납품 없이 잔여 일정만 바꾸고 잘못 적은 수량은 입금 보존 후 정정한다',async()=>{
  const {book,act,rows}=shop(),k=await book();
  await act('part',{...k,...split});await act('deposit',{...k,amount:300000,due:''});
  const change={...k,reason:'손님 요청',nextDate:'2026-12-28',nextTime:'13:30'};
  await assert.rejects(act('visit',{...change,nextTime:'23:50'}));
  await act('visit',change);assert.equal(rows()[0].date,change.nextDate);
  const fix={...k,date:split.date,index:0,qty:[6],reason:'오타'};
  await assert.rejects(act('fixPart',{...fix,qty:[101]}));
  await act('fixPart',fix);
  const r=rows()[0];assert.deepEqual([r.goods[0].left,r.parts.length,r.paid,r.date],[94,1,300000,change.nextDate]);
  assert.equal(r.partEdits.at(-1).before.qty[0],60);
});
test('새 문의에서 총수량과 포장 단위를 분리한다',async()=>{
  const {run}=shop(),read=async text=>(await run('parse',{text})).fields.count;
  assert.equal(await read('사진 총 12장, 2장씩 포장 부탁해요'),12);
  for(const x of ['사진 2장씩 포장','사진 총 12장 또는 총 20장, 2장씩 포장','사진 총 12장, 2장씩 포장 취소','사진 총 12장, 5장씩 포장'])assert.ok(!await read(x),x);
});

async function client(s,count=10,code='나무'){
  const k=await s.book({count});
  if(!s.state().daily.customers?.some(x=>x.code===code))await s.act('customer',{code,edit:false,memo:''});
  await s.act('link',{...k,code});
  return {...k,code};
}
const answer=p=>{
  const encoded=p.link.split('#')[1],q=JSON.parse(Buffer.from(encoded,'base64url'));
  return '솔리오 조건 확인 '+q.id+' '+q.version+'판\n'+createHash('sha256').update(encoded).digest('hex').slice(0,32);
};
test('먼저 건넬 재료를 확보하고 같은 재고를 두 주문에 중복 배정하지 않는다',async()=>{
  const s=shop();s.ctx.tables.재고[0].현재고='110';
  const late=await s.book({date:'2026-12-30'}),early=await s.book();
  const p=s.buy();
  assert.deepEqual(p.allocations.map(x=>[x.id,x.held]),[[early.id,'100장'],[late.id,'10장']]);
  assert.equal(p.risks.length,1);assert.match(p.risks[0].urgent,/90장/);
  assert.ok(service.brief(s.ctx,s.doc,Date.now()).cards.some(c=>c.id.startsWith('day-materials-')));
  assert.equal(s.ctx.tables.재고[0].현재고,'110');
  await s.act('cancel',late);assert.equal(s.buy().risks.length,0);
});
test('부분 입고에 불량과 남은 발주를 나누고 중복 제출과 표 중복을 막는다',async()=>{
  const {book,act,buy,ctx}=shop();await book();const ref='PO1';
  await act('buy',{ref,item:'종이',unit:'장',qty:'100',eta:'2026-12-30'});
  const b={ref,qty:'60',bad:'5',posted:false,seq:0};
  await act('batch',b);await assert.rejects(act('batch',b));
  assert.deepEqual([buy().items[0].have,buy().items[0].coming,buy().items[0].short],['55장','40장','45장']);
  await assert.rejects(act('batch',{...b,seq:1}));
  ctx.tables.재고[0].현재고='55';assert.equal(buy().total,null);
  await act('reconcile',{ref});await act('batch',{...b,seq:1,qty:'40',bad:'0'});
  assert.equal(buy().items[0].have,'95장');
});
test('남은 40개의 사양을 고쳐 손님의 현재 회신으로만 8만원을 추가한다',async()=>{
  const s=shop(),k=await s.book();await s.act('part',{...k,...split});
  await s.act('deposit',{...k,amount:600000,due:''});
  const v={...k,item:'사진',price:12000,date:'2026-12-28',time:'14:00',spec:'무광 인화'};
  await s.act('offerRest',v);
  const p=s.rows()[0].proposal;
  assert.ok(!s.rows()[0].can.includes('refundPart'));
  assert.equal(p.total,1080000);assert.equal(s.rows()[0].amount,1000000);
  await assert.rejects(s.act('acceptRest',{...k,proposal:p.version,reply:'네'}));
  await assert.rejects(s.act('deliver',k));
  await s.act('acceptRest',{...k,proposal:p.version,reply:answer(p)});
  const a=s.rows()[0];assert.deepEqual([a.left,a.amount,a.paid,a.date],[40,1080000,600000,'2026-12-28']);
  await assert.rejects(s.act('acceptRest',{...k,proposal:p.version,reply:answer(p)}));
  assert.equal(s.doc.studio.version,5);
  await s.act('deliver',{...k,date:s.ctx.today});
  assert.deepEqual(s.rows()[0].returnable.map(x=>[x.from,x.qty,x.unitPrice]),[[0,60,10000],[60,40,12000]]);
  const back={...k,item:'사진',qty:1,date:s.ctx.today,reason:'구김',amount:12000,ref:'P1'};
  await assert.rejects(s.act('refundPart',back));
  await assert.rejects(s.act('refundPart',{...back,from:0,unitPrice:12000}));
  await s.act('refundPart',{...back,from:60});
  assert.equal(s.rows()[0].returnable[1].qty,39);
  await s.act('refundPart',{...back,ref:'P2',from:0,amount:10000});
  assert.deepEqual(s.rows()[0].returnable.map(x=>x.qty),[59,39]);
  const broken=structuredClone(s.doc.studio.shops.unlinked);
  delete broken.cycle;
  assert.throws(()=>flow.unpack(broken,5));
});
test('남은 것의 값이 올라도 다 받은 계약금은 닫힌 채고, 오른 돈은 잔금에 얹는다. 되돌리면 앞 회차로 돌아간다',async()=>{
  const s=shop(),k=await s.book(),sums=()=>s.rows()[0].payments.map(p=>[p.amount,p.left]);
  await s.act('plan',{...k,plan:[{rate:30,date:'2026-12-23'},{rate:70,date:'2026-12-28'}],verifiedEmpty:true});
  await s.act('deposit',{...k,amount:300000,due:''});await s.act('part',{...k,...split});
  await s.act('offerRest',{...k,item:'사진',price:12000,date:'2026-12-28',time:'14:00',spec:'무광 인화'});
  const p=s.rows()[0].proposal,before=sums();
  await s.act('acceptRest',{...k,proposal:p.version,reply:answer(p)});
  assert.deepEqual([before,sums(),s.rows()[0].balance],[[[300000,0],[700000,700000]],[[300000,0],[780000,780000]],780000]);
  const {undo}=s.state().daily;
  if(undo){await s.act('undo',{token:undo.token});assert.deepEqual(sums(),before);}
});
test('지난달에 건넨 주문을 이달에 돌려드리면 지난 매출은 그대로고, 돌려드린 주와 달에서 뺀다',async()=>{
  const s=shop(),k=await s.book(),growth=()=>s.view().daily.growth,grow=(op,v={})=>s.run('daily',{section:'growth',input:{op,approved:true,...v}});
  await s.act('deposit',{...k,amount:1000000,due:''});await s.act('deliver',{...k,date:'2026-12-23'});
  await grow('cost',{...k,material:400000,minutes:0,revision:0,consult:0,travel:0,hour:0,extra:0});
  await grow('goal',{net:1000000,fixed:0,unit:null});
  assert.deepEqual([growth().goal.profit,growth().goal.back,growth().goal.avg],[600000,0,600000]);
  s.ctx.today='2027-01-05';
  await grow('goal',{net:1000000,fixed:50000,unit:null});
  await s.act('refundPart',{...k,item:'사진',qty:10,amount:100000,date:'2027-01-05',ref:'R-1',reason:'파손'});
  // 12월 21일부터 27일까지가 그 앞 주다. 건넨 금액은 그대로고, 이달에는 돌려드린 10만 원과 다달이 나가는 5만 원이 빠진다
  const {goal,week}=growth();
  assert.deepEqual([week.prior.start,week.prior.count,week.prior.sales,week.prior.back],['2026-12-21',1,1000000,0]);
  assert.deepEqual([goal.profit,goal.back,goal.gap,goal.avg],[-150000,100000,1150000,null]);
  s.ctx.today='2027-01-12';
  const {last}=growth().week;
  assert.deepEqual([last.start,last.count,last.sales,last.back],['2027-01-04',0,0,100000]);
  // 이달 안에 건네고 이달 안에 돌려드린 돈은 그 주문의 금액에서 이미 빠졌으므로 두 번 빼지 않는다
  const t=shop(),j=await t.book();
  await t.act('deposit',{...j,amount:1000000,due:''});await t.act('deliver',{...j,date:'2026-12-23'});
  await t.run('daily',{section:'growth',input:{op:'cost',approved:true,...j,material:400000,minutes:0,revision:0,consult:0,travel:0,hour:0,extra:0}});
  await t.run('daily',{section:'growth',input:{op:'goal',approved:true,net:1000000,fixed:0,unit:null}});
  await t.act('refundPart',{...j,item:'사진',qty:10,amount:100000,date:'2026-12-23',ref:'R-1',reason:'파손'});
  assert.deepEqual([t.view().daily.growth.goal.profit,t.view().daily.growth.goal.back],[500000,0]);
});
test('한 고객의 초과분 2만 원은 현금으로 한 번만 들어온다',async()=>{
  const s=shop(),a=await client(s),b=await client(s,2),other=await client(s,2,'산');
  await assert.rejects(s.act('creditIn',{...a,ref:'EARLY',amount:1,date:s.ctx.today,consent:true}));
  await s.act('deposit',{...a,amount:100000,due:''});
  await s.act('payment',{...b,paid:0,due:''});await s.act('payment',{...other,paid:0,due:''});
  const extra={amount:20000,consent:true,date:s.ctx.today};
  await s.act('creditIn',{...a,...extra,ref:'P1'});
  await assert.rejects(s.act('creditIn',{...a,...extra,ref:'P1'}));
  await assert.rejects(s.act('creditUse',{...other,...extra,ref:'U1'}));
  await s.act('creditUse',{...b,...extra,ref:'U1'});
  assert.equal(s.view().daily.ledger.undo,null);
  await assert.rejects(s.act('creditBack',{...a,...extra,ref:'R1'}));
  for(const x of [a,b])await s.act('deliver',{...x,date:s.ctx.today});
  assert.equal(s.state().daily.receipts.reduce((n,x)=>n+x.delta,0),120000);
  const report=await s.act('monthEnd',{code:a.code,month:'2026-12'});
  assert.equal(report.closing,'0');assert.match(report.text,/받은 돈  120,000원/);
});
test('수령 문제와 교환을 추적하고 비용은 한 번만 포함한다',async()=>{
  const s=shop(),k=await client(s);
  await s.act('deliver',{...k,date:s.ctx.today});
  await s.run('daily',{section:'growth',input:{...k,op:'cost',material:20000,minutes:60,consult:0,travel:0,revision:0,hour:12000,extra:0}});
  await s.act('ack',{...k,status:'issue',note:'세 장이 구겨짐'});
  const mistake={...k,seq:0,item:'사진',qty:3,material:3000,minutes:15,hour:12000,reason:'재인화'};
  await s.act('remake',mistake);
  await assert.rejects(s.act('remake',mistake));
  await s.act('voidRemake',{...k,index:0,reason:'비용 오기'});
  assert.equal(s.view().daily.finance.rows[0].cost,32000);
  await assert.rejects(s.act('redeliver',{...k,index:0}));
  await s.act('remake',{...mistake,seq:1});
  assert.equal(s.view().daily.ledger.customers[0].profitability.profit,62000);
  assert.equal(s.view().daily.finance.rows[0].cost,38000);
  assert.match(s.view().daily.finance.rows[0].breakdown,/재제작 6,000/);
  await s.act('redeliver',{...k,index:1});await s.act('ack',{...k,status:'received'});
  assert.equal(s.rows()[0].ack.status,'received');
  await assert.rejects(s.act('ack',{...k,status:'received'}));
  await assert.rejects(s.act('voidRemake',{...k,index:1,reason:'중복 취소'}));
  await assert.rejects(s.act('redeliver',{...k,index:0}));
});
test('정기 거래는 월말을 조정하고 견적을 발급해도 자동 예약하지 않는다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-02-01';
  await s.act('monthly',{...k,take:true,day:31});
  const m=s.rows()[0].monthly;
  assert.equal(m.date,'2027-02-28');assert.match(m.draft,/종이 10장/);
  const input={...quote,count:10,date:m.date,repeat:{...k,month:'2027-02'}};
  await s.run('issue',input);
  assert.ok(!s.state().orders.at(-1).confirmed);
  assert.ok(s.rows().find(x=>x.id===k.id).monthly.used);
  await assert.rejects(s.run('issue',input));
  await s.act('forget',{code:k.code});
  assert.equal(s.state().daily.records[k.id].monthly,undefined);
});
test('정산 확정 뒤 사유와 판을 남기고 금액이 바뀐 옛 화면에서의 저장을 막는다',async()=>{
  const s=shop(),k=await client(s),v={code:k.code,month:'2026-12'};
  await s.act('deposit',{...k,amount:80000,due:''});
  await s.act('deliver',{...k,date:s.ctx.today});
  const a=await s.act('monthEnd',v);
  await s.act('closeMonth',{...v,digest:a.digest,prior:0,reason:''});
  await s.act('deposit',{...k,amount:20000,due:''});
  const b=await s.act('monthEnd',v);
  assert.equal(b.versions[0].closing,'20000');assert.match(b.changes.join(' '),/20,000원/);
  await assert.rejects(s.act('closeMonth',{...v,digest:a.digest,prior:1,reason:'다시'}));
  await s.act('closeMonth',{...v,digest:b.digest,prior:1,reason:'누락된 입금 반영'});
  assert.equal((await s.act('monthEnd',v)).versions.length,2);
});
test('주문 검색은 남은 약속을 옮기면 새 날짜를 쓰고 다 건네면 실제 전달일을 쓴다',async t=>{
  const fs=require('node:fs'),path=require('node:path'),{memberBase,fsp}=require('../src/solio-member-file.cjs');
  const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'solio-date-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const base=memberBase(fsp,home,'SolioOpsLibrary');
  const library=require('../src/solio-daily-library.cjs').library({member:'test',base,guard(){},now:Date.now()});
  const s=shop(),k=await client(s,100),find=query=>s.act('findOrders',{query},{library});
  await s.act('part',{...k,...split});
  await s.act('visit',{...k,nextDate:'2026-12-28',nextTime:'13:30',reason:'손님 요청'});
  const row=(await find('사진')).rows[0];
  assert.equal(row.date,'2026-12-28');
  assert.equal(row.handed,false);
  for(const day of ['2026-12-28','12월 28일','2026년 12월 28일 월요일','12.28','12/28']){
    assert.equal((await find(day)).total,1,day);
  }
  assert.equal((await find('12월 28일 화요일')).total,0);
  assert.equal((await find(quote.date)).total,0);
  await s.act('deliver',{...k,date:s.ctx.today,rest:true});
  await s.act('preserve',k,{library});
  const done=await s.act('findOrders',{query:s.ctx.today,stored:true},{library});
  assert.equal(done.rows[0].date,s.ctx.today);
  assert.equal(done.rows[0].handed,true);
  assert.equal((await find('오늘')).total,1);
  s.ctx.today='2026-12-24';
  assert.equal((await find('어제')).total,1);
  assert.equal((await find('오늘')).total,0);
  assert.equal((await find('2026-12-28')).total,0);
});

test('장기 보관함은 회원과 업무 폴더를 구분하고 원본을 지워도 재주문 자료가 남는다',async t=>{
  const fs=require('node:fs'),path=require('node:path'),{memberBase,fsp}=require('../src/solio-member-file.cjs');
  const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'solio-cycle-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const base=memberBase(fsp,home,'SolioOpsLibrary');
  const lib=member=>require('../src/solio-daily-library.cjs').library({member,base,guard(){},now:Date.now()});
  const library=lib('test'),s=shop(),k=await client(s);
  await s.act('deposit',{...k,amount:100000,due:''});await s.act('deliver',{...k,date:s.ctx.today});
  await s.act('preserve',k,{library});await assert.rejects(s.act('preserve',k,{library}));
  const read=(query,l=library)=>s.act('findOrders',{query},{library:l});
  assert.equal((await read('사진')).total,1);
  assert.equal((await s.act('findOrders',{query:'나무',stored:true},{library:lib('other')})).total,0);
  await s.run('remove',{...k,approved:true,confirmed:true,change:false});
  const result=await read('100,000원');
  assert.equal(result.total,1);assert.equal(result.rows[0].quote.count,10);
  assert.equal(result.rows[0].quote.paid,undefined);
  s.doc.folder={stamp:'elsewhere'};assert.equal((await read('')).total,0);
});

test('묶음 수량 정정은 다른 품목이 남아도 이미 넘긴 품목의 초과를 막는다',()=>{
  const o={id:'two',confirmed:true,lines:[{item:'사진',count:10,price:1},{item:'액자',count:10,price:1}]};
  const r={parts:[{date:split.date,qty:[3,0]}],nextVisit:{date:split.nextDate,time:split.nextTime}};
  assert.throws(()=>require('../src/solio-daily-fulfillment.cjs').editPart({today:split.date},{orders:[o]},o,r,
    {approved:true,op:'fixPart',date:split.date,qty:[50,0],index:0,reason:'수량 확인'},Date.now()),/건넨 수량/);
});
test('납품 순서와 준비 시각이 다르면 준비를 일찍 시작하는 쪽이 재료를 먼저 쓴다',async()=>{
  const s=shop(),a=await s.book({time:'13:00'}),b=await s.book({time:'14:00'});
  s.ctx.tables.재고[0].현재고='100';
  const d=s.state();d.orders.find(x=>x.id===b.id).leadMinutes=240;
  assert.deepEqual(advisor.purchase(s.ctx,d).allocations.map(x=>x.id),[b.id,a.id]);
});
test('새 판 장부를 비어 있는 가게에 복원해도 새 판 표시와 예치금을 보존한다',async t=>{
  const fs=require('node:fs'),path=require('node:path'),tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'solio-restore-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const s=shop(),k=await client(s),b=shop();
  await s.act('deposit',{...k,amount:100000,due:''});
  await s.act('creditIn',{...k,ref:'C1',amount:20000,date:s.ctx.today,consent:true});
  const {memberBase,fsp}=require('../src/solio-member-file.cjs');
  const backup=require('../src/solio-daily-backup.cjs').archive({member:'owner',base:memberBase(fsp,tmp,'SolioOpsBackups'),guard(){},now:Date.now()});
  await backup.save(s.doc,'직접 저장');
  const [row]=await backup.list(s.doc);
  await b.act('restore',{snapshot:row.id,digest:row.digest},{backup});
  assert.equal(b.doc.studio.version,5);
  assert.equal(b.rows()[0].credit,20000);
  assert.ok(b.doc.studio.shops.unlinked.cycle);
});


test('오늘의 납기 위험과 수령 문제, 정기 견적에서 해당 화면을 연다',async()=>{
  const {fromOps}=await import('../renderer/solio-today-list.mjs');
  const s=shop(),a=await client(s),b=await client(s,3);
  await s.act('deliver',{...a,date:s.ctx.today});
  await s.act('ack',{...a,status:'missing',note:'수령 장소 확인'});
  await s.act('monthly',{...a,take:true,day:2});
  const brief=service.brief(s.ctx,s.doc,Date.now()),{items}=fromOps(brief);
  for(const [kind,tab,id] of [['materials','data','stock'],['aftercare','orders',a.id],['monthly','orders',a.id]]){
    const task=items.find(x=>x.id.startsWith('ops:day-'+kind+'-'));
    assert.ok(task,kind);
    assert.deepEqual(task.detail.acts.find(x=>x.id==='panel').run.ops.open,{tab,id});
  }
  assert.ok(s.buy().risks.some(x=>x.id===b.id));
});
test('회차를 지정하지 않은 재주문은 일반 주문이고 발행된 정기 견적의 수정은 같은 달만 허용한다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-01-04';
  await s.act('monthly',{...k,take:true,day:9});
  await s.run('issue',{...quote,date:'2027-01-05',repeat:k});
  assert.equal(s.rows().find(x=>x.id===k.id).monthly.used,false);
  await s.run('issue',{...quote,date:'2027-01-09',repeat:{...k,month:'2027-01'}});
  const q=s.state().orders.at(-1);
  const edit=date=>s.run('issue',{...quote,date,id:q.id,version:q.version});
  const before=structuredClone(s.state());
  await assert.rejects(edit('2027-02-08'),/정기 견적/);
  assert.deepEqual(s.state(),before);
  await edit('2027-01-15');
  const changed=s.state().orders.at(-1);
  assert.deepEqual([changed.sourceMonth,changed.date],['2027-01','2027-01-15']);
});

test('정기 주문이 확정된 뒤에도 새 회차와 다른 달을 섞지 않고 실제로 건넨 날짜는 따로 기록한다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-01-04';
  await s.act('monthly',{...k,take:true,day:9});
  const q=await s.book({date:'2027-01-09',repeat:{...k,month:'2027-01'}});
  const before=structuredClone(s.state());
  await assert.rejects(s.run('issue',{...quote,...q,date:'2027-02-10',amend:true,replace:true}),/정기 견적/);
  assert.deepEqual(s.state(),before);
  await s.run('issue',{...quote,...q,date:'2027-01-15',amend:true,replace:true});
  const current=s.state().orders.find(x=>x.id===q.id);
  assert.deepEqual([current.pending.sourceMonth,current.pending.date,current.date],['2027-01','2027-01-15','2027-01-09']);
  await s.run('remove',{id:q.id,version:current.pending.version,discard:true,approved:true});
  s.ctx.today='2027-02-01';
  await s.act('deliver',{...q,date:s.ctx.today});
  assert.equal(s.state().daily.records[q.id].done,'2027-02-01');
  assert.equal(s.rows().find(x=>x.id===k.id).monthly.used,false);
});
test('정기 견적의 추천 시간과 대체 시간도 고른 달을 벗어나지 않는다',async()=>{
  const s=shop(),k=await client(s);
  const slots=month=>s.run('daily',{section:'growth',input:{op:'slots',count:1,month}});
  const jan=(await slots('2027-01')).list;
  assert.ok(jan.length===5&&jan.every(v=>v.date.startsWith('2027-01-')));
  assert.equal((await slots('2026-11')).list.length,0);
  await assert.rejects(slots('2027-13'),/정기 견적/);
  s.ctx.canon.pricing+=';휴무일: 2026-12-31';
  const v={...quote,date:'2026-12-31',time:'23:30'};
  assert.ok((await s.run('preview',v)).options.some(o=>o.date==='2027-01-01'));
  const preview=await s.run('preview',{...v,repeat:{...k,month:'2026-12'}});
  assert.ok(preview.reason);
  assert.equal(preview.options.length,0);
  assert.doesNotMatch(preview.draft,/2027-01/);
});

test('정기 견적 초안은 기준일이 지난 뒤에도 그달 안에서 한 번만 발행할 수 있다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-01-04';
  await s.act('monthly',{...k,take:true,day:9});
  const month=s.rows().find(x=>x.id===k.id).monthly.date.slice(0,7);
  s.ctx.today='2027-01-10';
  const input={...quote,date:'2027-01-11',repeat:{...k,month}};
  await s.run('issue',input);
  assert.equal(s.state().orders.at(-1).sourceMonth,'2027-01');
  await assert.rejects(s.run('issue',{...input,date:'2027-01-12'}),/이미 만든 견적/);
  assert.equal(s.rows().find(x=>x.id===k.id).monthly.date,'2027-02-09');
  s.ctx.today='2027-02-01';
  await assert.rejects(s.run('issue',{...input,date:'2027-02-02'}),/정기 견적은 해당 달/);
});
test('정기 주문의 지연 안내에는 바뀐 견적을 만들 수 있는 달의 시간만 제안한다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-01-04';
  await s.act('monthly',{...k,take:true,day:31});
  const a=await s.book({date:'2027-01-31',time:'19:30',repeat:{...k,month:'2027-01'}});
  const b=await s.book({date:'2027-01-31',time:'19:00'});
  const delay=q=>advisor.delay(s.ctx,s.state(),{...q,minutes:120});
  assert.ok(delay(b).options.some(t=>t.startsWith('2027-02-')));
  const late=delay(a);
  assert.deepEqual(late.options,[]);
  assert.equal(late.monthEnd,true);
  assert.doesNotMatch(late.draft,/2월/);
});

test('정기 주문 문의는 새로 말한 날짜만 선택하고 서로 다른 날짜는 직접 확인한다',async()=>{
  const s=shop(),o=await s.book({count:1}),cycleDate='2027-01-09';
  const read=text=>s.run('parse',{...o,cycleDate,text});
  const countOnly=await read('사진 2장 부탁해요');
  assert.ok(!('date' in countOnly.fields));
  const schedule=await read('1월 11일 오후 4시에 사진 3장 부탁해요');
  assert.deepEqual([schedule.fields.date,schedule.fields.time],['2027-01-11','16:00']);
  const unsure=await read('1월 11일이나 12일에 2장 부탁해요');
  assert.ok(unsure.unread.includes('date'));
  assert.equal(unsure.fields.date,'');
  assert.ok((await read('1월 11일 주문 취소')).stop);
});

test('같은 달 정기 견적은 원래 시각이 막혀도 빈 시각에 한 번 발행한다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.canon.pricing+=';시간당 제작 한도: 10개';
  s.ctx.today='2027-01-03';
  await s.act('monthly',{...k,take:true,day:9});
  const date='2027-01-09';
  await s.book({date,count:10});
  assert.ok(s.rows().find(x=>x.id===k.id).monthly.blocked);
  const input={...quote,count:10,date,repeat:{...k,month:'2027-01'},time:'17:00'};
  await s.run('issue',input);
  const q=s.state().orders.at(-1);
  await s.run('issue',{...input,id:q.id,version:q.version,time:'18:00'});
  await assert.rejects(s.run('issue',input));
});


test('정기 약속을 같은 달 다른 날로 옮겨도 한 회차이고 일반 재주문은 별도다',async()=>{
  const s=shop(),k=await client(s);
  s.ctx.today='2027-01-04';
  await s.act('monthly',{...k,take:true,day:9});
  const issue=(date,month)=>s.run('issue',{...quote,date,count:2,repeat:{...k,month}});
  await issue('2027-01-06','');
  assert.equal(s.rows().find(x=>x.id===k.id).monthly.used,false);
  await assert.rejects(issue('2027-02-08','2027-01'));
  await issue('2027-01-08','2027-01');
  assert.equal(s.rows().find(x=>x.id===k.id).monthly.used,true);
  await assert.rejects(issue('2027-01-10','2027-01'));
  await issue('2027-01-11','');
});


test('시각 미정인 외부 주문은 주문 번호와 무관하게 해당 날짜의 재료를 먼저 확보한다',()=>{
  for(const ref of ['001','ZZZ']){
    const s=shop();
    s.ctx.tables.재고[0].현재고='100';
    const base={...quote,date:s.ctx.today,stage:'reserved'};
    s.ctx.state={
      order_a:{...base,ref:'A',time:'10:00'},
      order_b:{...base,ref,time:''},
      order_c:{...base,ref:'0',date:'2026-12-25',time:''}
    };
    const {allocations,risks}=advisor.purchase(s.ctx,{orders:[],daily:{}});
    assert.deepEqual(allocations.map(x=>[x.id,x.date]),[[ref,s.ctx.today],['A',s.ctx.today],['0','2026-12-25']]);
    assert.equal(allocations[0].held,'100장');
    assert.deepEqual(risks.map(x=>x.id),['A','0']);
  }
});
test('납품을 마치기 전에는 수령과 교환을 적지 못하며 남은 주문을 취소한 뒤에는 건넨 수량이 한도다',async()=>{
  const s=shop(),k=await client(s);
  const remake={...k,seq:0,item:'사진',qty:3,material:3000,minutes:15,hour:12000,reason:'다시 인화'};
  const reject=async()=>{
    await assert.rejects(s.act('ack',{...k,status:'missing',note:'미수령'}),/납품/);
    await assert.rejects(s.act('remake',remake),/납품/);
    assert.equal(s.rows()[0].ack,null);
    assert.equal(s.rows()[0].remakes.length,0);
  };
  await reject();
  await s.act('payment',{...k,paid:20000,due:''});
  await s.act('part',{...k,...split,qty:[2]});
  await reject();
  await s.act('closeRest',{...k,amount:20000,refund:0,reason:'잔여 취소',ref:'HALT-1',date:s.ctx.today});
  await assert.rejects(s.act('remake',remake),/수량/);
  await s.act('remake',{...remake,qty:2});
  assert.equal(s.rows()[0].remakes[0].qty,2);
});

test('교환을 다시 건넨 뒤 문제 해결을 기록하되 미완료 재제작이나 과거의 해결된 문제에는 쓰지 못한다',async()=>{
  const s=shop(),k=await client(s),act=(op,extra)=>s.act(op,{...k,...extra});
  await act('deliver',{date:s.ctx.today});
  const resolve=()=>act('ack',{status:'resolved'}),remake=seq=>act('remake',{seq,item:'사진',qty:1,reason:'다시 인화',material:2000,minutes:5,hour:12000});
  await assert.rejects(resolve());
  await act('ack',{status:'issue',note:'구겨짐'});
  await remake(0);await remake(1);
  await assert.rejects(resolve());await assert.rejects(act('ack',{status:'received'}));
  await act('redeliver',{index:0});
  await assert.rejects(resolve());
  await act('redeliver',{index:1});
  assert.equal(s.rows()[0].ack,null);
  await resolve();
  assert.deepEqual(s.rows()[0].ackHistory.map(x=>x.status),['issue','resolved']);
  await remake(2);await act('redeliver',{index:2});
  await assert.rejects(resolve());
  await act('ack',{status:'received'});
  assert.equal(s.rows()[0].ack.status,'received');
});
