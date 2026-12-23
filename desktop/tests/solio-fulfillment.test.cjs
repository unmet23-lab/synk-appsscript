'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const orders=require('../src/solio-studio-orders.cjs');
const {createHash}=require('node:crypto');
const service=require('../src/solio-studio-service.cjs');
const flow=require('../src/solio-studio-flow.cjs');
const ledger=require('../src/solio-daily-ledger.cjs');
const advisor=require('../src/solio-daily-advisor.cjs');
const today='2026-12-23',now=+new Date(today+'T09:00');
const quote={item:'사진',price:10000,count:100,date:'2026-12-26',time:'15:00',terms:'',image:'',rush:false,rate:0,approved:true};
function reply(link){
  const encoded=link.split('#')[1],o=JSON.parse(Buffer.from(encoded,'base64url'));
  return {id:o.id,version:o.version,approved:true,reply:'솔리오 조건 확인 '+o.id+' '+o.version+'판\n'+createHash('sha256').update(encoded).digest('hex').slice(0,32)};
}
function shop(){
  const doc={},ctx={today,nowHHmm:'09:00',tables:{},state:{},canon:{pricing:'영업시간: 09:00~20:00;최소 준비시간: 1시간;하루 제작 한도: 500개'}};
  const run=(cmd,value={},extra={})=>service.handle({current:{ctx},doc,now,payload:{cmd,value},guard(){},verify:async()=>{},save:async()=>{},...extra});
  const state=()=>flow.unpack(doc.studio.shops.unlinked,doc.studio.version);
  const act=(op,input={},extra={})=>run('daily',{section:'ledger',input:{op,approved:true,...input}},extra);
  const book=async(v={})=>{
    const a=reply((await run('issue',{...quote,...v})).link);
    await run('accept',a);
    return {id:a.id,version:a.version};
  };
  const rows=()=>ledger.view(ctx,state(),now).rows;
  return {doc,ctx,run,state,act,book,rows};
}
const ctx={canon:{pricing:'사진 3,000원;쿠키 5,000원;더블초코 8,000원'}};
const parse=text=>orders.parse(ctx,text,{item:'사진',count:10,price:3000});
test('추가와 교체, 포장과 부분 납품, 상품명과 단가 전환을 구분한다',()=>{
  for(const u of ['장','세트','건','판','개','명']){
    assert.equal(parse('사진 2'+u+' 더 부탁드려요').fields.count,12);
    assert.equal(parse('사진 2'+u+' 추가해 주세요').fields.count,12);
    assert.equal(parse('사진 2'+u+'으로 변경해 주세요').fields.count,2);
  }
  assert.equal(parse('사진 단가 3,000원에서 2,000원으로 변경해 주세요').fields.price,2000);
  assert.equal(parse('사진 단가 2,500원에서 2,000원으로 변경해 주세요').fields.price,undefined);
  for(const t of ['사진 2장만 먼저 부탁드려요','사진 2장씩 따로 포장해 주세요','사진 2장씩 2명 거예요','사진 2장 먼저, 2장 나중에','사진 2장 빼주세요','사진 2장 더 가능할까요?','사진 2장 또는 3장','사진 2장 2명','사진 2장 취소']){
    assert.equal(parse(t).fields.count,undefined,t);
  }
  assert.equal(parse('사진 10장에서 2장 더').fields.count,12);
  assert.equal(parse('10장에서 2장 더').fields.count,12);
  assert.equal(parse('사진 11장에서 2장 더').fields.count,undefined);
  for(const [text,n] of [['쿠키 30개 주문합니다. 포장 먼저 확인 부탁드려요',30],['주문 건 우선 확인 부탁드립니다, 쿠키 30개',30],['쿠키 20개 나눠 포장해 주세요',20],['쿠키 20개 개별 포장',20],['우선 견적 먼저 부탁드립니다, 쿠키 30개',30],['10개 주문, 10개 가격',10],['쿠키 2개씩 포장',null],['쿠키 2개만 먼저',null]])assert.equal(orders.parse(ctx,text).fields.count,n);
  assert.match(parse('사진 2장 먼저 주세요').warning,/납품/);
  assert.match(parse('사진 2장씩 포장해 주세요').warning,/포장/);
  assert.deepEqual(parse('더블초코 3개로 변경할게요').fields,{item:'더블초코',price:8000,count:3});
  assert.deepEqual(parse('쿠키 2개 더 주세요').fields,{});
});
test('장부의 현재 주문으로 계산하고 포장과 부분 요청, 모순에서 장부를 건드리지 않는다',async()=>{
  const {book,run,doc}=shop(),key=await book({count:10,price:3000}),before=structuredClone(doc);
  for(const [text,count] of [['사진 2장 더 부탁드려요',12],['2장 더 주세요',12],['추가 사진 2장',undefined],['사진 2장만 먼저',undefined],['사진 2장씩 따로 포장',undefined]]){
    const {fields}=await run('parse',{...key,text});
    assert.equal(fields.count,count,text);
  }
  assert.deepEqual(doc,before);
});

