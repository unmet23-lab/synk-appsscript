'use strict';
// All amounts crossing the storage and IPC boundaries are decimal strings.
const types = {계약:'contract',매출:'sales',입금:'received',환불:'refunds',비용:'expenses',반환:'returned',감액:'credit'};
const digits = {KRW:0,JPY:0,USD:2,EUR:2};
const columns = ['id','ref','type','date','dept','currency','amount','fee','due'];
const header = '거래번호,관리번호,종류,거래일,부서,통화,금액,수수료,입금기한';
const identifier = /^[a-zA-Z0-9가-힣][a-zA-Z0-9가-힣_.-]{0,63}$/u;
class Problem extends Error {}
function requireValue(ok, message) { if (!ok) throw new Problem(message); }
function day(now) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
function dateOK(s) {
  return /^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10)===s;
}
function units(s,currency) {
  requireValue(/^(?:\d{1,13}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,2})?$/.test(s),'금액을 숫자로 입력해 주세요.');
  const [whole,frac='']=s.replaceAll(',','').split('.');
  requireValue(whole.length<=13 && frac.length<=digits[currency],'금액 범위와 통화별 소수 자릿수를 확인해 주세요.');
  return BigInt(whole+frac.padEnd(digits[currency],'0'));
}
function decimal(n,currency) {
  if(n<0n)return '-'+decimal(-n,currency);
  const places=digits[currency];
  const s=String(n).padStart(places+1,'0');
  return places ? s.slice(0,-places)+'.'+s.slice(-places) : s;
}
function normalize(raw,today,departments) {
  const e={};
  for (const key of columns) {
    const v=raw?.[key]??'';
    requireValue(typeof v==='string' && v.length<=128 && !/[\u0000-\u001f\u007f]/.test(v),'문자와 길이를 확인해 주세요.');
    e[key]=v.trim().normalize('NFC');
  }
  requireValue(identifier.test(e.id) && identifier.test(e.ref),'거래번호와 관리번호를 입력해 주세요. 첫 글자는 한글, 영문, 숫자만 가능합니다.');
  requireValue(Object.hasOwn(types,e.type),'거래 종류를 확인해 주세요.');
  requireValue(dateOK(e.date) && e.date<=today,'오늘까지의 실제 거래일을 입력해 주세요.');
  requireValue(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.,()&/-]{0,47}$/u.test(e.dept) &&
    (!departments || departments.includes(e.dept)),'부서 이름을 확인해 주세요.');
  requireValue(Object.hasOwn(digits,e.currency),'통화는 KRW, JPY, USD, EUR 중에서 선택해 주세요.');
  requireValue(e.type==='매출' ? dateOK(e.due)&&e.due>=e.date : !e.due,'매출에만 거래일 이후의 입금기한을 적어 주세요. 당일도 가능합니다.');
  const amount=units(e.amount,e.currency), fee=units(e.fee||'0',e.currency);
  requireValue(amount>0n && fee<=amount && (e.type==='입금'||fee===0n),'금액은 0보다 커야 하며 수수료는 입금액을 넘을 수 없습니다.');
  e.amount=decimal(amount,e.currency);
  e.fee=fee ? decimal(fee,e.currency) : '';
  return e;
}

