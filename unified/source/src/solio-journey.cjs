'use strict';
// Additional state is optional in a v1 order. Only the owner of the desk lock
// calls apply(). Never retain the incoming message or a rendered reply.
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {check,exact,line,measure,one,day,quote,editMatches}=require('./solio-practice.cjs');
const {sha256Hex}=require('./solio-design-common.cjs');
const T=require('./solio-journey-text.cjs');
const {isDeepStrictEqual}=require('node:util');
const F=require('./solio-commitments.cjs');
const Offer=require('./solio-offer.cjs');
const {parseSheet,validateRates}=require('./solio-rate-sheet.cjs');
const outcomes=['used','edited','held','help'];
const metrics=[...outcomes,'reused','done','samples','minutes'];
const empty=()=>Object.fromEntries(metrics.map(k=>[k,0]));
const age=(today,date)=>(Date.parse(today)-Date.parse(date))/86400000;
const cash=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const pair=(a,b)=>a.alias===b.alias&&a.code===b.code;
const baseFields=['product','price','unit','qty','fee','discount','terms'];
function codes(c){
  for(const k of ['alias','code'])check(typeof c[k]==='string'&&/^[A-Za-z][A-Za-z0-9-]{1,17}$/.test(c[k])&&!/01[016789]\d{7,8}/.test(c[k].replace(/-/g,'')));
  return {alias:c.alias,code:c.code};
}
function amounts(d){
  check(one(d.price,1e9)&&one(d.qty,1000)&&cash(d.fee,1e12));
  const gross=d.price*d.qty+d.fee;
  check(cash(d.discount,gross),'BALANCE');
  const total=gross-d.discount;
  check(d.paid===null||cash(d.paid,total),'BALANCE');
  return {total,left:d.paid===null?null:total-d.paid};
}
function details(d,clean){
  exact(d,[...baseFields,'paid','due',...Object.hasOwn(d,'facts')?['facts']:[]]);
  if(Object.hasOwn(d,'facts'))F.validate(d.facts);
  check(clean(d.product,64)&&measure(clean(d.unit,8))&&day(d.due));
  clean(d.terms,240);
  amounts(d);
}
function validate(o,clean){
  if(!Object.hasOwn(o,'journey'))return;
  const j=o.journey;
  exact(j,['book','days',...Object.hasOwn(j,'rates')?['rates']:[]]);
  if(Object.hasOwn(j,'rates'))validateRates(j.rates,clean);
  check(Array.isArray(j.book)&&j.book.length<=200&&Array.isArray(j.days)&&j.days.length<=30);
  const ids=new Set(),links=new Map(o.tasks.map(t=>[t.id,t]));
  for(const r of j.book){
    exact(r,['alias','code','data','previous','taskId','mark']);
    codes(r);const id=r.alias+'/'+r.code;
    check(!ids.has(id)&&(r.mark===''||outcomes.includes(r.mark)));
    ids.add(id);details(r.data,clean);
    if(r.previous!==null){
      exact(r.previous,['data','active','mark']);
      details(r.previous.data,clean);
      check(typeof r.previous.active==='boolean'&&(r.previous.mark===''||outcomes.includes(r.previous.mark)));
    }
    if(r.taskId!==''){
      const task=links.get(r.taskId);
      check(task&&task.kind==='quote'&&task.due===r.data.due&&task.title===id);
      links.delete(r.taskId);
    }
  }
  const dates=new Set();
  for(const d of j.days){
    exact(d,['date',...metrics]);
    check(day(d.date)&&!dates.has(d.date));
    dates.add(d.date);
    for(const k of metrics)if(k!=='minutes')check(cash(d[k],1e9));
    check(d.samples<=d.done&&Number.isSafeInteger(d.minutes)&&cash(Math.abs(d.minutes),1440*d.samples));
  }
}
// 손님에게 보이는 내용(기본 칸, 선입금, 금액, 공개 약속)이 앞 판과 다를 때만 변경 견적이다. 단계만 바꾼 고침은 앞 총액을 내지 않는다.
// 화면의 안내와 PDF가 같은 값을 쓴다(12-17 재개 핵심 검수 CA5).
function shownOf(d){const v=Object.fromEntries([...baseFields,'paid'].map(k=>[k,d[k]]));return {...v,...amounts(v),facts:F.publicOnly(d.facts)}}
function revisedFrom(r){return r.previous&&!isDeepStrictEqual(shownOf(r.previous.data),shownOf(r.data))?amounts(r.previous.data).total:null}
function flat(r){
  return {...codes(r),...r.data,...amounts(r.data),mark:r.mark,taskId:r.taskId,undo:!!r.previous,
    ...r.previous?{previousTotal:revisedFrom(r)}:{}};
}
function report(o,today){
  const week=empty(),month30=empty();
  for(const d of o.journey?.days||[]){
    const n=age(today,d.date);
    if(n<0||n>=30)continue;
    for(const k of metrics){month30[k]+=d[k];if(n<7)week[k]+=d[k]}
  }
  const book=(o.journey?.book||[]).map(flat);
  return {book,week,month30,rates:o.journey?.rates||[],attention:F.attention(book,today)};
}
function count(o,today){
  const j=o.journey??={book:[],days:[]};
  const d=j.days.find(x=>x.date===today);
  if(d)return d;
  const next={date:today,...empty()};
  j.days=j.days.filter(x=>age(today,x.date)<30);
  // A corrected clock may leave future observations. Keep the closest 30 days.
  if(j.days.length>=30)j.days.sort((a,b)=>a.date.localeCompare(b.date)).pop();
  j.days.push(next);
  return next;
}
function finish(o,c,today){
  const r=o.journey?.book.find(r=>r.taskId===c.id);
  if(r)r.taskId='';
  if(c.op!=='finish'||!o.journey)return;
  const d=count(o,today);d.done++;
  if(c.before!==null){d.samples++;d.minutes+=c.before-c.after}
}
function summary(d){
  const {total,left}=amounts(d);
  const money=n=>n===null?T.unknown:n.toLocaleString('ko-KR')+'원';
  return [d.product+' '+money(d.price)+' × '+d.qty+d.unit,
    T.base+' '+money(d.qty*d.price),T.fee+' '+money(d.fee),T.discount+' '+money(d.discount),
    T.total+' '+money(total),T.paid+' '+money(d.paid),T.left+' '+money(left),
    d.terms&&T.terms+': '+d.terms,F.show(d.facts),T.follow+' '+d.due].filter(Boolean).join('\n');
}
const validDue=(d,today)=>check(day(d)&&d>=today&&age(d,today)<=366);
const fields=(c,more)=>exact(c,['op','orderRef','rev',...more]);
function preview(c,r,{basis,today,clean,owner},rates){
  const args=['mode','alias','code','quote','fee','discount','paid','due'];
  if(c.mode!=='read'&&Object.hasOwn(c,'facts'))args.push('facts');
  fields(c,c.op==='saveCase'?[...args,'ticket','consent']:args);
  check(['new','read','edit'].includes(c.mode)&&c.quote?.op==='quote');
  const q=quote(c.quote,c.mode==='new'?rates:[]),previous=r?flat(r):null,editing=c.mode==='edit';
  const {label,kind}=q;
  const held={label,ready:false,canSave:false,previous,total:null,left:null,ticket:'',flags:[T.guard],reply:q.reply,quote:''};
  if(c.mode==='read'||editing)check(r,'MISSING');
  // A payment complaint can accompany a change or a balance inquiry.
  // Do not turn the ledger into a payment receipt or quote an unverified balance.
  if(Offer.payment(c.quote.inquiry))return {...held,previous:null};
  if(c.mode==='read'){
    const unclear=kind==='new'||kind==='other';
    const {total,left}=amounts(r.data);
    const flags=[T.draft];
    const extra=Offer.terms(c.quote.inquiry,r.data.terms);
    const lines=[unclear?T.uncertain:T.reply[kind]];
    const notes=Offer.asides(c.quote.inquiry);
    if(extra.flag)flags.push(extra.flag);
    flags.push(...notes.flags);
    if(unclear||kind==='status'||kind==='balance'||kind==='change'){
      if(r.data.facts)lines.push(F.show(r.data.facts));
      if(extra.question)lines.push(extra.question);
    }
    if(kind==='balance'){
      if(left===null)flags.push(T.noDeposit);
      else lines.push(T.left+' '+left.toLocaleString('ko-KR')+'원',T.balanceNote);
    }
    if((['status','balance','quantity','product','change'].includes(kind)||unclear&&extra.evidence)&&r.data.terms)
      lines.push(T.terms+': '+r.data.terms);
    lines.push(...notes.replies);
    return {...held,flags,reply:lines.join('\n'),quote:T.previous+'\n'+summary(r.data),total,left};
  }
  if(editing){
    if(q.ambiguousRequest||!['new','change','product','quantity'].includes(kind))return held;
    check(one(c.quote.qty,1000)&&one(c.quote.price,1e9)&&q.unit);
    if(!editMatches(c.quote,q.unit,r.data)||kind==='new'&&!q.ready)
      return {...held,flags:[T.conflict,...q.flags],reply:T.uncertain};
  }else{
    check(!r,'DUPLICATE');
    if(!q.ready)return {...held,flags:q.flags,quote:q.quote};
    if(c.quote.qty!==null&&!editMatches(c.quote,q.unit))return {...held,flags:[T.conflict],reply:T.uncertain};
  }
  // 단계가 없던 옛 거래의 바탕이다. 저장 여부와 바뀜 비교가 같은 바탕을 써야 단계만 정한 고침도 저장된다(12-17 재개 검수 A7).
  const unset={...F.empty,stage:''};
  const d={product:line(c.quote.product,64),price:c.quote.price,unit:q.unit,
    qty:editing?c.quote.qty:q.qty,fee:c.fee,discount:c.discount,paid:c.paid,due:c.due,terms:line(c.quote.terms,240)};
  if(Object.hasOwn(c,'facts')||q.date||q.revisions!==null||r?.data.facts){
    const selected=F.select(c,q,r?.data.facts);
    // Legacy records without a stage must survive editing and a no-op preview.
    if(!isDeepStrictEqual(selected,unset))d.facts=selected;
  }
  validDue(d.due,today);
  details(d,clean);
  const {total,left}=amounts(d),same=editing&&isDeepStrictEqual({...d,facts:d.facts||unset},{...r.data,facts:r.data.facts||unset});
  const extra=Offer.terms(c.quote.inquiry,d.terms),notes=Offer.asides(c.quote.inquiry);
  const flags=[T.draft,T.scheduleCheck,...extra.flag?[extra.flag]:[],...notes.flags];
  if(editing)flags.push(T.needsCheck);
  if(same)flags.unshift(T.same);
  if(left===null)flags.push(T.noDeposit);
  const ticket=sha256Hex(JSON.stringify([owner,c.orderRef,c.rev,basis,today,...args.map(k=>c[k])]));
  const text=[summary(d),q.formula].filter(Boolean).join('\n');
  const reply=[editing?T.newLabel:T.newQuote,d.product+' '+d.qty+d.unit,T.total+' '+total.toLocaleString('ko-KR')+'원',
    d.terms,F.show(d.facts,false),extra.question,...notes.replies,T.scheduleCheck].filter(Boolean).join('\n');
  return {data:d,label:editing?T.proposed:label,flags,previous,reply,quote:text,ready:true,canSave:!same,total,left,ticket};
}
function bytes(s,min,max){
  check(typeof s==='string'&&s.length>=min&&s.length<=max&&/^[\w-]+$/.test(s),'BACKUP');
  const b=Buffer.from(s,'base64url');
  check(b.toString('base64url')===s,'BACKUP');return b;
}
function seal(r,aad){
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad);
  const data=Object.fromEntries(baseFields.map(k=>[k,r.data[k]]));
  if(r.data.facts)data.facts=F.publicOnly(r.data.facts);
  const json=JSON.stringify({...codes(r),data});
  const packet=Buffer.concat([iv,cipher.update(json,'utf8'),cipher.final(),cipher.getAuthTag()]);
  return {key:key.toString('base64url'),packet:packet.toString('base64url')};
}
function open(c,aad,clean){
  try{
    const b=bytes(c.packet,40,6000);
    const decipher=createDecipheriv('aes-256-gcm',bytes(c.key,43,43),b.subarray(0,12));
    decipher.setAAD(aad);decipher.setAuthTag(b.subarray(-16));
    const raw=Buffer.concat([decipher.update(b.subarray(12,-16)),decipher.final()]);
    const v=JSON.parse(raw.toString('utf8'));
    exact(v,['alias','code','data']);const included=Object.hasOwn(v.data,'facts');
    exact(v.data,included?[...baseFields,'facts']:baseFields);
    if(included){
      exact(v.data.facts,F.publicKeys);
      v.data.facts.stage='open';
    }
    const data={...v.data,paid:null,due:c.due};
    details(data,clean);
    return {...codes(v),data};
  }catch{check(false,'BACKUP')}
}
function link(o,r,key){
  let task=o.tasks.find(t=>t.id===r.taskId);
  if(!task){
    check(o.tasks.length<300,'FULL');r.taskId=key();
    task={id:r.taskId,title:r.alias+'/'+r.code,kind:'quote'};
    o.tasks.push(task);
  }
  task.due=r.data.due;
}
function apply(o,c,ctx){
  const {key,today,owner,clean}=ctx;
  const {book}=o.journey??={book:[],days:[]};
  const aad=Buffer.from(JSON.stringify(['solio-case-v1',owner,o.ref]));
  const insert=({alias,code,data})=>{
    check(!book.some(r=>pair(r,{alias,code})),'DUPLICATE');
    check(book.length<200,'FULL');
    const row={alias,code,data,previous:null,taskId:'',mark:''};
    link(o,row,key);book.push(row);
  };
  if(c.op==='restoreCase'){
    fields(c,['key','packet','due','confirm']);check(c.confirm===true,'CONSENT');
    validDue(c.due,today);
    insert(open(c,aad,clean));return;
  }
  if(c.op==='sheetCase'){
    fields(c,['text']);
    return c.text===null?{picker:true}:{rates:parseSheet(c.text)};
  }
  if(c.op==='catalogCase'){
    fields(c,['rates','consent']);check(c.consent===true,'CONSENT');
    // rates가 null이면 통째로 비운다. 빈 목록은 실수로 온 것이라 validateRates가 계속 막는다.
    // 칸째 지워 두어야 앞 판 앱도 장부를 손상된 것으로 보지 않는다(12-19).
    if(c.rates===null){
      check(Object.hasOwn(o.journey,'rates'),'MISSING');delete o.journey.rates;return;
    }
    o.journey.rates=validateRates(c.rates,clean);return;
  }
  if(c.op==='rateQuoteCase'){
    fields(c,['quote']);check(c.quote?.op==='quote'&&o.journey.rates?.length);
    return quote(c.quote,o.journey.rates);
  }
  codes(c);
  const r=book.find(row=>pair(row,c));
  if(c.op==='planCase'||c.op==='saveCase'){
    const {data,...plan}=preview(c,r,ctx,o.journey.rates||[]);
    if(c.op==='planCase')return plan;
    check(c.consent===true,'CONSENT');
    check(plan.canSave&&data);
    check(plan.ticket===c.ticket,'STALE');
    if(!r)insert({...codes(c),data});
    else{
      r.previous={data:r.data,active:!!r.taskId,mark:r.mark};
      r.data=data;r.mark='';link(o,r,key);
    }
    return;
  }
  check(r,'MISSING');
  if(c.op==='postponeCase'){
    fields(c,['alias','code','due','confirm']);check(c.confirm===true,'CONSENT');
    validDue(c.due,today);check(c.due>today&&(!r.taskId||c.due>r.data.due));
    r.data.due=c.due;link(o,r,key);return;
  }
  if(c.op==='pdfCase'){
    fields(c,['alias','code','logo','confirm']);
    check(c.confirm===true,'CONSENT');check(typeof c.logo==='boolean');
    const data=Object.fromEntries([...baseFields,'paid'].map(k=>[k,r.data[k]]));
    return {...data,...amounts(data),facts:F.publicOnly(r.data.facts),brand:clean(ctx.brand||'',64),date:today,
      before:revisedFrom(r)};
  }
  if(c.op==='markCase'){
    fields(c,['alias','code','mark']);
    check(outcomes.includes(c.mark)||c.mark==='reused');
    if(c.mark!=='reused'){
      check(c.mark!==r.mark,'DUPLICATE');r.mark=c.mark;
    }
    count(o,today)[c.mark]++;return;
  }
  fields(c,['alias','code','confirm']);check(c.confirm===true,'CONSENT');
  switch(c.op){
    case 'exportCase':return seal(r,aad);
    case 'undoCase':{
      check(r.previous,'MISSING');
      const {data,active,mark}=r.previous;
      r.data=data;r.previous=null;r.mark=mark;
      if(active)link(o,r,key);
      else{
        if(r.taskId)o.tasks=o.tasks.filter(t=>t.id!==r.taskId);
        r.taskId='';
      }
      break;
    }
    case 'deleteCase':
      check(!r.taskId,'CONSENT');book.splice(book.indexOf(r),1);break;
    default:check(false);
  }
}
module.exports={apply,validate,report,finish};
