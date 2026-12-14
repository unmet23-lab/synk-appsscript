'use strict';
const {randomUUID}=require('node:crypto');
const {normalize,requireValue,decimal,summarize}=require('./revenue-domain.cjs');
const {monthlyFlow,minor}=require('./revenue-flow.cjs');

function shift(month,steps){
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+steps,1)).toISOString().slice(0,7);
}
function prepareManagement(db){
  db.exec('CREATE TABLE IF NOT EXISTS expense_use(scope TEXT,target TEXT,purpose TEXT NOT NULL,revision TEXT NOT NULL,PRIMARY KEY(scope,target));'+
    'CREATE TABLE IF NOT EXISTS planned_cost(period TEXT NOT NULL,id TEXT NOT NULL,date TEXT NOT NULL,currency TEXT NOT NULL,amount TEXT NOT NULL,token TEXT NOT NULL UNIQUE,PRIMARY KEY(period,id))');
}

function plansFor(db,month,action,input){
  // Plans are keyed by period. Rollover never posts them to the actual ledger.
  const validate=({id,date,currency,amount})=>{
    requireValue(typeof date==='string'&&date.slice(0,7)===month,'다음 달 1일부터 말일까지의 날짜를 입력하세요.');
    const cost=normalize({id,ref:id,type:'비용',date,dept:'일반',currency,amount},date);
    requireValue(cost.date===date,'예정 날짜를 확인하세요.');
    return cost;
  };
  if(action==='plan'){
    const p=validate(input);
    requireValue(!db.prepare('SELECT 1 FROM planned_cost WHERE id=? AND period=?').get(p.id,month),
      '이미 사용한 일정번호입니다. 기존 일정을 확인하세요.');
    requireValue(db.prepare('SELECT count(*) AS n FROM planned_cost WHERE period=?').get(month).n<2000,
      '예정 지출은 한 달에 2천 건까지 등록할 수 있습니다.');
    db.prepare('INSERT INTO planned_cost(period,id,date,currency,amount,token) VALUES(?,?,?,?,?,?)')
      .run(month,p.id,p.date,p.currency,p.amount,randomUUID());
  }
  if(action==='unplan'){
    requireValue(typeof input.token==='string' && input.token.length===36 &&
      db.prepare('DELETE FROM planned_cost WHERE token=? AND period=?').run(input.token,month).changes===1,
      '다음 달 예정 지출을 다시 확인하세요.');
  }
  const plans=db.prepare('SELECT id,date,currency,amount,token FROM planned_cost WHERE period=? ORDER BY date,id').all(month);
  for(const p of plans){
    const checked=validate(p);
    requireValue(checked.amount===p.amount && checked.id===p.id,'저장된 예정 지출을 확인하세요.');
  }
  return plans;
}
function forecast(db,result,receivables,action,input){
  const month=shift(result.today.slice(0,7),1);
  const plans=plansFor(db,month,action,input);
  const totals=new Map();
  function row(currency){
    if(!totals.has(currency))totals.set(currency,{currency,incoming:0n,outgoing:0n,receivableCount:0,planCount:0,reason:''});
    return totals.get(currency);
  }
  for(const r of receivables){
    if(r.due.slice(0,7)!==month)continue;
    const sum=row(r.currency);
    sum.incoming+=r.amount;
    sum.receivableCount++;
  }
  for(const p of plans){
    const sum=row(p.currency);
    sum.outgoing+=minor(p.amount,p.currency);
    sum.planCount++;
  }
  for(const issue of result.issues){
    if(!['overdue','due'].includes(issue.kind)){
      row(issue.currency).reason='매출과 입금의 연결, 중복 또는 조정 내역을 확인할 때까지 전망을 보류합니다.';
    }
  }
  const rows=[];
  for(const r of totals.values()){
    if(result.scan.errors.length)r.reason='불러오지 못한 거래가 있어 전망을 보류합니다.';
    const fmt=n=>decimal(n,r.currency);
    const change=r.reason?null:fmt(r.incoming-r.outgoing);
    rows.push({...r,change,incoming:r.reason?null:fmt(r.incoming),outgoing:fmt(r.outgoing)});
  }
  return {month,rows,plans,reason:result.scan.errors.length?'매출 파일 오류로 전망을 보류합니다.':''};
}

