'use strict';
// 확정한 뒤에 견적과 달라지는 일: 일부만 먼저 건네기, 남은 것 하지 않기, 일부 돌려주기, 한 번에 받은 돈 나눠 적기,
// 재료 주문과 받기, 손님별 월말 정산. 돈을 보내거나 주문을 넣지 않는다. 사장님이 한 일을 적고 셈만 맞춘다
const {randomBytes}=require('node:crypto');
const {validDay}=require('./solio-order-shop.cjs');
const {hash}=require('./solio-ops-sources.cjs');
const {quantity,measure,unit:units}=require('./solio-studio-production.cjs');
const check=(ok,msg='적은 값과 최신 주문을 다시 확인해 주세요.')=>{if(!ok)throw Error(msg);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const won=n=>n.toLocaleString('ko-KR')+'원';
const day=d=>typeof d==='string'&&d>='2000-01-01'&&validDay(d);
const total=(list,f)=>list.reduce((n,x)=>n+f(x),0);
const flow=()=>require('./solio-studio-flow.cjs');
const rec=(data,o)=>flow().record(data,o);
const word=v=>typeof v==='string'&&!!v.trim()&&v.length<=80&&!/[<>]/.test(v)&&!require('./solio-studio-orders.cjs').contact(v);

// 품목마다 몇 개를 건넸고 몇 개가 남았나. 남은 것을 하지 않기로 한 주문(closed)은 건넨 것만 센다
function goods(o,r){
  return flow().goods(o).map(({item,count,price},i)=>{
    const sent=r.delivered&&!r.closed?count:total(r.parts||[],x=>x.qty[i]);
    check(Number.isSafeInteger(sent)&&sent>=0&&sent<=count,'건넨 수량 기록을 확인해 주세요.');
    return {item,count,price,left:count-sent};
  });
}
// 이 주문으로 실제로 만드는 것. 남은 것을 하지 않기로 했으면 건넨 만큼이다
const made=(o,r)=>r.closed?goods(o,r).map(({left,...g})=>({...g,count:g.count-left})).filter(g=>g.count):flow().goods(o);
// 일부를 먼저 건넨 주문의 남은 일. 남은 품목과 수량, 다음에 건네기로 한 때만 담는다
function remaining(o,r){
  if(!r.parts?.length||r.delivered)return o;
  const lines=goods(o,r).filter(g=>g.left).map(g=>({item:g.item,price:g.price,count:g.left}));
  return {...o,...r.nextVisit,item:lines[0].item,lines,count:total(lines,l=>l.count)};
}
// 날마다의 제작 한도에 넣을 수량. 건넨 부분은 건넨 날에(actual), 남은 것은 다음 약속에 센다. 건넨 시각은 알지 못한다
function schedule(o,r){
  if(!o.confirmed)return [o];
  if(!r.parts?.length)return [r.delivered&&r.done&&r.done!==o.date?{...o,date:r.done,time:''}:o];
  const visits=r.parts.map((x,i)=>({id:o.id+'-visit-'+i,date:x.date,time:'',count:total(x.qty,n=>n),confirmed:true,actual:true}));
  if(!r.delivered)visits.push(remaining(o,r));
  return visits;
}
// 돌려받은 수량의 값(급행료까지). 여러 번에 나눠 돌려드려도 반올림이 쌓이지 않게 언제나 모두 합쳐 셈한다
// 남은 수량의 단가가 바뀐 지점을 기준으로 앞서 건넨 수량의 값은 보존한다.
function portions(o,r,lines=made(o,r)){
  return lines.flatMap(l=>{
    let start=0,price=l.price;
    const rows=[];
    for(const x of r.residualChanges||[])if(x.item===l.item&&x.from<=l.count){
      if(start<x.from)rows.push({item:l.item,count:x.from-start,price});
      start=x.from;price=x.price;
    }
    if(start<l.count)rows.push({item:l.item,count:l.count-start,price});
    return rows;
  });
}
const gross=(o,lines)=>Math.round(total(lines,x=>x.count*x.price)*(100+(o.rate||0))/100);
function back(o,r,rows){
  return gross(o,rows.map(x=>({count:x.qty,price:x.unitPrice??flow().goods(o).find(y=>y.item===x.item).price})));
}
// 이번 환불(v)로 돌려드릴 수 있는 가장 큰 돈은 그 물건의 값이다. 앞서 덜 돌려드린 것은 그렇게 끝난 일이라 이번으로 넘기지 않는다.
// 급행료가 붙어 원 단위로 떨어지지 않으면 앞의 것까지 합친 값의 반올림 차이로 나눈다. 그래서 하나씩 모두 돌려드려도 끝전까지 맞는다
const backMost=(o,r,past,v)=>back(o,r,[...past,v])-back(o,r,past);
// 이 품목을 모두 n개까지 건넨 날
function given(o,r,item,n){
  const i=flow().goods(o).findIndex(l=>l.item===item);
  let sum=0;
  return (r.parts||[]).find(x=>(sum+=x.qty[i])>=n)?.date||r.done;
}
// 건넨 것 가운데 아직 돌려주지 않은 수량과 한 개의 값(급행료까지)
function returnable(o,r){
  const past=r.returns||[];
  return goods(o,r).flatMap(g=>{
    const {item}=g,split=r.residualChanges?.some(x=>x.item===item);
    let from=0;
    return portions(o,r,[{...g,count:g.count-g.left}]).map(({price,count})=>{
      const band=split?{from,unitPrice:price}:{};
      const qty=count-total(past.filter(x=>x.item===item&&x.from===band.from),x=>x.qty);
      from+=count;
      return {item,...band,qty,price:backMost(o,r,past,{item,...band,qty:1})};
    }).filter(g=>g.qty>0);
  });
}
function part(ctx,data,o,r,v,now){
  const g=goods(o,r);
  check(!r.delivered&&day(v.date)&&v.date<=ctx.today&&(!r.parts?.length||v.date>=r.parts.at(-1).date),'건넨 날을 앞서 건넨 날과 오늘 사이로 적어 주세요.');
  check(Array.isArray(v.qty)&&v.qty.length===g.length&&g.every((t,i)=>Number.isInteger(v.qty[i])&&v.qty[i]>=0&&v.qty[i]<=t.left),'건넨 수량을 남은 수량 안에서 적어 주세요.');
  check(v.qty.some(Boolean),'이번에 건넨 수량을 적어 주세요.');
  check(g.some((t,i)=>t.left>v.qty[i]),'남은 것을 모두 건넸으면 다 건넨 것으로 적어 주세요.');
  check(day(v.nextDate)&&v.nextDate>=v.date&&typeof v.nextTime==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.nextTime),'남은 것을 건넬 날짜와 시각을 적어 주세요.');
  const prior=r.nextVisit||o;
  (r.parts??=[]).push({date:v.date,qty:[...v.qty],at:now});
  r.nextVisit={date:v.nextDate,time:v.nextTime};
  if(prior.date===v.nextDate&&prior.time===v.nextTime)return;
  verifyVisit(ctx,data,o,r);
}
function verifyVisit(ctx,data,o,r){
  // 만들던 주문의 나머지라 준비시간은 새로 재지 않는다. 쉬는 날과 영업시간, 그날의 제작 한도만 본다
  const all=data.orders.flatMap(t=>schedule(t,o===t?r:rec(data,t)));
  const {reason}=require('./solio-studio-orders.cjs').availability(ctx,all,remaining(o,r),false,true);
  check(!reason,reason);
}
// 다 건넸다고 적거나(correct 아님) 건넨 날을 고칠 때, 나눠 건넨 기록의 마지막 줄도 함께 맞춘다
function editPart(ctx,data,o,r,v,now){
  const reason=typeof v.reason==='string'?v.reason.trim():'';
  check(v.approved===true&&o.confirmed&&!o.pending&&!r.delivered&&r.parts?.length&&!r.proposal,'진행 중인 부분 납품 주문을 확인하세요.');
  check(word(reason)&&!/[\p{Cc}\p{Cf}]/u.test(reason),'연락처를 빼고 고친 이유를 적어 주세요.');
  const edit={op:v.op,reason,at:now};
  if(v.op==='visit'){
    check(day(v.nextDate)&&v.nextDate>=ctx.today&&typeof v.nextTime==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.nextTime),'남은 약속의 날짜와 시각을 확인하세요.');
    check(v.nextDate!==r.nextVisit.date||v.nextTime!==r.nextVisit.time,'기존 약속과 같습니다.');
    edit.before=r.nextVisit;
    r.nextVisit=edit.after={date:v.nextDate,time:v.nextTime};
    verifyVisit(ctx,data,o,r);
  }else{
    const i=v.index;
    check(!r.returns?.length&&!r.residualChanges?.length&&Number.isInteger(i)&&i>=0&&i<r.parts.length,'이미 정산한 내용이나 바뀐 조건을 확인하세요.');
    check(day(v.date)&&v.date>=(r.parts[i-1]?.date||'2000-01-01')&&v.date<=(r.parts[i+1]?.date||ctx.today)&&v.date<=r.nextVisit.date,'앞뒤 전달일과 오늘, 다음 약속을 확인하세요.');
    check(Array.isArray(v.qty)&&v.qty.length===goods(o,r).length&&v.qty.every(q=>Number.isSafeInteger(q)&&q>=0)&&v.qty.some(Boolean),'건넨 수량을 확인하세요.');
    edit.index=i;
    edit.before=r.parts[i];
    r.parts[i]=edit.after={...r.parts[i],date:v.date,qty:[...v.qty]};
    check(JSON.stringify(edit.before)!==JSON.stringify(edit.after),'바뀐 내용이 없습니다.');
    check(goods(o,r).some(g=>g.left>0),'모두 건넸다면 나머지 납품으로 기록하세요.');
  }
  (r.partEdits??=[]).push(edit);
}
function finish(o,r,date,correct){
  if(!r.parts?.length)return;
  if(correct){
    check(!r.closed&&date>=r.parts.at(-2).date&&!r.returns?.length,'앞서 건넨 날보다 이르거나, 이미 정산을 마친 주문입니다.');
    r.parts.at(-1).date=date;
    return;
  }
  check(date>=r.parts.at(-1).date,'앞서 일부를 건넨 날보다 이른 날짜입니다.');
  // 늦게 적은 전달은 이미 적어 둔 환불보다 앞선 날일 수 있다
  if(r.returns)r.returns=r.returns.map(x=>({...x,afterDelivery:x.date>date}));
  r.parts.push({date,qty:goods(o,r).map(t=>t.left)});
  delete r.nextVisit;
}

