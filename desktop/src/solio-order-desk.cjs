'use strict';

const {hash}=require('./solio-ops-sources.cjs');
const {shopNote,savedRule,minute}=require('./solio-order-shop.cjs');
const {withLead,shuts,usable}=require('./solio-shop-hours.cjs');
const {describe,cakeShop}=require('./solio-cake-inquiry.cjs');
const {build}=require('./solio-ops-sales.cjs');
const mark=(...parts)=>hash(JSON.stringify(parts));
const won=n=>n.toLocaleString('ko-KR')+'원';
const setup=ctx=>mark(ctx.canon.products,ctx.canon.pricing,ctx.canon.industry,ctx.canon.oneLiner,
  ctx.tables.예약가능,[...(ctx.sealFacts||ctx.facts||[])].filter(([k])=>['영업시간','휴무일','최소 준비시간','시간당 제작 한도','하루 제작 한도','레터링 추가금'].includes(k)));
const active=s=>['reserved','paid','picked'].includes(s?.stage);
// 저장한 영업시간(canon.hours, ctx.hours)은 이 도장에 넣지 않는다. 쉬는 날을 하루 더할 때마다 이미 약속한 예약이 모두 다시 확인하라고 서면 정작 볼 것을 놓친다.
// 견적만 보내고 답을 기다리는 주문은 아직 약속이 아니므로, 지금 저장된 영업시간으로 다시 본다(progress의 quoted)
const oldSettings=(ctx,t)=>t.orderRules?mark(setup(ctx),t.orderRules):setup(ctx);
// 영업시간에 준비시간을 적어 두었으면 공방 기준의 준비시간은 쓰이지 않는다(rulesOf). 쓰이지 않는 값은 빼고, 남는 것이 없으면 기준이 없는 것과 같게 본다.
// 앞 판은 쓰이지 않는 값까지 넣어 적었으므로, 이미 적어 둔 도장은 앞 판의 셈(oldSettings)과 같아도 그대로인 것으로 본다
function shopSettings(ctx,t){
  const hours=usable(ctx.hours),rules=t.orderRules&&hours&&hours.leadHours!==null?{...t.orderRules,leadHours:null}:t.orderRules;
  return rules&&Object.values(rules).some(v=>v!=null)?mark(setup(ctx),rules):setup(ctx);
}
// 공방 기준의 준비시간보다 저장한 영업시간의 준비시간이 먼저다
const rulesOf=(ctx,t)=>withLead(t.orderRules??ctx.canon.orderRules,ctx.hours);
const SHUT='견적을 보낸 뒤 그날이 쉬는 날이 되었거나 받을 수 없는 시각이 되었습니다. 손님께 다른 때를 여쭤 보세요.';
const label={quoted:'견적 전달',reserved:'예약 확인',paid:'전액 입금 확인',picked:'픽업 완료'};
const same=(rows,ref)=>(rows||[]).filter(r=>r.건번호===ref);

