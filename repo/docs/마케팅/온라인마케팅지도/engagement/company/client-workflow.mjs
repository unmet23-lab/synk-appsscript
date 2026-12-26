import {randomUUID} from 'node:crypto';
import {clientFollowUpToday} from './client-projects.mjs';
import {buildClientProjectGroups} from './client-project-groups.mjs';
import {createClientTaskRechecksService} from './client-task-rechecks.mjs';
import {buildClientDeadlineOverlaps} from './client-deadline-overlaps.mjs';
import {clientRightsSourceVisible} from './client-rights-reminders.mjs';
import {openAddonRequests,addonCheckDue,addonCheckDate} from './pulse-addons.mjs';
import {createPulseCapacity} from './pulse-capacity.mjs';
import {roomPayPhase,roomReopened,roomStateOf} from './pulse-room-facts.mjs';
import {previewSuperseded} from './client-preview-approval.mjs';
import {bonusTodo} from './pulse-bonus.mjs';
import {waitingPayNotice} from './pulse-pay-notices.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const latestPreview=row=>row.versions.filter(version=>version.kind==='preview').at(-1);
// 사무실 수정 검토 칸에 쓰는 버전과 고객 코멘트. 항목의 versionId가 가리키는 버전(없거나 찾지 못하면 가장 최근 버전)을 보여 주고,
// 고객이 그 버전에 남긴 의견과 이 항목의 의견을 영상 시간 순(시간 없는 의견은 뒤)으로 낸다. 승인 표시는 의견이 아니라 뺀다.
// 파일은 직원 세션으로 읽는 같은 출처 주소 /api/client-media/<id>(범위 요청 206)로 준다. 프로젝트 화면의 /pulse/api/media는 고객 세션만 받는다
const clientMediaUrl=id=>'/api/client-media/'+encodeURIComponent(id);
const versionName=version=>[version?.media?.fileName,version?.fileName,version?.name].find(value=>typeof value==='string'&&value.trim())?.trim()||'';
const commentSeconds=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
function clientReviewSource(row,ownerName){
  return {
    versions:(Array.isArray(row.versions)?row.versions:[]).filter(version=>version&&typeof version.id==='string'),
    comments:(Array.isArray(row.messages)?row.messages:[]).filter(message=>message&&message.author==='customer'&&message.action!=='approve'),
    customerName:typeof row.customerName==='string'?row.customerName:'',
    ownerName,
    byVersion:new Map(),
    byId:null,
  };
}
const reviewComment=(source,message)=>({messageId:message.id,t:commentSeconds(message.seconds),text:typeof message.text==='string'?message.text:'',by:message.authorName||source.customerName,at:message.at||''});
const byReviewTime=(a,b)=>(a.t===null)-(b.t===null)||(a.t??0)-(b.t??0)||String(a.at).localeCompare(String(b.at))||String(a.messageId).localeCompare(String(b.messageId));
// 버전마다 버전 칸, 버전 줄, 의견 목록을 한 번만 만들고 그 버전을 가리키는 항목들이 함께 쓴다(같은 버전에 의견이 몰려도 항목마다 다시 추리고 줄 세우지 않는다)
function clientReviewVersion(source,version){
  const key=version?version.id:'';
  let entry=source.byVersion.get(key);
  if(!entry){
    entry={
      version:version?{id:version.id,label:version.label||'',kind:version.kind||'',name:versionName(version),createdAt:version.createdAt||'',url:version.url||'',media:version.media?.id?{url:clientMediaUrl(version.media.id),mimeType:version.media.mimeType||''}:null}:null,
      versions:source.versions.map(row=>({id:row.id,label:row.label||'',name:versionName(row),at:row.createdAt||'',now:!!version&&row.id===version.id})),
      comments:version?source.comments.filter(message=>message.versionId===version.id).map(message=>reviewComment(source,message)).sort(byReviewTime):[],
    };
    entry.ids=new Set(entry.comments.map(comment=>comment.messageId));
    source.byVersion.set(key,entry);
  }
  return entry;
}
function clientReviewFields(source,item){
  const version=(item.versionId&&source.versions.find(row=>row.id===item.versionId))||source.versions.at(-1)||null;
  const entry=clientReviewVersion(source,version);
  // 이 항목의 의견이 다른 버전에 달렸으면(고친 결과 버전을 가리키는 항목) 그 한 건만 더해 다시 줄 세운다
  let comments=entry.comments;
  if(item.messageId&&!entry.ids.has(item.messageId)){
    source.byId??=new Map(source.comments.map(message=>[message.id,message]));
    const own=source.byId.get(item.messageId);
    if(own)comments=[...comments,reviewComment(source,own)].sort(byReviewTime);
  }
  return {version:entry.version,versions:entry.versions,comments,ownerName:source.ownerName};
}
export const CLIENT_WORKFLOW_STATUS={open:'내 차례',in_progress:'고치는 중',review:'검토자 차례',changes_requested:'더 고쳐야 함',waiting_customer:'고객 차례',done:'끝남'};
export function clientWorkflowHref(projectId,versionId=null,messageId=null,seconds=null){
  const query=new URLSearchParams({tab:'workroom',section:'clients',project:projectId});
  if(versionId)query.set('version',versionId);
  if(messageId)query.set('message',messageId);
  if(Number.isFinite(seconds)&&seconds>=0)query.set('seconds',String(seconds));
  return '/?'+query;
}
// PULSE 작업실(직원 앱) 주소. 할 일의 href는 종류와 상관없이 고객 관리 주소로 둔다 — 홈 · 비서 추천 · 주간 요약 · 운영 점검이 그 주소만 받아서,
// 앱 주소를 href에 넣으면 단추가 눌리지 않고 비서 추천에서는 고객 일 전체가 빠진다. 앱에서 바로 할 일은 appHref에 따로 싣는다(고객 관리 「지금 할 일」이 새 창으로 연다).
export const pulseStaffHref=(projectId,tab)=>'/pulse-app/?'+new URLSearchParams({mode:'staff',project:projectId,tab});