// 같은 입금이나 환불을 두 번 적지 않게 번호로 가린다. 번호는 화면이 먼저 채워 둔다
function reference(d,raw,write=true){
  check(typeof raw==='string'&&/^[a-z0-9-]{1,40}$/i.test(raw),'번호는 영문, 숫자, 하이픈으로 40자까지 적어 주세요.');
  const ref=raw.toUpperCase();
  check(!(d.references||[]).includes(ref),'이미 적은 번호입니다. 같은 일을 두 번 적는 것이 아닌지 확인해 주세요.');
  if(write)(d.references??=[]).push(ref);
  return ref;
}
// 돈은 날짜 차례로만 적는다. 앞선 날의 환불을 빠뜨렸으면, 뒤의 것이 바로 앞에 적은 일일 때만 되돌리고 차례대로 적을 수 있다.
// 그 밖에는 마지막으로 돈이 오간 날로 적고 실제 날은 까닭에 남긴다
function dated(ctx,data,r,date){
  check(day(date)&&date<=ctx.today&&(!r.received||date>=r.received)&&(!data.daily.finance?.base||date>=data.daily.finance.base.date),
    '돌려드린 날은 마지막으로 돈을 받거나 돌려드린 날, 잔고 기준일보다 앞일 수 없습니다. 실제로 더 앞선 날이었다면 까닭에 그날을 적어 주세요.');
}
function post(ctx,data,o,r,{amount,date,op,ref,why},now){
  check(money(r.paid)&&money(amount)&&amount<=r.paid,'받은 돈과 돌려드린 돈을 확인해 주세요.');
  dated(ctx,data,r,date);
  const before=r.paid;
  if(amount){
    require('./solio-daily-ledger.cjs').cash(data.daily,o.id,date,-amount);
    r.received=date;
    r.paid-=amount;
  }
  r.history=[...(r.history||[]),{op,before,after:r.paid,date,at:now,reason:why,ref}];
  data.extended=true;
}
function settle(ctx,data,o,r,v,now){
  check(o.confirmed&&v.approved===true);
  check(!o.pending,'바꾸는 중인 조건이 있습니다. 변경안을 먼저 정한 뒤 적어 주세요.');
  check(word(v.reason),'까닭을 연락처 없이 80자 안으로 적어 주세요.');
  const why=v.reason.trim(),net=flow().worth(o,r);
  if(v.op==='closeRest'){
    check(!r.delivered&&r.parts?.length,'일부를 건넨 주문만 남은 것을 하지 않기로 할 수 있습니다.');
    check(money(r.paid),'받은 돈을 먼저 적어 주세요.');
    check(money(v.amount)&&v.amount<=net,'건넨 만큼 받기로 한 금액을 지금 주문 금액 안에서 적어 주세요.');
    check(v.refund===Math.max(0,r.paid-v.amount),'더 받은 돈을 돌려드렸는지 확인해 주세요.');
    if(r.plan)r.plan=flow().closed(o,r);
    post(ctx,data,o,r,{amount:v.refund,date:ctx.today,op:v.op,why},now);
    r.closed={date:ctx.today,amount:v.amount,refund:v.refund,reason:why};
    r.net=v.amount;r.done=ctx.today;r.delivered=true;delete r.nextVisit;
  }else{
    const line=returnable(o,r).find(l=>l.item===v.item&&l.from===v.from);
    check(line&&Number.isInteger(v.qty)&&v.qty>0&&v.qty<=line.qty,'실제로 건넨 수량 안에서 적어 주세요. 앞서 돌려드린 수량은 뺍니다.');
    const band=line.from==null?{}:{from:line.from,unitPrice:line.unitPrice};
    const past=r.returns||[],max=Math.min(net,backMost(o,r,past,{item:v.item,qty:v.qty,...band}));
    check(money(v.amount)&&v.amount>0&&v.amount<=max,'돌려드린 돈은 '+won(max)+'까지 적을 수 있습니다.');
    dated(ctx,data,r,v.date);
    // 앞서 적은 환불은 모두 이날까지의 것이라, 그것까지 합친 수량을 건넨 날과 견준다
    check(v.date>=given(o,r,v.item,(line.from??0)+total(past.filter(x=>x.item===v.item&&x.from===line.from),x=>x.qty)+v.qty),'돌려드린 날은 그 물건을 건넨 날 뒤여야 합니다.');
    const ref=reference(data.daily,v.ref);
    post(ctx,data,o,r,{amount:v.amount,date:v.date,op:v.op,ref,why},now);
    r.returns=[...(r.returns||[]),{...band,qty:v.qty,item:v.item,amount:v.amount,date:v.date,ref,reason:why,afterDelivery:!!r.delivered&&v.date>=r.done}];
    r.net=net-v.amount;
  }
  if(r.net===r.paid)r.due='';
}
// 값을 내린 변경안을 확정할 때, 새 금액보다 더 받은 돈을 실제로 돌려준 것까지 함께 적는다
function excess(ctx,data,o,r,v,amount,now){
  check(v.excess===amount&&v.refundChecked===true,'새 금액보다 '+won(amount)+' 더 받았습니다. 돌려드린 뒤에 확정해 주세요.');
  const ref=reference(data.daily,v.ref);
  post(ctx,data,o,r,{amount,date:ctx.today,op:'excess',ref,why:'바꾼 금액보다 더 받은 돈'},now);
}