test('이미 쓴 비용과 돌려받을 비용을 구분하고 변경안 미리보기는 원장을 바꾸지 않는다',async()=>{
  const {run,book,doc,act}=shop(),key=await book();
  await act('deposit',{...key,amount:300000,due:''});
  const before=structuredClone(doc);
  const preview=await run('preview',{...quote,...key,count:30,risk:{spent:400000,recovered:20000}});
  assert.equal(preview.risk.cost,380000);
  assert.equal(preview.risk.loss,80000);
  assert.deepEqual(before,doc);
  await assert.rejects(run('preview',{...quote,...key,risk:{spent:50000,recovered:80000}}));
});
test('부분 납품과 잔량, 새 예약, 실제 전달일별 한도, 부분 주문의 전체 교체 차단',async()=>{
  const {run,book,state,act,rows,ctx,doc}=shop(),key=await book();
  const v={...key,date:today,qty:[60],nextDate:'2026-12-27',nextTime:'13:00'};
  await act('part',v);
  assert.equal(rows()[0].goods[0].left,40);
  assert.equal(doc.studio.version,4);
  assert.equal(doc.studio.format,'delivery-v1');
  assert.match(service.view({...ctx,today:'2026-12-26'},doc,now).tomorrow,/사진 × 40/);
  assert.equal(rows()[0].date,v.nextDate);
  assert.deepEqual(flow.schedule(state()).map(o=>[o.date,o.count]).sort(),[[today,60],[v.nextDate,40]]);
  ctx.tables.원가=[{메뉴:'사진',재료:'잉크',단위:'ml',사용수량:'1',매입수량:'20',매입금액:'100'}];
  ctx.tables.재고=[{재료:'잉크',단위:'ml',현재고:'0'}];
  assert.equal(advisor.purchase(ctx,state()).total,'200원');
  await assert.rejects(act('part',v));
  await assert.rejects(act('cancel',key));
  await assert.rejects(run('issue',{...quote,...key,replace:true,amend:true}));
  await act('deliver',{...key,date:today});
  assert.equal(rows()[0].goods[0].left,0);
  assert.equal(flow.schedule(state()).reduce((s,o)=>s+o.count,0),100);
  assert.equal(advisor.purchase(ctx,state()).count,0);
});
test('부분 납품 후 일부 환불한 완납 주문은 날짜를 따로 쓰지 않아도 오늘 납품된다',async()=>{
  const {act,book,rows}=shop(),key=await book();
  await act('deposit',{...key,amount:1000000,due:''});
  await act('part',{...key,date:today,qty:[70],nextDate:'2026-12-27',nextTime:'14:00'});
  await act('refundPart',{...key,amount:100000,item:'사진',qty:10,reason:'인쇄',ref:'RET',date:today});
  await act('deliver',key);
  assert.equal(rows()[0].done,today);
});
test('부분 환불은 전액 수금 주문의 미수금을 다시 만들지 않고 금액과 품목 누계를 지킨다',async()=>{
  const {book,state,act,rows}=shop(),key=await book();
  await act('deposit',{...key,amount:1000000,due:''});
  await act('deliver',{...key,date:today});
  const v={...key,amount:100000,date:today,item:'사진',qty:10,ref:'R-10',reason:'인쇄 불량'};
  await act('refundPart',v);
  const [r]=rows();
  assert.deepEqual([r.amount,r.paid,r.balance,r.archived],[900000,900000,0,true]);
  assert.equal(state().orders[0].amount,1000000);
  await assert.rejects(act('refundPart',v));
  await assert.rejects(act('refundPart',{...v,qty:91,ref:'R-11'}));
  await assert.rejects(act('refundPart',{...v,amount:950000,ref:'R-12'}));
  assert.equal(state().daily.receipts[0].delta,900000);
});