// 의뢰서가 들어온 뒤 시안을 올리기 전까지: 의뢰마다 담당자 일감 하나. 단계는 고객 방과 같은 판정(roomStateOf · roomPayPhase)이라 방에 뜬 차례와 어긋나지 않는다.
// 시안을 올린 뒤는 고객 의견 · 시안 확인 · 납품 · 마감 일감이 맡는다. 제작 자리를 기다리는 건은 자리가 나야 움직이니 기다림으로 둔다.
const timeOf=(...values)=>values.find(value=>typeof value==='string'&&Number.isFinite(Date.parse(value)))||'';
const REPLY_NEWS='답이 오면 새 소식으로 알려 드려요.';
// text는 고객이 남긴 말만 담는다(사무실이 고객 이름 아래 그대로 보인다). 담당자가 할 일의 설명은 guide에 따로 싣고 고객 관리 「지금 할 일」이 보인다.
const saidOf=value=>typeof value==='string'?value.trim():'';
// 여러 컷에 남긴 의견은 한 줄로 잇는다. 첫 의견은 통째로, 다음 것은 600자 안에서 통째로만 담는다(컷마다의 전문은 장면 요청 일감에 있다).
const saidList=values=>values.map(saidOf).filter(Boolean).reduce((all,value)=>!all?value:all.length+value.length+3<=600?all+' / '+value:all,'');
// 두 답 가운데 늦게 온 것. 되물은 순서와 답한 순서는 다를 수 있다.
const laterAnswer=(a,b)=>!a?b:!b?a:timeOf(a.answeredAt)>timeOf(b.answeredAt)?a:b;
function requestTask(row,seatFor){
  const request=row.studio?.request;
  if(!request||typeof request!=='object'||request.status==='retired')return null;
  const state=roomStateOf(row),photo=request.answers?.package==='photo',direction=request.directionProposal,pay=request.payment;
  const rounds=Array.isArray(request.rounds)?request.rounds:[],round=rounds.at(-1),asks=Array.isArray(request.asks)?request.asks:[],open=asks.filter(ask=>ask?.status==='open');
  const answered=asks.filter(ask=>ask?.status==='answered').reduce(laterAnswer,null);
  const changes=(Array.isArray(row.studio?.sceneReviews)?row.studio.sceneReviews:[]).filter(review=>review?.author==='customer'&&review.status==='changes'&&review.round===round?.round);
  // 방향이나 모델을 정하며 함께 남긴 말 가운데 늦게 온 것. 담당자가 정리한 방향(settled)의 글은 고객 말이 아니다.
  const noted=[direction?.status==='chosen'?direction:null,['accepted','declined'].includes(request.modelProposal?.status)?request.modelProposal:null].filter(value=>saidOf(value?.answer)).reduce(laterAnswer,null);
  // 고칠 말: 지금 판의 컷 의견에, 그 의견을 보낸 뒤 모델을 고르며 남긴 말이 있으면 앞에 붙인다.
  // 룩 보드 · 가편집 소리 칸의 고칠 곳(12-18 — 판의 parts)도 「룩 보드: …」 · 「가편집 소리: …」로 함께 잇는다.
  const partChanges=(Array.isArray(round?.parts)?round.parts:[]).filter(part=>part?.status==='changes'&&saidOf(part.text)).map(part=>`${part.part==='sound'?'가편집 소리':'룩 보드'}: ${saidOf(part.text)}`);
  const revise=[...(noted&&timeOf(noted.answeredAt)>timeOf(round?.feedbackAt)?[noted.answer]:[]),...partChanges,...changes.map(review=>review.text)];
  const mine=(title,guide,statusLabel,since,{group='next',tab='desk',said=''}={})=>({group,status:state,title,text:saidOf(said),guide,statusLabel,since,tab});
  const theirs=(title,guide,since)=>({group:'waiting',status:'waiting_customer',title,text:'',guide,statusLabel:'고객 차례',since,tab:'desk'});
  // 손님이 지금 안내대로 보냈다고 알렸으면(12-24) 통장을 볼 차례다. 결제 확인은 담당자가 통장을 본 뒤에 한다.
  // 결제 카드는 방 상태와 상관없이 서므로(되묻는 동안 · 시안을 보는 동안) 여기서 먼저 본다.
  const told=waitingPayNotice(row.studio);
  if(told)return mine('입금을 확인할 차례예요',`고객이 ${told.amount?told.amount.toLocaleString('ko-KR')+'원을 ':''}입금했다고 알렸어요. 통장에서 보고, 맞으면 결제 확인을 적어 주세요.`,'입금 확인',told.at,{group:'reply'});
  switch(state){
    case 'write':return theirs('고객이 의뢰서를 쓰고 있어요','의뢰서를 보내면 새 소식으로 알려 드려요.',request.updatedAt);
    case 'check':return answered
      ?mine('고객 답이 왔어요','되물은 내용의 답을 보고, 다 갖춰졌으면 확인을 마쳐 주세요.','답 확인 전',answered.answeredAt,{group:'reply',said:laterAnswer(answered,noted).answer})
      :mine('새 의뢰가 왔어요','의뢰서와 사진을 보고 빠진 것이 있으면 되묻고, 다 있으면 확인을 마쳐 주세요.','새 의뢰',request.submittedAt,{group:'reply',said:noted?.answer||request.answers?.oneThing});
    case 'ask':return theirs('고객 답을 기다려요',`되물은 내용 ${open.length}가지를 기다려요. ${REPLY_NEWS}`,open.at(-1)?.at);
    case 'direction':return theirs('고객이 방향을 고르고 있어요',REPLY_NEWS,direction?.at);
    case 'redirect':return direction?.round>=2
      ?mine('고객에게 연락해 방향을 정해 주세요','두 번째 방향도 맞지 않는다고 했어요. 연락해서 정한 안으로 정리해 주세요.','직접 연락 필요',direction.answeredAt,{said:direction.answer})
      :mine('두 번째 방향을 보낼 차례예요','고객이 남긴 말을 보고 새 방향을 보내 주세요.','방향 다시 제안 전',direction?.answeredAt,{said:direction?.answer});
    case 'model':return theirs('고객이 모델을 고르고 있어요',REPLY_NEWS,request.modelProposal?.at);
    case 'script':return theirs('고객이 글 콘티를 보고 있어요',REPLY_NEWS,round?.sentAt);
    case 'images':return theirs(photo?'고객이 첫 장을 보고 있어요':'고객이 장면 이미지를 보고 있어요',REPLY_NEWS,round?.sentAt);
    case 'revise':return mine('고객 의견을 반영할 차례예요',revise.length>1?`고객이 남긴 의견 ${revise.length}가지대로 고친 새 판을 보내 주세요.`:'고객이 남긴 의견대로 고친 새 판을 보내 주세요.','의견 반영 중',round?.feedbackAt,{said:saidList(revise)});
    case 'prepare':return photo
      ?mine('첫 장을 보낼 차례예요','보내 준 사진과 의뢰서대로 첫 장을 만들어 보내 주세요.','첫 장 준비 중',request.confirmedAt,{said:noted?.answer})
      :!direction&&!rounds.length
      ?mine('방향 두 안을 보낼 차례예요','의뢰서 확인을 마쳤어요. 방향 두 안을 골라 보내 주세요.','방향 제안 전',request.confirmedAt,{said:noted?.answer})
      :mine('글 콘티를 보낼 차례예요','정한 방향으로 광고가 남길 한 문장과 컷마다 들어갈 내용을 써서 보내 주세요.','글 콘티 준비 중',timeOf(direction?.answeredAt,request.confirmedAt),{said:noted?.answer});
    case 'prepare-images':return mine('장면 이미지를 보낼 차례예요','확인받은 글 콘티대로 컷마다 장면 이미지를 만들어 보내 주세요.','장면 이미지 준비 중',roomReopened(row)&&timeOf(round?.approvedAt)>timeOf(pay?.confirmedAt)?round.approvedAt:timeOf(pay?.confirmedAt,round?.approvedAt),{said:noted?.answer});
    case 'pay':{
      const phase=roomPayPhase(request,seatFor(row)),done=photo?'고객이 첫 장을 확인했어요.':'고객이 글 콘티를 확인했어요.',since=timeOf(request.scriptApprovedAt,round?.approvedAt);
      if(phase==='open')return theirs('고객이 결제 안내를 보고 있어요','입금을 확인하면 결제 확인을 적어 주세요.',pay?.requestedAt);
      if(phase==='cancelled')return theirs('결제가 취소됐어요','고객이 다시 진행한다고 하면 결제 안내를 새로 보내 주세요.',pay?.cancelledAt);
      if(phase==='seat')return {...mine('제작 자리가 나면 결제 안내를 보내요',`${done} 지금은 제작 자리가 차 있어 자리가 나면 할 일로 올라와요.`,'제작 자리 대기',since,{group:'waiting'}),status:'seat'};
      if(phase==='preparing')return mine('결제 안내를 다시 보낼 차례예요','받는 계좌가 비어 있어 고객이 아직 결제하지 못해요. 계좌를 적어 다시 보내 주세요.','결제 안내 다시 보내기 전',pay?.requestedAt);
      return mine('결제 안내를 보낼 차례예요',`${done} 금액과 받는 계좌를 적어 결제 안내를 보내 주세요.`,'결제 안내 전',since);
    }
    case 'make':return photo
      ?mine('나머지 사진을 올릴 차례예요','확인받은 첫 장과 같은 결로 나머지 장을 만들어 올려 주세요.','제작 중',request.approvedAt,{tab:'review'})
      :mine('시안 영상을 올릴 차례예요','확인받은 장면대로 영상을 만들어 올려 주세요.','제작 중',request.approvedAt,{tab:'review'});
    default:return null;
  }
}

