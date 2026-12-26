import {openPeopleRequests} from './pulse-people-requests.mjs';
import {openAddonRequests} from './pulse-addons.mjs';
import {clientKeyOf,PULSE_CLIENT_CRM_KIND,PULSE_CLIENT_CRM_REV_KIND,crmRevKeyOf,bumpCrmRevIfContactChanged} from './pulse-crm.mjs';
import {hasWorkspaceFeature,requireWorkspaceFeature} from './workspace-access.mjs';
import {workspaceOwner} from './workspace-owner.mjs';
import {randomUUID,randomBytes,randomInt,createHash,scryptSync} from 'node:crypto';
import {INVITE_CODE_ALPHABET,INVITE_CODE_LENGTH,normalizeInviteCode,formatInviteCode} from './public/pulse-app/entry-code.mjs';
import {withTranslation,customerFileName} from './pulse-translations.mjs';
import {appendClientNotificationEvents} from './client-notifications.mjs';
import {createPulseDeviceService} from './pulse-devices.mjs';
import {buildClientCloseout,customerClientCloseout,clientDeliveryIdentity,clientCloseoutWorkKey,currentPortfolioConsent,AUTO_STEPS,freshStep} from './client-closeout.mjs';
import {normalizeDeliveryReviewInput,DELIVERY_REVIEW_LIMIT,deliveryReviewStamp} from './client-delivery-review.mjs';
import {buildClientKickoff,customerClientKickoff,applyClientKickoffAction} from './client-kickoff.mjs';
import {buildClientChanges,customerClientChanges,applyClientChangesAction} from './client-changes.mjs';
import {buildSceneRequests,customerSceneRequests,applySceneRequestAction} from './client-scene-requests.mjs';
import {buildClientSchedule,applyClientScheduleAction} from './client-schedule.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {PERSONA_MEDIA_KINDS,personaMediaOf} from './workspace-media.mjs';
import {takeTrash} from './studio-media-trash.mjs';
import {photoList,supportPhotos,attachUploads} from './pulse-message-photos.mjs';
import {promisesBundle} from './client-delivery.mjs';

// 초대 링크는 만든 때부터 30일 동안 새 연결을 받는다(2026-10-19: 2~4주 제작 동안 고객이 새 링크 없이 돌아오게). 새 초대·접근 종료는 그대로 이전 연결을 끝낸다.
export const INVITE_DAYS=30;
// 초대 링크로 연 고객 세션은 12시간. 저장소 토큰 기한은 실제 시각으로 잡히고(다시 열 때 실제 시각으로 정리), 이 서비스는 주입된
// clock으로도 연 때부터 12시간을 따로 잰다 — 시계를 넣은 시험이 실제 날짜에 따라 갈리지 않게(2026-11-07 CI 빨강). 운영에서는 둘이 같다.
const SESSION_MINUTES=720;
const PASS_MINUTES=30; // 다른 브라우저로 이어 열 때 쓰는 열쇠(pass)
// 오류 문장은 한국어 그대로 두고, 칸 이름이 끼는 문장만 손님 길에서 code(SYNK_PULSE_…)를 함께 내린다 — 화면이 code로 번역한다(기획 12-2 「서버 오류」, pulse-requests.mjs와 같은 꼴).
const fail=(message,status=400,code='')=>Object.assign(new Error(message),{status,...(code?{code}:{})});
const digest=value=>createHash('sha256').update(value).digest('hex');
// 짧은 초대코드(12-18 설계 2절): 원문은 만든 응답에만 싣고 저장소에는 해시만 둔다. 코드는 60비트라 sha256 한 번이면 저장본이 샜을 때 전수 대입이 되므로
// 메모리를 쓰는 scrypt(1MB · 한 번에 몇 ms)로 둔다(설계 검토 CA2). 소금은 고정이라 해시로 바로 찾는다. 시도는 열기 · 공통 조회의 주소별 제한을 그대로 탄다.
const codeDigest=code=>scryptSync(code,'synk-pulse-invite-code/v1',32,{N:1024,r:8,p:1}).toString('hex');
const stages=['received','planning','producing','review','delivered','archived'];
const MESSAGE_LIMIT=300,VERSION_LIMIT=100,FOLLOW_UP_LIMIT=300;
const isApproval=message=>message.author==='customer'&&message.action==='approve';
function messageCapacity(row,approval=false){
  const approvals=row.messages.filter(isApproval).length;
  // Never discard unresolved requests or review evidence. Reserve one approval
  // per possible version separately from the 300 ordinary messages (400 total).
  if(approval?approvals>=VERSION_LIMIT:row.messages.length-approvals>=MESSAGE_LIMIT)throw fail(approval?'확정 기록이 꽉 찼어요. 담당자에게 알려 주세요.':'주고받은 글이 300개가 됐어요. 새 프로젝트로 이어 주세요. 시안 확정은 따로 남길 수 있어요.',409);
}
export const CLIENT_STAGES={received:'접수',planning:'협의',producing:'제작',review:'고객 확인',delivered:'납품',archived:'보관'};
// codes: 손님 길에서 부를 때만 {invalid,required} 고정 code를 넘긴다(pulse-i18n-server-errors 시험이 그 자리를 본다). 직원 길은 넘기지 않아 그대로다.
const clean=(value,max,label,required=false,codes={})=>{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail(`${label}을 확인해 주세요.`,400,codes.invalid);const result=value.trim();if(required&&!result)throw fail(`${label}을 입력해 주세요.`,400,codes.required);return result;};
const object=value=>{if(!value||typeof value!=='object'||Array.isArray(value))throw fail('입력 내용을 다시 봐 주세요.');return value;};
const date=value=>{if(!value)return '';if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||(!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value))throw fail('날짜 형식이 맞지 않아요.');return value;};
const link=value=>{if(!value)return '';let url;try{url=new URL(clean(value,2000,'링크'));}catch{throw fail('https로 시작하는 링크를 적어 주세요.');}if(url.protocol!=='https:'||url.username||url.password)throw fail('https로 시작하는 링크를 적어 주세요.');return url.href;};
export function clientFollowUpToday(value){const at=Date.parse(value);if(!Number.isFinite(at))throw fail('서버 시계를 읽지 못했어요. 잠시 뒤 다시 해 주세요.',500);return new Date(at+9*3600000).toISOString().slice(0,10);}