// 그날(day)과 새로 받을 때의 한 시간(hour)에 이미 잡혀 있는 수. 한 시간은 그때가 든 60분 가운데 가장 많이 잡힌 때다. 정각을 넘겨 걸치는 것도 센다
function loads(booked,date,time){
  const rows=booked.filter(([,v])=>v.date===date).map(([,v])=>v),at=minute(date,time);
  const near=rows.map(v=>({at:minute(date,v.time),count:v.count})).filter(v=>Math.abs(v.at-at)<60),sum=list=>list.reduce((n,v)=>n+v.count,0);
  return {day:sum(rows),hour:Math.max(...[at,...near.filter(v=>v.at<at).map(v=>v.at)].map(start=>sum(near.filter(v=>v.at>=start&&v.at<start+60))))};
}
function capacity(booked,key,{date,time,count,limit,dayLimit}){
  if(!date||!time||!count||!limit&&!dayLimit)return '';
  const {day,hour}=loads(booked.filter(([k])=>k!==key),date,time);
  if(dayLimit&&day+count>dayLimit)return '같은 날 '+day+'개가 잡혀 있습니다. 하루 '+dayLimit+'개 한도를 넘습니다.';
  return limit&&hour+count>limit?'같은 시간에 '+hour+'개가 잡혀 있습니다. 시간당 '+limit+'개 한도를 넘습니다.':'';
}
// Enrich an existing hold only. Never change the offer, expose an action or
// treat a suggested pickup as a reservation. Reuse the shop's exact checks.
function alternatives(ctx,booked,key,t,proof,note){
  if(!note?.amount||note.review||!note.fields.lettering||!note.date||!note.time||
    !proof?.exact||proof.blocked||!t.reading?.complete)return '';
  if(note.limit&&note.count>note.limit||note.dayLimit&&
     booked.reduce((n,[k,v])=>n+(k!==key&&v.date===note.date?v.count:0),note.count)>note.dayLimit)return '';
  const settings=[ctx.canon.products,ctx.canon.oneLiner,ctx.canon.pricing].join(';').normalize('NFKC').split(/[;\n]/);
  const known=name=>savedRule(ctx.canon,name)||ctx.facts?.get(name)?.value?.trim()||settings.some(row=>row.trim().startsWith(name+':')&&row.trim().length>name.length+1);
  if(!known('영업시간')&&!ctx.tables.예약가능?.some(r=>r.날짜===note.date)||
     !known('최소 준비시간')&&rulesOf(ctx,t)?.leadHours==null)return '';
  const windows=ctx.tables.예약가능||[],held=ctx.tables.취소자리||[];
  const validClock=value=>/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value);
  const bad=row=>!validClock(row.시작)||!validClock(row.종료)||row.시작.padStart(5,'0')>=row.종료.padStart(5,'0');
  if([...windows,...held].some(row=>row.날짜===note.date&&bad(row)))return '';
  const candidates=[];
  const target=minute(note.date,note.time);
  const now=minute(ctx.today,ctx.nowHHmm);
  // Prefer the nearest half-hour offsets within six hours on the same day.
  for(let i=1;i<=12&&candidates.length<3;i++){
    for(const delta of [i,-i]){
      const at=target+delta*30;
      if(at<=now||candidates.length===3)continue;
      const time=new Date(at*60000).toISOString();
      const day=time.slice(0,10),clock=time.slice(11,16);
      if(day!==note.date)continue;
      if(held.some(row=>row.날짜===day&&row.시작.padStart(5,'0')<=clock&&clock<row.종료.padStart(5,'0')))continue;
      const fields={...note.fields,time:time.slice(11,13)+'시 '+time.slice(14,16)+'분'};
      const other=shopNote({fields,hints:proof.hints},t.evidence||t.request||'',{...ctx,orderRules:rulesOf(ctx,t)});
      if(other.amount!==note.amount||other.date!==day||other.time!==clock||other.deadline<=now||
         capacity(booked,key,other))continue;
      candidates.push(clock);
    }
  }
  return candidates.length?'\n같은 상품과 가격으로 검토할 수 있는 '+note.date+' 픽업 시각은 '+candidates.join(', ')+
    '입니다. 다른 예약과 작업 일정을 대조한 뒤 고객에게 제안하세요.':'';
}
function history(ctx,item,booked){
  if(!item.proof?.exact||!item.proof.party)return '';
  const earlier=booked.map(([,v])=>v).filter(v=>v.stage==='picked'&&v.done<=ctx.today&&v.ref!==item.ref&&
    v.party===item.proof.party&&v.store===mark(item.t.boxId)&&!ctx.clashes.has(v.ref))
    .sort((a,b)=>b.done.localeCompare(a.done));
  if(!earlier.length)return '';
  const last=earlier[0];
  return '같은 메일 주소의 이전 픽업 '+earlier.length+'건 / 최근 '+last.done+' '+last.item+' '+last.count+'개';
}

