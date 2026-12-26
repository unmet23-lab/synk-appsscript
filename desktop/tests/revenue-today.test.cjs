'use strict';
// 오늘 목록의 돈 줄이 읽는 요약(revenue-today.cjs)을 실제 장부와 결제 원장으로 시험한다
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {createRevenue}=require('../src/revenue-desktop.cjs');
const {openBillingStore}=require('../src/billing-assistant-store.cjs');
const {normalizeParsedEvent}=require('../src/billing-assistant-schema.cjs');
const {vatSeason,readToday}=require('../src/revenue-today.cjs');

function fixture(t,at=new Date(2026,11,16,9),more={}){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'money-'));
  t.after(()=>fs.rmSync(userData,{recursive:true,force:true}));
  const state={root:userData,owner:'a',now:at,generation:1,opened:[],quotes:null};
  const api=createRevenue({userData,clock:()=>state.now,
    getAuthState:()=>({signedIn:true,sessionGeneration:state.generation,account:{synk_user_id:state.owner}}),
    openPath:async f=>{state.opened.push(f);return '';},
    readQuotes:async()=>state.quotes&&{session:['s',1],current:()=>true,quotes:state.quotes},...more});
  const call=(action,input={},owner=state.owner)=>api.request(action,owner,input,()=>true);
  const today=(input={})=>call('today',input);
  const add=(id,type,amount,date,extra={})=>call('add',{entry:{id,ref:id.replace(/^\D/,'K'),type,amount,date,dept:'촬영',currency:'KRW',...extra}});
  async function append(...events){
    if(!state.folder){assert.ok((await call('folder')).ok);state.folder=state.opened.pop();}
    const s=openBillingStore(path.resolve(state.folder,'..','..','billing.sqlite'));
    try{s.append(events.map(([mailId,service,senderDomain,amountMinor,occurredOn,kind='receipt'])=>
      normalizeParsedEvent({mailId,amountMinor,occurredOn,kind,service,senderDomain,invoiceId:mailId,currency:'KRW',accountKey:'acc-'+service})));}finally{s.close();}
  }
  return {userData,state,call,today,add,append};
}

test('장부도 결제도 없으면 비었다고만 답하고 파일을 만들지 않는다',async t=>{
  const {userData,today}=fixture(t);
  assert.deepEqual(await today(),{ok:true,today:'2026-12-16',empty:true});
  // 적는 부탁은 비었다고 성공으로 답하지 않는다
  for(const input of [{do:'received',ref:'K01',amount:'300000',due:'2026-12-13'},{do:'없는일'},{do:'packVat',key:'2026H2'}])assert.equal((await today(input)).ok,false);
  assert.deepEqual(fs.readdirSync(userData),[]);
});

