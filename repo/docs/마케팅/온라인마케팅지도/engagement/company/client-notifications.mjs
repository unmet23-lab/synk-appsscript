import {createHash} from 'node:crypto';
import {draftApproverId} from './workspace-owner.mjs';
import {customerClientKickoff} from './client-kickoff.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {serverText} from './pulse-locale.mjs';
import {progressOf} from './pulse-progress.mjs';
import {makeStepsOf,makeStepOf} from './pulse-room-facts.mjs';
import {requestClock,stoppedClock} from './pulse-personas.mjs';
import {peopleEvents} from './pulse-people-requests.mjs';
import {addonEvents} from './pulse-addons.mjs';
import {newlyShownAt} from './pulse-make-cuts.mjs';
import {newlyPostedAt,lateForDelivery} from './pulse-gifts.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const titles={customer_feedback:'고객이 시안을 고쳐 달래요',customer_support:'고객이 물어봤어요',customer_approval:'고객이 시안을 승인했어요',review_requested:'고친 시안 검토를 부탁했어요',changes_requested:'고친 시안에 더 고칠 게 있대요',review_accepted:'고친 시안 검토가 끝났어요',work_started:'고객 요청을 처리하기 시작했어요',work_completed:'고객 요청 처리를 끝냈어요',work_reopened:'고객 요청을 다시 열었어요',assigned:'고객 프로젝트 담당자가 됐어요',reviewer_assigned:'고객 프로젝트 검토자가 됐어요'};
const unique=values=>[...new Set(values.filter(Boolean))];
titles.customer_delivery_receipt='고객이 최종본을 받았대요';
// 고객 문의에 자동 안내가 먼저 답한 알림(2026-10-19). 사람 답인 「제작팀이 답했어요」와 구별한다.
titles.auto_reply='문의에 자동 안내가 왔어요';
titles.customer_feedback_round='고객이 수정 의견을 모아 보냈어요';
// 맞춤 인물 90일 시계의 지우기 예고(판 4 설계 11-6, 11-12): 제작으로 이어지지 않은 채 멈춘 프로젝트의 인물을 14일 뒤 지운다고 담당자 · 검토자에게.
// 보관한 프로젝트에서도 싣는다(그 프로젝트를 아무도 열지 않아 예고가 필요하다). 본문은 기록 줄의 이름 · 날짜로 만든다.
const RETENTION_NOTICE='persona_retention_notice';
titles[RETENTION_NOTICE]='맞춤 인물을 곧 지워요';
const kstDayOf=value=>{const at=Date.parse(value);return Number.isFinite(at)?new Date(at+9*3600000).toISOString().slice(0,10):'';};
const retentionNoticeText=event=>`${event.personaName?`맞춤 인물 「${event.personaName}」`:'맞춤 인물'}을 ${kstDayOf(event.deleteAt)||'곧'} 지워요 — 제작으로 이어지지 않은 채 진행이 멈춰 있어요. 이어 가려면 이 프로젝트에 기록을 남겨 주세요(보관한 프로젝트는 보관을 풀면 돼요).`;
// 의뢰 기록 90일 시계의 지우기 예고(판 4 설계 11-7, 11-18): 의뢰서를 낸 프로젝트가 제작으로 이어지지 않은 채 멈추면 14일 뒤 손님 답 · 연락처 · 보낸 파일 · 대화를 지운다고.
// 보관한 프로젝트에서도 싣는다(보관한 의뢰도 지운다 — 보관을 풀고 기록을 남기면 다시 90일).
const REQUEST_NOTICE='request_retention_notice';
titles[REQUEST_NOTICE]='의뢰 기록을 곧 지워요';
const requestNoticeText=event=>`이 의뢰의 기록(손님 답 · 연락처 · 보낸 파일 · 대화)을 ${kstDayOf(event.deleteAt)||'곧'} 지워요 — 제작으로 이어지지 않은 채 진행이 멈춰 있어요. 이어 가려면 이 프로젝트에 기록을 남겨 주세요(보관한 프로젝트는 먼저 보관을 풀어 주세요).`;
const RETENTION_TYPES=new Set([RETENTION_NOTICE,REQUEST_NOTICE]);
// 낡은 예고는 싣지 않는다(Fable 5.2 설계 검토 D3 · 카본 서버 검수 A1): 예고는 지금 그 시계가 「바로 이 예고가 나갔다」고 할 때만 싣는다. 시계가 마지막 움직임
// (프로젝트와 그 프로젝트를 붙잡는 인물 — 인물 쪽 일은 프로젝트 updatedAt을 옮기지 않는다)으로 다시 돌았거나, 의뢰 기록 · 인물을 이미 지웠거나, 그 뒤 새 예고가 나갔으면
// 옛 사건은 싣지 않는다. 시계는 인물 모듈의 계산(requestClock · stoppedClock) 하나를 그대로 쓴다 — 예고 기록과 사건의 때는 같은 순간이다.
function staleRetention(store,project,event,now){
  if(!RETENTION_TYPES.has(event.type))return false;
  const clock=event.type===REQUEST_NOTICE?requestClock(store,project,now):stoppedClock(store,typeof event.personaId==='string'?store.get('pulsePersonas',event.personaId):null,now);
  return !clock||!!clock.unclear||!clock.noticed||Date.parse(clock.noticeAt)!==Date.parse(event.createdAt);
}
// 결제(판 4): 담당자가 결제 안내를 남기거나(12-03 크몽 대신 「나눈 말」) 확인 · 취소했을 때 손님에게. 손님 쪽 본문은 pulse-live.mjs customerBodies.
Object.assign(titles,{payment_requested:'결제해 주세요',payment_confirmed:'결제를 확인했어요',payment_cancelled:'결제가 취소됐어요'});
// 받으실 날 고치기(운영 조각 6-A): 담당자가 확인한 결제의 받으실 날을 고쳤을 때 손님에게(앱 안 · 기기 알림 · 메일 순간 due_changed).
titles.due_changed='받으실 날이 바뀌었어요';
// 인플루언서 광고 의뢰(조각 ② · 11-23): 손님 동작은 담당자에게(desk로 연다), 담당자 동작은 손님에게(창 people). 손님 쪽 본문은 pulse-live.mjs customerBodies.
Object.assign(titles,{customer_people_request:'고객이 인플루언서 광고를 의뢰했어요',customer_people_agree:'고객이 인플루언서 광고 값에 동의했어요',customer_people_cancel:'고객이 인플루언서 광고 의뢰를 거뒀어요',people_quoted:'인플루언서 광고 값이 나왔어요',people_paid:'인플루언서 광고 결제를 확인했어요',people_posted:'채널에 광고가 올라갔어요',people_done:'인플루언서 광고 결과가 왔어요',people_closed:'인플루언서 광고 의뢰가 닫혔어요'});
const PEOPLE_STAFF={sent:'customer_people_request',agreed:'customer_people_agree',closed:'customer_people_cancel'},PEOPLE_CUSTOMER={quoted:'people_quoted',paid:'people_paid',posted:'people_posted',done:'people_done',closed:'people_closed'};
Object.assign(titles,{customer_addon_request:'고객이 추가 서비스를 요청했어요',customer_addon_cancel:'고객이 추가 서비스 요청을 취소했어요',addon_updated:'추가 서비스 진행 상태가 바뀌었어요'});
// 작업 소식(운영 조각 4): 담당자가 소식을 올렸을 때 손님에게(앱 안 · 기기 알림만 — 메일 순간이 아니다). 거두면 손님 알림함에서 빠진다(pulse-live.mjs).
titles.progress_posted='작업 중인 화면이 올라왔어요';
// 보너스 꾸러미(12-18): 담당자가 꾸러미를 손님에게 따로 올렸을 때. 납품 소식과 겹치지 않게 납품보다 10분 넘게 늦은 것만(12-24).
// 거두거나 납품 묶음이 바뀌어 꾸러미가 손님에게 서지 않으면 알림함에서 빠진다(pulse-live.mjs).
titles.bonus_posted='선물이 더 도착했어요';
// 선물(12-24): 납품과 함께 올라간 꾸러미와 선물은 알리지 않는다(납품 소식 하나로 충분하다). 납품보다 10분 넘게 늦게 따로 올린 것만 알림 하나와 메일 한 통이다.
titles.gift_posted='선물이 더 도착했어요';
// 제작 세부 단계(12-18 제작 과정 공유 설계 5절): 담당자가 앞으로 넘길 때마다 손님에게 하나(앱 안 · 기기 알림만 — 메일 순간이 아니다). 손님 알림함은 칸마다 마지막 것만 싣고, 지금 칸보다 뒤 칸의 것은 뺀다(pulse-live.mjs).
titles.make_step='제작이 다음 단계로 넘어갔어요';
// 컷 진행(12-24): 담당자가 컷을 보여 드렸을 때 손님에게. 여러 컷이어도 저장마다 하나이고(앱 안 알림함은 이어진 것을 한 줄로 묶는다), 거두거나 새 판을 승인하면 빠진다(pulse-live.mjs). 본문은 pulse-live.mjs customerBodies.
titles.make_cut_shown='새로 움직이는 컷이 나왔어요';
// 입금 알림(12-24): 손님이 결제 안내대로 보냈다고 알렸을 때 담당자 · 검토자에게. 결제 확인은 아니다.
titles.customer_payment_notice='손님이 입금했다고 알렸어요';
// 1차안 대표 검수(12-18): 직원이 검수를 요청하거나 대표가 돌려보낼 때 담당자 · 검수자에게(손님에게는 대표가 승인한 판만 draft_ready로 간다).
Object.assign(titles,{draft_review_requested:'1차안 대표 검수를 기다려요',draft_returned:'대표가 1차안을 돌려보냈어요'});
// 의뢰서 흐름(2026-11-04): 새 의뢰 → 내부 확인 → 되묻기 · 모델 → 1차안. 고객 쪽 본문은 pulse-live.mjs customerBodies.
Object.assign(titles,{request_received:'새 의뢰가 들어왔어요',customer_request_answer:'고객이 되물은 내용에 답했어요',customer_request_file:'고객이 자료를 더 보냈어요',customer_request_edit:'고객이 의뢰서를 고쳤어요',customer_model_answer:'고객이 모델 제안에 답했어요',customer_direction_answer:'고객이 방향 제안에 답했어요',customer_draft_review:'고객이 1차안에 의견을 보냈어요',customer_draft_approved:'고객이 1차안을 확인했어요',request_asked:'몇 가지만 더 여쭤봐요',model_proposed:'모델을 확인해 주세요',direction_proposed:'방향 제안이 도착했어요',draft_ready:'확인하실 것이 도착했어요'});
Object.assign(titles,{customer_preferences:'고객이 취향을 알려 줬어요',customer_reference:'고객이 참고 자료에 의견을 남겼어요',customer_strategy:'고객이 제작 설계를 썼어요',customer_strategy_confirmed:'고객이 제작 설계를 확인했어요',customer_concept:'고객이 콘셉트를 골랐어요',customer_scene:'고객이 장면을 보고 의견을 남겼어요',customer_comment:'고객이 기획에 의견을 남겼어요',preview_ready:'새 시안이 왔어요',final_ready:'완성본이 도착했어요',staff_reply:'제작팀이 답했어요',strategy_ready:'제작 설계를 확인해 주세요',concept_ready:'콘셉트가 바뀌었어요',scene_ready:'장면 구성이 바뀌었어요',reference_ready:'참고 자료가 바뀌었어요'});
const studioNewsBodies={customer_payment_notice:'통장에서 금액을 보고, 맞으면 데스크에서 결제 확인을 적어 주세요.',draft_review_requested:'1차안이 대표 검수에 올라왔어요. 데스크에서 손님에게 보일 그대로 보고 승인하거나 돌려보내 주세요.',draft_returned:'대표가 1차안을 돌려보냈어요. 데스크에서 까닭을 보고 고친 뒤 다시 요청해 주세요.',customer_addon_request:'고객이 납품 후 추가 마케팅 서비스를 요청했어요. 마케팅과 결과 탭에서 확인해 안내해 주세요.',customer_addon_cancel:'고객이 추가 서비스 요청을 취소했어요.',customer_people_request:'고객이 채널 하나를 골라 광고를 의뢰했어요. 채널과 값 · 일정을 확인해 값 안내를 보내 주세요.',customer_people_agree:'고객이 값에 동의했어요. 「나눈 말」에 결제 안내를 남기고, 결제를 확인하면 적어 주세요.',customer_people_cancel:'고객이 결제 전에 의뢰를 거뒀어요. 채널에 이미 연락했다면 알려 주세요.',request_received:'새 의뢰서가 왔어요. 빠진 것이 있는지 보고 다음을 정해 주세요.',customer_request_answer:'되물은 내용의 답을 봐 주세요.',customer_request_file:'고객이 더 보낸 자료를 봐 주세요.',customer_request_edit:'고객이 고친 의뢰서를 봐 주세요.',customer_model_answer:'모델 제안에 대한 답을 봐 주세요.',customer_direction_answer:'방향 제안에 대한 답(고른 안 · 한마디 · 둘 다 아니에요)을 봐 주세요.',customer_draft_review:'컷마다 남긴 의견을 봐 주세요.',customer_draft_approved:'고객이 확인한 판으로 다음 단계를 이어 주세요.',customer_preferences:'고객이 남긴 취향을 PULSE에서 봐 주세요.',customer_reference:'고객이 참고 자료에 남긴 의견을 PULSE에서 봐 주세요.',customer_strategy:'고객이 쓴 제작 설계를 PULSE에서 봐 주세요.',customer_strategy_confirmed:'고객이 확인한 제작 설계를 PULSE에서 봐 주세요.',customer_concept:'고객이 고른 콘셉트를 PULSE에서 봐 주세요.',customer_scene:'고객이 장면에 남긴 의견을 PULSE에서 봐 주세요.',customer_comment:'고객이 기획에 남긴 의견을 PULSE에서 봐 주세요.'};
Object.assign(titles,{deliverables_ready:'납품 규격을 확인해 주세요',feedback_classified:'보낸 의견의 수정 범위와 일정이 정리됐어요',kickoff_updated:'준비할 자료에 새 소식이 있어요',scene_review_ready:'고친 장면을 확인해 주세요',preview_review_ready:'수정본 검토가 끝났어요. 시안을 확인해 주세요'});

