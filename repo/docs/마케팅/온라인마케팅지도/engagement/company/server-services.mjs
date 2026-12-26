import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { now } from './store.mjs';
import { createMetaConnectionService } from './meta-connection.mjs';
import { visibleMembers, seedOwnership } from './organization.mjs';
import { planFailure, collectionHealth, recentPolicyChannel } from './collection-policy.mjs';
import {createCatalogRegistration} from './catalog-registration.mjs';
import { createContentService } from './content-service.mjs';
import { createCreativeResearchService } from './creative-research.mjs';
import { createResearchProductionService } from './research-production.mjs';
import {createSocialDmRegistration} from './social-dm-registration.mjs';
import {createWebsiteInquiryService} from './website-inquiry-service.mjs';
import {createGoogleFormsInquiryReader,WEBSITE_INQUIRY_SECRET} from './website-inquiry-google.mjs';
import {createCreativeResearchEvents} from './creative-research-events.mjs';
import { createCreativeResearchSyncService } from './creative-research-sync.mjs';
import { createDriveStorage } from '../../../../../tools/company-messenger/drive-storage.mjs';
import { createCreatorReviewsService } from './creator-reviews.mjs';
import { createCreatorSourcesService } from './creator-sources.mjs';
import { createClientProjectsService } from './client-projects.mjs';
import { createClientStartupService } from './client-startup.mjs';
import { createClientStartupTemplatesService } from './client-startup-templates.mjs';
import { createClientReplyTemplatesService } from './client-reply-templates.mjs';
import { createClientRightsService } from './client-rights.mjs';
import { createClientMaterialUsageService } from './client-material-usage.mjs';
import { createClientCompletionRecordsService } from './client-completion-records.mjs';
import { createClientDeliveryArchiveService, createCustomerDeliveryArchiveService } from './client-delivery-archive.mjs';
import { renderCompletionPdf,renderCompletionCsv } from './client-completion-records-render.mjs';
import { createClientSearchService } from './client-search.mjs';
import { createClientProgressUpdateService } from './client-progress-update.mjs';
import { createClientMaterialsService } from './client-materials.mjs';
import { createClientDraftsService } from './client-drafts.mjs';
import { createClientDeliveryService } from './client-delivery.mjs';
import { createDeliveryFileInspector } from './delivery-file-inspection.mjs';
import { createPulseStudioService } from './pulse-studio.mjs';
import { createPulseRequests } from './pulse-requests.mjs';
import { createPulseAutoReplyService } from './pulse-auto-reply.mjs';
import { createPulseFeatures } from './pulse-features.mjs';
import { createPulsePeople } from './pulse-people.mjs';
import { createPulsePeopleRoutes } from './pulse-people-routes.mjs';
import { createShiftTrainers } from './shift-trainers.mjs';
import { createShiftTrainerRoutes } from './shift-trainers-routes.mjs';
import { receivePeopleImage, commitPeopleImage, discardPeopleImage, removePeopleImageFile } from './pulse-people-media.mjs';
import { createMediaTrash } from './studio-media-trash.mjs';
import { createPulseCapacity } from './pulse-capacity.mjs';
import { createPersonaService } from './pulse-personas.mjs';
import { createWorkspaceService } from './pulse-workspaces.mjs';
import { createPulseMemberRoutes } from './pulse-workspace-routes.mjs';
import { createProjectLocale } from './pulse-locale.mjs';
import { createPulseMailService } from './pulse-mail.mjs';
import { createPulseAuditService } from './pulse-audit.mjs';
import { createPulseRequestReader } from './pulse-request-read.mjs';
import { createPulseMailOpen } from './pulse-mail-open.mjs';
import { createPulseWaitlist } from './pulse-waitlist.mjs';
import { createPulseOpsSettings } from './pulse-ops-settings.mjs';
import { createPulseCrm } from './pulse-crm.mjs';
import { createPulseCrmRoutes } from './pulse-crm-routes.mjs';
import { createPulseShare } from './pulse-share.mjs';
import { createPulseSalesUploads } from './pulse-sales-upload.mjs';
import { createClientIntake } from './client-intake.mjs';
import { createBrandQualityService } from './brand-quality-service.mjs';
import { createStudioService } from './studio-service.mjs';
import { createPublicationPackageService } from './publication-package.mjs';
import { createPublicationInboxService } from './publication-inbox.mjs';
import { createPostPerformanceService } from './post-performance.mjs';
import { createPublicationWorkflowService } from './publication-workflow.mjs';
import { createPublicationLearningService } from './publication-learning.mjs';
import { createPublicationReviewService } from './publication-review.mjs';
import { createPublicationLinkCheckService } from './publication-link-check.mjs';
import { createSocialPublishingService } from './social-publishing.mjs';
import { createSocialPublishingProvider } from './social-publishing-provider.mjs';
import { createSocialPublishMedia } from './social-publish-media.mjs';
import { createSocialMarketingService } from './social-marketing.mjs';
import { createSocialRoutes } from './social-routes.mjs';
import { createSocialSimple } from './social-simple.mjs';
import { createSocialSourceDistribution } from './social-source-distribution.mjs';
import { createSocialInboxProvider } from './social-inbox-provider.mjs';
import { createSocialInboxRecovery } from './social-inbox-recovery.mjs';
import { createSocialAiCopy } from './social-ai-copy.mjs';
import { createSocialRecovery } from './social-recovery.mjs';
import { createSocialTracking } from './social-tracking.mjs';
import { createSocialWorkflowsService } from './social-workflows.mjs';
import { createSocialReview } from './social-review.mjs';
import { createSocialPublicRoutes } from './social-public-routes.mjs';
import { createTrialFeedback } from './trial-feedback.mjs';
import { createTrialFeedbackRoutes } from './trial-feedback-routes.mjs';
import { createSocialCapacity } from './social-capacity.mjs';
import { createSocialReplies } from './social-replies.mjs';
import { createSocialVariantPerformanceService } from './social-variant-performance.mjs';
import { createSocialFollowups } from './social-followups.mjs';
import { createWeeklySummaryService } from './weekly-summary.mjs';
import { createAutomationHealthService } from './automation-health.mjs';
import { createAutomationNotificationsService } from './automation-notifications.mjs';
import { createSynchronousReadScope } from './synchronous-read-scope.mjs';
import { createDemoService } from './demo-service.mjs';
import {createCompanyWork} from './company-work.mjs';
import {createPathCases} from './path-cases.mjs';
import {createPathCaseTranslator} from './path-case-translate.mjs';
import {createPathStudentIdentity,pathStudentIdentityConfig} from './path-student-identity.mjs';
import {createPathStudentRoutes} from './path-student-routes.mjs';
import {createPathCaseStaffRoutes} from './path-case-routes.mjs';
import {createWorkspaceAccessService} from './workspace-access-service.mjs';
import {createCrmHubService} from './crm-hub.mjs';
import {createWorkspaceOpsService} from './workspace-ops.mjs';
import {createAdminWorkspace} from './admin-workspace.mjs';
import { createWorkspaceDirectory } from './member-directory.mjs';
import { ensureWorkspaceOwnerAtBoot } from './workspace-owner.mjs';
import {createAdminRoleService} from './admin-role.mjs';
import {createOwnerAlertsService} from './owner-alerts.mjs';
import { hasWorkspaceFeature, requireWorkspaceFeature } from './workspace-access.mjs';
import { createAssistantService } from './assistant-service.mjs';
import { createClientWorkflowService } from './client-workflow.mjs';
import { createClientNotificationsService } from './client-notifications.mjs';
import { createPulseLiveService } from './pulse-live.mjs';
import { createCrewProfileService } from './crew-profile-service.mjs';
import { createComputerInterpretationService } from './computer-interpretation-service.mjs';
import { receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia } from './studio-media.mjs';
import { createWebPushService, generateVapidKeys } from '../../../../../tools/company-messenger/web-push-service.mjs';
import { createEntryDestinations, createNativeBearerIdentity } from './entry-destinations.mjs';
import { createQuoteResponseRoutes } from './inquiry-acceptance-routes.mjs';
import { listQuoteAcceptances } from './inquiry-acceptance.mjs';
import { createCakeInbox } from './solio-cake-inbox.mjs';
import { createSolioBizplanReview } from './solio-bizplan-review.mjs';
import { createSolioWork } from './solio-work.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioBilling, planMode } from './solio-billing.mjs';
import { createSolioScenes } from './solio-scenes.mjs';
import { createSolioOrders } from './solio-orders.mjs';
import sealedWorkPack from './solio-work-pack-data.mjs';
import { createSolioFeedback } from './solio-feedback.mjs';
import { createSolioMotifSync } from './solio-motif-sync.mjs';
import { createBookStore } from './book-store.mjs';
import { createSolioStarterRoutes } from './solio-starter.mjs';
import { createBookStoreRoutes } from './book-store-routes.mjs';
import { createSolioMentorOps, createMentorGateway } from './solio-mentor-ops.mjs';
import { createCustomerComputerDraft } from './customer-computer-draft.mjs';
import { createCustomerRoutes } from './customer-routes.mjs';
import { httpError, validContactPhone, isLocalHost } from './server-runtime.mjs';
import { recentFields } from './server-channels.mjs';