const metrics=['sales','net','fees','spend','cashLeft','salesLeft'];
function compare(current,previous,today){
  const currencies=new Set([...current.rows,...previous.rows].map(r=>r.currency));
  const extract=r=>r?Object.fromEntries(metrics.map(k=>[k,r[k]])):null;
  const comparisons=[];
  for(const currency of currencies){
    const a=current.rows.find(r=>r.currency===currency);
    const b=previous.rows.find(r=>r.currency===currency);
    const item={currency,current:extract(a),previous:extract(b),delta:null,driver:'',
      provisional:!!(a?.provisional||b?.provisional),reason:''};
    comparisons.push(item);
    if(current.month>today.slice(0,7))item.reason='아직 시작하지 않은 달입니다.';
    else if([current,previous].some(f=>f.source==='error'))item.reason='지출 자료를 읽을 수 없어 비교를 보류합니다.';
    else if(!a||!b)item.reason='두 달 모두 기록이 있어야 비교할 수 있습니다.';
    else if(a.conflicts||b.conflicts)item.reason='두 달의 영수증 대조를 마친 뒤 비교할 수 있습니다.';
    if(item.reason)continue;
    const diff=k=>minor(a[k],currency)-minor(b[k],currency);
    item.delta=Object.fromEntries(metrics.map(k=>[k,decimal(diff(k),currency)]));
    const causes=[['순매출',diff('sales')],['순지출',-diff('spend')],['수수료',-diff('fees')]];
    const abs=n=>n<0n?-n:n;
    const max=causes.reduce((best,[,n])=>abs(n)>best?abs(n):best,0n);
    item.driver=max===0n?'매출 기준 차액을 구성하는 항목에 변동이 없습니다.':
      '매출 기준 차액에 가장 큰 영향을 준 항목은 '+causes.filter(([,n])=>abs(n)===max)
        .map(([label,n])=>label+' 변화로 '+decimal(abs(n),currency)+' '+currency+(n>0n?' 증가':' 감소')).join(', ')+'입니다.';
  }
  return comparisons;
}

function attachManagement(db,result,matching,active,read,receivables,action,input){
  const {today,month,leadDays,scan}=result,previousMonth=shift(month,-1);
  // Materialize once; neither a changing receipt file nor a second connection
  // can make this and the previous month disagree about the same payment.
  let payments,failed;
  try{payments=read(today);}catch(error){failed=error;}
  const cached=()=>{if(failed)throw failed;return payments;};
  result.flow=monthlyFlow(db,result,matching,active,cached,
    action==='resolve'?input:null,action==='classify'?input:null);
  const prior=summarize(active,previousMonth,today,leadDays);
  const previous=monthlyFlow(db,{...prior,today,month:previousMonth,scan},prior.matching,active,cached);
  let outlook;
  try{
    outlook=forecast(db,result,receivables,action,input);
  }catch(error){
    if(action==='plan'||action==='unplan')throw error;
    // A damaged plan must not prevent scanning, correcting or exporting actuals.
    outlook={month:shift(today.slice(0,7),1),plans:[],rows:[],blocked:true,
      reason:'예정 지출 자료를 확인할 수 없어 전망을 보류합니다. 실제 장부는 그대로 이용할 수 있습니다.'};
  }
  const error=[result.flow,previous].find(f=>f.source==='error');
  const reason=error?'지출 자료를 읽을 수 없어 비교를 보류합니다. '+error.reason:
    month>today.slice(0,7)?'아직 시작하지 않은 달은 비교하지 않습니다.':'';
  result.management={month,previousMonth,today,reason,comparisons:compare(result.flow,previous,today),forecast:outlook};
}
module.exports={prepareManagement,attachManagement};