// localeOf(row): 프로젝트 소통 언어(pulse-locale.mjs). 영어 프로젝트의 최종본은 사용 안내의 영어를 함께 받아야 올린다(다국어 판 2).
export function createClientProjectsService({store,clock=()=>new Date().toISOString(),localeOf=()=>'ko',onStored=null}){
  const canAssign=user=>Boolean(user?.active&&user.role!=='viewer'&&hasWorkspaceFeature(user,'clients'));
  const devices=createPulseDeviceService({store,clock});
  const changeListeners=new Set();
  function subscribeChanges(listener){if(typeof listener!=='function')throw new TypeError('변경 알림 설정이 이상해요.');changeListeners.add(listener);return ()=>changeListeners.delete(listener);}
  function current(user,write=false){const live=store.get('users',user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);requireWorkspaceFeature(live,'clients');if(write&&live.role==='viewer')throw fail('읽기만 할 수 있는 계정이에요.',403);return live;}
  function allowed(user,row){return user.role==='admin'||row.ownerId===user.id||(row.reviewerId===user.id&&user.role!=='viewer'&&user.teamId&&user.teamId===row.teamId)||(['manager','viewer'].includes(user.role)&&user.teamId&&user.teamId===row.teamId);}
  // Filter before decoding large documents. Keep the original ACL as a final
  // check, and read the current user/rows each time (including raw SQL writers).
  const readableClause=`FROM documents WHERE kind='clientProjects' AND
    (?='admin' OR json_extract(body,'$.ownerId')=?
      OR (?=1 AND json_extract(body,'$.reviewerId')=? AND json_extract(body,'$.teamId')=?)
      OR (?=1 AND json_extract(body,'$.teamId')=?)) ORDER BY rowid`;
  const readableQuery=store.db.prepare('SELECT body '+readableClause);
  // Keep the exact JSON types for the final JS permission check on old rows.
  const revisionQuery=store.db.prepare(`SELECT id AS documentId,
    (SELECT json_group_object(j.key,json(CASE j.type WHEN 'true' THEN 'true' WHEN 'false' THEN 'false'
      WHEN 'null' THEN 'null' WHEN 'text' THEN json_quote(j.value) ELSE j.value END))
      FROM json_each(documents.body) j WHERE j.key IN ('id','revision','ownerId','reviewerId','teamId')) AS body `+readableClause);
  const legacyQuery=store.db.prepare("SELECT id AS documentId,body FROM documents WHERE kind='clientProjects' ORDER BY rowid");
  function readableRows(user,query){
    user=current(user);
    // Preserve the original ACL for legacy/external documents whose field
    // types SQLite cannot bind (or would compare differently from JS).
    const legacy=typeof user.id!=='string'||typeof user.role!=='string'||(user.teamId!=null&&typeof user.teamId!=='string');
    const rows=legacy?legacyQuery.all():query.all(user.role,user.id,Number(user.role!=='viewer'&&!!user.teamId),user.id,user.teamId??null,Number(['manager','viewer'].includes(user.role)&&!!user.teamId),user.teamId??null);
    return rows.flatMap(({body,documentId})=>{
      const row=JSON.parse(body);
      if(!allowed(user,row))return [];
      return [query===revisionQuery?{id:row.id,revision:row.revision,documentId}:row];
    });
  }
  function readableSources(user){return readableRows(user,readableQuery);}
  function readableRevisions(user){return readableRows(user,revisionQuery);}
  function project(user,id,write=false){user=current(user,write);const row=store.get('clientProjects',id);if(!row||!allowed(user,row))throw fail('그 프로젝트를 찾지 못했어요.',404);if(write&&user.role!=='admin'&&row.ownerId!==user.id&&!(user.role==='manager'&&user.teamId&&user.teamId===row.teamId))throw fail('이 프로젝트의 담당자나 관리자만 바꿀 수 있어요.',403);if(write&&row.stage==='archived')throw fail('보관한 프로젝트예요. 보관을 풀어야 바꿀 수 있어요.',409);return row;}
  function revision(row,input){if(input.revision!==row.revision)throw fail('그사이 다른 창이나 고객이 내용을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.',409);}
  // 손님 문의(support)와 담당자 글(message)은 대화에 줄을 더하기만 하므로 판 번호를 견주지 않는다(2026-11-11 소통 설계 S3).
  // 자동 안내처럼 뒤에서 도는 쓰기가 판을 올려도, 입력 칸에서 글을 쓰던 사람의 다음 글이 「그사이 내용이 바뀌었어요」로 막히지 않게 한다.
  // 판 검사가 겸해 주던 「두 번 보내기 막기」는 이것이 맡는다: 같은 사람이 같은 글을 2분 안에 다시 보내면(응답을 못 받고 다시 누른 경우) 줄을 더하지 않는다.
  // 그사이 사람이 쓴 다른 글이 끼었으면 다시 보낸 것으로 보지 않는다(자동 안내는 건너뛰고 본다).
  const REPEAT_MS=120000;
  function repeatedMessage(row,same){
    const at=Date.parse(clock());
    for(let index=row.messages.length-1;index>=0;index--){
      const entry=row.messages[index],age=at-Date.parse(entry.at);
      if(!(age<REPEAT_MS))return false;
      if(same(entry))return true;
      if(!entry.automated)return false;
    }
    return false;
  }
  function append(row,action,actor){return {...row,revision:row.revision+1,updatedAt:clock(),history:[...row.history,{id:randomUUID(),action,actor,at:clock()}].slice(-300)};}
  // GA1: 트랜잭션 안에서 저장한 프로젝트는 커밋(또는 롤백) 직후 지금 저장된 행으로 고객 연결 훅을 다시 부른다
  const storedInTx=new Set();
  function flushStored(){
    if(typeof onStored!=='function'||store.db?.isTransaction===true)return;
    for(const id of [...storedInTx]){storedInTx.delete(id);let row;try{row=store.get('clientProjects',id);}catch{continue;}if(row){try{onStored(row,null);}catch{}}}
  }
  // GA7(R3): 이 서비스가 직접 연 트랜잭션(tx) 깊이. 바깥(외부) store.transaction 안에서 저장한 행은 storedInTx에 담지 않는다(다음 tx가 과거 행을 재처리하지 않게)
  let ownTxDepth=0;
  function tx(fn){ownTxDepth++;try{return store.transaction(fn);}finally{ownTxDepth--;if(ownTxDepth===0)flushStored();}}
  function storeRow(row){
    const previous=store.get('clientProjects',row.id),updated=appendClientNotificationEvents(previous,row),writeMarker=updated.history?.at(-1)?.id;
    store.put('clientProjects',updated.id,updated);
    // 통합 고객관리(crm-hub) 고객 연결 훅(선택적 동기 훅). 트랜잭션 밖이면 바로 맞춘다. 트랜잭션 안이면 훅이 은퇴 해제(엔티티 없음)만 SAVEPOINT 안에서 즉시 하고
    // 일반 저장은 건너뛴다 — 한 트랜잭션에 여러 프로젝트를 묶어 저장할 때 첫 행만 보고 조기 병합하지 않게(GA1). 이 서비스가 연 트랜잭션은 커밋 직후 tx()가 다시 부른다.
    if(typeof onStored==='function'){try{onStored(updated,previous);}catch{}if(store.db?.isTransaction===true){if(ownTxDepth>0)storedInTx.add(updated.id);else queueMicrotask(()=>{if(store.db?.isTransaction===true)return;let row;try{row=store.get('clientProjects',updated.id);}catch{return;}if(row){try{onStored(row,null);}catch{}}});}}
    const userIds=[...new Set([previous?.ownerId,previous?.reviewerId,updated.ownerId,updated.reviewerId].filter(Boolean))];
    // Defer until an enclosing synchronous transaction has committed. A rolled
    // back import must never announce a state that was not durably written.
    if(changeListeners.size)queueMicrotask(()=>{if(!changeListeners.size)return;let committed;try{committed=store.get('clientProjects',updated.id);}catch{return;}if(!committed||committed.revision<updated.revision||writeMarker&&!committed.history.some(entry=>entry.id===writeMarker))return;for(const listener of changeListeners){try{listener({projectId:updated.id,userIds});}catch{}}});
    return {project:staffView(updated)};
  }
  function sceneRequestContext(row,user=null){
    const live=user?store.get('users',user.id):null,reviewer=row.reviewerId?store.get('users',row.reviewerId):null;
    const reviewerId=reviewer?.active&&reviewer.role!=='viewer'&&reviewer.id!==row.ownerId&&(reviewer.role==='admin'||reviewer.teamId&&reviewer.teamId===row.teamId)?reviewer.id:null;
    const canEdit=!!live?.active&&live.role!=='viewer'&&(live.role==='admin'||row.ownerId===live.id||live.role==='manager'&&live.teamId&&live.teamId===row.teamId);
    return {userId:live?.id||null,canEdit,canReview:!!live?.active&&live.id===reviewerId,reviewerId};
  }
  function staffView(row,user=null){const {inviteHash,inviteRevision,inviteCodeHash,inviteCodeRevision,notificationEvents,...safe}=row,closeout=buildClientCloseout(row,{now:clock()}),canEdit=!!user&&row.stage!=='archived'&&user.role!=='viewer'&&(user.role==='admin'||row.ownerId===user.id||user.role==='manager'&&user.teamId&&user.teamId===row.teamId);if(safe.studio?.feedbackRounds){safe.studio={...safe.studio,feedbackRounds:{...safe.studio.feedbackRounds}};delete safe.studio.feedbackRounds.drafts;}if(safe.studio?.messageUploads){safe.studio={...safe.studio};delete safe.studio.messageUploads;}if(user)closeout.canEdit=canEdit;return {...safe,closeout,kickoff:buildClientKickoff(row,{now:clock(),canEdit}),changes:buildClientChanges(row,{now:clock(),canEdit}),sceneRequests:buildSceneRequests(row,sceneRequestContext(row,user)),schedule:buildClientSchedule(row,{now:clock(),canEdit,reviewerId:sceneRequestContext(row,user).reviewerId}),ownerName:store.get('users',row.ownerId)?.name||'담당자 없음',reviewerName:store.get('users',row.reviewerId)?.name||'',inviteActive:!!inviteHash&&Date.parse(row.inviteExpiresAt)>Date.parse(clock())};}
  function customerView(row){return {id:row.id,title:row.title,customerName:row.customerName,summary:row.summary,terms:row.terms,stage:row.stage,stageLabel:CLIENT_STAGES[row.stage],dueDate:row.dueDate,nextStep:freshStep(row.nextStep),revision:row.revision,updatedAt:row.updatedAt,ownerName:store.get('users',row.ownerId)?.name||'PULSE 담당자',versions:row.versions.map(({media,...v})=>({...v,...(media?{media:{id:media.id,mimeType:media.mimeType,fileName:customerFileName(row,{...v,media},localeOf(row)),byteSize:media.byteSize,url:'/pulse/api/media/'+media.id}}:{})})),messages:row.messages.filter(m=>m.visibility==='customer').map(({workflow,...message})=>message),previewApproval:buildCustomerPreviewApproval(row),closeout:customerClientCloseout(row),kickoff:customerClientKickoff(row,{now:clock()}),changes:customerClientChanges(row),sceneRequests:customerSceneRequests(row,sceneRequestContext(row))};}
  function workspace(user){return store.readScope(()=>{user=current(user);return {projects:readableSources(user).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(row=>staffView(row,user)),members:store.all('users').filter(member=>canAssign(member)&&(user.role==='admin'||member.id===user.id||user.role==='manager'&&user.teamId&&member.teamId===user.teamId)).map(({id,name})=>({id,name})),reviewers:store.all('users').filter(member=>canAssign(member)&&(user.role==='admin'||member.role==='admin'||user.teamId&&member.teamId===user.teamId)).map(({id,name,teamId,role})=>({id,name,teamId,role})),stages:CLIENT_STAGES,canWrite:user.role!=='viewer',canImport:user.role==='admin'};});}
  // Search shares the workspace ACL but needs no schedule, kickoff or workflow
  // calculations. Only current source collections are exposed to the search service.
  function searchSources(user){return readableSources(user).map(row=>{
    const fields=['id','revision','title','customerName','receiptId','summary','terms','nextStep','internalNotes','stage','updatedAt','messages','versions','deleted','deletedAt','hidden','visibility'];
    return {...Object.fromEntries(fields.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]])),intake:row.intake?{files:row.intake.files,receivedAt:row.intake.receivedAt}:null,studio:row.studio?Object.fromEntries(['assets','references','concepts','scenes','sceneReviews','comments'].map(key=>[key,row.studio[key]])):null};
  });}
  const bumpCrmRevFloor=(crmKey,existingRev,at)=>{
    const revKey=crmRevKeyOf(crmKey);
    const prevFloor=store.get(PULSE_CLIENT_CRM_REV_KIND,revKey)?.revision||0;
    const nextFloor=Math.max(Number.isSafeInteger(existingRev)?existingRev:0,Number.isSafeInteger(prevFloor)?prevFloor:0)+1;
    store.put(PULSE_CLIENT_CRM_REV_KIND,revKey,{revision:nextFloor,updatedAt:at});
    return nextFloor;
  };
  function saveWithin(user,input,id=null){user=current(user,true);object(input);const previous=id?project(user,id):null;if(previous){if(user.role!=='admin'&&previous.ownerId!==user.id&&!(user.role==='manager'&&user.teamId&&user.teamId===previous.teamId))throw fail('이 프로젝트의 담당자나 관리자만 바꿀 수 있어요.',403);revision(previous,input);}if(previous?.stage==='archived'&&input.stage!=='received')throw fail('보관한 프로젝트는 먼저 「접수」로 되돌려 주세요.',409);
    const ownerId=input.ownerId||previous?.ownerId||user.id,owner=store.get('users',ownerId);if(!canAssign(owner)||!(user.role==='admin'||owner.id===user.id||user.role==='manager'&&user.teamId&&owner.teamId===user.teamId))throw fail('그 사람은 담당자로 정할 수 없어요.',403);
    const reviewerId=input.reviewerId===undefined?(previous?.reviewerId||null):(input.reviewerId||null),reviewer=reviewerId&&store.get('users',reviewerId);if(reviewerId===ownerId)throw fail('담당자와 검토자는 서로 다른 사람으로 골라 주세요.',403);if(reviewerId&&(!canAssign(reviewer)||!(reviewer.role==='admin'||owner.teamId&&reviewer.teamId===owner.teamId)))throw fail('검토자는 고객 업무를 맡을 수 있는 같은 팀 사람이어야 해요.',403);
    const stage=input.stage||previous?.stage||'received';if(!stages.includes(stage))throw fail('단계 값이 이상해요.');
    if(stage==='delivered'&&previous?.messages.some(m=>m.author==='customer'&&m.action==='feedback'&&!m.resolved))throw fail('남은 고객 수정 요청과 검토를 먼저 끝내 주세요.',409);
    // 인플루언서 광고 의뢰(조각 ② · 설계 검토 P1-6) 및 마케팅 추가 서비스(2026-12-07): 열린 요청을 마치거나 닫은 뒤에 보관한다.
    if(stage==='archived'&&previous?.stage!=='archived'&&openPeopleRequests(previous?.studio).length)throw fail('진행 중인 인플루언서 광고 의뢰가 있어요. 의뢰를 마치거나 닫은 뒤에 보관해 주세요.',409);
    if(stage==='archived'&&previous?.stage!=='archived'&&openAddonRequests(previous?.studio).length)throw fail('진행 중인 추가 서비스 요청이 있어요. 요청을 마치거나 닫은 뒤에 보관해 주세요.',409);
    if(stage==='delivered'&&(!previous?.versions.some(v=>v.kind==='final'&&v.approvedPreviewId===latestPreview(previous)?.id)||!latestPreview(previous)?.approvedAt))throw fail('고객이 승인한 시안과 최종본을 먼저 올려 주세요.',409);
    const at=clock(),base=previous||{id:randomUUID(),createdAt:at,revision:0,versions:[],messages:[],history:[],inviteRevision:0,inviteHash:null,inviteExpiresAt:null,receiptId:''};
    const row={...append(base,previous?'프로젝트 수정':'프로젝트 접수',user.id),ownerId,reviewerId,teamId:owner.teamId||null,title:clean(input.title,160,'프로젝트 이름',true),customerName:clean(input.customerName,100,'고객 이름',true),contact:clean(input.contact||'',300,'연락처'),summary:clean(input.summary||'',3000,'고객이 부탁한 일'),terms:clean(input.terms||'',3000,'합의한 범위와 조건'),nextStep:clean(input.nextStep||'',600,'다음 할 일'),internalNotes:clean(input.internalNotes||'',3000,'내부 메모'),dueDate:date(input.dueDate),nextContactDate:date(input.nextContactDate),stage};
    if(previous&&(row.nextContactDate!==previous.nextContactDate||row.stage!==previous.stage))row.closeoutWorkRevision=(previous.closeoutWorkRevision||0)+1;
    if(stage==='archived'){row.inviteHash=null;row.inviteRevision++;}
    // 프로젝트별 독립 CRM 키(project:<id>)는 담당자 이관·상태 변경에도 바뀌지 않으므로 별도 이관/병합 없이 그대로 보존된다.
    // 단, 프로젝트 연락처·고객 이름이 바뀐 경우 CRM 판 하한을 올려 열어 둔 CRM 창의 낡은 연락처 덮어쓰기를 차단한다(GA1).
    if(previous)bumpCrmRevIfContactChanged(store,previous,row,at);
    return storeRow(row);
  }
  function save(user,input,id=null){return store.db?.isTransaction===true?saveWithin(user,input,id):tx(()=>saveWithin(user,input,id));}
  // 공개 의뢰서를 보냈을 때 서버가 스스로 만드는 프로젝트(2026-11-04). 직원 계정 없이 도는 유일한 생성 길이라 입력은 pulse-requests.mjs에서 검사한 값만 받는다.
  // 담당자는 설정값(pulseRequestSettings), 없으면 가장 먼저 만든 활성 관리자다. 담당자가 있어야 새 의뢰 알림이 간다.
  // 설정에 담당자가 없으면 회사 주인, 주인도 맡을 수 없으면 가장 먼저 만든 활성 관리자다(관리자 직접부여 설계 4절).
  function requestOwner(){const settings=store.get('pulseRequestSettings','main'),picked=settings?.ownerId&&store.get('users',settings.ownerId);if(canAssign(picked))return picked;const owner=workspaceOwner(store);if(owner)return owner;const admin=store.all('users').filter(user=>user.active&&user.role==='admin').sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)))[0];if(!admin)throw fail('지금은 의뢰를 받을 수 없어요. hello@synk.im으로 알려 주세요.',409);return admin;}
  // 내 모델 다시 쓰기 의뢰(판 4, 설계 3-3): ownerId는 그 브랜드 담당(일하는 직원일 때만 — 아니면 지금처럼 requestOwner), workspaceRequest는 붙임을 옮겨 적은 것(직원이 접수 때 확인한다).
  function createFromRequest(input){
    const chosen=input.ownerId?store.get('users',input.ownerId):null,owner=canAssign(chosen)?chosen:requestOwner(),at=clock(),raw=randomBytes(32).toString('base64url'),expiresAt=new Date(Date.parse(at)+INVITE_DAYS*86400000).toISOString();
    const base={id:randomUUID(),createdAt:at,revision:0,versions:[],messages:[],history:[],inviteRevision:1,inviteHash:digest(raw),inviteExpiresAt:expiresAt,receiptId:''};
    const row={...append(base,'의뢰서 접수','customer'),ownerId:owner.id,reviewerId:null,teamId:owner.teamId||null,title:clean(input.title,160,'프로젝트 이름',true),customerName:clean(input.customerName,100,'고객 이름',true),contact:clean(input.contact||'',300,'연락처'),summary:clean(input.summary||'',3000,'고객이 부탁한 일'),terms:'',nextStep:'',internalNotes:'',dueDate:date(input.dueDate),nextContactDate:'',stage:'received',studio:input.studio,...(input.attachments?.length?{intake:{receivedAt:at,files:input.attachments}}:{}),...(input.workspaceRequest?{workspaceRequest:input.workspaceRequest}:{})};
    return {...storeRow(row),invite:raw,expiresAt};
  }
  function reissueRequestInvite(id){const row=store.get('clientProjects',id);if(!row||row.stage==='archived')throw fail('의뢰를 찾지 못했어요. hello@synk.im으로 알려 주세요.',404);const raw=randomBytes(32).toString('base64url'),expiresAt=new Date(Date.parse(clock())+INVITE_DAYS*86400000).toISOString();storeRow({...append(row,'의뢰서 링크 다시 만듦','customer'),inviteHash:digest(raw),inviteRevision:row.inviteRevision+1,inviteExpiresAt:expiresAt});return {invite:raw,expiresAt};}
  // 제작으로 이어지지 않은 의뢰의 보존 기한이 끝났을 때(pulse-requests.mjs 의뢰 기록 90일 시계 — 판 4 설계 11-7). 손님 답 · 연락처 · 보낸 파일 · 대화를 지우고 번호만 남겨 보관한다.
  // 남길 칸을 적는 쪽(Fable 5.2 설계 검토 11-18 · 질문 1): 뒤에 칸이 새로 생겨도 손님 글이 저절로 남지 않게. updatedAt은 append가 지운 때로 채운다(D2 — 직원 목록 정렬 · 인물 시계가 읽는다).
  // history는 행동 이름(고정 문자열) · 때 · 직원 id라 남기고, 인물 예고 줄의 인물 이름만 비운다(D8 — 알림 사건도 같다).
  // 프로젝트에 묶인 곁 문서(권리 기록 · 자료 사용 기록 · 직원 초안 · 자동 안내 기록 · 승인되지 않은 브랜드 연결 신청)도 같은 트랜잭션에서 지운다(D5 · GA3). 납품 준비 · 납품 점검은 승인한 시안이 있어야 생기고
  // 시안이 있으면 제작한 프로젝트라 이 길에 오지 않는다. 메일 대기함은 받는 주소의 해시 · 사건 id, 알림 읽음은 id만 가진다.
  // 지울 파일 이름은 retirePendingUnlink로 프로젝트에 남기고 돌려준다 — 파일을 지운 뒤 finishRetire가 비운다(커밋과 파일 지우기 사이에 서버가 멈춰도 다음 회차가 잇는다, D9).
  // 전용 인물 문서가 가진 파일은 같은 이름이 프로젝트 목록에 있어도 지우지 않는다 — 인물의 보관 · 삭제는 인물 쪽이 정한다(기획 12-2 「90일 정리」).
  // studio는 부르는 쪽이 짓는다(빈 PULSE 기획 + 지운 의뢰 표시, 결제가 확인됐다가 취소된 의뢰는 결제 기록만 — D7). retiredAt은 지운 때로 맞춘다.
  const RETIRE_KEEP=['id','createdAt','revision','ownerId','reviewerId','teamId','history','notificationEvents','inviteRevision','receiptId'];
  const RETIRE_SIDE=['clientRights','clientMaterialUsage'];
  const withoutPersonaName=list=>(Array.isArray(list)?list:[]).map(entry=>entry&&typeof entry==='object'&&'personaName' in entry?(({personaName,...rest})=>rest)(entry):entry);
  // retireRequestWithin은 부르는 쪽 트랜잭션 안에서(의뢰 기록 쓸기가 다시 판정한 같은 트랜잭션 — 저장소 트랜잭션은 겹쳐 열 수 없다), retireRequest는 혼자 부를 때.
  function retireRequest(id,studio){return tx(()=>retireRequestWithin(id,studio));}
  function retireRequestWithin(id,studio){
    const row=store.get('clientProjects',id);if(!row)return [];
    const persona=new Set(PERSONA_MEDIA_KINDS.flatMap(kind=>store.all(kind).flatMap(doc=>personaMediaOf(kind,doc))));
    // 늦춘 지우기에 적힌 이 프로젝트의 파일(거둔 소식 그림 · 거둔 문의 사진 · 손님이 지운 의뢰 파일)도 함께 지운다 — 「지운 의뢰」는 그 파일까지 바로 지운다
    // (studio-media-trash.mjs takeTrash, GPT pulse-media-trash-20261127 GB1). 그 문서는 인물이 가진 이름이어도 떼고, 그 이름은 아래 거름으로 인물 쪽에 맡긴다(Fable 설계 검토 11-27 P2-4).
    const salesUploadsDoc=store.get('pulseSalesUploads',id);
    const salesUploadFiles=Array.isArray(salesUploadsDoc?.items)?salesUploadsDoc.items.filter(item=>item?.kind==='image'&&item.diskName).map(item=>item.diskName):[];
    const names=[...[...(row.studio?.assets||[]),...(row.studio?.messageUploads||[]),...(row.intake?.files||[])].map(file=>file?.diskName),...salesUploadFiles,...takeTrash(store,'project:'+id)]
      .filter(name=>typeof name==='string'&&name&&!persona.has(name));
    const retiringCrmKey=clientKeyOf(row);
    const retiringAnswers=row?.studio?.request?.answers||{};
    const kept=Object.fromEntries(RETIRE_KEEP.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]));
    const retired=append({...kept,history:withoutPersonaName(row.history)},'보존 기한이 끝나 의뢰 자료를 지움','system');
    const pending=[...new Set([...(Array.isArray(row.retirePendingUnlink)?row.retirePendingUnlink:[]),...names])];
    storeRow({...retired,title:`지운 의뢰 ${studio.request.number}`.trim(),customerName:'지운 의뢰',contact:'',summary:'',terms:'',nextStep:'',internalNotes:'',dueDate:'',nextContactDate:'',stage:'archived',
      inviteHash:null,inviteRevision:(row.inviteRevision||0)+1,inviteExpiresAt:null,versions:[],messages:[],studio:{...studio,request:{...studio.request,retiredAt:retired.updatedAt}},...(pending.length?{retirePendingUnlink:pending}:{})});
    // storeRow는 앞 문서의 알림 사건을 잇는다 — 이은 뒤 인물 이름을 비운다(같은 트랜잭션, 판 · 기록 표식은 그대로).
    const stored=store.get('clientProjects',id);if(stored?.notificationEvents)store.put('clientProjects',id,{...stored,notificationEvents:withoutPersonaName(stored.notificationEvents)});
    for(const kind of RETIRE_SIDE)store.remove(kind,id);
    for(const draft of store.all('clientDrafts').filter(item=>item?.projectId===id&&typeof item.ownerId==='string'&&typeof item.kind==='string'))store.remove('clientDrafts',draft.ownerId+'|'+id+'|'+draft.kind);
    for(const reply of store.all('pulseAutoReplies').filter(item=>item?.projectId===id&&typeof item.id==='string'))store.remove('pulseAutoReplies',reply.id);
    // 브랜드 연결 신청(손님 표시 이름 · SYNK ID): 승인된 것은 브랜드 회원 관계라 남기고, 대기 · 거둠 · 거절은 의뢰와 함께 지운다(GPT 서버 검수 GA3 —
    // 닫힌 초대라 승인할 수 없는 대기 신청이 직원 목록과 손님별 대기 수에 남지 않게).
    for(const claim of store.all('pulseWorkspaceClaims').filter(item=>item?.projectId===id&&item.status!=='approved'&&typeof item.id==='string'))store.remove('pulseWorkspaceClaims',claim.id);
    // 90일 정리 시 공유 링크 · 판매 통계 업로드(원본 텍스트 포함)를 함께 지우고, 같은 CRM 키를 쓰는 다른 비정리 프로젝트가 없으면 CRM 사본의 연락처도 지운다.
    store.remove('pulseShareLinks',id);
    if(Array.isArray(salesUploadsDoc?.items)){
      for(const item of salesUploadsDoc.items)if(item?.kind==='csv'&&item.id)store.remove('pulseSalesUploadRaw',`${id}:${item.id}`);
      store.remove('pulseSalesUploads',id);
    }
    // 프로젝트별 독립 CRM 문서를 즉시 삭제하고 단조 증가 판 하한을 올려 정리 전 화면의 덮어쓰기를 차단한다.
    const existingCrm=store.get(PULSE_CLIENT_CRM_KIND,retiringCrmKey);
    store.remove(PULSE_CLIENT_CRM_KIND,retiringCrmKey);
    bumpCrmRevFloor(retiringCrmKey,existingCrm?.revision,retired.updatedAt);
    return pending;
  }
  // 지운 의뢰의 파일을 다 지운 뒤(pulse-requests finishRetire) 남은 이름 목록을 비운다 — 시스템 쓰기라 updatedAt을 옮기지 않는다.
  function settleRetire(id,left){return tx(()=>{const row=store.get('clientProjects',id);if(!row||!Array.isArray(row.retirePendingUnlink))return;const {retirePendingUnlink,...rest}=row;store.put('clientProjects',id,left.length?{...rest,retirePendingUnlink:left}:rest);});}
  // 의뢰 기록 지우기 예고(판 4 설계 11-7): 예고 기록은 프로젝트에(requestRetentionNotice), 담당자 · 검토자에게는 알림 한 줄(기록의 시스템 줄 — client-notifications가
  // request_retention_notice로 싣는다, 보관한 프로젝트에서도). 시스템 쓰기라 updatedAt을 옮기지 않는다(옮기면 예고가 곧바로 풀린다).
  function noticeRequestRetention(id,{at,deleteAt}){
    const row=store.get('clientProjects',id);if(!row)return null;
    const next={...row,requestRetentionNotice:{at,deleteAt},revision:row.revision+1,updatedAt:row.updatedAt,history:[...(row.history||[]),{id:randomUUID(),action:'의뢰 기록 지우기 예고(제작으로 이어지지 않은 채 90일 동안 진행 없음)',actor:'system',at,notice:'request_retention',deleteAt}].slice(-300)};
    return storeRow(next);
  }
  function latestPreview(row){return row.versions.filter(v=>v.kind==='preview').at(-1);}
  function sceneRequests(user,id,input){
    object(input);return tx(()=>{
      user=current(user,true);const row=project(user,id);revision(row,input);
      const sceneRequestWorkflows=applySceneRequestAction(row,input,{...sceneRequestContext(row,user),actor:user.id,at:clock()}),events={start:'장면 고치기 시작',submit:'고친 장면 제출',accept:'고친 장면 검토 통과',request_changes:'고친 장면 더 고치기',reopen:'장면 요청 다시 열기'};
      storeRow({...append(row,events[input.action],user.id),sceneRequestWorkflows});return {project:staffView(store.get('clientProjects',id),user)};
    });
  }
  function schedule(user,id,input){
    object(input);return tx(()=>{
      user=current(user,true);const row=project(user,id,true);revision(row,input);
      const schedulePlan=applyClientScheduleAction(row,input,{actor:user.id,at:clock()});
      storeRow({...append(row,'일정 목표일 바꿈',user.id),schedulePlan});return {project:staffView(store.get('clientProjects',id),user)};
    });
  }
  function changes(user,id,input){
    object(input);return tx(()=>{
      user=current(user,true);const row=project(user,id,true);revision(row,input);
      const changeControl=applyClientChangesAction(row,input,{actor:user.id,at:clock()}),events={capture:'바뀐 것 기준 잡음',review:'바뀐 것 다시 봄',reset:'바뀐 것 다시 보기 취소',advance:'바뀐 것 새 기준',set_enabled:'바뀐 것 보기 켜고 끔'};
      storeRow({...append(row,events[input.action],user.id),changeControl});return {project:staffView(store.get('clientProjects',id),user)};
    });
  }
  function kickoff(user,id,input){
    object(input);return tx(()=>{
      user=current(user,true);const row=project(user,id,true);revision(row,input);
      const kickoffPlan=applyClientKickoffAction(row,input,{actor:user.id,at:clock()}),events={configure:'필요한 자료 목록 바꿈',link:'받은 자료 연결',review:'자료 쓸 수 있음 표시',waive:'자료 뺌',reset:'자료 표시 지움'};
      storeRow({...append(row,events[input.action],user.id),kickoffPlan});return {project:staffView(store.get('clientProjects',id),user)};
    });
  }
  function submitKickoffSource(raw,csrf,input){
    object(input);return tx(()=>{
      const {auth,row}=session(raw);if(typeof csrf!=='string'||csrf!==auth.body.csrf)throw fail('고객 화면을 새로 열어 주세요.',403);revision(row,input);
      const kickoffPlan=applyClientKickoffAction(row,input,{actor:'customer',at:clock(),customer:true}),updated={...append(row,'고객이 자료 연결','customer'),kickoffPlan};storeRow(updated);return {project:customerView(updated)};
    });
  }
  function closeout(user,id,input){
    object(input);const fields=input.action==='set_reminder'?['action','revision','deliveryKey','remindAfterDays']:input.action==='close'?['action','revision','deliveryKey','confirmed']:null;
    if(!fields||Object.keys(input).some(key=>!fields.includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
    return tx(()=>{
      user=current(user,true);const row=project(user,id,true);revision(row,input);const report=buildClientCloseout(row,{now:clock()});
      if(input.deliveryKey!==report.deliveryKey)throw fail('납품 파일이 바뀌었어요. 새로 불러와 주세요.',409);
      let updated;
      if(input.action==='set_reminder'){
        if(!Number.isInteger(input.remindAfterDays)||input.remindAfterDays<0||input.remindAfterDays>30)throw fail('기다릴 기간은 0(끄기)이나 1~30일로 적어 주세요.');
        updated={...append(row,'수령 기다릴 기간 바꿈',user.id),deliveryReminderDays:input.remindAfterDays};
      }else{
        if(input.confirmed!==true)throw fail('고객이 받았는지와 남은 일을 본 뒤 마감해 주세요.');
        if(!report.canClose)throw fail('고객 수령 확인과 남은 문의·연락을 먼저 정리해 주세요.',409);
        const history=row.closureHistory||[];if(!Array.isArray(history)||history.length>=300)throw fail('마감 기록이 300개가 됐어요. 새 프로젝트로 이어 주세요.',409);
        const receipt=(row.deliveryReceipts||[]).findLast(entry=>entry.deliveryKey===report.deliveryKey);
        const entry={id:randomUUID(),deliveryKey:report.deliveryKey,approvedPreviewId:report.approvedPreviewId,versionIds:report.files.map(file=>file.id),receiptId:receipt.id,closedAt:clock(),actor:user.id,actorName:user.name||'담당자',summaryText:report.summaryText,workKey:clientCloseoutWorkKey(row)};
        updated={...append(row,'마감',user.id),closureHistory:[...history,entry]};
      }
      storeRow(updated);return {project:staffView(store.get('clientProjects',id),user)};
    });
  }
  // 수령 확인을 마친 고객의 짧은 후기와 공개 동의(12-05). 지금 묶음에 한 건 — 다시 보내면 고친다(처음 남긴 때는 그대로).
  // 후기는 프로젝트 전체 판(revision)이 아니라 묶음 열쇠(deliveryKey)와 후기 수정 시각(expectedReviewUpdatedAt)으로 동시 수정만 막는다(직원 마감 · 답변이 고객 초안을 지우지 않게).
  function submitDeliveryReview(raw,csrf,input){
    object(input);if(Object.keys(input).some(key=>!['action','revision','deliveryKey','expectedReviewUpdatedAt','beforeWorry','helpfulPoint','changeAfter','consent','displayName'].includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
    if(input.expectedReviewUpdatedAt!==undefined&&typeof input.expectedReviewUpdatedAt!=='string')throw fail('입력 내용을 다시 봐 주세요.');
    return tx(()=>{
      const {auth,row}=session(raw);if(typeof csrf!=='string'||csrf!==auth.body.csrf)throw fail('고객 화면을 새로 열어 주세요.',403);
      if(input.expectedReviewUpdatedAt===undefined){if(input.revision===undefined)throw fail('입력 내용을 다시 봐 주세요.');revision(row,input);}
      // 새 후기는 지금 묶음을 수령 확인한 뒤에만 남긴다. 이미 남긴 후기는 묶음이 바뀌어도(최종본 추가 · 후속 시안) 그 묶음 열쇠와 수정 시각으로 고치거나 동의를 거둘 수 있다(v2-r2 GA7).
      const identity=clientDeliveryIdentity(row),view=customerClientCloseout(row);
      const history=Array.isArray(row.deliveryReviews)?row.deliveryReviews:[];
      const requestedKey=typeof input.deliveryKey==='string'?input.deliveryKey:'';
      const isCurrent=!!identity.deliveryKey&&requestedKey===identity.deliveryKey;
      const existing=requestedKey?history.find(entry=>entry?.deliveryKey===requestedKey):null;
      if(!existing&&(!isCurrent||!view.canReview))throw fail('「잘 받았어요」를 누르신 뒤에 후기를 남길 수 있어요.',409);
      const targetKey=existing?existing.deliveryKey:identity.deliveryKey,at=clock();
      // 같은 밀리초 저장 · 철회도 가려내도록 updatedAt에 단조 버전을 붙인 표시로 비교한다(r112 GA1).
      const currentStamp=deliveryReviewStamp(existing);
      if(input.expectedReviewUpdatedAt!==undefined&&input.expectedReviewUpdatedAt!==currentStamp)throw fail('다른 창에서 후기가 바뀌었어요. 다시 열어 확인해 주세요.',409);
      const {action:_action,revision:_revision,deliveryKey:_deliveryKey,expectedReviewUpdatedAt:_stamp,...answers}=input,review=normalizeDeliveryReviewInput(answers);
      if(!existing&&history.length>=DELIVERY_REVIEW_LIMIT)throw fail('후기 기록이 꽉 찼어요. 담당자에게 알려 주세요.',409);
      const nextVersion=(Number.isInteger(existing?.version)&&existing.version>0?existing.version:0)+1;
      const entry={id:existing?.id||randomUUID(),deliveryKey:targetKey,...review,submittedAt:existing?.submittedAt||at,updatedAt:at,version:nextVersion,actor:'customer'};
      const deliveryReviews=existing?history.map(item=>item===existing?entry:item):[...history,entry];
      const updated={...append(row,existing?'고객 후기 수정':'고객 후기 남김','customer'),deliveryReviews};storeRow(updated);return {project:customerView(updated)};
    });
  }
  // 작품 소개(포트폴리오) 공개 동의(12-07 Track 1): 수령 확인과 따로 고르는 칸이다 — 고르지 않아도 수령 확인은 그대로 되고, 고른 값만 그때 시각과 함께 남는다.
  const PORTFOLIO_CONSENT=['allow','decline',''];
  const portfolioValue=value=>{if(value===undefined)return undefined;if(typeof value!=='string'||!PORTFOLIO_CONSENT.includes(value))throw fail('작품 소개 동의를 다시 골라 주세요.');return value;};
  // GA2: 동의는 고른 납품 묶음 열쇠와 함께 남긴다. 같은 묶음의 지금 값과 같으면 아무것도 쓰지 않는다.
  const withPortfolio=(row,value,at,deliveryKey)=>value===undefined||!deliveryKey||value===currentPortfolioConsent(row,deliveryKey)?{}:{portfolioConsent:{value,at,actor:'customer',deliveryKey}};
  // CA1: 기록 사유에 실제로 고른 값을 남긴다(거절이 동의로 읽히지 않게).
  const PORTFOLIO_REASON={allow:'고객이 작품 소개 동의를 허락함',decline:'고객이 작품 소개 동의를 거절함','':'고객이 작품 소개 동의를 미선택으로 되돌림'};
  function confirmDelivery(raw,csrf,input){
    object(input);if(Object.keys(input).some(key=>!['action','revision','deliveryKey','confirmed','portfolioConsent'].includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
    const portfolio=portfolioValue(input.portfolioConsent);
    return tx(()=>{
      const {auth,row}=session(raw);if(csrf!==auth.body.csrf)throw fail('고객 화면을 새로 열어 주세요.',403);
      if(input.confirmed!==true)throw fail('파일과 사용 안내를 보신 뒤에 받았다고 눌러 주세요.');
      const identity=clientDeliveryIdentity(row);
      // GA1: 같은 묶음을 두 번 누른 경우(휴대폰에서 다시 들어와 누름 · 응답을 못 받고 다시 누름)는 판 번호 확인 · 동의 덮어쓰기 전에 지금 상태를 그대로 돌려준다.
      // 옛 요청에 실린 작품 소개 값이 그 뒤에 바꾼 동의(예: 거절)를 되살리지 않는다 — 동의를 바꾸려면 portfolio_consent로 고른다.
      if(identity.deliveryKey&&input.deliveryKey===identity.deliveryKey&&Array.isArray(row.deliveryReceipts)&&row.deliveryReceipts.some(entry=>entry?.deliveryKey===identity.deliveryKey))return {project:customerView(row),duplicate:true};
      revision(row,input);
      const view=customerClientCloseout(row);
      if(!view.canConfirm||input.deliveryKey!==identity.deliveryKey)throw fail('이미 확인했거나 납품 파일이 바뀌었어요. 다시 봐 주세요.',409);
      const history=row.deliveryReceipts||[];if(!Array.isArray(history)||history.length>=100)throw fail('받으신 기록이 꽉 찼어요. 담당자에게 알려 주세요.',409);
      const at=clock(),entry={id:randomUUID(),deliveryKey:identity.deliveryKey,approvedPreviewId:identity.approvedPreviewId,versionIds:identity.finals.map(version=>version.id),confirmedAt:at,actor:'customer'};
      const updated={...append(row,'고객이 최종본 받음','customer'),deliveryReceipts:[...history,entry],...withPortfolio(row,portfolio,at,identity.deliveryKey)};storeRow(updated);return {project:customerView(updated)};
    });
  }
  // 수령 확인 뒤에 작품 소개 동의만 고르거나 바꾼다(같은 값이면 아무것도 쓰지 않는다). value는 'allow' · 'decline' · ''(미선택으로 되돌림)만 받는다 — 빠지거나 null이면 400(GA3).
  function setPortfolioConsent(raw,csrf,input){
    object(input);if(Object.keys(input).some(key=>!['action','value','deliveryKey','revision'].includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
    if(input.value===undefined)throw fail('작품 소개 동의를 다시 골라 주세요.');
    const value=portfolioValue(input.value);
    return tx(()=>{
      const {auth,row}=session(raw);if(csrf!==auth.body.csrf)throw fail('고객 화면을 새로 열어 주세요.',403);
      /* GA1(v4): 화면이 본 판 번호를 꼭 보낸다 — 그 뒤에 저장된 고름(예: 거절)을 오래된 중복 요청이 덮지 못한다. */ if(!Number.isInteger(input.revision))throw fail('화면 정보를 다시 불러온 뒤 골라 주세요.',400);if(input.revision!==row.revision)throw fail('작품 소개 고름이 그 사이 바뀌었어요. 화면을 새로 보고 다시 골라 주세요.',409);
      const deliveryKey=clientDeliveryIdentity(row).deliveryKey;
      if(!deliveryKey)throw fail('납품을 받은 뒤에 고를 수 있어요.',409);
      /* GA1(12-07): 화면이 본 납품 묶음과 지금 묶음이 같고, 그 묶음의 수령 확인이 있어야 한다 — 앞 납품 화면의 동의가 새 묶음에 붙지 않게. */ if(typeof input.deliveryKey!=='string'||input.deliveryKey!==deliveryKey)throw fail('납품 내용이 바뀌었어요. 최신 파일과 안내를 다시 확인해 주세요.',409); if(!(Array.isArray(row.deliveryReceipts)?row.deliveryReceipts:[]).some(entry=>entry?.deliveryKey===deliveryKey))throw fail('파일과 안내를 받았다고 확인한 뒤에 고를 수 있어요.',409); const consent=withPortfolio(row,value,clock(),deliveryKey);if(!consent.portfolioConsent)return {project:customerView(row)};
      const updated={...append(row,PORTFOLIO_REASON[value],'customer'),...consent};storeRow(updated);return {project:customerView(updated)};
    });
  }
  function completeFollowUp(user,id,input){
    object(input);if(Object.keys(input).some(key=>!['revision','note','disposition','nextContactDate'].includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
    const note=clean(input.note,3000,'연락 결과',true),disposition=input.disposition;
    if(!['schedule','done'].includes(disposition))throw fail('다음 연락일을 잡을지, 여기서 끝낼지 골라 주세요.');
    return tx(()=>{
      user=current(user,true);const row=project(user,id,true);revision(row,input);
      if(!row.nextContactDate)throw fail('잡힌 연락이 없어요. 프로젝트 기록에서 다음 연락일을 먼저 정해 주세요.',409);
      const previousContactDate=date(row.nextContactDate),at=clock(),today=clientFollowUpToday(at),history=row.followUpHistory||[];
      if(!Array.isArray(history)||history.length>=FOLLOW_UP_LIMIT)throw fail('연락 기록이 300개가 됐어요. 새 프로젝트로 이어 주세요.',409);
      let nextContactDate='';
      if(disposition==='schedule'){
        if(typeof input.nextContactDate!=='string'||!input.nextContactDate)throw fail('다음 연락일을 적어 주세요.');
        nextContactDate=date(input.nextContactDate);if(nextContactDate<today)throw fail('다음 연락일은 오늘이나 그 뒤로 잡아 주세요.');
      }else if(input.nextContactDate!==undefined&&input.nextContactDate!=='')throw fail('연락을 끝낼 때는 다음 연락일을 비워 주세요.');
      const entry={id:randomUUID(),actor:user.id,actorName:user.name||'담당자',at:new Date(at).toISOString(),note,previousContactDate,nextContactDate,disposition};
      // This internal result never becomes a customer message or replaces the
      // customer-facing nextStep. Keep every detailed follow-up entry intact.
      return storeRow({...append(row,disposition==='schedule'?'연락 결과 · 다음 연락 잡음':'연락 결과 · 끝',user.id),nextContactDate,followUpHistory:[...history,entry]});
    });
  }
  function invite(user,id,input){const row=project(user,id,true);revision(row,input);const raw=randomBytes(32).toString('base64url'),updated=append(row,'초대 링크 새로 만듦',user.id);updated.inviteHash=digest(raw);updated.inviteRevision++;updated.inviteExpiresAt=new Date(Date.parse(clock())+INVITE_DAYS*86400000).toISOString();const code=newInviteCode();updated.inviteCodeHash=codeDigest(code);updated.inviteCodeRevision=updated.inviteRevision;return {...storeRow(updated),invite:raw,code:formatInviteCode(code),expiresAt:updated.inviteExpiresAt};}
  // 짧은 초대코드(12-18): 12자리 크로퍼드 base32(60비트). 이미 쓰이는 코드와 같으면 다시 뽑는다.
  function newInviteCode(){const taken=new Set(store.all('clientProjects').map(p=>p.inviteCodeHash).filter(Boolean));for(let tries=0;tries<8;tries++){let code='';for(let i=0;i<INVITE_CODE_LENGTH;i++)code+=INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];if(!taken.has(codeDigest(code)))return code;}throw fail('초대코드를 만들지 못했어요. 다시 눌러 주세요.',503);}
  function revoke(user,id,input){const row=project(user,id,true);revision(row,input);return storeRow({...append(row,'초대 링크 닫음',user.id),inviteHash:null,inviteRevision:row.inviteRevision+1,inviteExpiresAt:null});}
  // 초대 링크 읽기 확인(2026-11-14 공통 초대 조회): open과 공통 조회가 같은 규칙을 쓴다. 형식이 틀렸거나 · 없거나 · 보관했거나 · 기한이 지난 초대만 null이고, 아무것도 쓰지 않는다.
  // 저장소 · JSON 오류는 그대로 던진다 — 고장을 「고객 초대가 아님」으로 바꾸지 않는다. 기한 · 보관 규칙은 open이 쓰던 그대로다(강화 · 완화 없음).
  // 짧은 초대코드(12-18): 43자 링크가 아니면 코드로 읽는다. 코드는 만든 때의 초대(inviteCodeRevision)가 지금 초대일 때만 열고, 링크와 같은 보관 · 기한 규칙을 따른다 —
  // 링크를 새로 만들거나 · 닫거나 · 보관하면 inviteRevision이 바뀌어 코드도 함께 끝난다.
  // 기한을 읽지 못하는 초대(빈 칸 · 깨진 날짜)는 끝난 것으로 본다 — 세션 확인(sessionOf)과 직원 보기도 그렇게 본다(12-19 검수 GA1).
  function inviteRow(raw){if(typeof raw!=='string')return null;let row;if(/^[A-Za-z0-9_-]{43}$/.test(raw)){const hashed=digest(raw);row=store.all('clientProjects').find(p=>p.inviteHash===hashed);}else{const code=normalizeInviteCode(raw);if(!code)return null;const hashed=codeDigest(code);row=store.all('clientProjects').find(p=>p.inviteCodeHash===hashed);if(row&&(!row.inviteHash||row.inviteCodeRevision!==row.inviteRevision))return null;}if(!row||row.stage==='archived'||!(Date.parse(row.inviteExpiresAt)>Date.parse(clock())))return null;return row;}
  function checkInvite(raw){return inviteRow(raw)!==null;}
  // 다른 브라우저로 이어 열기(12-25): 카카오톡 같은 앱 안 화면에서는 완성본 저장이 막히는데, 그 안의 세션은 밖의 브라우저로 따라가지 않는다.
  // 지금 열려 있는 세션이 30분짜리 열쇠를 만들고, 밖의 브라우저가 초대 링크 자리로 들고 오면 같은 방을 연다. 열쇠는 그때의 초대(inviteRevision)에 묶인다: 링크를 새로 만들거나 방을 닫거나 보관하면 함께 끝난다.
  // 쓰고 버리지 않는다: 브라우저가 늦게 떠서 복사한 링크를 또 붙여 넣으시는 일이 흔한데, 그때 「이 링크로는 열 수 없어요」가 나오면 막다른 길이 된다.
  function pass(raw){const {row}=session(raw);return store.mint('pulse-pass',null,{projectId:row.id,inviteRevision:row.inviteRevision},PASS_MINUTES);}
  function passRow(raw){
    const auth=typeof raw==='string'&&/^[A-Za-z0-9_-]{43}$/.test(raw)&&store.readToken(raw,'pulse-pass'),row=auth&&store.get('clientProjects',auth.body.projectId);
    return row&&row.stage!=='archived'&&row.inviteHash&&row.inviteRevision===auth.body.inviteRevision?row:null;
  }
  // 열쇠로 연 세션은 열쇠를 만든 세션이 이미 확인받은 분이라, 기억한 기기나 메일로 다시 연 분처럼 초대 기한과 상관없이 이어진다(acceptedInvite).
  function open(raw){const invited=inviteRow(raw),row=invited||passRow(raw);if(!row)throw fail('초대 링크가 없거나 끝났어요.',401);const csrf=randomBytes(24).toString('base64url');const session=store.mint('pulse-session',null,{projectId:row.id,inviteRevision:row.inviteRevision,csrf,openedAt:clock(),...(invited?{}:{acceptedInvite:true})},SESSION_MINUTES);return {session,csrf,project:customerView(row)};}
  // 메일 코드로 다시 열기(판 4 · pulse-mail-open.mjs): 메일함을 증명한 손님이라 초대 기한과 상관없이 연다(접수 세션 · 기억한 기기와 같은 acceptedInvite).
  // 보관 · 방 닫힘(inviteHash 없음) · 새 초대(inviteRevision)에는 다른 세션처럼 끝난다.
  function openVerified(id){const row=store.get('clientProjects',id);if(!row||row.stage==='archived'||!row.inviteHash)throw fail('초대 링크가 없거나 끝났어요.',401);const csrf=randomBytes(24).toString('base64url');const session=store.mint('pulse-session',null,{projectId:row.id,inviteRevision:row.inviteRevision,csrf,openedAt:clock(),acceptedInvite:true},SESSION_MINUTES);return {session,csrf,project:customerView(row)};}
  // 새 시안을 올리면 아직 끝나지 않은 고객 의견을 그 시안에 묶는다(판 4 B2 — 의견마다 「고친 시안을 고객에게」를 따로 눌러야 승인이 풀리던 것).
  // 앞 시안에 묶여 고객 차례 · 검토 차례였던 의견도 새 시안으로 옮긴다(셋째 시안에서 다시 잠기지 않게). relink: 없으면 모두, 있으면 묶을 의견 id 목록.
  // 검토자가 있으면 지금처럼 검토 차례(review)로 가서 검토자가 받아들인 뒤 고객이 승인한다.
  function relinkedFeedback(row,version,relink,user){
    if(relink!==undefined&&(!Array.isArray(relink)||relink.length>200||relink.some(id=>typeof id!=='string')))throw fail('이 시안에 묶을 의견을 확인해 주세요.');
    const chosen=relink===undefined?null:new Set(relink),at=clock(),reviewer=store.get('users',row.reviewerId);
    // 검토자가 있는 프로젝트는 묶지 않는다 — 검토자가 본 시안과 손님이 승인할 시안이 갈리지 않게, 지금처럼 담당자가 「고친 시안 검토 요청」을 보낸다(GPT 검수 GA2).
    if(reviewer?.active&&reviewer.role!=='viewer'&&(reviewer.role==='admin'||reviewer.teamId&&reviewer.teamId===row.teamId))return null;
    const next='waiting_customer';
    let changed=false;
    const messages=row.messages.map(message=>{
      if(message.author!=='customer'||message.action!=='feedback'||message.resolved||chosen&&!chosen.has(message.id))return message;
      if(!['open','in_progress','changes_requested','waiting_customer','review'].includes(message.workflow?.status||'open'))return message;
      changed=true;
      return {...message,workflow:{...(message.workflow||{}),status:next,resultVersionId:version.id,updatedAt:at,note:'',history:[...(message.workflow?.history||[]),{action:'relinked',actor:user.id,at,note:''}].slice(-100)}};
    });
    return changed?messages:null;
  }
  function session(raw){return sessionOf(store.readToken(raw,'pulse-session'));}
  // 판 4 증표(설계 5판 D11): 증표를 발급한 초대 세션이 아직 살아 있는지 토큰 해시로 본다 — 아래 세션 검사와 같은 규칙.
  function sessionByHash(hash){
    const stored=typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)?store.db.prepare("SELECT * FROM tokens WHERE hash=? AND purpose='pulse-session' AND expiresAt>?").get(hash,new Date().toISOString()):null;
    let auth=null;if(stored){try{auth={...stored,body:JSON.parse(stored.body)};}catch{auth=null;}}
    return sessionOf(auth);
  }
  function sessionOf(auth){
    const row=auth&&store.get('clientProjects',auth.body?.projectId);
    const device=auth?.body.deviceHash?devices.current(auth.body.deviceHash):null;
    const activeAccess=auth?.body.deviceHash?device&&device.row.id===row?.id:auth?.body.acceptedInvite===true||Date.parse(row?.inviteExpiresAt)>Date.parse(clock());
    // openedAt이 없는 토큰(이 줄 전에 연 세션 · 기억한 기기로 이어 연 세션)은 저장소 기한만 본다.
    const lapsed=Date.parse(auth?.body.openedAt)+SESSION_MINUTES*60000<=Date.parse(clock());
    if(!row||row.stage==='archived'||!row.inviteHash||Date.parse(auth.expiresAt)<=Date.parse(clock())||lapsed||auth.body.inviteRevision!==row.inviteRevision||!activeAccess)throw fail('초대 링크가 없거나 끝났어요.',401);
    return {auth,row};
  }
  function read(raw){const {auth,row}=session(raw);return {project:customerView(row),csrf:auth.body.csrf};}
  // 영어 프로젝트의 판 이름 · 사용 안내 번역(직원이 적음 → reviewed, studio.translations — pulse-translations.mjs). 최종본은 사용 안내의 번역이 있어야 한다.
  function versionTranslations(row,version,translation,user){
    const locale=localeOf(row);if(locale==='ko'||!row.studio)return row.studio;
    const said=translation&&typeof translation==='object'&&!Array.isArray(translation)?translation:{};
    if(Object.keys(said).some(key=>!['label','guide'].includes(key)))throw fail('번역 칸을 확인해 주세요.');
    if(version.kind==='final'&&!(typeof said.guide==='string'&&said.guide.trim()))throw fail('영어 프로젝트예요. 사용 안내의 영어도 함께 적어 주세요.',409);
    let map=row.studio.translations;
    for(const [field,max]of [['label',120],['guide',3000]])if(version[field])map=withTranslation(map,{key:`version:${version.id}:${field}`,source:version[field],max,text:said[field],status:'reviewed',locale,by:user?.id,at:clock()});
    return {...row.studio,translations:map};
  }
  // 새 최종본이 대체할 바로 직전 납품 묶음의 키를 versions에서 직접 계산한다(r112-r2 GA1 · GA5).
  // 중간에 후속 시안(미납품)이 올라왔어도 마지막 최종본과 그 승인 시안의 묶음 키를 정확히 찾는다.
  function previousDeliveryKey(row){
    const versions=Array.isArray(row?.versions)?row.versions:[];
    const lastFinal=versions.findLast(v=>v?.kind==='final');
    if(!lastFinal)return '';
    const preview=versions.find(v=>v?.kind==='preview'&&v.id===lastFinal.approvedPreviewId);
    if(!preview?.approvedAt)return '';
    const finals=versions.filter(v=>v?.kind==='final'&&v.approvedPreviewId===preview.id);
    return clientDeliveryIdentity({...row,versions:[preview,...finals]}).deliveryKey||'';
  }
  // 새 최종본으로 묶음이 바뀌면 바로 직전 납품 묶음(prevKey)의 후기만 비공개로 내린다(r112-r2 GA1 · GA2 · GA5).
  // 그보다 앞선 묶음에 고객이 「이전 납품 후기」에서 다시 준 공개 동의는 건드리지 않는다.
  function supersedeDeliveryReviews(history,prevKey,nextKey){
    if(!prevKey||!nextKey||prevKey===nextKey||!Array.isArray(history))return history;
    const needsRevoke=entry=>entry&&entry.deliveryKey===prevKey&&(entry.consent!=='private'||Boolean(entry.displayName));
    if(!history.some(needsRevoke))return history;
    const revokedAt=clock();
    return history.map(entry=>needsRevoke(entry)?{...entry,consent:'private',displayName:'',updatedAt:revokedAt,version:(Number.isInteger(entry.version)&&entry.version>0?entry.version:0)+1}:entry);
  }
  // 올릴 파일 하나를 확인해 새 버전을 만든다(저장은 부른 쪽이 한 번에). 묶어 올릴 때는 앞 파일을 더한 row를 넘긴다.
  // 결제 문(195 핵심 검수 GA1): 손님이 낸 의뢰는 확정한 뒤만이 아니라 접수하거나 되묻는 중에도 결제를 확인해야 시안과 최종본이 나간다. 결제 확인은 의뢰서 확인 뒤에 적고(크몽 선결제는 그 전에도 적는다), 손님이 아직 쓰는 중인 프로젝트는 그대로 올릴 수 있다.
  function nextVersion(row,user,input,media){const kind=input.kind;if(!['preview','final'].includes(kind))throw fail('시안인지 최종본인지 골라 주세요.');const asked=row.studio?.request;if(['submitted','asking','confirmed'].includes(asked?.status)&&asked.payment?.status!=='confirmed')throw fail(asked.status==='confirmed'?'결제를 확인한 뒤에 시안을 올릴 수 있어요. PULSE의 진행과 소통 탭에서 결제 확인을 먼저 적어 주세요.':'의뢰서와 결제를 확인한 뒤에 시안을 올릴 수 있어요. PULSE의 진행과 소통 탭에서 의뢰서 확인과 결제 확인을 먼저 적어 주세요.',409);if(kind==='final'&&row.messages.some(m=>m.author==='customer'&&m.action==='feedback'&&!m.resolved))throw fail('남은 고객 수정 요청과 검토를 먼저 끝내 주세요.',409);if(kind==='final'&&!latestPreview(row)?.approvedAt)throw fail('최근 시안을 고객이 먼저 승인해야 해요.',409);if(row.versions.length>=VERSION_LIMIT)throw fail('한 프로젝트에 파일은 100개까지예요.',409);const url=link(input.url);if(!media&&!url)throw fail('파일을 올리거나 링크를 적어 주세요.');const version={id:randomUUID(),label:clean(input.label,120,'버전 이름',true),kind,url,...(kind==='final'?{approvedPreviewId:latestPreview(row).id}:{}),guide:clean(input.guide||'',3000,'사용 안내'),createdAt:clock(),approvedAt:null,...(media?{media}:{})};if(kind==='final'&&!version.guide)throw fail('최종본에는 사용 안내를 꼭 적어 주세요.');const studio=versionTranslations(row,version,input.translation,user);const relinked=kind==='preview'&&row.studio?.request?relinkedFeedback(row,version,input.relinkFeedback,user):null;return {version,studio,relinked};}
  // 약속한 파일이 여럿인 상품(195 검수 GA5)은 승인한 시안마다 첫 최종본을 납품 준비(client-delivery publish → addFinals)로만 보낸다. 한 파일만 바로 올라가면 나머지가 빠진 채 손님에게 「완성본이 도착했어요」가 가고 그 시안의 납품 준비도 잠긴다.
  function addVersion(user,id,input,media=null){const row=project(user,id,true);object(input);revision(row,input);const kind=input.kind;const {version,studio,relinked}=nextVersion(row,user,input,media);if(kind==='final'&&promisesBundle(row)&&!clientDeliveryIdentity(row).finals.length)throw fail('이 상품은 약속한 파일이 여러 개예요. 작업실 고객 관리의 「납품」에서 모두 담아 한 번에 보내 주세요.',409);const nextVersions=[...row.versions,version];const nextKey=clientDeliveryIdentity({...row,versions:nextVersions}).deliveryKey;const prevKey=kind==='final'?previousDeliveryKey(row):'';const deliveryReviews=supersedeDeliveryReviews(row.deliveryReviews,prevKey,kind==='final'?nextKey:'');return storeRow({...append(row,kind==='preview'?'새 시안 올림':'최종본 올림',user.id),...(studio!==row.studio?{studio}:{}),...(relinked?{messages:relinked}:{}),...(deliveryReviews!==row.deliveryReviews?{deliveryReviews}:{}),versions:nextVersions,stage:kind==='preview'?'review':'delivered',nextStep:AUTO_STEPS[kind==='final'?'delivered':'preview'][0]});}
  // 납품 공개(client-delivery publish): 담은 최종본 여럿을 한 번에 저장한다 — 손님 앱 알림 「완성본이 도착했어요」도 한 번(client-notifications final_ready).
  // files: [{label,url,guide,translation,media,requirementId}] 순서 그대로(본편 먼저).
  // requirementId(195 검수 GC6): 납품 준비의 어느 파일 종류인지(예: video-clean). 최종본에 남겨 납품 메일과 방 화면이 자막 없는 판을 실제로 줬는지 본다.
  // finish(next): 저장하기 직전의 기록을 받아 같은 저장에 함께 담을 것을 더해 돌려준다(납품과 함께 올리는 선물 — client-delivery.mjs publish withGift). 던지면 저장하지 않는다.
  function addFinals(user,id,{revision:expected,files,finish=next=>next}={}){const row=project(user,id,true);revision(row,{revision:expected});if(!Array.isArray(files)||!files.length)throw fail('올릴 최종본이 없어요.');if(row.versions.length+files.length>VERSION_LIMIT)throw fail('한 프로젝트에 파일은 100개까지예요.',409);let work=row;for(const file of files){object(file);if(file.requirementId!==undefined&&(typeof file.requirementId!=='string'||!/^[a-z][a-z0-9_-]{0,39}$/.test(file.requirementId)))throw fail('파일 종류 정보가 이상해요.');const {version,studio}=nextVersion(work,user,{label:file.label,url:file.url||'',guide:file.guide,kind:'final',...(file.translation!==undefined?{translation:file.translation}:{})},file.media||null);work={...work,...(studio!==work.studio?{studio}:{}),versions:[...work.versions,file.requirementId?{...version,requirementId:file.requirementId}:version]};}const nextKey=clientDeliveryIdentity({...row,versions:work.versions}).deliveryKey;const deliveryReviews=supersedeDeliveryReviews(row.deliveryReviews,previousDeliveryKey(row),nextKey);return storeRow(finish({...append(row,'최종본 올림',user.id),...(work.studio!==row.studio?{studio:work.studio}:{}),...(deliveryReviews!==row.deliveryReviews?{deliveryReviews}:{}),versions:work.versions,stage:'delivered',nextStep:AUTO_STEPS.delivered[0]}));}
  function message(user,id,input){const row=project(user,id,true);object(input);const visibility=input.visibility==='internal'?'internal':'customer',text=clean(input.text,3000,'메모',true),name=current(user).name;if(repeatedMessage(row,entry=>entry.author==='staff'&&!entry.automated&&entry.visibility===visibility&&entry.authorName===name&&entry.text===text))return {project:staffView(row)};messageCapacity(row);return storeRow({...append(row,visibility==='customer'?'고객 답변':'내부 메모',user.id),messages:[...row.messages,{id:randomUUID(),text,visibility,author:'staff',authorName:current(user).name,at:clock(),resolved:false}]});}
  function resolveMessage(user,id,messageId,input){const row=project(user,id,true);revision(row,input);const target=row.messages.find(m=>m.id===messageId);if(!target)throw fail('그 요청을 찾지 못했어요.',404);if(target.author==='customer'&&target.action==='feedback')throw fail('시안 수정 요청은 고친 시안 검토와 고객 확인이 끝나야 처리돼요.',409);return storeRow({...append(row,'요청 처리',user.id),messages:row.messages.map(m=>m.id===messageId?{...m,resolved:true,resolvedAt:clock()}:m)});}
  function customerAction(raw,csrf,input){if(input?.action==='portfolio_consent')return setPortfolioConsent(raw,csrf,input);if(input?.action==='submit_delivery_review')return submitDeliveryReview(raw,csrf,input);if(input?.action==='submit_kickoff_source')return submitKickoffSource(raw,csrf,input);if(input?.action==='confirm_delivery')return confirmDelivery(raw,csrf,input);const {auth,row}=session(raw);if(csrf!==auth.body.csrf)throw fail('고객 화면을 새로 열어 주세요.',403);object(input);const action=input.action;if(!['feedback','approve','support'].includes(action))throw fail('요청 종류가 이상해요.');if(action!=='support'&&input.photos!==undefined)throw fail('요청 종류가 이상해요.');if(action==='support'){const asked=typeof input.text==='string'?input.text.trim():'',pictures=photoList(input.photos);if((asked||pictures.length)&&repeatedMessage(row,entry=>entry.author==='customer'&&entry.action==='support'&&entry.text===asked&&JSON.stringify(entry.photos||[])===JSON.stringify(pictures)))return {project:customerView(row)};}else revision(row,input);const photos=action==='support'?supportPhotos(row,input.photos):[];messageCapacity(row,action==='approve');const selected=row.versions.find(v=>v.id===input.versionId);if(action!=='support'&&(!selected||selected.id!==latestPreview(row)?.id))throw fail('가장 최근 시안이 아니에요.',409);if(action==='approve'&&selected.approvedAt)throw fail('이미 확정한 시안이에요.',409);if(action==='feedback'&&selected.approvedAt)throw fail('확정한 뒤에 바꿀 게 있으면 대화에 남겨 주세요.',409);const seconds=input.seconds===null||input.seconds===undefined||input.seconds===''?null:Number(input.seconds);if(seconds!==null&&(!Number.isFinite(seconds)||seconds<0||seconds>86400))throw fail('장면 시간이 이상해요.');const text=action==='approve'?'이 시안을 승인했어요.':clean(input.text??'',3000,'고객이 부탁한 일',!photos.length,{invalid:'SYNK_PULSE_INVALID_MESSAGE',required:'SYNK_PULSE_REQUIRED_MESSAGE'});const appended=append(row,action==='approve'?'고객이 시안 승인':'고객 요청','customer'),updated={...appended,...(photos.length?{studio:attachUploads(appended.studio,photos)}:{}),nextStep:action==='approve'?AUTO_STEPS.approved[0]:row.nextStep,versions:row.versions.map(v=>action==='approve'&&v.id===selected?.id?{...v,approvedAt:clock()}:v),messages:[...row.messages.map(m=>action==='approve'&&m.workflow?.status==='waiting_customer'&&m.workflow.resultVersionId===selected?.id?{...m,resolved:true,resolvedAt:clock(),workflow:{...m.workflow,status:'done',updatedAt:clock()}}:m),{id:randomUUID(),text,visibility:'customer',author:'customer',authorName:row.customerName,at:clock(),versionId:selected?.id||null,seconds,resolved:action==='approve',action,...(photos.length?{photos}:{})}]};storeRow(updated);return {project:customerView(updated)};}
  function mediaFor(user,mediaId){user=current(user);const row=store.all('clientProjects').find(p=>p.versions.some(v=>v.media?.id===mediaId));if(!row||!allowed(user,row))throw fail('파일을 찾지 못했어요.',404);return row.versions.find(v=>v.media?.id===mediaId).media;}
  // 승인한 시안을 최종본으로 담으면 두 판이 같은 파일을 쓴다: 받는 이름은 최종본의 이름이다(195 핵심 검수 GA2).
  function customerMedia(raw,mediaId){const {row}=session(raw),hits=row.versions.filter(v=>v.media?.id===mediaId),version=hits.findLast(v=>v.kind==='final')||hits[0];if(!version)throw fail('파일을 찾지 못했어요.',404);return {...version.media,fileName:customerFileName(row,version,localeOf(row))};}
  function findImportedReceipt(user,receiptId){user=current(user,true);if(user.role!=='admin')throw fail('접수 가져오기는 관리자만 할 수 있어요.',403);const existing=store.all('clientProjects').find(p=>p.receiptId===receiptId);return existing?{project:staffView(existing),existing:true}:null;}
  function importReceipt(user,receipt){user=current(user,true);if(user.role!=='admin')throw fail('접수 가져오기는 관리자만 할 수 있어요.',403);return tx(()=>{const existing=findImportedReceipt(user,receipt.id);if(existing)return existing;const result=saveWithin(user,{title:(receipt.subject||'PULSE 접수').slice(0,160),customerName:(receipt.contact||'고객 확인 필요').slice(0,100),contact:(receipt.responseContact||'').slice(0,300),summary:receipt.message||'',terms:'',nextStep:'접수 내용을 보고 일정과 범위를 고객과 정해요.',internalNotes:'고객이 쓴 접수 내용이에요. 일정과 요청은 아직 합의 전이에요.',dueDate:'',nextContactDate:'',stage:'received'});const row=store.get('clientProjects',result.project.id);row.receiptId=receipt.id;row.intake={receivedAt:receipt.receivedAt,requestedDeadline:receipt.deadline||'',notes:receipt.notes||'',reportText:receipt.reportText||'',files:receipt.files||[],source:'verified-local-intake'};return storeRow(row);});}
  // 서버 안에서만 부른다(HTTP 경로 없음): 자동 안내가 고객 화면과 같은 사실만 읽게 고객용 보기를 그대로 준다.
  // 고객 후기(비공개 포함)는 자동 문의 답변 사실에 싣지 않는다(12-05 검수 GA1 이중 방어).
  function customerSnapshot(id){const row=store.get('clientProjects',id);if(!row)throw fail('그 프로젝트를 찾지 못했어요.',404);const view=customerView(row);if(view.closeout&&typeof view.closeout==='object'){const {review:_review,earlierReviews:_earlier,...closeout}=view.closeout;view.closeout=closeout;}return view;}
  // 고객 문의(support) 하나에 자동 안내 한 개를 붙인다. 문의는 미해결로 두고(담당자 할 일에 그대로 남음), 담당자가 그사이 답했거나
  // 같은 문의에 자동 안내가 이미 있거나 보관·처리된 문의면 쓰지 않는다.
  function postAutoReply(id,input={}){return tx(()=>{
    const row=store.get('clientProjects',id);if(!row||row.stage==='archived')return {posted:false,reason:'project'};
    const index=row.messages.findIndex(m=>m.id===input.messageId),target=row.messages[index];
    if(!target||target.author!=='customer'||target.action!=='support'||target.resolved)return {posted:false,reason:'target'};
    if(row.messages.slice(index+1).some(m=>m.author==='staff'&&m.visibility==='customer'&&(!m.automated||m.replyTo===target.id)))return {posted:false,reason:'answered'};
    try{messageCapacity(row);}catch{return {posted:false,reason:'capacity'};}
    const text=clean(input.text,3000,'자동 안내',true),message={id:randomUUID(),text,visibility:'customer',author:'staff',authorName:'자동 안내',automated:true,automatedKind:input.kind==='ai'?'ai':'fallback',replyTo:target.id,at:clock(),resolved:false};
    const next=append(row,'자동 안내','pulse-auto-reply');next.history=[...next.history.slice(0,-1),{...next.history.at(-1),actorName:'자동 안내'}];
    storeRow({...next,messages:[...row.messages,message]});return {posted:true,messageId:message.id};
  });}
  return {workspace,readableSources,readableRevisions,searchSources,save,createFromRequest,reissueRequestInvite,retireRequest,retireRequestWithin,settleRetire,noticeRequestRetention,project,subscribeChanges,commitWorkflow:storeRow,closeout,kickoff,changes,sceneRequests,sceneRequestContext,schedule,completeFollowUp,invite,revoke,pass,open,openVerified,checkInvite,read,session,sessionByHash,devices,addVersion,addFinals,message,resolveMessage,customerAction,mediaFor,customerMedia,findImportedReceipt,importReceipt,customerSnapshot,postAutoReply};
}