// 이 주문이 매출로 서는 날과 금액. 다 건넨 날에 서고, 그 뒤에 돌려드린 돈은 돌려드린 날에 뺀다. 그래서 나중에 환불해도 이미 지나간 주와 달의 매출은 그대로다.
// 날로 갈라 매출을 세는 곳(월말 정산, 지난주, 이번 달 목표)은 모두 이것으로 센다
function sold(o,r){
  if(!r.delivered)return [];
  const later=(r.returns||[]).filter(x=>x.afterDelivery);
  return [{date:r.done,amount:flow().worth(o,r)+total(later,x=>x.amount)},...later.map(x=>({date:x.date,amount:-x.amount}))];
}

// 조건을 바꾸거나 취소하기 전에, 이미 쓴 돈에서 돌려받지 못하는 만큼을 견주어 본다. 위약금으로 매기지 않는다
function risk(input,amount){
  if(!input)return null;
  const {spent,recovered}=input;
  check(money(spent)&&money(recovered),'이미 쓴 돈과 돌려받을 수 있는 돈을 적어 주세요. 없으면 0입니다.');
  check(recovered<=spent,'돌려받을 수 있는 돈이 이미 쓴 돈보다 많습니다.');
  const cost=spent-recovered;
  return {cost,loss:Math.max(0,cost-amount)};
}
// 몇 개부터는 깎아 준다는 조건. 수량을 줄이면 원래 단가로 돌아간다
function tier(item,input,prior){
  const v=input===undefined?prior:input;
  if(v==null)return null;
  check(Number.isInteger(v.min)&&v.min>=2&&v.min<=999&&money(v.regular)&&v.regular<=1e9&&money(v.sale)&&v.sale>0&&v.sale<v.regular,
    '몇 개부터 깎아 줄지와 깎은 단가를 확인해 주세요. 깎은 단가는 원래 단가보다 낮아야 합니다.');
  return {item,min:v.min,regular:v.regular,sale:v.sale};
}
// 이 값으로 받으면 얼마가 남고, 바라는 시급을 채우려면 얼마를 받아야 하나
function forecast(v,amount){
  if(!v)return null;
  const {cost,minutes,hour}=v;
  check(money(cost)&&Number.isSafeInteger(minutes)&&minutes>0&&minutes<=600000&&money(hour)&&hour>0,'들어갈 비용과 걸릴 시간, 바라는 시급을 적어 주세요. 비용이 없으면 0입니다.');
  const target=Number(BigInt(cost)+(BigInt(hour)*BigInt(minutes)+59n)/60n);
  check(money(target),'셈한 금액이 견적 한도를 넘습니다.');
  return {target,margin:amount-cost,hourly:Math.round((amount-cost)*60/minutes),difference:amount-target};
}

