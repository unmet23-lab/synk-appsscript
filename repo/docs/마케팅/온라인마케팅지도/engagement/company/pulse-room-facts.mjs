// 고객 방이 지금 보이는 차례 · 글 · 받으실 날 · 정한 수정 횟수를 서버에서 같은 규칙으로(운영 조각 5 — 자동 안내 사실 보강, 2026-11-12).
// 화면의 정본은 public/pulse-app/room-view.mjs(roomState · ROOM_COPY · roomBrief의 받으실 날) · film-views.mjs(왼쪽 글 copyBase) · request-data.mjs(PACKAGES)다.
// 서버는 그 파일을 가져오지 않는다 — 그 파일은 화면만 따로 바꿔 올리는 정적 묶음(deploy/static/policy.json)에 들어 서버 동작이 화면 교체로 바뀌면 안 된다
// (deploy-static-swap.test.mjs 「no server module imports … the static set would carry」). 대신 pulse-auto-reply-facts.test.mjs 「고객 방 일치」가 화면 함수와 글자까지 같은지 견준다 —
// 화면 글 · 차례 규칙을 바꾸면 이 파일도 함께 고친다(시험이 떨어진다). 재료는 손님 보기(customerSnapshot)뿐이다.

import {buildCustomerPreviewApproval,previewSuperseded} from './client-preview-approval.mjs';
import {waitingPayNotice} from './pulse-pay-notices.mjs';

// 크몽 결제 단일 공용 판정(Fable 설계 검토 12-07): pulse-requests · pulse-mail · pulse-auto-reply가 모두 이 한 함수를 쓴다.
// 옛 판 ref 추정은 은행명 · 단순 날짜 메모를 제외해 일반 계좌 입금 메모가 크몽으로 섞이지 않게 한다.
const KMONG_REF=/(?:^|[^0-9A-Za-z])[0-9A-Za-z-]*\d{4,}[0-9A-Za-z-]*/,BANK_REF=/계좌|무통장|이체|입금|송금|은행|뱅크|신한|국민|우리|하나|농협|기업|카카오|토스|케이뱅크|씨티|대구|부산|광주|전북|수협|우체국|새마을|신협|bank|transfer/i,DATE_ONLY_REF=/^\s*20\d{6}(?:\s|$)/;
export function kmongPaidRequest(request){
  const pay=request?.payment;if(pay?.status!=='confirmed'||pay.channel!=='kmong')return false;
  if(pay.prepaid===true||!!pay.kmongOrderNo||pay.kmongExplicit===true)return true;
  const log=Array.isArray(request?.paymentLog)?request.paymentLog:[],lastCancel=log.map(entry=>entry?.kind).lastIndexOf('cancelled'),curLog=lastCancel>=0?log.slice(lastCancel+1):log;
  /* GA7 · GA23(v4-r2): 현재 결제 회차에 실제 받는 계좌 안내가 있으면 계좌이체다 — 메모에 크몽 낱말이 있어도 크몽으로 보지 않는다. */ const hasGuide=typeof pay.guide==='string'&&!!pay.guide.trim()||Array.isArray(pay.guides)&&pay.guides.length>0||curLog.some(entry=>typeof entry?.guide==='string'&&!!entry.guide.trim());
  if(hasGuide)return false;
  const requested=!!pay.requestedAt||log.some(entry=>entry?.kind==='requested'||entry?.kind==='request');
  const ref=typeof pay.ref==='string'?pay.ref:'';
  /* GE4(v4): 요청만 거친 옛 크몽 결제는 메모에 크몽 · 주문 번호가 함께 적혀 있으면(은행 · 상담 낱말 없이) 크몽 결제로 본다. */ if(requested)return /(?:크몽|kmong)/i.test(ref)&&!/상담/.test(ref)&&KMONG_REF.test(ref)&&!BANK_REF.test(ref);
  return KMONG_REF.test(ref)&&!BANK_REF.test(ref)&&!DATE_ONLY_REF.test(ref);
}

