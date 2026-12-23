'use strict';
const fulfill=require('./solio-daily-fulfillment.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const {contact}=require('./solio-studio-orders.cjs');
const won=n=>n.toLocaleString('ko-KR')+'원';
const check=(ok,msg='최신 주문과 처리 상태를 다시 확인하세요.')=>{if(!ok)throw Error(msg);};
const safe=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\p{Cc}\p{Cf}<>]/u.test(v);
const day=86400000;
const stages={quoted:'견적 전달',reserved:'예약 확인',paid:'전액 입금 확인',picked:'픽업 완료'};
function status(o,r,now){
  if(o.cancelled)return '취소';
  if(r.delivered)return '전달 완료';
  if(o.confirmed)return '예약 확정';
  if(o.change)return '수정 요청';
  if(o.expires<=now)return '기한 종료';
  return '회신 대기';
}
function follow(o,r,now){
  return status(o,r,now)==='회신 대기'&&r.sentAt>0&&now-r.sentAt>=2*day&&!r.follow;
}
const {record,archived,installments}=require('./solio-studio-flow.cjs');
function cash(d,id,date,delta){
  if(!delta)return;
  const entries=d.receipts??=[];
  const prior=entries.find(e=>e.id===id&&e.date===date);
  if(prior)prior.delta+=delta;
  else{
    check(entries.length<500,'입금 기록이 많습니다. 최근 기준일로 잔고를 갱신하고 지난 내역을 정리하세요.');
    entries.push({id,date,delta});
  }
}
// A link copied to the clipboard does not establish dispatch. Require the exact
// current link in an unambiguous outbound original, outside the quoted reply.
function seen(ctx,o,r,now){
  if(!o.issuedAt||!ctx.sentLinks?.size)return r;
  const evidence=ctx.sentLinks.get(require('./solio-studio-confirm.cjs').makeLink(o));
  if(!evidence||evidence.time<Math.floor(o.issuedAt/1000)*1000||evidence.time>now||evidence.time>=o.expires)return r;
  return {...r,sentAt:evidence.time,mail:true,answered:evidence.answered};
}
function view(ctx,data,now){
  const rows=data.orders.map(o=>{
    const r=seen(ctx,o,record(data,o),now),code=r.code||'',pending=!r.answered&&follow(o,r,now);
    const payments=installments(o,r);
    const net=r.net??o.amount;
    const due=o.confirmed&&Number.isSafeInteger(r.paid)?net-r.paid:null;
    return {id:o.id,version:o.version,item:o.lines?o.lines.filter(x=>!x.fee).map(x=>x.item).join(', '):o.item,date:r.nextVisit?.date||o.date,time:r.nextVisit?.time||o.time,amount:net,original:o.amount,
      parts:r.parts||[],goods:fulfill.goods(o,r),closed:r.closed,returns:r.returns||[],source:o.source||'직접 접수',
      rework:r.rework,billed:o.billed||0,amending:!!o.pending,changes:r.changes||[],archived:archived(data,o),state:status(o,r,now),sentAt:r.sentAt,follow:r.follow,pending,code,
      hourly:require('./solio-daily-advisor.cjs').hourly(net,r.expense),expense:r.expense,channel:r.channel,mail:r.mail,answered:r.answered,done:r.done,history:r.history||[],
      payments,due:payments.length?payments.find(p=>p.left>0)?.date||'':r.due||'',paid:r.paid??null,refunded:r.refunded??null,balance:due,delivered:!!r.delivered,confirmed:!!o.confirmed,
      draft:pending?'안녕하세요. 보내드린 '+o.item+' 견적을 확인하셨을까요? '+o.date+' '+o.time+' 일정으로 진행을 원하시면 가능 여부를 다시 확인해 드릴게요.':''};
  });
  const external=[];
  for(const [key,o] of Object.entries(ctx.state)){
    if(!key.startsWith('order_')||!Object.hasOwn(stages,o?.stage))continue;
    const matches=ctx.dailyMail?.filter(c=>c.ref===o.ref);
    const card=matches?.length===1&&!ctx.clashes?.has(o.ref)?matches[0]:null;
    external.push({id:o.ref,source:o.channel||'견적 비서',state:stages[o.stage],item:o.item,date:o.date,time:o.time,
      amount:o.amount,balance:!card||card.blocked?null:card.settlement?.known?card.settlement.diff:
        (o.manualPaid&&['picked','paid'].includes(o.stage)&&!card.settlement?0:null),
      pending:!!card?.followDue&&!card.blocked,blocked:!card||!!card.blocked,action:card?.id});
  }
  for(const b of ctx.dailyBookings||[])external.push({id:b.id,item:b.item,amount:b.amount,
    date:b.date,time:b.time,state:'등록 예약',source:'가져온 예약',balance:null});
  const customers=(data.daily.customers||[]).map(c=>({...c,profitability:fulfill.profitability(data,c.code),count:rows.filter(r=>r.code===c.code).length}));
  return {rows,external,customers,today:ctx.today};
}
function modify(ctx,data,v,now){
  if(['buy','ship','voidBuy','receive','reconcile'].includes(v.op))return fulfill.stock(ctx,data,v);
  if(v.op==='collect')return fulfill.collect(ctx,data,v,now);
  const d=data.daily,people=d.customers||=[];
  if(v.op==='customer'||v.op==='forget'){
    check(safe(v.code,28)&&/^[\p{L}\d][\p{L}\d _-]*$/u.test(v.code)&&v.code===v.code.trim()&&!/(?:\d[\s-]*){9}/.test(v.code),'연락처를 제외한 28자 이내의 고객 코드를 적어 주세요.');
    const existing=people.find(c=>c.code===v.code);
    if(v.op==='forget'){
      check(existing&&v.approved===true);
      d.customers=people.filter(c=>c!==existing);
      for(const r of Object.values(d.records||{}))if(r.code===v.code)delete r.code;
      return {message:'메모와 고객 연결을 지웠습니다. 주문은 그대로입니다.'};
    }
    check(v.edit===!!existing,'이미 쓰는 코드인지 확인하세요. 고객마다 다른 코드가 필요합니다.');
    check(safe(v.memo,300)&&!contact(v.memo),'연락처를 제외하고 한 줄로 300자 안에 적어 주세요.');
    check(existing||people.length<250,'고객은 250명까지 등록할 수 있습니다.');
    d.customers=[...people.filter(c=>c!==existing),{...existing,code:v.code,memo:v.memo.trim()}];
    return {message:'내부 고객 메모를 저장했습니다.'};
  }
  const o=data.orders.find(t=>t.id===v.id&&t.version===v.version);
  check(o&&!o.cancelled);
  const r={...record(data,o)},proof=seen(ctx,o,r,now);
  const net=r.net??o.amount;
  if(['refundPart','closeRest'].includes(v.op)){
    fulfill.settle(ctx,data,o,r,v,now);
  }else if(v.op==='part'){
    check(o.confirmed&&!o.pending&&v.approved===true);
    fulfill.part(ctx,data,o,r,v);
    data.extended=true;
  }else if(v.op==='link'){
    check(v.code===''||people.some(c=>c.code===v.code));
    r.code=v.code;
  }else if(v.op==='plan'){
    check(o.confirmed&&v.approved===true);
    if(v.clear===true)delete r.plan;
    else{
      check(Array.isArray(v.plan)&&v.plan.length===3&&v.plan.every((p,i)=>Number.isInteger(p?.rate)&&p.rate>0&&
        typeof p.date==='string'&&validDay(p.date)&&(!i||v.plan[i-1].date<=p.date))&&
        v.plan.reduce((n,p)=>n+p.rate,0)===100,'세 비율은 양수로 합계 100%가 되게 적고 날짜 순서를 확인하세요.');
      r.plan=v.plan.map(({rate,date})=>({rate,date}));
    }
    r.due='';
  }else if(v.op==='sent'){
    check(!proof.sentAt&&status(o,r,now)==='회신 대기'&&v.approved===true);
    r.sentAt=now;
  }else if(v.op==='follow'){
    check(!proof.answered&&follow(o,proof,now)&&['skip','done'].includes(v.result)&&v.approved===true);
    r.follow=v.result;
  }else if(v.op==='cancel'){
    check(!o.pending,'먼저 변경안을 폐기하세요.');
    check(!r.delivered&&!r.parts?.length&&!r.returns?.length&&v.approved===true,'일부 납품한 주문은 남은 주문 종료를 이용하세요.');
    check(!r.paid||v.refundChecked===true,'받은 금액의 반환과 정산을 먼저 확인하세요.');
    if(r.paid){
      check(Number.isSafeInteger(v.refund)&&v.refund>=0&&v.refund<=r.paid,'실제 환불액은 0원부터 받은 금액 사이로 입력하세요.');
      cash(d,o.id,ctx.today,-v.refund);
    }
    o.cancelled=true;o.confirmed=false;o.cancelledAt=now;
    r.cancelDay=ctx.today;
    r.refunded=r.paid?v.refund:r.paid??null;r.due='';
  }else if(['payment','deposit','correct','deliver','correctDate'].includes(v.op)){
    check(o.confirmed&&v.approved===true);
    const history=r.history=[...(r.history||[])];
    const correcting=['correct','correctDate'].includes(v.op);
    const reason=correcting&&typeof v.reason==='string'?v.reason.trim():'';
    if(correcting)check(reason&&safe(reason,80)&&!contact(reason),'개인정보 없이 정정 사유를 적어 주세요.');
    const log=(before,after,date)=>{
      // Even a full history must allow first delivery and final settlement.
      check(history.length<80||v.op==='deliver'||(after===net&&before!==after),
        '이력이 80건 이상이면 최초 납품과 잔금 완납만 기록할 수 있습니다.');
      history.push({op:v.op,before,after,at:now,date,reason});
    };
    if(v.op==='deliver'||v.op==='correctDate'){
      check(!o.pending,'먼저 변경안을 승인하거나 폐기하세요.');
      check(v.op==='deliver'?!r.delivered:r.delivered);
      const date=v.date??(v.op==='deliver'&&r.paid===net?ctx.today:null);
      check(typeof date==='string'&&validDay(date)&&date<=ctx.today&&date!==r.done,'실제 납품한 날짜를 오늘까지로 확인하세요.');
      check(v.op!=='correctDate'||!r.returns?.length,'환불된 주문의 납품일은 바꿀 수 없습니다.');
      fulfill.finish(o,r,date,v.op==='correctDate');
      log(r.done??null,date,date);
      r.delivered=true;r.done=date;
    }else{
    if(v.op==='deposit'){
      check(Number.isSafeInteger(v.amount)&&v.amount>0,'이번에 받은 금액을 입력하세요.');
      v={...v,paid:(r.paid??0)+v.amount};
    }
    if(v.op==='payment')check(!r.delivered,'납품 뒤에는 입금 추가나 사유를 적는 정정을 이용하세요.');
    check(Number.isSafeInteger(v.paid)&&v.paid>=0&&v.paid<=net,'받은 금액 합계는 0원부터 견적 금액 사이로 적어 주세요.');
    check(v.due===''||typeof v.due==='string'&&validDay(v.due),'잔금 예정일을 확인하세요.');
    const date=v.received??ctx.today;
    check(typeof date==='string'&&validDay(date)&&date<=ctx.today&&(!r.received||date>=r.received),'입금일은 직전 기록일과 오늘 사이여야 합니다.');
    const delta=v.paid-(r.paid??0);
    if(delta&&d.finance?.base)check(date>=d.finance.base.date,'잔고 기준일 전 입금은 기준 잔고를 먼저 다시 확인하세요.');
    const due=r.plan||v.paid===net?'':v.due;
    check(r.paid!==v.paid||(r.due||'')!==due,'기존과 같은 입금 기록입니다.');
    log(r.paid??null,v.paid,date);
    cash(d,o.id,date,delta);
    if(delta)r.received=date;
    r.paid=v.paid;r.due=due;
    }
  }else check(false);
  (d.records??={})[o.id]=r;
  return {message:'주문에 반영했습니다. 발송이나 결제는 진행하지 않았습니다.'};
}
function before(data,cmd,v){
  const o=data.orders.find(t=>t.id===v.id);
  if(!o)return;
  const r=record(data,o);
  if(cmd==='issue'||cmd==='remove')check(!o.pending,'변경안을 먼저 확인하세요.');
  if(cmd!=='remove')check(!o.cancelled,'취소된 주문입니다.');
  if(cmd==='issue')check(!r.delivered&&!r.paid&&!r.history?.length,'입금이나 전달을 기록한 주문입니다. 정산과 새 견적을 분리하세요.');
  if(cmd==='issue')check(!o.confirmed,'확정된 예약은 변경 견적을 만들어 주세요.');
  if(cmd==='remove')check(!(r.parts?.length&&!r.delivered),'일부 납품한 주문은 남은 주문을 먼저 정산하세요.');
  if(cmd==='remove')check(o.cancelled||(!r.delivered&&!r.paid&&!r.history?.length)||(r.delivered&&r.paid===(r.net??o.amount)),'입금이 있는 주문입니다. 미수금과 정산을 확인하세요.');
}
function after(data,cmd,v,now){
  const d=data.daily;
  if(cmd==='remove'){if(d.records)delete d.records[v.id];return;}
  if(cmd!=='issue')return;
  const o=v.id?data.orders.find(x=>x.id===v.id):data.orders.at(-1);
  const prev=d.records?.[o.id];
  o.source=['카톡 캡처','대화 입력','직접 접수','메일'].includes(v.source)?v.source:'직접 접수';
  o.issuedAt=now;
  if(prev)d.records[o.id]={version:o.version,code:prev.code||'',channel:prev.channel};
  if(!v.id&&v.repeat){
    const old=data.orders.find(t=>t.id===v.repeat.id&&t.version===v.repeat.version);
    check(old&&archived(data,old));
    const code=record(data,old).code;
    if(code)(d.records??={})[o.id]={version:o.version,code};
  }
}
function briefing({ledger,finance,routine}){
  const items=[],{rows,external,today}=ledger;
  const add=(text,label,tab,id='',filter='')=>items.push({text,label,tab,id,filter});
  const orders=rows.concat(external);
  const booked=orders.filter(r=>!r.delivered&&(r.confirmed||
    ['등록 예약','예약 확인','전액 입금 확인'].includes(r.state))&&r.date<=today&&
    (r.state!=='등록 예약'||r.date===today))
    .sort((a,b)=>Number(b.date===today)-Number(a.date===today)||(a.date+a.time).localeCompare(b.date+b.time));
  for(const r of booked.slice(0,8))add((r.date===today?'오늘':r.date)+' '+r.time+'   '+r.item+'  /  '+r.state,'주문 확인',7,r.id);
  if(booked.length>8)add('확인할 예약 '+(booked.length-8)+'건이 더 있습니다.','주문 관리',7);
  for(const r of rows.filter(r=>r.state==='수정 요청').slice(0,5))add(r.item+' 수정 요청을 확인하세요.','조건 확인',1,r.id);
  const leads=orders.filter(r=>r.pending);
  if(leads.length)add('답이 없는 견적 '+leads.length+'건  /  '+(leads.every(r=>Number.isSafeInteger(r.amount))?
    '견적 합계 '+won(leads.reduce((n,r)=>n+r.amount,0)):'일부 금액 확인 필요'),'연락 검토',7,'','답이 없는 견적');
  const unpaid=orders.filter(r=>r.balance>0);
  if(unpaid.length)add('미수금 '+won(unpaid.reduce((n,r)=>n+r.balance,0))+'  /  오늘까지 받을 예정 '+unpaid.filter(r=>r.due&&r.due<=today).length+'건','잔금 확인',7,'','받을 잔금');
  const unknown=rows.filter(r=>r.confirmed&&r.balance===null);
  if(unknown.length)add('입금 확인이 필요한 주문 '+unknown.length+'건','입금 확인',7,'','입금 확인 필요');
  for(const text of (finance.alerts||[]).slice(0,5))add(text,'가격과 자금',8);
  for(const text of (routine.alerts||[]).slice(0,8))add(text,'할 일 확인',9);
  return items;
}
module.exports={cash,view,modify,before,after,record,briefing};
