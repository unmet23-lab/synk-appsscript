'use strict';
// 확정본은 덮어쓰지 않는다. 뒤늦게 들어온 거래는 당시 내역과 날짜별로 대조한다.
const {hash}=require('./solio-ops-sources.cjs');
const {contact}=require('./solio-studio-orders.cjs');
const {monthEnd}=require('./solio-daily-fulfillment.cjs');
const kinds={opening:'이월',sale:'거래',correct:'수금 정정',cash:'입출금'};
const line=x=>x.date+' '+x.item+' '+kinds[x.kind]+' '+BigInt(x.value).toLocaleString('ko-KR')+'원';
function diff(before,after){
  const groups=new Map();
  for(const [polarity,rows] of [[-1,before],[1,after]])for(const row of rows){
    const k=JSON.stringify(row),g=groups.get(k)||{row,count:0};
    g.count+=polarity;groups.set(k,g);
  }
  return [...groups.values()].filter(g=>g.count).map(({row,count})=>(count>0?'추가 ':'이전 ')+line(row)+(Math.abs(count)>1?' '+Math.abs(count)+'건':'')+(row.reason?' ('+row.reason+')':''));
}
function report(data,{code,month}){
  const items=[],result=monthEnd(data,{code,month},items);
  const versions=(data.daily.closings||[]).filter(x=>x.code===code&&x.month===month),last=versions.at(-1);
  const digest=hash(JSON.stringify([code,month,result.text,items]));
  const changes=last&&result.complete?diff(last.items,items):[];
  return {...result,items,digest,changes,versions:versions.map(({items,...saved})=>saved)};
}
function close(ctx,data,v,now){
  const {code,month,reason}=v,result=report(data,v);
  if(v.approved!==true||month>ctx.today.slice(0,7)||!result.complete||v.digest!==result.digest||result.versions.length!==v.prior)
    throw Error('선택한 달과 최근 정산 내역을 다시 확인하세요.');
  if(result.versions.at(-1)?.digest===result.digest)throw Error('같은 정산 내역이 이미 확정되어 있습니다.');
  if(typeof reason!=='string'||reason.length>80||/[\p{Cc}\p{Cf}<>]/u.test(reason)||contact(reason)||v.prior&&!reason.trim())
    throw Error('바뀐 이유를 연락처 없이 80자 안으로 적어 주세요.');
  const {digest,text,items,closing}=result;
  (data.daily.closings??=[]).push({code,month,text,items,closing,digest,reason:reason.trim(),at:now,version:v.prior+1});
  data.cycle=true;
  return {message:'정산서 '+(v.prior+1)+'판을 보관했습니다.'};
}
module.exports={close,report};
