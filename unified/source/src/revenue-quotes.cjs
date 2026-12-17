'use strict';
// A link reserves its management number forever. Amounts and balances are
// always rebuilt from the same rows the monthly summary uses.
const {randomUUID,createHash}=require('node:crypto');
const {decimal,identifier,normalize,requireValue,summarize}=require('./revenue-domain.cjs');
const {minor}=require('./revenue-flow.cjs');
const digest=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const mutations=['approveExternal','approveQuote','billQuote','collectQuote'];

function candidates(snapshot){
  if(!snapshot?.session||!Array.isArray(snapshot.quotes))return [];
  const latest=new Map();
  for(const q of snapshot.quotes){
    if(!q?.threadId||!q.boxId||!Number.isSafeInteger(q.version)||q.version<1)continue;
    const source=digest(['estimate',q.boxId,q.threadId]);
    if(!latest.has(source)||latest.get(source).version<q.version)latest.set(source,q);
  }
  const out=[];
  for(const [source,q] of latest){
    if(!q.id||!q.evidenceId||q.currentEvidence!==true||!Number.isSafeInteger(q.total)||q.total<=0||q.total>=1e13)continue;
    const original=digest(['version',q.id]);
    const token=digest([snapshot.session,source,original,q.evidenceId,q.total,q.version]);
    // Never expose a subject, scope, thread, address or customer's name.
    const time=new Date(q.createdAt);
    const created=Number.isFinite(time.getTime())?time.toLocaleString('ko-KR')+' ':'';
    out.push({source,original,token,label:created+'견적 '+source.slice(0,8),version:q.version,currency:'KRW',amount:String(q.total)});
  }
  return out;
}
function prepareQuotes(db){
  db.exec('CREATE TABLE IF NOT EXISTS quote_links(ref TEXT PRIMARY KEY,source TEXT NOT NULL,original TEXT NOT NULL,contract TEXT NOT NULL UNIQUE,closed INTEGER NOT NULL DEFAULT 0);'+
    'CREATE UNIQUE INDEX IF NOT EXISTS one_quote ON quote_links(source) WHERE closed=0;'+
    'CREATE UNIQUE INDEX IF NOT EXISTS one_original ON quote_links(original) WHERE closed=0');
  return db.prepare('SELECT * FROM quote_links').all();
}

