import {createHash} from 'node:crypto';
import {clientNotificationTitle,customerKickoffNotificationKey} from './client-notifications.mjs';
import {customerSceneRequests} from './client-scene-requests.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {serverText} from './pulse-locale.mjs';
import {progressOf} from './pulse-progress.mjs';
import {liveBonus} from './pulse-bonus.mjs';
import {cutShownStands} from './pulse-make-cuts.mjs';
import {giftStands} from './pulse-gifts.mjs';
import {roomPayPhase,makeStepsOf,makeStepOf} from './pulse-room-facts.mjs';
import {createCompanyDocumentChanges} from './company-document-changes.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const eventStamp=items=>stamp(items.map(({createdAt,id,readAt})=>[createdAt,id,readAt]));
const staffStamp=(user,projects,digests)=>stamp([user.id,projects.map(({id,revision})=>[id,revision,digests.get(id)?.digest])]);
const genericBody='프로젝트를 열어 새 내용과 다음 할 일을 확인해 주세요.';
// 고객 알림 본문: 프로젝트 내용 없이 「무엇을 하면 되는지」만(알림 이벤트는 내용 없는 포인터라는 원칙 유지, 2026-10-19).
const customerBodies={gift_posted:'납품 파일과 함께 쓰실 것을 방에 더 넣어 드렸어요.',make_cut_shown:'방에서 내 광고가 움직이기 시작했어요.',bonus_posted:'납품 파일과 함께 쓰실 것을 방에 더 넣어 드렸어요.',addon_updated:'요청하신 추가 마케팅 서비스의 안내가 올라왔어요. 방에서 확인해 주세요.',people_quoted:'담당자가 채널과 확인한 값과 일정을 보내 드렸어요. 「인플루언서 광고」에서 보시고 진행할지 골라 주세요.',people_paid:'결제를 확인했어요. 채널에 넘겨 게시를 준비해요.',people_posted:'채널에 광고가 올라갔어요. 「인플루언서 광고」에서 게시물을 확인해 주세요.',people_done:'담당자가 광고 결과를 정리해 보내 드렸어요.',people_closed:'담당자가 인플루언서 광고 의뢰를 닫았어요. 까닭을 확인해 주세요.',progress_posted:'완성본이 아니라 작업 중인 화면이에요. 의견은 다음 판이 오면 그때 남겨 주세요.',make_step:'방에서 지금 하고 있는 일과 그 단계 자료를 볼 수 있어요.',payment_requested:'「내 광고 방」의 결제 안내대로 결제해 주세요. 확인되면 이어서 만들어요.',payment_confirmed:'결제를 확인했어요. 이어서 만들기 시작해요.',payment_cancelled:'결제가 취소됐어요. 다시 진행하시려면 담당자에게 알려 주세요.',due_changed:'담당자가 받으실 날을 다시 정했어요. 바뀐 날과 까닭을 확인해 주세요.',request_asked:'아래 칸만 답해 주시면 바로 이어서 만들어요.',model_proposed:'장면을 만들기 전에 모델을 확인해 주세요.',direction_proposed:'요청하신 내용은 그대로 두고 방향을 나눠 보내 드렸어요. 하나를 고르시면 글 콘티를 만들어 드려요.',draft_ready:'컷마다 보고 의견을 남기거나, 괜찮으면 다음 단계로 넘겨 주세요.',preview_ready:'영상을 보고 고칠 장면에 의견을 남기거나, 마음에 들면 확정해 주세요.',final_ready:'파일을 저장해 보시고 「잘 받았어요」를 눌러 주세요.',staff_reply:'보낸 의견이나 문의에 대한 답을 확인해 주세요.',auto_reply:'남긴 문의에 자동 안내가 먼저 답했어요. 담당자도 이어서 확인해요.',strategy_ready:'메시지·근거·행동을 살펴보고, 이대로 진행해도 되면 확인을 남겨 주세요.',deliverables_ready:'받을 파일 목록과 규격을 살펴보고 확인을 남겨 주세요.',concept_ready:'콘셉트를 나란히 비교하고 마음에 가까운 방향을 골라 주세요.',scene_ready:'장면의 흐름과 문구를 확인하고, 바꾸고 싶은 곳이 있으면 의견을 남겨 주세요.',reference_ready:'제작팀이 정리한 참고 자료를 확인해 주세요.',feedback_classified:'보낸 의견을 어떻게 반영할지와 일정 안내를 확인해 주세요.',kickoff_updated:'제작을 시작하기 전에 준비할 자료를 확인해 주세요.',scene_review_ready:'고친 장면을 보고 확인을 남겨 주세요.',preview_review_ready:'이 시안이 마음에 들면 확정해 주세요.'};
// 사진 상품(모델이 제품을 든 사진, 2026-11-12): 같은 순간을 사진 말로 — 「장면 · 컷 · 영상」 대신 「첫 장 · 사진」. 판 알림은 그림이 붙은 판(첫 장)에만 쓰고, 글만 든 판은 위 문장 그대로다.
const customerBodiesPhoto={model_proposed:'첫 장을 만들기 전에 모델을 확인해 주세요.',draft_ready:'첫 장을 보고 의견을 남기거나, 괜찮으면 그대로 진행해 주세요.',preview_ready:'사진을 보고 고칠 곳에 의견을 남기거나, 마음에 들면 확정해 주세요.'};
// 판 알림(draft_ready)의 판 번호는 사건 열쇠의 끝이다(client-notifications.mjs add('draft_ready',<판 번호>)). 그 판을 못 찾으면 사진 말을 쓰지 않는다.
function photoBody(row,event){
  const request=row.studio?.request;if(request?.answers?.package!=='photo')return '';
  if(event.type!=='draft_ready')return customerBodiesPhoto[event.type]||'';
  const round=Number(String(event.id||'').split(':').at(-1));
  return (request.rounds||[]).find(item=>item.round===round)?.kind==='images'?customerBodiesPhoto.draft_ready:'';
}
// 앱 안 알림함에서는 이어서 온 같은 종류의 카드 알림(콘셉트·장면·참고 자료)을 한 줄로 묶는다. 기기 알림 목록(customerPushNotifications)은 묶지 않는다.
const GROUPED=new Set(['concept_ready','scene_ready','reference_ready','make_cut_shown']);
// 같은 카드가 올라온 뒤 고쳐졌으면 한 장으로 센다. 아직 읽지 않은 첫 등록(cardRevision 1)이 있으면 고객에게는 새 카드다.
// loc: 프로젝트 소통 언어(다국어 판 2). 문장은 통째로 사전 키다(값을 조각으로 잇지 않는다).
function groupedTitle(type,members,loc='ko'){
  const tx=(text,vars)=>serverText(loc,text,vars);
  if(type==='make_cut_shown')return clientNotificationTitle(type,null,loc);
  if(type==='reference_ready')return tx('참고 자료 {count}건이 바뀌었어요',{count:members.length});
  const concept=type==='concept_ready',cards=new Map();
  for(const member of members){const key=member.card||member.id,seen=cards.get(key)||{fresh:false,known:true};cards.set(key,{fresh:seen.fresh||member.cardRevision===1,known:seen.known&&Number.isSafeInteger(member.cardRevision)});}
  const list=[...cards.values()],n=list.length,fresh=list.filter(card=>card.fresh).length;
  if(!list.every(card=>card.known))return clientNotificationTitle(type,null,loc);
  if(n===1)return clientNotificationTitle(type,{cardRevision:fresh?1:2},loc);
  if(fresh===n)return tx(concept?'새 콘셉트 {count}개가 도착했어요':'새 장면 {count}개가 도착했어요',{count:n});
  if(!fresh)return tx(concept?'콘셉트 {count}개가 바뀌었어요':'장면 {count}개가 바뀌었어요',{count:n});
  return tx(concept?'새 콘셉트 {fresh}개, 바뀐 콘셉트 {changed}개':'새 장면 {fresh}개, 바뀐 장면 {changed}개',{fresh,changed:n-fresh});
}
export function groupCustomerNotifications(items,loc='ko'){
  const out=[];
  for(const item of items){
    const last=out.at(-1);
    const member=value=>({id:value.id,cardRevision:value.cardRevision,card:value.conceptId||value.sceneId||null});
    if(last&&GROUPED.has(item.type)&&last.type===item.type&&last.unread===item.unread){(last.members||(last.members=[member(last)])).push(member(item));continue;}
    out.push({...item});
  }
  return out.map(({members,cardRevision,...item})=>members?{...item,ids:members.map(member=>member.id),count:members.length,title:groupedTitle(item.type,members,loc)}:item);
}

