import { hash, publicUser, passwordMatches, passwordHashAsync } from './store.mjs';
import { reserveAttempts } from './request-security.mjs';
import { canWriteChannel } from './organization.mjs';
import { receiveDeliveryMedia, commitDeliveryMedia, discardDeliveryMedia } from './client-delivery-media.mjs';
import { discardIntakeFiles } from './client-intake.mjs';
import { directoryQuery } from './member-directory.mjs';
import { recordWorkspaceOwner } from './workspace-owner.mjs';
import {
  parseGrantRequest, grantsError, GRANT_DAILY_LIMITS, ENTITLEMENT_CHOICES, ENTITLEMENT_VIEW_ONLY,
  ENTITLEMENT_REVOKE_ONLY,
} from './admin-grants.mjs';
import {
  ACCESS_CODE_DAILY_LIMIT, hubError, parseMemberSearchRequest, parseMemberDetailRequest,
  parseAccessCodeRequest, enrichDirectoryRows, readLocalMemberContext,
} from './admin-hub.mjs';
import { parseCommunityAdminRequest, communityError, buildCommunityOverdueNotice } from './community-moderation.mjs';
import { requireWorkspaceFeature } from './workspace-access.mjs';
import { receiveStudioMedia, commitStudioMedia, discardStudioMedia } from './studio-media.mjs';
import { MAKE_CUT_LIMITS } from './pulse-make-cuts.mjs';
import { PAY_ID } from './solio-billing.mjs';
import { httpError, safeError, text, isLocalHost } from './server-runtime.mjs';

