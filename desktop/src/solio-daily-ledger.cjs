'use strict';
const {randomBytes}=require('node:crypto');
const fulfill=require('./solio-daily-fulfillment.cjs');
const cycle=require('./solio-daily-cycle.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const {hash,localDay}=require('./solio-ops-sources.cjs');
const {whenKo}=require('./solio-when-text.cjs');
const {contact,payAsk,payFirst,closedDays,calls,counter}=require('./solio-studio-orders.cjs');
const {record,worth,archived,installments,replan,dueOf,goods,title}=require('./solio-studio-flow.cjs');
const {hourly}=require('./solio-daily-advisor.cjs');
const {makeLink}=require('./solio-studio-confirm.cjs');
const {forget}=require('./solio-daily-marks.cjs');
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
// 이틀은 메일 대화에서 우리가 마지막으로 보낸 때(last)부터 센다.
// hush는 손님이 연락을 마다했거나, 다시 연락해도 되는지 아직 모르거나, 이미 한 번 더 연락한 대화다(solio-ops-sales.cjs).
// 문의 줄이 서지 않는 대화(alone)는 그것을 물어 줄 자리가 없으므로 주문이 말하고, 재촉할 글은 내지 않는다
function follow(o,r,now){
  return status(o,r,now)==='회신 대기'&&r.sentAt>0&&now-(r.last||r.sentAt)>=2*day&&!r.follow&&!r.hush;
}
// 확정한 주문에서 지금 볼 돈. 받은 돈을 아직 적지 않았으면 paid, 받기로 한 날이 됐으면 due다
const moneyOf=(o,r,today)=>!Number.isSafeInteger(r.paid)?'paid':r.paid<worth(o,r)&&dueOf(o,r)&&dueOf(o,r)<=today?'due':'';
// 일부를 먼저 건넨 주문은 남은 것을 건네기로 한 때를 본다
const visit=(o,r)=>({date:r.nextVisit?.date||o.date,time:r.nextVisit?.time||o.time});
// 약속을 잊고 안 오시는 손님이 없게, 받는 날 하루 앞 낮부터 확인 글을 보낼 때(ask)가 된다. 이미 확인한 약속이면 done이다(2026-12-26).
// 그 하루 앞에 가게가 쉬면 그 앞의 여는 날부터 선다. 오늘 막 정한 약속은 그날 다시 묻지 않는다.
// 확인한 때(r.eve)가 지금 약속을 정한 때보다 뒤여야 확인한 것이다. 그래서 날이나 시각을 옮기면, 옮겼다가 처음 시각으로 돌아와도, 저절로 다시 묻는다
const NOON='12:00',dayBefore=d=>new Date(Date.parse(d)-day).toISOString().slice(0,10);
function shutDays(ctx){
  let days=[];
  // 쉬는 날을 적지 않았거나 읽지 못하면 하루 앞만 본다
  try{days=closedDays(ctx);}catch{}
  return d=>days.includes(d)||days.includes('일월화수목금토'[new Date(d).getUTCDay()]+'요일');
}
// 지금 약속을 정한 때. 예약을 확정했거나, 조건을 바꿔 다시 확정했거나, 일부를 건네며 남은 것을 건넬 날을 정했거나, 그 날을 옮긴 때 가운데 마지막이다.
// 앞 판에서 적은 부분 납품에는 적은 때(at)가 없어 건넨 날로 본다
const agreedAt=(o,r)=>Math.max(o.confirmedAt||o.issuedAt||0,...[...(r.changes||[]),...(r.parts||[]),...(r.residualChanges||[]),...(r.partEdits||[]).filter(e=>e.op==='visit')].map(e=>e.at??Date.parse(e.date)));
function eveOf(ctx,o,r,shut){
  const {today,nowHHmm}=ctx,{date}=visit(o,r);
  if(!o.confirmed||o.cancelled||o.pending||r.proposal||r.delivered||date<=today)return '';
  const at=agreedAt(o,r);
  if(r.eve>at)return 'done';
  // 받는 날 바로 앞의 여는 날을 오늘까지 거슬러 찾는다. 오늘부터 받는 날까지 내내 쉬면 그 여는 날은 이미 지났다
  let from=dayBefore(date);
  while(from>today&&shut(from))from=dayBefore(from);
  if(from>today||!shut(today)&&!(nowHHmm>=NOON))return '';
  return localDay(new Date(at))===today?'':'ask';
}
// 손님께 보낼 확인 글. 물건을 파는 가게도 예약을 받는 가게도 그대로 보낼 수 있는 말이고, 하루 뒤에 읽으실 수도 있어 「내일」이라고 하지 않고 날과 요일로 적는다. per는 그 상품을 세는 말이고, call은 옛 가격표의 「티셔츠 1벌」이 이름으로 남은 주문을 「티셔츠」로 부른다(「티셔츠 5벌」).
// 돈은 그날까지 받을 것만 말한다. 받은 돈을 아직 적지 않았으면 얼마가 남았는지 모르고, 받는 날 뒤에 받기로 한 돈은 이 글에서 여쭐 것이 아니다
function eveNote(o,r,kept,payments,per,call){
  const {date,time}=visit(o,r),left=kept.filter(g=>g.left>0),many=left.length>1,rest=r.parts?.length?'앞서 드리고 남은 ':'';
  const say=g=>call(g.item)+(g.left>1?' '+g.left.toLocaleString('ko-KR')+per(g.item):'');
  const owed=Number.isSafeInteger(r.paid)?worth(o,r)-r.paid:0;
  const by=payments.length?payments.filter(p=>p.date<=date).reduce((n,p)=>n+p.left,0):r.due>date?0:owed;
  return ['안녕하세요, 약속한 날이 다가와 한 번 더 확인드립니다.',
    whenKo(date,time)+', '+(!many?rest+say(left[0])+'입니다.':rest?rest+'것입니다.':'아래 내용입니다.'),
    ...(many?left.map(say):[]),
    owed>0&&by>0?(by<owed?'그날까지 보내 주실 금액은 ':r.paid?'남은 금액은 ':'금액은 ')+by.toLocaleString('ko-KR')+'원입니다.':'',
    '그대로 준비해도 괜찮을까요? 바뀐 점이 있으면 편하게 말씀해 주세요.'].filter(Boolean).join('\n');
}
// 주문마다 지금 할 일 하나. status와 같은 차례로 보고, 가게 업무 방과 오늘 줄이 이 답만 쓴다.
// paid는 받은 돈을 아직 적지 않은 것(null)이다. 0원은 적은 것이라 잔금 예정일을 본다.
// 건넨 뒤 받을 날이 아직이면 owing, 그날이 됐거나 정하지 않았으면 due다. heard는 메일로 답이 온 견적이다.
// 확정한 주문의 조건을 바꾸는 중이면(o.pending) 손님의 답을 기다리는 동안은 hold, 이제 정해야 하면 amend다.
// 정해야 할 때: 또 바꿔 달라고 했거나, 메일로 답이 왔거나(told), 답할 기한이 지났거나, 앞서 약속한 날이 됐다. 정하기 전에는 건네거나 취소할 수 없다.
// 조건을 정하는 일(amend)이 앞에 서도 받을 돈은 그대로 있으므로, 그 돈은 줄의 money에 따로 싣는다
function stepOf(o,r,now,today,told=false){
  const state=status(o,r,now),due=dueOf(o,r),p=o.pending,{date}=visit(o,r);
  if(state==='취소')return 'off';
  if(state==='전달 완료'){
    if(!Number.isSafeInteger(r.paid))return 'paid';
    if(r.paid>=worth(o,r))return 'done';
    return due>today?'owing':'due';
  }
  if(state==='예약 확정'){
    if(p&&(p.change||told||p.expires<=now||date<=today))return 'amend';
    if(date<today)return 'late';
    if(date===today)return 'today';
    return moneyOf(o,r,today)||(p?'hold':'booked');
  }
  if(state==='수정 요청')return 'change';
  if(state==='기한 종료')return 'over';
  return !r.sentAt?'unsent':r.answered?'heard':follow(o,r,now)?'quiet':'wait';
}
// 견적 비서와 가져온 예약은 여기서 고치지 않는다. 묶음에 세울 자리만 정한다
function outsideStep(o,today){
  if(o.state==='픽업 완료')return 'done';
  if(o.state==='견적 전달')return o.pending?'quiet':o.date&&o.date<today?'over':'wait';
  if(!o.date||o.date>today)return 'booked';
  return o.date===today?'today':o.state==='등록 예약'?'done':'late';
}
// 지금 이 주문에 할 수 있는 일. 거절할 단추를 화면이 세우지 않게 함께 낸다.
// 거절하는 자리: 아래 modify와 before, solio-studio-orders.cjs의 modify, solio-daily-mobile.cjs, solio-daily-growth.cjs. 어긋나지 않는지는 시험이 하나씩 눌러 본다
function actsOf(o,r,now){
  const open=status(o,r,now)==='회신 대기',live=!o.cancelled&&!r.delivered,booked=!o.cancelled&&!!o.confirmed,p=booked&&live?o.pending:null;
  const ask=!!p&&!p.change&&p.expires>now,free=booked&&live&&!p&&!r.proposal,owed=booked&&(r.paid??0)<worth(o,r);
  // 일부를 건넸거나 돌려준 주문(split)은 처음 견적으로 되돌릴 수 없어 조건 바꾸기와 취소를 닫고, 남은 것을 정리하는 길을 연다
  const split=!!(r.parts?.length||r.returns?.length),kept=booked?fulfill.goods(o,r):[],left=kept.reduce((n,g)=>n+g.left,0);
  return Object.entries({copy:open||ask,sent:open&&!r.sentAt,follow:!r.answered&&follow(o,r,now),answer:open||ask,mobile:open,
    edit:live&&!split&&(booked||fresh(r)),drop:!!p,deposit:owed,payment:booked&&live,correct:booked,plan:owed,
    deliver:free,part:free&&left>1,closeRest:free&&!!r.parts?.length&&left>0&&Number.isSafeInteger(r.paid),refundPart:booked&&!p&&!r.proposal&&r.paid>0&&fulfill.returnable(o,r).length>0,
    correctDate:booked&&!live&&!r.returns?.length&&!r.closed,cost:booked,step:booked&&live,revision:free,delay:booked&&live,cancel:live&&!p&&!split,link:!o.cancelled,tag:!o.cancelled,
    remove:!p&&(!!o.cancelled||live&&fresh(r)&&!split||!!r.delivered&&r.paid===worth(o,r))}).filter(([,ok])=>ok).map(([k])=>k);
}
// 돈이 오간 적이 없는 주문. 「아직 못 받음」(0원)만 적은 이력은 조건을 바꾸거나 지워도 잃을 것이 없다
const fresh=r=>!r.paid&&!r.history?.some(h=>h.before>0||h.after>0);
// 지금 손님께 말할 돈. 나눠 받기로 했으면 오늘까지 받을 회차를 모으고, 아직 날이 아니면 다음 회차를 말한다
function claimOf(o,r,payments,today){
  const net=worth(o,r);
  if(!o.confirmed||!Number.isSafeInteger(r.paid)||r.paid>=net)return null;
  const left=payments.filter(p=>p.left>0),now=left.filter(p=>p.date<=today),list=now.length?now:left.slice(0,1);
  if(!list.length||now.length===payments.length)return {label:'남은 금액',amount:net-r.paid,date:payments.at(-1)?.date||r.due||''};
  return {label:list.map(p=>p.label).join('과 '),amount:list.reduce((n,p)=>n+p.left,0),date:list[0].date};
}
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
// 되돌리기: 주문 본문의 일곱 칸, 그 주문의 기록, 건드린 입금 줄을 앞 모습 그대로 쥔다.
// 바꾼 조건을 확정하면 주문이 통째로 바뀌므로 앞 주문 전체(whole)를 쥔다.
// 반대 금액을 새로 적으면 지난 날짜의 잔액이 틀어지므로 같은 줄을 앞 값으로 돌린다
const HELD=['confirmed','change','cancelled','cancelledAt','leadMinutes','agreed','pending','serial'];
function capture(data,o,date='',whole=false){
  const d=data.daily,line=date?(d.receipts||[]).find(e=>e.id===o.id&&e.date===date):null;
  return {order:structuredClone(Object.fromEntries(HELD.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]))),...(whole?{whole:structuredClone(o)}:{}),
    record:d.records?.[o.id]?structuredClone(d.records[o.id]):null,date,delta:line?line.delta:null,refs:(d.references||[]).length};
}
// 이 일이 건드리는 입금 줄의 날짜. 돈을 건드리지 않는 일은 비운다
function touched(v,today){
  if(['payment','deposit','correct'].includes(v.op))return String(v.received??today);
  if(v.op==='cancel'||v.op==='closeRest')return today;
  if(v.op==='refundPart')return String(v.date);
  return v.op==='deliver'&&v.rest===true?String(v.date??today):'';
}
const print=({refs,...v})=>hash(JSON.stringify(v));
function keep(data,o,op,before,now){
  data.daily.undo={token:randomBytes(8).toString('hex'),id:o.id,version:o.version,op,at:now,before,after:print(capture(data,o,before.date))};
}
// 적은 그날에만 되돌린다. 다음 날 단축키 한 번에 어제 받은 돈이 풀리지 않게 한다
const held=(data,today)=>{const u=data.daily.undo;return u&&localDay(new Date(u.at))===today?u:null;};
function undo(ctx,data,v){
  const d=data.daily,u=held(data,ctx.today),sure='방금 적은 일만 되돌릴 수 있습니다.';
  check(u&&v.token===u.token,sure);
  if(u.routine)check(require('./solio-daily-routine.cjs').undo(data,u),sure);
  else if(u.purchases){
    // 재료 주문은 주문과 따로 적으므로 그 목록만 앞 모습으로 돌린다
    check(hash(JSON.stringify(d.purchases||[]))===u.after,sure);
    if(u.purchases.length)d.purchases=u.purchases;else delete d.purchases;
  }else{
    // 한 번에 받은 돈을 여러 주문에 나눠 적었으면(rest) 모두 함께 되돌린다. 하나라도 그사이 바뀌었으면 아무것도 건드리지 않는다
    const list=[u,...(u.rest||[])].map(({id,version,before,after})=>({o:data.orders.find(t=>t.id===id&&t.version===version),before,after}));
    check(list.every(({o,before,after})=>o&&print(capture(data,o,before.date))===after),sure);
    for(const {o,before} of list)putBack(data,o,before);
    // 이 일이 쓴 거래 번호도 풀어 같은 번호로 다시 적을 수 있게 한다
    if(d.references)d.references.length=Math.min(d.references.length,u.before.refs??d.references.length);
    if(!d.references?.length)delete d.references;
  }
  delete d.undo;
  return {message:'되돌렸습니다.'};
}
function putBack(data,o,{order,whole,record:prior,date,delta}){
  const d=data.daily;
  if(whole)data.orders[data.orders.indexOf(o)]=whole;
  else for(const k of HELD)if(Object.hasOwn(order,k))o[k]=order[k];else delete o[k];
  if(prior)(d.records??={})[o.id]=prior;
  else if(d.records)delete d.records[o.id];
  if(!date)return;
  const line=(d.receipts||[]).find(e=>e.id===o.id&&e.date===date);
  if(line&&delta===null)d.receipts=d.receipts.filter(e=>e!==line);
  else if(line)line.delta=delta;
  else if(delta!==null)(d.receipts??=[]).push({id:o.id,date,delta});
}
// 문의 줄이 서지 않는 대화. 견적 비서가 맡았거나(muted), 자료가 어긋나 문의를 판단하지 못했다(solio-ops-sales.cjs)
const lone=(ctx,job)=>!!(ctx.loneAll||ctx.lone?.has(job)||ctx.muted?.has(job));
// A link copied to the clipboard does not establish dispatch. Require the exact
// current link in an unambiguous outbound original, outside the quoted reply.
function seen(ctx,o,r,now){
  if(!o.issuedAt||!ctx.sentLinks?.size)return r;
  const e=ctx.sentLinks.get(makeLink(o));
  if(!e||e.time<Math.floor(o.issuedAt/1000)*1000||e.time>now||e.time>=o.expires)return r;
  // 문의 줄이 서지 않는 대화(alone)는 다시 연락해도 되는지 물을 자리가 없어 그 표시(hush)를 따르지 않는다.
  // 그래도 이 견적을 보낸 뒤에 이미 한 번 더 연락했거나, 견적까지 오간 대화를 처리했다고 적었으면 또 재촉하지 않는다.
  // 문의표에 적은 재촉(ctx.chased)도 견적을 보낸 날보다 뒤에 한 것만 이 견적의 재촉이다
  const alone=e.lone||lone(ctx,e.job),day=localDay(new Date(e.time));
  const again=e.chased||e.all.some(job=>ctx.chased?.get(job)>day||ctx.handled?.get(job)>=day);
  // 앱에서 「연락했어요」를 누른 뒤에 손님이 다시 말을 걸었으면 그 연락은 답을 받은 것이라, 거기서부터 새로 센다.
  // 견적을 만든 뒤에 온 말 가운데 누를 때 알던 것(followAsked)보다 새 말이 있는지로 안다. 그래서 메일이 늦게 들어와도, 카톡으로 보낸 견적을
  // 손님이 부탁해 메일이나 다른 대화로 다시 보내도 맞는다. 그 칸이 없는 앞 판의 기록은 견적 뒤에 온 말이 있으면 다시 센다. 「이대로 두기」(skip)는 끝까지 따른다
  const news=e.asked>Math.max(o.issuedAt,r.followAsked||0);
  return {...r,asked:e.asked,follow:r.follow==='done'&&news?'':r.follow,sentAt:e.time,last:e.last,mail:true,answered:e.answered,reply:e.reply,unread:e.unread,shared:e.shared,alone,job:alone?'':e.job,
    jobs:e.jobs.filter(job=>!lone(ctx,job)),hush:!!e.refused||again||e.all.some(job=>ctx.refused?.has(job))||!alone&&!!ctx.hush?.has(e.job)};
}
// 이 견적이 끝난 날. 건넸거나 취소했거나 답할 기한이 지났다. 아직 진행 중이면 비운다
const endOf=(o,r,step)=>step==='done'?r.done||'':step==='off'?localDay(new Date(o.cancelledAt||0)):step==='over'?localDay(new Date(o.expires)):'';
function view(ctx,data,now){
  const shut=shutDays(ctx);
  let count=null;
  // 상품을 세는 말은 확인 글이 있을 때만 가격표에서 읽는다
  const per=item=>(count??=counter(ctx))(item);
  const rows=data.orders.map(o=>{
    const r=seen(ctx,o,record(data,o),now),code=r.code||'',pending=!r.answered&&!r.alone&&follow(o,r,now),p=o.pending;
    // 바꾼 조건도 메일로 보냈으면 보낸 것과 온 답을 원문에서 안다
    const next=p?seen(ctx,p,{},now):{},step=stepOf(o,r,now,ctx.today,!!next.answered),payments=installments(o,r);
    // shared는 메일로 온 답이 가리킬 수 있는 견적의 수(이것까지)이고, 온 답이 없으면 0이다.
    // hears는 지금 이 줄이 답을 보여 주고 있는 메일 대화다. 그동안 같은 글의 문의 줄은 접고, 답을 적으면 함께 끝난다
    const live=!!p&&!p.change&&p.expires>now,told=step==='heard'?r:step==='amend'&&next.answered&&live?next:null;
    // waits는 답을 기다리기만 하고 이 줄이 스스로 재촉하지 않는 대화다. 다시 연락해도 되는지는 그 대화의 문의 줄이 묻는다
    const waits=(step==='wait'&&!r.follow?r.jobs:live&&step!=='amend'&&!next.answered?next.jobs:null)||[];
    // amount는 지금 받을 돈이고 original은 처음 견적이다. 일부를 돌려주거나 남은 것을 하지 않기로 하면 둘이 달라진다
    const net=worth(o,r),due=o.confirmed&&Number.isSafeInteger(r.paid)?net-r.paid:null,can=actsOf(o,r,now),kept=o.confirmed?fulfill.goods(o,r):[],eve=eveOf(ctx,o,r,shut);
    if(eve==='ask')can.push('eve');
    return {id:o.id,version:o.version,item:title(o),...visit(o,r),amount:net,original:o.amount,source:o.source||'직접 접수',
      goods:kept,left:r.nextVisit?kept.reduce((n,g)=>n+g.left,0):null,parts:r.parts||[],closed:r.closed||null,returns:r.returns||[],returnable:can.includes('refundPart')?fulfill.returnable(o,r):[],
      state:status(o,r,now),step,eve,money:step==='amend'?moneyOf(o,r,ctx.today):'',ended:endOf(o,r,step),can,count:o.count,kinds:goods(o).length,sentAt:r.sentAt,follow:r.follow,pending,code,
      ...cycle.view(ctx,data,o,r),
      expense:r.expense,hourly:hourly(net,cycle.expense(r)),channel:r.channel,mail:r.mail,answered:r.answered,reply:r.reply||'',unread:!!r.unread,alone:!!r.alone,job:r.job||'',done:r.done,history:r.history||[],
      due:dueOf(o,r),payments,claim:claimOf(o,r,payments,ctx.today),paid:r.paid??null,refunded:r.refunded??null,balance:due,delivered:!!r.delivered,confirmed:!!o.confirmed,payAsk:payAsk(o.terms),payFirst:payFirst(o.terms),
      hears:told?.job||'',shared:told?told.shared||1:0,waits,archived:archived(data,o),rework:r.rework||null,billed:o.billed||0,changes:r.changes||[],
      amend:p?{version:p.version,item:title(p),amount:p.amount,expires:p.expires,change:!!p.change,payAsk:payAsk(p.terms),payFirst:payFirst(p.terms),
        mail:!!next.mail,answered:!!next.answered,reply:next.reply||'',unread:!!next.unread,job:next.job||''}:null,
      draft:pending?'안녕하세요. 보내드린 '+title(o)+' 견적을 확인하셨을까요? '+whenKo(o.date,o.time)+' 일정으로 진행을 원하시면 가능 여부를 다시 확인해 드릴게요.':
        eve==='ask'?eveNote(o,r,kept,payments,per,calls(ctx)):told&&ctx.dailyLeads?.get(told.job)?.answer||''};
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
  for(const o of external)o.step=outsideStep(o,ctx.today);
  const last=held(data,ctx.today);
  const customers=(data.daily.customers||[]).map(c=>({...c,profitability:fulfill.profitability(data,c.code),count:rows.filter(r=>r.code===c.code).length}));
  return {rows,external,customers,today:ctx.today,undo:last?{token:last.token,id:last.id||'',op:last.op}:null};
}
function modify(ctx,data,v,now){
  if(['buy','ship','voidBuy','receive','batch','reconcile'].includes(v.op))return fulfill.stock(ctx,data,v,now);
  if(v.op==='collect')return fulfill.collect(ctx,data,v,now);
  if(v.op==='closeMonth')return require('./solio-daily-close.cjs').close(ctx,data,v,now);
  const d=data.daily,people=d.customers||=[];
  if(v.op==='undo')return undo(ctx,data,v);
  if(v.op==='customer'||v.op==='forget'){
    check(safe(v.code,28)&&/^[\p{L}\d][\p{L}\d _-]*$/u.test(v.code)&&v.code===v.code.trim()&&!/(?:\d[\s-]*){9}/.test(v.code),'연락처를 제외한 28자 이내의 고객 코드를 적어 주세요.');
    const existing=people.find(c=>c.code===v.code);
    if(v.op==='forget'){
      check(existing&&v.approved===true);
      check(!cycle.balance(d,v.code).length&&!d.closings?.some(x=>x.code===v.code),'예치금이나 확정한 정산서가 있는 손님입니다. 연결을 유지하고 메모만 비워 주세요.');
      // 지운 주문의 손님을 알아보던 표도 함께 지운다. 다시 주문한 날은 남는다(solio-daily-marks.cjs)
      const firsts=forget(data,view(ctx,data,now).rows,v.code);
      if(firsts)d.firsts=firsts;else delete d.firsts;
      d.customers=people.filter(c=>c!==existing);
      for(const r of Object.values(d.records||{}))if(r.code===v.code){delete r.monthly;delete r.code;}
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
  if(cycle.operations.includes(v.op))return cycle.modify(ctx,data,o,r,v,now);
  check(!r.proposal||!['part','closeRest','refundPart','deliver','revision'].includes(v.op),'먼저 남은 수량의 변경안을 확인하세요.');
  const before=capture(data,o,touched(v,ctx.today)),net=worth(o,r);
  if(v.op==='refundPart'||v.op==='closeRest')fulfill.settle(ctx,data,o,r,v,now);
  else if(v.op==='visit'||v.op==='fixPart'){
    fulfill.editPart(ctx,data,o,r,v,now);
    data.cycle=true;
  }else if(v.op==='part'){
    check(o.confirmed&&v.approved===true);
    check(!o.pending,'바꾸는 중인 조건이 있습니다. 변경안을 먼저 정한 뒤 적어 주세요.');
    fulfill.part(ctx,data,o,r,v,now);
    data.extended=true;
  }else if(v.op==='link'){
    check(v.code===''||people.some(c=>c.code===v.code));
    check(v.code===r.code||!r.monthly&&!d.credits?.some(x=>x.id===o.id),'정기 주문 또는 예치금에 연결된 주문입니다.');
    r.code=v.code;
  }else if(v.op==='plan'){
    check(o.confirmed&&v.approved===true);
    check((r.paid??0)<net,'다 받은 주문이라 나눠 받을 돈이 없습니다.');
    if(v.clear===true)delete r.plan;
    else{
      check(Array.isArray(v.plan)&&[2,3].includes(v.plan.length)&&v.plan.every((p,i)=>Number.isInteger(p?.rate)&&p.rate>0&&
        typeof p.date==='string'&&validDay(p.date)&&(!i||v.plan[i-1].date<=p.date))&&
        v.plan.reduce((n,p)=>n+p.rate,0)===100,'비율의 합계는 100%, 날짜는 이른 것부터 적어 주세요.');
      r.plan=replan(r,v.plan);
      // 받은 돈을 아직 적지 않았으면 앞서 받은 돈이 없다는 확인을 받고 0원에서 시작한다. 그래야 회차마다 남은 돈과 받을 날이 선다
      if(!Number.isSafeInteger(r.paid)){
        check(v.verifiedEmpty===true,'앞서 받은 돈이 있으면 그 돈부터 적어 주세요.');
        r.history=[...(r.history||[]),{op:'payment',before:null,after:0,at:now,date:ctx.today,reason:''}];
        r.paid=0;
      }
    }
    r.due='';
  }else if(v.op==='sent'){
    check(!proof.sentAt&&status(o,r,now)==='회신 대기'&&v.approved===true);
    r.sentAt=now;
  }else if(v.op==='follow'){
    check(!proof.answered&&follow(o,proof,now)&&['skip','done'].includes(v.result)&&v.approved===true);
    r.follow=v.result;r.followAsked=proof.asked||0;
  }else if(v.op==='eve'){
    check(eveOf(ctx,o,r,shutDays(ctx))==='ask'&&v.approved===true);
    r.eve=now;
  }else if(v.op==='cancel'){
    check(!o.pending,'바꾸는 중인 조건이 있습니다. 변경안을 먼저 정한 뒤 취소해 주세요.');
    check(!r.parts?.length&&!r.returns?.length,'일부를 건넨 주문입니다. 남은 것을 하지 않기로 한 것으로 적어 주세요.');
    check(!r.delivered&&v.approved===true);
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
    const log=(before,after,date,op=v.op)=>{
      // Even a full history must allow first delivery and final settlement.
      check(history.length<80||v.op==='deliver'||(after===net&&before!==after),
        '이력이 80건 이상이면 최초 납품과 잔금 완납만 기록할 수 있습니다.');
      history.push({op,before,after,at:now,date,reason});
    };
    if(v.op==='deliver'||v.op==='correctDate'){
      check(!o.pending,'바꾸는 중인 조건이 있습니다. 변경안을 먼저 정한 뒤 적어 주세요.');
      check(v.op==='deliver'?!r.delivered:r.delivered);
      const all=v.op==='deliver'&&v.rest===true;
      const date=v.date??(v.op==='deliver'&&(all||r.paid===net)?ctx.today:null);
      check(typeof date==='string'&&validDay(date)&&date<=ctx.today&&date!==r.done,'실제 납품한 날짜를 오늘까지로 확인하세요.');
      check(v.op!=='correctDate'||!r.returns?.length&&!r.closed,'돈을 돌려드렸거나 남은 것을 하지 않기로 한 주문은 건넨 날을 고칠 수 없습니다.');
      // rest는 건네면서 남은 돈까지 받은 것이다(가게에서 가장 흔한 마무리). 받은 돈과 전달을 한 번에 적고 한 번에 되돌린다.
      // 건넨 날에 받은 돈이라 그날로 적는다. 다른 입금을 더 늦은 날로 적어 두었어도 옮기지 않는다.
      // 잔고 기준일보다 앞이면 기준 잔고에 이미 들어 있고, 잔액 셈도 기준일부터만 더하므로 거절하지 않는다
      const rest=all?net-(r.paid??0):0;
      if(rest){
        log(r.paid??null,net,date,'deposit');
        cash(d,o.id,date,rest);
        r.paid=net;r.due='';
        if(!(r.received>date))r.received=date;
      }
      fulfill.finish(o,r,date,v.op==='correctDate');
      log(r.done??null,date,date);
      r.delivered=true;r.done=date;
    }else{
    // deposit은 이번에 받은 돈이다. 화면이 옛 합계에 더해 보내면 앞서 적은 돈이 깎이므로 본체가 더한다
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
    if(delta<0)check(!r.history?.some(x=>x.op==='creditUse'),'예치금을 쓴 주문입니다. 실제 반환은 환불로 기록하세요.');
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
  keep(data,o,v.op,before,now);
  return {message:'주문에 반영했습니다. 발송이나 결제는 진행하지 않았습니다.'};
}
function before(data,cmd,v){
  const o=data.orders.find(t=>t.id===v.id);
  if(!o)return;
  const r=record(data,o);
  if(cmd==='issue'||cmd==='remove')check(!o.pending,'바꾸는 중인 조건이 있습니다. 변경안을 먼저 정해 주세요.');
  if(cmd!=='remove')check(!o.cancelled,'취소된 주문입니다.');
  if(cmd==='issue')check(!o.confirmed,'확정한 주문은 바꾼 조건으로 견적을 만들어 손님의 답을 받아 주세요.');
  if(cmd==='issue')check(!r.delivered&&fresh(r),'입금이나 전달을 기록한 주문입니다. 정산과 새 견적을 분리하세요.');
  if(cmd==='remove'){
    check(!r.monthly&&!data.daily.credits?.some(x=>x.id===o.id)&&!r.remakes?.some(x=>!x.done&&!x.voided),'정기 주문이나 예치금, 재제작에 연결된 주문은 그대로 보관하세요.');
    check(o.cancelled||(!r.delivered&&fresh(r)&&!r.parts?.length)||(r.delivered&&r.paid===worth(o,r)),'받은 돈이나 건넨 것이 있는 주문입니다. 남은 일을 먼저 정리해 주세요.');
  }
}
function after(data,cmd,v,now,ctx){
  const d=data.daily;
  if(cmd==='remove'){if(d.records)delete d.records[v.id];return;}
  if(cmd!=='issue')return;
  const o=v.id?data.orders.find(x=>x.id===v.id):data.orders.at(-1);
  const prev=d.records?.[o.id];
  o.source=['카톡 캡처','대화 입력','직접 접수','메일'].includes(v.source)?v.source:'직접 접수';
  o.issuedAt=now;
  // 조건을 바꿔 다시 보내도 어디서 알고 온 손님인지는 그대로다
  if(prev)d.records[o.id]={version:o.version,code:prev.code||'',...(prev.channel?{channel:prev.channel}:{})};
  // 지난 주문과 같은 조건으로 새로 받은 주문은 누구의 주문인지만 이어받는다
  if(!v.id&&v.repeat){
    const old=data.orders.find(t=>t.id===v.repeat.id&&t.version===v.repeat.version);
    check(old);
    cycle.repeat({today:localDay(new Date(now)),...ctx},data,o,old,v.repeat.month);
    const code=record(data,old).code;
    if(code)(d.records??={})[o.id]={version:o.version,code};
  }
}
module.exports={cash,view,modify,before,after,record,capture,keep};
