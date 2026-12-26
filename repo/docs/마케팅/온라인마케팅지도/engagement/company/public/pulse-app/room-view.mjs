import {ALL_CASTING_MODELS,isOriginalCharacter,modelLooks} from './casting-catalog.mjs';
import {KINDS,MODEL_LINES,briefRows,slotsFor,needOf,emptyAnswers,ratioOf,pkgOf,PACKAGES,price,channelText} from './request-data.mjs';
import {t,k,locale,intlLocale} from './i18n.mjs';
import {castingOf,MODEL_OPTIONAL_CHOICES} from './casting-choice.mjs';
import {personaModel,personaJournal,personaFace} from './persona-view.mjs';
import {previewApprovalState,previewSuperseded,underlyingStatus} from './production-context.mjs';
import {downloadName,safeUrl} from './api.mjs';

// 실제 프로젝트를 슬레이트 판 화면(film-views.mjs)의 자료로 옮긴다. 판단은 여기 한 곳에서 한다.
// 흐름: 의뢰서 → 확인(되묻기) → 1차안(모델 → 글 콘티 판 → 장면 이미지 판) → 제작 → 영상 확인 → 납품. 공개 약속 「영상 전에 세 번 확인」과 같은 순서다.
export const usesRoom=p=>!!(p?.requestFlow||p?.studio?.request);
const requestOf=p=>p?.studio?.request||null;
const previews=p=>(p?.versions||[]).filter(v=>v.kind==='preview');
const finals=p=>(p?.versions||[]).filter(v=>v.kind==='final');
/* 지금 납품 묶음의 최종본(GA4 · GB2): 서버 마감 판정(client-closeout.mjs clientDeliveryIdentity)과 같이 가장 최근 시안에 묶인 최종본만 — 묶음 표시가 없는 옛 기록은 그 시안 뒤에 올린 최종본. */ const currentFinals=p=>{const vs=Array.isArray(p?.versions)?p.versions:[],at=vs.findLastIndex(v=>v?.kind==='preview'),preview=vs[at];return preview?vs.filter((v,i)=>v?.kind==='final'&&(v.approvedPreviewId?v.approvedPreviewId===preview.id:i>at)):[];}; const lastRound=r=>(r?.rounds||[]).at(-1)||null;
// 납품 묶음을 여는 파일(P2-3): 본편 칸(requirementId video)에 담은 것이 먼저이고(그 안에서는 바로 재생되는 영상 파일, 없으면 링크) 링크로만 준 본편도 그렇다. 본편 칸에 그림만 담겼으면 묶음의 다른 영상이 먼저다(핵심 검수 GA3). 칸 표시가 없는 옛 기록은 지금 묶음에서 처음 올린 영상, 영상이 없으면 그 묶음의 첫 파일 — 마지막 파일(편집본 · 썸네일)로 열지 않는다. 알림 짝은 client-notifications.mjs.
// 최종본마다 어느 납품 묶음인지(GB6 · GB7): 승인한 시안 id, 묶음 표시가 없는 옛 기록은 그 앞에 올린 시안 id(currentFinals와 같은 규칙), 시안 없이 올린 최종본은 빈 값.
export const finalGroups=p=>{const groups=new Map();let last='';for(const v of Array.isArray(p?.versions)?p.versions:[]){if(v?.kind==='preview')last=v.id;else if(v?.kind==='final')groups.set(v.id,v.approvedPreviewId||last);}return groups;};
// 새 시안의 최종본이 아직 없으면 없다(GB4): 앞 묶음의 파일을 지금 최종본으로 열지 않는다. 시안 없이 최종본만 올린 옛 프로젝트만 마지막 최종본을 연다.
export const mainFinal=p=>{const group=currentFinals(p),list=group.length?group:previews(p).length?[]:finals(p).slice(-1);const isVideo=v=>!!v?.media?.mimeType?.startsWith('video/'),mains=list.filter(v=>v?.requirementId==='video');return mains.find(isVideo)||mains.find(v=>!v?.media&&!!v?.url)||list.find(isVideo)||mains[0]||list[0]||null;};
// 지금 납품 묶음의 파일인가: 다시 납품한 뒤에는 앞 묶음의 파일이 아니라고 한다. 시안 없이 최종본만 올린 옛 프로젝트는 모두 한 묶음이다.
export const inCurrentBundle=(p,v)=>{const main=mainFinal(p),groups=main?finalGroups(p):null;return !!groups&&groups.get(main.id)===groups.get(v?.id);};
// 지금 보일 최종본: 시안이 있는 프로젝트는 지금 묶음만, 시안 없이 최종본만 올린 옛 프로젝트는 모두(재검수 GC3 — 사진을 두 번 납품하면 앞 다섯 장까지 열 장이 완성 사진으로 걸렸다).
const shownFinals=p=>previews(p).length?currentFinals(p):finals(p);
// 납품한 뒤 고친 시안이 새로 올라오면 그 시안의 최종본이 올 때까지 다시 「영상 확인」이다(GB4): 앞 납품 파일을 받으라고 하지 않는다. 서버 짝은 pulse-room-facts.mjs roomStateOf.
export const awaitsNewFinal=p=>previews(p).length>0&&finals(p).length>0&&!currentFinals(p).length;