test('잔여분 종료는 과입금만 반환하고 미수금과 합의 매출을 분리한다',async()=>{
  for(const paid of [700000,600000,400000]){
    const {book,act,rows}=shop(),key=await book();
    await act('deposit',{...key,amount:paid,due:''});
    await act('part',{...key,date:today,qty:[60],nextDate:quote.date,nextTime:quote.time});
    await act('closeRest',{...key,amount:600000,refund:Math.max(0,paid-600000),reason:'수량 조정'});
    const [r]=rows();
    assert.deepEqual([r.amount,r.paid,r.balance,r.done],[600000,Math.min(paid,600000),Math.max(0,600000-paid),today]);
  }
});
test('수량 할인과 정가 복귀, 과입금 반환은 고객 회신과 실제 반환 확인 후 수금에서만 차감',async()=>{
  const {run,act,rows,doc}=shop();
  const tier={regular:100000,sale:90000,min:10},v={...quote,count:10,price:100000,tier};
  const a=await run('preview',v);
  assert.equal(a.order.amount,900000);
  const key=reply((await run('issue',{...v,checkedDifference:a.priceWarning})).link);
  await run('accept',key);
  const {id,version}=key;
  await act('deposit',{id,version,amount:900000,due:''});
  const change={...quote,id,version,amend:true,replace:true,count:8,price:90000};
  const b=await run('preview',change);
  assert.equal(b.order.amount,800000);
  const next=reply((await run('issue',{...change,checkedDifference:b.priceWarning,reviewExcess:100000})).link);
  const before=structuredClone(doc);
  await assert.rejects(run('accept',next));
  assert.deepEqual(doc,before);
  await run('accept',{...next,ref:'EX01',excess:100000,refundChecked:true});
  assert.deepEqual(rows().map(r=>[r.amount,r.paid,r.balance]),[[800000,800000,0]]);
});
test('다섯 주문에 입금 한 건 배분은 중복과 일부 실패에도 원자적이다',async()=>{
  const {book,act,doc,rows}=shop();
  await act('customer',{edit:false,code:'가온',memo:''});
  const allocations=[];
  for(let i=1;i<=5;i++){
    const order=await book({count:10});
    await act('link',{...order,code:'가온'});
    allocations.push({...order,amount:i*10000});
  }
  const v={code:'가온',amount:150000,ref:'BATCH-01',allocations,date:today,verifiedEmpty:true};
  const before=structuredClone(doc);
  await assert.rejects(act('collect',{...v,amount:150001}));
  await assert.rejects(act('collect',{...v,allocations:[...allocations,allocations[0]]}));
  await assert.rejects(act('collect',v,{save:async()=>{throw Error('실패');}}));
  assert.deepEqual(before,doc);
  await act('collect',v);
  await assert.rejects(act('collect',v));
  assert.equal(rows().reduce((n,r)=>n+r.paid,0),150000);
});

