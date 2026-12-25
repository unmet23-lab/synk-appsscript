'use strict';
// 이번 달 주문으로 받은 돈과 가게가 처음 해낸 날(src/solio-daily-marks.cjs), 그리고 오늘 카드에 함께 싣는 주문(src/solio-daily-brief.cjs의 jobs). 자료는 모두 합성이다
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {marks,hold,forget,both}=require('../src/solio-daily-marks.cjs');
const service=require('../src/solio-studio-service.cjs');
const flow=require('../src/solio-studio-flow.cjs');
const {shop}=require('./fixtures/solio-work-shop.cjs');
const at=day=>new Date(`${day}T10:00:00`).getTime(),TODAY='2026-12-22';
/* 고르게 섞는 난수(mulberry32). 나머지가 한쪽으로 쏠리는 식을 쓰면 한 번도 뽑히지 않는 일이 생긴다 */
const dice=n=>k=>{n=(n+0x6D2B79F5)>>>0;let z=n;z=Math.imul(z^(z>>>15),z|1);z^=z+Math.imul(z^(z>>>7),z|61);return ((z^(z>>>14))>>>0)%k;};
/* 실제 가게에 적는 견적 하나 */
const PLAIN={item:'치즈 케이크 1호',price:39000,count:1,date:'2026-12-28',time:'16:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:''};
const order=(id,day)=>({id,issuedAt:at(day)}),row=(id,more={})=>({id,sentAt:0,delivered:false,confirmed:false,paid:0,code:'',done:'',history:[],...more});
test('이번 달에 받은 돈만 더하고, 돌려준 돈은 빼며, 달이 바뀌면 다시 센다',()=>{
  const data={orders:[],daily:{receipts:[{date:'2026-12-02',delta:20000},{date:'2026-12-20',delta:22000},{date:'2026-12-21',delta:-5000},{date:'2026-11-30',delta:90000},{date:'2026-12-03',delta:'10'}]}};
  assert.equal(marks(data,[],TODAY).got,37000);
  assert.equal(marks(data,[],'2027-01-02').got,0);
  assert.equal(marks({orders:[],daily:{receipts:[{date:'2026-12-02',delta:-100}]}},[],TODAY).got,0,'돌려준 돈만 있어도 0보다 작지 않다');
  assert.deepEqual(marks({orders:[],daily:{}},[],TODAY),{got:0,firsts:{},did:{}});
});
test('잔고 기준일 앞의 기록을 정리해도 이번 달에 받은 돈은 줄지 않는다. 달이 바뀌면 다시 센다',()=>{
  const {modify}=require('../src/solio-daily-finance.cjs'),data={orders:[],daily:{receipts:[['2026-11-30',90000],['2026-12-02',20000],['2026-12-09',-5000],['2026-12-15',7000]].map(([date,delta])=>({date,delta}))}};
  const got=today=>marks(data,[],today).got,tidy=(date,today)=>{for(const op of ['balance','clearOld'])modify({today},data,{op,date,balance:50000,approved:true});return got(today);};
  assert.equal(got(TODAY),22000);
  assert.deepEqual(['2026-12-10','2026-12-10','2026-12-16'].map(d=>tidy(d,TODAY)),[22000,22000,22000],'이어서 두 번 정리해도, 정리할 것이 없어도 그대로다');
  data.daily.receipts.push({date:'2026-12-20',delta:3000},{date:'2027-01-03',delta:40000},{date:'2027-01-08',delta:1000});
  assert.deepEqual([got(TODAY),got('2027-01-09')],[25000,41000]);
  assert.deepEqual([tidy('2027-01-05','2027-01-09'),data.daily.receipts.length],[41000,1],'달을 넘겨 정리하면 그달에 받은 돈만 남긴다');
});
test('처음 해낸 날은 기록에 있는 것만 센다. 단골은 같은 손님의 두 번째 예약, 열 번째는 확정한 주문으로 센다',()=>{
  const orders=[order('a','2026-12-01'),order('b','2026-12-05'),order('c','2026-12-09')];
  const rows=[row('a',{sentAt:at('2026-12-02'),confirmed:true,code:'단골 01',paid:10000,history:[{op:'payment',date:'2026-12-03',before:null,after:10000}],delivered:true,done:'2026-12-04'}),
    row('b',{sentAt:at('2026-12-06'),confirmed:true,code:'단골 01'}),row('c',{sentAt:at('2026-12-10'),paid:0,history:[{op:'payment',date:'2026-12-09',before:null,after:0}]})];
  assert.deepEqual(marks({orders,daily:{}},rows,TODAY).firsts,{quote:'2026-12-02',hand:'2026-12-04',paid:'2026-12-03',back:'2026-12-05'});
  assert.deepEqual(marks({orders,daily:{}},[row('c',{sentAt:0})],TODAY).firsts,{},'보내지 않은 견적과 0원은 해낸 일이 아니다');
  const many=Array.from({length:11},(_,i)=>order('n'+i,`2026-12-${String(i+1).padStart(2,'0')}`));
  assert.equal(marks({orders:many,daily:{}},many.map(o=>row(o.id,{confirmed:true})),TODAY).firsts.ten,'2026-12-10');
});
test('일마다의 셈: 건넨 횟수와, 오늘 적은 받은 돈과, 오늘 보내고 확정한 때만 센다. 취소한 주문과 예전에 다 건넨 주문은 싣지 않는다',()=>{
  const now=at(TODAY),old=at('2026-12-15'),did=(more,o={},daily={})=>marks({orders:[{...order('a','2026-12-01'),...o}],daily},[row('a',more)],TODAY).did;
  const part={date:'2026-12-21',qty:[1]},gave=ms=>({op:'deliver',before:null,after:TODAY,at:ms,date:TODAY}),paid=(before,after,ms=now,op='payment')=>({op,before,after,at:ms,date:TODAY});
  assert.deepEqual([did({sentAt:now}),did({sentAt:old})],[{'send:a':now},{}]);
  assert.deepEqual(did({parts:[part]}),{'hand:a':1},'나눠 건넨 것은 어제 날짜로 적었어도 센다');
  assert.deepEqual(did({parts:[part,part],delivered:true,history:[gave(now)]}),{'hand:a':3});
  assert.deepEqual([did({delivered:true,history:[gave(old)]}),did({parts:[part],delivered:true,closed:{date:TODAY}})],[{},{}],'예전에 다 건넸거나, 남은 것을 하지 않기로 닫았다');
  assert.deepEqual(did({history:[paid(null,20000,old),paid(20000,42000,now,'deposit')]}),{'money:a':22000});
  assert.deepEqual([did({history:[paid(null,20000),paid(20000,0,now,'correct')]}),did({history:[paid(null,0)]})],[{'money:a':0},{'money:a':0}],'0원으로 고쳤거나, 나눠 받기를 정했을 뿐이다');
  const fix=[paid(null,20000,old),paid(20000,0,now,'correct')];
  assert.deepEqual([did({history:fix}),did({history:[...fix,paid(0,20000,now,'deposit')]}),did({history:fix},{cancelled:true}),did({history:[fix[0]]})],[{'money:a':-20000},{'money:a':0},{},{}],'앞서 잘못 적은 돈을 오늘 바로잡고 다시 받았다');
  assert.deepEqual(did({history:[paid(null,20000),{op:'refundPart',before:20000,after:5000,at:now,date:TODAY}]}),{'money:a':20000},'돌려드려도 받은 것은 받은 것이다');
  assert.deepEqual([did({confirmed:true},{confirmedAt:now}),did({confirmed:true,changes:[{at:now}]},{confirmedAt:old}),did({confirmed:true},{confirmedAt:old})],[{'book:a':now},{'book:a':now},{}]);
  assert.deepEqual([did({sentAt:old,follow:'done'}),did({sentAt:old,follow:'skip'})],[{'quiet:a':1},{}]);
  assert.deepEqual(did({sentAt:now,parts:[part],history:[paid(null,20000)]},{cancelled:true}),{});
  assert.deepEqual(did({},{},{routine:[{id:'r',last:TODAY},{id:'x',last:'2026-12-15'},{id:'y'}],finance:{events:[{actual:true},{},{actual:true}]}}),{'job:r':1,'cash:cash':2});
});
test('일부를 먼저 건넨 주문은 처음 건넨 그날로 센다. 남은 것을 하지 않기로 한 날은 건넨 날이 아니다',()=>{
  const orders=[order('a','2026-12-01')],parts=[{date:'2026-12-05',qty:[2]},{date:'2026-12-09',qty:[1]}],hand=more=>marks({orders,daily:{}},[row('a',{confirmed:true,...more})],TODAY).firsts.hand;
  assert.equal(hand({parts,delivered:true,done:'2026-12-09'}),'2026-12-05');
  assert.equal(hand({parts:parts.slice(0,1),delivered:true,done:'2026-12-15',closed:{date:'2026-12-15'}}),'2026-12-05');
  assert.equal(hand({parts:parts.slice(0,1)}),undefined,'다 건네거나 닫기 전에는 아직이다');
});
test('받았다가 모두 돌려드린 주문도 받은 날로 센다. 잘못 적은 입금을 0원으로 고치면 세지 않는다',()=>{
  const orders=[order('a','2026-12-01')],got={op:'payment',date:'2026-12-03',before:null,after:10000},paid=more=>marks({orders,daily:{}},[row('a',{confirmed:true,paid:0,...more})],TODAY).firsts.paid;
  assert.equal(paid({returns:[{date:'2026-12-08',amount:10000}],history:[got,{op:'refundPart',date:'2026-12-08',before:10000,after:0}]}),'2026-12-03');
  assert.equal(paid({closed:{date:'2026-12-08',refund:10000},history:[got,{op:'closeRest',date:'2026-12-08',before:10000,after:0}]}),'2026-12-03');
  assert.equal(paid({history:[got,{op:'correct',date:'2026-12-08',before:10000,after:0}]}),undefined);
});
test('주문을 지워 정리해도 처음 해낸 날과 센 수를 잃지 않는다. 남길 것이 없으면 아무것도 적지 않는다',()=>{
  const orders=Array.from({length:9},(_,i)=>order('n'+i,`2026-12-0${i+1}`)),rows=orders.map((o,i)=>row(o.id,{confirmed:true,sentAt:at(`2026-12-0${i+1}`)}));
  const kept=hold({orders,daily:{}},rows,'n0',true);
  assert.deepEqual(kept,{quote:'2026-12-01',books:['2026-12-01']});
  const left=orders.slice(1),more=[...left,order('m1','2026-12-20'),order('m2','2026-12-21')],data={orders:more,daily:{firsts:kept}};
  assert.deepEqual(marks(data,more.map(o=>row(o.id,{confirmed:true})),TODAY).firsts,{quote:'2026-12-01',ten:'2026-12-20'},'지운 하나까지 세어 열 번째다');
  assert.equal(hold({orders:[order('x','2026-12-01')],daily:{}},[row('x')],'x',true),null);
  for(const broken of [{quote:'아무 말',books:'많이',codes:['표']},{books:[1,null,'어제'],codes:{표:7}},{quote:'2026-02-30',back:'2026-13-01'},[],'글',7])assert.deepEqual(marks({orders:[],daily:{firsts:broken}},[],TODAY).firsts,{},'깨진 기록은 세지 않는다');
});
test('없는 날짜가 섞여 있어도 열 번째 주문을 앞당겨 세지 않는다',()=>{
  const orders=Array.from({length:9},(_,i)=>order('n'+i,`2026-12-0${i+1}`)),ten=books=>marks({orders,daily:{firsts:{books}}},orders.map(o=>row(o.id,{confirmed:true})),TODAY).firsts.ten;
  assert.deepEqual([ten(['2026-02-30']),ten(['2026-02-28'])],[undefined,'2026-12-09']);
});
test('등록할 수 있는 손님 250명의 주문을 모두 지워도 다시 온 손님을 알아본다. 무관한 주문을 먼저 지워도 다시 주문한 날은 그대로다',()=>{
  let firsts=null;
  for(let i=0;i<250;i++)firsts=hold({orders:[order('n','2026-11-01')],daily:{firsts}},[row('n',{confirmed:true,code:'손님 '+i})],'n',true);
  const orders=[order('a','2026-12-08'),order('b','2026-12-09')],rows=[row('a',{confirmed:true,code:'손님 0'}),row('b',{confirmed:true,code:'새 손님'})],left=id=>orders.filter(o=>o.id!==id),seen=(list,f)=>marks({orders:list,daily:{firsts:f}},rows.filter(r=>list.some(o=>o.id===r.id)),TODAY).firsts.back;
  assert.deepEqual([Object.keys(firsts.codes).length,seen(orders,firsts)],[250,'2026-12-08']);
  for(const id of ['a','b'])assert.equal(seen(left(id),hold({orders,daily:{firsts}},rows,id,true)),'2026-12-08',`${id}를 먼저 지운다`);
  // 답을 기다리던 견적이 확정되어도 알아본다
  assert.equal(seen(left('b'),hold({orders,daily:{firsts}},[row('a',{code:'손님 0'}),rows[1]],'b',true)),'2026-12-08');
});
test('손님을 지우면 그 손님의 표도 지운다. 같은 이름을 새 손님에게 써도 앞 손님과 섞이지 않고, 이미 다시 주문한 날은 남는다',()=>{
  const old=hold({orders:[order('a','2026-12-01')],daily:{}},[row('a',{confirmed:true,code:'단골 01'})],'a',true),b=[order('b','2026-12-20')],mine=row('b',{confirmed:true,code:'단골 01'}),left=forget({orders:[],daily:{firsts:old}},[],'단골 01');
  assert.deepEqual([Object.keys(old.codes).length,left],[1,{books:['2026-12-01']}]);
  assert.deepEqual(marks({orders:b,daily:{firsts:left}},[mine],TODAY).firsts,{},'이름만 같은 새 손님의 첫 주문이다');
  // 지운 주문과 남은 주문 사이에서 났든, 남은 주문끼리 났든 다시 주문한 날은 해낸 일이다
  assert.deepEqual(forget({orders:b,daily:{firsts:old}},[mine],'단골 01'),{back:'2026-12-20',books:['2026-12-01']});
  const two=[...b,order('c','2026-12-10')];
  assert.deepEqual(forget({orders:two,daily:{}},[mine,row('c',{confirmed:true,code:'단골 01'})],'단골 01'),{back:'2026-12-20'});
  // 다른 손님의 표는 그대로 두고, 장부에 남아 있는 다른 손님의 날은 박아 두지 않는다
  assert.deepEqual(forget({orders:two,daily:{firsts:old}},two.map(o=>row(o.id,{confirmed:true,code:'단골 02'})),'단골 03'),old);
  assert.equal(forget({orders:b,daily:{}},[mine],'단골 01'),null);
});
test('주문을 아무 차례로 적고, 보내고, 바꾸고, 고치고, 지워도 처음 해낸 날은 지우지 않은 장부와 같다',()=>{
  const dayAt=n=>new Date(Date.UTC(2026,9,1+n)).toISOString().slice(0,10),low=(days,i=0)=>days.filter(Boolean).sort()[i],did={};
  for(let turn=1;turn<=60;turn++){
    const pick=dice(turn*7919),gone=[],sends=[],backs=[];let clock=0,id=0,live=[],firsts=null;
    const data=()=>({orders:live.map(x=>({id:x.id,issuedAt:at(x.made),...(x.booked?{confirmedAt:at(x.booked)}:{})})),daily:{firsts}}),rows=()=>live.map(x=>row(x.id,{sentAt:x.sent?at(x.sent):0,confirmed:x.ok,code:x.code,delivered:!!x.done,done:x.done,history:x.history}));
    // 지우지 않은 장부에서 처음부터 센 답. sends는 기록이 갈려 사라진 보낸 날, backs는 지운 손님이 다시 주문했던 날이다
    const twice=list=>low(list.map(x=>x.booked),1),took=x=>x.history.slice(x.history.findLastIndex(h=>!h.after)+1).filter(h=>h.after>(h.before??0)).map(h=>h.date);
    const want=()=>{const all=[...gone,...live],ok=all.filter(x=>x.ok),people=Object.values(Object.groupBy(ok.filter(x=>x.code),x=>x.code));
      return Object.fromEntries(Object.entries({quote:low([...sends,...all.map(x=>x.sent)]),hand:low(all.map(x=>x.done)),paid:low(all.flatMap(took)),back:low([...backs,...people.map(twice)]),ten:low(ok.map(x=>x.booked),9)}).filter(([,v])=>v));};
    for(let i=0;i<220;i++){
      if(!pick(3))clock++;
      const now=dayAt(clock),x=live[pick(live.length||1)],open=x&&!x.ok&&!x.off,held=x?.ok&&!x.done,name='손님 '+pick(9);
      const act=!x||live.length<4?'적기':live.length>30?'지우기':['적기','적기','적기','보내기','보내기','확정','확정','손님','손님','취소','받기','받기','건네기','지우기','갈기','갈기','손님 지우기'][pick(17)];
      if(act==='적기')live.push({id:'n'+id++,made:now,sent:'',ok:false,booked:'',code:'',off:false,done:'',history:[]});
      else if(act==='보내기'&&open&&!x.sent)x.sent=now;
      else if(act==='확정'&&open)Object.assign(x,{ok:true,booked:now});
      else if(act==='손님'&&!x.off)x.code=pick(5)?name:'';
      // 취소를 되돌리면 확정한 예약으로 돌아온다
      else if(act==='취소'&&(held||x.off))Object.assign(x,{ok:!x.ok,off:x.ok});
      else if(act==='받기'&&x.ok){const before=x.history.at(-1)?.after??null,after=pick(3)?(before||0)+1000:0;x.history=[...x.history,{op:after?'deposit':before===null?'payment':'correct',date:now,before,after}];}
      else if(act==='건네기'&&held)x.done=now;
      else if(act==='지우기'){firsts=hold(data(),rows(),x.id,true);live=live.filter(y=>y!==x);gone.push(x);}
      // 확정한 주문을 바꾼 조건으로 갈아 끼우거나, 확정하기 전의 견적을 다시 만들면 보낸 기록이 사라진다
      else if(act==='갈기'&&(held||open)){firsts=hold(data(),rows(),x.id,false);sends.push(x.sent);x.sent='';if(open)x.made=now;}
      else if(act==='손님 지우기'){firsts=forget(data(),rows(),name);const own=[...gone,...live].filter(y=>y.code===name);backs.push(twice(own.filter(y=>y.ok)));for(const y of own)y.code='';}
      else continue;
      did[act]=(did[act]||0)+1;
      assert.deepEqual(marks(data(),rows(),TODAY).firsts,want(),`${turn}번째 장부의 ${i}번째 일(${act})`);
    }
  }
  assert.ok(Object.keys(did).length===10&&Object.values(did).every(n=>n>100),'한 번도 하지 않은 일이 없다: '+JSON.stringify(did));
});
test('주문은 없고 처음 해낸 날만 남은 폴더로 다른 자리의 주문을 옮겨 오면 두 자리의 날을 합친다',async()=>{
  const id=i=>i.toString(16).padStart(16,'0'),input={item:'케이크',count:1,price:10000,amount:10000,date:'2026-12-28',time:'10:00',terms:'',image:'',rush:false,rate:0},ctx={today:TODAY,nowHHmm:'09:00',tables:{},state:{},canon:{}},now=at(TODAY);
  const person=c=>Object.keys(hold({orders:[order('n','2026-11-01')],daily:{}},[row('n',{confirmed:true,code:c})],'n',true).codes)[0],old={quote:'2026-11-03',books:['2026-11-03'],codes:{[person('단골')]:'2026-11-03'}},mine={paid:'2026-12-01',codes:{[person('단골')]:'2026-12-01'},books:['2026-12-01']};
  const want={quote:'2026-11-03',paid:'2026-12-01',back:'2026-12-01',books:['2026-11-03','2026-12-01'],codes:{[person('단골')]:'2026-11-03'}};
  assert.deepEqual([both(old,mine),both(mine,old),both(null,{books:'깨짐'})],[want,want,null]);
  for(const count of [1,125]){
    const orders=Array.from({length:count},(_,i)=>({...input,id:id(i),version:1,issuedAt:at('2026-12-01')})),shops=()=>({A:{orders:[],rules:[],daily:{firsts:old}}}),from=flow.pack({orders,rules:[],daily:{firsts:mine}});
    assert.equal(Object.hasOwn(from,'packed'),count>1);
    const doc={folder:{stamp:'A'},studio:{version:3,lessons:[],shops:{...shops(),B:from}}},{shop,elsewhere:[seen]}=service.view(ctx,doc,now),open=d=>flow.unpack(d.studio.shops.A,3);
    await service.handle({current:{ctx},doc,now,payload:{cmd:'bring',value:{key:seen.key,approved:true},shop},guard(){},verify:async()=>{},save:async()=>{}});
    assert.deepEqual([open(doc).orders.length,open(doc).daily.firsts],[count,want]);
    const first={folder:null,studio:{version:3,lessons:[],shops:{...shops(),unlinked:from}}};
    service.adopt(first,{stamp:'A'});
    assert.deepEqual([open(first).orders.length,open(first).daily.firsts,first.studio.shops.unlinked],[count,want,undefined]);
  }
  // 폴더 없이 해낸 날만 남아 있어도 처음 연결한 폴더로 따라온다
  const alone={folder:null,studio:{version:3,lessons:[],shops:{unlinked:{orders:[],rules:[],daily:{firsts:mine}}}}};
  service.adopt(alone,{stamp:'A'});
  assert.deepEqual([alone.studio.shops.A.daily.firsts,alone.studio.shops.unlinked],[mine,undefined]);
});
test('남아 있는 주문의 날은 챙기지 않는다. 다른 주문을 지운 뒤에 잘못 적은 입금을 고치면 받은 날도 함께 걷힌다',()=>{
  const orders=[order('a','2026-12-01'),order('b','2026-12-02')],got={op:'payment',date:'2026-12-20',before:null,after:10000},a=more=>row('a',{confirmed:true,sentAt:at('2026-12-01'),...more}),b=row('b',{sentAt:at('2026-12-02')});
  const kept=hold({orders,daily:{}},[a({paid:10000,history:[got]}),b],'b',true),left={orders:orders.slice(0,1),daily:{firsts:kept}};
  assert.deepEqual(kept,{quote:'2026-12-02'});
  assert.deepEqual(marks(left,[a({paid:10000,history:[got]})],TODAY).firsts,{quote:'2026-12-01',paid:'2026-12-20'});
  assert.deepEqual(marks(left,[a({paid:0,history:[got,{op:'correct',date:'2026-12-21',before:10000,after:0}]})],TODAY).firsts,{quote:'2026-12-01'});
  // 바꾼 조건으로 갈아 끼울 때는 지워질 보낸 날만 챙긴다
  assert.deepEqual(hold({orders,daily:{}},[a({paid:10000,history:[got],code:'단골 01'}),b],'a',false),{quote:'2026-12-01'});
});
test('0원으로 고친 뒤에 다시 받은 돈은 다시 받은 날로 센다',()=>{
  const history=[{op:'payment',date:'2026-12-20',before:0,after:10000},{op:'correct',date:'2026-12-21',before:10000,after:0},{op:'deposit',date:'2026-12-23',before:0,after:10000}],paid=h=>marks({orders:[order('a','2026-12-01')],daily:{}},[row('a',{confirmed:true,paid:10000,history:h})],TODAY).firsts.paid;
  assert.equal(paid(history),'2026-12-23');
  assert.equal(paid([history[0],{op:'correct',date:'2026-12-21',before:10000,after:4000},{op:'deposit',date:'2026-12-23',before:4000,after:10000}]),'2026-12-20','덜 받은 것으로 고친 돈은 그날 받은 것이 맞다');
});
test('지운 주문이 몇 건이든 열 번째 주문과 다시 주문한 날은 지우기 전과 같은 날이다. 손님 코드는 남기지 않는다',()=>{
  const day=i=>`2026-12-${String(i+1).padStart(2,'0')}`,seed=Array.from({length:14},(_,i)=>order('n'+i,day(i))),name=i=>'손님 '+(i%5===3?3:i),base=marks({orders:seed,daily:{}},seed.map((o,i)=>row(o.id,{confirmed:true,code:name(i)})),TODAY).firsts;
  assert.deepEqual(base,{back:day(8),ten:day(9)});
  // 어느 차례로 지워도, 다 지워도 같다
  for(const turn of [[9,10,0,3,8,13,1,2,4,5,6,7,11,12],[13,8,3,12,11,10,9,7,6,5,4,2,1,0],[3,13,8,0,1,2,4,5,6,7,9,10,11,12]]){
    let orders=seed.slice(),firsts;
    for(const i of turn){
      const rows=orders.map(o=>row(o.id,{confirmed:true,code:name(+o.id.slice(1))}));
      firsts=hold({orders,daily:{firsts}},rows,'n'+i,true);orders=orders.filter(o=>o.id!=='n'+i);
      assert.deepEqual(marks({orders,daily:{firsts}},rows.filter(r=>r.id!=='n'+i),TODAY).firsts,base,`${turn} 가운데 ${i}`);
    }
    assert.deepEqual([firsts.books.length,JSON.stringify(firsts).includes('손님')],[10,false]);
  }
  // 첫 주문을 지운 뒤에 온 두 번째 주문
  const first=[order('a','2026-12-01')],left=hold({orders:first,daily:{}},[row('a',{confirmed:true,code:'단골 01'})],'a',true);
  assert.deepEqual([Object.keys(left),left.books,Object.values(left.codes)],[['books','codes'],['2026-12-01'],['2026-12-01']]);
  const next=[order('b','2026-12-08'),order('c','2026-12-15')],seen=[row('b',{confirmed:true,code:'처음 온 손님'}),row('c',{confirmed:true,code:'단골 01'})];
  assert.deepEqual(marks({orders:next,daily:{firsts:left}},seen,TODAY).firsts,{back:'2026-12-15'});
  assert.equal(hold({orders:next,daily:{firsts:left}},seen,'c',true).back,'2026-12-15');
});
test('실제 가게: 다시 주문한 날은 견적을 만든 날이 아니라 예약을 확정한 날이다. 조건을 바꿔도 처음 확정한 날 그대로다',async t=>{
  const s=shop('marks-day',{});t.after(()=>s.done());
  s.on('2026-12-10');await s.studio('open');
  const key=o=>({id:o.id,version:o.version,approved:true}),edit=(o,v)=>s.daily('ledger',{...key(o),...v}),firsts=async()=>(await s.api.snapshot()).data.marks.firsts;
  const make=async(price,more={})=>(await s.studio('issue',{item:'치즈 케이크 1호',price,count:1,date:'2026-12-28',time:'16:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:'',...more})).model.orders;
  await s.daily('ledger',{op:'customer',code:'단골 01',memo:'',edit:false});
  const [a]=await make(39000);await s.studio('accept',{...key(a),manual:true,paymentChecked:true});await edit(a,{op:'link',code:'단골 01'});
  s.on('2026-12-12');
  const b=(await make(39000,{time:'11:00'})).find(o=>o.id!==a.id);
  s.on('2026-12-16');
  await s.studio('accept',{...key(b),manual:true,paymentChecked:true});await edit(b,{op:'link',code:'단골 01'});
  assert.equal((await firsts()).back,'2026-12-16');
  s.on('2026-12-18');
  const change=(await make(39000,{id:b.id,version:b.version,amend:true,replace:true,time:'12:00'})).find(o=>o.id===b.id).pending;
  s.on('2026-12-19');
  await s.studio('accept',{id:b.id,version:change.version,approved:true,manual:true,paymentChecked:true});
  assert.equal((await firsts()).back,'2026-12-16');
});
test('실제 가게: 보낼 견적의 카드에는 견적 글에 드는 조건만 더 실린다',async t=>{
  const s=shop('marks-lines',{});t.after(()=>s.done());
  s.on(TODAY,9);await s.studio('open');
  await s.studio('issue',{item:'치즈 케이크 1호',price:39000,count:1,date:'2026-12-28',time:'16:00',terms:'상온 두 시간',image:'',rush:true,rate:10,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:'',extras:[{item:'배달',price:5000,count:1,fee:true}]});
  const [job]=(await s.api.snapshot()).data.cards.find(c=>c.id.startsWith('day-send-')).jobs;
  assert.deepEqual([job.terms,job.rush,job.rate,job.lines],['상온 두 시간',true,10,[{item:'치즈 케이크 1호',price:39000,count:1,fee:false},{item:'배달',price:5000,count:1,fee:true}]]);
  assert.deepEqual(Object.keys(job).filter(k=>!['id','version','item','count','kinds','date','time','amount','paid','due','payments','claim','step','money','can','done','left','parts','delivered','confirmed','sentAt','mail','draft','terms','rush','rate','lines','tier'].includes(k)),[]);
  await s.studio('issue',{item:'쿠키 세트',price:20000,count:2,date:'2026-12-29',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:'10개 이상 18,000원 / 정상가 20,000원 / 적용 단가 20,000원',tier:{regular:20000,sale:18000,min:10}});
  const jobs=(await s.api.snapshot()).data.cards.find(c=>c.id.startsWith('day-send-')).jobs;
  assert.deepEqual(jobs.map(j=>j.tier),[undefined,{min:10,sale:18000}],'여러 개를 사면 깎아 주기로 한 약속도 싣는다');
});
test('실제 가게: 장부를 사본으로 되돌리면 처음 해낸 날도 그때 모습으로 돌아온다',async t=>{
  const s=shop('marks-back',{});t.after(()=>s.done());
  s.on(TODAY,9);await s.studio('open');
  const key=o=>({id:o.id,version:o.version,approved:true}),firsts=async()=>(await s.api.snapshot()).data.marks.firsts;
  const list=async()=>(await s.daily('ledger',{op:'backups'})).response.snapshots,restore=x=>s.daily('ledger',{op:'restore',snapshot:x.id,digest:x.digest,approved:true});
  const {model}=await s.studio('issue',{item:'치즈 케이크 1호',price:39000,count:1,date:'2026-12-28',time:'16:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:''}),o=model.orders[0];
  await s.daily('ledger',{...key(o),op:'sent'});
  const [before]=await list();
  await s.studio('remove',{...key(o),confirmed:false,change:false});
  assert.deepEqual(await firsts(),{quote:TODAY},'지워도 보낸 날은 남는다');
  await restore(before);
  assert.deepEqual(await firsts(),{},'보내기 바로 앞으로 돌아가면 보낸 날도 없다');
  await restore((await list())[0]);
  assert.deepEqual(await firsts(),{quote:TODAY},'되돌리기 바로 앞의 사본에는 지운 뒤에 남긴 날이 그대로 있다');
});
test('실제 가게: 지운 주문을 사본으로 되살렸다가 다시 지워도 한 주문을 두 번 세지 않는다',async t=>{
  const s=shop('marks-twice',{});t.after(()=>s.done());
  s.on(TODAY,9);await s.studio('open');await s.daily('ledger',{op:'customer',code:'단골 01',memo:'',edit:false});
  const o=(await s.studio('issue',PLAIN)).model.orders[0],key={id:o.id,version:o.version,approved:true},firsts=async()=>(await s.api.snapshot()).data.marks.firsts;
  await s.studio('accept',{...key,manual:true,paymentChecked:true});await s.daily('ledger',{...key,op:'link',code:'단골 01'});
  await s.daily('ledger',{op:'backupNow'});
  for(let i=0;i<2;i++){
    await s.studio('remove',{...key,confirmed:true,change:false});
    assert.deepEqual([(await s.studio('open')).model.orders.length,await firsts()],[0,{}],'주문 하나로는 다시 온 손님도 열 번째도 없다');
    if(i)break;
    const x=(await s.daily('ledger',{op:'backups'})).response.snapshots.find(x=>x.orders===1)??(await s.daily('ledger',{op:'backups'})).response.snapshots[0];
    await s.daily('ledger',{op:'restore',snapshot:x.id,digest:x.digest,approved:true});
    assert.deepEqual([(await s.studio('open')).model.orders.length,await firsts()],[1,{}]);
  }
});
test('실제 가게: 보낸 견적의 조건을 바꿔 다시 만들어도 처음 보낸 날은 그대로다. 다시 보낸 날로 늦어지지 않는다',async t=>{
  const s=shop('marks-again',{});t.after(()=>s.done());
  s.on('2026-12-10');await s.studio('open');
  const firsts=async()=>(await s.api.snapshot()).data.marks.firsts,send=o=>s.daily('ledger',{id:o.id,version:o.version,approved:true,op:'sent'});
  let o=(await s.studio('issue',PLAIN)).model.orders[0];
  // 보내기 전에 다시 만든 견적은 보낸 적이 없다
  o=(await s.studio('issue',{...PLAIN,id:o.id,version:o.version,time:'15:00'})).model.orders[0];
  assert.deepEqual(await firsts(),{});
  await send(o);assert.deepEqual(await firsts(),{quote:'2026-12-10'});
  s.on('2026-12-12');
  o=(await s.studio('issue',{...PLAIN,id:o.id,version:o.version,time:'17:00'})).model.orders[0];
  assert.deepEqual(await firsts(),{quote:'2026-12-10'},'다시 만든 견적을 아직 보내지 않았어도 앞서 보낸 날은 남는다');
  s.on('2026-12-14');const again=await send(o);
  assert.deepEqual(await firsts(),{quote:'2026-12-10'});
  await s.daily('ledger',{op:'undo',token:again.model.daily.ledger.undo.token});
  assert.deepEqual(await firsts(),{quote:'2026-12-10'},'다시 보낸 것을 되돌려도 처음 보낸 날은 남는다');
});
test('실제 가게: 손님을 지우면 저장한 자료에서 그 손님의 표도 사라지고, 같은 이름의 새 손님은 처음 온 손님이다',async t=>{
  const s=shop('marks-forget',{});t.after(()=>s.done());
  s.on('2026-12-10');await s.studio('open');
  const firsts=async()=>(await s.api.snapshot()).data.marks.firsts,person=()=>s.daily('ledger',{op:'customer',code:'단골 01',memo:'',edit:false}),drop=()=>s.daily('ledger',{op:'forget',code:'단골 01',approved:true});
  const book=async time=>{const {model}=await s.studio('issue',{...PLAIN,time}),o=model.orders.at(-1),key={id:o.id,version:o.version,approved:true};await s.studio('accept',{...key,manual:true,paymentChecked:true});await s.daily('ledger',{...key,op:'link',code:'단골 01'});return key;};
  // 지금 쓰는 장부만 본다. 되돌리려고 떠 둔 사본(SolioOpsBackups)은 그때 장부 그대로다
  const at=path.join(s.home,'SolioOps'),saved=()=>fs.readdirSync(at).map(f=>fs.readFileSync(path.join(at,f),'utf8')).join();
  await person();await s.studio('remove',{...await book('11:00'),confirmed:true,change:false});
  assert.match(saved(),/"codes":\{"[0-9a-f]{12}":"2026-12-10"\}/);
  await drop();assert.doesNotMatch(saved(),/"codes"/);
  s.on('2026-12-20');await person();const one=await book('12:00');
  assert.deepEqual(await firsts(),{},'이름만 같은 새 손님의 첫 주문이다');
  s.on('2026-12-21');await book('13:00');assert.deepEqual(await firsts(),{back:'2026-12-21'});
  await drop();assert.deepEqual(await firsts(),{back:'2026-12-21'},'다시 주문한 날은 손님을 지워도 남는다');
  await s.studio('remove',{...one,confirmed:true,change:false});assert.deepEqual(await firsts(),{back:'2026-12-21'});
});
test('실제 가게: 되돌리거나 고치는 일이 아니면 무엇을 해도 처음 해낸 날은 그대로고, 새로 생기는 날은 오늘뿐이다',async t=>{
  const s=shop('marks-walk',{});t.after(()=>s.done());
  const pick=dice(20261224),names=['단골 01','단골 02'],person=code=>s.daily('ledger',{op:'customer',code,memo:'',edit:false}),did={},seen=new Set();let day=1,slot=0,firsts={};
  const today=()=>`2026-12-${String(day).padStart(2,'0')}`,when=()=>({date:`2027-01-${String(4+(slot/8|0)%20).padStart(2,'0')}`,time:`${10+slot++%8}:00`});
  s.on(today());await s.studio('open');for(const code of names)await person(code);
  const open=o=>!o.confirmed&&!o.cancelled,held=o=>o.confirmed,any=()=>true,edit=(op,more)=>(o,key)=>s.daily('ledger',{...key,op,...more?.(o)}),accept=(key,more)=>s.studio('accept',{...key,...more,manual:true,paymentChecked:true});
  // 할 수 있는 주문과 하는 일. 뒤의 셋은 되돌리거나 고치는 일이라 그 날도 함께 걷힐 수 있다
  const acts={적기:[any,()=>s.studio('issue',{...PLAIN,...when()})],보내기:[open,edit('sent')],'다시 만들기':[open,o=>s.studio('issue',{...PLAIN,...when(),id:o.id,version:o.version})],확정:[open,(o,key)=>accept(key)],
    손님:[any,edit('link',()=>({code:names[pick(2)]}))],받기:[held,edit('deposit',()=>({amount:1000,due:'',received:today()}))],건네기:[held,edit('deliver',()=>({date:today(),rest:true}))],지우기:[any,(o,key)=>s.studio('remove',{...key,confirmed:!!o.confirmed,change:false})],
    갈기:[held,async(o,key)=>{const r=await s.studio('issue',{...PLAIN,...when(),id:o.id,version:o.version,amend:true,replace:true});return accept(key,{version:r.model.orders.find(x=>x.id===o.id).pending.version});}],
    '손님 지우기':[any,async()=>{const code=names[pick(2)],r=await s.daily('ledger',{op:'forget',code,approved:true});await person(code);return r;}],
    취소:[held,edit('cancel',()=>({refundChecked:true,refund:0}))],고치기:[held,edit('correct',()=>({paid:0,due:'',reason:'잘못 적음'}))],되돌리기:[any,async()=>{const {undo}=(await s.studio('open')).model.daily.ledger;return undo&&s.daily('ledger',{op:'undo',token:undo.token});}]};
  const back=['취소','고치기','되돌리기'],turn=['적기','적기','적기','적기','보내기','보내기','다시 만들기','확정','확정','확정','확정','확정','손님','손님','손님','받기','건네기','지우기','갈기','갈기','손님 지우기',...back];
  for(let i=0;i<150;i++){
    if(!pick(4)&&day<28)s.on(`2026-12-${String(++day).padStart(2,'0')}`);
    const {orders}=(await s.studio('open')).model,act=orders.length<3?'적기':turn[pick(turn.length)],fit=orders.filter(acts[act][0]),o=fit[pick(fit.length||1)];
    // 가게가 받아 주지 않은 일은 아무것도 바꾸지 않는다
    let done=false;if(o||act==='적기')try{done=await acts[act][1](o,o&&{id:o.id,version:o.version,approved:true});}catch{}
    const now=(await s.api.snapshot()).data.marks.firsts,note=`${i}번째 일(${act}) ${JSON.stringify([firsts,now])}`;
    if(done)did[act]=(did[act]||0)+1;else assert.deepEqual(now,firsts,note);
    // 앞서 있던 날은 그대로고, 새로 생긴 날은 오늘이다. 손님을 다시 이으면 다시 주문한 날은 이은 대로 바뀐다
    if(!back.includes(act))for(const k of Object.keys({...firsts,...now}))assert.ok(now[k]===(firsts[k]??today())||act==='손님'&&k==='back',note);
    firsts=now;for(const k of Object.keys(now))seen.add(k);
  }
  assert.ok(Object.keys(acts).every(k=>did[k])&&seen.size===5,'모든 일이 되었고 다섯 날이 다 나왔다: '+JSON.stringify([did,[...seen]]));
});
test('실제 가게: 보내고 받고 건넨 날이 오늘 자료에 실리고, 그 주문을 지워도 남는다. 되돌리면 함께 걷힌다',async t=>{
  const s=shop('marks',{});t.after(()=>s.done());
  s.on(TODAY,9);await s.studio('open');
  const key=o=>({id:o.id,version:o.version,approved:true}),edit=(o,v)=>s.daily('ledger',{...key(o),...v}),now=async()=>(await s.api.snapshot()).data;
  assert.deepEqual((await now()).marks,{got:0,firsts:{},did:{}});
  const {model}=await s.studio('issue',{item:'치즈 케이크 1호',price:39000,count:1,date:TODAY,time:'16:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'대화 입력',approved:true,checkedDifference:''}),o=model.orders[0];
  const sent=await edit(o,{op:'sent'});
  assert.deepEqual((await now()).marks.firsts,{quote:TODAY});
  await s.daily('ledger',{op:'undo',token:sent.model.daily.ledger.undo.token});
  assert.deepEqual((await now()).marks.firsts,{},'되돌리면 걷힌다');
  await edit(o,{op:'sent'});await s.studio('accept',{...key(o),manual:true,paymentChecked:true});
  await edit(o,{op:'payment',paid:39000,due:'',received:TODAY});
  let d=await now();
  assert.equal(d.marks.got,39000);
  // 오늘 카드에는 그 자리에서 끝낼 주문이 함께 실리고, 손님을 알아볼 말은 싣지 않는다
  const card=d.cards.find(c=>c.id.startsWith('day-hand-'));
  assert.deepEqual([card.jobs.length,card.jobs[0].id,card.jobs[0].can.includes('deliver')],[1,o.id,true]);
  assert.ok(!('code' in card.jobs[0])&&!('memo' in card.jobs[0])&&!('source' in card.jobs[0]));
  await edit(o,{op:'deliver',date:TODAY});
  const firsts={quote:TODAY,hand:TODAY,paid:TODAY};
  assert.deepEqual((await now()).marks.firsts,firsts);
  await s.studio('remove',{...key(o),confirmed:true,change:false});
  d=await now();
  assert.deepEqual([d.marks.firsts,(await s.studio('open')).model.orders.length],[firsts,0]);
});
