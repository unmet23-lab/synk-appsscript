import {createHash} from 'node:crypto';
import {staffDeliveryReview,customerDeliveryReview,customerEarlierDeliveryReviews} from './client-delivery-review.mjs';
import {addonsOf,openAddonRequests} from './pulse-addons.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const records=value=>Array.isArray(value)?value:[];
const day=value=>{const at=Date.parse(value);return Number.isFinite(at)?new Date(at+9*3600000).toISOString().slice(0,10):'';};
const nextDay=(value,days)=>new Date(Date.parse(value+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const when=value=>{const at=Date.parse(value);return Number.isFinite(at)?new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'';};
const STATUS={no_delivery:'납품 전',waiting_receipt:'고객이 받았다고 안 함',follow_up:'남은 일 있음',ready:'마감할 수 있음',closed:'마감함',archived:'보관됨'};
// 담당자가 따로 적지 않아도 저절로 적히는 「지금 담당자 안내」(nextStep). 줄마다 첫 글이 지금 쓰는 글이고, 뒤의 글은 전에 저장된 프로젝트에 남아 있어 알아보고 지금 글로 보여 준다.
export const AUTO_STEPS={
  preview:['새 시안을 보시고 의견을 남기거나 확정해 주세요.','새 시안을 보시고 의견이나 승인을 남겨 주세요.','새 시안을 확인하고 수정 의견 또는 승인을 남겨 주세요.'],
  approved:['확정해 주셔서 감사해요. 이제 완성본과 사용 안내를 준비할게요.','승인 감사해요. 이제 최종본과 사용 안내를 준비할게요.','승인 감사해요. 최종본과 사용 안내를 준비하고 있어요.','시안 승인을 확인했습니다. 담당자가 최종 파일과 사용 안내를 준비합니다.'],
  delivered:['완성본과 사용 안내를 보내 드렸어요. 궁금한 점은 담당자에게 물어보세요.','최종본과 사용 안내를 보내 드렸어요. 궁금한 점은 「담당자에게 묻기」에 남겨 주세요.','최종본과 사용 안내를 보내 드렸어요. 궁금한 점은 후속 문의에 남겨 주세요.','최종본과 사용 안내를 보내 드렸어요. 궁금한 점은 대화에 남겨 주세요.','최종 파일과 사용 안내를 확인해 주세요. 추가로 궁금한 점은 후속 문의에 남겨 주세요.'],
};
export const freshStep=text=>Object.values(AUTO_STEPS).find(list=>list.includes(text))?.[0]??text;
// 작품 소개 공개 동의(12-07 GA2): 동의를 남긴 납품 묶음(deliveryKey)과 지금 묶음이 같을 때만 지금 동의로 읽는다 — 새 최종 파일이 붙으면 앞 동의는 물려 가지 않는다.
export function currentPortfolioConsent(row,deliveryKey){const consent=row?.portfolioConsent;return deliveryKey&&consent&&consent.deliveryKey===deliveryKey&&['allow','decline'].includes(consent.value)?consent.value:'';}
const requestMessages=row=>records(row.messages).filter(message=>message.author==='customer'&&['feedback','support'].includes(message.action));
// 납품 뒤 추가 서비스(P1-3): 진행 중인 요청(요청 도착 · 검토 · 견적 · 진행)은 마감 전에 정리할 남은 일이다. 요청이 열려 있을 때만 일 열쇠에 넣어,
// 추가 서비스가 없던 옛 마감 기록은 그대로 맞고, 마감 뒤 새 요청이 오면 마감이 풀렸다가 요청을 마치면 다시 맞는다.
const openAddons=row=>openAddonRequests(row?.studio);

// The key names the exact approved preview and complete current final-file set.
// A new file (even under the same approval) cannot inherit a previous receipt.
export function clientDeliveryIdentity(row){
  const preview=records(row.versions).filter(version=>version.kind==='preview').at(-1);
  const finals=preview?.approvedAt?records(row.versions).filter(version=>version.kind==='final'&&version.approvedPreviewId===preview.id):[];
  if(!finals.length)return {deliveryKey:null,approvedPreviewId:preview?.approvedAt?preview.id:null,approvedPreview:preview?.approvedAt?preview:null,finals:[],deliveredAt:null};
  const fields=version=>({id:version.id,label:version.label,url:version.url||'',guide:version.guide||'',createdAt:version.createdAt,media:version.media||null});
  return {deliveryKey:hash({projectId:row.id,preview:fields(preview),approvedAt:preview.approvedAt,finals:finals.map(fields)}),approvedPreviewId:preview.id,approvedPreview:preview,finals,deliveredAt:finals.map(version=>version.createdAt).filter(value=>Number.isFinite(Date.parse(value))).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)||null};
}

// 납품 파일 보관 기한(12-18 보너스 · 전체 받기 설계 4절): 지금 묶음의 납품 날(deliveredAt — 묶음에서 가장 늦게 올린 최종본, 한국 날짜)부터 1년.
// 근거는 「다시 쓰기 보관 12개월」(11-11)이다. 결제한 프로젝트를 저절로 지우는 길이 없어 최소 기간의 약속이다(이 판은 지우는 길을 만들지 않는다).
// 의뢰 기록 90일 시계(pulse-personas.mjs requestClock)는 결제를 확인한 의뢰와 의뢰서 없는 옛 프로젝트를 넣지 않는다 — 결제가 확인되지 않은 의뢰(취소 · 환불 뒤)는
// 그 시계에 들 수 있으므로 날짜를 약속하지 않고 빈 글자를 돌려준다(화면은 날짜 없는 문장을 쓴다). 납품 날을 읽지 못해도 빈 글자다. 보너스 꾸러미 파일은 이 약속에 들지 않는다.
export const DELIVERY_KEEP_DAYS=365;
export function deliveryKeepUntil(row,deliveredAt=clientDeliveryIdentity(row||{}).deliveredAt){
  const request=row?.studio?.request;
  if(request&&request.payment?.status!=='confirmed')return '';
  const delivered=day(deliveredAt);return delivered?nextDay(delivered,DELIVERY_KEEP_DAYS):'';
}

export function clientCloseoutWorkKey(row,identity=clientDeliveryIdentity(row)){
  return hash({deliveryKey:identity.deliveryKey,title:row.title,nextContactDate:row.nextContactDate||'',workRevision:row.closeoutWorkRevision||0,requests:requestMessages(row).map(message=>({id:message.id,action:message.action,resolved:message.resolved===true,resolvedAt:message.resolvedAt||null,workflow:message.workflow||null})),followUpHistory:records(row.followUpHistory).map(entry=>({id:entry.id,at:entry.at,disposition:entry.disposition,nextContactDate:entry.nextContactDate})),...(openAddons(row).length?{addons:openAddons(row).map(item=>({id:item.id,status:item.status}))}:{})});
}

export function buildClientCloseout(row,{now=new Date().toISOString()}={}){
  const identity=clientDeliveryIdentity(row),{deliveryKey,approvedPreviewId,approvedPreview,finals,deliveredAt}=identity;
  const receipt=deliveryKey?records(row.deliveryReceipts).findLast(entry=>entry.deliveryKey===deliveryKey)||null:null;
  const remindAfterDays=Number.isInteger(row.deliveryReminderDays)&&row.deliveryReminderDays>=0&&row.deliveryReminderDays<=30?row.deliveryReminderDays:3;
  const deliveredDay=day(deliveredAt),dueDate=deliveredDay&&remindAfterDays?nextDay(deliveredDay,remindAfterDays):'';
  const requests=requestMessages(row),pendingRequests=requests.filter(message=>!message.resolved).length,nextContactDate=row.nextContactDate||'',pendingAddons=openAddons(row).length;
  const workKey=clientCloseoutWorkKey(row,identity),lastClosure=records(row.closureHistory).at(-1)||null;
  const closure=deliveryKey&&receipt&&lastClosure?.deliveryKey===deliveryKey&&lastClosure.receiptId===receipt.id&&lastClosure.workKey===workKey&&row.stage==='delivered'&&!pendingRequests&&!nextContactDate&&!pendingAddons?lastClosure:null;
  const checks=[
    {id:'delivery',label:'최종본 보냄',status:deliveryKey&&row.stage==='delivered'?'ready':'missing',text:deliveryKey&&row.stage==='delivered'?`${finals.length}개 최종 파일을 보냈어요.`:'「납품」에서 최종본을 고객에게 보여 주세요.'},
    {id:'receipt',label:'고객이 받았다고 했나',status:receipt?'ready':'missing',text:receipt?'고객이 받았다고 했어요.':'고객이 파일과 사용 안내를 받았다고 눌러야 해요.'},
    {id:'requests',label:'남은 문의와 수정',status:pendingRequests?'missing':'ready',text:pendingRequests?`답할 고객 요청이 ${pendingRequests}개 남았어요.`:'남은 문의나 수정 요청이 없어요.'},
    {id:'contact',label:'다음 연락',status:nextContactDate?'missing':'ready',text:nextContactDate?`${nextContactDate}에 잡힌 연락을 먼저 정리해 주세요.`:'잡힌 연락이 없어요.'},
    ...(addonsOf(row.studio).length?[{id:'addons',label:'추가 서비스',status:pendingAddons?'missing':'ready',text:pendingAddons?`진행 중인 추가 서비스가 ${pendingAddons}개 있어요. 끝내거나 닫은 뒤 마감해 주세요.`:'진행 중인 추가 서비스가 없어요.'}]:[]),
  ];
  const status=row.stage==='archived'?'archived':!deliveryKey?'no_delivery':closure?'closed':!receipt?'waiting_receipt':checks.some(check=>check.status!=='ready')?'follow_up':'ready';
  const summaryText=[`${row.title} · 마감 요약`,`승인 시안: ${approvedPreview?.label||'없음'}${approvedPreview?.approvedAt?' · 승인 '+when(approvedPreview.approvedAt):''}`,`납품 파일: ${finals.length?finals.map(version=>version.label).join(', '):'없음'}`,`납품 등록: ${when(deliveredAt)||'없음'}`,`고객이 받았다고 한 때: ${receipt?when(receipt.confirmedAt):'아직'}`,`문의와 수정: ${requests.filter(message=>message.resolved).length}개 처리 · ${pendingRequests}개 남음`,`다음 연락: ${nextContactDate||'없음'}`,...(addonsOf(row.studio).length?[`추가 서비스: ${pendingAddons?`${pendingAddons}개 진행 중`:'진행 중인 것 없음'}`]:[])].join('\n');
  // 고객 후기(review)는 함께 보이기만 하고 status · checks · canClose에는 끼지 않는다 — 후기가 없어도 마감할 수 있다.
  return {deliveryKey,approvedPreviewId,deliveredAt,files:finals.map(({id,label})=>({id,label})),receipt:receipt?{confirmedAt:receipt.confirmedAt}:null,portfolioConsent:currentPortfolioConsent(row,deliveryKey),review:staffDeliveryReview(row,deliveryKey),remindAfterDays,dueDate,overdue:!!(deliveryKey&&row.stage==='delivered'&&!receipt&&dueDate&&day(now)>=dueDate),status,statusLabel:STATUS[status],pendingRequests,pendingAddons,nextContactDate,canClose:status==='ready',checks,closure,lastClosure,summaryText,requestText:deliveryKey?`${row.title} 완성본과 사용 안내를 보내 드렸어요.\n파일: ${finals.map(version=>version.label).join(', ')}\n고객 화면에서 「잘 받았어요」를 눌러 주세요. 궁금한 점은 「담당자에게 묻기」에 남겨 주세요.`:''};
}

export function customerClientCloseout(row){
  const {deliveryKey,approvedPreviewId,finals,deliveredAt}=clientDeliveryIdentity(row),receipt=deliveryKey?records(row.deliveryReceipts).findLast(entry=>entry.deliveryKey===deliveryKey):null;
  const canConfirm=!!(deliveryKey&&row.stage==='delivered'&&!receipt),status=!deliveryKey?'no_delivery':receipt?'confirmed':'waiting_receipt';
  // 앞선 수령 확인(판 3c): 지금 묶음이 아닌 확인은 시각만 내린다(묶음 열쇠 · 기록 번호는 내리지 않음).
  const earlier=new Map();for(const entry of records(row.deliveryReceipts))if(entry?.deliveryKey&&entry.deliveryKey!==deliveryKey&&Number.isFinite(Date.parse(entry.confirmedAt)))earlier.set(entry.deliveryKey,entry.confirmedAt);
  // portfolioConsent(12-07): 작품 소개 공개 동의 — 'allow' · 'decline' · ''(아직 고르지 않음). 수령 확인과 따로다.
  const portfolio=currentPortfolioConsent(row,deliveryKey);
  // keepUntil(12-18): 납품 파일 보관 기한(YYYY-MM-DD, 한국 날짜) — 약속할 수 있을 때만 싣는다.
  const keepUntil=deliveryKey?deliveryKeepUntil(row,deliveredAt):'';
  return {deliveryKey,approvedPreviewId,deliveredAt,...(keepUntil?{keepUntil}:{}),files:finals.map(({id,label})=>({id,label})),receipt:receipt?{confirmedAt:receipt.confirmedAt}:null,portfolioConsent:portfolio,earlierReceipts:[...earlier.values()].sort((a,b)=>Date.parse(a)-Date.parse(b)).slice(-10).map(confirmedAt=>({confirmedAt})),canConfirm,canReview:!!(deliveryKey&&row.stage==='delivered'&&receipt),review:customerDeliveryReview(row,deliveryKey),earlierReviews:customerEarlierDeliveryReviews(row,deliveryKey),status,statusLabel:status==='confirmed'?'받았다고 함':status==='waiting_receipt'?'파일과 안내 확인':'납품 전'};
}
