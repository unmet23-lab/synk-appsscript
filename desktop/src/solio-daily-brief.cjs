'use strict';
// 가게 업무에서 오늘 목록으로 올리는 줄. 종류마다 하나이고 해당이 없으면 서지 않는다.
// 카드 번호에 날짜를 넣어, 오늘 넘긴 줄도 다음 날 남아 있으면 다시 선다. 주문의 줄은 든 주문(ids)도 함께 내어, 넘긴 날에도 새것이 더해지면 다시 선다.
// 글에는 저절로 바뀌는 말(사흘째)을 넣지 않는다. 글이 바뀌면 판이 바뀌어 누르던 저장이 되돌아온다
const won=n=>n.toLocaleString('ko-KR')+'원';
const byTime=(a,b)=>(a.date+a.time).localeCompare(b.date+b.time);
const LIST_MAX=6;
function money(o){
  if(o.source==='가져온 예약')return '받은 돈은 원래 장부에서 확인';
  if(!Number.isSafeInteger(o.paid))return '받은 돈을 아직 적지 않음';
  return o.paid===o.amount?'다 받음':'남은 돈 '+won(o.amount-o.paid);
}
// 지금 받을 돈. 나눠 받기로 한 주문은 오늘까지 받을 회차의 이름과 금액으로 말한다
const owed=o=>o.claim?.amount??o.amount-o.paid;
const part=o=>o.claim&&o.claim.label!=='남은 금액'?o.claim.label:'';
// 지금 돈을 볼 주문. 받은 돈을 아직 적지 않았으면 paid, 받을 날이 됐으면 due다.
// 조건을 정하는 중인 주문도 받을 날이 됐으면 함께 선다. 조건과 돈은 다른 일이다
const due=o=>(o.money||o.step)==='due',toCollect=({rows})=>['paid','due','amend'].flatMap(s=>rows.filter(o=>o.step===s&&(s!=='amend'||o.money))).sort(byTime);
// 오늘 건네거나 건네는 날이 지난 주문의 돈. 오늘 목록에서는 「건네기」 줄이 맡아 돈 줄에 서지 않지만 그 잔금도 지금 받을 돈이다.
// 받을 날을 정하지 않은 잔금은 건넬 때 받는 것으로 본다(solio-daily-ledger.cjs의 stepOf도 건넨 뒤에는 그렇게 본다).
// 조건을 정하는 중이라 아직 건넬 수 없는 주문(amend)은 받을 날을 정해 둔 것만 돈 줄에서 온다
const atHand=({rows,today})=>rows.filter(o=>['today','late'].includes(o.step)).map(o=>({...o,money:o.paid===null?'paid':o.paid<o.amount&&!(o.due>today)?'due':''})).filter(o=>o.money);
// 내 가게의 「가게 돈」이 보이는 요약(12-24). 받을 돈은 오늘의 돈 줄에 위의 주문을 더한 것이고, 잔액은 돈 탭의 「예상 잔액」이 쓰는 값 그대로다.
// 통장 잔액을 아직 적지 않았으면 cash는 null이다. orders는 확정한 주문의 수다
function purse({ledger,finance}){
  const rows=[...toCollect(ledger),...atHand(ledger)].sort(byTime),now=rows.filter(due),{base,flow}=finance,last=flow.at(-1)||base;
  return {owed:{count:now.length,sum:now.reduce((n,o)=>n+owed(o),0),blank:rows.length-now.length,id:rows[0]?.id||''},
    cash:base?{date:last.date,balance:last.balance,ahead:last.date>finance.today,short:finance.shortage,overdue:finance.overdue}:null,orders:finance.rows.length};
}
// 오늘 카드에서 바로 끝낼 수 있게 그 주문을 함께 싣는다(2026-12-23). 무엇을 누를 수 있는지는 화면이 가게 업무 방과 같은 규칙으로 정한다.
// 견적 비서와 가져온 예약은 여기서 적지 않으므로 누를 것이 없다(can이 비었다)
const FIELDS=['id','version','item','count','kinds','date','time','amount','paid','due','payments','claim','step','money','can','done','left','parts','delivered','confirmed','sentAt','mail','draft'];
// 카드에 따라 더 싣는 것은 남은 돈을 여쭐 글(note)과, 몇 분께 보낼지 셀 손님 이름(code), 견적 글에 드는 조건(terms, rush, rate, lines, tier)뿐이다
const LINE=['item','price','count','fee'],only=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
const jobOf=(o,more,per)=>o.can?{...only(o,FIELDS),...per(o),...more}:{id:o.id,item:o.item,date:o.date,time:o.time,amount:o.amount,step:o.step,can:[],out:true};
const table=(rows,what)=>[...rows.slice(0,LIST_MAX).map(o=>o.item+'  '+what(o)),
  ...(rows.length>LIST_MAX?['그 밖에  '+(rows.length-LIST_MAX)+'건']:[])];