test('발주 수량은 입고 전후 한 번만 반영하며 재고표가 바뀌면 대조할 때까지 보류한다',async()=>{
  const {ctx,book,state,act}=shop();await book();
  ctx.tables.원가=[{메뉴:'사진',재료:'종이',단위:'장',사용수량:'1',매입수량:'10',매입금액:'200'}];
  ctx.tables.재고=[{재료:'종이',단위:'장',현재고:'0'}];
  const view=()=>advisor.purchase(ctx,state());
  const ref='PO-01';
  assert.equal(view().total,'2,000원');
  await act('buy',{...view().suggestions[0],ref,eta:today});
  assert.equal(view().total,'0원');assert.equal(view().draft,'');
  await act('ship',{ref});await act('receive',{ref,posted:false});
  assert.match(view().lines[0],/재고 100장/);
  await assert.rejects(act('receive',{ref,posted:false}));
  ctx.tables.재고[0].현재고='100';
  assert.equal(view().total,null);
  await act('reconcile',{ref});
  assert.match(view().lines[0],/재고 100장/);
});
test('월말 이월은 미래의 수금과 환불에서 독립이고 시간당 수익은 실제 시간으로 가중한다',async()=>{
  const {ctx,book,act,run,state}=shop();
  const code='A',key=await book();
  await act('customer',{edit:false,code,memo:'내부기록'});
  await act('link',{...key,code});
  await act('deposit',{...key,amount:300000,due:''});
  await act('deliver',{...key,date:today});
  const report=month=>act('monthEnd',{code,month});
  const cancelled=await book({count:5});
  await act('link',{...cancelled,code});
  await act('cancel',cancelled);
  const dec=await report('2026-12');
  assert.equal(dec.closing,'700000');
  assert.ok(!dec.text.includes('내부기록'));
  ctx.today='2027-01-03';
  await act('deposit',{...key,amount:700000,due:''});
  await act('refundPart',{...key,amount:100000,item:'사진',qty:10,reason:'인쇄',ref:'JAN',date:ctx.today});
  assert.deepEqual(await report('2026-12'),dec);
  const jan=await report('2027-01');
  assert.equal(jan.closing,'0');assert.match(jan.text,/순매출  -100,000원/);
  const client=()=>ledger.view(ctx,state(),now).customers[0].profitability;
  assert.equal(client().missing,1);
  await run('daily',{section:'growth',input:{...key,op:'cost',material:100000,minutes:60,consult:10,travel:20,revision:30,hour:10000,extra:0}});
  assert.deepEqual(client(),{total:1,missing:0,profit:780000,minutes:120,hourly:400000});
});
test('먼저 기록한 1월 환불보다 앞서 끝난 12월 납품을 입력하면 각각 실제 월에 반영한다',async()=>{
  const {ctx,book,act,state}=shop(),key=await book(),code='Q';
  await act('customer',{edit:false,code,memo:''});
  await act('link',{...key,code});
  await act('deposit',{...key,amount:1000000,due:''});
  await assert.rejects(act('refundPart',{...key,amount:100000,item:'사진',qty:10,reason:'인쇄',ref:'BEFORE',date:today}),/실제로 전달/);
  await act('part',{...key,date:today,qty:[80],nextDate:'2026-12-27',nextTime:'13:00'});
  ctx.today='2027-01-05';
  await act('refundPart',{...key,amount:100000,item:'사진',qty:10,reason:'인쇄',ref:'JAN-LATE',date:ctx.today});
  await act('deliver',{...key,date:'2026-12-27'});
  const dec=await act('monthEnd',{code,month:'2026-12'}),jan=await act('monthEnd',{code,month:'2027-01'});
  assert.equal(dec.closing,'0');assert.match(dec.text,/순매출  1,000,000원/);
  assert.equal(jan.closing,'0');assert.match(jan.text,/순매출  -100,000원/);
  const legacy=structuredClone(state());
  delete legacy.daily.records[key.id].done;
  assert.equal(require('../src/solio-daily-fulfillment.cjs').monthEnd(legacy,{code,month:'2026-12'}).complete,false);
});
test('접수 전 원가, 목표 시급과 일정 충돌이 견적에 함께 나온다',async()=>{
  const {run,book}=shop();
  await book({count:450});
  const v=await run('preview',{...quote,forecast:{cost:250000,minutes:1680,hour:40000}});
  assert.deepEqual(v.forecast,{target:1370000,margin:750000,hourly:26786,difference:-370000});
  assert.match(v.reason,/한도/);
});
test('회원과 폴더별 자동 백업, 복원 전 사본, 구판 링크 무효, 변조 및 저장 실패 원복',async t=>{
  const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
  const {archive}=require('../src/solio-daily-backup.cjs');
  const {memberBase,fsp}=require('../src/solio-member-file.cjs');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-backup-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const base=memberBase(fsp,home,'SolioOpsBackups');
  const db=member=>archive({base,member,guard(){},now});
  const backup=db('owner'),{run,act,doc,rows,book}=shop(),order=await book();
  const issued=await run('issue',{...quote,count:1},{backup});
  await act('deposit',{...order,amount:300000,due:''},{backup});
  const [slot]=await backup.list(doc);
  const request={snapshot:slot.id,digest:slot.digest};
  assert.deepEqual(await db('other').list(doc),[]);
  assert.deepEqual(await backup.list({...doc,folder:{stamp:'other'}}),[]);
  const before=structuredClone(doc);
  await assert.rejects(act('restore',{...request,digest:'invalid'},{backup}));
  await assert.rejects(act('restore',request,{backup,save:async()=>{throw Error('저장 실패');}}));
  assert.deepEqual(doc,before);
  await act('restore',request,{backup});
  assert.equal(rows()[0].paid,null);
  await assert.rejects(run('accept',reply(issued.link)));
  const [after]=await backup.list(doc);
  await act('restore',{snapshot:after.id,digest:after.digest},{backup});
  assert.equal(rows()[0].paid,300000);
  await act('backupNow',{},{backup});
  const [manual]=await backup.list(doc);
  for(let i=0;i<8;i++)await run('issue',{...quote,count:i+2},{backup});
  const kept=await backup.list(doc);
  assert.equal(kept.filter(x=>x.why==='변경 직전').length,5);
  assert.equal(kept.filter(x=>x.why==='복원 직전').length,2);
  assert.ok(kept.find(x=>x.id===manual.id));
  await backup.save(doc,'변경 직전');
  const once=await backup.list(doc);
  await backup.save(doc,'변경 직전');
  assert.deepEqual(await backup.list(doc),once);
  const oldest=once.filter(x=>x.why==='복원 직전').at(-1);
  await assert.rejects(act('restore',{snapshot:oldest.id,digest:oldest.digest},{backup,save:async()=>{throw Error('저장 실패');}}));
  const failedAttempt=await backup.list(doc);
  assert.ok(failedAttempt.find(x=>x.id===oldest.id));
  await assert.rejects(act('restore',{snapshot:manual.id,digest:manual.digest},{backup,save:async()=>{throw Error('저장 실패');}}));
  assert.deepEqual(await backup.list(doc),failedAttempt);
  await act('restore',{snapshot:manual.id,digest:manual.digest},{backup});
  assert.equal(rows()[0].paid,300000);
  const folder=path.join(home,'SolioOpsBackups'),file=path.join(folder,fs.readdirSync(folder)[0]);
  const corrupt=JSON.parse(fs.readFileSync(file,'utf8'));corrupt.rows[0].count=99;
  fs.writeFileSync(file,JSON.stringify(corrupt));
  await assert.rejects(backup.list(doc));
  await assert.rejects(act('restore',request,{backup}));
  await assert.rejects(act('backupNow',{},{backup}));
  assert.match((await run('issue',{...quote,count:3},{backup})).message,/자동 백업에 실패/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),corrupt);
  corrupt.rows[0]=null;
  fs.writeFileSync(file,JSON.stringify(corrupt));
  await assert.rejects(backup.list(doc),/백업 파일/);
  const packed=flow.pack({orders:[],rules:[],daily:{memo:'가'.repeat(18000)}});
  assert.ok(packed.packed);
  assert.deepEqual(flow.unpack(packed,4),flow.unpack(packed,3));
  assert.throws(()=>flow.unpack(packed,5));
});