// Requests are projected from their authoritative project records. Repeated reads,
// server restarts and reassignment therefore never create duplicate messenger tasks.
export function createClientWorkflowService({store,clientProjects,clientDelivery=null,clientRights=null,clock=()=>new Date().toISOString()}){
  const taskRechecks=createClientTaskRechecksService({store}),capacity=createPulseCapacity({store,clock});
  function current(user){const live=store.get('users',user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);return live;}
  function participants(row){
    const owner=store.get('users',row.ownerId),reviewer=store.get('users',row.reviewerId);
    return {owner:owner?.active&&owner.role!=='viewer'?owner:null,reviewer:reviewer?.active&&reviewer.role!=='viewer'&&(reviewer.role==='admin'||reviewer.teamId&&reviewer.teamId===row.teamId)?reviewer:null};
  }
  function projection(user,row,today,sources){
    if(!clientRightsSourceVisible(row))return [];
    const {owner,reviewer}=participants(row),isOwner=owner?.id===user.id,isReviewer=reviewer?.id===user.id;
    if(!isOwner&&!isReviewer)return [];
    const preview=latestPreview(row),items=[];
    if(isOwner&&clientRights){
      const reminders=clientRights.reminders(user,row.id);
      for(const entry of reminders.items){
        const id=`client:${row.id}:rights:${entry.targetId}`,portfolio=entry.kind==='portfolio';
        sources?.set(id,{recordId:entry.recordId,sourceFingerprint:entry.sourceFingerprint,expiresAt:entry.expiresAt});
        items.push({id,kind:'client_rights_expiry',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&rights=1&rightsTarget='+encodeURIComponent(entry.targetId),title:(portfolio?'포트폴리오 공개 동의 기간':'자료 사용 기간')+(entry.daysRemaining<0?'이 지났어요':'이 끝나 가요')+' · '+entry.label,text:`${portfolio?'공개 동의':'사용 조건'}가 ${entry.expiresAt}까지예요. ${entry.daysRemaining<0?'이미 지났어요. 아직 쓰고 있는지, 늘릴지 봐 주세요.':'끝나기 전에 더 쓸지, 늘릴지 정해 주세요.'}${row.stage==='archived'?' 보관한 프로젝트라 보관을 풀어야 바꿀 수 있어요.':''}`,ownerId:row.ownerId,reviewerId:null,status:entry.status,statusLabel:entry.statusLabel,dueDate:entry.expiresAt,createdAt:entry.recordedAt,updatedAt:entry.recordedAt,actionLabel:'사용 조건 보기',actions:[]});
      }
    }
    // Delivery completion and archival do not end a recorded public-use period.
    if(row.stage==='archived')return items;
    const contactDate=row.nextContactDate,validContactDate=typeof contactDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(contactDate)&&Number.isFinite(Date.parse(contactDate+'T00:00:00Z'))&&new Date(contactDate+'T00:00:00Z').toISOString().slice(0,10)===contactDate;
    if(isOwner&&validContactDate&&contactDate<=today)items.push({id:`client:${row.id}:follow-up`,kind:'follow_up',group:'next',projectId:row.id,projectTitle:row.title,customerName:row.customerName,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&followUp=1',title:'고객에게 연락할 날',text:`${row.customerName} · ${row.nextStep||'지난번에 한 약속을 보고, 연락한 결과를 적어 주세요.'}`,nextStep:row.nextStep||'',nextContactDate:contactDate,ownerId:row.ownerId,reviewerId:null,status:contactDate<today?'overdue':'due',statusLabel:contactDate<today?'연락일 지남':'오늘 연락',dueDate:contactDate,createdAt:row.createdAt,updatedAt:row.updatedAt,actionLabel:'연락 결과 적기',actions:[]});
    for(const message of row.messages){
      if(message.author!=='customer'||message.action==='approve')continue;
      const status=message.resolved?'done':message.workflow?.status||'open';
      if(status==='done')continue;
      if(!isOwner&&!(isReviewer&&status==='review'))continue;
      const actions=[];
      if(isOwner&&['open','changes_requested'].includes(status))actions.push({action:'start',label:message.action==='feedback'?'고치기 시작':'답하기 시작'});
      if(isOwner&&['open','in_progress','changes_requested'].includes(status)){
        if(message.action==='feedback')actions.push({action:'submit_review',label:reviewer?'고친 시안 검토 요청':'고친 시안을 고객에게'});
        else actions.push({action:'complete',label:'답변 끝내기'});
      }
      if(isReviewer&&status==='review')actions.push({action:'accept',label:'통과'},{action:'request_changes',label:'더 고치기'});
      if(isOwner&&['review','waiting_customer'].includes(status))actions.push({action:'reopen',label:'다시 열기'});
      const versionId=message.workflow?.resultVersionId||message.versionId||null;
      items.push({id:`client:${row.id}:${message.id}`,kind:message.action==='feedback'?'feedback':'support',group:status==='review'?(isReviewer?'review':'waiting'):status==='waiting_customer'?'waiting':'reply',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:message.id,versionId,seconds:message.seconds??null,href:clientWorkflowHref(row.id,versionId,message.id,message.seconds),title:message.action==='feedback'?'고객이 시안을 고쳐 달래요':'고객이 물어봤어요',text:message.text,ownerId:row.ownerId,reviewerId:reviewer?.id||null,status,statusLabel:message.action!=='feedback'&&status==='in_progress'?'답하는 중':CLIENT_WORKFLOW_STATUS[status],dueDate:row.dueDate||'',createdAt:message.at,updatedAt:message.workflow?.updatedAt||message.at,note:message.workflow?.note||'',actions});
    }
    // 시안 뒤에 고쳐 보낸 판을 손님이 다시 확인하고 그 판대로 새 시안을 만드는 동안은 앞 시안의 일감(시안 확인 · 최종본 보내기)을 세우지 않는다 — 지금 차례는 의뢰 일감(requestTask)이 말한다.
    const reopened=previewSuperseded(row);
    if(isOwner&&!reopened&&preview&&!preview.approvedAt&&!items.some(item=>item.group==='waiting'&&item.status==='waiting_customer'))items.push({id:`client:${row.id}:approval:${preview.id}`,kind:'customer_review',group:'waiting',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:preview.id,seconds:null,href:clientWorkflowHref(row.id,preview.id),title:'고객이 시안을 보고 있어요',text:preview.label,ownerId:row.ownerId,reviewerId:reviewer?.id||null,status:'waiting_customer',statusLabel:'고객 차례',dueDate:row.dueDate||'',createdAt:preview.createdAt,updatedAt:preview.createdAt,actions:[]});
    const deliveryCheck=isOwner&&clientDelivery?clientDelivery.get(user,row.id).deliveryCheck:null;
    if(deliveryCheck)sources?.set(`client:${row.id}:delivery-check`,{fingerprint:deliveryCheck.fingerprint,checks:deliveryCheck.checks,inspectionCurrent:deliveryCheck.inspectionCurrent});
    const deliveryPending=deliveryCheck?.confirmed&&deliveryCheck.pendingCount>0&&deliveryCheck.status!=='archived';
    if(deliveryPending)items.push({id:`client:${row.id}:delivery-check`,kind:'client_delivery_check',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:preview?.id||null,seconds:null,href:clientWorkflowHref(row.id)+'&delivery=1',title:'납품 파일 검사에서 걸렸어요 · '+row.title,text:`${deliveryCheck.statusLabel} · 없거나 안 맞는 것 ${deliveryCheck.blockingCount}개 / 직접 볼 것 ${deliveryCheck.manualCount}개`,ownerId:row.ownerId,reviewerId:null,status:deliveryCheck.status,statusLabel:deliveryCheck.statusLabel,dueDate:row.dueDate||'',createdAt:row.createdAt,updatedAt:deliveryCheck.checkedAt||row.updatedAt,actionLabel:'납품 열기',actions:[]});
    if(isOwner&&!deliveryPending&&!reopened&&preview?.approvedAt&&!row.messages.some(message=>message.author==='customer'&&message.action==='feedback'&&!message.resolved)&&!row.versions.some(version=>version.kind==='final'&&version.approvedPreviewId===preview.id))items.push({id:`client:${row.id}:delivery:${preview.id}`,kind:'delivery',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:preview.id,seconds:null,href:clientWorkflowHref(row.id)+'&delivery=1',title:'고객이 승인했어요 · 최종본 보내기',text:'승인한 시안으로 줄 파일과 사용 안내를 준비해요.',ownerId:row.ownerId,reviewerId:reviewer?.id||null,status:'ready',statusLabel:'납품 준비',dueDate:row.dueDate||'',createdAt:preview.approvedAt,updatedAt:preview.approvedAt,actions:[]});
    const closeout=row.closeout;
    const kickoff=row.kickoff;
    const changes=row.changes;
    const schedule=row.schedule;
    if(isOwner&&schedule?.enabled&&schedule.pendingCount>0&&!['archived','complete'].includes(schedule.status)){
      items.push({id:`client:${row.id}:schedule`,kind:'client_schedule',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&schedule=1',title:'일정이 늦어지고 있어요 · '+row.title,text:['at_risk','overdue','due'].includes(schedule.risk?.status)?schedule.risk.text:`목표일이 지났거나 오래 기다린 확인이 ${schedule.pendingCount}개 있어요.`,ownerId:row.ownerId,reviewerId:null,status:schedule.status,statusLabel:schedule.statusLabel,dueDate:schedule.agreedDueDate||'',createdAt:row.createdAt,updatedAt:row.updatedAt,actionLabel:'일정 열기',actions:[]});
    }
    for(const request of row.sceneRequests?.items||[]){
      if(request.status==='done'||request.status==='archived'||!isOwner&&!(isReviewer&&request.status==='review'))continue;
      const group=request.status==='review'?(isReviewer?'review':'waiting'):request.status==='waiting_customer'?'waiting':'next';
      items.push({id:`client:${row.id}:scene-request:${request.id}`,kind:'scene_request',group,projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&requests=1',title:'장면을 고쳐 달래요 · '+row.title+' · '+request.title,text:request.text||request.reason,guide:request.reason,ownerId:row.ownerId,reviewerId:reviewer?.id||null,status:request.status,statusLabel:request.statusLabel,dueDate:row.dueDate||'',createdAt:request.createdAt,updatedAt:request.updatedAt,actionLabel:'장면 요청 열기',actions:[]});
    }
    // 의뢰 단계(requestTask): 새 의뢰 · 방향 · 글 콘티 · 결제 안내 · 장면 이미지 · 제작. 기한은 일정 칸 · 프로젝트 요약과 같은 합의한 전달일(client-schedule.mjs agreedDueDate: 프로젝트에 적은 날, 없으면 결제를 확인하며 정한 받으실 날)이다.
    const task=isOwner?requestTask(row,value=>capacity.seatFor(value)):null;
    if(task){
      const request=row.studio.request;
      items.push({id:`client:${row.id}:request`,kind:'client_request',group:task.group,projectId:row.id,projectTitle:row.title,customerName:row.customerName,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id),appHref:pulseStaffHref(row.id,task.tab),title:`${task.title} · ${row.title}`,text:task.text,guide:task.guide,ownerId:row.ownerId,reviewerId:null,status:task.status,statusLabel:task.statusLabel,dueDate:schedule?.agreedDueDate||'',createdAt:timeOf(task.since,request.submittedAt,row.createdAt)||row.updatedAt,updatedAt:row.updatedAt,actionLabel:'의뢰 열기',actions:[]});
    }
    // 납품 뒤 추가 서비스(P1-3): 열린 요청마다 담당자 일감 하나. 요청 도착은 답할 차례, 검토 중은 다음 할 일, 견적을 보낸 뒤와 진행 중은 기다림이고,
    // 판매 추적 · 월간 점검의 숫자 볼 날이 되면 다음 할 일로 올라온다(그 날이 기한). 사람이 날을 기억하지 않아도 그날 일감이 선다.
    if(isOwner)for(const addon of openAddonRequests(row.studio)){
      const name=String(addon.name||'추가 서비스'),due=addonCheckDue(addon,today),checkDate=addonCheckDate(addon);
      const view=addon.status==='sent'?{group:'reply',title:'추가 서비스 요청이 왔어요',text:saidOf(addon.note),guide:'고객이 요청한 추가 서비스를 보고 진행할지 안내해 주세요.',statusLabel:'새 요청'}
        :addon.status==='reviewing'?{group:'next',title:'추가 서비스를 검토하고 있어요',text:saidOf(addon.note),guide:'검토가 끝나면 견적이나 진행 안내를 고객에게 보내 주세요.',statusLabel:'검토 중'}
        :addon.status==='quoted'?{group:'waiting',title:'추가 서비스 안내에 고객 답을 기다려요',text:'',guide:'고객이 진행할지 알려 주면 진행 중으로 바꿔 주세요.',statusLabel:'고객 차례'}
        :due?{group:'next',title:'판매 숫자를 볼 날이에요',text:'',guide:'고객과 약속한 판매 숫자를 확인해 방에 올려 주세요. 다음 날을 새로 잡거나 완료로 바꿔 주세요.',statusLabel:checkDate<today?'숫자 볼 날 지남':'숫자 볼 날'}
        :{group:'waiting',title:'추가 서비스 진행 중',text:'',guide:checkDate?`다음에 숫자 볼 날은 ${Number(checkDate.slice(5,7))}월 ${Number(checkDate.slice(8,10))}일이에요.`:'진행을 마치면 완료로 바꿔 주세요.',statusLabel:'진행 중'};
      items.push({id:`client:${row.id}:addon:${addon.id}`,kind:'client_addon',group:view.group,projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id),appHref:pulseStaffHref(row.id,'results'),title:`${view.title} · ${row.title} · ${name}`,text:view.text,guide:view.guide,ownerId:row.ownerId,reviewerId:null,status:due?(checkDate<today?'overdue':'due'):addon.status==='quoted'?'waiting_customer':addon.status,statusLabel:view.statusLabel,dueDate:addon.status==='active'?checkDate:'',createdAt:addon.at||row.createdAt,updatedAt:addon.updatedAt||addon.at||row.updatedAt,actionLabel:'추가 서비스 열기',actions:[]});
    }
    if(isOwner&&changes?.enabled&&['pending','reviewed'].includes(changes.status)){
      items.push({id:`client:${row.id}:changes`,kind:'client_changes',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&changes=1',title:'확정한 뒤 바뀐 게 있어요 · '+row.title,text:changes.status==='reviewed'?'바뀐 것을 다 봤어요. 지금 내용을 새 기준으로 잡아 주세요.':'확정한 뒤 바뀐 내용이 장면·일정·조건에 닿는지 봐 주세요.',ownerId:row.ownerId,reviewerId:null,status:changes.status,statusLabel:changes.statusLabel,dueDate:'',createdAt:row.createdAt,updatedAt:row.updatedAt,actionLabel:'바뀐 것 보기',actions:[]});
    }
    if(isOwner&&row.stage!=='delivered'&&kickoff?.enabled&&kickoff.status==='waiting'&&kickoff.overdue){
items.push({id:`client:${row.id}:kickoff`,kind:'client_kickoff',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&kickoff=1',title:'자료를 다 받을 날이에요 · '+row.title,text:'아직 못 받은 자료와 정해 둬야 하는 것을 챙겨 주세요.',ownerId:row.ownerId,reviewerId:null,status:'due',statusLabel:'자료 챙기기',dueDate:kickoff.dueDate,createdAt:row.createdAt,updatedAt:row.updatedAt,actionLabel:'시작 준비 열기',actions:[]});
    }
    if(isOwner&&closeout?.deliveryKey&&((closeout.overdue&&!closeout.receipt)||closeout.canClose)){
      const ready=closeout.canClose;
      items.push({id:`client:${row.id}:closeout:${closeout.deliveryKey}`,kind:ready?'client_closeout':'delivery_receipt',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id)+'&closeout=1',title:ready?'고객이 받았어요 · 마감할 차례':'고객이 받았다고 안 했어요',text:ready?'남은 문의와 연락을 보고 마감해 주세요.':'기다리기로 한 날이 됐어요. 고객에게 받았는지 물어봐 주세요.',ownerId:row.ownerId,reviewerId:null,status:ready?'ready':'due',statusLabel:ready?'마감할 차례':'수령 확인 필요',dueDate:ready?'':closeout.dueDate,createdAt:closeout.deliveredAt,updatedAt:row.updatedAt,actionLabel:ready?'마감하기':'수령 확인 열기',actions:[]});
    }
    // 보너스 꾸러미(12-18): 지금 납품 묶음에 꾸러미가 없거나 초안이거나 묶음이 바뀐 채 올라가 있으면 담당자 일감 하나(조건은 pulse-bonus.mjs bonusTodo). 앱 데스크에서 채운다.
    const bonus=isOwner?bonusTodo(row):null;
    if(bonus)items.push({id:`client:${row.id}:bonus:${bonus.deliveryKey}`,kind:'client_bonus',group:'next',projectId:row.id,projectTitle:row.title,revision:row.revision,messageId:null,versionId:null,seconds:null,href:clientWorkflowHref(row.id),appHref:pulseStaffHref(row.id,'desk'),title:`보너스 꾸러미 채우기 · ${row.title}`,text:'',guide:bonus.state==='stale'?'납품 파일이 바뀌어 올린 꾸러미가 손님에게 안 보여요. 새 납품에 맞게 고쳐 다시 올려 주세요.':bonus.state==='redo'?'납품 파일이 바뀌어 거둔 꾸러미예요. 새 납품에 맞게 고쳐 다시 올려 주세요.':bonus.state==='draft'?'초안 꾸러미를 마저 채워 손님에게 올려 주세요.':`${bonus.plan.reel==='required'?'짧은 판, ':''}캡션 세 안과 해시태그, ${bonus.plan.feed?'피드 사진':'썸네일'} 세 장을 채워 납품 파일 옆에 올려 주세요.${bonus.plan.reel==='optional'?' 짧은 판은 넣을 때만 붙여요.':''}`,ownerId:row.ownerId,reviewerId:null,status:'ready',statusLabel:bonus.state==='stale'||bonus.state==='redo'?'꾸러미 다시 올리기':bonus.state==='draft'?'꾸러미 초안':'꾸러미 채우기 전',dueDate:'',createdAt:bonus.since,updatedAt:row.updatedAt,actionLabel:'꾸러미 채우기',actions:[]});
    return items;
  }
  // 항목마다 수정 검토 칸 자료(version · versions · comments · ownerName)를 붙인다. 프로젝트마다 버전과 고객 의견을 한 번만 추린다
  function withReview(row,items){
    if(!items.length)return items;
    const source=clientReviewSource(row,typeof row.ownerName==='string'?row.ownerName:store.get('users',row.ownerId)?.name||'');
    for(const item of items)Object.assign(item,clientReviewFields(source,item));
    return items;
  }
  function context(user){const now=clock(),today=clientFollowUpToday(now),projects=clientProjects.workspace(user).projects,sources=new Map(),items=projects.flatMap(row=>withReview(row,projection(user,row,today,sources))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return {now,today,projects,items,sources};}
  function workspace(user){user=current(user);const data=context(user);let deadlineOverlaps;try{deadlineOverlaps={data:buildClientDeadlineOverlaps(data.projects,{now:data.now})};}catch{deadlineOverlaps={error:'기한이 겹치는지 계산하지 못했어요. 새로 불러와 주세요.'};}return {items:data.items,projectGroups:buildClientProjectGroups(data.items,{today:data.today}),...taskRechecks.project(user,data),deadlineOverlaps};}
  function recheck(user,input){user=current(user);return store.transaction(()=>{taskRechecks.update(user,input,context(user));return workspace(user);});}
  function update(user,input){
    user=current(user);
    if(!input||typeof input!=='object'||Array.isArray(input))throw fail('요청 내용이 비어 있어요.');
    return store.transaction(()=>{
      const row=clientProjects.project(user,input.projectId),{owner,reviewer}=participants(row),isOwner=owner?.id===user.id,isReviewer=reviewer?.id===user.id;
      if(row.stage==='archived')throw fail('보관한 프로젝트예요. 보관을 풀어야 바꿀 수 있어요.',409);
      if(!isOwner&&!isReviewer)throw fail('담당자나 검토자만 처리할 수 있어요.',403);
      const message=row.messages.find(item=>item.id===input.messageId&&item.author==='customer'&&item.action!=='approve');
      if(!message)throw fail('그 고객 요청을 찾지 못했어요.',404);
      if(input.revision!==row.revision)throw fail('그사이 요청이 바뀌었어요. 새로 불러온 뒤 다시 해 주세요.',409);
      const status=message.resolved?'done':message.workflow?.status||'open',action=input.action;
      const note=input.note??'';
      if(typeof note!=='string'||note.length>3000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(note))throw fail('검토 메모는 3,000자 안으로 적어 주세요.');
      let next,resultVersionId=message.workflow?.resultVersionId||null;
      if(action==='start'&&isOwner&&['open','changes_requested'].includes(status))next='in_progress';
      else if(action==='submit_review'&&isOwner&&message.action==='feedback'&&['open','in_progress','changes_requested'].includes(status)){
        const version=row.versions.find(item=>item.id===input.versionId&&item.kind==='preview');
        if(!version||version.id!==latestPreview(row)?.id||version.id===message.versionId||status==='changes_requested'&&version.id===resultVersionId||version.approvedAt)throw fail('요청을 받은 뒤에 고친 시안을 먼저 올리고 골라 주세요.',409);
        next=reviewer?'review':'waiting_customer';resultVersionId=version.id;
      }else if(action==='accept'&&isReviewer&&status==='review'){
        if(!resultVersionId||resultVersionId!==latestPreview(row)?.id)throw fail('그사이 시안이 바뀌었어요. 담당자가 검토를 다시 요청해야 해요.',409);
        next=latestPreview(row).approvedAt?'done':'waiting_customer';
      }else if(action==='request_changes'&&isReviewer&&status==='review'){
        if(!note.trim())throw fail('무엇을 더 고칠지 적어 주세요.');next='changes_requested';
      }else if(action==='complete'&&isOwner&&message.action!=='feedback'&&['open','in_progress','changes_requested'].includes(status))next='done';
      else if(action==='reopen'&&isOwner&&['done','waiting_customer','review'].includes(status))next='open';
      else throw fail('지금 상태에서는 할 수 없거나 권한이 없어요.',409);
      const at=clock(),entry={action,actor:user.id,at,note:note.trim()},workflow={...(message.workflow||{}),status:next,resultVersionId,updatedAt:at,note:note.trim(),history:[...(message.workflow?.history||[]),entry].slice(-100)};
      const updated={...row,revision:row.revision+1,updatedAt:at,messages:row.messages.map(item=>item.id===message.id?{...item,workflow,resolved:next==='done',resolvedAt:next==='done'?at:null}:item),history:[...row.history,{id:randomUUID(),action:'고객 요청 · '+CLIENT_WORKFLOW_STATUS[next],actor:user.id,at}].slice(-300)};
      clientProjects.commitWorkflow(updated);
      return {project:clientProjects.workspace(user).projects.find(item=>item.id===row.id),...workspace(user)};
    });
  }
  return {workspace,update,recheck};
}