// Hash only the customer-visible preparation state. Private waiver notes and
// source metadata must neither appear in an event nor create redundant alerts.
export function customerKickoffNotificationKey(row){
  const {enabled,dueDate,requirements}=customerClientKickoff(row);
  return createHash('sha256').update(JSON.stringify({enabled,dueDate,requirements})).digest('hex');
}

// Immutable, content-free event pointers live in the same SQLite document as the
// project mutation. There is no independent write that can commit only half of it.
export function appendClientNotificationEvents(previous,row){
  const events=[...(previous?.notificationEvents||[])],ids=new Set(events.map(event=>event.id));
  const actorId=row.history?.at(-1)?.actor||null;
  const add=(type,resourceId,audiences,extra={})=>{
    const id=`client:${row.id}:${row.revision}:${type}:${resourceId}`;
    if(ids.has(id))return;
    ids.add(id);events.push({id,type,projectId:row.id,revision:row.revision,createdAt:row.updatedAt,actorId,audiences,...extra});
  };
  // 공개 의뢰서로 들어온 새 프로젝트는 「맡았어요」 대신 「새 의뢰」 하나만 알린다.
  if(!previous&&row.studio?.request)add('request_received',row.id,['owner'],{tab:'desk',actorId:'customer'});
  else if(row.ownerId!==previous?.ownerId)add('assigned',row.ownerId,['owner'],{assigneeId:row.ownerId});
  if(row.reviewerId&&row.reviewerId!==previous?.reviewerId)add('reviewer_assigned',row.reviewerId,['reviewer'],{assigneeId:row.reviewerId});
  const older=new Map((previous?.messages||[]).map(message=>[message.id,message]));
  const feedbackRounds=new Map((row.studio?.feedbackRounds?.rounds||[]).map(round=>[round.id,round]));
  const submittedRounds=new Set();
  for(const message of row.messages||[]){
    const old=older.get(message.id);
    if(message.author==='staff'&&!old&&message.visibility==='customer')add(message.automated?'auto_reply':'staff_reply',message.id,['customer'],{messageId:message.id,tab:'review'});
    if(message.author==='customer'&&!old){
      const round=message.action==='feedback'&&message.feedbackRoundId&&feedbackRounds.get(message.feedbackRoundId);
      const anchor=round&&row.messages.find(item=>item.id===round.items?.[0]?.messageId&&item.author==='customer'&&item.action==='feedback'&&item.feedbackRoundId===round.id&&item.versionId===round.versionId);
      if(anchor&&round.items.some(item=>item.messageId===message.id)){
        if(!submittedRounds.has(round.id)){
          submittedRounds.add(round.id);
          add('customer_feedback_round',round.id,['owner'],{messageId:anchor.id,versionId:anchor.versionId,feedbackRoundId:round.id,tab:'review',actorId:'customer'});
        }
        continue;
      }
      const type=message.action==='approve'?'customer_approval':message.action==='feedback'?'customer_feedback':'customer_support';
      add(type,message.id,type==='customer_approval'?['owner','reviewer']:['owner'],{messageId:message.id,versionId:message.versionId||null,actorId:'customer'});
      continue;
    }
    if(message.author!=='customer'||message.action==='approve'||!old)continue;
    const before=old.resolved?'done':old.workflow?.status||'open',after=message.resolved?'done':message.workflow?.status||'open';
    if(before===after)continue;
    // One approval may close many linked corrections. Its approval event carries
    // that result; emitting a second completion per correction would spam staff.
    if(actorId==='customer'&&after==='done')continue;
    const type=after==='review'?'review_requested':after==='changes_requested'?'changes_requested':after==='waiting_customer'?'review_accepted':after==='done'?'work_completed':after==='in_progress'?'work_started':'work_reopened';
    const historyEntry=message.workflow?.history?.at(-1);
    add(type,message.id,type==='review_requested'?['reviewer']:type==='changes_requested'||type==='review_accepted'?['owner']:['owner','reviewer'],{messageId:message.id,versionId:message.workflow?.resultVersionId||message.versionId||null,workflowAt:historyEntry?.at||null,workflowAction:historyEntry?.action||null});
  }
  const oldVersions=new Set((previous?.versions||[]).map(version=>version.id));
  // 시안은 올린 파일마다 하나. 최종본은 한 번 공개(한 번 쓰기)에 묶음의 첫 파일(본편)로 하나 — 파일 네 개에 「완성본이 도착했어요」가 네 번 쌓이지 않게.
  // 알림이 여는 파일은 본편이다(195 검수 GA7): 본편 칸(requirementId video)에 담은 것이 먼저이고(그 안에서는 바로 재생되는 영상 파일, 없으면 링크) 링크로만 준 본편도 그렇다. 본편 칸에 그림만 담겼으면 묶음의 다른 영상이 먼저다(핵심 검수 GA3). 칸 표시가 없는 옛 기록은 묶음의 첫 영상, 영상이 없으면(사진 상품) 첫 파일. 손님 방 짝은 room-view.mjs mainFinal.
  const newVersions=(row.versions||[]).filter(version=>!oldVersions.has(version.id)),newFinals=newVersions.filter(version=>version.kind==='final'),isVideo=version=>String(version.media?.mimeType||'').startsWith('video/'),mains=newFinals.filter(version=>version.requirementId==='video'),firstFinal=mains.find(isVideo)||mains.find(version=>!version.media&&!!version.url)||newFinals.find(isVideo)||mains[0]||newFinals[0];
  for(const version of newVersions)if(version.kind!=='final')add('preview_ready',version.id,['customer'],{versionId:version.id,tab:'review'});
  if(firstFinal)add('final_ready',firstFinal.id,['customer'],{versionId:firstFinal.id,tab:'history'});
  const oldReceipts=new Set((previous?.deliveryReceipts||[]).map(receipt=>receipt.id));
  for(const receipt of row.deliveryReceipts||[])if(!oldReceipts.has(receipt.id))add('customer_delivery_receipt',receipt.id,['owner','reviewer'],{deliveryReceiptId:receipt.id,deliveryKey:receipt.deliveryKey,actorId:'customer'});
  const history=row.history?.at(-1),action=history?.action?.replace(/^PULSE (?:기획|제작) /,'');
  const committed=history?.id&&history.id!==previous?.history?.at(-1)?.id;
  // 지우기 예고: 시스템 기록 줄 하나가 알림 하나. 그 쓰기는 프로젝트 시계(updatedAt)를 옮기지 않으므로 알림 때는 기록 줄의 때다.
  if(committed&&history.actor==='system'&&history.notice==='persona_retention'&&typeof history.personaId==='string')add(RETENTION_NOTICE,history.id,['owner','reviewer'],{createdAt:history.at,tab:'desk',personaId:history.personaId,personaName:String(history.personaName||'').slice(0,40),deleteAt:history.deleteAt||null});
  if(committed&&history.actor==='system'&&history.notice==='request_retention')add(REQUEST_NOTICE,history.id,['owner','reviewer'],{createdAt:history.at,tab:'desk',deleteAt:history.deleteAt||null});
  if(committed&&actorId!=='customer'){
    const approval=buildCustomerPreviewApproval(row),beforeApproval=buildCustomerPreviewApproval(previous||{});
    // Uploads already create preview_ready. Announce the later point at which
    // every previous correction is connected and reviewed for that same file.
    if(beforeApproval.status==='team_review'&&approval.canApprove&&beforeApproval.versionId===approval.versionId&&oldVersions.has(approval.versionId))add('preview_review_ready',approval.versionId,['customer'],{tab:'review',target:'approval',versionId:approval.versionId});
    if(row.kickoffPlan?.enabled&&customerKickoffNotificationKey(row)!==customerKickoffNotificationKey(previous||{}))add('kickoff_updated',String(row.revision),['customer'],{tab:'strategy',target:'kickoff',kickoffKey:customerKickoffNotificationKey(row)});
    for(const [requestId,workflow]of Object.entries(row.sceneRequestWorkflows||{})){
      const old=previous?.sceneRequestWorkflows?.[requestId],request=row.studio?.sceneReviews?.find(item=>item.id===requestId&&item.author==='customer'&&item.status==='changes');
      if(request&&workflow.status==='waiting_customer'&&(old?.status!=='waiting_customer'||old?.resultSceneRevision!==workflow.resultSceneRevision||old?.waitingAt!==workflow.waitingAt))add('scene_review_ready',requestId,['customer'],{tab:'storyboard',sceneId:request.sceneId,requestId,sceneRevision:workflow.resultSceneRevision,workflowAt:workflow.waitingAt});
    }
  }
  // Only the committed studio action creates its alert; reading or importing
  // an unchanged document must not replay old notifications.
  if(committed&&/^PULSE (?:기획|제작) /.test(history.action||'')){
    const studio=row.studio||{},before=previous?.studio||{};
    const customerActions={request_submit:['request_received','desk'],request_answer:['customer_request_answer','desk'],request_file:['customer_request_file','desk'],answer_model:['customer_model_answer','desk'],answer_direction:['customer_direction_answer','desk'],submit_draft_review:['customer_draft_review','desk'],approve_draft:['customer_draft_approved','desk'],payment_notice:['customer_payment_notice','desk'],save_preferences:['customer_preferences','direction'],save_reference:['customer_reference','direction'],remove_reference:['customer_reference','direction'],save_strategy:['customer_strategy','strategy'],confirm_strategy:['customer_strategy_confirmed','strategy'],select_concept:['customer_concept','concepts'],review_scene:['customer_scene','storyboard'],comment:['customer_comment','history']};
    // 인플루언서 광고 의뢰: 앞뒤 문서를 견줘 상태가 바뀐 의뢰마다 하나(손님이 한 일은 담당자에게, 담당자가 한 일은 손님에게).
    if(/^people_/.test(action||''))for(const {kind,item} of peopleEvents(before,studio)){
      if(actorId==='customer'&&PEOPLE_STAFF[kind]&&(kind!=='closed'||item.closed?.by==='customer'))add(PEOPLE_STAFF[kind],item.id,['owner','reviewer'],{tab:'desk',actorId:'customer'});
      if(actorId!=='customer'&&PEOPLE_CUSTOMER[kind]&&(kind!=='closed'||item.closed?.by==='staff'))add(PEOPLE_CUSTOMER[kind],item.id,['customer'],{tab:'people',peopleId:item.id});
    }
    if(/^addon_/.test(action||''))for(const {kind,item,statusChanged} of addonEvents(before,studio)){
      if(actorId==='customer'&&kind==='sent')add('customer_addon_request',item.id,['owner','reviewer'],{tab:'results',actorId:'customer'});
      if(actorId==='customer'&&kind==='closed'&&item.closed?.by==='customer')add('customer_addon_cancel',item.id,['owner','reviewer'],{tab:'results',actorId:'customer'});
      // addonStatus: 진행 상태가 바뀐 저장에만 싣는다 — 메일(pulse-mail addon_updated)은 견적 · 시작 · 마침으로 바뀐 때만 나간다.
      if(actorId!=='customer'&&kind!=='sent')add('addon_updated',`${item.id}:${row.revision}`,['customer'],{tab:'overview',addonId:item.id,...(statusChanged?{addonStatus:item.status}:{})});
    }
    if(actorId==='customer'&&customerActions[action]){const [type,tab]=customerActions[action];add(action==='request_submit'&&before.request?.submittedAt?'customer_request_edit':type,String(row.revision),['owner','reviewer'],{tab});}
    if(actorId!=='customer'){
      if(action==='request_ask')add('request_asked',String(row.revision),['customer'],{tab:'overview'});
      if(action==='propose_model')add('model_proposed',String(row.revision),['customer'],{tab:'overview'});
      // 방향 제안(11-07 판 1b): 보낼 때마다(고친 제안 · 회차 2 포함) 손님에게 알린다. 정리(settle_direction)는 손님과 이야기한 뒤라 알리지 않는다.
      if(action==='propose_direction')add('direction_proposed',String(row.revision),['customer'],{tab:'overview'});
      // 손님 판은 대표가 보낼 때(send_draft) · 승인할 때(draft_release)만 생긴다. 검수 요청 · 돌려보내기는 직원끼리의 일이다.
      if(action==='send_draft'||action==='draft_release')add('draft_ready',String(studio.request?.rounds?.at(-1)?.round),['customer'],{tab:'draft'});
      // 대표가 스스로 올린 판(손님 화면 순서로 한 번 보고 승인하려고 올린 것)은 검수 요청 알림을 내지 않는다.
      // 대표가 「휴대폰 알림 받고 나중에 검수」로 올린 판(notify)은 대표 본인에게만 알린다 — 올린 사람에게도 가는 알림은 이것 하나다(selfNotify).
      const waiting=action==='draft_submit'&&studio.pendingDraft?.id?studio.pendingDraft:null;
      if(waiting&&!waiting.byApprover)add('draft_review_requested',waiting.id,['owner','reviewer','approver'],{tab:'desk'});
      else if(waiting?.notify===true)add('draft_review_requested',waiting.id,['approver'],{tab:'desk',selfNotify:true});
      if(action==='draft_return'&&studio.pendingDraft?.id)add('draft_returned',studio.pendingDraft.id,['owner','reviewer','submitter'],{tab:'desk',...(studio.pendingDraft.submittedById?{submitterId:studio.pendingDraft.submittedById}:{})});
      if(action==='payment_request')add('payment_requested',String(row.revision),['customer'],{tab:'overview'});
      if(action==='payment_confirm')add('payment_confirmed',String(row.revision),['customer'],{tab:'overview'});
      if(action==='payment_cancel')add('payment_cancelled',String(row.revision),['customer'],{tab:'overview'});
      if(action==='due_change')add('due_changed',String(row.revision),['customer'],{tab:'overview'});
      // 작업 소식: 이번에 올린(전에는 올리지 않았던) 소식마다 하나. progressId로 일지의 그 줄과 짝짓고, 거둔 소식의 알림은 손님 보기에서 빠진다.
      if(action==='progress_post'){const was=new Map(progressOf(before).map(item=>[item.id,item.state]));for(const item of progressOf(studio))if(item.state==='posted'&&was.get(item.id)!=='posted')add('progress_posted',item.id,['customer'],{tab:'overview',progressId:item.id});}
      if(action==='bonus_post'&&studio.bonus?.state==='posted'&&before.bonus?.state!=='posted'&&Number.isSafeInteger(studio.bonus.revision)&&lateForDelivery(row,studio.bonus.postedAt))add('bonus_posted',String(studio.bonus.revision),['customer'],{tab:'history',bonusRevision:studio.bonus.revision});
      if(action==='gift_post'){const giftAt=newlyPostedAt(before,studio);if(giftAt&&lateForDelivery(row,giftAt))add('gift_posted',String(row.revision),['customer'],{tab:'history',giftAt});}
      // 세부 단계: 앞으로 넘어간 저장에만(되돌리기는 알리지 않는다). 앞 칸은 서버와 같은 규칙(기록이 없거나 모르는 id면 첫 칸)으로 읽는다.
      if(action==='make_step'){const make=studio.request?.make,at=makeStepsOf(studio.request?.answers?.package==='photo').findIndex(step=>step.id===make?.step);if(at>makeStepOf(before.request).index)add('make_step',`${make.step}:${row.revision}`,['customer'],{tab:'overview',makeStep:make.step,makeAt:make.at});}
      // 컷 보여 드리기: 세부 단계가 함께 넘어가도 알림은 이것 하나다.
      if(action==='make_cuts_show'){const cutShownAt=newlyShownAt(before,studio);if(cutShownAt)add('make_cut_shown',String(row.revision),['customer'],{tab:'overview',cutShownAt});}
      if(action==='request_strategy_review')add('strategy_ready',String(studio.strategy?.revision),['customer'],{tab:'strategy',strategyRevision:studio.strategy?.revision});
      if(action==='request_deliverable_review')add('deliverables_ready',String(studio.deliverables?.revision),['customer'],{tab:'strategy',target:'deliverables',deliverableRevision:studio.deliverables?.revision});
      if(action==='classify_feedback_round'){
        const oldRounds=new Map((before.feedbackRounds?.rounds||[]).map(round=>[round.id,round]));
        for(const round of studio.feedbackRounds?.rounds||[])for(const item of round.items||[]){
          const oldItem=oldRounds.get(round.id)?.items?.find(value=>value.id===item.id);
          if((item.classifications?.length||0)>(oldItem?.classifications?.length||0))add('feedback_classified',item.id,['customer'],{tab:'review',feedbackRoundId:round.id,feedbackItemId:item.id,messageId:item.messageId,versionId:round.versionId,classificationCount:item.classifications.length});
        }
      }
      if((action==='save_concept'||action==='save_scene')&&!studio.request){
        const key=action==='save_concept'?'concepts':'scenes',old=new Map((before[key]||[]).map(card=>[card.id,card]));
        for(const card of studio[key]||[])if(card.visibility==='customer'&&old.get(card.id)?.revision!==card.revision)add(key==='concepts'?'concept_ready':'scene_ready',card.id,['customer'],{tab:key==='concepts'?'concepts':'storyboard',cardRevision:card.revision,...(key==='concepts'?{conceptId:card.id}:{sceneId:card.id})});
      }
      if(action==='save_reference')add('reference_ready',String(row.revision),['customer'],{tab:'direction'});
      if(action==='comment'){
        const comment=studio.comments?.at(-1);
        if(comment?.visibility==='customer')add('staff_reply',comment.id,['customer'],{tab:comment.targetType==='scene'?'storyboard':comment.targetType==='concept'?'concepts':'review',commentId:comment.id,...(comment.targetType==='scene'?{sceneId:comment.targetId}:comment.targetType==='concept'?{conceptId:comment.targetId}:{})});
      }
    }
  }
  return {...row,notificationEvents:events};
}