// 패키지(request-data.mjs PACKAGES의 서버 쪽 — 이름 · 기간 · 수정 횟수만). 기업은 기간 · 횟수가 협의라 없다.
export const ROOM_PACKAGES=Object.freeze({
  s15:{label:'15초',title:'한 편',days:10,revisions:2},
  s30:{label:'30초',title:'30초 + 15초 · 6초 편집본',days:14,revisions:3},
  s60:{label:'60초',title:'브랜드 필름, 또는 30초 시리즈 3편',days:21,revisions:3},
  corp:{label:'기업',title:'기업 홍보영상'},
  photo:{label:'사진',title:'모델이 제품을 든 사진 5장',days:3,revisions:2,photo:true},
});
// 단계 다섯(room-view.mjs ROOM_STAGES · STAGE_OF, 머리 단계 줄 이름은 film-views.mjs stageName — 사진 상품의 셋째는 「첫 장 확인」, 다섯째는 「사진과 납품」).
export const ROOM_STAGE_NAMES=Object.freeze({request:'01 의뢰서',check:'02 담당자 검토',draft:'03 영상 전 확인',make:'04 제작',review:'05 영상과 납품'});
const PHOTO_STAGE_NAMES=Object.freeze({...ROOM_STAGE_NAMES,draft:'03 첫 장 확인',review:'05 사진과 납품'});
export const roomStageName=(id,photo=false)=>Object.hasOwn(ROOM_STAGE_NAMES,id)?(photo?PHOTO_STAGE_NAMES:ROOM_STAGE_NAMES)[id]:'';
// 제작 단계 안의 세부 단계(12-18 제작 과정 공유 설계 3절). 화면 짝은 public/pulse-app/room-view.mjs MAKE_STEPS다 — pulse-make-steps-screen.test.mjs가 두 목록이 글자까지 같은지 견준다.
// id는 저장 값(studio.request.make.step · 작업 소식 step)이라 바꾸지 않는다. 이름과 한 문장은 손님 방 띠, 알림, 자동 안내가 함께 쓴다.
const step=(id,name,text)=>Object.freeze({id,name,text});
export const MAKE_STEPS=Object.freeze({
  film:Object.freeze([
    step('sound','목소리와 음악','광고의 목소리와 음악을 먼저 만들어요. 컷은 이 박자에 맞춰요.'),
    step('cuts','컷 만들기','확인하신 장면 이미지를 움직이는 컷으로 만들어요.'),
    step('check','내부 검수','만든 컷을 저희가 먼저 한 컷씩 보며 움직임과 얼굴, 화면 글자를 확인해요.'),
    step('words','대사와 자막','대사 길이와 자막 줄을 영상 박자에 맞춰 다듬어요.'),
    step('polish','완성본 보강','이어 붙인 첫 완성본에서 모자란 컷을 다시 만들고 색과 소리를 맞춰요.'),
    step('final','마지막 확인','보내 드리기 전에 처음부터 끝까지 한 번 더 봐요.'),
  ]),
  photo:Object.freeze([
    step('shots','나머지 장 만들기','확인하신 첫 장과 같은 결로 나머지 장을 만들어요.'),
    step('check','내부 검수','만든 사진을 한 장씩 보며 얼굴과 손, 제품 모양을 확인해요.'),
    step('polish','보정과 다듬기','색과 빛을 맞추고 올릴 곳에 맞는 크기로 다듬어요.'),
    step('final','마지막 확인','보내 드리기 전에 모든 사진을 한 번 더 봐요.'),
  ]),
});
export const makeStepsOf=photo=>MAKE_STEPS[photo?'photo':'film'];
// 지금 세부 단계(room-view.mjs makeModel과 같은 규칙): 기록이 없거나 모르는 id면 첫 칸이다.
export function makeStepOf(r){
  const steps=makeStepsOf(r?.answers?.package==='photo'),at=steps.findIndex(item=>item.id===r?.make?.step),index=at<0?0:at;
  return {...steps[index],index,count:steps.length};
}
const STAGE_OF={write:'request',check:'check',ask:'check',direction:'draft',redirect:'draft',model:'draft',prepare:'draft','prepare-images':'draft',script:'draft',images:'draft',revise:'draft',pay:'draft',make:'make',review:'review',deliver:'review',done:'review'};
// 상태마다 고객 방 왼쪽 글(room-view.mjs ROOM_COPY — 단추는 뺐다).
const COPY={
  write:{turn:'you',title:'의뢰서를 써 주세요',text:'제품 이름, 올릴 곳, 사진 몇 장이면 시작할 수 있어요. 모르는 칸은 저희가 제안해요.'},
  check:{turn:'us',title:'의뢰서를 잘 받았어요',text:'보내 주신 의뢰서를 확인하고 있어요. 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 방향 두 안을 보내 드려요.'},
  ask:{turn:'you',title:'이것만 더 알려 주세요',text:'아래 칸만 채워 주시면 바로 이어서 만들어요.'},
  direction:{turn:'you',title:'두 방향 중 하나를 골라 주세요',text:'요청하신 내용은 그대로 두고, 무엇으로 기억에 남길지만 나눠 봤어요. 고르시면 글 콘티를 보내 드려요.'},
  redirect:{turn:'us',title:'새 방향을 준비하고 있어요',text:'주신 말씀으로 같은 값에 한 번 더 제안해 드려요.'},
  model:{turn:'you',title:'이 모델로 갈까요?',text:'장면을 만들기 전에 모델부터 정해요. 마음에 들면 그대로, 아니면 다른 모델을 골라 주세요.'},
  prepare:{turn:'us',title:'글 콘티를 쓰고 있어요',text:'광고가 남길 한 문장과 컷마다 들어갈 내용을 글로 먼저 보내 드려요.'},
  'prepare-images':{turn:'us',title:'장면 이미지를 만들고 있어요',text:'확인하신 글 콘티대로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.'},
  script:{turn:'you',title:'글 콘티가 도착했어요',text:'광고가 남길 한 문장과 컷마다 들어갈 내용을 봐 주세요. 확인해 주시면 결제를 안내해 드려요.'},
  images:{turn:'you',title:'장면 이미지가 도착했어요',text:'컷마다 보고 의견을 남겨 주세요. 괜찮으면 그대로 제작을 시작해요.'},
  revise:{turn:'us',title:'의견을 반영하고 있어요',text:'보내 주신 의견대로 고쳐서 다시 보내 드려요.'},
  make:{turn:'us',title:'확인하신 컷으로 만들고 있어요',text:'목소리와 음악을 먼저 만들고 그 박자에 컷을 맞춰요. 다음에 받으실 것은 소리까지 들어간 영상이에요.'},
  review:{turn:'you',title:'영상이 도착했어요',text:'영상을 봐 주세요. 고칠 곳은 보면서 바로 남길 수 있어요.'},
  deliver:{turn:'you',title:'완성본을 받으세요',text:'올릴 곳에 맞는 파일을 내려받으실 수 있어요.'},
  pay:{turn:'us',title:'글 콘티를 확인해 주셨어요',text:'결제 안내를 곧 이 방에 적어 드려요. 결제가 확인되면 장면 이미지를 만들기 시작해요.'},
  done:{turn:'done',title:'의뢰를 잘 마쳤어요',text:'함께 만들어 주셔서 고마워요. 완성본은 보관 기간 안에 이 방에서 다시 받으실 수 있어요.'},
};
const requestOf=p=>p?.studio?.request&&typeof p.studio.request==='object'?p.studio.request:null;
const versionsOf=(p,kind)=>(Array.isArray(p?.versions)?p.versions:[]).filter(v=>v?.kind===kind);
const lastRound=r=>(Array.isArray(r?.rounds)?r.rounds:[]).at(-1)||null;
// 결제 차례(room-view.mjs payState).
export function roomPayState(r){
  if(!r||r.payment?.status==='confirmed')return false;
  if(r.payment?.status==='requested'||r.payment?.status==='cancelled')return true;
  if(r.answers?.package==='photo')return (r.rounds||[]).some(round=>round.kind==='images'&&round.approvedAt);
  return !!r.scriptApprovedAt&&!(r.rounds||[]).some(round=>round.kind==='images');
}
// 결제 단계(12-03 결제 카드 설계 검토): 결제 카드 · 차례 · 알림 · 메일 · 자동 안내가 모두 이 값 하나로 판정한다(화면 짝은 room-view.mjs payPhase).
// none(결제 차례 전) · waiting(결제 차례, 요청 전) · seat(제작 자리 대기) · preparing(요청했는데 결제 안내가 없음 — 크몽 때 열린 요청) · open(요청 + 안내) · cancelled · confirmed.
export function roomPayPhase(r,seat=null){
  const status=r?.payment?.status;
  if(status==='confirmed'||status==='cancelled')return status;
  if(status==='requested')return typeof r.payment.guide==='string'&&r.payment.guide.trim()?'open':'preparing';
  if(!roomPayState(r))return 'none';
  return seat?'seat':'waiting';
}
// 열린 결제 안내에 카드 결제 주소가 있는가(12-24, room-view.mjs payGuideParts와 같은 규칙). 자동 안내가 카드 단추가 있을 때만 카드로 결제할 수 있다고 말한다.
export function roomPayCard(r){
  const line=roomPayPhase(r)==='open'?/^[ \t]*(?:카드 결제|Card payment)[ \t]*:[ \t]*(https:\/\/\S+)[ \t]*$/im.exec(r.payment.guide):null;if(!line)return false;
  try{const url=new URL(line[1]);return !url.username&&!url.password&&/\.[a-z][a-z0-9-]*\.?$/i.test(url.hostname);}catch{return false;}
}
// 열린 결제 안내에서 손님이 복사할 계좌번호(12-24, room-view.mjs payAccount와 같은 규칙. 줄 이름과 accountsIn은 글자까지 같다). 없으면 빈 글 — 입금 알림도 이 번호가 있는 안내에만 받는다.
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
export function roomPayAccount(r){
  if(roomPayPhase(r)!=='open')return '';
  const found=[...r.payment.guide.replace(/\r/g,'').matchAll(PAY_ACCOUNT_LINE)].map(line=>accountsIn(line[1])).filter(hits=>hits.length);
  return found.some(hits=>hits.length>1)||new Set(found.map(hits=>hits[0].number.replace(/-/g,''))).size!==1?'':found[0][0].number;
}
// 결제 차례의 차례(room-view.mjs PAY_TURN과 같다): 결제 안내를 기다리는 동안은 저희 차례, 안내가 오거나 거둔 뒤에는 손님 차례.
export const ROOM_PAY_TURN=Object.freeze({waiting:'us',seat:'us',preparing:'us',open:'you',cancelled:'you'});
// 영상 확인의 단계(room-view.mjs reviewPhase): 보낸 의견을 고치는 중 · 고친 시안에 의견이 들어갔는지 보는 중 · 승인 뒤 최종본을 만드는 중은 저희 차례다.
// 손님 보기에는 서버가 정한 승인 판정(previewApproval)이 실려 있다. 없으면(직원 원본) 같은 함수로 정한다.
const REVIEW_PHASE=Object.freeze({feedback_pending:'revising',team_review:'checking',approved:'approved'});
export function roomReviewPhase(p){
  const latest=versionsOf(p,'preview').at(-1);if(!latest)return 'open';
  // 손님이 의견 초안을 적는 동안(draft_pending)에도 제작팀이 고치는 중인지 확인하는 중인지는 그대로다 — 초안을 빼고 본 판정(underlying)으로 단계를 정한다(12-05 검수).
  const approval=latest.id&&p.previewApproval?.versionId===latest.id?p.previewApproval:buildCustomerPreviewApproval(p);
  return REVIEW_PHASE[approval.status==='draft_pending'&&approval.underlying||approval.status]||'open';
}
// 납품한 뒤 고친 시안이 새로 올라오면 그 시안의 최종본이 올 때까지 다시 「영상 확인」이다(room-view.mjs awaitsNewFinal과 같은 규칙 — 최종본은 승인한 시안에 묶이고, 묶음 표시가 없는 옛 기록은 그 시안 뒤에 올린 것).
function awaitsNewFinal(p){
  const all=Array.isArray(p?.versions)?p.versions:[],at=all.findLastIndex(v=>v?.kind==='preview');if(at<0||!versionsOf(p,'final').length)return false;
  return !all.some((v,i)=>v?.kind==='final'&&(v.approvedPreviewId?v.approvedPreviewId===all[at].id:i>at));
}
// 제작을 승인한 뒤 고쳐 보낸 판을 다시 확인하는 차례(12-19, room-view.mjs roomReopened와 같은 규칙).
export function roomReopened(p){
  const r=requestOf(p),round=lastRound(r);
  if(!r?.approvedAt||!Number.isInteger(r.approvedRound)||!(round?.round>r.approvedRound)||round.kind==='images'&&round.approvedAt)return false;
  return !versionsOf(p,'preview').length||previewSuperseded(p);
}
// 시안 뒤에 고친 장면 이미지 판까지 다시 확인받아 새 시안을 만드는 중(room-view.mjs roomRemaking와 같은 규칙).
export function roomRemaking(p){
  const round=lastRound(requestOf(p));
  return round?.kind==='images'&&!!round.approvedAt&&previewSuperseded(p);
}
// 고객 방의 지금 상태(room-view.mjs roomState).
export function roomStateOf(p){
  const r=requestOf(p),round=lastRound(r);
  // 최종본이 있으면 지금 시안의 최종본이 왔는지만 본다. 단계 이름은 최종본이 없을 때만 본다(195 핵심 검수 GB9).
  if(versionsOf(p,'final').length?!awaitsNewFinal(p):p?.stage==='delivered')return p?.closeout?.receipt?'done':'deliver';
  if(!roomReopened(p)){
    if(versionsOf(p,'preview').length&&!roomRemaking(p))return 'review';
    // 결제를 거두거나 다시 요청한 동안은 만들고 있지 않다(서버도 시안을 받지 않는다) — 아래 결제 차례로 간다(12-19).
    if((r?.approvedAt||p?.stage==='producing')&&!['requested','cancelled'].includes(r?.payment?.status))return 'make';
  }
  if(!r||r.status==='writing')return 'write';
  if(r.asks?.some(ask=>ask.status==='open'))return 'ask';
  if(roomPayState(r))return 'pay';
  if(!round&&r.directionProposal?.status==='open')return 'direction';
  if(!round&&r.directionProposal?.status==='declined')return 'redirect';
  if(r.modelProposal?.status==='open')return 'model';
  if(round&&!round.approvedAt&&!round.feedbackAt)return round.kind==='script'?'script':'images';
  if(round&&!round.approvedAt)return 'revise';
  if(round?.kind==='script'&&round.approvedAt)return 'prepare-images';
  if(r.status==='confirmed')return 'prepare';
  return 'check';
}
// 제작을 승인한 뒤 고쳐 보낸 판의 글(film-views.mjs REOPENED_COPY, 단추는 뺐다).
const REOPENED_COPY={
  script:{film:{title:'고친 글 콘티가 도착했어요',text:'제작을 시작한 뒤에 고친 글 콘티예요. 보시고 맞으면 확인해 주세요. 확인해 주시면 장면 이미지도 이 글에 맞춰 고쳐요.'}},
  images:{film:{title:'고친 장면 이미지가 도착했어요',text:'제작을 시작한 뒤에 고친 판이에요. 컷마다 보고 괜찮으면 다시 확인해 주세요. 확인해 주시면 이 판대로 이어서 만들어요.'},
    photo:{title:'고친 첫 장이 도착했어요',text:'제작을 시작한 뒤에 고친 첫 장이에요. 보고 괜찮으면 다시 확인해 주세요. 확인해 주시면 나머지 장도 이 결로 만들어요.'}},
  'prepare-images':{film:{title:'장면 이미지를 고치고 있어요',text:'확인하신 글 콘티에 맞춰 장면 이미지를 고치고 있어요. 다 되면 다시 보여 드려요.'}},
};
// 그 상태의 왼쪽 글(film-views.mjs copyBase — 방향을 고른 뒤 · 두 번째 제안도 거절한 뒤 · 사진 상품 · 결제 상태로 글이 갈린다). 메일 꼬리 · 맞춤 인물 카드는 넣지 않는다.
// 완성본을 방의 문 앞에서 바로 저장하실 수 있는가(room-view.mjs ownKeep과 같은 규칙): 영상은 본편이, 사진은 이번 납품의 사진이 올린 파일일 때다. 밖의 주소로만 드린 납품은 아니다.
function keepsHere(p,photo){
  const versions=Array.isArray(p?.versions)?p.versions:[],at=versions.findLastIndex(v=>v?.kind==='preview'),preview=versions[at],finals=versionsOf(p,'final');
  const group=preview?versions.filter((v,i)=>v?.kind==='final'&&(v.approvedPreviewId?v.approvedPreviewId===preview.id:i>at)):finals;
  const file=v=>typeof v?.media?.url==='string'&&!!v.media.url,type=(v,kind)=>!!v?.media?.mimeType?.startsWith(kind);
  if(photo)return group.some(v=>type(v,'image/')&&file(v));
  const list=preview?group:finals.slice(-1),mains=list.filter(v=>v?.requirementId==='video'),film=v=>type(v,'video/');
  return file(mains.find(film)||mains.find(v=>!v?.media&&!!v?.url)||list.find(film)||mains[0]||list[0]);
}
function copyOf(state,r,photo,seat,review='open',reopened=false,keep=false,told=false){
  const pay=r.payment?.status||'',d=r.directionProposal;
  const chosen=!!d&&Array.isArray(d.options)&&d.options.some(option=>option?.id===d.chosenId),last=!!d&&d.round>=2,options=Array.isArray(d?.options)?d.options.length:0;
  // 크몽 선결제(12-07 — room-view.mjs kmongPrepaid): 확인한 크몽 결제 가운데 먼저 결제하고 들어온 주문.
  const prepaid=pay==='confirmed'&&r.payment?.channel==='kmong'&&r.payment?.prepaid===true;
  if(state==='pay'){
    // 결제 단계(roomPayPhase)로 글과 차례를 가른다 — 결제 카드 · 알림 · 메일 · 직원 목록과 같은 판정(12-03 결제 카드 설계 검토).
    const phase=roomPayPhase(r,seat),turn=ROOM_PAY_TURN[phase]||'us';
    if(phase==='cancelled')return {turn,title:'결제가 취소됐어요',text:photo?'다시 진행하시려면 담당자에게 알려 주세요. 보내 주신 자료는 그대로 있어요.':'다시 진행하시려면 담당자에게 알려 주세요. 보내 주신 자료와 글 콘티는 그대로 있어요.'};
    // 손님이 지금 안내대로 보냈다고 알린 뒤(12-24): 확인할 차례는 저희다 — 자동 안내가 다시 결제하라고 말하지 않게.
    if(phase==='open'&&told)return {turn:'us',title:'입금을 확인하고 있어요',text:'담당자가 확인하면 이 방에 바로 표시돼요. 더 하실 일은 없어요.'};
    if(phase==='open'&&roomPayAccount(r))return {turn,title:'결제해 주세요',text:photo?'안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들기 시작해요.':'안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요.'};
    if(phase==='open')return {turn,title:'결제해 주세요',text:photo?'결제 안내에 금액과 받는 계좌를 적어 두었어요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요.':'결제 안내에 금액과 받는 계좌를 적어 두었어요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요.'};
    if(phase==='preparing')return {turn,title:'결제 안내를 준비하고 있어요',text:'담당자가 받는 계좌를 곧 결제 안내에 적어 드려요. 그 안내대로 결제해 주시면 돼요.'};
    if(phase==='seat')return {turn,title:photo?'첫 장을 확인해 주셨어요':'글 콘티를 확인해 주셨어요',text:'지금은 제작 자리가 차 있어 결제 안내는 자리가 나는 대로 남겨 드려요.'};
    if(photo)return {turn,title:'첫 장을 확인해 주셨어요',text:'결제 안내를 곧 이 방에 적어 드려요. 결제가 확인되면 나머지 장을 만들어요.'};
  }
  if(reopened&&REOPENED_COPY[state])return {turn:COPY[state].turn,...(photo&&REOPENED_COPY[state].photo||REOPENED_COPY[state].film)};
  // 결제를 이미 확인한 방(먼저 결제한 주문)의 글 콘티: 확인하면 결제 안내가 아니라 바로 장면 이미지다(12-26).
  if(state==='script'&&pay==='confirmed')return {...COPY.script,text:'광고가 남길 한 문장과 컷마다 들어갈 내용을 봐 주세요. 확인해 주시면 바로 장면 이미지를 만들어요.'};
  if(state==='prepare-images'&&prepaid)return {turn:'us',title:'글 콘티를 확인해 주셨어요',text:'크몽에서 먼저 결제하신 주문이라 바로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.'};
  if(state==='prepare-images'&&pay==='confirmed')return {turn:'us',title:'결제를 확인했어요',text:'확인하신 글 콘티대로 컷마다 장면 이미지를 만들어요. 다 되면 알려 드려요.'};
  if(state==='prepare'&&chosen&&pay==='confirmed')return {turn:'us',title:'이 방향으로 정했어요',text:'광고가 남길 한 문장과 글 콘티를 만들어 보내 드려요. 결제는 이미 확인했으니 보시고 맞으면 바로 장면 이미지를 만들어요.'};
  if(state==='prepare'&&chosen)return {turn:'us',title:'이 방향으로 정했어요',text:'광고가 남길 한 문장과 글 콘티를 만들어 보내 드려요. 보시고 마음에 드시면 그때 결제를 안내해 드려요.'};
  if(state==='redirect'&&last)return {turn:'us',title:'담당자가 직접 연락드려요',text:'주신 의견을 바탕으로 담당자가 연락드려 함께 정해요. 정해지면 글 콘티를 보내 드려요.'};
  if(state==='model'&&photo)return {...COPY.model,text:'첫 장을 만들기 전에 모델부터 정해요. 마음에 들면 그대로, 아니면 다른 모델을 골라 주세요.'};
  if(state==='images'&&photo)return {...COPY.images,title:'첫 장이 도착했어요',text:'첫 장을 보고 의견을 남겨 주세요. 방향이 맞으면 나머지 장을 만들어요.'};
  if(state==='review'&&review==='revising')return {turn:'us',title:'의견을 반영하고 있어요',text:'보내 주신 의견대로 고쳐서 다시 보내 드려요.'};
  if(state==='review'&&review==='approved')return {turn:'us',title:'확정을 마쳤어요',text:'완성본을 준비하고 있어요. 올라오면 알려 드릴게요.'};
  if(state==='review'&&review==='checking')return {turn:'us',title:photo?'사진이 도착했어요':'영상이 도착했어요',text:'보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 확정할 수 있어요.'};
  if(state==='review'&&photo)return {...COPY.review,title:'사진이 도착했어요',text:'사진을 살펴봐 주세요. 고칠 곳은 보면서 바로 남길 수 있어요.'};
  if(state==='prepare'&&photo)return {turn:'us',title:'첫 장을 만들고 있어요',text:'보내 주신 사진과 의뢰서대로 첫 장을 먼저 보내 드려요. 방향이 맞으면 나머지 장을 만들어요.'};
  // 만드는 방: 첫 단계 뒤로는 지금 하는 일을 말한다(12-26, film-views.mjs copyBase와 같은 글).
  if(state==='make'&&!photo&&makeStepOf(r).index)return {...COPY.make,text:`${makeStepOf(r).text} 다음에 받으실 것은 소리까지 들어간 영상이에요.`};
  if(state==='make'&&photo)return {turn:'us',title:'확인하신 첫 장대로 만들고 있어요',text:'나머지 장을 같은 결로 만들고 있어요. 다음에 받으실 것은 완성 사진이에요.'};
  if(state==='check'&&prepaid&&!photo)return {...COPY.check,text:'크몽 결제를 확인했어요. 보내 주신 의뢰서를 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 방향 두 안을 보내 드려요.'};
  if(state==='check'&&photo)return {...COPY.check,text:'보내 주신 의뢰서를 확인하고 있어요. 평일 10~19시에 보고, 빠진 게 있으면 그 칸만 다시 여쭤요. 확인이 끝나면 첫 장을 먼저 보내 드려요.'};
  if(state==='direction'&&options>2)return {...COPY.direction,title:'세 방향 중 하나를 골라 주세요'};
  // 문 앞에서 바로 저장하는 방(12-25). 화면은 기기에 따라 「이 휴대폰」, 「이 컴퓨터」라고 말하는데 서버는 어느 기기인지 몰라 「이 기기」다.
  if(state==='deliver'&&keep)return {...COPY.deliver,text:'한 번 누르면 이 기기에 저장돼요.'};
  return COPY[state]||COPY.check;
}
// 「11월 17일」(room-view.mjs longDay의 한국어 꼴).
const longDay=day=>{const [y,m,d]=String(day||'').split('-').map(Number);return y?`${m}월 ${d}일`:'';};
// 받으실 날(room-view.mjs roomBrief의 「받으실 날」 줄): 결제를 확인했으면 그때 정한 날, 결제 차례면 「결제한 날부터 N일」, 담당자가 방향 제안에 날을 적었으면 그 날, 그 밖에는 패키지 기간(12-26).
// 고객 방은 보낸 의뢰서에 「길이와 구성」 줄이 있을 때(패키지를 골랐을 때)만 이 줄을 세운다.
// seat: 이 건이 지금도 자리 차례를 기다리면(손님 보기 project.seat) 날 없이 굳힌 제안에 「결제 안내는 자리가 나는 대로」를 붙인다 — 자리가 났으면 기간만(room-view.mjs roomBrief, 6-B 카본 A1).
function dueOf(r,pkg,seat=null){
  if(!r.submittedAt||!r.answers?.package)return '';
  const due=r.directionProposal?.dueDate,paidDue=r.payment?.status==='confirmed'?r.payment.dueDate||'':'',paying=roomPayState(r)&&pkg?.days;
  if(paidDue)return r.payment.dueChangedAt?`${longDay(paidDue)}(담당자가 다시 정한 날)`:`${longDay(paidDue)}(결제 확인 때 정한 날)`;
  /* GD8(v3): 필수 자료 확인 전에 먼저 결제한 크몽 선결제는 날을 아직 정하지 않았다 — 두 가지가 다 끝난 날부터 센다. */ if(r.payment?.status==='confirmed'&&r.payment.prepaid===true&&pkg?.days)return `결제와 필수 자료 확인이 모두 끝난 날부터 ${pkg.days}일`;
  if(paying)return `결제한 날부터 ${pkg.days}일`;
  if(due)return `${longDay(due)}(방향 제안에 적힌 날)`;
  if(pkg?.days)return seat&&r.directionProposal?.seat==='queue'?`결제한 날부터 ${pkg.days}일이에요. 결제 안내는 자리가 나는 대로 드려요`:`결제한 날부터 ${pkg.days}일`;
  return '구성에 맞춰 함께 정해요';
}
// 결제 카드의 자리 한 줄(film-views.mjs payCard — 결제 요청 전 · 이 건이 제작 자리 차례를 기다릴 때).
export function roomSeatLine(seat){
  return seat?.noticeDate?`지금은 제작 자리가 차 있어요. 결제 안내는 ${longDay(seat.noticeDate)}쯤 드려요.`:'지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.';
}
// 결제하는 법(결제 카드 film-views.mjs payCard): 영상은 「결제, 취소, 증빙」의 결제 글 그대로, 사진은 결제 카드의 세 걸음(사진 글)을 이은 것.
export function roomPayHow(photo){
  return photo?'담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요. 안내대로 결제하실 때 접수 번호를 함께 적어 주세요. 결제하시면 확인한 뒤 나머지 장을 만들어요.'
    :'글 콘티를 보시고 승인하시면 담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요. 안내대로 결제해 주시면 확인한 뒤 장면 이미지를 만들기 시작해요. 글 콘티까지는 값을 받지 않아요.';
}
// 손님 보기 하나에서 고객 방이 보이는 것. 의뢰서가 없는 프로젝트면 null.
// seat: 손님 보기의 project.seat(운영 조각 6-B — 이 건이 제작 자리 차례를 기다릴 때만, room-view.mjs payModel과 같은 조건).
export function customerRoomFacts(p){
  const r=requestOf(p);if(!r)return null;
  const seat=p?.seat?.state==='queue'?{noticeDate:/^\d{4}-\d{2}-\d{2}$/.test(p.seat.noticeDate||'')?p.seat.noticeDate:''}:null;
  const state=roomStateOf(p),pkg=Object.hasOwn(ROOM_PACKAGES,r.answers?.package??'')?ROOM_PACKAGES[r.answers.package]:null,photo=r.answers?.package==='photo',copy=copyOf(state,r,photo,seat,state==='review'?roomReviewPhase(p):'open',roomReopened(p),keepsHere(p,photo),/* 손님 보기에는 payment.notice 하나로, 저장된 행(운영판과 월 장부)에는 studio.payNotices로 있다. */ r.payment?.notice?.current===true||!!waitingPayNotice(p?.studio));
  // 정한 수정 횟수: 방향 제안에 적힌 것, 없으면 패키지 것(feedback-rounds-view.mjs · room-view.mjs payModel과 같은 값).
  const proposed=r.directionProposal?.revisions,revisions=Number.isSafeInteger(proposed)?proposed:pkg?.revisions??null;
  // 접수 번호: 고객 방 머리 · 결제 카드에 보이는 번호(결제할 때 입금 메모에 손님이 적는다).
  const number=typeof r.number==='string'&&/^P-[0-9A-Z-]{4,20}$/.test(r.number)?r.number:'';
  // 세부 단계(12-18): 제작 중일 때만 지금 칸의 이름과 한 문장 — 손님이 「어디까지 됐어요?」라고 물으면 자동 안내가 이 칸을 말한다.
  const sub=state==='make'?makeStepOf(r):null,makeStep=sub?{id:sub.id,name:sub.name,text:sub.text,order:sub.index+1,count:sub.count}:null;
  return {state,stage:(photo?PHOTO_STAGE_NAMES:ROOM_STAGE_NAMES)[STAGE_OF[state]||'check'],turn:copy.turn,title:copy.title,text:copy.text,photo,pkg,due:dueOf(r,pkg,seat),revisions,number,seat,payPhase:roomPayPhase(r,seat),makeStep};
}