// 영상 확인의 단계(2026-12-05): 손님이 볼 차례(open) · 보낸 의견을 고치는 중(revising) · 고친 시안에 의견이 들어갔는지 보는 중(checking) · 승인 뒤 최종본을 만드는 중(approved).
// 영상 화면의 승인 판정과 같은 값이라 방 첫 화면과 영상 화면의 차례가 갈리지 않는다(서버 짝은 pulse-room-facts.mjs roomReviewPhase).
// 직원 목록의 차례(turnOf)는 나누지 않는다 — 보낸 의견은 의견 묶음과 처리 상태가 따로 맡는다.
const REVIEW_PHASE={feedback_pending:'revising',team_review:'checking',approved:'approved'};
// 손님이 의견 초안을 적는 동안(draft_pending)에도 단계는 초안을 빼고 본 판정으로 정한다(12-05 검수).
export const reviewPhase=p=>REVIEW_PHASE[underlyingStatus(previewApprovalState(p))]||'open';
// 결제 차례(판 4, 결정 11-10 D2): 결제가 확인되지 않았고 ① 담당자가 크몽 결제를 요청했거나(취소 뒤 포함) ② 영상은 글 콘티를 승인했고 장면 이미지 판이 아직 없을 때 · 사진은 첫 장을 승인했을 때.
// 서버가 결제 상태를 아직 모르는 판(payment 없음)도 ②로 같은 카드를 띄운다 — 담당자는 결제를 확인한 뒤 장면 이미지 판을 보낸다.
export function payState(r){
  if(!r||r.payment?.status==='confirmed')return false;
  if(r.payment?.status==='requested'||r.payment?.status==='cancelled')return true;
  if(r.answers?.package==='photo')return (r.rounds||[]).some(round=>round.kind==='images'&&round.approvedAt);
  return !!r.scriptApprovedAt&&!(r.rounds||[]).some(round=>round.kind==='images');
}
// 결제 단계(12-03 결제 카드 설계 검토): 결제 카드 · 차례 · 직원 목록이 이 값 하나로 판정한다(서버 짝은 pulse-room-facts.mjs roomPayPhase).
// 열린 요청(requested)은 담당자의 결제 안내(guide)가 있으면 open, 없으면 이 서버가 안내를 결제 상태의 칸으로 받는지(paymentGuide)로 가른다.
// 받는 서버면 preparing(담당자가 받는 계좌를 다시 적을 차례), 받지 않는 앞 판 서버면 legacy(안내는 「나눈 말」에 있다 — 앞 판 화면 그대로).
export function payPhase(r,seat=false){
  const status=r?.payment?.status;
  if(status==='confirmed'||status==='cancelled')return status;
  if(status==='requested')return typeof r.payment.guide==='string'&&r.payment.guide.trim()?'open':r.paymentGuide?'preparing':'legacy';
  if(!payState(r))return 'none';
  return seat?'seat':'waiting';
}
// 카드 결제(12-24 결정, 직접 의뢰는 계좌 이체와 카드): 담당자가 「결제 안내 보냄」 창에 카드 결제 주소를 넣으면 결제 안내의 끝 줄(「카드 결제: https://…」)로 함께 저장된다.
// 손님 결제 카드는 그 줄을 글에서 떼어 「카드로 결제하기」 단추로 그린다. 주소는 이름으로 된 https 주소만 받고(숫자 주소와 점 없는 이름은 받지 않는다), 받지 못하는 줄은 글 그대로 둔다(서버 짝은 pulse-room-facts.mjs roomPayCard).
const PAY_CARD_LINE=/^[ \t]*(?:카드 결제|Card payment)[ \t]*:[ \t]*(https:\/\/\S+)[ \t]*$/im;
export function payCardUrl(value){
  // 주소 둘이나 곁말이 함께 붙여 넣어진 값은 받지 않는다(URL은 가운데 빈칸과 줄바꿈을 지우거나 %20으로 바꿔 엉뚱한 주소로 통과시킨다).
  const link=String(value||'').trim();if(/\s/.test(link))return '';
  try{const url=new URL(link);return url.protocol==='https:'&&!url.username&&!url.password&&/\.[a-z][a-z0-9-]*\.?$/i.test(url.hostname)?url.href:'';}catch{return '';}
}
export function payGuideParts(guide){
  const text=typeof guide==='string'?guide.trim():'',line=PAY_CARD_LINE.exec(text),card=line?payCardUrl(line[1]):'';
  return card?{text:(text.slice(0,line.index).trimEnd()+text.slice(line.index+line[0].length)).trim(),card}:{text,card:''};
}
// 카드 결제 주소는 「카드 결제 주소」 칸에서만 받는다: 안내 글에 옛 주소 줄이 섞여 있으면 그 칸을 비워도 단추가 되살아나므로, 창이 이 판정으로 보내기 전에 막는다.
// 메신저나 웹에서 붙여 넣은 글은 공백과 콜론의 꼴이 달라, 「카드 결제」로 시작하는 줄에 주소가 있으면 모두 막는다.
export const payCardInText=value=>/^[^\S\n]*(?:카드\s*결제|card\s*payment)[^\n]*https?:/im.test(String(value||''));
export const payGuideJoin=(text,card,label='카드 결제')=>card?`${text}${text?'\n':''}${label}: ${card}`:text; // i18n-skip
// 받는 계좌번호(12-24, 손끝과 선물 설계 5-3): 「받는 계좌:」처럼 계좌라고 이름 붙인 줄에 계좌번호 꼴(숫자 10~16자리)이 안내를 통틀어 꼭 하나일 때만 돌려준다.
// 둘 이상이거나 전화번호뿐이면 빈 글이다 — 엉뚱한 번호를 복사해 보내게 하느니 단추를 그리지 않는다(서버 짝은 pulse-room-facts.mjs roomPayAccount. 아래 줄 이름과 accountsIn은 글자까지 같다).
const PAY_ACCOUNT_LINE=/^[ \t]*(?:(?:(?:받는|입금|입금하실|송금|이체)[ \t]*)?계좌(?:[ \t]*번호)?|(?:bank[ \t]+)?account(?:[ \t]+(?:number|no\.?))?)[ \t]*(?:[:：][ \t]*\n?|\n)[ \t]*(\S[^\n]*)$/gim;
// 한 줄에서 계좌번호 찾기(12-25 검수): 빈칸이나 붙임표로 이어진 숫자 토막을 통째로 보고, 뒤에 띄어 적은 것이 금액이나 날짜가 분명하면(PAY_TAIL) 그 앞까지만 번호로 읽는다.
// 숫자 사이를 한 가지로 이은 번호만 고른다. 어디까지가 번호인지 조금이라도 흐리면 틀린 번호를 복사해 드리느니 고르지 않는다(둘로 세어 아무것도 고르지 않게 한다). 전화번호와 사업자 번호 꼴은 세지 않는다.
// 은행 이름 바로 뒤에 적은 번호는 전화번호 꼴이어도 계좌번호다(휴대폰 번호를 그대로 쓰는 통장이 있다).
const PAY_BANK=/(?:은행|뱅크|농협|수협|신협|금고|우체국|증권|bank)[ :,]*$/i;
const PAY_TAIL=/^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+[만천]원(?![가-힣])|\d{5,}원(?![가-힣])|\d{1,2}월 ?\d{1,2}일|20\d\d(?:년|[./]\d|-\d{1,2}-\d{1,2}(?!\d)))/;
function accountsIn(line){
  const text=line.replace(/[ \t]+/g,' ').replace(/[‐‑‒–—―−]/g,'-').trim(),found=[],count=value=>value.replace(/\D/g,'').length;
  for(const run of text.matchAll(/\d+(?:(?: ?- ?| )\d+)*/g)){
    const joins=[...run[0].matchAll(/ ?- ?| /g)],cut=joins.findIndex(join=>join[0]!=='-'&&PAY_TAIL.test(text.slice(run.index+join.index+join[0].length))),own=cut<0?run[0]:run[0].slice(0,joins[cut].index),after=text.slice(run.index+own.length),joint=cut===0?'':joins[0]?.[0]||'';
    if(count(run[0])<10||/^01\d(?: ?- ?| )?\d{3,4}(?: ?- ?| )?\d{4}$|^0\d{1,3}(?: ?- ?| )\d{3,4}(?: ?- ?| )\d{4}$|^\d{3}(?: ?- ?| )\d{2}(?: ?- ?| )\d{5}$/.test(own)&&!PAY_BANK.test(text.slice(0,run.index)))continue;
    const loose=joint&&joint!=='-'?/^ (?:[만천백]*원|[만천백](?![가-힣])|[년월일시분차회건번개%]|installment|payment|day|won|krw)/i:/^ (?:[만천백]+원|원(?![가-힣]))/;
    if(count(own)<10||count(own)>16||/^\d{10,}\D/.test(own)||joins.slice(0,cut<0?undefined:cut).some(join=>join[0]!==joint)||cut<0&&(/^(?:[가-힣A-Za-z%]|[.,:/]\d)/.test(after)||loose.test(after)))return [{},{}];
    found.push({number:own.replace(/ ?- ?| /g,'-'),before:text.slice(0,run.index),after});
  }
  return found;
}
const accountSpot=text=>{const lines=[...text.matchAll(PAY_ACCOUNT_LINE)].map(line=>({line,found:accountsIn(line[1])})).filter(item=>item.found.length);return lines.some(item=>item.found.length>1)||new Set(lines.map(item=>item.found[0].number.replace(/-/g,''))).size!==1?null:{line:lines[0].line,...lines[0].found[0]};};
export const payAccount=guide=>accountSpot(String(guide||'').replace(/\r/g,''))?.number||'';
// 계좌로 받으려던 안내인지: 낱말이 아니라 남는 숫자로 가른다(12-25 검수). 전화번호, 사업자 번호, 날짜, 시각, 금액을 뺀 뒤 계좌번호만 한 숫자(10자리부터)가 이어져 있거나, 계좌라고 이름 붙인 줄에 숫자가 남으면 계좌를 적은 것이다.
// 「계좌이체는 받지 않아요. 문의 010-…」에는 남는 것이 없다. 카드 주소를 같이 보냈어도 계좌를 적었는데 번호를 못 읽으면 작업실과 결제 안내 창이 말한다(payReadable, payReadNote).
const PAY_NOT_ACCOUNT=/(^|[^\d-])(?:(?:\+?82[ -]?)?0?1\d[ .-]?\d{3,4}[ .-]?\d{4}|(?:\+?82[ -]?|0)\d{1,3}[ .-]\d{3,4}[ .-]\d{4}|1[5-9]\d\d[ -]\d{4}|\d{3}-\d{2}-\d{5}|20\d\d ?[-./년] ?\d{1,2} ?[-./월] ?\d{1,2}|\d{1,2}월 ?\d{1,2}일|\d{1,2}:\d{2}|\d[\d,]* ?(?:[만천]?원|won|krw))(?![\d-])/gi;
export function payTriesAccount(value){
  const raw=String(value||'').replace(/\r/g,'').replace(/[‐‑‒–—―−]/g,'-'),digits=run=>run.replace(/\D/g,'').length;
  return [...raw.replace(PAY_NOT_ACCOUNT,'$1~').matchAll(/\d+(?:[ \t]{0,2}[-_.][ \t]{0,2}\d+|[ \t]\d+)*/g)].some(run=>digits(run[0])>=10)||[...raw.matchAll(PAY_ACCOUNT_LINE)].some(line=>digits(line[1])>=7&&!/문의|전화|연락|tel|phone/i.test(line[1]));
}
// 그 줄을 결제 카드의 한 줄로: 번호, 번호 앞(은행)과 뒤(예금주), 나머지 안내. 번호를 고르지 못하는 안내면 null이고 카드가 안내 글을 통째로 보인다.
export function payAccountRow(guide){
  const text=String(guide||'').replace(/\r/g,''),spot=accountSpot(text);if(!spot)return null;
  const {line,number,before,after}=spot;
  return {number,bank:before.replace(/[\s,/:-]+$/,''),holder:after.replace(/^[\s,/-]+/,'').trim(),rest:(text.slice(0,line.index)+text.slice(line.index+line[0].length)).split('\n').map(row=>row.trim()).filter(Boolean).join('\n')};
}
// 손님이 「입금했어요」로 알린 뒤(12-24): 결제 확인은 아니다. 지금 안내에 대한 알림이 있으면 차례만 저희에게 넘어온다. 직원 보기는 알림 목록(studio.payNotices)으로 온다.
export const payNoticed=p=>{const r=requestOf(p);return payPhase(r,seatOf(p))==='open'&&(r.payment.notice?.current===true||(Array.isArray(p?.studio?.payNotices)?p.studio.payNotices:[]).some(entry=>entry?.current===true));};
export const PAY_TURN=Object.freeze({waiting:'us',seat:'us',preparing:'us',open:'you',legacy:'you',cancelled:'you'});
const seatOf=p=>p?.seat?.state==='queue';
// 크몽 결제(12-07 Track 1): 서버 손님 보기가 확인한 크몽 결제에만 받은 곳 · 선결제를 싣는다. 이때 방은 「크몽 결제 확인됨」만 보이고 계좌 · 다른 금액 안내를 띄우지 않는다.
// 크몽 주문 판정(CC6): 크몽 채널이면서 선결제이거나 크몽 주문 번호가 있는 결제만 — 12-03 이전에 받은 곳만 크몽으로 적은 직접 결제를 크몽으로 보지 않는다.
// 크몽 결제 판정(GA6 · GB3 v3 — 서버 pulse-requests.mjs kmongPaidRequest와 같은 규칙): 선결제 · 크몽 주문 번호 · 담당자가 크몽을 고른 결제, 또는 이전 판이 받은 곳 크몽과
// 입금 메모로 적은 결제(직접 결제 안내 없이 메모가 주문 번호 꼴이고 계좌 메모가 아닐 때 — 손님 보기는 서버가 판정해 kmongExplicit로 싣는다).
const KMONG_REF=/(?:^|[^0-9A-Za-z])[0-9A-Za-z-]*\d{4,}[0-9A-Za-z-]*/,BANK_REF=/계좌|무통장|이체|입금|송금|은행|뱅크|bank|transfer/i;
export const kmongPaid=r=>{
  const pay=r?.payment;if(pay?.status!=='confirmed'||pay.channel!=='kmong')return false;
  if(pay.prepaid===true||!!pay.kmongOrderNo||pay.kmongExplicit===true)return true;
  const guided=typeof pay.guide==='string'&&!!pay.guide.trim()||Array.isArray(pay.guides)&&pay.guides.length>0||(Array.isArray(r.paymentLog)?r.paymentLog:[]).some(entry=>entry?.kind==='requested'||entry?.kind==='request');
  const ref=typeof pay.ref==='string'?pay.ref:'';return !guided&&KMONG_REF.test(ref)&&!BANK_REF.test(ref);
};
export const kmongPrepaid=r=>kmongPaid(r)&&r.payment.prepaid===true;
// 차례: 결제 차례만 결제 단계로 가르고(안내를 기다리는 동안은 저희 차례), 나머지는 ROOM_COPY의 차례 그대로.
export const turnOf=(p,state=roomState(p))=>state==='pay'?payNoticed(p)?'us':PAY_TURN[payPhase(requestOf(p),seatOf(p))]||'us':ROOM_COPY[state]?.turn;
// 제작을 승인한 뒤 고쳐 보낸 판(12-19): 손님이 다시 확인해야 그 판대로 만들 수 있다. 그 판이 끝날 때까지 방은 「제작 중」이나 「영상 확인」 대신 그 판을 확인하는 차례다.
// 제작을 승인한 판(approvedRound)보다 뒤의 판만, 시안이 있으면 가장 최근 시안을 올린 때와 손님이 그 시안을 승인한 때보다 모두 늦게 보낸 것만 본다(production-context.mjs previewSuperseded — 그 뒤에 온 시안이나 승인이 더 새 일이다). 장면 이미지 판까지 다시 승인하면 원래 자리로 돌아간다.
// 글 콘티 판만 승인한 동안은 장면 이미지를 고치는 중(prepare-images)이다. 서버 짝은 pulse-room-facts.mjs roomReopened.
export function roomReopened(p){
  const r=requestOf(p),round=lastRound(r);
  if(!r?.approvedAt||!Number.isInteger(r.approvedRound)||!(round?.round>r.approvedRound)||round.kind==='images'&&round.approvedAt)return false;
  return !previews(p).length||previewSuperseded(p);
}
// 시안 뒤에 고친 장면 이미지 판까지 다시 확인받아 새 시안을 만드는 중(12-19): 그 시안이 올 때까지 앞 시안을 두고 「영상이 도착했어요」라고 하지 않고 「만들고 있어요」라고 한다.
export function roomRemaking(p){
  const round=lastRound(requestOf(p));
  return round?.kind==='images'&&!!round.approvedAt&&previewSuperseded(p);
}
export function roomState(p){
  const r=requestOf(p),round=lastRound(r);
  // 수령 확인을 남긴 뒤에는 누구의 차례도 아니다(끝맺음 — 판 4 B4). 최종본이 있으면 지금 시안의 최종본이 왔는지만 보고, 단계 이름은 최종본이 없을 때만 본다(195 핵심 검수 GB9).
  if(finals(p).length?!awaitsNewFinal(p):p?.stage==='delivered')return p?.closeout?.receipt?'done':'deliver';
  if(!roomReopened(p)){
    if(previews(p).length&&!roomRemaking(p))return 'review';
    // 결제를 거두거나 다시 요청한 동안은 만들고 있지 않다(서버도 시안을 받지 않는다) — 아래 결제 차례로 간다(12-19).
    if((r?.approvedAt||p?.stage==='producing')&&!['requested','cancelled'].includes(r?.payment?.status))return 'make';
  }
  if(!r||r.status==='writing')return 'write';
  if(r.asks?.some(ask=>ask.status==='open'))return 'ask';
  if(payState(r))return 'pay';
  // 영상 전 확인 1/3은 방향과 모델(11-07). 옛 프로젝트의 열린 모델 제안은 그대로 돈다.
  if(!round&&r.directionProposal?.status==='open')return 'direction';
  if(!round&&r.directionProposal?.status==='declined')return 'redirect';
  if(r.modelProposal?.status==='open')return 'model';
  if(round&&!round.approvedAt&&!round.feedbackAt)return round.kind==='script'?'script':'images';
  if(round&&!round.approvedAt)return 'revise';
  if(round?.kind==='script'&&round.approvedAt)return 'prepare-images';
  if(r.status==='confirmed')return 'prepare';
  return 'check';
}
// 단계는 다섯(판 3, 11-08): 영상 확인과 납품은 같은 화면이라 한 단계다.
// 이름은 한국어 원문이다 — 화면은 film-views.mjs stageName이 단계 문맥(stage)의 문장으로 옮겨 그린다(「확인」이 의뢰서 칸 이름과 영어가 갈려 k로 감싸지 않는다).
export const ROOM_STAGES=Object.freeze([
  {id:'request',no:'01',name:'의뢰서'},{id:'check',no:'02',name:'담당자 검토'},{id:'draft',no:'03',name:'영상 전 확인'}, // i18n-skip
  {id:'make',no:'04',name:'제작'},{id:'review',no:'05',name:'영상과 납품'}, // i18n-skip
]);
const STAGE_OF={write:'request',check:'check',ask:'check',direction:'draft',redirect:'draft',model:'draft',prepare:'draft','prepare-images':'draft',script:'draft',images:'draft',revise:'draft',pay:'draft',make:'make',review:'review',deliver:'review',done:'review'};
export const roomStage=state=>STAGE_OF[state]||'check';
// 단계 id · 옛 탭 이름을 고객 방의 화면 하나로. 머리의 단계 줄 · 방 안 이동 · 알림 이동이 이것만 쓴다.
// 묻기(contact)는 판 3b부터 화면이 아니라 일지다 — 옛 이름으로 오면 고객 방(app.mjs가 일지를 연다).
export const roomTab=id=>id==='history'||id==='review'?'review':['draft','films','pick','marketing','people'].includes(id)?id:'overview';
// 인플루언서 광고 의뢰(조각 ② · 11-23, 설계 docs/디자인/PULSE고객경험_20261120/인플루언서_의뢰창_설계.md 9절): 프로젝트 문서 studio.people.requests.
// 단계는 보냄 → 값 안내 → 동의 → 결제 확인 → 게시 → 결과, 또는 닫힘. 열린 의뢰는 프로젝트마다 한 건, 모두 스물까지(서버와 같은 수).
export const PEOPLE_STEPS=Object.freeze(['sent','quoted','agreed','paid','posted','done']);
export const PEOPLE_OPEN_MAX=1,PEOPLE_TOTAL_MAX=20; // 열린 의뢰는 프로젝트마다 한 건(서버 pulse-people-requests.mjs와 같다)
export const openRequest=item=>!!item&&PEOPLE_STEPS.includes(item.status)&&item.status!=='done';
export const peopleRequests=p=>(Array.isArray(p?.studio?.people?.requests)?p.studio.people.requests:[]).filter(item=>item&&typeof item==='object'&&typeof item.id==='string'&&(PEOPLE_STEPS.includes(item.status)||item.status==='closed'));
// 납품 후 마케팅 추가 서비스(2026-12-07): 고객 방과 납품 화면에서 원클릭으로 요청한다.
export const ADDON_CATALOG=Object.freeze([
  {id:'sales-tracking',name:k('무료 판매 추적 세팅'),badge:k('판매 추적'),summary:k('가게 전용 링크를 만들어 한 달 뒤 실제 판매 숫자를 함께 봐 드려요.'),priceHint:k('무료 포함'),needsStore:true},
  {id:'detail-boost',name:k('상세페이지 상단 전환 보강'),badge:k('전환 보강'),summary:k('광고를 보고 들어온 손님이 바로 구매하도록 핵심 컷과 첫 문구를 맞춰 드려요.'),priceHint:k('협의 안내')},
  {id:'influencer-spread',name:k('인플루언서 채널 확산'),badge:k('채널 확산'),summary:k('완성된 광고를 업종에 잘 맞는 크리에이터 채널에 실어 더 많은 분께 보여 드려요.'),priceHint:k('채널별 안내')},
  {id:'monthly-hooks',name:k('월간 숏폼 훅 변형과 성과 점검'),badge:k('월간 관리'),summary:k('반응 좋은 광고의 새 도입 변형본을 매달 만들고 판매 숫자를 함께 점검해요.'),priceHint:k('월간 협의')},
  {id:'goods-print-kit',name:k('실물 굿즈와 패키지 마스터 키트'),badge:k('굿즈 인쇄'),summary:k('컵홀더, 택배 박스, 스티커 인쇄소에서 반려되지 않도록 1도 단색 스탬프 실루엣, 칼선 SVG와 300DPI 인쇄판을 함께 드려요.'),priceHint:k('협의 안내')},
  {id:'cs-sticker-pack',name:k('CS와 SNS 전용 브랜드 스티커 12종 팩'),badge:k('고객 접점'),summary:k('카카오톡 채널, 네이버 톡톡, 채널톡과 인스타 스토리에 바로 쓰는 12가지 상황 투명 스티커와 움직이는 GIF를 제작해 드려요.'),priceHint:k('협의 안내')},
  {id:'ai-compliance-kit',name:k('가상인물 광고 표시 가이드'),badge:k('광고 표시'),summary:k('인물이 나오는 동안 곁에 두는 「AI 가상인물」 표시 디자인, 바로 붙여 넣는 표시 문구, 메타와 유튜브, 네이버, 쿠팡 점검표를 함께 드려요.'),priceHint:k('협의 안내')},
  {id:'global-localization-pack',name:k('영, 일, 중 다국어 현지화 캠페인 팩'),badge:k('해외 진출'),summary:k('승인된 전속 모델이나 대표님 얼굴 그대로 영어, 일본어, 중국어 원어민 음성과 현지 문구, 해외몰 상세 카피까지 한 번에 확장해 드려요.'),priceHint:k('언어별 안내')},
  {id:'brand-rulebook-tuning',name:k('브랜드 모델 운영 룰북과 30일 튜닝 보장'),badge:k('품질 관리'),summary:k('외주와 새 담당자에게 10초 만에 넘기는 Do와 Don\'t 룰북 한 장과 첫 집행 30일 안 실제 반응 반영 1회 무료 튜닝을 묶어 드려요.'),priceHint:k('협의 안내')},
]);
export const ADDON_OPEN=Object.freeze(['sent','reviewing','quoted','active']);
// 펼쳐 둘 추가 서비스(P3-8): 무료 판매 추적을 맨 앞에, 이 가게 업종에 맞는 두 가지를 더한다. 해외에 내보내는 의뢰는 다국어 팩이 둘째 자리에 선다.
// 나머지는 「더 보기」로 접고, 법령 · 심의 쪽 상품(가상인물 광고 표시 가이드)은 늘 접힌 쪽이다.
const ADDON_FIT={food:['detail-boost','goods-print-kit'],beauty:['detail-boost','influencer-spread'],fashion:['influencer-spread','detail-boost'],living:['detail-boost','influencer-spread'],app:['monthly-hooks','influencer-spread'],place:['influencer-spread','cs-sticker-pack'],brand:['brand-rulebook-tuning','monthly-hooks']};
export const ADDON_FOLDED=Object.freeze(['ai-compliance-kit']);
export function addonPicks(answers){
  const fit=ADDON_FIT[answers?.kind]||['detail-boost','influencer-spread'],abroad=(Array.isArray(answers?.targetMarket)?answers.targetMarket:[]).some(code=>code&&code!=='KR');
  return [...new Set(['sales-tracking',...(abroad?['global-localization-pack',fit[0]]:fit)])].filter(id=>!ADDON_FOLDED.includes(id)).slice(0,3);
}
export const ADDON_LIMITS=Object.freeze({requests:20,open:4}); // 서버 pulse-addons.mjs ADDON_LIMITS와 같은 수
export const addonRequests=p=>(Array.isArray(p?.studio?.addons?.requests)?p.studio.addons.requests:[]).filter(item=>item&&typeof item==='object'&&typeof item.id==='string');
export const canRequestAddon=p=>!!p&&p.stage!=='archived'&&((p.versions||[]).length>0||['delivered','producing'].includes(p.stage)||p.studio?.request?.payment?.status==='confirmed');
// 마케팅 성과(11-16 계약): GET /pulse/api/marketing의 reports를 화면이 믿는 꼴로만 남긴다(최신 회차가 앞). 종류마다 앞의 것이 그 종류의 최신이다.
// 문자열은 평문이고 화면은 esc로만 넣는다. 꼴이 어긋난 줄은 버린다.
const MARKETING_KIND_IDS=['memo','ai-search','competitor-ads','label-review','sales'];
const plainText=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim().slice(0,max):'';
export function marketingHeads(list){
  const seen=new Set();
  return (Array.isArray(list)?list:[]).filter(item=>item&&MARKETING_KIND_IDS.includes(item.kind)&&typeof item.runId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(item.runId)).map(item=>({kind:item.kind,runId:item.runId,title:plainText(item.title,120),summaryLine:plainText(item.summaryLine,300),from:typeof item.measuredAt?.from==='string'?item.measuredAt.from:'',to:typeof item.measuredAt?.to==='string'?item.measuredAt.to:''})).filter(item=>{const key=item.kind+'\u0001'+item.runId;if(seen.has(key))return false;seen.add(key);return true;});
}
// 고객 방의 입구 한 줄: 이번 달 한 장의 결론, 없으면 가장 최근 리포트의 한 문장. 아무것도 없으면 빈 글자(부르는 쪽이 「아직 리포트가 없어요」를 쓴다).
export function marketingLine(heads){
  // 판매 결과(11-29)가 있으면 그 한 줄이 먼저다(「저희 영상 링크로 들어와서 산 분, 최소 N명」).
  const memo=heads.find(item=>item.kind==='sales'&&item.summaryLine)||heads.find(item=>item.kind==='memo'&&item.summaryLine);
  return (memo||heads.find(item=>item.summaryLine))?.summaryLine||'';
}
// 알림을 누르면 의뢰 흐름 손님이 갈 화면. 대화(담당자 답 · 자동 안내 · 프로젝트 답변)는 화면을 옮기지 않고 지금 화면의 일지 그 줄로(tab ''),
// 최종본은 영상 화면의 그 최종본, 옛 탭 소식은 고객 방.
export function roomRoute(item,p){
  // 작업 소식 알림(운영 조각 4): 화면을 옮기지 않고 지금 화면의 일지 그 줄로.
  if(item?.progressId)return {tab:'',versionId:'',journal:'n:'+item.progressId};
  if(item?.tab==='history')return {tab:'review',versionId:item.versionId||mainFinal(p)?.id||'',focus:'delivery'};
  if(item?.tab==='review'){
    if(item.feedbackRoundId||item.target==='approval')return {tab:'review',versionId:item.versionId||''};
    if(item.messageId)return {tab:'',versionId:'',journal:'m:'+item.messageId};
    if(item.commentId)return {tab:'',versionId:'',journal:'c:'+item.commentId};
    return {tab:'review',versionId:item.versionId||''};
  }
  if(item?.tab==='draft')return {tab:lastRound(requestOf(p))?'draft':'overview',versionId:''};
  // 인플루언서 광고 의뢰의 소식(값 안내 · 결제 확인 · 게시 · 결과 · 닫힘): 그 창의 그 의뢰 카드로.
  if(item?.tab==='people')return {tab:'people',versionId:'',peopleId:typeof item.peopleId==='string'?item.peopleId:''};
  // 납품 후 추가 서비스 소식은 방의 추가 서비스 카드로.
  if(item?.addonId)return {tab:'overview',versionId:''};
  return {tab:'overview',versionId:''};
}
// 영상 전 세 번 확인 중 몇 번째인지. 손님이 지금 어디쯤인지 한눈에 보이게 한다.
export const CONFIRM_OF=Object.freeze({direction:'1/3',model:'1/3',script:'2/3',images:'3/3'});
// 글은 한국어 원문으로 두고(k — 번역 표시만) 그리는 자리(film-views.mjs roomView · copyOf)에서 그 언어로 옮긴다.
export const ROOM_COPY={
  write:{turn:'you',title:k('의뢰서를 써 주세요'),text:k('제품 이름, 올릴 곳, 사진 몇 장이면 시작할 수 있어요. 모르는 칸은 저희가 제안해요.'),action:{label:k('의뢰서 쓰기'),go:'write'}},
  check:{turn:'us',title:k('의뢰서를 잘 받았어요'),text:k('보내 주신 의뢰서를 확인하고 있어요. 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 방향 두 안을 보내 드려요.')},
  ask:{turn:'you',title:k('이것만 더 알려 주세요'),text:k('아래 칸만 채워 주시면 바로 이어서 만들어요.')},
  direction:{turn:'you',title:k('두 방향 중 하나를 골라 주세요'),text:k('요청하신 내용은 그대로 두고, 무엇으로 기억에 남길지만 나눠 봤어요. 고르시면 글 콘티를 보내 드려요.')},
  redirect:{turn:'us',title:k('새 방향을 준비하고 있어요'),text:k('주신 말씀으로 같은 값에 한 번 더 제안해 드려요.')},
  model:{turn:'you',title:k('이 모델로 갈까요?'),text:k('장면을 만들기 전에 모델부터 정해요. 마음에 들면 그대로, 아니면 다른 모델을 골라 주세요.')},
  prepare:{turn:'us',title:k('글 콘티를 쓰고 있어요'),text:k('광고가 남길 한 문장과 컷마다 들어갈 내용을 글로 먼저 보내 드려요.')},
  'prepare-images':{turn:'us',title:k('장면 이미지를 만들고 있어요'),text:k('확인하신 글 콘티대로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.')},
  script:{turn:'you',title:k('글 콘티가 도착했어요'),text:k('광고가 남길 한 문장과 컷마다 들어갈 내용을 봐 주세요. 확인해 주시면 결제를 안내해 드려요.'),action:{label:k('글 콘티 보기'),go:'draft'}},
  images:{turn:'you',title:k('장면 이미지가 도착했어요'),text:k('컷마다 보고 의견을 남겨 주세요. 괜찮으면 그대로 제작을 시작해요.'),action:{label:k('장면 이미지 보기'),go:'draft'}},
  revise:{turn:'us',title:k('의견을 반영하고 있어요'),text:k('보내 주신 의견대로 고쳐서 다시 보내 드려요.')},
  make:{turn:'us',title:k('확인하신 컷으로 만들고 있어요'),text:k('목소리와 음악을 먼저 만들고 그 박자에 컷을 맞춰요. 다음에 받으실 것은 소리까지 들어간 영상이에요.')},
  review:{turn:'you',title:k('영상이 도착했어요'),text:k('영상을 봐 주세요. 고칠 곳은 보면서 바로 남길 수 있어요.'),action:{label:k('영상 보기'),go:'review'}},
  deliver:{turn:'you',title:k('완성본을 받으세요'),text:k('올릴 곳에 맞는 파일을 내려받으실 수 있어요.'),action:{label:k('파일 받기'),go:'review'}},
  pay:{turn:'us',title:k('글 콘티를 확인해 주셨어요'),text:k('결제 안내를 곧 이 방에 적어 드려요. 결제가 확인되면 장면 이미지를 만들기 시작해요.')},
  done:{turn:'done',title:k('의뢰를 잘 마쳤어요'),text:k('함께 만들어 주셔서 고마워요. 완성본은 보관 기간 안에 이 방에서 다시 받으실 수 있어요.'),action:{label:k('완성본 다시 보기'),go:'review'}},
};
// 12-08 오리지널 캐릭터(IP01~IP06)도 같은 카드다. 캐릭터는 장면 사진(model-scene-*.webp)이 없어 scene이 스튜디오 정본 그림(item.image)이다 — 없는 주소를 부르지 않는다.
export const modelCard=id=>{const item=ALL_CASTING_MODELS.find(model=>model.id===id);return item?{id,name:item.name,line:MODEL_LINES[id]?.line||item.description,image:item.image,...(isOriginalCharacter(id)?{character:true,scene:item.image}:{})}:null;};
// 옷 · 머리(11-10): 그 모델의 옷 · 머리 id를 이름(카탈로그 한국어 — 그리는 자리에서 번역)과 사진으로. 고르지 않았거나 그 모델에 없는 값은 ''(맡김).
export function lookOf(modelId,{outfit='',hair=''}={}){
  const looks=modelLooks(modelId),o=looks?.outfits.find(item=>item.id===outfit),h=looks?.hairs.find(item=>item.id===hair);
  return {outfit:o?o.id:'',hair:h?h.id:'',outfitLabel:o?.label||'',hairLabel:h?.label||'',outfitSrc:o?.src||''};
}
// 「옷 스트라이프 원피스 · 머리 맡김」 — 고른 카드 · 글 콘티 · 일지 · 방향 화면 요약이 같은 한 줄을 쓴다.
export const lookLine=look=>t('옷 {outfit}, 머리 {hair}',{outfit:look.outfitLabel?t(look.outfitLabel):t('맡김'),hair:look.hairLabel?t(look.hairLabel):t('맡김')});
const assetUrl=asset=>asset?.media?.url||asset?.url||'';
// 룩 보드 그림의 갈래(서버 pulse-draft-kit.mjs LOOK_ASPECTS와 같은 넷). 화면 이름은 film-views.mjs가 붙인다.
export const LOOK_ASPECTS=['texture','color','light','mood'];
function slotsWithFiles(answers,files=[]){const slots={...(answers.slots||{})};for(const file of files){slots[file.slot]={...slots[file.slot],files:[...(slots[file.slot]?.files||[]),file]};}return slots;}
const filled=r=>({...emptyAnswers(),...(r?.answers||{}),slots:slotsWithFiles(r?.answers||{},r?.files)});
// 영상이 도착한 상태면 고객 방 스크린에 그 영상을 소리 없이 튼다.
const screenFilm=(p,state)=>{const version=state==='deliver'||state==='done'?mainFinal(p):state==='review'?previews(p).at(-1):null,src=version?.media?.mimeType?.startsWith('video/')?version.media.url:'';return src?{src,label:version.label,go:'review',version:version.id}:null;};
// 사진 상품(2026-11-12): 도착한 사진을 고객 방 큰 그림 칸에 건다 — 확인 차례에는 최신 시안 한 장, 납품 뒤에는 완성 사진(그림 파일로 올린 판만).
const screenShots=(p,state)=>(state==='review'?previews(p).slice(-1):state==='deliver'||state==='done'?shownFinals(p):[]).filter(version=>version.media?.mimeType?.startsWith('image/')&&version.media.url).map(version=>({src:version.media.url,label:version.label,version:version.id}));
// 문 안에 거는 컷(12-25, room-door.mjs): 확인하신 장면 이미지 판의 그림에, 제작 중이면 서버의 컷 진행(studio.makeCuts — 손님에게는 보여 드린 클립만 온다)을 얹는다.
// 컷 진행을 모르는 서버나 아직 적지 않은 방은 상태가 빈 값이라 그림만 걸린다. 사진 상품은 컷이 아니라 장이라 진행이 없다.
const CUT_STATES=['shown','making','wait'];
export function cutBoard(p,state=roomState(p)){
  if(!['pay','images','revise','prepare-images','make','review','deliver','done'].includes(state))return null;
  const d=draftModel(p);if(!d||d.kind!=='images')return null;
  const list=state==='make'&&!d.photo?p?.studio?.makeCuts?.cuts:null,live=Array.isArray(list)?new Map(list.filter(cut=>typeof cut?.sceneId==='string').map(cut=>[cut.sceneId,cut])):null;
  return {cuts:d.cuts.map(cut=>{const at=live?.get(cut.id),clip=at?.state==='shown'?assetUrl(at.clip):'',known=CUT_STATES.includes(at?.state)?at.state:'wait';
    return {id:cut.id,src:cut.src,sec:cut.seconds,what:cut.what,state:!live?'':known==='shown'&&!clip?'making':known,at:typeof at?.at==='string'?at.at:'',clip};})};
}
// 접수한 날 문 안에 거는 초안(12-25): 의뢰서에서 손님이 보신 장면과 한 문장을 그대로 다시 세운다. 장면을 고르지 않은 옛 의뢰서는 없다.
const DRAFT_SCENES=['gallery','linen','table','bar'];
const halves=line=>{const text=String(line||'').replace(/\s+/g,' ').trim();if(!text)return [];const comma=text.indexOf(',');if(comma>0&&comma<text.length-1)return [text.slice(0,comma+1),text.slice(comma+1).trim()];
  if(text.length<13)return [text];const mid=text.length/2,at=[...text.matchAll(/ /g)].map(hit=>hit.index).sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid))[0];return at>0?[text.slice(0,at),text.slice(at+1)]:[text];};
