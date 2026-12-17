'use strict';
const {T,fmt}=require('./solio-offer.cjs');
const {exact,check,day}=require('./solio-practice.cjs');
const empty={wish:'',requested:null,promised:'',revisions:null,payBy:'',stage:'open'};
const stages={open:T.stageOpen,working:T.stageWorking,done:T.stageDone};
const date=s=>s===''||day(s)&&s>='1900-01-01';
const count=n=>n===null||Number.isInteger(n)&&n>=0&&n<=100;
const publicKeys=['wish','requested','promised','revisions','payBy'];
function validate(f){
  exact(f,[...publicKeys,'stage']);
  check(date(f.wish)&&date(f.promised)&&date(f.payBy)&&count(f.revisions)&&count(f.requested));
  check(typeof f.stage==='string'&&(f.stage===''||Object.hasOwn(stages,f.stage)));
}
function select(c,q,old){
  // 약속 칸이 생기기 전에 저장한 거래를 약속 칸 없이 고치면 단계를 비워 둔다. 「접수」를 말없이 붙이지 않는다(12-17 재개 검수 CA6).
  const f={...(old||(c.mode==='edit'&&!Object.hasOwn(c,'facts')?{...empty,stage:''}:empty))};
  if(Object.hasOwn(c,'facts')){
    exact(c.facts,['promised','revisions','payBy','stage']);
    if(c.facts.stage==='')check(c.mode==='edit'&&!old?.stage);
    Object.assign(f,c.facts);
  }
  if(q.date)f.wish=q.date;
  if(q.revisions!==null)f.requested=q.revisions;
  validate(f);
  return f;
}
function publicOnly(f=empty){
  return Object.fromEntries(publicKeys.map(k=>[k,f[k]]));
}
function show(f,all=true){
  if(!f)return '';
  return [all&&stages[f.stage]&&fmt(T.stageLine,stages[f.stage]),
    f.wish&&fmt(T.wish,f.wish),f.requested!==null&&fmt(T.requested,f.requested),
    f.promised?fmt(T.promised,f.promised):all&&T.noDue,
    f.revisions!==null?fmt(T.revisions,f.revisions):all&&T.noCount,
    f.payBy?fmt(T.payBy,f.payBy):all&&T.noPayBy].filter(Boolean).join('\n');
}
function attention(rows,today){
  const due=[],soon=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
  for(const r of rows){
    const f=r.facts||empty,dates=[],reasons=[];
    const add=(s,d)=>{reasons.push(s);dates.push(d)};
    if(r.mark==='help')add(T.help,today);
    if(r.mark==='held')add(T.hold,today);
    if(f.stage!=='done'&&f.promised&&f.promised<=soon)add(fmt(T.deliveryDue,f.promised),f.promised);
    if(f.payBy&&f.payBy<=today&&r.left!==0)add(fmt(r.left===null?T.checkPaid:T.payDue,f.payBy),f.payBy);
    if(r.taskId&&r.due<=today)add(fmt(T.internalDue,r.due),r.due);
    if(reasons.length)due.push({alias:r.alias,code:r.code,reasons,due:r.due,first:dates.sort()[0]});
  }
  return due.sort((a,b)=>a.first.localeCompare(b.first)||b.reasons.length-a.reasons.length)
    .map(({first,...v})=>v);
}
module.exports={validate,select,show,publicOnly,publicKeys,attention,empty};
