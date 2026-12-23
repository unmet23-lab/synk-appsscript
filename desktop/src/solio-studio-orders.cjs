'use strict';

const {randomBytes}=require('node:crypto');
const {validDay,minute,shopNote,PRICED,priceLines,feeNames}=require('./solio-order-shop.cjs');
const {capacity}=require('./solio-order-desk.cjs');
const {cakeNote,stripUnitQuestions}=require('./solio-cake-inquiry.cjs');
const flow=require('./solio-studio-flow.cjs');
const fail=message=>{throw Error(message);};
const clock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const number=(n,max,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const contact=s=>/@|(?:\d[\s\p{P}\p{S}]*){9}|[\p{Cc}\p{Cf}]/u.test(s.normalize('NFKC')
  .replace(/(?<!\d)20\d\d[-.](?:0?[1-9]|1[0-2])[-.](?:0?[1-9]|[12]\d|3[01])\s+(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/g,'날짜'));
const clean=(s,max)=>typeof s==='string'&&s.length<=max&&!contact(s)&&!/[<>]|https?:/i.test(s);
const same=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase();
const won=n=>n.toLocaleString('ko-KR')+'원';
const dateAt=ms=>new Date(ms).toISOString();
function catalog(ctx){
  const prices=new Map();
  for(const line of priceLines(ctx.canon)){
    const m=PRICED.exec(line);
    // 「가족사진 250,000원, 4인 기준, 웨딩」처럼 이름 안에 값이 또 이어지면 여러 상품이 뭉친 줄이다. 추정하지 않는다
    if(!m||!clean(m[1],48)||/추가금|할인|예약금|수수료|한도|\d\s*원\s*[,~]/.test(m[1]))continue;
    const item=m[1].trim(),key=same(item),price=Number(m[2].replaceAll(',',''));
    if(key&&price)prices.set(key,prices.has(key)?null:{item,price});
  }
  return [...prices.values()].filter(Boolean).slice(0,80);
}
function parse(ctx,raw,previous){
  if(typeof raw!=='string'||!raw.trim()||raw.length>12000)fail('고객이 요청한 부분을 12,000자 안에서 선택하세요.');
  const text=raw.normalize('NFKC'),note=cakeNote(text);
  const info=note&&shopNote(note,text,ctx);
  let rest=same(text);
  const items=[];
  for(const row of catalog(ctx).sort((a,b)=>same(b.item).length-same(a.item).length)){
    const key=same(row.item);
    if(rest.includes(key)){items.push(row);rest=rest.replaceAll(key,' ');}
  }
  // 상품 이름에 든 숫자(증명사진 4장)는 수량이 아니다. 이름을 뺀 글에서 센다. 이름이 단위 낱말 하나(세트)면 뺄 것이 없다
  const asked=items.filter(row=>!/^(?:개|건|판|세트|장|명)$/.test(same(row.item))).reduce((t,row)=>t.replace(new RegExp([...same(row.item)].map(c=>c.replace(/[^\p{L}\p{N}]/u,'\\$&')).join('\\s*'),'gi'),' '),stripUnitQuestions(text));
  const mentions=[...asked.matchAll(/(?<![\d.,~\-])([1-9]\d{0,2})\s*(개(?!월)|건|판|세트|장|명)(?!\s*(?:당|에)\s*(?:얼마|₩|\d))/g)];
  const counts=[...new Set(mentions.map(m=>+m[1]))];
  const packaging=/포장|한\s*(?:봉|묶음|상자)에|(?:개|건|판|세트|장|명)\s*씩/.test(asked);
  const split=/먼저|우선|나머지|나눠|나누어|분할|일부만?/.test(asked);
  const keepCount=packaging||split;
  // 추가금이 적힌 것(토퍼, 레터링)을 부탁했으면 기본값을 단가로 넣지 않는다. 더한 값을 사람이 적는다
  const lettering=info?.fields.lettering,plus=feeNames(ctx.canon).some(name=>name==='레터링'?lettering&&lettering!=='없음':rest.includes(same(name)));
  const change=/변경|바[꾸꿔]|대신|말고|수정|아니라/.test(text);
  const stop=/취\s*소|쥐\s*소|환불|철회|하지\s*마|거절|안\s*할|(?<![가-힣])그만/.test(text);
  const warning=stop?'취소나 거절 가능성이 있습니다. 새 견적을 만들지 말고 고객과 확인하세요.':
    change?'변경 요청입니다. 기존 주문을 골라 변경 전후를 대조하세요.':
    note?.review||items.length>1||counts.length>1||plus?'모호한 조건이나 가격 질문이 있습니다. 고객이 적은 가격은 쓰지 않았습니다.':'잘린 문장과 고객의 마지막 요청을 원본에서 확인하세요.';
  const [match,y,m,d]=text.match(/\b(20\d\d)[./-](\d\d?)[./-](\d\d?)(?!\d)/)||[];
  const iso=match?[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-'):'';
  const times=[...text.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)/g)];
  const time=times.length===1&&!/오전|오후/.test(text)?times[0][0].padStart(5,'0'):'';
  if(previous&&!stop){
    const before=previous.lines?.[0]||previous;
    const transition=asked.match(/(\d+)\s*(개|건|판|세트|장|명)에서\s*(\d+)\s*\2/);
    const addWord=/(?:추가|더)/;
    const more=(mentions.length===1||mentions.length===2&&transition)&&
      /^\s*(?:만\s*)?(?:더(?!블)|추가)/.test(asked.slice(mentions.at(-1).index+mentions.at(-1)[0].length));
    const prices=[...asked.matchAll(/(?:단가|(?:개|장|건|판|세트|명)당)\s*([1-9][\d,]*)\s*(만?)원/g)];
    const asWon=(s,man)=>/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(s)?Number(s.replaceAll(',',''))*(man?10000:1):null;
    let unit=null,priceCheck=false;
    if(prices.length===1){
      const [p]=prices,after=asked.slice(p.index+p[0].length);
      const first=asWon(p[1],p[2]);
      const revised=after.match(/^\s*(?:에서|→|->)\s*(?:단가\s*)?([1-9][\d,]*)\s*(만?)원/);
      const moneyCount=[...asked.matchAll(/[\d,]+\s*만?원/g)].length;
      if(revised&&moneyCount===2&&first===before.price)unit=asWon(revised[1],revised[2]);
      else if(moneyCount===1&&!/^\s*(?:에서|말고|대신|→|->)/.test(after))unit=first;
    }
    if(prices.length&&!number(unit,1e9,1))priceCheck=true;
    const hasAlternatives=/또는|아니면|혹은|할까요|인가요|[?？]/.test(text);
    const multipleDates=[...text.matchAll(/\d{1,4}[-./월]\s*\d{1,2}(?:[-./]\d{1,2})?/g)].length>1;
    const fields={};
    if(!hasAlternatives){
      if(!multipleDates&&(validDay(iso)||validDay(info?.date)))fields.date=validDay(iso)?iso:info.date;
      if(times.length<=1&&(time||clock(info?.time)))fields.time=time||info.time;
      const ambiguousItem=items.length>1||addWord.test(asked)&&
        !(items.length===1&&same(before.item)===same(items[0].item)||more&&!items.length&&['',same(before.item)].includes(same(asked.slice(0,mentions[0].index))));
      if(!previous.lines&&!ambiguousItem){
        if(items.length===1&&same(before.item)!==same(items[0].item)){
          fields.item=items[0].item;
          if(!plus)fields.price=items[0].price;
        }
        if(number(unit,1e9,1))fields.price=unit;
        if(priceCheck)delete fields.price;
        const decrease=/감소|빼|줄여|줄이|제외|말고|이하|이상|미만|아니라/.test(asked);
        if(!keepCount&&!decrease){
          if(transition&&+transition[1]===before.count&&mentions.length===2){
            const next=more?before.count+Number(transition[3]):addWord.test(asked)?null:Number(transition[3]);
            if(number(next,999,1))fields.count=next;
          }else if(mentions.length===1&&!/(개|건|판|세트|장|명)에서/.test(asked)){
            const next=more?before.count+counts[0]:addWord.test(asked)?null:counts[0];
            if(number(next,999,1))fields.count=next;
          }
        }
      }
    }
    return {fields,counts,stop,change:true,warning:'바뀐 값만 제안합니다. 단가와 요청 내용을 확인하세요.'+
      (split?' 일부 납품 요청으로 보여 전체 수량은 유지했습니다. 주문 관리에서 납품 수량을 확인하세요.':'')+
      (packaging?' 포장이나 묶음 단위는 전체 수량과 따로 확인하세요.':'')+
      (priceCheck?' 기존 단가와 새 단가를 대조해 직접 입력하세요.':'')+
      (previous.lines?' 묶음 품목의 수량과 단가는 줄별로 직접 수정하세요.':'')+
      (hasAlternatives||multipleDates||times.length>1||!Object.keys(fields).length?' 애매한 조건은 원본과 대조해 직접 입력하세요.':'')};
  }
  const unitOnly=/\d\s*(?:개|건|판|세트|장|명)\s*(?:씩|(?:만\s*)?(?:먼저|우선|(?:나눠|분할)(?!\s*포장)))|(?:한\s*(?:봉|묶음|상자)에|일부만?|나머지)\s*\d/.test(asked);
  return {warning:warning+(unitOnly?' 전체 주문 수량을 따로 확인하세요.':''),stop,change,counts,fields:stop?{}:{
    item:!change&&items.length===1?items[0].item:'',price:!change&&!plus&&items.length===1?items[0].price:null,
    count:counts.length>1?null:info?.count||(unitOnly?null:counts[0]||null),
    date:validDay(info?.date)?info.date:validDay(iso)?iso:'',
    time:clock(info?.time)?info.time:time}};
}
function settings(ctx){
  const rows=[ctx.canon.products,ctx.canon.pricing,ctx.canon.oneLiner].join(';').normalize('NFKC').split(/[;\n]/).map(s=>s.trim().replace(/\s+:/,':'));
  function read(name,regex){
    const set=new Set(rows.filter(r=>r.startsWith(name+':')).map(r=>r.slice(name.length+1).trim()));
    if(ctx.facts?.get(name)?.value)set.add(ctx.facts.get(name).value.trim());
    if(!set.size)return null;
    const value=[...set][0],m=regex.exec(value);
    if(set.size>1||!m)fail(name+' 설정이 모호합니다. 사업계획서와 가게 정보를 확인하세요.');
    return m;
  }
  const hours=read('영업시간',/^(\d\d:\d\d)\s*[~-]\s*(\d\d:\d\d)$/);
  if(hours&&(!clock(hours[1])||!clock(hours[2])||hours[1]>=hours[2]))fail('영업시간을 확인하세요.');
  const days=read('휴무일',/^(.+)$/)?.[1].split(/[,/\s]+/).filter(Boolean)||[];
  if(days.some(s=>!validDay(s)&&!/^([일월화수목금토]요일|없음|연중무휴)$/.test(s)))fail('휴무일을 확인하세요.');
  const prep=read('최소 준비시간',/^(\d{1,3})\s*시간$/);
  const rule=ctx.canon.orderRules;
  if(rule?.unavailable||rule?.planUnavailable||rule?.leadHours!=null&&
    (!number(rule.leadHours,999)||prep&&+prep[1]!==rule.leadHours))fail('공방의 준비시간과 사업계획서를 확인하세요.');
  const hoursNeeded=rule?.leadHours??(prep?+prep[1]:null);
  return {hours,days,leadMinutes:hoursNeeded==null?null:hoursNeeded*60,limit:+(read('시간당 제작 한도',/^([1-9]\d{0,2})\s*개$/)?.[1]||0),
    dayLimit:+(read('하루 제작 한도',/^([1-9]\d{0,2})\s*개$/)?.[1]||0)};
}
function availability(ctx,orders,order,suggest=true){
  const rules=settings(ctx), now=minute(ctx.today,ctx.nowHHmm);
  const booked=Object.entries(ctx.state).filter(([k,o])=>k.startsWith('order_')&&['reserved','paid','picked'].includes(o?.stage));
  for(const o of orders)if(o.id!==order.id&&o.confirmed)booked.push([o.id,o]);
  for(const o of ctx.dailyBookings||[])booked.push(['import_'+o.id,o]);
  const windows=ctx.tables.예약가능||[],held=ctx.tables.취소자리||[];
  function unavailable(date,time){
    if(minute(date,time)<=now+Math.max(rules.leadMinutes||0,order.leadMinutes||0))return '준비시간이 부족하거나 이미 지난 시각입니다.';
    if(rules.days.includes(date)||rules.days.includes('일월화수목금토'[new Date(date).getUTCDay()]+'요일'))return '휴무일입니다.';
    if(rules.hours&&(time<rules.hours[1]||time>=rules.hours[2]))return '영업시간을 벗어납니다.';
    const hits=rows=>{
      const day=rows.filter(r=>r.날짜===date).map(r=>[String(r.시작).padStart(5,'0'),String(r.종료).padStart(5,'0'),r.예약창]);
      if(day.some(([a,b])=>!clock(a)||!clock(b)||a>=b))fail('예약표의 시각을 확인하세요.');
      return day.filter(([a,b])=>a<=time&&time<b);
    };
    const slots=hits(windows);
    if(windows.length&&(slots.length!==1||slots[0][2]!=='공개')||hits(held).length)return '예약표에서 받을 수 있는 시각을 확인하세요.';
    return capacity(booked,'',{...rules,date,time,count:order.count});
  }
  const reason=unavailable(order.date,order.time),options=[];
  if(suggest&&reason&&(rules.hours||windows.length)&&(order.leadMinutes!=null||rules.leadMinutes!=null)){
    const start=minute(order.date,order.time);
    for(let i=1;i<=48&&options.length<3;i++)for(const delta of [i,-i]){
      const stamp=dateAt((start+delta*30)*60000),date=stamp.slice(0,10),time=stamp.slice(11,16);
      if(date<order.date||options.length>=3||unavailable(date,time))continue;
      options.push({date,time});
    }
  }
  return {reason,options,leadMinutes:rules.leadMinutes};
}
function preview(ctx,store,v){
  const {id,item,count,date,time,terms,image,rush,rate,leadMinutes}=v;
  let price=v.price;
  const previous=store.orders.find(o=>o.id===id);
  if(id&&(!previous||previous.cancelled||previous.version!==v.version))fail('주문이 바뀌었습니다. 다시 열어 주세요.');
  if(!clean(item,48)||!item.trim()||typeof terms!=='string'||!clean(terms.replace(/[\r\n\t]/g,' '),180)||typeof image!=='string'||image.length>240||
    !number(count,999,1)||!number(price,1e9,1)||!validDay(date)||!clock(time)||typeof rush!=='boolean'||
    !number(rate,100)||!rush&&rate!==0||leadMinutes!=null&&!number(leadMinutes,60000))fail('품목과 수량, 단가, 일정, 추가 요금과 공개 조건을 확인하세요. 연락처는 넣지 마세요.');
  if(rush&&rate===0)fail('급행료를 1~100%로 입력하거나 급행 주문 선택을 해제하세요.');
  if(image){
    let url;
    try{url=new URL(image);}catch{}
    let unsafe=true;
    try{const decoded=decodeURIComponent(image);unsafe=contact(decoded)||/%[0-9a-f]{2}/i.test(decoded);}catch{}
    if(unsafe||url?.protocol!=='https:'||url.username||url.password||url.search||url.hash)fail('공개 시안은 연락처, 인증 정보와 쿼리가 없는 https 주소만 쓰세요.');
  }
  const prior=previous?.tier&&same(previous.tier.item)===same(item)?previous.tier:null;
  const tier=require('./solio-daily-fulfillment.cjs').tier(item.trim(),v.tier,prior);
  if(tier)price=count>=tier.min?tier.sale:tier.regular;
  const extras=v.extras??[],lines=[{item:item.trim(),price,count,fee:false}];
  if(!Array.isArray(extras)||extras.length>7)fail('추가 품목과 비용은 7줄까지 적을 수 있습니다.');
  let units=count,products=price*count,fees=0;
  const warnings=[];
  if(tier)warnings.push(tier.min+'개 이상 '+won(tier.sale)+' / 정상가 '+won(tier.regular)+' / 적용 단가 '+won(price));
  else if(prior)warnings.push('기존 묶음 할인 조건을 해제합니다.');
  const menu=catalog(ctx);
  for(const x of extras){
    if(!clean(x?.item,48)||!x.item.trim()||!number(x.count,999,1)||!number(x.price,1e9,1)||typeof x.fee!=='boolean')
      fail('추가 품목과 비용의 이름, 수량, 단가를 확인하세요.');
    if(lines.some(l=>same(l.item)===same(x.item)))fail('같은 품목은 한 줄에 수량을 합쳐 주세요.');
    const entry=menu.find(e=>same(e.item)===same(x.item));
    if(!x.fee&&entry&&entry.price!==x.price)warnings.push(entry.item+' 등록 단가 '+won(entry.price)+'와 다릅니다.');
    lines.push({item:entry?.item||x.item.trim(),price:x.price,count:x.count,fee:x.fee});
    if(x.fee)fees+=x.price*x.count;
    else{products+=x.price*x.count;units+=x.count;}
  }
  const work=previous&&flow.record(store,previous).rework;
  const billed=work?Math.max(0,work.used-work.free):0;
  if(billed){
    if(lines.some(l=>same(l.item)===same('추가 수정')))fail('추가 수정 비용이 자동 계산됩니다. 중복된 항목을 빼세요.');
    fees+=work.price*billed;
    lines.push({item:'추가 수정',fee:true,count:billed,price:work.price,automatic:true});
  }
  if(units>999)fail('전체 제작 수량은 999개까지입니다.');
  const amount=Math.round(products*(100+rate)/100)+fees;
  if(!number(amount,1e12,1))fail('전체 금액을 확인하세요.');
  const order={id,version:Math.max(previous?.version||0,previous?.serial||0)+1,item:item.trim(),count:units,date,time,terms:terms.trim(),image,price,amount,rush,rate,leadMinutes:leadMinutes??null};
  if(tier)order.tier=tier;
  if(billed)order.billed=billed;
  if(lines.length>1){
    order.lines=lines;
    require('./solio-studio-confirm.cjs').details(order);
  }
  const check=availability(ctx,flow.schedule(store),order);
  if(check.leadMinutes!=null)order.leadMinutes=Math.max(order.leadMinutes||0,check.leadMinutes);
  const options=check.options, original=catalog(ctx).find(p=>same(p.item)===same(order.item));
  if(original)order.item=lines[0].item=original.item;
  const others=options.length?catalog(ctx).filter(p=>p.item!==order.item).slice(0,3):[];
  const risk=require('./solio-daily-fulfillment.cjs').risk(v.risk,amount);
  const forecast=require('./solio-daily-fulfillment.cjs').forecast(v.forecast,amount);
  return {order,reason:check.reason,options,others,previous,risk,forecast,
    priceWarning:[original&&price!==original.price?'등록 단가 '+won(original.price)+'와 다릅니다.':'',...warnings].filter(Boolean).join('\n'),
    draft:check.reason?options.length?'요청하신 시간은 어렵습니다. '+options.map(o=>o.date+' '+o.time).join(' 또는 ')+' 중 편한 시간이 있으실까요?':'다른 수령 시간을 알려 주시면 확인해 드리겠습니다.':
      order.lines?date+' '+time+'에 준비하는 조건으로 총 '+won(amount)+'입니다.\n'+require('./solio-studio-confirm.cjs').details(order):
      order.item+' '+count+'개를 '+date+' '+time+'에 준비하는 조건으로 '+won(amount)+'입니다.'+(rush?' 급행료 '+rate+'%를 포함했습니다.':'')+(terms?'\n'+terms:'')};
}
function proposals(store){
  const items=new Set(store.orders.filter(o=>o.rush).map(o=>o.item)),list=[];
  for(const item of items){
    const rows=store.orders.filter(o=>o.item===item&&o.rush&&!o.learned).slice(-30);
    const counts=new Map();
    for(const row of rows)if(row.rate&&!row.learned)counts.set(row.rate,(counts.get(row.rate)||0)+1);
    const [rate,n]=[...counts].sort((a,b)=>b[1]-a[1])[0]||[];
    if(n>=3&&n>rows.length/2)list.push({item,rate,n,total:rows.length});
  }
  return list;
}
function modify(ctx,store,action,v,now,proposal=false){
  const old=store.orders.find(o=>o.id===v.id);
  if(action==='rule'){
    const candidate=proposals(store).find(r=>r.item===v.item&&r.rate===v.rate);
    if(typeof v.enable!=='boolean')fail('급행료 설정을 확인하세요.');
    const existing=store.rules.some(r=>r.item===v.item&&r.rate===v.rate);
    if(v.enable&&existing)return {};
    if(v.enable?!candidate:!existing)fail('현재 추천을 다시 확인하세요.');
    store.rules=store.rules.filter(r=>r.item!==v.item);
    if(v.enable===true&&candidate)store.rules.push({item:v.item,rate:v.rate});
    return {};
  }
  if(action==='issue'){
    if(old&&(flow.archived(store,old)||old.confirmed&&!proposal))fail('확정된 주문은 변경 견적으로 다시 확인하세요.');
    if(v.approved!==true||!old&&store.orders.filter(o=>!flow.archived(store,o)).length>=120)fail('조건을 확인하고 저장 한도를 확인하세요. 진행 중 주문은 최대 120건입니다.');
    const {order,reason,priceWarning}=preview(ctx,store,v);
    if(order.tier)store.extended=true;
    if(priceWarning&&v.checkedDifference!==priceWarning)fail('단가표와 다른 가격을 다시 확인하세요.');
    if(reason)fail(reason);
    if(old?.confirmed&&v.replace!==true)fail('확정된 예약을 다시 여는 데 동의해 주세요.');
    order.id=old?.id||randomBytes(8).toString('hex');
    order.expires=Math.min(now+7*86400000,new Date(order.date+'T'+order.time+':00').getTime()-(order.leadMinutes||0)*60000);
    if(order.expires<=now)fail('이미 준비가 시작되어야 하는 주문입니다.');
    order.learned=order.rush&&store.rules.some(r=>r.item===order.item&&r.rate===order.rate);
    const link=require('./solio-studio-confirm.cjs').makeLink(order);
    store.orders=store.orders.filter(o=>o!==old).concat(order);
    return {link};
  }
  if(!old||old.version!==v.version)fail('주문을 다시 확인하세요.');
  if(action==='remove'){
    if(v.approved!==true||v.confirmed!==!!old.confirmed||v.change!==!!old.change)fail('최신 상태에서 삭제를 다시 확인하세요.');
    store.orders=store.orders.filter(o=>o!==old);return {};
  }
  if(old.confirmed||old.change)fail('이미 처리한 회신입니다.');
  const reply=require('./solio-studio-confirm.cjs').readReply(old,v.reply,now);
  if(action==='accept'){
    if(v.approved!==true)fail('고객과 회신 내용을 대조하세요.');
    if(reply.status==='confirmed'){
      if(/예약금|선금|계약금|선입금|입금|선결제/.test(old.terms)&&v.paymentChecked!==true)
        fail('입금 조건을 원래 거래 내역에서 먼저 확인하세요.');
      const {reason,leadMinutes}=availability(ctx,flow.schedule(store),old);
      if(reason)fail(reason);
      if(leadMinutes!=null)old.leadMinutes=Math.max(old.leadMinutes||0,leadMinutes);
      old.confirmed=true;
    }else old.change=true;
  }
  return {reply};
}
module.exports={parse,preview,modify,proposals,catalog,availability,settings,contact};