export function createAccountWrites(runtime, channels, services, workspaceWrites) {
  const {
    lifecycle, clientAddress, host, origin, store, messenger, synkIdentity, loginWork, loginPair,
    loginIp, loginAccount, loginGlobal, resetIp, RESET_LINK_EXPIRED, clock, admin, acquireCodeIssueSlot,
    pendingCodeIssuesToday, audit, grantWritesToday, recordGrantWrite, recordCommunityWrite,
    noteCommunityOverdue, teamFor, rawSession, session, setSession, send, body,
  } = runtime;
  const { dailyTrends } = channels;
  const {
    clientProjects, pulsePersonas, pulseWorkspaces, clientDelivery, pulseStudio, pulseRequests,
    clientStartup, clientWorkflow, deviceNotifications, clientIntake, brandQuality, studio,
    publicationPackages, publicationInboxLocal, publicationInbox, postPerformance, publicationLinks,
    publicationLinkSchedule, publicationReview, publicationLearning, publicationAbort,
    scanPublicationLinks, workspaceProfiles, readWorkspaceDirectory, crewProfiles, practiceSync,
    computerInterpretation, credits, bookStore, solioBilling, solioOrders, assistant,
  } = services;

  return async function accountWrites(req, res, { url, path, workspaceFeature, demoRequest, identityControl, auth, user, companyWorkRoute }) {
    if(req.headers.origin!==origin)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
    const unauth=['/api/setup','/api/login','/api/join','/api/launch','/api/password-reset/inspect','/api/password-reset','/api/workspace-invite/inspect'];
    if(!unauth.includes(path)&&(!auth||req.headers['x-csrf-token']!==auth.body.csrfToken))throw httpError('로그인 상태를 다시 확인해 주세요.',403);
    const studioUpload=path.match(/^\/api\/studio-productions\/([^/]+)\/media$/);
    const clientUpload=path.match(/^\/api\/client-projects\/([^/]+)\/media$/);
    const pulseStudioUpload=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/studio\/media$/);
    if(pulseStudioUpload){
      const projectId=pulseStudioUpload[1],revision=Number(req.headers['x-project-revision']),originalHash=auth.hash;let upload;
      // 작업 소식 그림(운영 조각 4): x-studio-purpose: progress로 올리면 소식 전용 그림으로 표시한다(PNG · JPG만, 프로젝트당 40장 — pulse-progress.mjs).
      // 클립(12-18 제작 과정 공유): MP4 · WebM도 받는다 — 하나 20MB, 프로젝트 12개까지. 소리 파일은 받지 않는다.
      // 보너스 꾸러미(12-18): x-studio-purpose: bonus는 꾸러미 전용 파일(MP4 · PNG · JPG, 프로젝트당 12개 — pulse-bonus.mjs). 클립 상한은 작업 소식에만 건다. 다른 값은 거절한다.
      // 컷 클립(12-24): x-studio-purpose: cut은 컷 진행 전용 MP4(하나 8MB, 개수는 MAKE_CUT_LIMITS.files — pulse-make-cuts.mjs).
      // 선물(12-24): x-studio-purpose: gift는 선물 전용 파일(MP4 · PNG · JPG, 하나 100MB, 프로젝트에 14개 — pulse-gifts.mjs).
      const purposeHeader=req.headers['x-studio-purpose'],purpose=purposeHeader===undefined?'':['progress','bonus','cut','gift'].includes(purposeHeader)?purposeHeader:null;
      if(purpose===null)throw httpError('올리는 자리를 확인해 주세요.',400);
      const sentType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase(),clip=purpose==='progress'&&['video/mp4','video/webm'].includes(sentType);
      if(purpose==='progress'&&!clip&&!['image/png','image/jpeg'].includes(sentType))throw httpError('작업 소식에는 PNG · JPG 그림과 MP4 · WebM 클립만 올릴 수 있어요.',415);
      if(purpose==='bonus'&&!['video/mp4','image/png','image/jpeg'].includes(sentType))throw httpError('보너스 꾸러미에는 MP4 영상과 PNG · JPG 그림만 올릴 수 있어요.',415);
      if(purpose==='gift'&&!['video/mp4','image/png','image/jpeg'].includes(sentType))throw httpError('선물은 MP4 영상과 PNG, JPG 그림만 올릴 수 있어요.',415);
      if(purpose==='cut'&&sentType!=='video/mp4')throw httpError('컷 클립은 MP4 영상만 올릴 수 있어요.',415);
      const recheck=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);pulseStudio.assertStaffUpload(latest.user,projectId,revision,{purpose,mimeType:purpose?sentType:''});return latest.user;};
      try{recheck();upload=await receiveStudioMedia(req,store.directory,{allowAudio:!purpose,hash:true,...(clip?{maxBytes:20*1024*1024,tooLarge:'작업 소식 클립은 20MB 이하만 올릴 수 있어요.'}:purpose==='cut'?{maxBytes:MAKE_CUT_LIMITS.clipBytes,tooLarge:'컷 클립은 8MB 이하만 올릴 수 있어요.'}:{})});recheck();await commitStudioMedia(upload,store.directory);const result=pulseStudio.staffUpload(recheck(),projectId,revision,{...upload.metadata,...(purpose?{purpose}:{})});upload=null;return send(res,201,result);}catch(error){await discardStudioMedia(upload,store.directory);throw error;}
    }
    const personaUpload=path.match(/^\/api\/personas\/([a-f0-9-]{36})\/revisions\/([a-f0-9-]{36})\/media$/);
    if(personaUpload){
      const [,personaId,revisionId]=personaUpload,docRevision=Number(req.headers['x-persona-revision']),role=String(req.headers['x-persona-role']||''),originalHash=auth.hash;let upload;
      const recheck=mime=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);pulsePersonas.assertAssetUpload(latest.user,personaId,revisionId,docRevision,role,mime);return latest.user;};
      try{recheck(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase());upload=await receiveStudioMedia(req,store.directory);recheck(upload.metadata.mimeType);await commitStudioMedia(upload,store.directory);const result=pulsePersonas.addAsset(recheck(upload.metadata.mimeType),personaId,revisionId,docRevision,role,upload.metadata);upload=null;return send(res,201,result);}catch(error){await discardStudioMedia(upload,store.directory);throw error;}
    }
    const deliveryUpload=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery\/media$/);
    if(deliveryUpload){
      let label;try{label=decodeURIComponent(req.headers['x-version-label']||'');}catch{throw httpError('파일 이름을 확인해 주세요.');}
      const originalHash=auth.hash,id=deliveryUpload[1],input={projectRevision:Number(req.headers['x-project-revision']),draftRevision:Number(req.headers['x-delivery-revision']),approvedPreviewId:req.headers['x-approved-preview-id'],requirementId:req.headers['x-requirement-id'],label,...(req.headers['x-deliverable-item-id']!==undefined?{deliverableItemId:req.headers['x-deliverable-item-id']}: {})};let upload;
      const recheck=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientDelivery.assertUpload(latest.user,id,input);return latest.user;};
      try{recheck();upload=await receiveDeliveryMedia(req,store.directory);recheck();await commitDeliveryMedia(upload,store.directory);const actor=recheck();clientDelivery.addUpload(actor,id,{...input,label:upload.label},upload.metadata);upload=null;const authorize=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,id);};return send(res,201,await clientDelivery.refreshChecks(actor,id,{authorize}));}catch(error){await discardDeliveryMedia(upload,store.directory);throw error;}
    }
    if(clientUpload){
      const originalHash=auth.hash;let upload;
      try{clientProjects.project(user,clientUpload[1],true);upload=await receiveStudioMedia(req,store.directory,{maxLabelLength:120});let latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,clientUpload[1],true);await commitStudioMedia(upload,store.directory);latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);let guide,translation;try{guide=decodeURIComponent(req.headers['x-version-guide']||'');}catch{throw httpError('사용 안내를 확인해 주세요.');}if(req.headers['x-version-translation']!==undefined){try{translation=JSON.parse(decodeURIComponent(req.headers['x-version-translation']));}catch{throw httpError('번역 칸을 확인해 주세요.');}}let relinkFeedback;if(req.headers['x-version-relink']!==undefined){try{relinkFeedback=JSON.parse(decodeURIComponent(req.headers['x-version-relink']));}catch{throw httpError('이 시안에 묶을 의견을 확인해 주세요.');}}const result=clientProjects.addVersion(latest.user,clientUpload[1],{revision:Number(req.headers['x-project-revision']),label:upload.label,kind:req.headers['x-version-kind'],guide,...(translation!==undefined?{translation}:{}),...(relinkFeedback!==undefined?{relinkFeedback}:{})},upload.metadata);upload=null;return send(res,201,result);}catch(error){await discardStudioMedia(upload,store.directory);throw error;}
    }
    if(studioUpload){
      const originalHash=auth.hash;let upload;
      try{
        studio.assertEditable(user,studioUpload[1]);
        upload=await receiveStudioMedia(req,store.directory);
        let latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        studio.assertEditable(latest.user,studioUpload[1]);
        await commitStudioMedia(upload,store.directory);
        latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        const result=studio.addMedia(latest.user,studioUpload[1],upload.metadata,upload.label);
        upload=null;audit(latest.user,'studio-media-uploaded',studioUpload[1]);return send(res,201,result);
      }catch(error){await discardStudioMedia(upload,store.directory);throw error;}
    }
    const input=await body(req,path==='/api/workroom-practice/state'?{maxBytes:3001000,maxChars:1001000}:['/api/creative-research/import-report','/api/publication-packages'].includes(path)?{maxBytes:1048576,maxChars:1048576}:undefined);
    // Receiving a request body yields control. Revalidate revoked sessions and current roles afterward.
    if(!unauth.includes(path)){auth=identityControl?rawSession(req):session(req);user=auth?.user;if(!user||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(workspaceFeature)requireWorkspaceFeature(user,workspaceFeature);}
    if(path==='/api/publication-inbox/settings'||path==='/api/publication-inbox/scan'){
      if(demoRequest||!publicationInboxLocal)throw httpError('완성본 자동 가져오기는 로컬 작업실에서 사용할 수 있습니다.',403);
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
      if(path.endsWith('/settings'))await publicationInbox.configure(user,input,{authorize});
      else await publicationInbox.scan({user,authorize});
      return send(res,200,publicationInbox.state(authorize()));
    }
    if(path==='/api/publication-packages'){
      if(demoRequest)throw httpError('게시 묶음은 실제 작업실에서 만들어 주세요.');
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
      const result=await publicationPackages.create(user,input,{authorize});authorize();if(!result.reused)audit(user,'publication-package-created',result.package.id);if(publicationLinkSchedule)void scanPublicationLinks();return send(res,result.reused?200:201,result);
    }
    const publicationLinkCheck=path.match(/^\/api\/publication-links\/(package|post)\/([^/]+)$/);
    if(publicationLinkCheck){
      if(demoRequest)throw httpError('링크 확인은 실제 작업실에서 이용해 주세요.');
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw httpError('저장된 게시·자료 링크만 확인할 수 있습니다.');
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
      const result=await publicationLinks.check(user,{kind:publicationLinkCheck[1],id:publicationLinkCheck[2]},{authorize,signal:publicationAbort.signal});authorize();return send(res,200,result);
    }
    const publicationReviewUpdate=path.match(/^\/api\/publication-packages\/([^/]+)\/review$/);
    if(publicationReviewUpdate){
      if(demoRequest)throw httpError('게시 전 점검은 실제 작업실에서 이용해 주세요.');
      const result=publicationReview.update(user,publicationReviewUpdate[1],input);audit(user,'publication-review-updated',publicationReviewUpdate[1]);return send(res,200,result);
    }
    const publicationLearningPlan=path.match(/^\/api\/publication-learning\/([a-f0-9]{64})\/plan$/i);
    if(publicationLearningPlan){
      if(demoRequest)throw httpError('성과에서 기획하기는 실제 작업실에서 이용해 주세요.');
      return send(res,200,publicationLearning.plan(user,publicationLearningPlan[1],input));
    }
    if(path==='/api/post-performance'){
      if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 등록해 주세요.');
      const originalHash=auth.hash,authorize=()=>{
        const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        return latest.user;
      };
      const channel=store.get('channels',input.channelId);
      if(!channel||channel.active===false||!canWriteChannel(authorize(),channel))throw httpError('이 채널에 게시 성과를 등록할 권한이 없어요.',403);
      if(input.publicationPackageId){
        const pack=publicationPackages.get(user,input.publicationPackageId).package;
        const formats=(pack.channels||[]).filter(format=>format.startsWith(channel.platform==='youtube'?'youtube-':channel.platform==='instagram'?'instagram-':'unsupported-'));
        if(!formats.length)throw httpError('선택한 게시 묶음에는 이 계정의 플랫폼용 영상이 없습니다.');
        if(input.publicationFormat&&!formats.includes(input.publicationFormat))throw httpError('게시 묶음과 계정에 맞는 영상 형식을 선택해 주세요.');
        if(!input.publicationFormat&&formats.length>1)throw httpError('같은 플랫폼의 영상 형식이 여러 개입니다. 실제 게시한 영상 형식을 선택해 주세요.');
        input.publicationFormat=input.publicationFormat||formats[0];
      }
      const authorizeRegistration=()=>{const actor=authorize();if(input.publicationPackageId){const pack=publicationPackages.get(actor,input.publicationPackageId).package;if(!(pack.channels||[]).includes(input.publicationFormat))throw httpError('게시 묶음의 영상 형식이 바뀌었어요. 다시 선택해 주세요.',409);}return actor;};
      const result=await postPerformance.registerVerified(user,input,{authorize:authorizeRegistration,signal:publicationAbort.signal});authorize();audit(user,'post-performance-registered',result.entry.id);if(publicationLinkSchedule)void scanPublicationLinks();return send(res,result.existing?200:201,result);
    }
    const publicationCheckpoint=path.match(/^\/api\/post-performance\/([^/]+)\/checkpoints\/(24|72)$/);
    if(publicationCheckpoint){if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 기록해 주세요.');return send(res,200,postPerformance.manualCheckpoint(user,publicationCheckpoint[1],Number(publicationCheckpoint[2]),input));}
    const publicationCollect=path.match(/^\/api\/post-performance\/([^/]+)\/collect$/);
    if(publicationCollect){
      if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 확인해 주세요.');
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};await postPerformance.collectDue({user,entryId:publicationCollect[1],signal:publicationAbort.signal,authorize});return send(res,200,postPerformance.list(authorize()));
    }
    const publicationActive=path.match(/^\/api\/post-performance\/([^/]+)\/active$/);
    if(publicationActive){if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 변경해 주세요.');return send(res,200,postPerformance.setActive(user,publicationActive[1],input.active));}
    const deliveryRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery$/);
    if(deliveryRoute){const id=deliveryRoute[1],originalHash=auth.hash,authorize=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,id);};await clientDelivery.refreshChecks(user,id,{authorize});/* 선물을 함께 올렸으면 무엇이 올라가고 무엇이 남았는지(gift)를 싣고, 떨어진 파일(removed)은 커밋 뒤 여기서 지운다. */const {gift,removed}=clientDelivery.mutate(user,id,input);for(const file of removed||[])await pulseRequests.discardProjectFile(file).catch(()=>{});return send(res,200,{...await clientDelivery.refreshChecks(user,id,{authorize}),...(gift?{gift}:{})});}
    const deliveryCheckRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery\/check$/);
    if(deliveryCheckRoute){const id=deliveryCheckRoute[1],originalHash=auth.hash,authorize=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,id,true);};return send(res,200,await clientDelivery.check(user,id,input,{authorize}));}
    const closeoutRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/closeout$/);
    if(closeoutRoute)return send(res,200,clientProjects.closeout(user,closeoutRoute[1],input));
    const kickoffRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/kickoff$/);
    if(kickoffRoute)return send(res,200,clientProjects.kickoff(user,kickoffRoute[1],input));
    const startupRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/startup$/);
    if(startupRoute)return send(res,200,clientStartup.mutate(user,startupRoute[1],input));
    const changesRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/changes$/);
    if(changesRoute)return send(res,200,clientProjects.changes(user,changesRoute[1],input));
    const sceneRequestsRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/scene-requests$/);
    if(sceneRequestsRoute)return send(res,200,clientProjects.sceneRequests(user,sceneRequestsRoute[1],input));
    const scheduleRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/schedule$/);
    if(scheduleRoute)return send(res,200,clientProjects.schedule(user,scheduleRoute[1],input));
    /* 크몽 주문으로 방 열기(12-18): kmong 칸이 있으면 프로젝트와 크몽 선결제를 한 트랜잭션에 적는다(pulse-studio.mjs createKmongProject). */ if(path==='/api/client-projects')return send(res,201,input&&typeof input==='object'&&!Array.isArray(input)&&Object.hasOwn(input,'kmong')?pulseStudio.createKmongProject(user,input):clientProjects.save(user,input));
    const pulseStudioRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/studio$/);
    // 작업 소식을 거두면 기록은 트랜잭션 안에서 빠지고, 지울 그림 파일(removed)은 커밋 뒤 여기서 지운다(운영 조각 4 — 기록 먼저 · 파일 나중). 응답에는 싣지 않는다.
    if(pulseStudioRoute){const {removed,...result}=pulseStudio.staffMutate(user,pulseStudioRoute[1],input);for(const file of removed||[])await pulseRequests.discardProjectFile(file).catch(()=>{});return send(res,200,result);}
    // 고객 전용 인물(판 3): 직원 전이 · 판 · 견적 · 사용 범위. 지운 판 파일은 기록이 바뀐 뒤 지운다.
    // 고객 브랜드(판 4, 설계 4-4 · 5판 D15): 연결 요청 결정 · 브랜드 · 프로젝트 · 인물 일. 결정마다 감사 기록을 남기고, 삭제는 기록을 바꾼 뒤 파일을 지운다(서비스 안 — 문서 먼저 · 파일 나중).
    const workspaceClaimRoute=path.match(/^\/api\/customer-workspaces\/claims\/([a-f0-9-]{36})$/);
    if(workspaceClaimRoute){const result=pulseWorkspaces.decideClaim(user,workspaceClaimRoute[1],input);audit(user,'pulse-workspace-claim',workspaceClaimRoute[1],{decision:input.action,workspaceId:result.workspace?.id||null});return send(res,200,result);}
    const workspaceProjectRoute=path.match(/^\/api\/customer-workspaces\/projects\/([a-f0-9-]{36})$/);
    if(workspaceProjectRoute){const result=pulseWorkspaces.projectAction(user,workspaceProjectRoute[1],input);audit(user,'pulse-workspace-project',workspaceProjectRoute[1],{step:input.action});return send(res,200,result);}
    const workspacePersonaRoute=path.match(/^\/api\/customer-workspaces\/personas\/([a-f0-9-]{36})$/);
    if(workspacePersonaRoute){let result;try{result=await pulseWorkspaces.personaAction(user,workspacePersonaRoute[1],input);}catch(error){if(error.references)return send(res,error.status,{error:error.message,code:error.code,references:error.references});throw error;}audit(user,'pulse-workspace-persona',workspacePersonaRoute[1],{step:input.action});return send(res,200,result);}
    const workspaceRoute=path.match(/^\/api\/customer-workspaces\/([a-f0-9-]{36})$/);
    if(workspaceRoute){const result=pulseWorkspaces.workspaceAction(user,workspaceRoute[1],input);audit(user,'pulse-workspace',workspaceRoute[1],{step:input.action});return send(res,200,result);}
    const personaAction=path.match(/^\/api\/personas\/([a-f0-9-]{36})$/);
    if(personaAction){const target=pulsePersonas.removalTarget(user,personaAction[1],input),prepared=target?{...target,sha256:await pulseWorkspaces.mediaSha(target.diskName)}:null;const {persona,discard}=pulsePersonas.staffAction(user,personaAction[1],input,prepared);for(const diskName of discard)await discardStudioMedia({committed:true,metadata:{diskName}},store.directory).catch(()=>{});return send(res,200,{persona});}
    const personaConsentWrite=path.match(/^\/api\/personas\/([a-f0-9-]{36})\/consent$/);
    if(personaConsentWrite){const result=pulsePersonas.consentRecord(user,personaConsentWrite[1],input);audit(user,'pulse-persona-consent',personaConsentWrite[1],{revision:result.revision});return send(res,200,result);}
    if(path==='/api/client-workflow')return send(res,200,clientWorkflow.update(user,input));
    if(path==='/api/client-workflow/recheck')return send(res,200,clientWorkflow.recheck(user,input));
    const clientFollowUp=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/follow-up$/);
    if(clientFollowUp)return send(res,200,clientProjects.completeFollowUp(user,clientFollowUp[1],input));
    const clientRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})(?:\/(invite|revoke|versions|messages|resolve))?$/);
    if(clientRoute){const [,id,action]=clientRoute;return send(res,200,action==='invite'?clientProjects.invite(user,id,input):action==='revoke'?clientProjects.revoke(user,id,input):action==='versions'?clientProjects.addVersion(user,id,input):action==='messages'?clientProjects.message(user,id,input):action==='resolve'?clientProjects.resolveMessage(user,id,input.messageId,input):clientProjects.save(user,input,id));}
    if(path==='/api/client-intake/import'){
      admin(user);let prepared;
      try{
        const receipt=await clientIntake.read(input.receiptId);
        let latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);admin(latest.user);
        const existing=clientProjects.findImportedReceipt(latest.user,receipt.id);
        if(existing)return send(res,201,existing);
        prepared=await clientIntake.prepareFiles(receipt,store.directory);
        latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);admin(latest.user);
        const result=clientProjects.importReceipt(latest.user,prepared);
        if(result.existing){await discardIntakeFiles(prepared,store.directory);prepared=null;}else prepared=null;
        return send(res,201,result);
      }finally{await discardIntakeFiles(prepared,store.directory);}
    }
    const brandRoute=path.match(/^\/api\/brand-quality\/(recipes|operations)(?:\/([a-f0-9-]{36}))?$/);
    if(brandRoute)return send(res,brandRoute[2]?200:201,brandRoute[1]==='recipes'?brandQuality.saveRecipe(user,input,brandRoute[2]||null):brandQuality.saveOperation(user,input,brandRoute[2]||null));
    if(path==='/api/workroom-practice/state'){
      if(url.search)throw httpError('본인의 실습 계정 저장 주소만 사용할 수 있어요.');
      try{return send(res,200,practiceSync.mutate(user,input));}
      catch(error){if(error.status===409&&error.code?.startsWith('PRACTICE_'))return send(res,409,{error:safeError(error.message),code:error.code,current:error.current});throw error;}
    }
    if(path==='/api/daily-trends/settings'){admin(user);const result=dailyTrends.configure(input);audit(user,'daily-trends-settings','daily-trends',{settings:result.settings});return send(res,200,result);}
    if(path==='/api/daily-trends/collect'){
      admin(user);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='force')||input.force!==undefined&&typeof input.force!=='boolean')throw httpError('다시 수집 여부를 확인해 주세요.');
      if(lifecycle.stopRequested)throw httpError('서버가 종료 중입니다.',503);
      const alreadyRunning=dailyTrends.state().running;
      const result=await dailyTrends.collect({force:input.force??false,requestedBy:user.id});
      audit(user,'daily-trends-collect','daily-trends',{force:input.force??false,alreadyRunning});return send(res,200,result);
    }
    if(path==='/api/setup'){
      if(store.all('users').length)throw httpError('이미 회사가 설정되어 있습니다.',409);
      if(!store.readToken(input.setupToken,'setup'))throw httpError('관리자 시작 링크를 다시 열어 주세요.',403);
      const checkedHash=await passwordHashAsync(input.password);
      const u=store.transaction(()=>{if(store.all('users').length)throw httpError('이미 회사가 설정되어 있습니다.',409);if(!store.readToken(input.setupToken,'setup'))throw httpError('관리자 시작 링크를 다시 열어 주세요.',403);const created=store.createUser({...input,password:undefined,role:'admin'});const user=store.put('users',created.id,{...created,passwordHash:checkedHash});recordWorkspaceOwner(store,user,{at:clock(),setBy:'setup'});audit(user,'workspace-owner-set',user.id,{via:'setup'});store.db.prepare('DELETE FROM tokens WHERE hash=?').run(hash(input.setupToken));store.put('settings','company',{...store.get('settings','company'),companyName:text(input.companyName,80)||'SYNK'});return user;});
      return send(res,201,setSession(res,u));
    }
    if(path==='/api/launch'){const t=store.consume(input.token,'launch');const u=t&&store.get('users',t.userId);if(!u?.active||!isLocalHost(host))throw httpError('시작 링크가 만료됐습니다. 바탕화면 바로가기를 다시 열어 주세요.',403);return send(res,200,setSession(res,u,{via:'launch'}));}
    if(path==='/api/login'){
      const email=text(input.email??input.username,254).toLowerCase(),ip=clientAddress(req),account=hash(email);
      const release=reserveAttempts([[loginPair,ip+':'+account],[loginIp,ip],[loginAccount,account],[loginGlobal,'all']]);
      let u;
      try{u=await loginWork(async()=>{
        let candidate=store.all('users').find(item=>item.email===email),expectedHash=candidate?.passwordHash;
        let valid=await passwordMatches(input.password,expectedHash);
        if(!candidate){const linkedId=await messenger.authenticateLinkedUsername(email,input.password);const linked=linkedId&&store.get('users',linkedId);if(linked?.active&&!linked.passwordHash){candidate=linked;expectedHash=linked.passwordHash;valid=true;}}
        const latest=candidate&&store.get('users',candidate.id);
        if(!latest?.active||!valid||latest.passwordHash!==expectedHash)throw httpError('회사 계정 이메일과 회사 비밀번호를 확인해 주세요. SYNK ID 비밀번호로는 들어올 수 없어요 — SYNK ID로 들어오려면 「SYNK ID로 로그인」을 눌러 주세요.',401);
        return latest;
      });}catch(error){if(error.status!==401)release();throw error;}
      release();return send(res,200,setSession(res,u));
    }
    if(path==='/api/workspace-invite/inspect'){const {invitation,...details}=workspaceProfiles.inspect(input.token);return send(res,200,details);}
    if(path==='/api/join'){
      workspaceProfiles.inspect(input.token);
      const checkedHash=await passwordHashAsync(input.password);const result=store.transaction(()=>{const {invitation:inv}=workspaceProfiles.inspect(input.token);const normalizedEmail=String(inv.body.email||'').trim().toLowerCase();if(store.all('users').some(existing=>String(existing.email||'').trim().toLowerCase()===normalizedEmail))throw httpError('이미 등록된 이메일이에요. 기존 계정으로 로그인하거나 관리자에게 계정 활성화를 요청해 주세요.',409);teamFor(inv.body.teamId);const u=store.createUser({email:normalizedEmail,name:input.name||inv.body.name,role:inv.body.role||'member',teamId:inv.body.teamId||null});store.put('users',u.id,{...u,passwordHash:checkedHash,...(inv.body.workspaceProfile?{workspaceProfile:{...inv.body.workspaceProfile,revision:1,updatedAt:clock(),updatedBy:inv.body.invitedBy}}:{})});store.db.prepare('DELETE FROM tokens WHERE hash=?').run(hash(input.token));workspaceProfiles.accepted(inv,u.id);return store.get('users',u.id);});return send(res,201,setSession(res,result));
    }
    if(path==='/api/password-reset/inspect'||path==='/api/password-reset'){
      // Opening a link only shows whose account it is; the new password (POST) is the one use, so link previews cannot spend it.
      const release=reserveAttempts([[resetIp,clientAddress(req)],[loginGlobal,'all']]);
      try{
        // The link is read before any hashing: an unknown link costs no scrypt work.
        const link=store.readToken(input.token,'password-reset'),target=link&&store.get('users',link.userId);
        if(!target?.active)throw httpError(RESET_LINK_EXPIRED,403);
        if(path==='/api/password-reset/inspect'){release();return send(res,200,{name:target.name,loginId:target.email,expiresAt:link.expiresAt});}
        const checkedHash=await passwordHashAsync(input.password);
        const changed=store.transaction(()=>{
          const current=store.readToken(input.token,'password-reset'),latest=current&&store.get('users',current.userId);
          if(!latest?.active||latest.id!==target.id)throw httpError(RESET_LINK_EXPIRED,403);
          const updated={...latest,passwordHash:checkedHash};store.put('users',latest.id,updated);
          // Every session and every unused link of this person ends here. No session is issued: the new password signs in as usual.
          store.revokeUser(latest.id);audit(latest,'password-reset',latest.id,{issuedBy:current.body.issuedBy||null,via:current.body.via||'admin-link'});
          return updated;
        });
        release();return send(res,200,{ok:true,loginId:changed.email});
      }catch(error){if(error.status!==403)release();throw error;}
    }
    if(!user)throw httpError('먼저 로그인해 주세요.',401);
    if(path==='/api/admin/member-directory/workspace'||path==='/api/admin/member-directory/synk'){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 회원을 검색해 주세요.',403);
      const check=()=>{
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        if(latest.user.role!=='admin')throw httpError('관리자만 회원 명부를 볼 수 있어요.',403);
        return latest;
      };
      const current=check();
      if(path.endsWith('/workspace'))return send(res,200,readWorkspaceDirectory(input));
      const result=await synkIdentity.searchMemberDirectory(current,directoryQuery(input,true));
      check();
      return send(res,200,result);
    }
    // 통합 관리자 계기판 회원 검색 · 상세(설계 5.3절)
    if(path==='/api/admin/members/search'||path==='/api/admin/members/detail'){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
      const check=()=>{
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        if(latest.user.role!=='admin')throw httpError('관리자만 통합 회원 계기판을 볼 수 있어요.',403);
        return latest;
      };
      try{
        const current=check();
        if(!current.body.synkIdentity||current.body.via==='launch'||!synkIdentity.sessionAllowed(current))throw hubError(403,'SYNK_LOGIN_REQUIRED');
        if(path.endsWith('/search')){
          const query=parseMemberSearchRequest(input);
          const result=await synkIdentity.callAdminOverview(current,'directory',query);
          check();
          return send(res,200,{...result,rows:enrichDirectoryRows(store,result.rows)});
        }
        const query=parseMemberDetailRequest(input);
        const result=await synkIdentity.callAdminOverview(current,'member.detail',query);
        check();
        return send(res,200,{...result,local:readLocalMemberContext(store,bookStore,query.synkUserId,clock)});
      }catch(error){
        if(!error?.hub)throw error;
        return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.retryable?{retryable:true}:{})});
      }
    }
    // 통합 초대 센터: PULSE 프로젝트 초대 링크 발급 · 닫기(설계 5.3절)
    const adminPulseInvite=path.match(/^\/api\/admin\/invites\/pulse\/([a-f0-9-]{36})\/(issue|revoke)$/);
    if(adminPulseInvite){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
      const latest=session(req);
      if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
      if(latest.user.role!=='admin')throw httpError('관리자만 PULSE 초대를 관리할 수 있어요.',403);
      const [,projectId,action]=adminPulseInvite;
      if(action==='issue'){
        const issued=clientProjects.invite(latest.user,projectId,input);
        const inviteRev=store.get('clientProjects',projectId)?.inviteRevision??null;
        audit(latest.user,'admin-pulse-invite-issued',projectId,{inviteRevision:inviteRev});
        return send(res,200,{...issued,inviteRevision:inviteRev,inviteUrl:`${origin}/pulse-app/#invite=${encodeURIComponent(issued.invite)}`});
      }
      const revoked=clientProjects.revoke(latest.user,projectId,input);
      const inviteRev=store.get('clientProjects',projectId)?.inviteRevision??null;
      audit(latest.user,'admin-pulse-invite-revoked',projectId,{inviteRevision:inviteRev});
      return send(res,200,{...revoked,inviteRevision:inviteRev});
    }
    // 통합 초대 센터: 베타 · VIP 이용권 코드 발급 · 조회 · 취소(설계 5.3절)
    if(path==='/api/admin/access-codes'){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
      const check=()=>{
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        if(latest.user.role!=='admin')throw httpError('관리자만 이용권 코드를 관리할 수 있어요.',403);
        return latest;
      };
      const recordCodeWrite=(actorRow,reqParsed,outcome,resData)=>{
        const actName=`admin-access-code-${reqParsed.op.split('.')[1]}`;
        if(store.all('audit').some(row=>row.userId===actorRow.id&&row.action===actName&&row.requestId===reqParsed.payload.requestId&&row.outcome===outcome))return;
        const summary=resData?.item?{codeId:resData.item.codeId,codeMask:resData.item.codeMask,service:resData.item.service,tier:resData.item.tier,outcome:resData.outcome}:null;
        audit(actorRow,actName,summary?.codeId||reqParsed.payload.codeId||reqParsed.payload.requestId,{requestId:reqParsed.payload.requestId,outcome,summary});
      };
      let parsed=null,reached=false,actor=user,releaseSlot=null;
      try{
        const current=check();actor=current.user;
        parsed=parseAccessCodeRequest(input);
        if(!current.body.synkIdentity||current.body.via==='launch'||!synkIdentity.sessionAllowed(current))throw hubError(403,'SYNK_LOGIN_REQUIRED');
        if(parsed.write){
          if(!synkIdentity.recentInteractive(current))throw hubError(409,'REAUTH_REQUIRED');
          if(parsed.op==='code.issue'){
            if(pendingCodeIssuesToday(current.user.id,parsed.payload.requestId)>=ACCESS_CODE_DAILY_LIMIT){reached=true;throw hubError(429,'DAILY_LIMIT');}
            releaseSlot=acquireCodeIssueSlot(current.user.id,parsed.payload.requestId);
          }
        }
        reached=true;
        const result=await synkIdentity.callAdminAccessCodes(current,parsed.op,parsed.payload);
        if(parsed.write)recordCodeWrite(actor,parsed,'ok',result);
        check();
        return send(res,200,result);
      }catch(error){
        if(!error?.hub)throw error;
        if(parsed?.write&&error.applied)recordCodeWrite(actor,parsed,'ok',error.applied);
        else if(parsed?.write&&reached&&error.code!=='REAUTH_REQUIRED')recordCodeWrite(actor,parsed,error.code,null);
        return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.retryable?{retryable:true}:{})});
      }finally{
        releaseSlot?.();
      }
    }
    // 이용 권한(관리자 직접부여 설계 4절). 관리자 + CSRF + 같은 출처 + 최신 users 행 재확인. 데모 · 쿼리 · 시작 링크 세션은 거절한다.
    // 쓰기 op는 최근 15분 안의 SYNK ID 브라우저 로그인, 회사 하루 상한, 회사 audit 한 줄, 회사 주인 알림을 더한다.
    if(path==='/api/admin/synk-grants'){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
      const check=()=>{
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        if(latest.user.role!=='admin')throw httpError('관리자만 이용 권한을 관리할 수 있어요.',403);
        return latest;
      };
      let request=null,reached=false,actor=user;
      try{
        const current=check();actor=current.user;
        request=parseGrantRequest(input,{now:Date.parse(clock())});
        if(!current.body.synkIdentity||current.body.via==='launch')throw grantsError(403,'SYNK_LOGIN_REQUIRED');
        if(request.write){
          if(!synkIdentity.recentInteractive(current))throw grantsError(409,'REAUTH_REQUIRED');
          const limit=GRANT_DAILY_LIMITS[request.op];
          if(limit&&grantWritesToday(current.user.id,request.op,request.payload.requestId)>=limit){reached=true;throw grantsError(429,'DAILY_LIMIT');}
        }
        reached=true;
        const result=await synkIdentity.callAdminGrants(current,request.op,request.payload);
        if(request.write)recordGrantWrite(actor,request,'ok',result);
        check();
        return send(res,200,request.op==='entitlements.list'?{...result,choices:ENTITLEMENT_CHOICES,viewOnly:ENTITLEMENT_VIEW_ONLY,revokeOnly:ENTITLEMENT_REVOKE_ONLY}:result);
      }catch(error){
        if(!error?.grants)throw error;
        // 중앙이 2xx로 반영했는데 응답 뒤 세션 재확인에서 막힌 쓰기(GRANTS_UNCONFIRMED + applied)는 반영으로 적는다. 화면은 같은 requestId로 다시 확인한다.
        if(request?.write&&error.applied)recordGrantWrite(actor,request,'ok',error.applied);
        else if(request?.write&&reached&&error.code!=='REAUTH_REQUIRED')recordGrantWrite(actor,request,error.code,null);
        return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.details?{details:error.details}:{}),...(error.retryable?{retryable:true}:{})});
      }
    }
    // 솔리오 요금제의 결제 확인 목록. 관리자 + CSRF + 최신 세션 재확인이고, 처리는 최근 15분 안의 SYNK ID 로그인을 더 본다.
    // 목록에는 계정 표시 앞 열두 글자만 나간다. 처리 동작은 목록 닫기, 바깥 환불을 확인한 크레딧 풀기와 닫기, 사람이 돌려준 환불 적기,
    // 포트원에 기록이 없음을 확인한 결제 닫기다.
    if (path === '/api/admin/solio-money') {
      if (demoRequest || url.search) throw httpError('실제 관리자 화면에서 요청해 주세요.', 403);
      const latest = session(req);
      if (!latest || latest.hash !== auth.hash || latest.body.csrfToken !== req.headers['x-csrf-token']) {
        throw httpError('로그인 상태를 확인해 주세요.', 401);
      }
      if (latest.user.role !== 'admin') throw httpError('관리자만 결제 기록을 확인할 수 있어요.', 403);
      if (!latest.body.synkIdentity || latest.body.via === 'launch') return send(res, 403, { code: 'SYNK_LOGIN_REQUIRED' });
      const keys = input && typeof input === 'object' && !Array.isArray(input) ? Object.keys(input).sort().join() : '';
      if (keys === 'op' && input.op === 'list') return send(res, 200, { ok: true, mode: credits.mode, issues: solioBilling.issues() });
      const note = typeof input?.note === 'string' && input.note.length <= 1000 ? input.note : null;
      const pay = typeof input?.pay === 'string' && PAY_ID.test(input.pay) ? input.pay : null;
      let job = null;
      if (note === null) job = null;
      else if (keys === 'id,note,op' && input.op === 'done' && typeof input.id === 'string' && /^[a-f0-9]{32}$/.test(input.id)) {
        job = by => solioBilling.settleIssue(input.id, by, note);
      } else if (pay && keys === 'less,note,op,pay,round,seen' && input.op === 'unfreeze' && [input.less, input.round, input.seen].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 100000000)) {
        // seen과 round: 관리자가 목록에서 본 바깥 취소 합과 풀기 차례. 그사이 바뀌었으면 모듈이 CHANGED로 돌려보내고, 같은 요청이 다시 오면 앞 결과를 돌려준다.
        job = by => solioBilling.unfreezePay(pay, input.less, input.seen, input.round, by, note);
      } else if (pay && keys === 'note,op,pay,round,seen' && input.op === 'close' && [input.round, input.seen].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 100000000)) {
        // 닫기도 관리자가 본 바깥 취소 합과 풀기 차례를 받는다. 그사이 풀렸다가 다시 얼었으면(새 취소, 계정 지우기) 모듈이 CHANGED로 돌려보낸다.
        job = by => solioBilling.closeFrozen(pay, input.seen, input.round, by, note);
      } else if (pay && keys === 'note,op,pay' && input.op === 'refunded') job = by => solioBilling.refundDone(pay, by, note);
      else if (pay && keys === 'note,op,pay' && input.op === 'missing') job = by => solioBilling.closeMissing(pay, by, note);
      if (!job) throw httpError('결제 처리 내용을 확인해 주세요.', 400);
      if (!synkIdentity.recentInteractive(latest)) return send(res, 409, { code: 'REAUTH_REQUIRED' });
      const result = await job(latest.user.id);
      return send(res, result.ok ? 200 : result.code === 'NONE' || result.code === undefined ? 404 : 409, result);
    }
    if (path === '/api/admin/solio-orders') {
      if (demoRequest || url.search) throw httpError('실제 관리자 화면에서 요청해 주세요.', 403);
      const latest = session(req);
      if (!latest || latest.hash !== auth.hash || latest.body.csrfToken !== req.headers['x-csrf-token']) {
        throw httpError('로그인 상태를 확인해 주세요.', 401);
      }
      if (latest.user.role !== 'admin') throw httpError('관리자만 주문을 확인할 수 있어요.', 403);
      if (!latest.body.synkIdentity || latest.body.via === 'launch') return send(res, 403, { code: 'SYNK_LOGIN_REQUIRED' });
      if (!['list', 'get'].includes(input?.op) && !synkIdentity.recentInteractive(latest)) return send(res, 409, { code: 'REAUTH_REQUIRED' });
      const result = solioOrders.admin(input, latest.user.id);
      const status = result.ok ? 200 : result.code === 'NOT_FOUND' ? 404 : result.code === 'INVALID_INPUT' ? 400
        : result.code === 'TEMPORARY_UNAVAILABLE' ? 503 : 409;
      return send(res, status, result);
    }
    // 커뮤니티 신고(커뮤니티 · 사람 멘토 설계 1.3 · 1.4절). 관리자 + CSRF + 같은 출처(위 POST 공통 검사) + 최신 세션 재확인. 데모 · 쿼리 · 시작 링크 세션은 거절한다.
    // 읽기는 SYNK ID 세션, 쓰기는 최근 15분 안의 SYNK ID 브라우저 로그인을 더 본다(이용 권한과 같은 정책). 운영자 함수는 관리자 본인 토큰으로만 부른다.
    if(path==='/api/admin/community-moderation'){
      if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
      const check=()=>{
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        if(latest.user.role!=='admin')throw httpError('관리자만 커뮤니티 신고를 처리할 수 있어요.',403);
        return latest;
      };
      let request=null,reached=false,actor=user;
      try{
        const current=check();actor=current.user;
        request=parseCommunityAdminRequest(input);
        if(!current.body.synkIdentity||current.body.via==='launch')throw communityError(403,'SYNK_LOGIN_REQUIRED');
        if(request.write&&!synkIdentity.recentInteractive(current))throw communityError(409,'REAUTH_REQUIRED');
        reached=true;
        const result=await synkIdentity.callCommunityAdmin(current,request.endpoint,request.payload,request.op);
        if(request.write)recordCommunityWrite(actor,request,'ok',result);
        check();
        if(request.op==='queue'||request.op==='overdue_summary'){const notice=noteCommunityOverdue(result.summary)??buildCommunityOverdueNotice(result.summary,{now:Date.parse(clock())});return send(res,200,{...result,notice});}
        return send(res,200,result);
      }catch(error){
        if(!error?.community)throw error;
        if(request?.write&&error.applied)recordCommunityWrite(actor,request,'ok',error.applied);
        else if(request?.write&&reached&&error.code!=='REAUTH_REQUIRED')recordCommunityWrite(actor,request,error.code,null);
        return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.retryable?{retryable:true}:{})});
      }
    }
    if(path==='/api/computer-interpretation/delete'){
      if(url.search)throw httpError('본인의 서버 응답 인용만 삭제할 수 있어요.');
      return send(res,200,computerInterpretation.removeResponses(user,input));
    }
    if(path==='/api/computer-interpretation'){
      admin(user);if(url.search)throw httpError('AI 상담 요청 주소를 확인해 주세요.');
      const originalHash=auth.hash,originalUser=user.id;
      const revalidate=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash||latest.user.id!==originalUser||req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('로그인 상태를 다시 확인해 주세요.',401);admin(latest.user);};
      try{return send(res,200,await computerInterpretation.interpret(user,input,{revalidate}));}
      catch(error){
        if(error.code==='SYNK_COMPUTER_AI_RESPONSE_INVALID'&&error.captureReceipt){
          revalidate();
          const {version,id,requestId,revision,buildId,status}=error.captureReceipt;
          return send(res,error.status,{error:safeError(error.message),code:error.code,captureReceipt:{version,id,requestId,revision,buildId,status}});
        }
        throw error;
      }
    }
    if(path==='/api/assistant')return send(res,200,assistant.answer(user,input,req));
    if(path==='/api/crew-profile')return send(res,200,crewProfiles.save(user,input));
    if(path==='/api/crew-profile/delete')return send(res,200,crewProfiles.remove(user,input));
    if(path==='/api/crew-work/evaluate')return send(res,200,crewProfiles.evaluate(user,input));
    if(user.role==='viewer'&&!['/api/logout','/api/account/password'].includes(path))throw httpError('보기 전용 계정은 기록을 바꾸거나 수집할 수 없어요.',403);
    if(path==='/api/logout'){await deviceNotifications.revokeSession(auth.hash);const result=synkIdentity.logout(auth.hash);res.setHeader('Set-Cookie','synk_company_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');return send(res,200,await result);}
    if(path==='/api/account/password'){
      if(user.passwordHash&&!await passwordMatches(input.oldPassword,user.passwordHash))throw httpError('현재 비밀번호가 맞지 않아요.',403);
      const checkedHash=await passwordHashAsync(input.password),latest=session(req);
      if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id||latest.user.passwordHash!==user.passwordHash||req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
      const changed={...latest.user,passwordHash:checkedHash};
      // This signed-in session stays as it is (a SYNK ID session stays one, so the desktop renewal keeps working); other sessions and unused reset links end.
      store.transaction(()=>{store.put('users',user.id,changed);store.db.prepare('DELETE FROM tokens WHERE userId=? AND hash<>?').run(user.id,auth.hash);audit(user,'password-changed',user.id,{firstPassword:!user.passwordHash});});
      return send(res,200,{user:publicUser(changed),csrfToken:latest.body.csrfToken});
    }
    return workspaceWrites(req, res, { url, path, demoRequest, auth, user, companyWorkRoute, input });
  };
}