function history(db,links){
  const groups=new Map(links.map(l=>[l.ref,[]]));
  for(const {body,voided} of db.prepare('SELECT body,voided FROM events ORDER BY id').iterate()){
    const e=JSON.parse(body);
    groups.get(e.ref)?.push({...e,voided});
  }
  return groups;
}
function beforeVoid(db,links,id){
  if(!links.length)return;
  const row=db.prepare('SELECT body FROM events WHERE id=? AND voided IS NULL').get(id);
  if(!row)return;
  const e=JSON.parse(row.body);
  const link=links.find(l=>l.ref===e.ref&&!l.closed);
  if(!link||!['계약','매출'].includes(e.type))return;
  const others=history(db,[link]).get(e.ref).filter(x=>!x.voided&&x.id!==id);
  requireValue(others.every(x=>e.type==='매출'&&x.id===link.contract),'연결된 입금과 조정 내역, 매출, 계약 순으로 취소하세요.');
  if(id===link.contract){
    db.prepare('UPDATE quote_links SET closed=1 WHERE ref=?').run(link.ref);
    link.closed=1;
  }
}
function deals(db,links,today,issues){
  if(!links.length)return [];
  const groups=history(db,links);
  const held=new Set(issues.filter(i=>!['overdue','due'].includes(i.kind)).map(i=>i.ref));
  const out=[];
  for(const {ref,contract,closed} of links){
    if(closed)continue;
    const all=groups.get(ref),live=all.filter(e=>!e.voided);
    const c=live.find(e=>e.id===contract&&e.type==='계약'),sale=live.find(e=>e.type==='매출');
    requireValue(c,'연결된 계약을 확인하세요.');
    const {dept,currency,amount}=c;
    const sum=type=>live.reduce((s,e)=>e.type===type?s+minor(e.amount,currency):s,0n);
    const paid=sum('입금')-sum('반환')-sum('환불');
    const left=sum('매출')-sum('감액')-sum('환불')-paid;
    const review=held.has(ref)||live.some(e=>e.date>today||e.type==='비용')||
      (sale ? sale.amount!==amount||sale.date<c.date||left<0n||live.some(e=>e.type!=='계약'&&e.date<sale.date) : live.length!==1);
    const canBill=!review&&!sale,canReceive=!review&&!!sale&&left>0n;
    const status=review?'확인 필요':!sale?'승인 완료':left===0n?'정산 완료':sale.due<today?'연체':paid>0n?'부분 입금':'청구 완료';
    out.push({token:digest(['deal',all]),ref,dept,currency,amount,review,canBill,canReceive,status,
      due:sale?.due||'',received:decimal(paid,currency),remaining:sale&&!review?decimal(left,currency):null});
  }
  return out;
}
function available(links,snapshot){
  const taken=new Set(links.filter(l=>!l.closed).flatMap(l=>[l.source,l.original]));
  return candidates(snapshot).filter(o=>!taken.has(o.source)&&!taken.has(o.original));
}
function applyQuote(db,links,action,input,today,departments,snapshot,stamp){
  requireValue(input.confirmed===true,'실제 승인, 청구 또는 입금 사실을 확인하세요.');
  const id='Q'+randomUUID();
  const entry=fields=>normalize({...fields,id,date:input.date},today,departments);
  let e;
  if(action==='approveQuote'||action==='approveExternal'){
    let q;
    if(action==='approveQuote'){
      q=available(links,snapshot).find(o=>o.token===input.token);
      requireValue(q,'견적 비서에서 최신 견적을 다시 가져오세요. 이미 연결된 견적은 등록할 수 없습니다.');
    }else{
      const key=typeof input.quoteId==='string'?input.quoteId.trim().normalize('NFC').toUpperCase():'';
      requireValue(identifier.test(key),'수정본에도 공통인 원본 견적번호를 확인하세요.');
      const source=digest(['external',key]);
      requireValue(!links.some(l=>l.source===source&&!l.closed),'이미 등록한 원본 견적번호입니다.');
      q={source,original:source,currency:input.currency,amount:input.amount};
    }
    e=entry({ref:input.ref,dept:input.dept,type:'계약',currency:q.currency,amount:q.amount});
    requireValue(!links.some(l=>l.ref===e.ref)&&!db.prepare("SELECT 1 FROM events WHERE json_extract(body,'$.ref')=?").get(e.ref),
      '사용한 적 없는 새 관리번호를 입력하세요.');
    db.prepare('INSERT INTO quote_links(ref,source,original,contract) VALUES(?,?,?,?)').run(e.ref,q.source,q.original,id);
  }else{
    const active=db.prepare('SELECT body FROM events WHERE voided IS NULL').all().map(r=>JSON.parse(r.body));
    const {issues}=summarize(active,today.slice(0,7),today,0);
    const d=deals(db,links,today,issues).find(item=>item.token===input.token);
    const bill=action==='billQuote';
    requireValue(d&&(bill?d.canBill:d.canReceive),'장부가 변경되었습니다. 새로고침 후 견적을 다시 확인하세요.');
    const rows=active.filter(r=>r.ref===d.ref);
    e=entry({ref:d.ref,dept:d.dept,currency:d.currency,...(bill?
      {type:'매출',amount:d.amount,due:input.due}:{type:'입금',amount:input.amount,fee:input.fee})});
    requireValue(e.date>=rows.find(r=>r.type===(bill?'계약':'매출')).date,'이전 단계의 날짜보다 빠를 수 없습니다.');
    if(!bill){
      requireValue(minor(e.amount,e.currency)<=minor(d.remaining,d.currency),'받을 금액을 넘을 수 없습니다.');
      requireValue(!rows.some(r=>r.type==='입금'&&r.date===e.date&&r.amount===e.amount),'같은 날 같은 금액의 입금이 있습니다. 두 건이 맞으면 앞 건을 취소하고 원금과 수수료를 각각 합산해 등록하세요.');
      const next=summarize([...rows,e],today.slice(0,7),today,0);
      requireValue(!next.issues.some(i=>!['overdue','due'].includes(i.kind)),'입금일과 정정 내역을 확인하세요.');
    }
  }
  requireValue(db.prepare('SELECT count(*) AS n FROM events').get().n<100000,'장부가 10만 행 한도에 도달했습니다.');
  db.prepare('INSERT INTO events(id,body,source,created) VALUES(?,?,?,?)').run(e.id,JSON.stringify(e),'견적 수금',stamp);
}
function quoteSummary(db,links,action,snapshot,{today,issues}){
  const result={deals:deals(db,links,today,issues)};
  if(action==='quotes')result.options=available(links,snapshot).map(({source,original,...o})=>o);
  return result;
}
module.exports={mutations,prepareQuotes,beforeVoid,applyQuote,quoteSummary};