// unit은 그 상품을 세는 말이다(solio-studio-orders.cjs의 counter). 「1벌 35,000원」으로 적은 상품은 오늘 카드와 거기서 복사하는 견적 글에서도 「30벌」이다
function brief({ledger,finance,routine,growth,orders:quotes=[],unit=()=>'개'}){
  const per=o=>{const word=unit(o.item);return word==='개'?{}:{unit:word};};
  const today=ledger.today,stamp=today.replaceAll('-',''),cards=[];
  const own=step=>ledger.rows.filter(o=>o.step===step);
  const add=(name,kind,title,line,rows,label,open,on=stamp,more={})=>cards.push({id:'day-'+name+'-'+on,kind,title,
    detail:[line,...rows].join('\n'),label,open,...more});
  // more를 주면 그 자리에서 끝낼 수 있는 일이다
  const orders=(name,kind,rows,one,many,line,what,more=null)=>{
    if(!rows.length)return;
    rows.sort(byTime);
    add(name,kind,rows.length===1?one(rows[0]):many(rows.length),line(rows),table(rows,what),'주문 보기',{tab:'orders',id:rows[0].id},stamp,
      {ids:rows.map(o=>o.id),...(more?{jobs:rows.map(o=>jobOf(o,more(o),per))}:{})});
  };
  const when=o=>o.date+' '+o.time;
  orders('hand','delivery',[...own('late'),...own('today'),...ledger.external.filter(o=>o.source==='가져온 예약'&&o.step==='today')],
    o=>o.item+(o.date<today?' 건넸는지 적기':' 오늘 건네기'),n=>'건넬 주문 '+n+'건 챙기기',
    rows=>{
      const past=rows.filter(o=>o.date<today).length,first=rows.find(o=>o.date===today);
      return [first?'오늘 '+first.time+'에 '+(rows.length-past>1?'첫 주문을':'주문을')+' 건넵니다.':'',past?'날짜가 지난 '+past+'건은 건넸는지 적어 주세요.':''].filter(Boolean).join(' ');
    },o=>(o.date<today?o.date+' ':'')+o.time+', '+money(o),()=>({}));
  // 받는 날을 앞두고 손님께 보낼 확인 글(solio-daily-ledger.cjs의 eveOf). 돈을 적을 주문도 전날이면 함께 선다
  orders('eve','delivery',ledger.rows.filter(o=>o.eve==='ask'),o=>o.item+' 확인 글 보내기',n=>'곧 건넬 주문 '+n+'건 확인 글 보내기',
    ()=>'약속을 잊지 않으시도록 받는 날 전에 보내는 글입니다.',when,o=>o.code?{code:o.code}:{});
  // 확정한 뒤 바꾸는 중인 조건(amend)은 메일로 답이 왔으면 「답 보기」에, 아니면 「조건 바꾸기」에 함께 선다
  const told=own('amend').filter(o=>o.shared),open=own('amend').filter(o=>!o.shared),asks=o=>o.step==='change'||o.amend.change;
  orders('change','lead',[...own('change'),...open],o=>o.item+(asks(o)?' 조건 바꿔 답하기':' 바꾼 조건 정하기'),
    n=>open.length?'조건이 바뀌는 주문 '+n+'건 정하기':'조건을 바꿔 달라는 주문 '+n+'건 답하기',
    rows=>rows.every(asks)?'손님이 다른 조건을 원합니다. 조건을 바꿔 견적을 다시 보내 주세요.':
      rows.some(asks)?'손님이 다른 조건을 원하거나, 바꾼 조건의 답을 아직 적지 않은 주문입니다.':
        '바꾼 조건의 답을 아직 적지 않았습니다. 바꾼 대로 할지, 앞 약속 그대로 둘지 정해 주세요.',when);
  orders('reply','lead',[...own('heard'),...told],o=>o.item+' 견적에 온 답 보기',n=>'답이 온 견적 '+n+'건 보기',
    rows=>rows.length===told.length?'바꾼 조건을 보낸 메일에 답이 왔습니다. 읽어 보고 그대로 바꿀지 정해 주세요.':
      '보낸 견적에 메일로 답이 왔습니다. 예약을 확정할지, 조건을 바꿀지 정해 주세요.',when);
  orders('money','balance',toCollect(ledger),o=>o.item+(due(o)?' '+(part(o)||'남은 돈')+' 확인하기':' 받은 돈 적기'),
    n=>'받을 돈 '+n+'건 확인하기',rows=>{
      const known=rows.filter(due);
      return known.length?'지금 받을 돈이 '+won(known.reduce((n,o)=>n+owed(o),0))+' 있습니다.':'받은 돈을 아직 적지 않은 주문입니다.';
    },o=>(o.delivered?'건넨 주문, ':'')+(due(o)&&part(o)?part(o)+' '+won(owed(o)):money(o)),o=>({note:growth.jobs?.find(j=>j.id===o.id)?.draft||''}));
  orders('quiet','lead',own('quiet'),o=>o.item+' 견적 다시 연락하기',n=>'답이 없는 견적 '+n+'건 다시 연락하기',
    rows=>'보낸 지 이틀이 지나도록 답이 없습니다. 견적 '+(rows.length>1?'합계 ':'금액은 ')+won(rows.reduce((n,o)=>n+o.amount,0))+(rows.length>1?'입니다.':'입니다.'),when,()=>({}));
  orders('send','lead',own('unsent'),o=>o.item+' 견적 보내기',n=>'아직 안 보낸 견적 '+n+'건 보내기',
    ()=>'만들어 두고 아직 손님께 보내지 않은 견적입니다.',when,o=>{
      const q=quotes.find(x=>x.id===o.id)||{};
      return {terms:q.terms||'',rush:!!q.rush,rate:q.rate||0,...(q.lines?.length?{lines:q.lines.map(l=>({...only(l,LINE),...per(l)}))}:{}),...(q.tier?{tier:only(q.tier,['min','sale'])}:{})};
    });
  const risks=growth.stock?.risks||[];
  if(risks.length)add('materials','work','납기 전에 모자라는 재료 확인하기',
    '주문에 쓸 재료가 제때 도착하는지 확인하세요. 발주 문의와 손님께 보낼 글을 준비했습니다.',
    table(risks,r=>r.date+'까지 '+r.name+' '+r.short+' 부족'),'재고 보기',{tab:'data',id:'stock'},stamp,{ids:risks.map(x=>x.id)});
  const follow=ledger.rows.filter(o=>o.remakes?.some(x=>!x.done&&!x.voided)||['missing','issue'].includes(o.ack?.status));
  orders('aftercare','delivery',follow,o=>o.item+' 수령과 교환 확인하기',n=>'수령과 교환 '+n+'건 확인하기',
    ()=>'해결하지 않은 수령 문제나 다시 건넬 물건입니다.',o=>o.remakes?.some(x=>!x.done&&!x.voided)?'재제작 중':o.ack.status==='missing'?'미수령':'이상 접수');
  const repeat=ledger.rows.filter(o=>o.monthly&&!o.monthly.used&&Date.parse(o.monthly.date)-Date.parse(today)<=14*86400000);
  orders('monthly','work',repeat,o=>o.item+' 정기 주문 준비하기',n=>'정기 주문 '+n+'건 준비하기',
    ()=>'재료와 작업 일정을 확인한 뒤 새 견적을 준비하세요.',o=>o.monthly.date+' '+(o.monthly.blocked||'견적 준비'));
  const {shortage,overdue}=finance;
  if(shortage)add('cash','balance','모자라는 돈 미리 확인하기',shortage.date+'에 '+won(-shortage.balance)+'이 모자랄 수 있습니다.',
    overdue?['처리했는지 적을 지난 일정  '+overdue+'건']:[],'돈 보기',{tab:'money',id:'cash'},stamp,{short:true});
  else if(overdue)add('cash','balance','지난 수입과 지출 '+overdue+'건 적기','적어 둔 날이 지났습니다. 실제로 들어오고 나갔는지 적어 주세요.',[],'돈 보기',{tab:'money',id:'cash'});
  const jobs=routine.jobs.filter(r=>r.next<=today&&!r.paused);
  if(jobs.length)add('job','work',jobs.length===1?jobs[0].title.slice(0,40)+' 끝내기':'오늘 할 일 '+jobs.length+'가지 끝내기',
    jobs.length===1?'단계 '+jobs[0].steps.length+'개 가운데 '+jobs[0].checked.length+'개를 마쳤습니다.':'정해 둔 날이 된 일입니다.',
    jobs.length===1?[]:[...jobs.slice(0,LIST_MAX).map(r=>r.title+'  '+r.steps.length+'개 가운데 '+r.checked.length+'개 마침'),
      ...(jobs.length>LIST_MAX?['그 밖에  '+(jobs.length-LIST_MAX)+'가지']:[])],'할 일 보기',{tab:'routine',id:jobs[0].id},stamp,
    {jobs:jobs.map(r=>({id:r.id,next:r.next,title:r.title,steps:r.steps,checked:r.checked,every:r.every}))});
  // 손님께 먼저 연락하는 일은 급하지 않다. 번호에 그 주의 월요일을 넣어, 넘기면 그 주에는 다시 서지 않는다
  const call=growth.people.filter(p=>p.call),at=Date.parse(today),monday=new Date(at-(new Date(at).getUTCDay()+6)%7*86400000).toISOString().slice(0,10);
  if(call.length)add('people','lead',call.length===1?call[0].code+' 손님께 연락하기':'연락해 볼 손님 '+call.length+'명 챙기기',
    call.length===1?call[0].call.why:'다시 주문할 때가 됐거나 주문이 뜸해진 손님입니다.',
    call.length===1?[]:[...call.slice(0,LIST_MAX).map(p=>p.code+'  '+p.call.short),...(call.length>LIST_MAX?['그 밖에  '+(call.length-LIST_MAX)+'명']:[])],
    '손님 보기',{tab:'data',id:'people'},monday.replaceAll('-',''));
  return cards;
}
module.exports={brief,purse};