// 한 손님이 여러 주문의 돈을 한 번에 보냈을 때. 주문마다 받은 돈으로 적되, 되돌릴 때는 모두 함께 돌아온다
function collect(ctx,data,v,now){
  const d=data.daily,ledger=require('./solio-daily-ledger.cjs');
  check(v.approved===true&&day(v.date)&&v.date<=ctx.today&&money(v.amount)&&v.amount>0&&d.customers?.some(c=>c.code===v.code),'손님과 받은 날, 받은 돈을 확인해 주세요.');
  check(Array.isArray(v.allocations)&&v.allocations.length>=2&&v.allocations.length<=120,'주문 두 건 이상에 나눠 주세요.');
  check(total(v.allocations,a=>a?.amount)===v.amount,'나눈 돈의 합계가 받은 돈과 다릅니다.');
  const ref=reference(d,v.ref,false),ids=new Set(),undo=[];
  for(const a of v.allocations){
    const o=data.orders.find(o=>o.id===a?.id&&o.version===a.version);
    check(o?.confirmed&&!o.cancelled&&!ids.has(o.id)&&money(a.amount)&&a.amount>0,'주문이 바뀌었거나 나눈 돈이 비었습니다. 다시 확인해 주세요.');
    const r=rec(data,o);
    check(r.code===v.code&&a.amount<=flow().worth(o,r)-(r.paid??0),'주문마다 받을 돈 안에서 나눠 주세요.');
    check(r.paid!=null||v.verifiedEmpty===true,'받은 돈을 아직 적지 않은 주문이 있습니다. 앞서 받은 돈이 없는지 확인해 주세요.');
    ids.add(o.id);
    const before=ledger.capture(data,o,v.date);
    ledger.modify(ctx,data,{op:'deposit',id:o.id,version:o.version,approved:true,amount:a.amount,received:v.date,due:r.due||''},now);
    rec(data,o).history.at(-1).ref=ref;
    ledger.keep(data,o,v.op,before,now);
    undo.push(d.undo);
  }
  reference(d,v.ref);
  const [first,...rest]=undo;
  d.undo={...first,rest};
  data.extended=true;
  return {message:ids.size+'건에 '+won(v.amount)+'을 나눠 적었습니다.'};
}

