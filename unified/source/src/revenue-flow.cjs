'use strict';
// Joined only for the selected month. Never persist a second copy of an expense.
const {createHash,randomUUID}=require('node:crypto');
const {storedEvent,validDate}=require('./billing-assistant-schema.cjs');
const {decimal,requireValue,digits,Problem}=require('./revenue-domain.cjs');
const recurring=require('./revenue-recurring.cjs');
const check=ok=>{if(!ok)throw new Error('Invalid expense source');};
const hash=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
function minor(text,currency){
  check(typeof text==='string' && /^-?\d{1,22}(\.\d{1,2})?$/.test(text) && Object.hasOwn(digits,currency));
  const [a,b='']=text.split('.');
  check(b.length<=digits[currency]);
  return BigInt(a+b.padEnd(digits[currency],'0'));
}

function billingPayments(db,today){
  check(db.prepare('PRAGMA application_id').get().application_id===0x53424131 &&
    db.prepare('PRAGMA user_version').get().user_version===1);
  const out=[];
  const seen=new Set();
  const rows=db.prepare('SELECT mail_id, metadata FROM events ORDER BY mail_id LIMIT 100001');
  let total=0;
  for(const {mail_id,metadata} of rows.iterate()){
    check(++total<=100000 && typeof metadata==='string' && metadata.length<=16384);
    const e=storedEvent(JSON.parse(metadata),true);
    check(e.mailId===mail_id);
    if(!['receipt','refund'].includes(e.kind)||e.occurredOn>today||e.amountMinor===0)continue;
    const refund=e.kind==='refund';
    const scope=[e.service,e.scopeKey,e.accountKey,e.itemKey,e.cardLast4];
    // Only an exact re-sent charge can be collapsed without a decision.
    if(e.invoiceId && !refund && e.amountMinor!=null){
      const same=hash([scope,e.invoiceId,e.occurredOn,e.currency,e.amountMinor]);
      if(seen.has(same))continue;
      seen.add(same);
    }
    out.push({id:e.mailId,date:e.occurredOn,currency:e.currency,refund,
      amount:e.amountMinor===null?null:BigInt(e.amountMinor),
      vendor:e.accountKey||e.scopeKey ? [e.service,e.accountKey,e.scopeKey,e.itemKey] : null,
      noSubscription:require('./billing-assistant-catalog.cjs').isMarketplace(e.service)&&!e.itemKey,
      service:e.service,invoice:e.invoiceId,identity:hash([scope,e.invoiceId,e.partialRefund])});
  }
  return out;
}

function group(map,k,v){
  if(!map.has(k))map.set(k,[]);
  map.get(k).push(v);
}

function monthlyFees(entries,month,today){
  const previous=new Date(month+'-01T00:00:00Z');
  previous.setUTCMonth(previous.getUTCMonth()-1);
  const prior=previous.toISOString().slice(0,7);
  const sums=new Map();
  for(const e of entries){
    if(!e.fee||e.date>today)continue;
    const period=e.date.slice(0,7);
    if(period!==prior && period!==month)continue;
    const k=period+e.currency;
    if(!sums.has(k))sums.set(k,{period,currency:e.currency,total:0n,marks:[]});
    const value=sums.get(k);
    value.total+=minor(e.fee,e.currency);
    value.marks.push(hash(e));
  }
  const fees=new Map();
  for(const {period,currency,total,marks} of sums.values()){
    if(period===month && marks.length===1)continue; // already checked individually
    group(fees,currency+decimal(total,currency),{
      reason:period+' 입금 수수료 합계와 금액이 같습니다.',key:hash(marks.sort())
    });
  }
  return fees;
}