// A bounded, single-line CSV dialect. No embedded line breaks in any field.
function readLine(line) {
  const cells=[];
  let i=0;
  while(true){
    let value='';
    if(line[i]==='"'){
      i++;
      while(i<line.length){
        if(line[i]==='"'){
          if(line[i+1]!=='"')break;
          i++;
        }
        value+=line[i++];
      }
      requireValue(line[i++]==='"','닫는 따옴표를 확인해 주세요.');
    }else{
      while(i<line.length && line[i]!==','){
        requireValue(line[i]!=='"','따옴표 위치를 확인해 주세요.');
        value+=line[i++];
      }
    }
    cells.push(value);
    if(i===line.length)break;
    requireValue(line[i++]===',' && cells.length<columns.length,'열 구분을 확인해 주세요.');
  }
  requireValue(cells.length===columns.length,'열 수가 양식과 다릅니다.');
  return cells;
}
function parse(text,today,departments){
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
  requireValue(lines.length<=5002,'한 파일을 5천 행 이내로 나눠 주세요.');
  requireValue(JSON.stringify(readLine(lines[0]))===JSON.stringify(header.split(',')),'첫 행을 매출 양식과 맞춰 주세요.');
  const rows=[];
  for(let i=1;i<lines.length;i++){
    if(!lines[i].trim())continue;
    try{
      requireValue(i<=5000 && lines[i].length<=1500,'표의 행 수 또는 길이가 너무 큽니다.');
      const cells=readLine(lines[i]);
      const entry=normalize(Object.fromEntries(columns.map((key,j)=>[key,cells[j]])),today,departments);
      rows.push({entry,line:i+1});
    }catch(e){
      if(e instanceof Problem)throw new Problem((i+1)+'행 '+e.message);
      throw e;
    }
  }
  return rows;
}
function exportText(entries){
  function cell(s){
    const safe=/^[\s]*[=+@-]/.test(s)?"'"+s:s;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  return '\uFEFF'+header+'\r\n'+entries.map(e=>columns.map(k=>cell(e[k])).join(',')+'\r\n').join('');
}
function summarize(active,month,today,leadDays,receivables,settled) {
  const all=new Map(),byDept=new Map(),refs=new Map(),matching=[],issues=[];
  function bucket(map,key,currency,dept){
    if(!map.has(key))map.set(key,{currency,dept,contract:0n,sales:0n,received:0n,refunds:0n,fees:0n,
      expenses:0n,credit:0n,returned:0n,outstanding:0n,overdue:0n,held:0,provisional:false});
    return map.get(key);
  }
  function buckets(e){
    return [bucket(all,e.currency,e.currency),bucket(byDept,e.currency+'|'+e.dept,e.currency,e.dept)];
  }
  // Settle each local day as a group. Later receipts cannot mask an earlier negative balance.
  const closeDay=g=>{
    if(g.received<g.refunds+g.returned||g.sales<g.refunds+g.credit)g.invalid=true;
    // Pay back previously returned money first. Offset credits and returns in
    // either order, keeping unmatched credits for a later cash return. The two
    // legs of a same-day refund must cancel even with other outstanding debt.
    if(g.afterSale>0n)g.afterSale-=g.todayPaid<g.afterSale?g.todayPaid:g.afterSale;
    if(g.due)g.afterSale+=g.todayReturned-g.todayCredit;
    g.todayReturned=g.todayCredit=g.todayPaid=0n;
  };
  for(const e of active.slice().sort((a,b)=>a.date.localeCompare(b.date))){
    if(e.date>today)continue;
    const {ref,currency,type,date}=e;
    const amount=units(e.amount,currency),fee=units(e.fee||'0',currency);
    if(date.startsWith(month)){
      matching.push(e);
      for(const b of buckets(e)){b[types[type]]+=amount;b.fees+=fee;}
    }
    if(!refs.has(ref))refs.set(ref,{sales:0n,received:0n,refunds:0n,credit:0n,returned:0n,contract:0n,seen:new Map(),row:e,last:date,todayReturned:0n,todayPaid:0n,todayCredit:0n,afterSale:0n});
    const g=refs.get(ref);
    if(g.last!==date){closeDay(g);g.last=date;}
    if(type==='반환')g.todayReturned+=amount;
    if(type==='입금')g.todayPaid+=amount;
    if(type==='감액')g.todayCredit+=amount;
    if(type!=='비용')g[types[type]]+=amount;
    if(type==='매출'){g.due=e.due;g.on=date;}
    const signature=[type,date,e.amount].join('|');
    const other=type==='환불'?['감액','반환']:['감액','반환'].includes(type)?['환불']:[];
    const like=[type,...other].find(k=>g.seen.has([k,date,e.amount].join('|'))),twin=like&&g.seen.get([like,date,e.amount].join('|'));
    if(twin)issues.push({kind:'duplicate',ref,currency,dept:e.dept,types:[like,type],message:'같은 날 같은 금액의 거래를 확인하세요. '+twin+', '+e.id});
    g.seen.set(signature,e.id);
  }
  for(const [ref,g] of refs){
    closeDay(g);
    const warn=(kind,message,more)=>issues.push({kind,ref,message,currency:g.row.currency,dept:g.row.dept,...more});
    const sale=g.sales-g.credit-g.refunds, paid=g.received-g.returned-g.refunds;
    const {currency}=g.row;
    const fmt=n=>decimal(n,currency)+' '+currency;
    if(g.invalid){
      for(const b of buckets(g.row)){b.held++;b.provisional=true;}
      warn('refund','환불, 반환 또는 감액이 원래 금액을 넘어 미수 계산에서 보류했습니다.'+
        (g.due?' 입금기한 '+g.due+' 금액 미확정':''));
      continue;
    }
    if(!g.due && paid>0n)warn('unmatched',g.contract?'계약금 입금 후 매출이 아직 없습니다.':'연결된 매출이 없는 입금입니다.');
    if(!g.due)continue;
    const due=sale-paid;
    if(due<0n)warn('overpaid','초과 입금 '+fmt(-due));
    if(due===0n&&sale>0n&&settled)settled.push({ref,currency,amount:decimal(sale,currency),date:g.last});
    if(due<=0n)continue;
    const days=(Date.parse(g.due)-Date.parse(today))/86400000;
    const reopened=g.afterSale<=0n?0n:(g.afterSale<due?g.afterSale:due);
    if(!reopened && receivables)receivables.push({ref,currency,on:g.on,due:g.due,amount:due,sale:g.sales});
    // left는 정하지 않은 반환 몫까지 든 장부의 남은 돈 전부다. 오늘 목록의 「잔금 확인하기」가 이 금액과 기한(due)을 보인다. 매출일(on)과 처음 금액(sale)은 세금계산서와 견줄 때 쓴다
    if(reopened>0n)warn('reopened','반환 후 남은 금액 '+fmt(reopened)+'의 감액 여부와 새 기한을 확인하세요.',{left:decimal(due,currency),due:g.due,on:g.on,sale:decimal(g.sales,currency)});
    for(const b of buckets(g.row)){
      b.outstanding+=due;
      if(days<0)b.overdue+=due-reopened;
      if(reopened)b.provisional=true;
    }
    if(days<=leadDays&&due>reopened){
      const label=days<0 ? -days+'일 연체' : days===0?'오늘 입금 예정':days+'일 뒤 입금 예정';
      warn(days<0?'overdue':'due',label+' '+fmt(due-reopened)+' ('+g.due+')',{amount:decimal(due-reopened,currency),due:g.due});
    }
  }
  const order=['refund','duplicate','reopened','overpaid','overdue','due','unmatched'];
  issues.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||a.ref.localeCompare(b.ref));
  function finish(map){
    return Array.from(map.values(),b=>{
      b.sales-=b.refunds+b.credit;
      b.net=b.received-b.refunds-b.returned-b.fees;
      b.balance=b.sales-b.expenses-b.fees;
      return Object.fromEntries(Object.entries(b).map(([k,v])=>[k,typeof v==='bigint'?decimal(v,b.currency):v]));
    });
  }
  matching.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  return {totals:finish(all),departments:finish(byDept),issues,matching};
}

module.exports={decimal,digits,day,columns,normalize,parse,exportText,summarize,header,requireValue,Problem,identifier};
