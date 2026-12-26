// One outbound full reversal at most. Never replay a mutation based on a timeout.
// Consent is tied to the original order, policy, payment channel and terms.
import {createHash} from 'node:crypto';
const day=86400000;
const price=490000;
const endpoint='https://api.portone.io/payments/';
export function refundPolicy(env,cfg,terms) {
  const key=k=>env['SOLIO_STARTER_'+k];
  const days=key('REFUND_DAYS'),start=key('REFUND_START_MS');
  if(!cfg.current || key('REFUND_ENABLE')!==cfg.mode ||
     !/^(?:[1-9]|[12][0-9]|30)$/.test(days) || !/^[1-9]\d{12}$/.test(start) ||
     key('REFUND_APPROVED')!=='FULL-490000-'+terms ||
     !(cfg.test ? cfg.testUser : cfg.mode==='LIVE'&&cfg.termsUrl&&key('LIVE_APPROVED')==='490000-KRW-'+terms))return null;
  const tag=createHash('sha256').update(JSON.stringify([cfg.mode,cfg.current.tag,terms,cfg.termsUrl,start,days])).digest('hex');
  return {tag,start:Number(start),window:Number(days)*day};
}
export function canSubmit(row,proof,policy,cfg,terms,at){
  return Boolean(policy&&row.refundPolicy===policy.tag&&row.terms===terms&&row.mode===cfg.mode&&
    row.channel===cfg.current?.tag&&!cfg.retired.has(row.channel)&&row.phase==='paid'&&
    row.issued===true&&row.amount===price&&row.currency==='KRW'&&
    !row.prior&&!row.review&&!row.reviewChannel&&!row.blockRetry&&!row.otherStores&&!row.conflict&&!row.refund&&
    Number.isSafeInteger(row.consented)&&Number.isSafeInteger(row.lastIssued)&&Number.isSafeInteger(row.paidAt)&&
    policy.start<=row.consented&&row.consented<=row.lastIssued&&row.lastIssued<=row.paidAt&&
    row.paidAt===proof.paidAt&&row.tx&&row.tx===proof.tx&&row.paidAt<=at&&at-row.paidAt<policy.window&&proof.card);
}
export async function requestFullCancellation(row,channel,fetcher){
  // Only the caller that committed the immutable claim is allowed to call here.
  const result=await fetcher(endpoint+encodeURIComponent(row.id)+'/cancel',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
    headers:{Authorization:'PortOne '+channel.secret,'Content-Type':'application/json'},
    body:JSON.stringify({storeId:channel.storeId,reason:'고객의 전액 취소 요청',amount:price,currentCancellableAmount:price})
  });
  if(result.status!==200)return [401,403].includes(result.status)?'auth':result.status===409?'balance':'provider';
  const data=await result.json();
  return ['REQUESTED','SUCCEEDED'].includes(data?.cancellation?.status)?'processing':'rejected';
}
export function refundStatus(row,at){
  const r=row.refund;
  if(!r)return null;
  if(row.conflict||row.otherStores||row.review||row.reviewChannel||row.phase==='hold')return 'review';
  if(row.phase==='cancelled')return row.fullCancellation===true?'confirmed':'partial';
  if(!r.claimed)return 'received';
  return r.review||at-r.at>=day?'review':'processing';
}

// Periodic work performs reads only. A gateway receiving a request is never
// evidence of cancellation. Delayed success is also reconciled by webhook/app.
export function makeReconciler({store,kind,mode,serial,read,sync,stopping,now}){
  let busy=false,cursor=0;
  return async function reconcile(){
    if(busy||stopping()||!['TEST','LIVE'].includes(mode))return;
    busy=true;
    try{
      const eligible=row=>row?.mode===mode&&row.refund?.claimed===true&&
        row.fullCancellation!==true&&row.refund.at<=now()&&now()-row.refund.at<day;
      const rows=store.all(kind).filter(eligible);
      if(!rows.length)return;
      for(let n=0;n<Math.min(rows.length,10)&&!stopping();n++){
        const current=rows[cursor++%rows.length];
        try{
          await serial(current.key,async()=>{
            const item=read(current.key);
            if(item?.id===current.id&&item.mode===mode&&item.refund?.number===current.refund.number&&
               eligible(item)&&!stopping())await sync(item);
          });
        }catch{/* Next pass, or manual review on expiry. */}
      }
    }finally{busy=false}
  };
}