export function createCompanyServices(runtime, channels, features) {
  const {
    options, lifecycle, responseHeaders, deliveryCheckSchedule, workroomScheduleEnabled,
    publicationPerformanceSchedule, performanceAutoTrack, clientAddress, host, originUrl, origin,
    webPushEnabled, store, messengerDataDir, messenger, synkIdentity, customerConfig, customerIdentity,
    documentChanges, youtubeOwnerCache, collector, clock, audit, teamFor, rawSession, session,
    currentPushSession, writeResponse, send, sendJson, body,
  } = runtime;
  const {
    visibleChannels, providerConfig, hasConnection, safeChannel, assistantPerformance, memberReportSteps,
    collectionCredentialsFor, credentialsFor,
  } = channels;
  const {
    createPracticeSyncService, socialInquiriesModules, tipShareModules, collectedModules,
    designTemplateModules, workflowBoardModules, opsApprovalModules, rsiHealthModules,
    originBoardModules, opsCockpitModules, quickDecisionModules, hitFollowupModules,
    pulseMarketingModules, staffStoryModules, staffStoryScreens, csTriageHandoffModules,
    solioMotifPhase3Modules, defaultCsUrgentAlert, defaultCsReceiptMail,
  } = features;

  const createSocialInquiries=socialInquiriesModules?.[0].createSocialInquiries;
  const createTipSharesService=tipShareModules?.[0].createTipSharesService;
  const createTipShareRoutes=tipShareModules?.[1].createTipShareRoutes;
  const createCollectedService=collectedModules?.[0].createCollectedService;
  const createCollectedRoutes=collectedModules?.[1].createCollectedRoutes;
  const createDesignTemplatesService=designTemplateModules?.[0].createDesignTemplatesService;
  const createDesignTemplatesRoutes=designTemplateModules?.[1].createDesignTemplatesRoutes;
  const isDesignTemplatesPath=designTemplateModules?.[1].isDesignTemplatesPath;
  const createWorkflowBoardService=workflowBoardModules?.[0].createWorkflowBoardService;
  const createWorkflowBoardRoutes=workflowBoardModules?.[1].createWorkflowBoardRoutes;
  const createOpsApprovalsService=opsApprovalModules?.[0].createOpsApprovalsService;
  const createOpsApprovalRoutes=opsApprovalModules?.[1].createOpsApprovalRoutes;
  const createRsiHealthService=rsiHealthModules?.[0].createRsiHealthService;
  const createRsiHealthRoutes=rsiHealthModules?.[1].createRsiHealthRoutes;
  const createOriginBoardService=originBoardModules?.[0].createOriginBoardService;
  const createOriginBoardRoutes=originBoardModules?.[1].createOriginBoardRoutes;
  const createOpsCockpitService=opsCockpitModules?.[0].createOpsCockpitService;
  const createOpsCockpitRoutes=opsCockpitModules?.[1].createOpsCockpitRoutes;
  const createQuickDecisionsService=quickDecisionModules?.[0].createQuickDecisionsService;
  const createHitFollowupService=hitFollowupModules?.[0].createHitFollowupService;
  const createPulseMarketing=pulseMarketingModules?.[0].createPulseMarketing;
  const createPulseMarketingRoutes=pulseMarketingModules?.[1].createPulseMarketingRoutes;
  const createStaffStories=staffStoryModules?.[0].createStaffStories;
  const createStaffStoryRoutes=staffStoryModules?.[1].createStaffStoryRoutes;
  const createCsTriageService=csTriageHandoffModules?.[0].createCsTriageService;
  const buildWebsiteTriageEvent=csTriageHandoffModules?.[0].buildWebsiteTriageEvent;
  const createCustomerHandoffService=csTriageHandoffModules?.[1].createCustomerHandoffService;
  const createCsHandoffRoutes=csTriageHandoffModules?.[2].createCsHandoffRoutes;
  const createSolioMotifPhase3=solioMotifPhase3Modules?.[0].createSolioMotifPhase3;
  const isSolioMotifPhase3Path=solioMotifPhase3Modules?.[0].isSolioMotifPhase3Path;

  const content=createContentService({store,clock,fetchImpl:options.contentFetch,isConnected:hasConnection});
  let creativeResearchEvents;
  const researchEventAuth=new WeakMap();
  const creativeResearch=createCreativeResearchService({store,clock,fetchImpl:options.creativeResearchFetch,onChanged:()=>creativeResearchEvents?.changed()});
  const researchDrive=options.creativeResearchDrive??createDriveStorage({dataDir:messengerDataDir,fetchImpl:options.creativeResearchDriveFetch});
  const creativeResearchSync=createCreativeResearchSyncService({store,research:creativeResearch,clock,reader:options.creativeResearchReader??(async input=>{const connectionId=input.connectionId??(await researchDrive.active())?.id;const result=await researchDrive.readCreativeResearchDocument({...input,connectionId});if(input.connectionId==null&&(await researchDrive.active())?.id!==connectionId)throw Object.assign(httpError('문서를 읽는 동안 저장 계정이 변경되었습니다.',409),{code:'SYNC_AUTHORITY_CHANGED'});return result;})});
  creativeResearchEvents=createCreativeResearchEvents({resolveAccess(req){const original=researchEventAuth.get(req),latest=session(req);if(lifecycle.stopRequested||!original||!latest||latest.hash!==original.hash||latest.user.id!==original.userId||!['admin','manager','member','viewer'].includes(latest.user.role))return null;return {revision:creativeResearch.revision(latest.user)};},heartbeatMs:options.creativeResearchHeartbeatMs??15000,maxConnections:options.creativeResearchMaxConnections??128});
  const creatorReviews=createCreatorReviewsService({store,clock});
  const creatorSources=createCreatorSourcesService({store});
  const automationReadScope=createSynchronousReadScope();
  // 다국어 · 전용 인물 스위치(판 1, 기본 끔). 손님 응답에는 그 길에 필요한 값만 싣는다 — 화면은 이 값만 믿는다.
  // 프로젝트 소통 언어(판 2): 알림 · 메일 · 손님 보기 · 자동 안내 · 영어 프로젝트의 번역 요구가 같은 값을 쓴다(스위치가 허락한 contactLocale, 아니면 한국어).
  const pulseFeatures=createPulseFeatures({store,clock}),projectLocale=createProjectLocale(pulseFeatures);
  let crmHubHook=null;
  const clientProjects=automationReadScope.service(createClientProjectsService({store,clock,localeOf:projectLocale,onStored:(row,prev)=>crmHubHook?.onProjectStored(row,prev)}),['workspace']);
  // 고객 전용 인물(판 3): 접수 · 직원 검토 · 승인. 스위치(personaRequest · personaReal)를 서버가 강제하고, 인물 문서가 없으면 손님 응답은 판 3 전과 같다.
  // 작업실 파일의 늦춘 지우기(studio-media-trash.mjs): 문서에서 뗀 파일을 서버 가동 시간으로 하루 뒤에 지운다(백업이 아직 읽을 파일을 지우지 않게).
  // 이 판은 지울 목록을 읽기만 한다(쓰기 스위치 MEDIA_TRASH_WRITES가 꺼짐 — defer가 이름을 그대로 돌려줘 지우는 길은 바탕처럼 커밋 뒤 바로 지운다). 서버 시험은 options.mediaTrashWrites로 켠다.
  const mediaTrash=createMediaTrash({store,...(typeof options.mediaTrashWrites==='boolean'?{writes:options.mediaTrashWrites}:{})});
  const pulsePersonas=createPersonaService({store,clientProjects,features:pulseFeatures,localeOf:projectLocale,clock,deferMedia:mediaTrash.defer});
  // 고객 브랜드 · 내 모델 · 다시 쓰기 · 만료 · 사용 중지 · 삭제(판 4). 손님 쪽 새 길은 스위치 myModels가 켜졌을 때만 열고, 직원 경로는 늘 열린다(설계 5판 D15).
  const pulseWorkspaces=createWorkspaceService({store,clientProjects,features:pulseFeatures,localeOf:projectLocale,clock});
  const deliveryFileInspector=options.deliveryFileInspector??createDeliveryFileInspector({directory:store.directory,ffprobe:options.deliveryFfprobe});
  const clientDelivery=automationReadScope.service(createClientDeliveryService({store,clientProjects,clock,fileInspector:deliveryFileInspector,localeOf:projectLocale,deferMedia:mediaTrash.defer}),['get']);
  let deliveryCheckTick=null;
  function scanDeliveryChecks(){
    if(lifecycle.stopRequested||deliveryCheckTick)return deliveryCheckTick;
    beginRuntime(deliveryCheckRuntime);const seen=new Set();
    const onProject=({projectId,status,at,fingerprint})=>{
      if(status==='skipped'){seen.delete(projectId);delete deliveryCheckRuntime.projects[projectId];return;}
      seen.add(projectId);let project=deliveryCheckRuntime.projects[projectId];
      if(!project||project.fingerprint!==fingerprint)project=deliveryCheckRuntime.projects[projectId]={fingerprint,lastAttemptAt:null,lastSuccessAt:null,lastErrorAt:null,running:false};
      if(status==='running'){project.running=true;project.lastAttemptAt=at;}
      else{project.running=false;if(status==='success'){project.lastSuccessAt=at;project.lastErrorAt=null;}else project.lastErrorAt=at;}
    };
    deliveryCheckTick=Promise.resolve().then(()=>clientDelivery.scanChecks({onProject})).then(result=>{
      for(const projectId of Object.keys(deliveryCheckRuntime.projects))if(!seen.has(projectId))delete deliveryCheckRuntime.projects[projectId];
      deliveryCheckRuntime.lastScanErrorAt=null;finishRuntime(deliveryCheckRuntime,result.failed===0);return result;
    },()=>{deliveryCheckRuntime.lastScanErrorAt=clock();finishRuntime(deliveryCheckRuntime,false);return {failed:true};}).finally(()=>{deliveryCheckTick=null;});
    return deliveryCheckTick;
  }
  // 판 2 메일 알림: 서비스는 고객 알림 투영(pulseLive)이 생긴 뒤 만든다 — 그 전에는 손님 · 직원 보기에 메일 칸이 없다.
  let pulseMail=null;
  // 접수 멈춤 스위치(운영 조각 3): 쉬는 동안에는 새 의뢰서 시작만 막는다(pulse-capacity.mjs).
  // 제작 자리 · 대기(운영 조각 6-B): 영상 · 사진이 모두 대기까지 차면 새 의뢰서 시작을 막고(intakeFull), 손님 · 직원 보기에 그 프로젝트의 자리(seat)를,
  // 방향 제안에는 보내는 순간의 자리를 굳힌다(pulse-studio.mjs seats → pulse-requests.mjs propose_direction).
  const pulseCapacity=createPulseCapacity({store,clock});
  // 채널 명단(조각 ①)은 스튜디오보다 먼저 짓는다 — 인플루언서 광고 의뢰(조각 ②)가 보낼 때 같은 트랜잭션에서 명단을 읽는다.
  const pulsePeople=createPulsePeople({store,clientProjects,features:pulseFeatures,clock,...(typeof options.pulsePeopleMediaWrites==='boolean'?{mediaWrites:options.pulsePeopleMediaWrites}:{})});
  // 손님 전체 받기(12-18): 손님 세션으로 지금 납품 묶음 + 그 묶음에 올린 보너스 꾸러미를 ZIP 하나로. 동시 받기 몫은 이 서비스 안에서 직원 묶음(위 deliveryArchiveActive)과 따로 센다.
  // 손님 프로젝트 보기가 같은 순간의 요약을 싣도록 스튜디오보다 먼저 만든다(3회차 설계 검토 B).
  const customerDeliveryArchive=createCustomerDeliveryArchiveService({store,clientProjects,clock,localeOf:projectLocale});
  const pulseStudio=createPulseStudioService({store,clientProjects,clock,localeOf:projectLocale,personaService:pulsePersonas,seats:pulseCapacity,people:pulsePeople,deferMedia:mediaTrash.defer,deliveryArchive:token=>customerDeliveryArchive.prepare(token),mailState:{customer:row=>pulseMail?.customerState(row),staff:row=>pulseMail?.staffState(row)}});
  const pulseRequests=createPulseRequests({store,clientProjects,clock,freeBytes:options.pulseRequestFreeBytes,personas:pulsePersonas,workspaces:pulseWorkspaces,intakePaused:()=>pulseCapacity.paused(),intakeFull:()=>pulseCapacity.full(),reader:options.pulseRequestReader||createPulseRequestReader()});
  // PULSE 고객 문의 자동 안내(2026-10-19). 관리자가 설정 화면에서 Claude 키를 넣고 켰을 때만 답한다. 업무실 예약 작업과 같은 스위치를 따르고,
  // 문의가 들어오면 1.5초 뒤 바로 한 번, 그 밖에는 15초마다 남은 문의를 본다.
  const pulseAutoReply=createPulseAutoReplyService({store,clientProjects,snapshot:id=>pulseStudio.customerSnapshot(id),clock,localeOf:projectLocale,fetchImpl:options.pulseAutoReplyFetch||globalThis.fetch});
  // 판매 통계 업로드 · 관리자 운영 설정 · 사장님 미니 CRM · 읽기 전용 공유 링크(2026-12-07).
  const pulseSalesUploads=createPulseSalesUploads({store,storeDirectory:store.directory,clientProjects,deferMedia:mediaTrash.defer,clock});
  const pulseOpsSettings=createPulseOpsSettings({store,features:pulseFeatures,clock});
  const pulseCrm=createPulseCrm({store,clientProjects,clock});
  const pulseShare=createPulseShare({store,features:pulseFeatures,localeOf:projectLocale,clock});
  // 마케팅 성과(11-16, pulse-marketing.mjs): 직원이 올린 리포트를 프로젝트마다 둔다. 고객 방의 features.marketing은 스위치가 켜져 있고 그 프로젝트에 리포트가 있을 때만 참이다.
  const pulseMarketing=pulseMarketingModules?createPulseMarketing({store,clientProjects,features:pulseFeatures,salesUploads:pulseSalesUploads,clock}):null;
  // 인플루언서 광고 창(11-21 조각 ①): 스위치가 켜졌고 고를 수 있는 채널이 있을 때만 손님 방에 people이 참이다(pulse-people.mjs).
  const canCustomerSalesUpload=proj=>!!pulseMarketing&&pulseFeatures.read().marketing===true&&!!proj&&proj.stage!=='archived'&&(proj.stage==='delivered'||(proj.versions||[]).some(v=>v.kind==='final')||!!store.get('pulseSalesLinks',proj.id)||pulseSalesUploads.customerList(proj.id).length>0);
  const customerStateWithFeatures=token=>{const state=pulseStudio.customerState(token);const canSalesUpload=canCustomerSalesUpload(state.project);return {...state,features:{...pulseFeatures.projectView(state.project?.studio?.request?.answers),...(pulseMarketing?{marketing:pulseMarketing.visible(state.project?.id)}:{}),...(canSalesUpload?{salesUpload:true}:{}),...(pulseRequests.canRead?.()?{requestRead:true}:{}),people:pulsePeople.visible(),pass:true}};};
  const pulseAutoReplySchedule=options.pulseAutoReplySchedule??(workroomScheduleEnabled&&options.schedule!==false);
  const scanPulseAutoReplies=()=>pulseAutoReply.tick().catch(()=>{});
  clientProjects.subscribeChanges(()=>{if(!lifecycle.pulseAutoReplyTimer||lifecycle.pulseAutoReplySoonTimer)return;lifecycle.pulseAutoReplySoonTimer=setTimeout(()=>{lifecycle.pulseAutoReplySoonTimer=null;void scanPulseAutoReplies();},1500);lifecycle.pulseAutoReplySoonTimer.unref?.();});
  const clientStartupTemplates=createClientStartupTemplatesService({store,clientProjects,clock});
  const clientSearch=createClientSearchService({store,clientProjects});
  const clientStartup=createClientStartupService({store,clientProjects,templates:clientStartupTemplates,clock});
  const clientProgressUpdate=createClientProgressUpdateService({store,clientProjects,clock});
  const clientMaterials=automationReadScope.service(createClientMaterialsService({store,clientProjects,clock}),['workspace']);
  const clientReplyTemplates=createClientReplyTemplatesService({store,clientProjects,clock});
  const clientMaterialUsage=automationReadScope.service(createClientMaterialUsageService({store,clientProjects,clientMaterials,clock}),['workspace','reminderExclusions']);
  const clientRights=automationReadScope.service(createClientRightsService({store,clientProjects,clientMaterials,clientMaterialUsage,clock}),['workspace','reminders']);
  const clientDeliveryArchive=createClientDeliveryArchiveService({store,clientProjects,clock});
  const deliveryArchiveActive=new Set();
  const clientCompletionRecords=createClientCompletionRecordsService({store,clientProjects,clientMaterials,clientRights,clock});
  const completionRecordsRenderer=options.completionRecordsRenderer||{pdf:renderCompletionPdf,csv:renderCompletionCsv};
  const completionRecordsActive=new Set();
  const clientDrafts=createClientDraftsService({store,clientProjects,clock});
  const clientWorkflow=automationReadScope.service(createClientWorkflowService({store,clientProjects,clientDelivery,clientRights,clock}),['workspace']);
  let pulseLiveEvents,notifyPulseDevices=()=>{};
  const pulseEventAuth=new WeakMap();
  const clientNotifications=createClientNotificationsService({store,clientProjects,clientWorkflow,clock,onChange:ids=>{messenger.notifyCompanyUsers(ids);pulseLiveEvents?.changed();notifyPulseDevices();}});
  const pulseLive=createPulseLiveService({store,clientProjects,clientNotifications,documentChanges,clock,localeOf:projectLocale,onChange:()=>{pulseLiveEvents?.changed();notifyPulseDevices();}});
  /* GA3(merge3-r2): DB에 이미 남은 잘못된 연락처 전화('준비 중' 등)는 광고 메일 쪽에서 빈 값으로 본다 — sender.ready · 발송 모두 막힘. */
  const pulseMailStore=new Proxy(store,{get(target,prop,receiver){if(prop==='get')return (kind,id)=>{const row=target.get(kind,id);return kind==='settings'&&id==='company'&&row&&row.contactPhone&&!validContactPhone(row.contactPhone)?{...row,contactPhone:''}:row;};const v=Reflect.get(target,prop,receiver);return typeof v==='function'?v.bind(target):v;}});
  pulseMail=createPulseMailService({store:pulseMailStore,clock,localeOf:projectLocale,fetchImpl:options.pulseMailFetch||globalThis.fetch,notificationsFor:row=>pulseLive.customerPushNotifications(`pulse:${row.id}:${row.inviteRevision}`)});
  const pulseMailOpen=createPulseMailOpen({store,clientProjects,pulseMail,clock});
  // 공개 무료 진단(12-07 Track 1 「내 제품 광고 진단서 1장」): synk.im에서 부른다. 페이지 읽기는 pulse-audit.mjs가 SSRF를 막고, 동의한 연락처만 90일 둔다.
  const pulseAudit=createPulseAuditService({store,clock,...(options.pulseAuditFetch?{fetchPage:options.pulseAuditFetch}:{})});
  // 알림 명단(운영 조각 6-C): 대기까지 찬 동안 남긴 주소로, 자리가 나는 대로 남긴 차례로 한 통씩. 5분마다(메일 타이머와 같은 스위치).
  const pulseWaitlist=createPulseWaitlist({store,pulseMail,capacity:pulseCapacity,clock});
  const pulseMailSchedule=options.pulseMailSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  pulseLiveEvents=createCreativeResearchEvents({resolveAccess(req){
    const original=pulseEventAuth.get(req);if(lifecycle.stopRequested||!original)return null;
    if(original.customerToken)return {revision:pulseLive.customerEventRevision(original)};
    const latest=session(req);if(!latest||latest.hash!==original.hash||latest.user.id!==original.userId)return null;
    requireWorkspaceFeature(latest.user,'clients');
    return {revision:pulseLive.staffEventRevision(original,latest.user)};
  },heartbeatMs:options.pulseHeartbeatMs??15000,maxConnections:options.pulseMaxConnections??128});
  let webPushKeys=null;
  if(webPushEnabled){
    webPushKeys=store.secret('device-web-push-vapid');
    if(!webPushKeys){webPushKeys=generateVapidKeys();store.setSecret('device-web-push-vapid',webPushKeys);}
  }
  // Explicit device opt-in is independent of restored collection/deletion/reminder queues.
  const deviceNotifications=createWebPushService({db:store.db,enabled:webPushEnabled,...webPushKeys,subject:origin,now:clock,
    notificationsForUser:userId=>userId.startsWith('pulse:')?pulseLive.customerPushNotifications(userId):userId.startsWith('pulse-staff:')?clientNotifications.list(store.get('users',userId.slice('pulse-staff:'.length))).notifications:messenger.notificationsForCompanyUser(userId).filter(row=>row.kind!=='automation_health'),
    currentSession:currentPushSession,...(options.webPushSend?{send:options.webPushSend}:{}),
  });
  let pulsePushScheduled=false;
  notifyPulseDevices=()=>{if(!webPushEnabled||pulsePushScheduled||lifecycle.stopRequested)return;pulsePushScheduled=true;queueMicrotask(()=>{pulsePushScheduled=false;if(!lifecycle.stopRequested)void deviceNotifications.tick().catch(()=>{});});};
  const clientIntake=createClientIntake({directory:options.clientIntakeDir??process.env.SYNK_PULSE_INBOX??(process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'SYNK','PULSE-Intake','inbox'):null)});
  const brandQuality=createBrandQualityService({store,clock});
  const studio=automationReadScope.service(createStudioService({store,clock}),['production']);
  const researchProduction=createResearchProductionService({store,research:creativeResearch,studio,clock});
  const publicationPackages=automationReadScope.service(createPublicationPackageService({store,studio,clock,...options.publicationPackageOptions}),['get']);
  const publicationInboxLocal=isLocalHost(host)&&isLocalHost(originUrl.hostname);
  const publicationInbox=automationReadScope.service(createPublicationInboxService({store,studio,clock,enabled:publicationInboxLocal&&options.publicationInboxEnabled!==false}),['state']);
  const automationRuntimeStart=clock(),automationRuntime={};
  function runtimeJob(id,enabled,intervalMs){return automationRuntime[id]??(automationRuntime[id]={enabled:!!enabled,running:false,intervalMs,startAt:automationRuntimeStart,lastAttemptAt:null,lastSuccessAt:null,lastErrorAt:null});}
  const deliveryCheckRuntime=Object.assign(runtimeJob('deliveryCheck',deliveryCheckSchedule,60000),{projects:{},lastScanErrorAt:null});