// 재고표에 적힌 이 재료의 양(작은 단위). 재료표는 g, 재고표는 kg일 수 있으니 단위를 바꿔서 견준다
function inventory(ctx,item,u){
  const all=(ctx.tables.재고||[]).filter(r=>r.재료===item),[kind,times]=measure(all[0]?.단위),n=all.length===1&&kind===measure(u)[0]?quantity(all[0].현재고):null;
  return n==null?null:n*times;
}
// 재료 주문: ordered(주문함) → shipping(오는 중) → received(받음, 재고표에 아직 안 적음) → posted(재고표에 적음). 재고표는 고치지 않는다
function stock(ctx,data,v,now){
  const d=data.daily,list=d.purchases||[],prior=structuredClone(list);
  check(v.approved===true&&typeof v.ref==='string'&&/^[a-z0-9-]{1,40}$/i.test(v.ref),'번호는 영문, 숫자, 하이픈으로 40자까지 적어 주세요.');
  const ref=v.ref.toUpperCase(),next=structuredClone(list),row=next.find(x=>x.ref===ref);
  let message='재료 기록을 고쳤습니다.';
  if(v.op==='buy'){
    const {item,unit,qty,eta}=v;
    check(!row,'이미 적은 번호입니다.');
    check(word(item)&&word(unit)&&quantity(qty)>0n,'재료와 수량, 단위를 확인해 주세요.');
    check(day(eta)&&eta>=ctx.today,'받기로 한 날을 오늘이나 그 뒤로 적어 주세요.');
    check(inventory(ctx,item,unit)!=null,'재고표에서 이 재료의 이름과 단위를 먼저 확인해 주세요.');
    next.push({ref,item,unit,qty,eta,date:ctx.today,state:'ordered'});
    message='주문한 재료로 적었습니다. 준비일까지 도착할 수량만 반영합니다.';
  }else{
    check(row,'주문한 재료를 찾지 못했습니다.');
    if(v.op==='ship'&&row.state==='ordered')row.state='shipping';
    else if(v.op==='voidBuy'&&['ordered','shipping'].includes(row.state)){
      row.state=row.batches?.length?(quantity(row.unposted)>0n?'received':'posted'):'cancelled';
      if(row.batches?.length){row.cancelledQty=row.left;row.left='0';data.cycle=true;}
      message='받지 않은 재료 주문을 취소한 것으로 적었습니다.';
    }else if(v.op==='batch'&&['ordered','shipping'].includes(row.state)){
      const have=inventory(ctx,row.item,row.unit),received=quantity(v.qty),bad=quantity(v.bad);
      const left=quantity(row.left??row.qty),prior=quantity(row.unposted||'0');
      check(have!=null&&typeof v.posted==='boolean'&&v.seq===(row.batches?.length||0),'재고와 이번 입고 차례를 다시 확인하세요.');
      check(received>0n&&received<=left&&bad!=null&&bad<=received,'도착한 양과 그중 불량인 양을 확인하세요.');
      check(!prior||String(have)===row.stock&&!v.posted,'먼저 받은 재료를 재고표에 옮긴 뒤 대조해 주세요.');
      (row.batches??=[]).push({date:ctx.today,qty:v.qty,bad:v.bad,posted:v.posted});
      row.left=units(left-received);
      row.usable=units(quantity(row.usable||'0')+received-bad);
      row.defects=units(quantity(row.defects||'0')+bad);
      row.unposted=units(prior+(v.posted?0n:received-bad));
      row.stock=String(have);
      row.received=ctx.today;
      row.state=received<left?'shipping':quantity(row.unposted)?'received':'posted';
      message='사용 가능 '+row.usable+row.unit+', 불량 '+row.defects+row.unit+', 아직 받지 않은 양 '+row.left+row.unit+'입니다.';
      data.cycle=true;
    }else if(v.op==='reconcile'&&row.batches?.length&&quantity(row.unposted)>0n){
      check(inventory(ctx,row.item,row.unit)!=null,'재고표를 다시 확인하세요.');
      row.unposted='0';
      if(row.state==='received')row.state='posted';
      message='이제 재고표에 적힌 수만 봅니다.';
      data.cycle=true;
    }
    else if(v.op==='receive'&&['ordered','shipping'].includes(row.state)){
      check(!row.batches?.length,'이미 나눠 받은 발주입니다. 이번에 받은 수량을 적어 주세요.');
      const have=inventory(ctx,row.item,row.unit);
      check(have!=null&&typeof v.posted==='boolean','재고표에서 이 재료의 이름과 단위를 먼저 확인해 주세요.');
      row.received=ctx.today;
      row.state=v.posted?'posted':'received';
      row.stock=String(have);
      message=v.posted?'받은 것으로 적었습니다.':'받은 만큼 재고에 더해 셈합니다. 재고표에 옮겨 적은 뒤 알려 주세요.';
    }else if(v.op==='reconcile'&&row.state==='received'){row.state='posted';message='이제 재고표에 적힌 수만 봅니다.';}
    else check(false,'이미 정리한 재료 주문입니다.');
  }
  d.purchases=next;
  d.undo={token:randomBytes(8).toString('hex'),op:v.op,at:now,purchases:prior,after:hash(JSON.stringify(next))};
  data.extended=true;
  return {message};
}
// 이미 주문한 재료의 양(작은 단위). 오는 중인 것(incoming)은 입고 예정일을 따지고, 받았지만 재고표에 아직 적지 않은 것(received)은 가진 것으로 센다.
// have는 지금 재고표에 적힌 양(작은 단위)이다. 받은 뒤에 이 양이 바뀌었으면 옮겨 적은 것인지 알 수 없어 셈하지 않고 묻는다.
// 0.6.31까지는 재고표에 적힌 수를 단위 없이 base에 남겼으므로, 그 기록은 raw(적힌 수 그대로)와 견준다
function supplies(data,name,small,have,raw,arrivals){
  let incoming=0n,received=0n;
  for(const row of data?.daily?.purchases||[]){
    if(row.item!==name||['posted','cancelled'].includes(row.state))continue;
    const [kind,times]=measure(row.unit);
    if(kind!==small||row.state==='received'&&(row.stock==null?String(raw)!==row.base:String(have)!==row.stock))return null;
    if(row.batches?.length){
      const add=quantity(row.unposted);
      if(add&&String(have)!==row.stock)return null;
      received+=add*times;
      const qty=quantity(row.left)*times;
      incoming+=qty;
      if(qty)arrivals?.push({date:row.eta,qty});
    }else if(row.state==='received')received+=quantity(row.qty)*times;
    else{
      const qty=quantity(row.qty)*times;
      incoming+=qty;
      arrivals?.push({date:row.eta,qty});
    }
  }
  return {incoming,received};
}