function candidates(payments,matching,active,month,today){
  const fees=monthlyFees(active,month,today);
  const direct=new Map(),invoice=new Map(),sameDay=new Map(),ids=new Set();
  const selected=[];
  for(const e of matching){
    const amount=e.type==='비용'?e.amount:e.fee;
    if(amount)group(direct,e.currency+decimal(minor(amount,e.currency),e.currency),hash(e));
  }
  for(const p of payments){
    check(validDate(p.date) && p.date<=today && typeof p.id==='string' && p.id.length>0 && !ids.has(p.id));
    ids.add(p.id);
    if(p.date.startsWith(month)){
      check(Object.hasOwn(digits,p.currency) && typeof p.amount==='bigint' && p.amount>0n);
      selected.push(p);
    }
    p.mark=hash([p.id,p.date,p.currency,String(p.amount),p.refund,p.identity]);
    p.reasons=[];
    if(!p.service)continue;
    if(p.invoice)group(invoice,hash([p.service,p.invoice,p.refund,p.refund?String(p.amount):null]),p);
    group(sameDay,hash([p.service,p.date,p.currency,String(p.amount),p.refund]),p);
  }
  // Keep hashing linear even for many identical prices. Invalidate a choice
  // when the evidence or set of candidates changes, regardless of read order.
  for(const [k,marks] of direct)direct.set(k,hash(marks.sort()));
  function flag(rows,reason){
    const key=hash(rows.map(p=>p.mark).sort());
    for(const p of rows)p.reasons.push({reason,key});
  }
  for(const rows of invoice.values())if(rows.length>1)flag(rows,'청구서 번호가 겹칩니다.');
  for(const rows of sameDay.values())if(rows.length>1 && rows.some(p=>!p.invoice))flag(rows,'같은 날 같은 금액의 내역이 있습니다.');
  for(const p of selected){
    const key=direct.get(p.currency+decimal(p.amount,p.currency));
    if(!p.refund && key)p.reasons.push({reason:'직접 비용 또는 수수료와 금액이 같습니다.',key});
    if(!p.refund)p.reasons.push(...(fees.get(p.currency+decimal(p.amount,p.currency))??[]));
    p.key=hash(['flow1',p.mark,p.reasons]);
  }
  return selected.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}

// Never accept a recipient, merchant or ledger key from the renderer. Rebuild
// the target and its current revision from this account's snapshot.
function classify(db,selected,change){
  const entries=new Map(),rules=new Map();
  for(const row of db.prepare('SELECT * FROM expense_use').iterate()){
    check(['entry','rule'].includes(row.scope)&&['사업','개인'].includes(row.purpose)&&
      /^[0-9a-f]{64}$/.test(row.target)&&typeof row.revision==='string');
    (row.scope==='entry'?entries:rules).set(row.target,row);
  }
  let selectedTarget;
  function identify(p){
    const merchant=p.vendor?hash(['merchant',p.vendor]):null;
    const item=hash(['item',p.mark,merchant]);
    const rule=rules.get(merchant),entry=entries.get(item);
    const token=hash(['purpose',item,p.key,entry?.revision,rule?.revision]);
    if(change && token===change.token)selectedTarget=change.scope==='entry'?item:merchant;
    p.classification={token,tag:merchant?(p.service?p.service+' ':'')+merchant.slice(0,12):'',service:p.service||'',
      use:entry?.purpose??rule?.purpose??'미분류',source:entry?'entry':rule?'rule':'none',
      rule:rule?.purpose??'미분류'};
  }
  selected.forEach(identify);
  if(!change)return;
  const {scope,use}=change;
  requireValue(selectedTarget && ['entry','rule'].includes(scope)&&['사업','개인','미분류'].includes(use),
    '영수증이나 분류가 바뀌었습니다. 새로고침한 뒤 다시 확인하세요.');
  const bucket=scope==='entry'?entries:rules;
  if(use==='미분류'){
    db.prepare('DELETE FROM expense_use WHERE scope=? AND target=?').run(scope,selectedTarget);
    bucket.delete(selectedTarget);
  }else{
    const revision=randomUUID();
    db.prepare('INSERT OR REPLACE INTO expense_use(scope,target,purpose,revision) VALUES(?,?,?,?)')
      .run(scope,selectedTarget,use,revision);
    bucket.set(selectedTarget,{purpose:use,revision});
  }
  selected.forEach(identify);
}