export function createClientNotificationsService({store,clientProjects,clientWorkflow,clock=()=>new Date().toISOString(),onChange=()=>{}}){
  function current(user){const live=store.get('users',typeof user==='string'?user:user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);return live;}
  const notify=ids=>{try{onChange(unique(ids));}catch{/* Notification delivery is recoverable from the durable source. */}};
  const unsubscribe=clientProjects.subscribeChanges?.(change=>notify(change.userIds));
  function eligible(user,project,event){
    if(project.stage==='archived'&&!RETENTION_TYPES.has(event.type)||user.role==='viewer'||event.actorId===user.id&&event.selfNotify!==true||staleRetention(store,project,event,clock()))return false;
    const owner=project.ownerId===user.id;
    const reviewer=project.reviewerId===user.id&&(user.role==='admin'||user.teamId&&user.teamId===project.teamId);
    // approver(12-18 1차안 대표 검수): 프로젝트의 담당자 · 검수자가 아니어도 1차안을 승인하는 대표(회사 주인)에게 검수 요청이 가게.
    const approver=draftApproverId(store)===user.id;
    if(!event.audiences.some(audience=>audience==='owner'&&owner||audience==='reviewer'&&reviewer||audience==='approver'&&approver||audience==='submitter'&&!!event.submitterId&&event.submitterId===user.id))return false;
    if(event.assigneeId&&event.assigneeId!==user.id)return false;
    return true;
  }
  function receiptId(userId,eventId){return userId+'|'+eventId;}
  function projected(user,projectId=null,projects=projectId?[clientProjects.project(user,projectId)]:clientProjects.readableSources(user)){
    const result=[];
    // Re-read the actual user and current project ACL on every list/count/read.
    // Notifications need durable events, not the workspace's schedule/kickoff/
    // workflow views. These sources apply the same current project ACL once.
    for(const source of projects){
      if(user.role==='viewer'||!source.notificationEvents?.length||source.stage==='archived'&&!source.notificationEvents.some(event=>RETENTION_TYPES.has(event.type)))continue;
      const messages=new Map(source.messages.map(message=>[message.id,message])),versions=new Map(source.versions.map(version=>[version.id,version]));
      for(const event of source.notificationEvents||[]){
        if(!eligible(user,source,event))continue;
        const message=event.messageId&&messages.get(event.messageId),version=event.versionId&&versions.get(event.versionId);
        if(event.messageId&&!message||event.versionId&&!version)continue;
        const feedbackRound=event.feedbackRoundId&&(source.studio?.feedbackRounds?.rounds||[]).find(round=>round.id===event.feedbackRoundId&&round.items?.[0]?.messageId===event.messageId);
        if(event.type==='customer_feedback_round'&&!feedbackRound)continue;
        const query=new URLSearchParams({tab:'workroom',section:'clients',project:source.id});
        if(event.type==='customer_delivery_receipt')query.set('closeout','1');
        if(event.versionId)query.set('version',event.versionId);if(event.messageId)query.set('message',event.messageId);if(Number.isFinite(message?.seconds))query.set('seconds',String(message.seconds));
        const studioEvent=['draft_review_requested','draft_returned','customer_addon_request','customer_addon_cancel','customer_people_request','customer_people_agree','customer_people_cancel','customer_preferences','customer_reference','customer_strategy','customer_strategy_confirmed','customer_concept','customer_scene','customer_comment','request_received','customer_request_answer','customer_request_file','customer_request_edit','customer_model_answer','customer_direction_answer','customer_draft_review','customer_draft_approved','customer_payment_notice'].includes(event.type)&&['direction','strategy','concepts','storyboard','history','desk','results'].includes(event.tab);
        // The existing messenger consumes workroom links only. Project news has
        // its own source opener, so use the exact PULSE tab for this projection.
        const href=RETENTION_TYPES.has(event.type)?'/pulse-app/?'+new URLSearchParams({mode:'staff',project:source.id,tab:'desk'}):projectId&&studioEvent?'/pulse-app/?'+new URLSearchParams({mode:'staff',project:source.id,tab:event.tab}):'/?'+query;
        const readAt=store.get('clientNotificationReads',receiptId(user.id,event.id))?.readAt||null;
        const reviewNote=message?.workflow?.history?.findLast(entry=>entry.at===event.workflowAt&&entry.action===event.workflowAction&&entry.actor===event.actorId)?.note;
        const text=event.type===RETENTION_NOTICE?retentionNoticeText(event):event.type===REQUEST_NOTICE?requestNoticeText(event):projectId&&studioNewsBodies[event.type]?studioNewsBodies[event.type]:event.type==='customer_feedback_round'?`고객이 ${feedbackRound.number}차 수정 의견 ${feedbackRound.items.length}개를 한 번에 보냈어요. 영상 확인에서 봐 주세요.`:event.type==='customer_delivery_receipt'?'고객이 파일과 사용 안내를 받았다고 했어요. 남은 일을 보고 마감해 주세요.':event.type==='customer_approval'?`${version?.label||'최근 시안'}을 고객이 승인했어요.`:event.type==='changes_requested'?reviewNote||'무엇을 더 고칠지 봐 주세요.':event.type==='review_requested'?`${version?.label||'고친 시안'}을 봐 주세요.`:message?.text||source.nextStep||'이 프로젝트의 요청과 다음 할 일을 봐 주세요.';
        result.push({id:event.id,kind:'client_workflow',type:event.type,message:null,title:titles[event.type]||'고객 프로젝트가 바뀌었어요',text,body:text,projectTitle:source.title,createdAt:event.createdAt,readAt,unread:!readAt,href,projectId:source.id,messageId:event.messageId||null,versionId:event.versionId||null,seconds:message?.seconds??null,tab:event.tab||(event.versionId?'review':'history')});
      }
    }
    return result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
  }
  function list(user,query={}){
    user=current(user);const all=projected(user),value=key=>typeof query?.get==='function'?query.get(key):query?.[key];
    const unreadOnly=[true,'true','1'].includes(value('unreadOnly')),filtered=unreadOnly?all.filter(item=>item.unread):all,rawLimit=value('limit');
    let notifications=filtered;
    if(rawLimit!==undefined&&rawLimit!==null&&rawLimit!==''){const limit=Number(rawLimit);if(!Number.isInteger(limit)||limit<1||limit>1000)throw fail('알림 개수가 이상해요.');notifications=filtered.slice(0,limit);}
    return {notifications,total:filtered.length,unreadCount:all.filter(item=>item.unread).length};
  }
  function unreadCount(user){return list(user).unreadCount;}
  function projectNews(user,projectId){
    user=current(user);const items=projected(user,projectId).filter(item=>item.unread);
    return {projectId,revision:clientProjects.project(user,projectId).revision,items,unreadCount:items.length};
  }
  function readProjectNews(user,projectId,input){
    user=current(user);
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||typeof input.id!=='string'||!input.id||input.id.length>1000)throw fail('본 소식을 하나 골라 주세요.');
    const item=projected(user,projectId).find(item=>item.id===input.id);if(!item)throw fail('그 소식을 찾지 못했어요.',404);
    if(!item.readAt){store.put('clientNotificationReads',receiptId(user.id,item.id),{id:receiptId(user.id,item.id),userId:user.id,eventId:item.id,readAt:clock()});notify([user.id]);}
    return projectNews(user,projectId);
  }
  function read(user,id){
    user=current(user);const item=projected(user).find(item=>item.id===id);if(!item)throw fail('그 알림을 찾지 못했어요.',404);
    if(!item.readAt){store.put('clientNotificationReads',receiptId(user.id,id),{id:receiptId(user.id,id),userId:user.id,eventId:id,readAt:clock()});notify([user.id]);}
    return {ok:true,id,unreadCount:unreadCount(user)};
  }
  function readAll(user){
    user=current(user);const unread=projected(user).filter(item=>!item.readAt),at=clock();
    if(unread.length){store.transaction(()=>{for(const item of unread)store.put('clientNotificationReads',receiptId(user.id,item.id),{id:receiptId(user.id,item.id),userId:user.id,eventId:item.id,readAt:at});});notify([user.id]);}
    return {ok:true,count:unread.length,unreadCount:unreadCount(user)};
  }
  function liveProject(user,projectId){
    user=current(user);
    const row=clientProjects.project(user,projectId);
    return {notifications:projected(user,null,[row]),retention:row.notificationEvents?.some(event=>RETENTION_TYPES.has(event.type))===true};
  }
  return {list,unreadCount,read,readAll,projectNews,readProjectNews,liveProject,close:()=>unsubscribe?.()};
}

// 콘셉트·장면 알림은 처음 올린 카드(cardRevision 1)와 고친 카드를 나눠 부른다. 옛 이벤트(cardRevision 없음)는 원래 제목.
// loc: 손님 알림의 언어(다국어 판 2 — 프로젝트 소통 언어, pulse-locale.mjs). 직원 알림은 늘 한국어.
export function clientNotificationTitle(type,event=null,loc='ko'){
  if(event&&Number.isSafeInteger(event.cardRevision)){
    if(type==='concept_ready')return serverText(loc,event.cardRevision===1?'새 콘셉트가 도착했어요':'콘셉트가 바뀌었어요');
    if(type==='scene_ready')return serverText(loc,event.cardRevision===1?'새 장면이 도착했어요':'장면이 바뀌었어요');
  }
  return serverText(loc,titles[type]||'프로젝트가 바뀌었어요');
}
