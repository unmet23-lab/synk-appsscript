'use strict';
// 고객에게 이미 건넨 부분과 앞으로 건넬 부분을 나눈다. 링크에는 공개 조건만 담는다.
const {randomBytes}=require('node:crypto');
const {makeLink,readReply}=require('./solio-studio-confirm.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const {contact}=require('./solio-studio-orders.cjs');
const flow=require('./solio-studio-flow.cjs');
const f=require('./solio-daily-fulfillment.cjs');
const check=(ok,message='주문과 확인한 내용을 다시 살펴보세요.')=>{if(!ok)throw Error(message);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const won=n=>n.toLocaleString('ko-KR')+'원';
const text=s=>typeof s==='string'&&s.trim()&&s.length<=80&&!/[\p{Cc}\p{Cf}<>]/u.test(s)&&!contact(s);
const day=d=>typeof d==='string'&&validDay(d);
const clock=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const total=(rows,value)=>rows.reduce((sum,x)=>sum+value(x),0);
function offer(ctx,data,o,r,v,now){
  check(!r.proposal&&!o.pending&&!r.delivered&&r.parts?.length&&!r.returns?.length,'남은 주문과 앞선 변경안을 먼저 확인하세요.');
  const line=f.goods(o,r).find(x=>x.item===v.item&&x.left);
  check(line&&money(v.price)&&v.price>0&&text(v.spec)&&day(v.date)&&clock(v.time),'남은 품목, 단가, 연락처를 뺀 사양과 약속을 확인하세요.');
  const count=line.left,prior=r.residualChanges?.findLast(x=>x.item===line.item)?.price??line.price;
  const changed={item:line.item,from:line.count-count,price:v.price};
  const next=f.portions(o,{...r,residualChanges:[...(r.residualChanges||[]),changed]});
  const delta=f.gross(o,next)-f.gross(o,f.portions(o,r)),amount=flow.worth(o,r)+delta;
  check(money(amount)&&amount>0&&money(v.price*count)&&amount>=(r.paid??0),'변경 금액과 이미 받은 돈을 확인하세요.');
  check(money(f.gross(o,[{count,price:v.price}])));
  const visit={date:v.date,time:v.time};
  f.verifyVisit(ctx,data,o,{...r,nextVisit:visit});
  r.proposalVersion=(r.proposalVersion||0)+1;
  const q={id:randomBytes(8).toString('hex'),version:r.proposalVersion,item:line.item,count,...visit,amount:f.gross(o,[{count,price:v.price}]),
    price:v.price,image:'',rate:o.rate||0,terms:'남은 수량 변경: '+v.spec.trim()+'\n차액 '+won(delta)+', 변경 후 전체 '+won(amount)+' (이전에 건넨 수량 포함)',expires:Math.min(now+7*86400000,+new Date(v.date+'T'+v.time))};
  check(q.expires>now,'새 약속 시각을 확인하세요.');
  makeLink(q);
  r.proposal={q,spec:v.spec.trim(),delta,total:amount,prior,from:line.count-line.left};
}
function reply(ctx,data,o,r,v,now){
  const p=r.proposal;
  check(p&&v.proposal===p.q.version,'현재 변경안을 다시 확인하세요.');
  if(v.op==='acceptRest'){
    const {q,...details}=p;
    check(readReply(q,v.reply,now).status==='confirmed','고객이 새 조건을 확인한 답이 필요합니다.');
    const line=f.goods(o,r).find(l=>l.item===q.item);
    check(!r.delivered&&line?.left===q.count&&!r.returns?.length&&p.total===flow.worth(o,r)+p.delta&&p.total>=(r.paid??0),'남은 수량이나 이미 받은 금액이 바뀌었습니다.');
    const {item,price,date,time,count}=q;
    r.nextVisit={date,time};
    f.verifyVisit(ctx,data,o,r);
    (r.residualChanges??=[]).push({...details,item,price,date,time,count,at:now});
    if(r.plan)r.plan=flow.closed(o,r);
    r.net=p.total;
    if(r.paid===p.total)r.due='';
  }
  delete r.proposal;
}
// 예치금을 쓸 때는 입금이 다시 생기지 않는다. 사용 내역은 해당 주문의 수금 연결만 증명한다.
const balance=(d,code)=>(d.credits||[]).filter(x=>x.code===code);
const funds=rows=>total(rows,x=>x.op==='creditIn'?x.amount:-x.amount);
function credit(ctx,data,o,r,v,now){
  const d=data.daily,{code,amount,date,op}=v,ledger=require('./solio-daily-ledger.cjs');
  check(code&&r.code===code&&d.customers?.some(c=>c.code===code)&&v.consent===true,'고객과 예치 또는 사용 동의를 확인하세요.');
  if(op==='creditIn')check(r.paid===flow.worth(o,r)&&date>=(r.received||'2000-01-01'),'이 주문의 수금을 먼저 전액 확인한 뒤 같은 날이나 그 뒤의 초과분만 적어 주세요.');
  const history=balance(d,code);
  check(day(date)&&date<=ctx.today&&date>=(history.at(-1)?.date||'2000-01-01')&&date>=(d.finance?.base?.date||'2000-01-01'),'예치 내역과 잔고 기준일 이후 날짜를 확인하세요.');
  const available=funds(history);
  check(money(amount)&&amount>0&&(op==='creditIn'?money(available+amount):available>=amount),'예치금 잔액과 금액을 확인하세요.');
  const ref=f.reference(d,v.ref);
  if(op==='creditUse'){
    check(money(r.paid)&&date>=(r.received||'2000-01-01')&&r.paid+amount<=flow.worth(o,r),'기존 수금과 미수 한도, 입금일을 확인하세요.');
    (r.history??=[]).push({op,ref,date,at:now,before:r.paid,after:r.paid+amount,reason:'예치금 사용'});
    r.paid+=amount;r.received=date;
    if(r.paid===flow.worth(o,r))r.due='';
  }else ledger.cash(d,o.id,date,op==='creditIn'?amount:-amount);
  (d.credits??=[]).push({code,id:o.id,op,amount,date,at:now,ref});
}
// 수령 회신과 실제 재작업 비용은 견적 수정 횟수와 별도로 남긴다.
function aftercare(ctx,o,r,v,now){
  check(r.delivered,'실제 납품을 마친 뒤 적어 주세요.');
  const date=ctx.today;
  if(v.op==='ack'){
    check(['received','missing','issue','resolved'].includes(v.status));
    check(!v.note&&['received','resolved'].includes(v.status)||text(v.note),'문제와 확인할 일을 연락처 없이 적어 주세요.');
    // 재전달은 현재 답만 비운다. 새 답이 올 때 바로 직전의 미해결 문제까지만 이어받는다.
    const pending=r.remakes?.some(x=>!x.done&&!x.voided);
    const last=r.ack??(r.remakes?.some(x=>x.done&&!x.voided)?r.ackHistory?.at(-1):null);
    check(!pending||['missing','issue'].includes(v.status),'다시 건넬 것이 남았습니다. 먼저 전달하거나 재제작 기록을 취소해 주세요.');
    check(v.status!=='resolved'||['missing','issue'].includes(last?.status),'해결할 내용을 먼저 확인하세요.');
    check(v.status!==r.ack?.status||(v.note||'')!==r.ack?.note,'이미 같은 기록입니다.');
    r.ack={date,status:v.status,note:v.note||'',at:now};
    (r.ackHistory??=[]).push(r.ack);
  }else if(v.op==='remake'){
    check(v.seq===(r.remakes?.length||0),'재제작 내역이 바뀌었습니다. 다시 확인하세요.');
    const {item,qty,minutes,material,hour,reason}=v;
    const line=f.made(o,r).find(x=>x.item===item);
    check(line&&Number.isSafeInteger(qty)&&qty>0&&qty<=line.count&&text(reason),'실제 건넨 품목과 수량, 사유를 확인하세요.');
    check([minutes,material,hour].every(money)&&minutes<=600000,'다시 든 재료비, 시간과 시급을 확인하세요.');
    const cost=material+Number((BigInt(minutes)*BigInt(hour)+59n)/60n);
    check(money(cost)&&money(cost+extra(r).cost),'비용이 너무 큽니다.');
    (r.remakes??=[]).push({item,qty,minutes,material,hour,reason,cost,date,at:now});
  }else{
    const row=Number.isSafeInteger(v.index)&&r.remakes?.[v.index];
    check(row&&!row.done&&!row.voided,'다시 건넬 품목을 확인하세요.');
    if(v.op==='voidRemake'){
      check(text(v.reason),'취소한 이유를 연락처 없이 적어 주세요.');
      Object.assign(row,{voided:true,voidReason:v.reason.trim(),voidAt:now});
      return;
    }
    row.done=date;
    // 재납품에 대한 새 수령 답을 기다린다.
    delete r.ack;
  }
}
function extra(r){
  const list=(r.remakes||[]).filter(x=>!x.voided);
  return {cost:total(list,x=>x.cost),minutes:total(list,x=>x.minutes),material:total(list,x=>x.material)};
}
function expense(r){
  const e=r.expense;
  if(!e||!r.remakes?.length)return e;
  const a=extra(r);
  return {...e,total:e.total+a.cost,minutes:e.minutes+a.minutes,material:e.material+a.material};
}
// 다음 회차는 별개의 새 견적이다. 수금이나 지난 회신을 복제하지 않는다.
function upcoming(ctx,data,o,r,draftMonth){
  if(!r.monthly||!r.code||!o.confirmed||o.cancelled)return null;
  const {day:want}=r.monthly,time=o.time;
  const dateAt=month=>{
    const start=new Date(month+'-01T00:00:00Z');
    start.setUTCMonth(start.getUTCMonth()+1,0);
    start.setUTCDate(Math.min(want,start.getUTCDate()));
    return start.toISOString().slice(0,10);
  };
  const next=d=>new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7),1)).toISOString().slice(0,7);
  const first=next(o.date),month=ctx.today.slice(0,7);
  let date=dateAt(first>month?first:month);
  // 추천은 다음 회차로 넘기되, 열어 놓은 이번 달 초안은 이달의 남은 날짜로도 발행할 수 있다.
  if(date<ctx.today&&draftMonth!==date.slice(0,7))date=dateAt(next(date));
  const used=data.orders.some(x=>!x.cancelled&&x.sourceCycle===o.id&&x.sourceMonth===date.slice(0,7));
  const fresh={...o,id:'',date,time};
  let blocked='';
  try{blocked=require('./solio-studio-orders.cjs').availability(ctx,flow.schedule(data),fresh,false).reason||'';}
  catch(e){blocked=e.message;}
  const plan=require('./solio-daily-advisor.cjs').purchase({...ctx,state:{}},{orders:[fresh],daily:{}});
  const prep=new Date(Date.parse(date+'T'+time+'Z')-(o.leadMinutes||0)*60000).toISOString().slice(0,16).replace('T',' ');
  const unit=require('./solio-studio-orders.cjs').counter(ctx),draft=[flow.goods(o).map(l=>l.item+' '+l.count+unit(l.item)).join(', '),o.leadMinutes==null?'준비 시간 확인 필요':prep+' 준비 시작',date+' '+time+' 전달',
    ...plan.items.map(l=>l.name+' '+l.need+' 필요'),...plan.missing].join('\n');
  return {day:want,date,time,draft,ready:!blocked&&!used,blocked,used};
}
function repeat(ctx,data,o,source,month){
  // 일반 재주문은 정기 회차를 쓰지 않는다. 회차 단추로 들어온 경우에는 화면에 연 달까지 대조한다.
  if(month===''||month===undefined)return;
  const r=flow.record(data,source);
  const next=upcoming(ctx,data,source,r,month);
  check(next&&month===next.date.slice(0,7)&&month===o.date.slice(0,7),'정기 주문을 준비한 달을 다시 확인하세요. 별도 주문은 「같은 조건으로 새 견적」에서 만들 수 있습니다.');
  // 초안의 시각에 자리가 없어도 사용자가 고른 다른 시각은 허용한다.
  const {reason}=require('./solio-studio-orders.cjs').availability(ctx,flow.schedule(data),o,false);
  check(!next.used&&!reason,reason||'이 회차에 이미 만든 견적이 있습니다.');
  o.sourceCycle=source.id;
  o.sourceMonth=next.date.slice(0,7);
  data.cycle=true;
}
function view(ctx,data,o,r){
  const p=r.proposal,history=r.code?balance(data.daily,r.code):[];
  return {partEdits:r.partEdits||[],residualChanges:r.residualChanges||[],
    proposal:p?{...p.q,spec:p.spec,delta:p.delta,total:p.total,link:makeLink(p.q)}:null,
    credit:funds(history),creditHistory:history,ack:r.ack||null,ackHistory:r.ackHistory||[],remakes:r.remakes||[],
    monthly:upcoming(ctx,data,o,r)};
}
const operations=['offerRest','dropRest','acceptRest','creditIn','creditUse','creditBack','ack','remake','voidRemake','redeliver','monthly'];
function modify(ctx,data,o,r,v,now){
  check(o.confirmed&&!o.cancelled&&v.approved===true);
  if(v.op==='offerRest')offer(ctx,data,o,r,v,now);
  else if(v.op==='dropRest'||v.op==='acceptRest')reply(ctx,data,o,r,v,now);
  else if(v.op.startsWith('credit'))credit(ctx,data,o,r,v,now);
  else if(v.op==='monthly'){
    check(r.code&&typeof v.take==='boolean','먼저 손님을 연결해 주세요.');
    if(v.take){
      check(Number.isInteger(v.day)&&v.day>0&&v.day<=31,'1일부터 31일 중 골라 주세요.');
      r.monthly={day:v.day};
    }else delete r.monthly;
  }else aftercare(ctx,o,r,v,now);
  delete data.daily.undo;
  (data.daily.records??={})[o.id]=r;
  data.cycle=true;
  return {message:'장부에 기록했습니다. 연락과 송금은 직접 해 주세요.'};
}
module.exports={operations,modify,view,extra,expense,repeat,funds,balance};
