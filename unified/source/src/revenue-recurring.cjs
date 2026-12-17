'use strict';
// A schedule is a prediction and a narrow classification rule. It never posts expenses.
const {createHash,randomUUID}=require('node:crypto');
const {decimal,requireValue,digits}=require('./revenue-domain.cjs');
function merchant(p){
  if(!p.vendor||p.noSubscription)return null;
  const fields=p.issuer?[...p.vendor,p.issuer]:p.vendor;
  if(fields.filter(Boolean).length<2)return null;
  return createHash('sha256').update(JSON.stringify(['merchant',fields])).digest('hex');
}
const vendors=new WeakMap();
function receipt(check,classification){
  vendors.set(check,vendors.get(classification));
  return check;
}
const period=date=>date.slice(0,7);
const key=(vendor,cur,amount)=>vendor+'|'+cur+'|'+amount;
const labelOK=s=>typeof s==='string'&&/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.,()&/-]{0,39}$/u.test(s);
const dayOK=d=>Number.isInteger(d)&&d>=1&&d<=31;
function shift(month,n){
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);
}
function on(month,day){
  const last=new Date(shift(month,1)+'-01T00:00:00Z').getTime()-86400000;
  return month+'-'+String(Math.min(day,new Date(last).getUTCDate())).padStart(2,'0');
}
const near=(date,day)=>Math.abs(Date.parse(date)-Date.parse(on(period(date),day)))<=3*86400000;
function load(db){
  const rules=db.prepare('SELECT * FROM monthly_cost').all();
  for(const r of rules){
    requireValue(/^[0-9a-f]{64}$/.test(r.vendor)&&labelOK(r.label)&&dayOK(r.day)&&
      /^20\d\d-(0[1-9]|1[0-2])$/.test(r.start)&&(!r.through||/^20\d\d-(0[1-9]|1[0-2])$/.test(r.through))&&
      ['사업','개인'].includes(r.purpose)&&Object.hasOwn(digits,r.currency)&&
      /^\d{1,22}(\.\d\d)?$/.test(r.amount)&&r.amount.split('.')[1]?.length=== (digits[r.currency]||undefined)&&
      BigInt(r.amount.replace('.',''))>0n,'저장된 고정비를 확인하세요.');
  }
  return rules;
}
function annotate(db,selected,payments,choices,month,today,registration){
  let rules;
  try{rules=load(db);}catch(error){
    if(registration)throw error;
    // Keep manual decisions usable, but never post a potentially personal
    // payment or refund as business while its schedule is unreadable.
    for(const p of selected){
      if(p.classification.source==='none'&&merchant(p))
        p.reasons.push({reason:'고정비 자료를 읽을 수 없습니다. 결제 용도를 직접 확인하세요.'});
    }
    return;
  }
  const active=new Set(),applicable=new Map(),charges=new Map(),previous=shift(month,-1);
  for(const r of rules){
    const k=key(r.vendor,r.currency,r.amount);
    if(!r.through)active.add(k);
    if(r.start<=month&&(!r.through||r.through>=month))applicable.set(k,r);
  }
  for(const p of payments){
    if(period(p.date)===month&&choices.get(p.key)==='제외')continue;
    if(p.refund||!p.vendor||![month,previous].includes(period(p.date))||typeof p.amount!=='bigint'||!Object.hasOwn(digits,p.currency))continue;
    const k=period(p.date)+key(merchant(p),p.currency,decimal(p.amount,p.currency));
    if(!charges.has(k))charges.set(k,[]);
    charges.get(k).push(p);
  }
  const privateVendors=new Set(rules.filter(r=>r.purpose==='개인'&&(!r.through||r.through>=r.start)&&period(r.baseDate)<=month).map(r=>r.vendor));
  let target;
  for(const p of selected){
    const c=p.classification,vendor=merchant(p);
    if(!vendor)continue;
    if(p.refund){
      if(c.source==='none'&&privateVendors.has(vendor))
        p.reasons.push({reason:'개인 구독과 같은 결제처의 환불입니다. 용도를 지정하고 대조하세요.'});
      continue;
    }
    vendors.set(c,vendor);
    const amount=decimal(p.amount,p.currency),k=key(vendor,p.currency,amount);
    const single=charges.get(month+k)?.length===1;
    const applied=(choices.get(p.key)??(p.reasons.length?'보류':'반영'))==='반영';
    const schedule=applicable.get(k);
    if(schedule&&single&&applied&&near(p.date,schedule.day)&&c.source==='none'){
      c.source='recurring';
      c.use=schedule.purpose;
    }
    if(!single||!applied||active.has(k))continue;
    const prior=charges.get(previous+k);
    const stable=prior?.length===1&&near(prior[0].date,Number(p.date.slice(8)));
    if(p.merchantOnly&&!stable)continue;
    c.canRepeat=true;
    c.suggestRepeat=stable;
    if(registration&&registration.token===c.token)target={c,p,vendor,amount};
  }
  if(!registration)return;
  const {label,day,use}=registration;
  requireValue(target&&dayOK(day)&&labelOK(label)&&['사업','개인'].includes(use),
    '반영된 결제 한 건과 일정 이름, 갱신일, 용도를 확인하세요. 이미 등록한 고정비는 중복 등록할 수 없습니다.');
  const {p,vendor,amount,c}=target;
  requireValue(c.rule==='미분류'||c.rule===use,'기존 결제처의 용도와 다릅니다. 먼저 결제처 규칙을 확인하세요.');
  requireValue(active.size<2000,'고정비는 2천 건까지 등록할 수 있습니다.');
  db.prepare('INSERT INTO monthly_cost(token,vendor,amount,currency,label,day,purpose,anchor,baseDate,start) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(randomUUID(),vendor,amount,p.currency,label,day,use,p.mark,p.date,shift(period(today),1));
  // Re-evaluate this response too, including refunds earlier in the result set.
  if(use==='개인'&&!privateVendors.has(vendor)){
    for(const item of selected){
      if(item.refund&&item.classification.source==='none'&&merchant(item)===vendor)
        item.reasons.push({reason:'개인 구독과 같은 결제처의 환불입니다. 용도를 지정하고 대조하세요.'});
    }
  }
  delete c.canRepeat;delete c.suggestRepeat;
}
function renewals(db,today,flow){
  const month=period(today),next=shift(month,1),items=[];
  const checks=new Map();
  for(const r of flow.rows)for(const c of r.checks){
    const tag=vendors.get(c);
    if(!tag||c.kind!=='결제')continue;
    if(!checks.has(tag))checks.set(tag,[]);
    checks.get(tag).push({...c,currency:r.currency});
  }
  const known=load(db).filter(r=>!r.through||r.through>=month&&r.start<=month);
  const rules=known.filter(r=>!r.through);
  const unavailable=flow.source!=='ready';
  for(const r of rules){
    const {token,label,day,currency,amount,purpose:use}=r;
    const due=on(month,day);
    const all=checks.get(r.vendor)||[];
    const related=all.filter(c=>c.choice!=='제외');
    const exact=related.filter(c=>c.currency===currency&&c.amount===amount);
    const hit=exact.length===1&&exact[0].choice==='반영'&&near(exact[0].date,day);
    const excluded=!exact.length&&all.some(c=>c.choice==='제외'&&c.currency===currency&&c.amount===amount&&near(c.date,day));
    const changed=related.some(c=>near(c.date,day)&&!known.some(a=>a.vendor===r.vendor&&a.currency===c.currency&&a.amount===c.amount));
    const mismatch=hit&&r.start<=month&&exact[0].use!==use;
    const pending=r.start>month;
    const review=unavailable||(!pending&&(mismatch||(!hit&&(exact.length>0||changed||(!excluded&&due<today)))));
    const nextDate=pending||hit||excluded?on(next,day):due;
    const dueSoon=nextDate>=today&&Date.parse(nextDate)-Date.parse(today)<=7*86400000;
    const status=unavailable?'영수증 확인 필요':review?'금액과 갱신 여부 확인':pending?'다음 달부터 적용':hit?'이번 달 결제 확인':excluded?'이번 달 대조 제외':'결제 예정';
    items.push({token,label,tag:r.vendor.slice(0,12),baseDate:r.baseDate,day,currency,amount,use,nextDate,dueSoon,status,review});
  }
  items.sort((a,b)=>a.nextDate.localeCompare(b.nextDate));
  return {items,dueSoon:items.filter(r=>r.dueSoon).length,review:items.filter(r=>r.review).length};
}
function prepare(db){
  db.exec('CREATE TABLE IF NOT EXISTS monthly_cost(token TEXT PRIMARY KEY,vendor TEXT NOT NULL,amount TEXT NOT NULL,currency TEXT NOT NULL,'+
    'label TEXT NOT NULL,day INTEGER NOT NULL,purpose TEXT NOT NULL,anchor TEXT NOT NULL,baseDate TEXT NOT NULL,start TEXT NOT NULL,through TEXT);'+
    'CREATE UNIQUE INDEX IF NOT EXISTS active_monthly ON monthly_cost(vendor,amount,currency) WHERE through IS NULL');
}
function stop(db,today,token){
  requireValue(typeof token==='string'&&db.prepare('UPDATE monthly_cost SET through=? WHERE token=? AND through IS NULL')
    .run(period(today),token).changes===1,'이미 중지했거나 변경된 고정비입니다.');
}
module.exports={prepare,annotate,renewals,stop,receipt};