// Use the existing ledger rules (including reversals and duplicate IDs).
// A projection is local to this calculation, never a transaction or a CSV write.
function ledger(ctx,ref,order){
  const rows=same(ctx.tables.입금,ref);
  if(!rows.length)return null;
  if(rows.some(r=>ctx.tables.입금.filter(a=>r.거래번호===a.거래번호).length!==1))return {};
  const tables={입금:rows,견적:[{건번호:ref,고객:ref,판:'1',날짜:order.agreed,상태:'확정',
    합의내용:'케이크',금액:String(order.amount),통화:'KRW'}]};
  return build({...ctx,tables,state:{}}).find(c=>c.kind==='balance')?.settlement||{};
}
function take(ctx,item,booked){
  const {ref,t,card,proof,row}=item;
  card.received=row?.날짜;
  const key='order_'+mark(t.boxId,t.id);
  if(!t.orderFields||!cakeShop(ctx.canon))return;
  const body=t.evidence||t.request||'';
  const note=shopNote({fields:t.orderFields,hints:proof?.hints},body,{...ctx,orderRules:rulesOf(ctx,t)});
  const {date,time,count,amount,limit,deadline}=note;
  const slot=date+' '+time.slice(0,2);
  const stamp=mark(ref,t.boxId,t.id,t.evidenceId,t.lastAt,t.subject,proof,body,note.fields,date,time,amount,
    shopSettings(ctx,t),
    same(ctx.tables.문의,ref).map(r=>ctx.mailProof?.get(r.문의번호)));
  card.orderStamp=stamp;
  const conflict=capacity(booked,key,note);
  function hold(reason){
    card.detail=reason+'\n'+card.detail;
    card.urgent=true;
    delete card.outputs;delete card.draft;delete card.label;
    card.blocked=true;
  }
  if(ctx.clashes.has(ref)||['견적','추가요청','후속'].some(k=>same(ctx.tables[k],ref).length))return hold('같은 건번호의 거래 자료와 원문을 대조해 주세요.');
  if(conflict){card.capacityConflict=true;return hold(conflict+alternatives(ctx,booked,key,t,proof,note));}
  if(note.review)return hold(note.warnings.join(' '));
  const {summary,missing,draft}=describe(note);
  card.needsDetails=missing.length>0;
  const info=['건번호 '+ref,summary,body];
  if(missing.length)card.title=(note.fields.flavor||'케이크')+' 주문 / '+missing.join(', ')+' 확인';
  if(!missing.length&&!amount)info.push('등록한 메뉴와 크기에 해당하는 단가를 확인해 주세요.');
  if(deadline>0)card.validUntil=new Date((deadline+1)*60000).toISOString().slice(0,16).replace('T',' ');
  card.detail=info.join('\n');
  card.draft=draft;
  card.outputs=[{name:'주문 정리.txt',bytes:card.detail},{name:'연락문.txt',bytes:draft}];
  const previous=history(ctx,item,booked);
  if(previous){info.push(previous);card.detail=info.join('\n');}
  if(!proof?.exact||!row||row.날짜>ctx.today||missing.length||!amount){
    if(!proof?.exact)card.detail+='\n원본 메일 식별 정보가 없어 주문 확정을 보류했습니다.';
    return;
  }
  const f=note.fields;
  const terms=[f.flavor,f.size,f.count,date,time].join(' ')+' / '+won(amount);
  const seed={stamp,ref,slot,count,amount,date,time,deadline,limit,dayLimit:note.dayLimit,quotedDay:ctx.today,
    original:proof.exact,party:proof.party,settings:shopSettings(ctx,t),
    originalId:mark(t.evidenceId),evidence:mark(t.evidenceId,t.orderFields),menuEvidence:proof.hints?mark(proof.hints):'',
    item:f.flavor+' '+f.size,channel:channel(t),store:mark(t.boxId)};
  const quote=terms+'\n레터링 '+f.lettering+'\n제작 가능 여부와 추가 비용을 확인한 후 안내해 주세요.';
  card.title='견적 검토 '+terms;
  card.outputs.push({name:'견적 검토.txt',bytes:quote});
  card.label='주문과 견적 검토본 저장';
  card.choices=[{id:'quoted',label:'이 금액으로 견적을 전달했어요',key,value:{...seed,stage:'quoted'}}];
  card.detail=info.join('\n');
}
function channel(t){
  return /^\[케이크 주문 \/ (매장|가게 공지|숏폼)\]/.exec(t.subject)?.[1]||'';
}
const keyOf=t=>'order_'+mark(t.boxId,t.id);
function progress(ctx,cards,key,saved,booked){
  const {ref,date,time,slot,amount,count,limit,deadline}=saved;
  const source=ctx.inbox.find(m=>keyOf(m.t)===key);
  const t=source?.t;
  const existing=source&&cards.find(c=>c.id===source.cardId);
  const card=existing||{id:key,kind:'lead'};
  if(!existing)cards.push(card);
  const wipe={id:'forget',label:'이 주문의 처리 표시 지우기',key,value:null};
  const terms=[saved.item,count+'개',date,time,won(amount)].join(' ');
  const info=['건번호 '+ref];
  const blocked=card.blocked;
  delete card.outputs;delete card.draft;delete card.label;
  Object.assign(card,{ref,stage:saved.stage,title:label[saved.stage]+' '+terms,blocked:false,choices:[wipe]});
  function hold(text){
    card.urgent=true;
    card.title='기존 합의 확인 / '+terms;
    card.detail=[...info,text,'기존 '+label[saved.stage]+' 표시를 보존했습니다.'].join('\n');
  }
  if(ctx.clashes.has(ref)||!source||source.closed||source.paused||source.conflict||!t.reading?.complete||!source.proof?.exact||
      !saved.party||source.proof.party!==saved.party||source.proof.blocked||t.needsReceiptReview||
      source.ref!==ref||!cakeShop(ctx.canon)||
      ['견적','추가요청','후속'].some(k=>same(ctx.tables[k],ref).length))
    return hold('기존 합의를 현재 원문이나 가게 기준과 대조할 수 없습니다. 견적 비서와 거래 기록을 확인하세요.');
  const sameMail=source.proof.exact===saved.original;
  const sent=sameMail&&['waiting','done'].includes(t.status);
  if(sameMail&&(saved.originalId!==mark(t.evidenceId)||t.orderFields&&(saved.evidence!==mark(t.evidenceId,t.orderFields)||
      saved.menuEvidence&&saved.menuEvidence!==mark(source.proof.hints))))
    return hold('원본의 주문 항목이 바뀌었습니다. 기존 합의를 먼저 대조하세요.');
  const response=!sameMail&&source.proof.ack&&(['done','reply','waiting'].includes(t.status)||
    t.status==='review'&&t.orderFields&&Object.keys(t.orderFields).length===0);
  const evidence=mark(saved.stamp,t.evidenceId,source.proof,t.lastAt,t.activityId,t.status);
  card.orderStamp=evidence;
  const settings=shopSettings(ctx,t);
  const changed=saved.settings!==settings&&saved.settings!==oldSettings(ctx,t);
  // A new cutoff cannot erase a reservation that the owner already accepted.
  const past=active(saved)&&t.orderRuleCheck&&sameMail&&!t.activityId&&(!t.repliedSinceRequest||source.proof.supplement);
  if(blocked&&!sent&&!response&&!past||!sameMail&&!response||!sent&&!response&&
      ((!source.allowed&&!past)||saved.evidence!==mark(t.evidenceId,t.orderFields)))
    // 견적을 보낸 뒤 영업시간만 바뀌어 막힌 것이면 손님 글에는 새로 볼 것이 없다
    return hold(saved.stage==='quoted'&&sameMail&&!t.activityId&&shuts(usable(ctx.hours),date,time)?SHUT:
      '기존 합의 이후 새로운 회신이나 변경 사항이 있습니다. 고객이 보낸 내용을 먼저 확인하세요.');
  if(changed){
    hold('기존 합의 이후 가게 기준이 달라졌습니다. 예약 당시 금액과 일정을 원문에서 다시 확인하세요.');
    if(active(saved))card.choices.unshift({id:'recheck',label:'기존 예약과 합의 금액을 유지하기로 확인했어요',key,
      value:{...saved,settings,checked:'',consent:''}});
    return;
  }
  if(response||sent){
    info.push(response?'고객이 보낸 회신  '+(t.evidence||t.request):'발신한 답장이 있습니다.');
    if(saved.checked!==evidence){
      hold('같은 주문인지, 합의한 날짜와 금액이 그대로인지 확인하세요.');
      card.choices.unshift({id:'verify',label:'같은 주문과 조건임을 원문에서 확인했어요',key,value:{...saved,checked:evidence,consent:''}});
      return;
    }
  }else if(t.orderFields?.lettering)info.push('레터링 '+t.orderFields.lettering);
  card.store=saved.store;card.channel=saved.channel;
  const choice=(id,text,extra={})=>({id,label:text,key,value:{...saved,...extra,stage:id}});
  if(saved.stage==='quoted'){
    const own=usable(ctx.hours);
    if(ctx.hours&&!own)return hold('저장해 둔 영업시간을 읽지 못해 그때 받을 수 있는지 확인하지 못했습니다. 가게 업무의 자료 탭에서 「영업시간」을 다시 저장해 주세요.');
    const conflict=capacity(booked,key,own?{...saved,dayLimit:own.dayLimit}:saved);
    if(conflict){
      card.capacityConflict=true;
      const note=sameMail&&t.orderFields&&shopNote({fields:t.orderFields,hints:source.proof?.hints},
        t.evidence||t.request||'',{...ctx,orderRules:rulesOf(ctx,t)});
      return hold(conflict+(note?.amount===amount&&note.date===date&&note.time===time?
        alternatives(ctx,booked,key,t,source.proof,note):''));
    }
    const latest=own?.leadHours?Math.min(deadline,minute(date,time)-own.leadHours*60):deadline;
    if(latest<=minute(ctx.today,ctx.nowHHmm))return hold('최소 준비시간 또는 시간당 제작 한도를 확인하세요.');
    if(shuts(own,date,time))return hold(SHUT);
    card.validUntil=new Date(latest*60000).toISOString().slice(0,16).replace('T',' ');
    info.push('견적 전달 후 회신 대기 중입니다. 제작 일정과 고객의 동의를 확인하면 예약으로 표시하세요.');
    card.choices.unshift(choice('reserved',won(amount)+' 고객 합의와 제작 가능 확인',{agreed:ctx.today}));
    if(!response&&sameMail&&!saved.followed&&saved.quotedDay&&!ctx.statementError&&
        Date.parse(ctx.today)-Date.parse(saved.quotedDay)>=2*86400000&&!same(ctx.tables.입금,ref).length){
      card.urgent=true;card.followDue=true;
      info.push(saved.quotedDay+' 견적 전달 후 회신을 확인하지 못했습니다. 다른 경로의 답장과 연락 동의도 확인해 주세요.');
      const permission=mark(ctx.today,evidence);
      if(saved.followPermission===permission){
        card.draft='견적과 관련해 추가로 궁금하신 점이나 변경을 원하시는 부분이 있으시면 편하실 때 답장해 주세요.';
        card.label='견적 후속 연락 초안 저장';
        card.choices.push({...choice('quoted','이미 안내함',{followed:true,followPermission:''}),id:'followed'});
      }else card.choices.push({...choice('quoted','미회신과 연락 동의 확인 후 초안 보기',{followPermission:permission}),id:'follow'});
      card.choices.push({...choice('quoted','견적 후속 연락 제외',{followed:true,followPermission:''}),id:'skipFollow'});
    }
  }else{
    delete card.validUntil;
    const record=ctx.statementError?{}:ledger(ctx,ref,saved);
    const settled=record?record.known&&record.diff===0:saved.manualPaid===true;
    if(record){
      card.settlement=record;
      info.push(record.known?'거래 대조 결과 입금 '+won(record.paid)+' / '+(record.diff<0?'초과 입금 ':'잔금 ')+won(Math.abs(record.diff)):
        '입금, 환불 또는 중복 거래를 확인해 주세요.');
      if(!settled&&saved.stage!=='reserved')card.title='정산을 다시 확인하세요 '+terms;
    }else if(!settled&&saved.stage==='picked'){
      info.push('기존 입금 자료를 확인할 수 없습니다. 재주문 안내를 보류했습니다.');
    }else if(!settled){
      info.push('입금 여부 미확인. 실제 전액 입금을 확인했을 때만 표시하세요.');
      card.choices.unshift(choice('paid',won(amount)+' 전액 입금을 직접 확인했어요',{manualPaid:true}));
    }else info.push('사장님이 전액 입금을 직접 확인했습니다. 매출 장부에는 기록하지 않았습니다.');
    card.due=date;
    card.urgent=!settled||date<=ctx.today&&saved.stage!=='picked';
    info.push('픽업 '+date+' '+time);
    if(settled&&saved.stage!=='picked'&&date<=ctx.today)
      card.choices.unshift(choice('picked','직접 전달 완료',{done:ctx.today}));
    if(saved.stage==='picked'&&settled){
      const due=new Date(Date.parse(saved.done)+30*86400000).toISOString().slice(0,10);
      info.push('재주문 검토일 '+due+' / 재연락에 동의한 경우에만 안내할 수 있습니다.');
      if(ctx.today>=due&&!saved.handled){
        if(saved.consent===mark(ctx.today,evidence,same(ctx.tables.입금,ref))){
          card.draft='안녕하세요. 이번에도 지난번과 같은 조건으로 준비해 드릴까요? 원하시는 날짜를 알려 주시면 되는 시간을 먼저 확인해 드리겠습니다.';
          card.label='재주문 연락문 저장';
          card.choices.unshift(choice('picked','오늘의 동의 확인 취소',{consent:''}));
        }else card.choices.unshift(choice('picked','이 고객의 재연락 동의를 원문에서 확인했어요',{consent:mark(ctx.today,evidence,same(ctx.tables.입금,ref))}));
        card.choices.push({...choice('picked','재연락하지 않기',{handled:true,consent:''}),id:'skip'});
      }
    }
  }
  card.detail=info.join('\n');
}
function desk(ctx,cards,notices){
  const tracked=Object.entries(ctx.state).filter(([k,v])=>k.startsWith('order_')&&label[v?.stage]);
  const booked=tracked.filter(([,v])=>active(v));
  for(const o of ctx.studioBooked||[])booked.push(['studio_'+o.id,o]);
  const owners=new Map();ctx.clashes=new Set();
  for(const [key,{ref}] of [...tracked,...ctx.liveOrders.map(item=>[keyOf(item.t),item])]){
    if(owners.has(ref)&&owners.get(ref)!==key)ctx.clashes.add(ref);
    owners.set(ref,key);
  }
  for(const item of ctx.liveOrders)if(cards.includes(item.card)&&!ctx.state[keyOf(item.t)])take(ctx,item,booked);
  for(const [key,v] of tracked)progress(ctx,cards,key,v,booked);
  const linked=new Set(cards.filter(c=>c.stage&&c.settlement).map(c=>c.ref));
  for(let i=cards.length-1;i>=0;i--){
    const c=cards[i];
    if(c.kind==='balance'&&c.blocked&&(linked.has(c.ref)||c.id==='sales-balance'&&linked.size&&
      !ctx.tables.견적?.length&&!ctx.tables.추가요청?.length&&ctx.tables.입금?.every(r=>linked.has(r.건번호))))cards.splice(i,1);
  }
  const first=cards.filter(c=>c.due<=ctx.today&&c.stage!=='picked');
  const debt=cards.filter(c=>c.settlement?.known&&c.settlement.diff>0);
  const late=cards.filter(c=>c.received&&c.received<ctx.today&&!c.blocked&&!c.stage);
  const quotes=cards.filter(c=>c.stage==='quoted'&&c.choices?.some(v=>v.id==='reserved'));
  const pending=cards.filter(c=>c.id.startsWith('inbox-')&&c.received&&!c.stage);
  const fresh=pending.filter(c=>c.received===ctx.today);
  const ready=pending.filter(c=>c.choices?.some(v=>v.id==='quoted'));
  const needs=pending.filter(c=>c.needsDetails);
  const clashes=cards.filter(c=>c.capacityConflict);
  const follow=quotes.filter(c=>c.followDue);
  const openChats=cards.filter(c=>c.id.startsWith('order-chat-')&&c.draft);
  const priority=c=>first.includes(c)?0:c.urgent?1:debt.includes(c)?2:late.includes(c)?3:quotes.includes(c)?4:5;
  if(![first,debt,late,quotes,fresh,ready,needs,openChats].some(a=>a.length)&&!cards.some(c=>c.urgent))return;
  cards.sort((a,b)=>priority(a)-priority(b));
  const detail=['오늘 받은 미처리 메일 '+fresh.length+'건','견적 검토 '+ready.length+'건 / 빠진 정보 요청 '+needs.length+'건',
    '대화 파일 답장 검토 '+openChats.length+'건 / 제작 한도 초과 '+clashes.length+'건',
    '오늘까지 픽업 '+first.length+'건','지난 문의 확인 '+late.length+'건','견적 회신 대기 '+quotes.length+'건 / 후속 확인 '+follow.length+'건',
    '거래를 확인한 잔금 '+debt.length+'건',...debt.slice(0,8).map(c=>c.ref+' '+(c.settlement.code==='KRW'?won(c.settlement.diff):c.settlement.code+' 금액은 정산 자료에서 확인'))];
  if(cakeShop(ctx.canon))cards.unshift({id:'order-day',kind:'work',title:'오늘 먼저 확인할 주문과 연락',detail:detail.join('\n'),blocked:true});
  else notices.unshift(detail.slice(3).join(' / '));
}
module.exports={desk,capacity,loads};