export const sketchOf=answers=>DRAFT_SCENES.includes(answers?.scene)?{back:`./assets/request/draft-scene-${answers.scene}.webp`,lines:halves(cap(answers.oneThing,80))}:null;
// 보내 주신 의뢰서: 길이 · 구성 다음에 받으실 날(접수일 + 기간, 달력 기준 — 결정 11-07)을 둔다.
// 「길이와 구성」은 briefRows의 줄 이름과 견주는 값이라 번역하지 않는다(보일 때는 의뢰서 서랍 briefView가 옮긴다).
// waiting: 이 건이 지금도 제작 자리 차례를 기다리는지(서버가 실은 project.seat) — 날 없이 굳힌 제안이어도 자리가 났으면 「결제 안내는 자리가 나는 대로」를 붙이지 않는다(6-B 카본 A1).
// 11-13에 의뢰서에 더한 세 줄은 이 여덟 줄 요약에 넣지 않는다(11-14) — 앞쪽 칸을 비운 손님에게서 「받고 싶은 날」 · 「최종 확인」을 요약 밖으로 밀어냈다. 의뢰서 전체(확인 화면 · 직원 화면)에는 그대로 보인다.
const ROOM_BRIEF_SKIP=['꼭 붙일 표시','얼마나 과감하게','목소리']; // i18n-skip
function roomBrief(r,answers,waiting=false){
  const rows=briefRows(answers,{paid:r?.payment?.status==='confirmed'}).filter(row=>!row.missing&&!ROOM_BRIEF_SKIP.includes(row.key)).slice(0,8).map(row=>[row.key,row.value]),pkg=pkgOf(answers),at=rows.findIndex(([key])=>key==='길이와 구성'); // i18n-skip
  // 날짜는 결제를 확인할 때 결제한 날부터 세어 정한다. 그 전에는 기간만 말한다(결제 · 자료 시점이 정해지기 전 달력 날짜를 약속하지 않는다 — 설계 검토 3, 12-26).
  // 담당자가 방향 제안에 날을 적었으면 그 날 하나만 보인다(같은 화면에 날짜 둘이 서지 않게 — 설계 검토 9).
  // 판 4(화면 검수 F1): 결제를 확인한 뒤에는 그때 정한 날(payment.dueDate — 결제일 + 기간, 담당자가 고칠 수 있음), 결제 차례에는 날짜 대신 결제 카드와 같은 「결제한 날부터 N일」.
  const due=r.directionProposal?.dueDate,paidDue=r.payment?.status==='confirmed'?r.payment.dueDate||'':'',paying=payState(r)&&pkg?.days;
  // 담당자가 결제 뒤 받으실 날을 고쳤으면(운영 조각 6-A · payment.dueChangedAt) 「다시 정한 날」로 — 결제 확인 때 정한 날이 아니다.
  // 크몽 결제를 확인한 의뢰는 요약 끝에 「결제 · 크몽 결제 확인됨」 한 줄(직거래로 오해하지 않게 — 금액 · 계좌는 싣지 않는다).
  if(kmongPaid(r))rows.push([k('결제'),t('크몽 결제 확인됨')]);
  if(r.submittedAt&&at>=0)rows.splice(at+1,0,[k('받으실 날'),paidDue?(r.payment.dueChangedAt?t('{date}(담당자가 다시 정한 날)',{date:longDay(paidDue)}):t('{date}(결제 확인 때 정한 날)',{date:longDay(paidDue)})):/* GD8(v3) */r.payment?.status==='confirmed'&&r.payment.prepaid===true&&pkg?.days?t('결제와 필수 자료 확인이 모두 끝난 날부터 {days}일',{days:pkg.days}):paying?t('결제한 날부터 {days}일',{days:pkg.days}):due?t('{date}(방향 제안에 적힌 날)',{date:longDay(due)}):pkg?.days?(waiting&&r.directionProposal?.seat==='queue'?t('결제한 날부터 {days}일이에요. 결제 안내는 자리가 나는 대로 드려요',{days:pkg.days}):t('결제한 날부터 {days}일',{days:pkg.days})):t('구성에 맞춰 함께 정해요')]);
  return rows;
}
// 댓글과 메시지로 오는 물음과 바로 보낼 답변(12-25): 짝이 맞는 것만. 앞 판 서버의 꾸러미에는 없다.
export const replyRows=b=>(Array.isArray(b?.replies)?b.replies:[]).filter(row=>typeof row?.ask==='string'&&row.ask.trim()&&typeof row.answer==='string'&&row.answer.trim()).map(({ask,answer})=>({ask:ask.trim(),answer:answer.trim()}));
// 문 안의 선물(12-25, 설계 손끝과선물_설계_20261224.md 4절): 올라온 꾸러미(studio.bonus)와 함께 올린 선물(studio.gifts)을 손님이 열어 보는 한 줄로 편다.
// 짧은 판이 첫 칸이고 문을 열면 바로 돈다(없는 방에서 무엇이 먼저 나오는지는 room-door.mjs doorOf). 그림이 여럿인 선물은 칸이 여럿이지만 한 번에 함께 담는다(files).
// 파일 이름은 완성본과 같은 꼴(프로젝트_이름)이고, 문 안에서 부르는 이름(room-door.mjs GIFT)과 서버가 붙이는 이름(pulse-bonus.mjs giftFileName)이 모두 같다.
export function giftBox(p){
  const st=p?.studio||{},b=st.bonus?.state==='posted'?st.bonus:null,plan=b?.plan||{},sent=Array.isArray(st.gifts)?st.gifts:[],list=[];
  const add=(kind,items,label,rest={})=>{
    const good=(items||[]).filter(item=>safeUrl(item?.url,{media:true})),many=good.length>1,files=good.map((item,i)=>({url:item.url,name:downloadName(p,{label:many?`${label} ${i+1}`:label,media:item}),type:item.mimeType||''}));
    // 같은 그림이 시트와 프로필에 함께 들 수 있다. 문 안에서 고르는 칸은 종류마다 따로다(12-26 검수): 뒤에 온 것에는 종류를 붙인다.
    const idOf=item=>{const id=`gift:${item.id||item.url}`;return list.some(row=>row.id===id)?`${id}#${kind}`:id;};
    good.forEach((item,i)=>list.push({id:idOf(item),kind,n:many?i+1:0,count:good.length,src:item.url,clip:String(item.mimeType||'').startsWith('video/'),files,...rest}));
  };
  const of=kind=>sent.find(gift=>gift?.kind===kind)?.assets||[];
  const seconds=Number(plan.seconds)||0;
  if(b?.reel)add('reel',[b.reel],plan.main?t('첫 3초를 바꾼 영상'):seconds?t('{seconds}초 영상',{seconds}):t('짧은 영상'),{seconds,main:!!plan.main,sound:true});
  if(plan.feed)add('feed',b?.thumbnails,t('피드 사진'));
  add('sheet',of('sheet'),t('캐릭터 시트'));add('profile',of('profile'),t('프로필 그림'));
  if(!plan.feed)add('cover',b?.thumbnails,t('영상 표지'));
  // 함께 올릴 글: 파일은 아니지만 선물 하나로 문 안에 걸린다. 복사하면 해시태그까지 그대로 붙는다.
  const words=(Array.isArray(b?.captions)?b.captions:[]).filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()),tags=typeof b?.hashtags==='string'?b.hashtags.trim():'';
  words.forEach((text,i)=>list.push({id:`words:${i}`,kind:'words',n:words.length>1?i+1:0,count:words.length,words:text,tags,files:[]}));
  // 답변은 여러 개여도 한 장이다: 문 안에는 물음만 걸리고, 답은 누르면 열리는 목록 창에서 하나씩 복사한다.
  const replies=b?replyRows(b):[];if(replies.length)list.push({id:'replies',kind:'replies',n:0,count:1,rows:replies.map(row=>row.ask),files:[]});
  add('loop',of('loop'),t('매장 화면용 영상'));add('making',of('making'),t('제작 과정 영상'),{sound:true});
  return list;
}
// 이번 납품: 받으셨는지를 이 기기에 적는 열쇠, 파일 수, 지금 수령 확인을 받을 수 있는지. 본편을 밖의 주소로만 드린 방에도 있다.
export function arrival(p){
  const main=mainFinal(p),c=p?.closeout;
  // 파일로 드린 것만 센다: 밖의 주소는 묶음에 들지 않고, 같은 파일은 한 번만 담긴다(「전체 받기」의 수와 같다). 링크로 드린 것이 있는지는 따로 알린다.
  const given=shownFinals(p),files=new Set(given.map(v=>v.media?.id||v.media?.url).filter(Boolean));
  return main?{key:c?.deliveryKey||main.id,total:files.size,ids:[...files],linked:given.some(v=>!v.media?.url&&!!v.url),confirm:!!c?.canConfirm&&!c?.receipt}:null;
}
// 문 앞에서 바로 담는 완성본(files): 영상은 본편 하나, 사진은 이번 납품의 사진 모두. 본편이 묶음 파일이고 사진이 문에 걸리는 납품도 있어 이번 파일 하나하나도 함께 둔다(each).
// 밖의 주소로만 준 본편과 열 수 없는 주소는 담을 파일이 없다(null — 납품 화면에서 연다).
export function ownKeep(p){
  const got=arrival(p);if(!got)return null;
  const photo=requestOf(p)?.answers?.package==='photo',good=v=>!!safeUrl(v?.media?.url,{media:true}),file=v=>({id:v.id,url:v.media.url,name:downloadName(p,v),type:v.media.mimeType||''});
  const list=(photo?shownFinals(p).filter(v=>v.media?.mimeType?.startsWith('image/')):[mainFinal(p)]).filter(good);
  return list.length?{key:got.key,files:list.map(file),each:shownFinals(p).filter(good).map(file)}:null;
}
export function roomModel(p){
  const r=requestOf(p),state=roomState(p),answers=filled(r);
  // 제작을 승인한 뒤 고쳐 보낸 판을 다시 확인하는 차례(12-19). 납품을 마친 방에 남은 옛 판은 세지 않는다.
  const reopened=roomReopened(p)&&!['deliver','done'].includes(state);
  const slotLabel=asset=>slotsFor(answers.kind).find(slot=>slot.id===(r?.files||[]).find(file=>file.id===asset.id)?.slot)?.label||'';
  // 받은 자료 칸에는 손님이 보낸 파일만 둔다. 직원이 올린 장면 그림이 여기 섞이면 보내기 전의 작업물이 손님에게 보인다.
  const sent=new Set((r?.files||[]).map(file=>file.id));
  const images=(p?.studio?.assets||[]).filter(asset=>sent.has(asset.id)&&assetUrl(asset)&&asset.mimeType?.startsWith('image/'));
  const files=images.slice(0,6).map(asset=>({src:assetUrl(asset),label:slotLabel(asset)||asset.fileName,size:''}));
  const shown=new Set(files.map(file=>file.src)),drawn=new Set(images.map(asset=>asset.id)),others=[...images.filter(asset=>!shown.has(assetUrl(asset))).map(asset=>asset.fileName),...(r?.files||[]).filter(file=>!drawn.has(file.id)).map(file=>file.fileName)];
  // 옷 · 머리(11-12 사진 상품): 방향 제안이 없는 사진 상품은 모델 제안 카드에서 고른다 — 이 서버가 받는다고 알릴 때만(modelProposalLooks).
  // 영상 상품은 방향 화면에서 고르므로 줄이 없고, 맞춤 인물 요청 · 전용 인물도 없다. 처음 값은 같은 모델로 앞서 정한 값(의뢰 기록), 아니면 맡김.
  // key는 제안마다 다르다 — 화면이 고르던 값을 그 제안에만 붙여 둔다(app.mjs s.proposeUi).
  const proposed=r?.modelProposal?.status==='open'?modelCard(r.modelProposal.modelId):null,proposalLooks=!!proposed&&!!r.modelProposalLooks&&answers.package==='photo'&&!!modelLooks(proposed.id)&&!['custom','persona'].includes(answers.modelChoice)&&castingOf(r,p?.studio?.strategy?.data?.castingSelection).kind!=='persona';
  const shots=answers.package==='photo'?screenShots(p,state):[];
  // key는 제안마다 다르다(2판 ①부터 옷 · 머리가 없는 제안도 — 무대 복도에서 가운데로 데려온 모델을 그 제안에만 붙여 둔다).
  // 열린 제안의 모델이 지금 카탈로그 밖(지운 모델)이면 버리지 않고 「다른 모델을 골라 주세요」 카드로 세운다 — 고객이 다른 모델을 고르거나 말로 답할 수 있게.
  const unavailable=r?.modelProposal?.status==='open'&&!proposed?{id:'',unavailable:true,name:'',line:'',image:'',note:r.modelProposal.note||'',key:`unavailable:${r.modelProposal.at||''}`,looks:false}:null;
  const proposal=proposed?{...proposed,note:r.modelProposal.note||'',key:`${proposed.id}:${r.modelProposal.at||''}`,...(proposalLooks?{looks:true,look:(look=>({outfit:look.outfit,hair:look.hair}))(answers.models?.[0]===proposed.id?lookOf(proposed.id,answers):lookOf(''))}:{})}:unavailable,direction=directionModel(p);
  // 방 무대 · 지난 결정 줄(2판 ①, 11-24): 고른 모델(서버 고름 → 받아들인 제안 → 의뢰 기록 — castingOf), 판마다 어디까지 왔는지, 결제 상태,
  // 사진 상품 결제 차례의 확인한 첫 장. 무대는 이 값으로 고른 모델의 띠 · 첫 장을 건다.
  const casting=castingOf(r,p?.studio?.strategy?.data?.castingSelection),chosen=casting.kind==='catalog'?modelCard(casting.modelId):null;
  const firstShot=answers.package==='photo'&&state==='pay'?draftModel(p)?.cuts?.[0]?.src||'':'';
  return {
    // reopened면 글이 갈린다. hasPreview: 그동안에도 받은 시안은 단계 막대에서 열린다. pastPreview: 그 시안이 고치기 전 판이라 첫 화면에 걸지 않고 「받은 시안 보기」로 연다.
    state,stage:roomStage(state),reopened,hasPreview:previews(p).length>0,pastPreview:previewSuperseded(p),photo:answers.package==='photo',options:r?.directionProposal?.options?.length||0,title:p?.title||'',number:r?.number||'',manager:p?.ownerName||t('PULSE 담당자'),hasRound:!!lastRound(r),lastKind:lastRound(r)?.kind||'',
    brief:r?roomBrief(r,answers,p?.seat?.state==='queue'):[],
    files,others,proposal,direction,asks:(r?.asks||[]).filter(ask=>ask.status==='open'),answered:(r?.asks||[]).filter(ask=>ask.status==='answered'),canEdit:!!r&&r.status!=='confirmed',
    draft:['script','images','revise','prepare-images'].includes(state)?draftModel(p):null,film:screenFilm(p,state),...(shots.length?{shots}:{}),
    // 메일 알림이 실제로 나갈 때만 가린 주소(서버가 정함). 꺼져 있으면 화면에 메일 말이 없다.
    mail:p?.mail?.mailOn&&typeof p.mail.mailTo==='string'?p.mail.mailTo:'',
    // 메일이 나가는 순간(서버가 알림 — 판 4의 여덟 순간). 옛 서버는 목록이 없어 11-07의 네 순간으로 본다.
    moments:Array.isArray(p?.mail?.moments)?p.mail.moments:['direction_proposed','draft_ready','preview_ready','final_ready'],
    pay:['pay','prepare-images'].includes(state)||payPhase(r,seatOf(p))==='open'?payModel(p):null,
    // 고객 전용 인물(판 3): 서버 손님 보기 project.persona가 있을 때만(없으면 null — 고객 방은 판 3 전 그대로).
    persona:personaModel(p),
    // 90일 시계로 지운 인물(판 4 설계 11-6): 서버가 지운 날만 싣는다(인물 · 그림 없음). 살아 있는 인물이 있으면 서버가 싣지 않는다.
    personaRemoved:p?.personaRemoved&&typeof p.personaRemoved.at==='string'?{at:p.personaRemoved.at}:null,
    // 작업 소식(운영 조각 4): 저희 차례 큰 그림 칸에 띄울 최근 소식 그림(없으면 null — 예시 그림 그대로).
    news:roomNews(p,state),
    // 제작 세부 단계 띠(12-18): 제작 중일 때만(아니면 null).
    make:makeModel(p,state),
    // 방의 문(12-25, room-door.mjs): 기기 기억의 열쇠(프로젝트 id), 컷 진행, 접수한 날의 초안, 마지막에 거는 장면.
    projectId:typeof p?.id==='string'?p.id:'',gifts:['deliver','done'].includes(state)?giftBox(p):[],got:['deliver','done'].includes(state)?arrival(p):null,keepFile:['deliver','done'].includes(state)?ownKeep(p):null,board:cutBoard(p,state),sketch:sketchOf(answers),scene:chosen?chosen.scene||`./assets/request/model-scene-${chosen.id.toLowerCase()}.webp`:'./assets/request/draft-scene-gallery.webp',
    // 낮 판(11-20): 방 첫 화면의 담당자 한마디와 받으실 날(없으면 null — 그 줄을 그리지 않는다).
    word:roomWord(p,state),due:roomDue(p,state),reply:firstReply(p,state),
    addons:addonRequests(p),canAddon:canRequestAddon(p),addonPicks:addonPicks(answers),storeUrl:typeof answers.pageUrl==='string'?answers.pageUrl:'',
    // 크몽 결제(12-07): kmong은 확인한 크몽 결제, prepaid는 그중 크몽에서 먼저 결제하고 들어온 주문.
    kmong:kmongPaid(r),prepaid:kmongPrepaid(r),
    // 작품 소개 공개 동의(12-07): 'allow' · 'decline' · ''(아직). 이 칸을 모르는 옛 서버는 null — 끝맺음 카드가 고르는 단추를 그리지 않는다.
    portfolio:typeof p?.closeout?.portfolioConsent==='string'?p.closeout.portfolioConsent:null,
    // 후기(12-25): 받으셨다고 했고 아직 안 남기셨으면 끝맺음 카드에 한 줄이 선다. 후기 창을 「나중에 할게요」로 닫아도 이 방에서 다시 찾는다.
    askReview:!!p?.closeout?.receipt&&p.closeout.canReview===true&&!p.closeout.review,
    // 보관 기한(12-18): 서버가 날짜를 약속한 납품만(결제 확인 · 의뢰서 없는 옛 방). 꾸러미가 선 방은 끝맺음 카드의 실습 줄을 그리지 않는다(꾸러미 칸에 같은 줄이 있다).
    keepDay:keepDay(p?.closeout?.keepUntil),bonus:p?.studio?.bonus?.state==='posted',
    // 납품 완료 카드의 매체별 안내(GA5): 패키지와 실제로 받은 최종 파일 이름만 싣는다 — 받지 않은 비율 · 클린본을 올리라고 하지 않게.
    // 지금 보일 최종본(shownFinals)으로 본다(카본 B 12-17): 시안 없이 최종본만 올린 옛 방은 지금 묶음이 비어, 받은 가로 파일 대신 세로 안내가 나왔다.
    pkg:answers.package||'',finals:shownFinals(p).map(version=>typeof version.label==='string'?version.label:''),
    // 이번 납품에 자막 없는 판이 실제로 있는지(195 검수 GC6): 납품 준비가 최종본에 남긴 파일 종류(-clean)로 본다. 상품 이름만으로 단정하지 않는다.
    clean:shownFinals(p).some(version=>/-clean$/.test(String(version?.requirementId||''))),
    // 내 제품 광고 진단서 1장(12-07): 서버가 접수 때 만든 1차판 · 담당자가 올린 정밀판. 꼴이 어긋나면 null.
    audit:auditModel(r),
    chosen,rounds:reopened&&reopenedRounds(r,state)||roundsOf(r,state),payStatus:r?.payment?.status||'',...(state==='review'?{review:reviewPhase(p)}:{}),...(firstShot?{firstShot}:{}),
  };
}
// 진단서(12-07): 강점 셋 · 조심할 표현 다섯 · 첫 3초 셋. 서버가 다듬어 싣지만 화면도 꼴을 한 번 더 본다(문자열만, 길이 상한).
const HOOK_TYPES=['empathy','visual','twist'];
const cap=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
export function auditModel(r){
  const card=r?.auditCard;if(!card||typeof card!=='object'||Array.isArray(card))return null;
  const list=value=>Array.isArray(value)?value:[];
  const strengths=list(card.strengths).map(item=>cap(item,160)).filter(Boolean).slice(0,3);
  const risks=list(card.risks).map(item=>({word:cap(item?.word,40),why:cap(item?.why,200),suggest:cap(item?.suggest,200)})).filter(item=>item.word).slice(0,5);
  // 첫 3초는 영상의 이야기다 — 사진 의뢰의 진단서에는 강점과 조심할 표현만 싣는다.
  const hooks=(r.answers?.package==='photo'?[]:list(card.hooks)).map((item,i)=>({type:HOOK_TYPES.includes(item?.type)?item.type:HOOK_TYPES[i]||'empathy',line:cap(item?.line,200)})).filter(item=>item.line).slice(0,3);
  if(!strengths.length&&!risks.length&&!hooks.length)return null;
  return {strengths,risks,hooks,ai:card.source==='ai',manual:card.source==='ai'&&card.manual===true,note:cap(card.fetchNote,200)};
}
// 판마다 어디까지 왔는지(지난 결정 줄): next(다음) · writing(만드는 중) · new(도착) · sent(의견 보냄) · done(확인함) · with(글 콘티를 따로 보내지 않고 장면 이미지 판에 함께 실은 방).
// 장면 이미지 판이 왔다고 글 콘티를 확인한 것은 아니다 — 손님이 실제로 확인한 판이 있을 때만 done(12-19 리허설). 의견을 보낸 글 콘티는 그 의견을 반영한 장면 이미지 판을 확인한 때 함께 done이다.
// open은 그 판이 마지막 판이라 1차안 화면이 그 판을 보여 줄 수 있는지다(draftModel은 마지막 판만 준다 — 장면 이미지 판이 온 뒤의 글 콘티는 열 판이 없다).
function roundsOf(r,state){
  const rounds=r?.rounds||[],last=rounds.at(-1)||null,script=rounds.filter(item=>item.kind==='script').at(-1)||null,images=rounds.filter(item=>item.kind==='images').at(-1)||null;
  const at=(round,writing)=>round?(round.approvedAt?'done':round.feedbackAt?'sent':'new'):writing?'writing':'next';
  const scripted=rounds.some(item=>item.kind==='script'&&item.approvedAt)||script?.feedbackAt&&images?.approvedAt?'done':script?.feedbackAt?'sent':'with';
  return {script:{at:images?scripted:at(script,state==='prepare'),open:!!script&&last===script},images:{at:at(images,state==='prepare-images'||state==='prepare'&&r?.answers?.package==='photo'),open:!!images&&last===images}};
}
// 제작을 승인한 뒤 글 콘티부터 고쳐 보낸 방(12-19): 앞서 온 장면 이미지 판이 아니라 고친 글 콘티의 자리를 말한다. 장면 이미지는 그 글을 확인한 뒤에 다시 온다.
function reopenedRounds(r,state){
  const round=lastRound(r);
  if(round?.kind==='script')return {script:{at:round.approvedAt?'done':round.feedbackAt?'sent':'new',open:true},images:{at:state==='prepare-images'?'fixing':'next',open:false}};
  // 고친 글 콘티를 확인하기 전에 장면 이미지가 곧바로 왔으면, 앞서 확인한 글 콘티가 아니라 그 고친 글 콘티의 자리를 말한다.
  const script=(r?.rounds||[]).findLast(item=>item.kind==='script');
  if(!script||script.approvedAt||!(script.round>r.approvedRound))return null;
  const now=roundsOf(r,state);return {...now,script:{...now.script,at:script.feedbackAt?'sent':'with'}};
}
// 결제 안내 카드(판 4): 값 · 받으실 날 · 수정 · 접수 번호 · 결제 상태. 값은 결제 요청에 적힌 값, 없으면 고른 방향의 값, 없으면 패키지 값.
// 12-03 결제 카드: 결제 단계(phase)와 담당자의 결제 안내(guide — 서버가 열린 요청일 때만 손님 보기에 내린다)를 함께 싣는다.
export function payModel(p){
  const r=requestOf(p);if(!r)return null;
  const a=r.answers||{},pkg=pkgOf(a),pay=r.payment||null,d=r.directionProposal;
  const amount=Number.isSafeInteger(pay?.amount)?pay.amount:Number.isSafeInteger(d?.price)?d.price:pkg?Math.round(pkg.price*10000):null;
  const requested=Date.parse(pay?.requestedAt||''),said=payGuideParts(pay?.guide);
  // seat(운영 조각 6-B): 담당자가 확인했고 결제 전인데 제작 자리가 모자랄 때만 서버가 싣는다 — 결제 카드에 「결제 안내는 ○일쯤」 한 줄.
  const seat=p?.seat?.state==='queue'?{noticeDay:longDay(p.seat.noticeDate)}:null;
  // 줄마다 복사할 값(12-24): 열린 안내에서 계좌번호를 하나로 고를 수 있을 때만. notice는 「입금했어요」로 알린 때이고, 단추는 서버가 받을 수 있을 때(paymentNotice)만 선다.
  const phase=payPhase(r,!!seat),account=phase==='open'?payAccountRow(said.text):null,told=phase==='open'?pay.notice:null,toldAt=Date.parse(told?.at||'');
  return {status:pay?.status||'',kmong:kmongPaid(r),phase,guide:said.text,card:said.card,amount,account,canNotice:!!account&&r.paymentNotice===true,
    notice:Number.isFinite(toldAt)?{current:told.current===true,at:told.at,amount:Number.isSafeInteger(told.amount)?told.amount:null}:null,requestedDay:Number.isFinite(requested)?longDay(new Date(requested+9*3600000).toISOString().slice(0,10)):'',price:amount?won(amount):'',days:pkg?.days||null,revisions:d?.revisions??pkg?.revisions??null,number:r.number||'',photo:a.package==='photo',seat};
}
// 방향 제안(영상 전 확인 1/3)을 화면 자료로. 그림 · 견본은 손님 보기의 자산 주소, 값 · 기간은 제안에 적힌 것(손님이 실제로 내는 값 · 정한 날).
const assetById=(p,id)=>(p?.studio?.assets||[]).find(asset=>asset.id===id);
// 값: 한국어는 만 원으로 떨어지면 「39만원」, 10만 원 아래의 천 원 단위는 「1.5만원」, 그 밖은 원 단위 그대로 「395,000원」 · 「395,500원」
// (만 원으로 반올림하지 않는다 — 395,000원이 「40만원」으로 보였다). 다른 언어는 늘 원화 그대로(request-data price — 「KRW 395,500」).
// 「원」이 붙는 갈래는 한국어 화면에서만 돈다(번역하지 않는다).
// 보내실 금액은 통장에 찍히는 그대로 적는다(「29만원」이 아니라 「290,000원」).
export const wonExact=value=>locale()==='ko'?`${Number(value).toLocaleString('ko-KR')}원`:`KRW ${Number(value).toLocaleString('en-US')}`; // i18n-skip
const won=value=>locale()!=='ko'||value>=10000&&(value%10000===0||value<100000&&value%1000===0)?price(value/10000):`${Number(value).toLocaleString('ko-KR')}원`; // i18n-skip
// 「11월 17일」 · 영어 「Nov 17」(사전이 {mon}을 쓴다).
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// 보관 기한 날짜(12-18): 1년 뒤라 해까지 쓴다(「2027년 12월 18일」 · 「Dec 18, 2027」). 읽을 수 없는 날은 빈 글자 — 그때는 날짜 없는 문장을 쓴다.
// 달력에 있는 날만 그린다(2월 29일 · 0일 같은 날은 빈칸 — 구현 검수 GB4).
export const keepDay=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!m)return '';const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),day=new Date(Date.UTC(y,mo-1,d));return day.getUTCFullYear()===y&&day.getUTCMonth()===mo-1&&day.getUTCDate()===d?t('{y}년 {m}월 {d}일',{y,m:mo,d,mon:MONTHS[mo-1]}):'';};
const longDay=day=>{const [y,m,d]=String(day||'').split('-').map(Number);return y?t('{m}월 {d}일',{m,d,mon:MONTHS[m-1]||''}):'';};
export function directionModel(p){
  const r=requestOf(p),d=r?.directionProposal;if(!d)return null;
  const a=r.answers||{},pkg=PACKAGES.find(item=>item.id===a.package);
  const options=d.options.map((option,i)=>({id:option.id,no:String(i+1).padStart(2,'0'),name:option.name,sentence:option.sentence,flow:option.flow,why:option.why||'',recommended:!!option.recommended,src:assetUrl(assetById(p,option.assetId)),film:option.filmAssetId?assetUrl(assetById(p,option.filmAssetId)):'',filmNote:option.filmNote||'',workId:option.workId||''}));
  const chosen=options.find(option=>option.id===d.chosenId)||null,canPick=['open','chosen'].includes(d.status)&&!lastRound(r);
  // 옷 · 머리(11-10, 설계 4-1): 이 서버가 받는다고 알리고(castingLooks) 카탈로그 모델로 가는 방향을 고를 수 있을 때만 줄을 그린다.
  // 맞춤 인물 요청 · 전용 인물은 줄이 없다. 처음 값(look)은 같은 모델로 앞서 고른 값 — 의뢰 기록(answers)에서 읽어
  // 다시 보낸 제안(2회차)에서도 「맡김」으로 지워지지 않는다. 모델이 다르면 맡김. picked는 그때 고른 값의 기록(고른 카드가 읽는다).
  const casting=castingOf(r,p?.studio?.strategy?.data?.castingSelection),persona=['custom','persona'].includes(a.modelChoice)||casting.kind==='persona';
  // 처음 모델(2판 ②, 설계 「처음 값」): 서버에 남은 고름(castingOf — 고른 · 받아들인 모델)이 카탈로그 모델이면 그것, 없으면 제안 모델. 모델 없이 보낸 제안에는 없다.
  // 제안 모델이 지금 카탈로그 밖(지운 모델)이면 처음 값으로 세우지 않는다 — 비워 두면 서버가 모델 없이 받는다.
  const startModel=d.modelId?(casting.kind==='catalog'&&modelCard(casting.modelId)?casting.modelId:modelCard(d.modelId)?d.modelId:''):'';
  // 줄을 그릴 수 있는 제안인지만 본다(카본 b C1). 모델마다 옷 · 머리 사진이 있는지는 화면이 지금 모델로 가린다 — 제안 모델에 사진이 없어도 처음 모델 · 바꾼 모델에 있으면 연다.
  const looks=!!r.castingLooks&&!!d.modelId&&canPick&&!persona;
  // 옷 · 머리의 처음 값은 처음 모델로 앞서 정한 값 — 제작 설계(castingSelection)가 그 모델이면 그 값, 아니면 의뢰 기록(같은 모델일 때만), 둘 다 아니면 맡김.
  // 1차안(draftModel)과 같은 순서라, 직원이 제작 설계에서 바꾼 옷 · 머리를 「추천대로 맡기기」가 빈 값으로 덮지 않는다(카본 C1).
  const selection=p?.studio?.strategy?.data?.castingSelection;
  const look=looks&&modelLooks(startModel)?lookOf(startModel,selection?.modelId===startModel?selection:a.models?.[0]===startModel?a:{}):lookOf('');
  const picked=d.modelId&&d.look&&modelLooks(d.modelId)?lookOf(d.modelId,d.look):null;
  // 결제를 확인하면 그때 정한 날 하나만 보인다(요약, 자동 답, 메일과 같은 날). 제안에 적은 날은 그 뒤로 쓰지 않는다. 두 날이 함께 서면 손님이 어느 날에 받는지 모른다(12-26 검수).
  const fixedDue=r.payment?.status==='confirmed'?r.payment.dueDate||'':'';
  return {round:d.round,status:d.status,lead:d.lead||'',options,chosen,note:d.answer||'',model:d.modelId?modelCard(d.modelId):null,noModel:!d.modelId,kind:a.kind||'',ratio:ratioOf(a),
    // 날을 비워 보낸 제안은 「결제한 날부터 N일」이다(undated: 그 칸은 글이 길어 너비를 달리 나눈다). 자리 한 줄은 보내는 순간에 굳힌 값(seat 'queue', 운영 조각 6-B)만 읽는다.
    price:won(d.price),due:fixedDue?longDay(fixedDue):d.dueDate?longDay(d.dueDate):pkg?.days?t('결제한 날부터 {days}일',{days:pkg.days}):'',dueDate:fixedDue||d.dueDate||'',undated:!fixedDue&&!d.dueDate&&!!pkg?.days,seatNote:!fixedDue&&!d.dueDate&&d.seat==='queue'&&p?.seat?.state==='queue',revisions:d.revisions,title:p?.title||'',line:[pkg?t(pkg.label):'',channelText({channels:a.channels||[]})].filter(Boolean).join(', '),gets:pkg?.gets||'',photo:!!pkg?.photo,
    canPick,last:d.round>=2,looks,look:{outfit:look.outfit,hair:look.hair},picked,startModel,kmong:kmongPaid(r),paid:r.payment?.status==='confirmed',
    // 전용 인물(판 3)로 가는 의뢰: 무대 · 아이콘 줄에 그 인물의 기준 얼굴(없으면 null — 보는 방향의 그림).
    persona:casting.kind==='persona'?personaFace(p,casting.personaRef):null};
}
export function draftModel(p){
  const st=p?.studio||{},r=requestOf(p),round=lastRound(r);
  if(!round)return null;
  // 1차안 대표 검수(12-18): 보낸 판은 그 순간의 장면 사본(title이 있는 칸)을 그린다. 사본이 없는 옛 판만 지금 장면을 찾는다.
  const scenes=round.scenes.map(ref=>typeof ref?.title==='string'?ref:(st.scenes||[]).find(scene=>scene.id===ref.id)).filter(Boolean);
  if(!scenes.length)return null;
  const casting=castingOf(r,st.strategy?.data?.castingSelection),modelId=casting.modelId;
  const assetSrc=scene=>scene.assetId?assetUrl((st.assets||[]).find(asset=>asset.id===scene.assetId)):'';
  // 전용 인물이 붙은 프로젝트(판 3 — 이번 광고 사용을 확인한 뒤)는 모델 칸 대신 그 인물의 기준 얼굴. 없으면 키가 없다(판 3 전 모양).
  const persona=casting.kind==='persona'?personaFace(p,casting.personaRef):null;
  // 옷 · 머리(11-10): 정본(제작 설계)이 이 모델이면 그 값, 아니면 의뢰 기록(같은 모델일 때만). 고른 것이 있거나 방향을 고른 의뢰일 때만 한 줄을 둔다
  // (방향 화면이 없던 사진 상품에 「맡김」만 보이지 않게). 없으면 키가 없다(전 판 모양).
  const selection=st.strategy?.data?.castingSelection,answers=r.answers||{};
  const look=r.castingLooks&&casting.kind==='catalog'&&modelCard(modelId)?lookOf(modelId,selection?.modelId===modelId?selection:answers.models?.[0]===modelId?answers:{}):null;
  const showLook=!!look&&(!!(look.outfit||look.hair)||!!r.directionProposal);
  // 잠긴 판의 컷마다 보낸 표시(2판 ③, 설계 「잠긴 판」): 의견을 보낸 판은 그 판에 손님이 남긴 컷 의견(손님 보기 sceneReviews — 판 번호 · 고칠 곳 · 글)을,
  // 확인을 마친 판은 의견이 없는 컷을 「좋아요」로 둔다. 아직 열린 판에는 없다(그 판의 반응은 화면이 쥔다).
  const reviews=round.feedbackAt||round.approvedAt?(st.sceneReviews||[]).filter(review=>review?.author==='customer'&&review.round===round.round):[];
  const sentOf=scene=>{if(!round.feedbackAt&&!round.approvedAt)return null;const mine=reviews.filter(review=>review.sceneId===scene.id),last=mine.at(-1);return last?{react:last.status==='changes'?'fix':'ok',note:mine.map(review=>String(review.text||'')).filter(Boolean).join('\n')}:round.approvedAt?{react:'ok',note:''}:null;}; // 긴 의견은 나뉘어 갔다(point-note.mjs noteParts): 이어서 보인다
  // 1차안 꾸러미(12-18 룩 보드 · 가편집 소리): 대표가 승인한 판에 굳힌 칸. 룩 보드는 board로 싣는다(look은 위의 모델 옷 · 머리가 쓴다).
  // 손님 보기 자산에 있는 것만 그리고, 사진 상품은 소리를 그리지 않는다. 잠긴 판의 칸마다 보낸 표시는 판의 parts(없으면 확인을 마친 판은 「좋아요」).
  const assetOf=id=>(st.assets||[]).find(asset=>asset.id===id),partSent=part=>{if(!round.feedbackAt&&!round.approvedAt)return null;const last=(Array.isArray(round.parts)?round.parts:[]).find(value=>value?.part===part);return last?{react:last.status==='changes'?'fix':'ok',note:String(last.text||'')}:round.approvedAt?{react:'ok',note:''}:null;};
  const items=(Array.isArray(round.look)?round.look:[]).map(item=>({id:String(item?.id||''),aspect:LOOK_ASPECTS.includes(item?.aspect)?item.aspect:'mood',note:typeof item?.note==='string'?item.note:'',src:assetUrl(assetOf(item?.assetId))})).filter(item=>item.src);
  const soundSrc=round.sound&&r.answers?.package!=='photo'?assetUrl(assetOf(round.sound.assetId)):'';
  const board=items.length?{items,...(partSent('look')?{sent:partSent('look')}:{})}:null,sound=soundSrc?{src:soundSrc,note:typeof round.sound.note==='string'?round.sound.note:'',...(partSent('sound')?{sent:partSent('sound')}:{})}:null;
  return {round:round.round,kind:round.kind,oneLine:round.oneLine,note:round.note||'',approved:!!round.approvedAt,feedbackAt:round.feedbackAt||'',...(r.answers?.package==='photo'&&round.kind==='images'?{photo:true}:{}),model:modelCard(modelId),...(persona?{persona}:{}),...(showLook?{look}:{}),...(board?{board}:{}),...(sound?{sound}:{}),ratio:ratioOf({channels:r.answers?.channels||[]}),
    cuts:scenes.map(scene=>({id:scene.id,revision:scene.revision,seconds:Number(scene.duration)||3,what:scene.description||scene.title||'',say:scene.narration||'',text:scene.screenText||'',src:round.kind==='images'?scene.media?.url||assetSrc(scene)||scene.imageUrl||'':'',...(sentOf(scene)?{sent:sentOf(scene)}:{})}))};
}
// ── 작업 소식(운영 조각 4 · 설계 S1) ──
// 서버가 손님 보기에 내리는 것은 올린 소식뿐이다({id, at, stage?, text, assets} — 서버 허용 목록). 그림 id는 손님 보기 자산 목록에서 주소를 찾고, 그림이 아닌 것 · 없는 것은 뺀다.
// media(12-18): 그림과 클립을 붙인 차례대로 {src, kind:'image'|'video'}. pictures는 그림만(옛 자리 — 큰 그림 칸 · 일지 미리 보기가 쓴다). step은 제작 소식의 세부 단계(서버가 상품에 맞을 때만 싣는다).
export function progressLines(p){
  const list=Array.isArray(requestOf(p)?.progress)?requestOf(p).progress:[];
  const mediaOf=item=>(Array.isArray(item.assets)?item.assets:[]).map(id=>assetById(p,id)).filter(asset=>/^(?:image|video)\//.test(asset?.mimeType||'')&&assetUrl(asset)).slice(0,4).map(asset=>({src:assetUrl(asset),kind:asset.mimeType.startsWith('video/')?'video':'image'}));
  return list.filter(item=>item&&typeof item.id==='string'&&typeof item.text==='string'&&Number.isFinite(Date.parse(item.at||''))).map(item=>{const media=mediaOf(item);return {id:item.id,at:item.at,stage:typeof item.stage==='string'?item.stage:'',...(item.stage==='make'&&typeof item.step==='string'&&item.step?{step:item.step}:{}),text:item.text,media,pictures:media.filter(m=>m.kind==='image').map(m=>m.src)};}).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
// ── 제작 세부 단계(12-18 제작 과정 공유 설계 3절) ──
// 서버 짝은 pulse-room-facts.mjs MAKE_STEPS다 — pulse-make-steps-screen.test.mjs가 두 목록이 글자까지 같은지 견준다. 글은 한국어 원문(k)으로 두고 그리는 자리에서 옮긴다. id는 저장 값이다.
const makeStep=(id,name,text)=>Object.freeze({id,name,text});
export const MAKE_STEPS=Object.freeze({
  film:Object.freeze([
    makeStep('sound',k('목소리와 음악'),k('광고의 목소리와 음악을 먼저 만들어요. 컷은 이 박자에 맞춰요.')),
    makeStep('cuts',k('컷 만들기'),k('확인하신 장면 이미지를 움직이는 컷으로 만들어요.')),
    makeStep('check',k('내부 검수'),k('만든 컷을 저희가 먼저 한 컷씩 보며 움직임과 얼굴, 화면 글자를 확인해요.')),
    makeStep('words',k('대사와 자막'),k('대사 길이와 자막 줄을 영상 박자에 맞춰 다듬어요.')),
    makeStep('polish',k('완성본 보강'),k('이어 붙인 첫 완성본에서 모자란 컷을 다시 만들고 색과 소리를 맞춰요.')),
    makeStep('final',k('마지막 확인'),k('보내 드리기 전에 처음부터 끝까지 한 번 더 봐요.')),
  ]),
  photo:Object.freeze([
    makeStep('shots',k('나머지 장 만들기'),k('확인하신 첫 장과 같은 결로 나머지 장을 만들어요.')),
    makeStep('check',k('내부 검수'),k('만든 사진을 한 장씩 보며 얼굴과 손, 제품 모양을 확인해요.')),
    makeStep('polish',k('보정과 다듬기'),k('색과 빛을 맞추고 올릴 곳에 맞는 크기로 다듬어요.')),
    makeStep('final',k('마지막 확인'),k('보내 드리기 전에 모든 사진을 한 번 더 봐요.')),
  ]),
});
export const makeStepsOf=photo=>MAKE_STEPS[photo?'photo':'film'];
// 지금 세부 단계의 순번: 기록이 없거나 모르는 id면 첫 칸(서버 makeStepOf와 같은 규칙).
export function makeStepIndex(r){const at=makeStepsOf(r?.answers?.package==='photo').findIndex(item=>item.id===r?.make?.step);return at<0?0:at;}
// 손님 방 제작 띠(제작 중일 때만, 아니면 null): 칸마다 이름 · 한 문장 · 지난 칸 · 지금 칸 · 다음 칸, 앞으로 떠난 때(doneAt), 그 칸에 올린 소식의 그림과 클립(media — 올린 때 순서).
// doneAt은 지금 칸보다 앞 칸에만, 그 칸을 앞으로 떠난 때다(trail.from — 잘못 넘겼다가 되돌린 칸이 「마쳤어요」로 보이지 않게, 설계 검수 CA1). 목록으로 건너뛴 칸은 때가 없다.
// 자국을 순서대로 되짚는다: 앞으로 떠나면 떠난 칸에 때를 적고 건너뛴 칸의 때는 지우며, 뒤로 돌아가면 돌아간 칸부터 떠난 칸 앞까지의 때를 지운다
// (되돌린 뒤 목록으로 건너뛴 칸에 되돌리기 전의 옛 때가 다시 나오지 않게, 구현 검수 A5).
// notes: 그 칸에 올린 소식(글만 올린 소식 포함 — 「목소리와 음악」처럼 그림 없이 글로 알리는 칸이 비어 보이지 않게, 카본 설계 검수 A7).
// at: 지금 칸으로 온 때(기록이 없으면 빈 값). key: 지금 칸이 바뀌면 달라지는 값. project: 「앞으로 넘어갔는지」를 기기에 기억하는 열쇠(그 방의 id).
export function makeModel(p,state=roomState(p)){
  if(state!=='make')return null;
  const r=requestOf(p),photo=r?.answers?.package==='photo',steps=makeStepsOf(photo),now=makeStepIndex(r),order=id=>steps.findIndex(item=>item.id===id);
  const trail=(Array.isArray(r?.make?.trail)?r.make.trail:[]).filter(entry=>entry&&typeof entry.step==='string'&&Number.isFinite(Date.parse(entry.at||'')));
  const left=new Map();
  for(const entry of trail){const a=order(entry.from),b=order(entry.step);if(a<0||b<0||a===b)continue;if(b>a){left.set(entry.from,entry.at);for(let k=a+1;k<b;k++)left.delete(steps[k].id);}else for(let k=b;k<a;k++)left.delete(steps[k].id);}
  const doneAt=(id,i)=>i<now?left.get(id)||'':'';
  const lines=progressLines(p).filter(line=>line.stage==='make'&&line.step);
  return {photo,now,project:typeof p?.id==='string'?p.id:'',at:typeof r?.make?.at==='string'&&Number.isFinite(Date.parse(r.make.at))?r.make.at:'',key:`${steps[now].id}:${r?.make?.at||''}`,
    steps:steps.map((item,i)=>({id:item.id,no:String(i+1).padStart(2,'0'),name:item.name,text:item.text,state:i<now?'done':i===now?'now':'next',doneAt:doneAt(item.id,i),
      notes:lines.filter(line=>line.step===item.id).map(line=>({id:line.id,at:line.at,text:line.text})),
      media:lines.filter(line=>line.step===item.id).flatMap(line=>line.media.map(media=>({...media,newsId:line.id,at:line.at,text:line.text})))}))};
}
// 문의에 붙인 사진(운영 조각 8-B): 글이 가리키는 사진 가운데 이 화면이 받은 그림만, 넷까지.
export const messagePictures=(p,m)=>(Array.isArray(m?.photos)?m.photos:[]).map(id=>assetById(p,id)).filter(asset=>asset?.mimeType?.startsWith('image/')&&assetUrl(asset)).slice(0,4).map(asset=>assetUrl(asset));
// 차례가 저희에게 넘어온 때: 손님이 마지막으로 넘겨준 일(보냄 · 답 · 고름 · 의견 · 확인)과 결제 확인 가운데 가장 늦은 때. 못 읽으면 null.
function turnSince(r){
  const d=r?.directionProposal,times=[r?.submittedAt,r?.approvedAt,r?.payment?.confirmedAt,r?.modelProposal?.answeredAt,d?.answeredAt,d?.prior?.answeredAt,...(r?.asks||[]).map(ask=>ask.answeredAt),...(r?.rounds||[]).flatMap(round=>[round.feedbackAt,round.approvedAt])].map(value=>Date.parse(value||'')).filter(Number.isFinite);
  return times.length?Math.max(...times):null;
}
// 저희 차례 큰 그림 칸: 차례가 넘어온 뒤에 올린 소식 가운데 그림이 있는 가장 최근 것(손님이 넘겨준 일 앞의 소식이 그 뒤 화면에 남지 않게 — 의뢰서 확인은 직원 동작이라
// 차례를 넘기지 않아, 확인 중에 올린 소식은 1차안 준비 화면에도 남는다). 손님 차례 · 끝이면 null. 맞춤 인물 카드가 「지금 차례」면 그리는 쪽이 빼낸다(film-views roomView).
export function roomNews(p,state=roomState(p)){
  if(turnOf(p,state)!=='us')return null;
  // 클립만 붙인 소식도 건다(12-18 — 카본 설계 검수 A8): media는 그림과 클립, pictures는 그림만(옛 자리).
  const since=turnSince(requestOf(p)),item=progressLines(p).filter(line=>line.media.length&&(since===null||Date.parse(line.at)>=since)).at(-1);
  return item?{id:item.id,at:item.at,pictures:item.pictures,media:item.media}:null;
}
// 담당자 한마디(낮 판 · 11-20): 저희 차례에, 차례가 넘어온 뒤 올린 소식 가운데 가장 최근 것의 글. 그림이 없는 소식도 고른다. 손님 차례 · 끝이면 null.
// 서버가 손님 보기에 내린 소식만 읽는다(progressLines — 올린 소식의 id · at · text). 전문과 그림은 일지의 그 줄에 그대로 있다.
export function roomWord(p,state=roomState(p)){
  if(turnOf(p,state)!=='us')return null;
  const since=turnSince(requestOf(p)),item=progressLines(p).filter(line=>line.text.trim()&&(since===null||Date.parse(line.at)>=since)).at(-1);
  return item?{id:item.id,at:item.at,text:item.text.trim()}:null;
}
// 받으실 날(낮 판 · 11-20): 결제를 확인하며 정한 날(payment.dueDate)만 — 날짜를 약속하지 않은 손님에게는 없다. 납품 · 끝과 지난 날은 싣지 않는다
// (지난 약속을 방 첫 화면에 크게 두지 않는다 — 아래 의뢰서 요약의 줄은 그대로). 남은 날(left)은 저희 차례에만, 한국 날짜로 센다.
// 첫 답이 오는 때(12-25): 손님께 말씀드린 약속(request-data RESPONSE_TIME — 평일 오전 10시부터 저녁 7시 사이 두 시간 안)을 접수한 때부터 실제 시각으로 셈한다.
// 근무 시간이 두 시간이 안 남았으면 남은 만큼을 다음 근무일 아침에 잇고, 정각이나 30분으로 올려 말한다. 이미 답이 갔거나 그때가 지났으면 null이다(지난 약속을 화면에 남겨 두지 않는다).
// 쉬는 날은 관공서 공휴일과 대체공휴일(2027년까지). 그 뒤는 토 · 일만 뺀다.
const DAYS_OFF=new Set(['2026-12-25','2027-01-01','2027-02-08','2027-02-09','2027-03-01','2027-05-03','2027-05-05','2027-05-13','2027-07-19','2027-08-16','2027-09-14','2027-09-15','2027-09-16','2027-10-04','2027-10-11','2027-12-27']);
const OPEN_AT=10*3600000,SHUT_AT=19*3600000,ANSWER_IN=2*3600000,DAY=86400000,KST_OFF=9*3600000;
export function firstReply(p,state=roomState(p),now=Date.now()){
  // 담당자가 먼저 건 말은 무엇이든 첫 답이다(12-25 검수): 되물은 것, 모델이나 방향을 제안한 것, 보내 드린 판, 담당자 한마디. 손님이 답해 다시 저희 차례가 된 방에 「첫 답이 와요」가 되살아나지 않게.
  const r=requestOf(p),from=Date.parse(r?.submittedAt||''),spoke=()=>[...[r.asks||[]].flat(),r.modelProposal,r.directionProposal,...[r.rounds||[]].flat().map(round=>({at:round?.sentAt})),...progressLines(p)].some(item=>Date.parse(item?.at||'')>from);
  if(state!=='check'||!Number.isFinite(from)||humanReplies(p).some(at=>at>from)||spoke())return null;
  const works=day=>{const d=new Date(day);return ![0,6].includes(d.getUTCDay())&&!DAYS_OFF.has(d.toISOString().slice(0,10));};
  let at=from+KST_OFF,left=ANSWER_IN;
  for(let i=0;i<30&&left>0;i++){const day=Math.floor(at/DAY)*DAY,start=Math.max(at,day+OPEN_AT),room=works(day)?day+SHUT_AT-start:0;if(room>=left){at=start+left;left=0;}else{if(room>0)left-=room;at=day+DAY;}}
  if(left>0)return null;const half=30*60000,by=Math.ceil(at/half)*half-KST_OFF;if(by<=now)return null;
  return {by:new Date(by).toISOString(),today:kstDay(by)===kstDay(now)};
}
export function roomDue(p,state=roomState(p),now=Date.now()){
  const pay=requestOf(p)?.payment,date=pay?.status==='confirmed'&&/^\d{4}-\d{2}-\d{2}$/.test(pay.dueDate||'')?pay.dueDate:'';
  if(!date||['deliver','done'].includes(state))return null;
  const today=new Date(now+9*3600000).toISOString().slice(0,10),left=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
  if(!Number.isFinite(left)||left<0)return null;
  return {date,left:turnOf(p,state)==='us'?left:null,changed:!!pay.dueChangedAt};
}
// ── 일지(판 3b) ──
// 담당자가 한 말과 손님이 한 일을 한 줄기로. 손님 보기에 이미 오는 필드만 쓴다(서버 읽음 기록 없음). 그리기는 film-views.mjs journalView.
// 줄 종류: talk(말 — 전문), quote(일감의 말 — 첫 줄만, 정본은 그 일감), event(한 일 — 한 줄). 새 것이 위.
const timeOf=value=>{const t=Date.parse(value||'');return Number.isFinite(t)?t:null;};
// 조사 도우미는 한국어 문장에만 쓴다(다른 언어 사전은 그 자리표를 쓰지 않는다).
const withEul=word=>{const last=String(word).trim().replace(/[^0-9A-Za-z가-힣]+$/,'').slice(-1),code=last.charCodeAt(0);return code>=0xAC00&&code<=0xD7A3&&(code-0xAC00)%28?'을':'를';}; // i18n-skip
// 결제 줄(운영 조각 2): 서버의 paymentTrail(옛 순서 그대로), 없으면(옛 서버) 지금 결제 상태에 남은 때로 — 옛 서버는 다시 요청하면 앞 줄이 사라진다.
// [줄, 결제 카드로 가는가] — 가는 줄은 아직 열린 마지막 요청 하나뿐이다(확인 · 취소된 요청은 갈 곳이 없다). 때를 못 읽는 줄 · 모르는 종류는 뺀다.
// due_changed: 담당자가 확인한 결제의 받으실 날을 고친 줄(운영 조각 6-A) — 서버 paymentTrail에만 있다(옛 서버는 이 줄이 없다).
const PAY_KINDS=['requested','confirmed','cancelled','due_changed'];
// 달력에 있는 날만(「2026-13-40」 같은 깨진 값은 줄을 빼고 — longDay는 꼴만 나눈다).
const realDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)===day;
const DUE_WHY={waiting:()=>t('확인을 기다린 날만큼',null,'due'),scope:()=>t('고칠 범위가 바뀌어서',null,'due'),agreed:()=>t('말씀 나눈 날로',null,'due'),ours:()=>t('저희 쪽 사정으로',null,'due')};
function paymentLines(r){
  const pay=r?.payment&&typeof r.payment==='object'?r.payment:null;
  const trail=Array.isArray(r?.paymentTrail)?r.paymentTrail:[
    // 요청 줄의 값은 그 값이 아직 요청한 값일 때만(확인 때 담당자가 실제 결제액으로 바꿨을 수 있다).
    ...(pay?.requestedAt?[{kind:'requested',at:pay.requestedAt,...(!pay.confirmedAt&&Number.isSafeInteger(pay.amount)?{amount:pay.amount}:{})}]:[]),
    ...(pay?.confirmedAt?[{kind:'confirmed',at:pay.confirmedAt,...(Number.isSafeInteger(pay.amount)?{amount:pay.amount}:{}),...(pay.dueDate?{dueDate:pay.dueDate}:{})}]:[]),
    ...(pay?.status==='cancelled'&&pay.cancelledAt?[{kind:'cancelled',at:pay.cancelledAt}]:[])];
  const lines=trail.filter(entry=>entry&&PAY_KINDS.includes(entry.kind)&&timeOf(entry.at)!==null&&(entry.kind!=='due_changed'||realDay(entry.dueDate)));
  const last=lines.at(-1);
  // 취소 줄이 무엇을 취소했는지는 바로 앞 줄로 안다 — 확인한 결제면 결제 취소(환불), 요청뿐이면 결제 요청 취소(낸 돈이 없다 — 조각 2-A 화면 검수 A2).
  // 받으실 날 고침 줄은 결제 상태를 바꾸지 않으므로 건너뛰고 그 앞 결제 줄을 본다.
  return lines.map((entry,i)=>[entry.kind==='cancelled'?{...entry,paid:lines.slice(0,i).reverse().find(item=>item.kind!=='due_changed')?.kind==='confirmed'}:entry,entry===last&&entry.kind==='requested'&&pay?.status==='requested']);
}
// 줄 글: 값 · 받으실 날이 있으면 붙인다. 이름(담당자)이 앞에 서는 줄이라 영어는 동사로 시작한다(journal 문맥).
const paymentWhat=entry=>{
  // 값은 한 덩어리로 — 휴대폰 영어에서 「KRW」와 숫자 사이가 갈리지 않게 붙는 빈칸(조각 2-A 화면 검수 F5).
  const amount=Number.isSafeInteger(entry.amount)&&entry.amount>0?won(entry.amount).replace(/ /g,' '):'';
  // 고친 안내(12-03 결제 카드 — 열린 요청을 다시 보냄)는 「고쳤어요」로.
  if(entry.kind==='requested')return entry.revised?(amount?t('결제 안내를 고쳤어요({amount})',{amount}):t('결제 안내를 고쳤어요')):amount?t('결제 안내를 남겼어요({amount})',{amount}):t('결제 안내를 남겼어요');
  if(entry.kind==='confirmed')return entry.dueDate&&longDay(entry.dueDate)?t('결제를 확인했어요. 받으실 날은 {date}이에요',{date:longDay(entry.dueDate)}):t('결제를 확인했어요',null,'journal');
  if(entry.kind==='due_changed')return Object.hasOwn(DUE_WHY,entry.reason??'')?t('받으실 날을 {date}로 다시 정했어요. {why}',{date:longDay(entry.dueDate),why:DUE_WHY[entry.reason]()}):t('받으실 날을 {date}로 다시 정했어요',{date:longDay(entry.dueDate)});
  return entry.paid?t('결제를 취소했어요'):t('결제 요청을 취소했어요');
};
// 「이름」 여럿(방향 이름): 한국어는 띄어 잇고, 다른 언어는 그 언어의 목록 꼴로(“A” and “B”).
const quoteList=names=>{const list=names.map(name=>t('「{name}」',{name:String(name)}));return locale()==='ko'||typeof Intl.ListFormat!=='function'?list.join(' '):new Intl.ListFormat(intlLocale(locale()),{type:'conjunction'}).format(list);};
export function journalModel(p){
  const r=requestOf(p),st=p?.studio||{},owner=p?.ownerName||t('PULSE 담당자'),items=[],photo=r?.answers?.package==='photo';
  const add=item=>{items.push({text:'',go:null,...item,t:item.t??timeOf(item.at)});};
  // 줄 글은 문장 하나씩 번역한다. 조사는 한국어 낱말에서 고르고(영어 사전은 쓰지 않는다), 이름은 그 언어로.
  const me=t('나',null,'me'),mname=name=>t(name,null,'model');
  if(r?.submittedAt)add({id:'q:sent',at:r.submittedAt,who:'me',name:me,kind:'event',what:t('의뢰서를 보냈어요')});
  if(r?.confirmedAt)add({id:'q:ok',at:r.confirmedAt,who:'staff',name:r.confirmedBy||owner,kind:'event',what:t('의뢰서를 확인했어요')});
  for(const ask of r?.asks||[])if(ask.status==='answered')add({id:'a:'+ask.id,at:ask.answeredAt||ask.at,who:'me',name:me,kind:'talk',what:t('「{label}」에 답했어요',{label:ask.label}),text:ask.answer||(ask.fileName?t('파일 {name}',{name:ask.fileName}):'')});
  const model=r?.modelProposal,modelName=id=>modelCard(id)?.name||'';
  if(model?.at&&modelName(model.modelId)){
    const name=modelName(model.modelId);
    add(model.note?{id:'o:'+model.at,at:model.at,who:'staff',name:model.by||owner,kind:'quote',what:t('모델 제안: {name}',{name:mname(name)}),text:model.note,go:model.status==='open'?{tab:'overview'}:null}:{id:'o:'+model.at,at:model.at,who:'staff',name:model.by||owner,kind:'event',what:t('모델 {name}{eul} 제안했어요',{name:mname(name),eul:withEul(name)})});
    // 옷 · 머리를 하나라도 골랐으면 정한 줄 끝에 함께 적는다(modelProposal.look — 그때 정한 값, 그 모델이 지금 모델일 때만). 다 맡겼으면 전처럼 이름만.
    if(model.answeredAt&&model.status==='accepted'){const chosen=modelName(r.answers?.models?.[0])||name,look=model.look&&(!r.answers?.models?.[0]||r.answers.models[0]===model.modelId)?lookOf(model.modelId,model.look):null,lookText=look&&(look.outfit||look.hair)?lookLine(look):'';add({id:'o:'+model.at+':ok',at:model.answeredAt,who:'me',name:me,kind:model.answer?'talk':'event',what:lookText?t('모델 {name}{ro} 정했어요. {look}',{name:mname(chosen),ro:withRoOf(chosen),look:lookText}):t('모델 {name}{ro} 정했어요',{name:mname(chosen),ro:withRoOf(chosen)}),text:model.answer||''});}
    if(model.answeredAt&&model.status==='declined')add({id:'o:'+model.at+':no',at:model.answeredAt,who:'me',name:me,kind:'talk',what:t('모델을 말로 알려 드렸어요'),text:model.answer||''});
  }
  const d=r?.directionProposal;
  if(d?.at){
    const atMs=timeOf(d.at),count=d.options?.length||2;
    // 다시 받은 제안이면 앞 판의 답을 둔다. 서버가 그 판의 시각을 내려 주면(판 3c) 1판을 보낸 줄과 답한 줄을 제자리에, 옛 기록(시각 없음)은 이 줄 바로 앞에.
    if(d.prior){
      const sentAt=timeOf(d.prior.at),noAt=timeOf(d.prior.answeredAt),round=String(d.prior.round),list=d.prior.names||[],names=quoteList(list);
      if(sentAt!==null)add({id:'d:'+d.prior.round,at:d.prior.at,who:'staff',name:d.prior.by||owner,kind:'event',what:t('방향 제안 {round}판을 보냈어요',{round})});
      add({id:'d:'+d.prior.round+':no',at:noAt===null?'':d.prior.answeredAt,t:noAt??(atMs===null?null:atMs-1),who:'me',name:me,kind:d.prior.answer?'talk':'event',what:list.length>2?t('방향 제안 {round}판, {names} 모두 아니에요',{round,names}):t('방향 제안 {round}판, {names} 둘 다 아니에요',{round,names}),text:d.prior.answer||''});
    }
    const pickable=['open','chosen'].includes(d.status)&&!lastRound(r);
    // 인용 줄의 이름(「방향 제안」)은 다른 언어에서 「보냈다」는 말이 된다 — 일지 문맥으로 따로 옮긴다.
    // 담당자가 쓴 글이 있을 때만 그 글을 인용한다. 없으면 보냈다는 사실만 적는다: 우리가 만든 문장이 담당자의 말로 보이지 않게(195 핵심 검수 GB5).
    add({id:'d:'+d.round,at:d.at,who:'staff',name:d.by||owner,...(d.lead?{kind:'quote',what:d.round>1?t('방향 제안 {round}판',{round:String(d.round)},'journal'):t('방향 제안',null,'journal'),text:d.lead}:{kind:'event',what:d.round>1?t('방향 제안 {round}판을 보냈어요',{round:String(d.round)}):t('{count}가지 방향을 보내 드렸어요',{count})}),go:pickable?{tab:'pick'}:null});
    const chosen=d.options?.find(option=>option.id===d.chosenId);
    // 옷 · 머리를 하나라도 골랐으면 고른 줄 끝에 함께 적는다(proposal.look — 그때 고른 값). 다 맡겼으면 전처럼 이름만.
    const look=chosen&&d.modelId&&d.look?lookOf(d.modelId,d.look):null,lookText=look&&(look.outfit||look.hair)?lookLine(look):'';
    if(d.answeredAt&&d.status==='declined')add({id:'d:'+d.round+':no',at:d.answeredAt,who:'me',name:me,kind:d.answer?'talk':'event',what:count>2?t('방향 모두 아니에요'):t('방향 둘 다 아니에요'),text:d.answer||''});
    if(d.answeredAt&&chosen&&d.status==='chosen')add({id:'d:'+d.round+':ok',at:d.answeredAt,who:'me',name:me,kind:d.answer?'talk':'event',what:lookText?t('「{name}」{ro} 정했어요. {look}',{name:chosen.name,ro:withRoOf(chosen.name),look:lookText}):t('「{name}」{ro} 정했어요',{name:chosen.name,ro:withRoOf(chosen.name)}),text:d.answer?t('덧붙인 말: {note}',{note:d.answer}):''});
    if(d.answeredAt&&chosen&&d.status==='settled')add({id:'d:'+d.round+':ok',at:d.answeredAt,who:'staff',name:d.settledBy||owner,kind:d.answer?'talk':'event',what:t('「{name}」{ro} 함께 정했어요',{name:chosen.name,ro:withRoOf(chosen.name)}),text:d.answer||''});
  }
  const rounds=r?.rounds||[],last=rounds.at(-1);
  // 판 이름(「글 콘티 1판」)이 든 줄은 종류마다 문장 하나 — 판 이름은 늘 「판」으로 끝나 조사가 정해져 있다.
  for(const round of rounds){
    // 사진 상품의 그림 판은 「장면 이미지」가 아니라 「첫 장」이다(고객 방 · 첫 장 화면과 같은 말).
    const script=round.kind==='script',no=String(round.round),first=!script&&r.answers?.package==='photo';
    add(round.note?{id:'r:'+round.round,at:round.sentAt,who:'staff',name:round.by||owner,kind:'quote',what:script?t('글 콘티 {round}판',{round:no},'journal'):first?t('첫 장 {round}판',{round:no},'journal'):t('장면 이미지 {round}판',{round:no},'journal'),text:round.note,go:round===last?{tab:'draft'}:null}:{id:'r:'+round.round,at:round.sentAt,who:'staff',name:round.by||owner,kind:'event',what:script?t('글 콘티 {round}판을 보냈어요',{round:no}):first?t('첫 장 {round}판을 보냈어요',{round:no}):t('장면 이미지 {round}판을 보냈어요',{round:no}),go:round===last?{tab:'draft'}:null});
    if(round.feedbackAt)add({id:'r:'+round.round+':fix',at:round.feedbackAt,who:'me',name:me,kind:'event',what:round.changes?(script?t('글 콘티 {round}판에 고칠 곳 {count}개를 보냈어요',{round:no,count:round.changes}):first?t('첫 장 {round}판에 고칠 곳 {count}개를 보냈어요',{round:no,count:round.changes}):t('장면 이미지 {round}판에 고칠 곳 {count}개를 보냈어요',{round:no,count:round.changes})):(script?t('글 콘티 {round}판 컷 확인을 보냈어요',{round:no}):first?t('첫 장 {round}판 확인을 보냈어요',{round:no}):t('장면 이미지 {round}판 컷 확인을 보냈어요',{round:no}))});
    if(round.approvedAt)add({id:'r:'+round.round+':ok',at:round.approvedAt,who:'me',name:me,kind:'event',what:script?t('글 콘티 {round}판을 확인했어요',{round:no}):first?t('첫 장 {round}판을 확인했어요',{round:no}):t('장면 이미지 {round}판을 확인했어요',{round:no})});
  }
  // 결제(운영 조각 2 · 11-11): 요청 · 확인 · 취소를 일지 줄로 — 결제 요청이 언제 왔고 언제 확인됐는지를 나눈 말 사이에서 본다.
  // 서버가 내린 결제 줄(paymentTrail — 종류 · 때 · 값 · 받으실 날뿐)을 쓰고, 옛 서버면 지금 결제 상태의 때로 대신 그린다. 열린 요청 줄만 결제 카드로 간다.
  // 「열기」는 고객 방에 결제 카드가 실제로 설 때만(되묻기가 열렸거나 시안이 온 방에는 카드가 없다 — 조각 2-A 화면 검수 F4).
  const payCardShown=['pay','prepare-images'].includes(roomState(p))||payPhase(r,seatOf(p))==='open';
  for(const [entry,open] of paymentLines(r))add({id:'p:'+entry.kind+':'+entry.at,at:entry.at,who:'staff',name:owner,kind:'event',what:paymentWhat(entry),go:open&&payCardShown?{tab:'overview'}:null});
  // 작업 소식(운영 조각 4): 담당자가 올린 작업 중 화면 — 글 전문 + 그림(줄 종류 progress). 줄 id는 n:<소식 id>(결제 p: · 말 m: · 댓글 c:과 겹치지 않게) — 알림의 progressId와 짝지어 「봤다」를 읽음으로(app.mjs markJournalSeen).
  // 12-18: 제작 소식은 세부 단계(step)를, 그림과 클립은 media로 함께 싣는다(일지가 누르면 크게 보기로 연다).
  for(const item of progressLines(p))add({id:'n:'+item.id,ref:item.id,at:item.at,who:'staff',name:owner,kind:'progress',what:t('작업 소식',null,'journal'),stage:item.stage,...(item.step?{step:item.step}:{}),text:item.text,pictures:item.pictures,media:item.media});
  // 시안 · 최종본 이름은 서버가 준 판 이름(label). 최종본은 사진 상품이면 다른 말이라 문맥을 나눈다.
  // 한 묶음의 최종본이 같은 사용 안내를 달고 오면 안내 글은 첫 파일 줄에만 싣고, 뒤 파일은 도착 줄로 둔다(P2-2 — 같은 안내가 파일 수만큼 되풀이되지 않게).
  // 묶음은 finalGroups로 가른다(GB6): 묶음 표시가 없는 옛 기록도 앞에 올린 시안이 다르면 다른 묶음이라 같은 안내라도 따로 인용한다.
  const quotedGuides=new Set(),groups=finalGroups(p);
  for(const v of p?.versions||[]){
    if(!['preview','final'].includes(v.kind))continue;
    const final=v.kind==='final',label=String(v.label),josa=josaOf(label),go={tab:'review',versionId:v.id,...(final?{final:true}:{})};
    const quote=final?(photo?t('완성본 {label}',{label},'journal-photo'):t('완성본 {label}',{label},'journal')):t('{label}',{label:v.label},'journal');
    const arrived=final?(photo?t('완성본 {label}{josa} 도착했어요',{label,josa},'photo'):t('완성본 {label}{josa} 도착했어요',{label,josa})):t('{label}{josa} 도착했어요',{label,josa});
    const guideKey=final&&v.guide?`${groups.get(v.id)||''}\n${v.guide}`:'',quoteIt=!!v.guide&&!(guideKey&&quotedGuides.has(guideKey));if(guideKey)quotedGuides.add(guideKey);
    add({id:'v:'+v.id,at:v.createdAt,who:'staff',name:owner,kind:quoteIt?'quote':'event',what:quoteIt?quote:arrived,...(quoteIt?{text:v.guide}:{}),go});
    if(v.kind==='preview'&&v.approvedAt)add({id:'v:'+v.id+':ok',at:v.approvedAt,who:'me',name:me,kind:'event',what:t('{label}{eul} 확정했어요',{label,eul:withEul(label)})});
  }
  for(const fb of st.feedbackRounds?.rounds||[])if(fb.submittedAt){const count=(fb.items||[]).length;add({id:'f:'+fb.id,at:fb.submittedAt,who:'me',name:me,kind:'event',what:fb.versionLabel?t('{label}에 의견 {count}개를 보냈어요',{label:fb.versionLabel,count}):photo?t('사진에 의견 {count}개를 보냈어요',{count}):t('영상에 의견 {count}개를 보냈어요',{count})});}
  // 문의와 답: 3a 묻기 화면과 같은 거름(영상 의견 하나하나는 영상 화면에만).
  for(const m of p?.messages||[])if(m.action==='support'&&m.author!=='staff'||m.author==='staff')add({id:'m:'+m.id,ref:m.id,at:m.at,who:m.author==='staff'?(m.automated?'auto':'staff'):'me',name:m.author==='staff'?(m.automated?t('자동 안내'):m.authorName||owner):me,kind:'talk',what:m.author==='staff'?'':t('문의',null,'journal'),text:m.text||'',pictures:messagePictures(p,m)});
  for(const c of st.comments||[])if(c.targetType==='project')add({id:'c:'+c.id,ref:c.id,at:c.at,who:c.author==='customer'?'me':'staff',name:c.author==='customer'?me:c.authorName||owner,kind:'talk',what:'',text:c.text||''});
  const receipt=p?.closeout?.receipt;
  // 앞선 수령 확인(판 3c — 최종본을 더 올려 묶음이 바뀌어도 남는다). 옛 서버는 이 목록을 안 내려 지금 묶음 확인만 보인다.
  for(const earlier of p?.closeout?.earlierReceipts||[])if(timeOf(earlier?.confirmedAt)!==null)add({id:'k:at:'+earlier.confirmedAt,at:earlier.confirmedAt,who:'me',name:me,kind:'event',what:t('파일과 안내를 확인했어요')});
  if(receipt?.confirmedAt)add({id:'k:'+(p.closeout.deliveryKey||'now'),at:receipt.confirmedAt,who:'me',name:me,kind:'event',what:t('파일과 안내를 확인했어요')});
  // 고객 전용 인물(판 3)의 일 — 요청 · 사진 · 견적 · 기준 얼굴 · 동작 시안 · 사용 범위와 그 확인. 인물이 없으면 줄이 없다.
  for(const item of personaJournal(p,{me,owner}))add(item);
  // 인플루언서 광고 의뢰(조각 ②): 서버가 의뢰마다 남긴 줄(trail — 종류 · 때 · 누가)을 채널 이름과 함께. 줄 id는 g:<의뢰 id>:<종류>:<때>.
  for(const item of peopleRequests(p)){
    const name=String(item.channel?.name||'');
    for(const step of Array.isArray(item.trail)?item.trail:[]){
      const what=PEOPLE_JOURNAL[step?.kind]?.(name,step,item);if(!what||timeOf(step.at)===null)continue;
      const mineStep=step.by==='customer';
      add({id:`g:${item.id}:${step.kind}:${step.at}`,at:step.at,who:mineStep?'me':'staff',name:mineStep?me:owner,kind:'event',what,...(step.kind==='done'&&item.result?{kind:'quote',text:item.result}:step.kind==='closed'&&item.closed?.why?{kind:'quote',text:item.closed.why}:{}),go:{tab:'people'}});
    }
  }
  // 새 것이 위. 시각이 같으면 받은 것 → 내 것 차례, 시각을 못 읽는 줄은 맨 아래.
  items.sort((a,b)=>(b.t??-Infinity)-(a.t??-Infinity)||(a.who==='me')-(b.who==='me'));
  // slot: 되묻기가 묻는 자료 칸(서버 askSlot) — 답 파일을 그 칸으로 올린다(P1-2).
  const asks=(r?.asks||[]).filter(ask=>ask.status==='open').map(ask=>({id:ask.id,label:ask.label,why:ask.why||'',...(ask.slot?{slot:ask.slot}:{}),at:ask.at,t:timeOf(ask.at)}));
  const latestAt=Math.max(0,...items.map(item=>item.t||0),...asks.map(ask=>ask.t||0));
  return {pinned:{asks,next:String(p?.nextStep||'').trim()},items,latestAt,...(r?.answers?.package==='photo'?{photo:true}:{})};
}
// 인플루언서 광고 의뢰의 일지 줄 글(문장 하나씩 — 채널 이름은 직원이 쓴 그대로).
const PEOPLE_JOURNAL={
  sent:name=>t('「{name}」 채널에 광고를 의뢰했어요',{name}),
  quoted:name=>t('「{name}」 광고 값을 알려 드렸어요',{name}),
  agreed:name=>t('「{name}」 광고 값에 동의했어요',{name}),
  paid:name=>t('「{name}」 광고 결제를 확인했어요',{name}),
  posted:name=>t('「{name}」 채널에 광고가 올라갔어요',{name}),
  done:name=>t('「{name}」 광고 결과를 알려 드렸어요',{name}),
  closed:(name,step)=>step.by==='customer'?t('「{name}」 광고 의뢰를 거뒀어요',{name}):t('「{name}」 광고 의뢰를 닫았어요',{name}),
};
// 조사 도우미(한국어 문장에만 — 번역하지 않는다).
const josaOf=word=>{const last=String(word).trim().replace(/[^0-9A-Za-z가-힣]+$/,'').slice(-1),code=last.charCodeAt(0);if(code>=0xAC00&&code<=0xD7A3)return (code-0xAC00)%28?'이':'가';return /[0-9]/.test(last)?('013678'.includes(last)?'이':'가'):'이';}; // i18n-skip
function withRoOf(word){const last=String(word).trim().replace(/[^0-9A-Za-z가-힣]+$/,'').slice(-1),code=last.charCodeAt(0);const batchim=code>=0xAC00&&code<=0xD7A3?(code-0xAC00)%28:/[0-9]/.test(last)?('013678'.includes(last)?1:0):1;return batchim&&batchim!==8?'으로':'로';} // i18n-skip
// 「봤다」 시각과 읽음 짝짓기에 쓸 줄(운영 조각 4 화면 검수 F4 · FA1). 거르개(「말만 보기」)가 켜져 있으면 그려진 줄(말 줄 · 되묻기)만 보고,
// 봤다 시각은 숨은 줄 가운데 아직 안 본 가장 이른 줄 바로 앞에서 멈춘다 — 숨은 소식이 머리 「나눈 말 N」에 새 것으로 남고, 거르개를 끄면 그때 읽힌다.
export const journalShownIds=(j,{talk=false}={})=>new Set((talk?j.items.filter(item=>item.kind==='talk'):j.items).map(item=>item.id));
export function journalSeenUpTo(j,{talk=false,seen=NaN}={}){
  if(!talk)return j.latestAt;
  const shown=Math.max(0,...j.items.filter(item=>item.kind==='talk').map(item=>item.t||0),...j.pinned.asks.map(ask=>ask.t||0));
  // 멈출 숨은 줄은 머리 숫자에 드는 줄(journalSpoken — 담당자가 쓴 말)만. 내가 한 일 · 자동 기록 줄은 숫자에 안 들어 멈출 까닭이 없다(FA1 다시 검수 F1).
  const hidden=j.items.filter(item=>item.kind!=='talk'&&journalSpoken(item)&&Number.isFinite(item.t)&&(!Number.isFinite(seen)||item.t>seen)).map(item=>item.t);
  return hidden.length?Math.min(shown,Math.min(...hidden)-1):shown;
}
// 「본 시각」보다 뒤에 담당자가 쓴 말과 열린 되묻기 수. 머리 「나눈 말」 숫자(P2-10): 사람이 쓴 말(대화 · 인용 · 작업 소식)만 세고,
// 자동 안내와 저절로 남는 기록 줄(판을 보냈어요 · 결제를 확인했어요 · 최종본이 도착했어요)은 세지 않는다.
export const journalSpoken=item=>item?.who==='staff'&&['talk','quote','progress'].includes(item.kind);
export const journalNew=(j,seen)=>Number.isFinite(seen)?j.items.filter(item=>journalSpoken(item)&&item.t>seen).length+j.pinned.asks.filter(ask=>ask.t>seen).length:0;
// ── 여기부터 직원 화면(내부 확인 · 새 의뢰 목록)만 쓴다 — 직원 화면은 한국어로 둔다(번역하지 않는다). ──
// i18n-skip-start
// 직원 쪽 말로 옮긴 지금 상태(내부 확인의 새 의뢰 목록).
const DESK_STATE={write:'의뢰서 쓰는 중',check:'새 의뢰',ask:'답을 기다려요',direction:'방향 답을 기다려요',redirect:'방향을 다시 제안해요',model:'모델 답을 기다려요',prepare:'1차안 준비 중','prepare-images':'장면 이미지 준비 중',script:'글 콘티를 보는 중',images:'장면 이미지를 보는 중',revise:'의견 반영 중',make:'제작 중',review:'영상 확인 중',deliver:'납품',pay:'결제 안내 중',done:'수령 확인 끝'};
// 사진 상품은 「장면 이미지 · 영상」이 아니라 「첫 장 · 사진」이다(손님 화면과 같은 말).
const DESK_STATE_PHOTO={'prepare-images':'첫 장 준비 중',images:'첫 장을 보는 중',review:'사진 확인 중'};
// 결제 차례는 결제 단계로 가른다(판 4 화면 검수 F3 — 결제 확인은 담당자 손 단계라 목록에서 보여야 한다). 받는 계좌 없이 열린 요청(preparing)은 담당자가 다시 보낼 차례다(12-03 결제 카드).
const PAY_DESK={noticed:'입금 확인할 차례',open:'결제 안내 보냄',legacy:'결제 안내 보냄',preparing:'결제 안내 다시 보낼 차례',cancelled:'결제 취소'};
const pendingStale=(r,pending)=>{const last=(r.rounds||[]).at(-1),was=pending.basedOn;return pending.status==='waiting'&&!!was&&((last?.round||0)!==was.round||(last?.feedbackAt||'')!==(was.feedbackAt||'')||(last?.approvedAt||'')!==(was.approvedAt||''));};
// 1차안 대표 검수(12-18): 준비 중인 판이 대표 검수를 기다리거나 돌려받았으면 보드 줄도 그렇게 읽는다(직원 보기에만 pendingRound가 있다).
const deskState=(p,state=roomState(p))=>{const r=p.studio.request,a=r.answers||{},pending=r.pendingRound;if(pending&&!['make','review','deliver','done'].includes(state))return pending.status==='returned'?'대표가 돌려보냈어요':pendingStale(r,pending)?'손님 답 반영 뒤 다시 요청':'대표 검수 대기';return state==='pay'&&PAY_DESK[payNoticed(p)?'noticed':payPhase(r,seatOf(p))]||a.package==='photo'&&DESK_STATE_PHOTO[state]||DESK_STATE[state]||'';};
export function deskQueue(projects=[],when=value=>value){
  return projects.filter(p=>p.studio?.request&&p.studio.request.status!=='retired'&&!['archived','delivered'].includes(p.stage)).sort((a,b)=>String(b.studio.request.submittedAt||b.updatedAt).localeCompare(String(a.studio.request.submittedAt||a.updatedAt))).map(p=>{const state=roomState(p),a=p.studio.request.answers||{};return {id:p.id,title:p.title,meta:[KINDS.find(item=>item.id===a.kind)?.label,when(p.studio.request.submittedAt)].filter(Boolean).join(' · '),state:deskState(p,state),tone:state==='check'?'is-new':''};});
}
// 직원 첫 화면(작업실 · 11-13 다시 짓기): 프로젝트를 누구 차례인지 · 어느 단계인지로 가른다. 화면(views.mjs picker)은 이 결과만 그린다.
// 단계는 손님 방의 다섯과 같되 직원은 의뢰서를 쓰지 않으니 「확인」부터, 영상 확인과 납품은 나눈다(누가 움직일지가 다르다).
export const STAFF_STAGES=Object.freeze([{id:'check',name:'확인'},{id:'draft',name:'1차안'},{id:'make',name:'제작'},{id:'review',name:'영상 확인'},{id:'deliver',name:'납품'}]);
const STAFF_STAGE_OF={...STAGE_OF,write:'check',review:'review',deliver:'deliver',done:'deliver'};
// 옛 흐름(의뢰서 없이 직원이 만든) 프로젝트는 단계 칸(stage)만 안다. 차례는 프로젝트 안 현황과 같은 판정(legacyTurn — views.mjs가 넘긴다)을 먼저 쓰고,
// 그 판정이 없거나 읽지 못하면 시안 확인은 손님 차례, 그 앞은 우리 차례로 본다. 최종 전달은 늘 끝(수령 확인 전의 옛 납품이 손님 차례로 쌓이지 않게).
const LEGACY_STAGE={received:'check',planning:'draft',producing:'make',review:'review',delivered:'deliver'};
const LEGACY_STATE={received:'접수',planning:'내용 · 일정 협의',producing:'제작 중',review:'시안 확인 중',delivered:'최종 전달'};
const LEGACY_TURN={received:'us',planning:'us',producing:'us',review:'them',delivered:'done'};
const kstDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
const dayGap=(from,to)=>Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);
const mediaOf=(p,asset)=>asset?`/api/client-projects/${encodeURIComponent(p.id)}/studio/media/${encodeURIComponent(asset.id)}`:'';
// 대표 그림: 확인 단계는 손님이 보낸 제품 사진(앞면 먼저), 그 뒤는 우리가 올린 가장 최근 그림(장면 · 작업 소식), 없으면 손님 사진.
function staffPicture(p,stage){
  // 손님 문의 사진(purpose message — 운영 조각 8-B)은 제품 사진이 아니라 대표 그림에서 뺀다.
  const images=(p.studio?.assets||[]).filter(asset=>asset?.id&&asset.purpose!=='message'&&String(asset.mimeType||'').startsWith('image/'));
  const theirs=images.filter(asset=>asset.author==='customer').sort((a,b)=>(a.slot==='front'?0:1)-(b.slot==='front'?0:1));
  const ours=images.filter(asset=>asset.author!=='customer').sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
  const pick=stage==='check'?theirs[0]||ours[0]:ours[0]||theirs[0];
  return pick?{src:mediaOf(p,pick),mine:pick.author!=='customer'}:null;
}
// ── 돌봄 값(조각 B1 · 11-21 · 설계 docs/디자인/PULSE고객경험_20261120/운영설계.md 5-1 · 9절) ── 제작 보드와 의뢰 확인 화면이 같은 값을 쓴다.
// asks: 답하지 않은 손님 문의 수 — 손님이 쓴 문의(support) 가운데 처리 표시(resolved)가 없고, 그 뒤에 사람이 손님에게 보이게 쓴 답이 없는 것.
//   답은 직원 글(자동 안내 · 내부 메모 제외)과 손님에게 보이는 프로젝트 댓글이다(서버의 「답했다」 판정과 같은 조건). askSince: 그 가운데 가장 오래된 글의 때.
// quiet: 저희 차례인 의뢰 프로젝트에서, 손님에게 마지막으로 닿은 일(올린 소식 · 사람이 쓴 답 · 차례가 넘어온 때) 뒤로 지난 평일 수.
//   한국 날짜로 세고 토 · 일은 뺀다(공휴일은 보지 않는다). 손님 차례(영상을 고치는 동안 포함) · 끝 · 보관 · 옛 흐름은 null.
// 영상 의견(feedback)은 의견 묶음과 처리 상태가 맡아 세지 않는다. 소식은 두 꼴을 받는다 — 직원 원본({state, postedAt})은 올린 것만, 손님 보기 꼴({at})은 그대로.
const careTimes=list=>list.map(item=>Date.parse(item?.at||'')).filter(Number.isFinite);
const humanReplies=p=>careTimes([...(p?.messages||[]).filter(m=>m.author==='staff'&&!m.automated&&m.visibility==='customer'),...(p?.studio?.comments||[]).filter(c=>c.targetType==='project'&&c.author!=='customer'&&c.visibility==='customer')]);
const postedTimes=p=>[...(Array.isArray(p?.studio?.progress)?p.studio.progress:[]),...(Array.isArray(requestOf(p)?.progress)?requestOf(p).progress:[])].map(item=>Date.parse((item?.state?item.state==='posted'&&item.postedAt:item?.at)||'')).filter(Number.isFinite);
function weekdaysSince(fromMs,toMs){
  let count=0;
  for(let day=Date.parse(kstDay(fromMs)+'T00:00:00Z')+86400000,end=Date.parse(kstDay(toMs)+'T00:00:00Z');day<=end;day+=86400000){const week=new Date(day).getUTCDay();if(week!==0&&week!==6)count++;}
  return count;
}
export function careOf(p,now=Date.now()){
  const replies=humanReplies(p),answered=replies.length?Math.max(...replies):-Infinity;
  const open=careTimes((p?.messages||[]).filter(m=>m.action==='support'&&m.author!=='staff'&&!m.resolved)).filter(time=>time>answered);
  const r=requestOf(p),live=!!r&&r.status!=='retired'&&p.stage!=='archived';
  let quiet=null;
  if(live&&turnOf(p)==='us'){const touched=[turnSince(r),...postedTimes(p),...replies].filter(Number.isFinite);if(touched.length)quiet=weekdaysSince(Math.max(...touched),now);}
  // 인플루언서 광고 의뢰 중 담당자 차례(보냄 — 값 안내를 보낼 차례 · 동의 — 결제 요청을 보낼 차례). 보관한 건은 세지 않는다.
  const people=p?.stage==='archived'?0:peopleRequests(p).filter(item=>['sent','agreed','posted'].includes(item.status)).length; // 담당자 차례: 값 안내 · 결제 확인 · 결과 한 줄(직원 의뢰 확인 화면의 PPL_OURS와 같다)
  return {asks:open.length,askSince:open.length?new Date(Math.min(...open)).toISOString():'',quiet,people};
}
// 문의와 답(조각 B2 · 11-21): 의뢰 확인 화면 오른쪽 단 맨 위. 손님 문의와 손님에게 보이는 글(사람이 쓴 답 · 자동 안내 · 프로젝트 댓글)만 새 것부터 싣는다 —
// 내부 메모와 영상 의견은 싣지 않는다. open은 답하지 않은 문의(careOf와 같은 조건), closed는 답 없이 닫은 문의. 앞선 글은 수만 싣는다(영상 확인의 대화에 있다).
const TALK_SHOWN=12;
function deskTalk(p){
  const replies=humanReplies(p),answered=replies.length?Math.max(...replies):-Infinity;
  const rows=[...(p?.messages||[]).filter(m=>m.action==='support'&&m.author!=='staff'||m.author==='staff'&&m.visibility==='customer').map(m=>{
      const mine=m.author==='staff',time=Date.parse(m.at||''),after=Number.isFinite(time)&&time>answered;
      return {id:m.id,who:mine?(m.automated?'auto':'staff'):'customer',name:mine?m.authorName||'':'',at:m.at||'',text:m.text||'',pictures:messagePictures(p,m),open:!mine&&!m.resolved&&after,closed:!mine&&!!m.resolved&&after};}),
    ...(p?.studio?.comments||[]).filter(c=>c.targetType==='project'&&c.visibility==='customer').map(c=>({id:c.id,who:c.author==='customer'?'customer':'staff',name:c.author==='customer'?'':c.authorName||'',at:c.at||'',text:c.text||'',pictures:[],open:false,closed:false,comment:true}))]
    .sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
  return {items:rows.slice(0,TALK_SHOWN),more:Math.max(0,rows.length-TALK_SHOWN),open:rows.filter(item=>item.open).length};
}
const legacyTurnOf=(p,legacyTurn)=>{if(p.stage==='delivered')return 'done';try{const turn=legacyTurn?.(p);if(['us','them','done'].includes(turn))return turn;}catch{}return LEGACY_TURN[p.stage]||'us';};
export function staffBoard(projects=[],now=Date.now(),{legacyTurn=null}={}){
  const today=kstDay(now),rows={fresh:[],ours:[],theirs:[],done:[],archived:[]};
  for(const p of projects){
    const r=p.studio?.request&&p.studio.request.status!=='retired'?p.studio.request:null,a=r?.answers||{};
    const state=r?roomState(p):'',archived=p.stage==='archived';
    const stage=r?STAFF_STAGE_OF[state]||'check':LEGACY_STAGE[p.stage]||'check';
    const turnNow=r?turnOf(p,state):'',turn=archived?'archived':r?(turnNow==='us'?'us':turnNow==='done'?'done':'them'):legacyTurnOf(p,legacyTurn);
    // 전달일: 결제를 확인하며 손님에게 약속한 날(payment.dueDate)이 먼저다 — 손님 방의 「받으실 날」과 같은 날을 본다. 없으면 프로젝트의 날.
    const promised=r?.payment?.status==='confirmed'&&/^\d{4}-\d{2}-\d{2}$/.test(r.payment.dueDate||'')?r.payment.dueDate:'';
    const due=promised||(/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate||'')?p.dueDate:''),left=due?dayGap(today,due):null;
    const moved=Date.parse(p.updatedAt||p.createdAt||''),waited=Number.isFinite(moved)?Math.max(0,dayGap(kstDay(moved),today)):null;
    const missing=r&&state==='check'?deskChecks(p).filter(check=>!check.ok):[];
    const dormant=turn==='them'&&waited!==null&&waited>=3;
    const addons=archived?0:(Array.isArray(p?.studio?.addons?.requests)?p.studio.addons.requests:[]).filter(item=>['sent','reviewing','quoted','active'].includes(item?.status)).length;
    const uploads=archived?0:Number(p?.pendingSalesUploads||0);
    const item={id:p.id,title:p.title||'',who:p.customerName||'',owner:p.ownerName||'',number:r?.number||'',at:r?.submittedAt||p.createdAt||'',
      kind:KINDS.find(item=>item.id===a.kind)?.label||'',pkg:r?(pkgOf(a)?`${pkgOf(a).label} ${pkgOf(a).title}`:''):'',
      state:r?deskState(p,state):LEGACY_STATE[p.stage]||'',note:String(p.nextStep||'').trim(),stage,step:STAFF_STAGES.findIndex(s=>s.id===stage)+1,turn,
      fresh:!!r&&state==='check'&&!archived,due,left,waited,dormant,dormantHot:dormant&&waited>=7,addons,uploads,missing:missing.map(check=>check.label),picture:staffPicture(p,stage),...careOf(p,now)};
    if(archived)rows.archived.push(item);else if(item.fresh)rows.fresh.push(item);else if(turn==='done')rows.done.push(item);else if(turn==='us')rows.ours.push(item);else rows.theirs.push(item);
  }
  const at=item=>String(item.at||'');
  rows.fresh.sort((x,y)=>at(y).localeCompare(at(x)));
  // 답할 문의가 있는 건이 먼저(오래된 문의부터), 그다음은 전처럼 — 우리 차례는 남은 날, 손님 차례는 기다린 날.
  const asked=(x,y)=>(y.asks>0)-(x.asks>0)||(x.asks&&y.asks?String(x.askSince).localeCompare(String(y.askSince)):0);
  rows.ours.sort((x,y)=>asked(x,y)||(x.left??1e9)-(y.left??1e9)||at(x).localeCompare(at(y)));
  rows.theirs.sort((x,y)=>asked(x,y)||(y.waited??-1)-(x.waited??-1)||at(x).localeCompare(at(y)));
  rows.done.sort((x,y)=>at(y).localeCompare(at(x)));
  const live=[...rows.fresh,...rows.ours,...rows.theirs];
  const soon=[...rows.ours,...rows.theirs].filter(item=>item.left!==null&&item.left<=3).sort((x,y)=>x.left-y.left);
  // 단계 칸: 답할 문의가 있는 건을 맨 위에(오래된 문의부터), 나머지는 전 순서 그대로. 머리 숫자의 문의는 끝난 건까지 센다(보관은 뺀다).
  const shown=[...rows.fresh,...rows.ours,...rows.theirs,...rows.done],asking=shown.filter(item=>item.asks>0).sort((x,y)=>String(x.askSince).localeCompare(String(y.askSince)));
  const column=id=>[...asking.filter(item=>item.stage===id),...shown.filter(item=>item.stage===id&&!item.asks)];
  const dormant=rows.theirs.filter(item=>item.dormant);
  return {...rows,stages:STAFF_STAGES.map(s=>({...s,items:column(s.id)})),soon,dormant,total:live.length,asking,asks:asking.reduce((sum,item)=>sum+item.asks,0)};
}
// 내부 확인 화면: 답을 그대로 믿지 않고 빠진 칸을 코드가 먼저 짚는다. 판단(묻기 · 넘기기)은 사람이 한다.
export function deskChecks(p){
  const r=requestOf(p);if(!r)return [];
  const a=filled(r),files=r.files||[],checks=[];
  for(const slot of slotsFor(a.kind).filter(slot=>slot.need)){
    const got=files.filter(file=>file.slot===slot.id),none=a.slots?.[slot.id]?.none;
    // 3판(12-05): 페이지 주소를 적은 손님에게 사진 칸은 「있으면」이었다 — 비어 있어도 손님이 빠뜨린 것이 아니라 주소에서 가져올 몫이다.
    checks.push(got.length?{ok:true,label:`${slot.label} ${got.length}개를 받았어요`}:{ok:false,label:`${slot.label}이 없어요`,note:!needOf(a,slot)?'손님이 적은 페이지 주소에 사진이 있어요. 거기 사진을 먼저 쓰고, 모자라면 여쭤요.':none?'손님이 지금 없다고 표시했어요.':'비워 두고 보냈어요.'});
  }
  checks.push(a.channels?.length?{ok:true,label:'올릴 곳을 알려 주셨어요'}:{ok:false,label:'올릴 곳이 비어 있어요',note:'저희가 제안해요.'});
  const direction=r.directionProposal,casting=castingOf({...r,answers:a},p.studio?.strategy?.data?.castingSelection);
  // 맞춤 인물(판 3)은 이 프로젝트의 가장 최근 인물 요청이 아직 열려 있을 때만 「맞춤 인물 의뢰」다. 거뒀거나 사용을 마쳤으면 모델 점검으로 넘긴다(판 3 화면 검수 F4).
  // 90일 시계로 지운 인물(판 4 설계 11-6): 살아 있는 인물이 없고 묘비 날짜가 있으면 「맞춤 인물 의뢰」 대신 지웠다는 줄 하나.
  const latest=(p.personas||[]).filter(item=>item.originProjectId===p.id).at(-1),removed=casting.kind==='custom'&&!latest&&!!p.personaRemoved,customLive=casting.kind==='custom'&&!removed&&!['withdrawn','retired'].includes(latest?.status);
  if(direction)checks.push(['chosen','settled'].includes(direction.status)?{ok:true,label:`손님이 방향 「${direction.options.find(option=>option.id===direction.chosenId)?.name||''}」${direction.status==='settled'?'으로 정리했어요':'을 골랐어요'}`,note:direction.answer?`손님 말: ${direction.answer}`:''}:direction.status==='declined'?{ok:false,label:direction.round>=2?'두 번째 방향도 아니래요 — 손님과 이야기해 정리해 주세요':'손님이 두 방향 다 아니래요',note:direction.answer?`손님 말: ${direction.answer}`:''}:{ok:false,label:'방향 제안을 보냈어요',note:'손님 답을 기다려요.'});
  else if(!customLive&&!removed&&casting.kind!=='persona'&&!casting.agreed)checks.push({ok:false,label:'모델을 제안해 확인받아야 해요',note:r.modelProposal?.status==='open'?'제안을 보냈어요. 답을 기다려요.':r.modelProposal?.answer?`손님 답: ${r.modelProposal.answer}`:'글 콘티를 보내기 전에 먼저 정해요.'});
  // 맞춤 인물(판 3): 손님이 이번 광고 사용까지 확인해야 제작 설계에 인물이 붙고, 그 전에는 제작 시작(이미지 판 확인)을 서버가 막는다.
  // 방향 제안이 있어도 서야 해서 방향 갈래와 떼어 둔다(화면 검수 A3).
  if(removed)checks.push({ok:false,label:'맞춤 인물을 지웠어요 — 제작으로 이어지지 않은 채 90일 동안 진행이 없었어요',note:'다시 맡기려면 손님이 맞춤 인물을 다시 요청하고 사진을 다시 보내야 해요(손님 방에는 「담당자에게 알려 주세요」로 보여요). 다른 모델로 가려면 모델을 제안해 확인받아요.'});
  if(customLive)checks.push({ok:false,label:'맞춤 인물 의뢰예요 — 아래 맞춤 인물 칸에서 검토 · 확인을 받아요',note:'손님이 이번 광고 사용까지 확인하면 제작 설계에 인물이 붙어요. 그 전에는 제작을 시작할 수 없어요.'});
  // 내 모델 다시 쓰기 의뢰(판 4): 인물 참조가 붙기 전에는 고객 브랜드 화면에서 연결 확인 → 손님 사용 확인 차례다.
  if(casting.kind==='persona')checks.push(casting.personaRef?{ok:true,label:'전용 인물이 붙었어요',note:'손님이 이번 광고 사용을 확인했어요.'}:p.workspaceRequest?.confirmedAt?{ok:false,label:'내 모델 연결을 확인했어요 — 손님이 이번 광고 사용을 확인하기를 기다려요',note:'사용 범위를 고치려면 고객 브랜드 화면에서 고쳐요. 확인 전에는 제작을 시작할 수 없어요.'}:{ok:false,label:'내 모델 다시 쓰기 의뢰예요 — 고객 브랜드 화면에서 연결을 확인하고 사용 범위를 보내요',note:'연결을 확인하기 전에는 손님 방에 인물이 열리지 않아요.'});
  const claim=(a.screenText||'').split('\n').find(line=>/\d|출시|할인|무료|한정/.test(line))?.trim();
  if(claim){const answered=(r.asks||[]).find(ask=>ask.status==='answered'&&ask.label.includes(claim));checks.push(answered?{ok:true,label:'화면 글자 사실을 확인받았어요',note:`손님 답: ${answered.answer||answered.fileName||'파일로 답했어요'}`}:{ok:false,label:'화면 글자에 사실 확인이 필요해요',note:`「${claim}」이 확정인지 물어봐요.`});}
  const words=[...(a.avoid||[])].filter(word=>a.screenText?.includes(word)||a.oneThing?.includes(word));
  if(words.length)checks.push({ok:false,label:'피할 말이 글에 들어 있어요',note:words.join(', ')});
  if(a.approver==='many')checks.push({ok:false,label:'여러 명이 확인해요',note:'의견을 모아 받도록 안내해요.'});
  // 고객 방에는 옛 제작 설계 확인이 보이지 않는다(뒷문을 막았다). 요청해 두면 손님이 모른 채 기다리게 된다.
  const st=p.studio?.strategy;if(st?.request&&Number(st.request.strategyRevision)===Number(st.revision)&&Number(st.confirmation?.strategyRevision)!==Number(st.revision))checks.push({ok:false,label:'고객 방에는 제작 설계 확인이 보이지 않아요',note:'물을 것은 「빠진 것 다시 묻기」로 보내 주세요.'});
  return checks;
}
// 직원 화면(한국어만)의 결제 안내 때 — 손님 결제 카드 줄과 같은 말(「11월 20일쯤」 · 「자리가 나는 대로」, 6-B 카본 A2).
const seatWhen=day=>{const m=/^\d{4}-(\d{2})-(\d{2})$/.exec(day||'');return m?`${Number(m[1])}월 ${Number(m[2])}일쯤`:'자리가 나는 대로';}; // i18n-skip
// 1차안 대표 검수(12-18): 직원 보기의 검수 대기 판을 검수 창이 그릴 꼴로. 컷은 손님 방과 같은 순서(사본 순서)이고, 그림은 장면 이미지 판일 때만 붙는다.
// 요청한 뒤 직원이 그 장면을 고쳤거나 지웠으면 changed — 대표는 손님이 받을 사본을 보지만, 지금 장면과 달라졌다는 것을 안다.
// tr은 영어 같은 손님 언어 프로젝트에서 손님이 실제로 받을 번역(카본 설계 검토 A4).
// 대기 판의 꾸러미 사본 → 검수 창 꼴. 그림 · 소리 주소는 직원 보기 자산에서 찾는다(직원 화면이라 갈래 이름은 한국어 그대로).
const KIT_LOOK_NAME={texture:'질감',color:'색감',light:'조명',mood:'분위기'}; // i18n-skip
function kitOfPending(pending,st,assets){
  const url=id=>assetUrl(assets.find(asset=>asset.id===id));
  const board=(Array.isArray(pending.look)?pending.look:[]).map(item=>({aspect:KIT_LOOK_NAME[item?.aspect]||KIT_LOOK_NAME.mood,note:String(item?.note||''),tr:item?.tr?.note||'',src:url(item?.assetId)})).filter(item=>item.src);
  const sound=pending.sound&&url(pending.sound.assetId)?{src:url(pending.sound.assetId),note:String(pending.sound.note||''),tr:pending.sound.tr?.note||''}:null;
  const changed=Number.isSafeInteger(pending.kitRevision)&&Number(st.draftKit?.revision||0)!==pending.kitRevision;
  return {...(board.length?{board}:{}),...(sound?{sound}:{}),...(changed&&pending.status==='waiting'?{kitChanged:true}:{})};
}
export function pendingOf(pending,p){
  const st=p?.studio||{},assets=st.assets||[],live=new Map((st.scenes||[]).map(scene=>[scene.id,scene]));
  // 기다리는 사이 손님이 앞 판에 답했으면(요청 때의 앞 판 · 손님 답과 지금이 다르면) 서버가 승인을 409로 막는다 — 화면도 그 판을 「다시 요청할 판」으로 읽는다(구현 검수 CA6).
  const last=(st.request?.rounds||[]).at(-1),was=pending.basedOn||{},stale=pending.status==='waiting'&&!!pending.basedOn&&((last?.round||0)!==was.round||(last?.feedbackAt||'')!==(was.feedbackAt||'')||(last?.approvedAt||'')!==(was.approvedAt||''));
  const src=snap=>pending.kind==='images'?(snap.assetId?assetUrl(assets.find(asset=>asset.id===snap.assetId)):'')||snap.imageUrl||'':'';
  return {id:pending.id,kind:pending.kind,status:pending.status,...(stale?{stale:true}:{}),oneLine:pending.oneLine||'',note:pending.note||'',submittedBy:pending.submittedBy||'',submittedAt:pending.submittedAt||'',
    ...(pending.translation?{translation:{oneLine:pending.translation.oneLine||'',note:pending.translation.note||''}}:{}),
    ...(pending.status==='returned'?{returnNote:pending.returnNote||'',returnedBy:pending.returnedBy||'',returnedAt:pending.returnedAt||''}:{}),
    cuts:(pending.scenes||[]).map(snap=>{const now=live.get(snap.id);return {id:snap.id,title:snap.title||'',seconds:Number(snap.duration)||3,what:snap.description||snap.title||'',say:snap.narration||'',text:snap.screenText||'',src:src(snap),...(snap.tr?{tr:{title:snap.tr.title||'',what:snap.tr.description||''}}:{}),...(!now||Number(now.revision)!==Number(snap.revision)?{changed:true}:{})};}),
    // 1차안 꾸러미(12-18): 요청 때 굳힌 룩 보드와 가편집 소리. 대표는 손님이 받을 그대로 보고, 요청 뒤 꾸러미가 바뀌었으면 kitChanged로 안다.
    ...kitOfPending(pending,st,assets)};
}
// 작업실의 답변 칸은 글 한 덩이다: 물음 한 줄, 그 아래 답, 빈 줄로 다음 짝과 나눈다. 답이 빠진 물음은 그대로 돌려줘 저장할 때 어느 것인지 말해 준다.
export const replyText=rows=>rows.map(({ask,answer})=>`${ask}\n${answer.replace(/\n\s*\n/g,'\n')}`).join('\n\n');
export const replyPairs=text=>String(text||'').replace(/\r\n?/g,'\n').split(/\n(?:[ \t]*\n)+/).map(block=>block.trim()).filter(Boolean).map(block=>{const [ask,...answer]=block.split('\n');return {ask:ask.trim(),answer:answer.join('\n').trim()};});
// 손님이 지금 확정한 시안의 id. 확정한 시안 뒤에 새 시안을 올렸으면 빈 글이다(서버 clientDeliveryIdentity와 같은 셈).
const approvedCutOf=p=>{const last=(p?.versions||[]).filter(version=>version.kind==='preview').at(-1);return last?.approvedAt?last.id:'';};
// 데스크 꾸러미 칸의 모델(12-18 · 설계 2-5): 상태 · 칸 · 찬 정도 · 지금 납품 묶음이 있는지 · 올린 뒤 묶음이 바뀌었는지.
// old: 꾸러미에 적힌 시안(builtFor)이 지금 확정한 시안과 다르다. 서버가 올리기를 막으니 단추 대신 까닭을 보이고, 채우기 창에서 사람이 맞다고 확인하면 푼다.
export function deskBonus(b,approved=''){
  if(!b||typeof b!=='object'||!['none','draft','posted','withdrawn'].includes(b.state))return null;
  const file=m=>m&&typeof m==='object'&&typeof m.id==='string'?{id:m.id,src:assetUrl(m),name:typeof m.fileName==='string'?m.fileName:'',type:typeof m.mimeType==='string'?m.mimeType:''}:null;
  const plan=b.plan&&typeof b.plan==='object'?b.plan:{};
  return {state:b.state,plan:{reel:plan.reel||'',seconds:Number(plan.seconds)||0,main:!!plan.main,feed:!!plan.feed,replies:Number(plan.replies)||0},replies:replyRows(b),reel:file(b.reel),thumbnails:(Array.isArray(b.thumbnails)?b.thumbnails:[]).map(file).filter(Boolean),
    captions:(Array.isArray(b.captions)?b.captions:[]).map(value=>typeof value==='string'?value:''),hashtags:typeof b.hashtags==='string'?b.hashtags:'',missing:Array.isArray(b.missing)?b.missing:[],used:Number(b.used)||0,
    delivered:!!b.delivered,stale:!!b.stale,approved,old:!!approved&&typeof b.builtFor==='string'&&!!b.builtFor&&b.builtFor!==approved,revision:Number(b.revision)||0,updatedAt:b.updatedAt||'',postedAt:b.postedAt||'',withdrawnAt:b.withdrawnAt||''};
}
// 움직이는 컷(12-24 컷 진행): 제작 중계가 붙인 클립을 사람이 보고 손님 방에 보여 드리는 칸. 서버가 안다고 알릴 때만(makeCutsOn).
// 새 컷(fresh) = 다 구웠고 클립이 붙었는데 손님이 보는 클립과 다른 것. 고쳐 구운 컷(redo)이면 누를 때까지 손님은 앞 클립을 본다.
const deskFile=m=>m&&typeof m==='object'&&typeof m.id==='string'&&assetUrl(m)?{id:m.id,src:assetUrl(m),video:String(m.mimeType||'').startsWith('video/')}:null;
export function deskCuts(p){
  const st=p?.studio;if(st?.makeCutsOn!==true||typeof st.makeCutsFor!=='string'||!st.makeCutsFor)return null;
  const r=st.request||{},rounds=Array.isArray(r.rounds)?r.rounds:[],round=rounds.find(item=>item.round===r.approvedRound)||rounds.at(-1);
  const live=new Map((Array.isArray(st.makeCuts?.items)?st.makeCuts.items:[]).map(item=>[item?.sceneId,item]));
  const list=(round?.scenes||[]).map(ref=>typeof ref?.title==='string'?ref:(st.scenes||[]).find(scene=>scene.id===ref?.id)).filter(Boolean).map((scene,i)=>{
    const at=live.get(scene.id),clip=deskFile(at?.clip),shown=deskFile(at?.shownClip),fresh=at?.state==='done'&&!!clip&&clip.id!==shown?.id;
    return {id:scene.id,no:i+1,what:scene.description||scene.title||'',state:['making','done'].includes(at?.state)?at.state:'wait',clip,shown,fresh,redo:fresh&&!!shown,shownAt:at?.shownAt||'',...(fresh&&at.heldClip===clip.id?{held:true}:{})};
  });
  if(!list.length)return null;
  const open=roomState(p)==='make';
  return {for:st.makeCutsFor,open,list,fresh:open?list.filter(cut=>cut.fresh&&!cut.held).length:0,held:list.filter(cut=>cut.held).length,shown:list.filter(cut=>cut.shown).length};
}
// 함께 드리는 선물(12-24): 납품할 때 문 안에 넣어 드릴 것. 서버가 안다고 알릴 때만(giftsOn). 파일은 미리 만들어 붙여 두고, 사람은 보고 보낸다.
// 칸의 상태: none 아직 없음 · ready 준비됨 · old 앞 시안으로 만든 것 · person 앞 인물로 만든 것 · posted 손님에게 보임 · newer 손님은 앞 파일을 보고 새 파일이 기다림(seen: 손님이 앞 파일을 보고 있다) · hidden 올렸지만 납품이 바뀌어 안 보임 · withdrawn 거둠
export function deskGifts(p){
  const st=p?.studio;if(st?.giftsOn!==true||!Array.isArray(st.giftPlan))return null;
  const made=new Map((Array.isArray(st.gifts)?st.gifts:[]).map(gift=>[gift?.kind,gift])),approved=approvedCutOf(p);
  const list=st.giftPlan.map(kind=>{
    const gift=made.get(kind),film=kind==='loop'||kind==='making',files=(gift?.assets||[]).map(deskFile).filter(Boolean),person=gift?.otherPersona===true&&files.length>0,old=person||film&&files.length>0&&gift.builtFor!==approved;
    const state=gift?.shown&&gift.postedAt?(gift.shown.live===false?'hidden':'posted'):gift?.shown?.live&&files.length&&!old?'newer':!files.length?(gift?.shown?.live?'posted':'none'):gift.withdrawnAt?'withdrawn':person?'person':old?'old':'ready';
    // 거둔 선물은 새 선물을 보낼 때 저절로 따라가지 않는다. 보고 그 줄에서 다시 보낸다(again).
    return {kind,state,files:files.length?files:(gift?.shown?.assets||[]).map(deskFile).filter(Boolean),at:gift?.shown?.at||gift?.at||'',old,why:person?'person':old?'old':'',shown:!!gift?.shown,seen:gift?.shown?.live===true&&state!=='posted',again:p.stage==='delivered'&&state==='withdrawn'&&!old};
  }),delivered=p.stage==='delivered';
  if(!list.length&&!st.giftReady?.missing?.length)return null;
  return {list,delivered,ready:{ok:st.giftReady?.ok===true,missing:Array.isArray(st.giftReady?.missing)?st.giftReady.missing.filter(value=>typeof value==='string'):[]},waiting:delivered?list.filter(item=>['ready','newer'].includes(item.state)&&!item.old).map(item=>item.kind):[]};
}
// 1차안을 보내거나 검수 요청할 수 있는 때(내부 확인 화면의 단추와 같은 조건): 확인을 마쳤고, 방향을 정했고(방향을 보낼 수 있는데 아직 없으면 안 됨), 사진 판을 승인받은 뒤가 아니다.
// 작업실 「컷 · 영상」의 1차안 단추도 이 조건을 따른다(검수 GA5). r은 deskModel의 결과다.
export function draftSendOpen(r){
  if(!r)return true;
  const last=r.rounds?.at(-1),d=r.direction;
  return r.confirmed&&!(last?.approvedAt&&last.kind==='images')&&(!d||['chosen','settled'].includes(d.status))&&!(r.canDirect&&!d);
}
// 손님의 「입금했어요」(12-24): 열린 요청에 온 마지막 알림. 안내를 고친 뒤 옛 안내로 온 알림이면 current가 거짓이다.
// 앞서 확인한 결제의 알림은 뺀다(손님 보기의 customerPayNotice와 같은 셈). 환불하고 새로 청한 방에서, 이미 돌려준 입금을 통장에서 보고 「결제 확인」을 누르지 않게(12-25).
const payToldOf=p=>{const r=requestOf(p),settled=Date.parse((Array.isArray(r?.paymentLog)?r.paymentLog:[]).filter(entry=>entry?.kind==='confirmed').at(-1)?.at||''),list=r?.payment?.status==='requested'&&Array.isArray(p?.studio?.payNotices)?p.studio.payNotices:[],last=list.filter(item=>!(Date.parse(item?.at)<=settled)).at(-1);return last?{at:last.at||'',current:last.current===true,amount:Number.isSafeInteger(last.amount)?last.amount:null}:null;};
export function deskModel(p){
  const r=requestOf(p);if(!r)return null;
  const note=(r.notes||[]).at(-1)||null,assets=p?.studio?.assets||[],a=r.answers||{},proposal=r.modelProposal,direction=r.directionProposal;
  const canDirect=r.status==='confirmed'&&!(r.rounds||[]).length&&a.package!=='photo'&&(!direction||direction.status==='open'||direction.status==='declined'&&direction.round<2);
  // 크몽 주문(12-07): 결제를 크몽으로 확인했거나(받은 곳 · 선결제) 손님이 「크몽」 칸을 고른 주문 — 직원 화면에 크몽 메시지 한 줄 도우미를 띄운다.
  // 직원 도우미도 손님 화면과 같은 크몽 판정(kmongPaid — GA6 v3)을 쓴다: 옛 방식으로 계좌를 안내한 뒤 받은 곳을 비워 크몽으로 적힌 결제를 크몽으로 띄우지 않게.
  const kmongOrder=kmongPaid(r);
  return {id:p.id,number:r.number,status:r.status,at:r.submittedAt||'',title:p.title,kmongPrepaid:!!r.kmongPrepaid,kmongOrder,marketing:a.marketingConsent===true?(r.contact?.marketingWithdrawn?'off':'on'):'',revisionsAgreed:Number.isSafeInteger(direction?.revisions)?direction.revisions:pkgOf(a)?.revisions??null,/* GB4(v3): 납품 없이 보관한 건을 납품 완료로 보지 않는다. */ delivered:Boolean(p?.closeout?.deliveryKey)||(p?.closeout==null&&(p?.stage==='delivered'||currentFinals(p).length>0)),contact:p.contact||'',mail:p.mail||null,brief:briefRows(filled(r)).map(row=>[row.key,row.missing==='없음'?'없음':row.missing?`비어 있음 — ${row.missing}`:row.value]),files:assets.filter(asset=>asset.mimeType?.startsWith('image/')&&asset.author==='customer').map(asset=>({src:assetUrl(asset),label:asset.fileName,size:''})),staffFiles:assets.filter(asset=>asset.mimeType?.startsWith('image/')&&asset.author!=='customer'&&!['progress','bonus','cut','gift'].includes(asset.purpose)).map(asset=>({src:assetUrl(asset),label:asset.fileName,size:''})),payment:r.payment||null,
    // 작업 소식(운영 조각 4): 서버가 안다고 알릴 때만(progressFeed). 소식마다 붙인 그림(직원 주소) · 소식 전용 그림 수(40장 상한).
    // 보너스 꾸러미(12-18): 서버가 칸을 실었을 때만(꾸러미가 있는 상품 — 앞 판 서버에는 칸이 없어 데스크가 그리지 않는다). 파일은 직원 주소.
    bonus:deskBonus(p?.studio?.bonus,approvedCutOf(p)),cuts:deskCuts(p),gifts:deskGifts(p),
    progressFeed:!!r.progressFeed,progress:(Array.isArray(r.progress)?r.progress:[]).map(item=>({id:item.id,state:item.state,stage:item.stage||'',step:item.stage==='make'&&typeof item.step==='string'?item.step:'',text:item.text||'',at:item.at||'',postedAt:item.postedAt||'',withdrawnAt:item.withdrawnAt||'',pictures:(item.assets||[]).map(id=>assets.find(asset=>asset.id===id)).filter(asset=>asset&&assetUrl(asset)).map(asset=>({id:asset.id,src:assetUrl(asset),...(String(asset.mimeType||'').startsWith('video/')?{video:true}:{})}))})),progressUsed:assets.filter(asset=>asset.purpose==='progress').length,paymentFlow:!!r.paymentFlow,paymentGuide:!!r.paymentGuide,payPhase:payPhase(r,seatOf(p)),payTold:payToldOf(p),...(said=>({payReadable:!!payAccount(said.text)||!!said.card&&!payTriesAccount(said.text),payCopy:payAccount(said.text)}))(payGuideParts(r.payment?.guide)),dueChange:!!r.dueChange&&!['delivered','archived'].includes(p?.stage),seat:p?.seat?.state==='queue'?{noticeDate:p.seat.noticeDate||'',when:seatWhen(p.seat.noticeDate)}:null,seats:p?.seats||null,seatKind:a.package==='photo'?'photo':'video',payWaiting:payState(r),payAmount:Number.isSafeInteger(r.payment?.amount)?r.payment.amount:Number.isSafeInteger(direction?.price)?direction.price:pkgOf(a)?Math.round(pkgOf(a).price*10000):null,payDays:pkgOf(a)?.days||null,attachments:[...assets.filter(asset=>!['progress','bonus','cut','gift'].includes(asset.purpose)&&!asset.mimeType?.startsWith('image/')&&assetUrl(asset)).map(asset=>({id:asset.id,label:asset.fileName,url:assetUrl(asset)})),...(p.intake?.files||[]).map(file=>({id:file.id,label:file.fileName,url:`/api/client-projects/${p.id}/intake-files/${file.id}`}))],checks:deskChecks(p),note,asks:r.asks||[],rounds:r.rounds||[],modelProposal:proposal?{...proposal,modelName:modelCard(proposal.modelId)?.name||'',
      // 옷 · 머리(11-12): 손님이 모델을 정하며 고른 값(modelProposal.look). 하나라도 골랐을 때만 한 줄.
      ...(proposal.status==='accepted'&&proposal.look&&modelLooks(proposal.modelId)?(look=>look.outfit||look.hair?{lookText:`옷 ${look.outfitLabel||'맡김'} · 머리 ${look.hairLabel||'맡김'}`}:{})(lookOf(proposal.modelId,proposal.look)):{})}:null,needsModel:!direction&&!canDirect&&!a.models?.length&&!MODEL_OPTIONAL_CHOICES.includes(a.modelChoice)&&proposal?.status!=='accepted'&&proposal?.status!=='open',confirmed:r.status==='confirmed',
    direction:direction?{round:direction.round,status:direction.status,names:direction.options.map(option=>option.name),chosen:direction.options.find(option=>option.id===direction.chosenId)?.name||'',answer:direction.answer||'',options:direction.options.map(option=>({id:option.id,name:option.name})),
      // 옷 · 머리(11-10): 손님이 방향과 함께 고른 값(proposal.look). 고른 · 정리한 방향에 카탈로그 모델이 있을 때만.
      // 그 뒤 손님이 다른 모델로 바꿨으면(글 콘티의 「다른 모델로 바꾸기」) 옛 모델의 값이라 보이지 않는다 — 지금 값은 제작 설계 요약이 보인다.
      // 바꿨다가 처음 모델로 되돌려도 값은 비워져 있으므로(맡김), 그때 고른 값이 지금 의뢰 기록의 값과 같을 때만 보인다.
      ...(['chosen','settled'].includes(direction.status)&&direction.modelId&&direction.look&&modelLooks(direction.modelId)&&(!a.models?.[0]||a.models[0]===direction.modelId&&(a.outfit||'')===(direction.look.outfit||'')&&(a.hair||'')===(direction.look.hair||''))?{look:(look=>`옷 ${look.outfitLabel||'맡김'} · 머리 ${look.hairLabel||'맡김'}`)(lookOf(direction.modelId,direction.look))}:{})}:null,
    canDirect,
    canSettle:direction?.status==='declined'&&direction.round>=2&&!(r.rounds||[]).length,
    // 문의와 답(조각 B2): 손님 문의와 손님에게 보이는 답 · 답할 문의 수(제작 보드와 같은 값).
    talk:deskTalk(p),
    // 인플루언서 광고 의뢰(조각 ②): 직원 보기의 의뢰 그대로(paid.ref 포함). 납품한 프로젝트에서도 desk가 이 칸을 그린다.
    people:peopleRequests(p),
    // 추가 서비스 요청(2026-12-07) · 현재 방 상태(카톡 안내 추천 단계) · 통계 대기 수.
    addons:Array.isArray(p?.studio?.addons?.requests)?p.studio.addons.requests:[],
    roomState:roomState(p),...(roomState(p)==='review'?{reviewPhase:reviewPhase(p)}:{}),
    pendingSalesUploads:Number(p?.pendingSalesUploads||0),
    // 돌려보낸 까닭(12-25): 지금 돌려받은 판의 까닭은 「대표 검수」 칸이 이미 보이니, 여기에는 그 앞의 것만 싣는다. 어느 광고나 글을 보고 오셨는지는 의뢰 하나에 하나다.
    returns:(Array.isArray(p?.studio?.draftReturns)?p.studio.draftReturns:[]).filter(item=>item?.note&&!(r.pendingRound?.status==='returned'&&r.pendingRound.id===item.id)).slice(-6).reverse().map(item=>({kind:item.kind||'',round:Number(item.round)||0,note:String(item.note),at:item.at||'',by:item.by||''})),
    ...(typeof p?.studio?.cameFrom==='string'&&p.studio.cameFrom?{cameFrom:p.studio.cameFrom}:{}),
    // 손님이 의뢰와 함께 보낸 우리 가게 한 장(12-25): 값, 운영 조건, 말투처럼 의뢰서에 칸이 없는 줄까지 데스크가 펼쳐 본다.
    ...(Object.keys(a.sheet||{}).length?{sheet:a.sheet}:{}),
    // 1차안 대표 검수(12-18): 이 직원이 대표인지 · 검수 대기 판(직원 보기 pendingRound). 대기 판의 컷은 손님 방과 같은 순서로 그림 주소와 요청 뒤 고쳐졌는지를 붙인다.
    reviewer:!!p?.draftReviewer,...(p?.draftApproverSet===false?{approverMissing:true}:{}),...(r.draftReview?{draftReview:true}:{}),...(r.pendingRound?{pending:pendingOf(r.pendingRound,p)}:{}),
    // 제작 세부 단계(12-18): 서버가 안다고 알릴 때만(makeSteps — 옛 서버에 모르는 동작을 보내지 않게, 설계 검수 CA2). 칸은 제작 중일 때만 선다.
    makeSteps:!!r.makeSteps,...(r.makeSteps?{stepNames:Object.fromEntries(makeStepsOf(r.answers?.package==='photo').map(step=>[step.id,step.name]))}:{}),...(r.makeSteps&&roomState(p)==='make'?{make:deskMake(r)}:{}),
    // 사진 상품: 내부 확인 화면이 판 이름 · 단계 이름 · 결제 안내를 사진 말로 쓴다(영상 상품은 키가 없다).
    ...(a.package==='photo'?{photo:true}:{})};
}
// 데스크 「제작 단계」 칸(12-18): 손님 띠와 같은 칸, 지금 칸, 칸마다 올린 소식 수와 초안 수, 지금 칸으로 온 때.
function deskMake(r){
  const steps=makeStepsOf(r.answers?.package==='photo'),now=makeStepIndex(r),list=Array.isArray(r.progress)?r.progress:[];
  const count=(id,state)=>list.filter(item=>item.stage==='make'&&item.step===id&&item.state===state).length;
  return {now,at:typeof r.make?.at==='string'?r.make.at:'',steps:steps.map((item,i)=>({id:item.id,no:String(i+1).padStart(2,'0'),name:item.name,posted:count(item.id,'posted'),drafts:count(item.id,'draft'),state:i<now?'done':i===now?'now':'next'}))};
}
// i18n-skip-end