function combine(summary,matching,source,selected,choices){
  const {month,totals,issues,scan}=summary;
  const uncertain=new Set(issues.filter(e=>!['overdue','due'].includes(e.kind)).map(e=>e.currency));
  const rows=new Map();
  const sales=new Set(matching.filter(e=>e.type==='매출').map(e=>e.currency));
  const currencies=new Set([...matching,...selected].map(e=>e.currency));
  for(const currency of currencies){
    const base=totals.find(x=>x.currency===currency),zero=decimal(0n,currency);
    const hasSales=sales.has(currency);
    rows.set(currency,{currency,hasSales,sales:base?.sales??zero,net:base?.net??zero,
      fees:base?.fees??zero,manual:base?.expenses??zero,paid:0n,refunds:0n,count:0,
      provisional:!hasSales||source!=='ready'||!!scan.errors.length||!!base?.provisional||uncertain.has(currency),
      checks:[],conflicts:0,example:null,personal:0n,personalCount:0,personalHeld:0,unknownCount:0});
  }
  for(const p of selected){
    const r=rows.get(p.currency);
    const optional=!p.reasons.length;
    const choice=choices.get(p.key)??(optional?'반영':'보류');
    check(['보류','반영','제외'].includes(choice));
    const amount=decimal(p.amount,p.currency);
    r.checks.push(recurring.receipt({...p.classification,key:p.key,date:p.date,kind:p.refund?'환불':'결제',amount,choice,optional,
      reason:optional?'직접 대조':p.reasons.map(x=>x.reason).join(' ')},p.classification));
    if(p.classification.use==='개인'){
      if(choice==='보류')r.personalHeld++;
      if(choice==='반영'){
        r.personalCount++;
        r.personal+=p.refund?-p.amount:p.amount;
      }
      continue;
    }
    if(choice==='보류'){r.conflicts++;r.example??=amount;}
    if(choice!=='반영')continue;
    if(p.classification.use==='미분류'){r.unknownCount++;r.provisional=true;}
    r.count++;
    r[p.refund?'refunds':'paid']+=p.amount;
  }
  for(const r of rows.values()){
    const n=x=>minor(x,r.currency),fmt=x=>decimal(x,r.currency);
    r.personal=r.personalHeld?null:fmt(r.personal);
    if(r.conflicts){
      r.provisional=true;
      r.spend=r.cashLeft=r.salesLeft=r.paid=r.refunds=null;
    }else{
      const spend=n(r.manual)+r.paid-r.refunds;
      r.spend=fmt(spend);
      r.cashLeft=fmt(n(r.net)-spend);
      r.salesLeft=fmt(n(r.sales)-n(r.fees)-spend);
      r.paid=fmt(r.paid);
      r.refunds=fmt(r.refunds);
    }
  }
  return {month,source,rows:[...rows.values()]};
}

function monthlyFlow(db,summary,matching,active,read,decision,change,registration){
  const {month,today}=summary,slot=Number(month.replace('-',''));
  const finish=()=>{
    recurring.annotate(db,selected,payments??[],choices,month,today,registration);
    return combine(summary,matching,source,selected,choices);
  };
  let payments,selected,source,choices,reason='지출 원장의 위치와 형식을 확인하세요.';
  try{
    payments=read(today);
    source=payments===null?'missing':'ready';
    reason='지출의 날짜, 통화와 금액을 확인하세요.';
    selected=candidates(payments??[],matching,active,month,today);
    reason='저장된 대조 결과를 확인하세요.';
    const saved=db.prepare('SELECT body FROM prefs WHERE k=?').get(slot);
    choices=new Map(JSON.parse(saved?.body??'[]'));
    for(const v of choices.values())check(['보류','반영','제외'].includes(v));
    if(!change)classify(db,selected);
    if(!decision&&!change)return finish();
  }catch(e){
    if(e instanceof Problem)reason=e.message;
    if((e.errcode&255)===5)reason='지출 원장이 사용 중입니다. 잠시 뒤에 다시 확인하세요.';
    if(decision||change||registration)throw new Problem(reason);
    return {month,source:'error',reason,rows:[]};
  }
  if(change){
    classify(db,selected,change);
    return finish();
  }
  const {key,choice}=decision;
  const keys=new Set(selected.filter(p=>p.key).map(p=>p.key));
  requireValue(keys.has(key)&&['반영','제외','보류'].includes(choice),'현재 달의 대조 항목을 다시 확인하세요.');
  for(const old of choices.keys())if(!keys.has(old))choices.delete(old);
  choices.set(key,choice);
  const result=finish();
  db.prepare('INSERT OR REPLACE INTO prefs(k,body) VALUES(?,?)').run(slot,JSON.stringify([...choices]));
  return result;
}
module.exports={monthlyFlow,billingPayments,minor};