test('한 고객의 두 주문을 동시에 배분할 때 구판과 다른 회원을 거부하고 실제 저장에서 복구한다',async t=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-ops-bill-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let account='first',generation=1;
  const {createOps}=require('../src/solio-ops-host.cjs');
  const api=createOps({userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:account},sessionGeneration:generation}),
    now:()=>new Date(now),readApp:async()=>({plan:{ok:true,canon:{essence:{pricing:'사진 10,000원;영업시간: 09:00~20:00;최소 준비시간: 1시간'}}},estimate:{ok:true,data:{boxes:[],threads:[]}}})});
  const submit=async(cmd,value,revision)=>api.run({action:'studio',revision:revision||(await api.snapshot()).data.revision,payload:JSON.stringify({cmd,value})});
  const send=(op,values,revision)=>submit('daily',{section:'ledger',input:{op,approved:true,...values}},revision);
  const code='인쇄소';
  assert.equal((await send('customer',{edit:false,code,memo:''})).ok,true);
  const allocations=[];
  for(const count of [10,6]){
    const issued=await submit('issue',{...quote,count});
    const key=reply(issued.response.link);
    assert.equal((await submit('accept',key)).ok,true);
    assert.equal((await send('link',{...key,code})).ok,true);
    allocations.push({id:key.id,version:key.version,amount:10000*count});
  }
  const v={date:today,code,ref:'D-1',amount:160000,allocations,verifiedEmpty:true};
  const rev=(await api.snapshot()).data.revision;
  const both=await Promise.all([send('collect',v,rev),send('collect',v,rev)]);
  assert.equal(both.filter(x=>x.ok).length,1);
  assert.equal(both.filter(x=>x.code==='STALE').length,1);
  const key=allocations[0];
  assert.ok((await send('part',{...key,date:today,qty:[6],nextDate:quote.date,nextTime:quote.time})).ok);
  const r=await send('refundPart',{...key,item:'사진',qty:2,amount:20000,ref:'R1',reason:'교환',date:today});
  assert.ok(r.ok,r.message);
  const sum=x=>x.model.daily.ledger.rows.reduce((s,y)=>s+y.paid,0);
  assert.equal(sum(r),140000);
  const list=async()=>(await send('backups')).response.snapshots;
  const [beforeRefund]=await list();
  const restore=x=>send('restore',{snapshot:x.id,digest:x.digest});
  account='second';generation++;
  assert.deepEqual(await list(),[]);
  assert.equal((await restore(beforeRefund)).ok,false);
  account='first';generation++;
  assert.equal(sum(await restore(beforeRefund)),160000);
  const [safety]=await list();
  assert.equal(sum(await restore(safety)),140000);
});