// The SSE stream carries only this projection's opaque revision. Notification
// receipts are durable, and every read rechecks the authoritative project ACL.
// localeOf(row): 손님 알림의 언어(프로젝트 소통 언어, pulse-locale.mjs). 앱 안 알림함과 기기 알림이 같은 값을 쓴다.
export function createPulseLiveService({store,clientProjects,clientNotifications,documentChanges=createCompanyDocumentChanges(store.db),clock=()=>new Date().toISOString(),onChange=()=>{},localeOf=()=>'ko'}){
  function staffState(user){
    const projects=clientProjects.readableRevisions(user).map(({id,revision})=>({id,revision})).sort((a,b)=>a.id.localeCompare(b.id));
    const {notifications,unreadCount}=clientNotifications.list(user);
    const safe=notifications.map(({id,type,title,createdAt,readAt,unread,projectId,projectTitle,versionId,messageId,tab})=>({id,type,title,body:genericBody,createdAt,readAt,unread,projectId,projectTitle,versionId,messageId,tab}));
    const grouped=Map.groupBy(safe,item=>item.projectId);
    const digests=new Map(projects.map(({id})=>[id,{digest:eventStamp(grouped.get(id)||[])}]));
    return {revision:staffStamp(user,projects,digests),userId:user.id,projects,notifications:safe.slice(0,1000),unreadCount};
  }
  const customerReceipt=(row,eventId)=>`${row.id}|${row.inviteRevision}|${eventId}`;
  function customerProjection(row,{all=false}={}){
    const notifications=[],loc=localeOf(row);
    let sceneRequests,kickoffKey,previewApproval;
    for(const event of row.notificationEvents||[]){
      if(!event.audiences?.includes('customer')||event.actorId==='customer')continue;
      if(event.versionId&&!row.versions.some(version=>version.id===event.versionId))continue;
      if(event.messageId&&!row.messages.some(message=>message.id===event.messageId&&message.visibility==='customer'))continue;
      if(event.sceneId&&!row.studio?.scenes?.some(scene=>scene.id===event.sceneId&&scene.visibility==='customer'))continue;
      if(event.conceptId&&!row.studio?.concepts?.some(concept=>concept.id===event.conceptId&&concept.visibility==='customer'))continue;
      // 작업 소식(운영 조각 4): 거둔 소식(또는 사라진 소식)의 알림은 앱 안 · 기기 알림 모두에서 빠진다.
      if(event.progressId&&!progressOf(row.studio).some(item=>item.id===event.progressId&&item.state==='posted'))continue;
      // 보너스 꾸러미(12-18): 지금 손님에게 서 있는 바로 그 판(revision)의 알림만 남긴다(거둔 · 고쳐 다시 올린 · 납품 묶음이 바뀐 꾸러미의 옛 알림은 빠진다).
      // 서 있는 꾸러미가 없으면 판 번호를 견주지 않고 뺀다 — 판 번호가 빠진 옛 기록이 undefined끼리 같다고 남지 않게(4회차 카본 C2).
      if(event.type==='bonus_posted'){const live=liveBonus(row.studio,row);if(!live||live.revision!==event.bonusRevision)continue;}
      // 선물(12-24): 그때 올린 선물이 아직 서 있을 때만(거두거나 갈아 올렸거나 납품한 시안이 바뀌면 빠진다).
      if(event.type==='gift_posted'&&!giftStands(row.studio,row,event.giftAt))continue;
      // 제작 세부 단계(12-18): 칸마다 마지막 알림 하나만, 지금 칸보다 뒤 칸(잘못 넘겼다가 되돌린 칸)의 것은 앱 안 · 기기 알림 모두에서 뺀다.
      // 그 알림을 낸 줄(makeAt) 뒤에 그 칸보다 앞 칸으로 돌아간 줄이 있으면 취소된 알림이다 — 되돌린 뒤 목록에서 더 먼 칸으로 바로 건너뛰어도
      // 그사이 거치지 않은 칸의 옛 알림이 다시 나오지 않게(설계 검수 GA6). 줄 번호가 아니라 때로 가른다 — 알림을 낸 줄이 40줄 밖으로 밀려도 그 뒤의 되돌림은 남는다(구현 검수 2회차 B4). makeAt이 없는 옛 알림은 지금 칸만 본다.
      if(event.type==='make_step'){
        const request=row.studio?.request,steps=makeStepsOf(request?.answers?.package==='photo'),place=id=>steps.findIndex(step=>step.id===id),at=place(event.makeStep);
        const trail=Array.isArray(request?.make?.trail)?request.make.trail:[],made=Date.parse(event.makeAt||'');
        const backAt=Date.parse(request?.make?.back?.[event.makeStep]||'');
        const undone=Number.isFinite(made)&&(Number.isFinite(backAt)&&backAt>made||trail.some(item=>{const when=Date.parse(item?.at||''),back=place(item?.step);return Number.isFinite(when)&&when>made&&back>=0&&back<at;}));
        if(at<0||undone||at>makeStepOf(request).index||row.notificationEvents.findLast(item=>item.type==='make_step'&&item.makeStep===event.makeStep)?.id!==event.id)continue;
      }
      // 컷 진행(12-24): 거두거나 새 파일로 갈았거나 새 판을 승인해 그때 보인 컷이 하나도 서 있지 않으면 뺀다.
      if(event.type==='make_cut_shown'&&!cutShownStands(row.studio,event.cutShownAt))continue;
      // 결제 안내(12-03 서버 검수 GA1 · GA2): 결제 카드에 안내가 있는 열린 결제 요청(결제 단계 open — pulse-room-facts.mjs roomPayPhase)의 마지막 알림만 남긴다.
      // 거두거나(취소) 확인했거나 고쳐 다시 보낸 뒤의 옛 「결제해 주세요」와 안내 없이 열린 요청(크몽 때)의 알림은 앱 안 · 기기 알림 모두에서 빠진다.
      if(event.type==='payment_requested'&&(roomPayPhase(row.studio?.request)!=='open'||row.notificationEvents.findLast(item=>item.type==='payment_requested')?.id!==event.id))continue;
      if(event.type==='preview_review_ready'){
        previewApproval??=buildCustomerPreviewApproval(row);
        if(!previewApproval.canApprove||previewApproval.versionId!==event.versionId||row.notificationEvents.findLast(item=>item.type==='preview_review_ready'&&item.versionId===event.versionId)?.id!==event.id)continue;
      }
      if(event.commentId){const comment=row.studio?.comments?.find(item=>item.id===event.commentId);if(!comment||comment.visibility!=='customer')continue;const target=comment.targetType==='concept'?row.studio?.concepts:comment.targetType==='scene'?row.studio?.scenes:null;if(target&&!target.some(item=>item.id===comment.targetId&&item.visibility==='customer'))continue;}
      if(event.type==='strategy_ready'){
        const strategy=row.studio?.strategy;
        // 고객이 모델·스타일만 바꿔 확인 요청이 새 버전으로 이어졌으면(carriedFrom) 처음 요청한 버전의 알림을 그대로 둔다.
        if(!strategy?.request||strategy.request.strategyRevision!==strategy.revision||strategy.confirmation?.strategyRevision===strategy.revision||event.strategyRevision!==undefined&&event.strategyRevision!==(strategy.request.carriedFrom??strategy.request.strategyRevision))continue;
      }
      if(event.type==='deliverables_ready'){
        const deliverables=row.studio?.deliverables;
        if(deliverables?.revision!==event.deliverableRevision||deliverables.request?.deliverableRevision!==event.deliverableRevision||deliverables.confirmation?.deliverableRevision===event.deliverableRevision)continue;
      }
      if(event.type==='feedback_classified'){
        const round=row.studio?.feedbackRounds?.rounds?.find(item=>item.id===event.feedbackRoundId),item=round?.items?.find(value=>value.id===event.feedbackItemId&&value.messageId===event.messageId);
        if(!item||item.classifications?.length!==event.classificationCount)continue;
      }
      if(event.type==='kickoff_updated'){
        if(!row.kickoffPlan?.enabled)continue;
        kickoffKey??=customerKickoffNotificationKey(row);
        if(event.kickoffKey!==kickoffKey||row.notificationEvents.findLast(item=>item.type==='kickoff_updated')?.id!==event.id)continue;
      }
      if(event.type==='scene_review_ready'){
        sceneRequests??=customerSceneRequests(row,clientProjects.sceneRequestContext(row)).items;
        const item=sceneRequests.find(item=>item.id===event.requestId&&item.sceneId===event.sceneId),workflow=row.sceneRequestWorkflows?.[event.requestId];
        if(item?.status!=='waiting_customer'||item.resultRevision!==event.sceneRevision||workflow?.waitingAt!==event.workflowAt)continue;
      }
      const readAt=store.get('pulseCustomerNotificationReads',customerReceipt(row,event.id))?.readAt||null;
      // Existing durable reply pointers also land in the conversation after the
      // customer tabs changed; their stored receipts and identities stay intact.
      const tab=event.type==='staff_reply'&&(!event.tab||event.tab==='history')?'review':event.tab||'history';
      const target=Object.fromEntries(['target','commentId','conceptId','sceneId','requestId','feedbackRoundId','feedbackItemId','progressId','makeStep','peopleId','addonId','addonStatus'].filter(key=>event[key]).map(key=>[key,event[key]]));
      notifications.push({id:event.id,type:event.type,title:clientNotificationTitle(event.type,event,loc),body:serverText(loc,photoBody(row,event)||customerBodies[event.type]||genericBody),createdAt:event.createdAt,readAt,unread:!readAt,projectId:row.id,versionId:event.versionId||null,messageId:event.messageId||null,tab,...(Number.isSafeInteger(event.cardRevision)?{cardRevision:event.cardRevision}:{}),...target});
    }
    notifications.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
    return {revision:stamp([row.id,row.inviteRevision,row.revision,notifications.map(item=>[item.id,item.readAt])]),projectId:row.id,projectRevision:row.revision,notifications:all?notifications:notifications.slice(0,1000),unreadCount:notifications.filter(item=>item.unread).length};
  }
  function customerState(token){const row=clientProjects.session(token).row,state=customerProjection(row),notifications=groupCustomerNotifications(state.notifications,localeOf(row));return {...state,notifications,unreadCount:notifications.filter(item=>item.unread).length};}
  // Each connection retains a digest per readable project. Authorization and
  // session deadlines are checked by the caller even on a quiet heartbeat.
  function editsSince(previous){
    const latest=documentChanges.latest();
    if(!previous||previous.external!==latest.external)return {latest,reset:true,kinds:new Set(),projects:new Set()};
    const rows=latest.version===previous.version?[]:documentChanges.since(previous.version);
    return {latest,reset:false,kinds:new Set(rows.map(row=>row.kind)),projects:new Set(rows.filter(row=>row.kind==='clientProjects').map(row=>row.project))};
  }
  function customerEventRevision(connection){
    // Read the change marker before the session project. A concurrent commit
    // after the project read must remain visible to the following heartbeat.
    const edits=store.db.isTransaction===false?editsSince(connection.live):null;
    const {auth,row}=clientProjects.session(connection.customerToken);
    if(auth.hash!==connection.hash)return null;
    if(!edits)return customerProjection(row).revision;
    const {latest,reset,kinds,projects}=edits;
    const changed=reset||kinds.has('users')||kinds.has('pulseCustomerNotificationReads')||projects.has(auth.body.projectId)||connection.live?.projectRevision!==row.revision;
    const revision=changed?customerProjection(row).revision:connection.live.revision;
    connection.live={...latest,projectRevision:row.revision,revision};
    return revision;
  }
  function staffEventRevision(connection,user){
    if(store.db.isTransaction!==false)return staffState(user).revision;
    const prior=connection.live,{latest,reset,kinds,projects:changedProjects}=editsSince(prior);
    const refreshAll=reset||kinds.has('users')||kinds.has('clientNotificationReads');
    if(!refreshAll&&!kinds.has('clientProjects')&&!prior.retention){
      Object.assign(prior,latest);
      return prior.revision;
    }
    const projects=clientProjects.readableRevisions(user).sort((a,b)=>a.id.localeCompare(b.id)),digests=new Map();
    // A legacy/raw row can have a different document key from its public id.
    // The complete listing also handles two such rows sharing a public id.
    if(projects.some(row=>row.id!==row.documentId)){delete connection.live;return staffState(user).revision;}
    let retention=false;
    for(const {id,revision} of projects){
      let saved=prior?.digests.get(id);
      // Retention notices also depend on persona data and activity on other
      // projects. Always recheck these rows against their actual clock.
      if(refreshAll||changedProjects.has(id)||!saved||saved.projectRevision!==revision||saved.retention){
        let projected;
        try{projected=clientNotifications.liveProject(user,id);}
        catch(error){
          if(error.status!==404)throw error;
          // An external writer removed or reassigned a project since the list
          // query. Recheck all current permissions before returning a revision.
          delete connection.live;
          return staffState(user).revision;
        }
        saved={projectRevision:revision,retention:projected.retention,digest:eventStamp(projected.notifications)};
      }
      retention||=saved.retention;
      digests.set(id,saved);
    }
    const revision=staffStamp(user,projects,digests);
    connection.live={...latest,digests,retention,revision};
    return revision;
  }
  function customerPushNotifications(principal){
    const parsed=/^pulse:([a-f0-9-]{36}):(\d+)$/.exec(principal||'');if(!parsed)return [];
    const row=store.get('clientProjects',parsed[1]);
    // Device authorization is checked separately at delivery. An expired invite
    // blocks new connections, not a customer's already remembered device.
    if(!row||row.stage==='archived'||!row.inviteHash||row.inviteRevision!==Number(parsed[2]))return [];
    return customerProjection(row,{all:true}).notifications;
  }
  function selection(input,notifications){
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['ids','all'].includes(key)))throw fail('읽을 알림을 확인해 주세요.');
    if(input.all===true&&input.ids===undefined)return notifications.filter(item=>item.unread).map(item=>item.id);
    if(input.all!==undefined||!Array.isArray(input.ids)||input.ids.length<1||input.ids.length>1000||input.ids.some(id=>typeof id!=='string'||id.length>1000))throw fail('읽을 알림을 확인해 주세요.');
    const known=new Set(notifications.map(item=>item.id));if(input.ids.some(id=>!known.has(id)))throw fail('알림을 찾지 못했어요.',404);
    return [...new Set(input.ids)];
  }
  function staffRead(user,input){
    const state=staffState(user),ids=selection(input,state.notifications);
    if(input.all===true){clientNotifications.readAll(user);onChange();return staffState(user);}
    for(const id of ids)clientNotifications.read(user,id);
    if(ids.length)onChange();return staffState(user);
  }
  function customerRead(token,csrf,input){
    const {auth,row}=clientProjects.session(token);if(typeof csrf!=='string'||auth.body.csrf!==csrf)throw fail('고객 화면을 다시 열어 주세요.',403);
    const state=customerProjection(row,{all:true}),ids=selection(input,state.notifications),at=clock();
    store.transaction(()=>{for(const id of ids){const receipt=customerReceipt(row,id);if(!store.get('pulseCustomerNotificationReads',receipt))store.put('pulseCustomerNotificationReads',receipt,{id:receipt,projectId:row.id,inviteRevision:row.inviteRevision,eventId:id,readAt:at});}});
    if(ids.length)onChange();return customerState(token);
  }
  return {staffState,customerState,staffRead,customerRead,customerPushNotifications,staffEventRevision,customerEventRevision};
}
