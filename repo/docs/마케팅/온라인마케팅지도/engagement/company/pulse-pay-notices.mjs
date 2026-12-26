// 손님의 입금 알림(12-24 손끝과 선물 설계 5-3). studio.payNotices — [{at, amount, guideAt}] 최근 열 줄.
// 결제 확인이 아니다: 통장을 보고 결제를 확인하는 것은 담당자뿐이라, 이 기록은 결제 상태 · 결제 이력 · 받으실 날을 건드리지 않는다.
// studio.request 밖에 두는 까닭은 작업 소식과 같다 — 서버를 앞 판으로 되돌려도 앞 판의 손님 보기가 이 칸을 모른다.
export const PAY_NOTICE_LIMIT=10;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const readable=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
// 지금 안내의 판: 안내를 적은 때. 이 칸이 생기기 전 기록은 요청한 때로 본다.
export const payGuideKey=payment=>typeof payment?.guideAt==='string'&&payment.guideAt?payment.guideAt:typeof payment?.requestedAt==='string'?payment.requestedAt:'';
// 때 순서의 알림 줄과, 지금 열린 안내에 대한 것인지(current).
export function payNoticesOf(studio){
  const payment=studio?.request?.payment,key=payment?.status==='requested'?payGuideKey(payment):'';
  return (Array.isArray(studio?.payNotices)?studio.payNotices:[]).filter(item=>object(item)&&readable(item.at)&&typeof item.guideAt==='string')
    .map(item=>({at:item.at,...(Number.isSafeInteger(item.amount)?{amount:item.amount}:{}),guideAt:item.guideAt,current:!!key&&item.guideAt===key}))
    .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
// 손님 결제 카드의 notice: 열린 결제 요청일 때 마지막 알림 하나. 앞 안내에 대한 것이면 그때의 금액도 함께.
// 앞서 확인된 결제에 대한 알림은 뺀다 — 환불한 뒤 새로 청할 때 「이미 보내셨다면」이 서지 않게.
export function customerPayNotice(studio){
  const request=studio?.request;if(request?.payment?.status!=='requested')return null;
  const settled=(Array.isArray(request.paymentLog)?request.paymentLog:[]).findLast(entry=>entry?.kind==='confirmed'),since=Date.parse(settled?.at||'');
  const last=payNoticesOf(studio).filter(item=>!(Date.parse(item.at)<=since)).at(-1);if(!last)return null;
  return {at:last.at,current:last.current,...(!last.current&&last.amount?{amount:last.amount}:{})};
}
// 담당자가 통장을 볼 차례: 지금 안내에 온 알림.
export const waitingPayNotice=studio=>payNoticesOf(studio).findLast(item=>item.current)||null;
