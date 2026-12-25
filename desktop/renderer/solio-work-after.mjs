import { h, T, btn, field, tick, para, lines, rowTable, sub, acts, draftBox } from './solio-work-kit.mjs';
import { rowOf, won, num, numOf, countKo, totalKo, dayKo, dayShort, clockKo, josa, sayDays, whenKo } from './solio-work-model.mjs';
import { refOf } from './solio-work-sums.mjs';
import { fold } from './solio-work-supply.mjs';

const actions = {
  visit:'남은 약속 바꾸기', fixPart:'건넨 수량 고치기', offerRest:'남은 수량 변경 견적', acceptRest:'변경 답 확인', dropRest:'변경안 거두기',
  creditIn:'예치금 받기', creditUse:'예치금 쓰기', creditBack:'예치금 반환', ack:'수령 확인', remake:'교환과 재제작', voidRemake:'재제작 기록 취소', redeliver:'다시 건넸어요',
  monthly:'정기 주문 설정'
};
const saved = {
  offerRest:'변경 견적을 만들었습니다. 손님께 주소를 보내 주세요.', acceptRest:'손님이 확인한 조건으로 바꿨습니다.', dropRest:'변경안을 거두었습니다. 이전 약속 그대로입니다.',
  creditIn:'예치금으로 받은 돈을 적었습니다.', creditUse:'예치금을 이 주문에 썼다고 적었습니다. 새로 받은 돈으로 세지 않습니다.', creditBack:'예치금을 돌려드렸다고 적었습니다.',
  ack:'손님의 답을 적었습니다.', remake:'재제작 비용을 적었습니다. 다시 건넨 뒤 「다시 건넸어요」를 눌러 주세요.', voidRemake:'재제작 기록을 취소했습니다.', redeliver:'다시 건넸다고 적었습니다. 손님이 받았는지 새로 확인해 주세요.'
};
const status = [['received','수령 완료'],['missing','미수령'],['issue','이상 접수'],['resolved','해결 완료']];
const used = {creditIn:'받음',creditUse:'주문에 씀',creditBack:'돌려드림'};
const statusOf = x => status.find(([v])=>v===x?.status)?.[1] || '';
const trouble = x => ['missing','issue'].includes(x?.status);
const waiting = r => (r.remakes||[]).filter(x=>!x.done&&!x.voided);
/* 다시 만들 것이 남아 있으면 끝난 답을 고르지 못하고, 해결 완료는 앞서 문제가 있을 때만 고른다 */
const latest = r => r.ack??(r.remakes?.some(x=>x.done&&!x.voided)?r.ackHistory?.at(-1):null);
const answers = r => status.filter(([v])=>waiting(r).length?['missing','issue'].includes(v):v!=='resolved'||trouble(latest(r)));
const nameOf = (r,op) => 'care:'+r.key+':'+op;
const copy = (label,text) => draftBox({label,text},{do:'copyText',text,ok:'글을 복사했습니다. 원래 대화에서 손님을 확인하고 보내 주세요.'});
const quantity = (r,part) => part.qty.map((v,i)=>v?r.goods[i].item+' '+countKo(v,r.goods[i]):'').filter(Boolean).join(', ');
/* 그 품목을 세는 말. 「1벌 35,000원」으로 적은 상품이면 「3벌」과 「한 벌」이다 */
const goodOf = (r,item) => r.goods.find(g=>g.item===item), unitOf = (r,item) => goodOf(r,item)?.unit||'개', count = (r,item,n) => countKo(n,goodOf(r,item)), each = (r,item,price) => '한 '+unitOf(r,item)+' '+won(price);
const link = (op,index) => btn(actions[op],{do:'careOpen',op,index},{small:true,key:op+':'+index});
const text = s => String(s??'').trim();
const number = s => text(s)?numOf(s):null;
const orZero = s => text(s)?numOf(s):0;
const mark = r => JSON.stringify([r.version,r.parts,r.amount,r.paid,r.date,r.time,r.delivered,r.ack,latest(r),r.remakes,r.residualChanges,r.creditHistory,r.code,r.proposal?.version,r.monthly?.date]);
const priceOf = (r,item) => r.residualChanges?.findLast(x=>x.item===item)?.price??r.goods.find(x=>x.item===item)?.price;
function begin(c,r,op,index=0,stamp=''){
  const k=nameOf(r,op),line=r.parts?.[index],left=r.goods.find(x=>x.left>0),was=c.forms[k];
  c.s.care={key:r.key,op};
  // 같은 기록을 적다가 닫았으면 적던 값을 돌려준다. 확인 표시는 다시 받는다
  if(!stamp&&was&&c.typed(k)&&was.base===mark(r)&&was.index===String(index)){was.sure=false;c.open('care');return;}
  c.drop(k);
  const f=c.form(k),item=(op==='offerRest'?left:r.goods.find(x=>x.count>x.left))?.item||'',price=priceOf(r,item);
  Object.assign(f,{base:mark(r),index:String(index),item,date:op==='fixPart'?line?.date:op.startsWith('credit')?c.w.today:stamp.slice(0,10)||r.date,
    time:stamp.slice(11)||r.time,reason:'',note:'',reply:'',spec:'',status:answers(r)[0][0],ref:op==='creditUse'?refOf('U',c.w.today,c.now()):'',amount:'',sure:false,qty:'1',
    material:'',minutes:'',hour:r.expense?.hour!=null?String(r.expense.hour):'',price:price==null?'':String(price),day:String(r.monthly?.day||Number(r.date.slice(-2))),
    take:'yes',...Object.fromEntries((line?.qty||[]).map((q,i)=>['q'+i,String(q)]))});
  c.open('care');
}
export function visitAt(c,r,stamp){begin(c,r,'visit',0,stamp);}
const asked = {offerRest:'공개할 사양과 변경 금액을 확인했습니다',acceptRest:'원래 대화에서 손님과 회신을 대조했습니다',creditUse:'손님이 이번 주문에 쓰는 데 동의했습니다',
  creditIn:'더 받은 금액과 손님의 예치 동의를 확인했습니다',creditBack:'실제로 반환한 돈을 확인했습니다',ack:'손님이 보내신 답과 대조했습니다',redeliver:'실제로 다시 건넸습니다'};
