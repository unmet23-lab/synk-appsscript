import {createHash,createHmac,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {serverText} from './pulse-locale.mjs';
import {peopleOf} from './pulse-people-requests.mjs';
import {ROOM_PACKAGES,roomPayPhase,roomReviewPhase,roomStateOf,kmongPaidRequest} from './pulse-room-facts.mjs';
import {clientDeliveryIdentity,buildClientCloseout} from './client-closeout.mjs';
import {addonsOf,addonToday,addonCheckDue,addonCheckDate,addonStatusSince} from './pulse-addons.mjs';
import {liveBonus} from './pulse-bonus.mjs';
import {liveGifts} from './pulse-gifts.mjs';
import {waitingPayNotice} from './pulse-pay-notices.mjs';
import {BONUS_PRACTICE_URL} from './public/pulse-app/bonus-plan.mjs';

// PULSE 고객 메일 알림(판 2 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/판2_메일_설계.md, 판 4에서 여덟 순간으로 — 판4_판매전_설계.md 3절).
// 늦게 온 선물(bonus_posted — 12-24 손끝과 선물 설계 5-2): 납품보다 10분 넘게 늦게 따로 올린 꾸러미(bonus_posted)와 선물(gift_posted)은 이 순간 하나로 묶어 한 통만 보낸다. 납품과 함께 올린 것은 사건이 없다.
// 손님 차례가 오는 여덟 순간(접수 확인 · 되묻기 · 방향 제안 · 글 콘티 · 결제 안내 · 장면 이미지 · 영상 확인 · 납품)에만, 고객 알림 투영을 끌어와 함을 채우고
// founder@synk.im 소유 Apps Script 중계(pulse-mail-relay/relay.gs)로 보낸다. 중계가 같은 열쇠는 한 번만 보내므로
// 응답을 못 받은 요청은 같은 열쇠로 다시 보내도 안전하다. 함 · 기록에는 주소 · 제목 · 본문을 두지 않는다.
// 담당자 답(staff_reply — 운영 조각 2-B · 11-11 설계 S1 ③): 손님 차례는 아니지만 손님이 물은 것에 담당자가 답한 순간 하나만 더한다.
// 자동 안내(auto_reply)는 메일을 보내지 않는다. 앱에서 이미 읽었거나 그 뒤 손님이 앱에서 글을 남겼으면 보내지 않고(pulseMailActed), 3분 안의 답은 한 통으로 묶는다(fill).
// 이 순간이 함에 남은 채 서버를 조각 1 전 판으로 되돌리면 옛 조립기가 던진다 — 조각 1(조립 실패는 그 줄만 failed)이 운영에 오른 다음 판부터 싣는다.
// 받으실 날 고침(due_changed — 운영 조각 6-A): 확인한 결제의 받으실 날을 담당자가 고친 순간. 손님 차례는 아니지만 약속한 날이 바뀌므로 알린다.
// 인플루언서 광고 의뢰(조각 ② · 11-23): 손님 차례인 값 안내(people_quoted)와 광고가 올라간 순간(people_posted). 광고는 납품 뒤 몇 주 돌아 앱을 다시 열 일이 없는 손님에게 닿게 한다(설계 검토 P1-6).
const PEOPLE_MOMENTS=new Set(['people_quoted','people_posted']);
// 결제 확인(payment_confirmed)과 추가 서비스 진행(addon_updated — 견적 · 시작 · 마침으로 바뀐 때만, 요청마다 따로 묶음): 손님이 낸 돈과 맡긴 일이 어디까지 왔는지 알리는 진행 메일(P2-8).
// 때로 생기는 진행 알림 둘(NOTICE_MOMENTS — P1-3 · P2-8): 납품 뒤 기다리기로 한 날까지 수령 확인이 없을 때(receipt_nudge)와 판매 추적 · 월간 점검의 숫자 볼 날(numbers_day).
// 광고가 아니라 맡긴 일의 진행 안내라 후속 안내 동의를 보지 않는다. 같은 납품 묶음 · 같은 날에는 한 통만 보낸다(보낸 기록 PULSE_NOTICE_SENT는 지우지 않는다).
const NOTICE_MOMENTS=new Set(['receipt_nudge','numbers_day']);
export const PULSE_NOTICE_SENT='pulseNoticeSent';
const NOTICE_LATE_DAYS=7;
const laterDay=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const itemKeyOf=moment=>PEOPLE_MOMENTS.has(moment)?'peopleId':moment==='addon_updated'?'addonId':'';
// 납품 뒤 후속 제안(12-07 Track 1 아이디어 ②): 수령 확인 3일 뒤(followup_3d) · 14일 뒤(followup_14d). 알림 사건이 아니라 시간으로 생기는 순간이라 fill이 따로 넣는다(followupDue).
// 후속 안내 메일에 동의한(answers.marketingConsent) 손님에게만, 프로젝트마다 한 번씩. FIRST_MOMENTS 밖이라 이 판이 오르기 전에 받은 수령 확인에는 보내지 않는다(momentSince).
export const PULSE_FOLLOWUP_MOMENTS=Object.freeze({followup_3d:3,followup_14d:14});
// 보낼 수 있는 창(GC1): 수령 확인 뒤 3일 이상 10일 미만 · 14일 이상 35일 미만. 몇 달 뒤 메일 끔을 풀어도 안부와 제안이 한꺼번에 나가지 않는다.
export const PULSE_FOLLOWUP_WINDOWS=Object.freeze({followup_3d:[3,10],followup_14d:[14,35]});
// 후속 메일을 보낸 기록(GC1): 함(90일 뒤 지움)과 따로, 프로젝트 · 순간마다 영구히 남겨 다시 보내지 않는다(열쇠 `${projectId}|${moment}`).
export const PULSE_FOLLOWUP_SENT='pulseFollowupSent';
// 광고성 메일 표시(정보통신망법 제50조 제4항 · 시행령 별표 6 — GC5): 후속 안내 두 통 모두 제목 앞에 (광고)를 붙이고, 끝에 보낸 곳 · 연락처 · 수신 거부 방법을 적는다.
const AD_MOMENTS=new Set(['followup_3d','followup_14d']);
export const PULSE_MAIL_MOMENTS=Object.freeze(['request_received','request_asked','direction_proposed','draft_ready','payment_requested','images_ready','preview_ready','final_ready','staff_reply','due_changed','people_quoted','people_posted','followup_3d','followup_14d','payment_confirmed','addon_updated','receipt_nudge','numbers_day','bonus_posted']);
// 처음 여덟 순간 뒤에 더한 순간은, 메일이 켜진 서버에 그 판이 오를 때 지난 사건(켠 뒤 ~ 그 판 전 — 옛 판은 순간이 아니라 함에 넣지 않았다)이
// 한꺼번에 함에 들어 오래된 답 메일이 몰려 나가지 않게, 이 서버가 그 순간을 처음 알게 된 때(서비스가 뜬 때) 뒤의 사건만 받는다(카본 끝판 검수 A1).
const FIRST_MOMENTS=new Set(['request_received','request_asked','direction_proposed','draft_ready','payment_requested','images_ready','preview_ready','final_ready']);
// 접수 확인은 손님 대상 알림 사건이 없어 접수 때 함에 바로 넣는다(receipt). 묶지 않고, 읽음 · 이미 함으로 거르지 않는다(주소 확인 몫).
const DIRECT_MOMENTS=new Set(['request_received','followup_3d','followup_14d','receipt_nudge','numbers_day']);
// 접수 확인의 하루 몫(12-25, 스물 → 쉰): 하루에 받는 의뢰의 한도(pulse-requests REQUEST_LIMITS.submitsPerDay)와 같다. 스물이면 광고를 켠 날 스물한 번째 손님부터 확인 메일이 말없이 가지 않았다.
const RECEIPT_DAILY=50,RECEIPT_PER_ADDRESS_MS=24*3600000,RECEIPT_DELAY_MS=30000,RECEIPT_PER_REQUEST=2;
/* 중계 판(GC2): 2는 영어 머리 「[SYNK PULSE]」와 광고 머리 「(광고) 」 · 「[Ad] 」를 받는다. 1이 배포된 동안에도 진행 메일은 그대로 보내고, */ /* 광고 메일 · 영어 제목만 2로 다시 배포할 때까지 보류한다(relay_upgrade_needed). */ /* GD1(v3): 중계 판 번호는 1을 지킨다 — 구판 회사 서버(판 1만 앎)로 되돌려도 연결이 끊기지 않게. 새 기능은 중계가 알리는 protocol · capabilities로 가린다(판 2를 이미 배포한 중계도 받는다). */ export const PULSE_MAIL_RELAY_VERSION=1; const RELAY_VERSIONS=[1,2];
/* GD2(v4): 영어 광고 머리 「(광고) [SYNK PULSE]」는 ad-en을 알리는 중계만 받는다 — 구판(ad-kr · en)이면 relay_upgrade_needed로 보류한다. */ const relayNeeds=(moment,subject)=>{const text=String(subject),needs=[];if(AD_MOMENTS.has(moment)){if(text.startsWith('(광고) 〔SYNK PULSE〕'))needs.push('ad-kr');else if(text.startsWith('(광고) [SYNK PULSE]'))needs.push('ad-en');else needs.push('ad-kr','ad-en');}else if(!text.startsWith('〔SYNK PULSE〕'))needs.push('en');return needs;};
const PROTOCOL_CAPABILITIES=Object.freeze({2:new Set(['ad-kr','en'])});
const relayCan=(c,need)=>{const k=c?.connection||{};if(Array.isArray(k.capabilities))return k.capabilities.includes(need);const proto=Math.max(Number(k.protocol)||0,Number(k.version)||0);return PROTOCOL_CAPABILITIES[proto]?.has(need)===true;};
export const PULSE_MAIL_SECRET='pulse-mail-relay-key';
export const PULSE_UNSUBSCRIBE_LINE='수신 거부: 이 메일에 답장 또는 hello@synk.im / To unsubscribe: reply to this email or write to hello@synk.im';
// 광고 메일의 보낸 곳 전화 · 주소(GD2 v3): 회사 설정 settings:company의 contactPhone · businessAddress.
export const pulseMailSender=store=>{const s=store?.get?.('settings','company')||{};return {phone:clean(s.contactPhone,40),address:clean(s.businessAddress,200)};};
export const PULSE_MAIL_APP_URL='https://workspace.synk.im/pulse-app/';
// 메일의 앱 주소는 다시 열기 판을 연다(열린 세션 · 기억한 기기가 있으면 그대로 방으로). 주소창에 메일 주소는 싣지 않는다.
export const PULSE_MAIL_OPEN_URL=PULSE_MAIL_APP_URL+'?open=mail';
export const PULSE_MAIL_SETTINGS='pulseMailSettings';
export const PULSE_MAIL_OUTBOX='pulseMailOutbox';
const EXPIRE_MS=48*3600000,UNKNOWN_CHECK_MS=600000,REPING_MS=600000,MERGE_MS=180000,MERGE_CAP_MS=900000,LEASE_MS=300000,RETRY_MS=[60000,300000,900000],MAX_ATTEMPTS=4,CAP_RETRY_MS=3600000,KEEP_MS=90*86400000,BATCH=5,TIMEOUT_MS=30000;
const ECHO_HOST='script.googleusercontent.com';
const RELAY_URL=/^https:\/\/script\.google\.com\/(?:a\/macros\/[a-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
const EMAIL=/^[^\s@,;<>"'()[\]\\]+@[^\s@,;<>"'()[\]\\]+\.[^\s@,;<>"'()[\]\\]+$/;
const FINAL=new Set(['sent','skipped','failed','unknown']);
const CONFIG_CODES=new Set(['signature','no_key','clock','format']);
// 중계 결과를 손님께 나갔는지로 가른다: sent(나갔다, 이미 나간 것도) / not_sent(확실히 나가지 않았다) / rejected(중계가 이 글을 거절했다) / maybe(나갔는지 모른다).
// 영업 첫 연락(ops-approvals.mjs)과 문의 답장(crm-hub-actions.mjs)이 함께 쓴다
export function mailOutcome(verdict){
  const kind=verdict?.kind,code=String(verdict?.code||'');
  if(kind==='sent')return 'sent';
  if(kind==='off'||kind==='cap')return 'not_sent';
  if(kind==='retry')return ['busy','relay_failed','http_429'].includes(code)?'not_sent':'maybe';
  if(kind==='failed')return 'rejected';
  if(kind==='broken')return CONFIG_CODES.has(code)?'not_sent':'maybe';
  return 'maybe';
}
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const clean=(value,max)=>String(value??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max).trim();
const iso=ms=>new Date(ms).toISOString();

export const validPulseMailAddress=value=>typeof value==='string'&&value.length<=254&&EMAIL.test(value);
export const pulseMailSignedMessage=({op,key='',ts,to='',subject='',body='',quotePdf})=>{
  const parts=['pulse-mail/v1',op,key,ts,to,subject,body];
  if(op==='quote')parts.push(createHash('sha256').update(Buffer.from(quotePdf,'base64')).digest('hex'));
  return JSON.stringify(parts);
};

// 받는 사람: 담당자가 고친 주소(request.contact.email)가 있으면 그것, 없으면 의뢰서 주소. 담당자가 끄면 없음.
export function pulseMailRecipient(row){
  const request=row?.studio?.request;if(!request)return {email:null,reason:'not_request'};
  const contact=request.contact||{};
  if(contact.mailOff===true)return {email:null,reason:'mail_off'};
  const answered=String(request.answers?.email||'').trim();
  const override=contact.email&&(contact.basedOn===undefined||contact.basedOn===answered)?String(contact.email).trim():'';
  const email=override||answered;
  return validPulseMailAddress(email)?{email,reason:null}:{email:null,reason:'no_email'};
}
// 메일 대상 프로젝트: 의뢰서 흐름 · 보관 안 함 · 고객 방 열쇠가 살아 있음.
export function pulseMailEligibility(row){
  if(!row?.studio?.request)return 'not_request';
  if(row.stage==='archived')return 'archived';
  if(!row.inviteHash)return 'no_room';
  return null;
}
// 판 사건(draft_ready)은 글 콘티 판이면 「글 콘티」, 장면 이미지 판(사진은 첫 장)이면 「장면 이미지」 순간이다(결정 11-10 D4 — 11-07의 「글 콘티 판과 첫 판만」을 바꿈).
export function pulseMailMoment(row,item){
  if(item?.type==='draft_ready'){
    const round=Number(String(item.id).split(':').at(-1)),entry=row?.studio?.request?.rounds?.[round-1];
    if(!Number.isSafeInteger(round)||entry?.round!==round)return null;
    return entry.kind==='script'?'draft_ready':entry.kind==='images'?'images_ready':null;
  }
  if(item?.type==='addon_updated')return ['quoted','active','done'].includes(item.addonStatus)?'addon_updated':null;
  if(item?.type==='gift_posted')return 'bonus_posted';
  if(DIRECT_MOMENTS.has(item?.type)||item?.type==='images_ready')return null;
  return PULSE_MAIL_MOMENTS.includes(item?.type)?item.type:null;
}

// 손님이 이미 그 순간의 일을 했으면(방향 답 · 글 콘티 의견 · 확인 · 영상 승인 · 의견 · 수령 확인) 메일을 보내지 않는다.
export function pulseMailActed(row,moment,latest){
  const request=row?.studio?.request||{};
  if(moment==='request_asked')return !(request.asks||[]).some(ask=>ask.status==='open');
  if(moment==='direction_proposed')return request.directionProposal?.status!=='open';
  // 결제 안내: 결제 카드에 안내가 있는 열린 요청(결제 단계 open)일 때만 보낸다 — 거두거나 확인했거나, 안내 없이 열린 요청(크몽 때)이면 보내지 않는다(12-03 서버 검수 GA1).
  // 크몽 선결제(12-07): 결제를 이미 확인했거나 선결제로 적힌 결제에는 어떤 경우에도 결제 요청 메일을 보내지 않는다.
  // 손님이 지금 안내에 「입금했어요」를 누른 뒤에도 보내지 않는다(12-25 검수). 안내를 고쳐 보내면 그 안내에 대한 알림이 아니니 다시 보낸다.
  if(moment==='payment_requested')return request.payment?.status==='confirmed'||request.payment?.prepaid===true||roomPayPhase(request)!=='open'||!!waitingPayNotice(row?.studio);
  if(moment==='draft_ready'||moment==='images_ready'){const round=Number(String(latest?.id).split(':').at(-1)),entry=request.rounds?.[round-1];return !!(entry?.feedbackAt||entry?.approvedAt);}
  if(moment==='staff_reply')return staffReplySeen(row,latest);
  // 의뢰: 그사이 손님이 값에 답했거나(동의 · 진행하지 않기) 의뢰가 닫혔으면 보내지 않는다. 게시 메일은 결과까지 간 뒤에도 보낸다(게시물 주소는 결과 뒤에도 그대로다).
  if(moment==='people_quoted'||moment==='people_posted'){const item=peopleOf(row?.studio).find(entry=>entry?.id===latest?.peopleId);return !item||(moment==='people_quoted'?item.status!=='quoted':!['posted','done'].includes(item.status));}
  // 받으실 날 고침: 그 뒤 결제를 취소(환불)했으면 보낼 날이 없다. 3분 안에 또 고쳤으면 한 통으로 묶여 지금 날을 보낸다.
  // 지금 결제(마지막 확인) 뒤의 고침만 — 고친 뒤 3분 안에 환불 · 다시 확인했으면 그 사건은 앞 결제의 것이라 보내지 않는다(GPT 검수 GA1).
  // 날은 달력에 있는 날만(깨진 저장 값으로 조립이 던지거나 다른 날로 보정되어 나가지 않게 — GA2).
  if(moment==='due_changed'){const pay=request.payment||{};return pay.status!=='confirmed'||!pay.dueChangedAt||!currentDueChange(request)||!realDueDay(pay.dueDate)||String(latest?.createdAt||'')<String(pay.confirmedAt||'');}
  // 결제 확인: 그사이 결제를 취소(환불)했으면 보내지 않는다. 환불한 뒤 다시 확인했으면 앞 결제의 사건도 보내지 않는다(재검수 GE5 — 한도에 걸려 미뤄진 앞 줄과 새 줄이 같은 메일을 두 번 보내지 않게).
  if(moment==='payment_confirmed')return request.payment?.status!=='confirmed'||String(latest?.createdAt||'')<String(request.payment.confirmedAt||'');
  // 추가 서비스: 그 요청이 아직 그 상태일 때만(그사이 다시 바꿨으면 뒤의 변경이 따로 알린다).
  // 견적에서 검토로 되돌렸다가 다시 견적을 보냈으면 앞 견적의 사건은 보내지 않는다(195 핵심 검수, 위 결제 확인과 같은 까닭: 한도에 걸려 미뤄진 앞 줄과 새 줄이 같은 메일을 두 번 보내지 않게).
  if(moment==='addon_updated'){const item=addonsOf(row?.studio).find(entry=>entry?.id===latest?.addonId);return !item||item.status!==latest?.addonStatus||String(latest?.createdAt||'')<addonStatusSince(item);}
  const versionId=latest?.versionId;if(!versionId)return false;
  if(moment==='preview_ready')return !!(row.versions||[]).find(version=>version.id===versionId)?.approvedAt||(row.messages||[]).some(message=>message.author==='customer'&&message.versionId===versionId);
  // 최종본: 이미 받으셨거나, 그사이 새 시안이 올라와 그 파일이 지금 납품 묶음이 아니면 보내지 않는다(195 핵심 검수 GC1).
  if(moment==='final_ready')return !clientDeliveryIdentity({versions:[],...row}).finals.some(version=>version.id===versionId)||(row.deliveryReceipts||[]).some(entry=>entry.versionIds?.includes(versionId));
  return false;
}
// 담당자 답: 그 답이 손님 보기에서 사라졌거나(지움 · 손님에게 안 보이게 바꿈 · 댓글이 달린 카드를 숨김), 답 뒤에 손님이 앱에서 글(문의 · 의견 · 승인 · 댓글)을 남겼으면 이미 본 것으로 본다.
// 직원끼리의 메모 · 자동 안내는 처음부터 이 순간이 아니다. 묶인 답 여럿은 deliver가 staffReplyPick으로 하나씩 본다.
const list=value=>Array.isArray(value)?value:[];
function staffReplyLive(row,event){
  if(event?.messageId)return list(row?.messages).some(message=>message?.id===event.messageId&&message.author==='staff'&&message.visibility==='customer'&&!message.automated);
  if(!event?.commentId)return false;
  const comment=list(row?.studio?.comments).find(item=>item?.id===event.commentId);
  if(!comment||comment.visibility!=='customer')return false;
  // 카드에 단 댓글은 그 카드도 손님에게 보여야 한다(손님 알림 투영 pulse-live.mjs와 같은 거름).
  // 카드 목록이 아예 없어도(빈 배열과 같이) 산 답이 아니다(카본 끝판 검수 A2).
  if(comment.targetType!=='concept'&&comment.targetType!=='scene')return true;
  return list(comment.targetType==='concept'?row?.studio?.concepts:row?.studio?.scenes).some(item=>item?.id===comment.targetId&&item.visibility==='customer');
}
const customerWroteAfter=(row,at)=>list(row?.messages).some(message=>message?.author==='customer'&&String(message.at||'')>at)||list(row?.studio?.comments).some(comment=>comment?.author==='customer'&&String(comment.at||'')>at);
function staffReplySeen(row,latest){
  if(!staffReplyLive(row,latest))return true;
  return customerWroteAfter(row,String(latest?.createdAt||''));
}
// 3분 묶음에 든 답 사건 여럿에서 보낼 근거 하나를 고른다(카본 끝판 검수 A1 — 마지막 사건 하나만 보면, 마지막 답만 지우거나 그 알림만 읽어도
// 앞의 못 본 답의 메일이 영영 빠진다). 손님에게 아직 보이고 · 읽지 않았고 · 그 뒤 손님 글이 없는 답이 하나라도 있으면 그중 마지막을 근거로 보낸다.
// 없으면 까닭: 보이는 답이 하나도 없음 stale · 보이는 답을 모두 읽음 read · 그 밖(답 뒤 손님이 앱에서 글을 남김) acted.
export function staffReplyPick(row,events){
  const live=list(events).filter(event=>staffReplyLive(row,event));
  if(!live.length)return {latest:null,reason:'stale'};
  const unread=live.filter(event=>!event.readAt);
  if(!unread.length)return {latest:null,reason:'read'};
  const fresh=unread.filter(event=>!customerWroteAfter(row,String(event.createdAt||'')));
  return fresh.length?{latest:fresh.at(-1),reason:null}:{latest:null,reason:'acted'};
}
// 후속 제안 메일의 때(12-07 · GC2): 지금 납품 묶음(clientDeliveryIdentity — 마감 · 손님 화면과 같은 판정)을 손님이 받았다고 한 시각.
// 새 최종 파일이 붙어 묶음이 바뀌면 앞 확인으로는 보내지 않는다(null — 새 묶음의 수령 확인을 기다린다).
export function pulseFollowupReceiptAt(row){
  if(!row||!Array.isArray(row.deliveryReceipts))return null;
  const key=clientDeliveryIdentity(row).deliveryKey;if(!key)return null;
  const entry=row.deliveryReceipts.findLast(item=>item?.deliveryKey===key&&item.actor==='customer'&&Number.isFinite(Date.parse(item.confirmedAt||'')));
  return entry?new Date(Date.parse(entry.confirmedAt)).toISOString():null;
}
// 후속 안내를 보낼 주소(GC3 · CC3): 의뢰서에서 동의한 그 주소일 때만 — 담당자가 다른 사람의 주소로 바꿨으면 그 사람은 동의한 적이 없다.
export function pulseFollowupRecipient(row){
  const {email,reason}=pulseMailRecipient(row);if(!email)return {email:null,reason};
  const consented=String(row?.studio?.request?.answers?.email||'').trim().toLowerCase();
  return consented&&email.toLowerCase()===consented?{email,reason:null}:{email:null,reason:'not_consented_address'};
}
// 보낼 수 있는지(넣을 때 · 보낼 때 같은 판정): 보관 · 환불(결제 취소) 아님, 지금 묶음의 수령 확인 있음, 후속 안내 동의(담당자가 거두지 않음), 메일 끔 아님,
// 동의한 주소, 수령 확인에서 그 순간의 창 안, 이미 보낸 기록 없음(sent — 영구 기록).
// sender(GD2 v3): 서비스가 회사 설정(settings:company)의 전화 · 주소를 넘긴다. 둘 중 하나라도 비면 광고 메일에 법정 기재를 다 못 하므로 보내지 않는다.
export function pulseFollowupReason(row,moment,at,{sent=null,sender}={}){
  const days=PULSE_FOLLOWUP_MOMENTS[moment];if(!days)return 'moment';
  if(!row?.studio?.request)return 'not_request';
  if(row.stage==='archived'||row.stage==='cancelled')return 'archived';
  const request=row.studio.request;
  /* 사진 상품(GC11 · CC5): 후속 안내 두 통은 영상(첫 3초 · 후속편) 이야기라 보내지 않는다. */ if(request.answers?.package==='photo')return 'not_video'; if(request.payment?.status==='cancelled'||request.status==='cancelled')return 'cancelled';
  if(request.answers?.marketingConsent!==true||request.contact?.marketingWithdrawn===true)return 'no_consent';
  if(request.contact?.mailOff===true||row.mailOff===true)return 'mail_off';
  if(!pulseFollowupRecipient(row).email)return 'not_consented_address';
  if(sender!==undefined&&!(sender?.phone&&sender?.address))return 'sender_info_missing';
  const receipt=pulseFollowupReceiptAt(row);if(!receipt)return 'no_receipt';
  const [from,until]=PULSE_FOLLOWUP_WINDOWS[moment],passed=Date.parse(at)-Date.parse(receipt);
  if(passed<from*86400000)return 'early';
  if(passed>=until*86400000)return 'late';
  if(sent&&sent(row.id,moment))return 'already_sent';
  return null;
}
// 수령 확인 안내(P2-8): 지금 납품 묶음을 보낸 뒤 담당자가 기다리기로 한 날(마감 판 dueDate — 기본 3일)이 지나도록 수령 확인이 없으면 한 통.
// 그날부터 7일 안에만 넣는다(오래된 납품에 몰려 나가지 않게). 담당자가 기다릴 기간을 끄면(0) 보내지 않는다.
export function pulseReceiptNudgeReason(row,at){
  if(!row?.studio?.request)return 'not_request';
  if(row.stage!=='delivered')return 'not_delivered';
  const request=row.studio.request;if(request.payment?.status==='cancelled'||request.status==='cancelled')return 'cancelled';
  const closeout=buildClientCloseout(row,{now:at});
  if(!closeout.deliveryKey)return 'no_delivery';
  if(closeout.receipt)return 'received';
  if(!closeout.dueDate)return 'off';
  const today=addonToday(at);
  if(today<closeout.dueDate)return 'early';
  if(today>laterDay(closeout.dueDate,NOTICE_LATE_DAYS))return 'late';
  return null;
}
// 숫자 볼 날(P1-3): 진행 중인 판매 추적 · 월간 점검 가운데 오늘이 그 날인 요청. 메일이 「오늘은 … 살펴보는 날이에요」라고 말하니 지난 날에는 넣지 않는다(195 검수 GC3).
// 결제를 취소(환불)했거나 닫힌 의뢰에는 보내지 않는다(195 핵심 검수, 수령 확인 안내와 같은 기준).
const refunded=row=>row?.studio?.request?.payment?.status==='cancelled'||row?.studio?.request?.status==='cancelled';
export const pulseNumbersDayDue=(row,at)=>{if(!row?.studio?.request||refunded(row))return [];const today=addonToday(at);return addonsOf(row.studio).filter(item=>addonCheckDue(item,today)&&addonCheckDate(item)===today);};
// 넣을 때와 보낼 때 같은 판정: 그사이 받았다고 했거나 새 납품 묶음이 붙었거나(수령 확인 안내), 요청을 끝냈거나 날을 바꿨으면(숫자 볼 날) 보내지 않는다.
// 숫자 볼 날은 프로젝트 · 날마다 한 통이다(GC2): 그 날이 오늘인 진행 중 요청이 하나라도 남아 있으면 보낸다. 함에 넣을 때 본 요청(addonIds, 옛 줄은 addonId)으로 까닭을 가린다.
export function pulseNoticeReason(row,item,at){
  if(item?.moment==='receipt_nudge'){const why=pulseReceiptNudgeReason(row,at);return why||(clientDeliveryIdentity(row).deliveryKey===item.deliveryKey?null:'changed');}
  if(item?.moment==='numbers_day'){
    if(refunded(row))return 'cancelled';
    if(pulseNumbersDayDue(row,at).some(entry=>addonCheckDate(entry)===item.checkDate))return null;
    const ids=Array.isArray(item.addonIds)&&item.addonIds.length?item.addonIds:[item.addonId],mine=addonsOf(row?.studio).filter(entry=>ids.includes(entry?.id)&&entry.status==='active');
    if(!mine.length)return 'acted';
    return mine.some(entry=>addonCheckDate(entry)===item.checkDate)?'late':'changed';
  }
  return 'moment';
}
export const pulseMailRelayKey=id=>createHash('sha256').update(String(id)).digest('hex').slice(0,24);
const mask=email=>{const [local,domain]=email.split('@');return `${local.slice(0,1)}***@${domain}`;};

// 판 순간의 그 판(사건 id 끝이 판 번호). 같은 종류의 앞 판이 있으면 「고친」 판이다.
const roundOf=(row,latest)=>{const rounds=row?.studio?.request?.rounds||[],round=Number(String(latest?.id||'').split(':').at(-1));return Number.isSafeInteger(round)&&rounds[round-1]?.round===round?rounds[round-1]:rounds.at(-1)||null;};
const revisedRound=(row,entry)=>!!entry&&(row?.studio?.request?.rounds||[]).some(other=>other.round<entry.round&&other.kind===entry.kind);
// 받으실 날: 결제를 확인할 때 정한 날이 있으면 그것, 없으면 방향 제안의 날(KST 날짜).
const dueOf=request=>request?.payment?.status==='confirmed'&&request.payment.dueDate||request?.directionProposal?.dueDate||'';
const dayText=(day,loc)=>new Intl.DateTimeFormat(loc==='ko'?'ko-KR':'en-US',{month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
const won=(amount,loc)=>loc==='ko'?(amount%10000===0?`${amount/10000}만 원`:`${amount.toLocaleString('ko-KR')}원`):`KRW ${amount.toLocaleString('en-US')}`;
// 결제 확인 메일이 빌려 쓰는 문장(재검수 GE2): 손님 방의 지금 상태(roomStateOf) → 그 일을 알리는 순간.
const PAID_TURN=Object.freeze({ask:'request_asked',direction:'direction_proposed',script:'draft_ready',images:'images_ready',review:'preview_ready',deliver:'final_ready'});
const WAITING=new Set(['request_asked','direction_proposed','draft_ready','payment_requested','images_ready','preview_ready']);
// 받으실 날 고침 메일의 까닭 문장(pulse-requests.mjs DUE_REASONS와 같은 넷). 결제 이력의 마지막 고침 줄에서 읽고, 모르는 값이면 문장 없이 보낸다.
const DUE_DAY=/^\d{4}-\d{2}-\d{2}$/;
const realDueDay=day=>typeof day==='string'&&DUE_DAY.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)===day;
// 지금 결제의 마지막 고침 줄: 이력을 뒤에서부터 읽어 확인 줄을 만나기 전의 due_changed 하나(없으면 null) — 앞 결제의 고침 까닭을 다시 확인한 결제에 붙이지 않는다(GA1).
const currentDueChange=request=>{const log=Array.isArray(request?.paymentLog)?request.paymentLog:[];for(let i=log.length-1;i>=0;i--){if(log[i]?.kind==='confirmed')return null;if(log[i]?.kind==='due_changed')return log[i];}return null;};
const DUE_REASON_TEXT={waiting:'확인을 기다린 날만큼 날을 옮겼어요.',scope:'고칠 범위가 바뀌어 날을 다시 잡았어요.',agreed:'말씀 나눈 날로 맞췄어요.',ours:'저희 쪽 사정으로 날을 다시 잡았어요. 양해 부탁드려요.'};
const lastDueReason=request=>{const entry=currentDueChange(request);return Object.hasOwn(DUE_REASON_TEXT,entry?.reason??'')?entry.reason:'';};
// loc: 프로젝트 소통 언어(다국어 판 2, pulse-locale.mjs). 문장은 통째로 서버 사전 키이고 한국어는 지금 글자 그대로다.
// latest: 그 메일의 마지막 알림 사건(판 순간에서 어느 판인지 본다). 접수 확인에는 없다.
// 크몽 주문: 잎 모듈 pulse-room-facts.mjs의 단일 공용 판정(kmongPaidRequest)을 그대로 쓴다(Fable 설계 검토 12-07).
// sentAt: 보내는 때. 미뤄졌다가 나가는 메일이 이미 지난 날을 앞으로의 날처럼 말하지 않게 한다(195 핵심 검수 GC4).
export function pulseMailCompose(row,moment,loc='ko',latest=null,sender=null,sentAt=null){
  if(AD_MOMENTS.has(moment)&&!(sender?.phone&&sender?.address))throw fail('광고성 메일 보낸 곳 전화번호와 주소가 비어 있어요.',409);
  const request=row?.studio?.request||{},a=request.answers||{},product=clean(a.name,40),who=clean(a.contactName,40),photo=a.package==='photo';
  const tx=(text,vars)=>serverText(loc,text,vars);
  const links=[tx('PULSE 앱에서 확인해 주세요: {url}',{url:PULSE_MAIL_OPEN_URL}),tx('이 기기를 기억해 두셨다면 바로 열려요. 다른 기기에서는 「메일로 다시 열기」에 이 메일 주소를 넣으시면 코드를 보내 드려요.')];
  // 접수 확인은 사람 손 없이 손님이 적은 주소로 바로 나가는 메일이라 손님이 적은 글(이름 · 제품 이름)을 넣지 않는다(판 4 Fable 설계 검토 2).
  if(moment==='request_received'){
    const number=/^P-\d{4}-[0-9A-F]{4}$/.test(request.number||'')?request.number:'';
    return {subject:number?tx('〔SYNK PULSE〕 의뢰를 받았어요({number})',{number}):tx('〔SYNK PULSE〕 의뢰를 받았어요'),body:[tx('안녕하세요, SYNK PULSE입니다.'),'',tx('보내 주신 광고 의뢰를 받았어요.'),...(number?[tx('접수 번호: {number}',{number})]:[]),tx(kmongPaidRequest(request)?(photo?'평일 10~19시에 의뢰서를 확인하고, 빠진 게 있으면 그 칸만 다시 여쭤요. 크몽에서 먼저 결제하신 주문이라 첫 장을 확인하신 뒤 바로 나머지 사진을 만들어요.':'평일 10~19시에 의뢰서를 확인하고, 빠진 게 있으면 그 칸만 다시 여쭤요. 크몽에서 먼저 결제하신 주문이라 글 콘티를 확인하신 뒤 바로 장면 이미지를 만들어요.'):/* GD3(v3): 크몽 선결제 기록 전에도 크몽 손님에게 모순되지 않게 두 경우를 함께 말한다. */photo?'평일 10~19시에 의뢰서를 확인하고, 빠진 게 있으면 그 칸만 다시 여쭤요. 아직 결제 전이시라면 첫 장을 보신 뒤에 안내해 드리고, 크몽에서 먼저 결제하신 주문은 확인 뒤 별도 결제 없이 바로 이어서 진행해요.':'평일 10~19시에 의뢰서를 확인하고, 빠진 게 있으면 그 칸만 다시 여쭤요. 아직 결제 전이시라면 글 콘티를 보신 뒤에 안내해 드리고, 크몽에서 먼저 결제하신 주문은 확인 뒤 별도 결제 없이 바로 이어서 진행해요.'),'',...links,'',tx('의뢰하신 적이 없으면 이 메일은 지우셔도 돼요. 궁금한 점은 이 메일에 답장해 주세요.')].join('\n')};
  }
  const title=product?tx('{product} 광고',{product}):tx('요청하신 광고');
  const entry=moment==='draft_ready'||moment==='images_ready'?roundOf(row,latest):null,revised=revisedRound(row,entry);
  const amount=Number.isSafeInteger(request.payment?.amount)?request.payment.amount:null;
  const person=moment==='people_quoted'||moment==='people_posted'?peopleOf(row?.studio).find(entry=>entry?.id===latest?.peopleId&&typeof entry.channel?.name==='string')||null:null;
  // 고친 시안(P2-7): 이 시안을 올리기 전에 손님이 앞 시안에 수정 의견(feedback)을 남겼을 때만 「고친」 시안이다(한꺼번에 올린 두 비율 파일은 고친 것이 아니다).
  // 승인이나 문의만 남은 시안 뒤에 올린 파일, 올린 뒤나 같은 시각에 남긴 의견은 세지 않는다(재검수 GE3, 셋째 검수 GA10). 시각이 없는 옛 의견은 그대로 센다.
  const previews=(row?.versions||[]).filter(version=>version?.kind==='preview'),here=previews.findIndex(version=>version.id===latest?.versionId),earlier=here<0?previews.slice(0,-1):previews.slice(0,here);
  const shownPreview=here<0?previews.at(-1):previews[here],askedBefore=message=>message?.author==='customer'&&message.action==='feedback'&&!(Date.parse(message.at)>=Date.parse(shownPreview?.createdAt));
  const revisedPreview=moment==='preview_ready'&&earlier.some(version=>(row?.messages||[]).some(message=>message?.versionId===version.id&&askedBefore(message)));
  // 자막 없는 판(195 검수 GC6): 상품 이름이 아니라 이 메일의 납품 묶음(알림이 가리킨 최종본과 같은 승인 시안)에 납품 준비의 자막 없는 판 종류(-clean)가 실제로 있을 때만 말한다.
  const sentFinal=moment==='final_ready'?(row?.versions||[]).find(version=>version?.kind==='final'&&version.id===latest?.versionId)||clientDeliveryIdentity({versions:[],...row}).finals[0]||null:null;
  const cleanSent=!!sentFinal&&(row?.versions||[]).some(version=>version?.kind==='final'&&version.approvedPreviewId===sentFinal.approvedPreviewId&&/-clean$/.test(String(version.requirementId||'')));
  // 추가 서비스(P2-8): 메일의 근거가 된 상태(사건에 실린 상태, 없으면 지금 상태). 서비스 이름은 싣지 않는다(앱의 카드가 이름과 안내를 함께 보인다).
  const addon=moment==='addon_updated'?addonsOf(row?.studio).find(entry=>entry?.id===latest?.addonId)||null:null,addonStatus=moment==='addon_updated'?latest?.addonStatus||addon?.status||'':'';
  const addonCopy=moment!=='addon_updated'?null:{
    quoted:[tx('{title}, 추가 서비스 안내를 확인해 주세요',{title}),Number.isSafeInteger(addon?.amount)&&addon.amount>0?tx('요청하신 추가 서비스의 견적({amount})과 진행 안내를 보내 드렸어요.',{amount:won(addon.amount,loc)}):tx('요청하신 추가 서비스의 진행 안내를 보내 드렸어요.'),tx('다음 할 일: 앱의 「내 광고 방」에서 안내를 보시고 진행할지 담당자에게 알려 주세요.')],
    active:[tx('{title}, 추가 서비스를 시작했어요',{title}),[tx('요청하신 추가 서비스를 시작했어요.'),...(addonCheckDate(addon)&&(!sentAt||addonCheckDate(addon)>=addonToday(sentAt))?[tx('판매 숫자는 {date}에 함께 살펴볼게요.',{date:dayText(addonCheckDate(addon),loc)})]:[])].join(' '),tx('다음 할 일: 따로 하실 일은 없어요. 진행 소식은 앱의 「내 광고 방」에서 보실 수 있어요.')],
    done:[tx('{title}, 추가 서비스를 마쳤어요',{title}),tx('요청하신 추가 서비스를 마치고 결과와 안내를 앱에 올려 두었어요.'),tx('다음 할 일: 앱의 「내 광고 방」에서 결과를 확인하시고, 더 필요한 것이 있으면 담당자에게 남겨 주세요.')],
  }[addonStatus]||[tx('{title}, 추가 서비스 안내를 확인해 주세요',{title}),tx('요청하신 추가 서비스의 진행 안내를 앱에 올려 두었어요.'),tx('다음 할 일: 앱의 「내 광고 방」에서 안내를 확인해 주세요.')];
  const copies={
    request_asked:[tx('{title}, 몇 가지만 더 여쭐게요',{title}),tx('의뢰서를 확인했어요. 빠진 몇 칸만 알려 주시면 바로 다음 단계로 넘어가요.'),tx('다음 할 일: 앱의 「이것만 더 알려 주세요」 칸에 글이나 파일로 답해 주세요.')],
    direction_proposed:[tx('{title}, 방향을 골라 주세요',{title}),tx('요청하신 내용은 그대로 두고, 무엇으로 기억에 남길지만 방향을 나눠 보내 드렸어요. 하나를 고르시면 글 콘티를 만들어 드려요.'),tx('다음 할 일: 마음에 드는 방향 하나를 골라 주세요. 둘 다 아니면 「둘 다 아니에요」에 한 줄 남겨 주세요.')],
    draft_ready:[tx(revised?'{title} 고친 글 콘티가 왔어요':'{title} 글 콘티가 왔어요',{title}),tx(revised?'보내 주신 의견을 반영해 글 콘티를 고쳤어요. 컷마다 다시 보시고 의견을 남기시거나, 괜찮으면 다음 단계로 넘겨 주세요.':'장면마다 무엇을 보여 주고 어떤 말을 할지 글로 먼저 정리했어요. 컷마다 의견을 남기시거나, 괜찮으면 다음 단계로 넘겨 주세요.'),tx('다음 할 일: 컷마다 좋아요나 고칠 곳을 남기고 「의견 보내기」나 「이대로 장면 이미지 만들기」를 눌러 주세요.')],
    // 결제 안내(12-03 결제 카드): 받는 계좌는 메일에 싣지 않는다 — 메일은 거두거나 고칠 수 없는 사본이라 정본은 앱의 결제 카드 하나다.
    payment_requested:[tx('{title}, 결제해 주세요',{title}),amount?tx('결제 안내({amount})를 앱의 「내 광고 방」에 적어 두었어요. 금액과 받는 계좌는 방에 적힌 안내가 기준이에요.',{amount:won(amount,loc)}):tx('결제 안내를 앱의 「내 광고 방」에 적어 두었어요. 금액과 받는 계좌는 방에 적힌 안내가 기준이에요.'),tx('다음 할 일: 방의 결제 안내대로 결제해 주세요. 결제하실 때 접수 번호를 함께 적어 주세요.')],
    images_ready:photo?[tx(revised?'{title} 고친 첫 장이 왔어요':'{title} 첫 장이 왔어요',{title}),tx(revised?'보내 주신 의견을 반영해 첫 장을 고쳤어요. 이 결이 맞는지 봐 주세요.':'나머지 장을 같은 결로 만들기 전에 첫 장을 먼저 보내 드렸어요.'),tx('다음 할 일: 첫 장을 보시고 괜찮으면 승인을, 고칠 곳이 있으면 의견을 보내 주세요.')]:[tx(revised?'{title} 고친 장면 이미지가 왔어요':'{title} 장면 이미지가 왔어요',{title}),tx(revised?'보내 주신 의견을 반영해 장면 이미지를 고쳤어요. 컷마다 다시 봐 주세요.':'영상에 들어갈 컷마다 첫 화면을 완성 화질로 보내 드렸어요. 확인하신 컷으로만 영상을 만들어요.'),tx('다음 할 일: 컷마다 보시고 「이대로 제작 시작」이나 「의견 보내기」를 눌러 주세요.')],
    preview_ready:[tx(revisedPreview?(photo?'{title}, 고친 사진을 확인해 주세요':'{title}, 고친 영상을 확인해 주세요'):photo?'{title} 사진을 확인해 주세요':'{title} 영상을 확인해 주세요',{title}),tx(revisedPreview?(photo?'보내 주신 의견을 반영해 사진을 고쳤어요. 바뀐 곳을 확인해 보시고, 더 고칠 곳이 있으면 의견을 남기시거나 마음에 드시면 확정해 주세요.':'보내 주신 의견을 반영해 영상을 고쳤어요. 바뀐 장면을 확인해 보시고, 더 고칠 곳이 있으면 의견을 남기시거나 마음에 드시면 확정해 주세요.'):photo?'사진을 천천히 보시고, 고칠 곳은 없는지 살펴봐 주세요.':'영상을 천천히 보시고, 고칠 장면은 없는지 살펴봐 주세요.'),tx(photo?'다음 할 일: 사진을 보시고 「이 시안 확정하기」를 누르시거나 바꿀 곳에 의견을 남겨 주세요.':'다음 할 일: 「이대로 좋아요」로 확정하시거나 「고칠 곳이 있어요」를 눌러 의견을 남겨 주세요.')],
    // 납품 메일(12-07): 매체별로 어느 파일을 올리면 되는지 한 줄을 더한다.
    // 사진 상품은 사진 말, 영상은 패키지에 없는 비율 파일을 지칭하지 않는 한 줄(GC7 · CC1). 자막 없는 판은 그 판을 약속한 15 · 30 · 60초 구성에만 있다고 말한다(조건문 대신 — P2-7).
    final_ready:[tx('{title} 완성본이 준비됐어요',{title}),[tx('완성본과 사용 안내가 방에 도착했어요.'),photo?tx('상세페이지와 배너에 바로 쓰실 수 있는 원본 사진 파일이에요. 받아 보시고 따로 보관해 주세요.'):cleanSent?tx('각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요. 자막 없는 판도 함께 드렸으니 상세페이지에 넣거나 다시 편집할 때 써 보세요.'):tx('각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요.')].join(' '),tx('다음 할 일: 파일을 받아 보시고 「잘 받았어요」를 눌러 주세요.')],
    // 후속 제안(12-07 Track 1): 수령 확인 3일 뒤 안부 · 14일 뒤 새로 보여 줄 때. 크몽 주문은 크몽 안전결제로, 직접 건은 작업방으로 다시 이어 간다.
    // 3일 메일은 팔지 않는다(12-18 — 기획 README ⑤ 「이때는 팔지 않는다」): 올려 봤는지와 첫 반응만 묻고, 방에 넣어 드린 선물과 무료 실습을 일깨운다.
    // 후속편 · 재주문 · 모델 재사용은 14일 메일에만 둔다. 선물 줄은 무엇이 들었는지 적지 않는다(드리지 않은 것을 말하지 않고, 아직 문을 열지 않은 손님에게 먼저 알려 버리지도 않게).
    followup_3d:[tx('{title}, 광고는 잘 올리셨나요?',{title}),tx('받으신 광고를 올리시면서 막힌 곳은 없으셨나요? 올려 보셨다면 첫 반응이 어땠는지 이 메일에 답장으로 한 줄 알려 주세요.'),(bonus=>[...(bonus||moment==='followup_3d'&&liveGifts(row?.studio,row).length?[tx('방에 넣어 드린 선물도 함께 올려 보세요.')]:[]),tx('인스타나 상세페이지에 쓸 홍보 문구를 직접 써 보고 싶으시면 무료 1분 광고 문구 실습을 열어 보세요: {url}',{url:BONUS_PRACTICE_URL})].join(' '))(moment==='followup_3d'?liveBonus(row?.studio,row):null)],
    followup_14d:[tx('{title}, 첫 3초를 바꿔 새로 보여 줄 때예요',{title}),tx('같은 광고를 두 주쯤 보여 주면 보는 분들이 익숙해져 반응이 줄기 쉬워요. 이미 만들어 둔 모델과 제품 자료를 재사용해 첫 3초 도입부만 바꾸거나 단골 질문에 답하는 후속 편집팩을 부담 없는 구성으로 이어 갈 수 있어요.'),kmongPaidRequest(request)?tx('크몽에서 안전결제로 편하게 재주문하실 수 있어요. 주문 메시지에 접수 번호를 적어 주시면 같은 자료로 바로 시작해요.'):tx('이어 만들고 싶으시면 앱의 「내 광고 방」에서 담당자에게 한 줄 남겨 주세요.')],
    // 담당자 답(운영 조각 2-B): 답 글은 메일에 넣지 않는다(다른 순간처럼 앱으로 부른다 — 번역 · 고친 글이 앱 한곳에 있다).
    staff_reply:[tx('{title}, 담당자가 답을 남겼어요',{title}),tx('보내 주신 말씀에 담당자가 답을 남겼어요. 앱의 「담당자와 나눈 말」에서 보실 수 있어요.'),tx('다음 할 일: 답을 읽어 보시고, 더 궁금한 점이 있으면 앱에서 답해 주세요.')],
    // 받으실 날 고침(운영 조각 6-A): 지금 받으실 날 + 까닭 한 문장. 날을 읽을 수 없으면 날 없이 앱으로 부른다(보낼 때는 pulseMailActed가 먼저 거른다).
    // 인플루언서 광고(조각 ②): 채널 이름은 담당자가 명단에 적은 이름이다(손님이 쓴 글은 넣지 않는다). 금액은 담당자가 보낸 값 안내 그대로. 그 의뢰를 못 찾으면 이름 없이(보낼 때는 pulseMailActed가 먼저 거른다).
    people_quoted:[tx('{title}, 인플루언서 광고 값이 나왔어요',{title}),!person?tx('담당자가 채널과 확인한 값과 일정을 보내 드렸어요.'):Number.isSafeInteger(person.quote?.amount)?tx('「{channel}」 채널과 확인한 값({amount})과 일정을 보내 드렸어요.',{channel:person.channel.name,amount:won(person.quote.amount,loc)}):tx('「{channel}」 채널과 확인한 값과 일정을 보내 드렸어요.',{channel:person.channel.name}),tx('다음 할 일: 앱의 「인플루언서 광고」에서 값을 보시고 진행할지 골라 주세요.')],
    people_posted:[tx('{title}, 채널에 광고가 올라갔어요',{title}),person?tx('「{channel}」 채널에 광고가 올라갔어요.',{channel:person.channel.name}):tx('채널에 광고가 올라갔어요.'),tx('다음 할 일: 앱의 「인플루언서 광고」에서 게시물을 확인해 주세요.')],
    // 결제 확인(P2-8): 받으실 날이 정해졌으면 그 날을 함께 적는다.
    // 다음 할 일은 아래 paidTurn이 보낼 때의 차례로 바꾼다(195 검수 GC5 · 재검수 GE2).
    payment_confirmed:[tx('{title}, 결제를 확인했어요',{title}),[tx('결제가 확인되어 바로 이어서 제작을 진행할게요.'),...(realDueDay(request.payment?.dueDate)?[tx('결과물은 {date}에 받아 보실 수 있어요.',{date:dayText(request.payment.dueDate,loc)})]:[])].join(' '),tx('다음 할 일: 따로 하실 일은 없어요. 진행 소식은 앱의 「내 광고 방」에서 보실 수 있어요.')],
    addon_updated:addonCopy,
    // 때로 생기는 진행 알림(P1-3 · P2-8): 수령 확인 안내와 숫자 볼 날.
    receipt_nudge:[tx('{title}, 받으신 파일을 확인해 주세요',{title}),tx('며칠 전 보내 드린 완성본은 잘 받아 보셨나요? 파일이 모두 문제없이 열리는지 편하실 때 살펴봐 주세요.'),tx('다음 할 일: 앱의 「내 광고 방」에서 파일을 받아 보시고 이상이 없으면 「잘 받았어요」를 눌러 주세요. 빠진 파일이 있거나 잘 열리지 않으면 담당자에게 알려 주세요.')],
    numbers_day:[tx('{title}, 판매 숫자를 함께 볼 날이에요',{title}),tx('오늘은 요청하신 추가 서비스 일정에 맞춰 판매 숫자를 함께 살펴보는 날이에요. 담당자가 숫자를 정리해 앱의 「내 광고 방」에 올려 드릴게요.'),tx('다음 할 일: 캡처해 두신 가게 판매 통계 화면이 있다면 앱의 「내 광고 방」에서 담당자에게 보내 주세요. 없으시면 따로 하실 일은 없어요.')],
    bonus_posted:[tx('{title}, 선물이 더 도착했어요',{title}),tx('납품 파일과 함께 쓰실 것을 방에 더 넣어 드렸어요.'),tx('다음 할 일: 앱의 「내 광고 방」에서 열어 보시고, 필요한 것을 담아 두세요.')],
    due_changed:[tx('{title}, 받으실 날이 바뀌었어요',{title}),[realDueDay(request.payment?.dueDate)?tx('받으실 날을 {date}로 다시 정했어요.',{date:dayText(request.payment.dueDate,loc)}):tx('담당자가 받으실 날을 다시 정했어요. 바뀐 날은 앱에서 보실 수 있어요.'),...(lastDueReason(request)?[tx(DUE_REASON_TEXT[lastDueReason(request)])]:[])].join(' '),tx('다음 할 일: 따로 하실 일은 없어요.')],
  };
  // 결제 확인 메일의 다음 할 일: 보낼 때 손님 차례인 일(되묻기 · 방향 · 모델 · 글 콘티 · 장면 이미지 · 시안 · 최종본)이 있으면 그 일의 메일과 같은 문장을 쓴다. 크몽 선결제는 이런 일이 남은 채로도 확인된다.
  // 차례는 손님 방과 같은 판정(roomStateOf)이라 메일과 방이 다른 말을 하지 않는다. 모델 제안은 따로 나가는 메일이 없어 앱의 안내를 보시라고 한다.
  const turn=moment==='payment_confirmed'?roomStateOf({...row,closeout:buildClientCloseout({versions:[],...row})}):'',paidTurn=turn==='model'?tx('다음 할 일: 앱의 「내 광고 방」에서 안내를 확인해 주세요.'):turn==='review'&&roomReviewPhase(row)!=='open'?'':copies[PAID_TURN[turn]]?.[2]||'';
  const copy=paidTurn?[...copies[moment].slice(0,2),paidTurn]:copies[moment];
  if(!copy)throw fail('메일 순간을 확인해 주세요.',500);
  const due=WAITING.has(moment)?dueOf(request):'';
  // 결제 안내 메일(12-03 서버 검수 GA5): 결제 전이고 기간이 정해진 구성이면 방(pulse-room-facts.mjs dueOf)과 같은 「결제한 날부터 N일」 — 방향 제안에 적힌 날은
  // 결제를 확인할 때 결제한 날부터 다시 세어져 맞지 않는다. 날을 비워 보낸 방향 제안 메일도 같은 한 줄이고(12-26), 자리가 모자라 비운 것이면 아래 queued가 까닭을 덧붙인다.
  const undated=moment==='direction_proposed'&&!!request.directionProposal&&!request.directionProposal.dueDate;
  const payDays=(moment==='payment_requested'||undated)&&request.payment?.status!=='confirmed'?ROOM_PACKAGES[a.package]?.days||0:0;
  // 운영 조각 6-B: 자리가 모자란 때 날짜 없이 보낸 방향 제안(seat 'queue')은 그 까닭을 한 줄 — 보낼 때 굳힌 값만 읽는다(볼 때마다 따지지 않는다).
  // 결제를 이미 확인한 방에는 앞으로 결제 안내를 드린다고 적지 않는다(12-26 검수: 자리를 기다리는 사이 결제를 확인하면 두 말이 어긋났다).
  const queued=moment==='direction_proposed'&&request.directionProposal?.seat==='queue'&&!request.directionProposal?.dueDate&&request.payment?.status!=='confirmed';
  // 꼬리: 담당자 답 메일은 「앱에서 답해 주세요」 — 메일 답장은 앱 대화로 들어가지 않는다(설계 S1 ③).
  const tail=moment==='staff_reply'?tx('이 메일은 담당자 답 알림이에요. 대화가 한곳에 남도록 답은 앱에서 해 주세요.'):PULSE_FOLLOWUP_MOMENTS[moment]?[tx('후속 활용 안내 수신에 동의하신 분께 보내 드리는 안내예요.'),tx('보낸 곳: 싱크(SYNK) · hello@synk.im'),...(sender?.phone?[tx('전화: {phone}',{phone:sender.phone})]:[]),...(sender?.address?[tx('주소: {address}',{address:sender.address})]:[]),/* 수신 거부는 두 언어로 함께(GD2 v3 · 시행령 별표 6). */PULSE_UNSUBSCRIBE_LINE].join('\n'):tx('이 메일은 보내 주신 의뢰의 진행 알림이에요. 궁금한 점은 이 메일에 답장해 주세요.');
  const subject=tx('〔SYNK PULSE〕 {subject}',{subject:copy[0]});
  return {subject:AD_MOMENTS.has(moment)?tx('(광고) {subject}',{subject}):subject,body:[who?tx('{who}님, SYNK PULSE입니다.',{who}):tx('안녕하세요, SYNK PULSE입니다.'),'',copy[1],copy[2],...(payDays?[tx('받으실 날은 결제한 날부터 {days}일이에요.',{days:payDays})]:due?[tx('받으실 날({date})은 확인을 기다리는 날만큼 늦어져요.',{date:dayText(due,loc)})]:[]),...(queued?[tx('지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.')]:[]),'',...links,'',tail].join('\n')};
}

import {replyProblem,textLanguage} from './inquiry-routing.mjs';
import {websiteInquiryRegistration} from './website-inquiry-registration.mjs';

export function inquirySendIssue(store,{key,to,body}){
  if(!String(key).startsWith('inquiry-reply:'))return '';
  const id=key.slice('inquiry-reply:'.length,key.lastIndexOf(':'));
  const row=store.get('websiteInquiries',id);
  if(!row?.payload)return 'inquiry_missing';
  const data=store.decrypt(row.payload);
  if(String(data.email||'').trim().toLowerCase()!==to.trim().toLowerCase())return 'inquiry_changed';
  const registration=websiteInquiryRegistration({...data,classification:row.classification});
  // 담당자가 현재 원문을 확인한 뒤 문의함에서 직접 저장한 초안과 같은 본문에만 적용한다.
  const manual=row.draftEdited&&row.status==='reviewing'&&row.checkedReplyRevision===row.revision&&
    row.replyDraft===body.trim()&&row.replyDraft.length>0;
  // 개인정보 답변은 기존 관리자 직접 확인 경로에서만 온다. 분류 변경으로 직접 회신 자체를 막지 않는다.
  const reviewedLanguage=manual?textLanguage(row.replyDraft):null;
  const view={...data,registration,classification:row.classification,salesPurpose:row.salesPurpose,routing:{reviewedLanguage}};
  return replyProblem(view,body);
}

export function createPulseMailService({store,notificationsFor,clock=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,emergencyStop=()=>process.env.SYNK_PULSE_MAIL_STOP==='1',log=()=>{},localeOf=()=>'ko'}={}){
  if(!store||typeof notificationsFor!=='function')throw new TypeError('메일 알림 설정이 이상해요.');
  let running=null,stopped=false,checkSeq=0;
  const now=()=>{const at=clock(),ms=Date.parse(at);if(!Number.isFinite(ms))throw fail('서버 시계를 읽지 못했어요.',500);return {iso:iso(ms),ms};};
  const config=()=>({enabled:false,enabledAt:null,relayUrl:'',connection:{state:'unknown',checkedAt:null,code:null,version:null},...(store.get(PULSE_MAIL_SETTINGS,'main')||{})});
  const saveConfig=(next,at)=>store.put(PULSE_MAIL_SETTINGS,'main',{...next,updatedAt:at});
  const active=c=>!stopped&&!emergencyStop()&&c.enabled===true&&!!c.enabledAt&&RELAY_URL.test(c.relayUrl||'')&&c.connection?.state==='ok';
  // 뒤에 더한 순간(FIRST_MOMENTS 밖)마다 이 서버가 그 순간을 처음 알게 된 때 — 이 서비스가 뜬 때를 처음 한 번 설정 문서에 적고, 그 뒤로는 적힌 값을 쓴다.
  // 메일을 이 판이 뜬 뒤에 켰으면 켠 때(enabledAt)가 더 늦어 이 값은 걸리지 않는다. 시계를 못 읽은 채 떴으면 처음 채우는 때로.
  const bootAt=(()=>{try{return now().iso;}catch{return null;}})();
  function momentSince(c,at){
    const since=c.momentSince&&typeof c.momentSince==='object'&&!Array.isArray(c.momentSince)?{...c.momentSince}:{};let added=false;
    for(const moment of PULSE_MAIL_MOMENTS)if(!FIRST_MOMENTS.has(moment)&&typeof since[moment]!=='string'){since[moment]=bootAt||at;added=true;}
    if(added)saveConfig({...c,momentSince:since},at);
    return since;
  }
  function keys(at){
    let value=store.secret(PULSE_MAIL_SECRET);
    if(!value?.privateKeyPem||!/^[0-9a-f]{512}$/.test(value.n||'')){
      const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
      value={privateKeyPem:privateKey.export({type:'pkcs8',format:'pem'}),n:Buffer.from(publicKey.export({format:'jwk'}).n,'base64url').toString('hex'),salt:randomBytes(32).toString('hex'),createdAt:at};
      store.setSecret(PULSE_MAIL_SECRET,value);
    }
    return value;
  }
  const recipientHash=(email,salt)=>createHmac('sha256',Buffer.from(salt,'hex')).update(email.toLowerCase()).digest('hex').slice(0,32);
  const signedRequest=(fields,key)=>({v:1,...fields,sig:sign('sha256',Buffer.from(pulseMailSignedMessage(fields),'utf8'),key.privateKeyPem).toString('base64')});
  const admin=user=>{const live=store.get('users',user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);if(live.role!=='admin')throw fail('관리자만 메일 알림을 설정할 수 있어요.',403);return live;};

  // 302는 Apps Script의 답 주소(script.googleusercontent.com)로 가는 것만 따라간다.
  async function relayCall(url,payload){
    const signal=AbortSignal.timeout(TIMEOUT_MS);
    let response=await fetchImpl(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),redirect:'manual',signal});
    if([301,302,303,307,308].includes(response.status)){
      let next;try{next=new URL(response.headers.get('location')||'',url);}catch{next=null;}
      await response.body?.cancel?.().catch(()=>{});
      if(!next||next.protocol!=='https:'||next.hostname!==ECHO_HOST)return {http:response.status,json:null,code:'redirect'};
      response=await fetchImpl(next,{method:'GET',redirect:'manual',signal});
    }
    const text=await response.text();
    if(Buffer.byteLength(text)>65536)return {http:response.status,json:null,code:'too_large'};
    let json=null;try{json=JSON.parse(text);}catch{}
    return {http:response.status,json:json&&typeof json==='object'&&!Array.isArray(json)?json:null};
  }
  // 중계 답을 함의 다음 상태로 옮긴다: sent · failed · unknown · retry(같은 열쇠로 다시) · broken(연결 문제 — 시도 안 태움).
  function judge(result){
    if(!result)return {kind:'retry',code:'network'};
    const {http,json}=result;
    if(json&&json.version!==undefined&&!RELAY_VERSIONS.includes(json.version))return {kind:'broken',code:'version'};
    if(json&&typeof json.status==='string'){
      if(json.status==='sent'||json.status==='duplicate'||json.status==='ok')return {kind:'sent',code:json.status};
      if(json.status==='unknown')return {kind:'unknown',code:'relay_unknown'};
      if(json.status==='busy')return {kind:json.code==='cap'?'cap':'retry',code:json.code==='cap'?'cap':'busy'};
      if(json.status==='rejected')return CONFIG_CODES.has(json.code)?{kind:'broken',code:json.code}:{kind:'failed',code:String(json.code||'rejected').slice(0,40)};
      if(json.status==='failed')return {kind:'retry',code:'relay_failed'};
    }
    if(http===429||http>=500)return {kind:'retry',code:`http_${http}`};
    return {kind:'broken',code:result.code||(http===200?'not_json':`http_${http}`)};
  }
  function setConnection(state,code,at,version=null,gen=null,json=null){const c=config();if(gen!==null&&(c.relayGen||0)!==gen)return false;const protocol=Number.isSafeInteger(json?.protocol)?json.protocol:null,capabilities=Array.isArray(json?.capabilities)?json.capabilities.filter(item=>typeof item==='string'&&/^[a-z0-9-]{1,20}$/.test(item)).slice(0,10):null;saveConfig({...c,connection:{state,checkedAt:at,code,version,...(protocol!==null?{protocol}:{}),...(capabilities?{capabilities}:{})}},at);return true;}

  function fill(at){
    const c=config();if(!active(c))return 0;
    const since=momentSince(c,at);
    const outbox=store.all(PULSE_MAIL_OUTBOX),known=new Set(outbox.flatMap(item=>item.eventIds||[]));
    // 인플루언서 광고 의뢰의 두 순간과 추가 서비스 진행은 의뢰 · 요청마다 따로 묶는다 — 다른 의뢰의 값 안내 · 게시를 한 통으로 합치면 마지막 의뢰만 나간다(GPT 검수 GA2).
    const slotOf=(projectId,moment,id)=>itemKeyOf(moment)&&typeof id==='string'&&id?`${projectId}|${moment}|${id}`:`${projectId}|${moment}`;
    const open=new Map(outbox.filter(item=>item.state==='pending'&&!item.attempts&&item.lastEventAt>c.enabledAt).map(item=>[slotOf(item.projectId,item.moment,item[itemKeyOf(item.moment)]),item]));
    let added=0;
    for(const row of store.all('clientProjects')){
      if(pulseMailEligibility(row)||!pulseMailRecipient(row).email)continue;
      const items=notificationsFor(row).filter(item=>item.createdAt>c.enabledAt&&item.createdAt<=at&&!known.has(item.id)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
      for(const item of items){
        const moment=pulseMailMoment(row,item);if(!moment)continue;
        if(since[moment]&&item.createdAt<=since[moment])continue;   // 이 서버가 그 순간을 알기 전 사건(새 판이 오르기 전)
        known.add(item.id);
        const key=itemKeyOf(moment),slot=slotOf(row.id,moment,item[key]),eventAt=Date.parse(item.createdAt),held=open.get(slot),current=held&&eventAt<=Date.parse(held.firstEventAt)+MERGE_CAP_MS?held:null;
        if(current){
          const dueAt=iso(Math.min(eventAt+MERGE_MS,Date.parse(current.firstEventAt)+MERGE_CAP_MS));
          const next={...current,eventIds:[...current.eventIds,item.id],lastEventAt:item.createdAt,dueAt,nextAttemptAt:dueAt,updatedAt:at};
          store.put(PULSE_MAIL_OUTBOX,next.id,next);open.set(slot,next);
        }else{
          const dueAt=iso(eventAt+MERGE_MS),id=`${row.id}:${moment}:${createHash('sha256').update(item.id).digest('hex').slice(0,12)}`;
          const next={id,projectId:row.id,moment,...(key&&typeof item[key]==='string'&&item[key]?{[key]:item[key]}:{}),eventIds:[item.id],firstEventAt:item.createdAt,lastEventAt:item.createdAt,dueAt,nextAttemptAt:dueAt,state:'pending',reason:null,attempts:0,sendingAt:null,sentAt:null,recipientHash:null,createdAt:at,updatedAt:at};
          store.put(PULSE_MAIL_OUTBOX,id,next);open.set(slot,next);added++;
        }
      }
    }
    added+=fillFollowups(at,c,since);
    added+=fillNotices(at,c,since);
    return added;
  }
  // 후속 제안 두 순간(12-07): 사건이 아니라 때로 생긴다. 프로젝트마다 순간 하나에 한 줄(같은 id)만 — 이미 함에 있으면 넣지 않는다.
  // 이 판을 올리기 전의 수령 확인은 since[moment](이 서버가 그 순간을 처음 안 때) 뒤의 것만 본다(오래된 납품에 몰려 나가지 않게). 켜기 전(enabledAt)의 수령 확인도 보지 않는다.
  const followupSent=(projectId,moment)=>!!store.get(PULSE_FOLLOWUP_SENT,`${projectId}|${moment}`);
  function fillFollowups(at,c,since){
    /* 후속 안내는 광고 메일이라 판 2 중계에서만 넣는다(GC2) — 판 1 동안 넣으면 보류된 채 만료되어 창 안에서 다시 넣을 수 없다. */ if(!relayCan(c,'ad-kr'))return 0; let added=0;
    for(const row of store.all('clientProjects')){
      if(pulseMailEligibility(row)||!pulseMailRecipient(row).email)continue;
      for(const moment of Object.keys(PULSE_FOLLOWUP_MOMENTS)){
        if(pulseFollowupReason(row,moment,at,{sent:followupSent,sender:pulseMailSender(store)}))continue;
        const receipt=pulseFollowupReceiptAt(row);
        if(receipt<=c.enabledAt||since[moment]&&receipt<=since[moment])continue;
        const deliveryKey=clientDeliveryIdentity(row).deliveryKey,eventId=`followup:${row.id}:${moment}:${deliveryKey}`,id=`${row.id}:${moment}:${createHash('sha256').update(eventId).digest('hex').slice(0,12)}`;
        if(store.get(PULSE_MAIL_OUTBOX,id))continue;
        // 줄 id에 지금 납품 묶음을 넣는다(GC4): 보내기 전에 새 최종본이 붙어 앞 줄이 no_receipt로 닫혀도, 새 묶음의 수령 확인 뒤 창 안에서 다시 넣는다.
        // 영구 기록(PULSE_FOLLOWUP_SENT)은 실제로 보낸 때만 적는다(markFollowupSent) — 그 기록이 있으면 이 프로젝트 · 순간은 다시 보내지 않는다.
        const next={id,projectId:row.id,moment,eventIds:[eventId],receiptAt:receipt,firstEventAt:at,lastEventAt:at,dueAt:at,nextAttemptAt:at,state:'pending',reason:null,attempts:0,sendingAt:null,sentAt:null,recipientHash:null,createdAt:at,updatedAt:at};
        store.put(PULSE_MAIL_OUTBOX,id,next);added++;
      }
    }
    return added;
  }

  // 때로 생기는 진행 알림(P1-3 · P2-8): 프로젝트 · 납품 묶음(또는 요청 · 날)마다 한 줄. 보낸 기록이 있으면 다시 넣지 않는다.
  // 수령 확인 안내는 켜기 전(enabledAt)과 이 서버가 그 순간을 알기 전(since)의 납품에는 넣지 않는다. 한밤에 날이 바뀌어도 메일은 한국 시각 아침 10시 뒤에 나간다.
  const noticeSent=key=>!!key&&!!store.get(PULSE_NOTICE_SENT,key);
  function fillNotices(at,c,since){
    let added=0;const dueAt=iso(Math.max(Date.parse(at),Date.parse(addonToday(at)+'T10:00:00+09:00')));
    const put=(row,moment,scope,extra)=>{
      const noticeKey=`${row.id}|${moment}|${scope}`;if(noticeSent(noticeKey))return;
      const eventId=`${moment}:${row.id}:${scope}`,id=`${row.id}:${moment}:${createHash('sha256').update(eventId).digest('hex').slice(0,12)}`;
      // 보내지 않고 닫힌 줄(skipped)은 다시 그 날이 되면 새로 넣는다(GC4): 넣은 뒤 담당자가 기다리는 기간을 늘려 early로 닫혔어도 바뀐 날의 안내가 빠지지 않게.
      // 보낸 줄은 보낸 기록(noticeSent)이 막고, 아직 보내는 중이거나 실패한 줄은 그대로 둔다. 이틀이 지나 만료로 닫힌 줄은 같은 날짜로는 다시 넣지 않는다(195 핵심 검수 GC2): 같은 안내가 이틀마다 되살아난다.
      // 날짜가 바뀌었으면 넣는다(다시 검수 GA1): 수령 확인 안내의 줄 id는 납품 묶음이라, 만료 뒤 담당자가 기다리는 기간을 바꾸면 같은 id에 새 받을 날(dueDate)이 온다. 숫자 볼 날은 날짜가 id에 들어 있다.
      const held=store.get(PULSE_MAIL_OUTBOX,id);if(held&&(held.state!=='skipped'||held.reason==='expired'&&held.dueDate===extra.dueDate))return;
      store.put(PULSE_MAIL_OUTBOX,id,{id,projectId:row.id,moment,...extra,noticeKey,eventIds:[eventId],firstEventAt:at,lastEventAt:at,dueAt,nextAttemptAt:dueAt,state:'pending',reason:null,attempts:0,sendingAt:null,sentAt:null,recipientHash:null,createdAt:held?.createdAt||at,updatedAt:at});added++;
    };
    for(const row of store.all('clientProjects')){
      if(pulseMailEligibility(row)||!pulseMailRecipient(row).email)continue;
      if(!pulseReceiptNudgeReason(row,at)){const {deliveryKey,deliveredAt}=clientDeliveryIdentity(row);if(deliveredAt>c.enabledAt&&!(since.receipt_nudge&&deliveredAt<=since.receipt_nudge))put(row,'receipt_nudge',deliveryKey,{deliveryKey,dueDate:buildClientCloseout(row,{now:at}).dueDate});}
      // 숫자 볼 날은 프로젝트 · 날마다 한 줄(GC2): 판매 추적과 월간 점검이 같은 날이면 한 통으로 보낸다(메일은 서비스 이름 없이 같은 글이다).
      const due=pulseNumbersDayDue(row,at);
      for(const checkDate of new Set(due.map(addonCheckDate))){const ids=due.filter(addon=>addonCheckDate(addon)===checkDate).map(addon=>addon.id);put(row,'numbers_day',checkDate,{addonId:ids[0],addonIds:ids,checkDate});}
    }
    return added;
  }
  const markFollowupSent=(item,at)=>{if(PULSE_FOLLOWUP_MOMENTS[item.moment]&&!followupSent(item.projectId,item.moment))store.put(PULSE_FOLLOWUP_SENT,`${item.projectId}|${item.moment}`,{id:`${item.projectId}|${item.moment}`,projectId:item.projectId,moment:item.moment,receiptAt:item.receiptAt||null,sentAt:at,outboxId:item.id});if(NOTICE_MOMENTS.has(item.moment)&&item.noticeKey&&!noticeSent(item.noticeKey))store.put(PULSE_NOTICE_SENT,item.noticeKey,{id:item.noticeKey,projectId:item.projectId,moment:item.moment,sentAt:at,outboxId:item.id});}; async function deliver(item,c,key,at){
    const put=(patch,stamp=now().iso)=>{const next={...item,...patch,updatedAt:stamp};store.put(PULSE_MAIL_OUTBOX,item.id,next);log({projectId:item.projectId,moment:item.moment,state:next.state,reason:next.reason||null});return next;};
    const row=store.get('clientProjects',item.projectId),why=pulseMailEligibility(row);
    if(why)return put({state:'skipped',reason:why});
    const {email,reason}=pulseMailRecipient(row);if(!email)return put({state:'skipped',reason});
    // 접수 확인은 넣을 때의 주소로만 보낸다 — 그사이 의뢰서 주소를 바꿔 주소마다 하루 한 통 한도를 우회하지 못하게(GPT 검수 GA3).
    if(item.moment==='request_received'&&recipientHash(email,key.salt)!==item.recipientHash)return put({state:'skipped',reason:'changed'});
    if(item.lastEventAt<=c.enabledAt)return put({state:'skipped',reason:'before_on'});
    /* 후속 안내는 48시간 만료 대신 pulseFollowupReason의 발송 창(3~10일 · 14~35일)을 따른다(GD4). */ if(!PULSE_FOLLOWUP_MOMENTS[item.moment]&&Date.parse(at)-Date.parse(item.lastEventAt)>EXPIRE_MS)return put({state:'skipped',reason:'expired'});
    // 후속 제안은 보내기 직전에 한 번 더 본다(그사이 보관 · 환불 · 동의 거둠 · 메일 끔).
    // 지금 묶음의 수령 확인이 함에 넣을 때와 다르면(새 최종 파일) 보내지 않는다. 받는 주소는 의뢰서에서 동의한 주소만.
    // 때로 생기는 진행 알림도 보내기 직전에 한 번 더 본다(그사이 받았다고 함 · 새 납품 묶음 · 요청을 끝냄 · 날을 바꿈 · 이미 보냄).
    if(NOTICE_MOMENTS.has(item.moment)){const why=noticeSent(item.noticeKey)?'already_sent':pulseNoticeReason(row,item,at);if(why)return put({state:'skipped',reason:why});}
    // 다시 보내는 때도 한국 시각 아침 10시 뒤다(재검수 GE4): 밤에 하루 한도에 걸려 한 시간 미룬 줄이 자정을 넘기면 새벽에 나갈 수 있다.
    if(NOTICE_MOMENTS.has(item.moment)){const morning=Date.parse(addonToday(at)+'T10:00:00+09:00');if(Date.parse(at)<morning)return put({state:'pending',nextAttemptAt:iso(morning)});}
    if(PULSE_FOLLOWUP_MOMENTS[item.moment]){const why=pulseFollowupReason(row,item.moment,at,{sent:followupSent,sender:pulseMailSender(store)});if(why)return put({state:'skipped',reason:why});if(item.receiptAt&&pulseFollowupReceiptAt(row)!==item.receiptAt)return put({state:'skipped',reason:'no_receipt'});if(!pulseFollowupRecipient(row).email)return put({state:'skipped',reason:'not_consented_address'});}
    let latest=null;
    if(!DIRECT_MOMENTS.has(item.moment)){
      const known=notificationsFor(row);
      if(item.moment==='staff_reply'){
        // 담당자 답은 묶인 사건 모두를 본다(staffReplyPick). 투영에서 빠진 사건(지운 · 숨긴 답)은 없는 것으로 친다.
        const pick=staffReplyPick(row,item.eventIds.map(id=>known.find(entry=>entry.id===id)).filter(Boolean));
        if(!pick.latest)return put({state:'skipped',reason:pick.reason});
        latest=pick.latest;
      }else{
        latest=known.find(entry=>entry.id===item.eventIds.at(-1));
        if(!latest)return put({state:'skipped',reason:'stale'});
        if(latest.readAt)return put({state:'skipped',reason:'read'});
        if(pulseMailActed(row,item.moment,latest))return put({state:'skipped',reason:'acted'});
      }
    }
    // 조립이 던지면(이 서버가 모르는 순간 — 새 순간이 함에 남은 채 서버를 한 판 되돌렸을 때 등) 그 줄만 failed로 닫는다.
    // 닫지 않으면 같은 줄이 회차마다 맨 먼저 집혀 던지고, 그 줄이 만료될 때까지(48시간) 뒤의 모든 손님 메일이 선다.
    let mail;try{mail=pulseMailCompose(row,item.moment,localeOf(row),latest,pulseMailSender(store),at);}catch{return put({state:'failed',reason:'compose'});}
    const {subject,body}=mail,ts=now().ms;
    /* 광고 메일 · 영어 제목은 판 2 중계만 받는다(GC2): 1이 배포돼 있으면 버리지 않고 미뤄 두었다가 다시 배포한 뒤 보낸다. */ if(relayNeeds(item.moment,subject).some(need=>!relayCan(c,need)))return put({state:'pending',reason:'relay_upgrade_needed',nextAttemptAt:iso(Date.parse(at)+CAP_RETRY_MS)}); item=put({state:'sending',sendingAt:at,attempts:item.attempts+1,recipientHash:recipientHash(email,key.salt),reason:null});
    let result=null;
    try{result=await relayCall(c.relayUrl,signedRequest({op:'send',key:pulseMailRelayKey(item.id),ts,to:email,subject,body},key));}catch{result=null;}
    const verdict=judge(result),done=now();
    if(verdict.kind==='sent'){markFollowupSent(item,done.iso);return put({state:'sent',sentAt:done.iso,sendingAt:null,reason:null},done.iso);}
    if(verdict.kind==='unknown')return put({state:'unknown',reason:verdict.code,sendingAt:null},done.iso);
    /* 중계가 구판으로 내려가 새 제목 머리를 거부하면(GD3) 영구 실패로 닫지 않는다 — 중계 기능을 판 1로 낮춰 한국어 진행 메일은 계속 보내고, 이 줄은 중계가 다시 올라올 때까지 보류한다. */ if(verdict.kind==='failed'&&verdict.code==='subject'&&relayNeeds(item.moment,subject).length>0){/* GA5(v4-r2): 거부된 기능만 내린다 — ad-en만 거부한 중계에서 한국어 광고(ad-kr) · 영어(en) 메일은 계속 보낸다. */const prevCaps=Array.isArray(c.connection?.capabilities)?c.connection.capabilities:[...(PROTOCOL_CAPABILITIES[Math.max(Number(c.connection?.protocol)||0,Number(c.connection?.version)||0)]||[])],dropped=new Set(relayNeeds(item.moment,subject)),nextCaps=prevCaps.filter(cap=>!dropped.has(cap));setConnection('ok',null,done.iso,c.connection?.version??1,c.relayGen||0,{protocol:nextCaps.length?2:1,capabilities:nextCaps});return put({state:'pending',reason:'relay_upgrade_needed',sendingAt:null,attempts:Math.max(0,item.attempts-1),nextAttemptAt:iso(done.ms+CAP_RETRY_MS)},done.iso);}
    if(verdict.kind==='failed')return put({state:'failed',reason:verdict.code,sendingAt:null},done.iso);
    if(verdict.kind==='broken'){setConnection('broken',verdict.code,done.iso,null,c.relayGen||0);return put({state:'pending',reason:verdict.code,sendingAt:null,attempts:item.attempts-1,nextAttemptAt:done.iso},done.iso);}
    if(verdict.kind==='cap')return put({state:'pending',reason:'cap',sendingAt:null,attempts:item.attempts-1,nextAttemptAt:iso(done.ms+CAP_RETRY_MS)},done.iso);
    if(item.attempts>=MAX_ATTEMPTS)return put({state:'failed',reason:verdict.code,sendingAt:null},done.iso);
    return put({state:'pending',reason:verdict.code,sendingAt:null,nextAttemptAt:iso(done.ms+RETRY_MS[Math.min(item.attempts-1,RETRY_MS.length-1)])},done.iso);
  }

  async function send(at){
    let c=config();if(!active(c))return 0;
    const key=keys(at.iso);
    for(const item of store.all(PULSE_MAIL_OUTBOX))if(item.state==='sending'&&Date.parse(item.sendingAt)+LEASE_MS<=at.ms)store.put(PULSE_MAIL_OUTBOX,item.id,{...item,state:'pending',sendingAt:null,updatedAt:at.iso});
    for(const item of store.all(PULSE_MAIL_OUTBOX).filter(entry=>entry.state==='unknown'&&!entry.statusCheckedAt&&Date.parse(entry.updatedAt)+UNKNOWN_CHECK_MS<=at.ms).slice(0,BATCH)){
      let result=null;try{result=await relayCall(c.relayUrl,signedRequest({op:'status',key:pulseMailRelayKey(item.id),ts:now().ms},key));}catch{result=null;}
      const done=now().iso,sent=result?.json?.status==='checked'&&result.json.state==='sent';if(sent)markFollowupSent(item,done);
      store.put(PULSE_MAIL_OUTBOX,item.id,{...item,...(sent?{state:'sent',sentAt:done,reason:'confirmed_later'}:{}),statusCheckedAt:done,updatedAt:done});
    }
    const due=store.all(PULSE_MAIL_OUTBOX).filter(item=>item.state==='pending'&&item.dueAt<=at.iso&&item.nextAttemptAt<=at.iso).sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.id.localeCompare(b.id)).slice(0,BATCH);
    let count=0;
    for(const item of due){
      c=config();if(!active(c))break;
      const fresh=store.get(PULSE_MAIL_OUTBOX,item.id);if(fresh?.state!=='pending')continue;
      // 한 줄이 뜻밖에 던져도 그 줄만 failed로 닫고 다음 줄로 간다(한 줄이 함 전체를 세우지 않게). 닫는 쓰기마저 던지면 이 회차만 넘긴다.
      try{await deliver(fresh,c,key,now().iso);}catch{
        try{const held=store.get(PULSE_MAIL_OUTBOX,fresh.id);if(held&&!FINAL.has(held.state)){store.put(PULSE_MAIL_OUTBOX,held.id,{...held,state:'failed',reason:'error',sendingAt:null,updatedAt:now().iso});log({projectId:held.projectId,moment:held.moment,state:'failed',reason:'error'});}}catch{}
      }
      count++;
    }
    return count;
  }
  function prune(at){
    const cutoff=iso(at.ms-KEEP_MS);let removed=0;
    for(const item of store.all(PULSE_MAIL_OUTBOX))if(FINAL.has(item.state)&&item.updatedAt<cutoff){store.remove(PULSE_MAIL_OUTBOX,item.id);removed++;}
    return removed;
  }
  function tick(){
    if(stopped)return Promise.resolve({skipped:'stopped'});
    if(running)return running.then(()=>({skipped:'running'}));
    running=(async()=>{try{
      const c=config(),checked=Date.parse(c.connection?.checkedAt||'');
      if(!emergencyStop()&&c.enabled===true&&c.connection?.state==='broken'&&RELAY_URL.test(c.relayUrl||'')&&(!Number.isFinite(checked)||checked+REPING_MS<=now().ms))await checkConnection();
      /* 판 1 중계에 붙어 있으면 한 시간마다 중계 판을 다시 본다 — 2로 다시 배포하면 미뤄 둔 메일과 후속 안내가 저절로 풀린다. */ else if(!emergencyStop()&&c.enabled===true&&c.connection?.state==='ok'&&!(relayCan(c,'ad-kr')&&relayCan(c,'en')&&relayCan(c,'ad-en'))&&(!Number.isFinite(checked)||checked+CAP_RETRY_MS<=now().ms))await checkConnection({probeOnly:true}); const at=now(),added=fill(at.iso),sent=await send(at);return {added,sent,removed:prune(at)};
    }finally{running=null;}})();
    return running;
  }

  function settings(user){
    admin(user);const at=now().iso,c=config(),key=keys(at),rows=store.all(PULSE_MAIL_OUTBOX);
    const candidates=store.all('clientProjects').filter(row=>!pulseMailEligibility(row)).map(row=>pulseMailRecipient(row).email).filter(Boolean);
    const domains=Object.entries(candidates.reduce((map,email)=>{const domain=email.split('@').pop().toLowerCase();map[domain]=(map[domain]||0)+1;return map;},{})).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([domain,count])=>({domain,count}));
    const counts=Object.fromEntries(['pending','sending','sent','skipped','failed','unknown'].map(state=>[state,rows.filter(row=>row.state===state).length]));
    /* GA19(v4-r2): 광고(후속 안내) 메일의 법정 표시(보낸 곳 전화 · 주소)가 갖춰졌는지 회사 설정 화면이 알 수 있게. */ const sender=pulseMailSender(store);
    return {sender:{phone:sender.phone,address:sender.address,ready:!!(sender.phone&&sender.address)},enabled:active(c),requested:c.enabled===true,enabledAt:c.enabledAt||null,relayUrl:c.relayUrl||'',connection:c.connection,emergencyStop:emergencyStop(),relayVersion:PULSE_MAIL_RELAY_VERSION,publicKeyN:key.n,publicKeyFingerprint:createHash('sha256').update(key.n).digest('hex').slice(0,16),candidates:{projects:candidates.length,domains},outbox:counts};
  }
  async function checkConnection({probeOnly=false}={}){
    const at=now(),c=config(),url=c.relayUrl,gen=c.relayGen||0,seq=++checkSeq;
    let result=null;try{result=await relayCall(url,signedRequest({op:'ping',ts:at.ms},keys(at.iso)));}catch{result=null;}
    const verdict=judge(result),done=now().iso;
    // 그사이 다른 확인이 시작됐으면(같은 세대라도) 마지막으로 시작한 확인만 적는다.
    // 판 재확인(probeOnly)에서 일시 오류(retry)면 잘 되던 연결을 끊긴 것으로 떨어뜨리지 않고 확인 시각만 고친다(CD1).
    if(probeOnly&&verdict.kind==='retry'){const k=c.connection||{};if(seq===checkSeq)setConnection(k.state||'ok',k.code??null,done,k.version??null,gen,{protocol:k.protocol,capabilities:k.capabilities});return result;}
    if(seq===checkSeq)setConnection(verdict.kind==='sent'?'ok':'broken',verdict.kind==='sent'?null:verdict.code,done,result?.json?.version??null,gen,verdict.kind==='sent'?result?.json:null);
    return result;
  }
  async function ping(user){
    admin(user);if(!RELAY_URL.test(config().relayUrl||''))throw fail('중계 주소를 먼저 넣어 주세요.',409);
    const result=await checkConnection();
    return {...settings(user),remaining:Number.isFinite(result?.json?.remaining)?result.json.remaining:null};
  }
  function configure(user,input={}){
    const live=admin(user);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(name=>!['enabled','relayUrl'].includes(name)))throw fail('입력 내용을 다시 봐 주세요.');
    const at=now().iso,current=config(),next={...current,updatedBy:live.id};
    if(input.relayUrl!==undefined){
      const url=typeof input.relayUrl==='string'?input.relayUrl.trim():'';
      if(url&&!RELAY_URL.test(url))throw fail('Apps Script 웹 앱 주소(https://script.google.com/…/exec)를 그대로 붙여 넣어 주세요.');
      if(url!==current.relayUrl){next.relayUrl=url;next.relayGen=(current.relayGen||0)+1;next.connection={state:'unknown',checkedAt:null,code:null,version:null};next.enabled=false;}
    }
    if(input.enabled!==undefined){
      if(typeof input.enabled!=='boolean')throw fail('켜기 · 끄기를 다시 골라 주세요.');
      if(input.enabled&&next.connection?.state!=='ok')throw fail('먼저 연결 확인을 통과시켜 주세요.',409);
      // 켜는 순간 뒤의 알림만 보낸다(그 전에 쌓인 알림을 한꺼번에 보내지 않음).
      if(input.enabled&&!current.enabled)next.enabledAt=at;next.enabled=input.enabled;
    }
    saveConfig(next,at);
    return settings(user);
  }
  // 손님 보기: 메일이 실제로 나갈 상태일 때만 mailOn · 그 주소.
  function customerState(row){
    const c=config(),{email,reason}=pulseMailRecipient(row);
    // moments: 메일이 나가는 순간(화면이 「…오면 메일로도 알려 드려요」를 이 목록에 있는 순간에만 쓴다).
    return active(c)&&!pulseMailEligibility(row)&&email?{mailOn:true,mailTo:mask(email),moments:[...PULSE_MAIL_MOMENTS],/* change(12-25): 손님이 스스로 주소를 고칠 수 있는 서버다(request_mail). */...(row.studio.request.submittedAt?{change:true}:{})}
      // ask: 번호만 적은 손님이다. 화면은 이것이 있을 때만 메일을 여쭙고, 서버는 request_mail을 받는다.
      :{mailOn:false,mailTo:null,...(active(c)&&!pulseMailEligibility(row)&&reason==='no_email'&&row.studio.request.submittedAt?{ask:true}:{})};
  }
  // 직원 화면: 연결 상태와 순간마다 마지막 줄.
  function staffState(row){
    const c=config(),connection=emergencyStop()?'stopped':!c.relayUrl||c.connection?.state==='unknown'?'not_connected':c.connection?.state==='broken'?'broken':c.enabled?'on':'off';
    const latest={};
    for(const item of store.all(PULSE_MAIL_OUTBOX).filter(item=>item.projectId===row?.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)))latest[item.moment]={state:item.state,reason:item.reason||null,at:item.sentAt||item.updatedAt};
    const {email,reason}=pulseMailRecipient(row||{}),request=row?.studio?.request||{},contact=request.contact||{};
    const customerChanged=!!contact.email&&contact.basedOn!==undefined&&contact.basedOn!==String(request.answers?.email||'').trim();
    return {connection,recipient:email?'set':reason,email:email||null,override:!!contact.email&&!customerChanged,mailOff:contact.mailOff===true,customerChanged,moments:latest};
  }
  // 접수 확인(판 4): 접수 뒤 30초에 한 통. 사람 손 없이 손님이 적은 주소로 나가므로 주소마다 하루 한 통 · 전체 하루 쉰 통까지만 넣는다(넘으면 접수증이 같은 안내를 한다).
  function receipt(projectId){
    const c=config();if(!active(c))return null;
    const row=store.get('clientProjects',projectId);if(!row||pulseMailEligibility(row))return null;
    const {email}=pulseMailRecipient(row);if(!email)return null;
    const at=now(),key=keys(at.iso),hash=recipientHash(email,key.salt),since=iso(at.ms-RECEIPT_PER_ADDRESS_MS);
    const recent=store.all(PULSE_MAIL_OUTBOX).filter(item=>item.moment==='request_received'&&item.createdAt>since);
    if(recent.length>=RECEIPT_DAILY||recent.some(item=>item.recipientHash===hash))return null;
    // 손님이 곧바로 주소를 고친 의뢰(request_mail): 아직 한 번도 보내지 않은 앞 줄은 고친 주소로 다시 세우고, 이미 틀린 주소로 나갔으면 고친 주소로 한 통만 더 보낸다(한 의뢰에 두 통까지).
    const mine=store.all(PULSE_MAIL_OUTBOX).filter(item=>item.moment==='request_received'&&item.projectId===row.id),unsent=mine.find(item=>!item.attempts&&(item.state==='pending'||item.state==='skipped'&&item.reason==='changed'));
    if(!unsent&&mine.length>=RECEIPT_PER_REQUEST)return null;
    const eventId=`request:${row.id}`,id=unsent?.id||`${row.id}:request_received:${createHash('sha256').update(mine.length?eventId+':fixed':eventId).digest('hex').slice(0,12)}`;
    const dueAt=iso(at.ms+RECEIPT_DELAY_MS),next={id,projectId:row.id,moment:'request_received',eventIds:[eventId],firstEventAt:at.iso,lastEventAt:at.iso,dueAt,nextAttemptAt:dueAt,state:'pending',reason:null,attempts:0,sendingAt:null,sentAt:null,recipientHash:hash,createdAt:at.iso,updatedAt:at.iso};
    store.put(PULSE_MAIL_OUTBOX,id,next);log({projectId:row.id,moment:'request_received',state:'pending',reason:null});return next;
  }
  // 함을 거치지 않는 한 통(다시 열기 코드 — pulse-mail-open.mjs). 코드 원문은 함 · 기록에 두지 않는다. 연결 문제면 순간 메일과 같은 끊김 복구 길을 탄다.
  async function sendDirect(mail){
    const {key:id,to,subject,body,quotePdf}=mail;
    const c=config();if(!active(c))return {kind:'off',code:'off'};
    if(!validPulseMailAddress(to))return {kind:'failed',code:'to'};
    const issue=inquirySendIssue(store,mail);
    if(issue)return {kind:'failed',code:issue};
    const at=now(),secret=keys(at.iso);let result=null;
    const quote=Object.hasOwn(mail,'quotePdf')||String(id).startsWith('inquiry-quote:');
    if(quote&&(!Buffer.isBuffer(quotePdf)||!quotePdf.length||quotePdf.length>512*1024))return {kind:'failed',code:'pdf'};
    const op=quote?{op:'quote',quotePdf:quotePdf.toString('base64')}:{op:'send'};
    try{result=await relayCall(c.relayUrl,signedRequest({...op,key:pulseMailRelayKey(id),ts:at.ms,to,subject,body},secret));}catch{result=null;}
    // 견적 전용 작업을 모르는 중계로 일반 메일을 재시도하거나 다른 메일의 연결 상태를 바꾸지 않는다.
    if(quote){
      const json=result?.json;
      if(json?.ok===true&&json.status==='sent'&&json.capabilities?.includes('quote-pdf'))return {kind:'sent',code:'sent'};
      if(json?.ok===false&&json.status==='busy'&&['cap','lock'].includes(json.code))return {kind:'deferred',code:json.code};
      if(json?.ok===false&&json.status==='rejected')return {kind:'failed',code:'quote_rejected'};
      return {kind:'unknown',code:'quote_unconfirmed'};
    }
    const verdict=judge(result);
    if(verdict.kind==='broken')setConnection('broken',verdict.code,now().iso,null,c.relayGen||0);
    return verdict;
  }
  // 답을 잃은 바로 보내기가 나갔는지 같은 열쇠로 중계에 묻는다. 보내지 않고 읽기만 한다: sent(나갔다) / none(나간 적 없다) / sending(보내다 끊겨 모른다) / ''(묻지 못했다)
  async function sentState(id){
    const c=config();if(!active(c))return '';
    const at=now();let result=null;
    try{result=await relayCall(c.relayUrl,signedRequest({op:'status',key:pulseMailRelayKey(id),ts:at.ms},keys(at.iso)));}catch{}
    return result?.json?.status==='checked'&&['sent','none','sending'].includes(result.json.state)?result.json.state:'';
  }
  // 소금 넣은 주소 해시(다시 열기 코드가 주소 원문 없이 같은 주소를 알아보게).
  function addressKey(email){const at=now();return recipientHash(String(email||''),keys(at.iso).salt);}
  // 비밀 소금 HMAC(다시 열기 코드 해시 — 코드 원문은 남기지 않는다).
  function secretHash(text){const at=now();return createHmac('sha256',Buffer.from(keys(at.iso).salt,'hex')).update(String(text)).digest('hex');}
  function stop(){stopped=true;return running||Promise.resolve();}
  return {tick,settings,configure,ping,customerState,staffState,stop,receipt,sendDirect,sentState,addressKey,secretHash,active:()=>active(config()),fill:at=>fill(at||now().iso)};
}