test('기한이 지났거나 곧 오는 잔금을 기한 차례로 올리고, 받았다고 적으면 사라지고, 되돌리면 다시 선다',async t=>{
  const {today,add,call}=fixture(t);
  assert.ok((await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'})).ok);
  assert.ok((await add('P01','입금','200000','2026-12-02')).ok);
  assert.ok((await add('S02','매출','90000','2026-12-01',{due:'2027-01-20'})).ok);
  const first=await today();
  assert.equal(first.broken,false);
  assert.deepEqual(first.due,[{ref:'K01',dept:'촬영',currency:'KRW',amount:'300000',due:'2026-12-13',late:true,days:3,deal:null}]);
  // 누를 때 본 금액이 지금 장부와 다르면 적지 않는다
  const wrong=await today({do:'received',ref:'K01',amount:'250000',due:'2026-12-13'});
  assert.equal(wrong.ok,false);assert.match(wrong.message,/장부가 그 사이 바뀌었습니다/);
  const paid=await today({do:'received',ref:'K01',amount:'300000',due:'2026-12-13'});
  assert.deepEqual(paid.due,[]);
  assert.equal(paid.undo.do,'unreceive');
  assert.equal((await call('snapshot')).entries.filter(e=>e.type==='입금').length,2);
  // 같은 부탁이 두 번 와도 한 번만 적힌다
  assert.equal((await today({do:'received',ref:'K01',amount:'300000',due:'2026-12-13'})).ok,false);
  // 여기서 적은 입금만 되돌린다. 장부에 있던 입금은 건드리지 않는다
  assert.equal((await today({do:'unreceive',id:'P01'})).ok,false);
  assert.equal((await call('snapshot')).entries.filter(e=>e.type==='입금').length,2);
  const back=await today(paid.undo);
  assert.equal((await today(paid.undo)).ok,false);
  assert.equal(back.due[0].amount,'300000');
  assert.equal((await today({do:'received',ref:'K99',amount:'1',due:'2026-12-13'})).ok,false);
});

test('견적에 묶인 잔금은 견적에서 수금까지의 규칙으로 적는다',async t=>{
  const {today,call,state}=fixture(t,new Date(2026,11,1,9));
  state.quotes=[{id:'q1',threadId:'t1',boxId:'b1',version:1,evidenceId:'e1',currentEvidence:true,total:700000,createdAt:'2026-12-01T00:00:00Z'}];
  const option=(await call('quotes')).business.options[0];
  assert.ok((await call('approveQuote',{confirmed:true,token:option.token,ref:'웨딩01',dept:'촬영',date:'2026-12-01'})).ok);
  const deal=(await call('snapshot')).business.deals[0];
  assert.ok((await call('billQuote',{confirmed:true,token:deal.token,date:'2026-12-01',due:'2026-12-05'})).ok);
  state.now=new Date(2026,11,8,9);
  const [due]=(await today()).due;
  assert.equal(due.ref,'웨딩01');assert.equal(due.deal.canReceive,true);assert.equal(due.days,3);
  const paid=await today({do:'received',ref:due.ref,amount:due.amount,due:due.due});
  assert.deepEqual(paid.due,[]);
  assert.equal((await call('snapshot')).business.deals[0].status,'정산 완료');
  assert.equal((await today(paid.undo)).due[0].amount,'700000');
});

test('미분류 영수증을 날짜 차례로 한 장씩 가르고, 규칙은 같은 곳을 함께 가르며, 되돌리면 다시 미분류다',async t=>{
  const {today,append}=fixture(t);
  await append(['m1','OpenAI','openai.com',29000,'2026-12-09'],['m2','Notion','notion.so',13500,'2026-12-03'],['m3','OpenAI','openai.com',31000,'2026-12-12']);
  const a=await today();
  assert.equal(a.receipts.count,3);
  assert.deepEqual([a.receipts.first.service,a.receipts.first.amount,a.receipts.first.date],['Notion','13500','2026-12-03']);
  assert.deepEqual(a.receipts.next.map(r=>r.date),['2026-12-09','2026-12-12']);
  const b=await today({do:'sort',month:a.receipts.month,token:a.receipts.first.token,use:'개인'});
  assert.equal(b.receipts.count,2);
  assert.equal((await today({do:'sort',month:a.receipts.month,token:a.receipts.first.token,use:'사업'})).ok,false);
  const c=await today(b.undo);
  assert.deepEqual([c.receipts.count,c.receipts.first.service],[3,'Notion']);
  const open=c.receipts.next[0];
  const d=await today({do:'sort',month:c.receipts.month,token:open.token,use:'사업',always:true});
  assert.equal(d.receipts.count,1);
  assert.equal((await today(d.undo)).receipts.count,3);
});

test('다음 달 전망은 받기로 한 돈과 예정 지출을 견주고, 지난달 정리는 새 달 열흘 동안만 낸다',async t=>{
  const {state,today,add,call}=fixture(t,new Date(2026,11,16,9));
  assert.equal((await today()).empty,true);
  await add('S11','매출','4700000','2026-11-10',{due:'2026-11-10'});
  await add('P11','입금','4700000','2026-11-10');
  await add('C11','비용','2140000','2026-11-12',{ref:'비용11'});
  await add('S12','매출','4100000','2026-12-10',{due:'2026-12-10'});
  await add('P12','입금','4100000','2026-12-10');
  await add('C12','비용','2140000','2026-12-12',{ref:'비용12'});
  await add('S13','매출','350000','2026-12-14',{due:'2027-01-12'});
  assert.ok((await call('plan',{id:'월세',date:'2027-01-05',currency:'KRW',amount:'750000'})).ok);
  const a=await today();
  assert.deepEqual([a.ahead.month,a.ahead.incoming,a.ahead.outgoing,a.ahead.change,a.ahead.receivables,a.ahead.plans],['2027-01','350000','750000','-400000',1,1]);
  assert.equal(a.close,null);assert.equal(a.vat,null);
  state.now=new Date(2027,0,2,9);
  const b=await today();
  assert.deepEqual([b.close.month,b.close.before,b.close.now.spend,b.close.prior.spend],['2026-12','2026-11','2140000','2140000']);
  assert.equal(Number(b.close.now.cashLeft)-Number(b.close.prior.cashLeft),Number(b.close.delta.cashLeft));
  // 그달 장부에 적은 거래 수(매출 둘, 입금, 비용)
  assert.equal(b.close.booked,4);
  state.now=new Date(2027,0,11,9);
  assert.equal((await today()).close,null);
});

test('부가세 자료는 신고 기간에만 여섯 달을 더하고, 개인 결제를 뺀 두 파일을 만든다',async t=>{
  const {state,today,add,append}=fixture(t,new Date(2026,6,10,9));
  await add('S07','매출','1000000','2026-07-03',{due:'2026-07-03'});
  state.now=new Date(2026,11,20,9);
  await add('S12','매출','2000000','2026-12-20',{due:'2026-12-31'});
  await append(['v1','OpenAI','openai.com',29000,'2026-08-09'],['v2','Notion','notion.so',13500,'2026-12-03']);
  let r=(await today()).receipts;
  assert.equal((await today({do:'sort',month:r.month,token:r.first.token,use:'개인'})).receipts,null);
  assert.equal((await today({do:'packVat',key:'2026H2'})).ok,false);
  state.now=new Date(2027,0,4,9);
  const {vat}=await today();
  assert.deepEqual([vat.key,vat.from,vat.to,vat.deadline],['2026H2','2026-07','2026-12','2027-01-25']);
  assert.deepEqual([vat.sales,vat.spend,vat.salesCount,vat.receiptCount,vat.personal,vat.unsorted],['3000000','29000',2,1,1,1]);
  state.opened=[];
  const made=await today({do:'packVat',key:'2026H2'});
  assert.equal(made.ok,true);assert.equal(made.opened,true);assert.equal(made.unread,undefined);assert.equal(made.vat.key,'2026H2');
  const [dir]=state.opened;
  assert.equal(path.basename(dir),'부가세_2026_하반기');
  // 폴더를 열지 못했을 때 알려 줄 수 있게 만든 폴더의 이름만 함께 준다(경로는 주지 않는다)
  assert.equal(made.packed,'부가세_2026_하반기');
  assert.deepEqual(fs.readdirSync(dir).sort(),[...made.files].sort());
  const receipts=fs.readFileSync(path.join(dir,made.files[1]),'utf8');
  assert.match(receipts,/"2026-08-09","OpenAI","결제","KRW","29000","확인 필요"/);
  assert.doesNotMatch(receipts,/Notion/);
  assert.match(fs.readFileSync(path.join(dir,made.files[0]),'utf8'),/"2000000"/);
  // 두 파일 모두 BOM으로 시작해 한글 Excel에서 바로 열린다
  for(const f of made.files)assert.equal(fs.readFileSync(path.join(dir,f),'utf8').charCodeAt(0),0xfeff,f);
  await today({do:'packVat',key:'2026H2'});
  assert.equal(path.basename(state.opened[1]),'부가세_2026_하반기_2');
  // 둘째 파일을 쓰다 막히면 반만 든 폴더를 남기지 않는다
  const write=fs.writeFileSync;let n=0;
  fs.writeFileSync=(...a)=>{if(++n===2)throw Error('가득 참');return write(...a);};
  try{assert.equal((await today({do:'packVat',key:'2026H2'})).ok,false);}finally{fs.writeFileSync=write;}
  assert.equal(n,2);
  assert.deepEqual(fs.readdirSync(path.dirname(dir)).sort(),['부가세_2026_하반기','부가세_2026_하반기_2']);
});

test('부가세 마감은 그달 25일이고 주말이면 다음 월요일이다',()=>{
  assert.equal(vatSeason('2026-12-16'),null);
  assert.equal(vatSeason('2027-01-25').deadline,'2027-01-25');
  assert.equal(vatSeason('2027-01-26'),null);
  assert.deepEqual((({key,from,to,deadline})=>({key,from,to,deadline}))(vatSeason('2027-07-26')),{key:'2027H1',from:'2027-01',to:'2027-06',deadline:'2027-07-26'});
});

test('다른 계정의 요청과 모르는 일은 받지 않는다',async t=>{
  const {state,today,add,call}=fixture(t);
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'});
  assert.equal((await call('today',{},'b')).code,'AUTH_CHANGED');
  assert.equal((await today({do:'toString'})).ok,false);
  state.owner='b';state.generation++;
  assert.equal((await today()).empty,true);
});

/* 장부 한 달치의 모양만 흉내 낸다. 나눠 읽는 사이의 일과 지난 달의 오류는 실제 장부로 만들기 어렵다 */
const fakeBook=(today,month,{error=false,personal=0,spend='1000',conflicts=0,currency='KRW',sales='0',entries=[],checks=[]}={})=>({ok:true,today,month,issues:[],entries,scan:{errors:[]},
  flow:{source:error?'error':'ready',rows:error?[]:[{currency,sales,net:'0',spend,cashLeft:'0',count:1,personalCount:personal,unknownCount:0,conflicts,checks}]}});

test('신고 기간의 한 달이라도 지출을 읽지 못하면 합계를 내지 않는다',async()=>{
  const run=(_a,{month='2027-01'}={})=>fakeBook('2027-01-04',month,{error:month==='2026-08'});
  const r=await readToday(run);
  assert.equal(r.vat,null);assert.equal(r.broken,true);assert.equal(r.close,null);
});

test('나눠 읽는 사이에 장부가 적히면 처음부터 다시 읽어 앞뒤가 섞이지 않는다',async()=>{
  let writes=0,personal=0,reads=0;
  const run=(_a,{month='2027-01'}={})=>{reads++;if(month==='2026-08'&&reads<8){writes++;personal=1;}return fakeBook('2027-01-04',month,{personal});};
  const r=await readToday(run,()=>writes);
  assert.equal(r.vat.personal,6,'여섯 달 모두 적은 뒤의 장부다');
  // 계속 적혀도 끝없이 되풀이하지 않는다
  let always=0;
  const busy=setInterval(()=>always++,0);
  try{assert.ok((await readToday((_a,{month='2027-01'}={})=>fakeBook('2027-01-04',month),()=>always)).vat);}finally{clearInterval(busy);}
});

test('겹쳐 보이는 영수증이 남으면 쓴 돈의 합을 내지 않고, 다른 통화만 있어도 자료 줄은 선다',async()=>{
  const held=await readToday((_a,{month='2027-01'}={})=>fakeBook('2027-01-04',month,month==='2026-09'?{spend:null,conflicts:2}:{}));
  assert.deepEqual([held.vat.spend,held.vat.conflicts],[null,2]);
  const check=use=>({use,choice:'반영',date:'2026-09-01',amount:'10.00',kind:'결제',token:use,tag:''});
  const usd=await readToday((_a,{month='2027-01'}={})=>fakeBook('2027-01-04',month,{currency:'USD',...(month==='2026-09'?{entries:[{type:'매출',currency:'USD'}],checks:[check('사업'),check('개인')]}:{})}));
  assert.deepEqual([usd.vat.foreign,usd.vat.sales,usd.vat.spend],[2,'0','0']);
  // 둘 가운데 장부에 다른 통화로 적은 거래는 하나다(나머지는 영수증)
  assert.equal(usd.vat.foreignBooked,1);
});

test('적은 뒤에 다시 읽지 못하면 실패라고 하지 않고 다시 읽으라고 답한다',async t=>{
  let broken=false;
  const {today,add,call}=fixture(t,undefined,{readRows:(...a)=>{if(broken)throw Error('읽기 막힘');return readToday(...a);}});
  await add('S01','매출','300000','2026-12-01',{due:'2026-12-13'});
  broken=true;
  assert.equal((await today()).ok,false,'읽기만 하던 부탁은 실패다');
  const r=await today({do:'received',ref:'K01',amount:'300000',due:'2026-12-13'});
  assert.deepEqual([r.ok,r.again,r.undo?.do],[true,true,'unreceive'],r.message);
  broken=false;
  assert.equal((await call('snapshot')).entries.filter(e=>e.type==='입금').length,1);
  assert.equal((await today(r.undo)).due.length,1);
});

test('잔금은 모두 기한 차례로 주고, 오늘 같은 금액을 이미 받았으면 또 적지 않는다',async t=>{
  const {today,add,call}=fixture(t);
  for(const [id,due] of [['S05','2026-12-01'],['S01','2026-12-13'],['S04','2026-12-02'],['S02','2026-12-12'],['S03','2026-12-03']])await add(id,'매출','100000','2026-11-30',{due});
  assert.deepEqual((await today()).due.map(d=>d.ref),['K05','K04','K03','K02','K01']);
  await add('S09','매출','200000','2026-11-30',{due:'2026-12-01'});await add('P09','입금','100000','2026-12-16');
  const half=(await today()).due.find(d=>d.ref==='K09');
  assert.deepEqual([half.amount,half.twice],['100000',true]);
  assert.match((await today({do:'received',ref:'K09',amount:'100000',due:'2026-12-01'})).message,/이미 있습니다/);
  assert.equal((await call('snapshot')).entries.filter(e=>e.ref==='K09'&&e.type==='입금').length,1);
});

test('다음 달 챙길 돈은 보름부터 주고, 빈 원화 행이 다른 통화의 전망을 가리지 않는다',async()=>{
  const book=day=>()=>({...fakeBook(day,'2026-12'),management:{forecast:{month:'2027-01',rows:[
    {currency:'KRW',receivableCount:0,planCount:0,change:null,reason:'확인'},{currency:'USD',receivableCount:0,planCount:1,fixedCount:0,incoming:'0',outgoing:'20.00',change:'-20.00'}]}}});
  assert.equal((await readToday(book('2026-12-14'))).ahead,null);
  assert.equal((await readToday(book('2026-12-15'))).ahead.currency,'USD');
});

test('깎아 준 돈이 겹쳐 적혔으면 신고 자료에 확인할 거래 수를 함께 준다',async t=>{
  const {today,add,state}=fixture(t,new Date(2026,11,20,9));
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'});await add('S02','매출','90000','2026-12-01',{due:'2026-12-13'});
  for(const id of ['P01','P02'])await add(id,'입금','90000','2026-12-03',{ref:'K02'});
  state.now=new Date(2027,0,4,9);
  // 입금이 겹친 것은 매출 금액을 바꾸지 않는다
  let r=await today();
  assert.deepEqual([r.vat.doubts,r.close.doubts],[0,1]);
  // 한 번만 깎아 준 건의 입금이 겹친 것도 매출은 그대로다
  await add('C09','감액','10000','2026-12-06',{ref:'K02'});
  assert.equal((await today()).vat.doubts,0);
  for(const id of ['C01','C02'])assert.ok((await add(id,'감액','50000','2026-12-05',{ref:'K01'})).ok);
  r=await today();
  assert.deepEqual([r.vat.doubts,r.vat.sales,r.close.doubts],[1,null,2]);
});

test('읽기만 해서는 장부 파일이 바뀌지 않고, 폴더를 열지 못해도 만든 파일은 만든 것이다',async t=>{
  const {today,add,state}=fixture(t,new Date(2026,11,20,9),{openPath:async()=>{throw Error('탐색기 없음');}});
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'});
  const find=dir=>fs.readdirSync(dir,{withFileTypes:true,recursive:true}).filter(d=>d.name==='revenue.sqlite').map(d=>path.join(d.parentPath,d.name))[0];
  state.now=new Date(2027,0,4,9);
  await today();
  const book=find(state.root),was=fs.statSync(book).mtimeMs;
  await today();await today();
  assert.equal(fs.statSync(book).mtimeMs,was,'읽기가 파일을 건드리면 나눠 읽기가 늘 처음부터 다시 돈다');
  const made=await today({do:'packVat',key:'2026H2'});
  assert.deepEqual([made.ok,made.opened,made.files.length],[true,false,2]);
});

test('간이과세자로 적으면 부가세 줄은 1월에만 지난해 열두 달로 서고, 되돌리면 여섯 달로 돌아온다',async t=>{
  assert.equal(vatSeason('2027-07-05','simple'),null);
  // 간이과세자의 7월에는 잘못 골랐을 때 되돌릴 확인 줄만 준다
  const july=await readToday(()=>({...fakeBook('2027-07-05','2027-07'),taxKind:'simple'}));
  assert.deepEqual(july.vat,{key:'2027H1',kind:'simple',deadline:'2027-07-26',rest:true});
  const {state,today,add,call}=fixture(t,new Date(2026,1,10,9));
  await add('S02','매출','1000000','2026-02-03',{due:'2026-02-03'});
  state.now=new Date(2027,0,4,9);
  const normal=await today({do:'taxKind',kind:'normal'});
  assert.equal(normal.vat,null,'하반기에는 거래가 없다');
  const r=await today({do:'taxKind',kind:'simple'});
  assert.deepEqual([r.vat.key,r.vat.kind,r.vat.from,r.vat.to,r.vat.sales],['2026Y','simple','2026-01','2026-12','1000000']);
  assert.deepEqual(r.undo,{do:'taxKind',kind:'normal'});
  // 다른 설정을 저장해도 남는다
  assert.ok((await call('settings',{auto:false,leadDays:5})).ok);
  state.opened=[];
  const made=await today({do:'packVat',key:'2026Y'});
  assert.equal(made.ok,true);assert.equal(path.basename(state.opened[0]),'부가세_2026_한해');
  assert.match(fs.readFileSync(path.join(state.opened[0],made.files[0]),'utf8'),/2026-02-03/);
  assert.equal((await today({do:'taxKind',kind:'아무거나'})).ok,false);
  assert.equal((await today(r.undo)).vat,null);
});

test('읽는 동안 장부가 계속 바뀌면 섞인 금액을 주지 않고 읽지 못했다고 한다',async()=>{
  let n=0;
  await assert.rejects(readToday((_a,{month='2027-01'}={})=>fakeBook('2027-01-04',month),()=>++n),/바뀌는 중/);
});

test('입금이 겹쳐 적힌 건은 남은 돈이 틀릴 수 있어 확인이 먼저고, 여기서 받았다고 적지 않는다',async t=>{
  const {today,add}=fixture(t);
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'});
  for(const id of ['P01','P02'])assert.ok((await add(id,'입금','200000','2026-12-02',{ref:'K01'})).ok);
  const [d]=(await today()).due;
  assert.deepEqual([d.amount,d.doubt],['100000','twin']);
  // 비용이 겹친 것은 받을 돈을 바꾸지 않는다
  await add('S02','매출','300000','2026-12-01',{due:'2026-12-12'});
  for(const id of ['X01','X02'])assert.ok((await add(id,'비용','9000','2026-12-02',{ref:'K02'})).ok);
  assert.equal((await today()).due.find(x=>x.ref==='K02').doubt,undefined);
  // 돌려준 돈을 깎아 준 것인지 정하지 않았으면 그것부터 정한다
  await add('S03','매출','500000','2026-12-01',{due:'2026-12-11'});await add('P03','입금','300000','2026-12-02');await add('R03','반환','100000','2026-12-05');
  const back=(await today()).due.find(x=>x.ref==='K03');
  assert.equal(back.doubt,'reopened');
  assert.match((await today({do:'received',ref:'K03',amount:back.amount,due:back.due})).message,/깎아 준 것인지/);
  assert.match((await today({do:'received',ref:'K01',amount:'100000',due:'2026-12-13'})).message,/겹쳐 있습니다/);
});

test('받은 돈을 돌려주고 깎아 준 것인지 정하지 않은 건은 남은 돈 전부가 그 몫이어도 확인 줄로 서고, 장부에 남은 돈 전부를 함께 준다',async t=>{
  const {today,add}=fixture(t);
  // 다 받은 뒤 일부를 돌려준 건. 남은 돈 전부가 정하지 않은 몫이라 장부는 기한 줄을 내지 않는다
  await add('S01','매출','1000000','2026-12-01',{due:'2026-12-10'});await add('P01','입금','1000000','2026-12-02');await add('R01','반환','100000','2026-12-05');
  // 일부만 받고 돌려준 건. 정한 몫(200,000원)과 정하지 않은 몫(100,000원)이 함께 있다
  await add('S02','매출','500000','2026-12-01',{due:'2026-12-11'});await add('P02','입금','300000','2026-12-02');await add('R02','반환','100000','2026-12-05');
  // 기한이 멀리 남은 건은 알림 날수 안에 들 때까지 서지 않는다
  await add('S03','매출','400000','2026-12-01',{due:'2027-02-01'});await add('P03','입금','400000','2026-12-02');await add('R03','반환','50000','2026-12-05');
  const r=await today();
  assert.deepEqual(r.due.map(d=>[d.ref,d.amount,d.left,d.doubt,d.late]),[['K01','100000','100000','reopened',true],['K02','200000','300000','reopened',true]]);
  assert.match((await today({do:'received',ref:'K01',amount:'100000',due:'2026-12-10'})).message,/깎아 준 것인지/);
});

test('아직 못 받은 건은 기한이 먼 것까지 모두 주고, 나갈 돈이나 과세 유형이 바뀌면 표(mark)가 달라진다',async t=>{
  const {today,add,call}=fixture(t);
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-17'});await add('P01','입금','200000','2026-12-02');
  await add('S02','매출','90000','2026-12-01',{due:'2027-03-20'});
  // 돌려준 돈을 정하지 않은 건은 장부에 남은 돈 전부다. 다른 통화와 다 받은 건은 들지 않는다
  await add('S03','매출','400000','2026-12-01',{due:'2027-02-01'});await add('P03','입금','400000','2026-12-02');await add('R03','반환','50000','2026-12-05');
  await add('S04','매출','900','2026-12-01',{due:'2027-02-01',currency:'USD'});await add('S05','매출','70000','2026-12-01',{due:'2027-02-01'});await add('P05','입금','70000','2026-12-02');
  const first=await today();
  assert.deepEqual(first.due.map(d=>d.ref),['K01']);
  assert.deepEqual(first.owing.map(d=>[d.ref,d.amount,d.sale,d.on,d.due]),[['K01','300000','500000','2026-12-01','2026-12-17'],['K03','50000','400000','2026-12-01','2027-02-01'],['K02','90000','90000','2026-12-01','2027-03-20']]);
  const marks=[first.mark,(await today()).mark];
  assert.equal((await call('plan',{id:'의자',date:'2027-01-25',currency:'KRW',amount:'20000'})).ok,true);marks.push((await today()).mark);
  assert.equal((await today({do:'taxKind',kind:'simple'})).ok,true);marks.push((await today()).mark);
  assert.deepEqual([marks[0]===marks[1],new Set(marks).size],[true,3]);
  // 아주 많아도 자르지 않는다. 기한이 가까운 건이 빠지면 세금 장부가 같은 돈을 한 번 더 말한다
  const lots=await readToday(()=>({today:'2026-12-15',month:'2026-12',entries:[],issues:[],settled:[],scan:{errors:[]},flow:{rows:[]},waiting:Array.from({length:600},(_,i)=>({ref:'K'+i,currency:'KRW',amount:'1',sale:'1',on:'2026-12-10',due:i===7?'2027-02-10':'2027-03-31'}))}));
  assert.deepEqual([lots.owing.length,lots.owing[0].ref],[600,'K7']);
});

test('매출 폴더에 읽지 못한 파일이 있으면 금액 대신 그 파일만 알리고, 고쳐 다시 점검하면 줄이 돌아온다',async t=>{
  const {state,today,add,call}=fixture(t);
  await add('S01','매출','500000','2026-12-01',{due:'2026-12-13'});const {mark}=await today();
  assert.ok((await call('folder')).ok);
  const bad=path.join(state.opened.pop(),'잘못.csv');
  fs.writeFileSync(bad,'아무 글,아무 글\r\n1,2\r\n');
  await call('scan');
  const r=await today();
  assert.deepEqual([r.ok,r.broken,r.due.length,r.unreadCount],[true,false,0,1]);
  assert.match(r.unread[0],/잘못\.csv/);
  // 금액은 말하지 않아도, 나갈 돈이 바뀐 것은 세금 장부가 알게 한다
  assert.equal(r.mark,mark);assert.equal((await call('plan',{id:'의자',date:'2027-01-25',currency:'KRW',amount:'20000'})).ok,true);const later=await today();assert.deepEqual([later.unreadCount,later.mark===mark],[1,false]);
  fs.rmSync(bad);await call('scan');
  assert.equal((await today()).due.length,1);
});

test('신고 기간 첫 달에만 정하지 않은 환불이 있어도 매출 합계를 주지 않는다(장부의 문제 목록은 달과 상관없이 같다)',async t=>{
  const {state,today,add,call}=fixture(t,new Date(2026,6,20,9));
  await add('S01','매출','1000000','2026-07-03',{due:'2026-07-10'});await add('P01','입금','1000000','2026-07-04');await add('R01','반환','100000','2026-07-08');
  state.now=new Date(2026,11,20,9);
  await add('S02','매출','300000','2026-12-20',{due:'2026-12-31'});
  state.now=new Date(2027,0,4,9);
  const july=await call('snapshot',{month:'2026-07',whole:true}),december=await call('snapshot',{month:'2026-12',whole:true});
  assert.ok(july.issues.some(i=>i.kind==='reopened'&&i.ref==='K01'));
  assert.deepEqual(december.issues,july.issues);
  assert.equal(july.flow.rows.find(r=>r.currency==='KRW').provisional,true);
  const {vat}=await today();
  assert.deepEqual([vat.doubts,vat.sales,vat.salesCount],[1,null,2]);
});

test('다 받은 건의 관리번호와 금액을 함께 주고, 남았거나 깎아 정해지지 않은 건은 주지 않는다',async t=>{
  const {today,add,call}=fixture(t);
  await add('S01','매출','600000','2026-12-01',{due:'2026-12-12'});await add('P01','입금','300000','2026-12-02');
  assert.deepEqual((await today()).paid,[]);
  const d=(await today()).due[0];
  assert.deepEqual((await today({do:'received',ref:'K01',amount:d.amount,due:d.due})).paid,[{ref:'K01',amount:'600000'}]);
  // 더 받은 건은 확인이 먼저라 주지 않는다
  await add('P11','입금','300000','2026-12-03',{ref:'K01'});
  await add('S02','매출','100000','2026-12-01',{due:'2026-12-12'});await add('P02','입금','100000','2026-12-05');
  await add('S03','매출','100000','2026-12-01',{due:'2026-12-12'});await add('P03','입금','100000','2026-12-05');await add('R03','반환','50000','2026-12-06');
  assert.deepEqual((await today()).paid.map(p=>p.ref),['K02']);
  assert.equal((await call('snapshot')).settled,undefined);
});
test('새 매출 없이 앞달 잔금만 받은 달도 지난달 정리를 준다',async t=>{
  const {state,today,add}=fixture(t,new Date(2026,11,20,9));
  await add('S01','매출','300000','2026-11-20',{due:'2026-12-05'});await add('P01','입금','300000','2026-12-04');
  state.now=new Date(2027,0,4,9);
  const {close}=await today();
  assert.deepEqual([close.month,close.now.net],['2026-12','300000']);
});

test('부가세 폴더의 이름 바꾸기가 백신이나 색인에 잠깐 막히면 다시 해 보고, 계속 막히면 반만 든 폴더를 남기지 않는다',async t=>{
  const {state,today,add,append}=fixture(t,new Date(2027,0,4,9));
  await add('S01','매출','1000000','2026-08-02',{due:'2026-08-30'});
  await append(['m1','OpenAI','openai.com',29000,'2026-08-09']);
  const rename=fs.renameSync;let n=0;
  fs.renameSync=(...a)=>{if(++n<=2)throw Object.assign(Error('쥐고 있음'),{code:'EPERM'});return rename(...a);};
  try{
    const made=await today({do:'packVat',key:'2026H2'});
    assert.equal(made.ok,true);assert.equal(n,3);
    assert.deepEqual(fs.readdirSync(state.opened.at(-1)).sort(),[...made.files].sort());
    n=-100;
    assert.equal((await today({do:'packVat',key:'2026H2'})).ok,false);
    const out=path.dirname(state.opened.at(-1));
    assert.deepEqual(fs.readdirSync(out).sort(),['부가세_2026_하반기']);
  }finally{fs.renameSync=rename;}
});

test('부가세 폴더의 이름 바꾸기를 기다리는 사이 계정이 바뀌면 앞 계정의 폴더를 열지 않는다',async t=>{
  const {state,today,add}=fixture(t,new Date(2027,0,4,9));
  await add('S01','매출','1000000','2026-08-02',{due:'2026-08-30'});
  state.opened=[];
  const rename=fs.renameSync;
  fs.renameSync=(...a)=>{if(state.owner!=='b'){state.owner='b';state.generation++;throw Object.assign(Error('쥐고 있음'),{code:'EBUSY'});}return rename(...a);};
  try{assert.equal((await today({do:'packVat',key:'2026H2'})).code,'AUTH_CHANGED');}finally{fs.renameSync=rename;}
  assert.deepEqual(state.opened,[]);
});