// 메일 일(판 2)은 runtimeJob 표가 생긴 뒤에 등록한다.
  const pulseMailRuntime=runtimeJob('pulseMail',pulseMailSchedule,30000);
  const scanPulseMail=()=>{if(lifecycle.stopRequested||pulseMailRuntime.running)return;beginRuntime(pulseMailRuntime);return pulseMail.tick().then(()=>finishRuntime(pulseMailRuntime,true),()=>finishRuntime(pulseMailRuntime,false));};
  const inboxRuntime=runtimeJob('inbox',publicationInboxLocal&&(options.publicationInboxSchedule??(options.schedule!==false)),5000);
  function beginRuntime(job){job.running=true;job.lastAttemptAt=clock();}
  function finishRuntime(job,ok){job.running=false;if(ok){job.lastSuccessAt=clock();job.lastErrorAt=null;}else job.lastErrorAt=clock();}
  let publicationInboxTick=Promise.resolve();
  function scanPublicationInbox(){
    if(lifecycle.stopRequested||inboxRuntime.running)return publicationInboxTick;
    beginRuntime(inboxRuntime);
    publicationInboxTick=Promise.resolve().then(()=>publicationInbox.scan()).then(result=>{finishRuntime(inboxRuntime,true);return result;},()=>{finishRuntime(inboxRuntime,false);});
    return publicationInboxTick;
  }
  const postPerformance=automationReadScope.service(createPostPerformanceService({store,clock,collector:options.postPerformanceCollector??collector,getCredentials:collectionCredentialsFor,isConnected:hasConnection,fetchImpl:options.postPerformanceFetch,autoTrack:performanceAutoTrack,youtubeOwnerCache}),['list','observations']);
  // Optional source lists omit unassigned features; their direct APIs and errors keep their own checks.
  function optionalWorkspace(service,feature,empty){return {...service,workspace(user){
    const live=user?.id&&store.get('users',user.id);
    return live?.active&&!hasWorkspaceFeature(live,feature)?empty():service.workspace(user);
  }};}
  const clientProjectSources=optionalWorkspace(clientProjects,'clients',()=>({projects:[]}));
  const directSalesReady=user=>socialInquiries?.settings(user).ready===true&&['https://synk.im','https://www.synk.im'].some(url=>socialTracking.allowOrigin(url));
  const socialMarketing=createSocialMarketingService({store,studio,publicationPackages,clientProjects:clientProjectSources,performance:postPerformance,directSalesReady,clock,...options.socialMarketingOptions});
  const authorizeSocialPublish=input=>{socialProvider.assertUnique?.(input.channel);return socialPublishing.assertExecution({...input,continuation:input.continuation===true||input.phase==='media-fetch'});};
  const socialPublishMedia=createSocialPublishMedia({store,clock,origin,resolveMedia:socialMarketing.resolveMedia,authorizePublish:authorizeSocialPublish,...options.socialPublishMediaOptions});
  const socialProvider=options.socialProvider??(options.socialProviderFactory||createSocialPublishingProvider)({store,clock,getProviderConfig:providerConfig,getCredentials:credentialsFor,resolveMedia:socialMarketing.resolveMedia,issueMediaUrl:(ref,input)=>socialPublishMedia.issue(ref,input),authorizePublish:authorizeSocialPublish,allowedBaseUrls:(process.env.SYNK_SOCIAL_PROVIDER_ALLOWED_URLS||'').split(',').map(x=>x.trim()).filter(Boolean),...options.socialProviderOptions});
  const dmRegistration=createSocialDmRegistration({store,dataDir:messengerDataDir,clock,
    configuration:()=>store.secret('social-dm-talk')||{projectRef:process.env.SYNK_TALK_PROJECT_REF,serviceRoleKey:process.env.SYNK_TALK_SERVICE_ROLE_KEY},
    ...options.socialDmRegistrationOptions});
  let socialReview;
  const socialPublishing=createSocialPublishingService({store,clock,provider:socialProvider,validateSource:socialMarketing.validateSource,onApproved:args=>socialReview?.recordApproval(args),validateReview:args=>socialReview?.validateReview(args),onPublished({post,variant,job,channel,actor}){
    // 비공개·일부 공개 게시는 공개 수치를 읽을 수 없어 관측 대상에 넣지 않는다(10-19: 비공개 시험 영상이 재시도만 반복했다).
    if(['private','unlisted'].includes(variant?.options?.privacy))return {performanceEntryId:null};
    // A DM handoff is independent of the published post's performance record.
    // Keep its safe failure state without retrying or hiding the public receipt.
    try{dmRegistration.enqueue({job});}
    catch(error){try{dmRegistration.recordFailure({job,error});}catch{/* Storage failure must not suppress the other outcome hook. */}}
    const registered=postPerformance.register(actor,{channelId:channel.id,url:job.publicationUrl,publishedAt:job.publishedAt,title:variant.title||post.title,publicationPackageId:post.source?.packageId||null,...(post.source?.packageId&&variant.publicationFormat?{publicationFormat:variant.publicationFormat}:{})});
    return {performanceEntryId:registered.entry.id};
  }});
  const socialSchedule=options.socialSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof socialSchedule!=='boolean')throw httpError('SNS 예약 실행 설정을 확인해 주세요.');
  const socialRuntime=runtimeJob('social',socialSchedule,15000),socialAbort=new AbortController();
  const socialSourceRuntime=runtimeJob('socialSources',socialSchedule,60000);
  const socialInboxRuntime=runtimeJob('socialInbox',socialSchedule,60000);
  const metaConnections=createMetaConnectionService({store,clock,getProviderConfig:providerConfig,fetchImpl:options.metaConnectionFetch});
  const socialHealthRuntime=runtimeJob('socialHealth',socialSchedule,60000);
  const socialDistribution=createSocialSourceDistribution({store,studio,publicationPackages,marketing:socialMarketing,publishing:socialPublishing,clock});
  const socialInboxProvider=createSocialInboxProvider({store,clock,getCredentials:credentialsFor,youtubeOwnerCache,...options.socialInboxOptions});
  const socialInboxRecovery=createSocialInboxRecovery({store,inboxProvider:socialInboxProvider,clock,getProviderConfig:providerConfig,fetchImpl:options.metaConnectionFetch});
  const socialReplies=createSocialReplies({store,clock,getCredentials:credentialsFor,...options.socialInboxOptions,...options.socialReplyOptions});
  const socialAi=createSocialAiCopy({store,clock,...options.socialAiOptions});
  const socialRecovery=createSocialRecovery({store,publishing:socialPublishing,marketing:socialMarketing,clock});
  const socialTracking=createSocialTracking({store,publishing:socialPublishing,clock,origin,...options.socialTrackingOptions});
  // 고객응대관(cs-triage.mjs)은 ownerAlerts 뒤에 만든다. 접수 때만 부르므로 그 전에는 비어 있다.
  let csTriage=null;
  let customerHandoff=null;
  const socialInquiries=socialInquiriesModules?createSocialInquiries({store,tracking:socialTracking,clock,onSubmitted:event=>csTriage?.onInquiryReceived(event),
    onErased:id=>csTriage?.onInquiryErased(id),handoffCheck:code=>customerHandoff?.lookupCode(code)}):null;
  const trialFeedback=createTrialFeedback({store,clock,...options.trialFeedbackOptions});
  const socialCapacity=createSocialCapacity({store,publishing:socialPublishing,provider:socialProvider,clock});
  const socialCopyInsights=createSocialVariantPerformanceService({store,publishing:socialPublishing,performance:postPerformance,tracking:socialTracking,validatePostInput:socialMarketing.validatePostInput,clock});
  const socialFollowups=createSocialFollowups({store,clock,origin,tasks:{options:user=>messenger.taskOptionsForCompanyUser(user.id),create:(user,input)=>messenger.createTaskForCompanyUser(user.id,input),get:(user,input)=>messenger.taskForCompanyUser(user.id,input),find:(user,input)=>messenger.findTaskForCompanyUser(user.id,input)}});
  async function prepareSocialPost(user,row,{authorize=()=>user,signal}={}){
    if(signal?.aborted)throw httpError('요청이 중단됐습니다.',409);
    const normalized=socialMarketing.validatePostInput(authorize(),row),refs=[...(normalized.media||[]),...(normalized.variants||[]).flatMap(v=>[...(v.media||[]),...(v.cover?[v.cover]:[])])],assetIds=[...new Set(refs.map(ref=>ref.assetId||ref.id).filter(Boolean))];
    if(assetIds.length)await socialMarketing.prepareMedia(authorize(),assetIds,{authorize,signal});
    if(signal?.aborted)throw httpError('요청이 중단됐습니다.',409);
    return socialMarketing.validatePostInput(authorize(),normalized);
  }
  const socialWorkflows=createSocialWorkflowsService({store,publishing:socialPublishing,clock,preparePost:prepareSocialPost,validatePostInput:socialMarketing.validatePostInput});
  socialReview=createSocialReview({store,publishing:socialPublishing,resolveMedia:socialMarketing.resolveMedia,validateSource:socialMarketing.validateSource,clock,origin});
  let socialTick=Promise.resolve(),socialExtras=Promise.resolve();let socialExtrasRunning=false;
  function notifySocialChanges(){
    if(lifecycle.stopRequested)return;
    // SSE only invalidates the notification view; its contents are re-read with
    // each user's current permissions, including after role changes.
    messenger.notifyCompanyUsers(store.all('users').filter(user=>user.active).map(user=>user.id));
  }
  function scanSocialPublishing(){
    if(lifecycle.stopRequested||socialRuntime.running)return socialTick;
    beginRuntime(socialRuntime);
    const jobsWritten=()=>typeof store.generation==='function'?store.generation('socialPublishJobs'):store.all('socialPublishJobs').map(job=>job.id+':'+job.updatedAt+':'+job.status).join('|'),before=jobsWritten();
    socialTick=Promise.resolve().then(async()=>{
      const result=await socialPublishing.tick({signal:socialAbort.signal});
      await dmRegistration.tick();
      const after=jobsWritten();
      if(before!==after)notifySocialChanges();return result;
    }).then(result=>{finishRuntime(socialRuntime,true);void scanSocialExtras();return result;},()=>{finishRuntime(socialRuntime,false);void scanSocialExtras();});
    return socialTick;
  }
  function scanSocialExtras(){
    if(lifecycle.stopRequested||socialExtrasRunning)return socialExtras;
    socialExtrasRunning=true;
    socialExtras=Promise.resolve().then(async()=>{
      socialAi.prune();
      socialInquiries?.maintain();
      socialCapacity.prune();
      const jobs=[];
      if(!socialSourceRuntime.lastAttemptAt||Date.parse(clock())-Date.parse(socialSourceRuntime.lastAttemptAt)>=60000){
        beginRuntime(socialSourceRuntime);jobs.push(socialDistribution.scan({signal:socialAbort.signal}).then(result=>{finishRuntime(socialSourceRuntime,!result.failed);if(result.created)notifySocialChanges();},()=>finishRuntime(socialSourceRuntime,false)));
      }
      // Check due accounts frequently; scanDue retains each account's interval (5 minutes,
      // YouTube 30 minutes) and request budget even when an earlier account delays its start.
      if(!socialInboxRuntime.lastAttemptAt||Date.parse(clock())-Date.parse(socialInboxRuntime.lastAttemptAt)>=socialInboxRuntime.intervalMs){
        beginRuntime(socialInboxRuntime);jobs.push(socialInboxProvider.scanDue({signal:socialAbort.signal}).then(result=>{finishRuntime(socialInboxRuntime,!result.failed);if(result.imported||result.updated)notifySocialChanges();},()=>finishRuntime(socialInboxRuntime,false)));
      }
      if(!socialHealthRuntime.lastAttemptAt||Date.parse(clock())-Date.parse(socialHealthRuntime.lastAttemptAt)>=socialHealthRuntime.intervalMs){
        beginRuntime(socialHealthRuntime);jobs.push(Promise.all([socialProvider.scanHealthDue?.({signal:socialAbort.signal}),socialReplies.scanHealthDue({signal:socialAbort.signal})]).then(results=>{finishRuntime(socialHealthRuntime,!results.some(result=>result?.failed));if(results.some(result=>result?.checked>0))notifySocialChanges();},()=>finishRuntime(socialHealthRuntime,false)));
      }
      await Promise.all(jobs);
    }).catch(()=>{}).finally(()=>{socialExtrasRunning=false;});
    return socialExtras;
  }
  const publicationLinks=createPublicationLinkCheckService({store,studio,publicationPackages,postPerformance,clock,...(options.publicationLinkProbe?{probe:options.publicationLinkProbe}:{})});
  const socialSimple=createSocialSimple({store,publishing:socialPublishing,marketing:socialMarketing,provider:socialProvider,clock});
  // SNS·마케팅 간편판(10-24) — 세 장이 서버에서 더 읽는 사실: 보이는 채널·수집 상태·게시 성과 관측(채널 비교 셈 없이 — 무거운 report는 쓰지 않는다).
  // 원장 계정 등록과 로그인 통계 화면·공식 내보내기 관측(11-14). 채널 연결·자격증명·API 수집 상태는 바꾸지 않는다.
  const catalogRegistration=createCatalogRegistration({store,clock,audit});
  const socialSimpleSources=user=>{const channels=visibleChannels(user).map(c=>safeChannel(c,user)),schedule=store.get('settings','company');return {channels,collection:collectionHealth(channels,{at:clock(),hourKst:schedule.hourKst,hoursKst:schedule.hoursKst,enabled:schedule.enabled}),performance:postPerformance.observations(user).entries};};
  const socialRoutes=createSocialRoutes({store,dmRegistration,publishing:socialPublishing,marketing:socialMarketing,provider:socialProvider,distribution:socialDistribution,inboxProvider:socialInboxProvider,inboxRecovery:socialInboxRecovery,replies:socialReplies,capacity:socialCapacity,copyInsights:socialCopyInsights,followups:socialFollowups,ai:socialAi,recovery:socialRecovery,tracking:socialTracking,inquiries:socialInquiries,workflows:socialWorkflows,review:socialReview,publicationLinks,simple:socialSimple,simpleSources:socialSimpleSources,signal:socialAbort.signal,session,origin,body,send,sendJson,isStopped:()=>lifecycle.stopRequested,runtime:()=>({...socialRuntime,sources:{...socialSourceRuntime},inbox:{...socialInboxRuntime},health:{...socialHealthRuntime}}),onChange:notifySocialChanges});
  const socialPublicRoutes=createSocialPublicRoutes({review:socialReview,tracking:socialTracking,inquiries:socialInquiries,body,send,origin,signal:socialAbort.signal,clientAddress,isStopped:()=>lifecycle.stopRequested,onReviewChange:notifySocialChanges});
  const trialFeedbackRoutes=createTrialFeedbackRoutes({service:trialFeedback,body,send,session,clientAddress,isStopped:()=>lifecycle.stopRequested});
  const staffStories=staffStoryModules?createStaffStories({store,origin,clock,pages:!!staffStoryScreens}):null;
  const staffStoryRoutes=staffStories?createStaffStoryRoutes({service:staffStories,body,send,session,origin,clientAddress,isStopped:()=>lifecycle.stopRequested}):null;
  // 공유한 게시물(11-16, TIP-SHARES.md): 관리자 화면과 PC 팁 장부 동기 도구가 쓰는 줄 묶음 · 단추 요청.
  const tipShareService=tipShareModules?createTipSharesService({store,clock}):null;
  const tipShareRoutes=tipShareService?createTipShareRoutes({service:tipShareService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  // 수집 서버 토큰 설정은 이 앱이 실제로 연 저장소 폴더(store.directory)의 collected-push.json에서 읽는다. 판에 실린 토큰 해시는 운영 컨테이너 표시 둘
  // (Dockerfile과 deploy/compose.yaml의 NODE_ENV=production · SYNK_COMPANY_DATA=/data)이 모두 있고 그 저장소가 /data일 때만 쓴다(collected.mjs의 collectedPushPlace).
  // 로컬 실행기(launch.mjs)와 dataDir을 따로 준 앱은 꺼진 채로 남는다(GPT collect-server-backend GB2 · b GB1).
  const collectedService=collectedModules?createCollectedService({store,clock,push:options.collectedPush??{env:process.env,dataDir:store.directory,log:line=>console.error(line)}}):null;
  const collectedRoutes=collectedService?createCollectedRoutes({service:collectedService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  const designTemplatesService=collectedService&&designTemplateModules?createDesignTemplatesService({store,collected:collectedService,clock}):null;
  const workflowBoardService=workflowBoardModules?createWorkflowBoardService({store,clock}):null;
  const workflowBoardRoutes=workflowBoardService?createWorkflowBoardRoutes({service:workflowBoardService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  // 상위 25% 후속 제안(기능 4): 성과 학습(publicationLearning)은 아래에서 만들어지므로 부를 때 찾는다(만들기 전에는 부르지 않는다).
  const hitFollowup=opsApprovalModules&&hitFollowupModules?createHitFollowupService({store,publicationLearning:{workspace:user=>publicationLearning.workspace(user)},clock}):null;
  // 운영 승인함 시안 캐시(GB2): 백업 · 복원과 mediaCloud가 다루는 studio-media와 섞지 않게 전용 루트에 둔다.
  // 파일은 <dataDir>/ops-approval-cache/studio-media/<uuid>.<ext>. PC가 원본을 갖고 있어 사라지면 missingMediaIds로 다시 올린다.
  const opsMediaRoot=join(store.directory,'ops-approval-cache');
  // 영업 첫 연락(12-14)은 승인 기록을 맞춘 요청만 회사 메일 중계(pulseMail)로 보낸다.
  const opsApprovalsService=opsApprovalModules?createOpsApprovalsService({store,clock,hitFollowup,
    quoteAcceptances:user=>listQuoteAcceptances({store,websiteInquiries,clock},user),mediaDirectory:join(opsMediaRoot,'studio-media'),pulseMail}):null;
  const opsApprovalRoutes=opsApprovalsService?createOpsApprovalRoutes({service:opsApprovalsService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested,
    storeDirectory:opsMediaRoot,receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia}):null;
  const rsiHealthService=rsiHealthModules?createRsiHealthService({store,clock}):null;
  const rsiHealthRoutes=rsiHealthService?createRsiHealthRoutes({service:rsiHealthService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  const originBoardService=originBoardModules?createOriginBoardService({store,clock}):null;
  const originBoardRoutes=originBoardService?createOriginBoardRoutes({service:originBoardService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  const opsCockpitService=opsCockpitModules?createOpsCockpitService({store,clock}):null;
  const opsCockpitRoutes=opsCockpitService?createOpsCockpitRoutes({service:opsCockpitService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested}):null;
  // 오늘 1분 결재판(기능 2): 네 출처를 읽기만 한다. 결정은 화면이 카드의 decide 정보대로 기존 정본 POST를 부른다.
  const quickDecisionsService=quickDecisionModules?createQuickDecisionsService({opsApprovals:opsApprovalsService,tipShares:tipShareService,collected:collectedService,rsiHealth:rsiHealthService,clock}):null;
  function adminBadgesFor(user){
    const out={};
    const read=(key,service)=>{if(!service||typeof service.badgeCount!=='function')return;try{out[key]=service.badgeCount(user);}catch(error){console.error('[workspace-summary] adminBadges',key,error?.message||error);}};
    read('opsApprovals',opsApprovalsService);
    read('tips',tipShareService);
    read('collected',collectedService);
    read('workflowBoard',workflowBoardService);
    read('rsiHealth',rsiHealthService);
    // 오리진 현황판 · 서버 조종석 배지는 보일 숫자가 있을 때만 싣는다(없으면 0으로 읽는다, 기존 다섯 배지 꼴 유지).
    const readNonZero=(key,service)=>{read(key,service);if(out[key]&&!Object.values(out[key]).some(value=>Number(value)>0))delete out[key];};
    readNonZero('originBoard',originBoardService);
    readNonZero('opsCockpit',opsCockpitService);
    return out;
  }
  const pulseMarketingRoutes=pulseMarketing?createPulseMarketingRoutes({service:pulseMarketing,salesUploads:pulseSalesUploads,serveUploadMedia:(req,res,doc,authorize)=>serveStudioMedia(req,res,store.directory,doc,authorize),body,send,session,origin,audit,isStopped:()=>lifecycle.stopRequested}):null;
  const pulseCrmRoutes=createPulseCrmRoutes({service:pulseCrm,body,send,session,origin,audit,isStopped:()=>lifecycle.stopRequested});
  // 명단 그림(조각 ③): 작업실 파일 자리(studio-media)에 두고 같은 내주기(serveStudioMedia — 버킷에서 받아 놓기 · nosniff · sandbox)를 쓴다.
  const pulsePeopleRoutes=createPulsePeopleRoutes({service:pulsePeople,body,send,session,origin,audit,isStopped:()=>lifecycle.stopRequested,media:{receive:req=>receivePeopleImage(req,store.directory),commit:upload=>commitPeopleImage(upload,store.directory),discard:upload=>discardPeopleImage(upload,store.directory),remove:name=>removePeopleImageFile(store.directory,name),serve:(req,res,doc,authorize)=>serveStudioMedia(req,res,store.directory,doc,authorize)}});
  // SHIFT 강사 명부(관리자만, 체험 막음). docs/SHIFT/강사관리와_모집공고_설계_20261218.md
  const shiftTrainers=createShiftTrainers({store,clock});
  const shiftTrainerRoutes=createShiftTrainerRoutes({service:shiftTrainers,body,send,session,origin,audit,isStopped:()=>lifecycle.stopRequested});
  const publicationLinkSchedule=options.publicationLinkSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  // Validated with the other schedule options before opening data.
  const linksRuntime=runtimeJob('links',publicationLinkSchedule,60000),performanceRuntime=runtimeJob('performance',publicationPerformanceSchedule,60000);
  const publicationReview=createPublicationReviewService({store,studio,publicationPackages,publicationLinks,clock});
  const publicationWorkflow=automationReadScope.service(createPublicationWorkflowService({store,studio,publicationInbox,publicationPackages,publicationReview,postPerformance,publicationLinks,clock}),['workspace']);
  function readPublicationWorkday(user){if(!hasWorkspaceFeature(user,'social'))return {items:[]};const data=publicationWorkflow.workspace(user);return {...data,items:[...data.items,...socialMarketing.workday(user,socialPublishing.summary(user))]};}
  const publicationLearning=automationReadScope.service(createPublicationLearningService({store,studio,publicationPackages,postPerformance,clock}),['workspace']);
  const weeklySummarySchedule=options.weeklySummarySchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof weeklySummarySchedule!=='boolean')throw httpError('주간 정리 자동 실행 설정을 확인해 주세요.');
  const weeklyRuntime=runtimeJob('weekly',weeklySummarySchedule,60000);
  const weeklySummary=createWeeklySummaryService({store,studio,postPerformance,publicationWorkflow:{workspace:readPublicationWorkday},publicationLearning,socialPublishing,clientProjects:clientProjectSources,clientWorkflow:optionalWorkspace(clientWorkflow,'clients',()=>({items:[]})),contentService:optionalWorkspace(content,'production',()=>({drafts:[]})),clock,taskSummary:(user,period)=>messenger.weeklySummaryForCompanyUser(user.id,{...period,today:new Date(Date.parse(clock())+9*3600000).toISOString().slice(0,10)})});
  let weeklySummaryError=false;
  function scanWeeklySummary(){if(lifecycle.stopRequested)return;beginRuntime(weeklyRuntime);try{const result=weeklySummary.scanDue();weeklySummaryError=false;finishRuntime(weeklyRuntime,true);return result;}catch{weeklySummaryError=true;finishRuntime(weeklyRuntime,false);}}
  function readWeeklySummary(user,options={}){const result=weeklySummary.get(user,options);return {...result,schedule:{...result.schedule,enabled:weeklySummarySchedule,serverMustStayRunning:true,status:weeklySummaryError?'error':weeklySummarySchedule?'enabled':'disabled'}};}
  const publicationAbort=new AbortController();
  const websiteInquiryReader=options.websiteInquiryReader??createGoogleFormsInquiryReader({getCredentials:()=>store.secret(WEBSITE_INQUIRY_SECRET),fetchImpl:options.websiteInquiryFetch,clock});
  const websiteInquiries=createWebsiteInquiryService({store,reader:websiteInquiryReader,origin,clock,directReady:directSalesReady,
    // Google 양식 응답: 새 응답은 분류하고 접수 확인을 보낸다. 원문이 바뀐 수정(isUpdate)은 메일 없이 다시 분류만 한다(일반 → 긴급 승격).
    // 24시간 지난 옛 응답에는 접수 확인 메일도 텔레그램 긴급 경보도 보내지 않는다(처음 연결해 모두 다시 읽을 때 몰아 보내지 않게).
    // 수정(isUpdate)으로 일반 → 긴급이 된 응답은 최근성을 수정 시각(row.updatedAt, 곧 지금)으로 본다(옛 응답의 수정이라도 긴급 경보를 막지 않는다).
    onImported:event=>csTriage&&buildWebsiteTriageEvent?csTriage.onInquiryReceived(buildWebsiteTriageEvent({...event,now:clock})):undefined,
    onErased:id=>csTriage?.onInquiryErased(id),
    onSolioReceived:id=>csTriage?.onSolioReceived(id),
    tasks:{
    options:u=>messenger.taskOptionsForCompanyUser(u.id),
    create:(u,input)=>messenger.createTaskForCompanyUser(u.id,input),
    find:(u,input)=>messenger.findTaskForCompanyUser(u.id,input),
    get:(u,input)=>messenger.taskForCompanyUser(u.id,input),
    remove:(u,input)=>messenger.removeTaskForCompanyUser(u.id,input),
  }});
  let websiteInquiryTick=null;
  function collectWebsiteInquiries(){
    if(lifecycle.stopRequested||websiteInquiryTick)return websiteInquiryTick;
    websiteInquiryTick=websiteInquiries.tick({signal:publicationAbort.signal}).catch(()=>{}).finally(()=>{websiteInquiryTick=null;});
    return websiteInquiryTick;
  }
  let publicationLinkTick=Promise.resolve();
  function scanPublicationLinks(){
    if(lifecycle.stopRequested||linksRuntime.running)return publicationLinkTick;
    beginRuntime(linksRuntime);
    publicationLinkTick=Promise.resolve().then(()=>publicationLinks.scanDue({signal:publicationAbort.signal})).then(result=>{finishRuntime(linksRuntime,true);return result;},()=>{finishRuntime(linksRuntime,false);});
    return publicationLinkTick;
  }
  let publicationTick=Promise.resolve();
  function collectPublicationPerformance(){
    if(lifecycle.stopRequested||performanceRuntime.running)return publicationTick;
    beginRuntime(performanceRuntime);
    publicationTick=Promise.resolve().then(()=>postPerformance.collectDue({signal:publicationAbort.signal})).then(result=>{finishRuntime(performanceRuntime,true);return result;},()=>{finishRuntime(performanceRuntime,false);});
    return publicationTick;
  }
  const automationHealthSchedule=options.automationHealthSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof automationHealthSchedule!=='boolean')throw httpError('자동화 상태 확인 설정을 확인해 주세요.');
  const automationHealthSource=createAutomationHealthService({store,studio,publicationPackages,publicationInbox,postPerformance,publicationLinks,publicationWorkflow,publicationLearning,clientProjects,clientWorkflow,clientDelivery,clientRights,weeklySummary,clock,runtime:()=>Object.fromEntries(Object.entries(automationRuntime).map(([id,row])=>[id,{...row,...(row.projects?{projects:Object.fromEntries(Object.entries(row.projects).map(([projectId,project])=>[projectId,{...project}]))}:{})}]))});
  const automationRead=read=>automationReadScope.run(()=>store.readScope(read)),automationHealth={get:user=>automationRead(()=>automationHealthSource.get(user)),getForNotifications:(user,ids)=>automationRead(()=>automationHealthSource.getForNotifications(user,ids))};
  const automationNotifications=createAutomationNotificationsService({store,automationHealth,clock,onChange:ids=>messenger.notifyCompanyUsers(ids)});
  const ownerAlerts=createOwnerAlertsService({store,clock,onChange:ids=>{messenger.notifyCompanyUsers(ids);notifyPulseDevices();},onInternalChange:ids=>messenger.notifyCompanyUsers(ids)});
  // 3단 고객응대관 · 동의 핸드오프(Wave 3C). 긴급 경보 글에는 접수 번호 · 분류 · 시각 · 링크만 있다.
  let csHandoffRoutes=null;
  if(csTriageHandoffModules){
    customerHandoff=createCustomerHandoffService({store,clock});
    // 접수 확인 메일은 주입한 발송기가 없으면 PULSE 메일 중계로 보낸다(중계가 꺼졌거나 구판이면 보내지 않고 상태만 남긴다).
    const csReceiptMail=options.sendCsReceiptMail??defaultCsReceiptMail(pulseMail,{store,clock});
    const csUrgentAlert=options.onCsUrgentAlert??defaultCsUrgentAlert(options.csTelegramFetch);
    csTriage=createCsTriageService({store,origin,websiteInquiries,socialInquiries,ownerAlerts,clock,handoff:customerHandoff,
      onUrgentAlert:csUrgentAlert,onInquiryAlert:csUrgentAlert,sendReceiptMail:csReceiptMail,
      deliveryHealth:()=>({receiptMail:options.sendCsReceiptMail?{mode:'custom',ready:true,reason:null}:csReceiptMail.state(),urgentTelegram:{configured:typeof csUrgentAlert==='function'}})});
    csHandoffRoutes=createCsHandoffRoutes({handoff:customerHandoff,csTriage,tracking:socialTracking,body,send,origin,clientAddress,session,customerIdentity,
      overdueToken:()=>options.csOverdueToken??process.env.SYNK_CS_OVERDUE_TOKEN??'',isStopped:()=>lifecycle.stopRequested,audit:(user,action,subject)=>audit(user,action,subject),
      // 로그인한 고객(SYNK 계정) 세션이 있을 때만 서버가 확인한 고객 값을 넘긴다. 쿠키가 없는 공개 요청은 그대로 null(무로그인 흐름 유지).
      resolveCustomerKey:async req=>{
        if(!req.headers?.cookie)return null;
        const auth=await customerIdentity.authenticate(req);
        const id=auth?.user?.id;
        return typeof id==='string'&&id?id.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,128):null;
      }});
  }
  const automationMonitor={enabled:automationHealthSchedule,lastScanAt:null,status:automationHealthSchedule?'pending':'disabled',intervalMs:60000};
  function scanAutomationHealth(){if(lifecycle.stopRequested)return;try{const result=automationNotifications.scan();automationMonitor.lastScanAt=clock();automationMonitor.status=result.failedUsers?'error':automationHealthSchedule?'enabled':'disabled';return result;}catch{automationMonitor.status='error';}}
  let automationHealthTick=null;
  function scanAutomationHealthScheduled(){
    if(lifecycle.stopRequested||automationHealthTick)return automationHealthTick;
    void collectWebsiteInquiries();
    automationHealthTick=automationNotifications.scanAsync({shouldStop:()=>lifecycle.stopRequested}).then(result=>{if(!result.cancelled){automationMonitor.lastScanAt=clock();automationMonitor.status=result.failedUsers?'error':automationHealthSchedule?'enabled':'disabled';}return result;},()=>{automationMonitor.status='error';}).finally(()=>{automationHealthTick=null;});
    return automationHealthTick;
  }
  function readAutomationHealth(user){return {...automationHealth.get(user),...(user.role==='admin'?{websiteInquiries:{...websiteInquiries.health(user),schedulerEnabled:automationHealthSchedule}}:{}),monitor:{...automationMonitor,serverMustStayRunning:true,inAppOnly:true}};}
  const workspaceProfiles=createWorkspaceAccessService({store,clock});
  const adminRoles=createAdminRoleService({store,clock,recentInteractive:row=>synkIdentity.recentInteractive(row),teamFor,ownerAlerts,onChanged:ids=>messenger.notifyCompanyUsers(ids)});
  const companyWork=createCompanyWork({store,clock});
  // PATH 상담함(AI상담_설계.md 「사람 연결」): 학생 경로 /api/path-student/*(PATH 앱 Bearer)와 직원 경로 /api/path-cases/*.
  // 설정값은 요청마다 읽는다(PATH_CASES_ENABLED · PATH_CASES_ALLOW · PATH_CASE_TICKET_KEY · ACCOUNT_LIVENESS_KEY · PATH_ACCOUNT_LIVENESS_URL · PATH_CASES_ANTHROPIC_API_KEY).
  const pathCasesEnv=options.pathCasesEnv??process.env;
  const pathCases=createPathCases({store,clock,env:pathCasesEnv,fetchImpl:options.pathCasesFetch??globalThis.fetch,
    translator:createPathCaseTranslator({store,env:pathCasesEnv,fetchImpl:options.pathCasesTranslateFetch??globalThis.fetch,clock}),
    onChange:ids=>{try{messenger.notifyCompanyUsers(ids);}catch{}},
    onUrgent:()=>{notifyPulseDevices();},
    ownerAlert:text=>ownerAlerts.record({actorId:null,action:'path-case-liveness-stopped',text})});
  const pathStudentIdentity=createPathStudentIdentity({config:options.pathStudentIdentityConfig===undefined?pathStudentIdentityConfig(pathCasesEnv):options.pathStudentIdentityConfig,fetch:options.pathStudentIdentityFetch??globalThis.fetch,now:options.pathStudentIdentityNow});
  const pathStudentRoutes=createPathStudentRoutes({pathCases,identity:pathStudentIdentity,clientAddress,stopping:()=>lifecycle.stopRequested});
  const pathCaseRoutes=createPathCaseStaffRoutes({pathCases,session,origin,body,send,audit:(user,action,subject)=>audit(user,action,subject)});
  let pathCaseTick=null;
  function scanPathCases(){
    if(lifecycle.stopRequested||pathCaseTick)return pathCaseTick;
    pathCaseTick=Promise.resolve().then(()=>{pathCases.maintain();return pathCases.liveness();}).catch(()=>{}).finally(()=>{pathCaseTick=null;});
    return pathCaseTick;
  }
  const readAdminWorkspace=createAdminWorkspace({store,clock,report:memberReportSteps,membersFor:user=>visibleMembers(store,user),channelsFor:user=>visibleChannels(user).map(channel=>safeChannel(channel,user)),workspaceProfiles});
  const readWorkspaceDirectory=createWorkspaceDirectory(store);
  const crewProfiles=createCrewProfileService({store,clock});
  const crmHub=createCrmHubService({store,clientProjects,websiteInquiries,pathCases,companyWork,pulseMail,pulseMarketing,postPerformance,opsApprovals:opsApprovalsService,clock,audit});
  crmHubHook=crmHub;
  const workspaceOps=createWorkspaceOpsService({store,crmHub,clientProjects,websiteInquiries,pathCases,companyWork,membersFor:user=>visibleMembers(store,user),channelsFor:user=>visibleChannels(user).map(channel=>safeChannel(channel,user)),readAutomationHealth,workflowBoardRead:workflowBoardService?user=>workflowBoardService.getSnapshot(user):null,rsiHealthRead:rsiHealthService?user=>rsiHealthService.view(user):null,clock,audit});
  const practiceSync=createPracticeSyncService({store,clock});
  const computerInterpretation=createComputerInterpretationService({store,clock,getEnv:options.computerAIEnv,fetchImpl:options.computerAIFetch,customerAuthorized:user=>customerIdentity.isCurrentUser(user)});
  const customerDrafts=createCustomerComputerDraft({store,clock,authorized:user=>customerIdentity.isCurrentUser(user)});
  const customerRoutes=createCustomerRoutes({identity:customerIdentity,interpretation:computerInterpretation,drafts:customerDrafts,origin,send,body,stopping:()=>lifecycle.stopRequested});
  const entryDestinations=createEntryDestinations({origin,customerIdentity,customerConfig,synkIdentity,pulseWorkspaces,readStaffSession:rawSession,
    fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,body,send:writeResponse,stopping:()=>lifecycle.stopRequested,clientAddress});
  // 솔리오 PC 앱의 사업계획서 무료 심사(결정 12-01). PC 앱 로그인 토큰만 받고, 계획서 글은 남기지 않고 횟수와 시각만 센다(solio-bizplan-review.mjs).
  const cakeInbox=createCakeInbox({store,origin,body,clientAddress,now:()=>Date.parse(clock()),stopping:()=>lifecycle.stopRequested,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested})});
  // 솔리오 요금제와 크레딧(2단계 설계). 실제 판매 설정과 시험 계정이 없으면 파는 길은 닫혀 있고, 이미 산 사람의 보기와 환불만 연다.
  const planEnv = options.solioPlanEnv ?? process.env, planNow = () => Date.parse(clock());
  // 선물 코드 소금. 복구한 DB의 열쇠가 맞지 않아 읽지 못하면 원본을 덮지 않고, 선물 코드만 닫은 채 뜬다(지갑은 소금이 없으면 CLOSED로 답한다)
  let salt = null;
  try {
    salt = store.secret('solio-gift-salt');
    if (!salt) {
      salt = randomBytes(32).toString('hex');
      store.setSecret('solio-gift-salt', salt);
    }
  } catch {
    salt = null;
    console.warn('[solio-plan] gift salt unreadable; gift codes stay closed');
  }
  const credits = createSolioCredits({ store, now: planNow, mode: planMode(planEnv) || null, salt });
  // 무료 3번을 다 쓴 계정은 앱에서 확인받아 50크레딧으로 심사를 연다(2단계 설계 9장). 크레딧은 위 지갑에서 잡고 끝낸다.
  const solioBizplanReview=createSolioBizplanReview({store,env:options.solioBizplanEnv??process.env,fetchImpl:options.solioBizplanFetch??globalThis.fetch,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    now:()=>Date.parse(clock()),body,send:writeResponse,stopping:()=>lifecycle.stopRequested,clientAddress,credits});
  const bookStore=createBookStore({store,env:options.bookStoreEnv??process.env,fetcher:options.bookStorePgFetcher??globalThis.fetch,clock});
  // 끝 알림이 오지 않은 채 기한이 지난 크레딧 심사 표를 끝낸다. 결제 쪽 1분 차례가 바깥 취소 확인까지 마친 뒤 끝으로 부른다(설계 8-10)
  const settleReviews = () => {
    try { const due = solioBizplanReview.settleDue(); if (due.failed) console.warn('[solio-review] settle failed ' + due.failed); } catch { console.warn('[solio-review] settle deferred'); }
  };
  const solioBilling = createSolioBilling({
    store, env: planEnv, fetcher: options.solioPlanFetcher ?? globalThis.fetch, now: planNow,
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => lifecycle.stopRequested }),
    body, send: writeResponse, stopping: () => lifecycle.stopRequested, clientAddress, credits, perkUntil: bookStore.perkUntil,
    // 가입 크레딧은 장면 만들기가 열린 뒤에만 준다(설계 7장). 장면은 아래에서 만들고, 이 값은 요청을 받을 때 읽는다
    giftOpen: () => solioScenes.open(),
    origins: options.solioPlanOrigins, siteUrl: options.solioPlanSiteUrl, sweep: async () => {
      settleReviews();
      runScenes();
      try { solioOrders.sweep(); } catch { console.warn('[solio-orders] sweep deferred'); }
      await options.solioPlanSweep?.();
    },
    log: event => console.warn(JSON.stringify(event)),
  });
  // 솔리오 장면(2단계 설계 9장). 사진 한 장과 움직임 하나로 30크레딧을 써서 짧은 영상을 만든다. 만드는 쪽이 이어지기 전에는 길이 닫혀 있다
  const solioScenes = createSolioScenes({ store, credits, producer: options.solioScenesProducer ?? null, now: planNow,
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => lifecycle.stopRequested }),
    body, send: writeResponse, stopping: () => lifecycle.stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  const solioOrders = createSolioOrders({ store, credits, ownerAlerts, now: planNow,
    billing: { sellable: solioBilling.sellable, discountLeft: solioBilling.discountLeft,
      useDiscount: solioBilling.useDiscount, undoDiscount: solioBilling.undoDiscount },
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => lifecycle.stopRequested }),
    body, send: writeResponse, stopping: () => lifecycle.stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  // 장면 차례. 결제 차례의 끝(8-10)과 10초 타이머가 함께 부른다. 기한이 지난 잡기는 부를 때마다 그 자리에서 끝내고,
  // 만드는 쪽에 묻는 일은 한 번에 한 차례만 돈다(도는 차례가 있으면 tick이 그 차례를 돌려준다). 멈출 때와 쉴 때는 가장 최근 차례만 기다린다
  let scenePending, sceneTurn;
  const runScenes = () => {
    // 멈추기가 시작된 뒤에는(시작에 실패해 멈출 때도) 새 장면 차례를 열지 않는다
    if (lifecycle.stopRequested || lifecycle.shutdownTask) return;
    const turn = solioScenes.tick();
    if (turn === sceneTurn) return;
    sceneTurn = turn;
    scenePending = turn.catch(() => console.warn('[solio-scenes] tick deferred')).finally(() => { if (sceneTurn === turn) scenePending = sceneTurn = undefined; });
  };
  const solioWork = createSolioWork({ store, planOf: solioBilling.planOf, env: options.solioWorkEnv ?? process.env, fetchImpl: options.solioWorkFetch ?? globalThis.fetch,
    pack: options.solioWorkPack === undefined ? sealedWorkPack : options.solioWorkPack,
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => lifecycle.stopRequested }),
    now: () => Date.parse(clock()), body, send: writeResponse, stopping: () => lifecycle.stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  // 솔리오 PC 앱의 「피드백 · 문의」. 같은 로그인 토큰 확인을 쓰고, 글은 홈페이지 문의 접수함에 줄로 들어간다(solio-feedback.mjs).
  const solioFeedback=createSolioFeedback({receive:input=>websiteInquiries.receiveSolio(input),
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    now:()=>Date.parse(clock()),body,send:writeResponse,stopping:()=>lifecycle.stopRequested,clientAddress});
  // 솔리오 「내 모티프」 2단계 서버 정본 동기화와 원격 HTTPS MCP(solio-motif-sync.mjs). 같은 로그인 토큰 확인을 쓰고, 회사 칸은 회사 계정 연결이 살아 있을 때만 연다.
  const solioMotif=createSolioMotifSync({store,origin,trialTier:options.solioMotifTrialTier,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    hasCompanyAccess:typeof options.solioMotifCompanyAccess==='function'?options.solioMotifCompanyAccess:synkUserId=>synkIdentity.hasActiveCompanyAccount(synkUserId),
    now:()=>Date.parse(clock()),send:writeResponse,stopping:()=>lifecycle.stopRequested,clientAddress});
  // 모티프 3단계(solio-motif-phase3.mjs): 웹 1길 /api/customer/motif/*(고객 SYNK ID 세션)와 솔리오 /api/native/solio/motif/phase3/*(Bearer).
  // 원장 · 삭제 저널은 solioMotif.phase3Bridge 한 관문으로만 읽고 쓴다. 외부 LLM은 SYNK_MOTIF_AI_ENABLED=1과 주소 · 열쇠 · 모델이 모두 있을 때만 켠다.
  const solioMotifPhase3=createSolioMotifPhase3?createSolioMotifPhase3({motif:solioMotif,customerIdentity,store,origin,send:writeResponse,stopping:()=>lifecycle.stopRequested,clientAddress,
    nativeIdentity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    now:()=>Date.parse(clock()),env:options.solioMotifPhase3Env??process.env,aiConfig:options.solioMotifAiConfig??null,aiFetch:options.solioMotifAiFetch??null,
    wipeGraceMs:options.solioMotifWipeGraceMs??30_000}):null;
  // SYNK 1호 도서 자체결제(홈페이지 + 솔리오 앱 공용, book-store.mjs). 값은 서버 원장만 믿고, 솔리오 서재는 같은 PC 앱 로그인 토큰 확인, 관리자는 회사 관리자 세션 + CSRF다.
  const solioStarterRoutes=createSolioStarterRoutes({store,send:writeResponse,clientAddress,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    env:options.solioStarterEnv??process.env,fetcher:options.solioStarterFetcher??globalThis.fetch,now:()=>Date.parse(clock()),stopping:()=>lifecycle.stopRequested});
  const bookStoreRoutes=createBookStoreRoutes({books:bookStore,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    staffSession:req=>session(req),origin,send:writeResponse,audit:(user,action,subject)=>audit(user,action,subject),now:()=>Date.parse(clock()),stopping:()=>lifecycle.stopRequested,clientAddress});
  // 솔리오 디자인부 공동 템플릿: 관리자 큐레이션 · PC 수집 도구 선조회(회사 관리자 세션)와 솔리오 PC 앱 고객 카탈로그(같은 PC 앱 로그인 토큰 확인).
  // SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT=1이면 이용권 확인 훅(options.solioCatalogAccess)이 없거나 실패할 때 막는다.
  const designTemplatesRoutes=designTemplatesService?createDesignTemplatesRoutes({service:designTemplatesService,body,send,session,origin,isStopped:()=>lifecycle.stopRequested,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>lifecycle.stopRequested}),
    clientAddress,env:options.solioCatalogEnv??process.env,canAccessCatalog:typeof options.solioCatalogAccess==='function'?options.solioCatalogAccess:null,now:()=>Date.parse(clock())}):null;
  // 솔리오 「사람 멘토 피드백」 1단계(12-05): 멘토 정보 · 정산 원장 · 멘토 웹. 운영자는 회사 관리자 세션, 멘토는 SYNK ID 고객 세션, 자료는 get-mentor-packet 관문 한 길(solio-mentor-ops.mjs)
  const solioMentorEnv=options.solioMentorEnv??process.env;
  const solioMentorOps=createSolioMentorOps({store,now:()=>Date.parse(clock()),gateway:createMentorGateway({env:solioMentorEnv,fetchImpl:options.solioMentorFetch??globalThis.fetch}),
    outboxSecret:()=>solioMentorEnv.SOLIO_MENTOR_OUTBOX_SECRET,staff:req=>session(req),
    adminSynkId:(_req,auth)=>synkIdentity.status(auth)?.synkUserId||null,
    origin,mentorIdentity:req=>customerIdentity.authenticate(req),
    requireMentorCsrf:(req,auth)=>customerIdentity.requireCsrf(req,auth),headers:type=>responseHeaders(type),stopping:()=>lifecycle.stopRequested});
  // PULSE 내 모델 회원 경로(판 4, /api/customer/pulse/*): 고객 SYNK ID 세션만, 스위치 myModels가 꺼져 있으면 모두 404.
  const pulseMemberRoutes=createPulseMemberRoutes({identity:customerIdentity,workspaces:pulseWorkspaces,origin,send,body,stopping:()=>lifecycle.stopRequested,clientAddress,enabled:()=>pulseFeatures.read().myModels,serveMedia:(req,res,media,authorize)=>serveStudioMedia(req,res,store.directory,media,authorize)});
  const demo=createDemoService({directory:options.demoDataDir??join(store.directory,'demo')});
  const assistant=createAssistantService({
    clock,today:()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(clock())),
    performance:assistantPerformance,directory:(req,query)=>messenger.assistantDirectory(req,query),productivity:(req,kind,query)=>messenger.productivityOverview(req,kind,query),
    canReadFeature:hasWorkspaceFeature,companyWorkday:user=>companyWork.mine(user,{includeNote:true}),
    clientWorkday:user=>hasWorkspaceFeature(user,'clients')?clientWorkflow.workspace(user):{items:[],projectGroups:[],todayItems:[],deferredItems:[],rechecks:{}},
    publicationWorkday:readPublicationWorkday,weeklySummary:user=>{requireWorkspaceFeature(user,'social');return readWeeklySummary(user);},
    automationHealth:user=>{requireWorkspaceFeature(user,'production');return readAutomationHealth(user);},
  });
  const migrationAt=clock();
  store.transaction(()=>{for(const c of store.all('channels'))seedOwnership(store,c,migrationAt);});
  // 회사 주인 문서(관리자 직접부여 설계 4절): 비어 있고 활성 관리자가 정확히 한 명이면 부팅 때 한 번 적는다. 여럿이면 적지 않고 관리자 올리기는 닫힌다.
  ensureWorkspaceOwnerAtBoot(store,{clock});
  const unfinished=run=>['queued','running'].includes(run?.status);
  for(const id of store.viewKeys('runs',unfinished)){const run=store.get('runs',id);if(unfinished(run))store.put('runs',id,{...run,status:'interrupted',finishedAt:now(),message:'서버가 다시 켜져 수집이 멈췄어요. 자동으로 다시 시도해요.'});}
  for(const channel of store.all('channels').filter(x=>x.status==='collecting'))store.put('channels',channel.id,{...channel,...planFailure({code:'COLLECTION_INTERRUPTED',retryable:true},channel,clock()),status:'error',lastError:'서버가 다시 켜져 수집이 멈췄어요. 자동으로 다시 시도해요.'});
  for(const channel of store.all('channels').filter(x=>x.recentStatus==='collecting'))store.put('channels',channel.id,{...channel,...recentFields(planFailure({code:'COLLECTION_INTERRUPTED',retryable:true},recentPolicyChannel(channel),clock())),recentStatus:'error',recentLastError:'최근 게시물 수집이 멈춰서 다시 시도해요.'});
  const quoteResponse=createQuoteResponseRoutes({origin,store,websiteInquiries,clock,body,clientAddress});

  return {
    isDesignTemplatesPath, isSolioMotifPhase3Path, content, creativeResearchEvents, researchEventAuth,
    creativeResearch, creativeResearchSync, creatorReviews, creatorSources, pulseFeatures,
    clientProjects, mediaTrash, pulsePersonas, pulseWorkspaces, deliveryFileInspector, clientDelivery,
    scanDeliveryChecks, pulseMail, pulseCapacity, pulsePeople, customerDeliveryArchive, pulseStudio,
    pulseRequests, pulseAutoReply, pulseSalesUploads, pulseOpsSettings, pulseShare, pulseMarketing,
    canCustomerSalesUpload, customerStateWithFeatures, pulseAutoReplySchedule, scanPulseAutoReplies,
    clientStartupTemplates, clientSearch, clientStartup, clientProgressUpdate, clientMaterials,
    clientReplyTemplates, clientMaterialUsage, clientRights, clientDeliveryArchive,
    deliveryArchiveActive, clientCompletionRecords, completionRecordsRenderer, completionRecordsActive,
    clientDrafts, clientWorkflow, pulseLiveEvents, notifyPulseDevices, pulseEventAuth,
    clientNotifications, pulseLive, pulseMailOpen, pulseAudit, pulseWaitlist, pulseMailSchedule,
    deviceNotifications, clientIntake, brandQuality, studio, researchProduction, publicationPackages,
    publicationInboxLocal, publicationInbox, scanPulseMail, scanPublicationInbox, postPerformance,
    socialMarketing, socialPublishMedia, socialProvider, dmRegistration, socialReview, socialPublishing,
    socialSchedule, socialAbort, metaConnections, socialDistribution, socialInboxProvider,
    socialInboxRecovery, socialReplies, socialAi, socialRecovery, socialTracking, customerHandoff,
    socialInquiries, trialFeedback, socialCapacity, socialCopyInsights, socialFollowups,
    socialWorkflows, scanSocialPublishing, publicationLinks, catalogRegistration, socialRoutes,
    socialPublicRoutes, trialFeedbackRoutes, staffStories, staffStoryRoutes, tipShareRoutes,
    collectedRoutes, workflowBoardRoutes, opsApprovalRoutes, rsiHealthRoutes, originBoardRoutes,
    opsCockpitRoutes, quickDecisionsService, adminBadgesFor, pulseMarketingRoutes, pulseCrmRoutes,
    pulsePeopleRoutes, shiftTrainerRoutes, publicationLinkSchedule, publicationReview,
    readPublicationWorkday, publicationLearning, weeklySummarySchedule, weeklySummary,
    scanWeeklySummary, readWeeklySummary, publicationAbort, websiteInquiries, collectWebsiteInquiries,
    scanPublicationLinks, collectPublicationPerformance, automationHealthSchedule, automationHealth,
    automationNotifications, ownerAlerts, csHandoffRoutes, scanAutomationHealth,
    scanAutomationHealthScheduled, readAutomationHealth, workspaceProfiles, adminRoles, companyWork,
    pathCases, pathStudentRoutes, pathCaseRoutes, scanPathCases, readAdminWorkspace,
    readWorkspaceDirectory, crewProfiles, crmHub, workspaceOps, practiceSync, computerInterpretation,
    customerRoutes, entryDestinations, cakeInbox, credits, solioBizplanReview, bookStore, solioBilling,
    solioScenes, solioOrders, runScenes, solioWork, solioFeedback, solioMotif, solioMotifPhase3,
    solioStarterRoutes, bookStoreRoutes, designTemplatesRoutes, solioMentorOps, pulseMemberRoutes, demo,
    assistant, quoteResponse,
    get scenePending() { return scenePending; },
    get websiteInquiryTick() { return websiteInquiryTick; },
    get pathCaseTick() { return pathCaseTick; },
    get socialTick() { return socialTick; },
    get socialExtras() { return socialExtras; },
    get deliveryCheckTick() { return deliveryCheckTick; },
    get automationHealthTick() { return automationHealthTick; },
    get publicationTick() { return publicationTick; },
    get publicationInboxTick() { return publicationInboxTick; },
    get publicationLinkTick() { return publicationLinkTick; },
  };
}
