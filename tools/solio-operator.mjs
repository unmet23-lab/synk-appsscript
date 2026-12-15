// No customer identifiers may cross the boundary from the server to the operator PC.
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {summarize} from './solio-care-report.mjs';
import {refundStatus} from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-refunds.mjs';

const day=86400000;
const date=at=>Math.floor((at+32400000)/day);
const reasons=()=>({none:0,price:0,setup:0,fit:0,error:0,support:0,other:0});
export function operatorReport(orders,answers,at=Date.now()){
  const result=summarize(orders,at),inScope=new Map(),seen=new Set(),issues={LIVE:[],TEST:[]};
  for(const bucket of Object.values(result)){
    bucket.openReceipts=bucket.openReceipts.length;
    Object.assign(bucket,{incident:0,eventMarks:[],invalidAnswers:0,delayed:0,partial:0,review:0,scoreSum:0,scores:0,low:0,
      reasons:reasons(),refundReasons:reasons(),
      windows:[0,7,30,-1].map(day=>({day,eligible:0,checks:0,answers:0,used:0}))});
  }
  for(const order of orders){
    const b=result[order.mode],s=refundStatus(order,at);
    if(b.exceptions||s&&s!=='confirmed'){
      const one=summarize([order],at)[order.mode];
      // Mark each actionable change, including moving into the overdue group.
      const late=s&&s!=='confirmed'&&at-order.refund.at>=1800000;
      if(one.exceptions||late||['partial','review','received'].includes(s))
        issues[order.mode].push([order.id,s||'review',one.exceptions,late?'late':''].join(':'));
    }
    if(s&&s!=='confirmed'){
      if(!Number.isSafeInteger(order.refund.at))throw Error('Invalid refund time');
      if(at-order.refund.at>=1800000)b.delayed++;
      if(s==='partial')b.partial++;
      if(s==='review'||s==='received')b.review++;
    }
    if(!Number.isSafeInteger(order.paidAt)||order.paidAt<=0||!/^[0-9a-f]{64}$/.test(order.tx)||
       order.paidAt>at||at>=order.paidAt+90*day)continue;
    const ref=createHash('sha256').update('solio/order/'+order.key+'/'+order.id).digest('hex');
    inScope.set(ref,order);
    for(const w of b.windows){
      if(w.day===-1?!order.refund:date(at)-date(order.paidAt)<w.day)continue;
      w.eligible++;
      if(w.day>=0&&order.checks?.includes(w.day))w.checks++;
    }
  }
  for(const mode of ['LIVE','TEST'])if(issues[mode].length){
    const hash=text=>Number.parseInt(createHash('sha256').update('solio/alert/v1/'+text).digest('hex').slice(0,13),16);
    result[mode].incident=hash(issues[mode].sort().join('/'));
    // Only numerical alert fingerprints for the unresolved set, not orders or receipt numbers.
    result[mode].eventMarks=issues[mode].map(hash);
  }
  for(const a of answers){
    if(!a||!['LIVE','TEST'].includes(a.mode)){result.LIVE.invalidAnswers++;continue}
    if(Number.isSafeInteger(a.expiresAt)&&a.expiresAt<=at)continue;
    const order=inScope.get(a.orderRef),b=result[a.mode],id=a.orderRef+'/'+a.day;
    if(!order||order.mode!==a.mode||seen.has(id)||a.consentVersion!==1||
      !Number.isSafeInteger(a.at)||a.at<order.paidAt||a.at>at||a.expiresAt!==order.paidAt+day*90||
      !Number.isInteger(a.rating)||a.rating<1||a.rating>5||typeof a.used!=='boolean'||
      typeof a.reason!=='string'||!Object.hasOwn(b.reasons,a.reason)||
      ![-1,0,7,30].includes(a.day)||(a.day===-1?!order.refund:date(a.at)-date(order.paidAt)<a.day))
      {b.invalidAnswers++;continue}
    seen.add(id);
    const w=b.windows.find(x=>x.day===a.day);
    w.answers++;if(a.used)w.used++;
    b.scores++;b.scoreSum+=a.rating;if(a.rating<=2)b.low++;
    b.reasons[a.reason]++;if(a.day===-1)b.refundReasons[a.reason]++;
  }
  return result;
}
export function snapshotForOperator(file,clock=Date.now){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA query_only=ON; BEGIN');
    const rows=db.prepare("SELECT kind,body FROM documents WHERE kind IN ('solioStarterOrders','solioStarterHistory','solioStarterFeedback')").all();
    const orders=[],answers=[];
    for(const row of rows){
      if(row.kind==='solioStarterFeedback'){
        try{answers.push(JSON.parse(row.body))}catch{answers.push(null)}
      }else orders.push(JSON.parse(row.body));
    }
    return operatorReport(orders,answers,clock());
  }finally{db.close()}
}