// 한 손님과 한 달을 마감한 셈. 건넨 날에 팔린 것으로, 돈은 오간 날에 센다. 빠진 기록이 있으면 합계를 지어내지 않는다
function monthEnd(data,v,items){
  const {code,month}=v;
  check(data.daily.customers?.some(c=>c.code===code)&&typeof month==='string'&&/^\d{4}-\d{2}$/.test(month)&&day(month+'-01'),'손님과 달을 골라 주세요.');
  const missing=new Set();
  let opening=0n,sales=0n,paid=0n,refund=0n,correction=0n;
  let orderId;
  function entry(date,kind,value,item,reason){
    if(!day(date)||!Number.isSafeInteger(value)){missing.add(item);return;}
    if(!value||date.slice(0,7)>month)return;
    if(date.slice(0,7)===month)items?.push({id:orderId,date,kind,value,item,...(reason?{reason}:{})});
    const n=BigInt(value);
    if(date.slice(0,7)<month)opening+=kind==='sale'?n:-n;
    else if(kind==='sale')sales+=n;
    else if(kind==='correct')correction+=n;
    else if(n<0n)refund-=n;
    else paid+=n;
  }
  for(const o of data.orders){
    const r=rec(data,o),item=flow().title(o);
    orderId=o.id;
    if(r.code!==code||!o.confirmed&&!o.cancelled)continue;
    const history=(r.history||[]).filter(h=>['deposit','payment','correct','closeRest','refundPart','excess','creditUse'].includes(h.op));
    // 예약일은 거래월이 아니다. 다음 달 새로 온 주문이라도 소급한 입금과 납품은 남긴다.
    const later=t=>Number.isSafeInteger(t)&&t>0&&t<=8640000000000000&&require('./solio-ops-sources.cjs').localDay(new Date(t)).slice(0,7)>month;
    const after=d=>day(d)&&d.slice(0,7)>month;
    if(later(o.issuedAt)&&(!o.confirmedAt||later(o.confirmedAt))&&(!r.delivered||after(r.done))&&
      (!r.received||after(r.received))&&(!r.cancelDay||after(r.cancelDay))&&
      (r.parts||[]).every(x=>after(x.date))&&(r.returns||[]).every(x=>after(x.date))&&
      history.every(h=>after(h.date))&&(r.paid==null||history.length))continue;
    let running=0;
    for(const h of history){
      if((h.before??0)!==running)missing.add(item);
      if(h.op!=='creditUse')entry(h.date,h.op==='correct'?'correct':'cash',h.after-(h.before??0),item,h.reason);
      running=h.after;
    }
    if(o.cancelled&&r.paid==null&&!history.length)continue;
    if(r.paid==null||running!==r.paid)missing.add(item);
    if(o.cancelled){
      if(r.paid){
        if(!r.cancelDay||r.refunded==null){missing.add(item);continue;}
        entry(r.cancelDay,'cash',-r.refunded,item);
        entry(r.cancelDay,'sale',r.paid-r.refunded,item);
      }
    }else for(const x of sold(o,r))entry(x.date,'sale',x.amount,item);
  }
  for(const c of data.daily.credits||[])if(c.code===code&&c.op!=='creditUse'){
    orderId=c.id;
    entry(c.date,'cash',c.op==='creditIn'?c.amount:-c.amount,'예치금');
  }
  const name=Number(month.slice(0,4))+'년 '+Number(month.slice(5))+'월',closing=opening+sales-paid+refund-correction;
  // 이전 달의 개별 내역은 각 달의 확정본에만 남기고 이번 달에는 이월 금액만 담는다.
  if(opening)items?.unshift({kind:'opening',date:month+'-01',value:String(opening),item:'전월'});
  const head=[name+' 월말 정산','건넨 날을 기준으로 셈했습니다.',''];
  if(missing.size)return {text:head.concat('돈을 받은 날이나 금액을 적지 않은 주문이 있어 합계를 내지 않았습니다.',[...missing].join(', ')).join('\n'),complete:false,missing:[...missing]};
  // 거래처에도 보내는 글이라 정산서에서 쓰는 말로 적는다
  const owed=n=>n<0n?'선입금 '+won(-n):n>0n?'미수금 '+won(n):'없음';
  const lines=['지난달에서 넘어옴  '+owed(opening),'이달 거래 금액  '+won(sales),'받은 돈  '+won(paid)];
  if(refund)lines.push('돌려드린 돈  '+won(refund));
  if(correction)lines.push('받은 돈 고침  '+won(correction));
  return {text:head.concat(lines,'','다음 달로 넘어감  '+owed(closing)).join('\n'),complete:true,closing:String(closing)};
}
// 이 손님의 주문으로 실제로 남긴 돈과 한 시간에 번 돈. 비용과 시간을 모두 적은 주문만 센다
function profitability(data,code){
  let count=0,minutes=0,profit=0,margin=0,missing=0;
  for(const o of data.orders){
    const r=rec(data,o);
    if(!o.confirmed||!r.delivered||r.code!==code)continue;
    count++;
    const e=require('./solio-daily-cycle.cjs').expense(r),net=flow().worth(o,r);
    if(!e||e.consult==null||e.travel==null||!(e.minutes+e.revision+e.consult+e.travel)){missing++;continue;}
    minutes+=e.minutes+e.revision+e.consult+e.travel;
    profit+=net-e.total;
    margin+=net-e.material-e.extra;
  }
  return {total:count,missing,minutes,profit:minutes?profit:null,hourly:minutes?Math.round(margin*60/minutes):null};
}
module.exports={goods,made,portions,gross,remaining,schedule,returnable,part,editPart,verifyVisit,finish,settle,excess,sold,risk,tier,forecast,collect,stock,supplies,monthEnd,profitability,reference};
