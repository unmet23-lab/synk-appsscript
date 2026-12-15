// Read one consistent snapshot of the server store. Never print account, order or transaction IDs.
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {refundStatus} from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-refunds.mjs';
function bucket(){
  return {orders:0,verified:0,grossKRW:0,refunded:0,refundKRW:0,retainedKRW:0,
    unconfirmedKRW:0,pending:0,exceptions:0,openReceipts:[]};
}
export function summarize(rows,at=Date.now()){
  const result={TEST:bucket(),LIVE:bucket()};
  const seen=new Set(),transactions=new Set();
  for(const row of rows){
    if(!row||!['TEST','LIVE'].includes(row.mode)||!/^solio_[a-f0-9]{32}$/.test(row.id)||
      seen.has(row.id)||row.amount!==490000||row.currency!=='KRW')throw Error('Invalid or duplicate order');
    seen.add(row.id);
    const a=result[row.mode],status=refundStatus(row,at);
    a.orders++;
    const paid=Number.isSafeInteger(row.paidAt)&&row.paidAt>0&&/^[a-f0-9]{64}$/.test(row.tx);
    if(paid){
      const tx=row.mode+':'+row.tx;
      if(transactions.has(tx))throw Error('Duplicate transaction');
      transactions.add(tx);
      a.verified++;a.grossKRW+=row.amount;
    }
    const conflict=row.conflict||row.otherStores||row.review||row.reviewChannel||row.phase==='hold'||
      (row.receipt&&row.receipt!==row.tx);
    if(paid&&!conflict&&row.phase==='cancelled'&&row.fullCancellation===true&&row.receipt===row.tx){
      a.refunded++;a.refundKRW+=row.amount;continue;
    }
    if(paid&&!conflict&&row.phase==='paid'&&!row.refund){
      a.retainedKRW+=row.amount;continue;
    }
    if(paid)a.unconfirmedKRW+=row.amount;
    const waiting=!conflict&&((!paid&&!row.refund&&['pending','failed'].includes(row.phase))||
      (paid&&status==='processing'));
    if(waiting){
      if(row.phase!=='failed')a.pending++;
    }else a.exceptions++;
    if(row.refund){
      const number=row.refund.number;
      if(!/^[a-f0-9]{24}$/.test(number))throw Error('Invalid receipt');
      const reason=['auth','balance','provider','rejected','unreachable'].includes(row.refund.reason)?row.refund.reason:null;
      a.openReceipts.push({number,state:conflict?'review':status,reason,
        ageHours:Math.max(0,Math.floor((at-row.refund.at)/3600000))});
    }
  }
  for(const a of Object.values(result))a.openReceipts.sort((x,y)=>y.ageHours-x.ageHours);
  return result;
}
export function fromSnapshot(file,at){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const rows=db.prepare("SELECT body FROM documents WHERE kind IN ('solioStarterOrders','solioStarterHistory')").all();
    return summarize(rows.map(r=>JSON.parse(r.body)),at);
  }finally{db.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.argv.length!==3)throw Error('Expected path to company.sqlite');
  console.log(JSON.stringify(fromSnapshot(resolve(process.argv[2])),null,2));
}