// 급행료는 전체를 반올림한다. 차액만 반올림하면 확인할 금액과 실제 견적이 1원씩 달라질 수 있다.
export function restQuote(r,f,rate=0){
  const line=r.goods.find(x=>x.item===f.item&&x.left>0),price=number(f.price),prior=priceOf(r,f.item);
  const wrong=msg=>({delta:null,prior,rate,problem:msg});
  if(!line)return wrong('남은 품목을 다시 골라 주세요.');
  if(!(price>0))return wrong('바꿀 단가를 적어 주세요.');
  const base=r.goods.reduce((sum,x)=>sum+x.price*x.count,0);
  const before=(r.residualChanges||[]).reduce((sum,x)=>sum+(x.price-x.prior)*x.count,base);
  const gross=n=>Math.round(n*(100+rate)/100);
  const delta=gross(before+(price-prior)*line.left)-gross(before),total=r.amount+delta;
  if(!Number.isSafeInteger(total)||total<=0||total>1e12||gross(price*line.left)>1e12)return wrong('변경 금액을 다시 확인해 주세요.');
  return {delta,prior,rate,problem:r.paid>total?'이미 받은 '+won(r.paid)+'보다 적은 금액으로는 바꿀 수 없습니다.':''};
}
const rateFor=(c,r)=>c.w.orders.find(x=>x.id===r.id)?.rate||0;
/* 저장하기 전에 채우거나 고칠 것 하나. 없으면 빈 글이다 */
function lack(op,r,f,t,offer){
  const why=text(f.reason)?'':'까닭을 적어 주세요.',i=Number(f.index);
  if(op==='visit')return !f.date||!f.time?'새 날짜와 시각을 적어 주세요.':f.date<t?'오늘이나 그 뒤로 골라 주세요.':f.date===r.date&&f.time===r.time?'지금 약속과 다른 날짜나 시각을 골라 주세요.':why;
  if(op==='fixPart'){
    const part=r.parts[i],qty=r.goods.map((_,n)=>number(f['q'+n]));
    if(!part)return '전달 기록을 다시 골라 주세요.';
    if(qty.some(x=>x===null||x<0)||!qty.some(Boolean))return '실제로 건넨 수량을 적어 주세요.';
    const over=r.goods.find((g,n)=>qty[n]>g.left+part.qty[n]);
    if(over)return over.item+'의 수량이 주문보다 많습니다.';
    if(r.goods.every((g,n)=>qty[n]===g.left+part.qty[n]))return '모두 건넸으면 건넨 것으로 적어 주세요. 여기에는 남은 수량이 있어야 합니다.';
    return !f.date||f.date>t?'건넨 날은 오늘까지로 적어 주세요.':f.date===part.date&&qty.every((x,n)=>x===part.qty[n])?'고칠 날짜나 수량을 적어 주세요.':why;
  }
  if(op==='offerRest')return offer.problem||(!text(f.spec)?'손님에게 보일 사양을 적어 주세요.':!f.date||!f.time||f.date<t?'건넬 날짜와 시각을 오늘이나 그 뒤로 적어 주세요.':'');
  if(op==='acceptRest')return text(f.reply)?'':'손님이 확인 주소에서 보낸 답을 모두 붙여 넣어 주세요.';
  if(op.startsWith('credit')){
    const n=number(f.amount),most=op==='creditUse'?Math.min(r.credit,r.balance??0):op==='creditBack'?r.credit:Infinity;
    return !(n>0)?'금액을 적어 주세요.':n>most?won(most)+'까지 적을 수 있습니다.':!f.date||f.date>t?'날짜는 오늘까지로 적어 주세요.':!/^[a-z0-9-]{1,40}$/i.test(f.ref)?'거래 번호를 영문, 숫자, 하이픈으로 적어 주세요.':'';
  }
  if(op==='ack')return !answers(r).some(([v])=>v===f.status)?'현재 상태에 맞는 답을 골라 주세요.':trouble(f)&&!text(f.note)?'어떤 문제인지 적어 주세요.':f.status===r.ack?.status&&f.note===r.ack.note?'이미 적은 답과 같습니다.':'';
  if(op==='remake'){
    const g=r.goods.find(x=>x.item===f.item),most=g?g.count-g.left:0,qty=number(f.qty);
    return !(qty>0&&qty<=most)?'다시 만든 수량은 '+countKo(1,g)+'에서 '+countKo(most,g)+' 사이로 적어 주세요.':['material','minutes','hour'].some(x=>orZero(f[x])===null||orZero(f[x])<0)?'비용과 시간은 숫자로 적어 주세요. 없으면 비워 두면 됩니다.':why;
  }
  if(op==='voidRemake')return why;
  if(op==='monthly'&&f.take==='yes'){const day=number(f.day);return day>=1&&day<=31?'':'1일부터 31일 사이로 적어 주세요.';}
  return '';
}
function panel(c,r,op){
  const k=nameOf(r,op),f=c.forms[k],t=c.w.today;
  if(!f)return null;
  const input=(n,label,o={})=>field(k+'|'+n,label,f[n]??'',o);
  const money=(n,label,unit='원')=>input(n,label,{unit,num:true,max:13});
  const date=input('date','날짜',{type:'date',...(['visit','offerRest'].includes(op)?{min:t}:{until:t})});
  const time=input('time','시각',{type:'time'}),reason=input('reason','까닭 (연락처 제외)',{max:80,wide:true});
  const group=(...children)=>h('div',{cls:'fs',key:'inputs'},...children);
  const offer=op==='offerRest'?restQuote(r,f,rateFor(c,r)):null;
  const p=r.proposal,rows=[],i=Number(f.index),price=number(f.price),changed=f.base!==mark(r),miss=changed?'':lack(op,r,f,t,offer);
  if(op==='visit')rows.push(para('지금 약속은 '+whenKo(r,t)+'입니다.'),group(date,time,reason),
    f.date&&f.time?copy('일정 안내','안녕하세요. 남은 '+josa(totalKo(r.left,r),'은/는')+' '+dayKo(f.date)+' '+clockKo(f.time)+'에 건네드려도 괜찮을까요?'):null);
  if(op==='fixPart'&&r.parts[i])rows.push(para('고치기 전: '+dayKo(r.parts[i].date,t)+' '+quantity(r,r.parts[i])),
    group(date,...r.goods.map((g,n)=>money('q'+n,g.item,g.unit||'개')),reason));
  if(op==='offerRest'){
    const left=r.goods.filter(g=>g.left>0),g=left.find(x=>x.item===f.item),{prior,rate,delta}=offer;
    rows.push(group(input('item','남은 품목',{options:left.map(x=>[x.item,x.item+' '+countKo(x.left,x)])}),money('price','바꿀 단가'),
      input('spec','손님에게 보일 사양',{max:80,wide:true}),date,time),
      rowTable([['지금 단가',each(r,f.item,prior)],...(delta===null?[]:[['바뀔 단가',each(r,f.item,price)+', 남은 '+countKo(g.left,g)],
        ['변경 후 전체',won(r.amount+delta)+(delta?', '+won(Math.abs(delta))+(delta>0?' 늘어남':' 줄어듦'):', 금액은 그대로')+(rate?' (급행료 포함)':'')]])]),
      para('앞서 건넨 수량의 단가는 그대로입니다. 손님의 확인 답을 대조하기 전까지 이전 조건을 유지합니다.','tip'));
  }
  if(op==='acceptRest'&&p)rows.push(para(p.item+' '+count(r,p.item,p.count)+', '+each(r,p.item,p.price)+', 전체 '+won(p.total)+'으로 바꾸는 답인지 확인해 주세요.'),input('reply','손님이 보낸 확인 답 전체',{rows:4,max:1500,wide:true}));
  if(op==='dropRest')rows.push(para('작성한 변경안만 거둡니다. 앞서 약속한 날짜와 금액은 그대로입니다.'));
  if(op.startsWith('credit')){
    const n=number(f.amount),ok=n>0&&!miss;
    rows.push(para(r.code+' 예치금 '+won(r.credit)+(op==='creditUse'?', 이 주문에서 받을 돈 '+won(r.balance):'')),
      para(op==='creditIn'?'주문 대금은 빼고 더 받은 돈만 적어 주세요. 번호는 은행 거래마다 하나씩 적어 같은 입금을 두 번 적지 않게 합니다.':op==='creditUse'?'앞서 받아 둔 돈에서 냅니다. 통장에 새로 들어온 돈으로 세지 않습니다.':'실제로 송금한 뒤 적어 주세요. 이 화면에서는 돈을 보내지 않습니다.','tip'),
      group(date,money('amount','금액'),input('ref','고유 거래 번호',{hint:'영문, 숫자, 하이픈',max:40})),
      ok?para('저장하면 예치금은 '+won(r.credit+(op==='creditIn'?n:-n))+(op==='creditUse'?', 이 주문에서 받을 돈은 '+won(r.balance-n):'')+'이 됩니다.','tip'):null,
      ok&&r.creditHistory?.some(x=>x.op===op&&x.date===f.date&&x.amount===n)?para('같은 날 같은 금액이 이미 있습니다. 두 번 적는 것이 아닌지 확인해 주세요.','tip bad'):null);
  }
  if(op==='ack'){
    const again=(r.remakes||[]).filter(x=>x.done&&!x.voided).map(x=>x.done).sort().at(-1),on=again||r.done;
    rows.push(copy('수령 확인 요청','안녕하세요. '+(on?dayKo(on)+'에 ':'')+(again?'다시 ':'')+'전달해 드린 '+josa(r.item,'을/를')+' 잘 받으셨나요? 받지 못하셨거나 문제가 있으면 이 대화로 알려 주세요.'),
      group(input('status','손님의 답',{options:answers(r)}),input('note','확인할 내용 (연락처 제외)',{max:80,wide:true})),
      waiting(r).length?para('다시 건넬 것이 남아 있어 수령이나 해결 완료로 적을 수 없습니다. 다시 건네거나 재제작 기록을 취소한 뒤 적어 주세요.','tip'):null);
  }
  if(op==='remake'){
    const cost=orZero(f.material)+Math.ceil(orZero(f.minutes)*orZero(f.hour)/60);
    rows.push(waiting(r).length?para('아직 다시 건네지 않은 재제작이 '+num(waiting(r).length)+'건 있습니다. 같은 것을 또 적는지 확인해 주세요.','tip bad'):null,
      para('다시 만드는 데 든 비용만 적어 주세요. 기본 원가에는 넣지 마세요.','tip'),
      group(input('item','품목',{options:r.goods.filter(x=>x.count>x.left).map(x=>[x.item,x.item])}),money('qty','다시 만든 수량',unitOf(r,f.item)),money('material','재료비'),money('minutes','추가 시간','분'),money('hour','시급'),reason),
      cost>0?para('다시 드는 비용은 모두 '+won(cost)+'입니다.','tip'):null);
  }
  if(op==='voidRemake'&&r.remakes[i])rows.push(para(r.remakes[i].item+' '+count(r,r.remakes[i].item,r.remakes[i].qty)+'에 들었다고 적은 '+won(r.remakes[i].cost)+'을 원가에서 뺍니다.'),group(reason));
  if(op==='redeliver'&&r.remakes[i])rows.push(para(r.remakes[i].item+' '+josa(count(r,r.remakes[i].item,r.remakes[i].qty),'을/를')+' 오늘 다시 건넨 것으로 적습니다. 손님이 받았는지는 따로 확인합니다.'));
  if(op==='monthly')rows.push(group(input('take','반복 여부',{options:[['yes','매월 준비'],['no','그만 준비']]}),f.take==='yes'?money('day','매월 받는 날','일'):null),
    para('그날이 없는 달은 말일로 준비합니다. 견적을 보내거나 예약을 확정하기 전에 직접 확인할 수 있습니다.','tip'));
  return h('section',{cls:'pan',key:k,'data-pan':'care'},sub(actions[op]),rows,
    changed?para('주문이 바뀌었습니다. 닫고 다시 확인하세요.','tip bad'):[miss?para(miss,offer?.problem?'tip bad':'tip'):null,tick(k+'|sure',asked[op]||'내용을 확인했습니다',f.sure,{off:!!offer?.problem})],
    acts(btn(op==='offerRest'?'변경 견적 만들기':'확인하고 저장',{do:'careSave',op},{go:true,off:changed||!!miss||!f.sure}),btn('닫기',{do:'closePanel'},{text:true})));
}
/* 손님 수령: 지금 상태를 한 줄로 말하고, 지난 답은 접어 둔다. 다시 건네면 앞의 답은 끝난 것이 아니라 새 답을 기다린다 */
function received(c,r){
  const t=c.w.today,ack=r.ack,past=[...(r.ackHistory||[])].reverse(),remakes=(r.remakes||[]).map((x,i)=>[x,i]),open=remakes.filter(([x])=>!x.done&&!x.voided),closed=remakes.filter(([x])=>x.done||x.voided);
  const again=closed.filter(([x])=>!x.voided).map(([x])=>x.done).sort().at(-1);
  const say=ack?statusOf(ack)+', '+dayKo(ack.date,t)+' 확인'+(ack.note?'. '+ack.note:''):again?dayKo(again,t)+' 다시 건넸습니다. 손님이 받았는지 새로 확인해 주세요.':'수령 답변을 아직 기록하지 않았습니다.';
  const row=([x,i],tools)=>h('div',{key:'remake:'+i,cls:'ev'},h('span',null,T(x.item+' '+count(r,x.item,x.qty)+', '+won(x.cost)),
    h('small',null,T(x.reason+(x.minutes?', '+num(x.minutes)+'분':''))),h('small',null,T(x.voided?'취소함, '+x.voidReason:x.done?dayKo(x.done,t)+' 다시 건넴':'아직 다시 건네지 않음'))),tools?h('span',{cls:'qs'},link('redeliver',i),link('voidRemake',i)):null);
  return h('section',{key:'after',cls:'evs'},sub('수령 확인과 교환'),para(say,ack||again?'p':'tip'),
    open.length?para('다시 건넬 것이 '+num(open.length)+'건 남아 있습니다. 건넨 뒤 수령 답을 새로 확인해 주세요.','tip bad'):trouble(ack)?para('아직 해결되지 않았습니다. 다시 만들면 비용을 적고, 해결되면 「수령 확인」에서 해결 완료로 적어 주세요.','tip bad'):null,
    acts(link('ack',0),link('remake',0)),open.map(x=>row(x,true)),
    fold('acks','최근 답장 기록 '+num(Math.min(past.length,10))+'건 보기',rowTable(past.slice(0,10).map(x=>[dayKo(x.date,t),statusOf(x)+(x.note?', '+x.note:'')]))),
    fold('remakes','끝난 재제작 기록 '+num(closed.length)+'건 보기',closed.map(x=>row(x,false))));
}
function account(c,r){
  const t=c.w.today,m=r.monthly,list=[...(r.creditHistory||[])].reverse(),unknown=r.paid==null,full=!unknown&&r.paid===r.amount;
  const how=full?'':unknown?'예치금은 이 주문 대금을 다 받은 뒤 적습니다. 아직 받은 돈이 없으면 먼저 0원으로 확인해 주세요.'
    :!(r.balance>0)?'받은 돈과 주문 금액을 먼저 대조해 주세요.'
    :'남은 '+won(r.balance)+'을 받아 적은 뒤에 더 받은 돈을 예치금으로 적을 수 있습니다.'+(r.credit>0?' 있는 예치금은 지금 이 주문에 쓸 수 있습니다.':'');
  return h('section',{key:'account',cls:'evs'},sub(T(r.code+' 예치금 '+won(r.credit||0))),how?para(how,'tip'):null,
    acts(unknown&&r.can.includes('correct')?btn('받은 돈 0원으로 확인',{do:'unpaid',key:r.key},{small:true,key:'zero'}):null,full?link('creditIn',0):null,r.credit>0&&r.balance>0?link('creditUse',0):null,r.credit>0?link('creditBack',0):null,link('monthly',0)),
    fold('credits','예치금 기록 '+num(Math.min(list.length,10))+'건 보기',rowTable(list.slice(0,10).map(x=>[dayKo(x.date,t),(x.op==='creditUse'?x.id===r.id?'이 주문에 씀':'다른 주문에 씀':used[x.op])+' '+won(x.amount)+', 번호 '+x.ref]))),
    m?[sub('매월 '+m.day+'일 정기 주문'),m.used?para(dayKo(m.date,t)+' 회차의 견적을 만들었습니다.'):[para('다음은 '+whenKo(m,t)+'입니다. 견적을 만들고 손님이 확인해야 예약됩니다.'),m.blocked?para(m.blocked+' 시간은 견적에서 변경할 수 있습니다.','tip bad'):null,
      h('div',{key:'monthlyQuote',cls:'do'},btn(dayKo(m.date,t)+' 견적 열기',{do:'startMonthly',key:r.key},{small:true}))],fold('monthly','준비할 재료와 일정 보기',lines(sayDays(m.draft,t)))]:null);
}
export function afterBox(c,r){
  if(!r.own||!r.confirmed)return null;
  const t=c.w.today,p=r.proposal,late=p&&p.expires<=c.now(),parts=r.parts||[],fix=!r.returns?.length&&!r.residualChanges?.length&&!p&&!r.delivered&&!r.amend;
  const open=c.panel==='care'&&c.s.care?.key===r.key,show=op=>link(op,0);
  const given=parts.map((a,i)=>h('div',{key:'part:'+i,cls:'ev'},h('span',null,T(dayKo(a.date,t)+' '+quantity(r,a)+' 건넴')),fix?link('fixPart',i):null)).reverse();
  const changes=(r.residualChanges||[]).map(x=>[x.spec,x.item+' '+count(r,x.item,x.count)+', '+each(r,x.item,x.price)]).reverse();
  return [
    open?panel(c,r,c.s.care.op):null,
    parts.length&&!r.delivered&&!r.amend?h('section',{key:'visits',cls:'evs'},
      sub('남은 약속과 전달 기록'),given.slice(0,3),fold('parts','앞서 건넨 기록 '+num(given.length-3)+'건 보기',given.slice(3)),
      p?[para(late?'답할 기한이 지났습니다. 이 변경안을 거두고 필요하면 새로 만들어 주세요.':'아직 바뀌지 않았습니다. 손님의 답을 대조할 때까지 이전 약속과 금액을 유지합니다.',late?'tip bad':'tip'),
        rowTable([[p.spec,p.item+' '+count(r,p.item,p.count)+', '+each(r,p.item,p.price)],['새 약속',whenKo(p,t)],['확인하면 전체 금액',won(p.total)],['차액',p.delta?won(Math.abs(p.delta))+(p.delta>0?' 늘어남':' 줄어듦'):'없음']]),
        late?null:copy('손님이 확인할 변경 견적',p.link),para('변경안을 정한 뒤에 나머지를 건넨 것으로 적을 수 있습니다.','tip'),acts(late?null:show('acceptRest'),show('dropRest'))]:
        acts(show('visit'),!r.returns?.length?show('offerRest'):null)):null,
    changes.length>2?fold('changes','손님이 확인한 변경 조건 '+num(changes.length)+'건 보기',rowTable(changes)):changes.length?[sub('손님이 확인한 변경 조건'),rowTable(changes)]:null,
    r.partEdits?.length?fold('edits','약속과 수량을 고친 기록 '+num(r.partEdits.length)+'건 보기',rowTable([...r.partEdits].reverse().map(x=>[x.reason,x.op==='visit'?whenKo(x.before,t)+'에서 '+josa(whenKo(x.after,t),'으로/로')+' 바꿈':
      dayKo(x.before.date,t)+' '+quantity(r,x.before)+'에서 '+dayKo(x.after.date,t)+' '+josa(quantity(r,x.after),'으로/로')+' 고침']))):null,
    r.delivered?received(c,r):null,
    r.code?account(c,r):null
  ];
}
function payload(op,r,f){
  const {date,time,item,reply,ref,status}=f,index=Number(f.index),reason=text(f.reason),spec=text(f.spec),note=text(f.note);
  // 변경안을 거둘 때는 어느 변경안인지만 보낸다. 다른 칸에 적던 이유나 답은 싣지 않는다
  const data={
    visit:{nextDate:date,nextTime:time,reason},fixPart:{date,index,reason,qty:r.goods.map((_,i)=>number(f['q'+i]))},
    offerRest:{item,spec,price:number(f.price),date,time},acceptRest:{proposal:r.proposal?.version,reply},dropRest:{proposal:r.proposal?.version},
    ack:{status,note},voidRemake:{index,reason},remake:{seq:r.remakes?.length||0,item,qty:number(f.qty),material:orZero(f.material),minutes:orZero(f.minutes),hour:orZero(f.hour),reason},
    redeliver:{index},monthly:{take:f.take==='yes',day:number(f.day)}
  };
  const props=op.startsWith('credit')?{amount:number(f.amount),code:r.code,date,ref,consent:true}:data[op];
  return {...props,op,id:r.id,version:r.version,approved:true};
}
export const afterActs={
  careOpen(c,a){const r=rowOf(c.w,c.sel);if(r)begin(c,r,a.op,a.index);},
  async careSave(c,a){
    const r=rowOf(c.w,c.sel),k=r&&nameOf(r,a.op),f=c.forms[k];
    if(!f?.sure||mark(r)!==f.base||lack(a.op,r,f,c.w.today,a.op==='offerRest'?restQuote(r,f,rateFor(c,r)):null))return;
    const v=payload(a.op,r,f);
    if(await c.run(()=>c.daily('ledger',v,{again:false,look:w=>rowOf(w,r.key)}),saved[a.op]||'주문에 기록했습니다.')){
      // 저장하면 주문이 달라진다. 이 주문의 다른 칸에 적던 값도 다음 기록으로 넘기지 않는다
      for(const name of Object.keys(c.forms))if(name.startsWith('care:'+r.key+':'))c.drop(name);
      c.open('');
    }
  }
};
