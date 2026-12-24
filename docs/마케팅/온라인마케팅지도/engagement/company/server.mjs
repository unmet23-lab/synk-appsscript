import { saveMemberOrganization } from './member-organization.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { Store, VIEWED_KINDS, now, today, token, hash, publicUser, passwordMatches, passwordHashAsync } from './store.mjs';
import {createJsonCompressor,acceptsGzip,compressJsonBody} from './json-compression.mjs';
import { createClientAddress, createAttemptLimiter, reserveAttempts, createConcurrencyGuard, publicRequestError } from './request-security.mjs';
import { normalizeChannelUrl, collectChannel, createYoutubeOwnerCache, PLATFORM_CAPABILITIES } from './collectors.mjs';
// GA5: compare channel addresses after the same normalization (threads.net ↔ threads.com).
function canonicalOf(raw){if(typeof raw!=='string'||!raw.trim())return null;try{return normalizeChannelUrl(raw).canonicalUrl;}catch{return raw;}}
import { analyzeSteps, companyOverviewSteps, analyticsCsvSteps, finish, shiftDate, dateRange, METRICS, metricPoint, compareMetric, metricIndex } from '../analytics.mjs';
import { providers, createAuthorization, exchangeCode, refreshCredentials, verifyYouTubePublishingConnection, verifyThreadsConnection, threadsAuthorizationScopes, YOUTUBE_COMMENT_SCOPE, YOUTUBE_UPLOAD_SCOPE, YOUTUBE_ANALYTICS_SCOPE, YOUTUBE_READONLY_SCOPE, THREADS_READ_REPLIES_SCOPE, THREADS_COMMENTS_ONLY_MESSAGE } from './oauth.mjs';
import {createMetaConnectionService,verifyMetaConnection,verifyRenameIdentity,hasVerifiedMetaComments,metaCommentScopes,metaDataAccessExpired} from './meta-connection.mjs';
import { canReadChannel,canWriteChannel,canManageOwners,visibleMembers,seedOwnership,recordOwnershipChange,ownerAt } from './organization.mjs';
import { planFailure,shouldCollect,collectionHealth,collectionHours,recentPolicyChannel,recentNextCheckAt,shouldCollectRecent,RECENT_INTERVAL_MINUTES } from './collection-policy.mjs';
import {accountCatalog,classifiedChannel,matchAccount,facebookLegacyPublicId} from './account-catalog.mjs';
const catalogAccountIds=new Set(accountCatalog.accounts.map(a=>a.id));
import {createCatalogRegistration} from './catalog-registration.mjs';
import {createExternalObservations,externalCollectionSummary} from './external-observations.mjs';
import {createCollectionProgress,measuredApiMetrics} from './collection-progress.mjs';
import { recordsForOwnerSteps } from './ownership-report.mjs';
import { buildHypeFeed } from './hype.mjs';
import { finishInSlices, jsonSteps } from './response-slices.mjs';
import { createContentService } from './content-service.mjs';
import { createDailyTrendsService } from './daily-trends-service.mjs';
import { createCreativeResearchService,creativeResearchTime } from './creative-research.mjs';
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
import {receiveDeliveryMedia,commitDeliveryMedia,discardDeliveryMedia,serveDeliveryMedia} from './client-delivery-media.mjs';
import { createPulseStudioService } from './pulse-studio.mjs';
import { createPulseRequests, streamDraftFile, REQUEST_LIMITS } from './pulse-requests.mjs';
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
import { pulseLedger, pulseLedgerCsv } from './pulse-ledger.mjs';
import { createPulseOpsSettings } from './pulse-ops-settings.mjs';
import { createPulseCrm } from './pulse-crm.mjs';
import { createPulseCrmRoutes } from './pulse-crm-routes.mjs';
import { createPulseShare } from './pulse-share.mjs';
import { createPulseSalesUploads } from './pulse-sales-upload.mjs';
import { CASTING_MODELS } from './public/pulse-app/casting-catalog.mjs';
import { createClientIntake,discardIntakeFiles,serveIntakeFile } from './client-intake.mjs';
import { createBrandQualityService } from './brand-quality-service.mjs';
import { createStaticResponder, publicScriptAndStylePaths } from './static-response.mjs';
import { createWorkspaceBundler } from './workspace-bundle.mjs';
import { createStaticSet } from './static-set.mjs';
import { workroomGuide,workroomSource } from './workroom-guide.mjs';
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
import { buildGrowthSummary, buildGrowthSummarySteps } from './growth-summary.mjs';
import { buildGrowthHistorySteps } from './growth-history.mjs';
import { buildTeamTrends } from './team-trends.mjs';
import { buildContentLeaders } from './content-leaders.mjs';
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
import {createWorkspaceDirectory,directoryQuery} from './member-directory.mjs';
import {isWorkspaceOwner,recordWorkspaceOwner,ensureWorkspaceOwnerAtBoot,ownerFirstAdmin} from './workspace-owner.mjs';
import {parseGrantRequest,grantsError,grantMessage,GRANT_DAILY_LIMITS,GRANT_OP_LABELS,ENTITLEMENT_CHOICES,ENTITLEMENT_VIEW_ONLY,ENTITLEMENT_REVOKE_ONLY} from './admin-grants.mjs';
import {ACCESS_CODE_DAILY_LIMIT,hubError,parseMemberSearchRequest,parseMemberDetailRequest,parseAccessCodeRequest,readCompanyAdminSnapshot,readPulseInvites,enrichDirectoryRows,readLocalMemberContext} from './admin-hub.mjs';
import {parseCommunityAdminRequest,communityError,buildCommunityOverdueNotice,communityNoticeDay} from './community-moderation.mjs';
import {createAdminRoleService} from './admin-role.mjs';
import {createOwnerAlertsService} from './owner-alerts.mjs';
import {hasWorkspaceFeature,requireWorkspaceFeature,workspaceRouteFeature} from './workspace-access.mjs';
import { createAssistantService } from './assistant-service.mjs';
import { createClientWorkflowService } from './client-workflow.mjs';
import { createClientNotificationsService } from './client-notifications.mjs';
import { createPulseLiveService } from './pulse-live.mjs';
import { createCompanyDocumentChanges } from './company-document-changes.mjs';
import { createCrewProfileService } from './crew-profile-service.mjs';
import { createComputerInterpretationService } from './computer-interpretation-service.mjs';
import { receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia } from './studio-media.mjs';
import { createMediaCloud,metadataCredentials,cloudLoggingAlert,registerMediaCloud } from './studio-media-cloud.mjs';
import { createMessenger } from '../../../../../tools/company-messenger/server.mjs';
import { createWebPushService, generateVapidKeys } from '../../../../../tools/company-messenger/web-push-service.mjs';
import { resolvePlatformUrl } from '../../../../../tools/company-messenger/platform-navigation.mjs';
import { createSynkIdentity, synkIdentityConfig } from './synk-identity.mjs';
import { createCustomerIdentity, customerIdentityConfig } from './customer-identity.mjs';
import { createEntryDestinations, createNativeBearerIdentity } from './entry-destinations.mjs';
import { createQuoteResponseRoutes } from './inquiry-acceptance-routes.mjs';
import { listQuoteAcceptances } from './inquiry-acceptance.mjs';
import { createCakeInbox } from './solio-cake-inbox.mjs';
import { createSolioBizplanReview, SOLIO_BIZPLAN_REVIEW_PATH } from './solio-bizplan-review.mjs';
import { createSolioWork, SOLIO_WORK_PATH } from './solio-work.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioBilling, PAY_ID, planMode } from './solio-billing.mjs';
import { createSolioScenes, SOLIO_SCENES_PATH } from './solio-scenes.mjs';
import { createSolioOrders, SOLIO_ORDERS_PATH } from './solio-orders.mjs';
import sealedWorkPack from './solio-work-pack-data.mjs';
import { createSolioFeedback, SOLIO_FEEDBACK_PATH } from './solio-feedback.mjs';
import { createSolioMotifSync, isSolioMotifPath } from './solio-motif-sync.mjs';
import { createBookStore } from './book-store.mjs';
import { createSolioStarterRoutes } from './solio-starter.mjs';
import { createBookStoreRoutes, isBookStorePath } from './book-store-routes.mjs';
import { createSolioMentorOps, createMentorGateway } from './solio-mentor-ops.mjs';
import { createCustomerComputerDraft } from './customer-computer-draft.mjs';
import { createCustomerRoutes } from './customer-routes.mjs';

// This service also loads Domain. Wait until the interpretation runtime has
// observed its source through the static service dependency before sharing it.
const { createPracticeSyncService } = await import('./workroom-practice-sync-service.mjs');

import {loadOptionalFeature} from './optional-feature-modules.mjs';
const socialInquiriesModules=await loadOptionalFeature('socialInquiriesModules',[{file:'./social-inquiries.mjs',exports:['createSocialInquiries']}]);
const createSocialInquiries=socialInquiriesModules?.[0].createSocialInquiries;
const tipShareModules=await loadOptionalFeature('tipShareModules',[{file:'./tip-shares.mjs',exports:['createTipSharesService']},{file:'./tip-share-routes.mjs',exports:['createTipShareRoutes']},{file:'./public/tip-shares.js',kind:'asset'},{file:'./public/tip-shares.css',kind:'asset'}]);
const createTipSharesService=tipShareModules?.[0].createTipSharesService;
const createTipShareRoutes=tipShareModules?.[1].createTipShareRoutes;
// 수집 자료(2026-12-01, COLLECTED.md): PC 수집 도구가 칸마다 판을 올리고 관리자가 판단을 남긴다. 화면은 public/collected.js · collected.css.
const collectedModules=await loadOptionalFeature('collectedModules',[{file:'./collected.mjs',exports:['createCollectedService']},{file:'./collected-routes.mjs',exports:['createCollectedRoutes']},{file:'./public/collected.js',kind:'asset'},{file:'./public/collected.css',kind:'asset'}]);
const createCollectedService=collectedModules?.[0].createCollectedService;
const createCollectedRoutes=collectedModules?.[1].createCollectedRoutes;
// 솔리오 디자인부 공동 템플릿(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md · COLLECTED.md): 수집함 디자인 참고 칸의 큐레이션 원장과
// PC 수집 도구 선조회, 솔리오 PC 앱 고객 카탈로그. 수집 자료(collected.mjs)의 세션 가르기를 같은 트랜잭션에서 쓰므로 수집 자료가 있을 때만 켠다.
const designTemplateModules=await loadOptionalFeature('designTemplateModules',[{file:'./design-templates.mjs',exports:['createDesignTemplatesService']},{file:'./design-templates-routes.mjs',exports:['createDesignTemplatesRoutes','isDesignTemplatesPath']}]);
const createDesignTemplatesService=designTemplateModules?.[0].createDesignTemplatesService;
const createDesignTemplatesRoutes=designTemplateModules?.[1].createDesignTemplatesRoutes;
const isDesignTemplatesPath=designTemplateModules?.[1].isDesignTemplatesPath;
// 워크플로우 계기판(2026-12-02): PC의 통합 계기판이 마스킹 스냅샷을 올리고, 관리자가 더보기 서랍에서 본다. 화면은 public/workflow-board.js, workflow-board.css.
const workflowBoardModules=await loadOptionalFeature('workflowBoardModules',[{file:'./workflow-board.mjs',exports:['createWorkflowBoardService']},{file:'./workflow-board-routes.mjs',exports:['createWorkflowBoardRoutes']},{file:'./public/workflow-board.js',kind:'asset'},{file:'./public/workflow-board.css',kind:'asset'}]);
const createWorkflowBoardService=workflowBoardModules?.[0].createWorkflowBoardService;
const createWorkflowBoardRoutes=workflowBoardModules?.[1].createWorkflowBoardRoutes;
// 운영 승인함(2026-12-07): PC가 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 대기를 올리고 관리자가 워크스페이스에서 결정한다. 화면은 public/ops-approvals.js, ops-approvals.css.
const opsApprovalModules=await loadOptionalFeature('opsApprovalModules',[{file:'./ops-approvals.mjs',exports:['createOpsApprovalsService']},{file:'./ops-approval-routes.mjs',exports:['createOpsApprovalRoutes']},{file:'./public/ops-approvals.js',kind:'asset'},{file:'./public/ops-approvals.css',kind:'asset'}]);
const createOpsApprovalsService=opsApprovalModules?.[0].createOpsApprovalsService;
const createOpsApprovalRoutes=opsApprovalModules?.[1].createOpsApprovalRoutes;
// 시스템 건강(2026-12-02, RSI-HEALTH.md): PC 자기 개선 동기화 도구가 계기판 판을 올리고 관리자가 재설계 제안을 고른다. 화면은 public/rsi-health.js와 rsi-health.css.
const rsiHealthModules=await loadOptionalFeature('rsiHealthModules',[{file:'./rsi-health.mjs',exports:['createRsiHealthService']},{file:'./rsi-health-routes.mjs',exports:['createRsiHealthRoutes']},{file:'./public/rsi-health.js',kind:'asset'},{file:'./public/rsi-health.css',kind:'asset'}]);
const createRsiHealthService=rsiHealthModules?.[0].createRsiHealthService;
const createRsiHealthRoutes=rsiHealthModules?.[1].createRsiHealthRoutes;
// 5대 생산성(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md): 오리진 직통 지시창(기능 3), AI 연료통과 서버 조종석(기능 5),
// 오늘 1분 결재판(기능 2), 72시간 상위 25% 후속 제안(기능 4). 서버 모듈과 화면을 함께 싣는다(일부만 있으면 시작하지 않는다).
const originBoardModules=await loadOptionalFeature('originBoardModules',[{file:'./origin-board.mjs',exports:['createOriginBoardService']},{file:'./origin-board-routes.mjs',exports:['createOriginBoardRoutes']},{file:'./public/origin-command.js',kind:'asset'},{file:'./public/origin-command.css',kind:'asset'}]);
const createOriginBoardService=originBoardModules?.[0].createOriginBoardService;
const createOriginBoardRoutes=originBoardModules?.[1].createOriginBoardRoutes;
const opsCockpitModules=await loadOptionalFeature('opsCockpitModules',[{file:'./ops-cockpit.mjs',exports:['createOpsCockpitService']},{file:'./ops-cockpit-routes.mjs',exports:['createOpsCockpitRoutes']},{file:'./public/ops-cockpit.js',kind:'asset'},{file:'./public/ops-cockpit.css',kind:'asset'}]);
const createOpsCockpitService=opsCockpitModules?.[0].createOpsCockpitService;
const createOpsCockpitRoutes=opsCockpitModules?.[1].createOpsCockpitRoutes;
const quickDecisionModules=await loadOptionalFeature('quickDecisionModules',[{file:'./quick-decisions.mjs',exports:['createQuickDecisionsService']},{file:'./public/quick-decisions.js',kind:'asset'},{file:'./public/quick-decisions.css',kind:'asset'}]);
const createQuickDecisionsService=quickDecisionModules?.[0].createQuickDecisionsService;
const hitFollowupModules=await loadOptionalFeature('hitFollowupModules',[{file:'./hit-followup.mjs',exports:['createHitFollowupService']}]);
const createHitFollowupService=hitFollowupModules?.[0].createHitFollowupService;
const aiMarketModules=await loadOptionalFeature('aiMarketModules',[{file:'./ai-market-store.mjs',exports:['createAiMarketStore']},{file:'./ai-market-routes.mjs',exports:['createAiMarketRoutes']},{file:'../../../../../experiences/ai-market/index.html',kind:'asset'},{file:'../../../../../experiences/ai-market/app.mjs',kind:'asset'},{file:'../../../../../experiences/ai-market/style.css',kind:'asset'}]);
const createAiMarketStore=aiMarketModules?.[0].createAiMarketStore;
const createAiMarketRoutes=aiMarketModules?.[1].createAiMarketRoutes;
const pulseMarketingModules=await loadOptionalFeature('pulseMarketingModules',[{file:'./pulse-marketing.mjs',exports:['createPulseMarketing']},{file:'./pulse-marketing-routes.mjs',exports:['createPulseMarketingRoutes']},{file:'./public/pulse-app/marketing-view.mjs',kind:'asset'}]);
const createPulseMarketing=pulseMarketingModules?.[0].createPulseMarketing;
const createPulseMarketingRoutes=pulseMarketingModules?.[1].createPulseMarketingRoutes;
// 내 글감(11-20): 서버 둘과 화면 다섯은 따로 싣는다. 화면이 없으면 API만 돌고, 서버 없이 화면만 있거나 어느 쪽이든 일부만 있으면 시작하지 않는다.
const staffStoryModules=await loadOptionalFeature('staffStoryModules',[{file:'./staff-stories.mjs',exports:['createStaffStories']},{file:'./staff-story-routes.mjs',exports:['createStaffStoryRoutes']}]);
const staffStoryScreens=await loadOptionalFeature('staffStoryScreens',['staff-story.html','staff-story.js','staff-story.css','staff-stories.js','staff-stories.css'].map(file=>({file:'./public/'+file,kind:'asset'})));
if(staffStoryScreens&&!staffStoryModules)throw new Error('Incomplete optional feature: staffStoryScreens');
const createStaffStories=staffStoryModules?.[0].createStaffStories;
const createStaffStoryRoutes=staffStoryModules?.[1].createStaffStoryRoutes;
// 3단 고객응대관 · 동의 핸드오프(Wave 3C): 회사 서버에 아직 싣지 않은 판에서는 통째로 생략하고, 일부 파일만 있으면 시작하지 않는다.
const csTriageHandoffModules=await loadOptionalFeature('csTriageHandoffModules',[
  {file:'./cs-triage.mjs',exports:['createCsTriageService','createReceiptMailLimiter','buildWebsiteTriageEvent']},
  {file:'./customer-handoff.mjs',exports:['createCustomerHandoffService']},
  {file:'./cs-handoff-routes.mjs',exports:['createCsHandoffRoutes']},
]);
const createCsTriageService=csTriageHandoffModules?.[0].createCsTriageService;
const createReceiptMailLimiter=csTriageHandoffModules?.[0].createReceiptMailLimiter;
const buildWebsiteTriageEvent=csTriageHandoffModules?.[0].buildWebsiteTriageEvent;
const createCustomerHandoffService=csTriageHandoffModules?.[1].createCustomerHandoffService;
const createCsHandoffRoutes=csTriageHandoffModules?.[2].createCsHandoffRoutes;
// 모티프 3단계(solio-motif-phase3.mjs): 회사 서버에 아직 싣지 않은 판에서는 통째로 생략하고, 일부 파일만 있으면 시작하지 않는다.
const solioMotifPhase3Modules=await loadOptionalFeature('solioMotifPhase3Modules',[
  {file:'./solio-motif-phase3.mjs',exports:['createSolioMotifPhase3','isSolioMotifPhase3Path']},
  {file:'./public/motif/index.html',kind:'asset'},
  {file:'./public/motif/app.js',kind:'asset'},
  {file:'./public/motif/style.css',kind:'asset'},
]);
const createSolioMotifPhase3=solioMotifPhase3Modules?.[0].createSolioMotifPhase3;
const isSolioMotifPhase3Path=solioMotifPhase3Modules?.[0].isSolioMotifPhase3Path;
const STAFF_STORY_CSP="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

const here=dirname(fileURLToPath(import.meta.url));
const metricKeys=['views','likes','comments','shares','saves','reach'];
const HYPE_RECENT_MS=7*86400000,HYPE_RETENTION_MS=8*86400000;
const recentFields=value=>Object.fromEntries(Object.entries(value).map(([key,val])=>['recent'+key[0].toUpperCase()+key.slice(1),val]));
// 갱신이 실패했거나 다음 갱신을 기다리는 동안에도 아직 유효한 토큰은 그대로 쓴다. Instagram은 만료 7일 전부터 갱신하므로
// 갱신 주소의 일시 오류 한 번이 남은 며칠의 게시·수집을 막았다(10-20). 남은 시간이 여유(Instagram 1일, 그 밖 2분)보다 짧으면 지금처럼 멈춘다.
const usableToken=(platform,value,at)=>{const expires=Date.parse(value?.expiresAt||'');return Number.isFinite(expires)&&expires-Date.parse(at)>(platform==='instagram'?86400000:120000);};
// 새 연결을 확인하면 전체·최근 수집의 지난 실패와 재시도 기록을 모두 지운다. 일부만 지우면 다시 연결해도 자동 수집이 멈춰 있다(10-20).
const COLLECTION_RESET=Object.freeze({status:'ready',lastError:null,failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,...recentFields({status:'ready',failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,lastError:null})});
const safeError=message=>String(message||'처리하지 못했어요.').replace(/(?:Bearer\s+|access_token=|refresh_token=)[^\s&]+/gi,'[보호된 값]').slice(0,400);
const httpError=(message,status=400)=>Object.assign(new Error(message),{status});
function decodeSegment(raw){try{return decodeURIComponent(raw);}catch{throw httpError('요청 주소를 확인해 주세요.',400);}}
// Why stored channel credentials must not be used right now; the code lets publishers show the reason instead of a generic failure.
export function credentialHoldReason(live,channel,connectedBy){
  if(!live?.active)return ['CHANNEL_INACTIVE','이 계정이 비활성이라 연결 정보를 쓰지 않았어요. 계정을 다시 켠 뒤 시도해 주세요.'];
  if(live.collectionDisabled)return ['COLLECTION_DISABLED','이 계정의 연결이 꺼져 있어요. 계정 관리에서 다시 연결한 뒤 시도해 주세요.'];
  if((live.connectionVersion||0)!==(channel.connectionVersion||0))return ['CONNECTION_CHANGED','계정 연결이 바뀌었어요. 새 연결로 다시 시도해 주세요.'];
  if(connectedBy!==undefined&&!connectedBy?.active)return ['CONNECTION_OWNER_INACTIVE','이 계정을 연결한 사람의 회사 계정이 비활성이에요. 지금 담당자가 계정을 다시 연결해 주세요.'];
  return null;
}
const text=(value,max=200)=>String(value??'').trim().slice(0,max);
/* GA1 · GA3(merge3-r2): 광고 메일 보낸 곳 전화 검증 — 숫자 · 괄호 묶음 사이에 구분자(- . 공백) 하나씩, 맨 앞 + 하나만, 숫자 7~20자리. */
function validContactPhone(raw) {
  if (typeof raw !== 'string') return false;
  const s = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 40) return false;
  if (!/^\+?(?:\(\d{1,5}\)|\d)(?:(?:\s*[-.]\s*|\s)?(?:\(\d{1,5}\)|\d))*$/.test(s)) return false;
  if (/\([^)]*\)\s*\(/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 20;
}
const count=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
const isLocalHost=host=>['127.0.0.1','localhost','::1'].includes(host);

// 긴급 CS 경보 기본 발송: 봇 값과 받을 방이 모두 있을 때만 텔레그램으로 한 줄 보낸다. 시험 실행에서는 보내지 않는다(fetchImpl을 넘긴 시험은 그대로 본다).
// HTTP 상태(401 · 429 · 5xx)와 텔레그램 본문의 ok를 확인해 성공만 {ok:true}로 돌려준다 — 실패한 갈래는 cs-triage.mjs가 다음에 다시 보낸다.
export function defaultCsUrgentAlert(fetchImpl,env=process.env){
  const tokenValue=env.SYNK_TELEGRAM_BOT_TOKEN,chatId=env.SYNK_CS_TELEGRAM_CHAT_ID;
  if(!tokenValue||!chatId||(env.NODE_TEST_CONTEXT&&!fetchImpl))return null;
  const request=fetchImpl||globalThis.fetch;
  return async({text})=>{
    try{
      const res=await request(`https://api.telegram.org/bot${tokenValue}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:chatId,text,disable_web_page_preview:true}),signal:AbortSignal.timeout(5000)});
      if(!res?.ok)return {ok:false,status:Number(res?.status)||0};
      let body=null;try{body=await res.json();}catch{body=null;}
      return body?.ok===true?{ok:true}:{ok:false,status:Number(res.status)||200};
    }catch{return {ok:false,status:0};}
  };
}
// 고정 접수 확인 메일 기본 연결: PULSE 메일 중계(pulse-mail.mjs sendDirect)로 보낸다. 중계가 꺼져 있거나,
// 「[SYNK] 」 머리를 받는 판(capabilities 'cs-receipt')이 아직 배포되지 않았으면 보내지 않고 상태만 돌려준다.
// 중계 키는 짧은 접수 번호(6자리 해시)가 아니라 문의 id 전체로 만든다(서로 다른 문의가 같은 키로 묶이지 않게). 같은 주소 24시간 1통 · 하루 40통을 넘으면
// 보내지 않고 rate_limited만 돌려준다(접수는 그대로, 중계 하루 200통을 남용으로 다 쓰지 않게).
export function defaultCsReceiptMail(pulseMail,{store,env=process.env,clock=()=>new Date().toISOString(),limiter=createReceiptMailLimiter?createReceiptMailLimiter({store,clock}):null}={}){
  const capabilities=()=>{const value=store?.get?.('pulseMailSettings','main')?.connection?.capabilities;return Array.isArray(value)?value:[];};
  const state=()=>{
    if(!limiter)return {mode:'pulse-mail-relay',ready:false,reason:'module_unavailable'};
    if(env.NODE_TEST_CONTEXT)return {mode:'pulse-mail-relay',ready:false,reason:'test_disabled'};
    if(!pulseMail?.active?.())return {mode:'pulse-mail-relay',ready:false,reason:'relay_off'};
    if(!capabilities().includes('cs-receipt'))return {mode:'pulse-mail-relay',ready:false,reason:'relay_upgrade_needed'};
    return {mode:'pulse-mail-relay',ready:true,reason:null};
  };
  const send=async({to,subject,text,receiptNo,inquiryId})=>{
    const now=state();
    if(!now.ready)return {ok:false,mailStatus:now.reason};
    let ticket;try{ticket=limiter.reserve(to,inquiryId);}catch{return {ok:false,mailStatus:'failed'};}
    if(!ticket?.ok)return {ok:false,mailStatus:'rate_limited'};
    const rawId=typeof inquiryId==='string'&&inquiryId?inquiryId:String(receiptNo||'');
    const key=rawId.length>140?'cs-receipt:h:'+createHash('sha256').update(rawId).digest('hex'):'cs-receipt:'+rawId;
    try{
      const verdict=await pulseMail.sendDirect({key,to,subject,body:text});
      if(verdict?.kind==='sent')return {ok:true,mailStatus:'sent'};
      // 중계 응답만 유실된 unknown은 이미 나갔을 수 있으므로 상한 몫을 되돌리지 않는다.
      if(verdict?.kind!=='unknown')limiter.release(ticket);
      return {ok:false,mailStatus:verdict?.kind==='off'?'relay_off':'failed'};
    }catch{return {ok:false,mailStatus:'failed'};}
  };
  return Object.assign(send,{state});
}
export function createCompanyApp(options={}) {
  for(const key of ['legacyMapPath','legacyRecordsPath'])if(options[key]!==undefined&&(typeof options[key]!=='string'||!options[key].trim()))throw new Error(`${key}는 비어 있지 않은 파일 경로 문자열이어야 합니다.`);
  const legacyMapPath=options.legacyMapPath??join(here,'../../dashboard/src/data.json');
  const legacyRecordsPath=options.legacyRecordsPath??join(here,'../data/records.json');
  const deliveryCheckSchedule=options.deliveryCheckSchedule??(options.schedule!==false);
  if(typeof deliveryCheckSchedule!=='boolean')throw httpError('납품 파일 점검 자동 실행 설정을 확인해 주세요.');
  const backgroundJobsSetting=process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED??'1';
  if(!['0','1'].includes(backgroundJobsSetting))throw new Error('SYNK_COMPANY_BACKGROUND_JOBS_ENABLED는 0 또는 1이어야 합니다.');
  const backgroundJobsEnabled=backgroundJobsSetting==='1';
  const workroomScheduleSetting=process.env.SYNK_COMPANY_WORKROOM_SCHEDULE_ENABLED;
  if(workroomScheduleSetting!==undefined&&!['0','1'].includes(workroomScheduleSetting))throw new Error('SYNK_COMPANY_WORKROOM_SCHEDULE_ENABLED는 0 또는 1이어야 합니다.');
  const workroomScheduleEnabled=workroomScheduleSetting===undefined?backgroundJobsEnabled:workroomScheduleSetting==='1';
  const channelCollectionEnabled=options.channelCollectionEnabled??(backgroundJobsEnabled||workroomScheduleEnabled);
  if(typeof channelCollectionEnabled!=='boolean')throw httpError('채널 통계 자동 수집 설정을 확인해 주세요.');
  const publicationPerformanceSchedule=options.publicationPerformanceSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof publicationPerformanceSchedule!=='boolean')throw httpError('게시 후 성과 자동 수집 설정을 확인해 주세요.');
  // 집계가 찾은 새 공개 게시물을 24·72시간 관측에 자동 등록한다(10-20). 성과 자동 수집이 도는 서버에서만 켜고, 환경 변수 0으로 끈다.
  const performanceAutoTrackSetting=process.env.SYNK_COMPANY_PERFORMANCE_AUTO_TRACK??'1';
  if(!['0','1'].includes(performanceAutoTrackSetting))throw new Error('SYNK_COMPANY_PERFORMANCE_AUTO_TRACK는 0 또는 1이어야 합니다.');
  const performanceAutoTrack=options.performanceAutoTrack??(publicationPerformanceSchedule&&performanceAutoTrackSetting==='1');
  if(typeof performanceAutoTrack!=='boolean')throw httpError('게시물 성과 자동 등록 설정을 확인해 주세요.');
  if(options.workNotificationsEnabled!==undefined&&typeof options.workNotificationsEnabled!=='boolean')throw new Error('workNotificationsEnabled는 boolean이어야 합니다.');
  const workNotificationsSetting=options.workNotificationsEnabled??process.env.SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED??backgroundJobsSetting;
  if(![true,false,'0','1'].includes(workNotificationsSetting))throw new Error('SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED는 0 또는 1이어야 합니다.');
  const workNotificationsEnabled=workNotificationsSetting===true||workNotificationsSetting==='1';
  const clientAddress=createClientAddress(options.trustedProxyIps??process.env.SYNK_COMPANY_TRUSTED_PROXY_IPS??'');
  const port=Number(options.port??process.env.SYNK_COMPANY_PORT??4191);
  const host=options.host??process.env.SYNK_COMPANY_HOST??'127.0.0.1';
  const production=options.production===true||process.env.NODE_ENV==='production'||!isLocalHost(host);
  const originUrl=new URL(options.origin??process.env.SYNK_COMPANY_ORIGIN??`http://127.0.0.1:${port}`);
  const origin=originUrl.origin;
  const webPushSetting=options.webPushEnabled??process.env.SYNK_COMPANY_WEB_PUSH_ENABLED??'0';
  if(![true,false,'0','1'].includes(webPushSetting))throw new Error('SYNK_COMPANY_WEB_PUSH_ENABLED는 0 또는 1이어야 합니다.');
  const webPushEnabled=webPushSetting===true||webPushSetting==='1';
  if(webPushEnabled&&originUrl.protocol!=='https:')throw new Error('기기 알림에는 HTTPS 회사 주소가 필요합니다.');
  // AI 마켓은 2026-11-11 기각·얼림(결정 표). 기본은 꺼짐 — 끄면 화면·API를 열지 않고 ai_market_ 표도 만들지 않는다. 코드와 이미 있는 자료는 지우지 않는다.
  const aiMarketSetting=options.aiMarketEnabled??process.env.SYNK_AI_MARKET_ENABLED??'0';
  if(![true,false,'0','1'].includes(aiMarketSetting))throw new Error('SYNK_AI_MARKET_ENABLED는 0 또는 1이어야 합니다.');
  const aiMarketEnabled=aiMarketSetting===true||aiMarketSetting==='1';
  if(aiMarketEnabled&&!aiMarketModules)throw new Error('AI 마켓 기능 파일이 설치되지 않았습니다.');
  if(!isLocalHost(host)&&originUrl.protocol!=='https:')throw new Error('크루용 서버에는 HTTPS 회사 주소가 필요합니다.');
  if(originUrl.pathname!=='/'||originUrl.search||originUrl.hash||originUrl.username)throw new Error('회사 주소에는 경로를 넣지 마세요.');
  const platformUrl=resolvePlatformUrl(options.platformUrl===undefined?process.env.SYNK_PLATFORM_URL:options.platformUrl,{origin});
  const dataDir=options.store?.directory??options.dataDir??process.env.SYNK_COMPANY_DATA??join(here,'data');
  if(existsSync(join(dataDir,'PREPARATION_INCOMPLETE')))throw new Error('복구 검증을 마치지 않은 데이터입니다. 복구 인수 절차를 완료한 뒤 시작해 주세요.');
  if((options.requireExistingData??process.env.SYNK_COMPANY_REQUIRE_EXISTING_DATA==='1')&&['company.sqlite','encryption.key','workspace-integration.json'].some(file=>!existsSync(join(dataDir,file))))throw new Error('클라우드용 회사 데이터와 암호화 키를 먼저 복구해야 합니다. 빈 데이터로 시작하지 않습니다.');
  const store=options.store??new Store(dataDir);
  // 작업실 영상 클라우드(2026-11-16 유호님 「클라우드로 옮기기」): 읽는 자리가 이 폴더로 찾는다. 스위치 파일이 없으면 아무것도 올리지 않고, 장부가 비었으면 버킷도 부르지 않는다.
  const mediaCloudCredentials=options.mediaCloudCredentials??metadataCredentials();
  const mediaCloud=options.mediaCloud===false?null:createMediaCloud({store,credentials:mediaCloudCredentials,gcs:options.mediaCloudGcs,alert:options.mediaCloudAlert??cloudLoggingAlert({credentials:mediaCloudCredentials}),options:options.mediaCloudOptions,log:(...parts)=>console.error('[media-cloud]',...parts.slice(1))});
  if(mediaCloud)registerMediaCloud(store.directory,mediaCloud);
  const integrationFile=join(store.directory,'workspace-integration.json');
  let integrationConfig={};
  if(existsSync(integrationFile)){
    try{integrationConfig=JSON.parse(readFileSync(integrationFile,'utf8'));}catch{throw new Error('사내 앱 통합 설정을 읽을 수 없습니다.');}
  }
  const messengerDataDir=options.messengerDataDir??integrationConfig.messengerDataDir??process.env.MESSENGER_DATA_DIR??((options.dataDir||options.store)?join(store.directory,'messenger'):resolve(here,'../../../../../tools/company-messenger/data'));
  // Screen files may come from a host static set (deploy/static/README.md); server-read files never do.
  const staticSet=options.staticSet??createStaticSet({root:options.staticRoot??process.env.SYNK_COMPANY_STATIC_ROOT??'',repository:resolve(here,'../../../../..')});
  let messenger,clientNotifications,automationNotifications,socialPublishing,socialMarketing,ownerAlerts,pathCases;
  const synkIdentity=createSynkIdentity({store,origin,config:options.synkIdentityConfig===undefined?synkIdentityConfig():options.synkIdentityConfig,fetch:options.synkIdentityFetch,verifyIdentity:options.synkIdentityVerifier,now:options.synkIdentityNow,onRevoked:()=>messenger?.disconnectRevoked(),clientAddress});
  const customerConfig=options.synkCustomerIdentityConfig===undefined?customerIdentityConfig():options.synkCustomerIdentityConfig;
  const customerIdentity=createCustomerIdentity({store,origin,config:customerConfig,fetch:options.synkCustomerIdentityFetch,now:options.synkCustomerIdentityNow,clientAddress});
  const documentChanges=createCompanyDocumentChanges(store.db);
  const messengerHttpScope=new AsyncLocalStorage();
  const inMessengerHttp=fn=>messengerHttpScope.getStore()?store.readScope(fn):fn();
  messenger=createMessenger({dataDir:messengerDataDir,staticResponderFactory:createStaticResponder,publicFile:file=>staticSet.file(file),driveStorage:options.messengerDriveStorage,voice:options.messengerVoice,basePath:'/messenger',platformUrl,backgroundJobsEnabled,workNotificationsEnabled,integration:{
    origin,identityLinks:options.messengerIdentityLinks??integrationConfig.identityLinks??[],
    directoryRevision:documentChanges.directoryRevision,
    listUsers:()=>store.all('users'),listTeams:()=>store.all('teams'),workspaceName:()=>store.get('settings','company')?.companyName||'SYNK',
    notifications:{
      list:companyUserId=>inMessengerHttp(()=>{const user=store.get('users',companyUserId);return [...(hasWorkspaceFeature(user,'clients')?clientNotifications?.list(user).notifications||[]:[]),...(hasWorkspaceFeature(user,'production')?automationNotifications?.list(user).notifications||[]:[]),...(hasWorkspaceFeature(user,'social')?socialMarketing?.notifications(user,socialPublishing.summary(user))||[]:[]),...(user?.active&&ownerAlerts?ownerAlerts.list(user).notifications:[]),...(pathCases?pathCases.notifications(user):[])];}),
      read:(companyUserId,id)=>inMessengerHttp(()=>{const user=store.get('users',companyUserId);if(ownerAlerts?.owns(id))return ownerAlerts.read(user,id);if(pathCases?.owns(id))return pathCases.readAlert(user,id);requireWorkspaceFeature(user,id.startsWith('social:')?'social':id.startsWith('automation:')?'production':'clients');return id.startsWith('social:')?socialMarketing.readNotifications(user,socialPublishing.summary(user),id):id.startsWith('automation:')?automationNotifications.read(user,id):clientNotifications.read(user,id);}),
      readAll:companyUserId=>inMessengerHttp(()=>{const user=store.get('users',companyUserId);if(hasWorkspaceFeature(user,'clients'))clientNotifications.readAll(user);if(hasWorkspaceFeature(user,'production'))automationNotifications?.readAll(user);if(hasWorkspaceFeature(user,'social'))socialMarketing?.readNotifications(user,socialPublishing.summary(user));if(user?.active)ownerAlerts?.readAll(user);if(user?.active)pathCases?.readAllAlerts(user);}),
    },
    // 통화 초대는 45초만 산다(10-20). 30초 주기를 기다리지 않고 PULSE 변경과 같은 깨우기로 기기 알림을 바로 한 번 보낸다. 기기 알림이 꺼져 있으면 아무것도 하지 않는다.
    wakeDeviceNotifications:()=>notifyPulseDevices(),
    authenticate(req){const auth=session(req);if(!auth)return null;return {companyUserId:auth.user.id,role:auth.user.role,canWrite:auth.user.role!=='viewer',canManage:auth.user.role==='admin',csrfToken:auth.body.csrfToken,token:auth.hash,parentOrigin:origin};},
    resolveWorkspaceLink({companyUserId,recipientCompanyUserIds,workspaceLink,purpose}){
      const url=new URL(workspaceLink.url,origin),params=new URLSearchParams(url.hash?url.hash.slice(1):url.search),draftId=params.get('draftId');
      if(draftId)return (purpose==='restore'?content.reviewRestore:content.reviewShare)(store.get('users',companyUserId),draftId,recipientCompanyUserIds).workspaceLink;
      if(workspaceLink.kind==='content-review')throw httpError('검토할 기획을 선택해 주세요.');
      return workspaceLink;
    },
  }});
  // 메신저 구판(direct-task-service.mjs 미포함 배포판 포함)에서도 삭제 취소된 requestId의 뒤늦은 할 일 생성 자체를 410으로 차단한다.
  // UUID를 소문자로 정규화하고, company.sqlite BEGIN IMMEDIATE 거래로 생성·취소를 직렬화해 두 프로세스 경합을 막는다.
  const rawCreateTask=messenger.createTaskForCompanyUser,rawRemoveTask=messenger.removeTaskForCompanyUser;
  const inCancelTx=fn=>store.db.isTransaction?fn():store.transaction(fn);
  const normReqId=requestId=>{if(typeof requestId!=='string')return null;const norm=requestId.trim().toLowerCase();return norm||null;};
  // r6 GA4 · r2 GA3/GA5 · r3 GA1/GA2/GA9/CA1: 기동 시 전체 취소 키를 요청 경로와 동일한 normReqId로 1회 정규화 이관한다.
  // 손상 본문 행은 원본을 삭제하지 않고 그대로 보존하면서 정규 키가 없을 때만 410 차단 표식을 함께 기록해 삭제 취소 차단을 유지한다.
  const hasCancelRow=store.db.prepare("SELECT 1 FROM documents WHERE kind='directTaskCancellations' AND id=?");
  const isCancelObject=v=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
  // web-r12 GA8: 빈 객체처럼 실제 취소 기록 필드가 없는 본문은 유효한 취소 기록으로 보지 않는다
  // web-r13 GA5: cancelledAt은 실제로 파싱되는 시각일 때만 유효하다. "invalid-date" 같은 문자열은 손상 본문으로 본다
  // web-r14 GA6: Date.parse silently rolls 2026-02-30 over to March 2, so a calendar-impossible date must be rejected before parsing.
  const ISO_CANCEL_AT_RE=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
  const isValidCancelAt=v=>{
    if(typeof v==='number')return Number.isFinite(v)&&!Number.isNaN(new Date(v).getTime());
    if(typeof v!=='string')return false;
    const s=v.trim(),m=ISO_CANCEL_AT_RE.exec(s);
    if(!m)return false;
    const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),h=Number(m[4]),mi=Number(m[5]),sc=Number(m[6]),tz=m[8];
    if(mo<1||mo>12||d<1||d>31||h>23||mi>59||sc>59)return false;
    if(tz!=='Z'){const tzh=Number(tz.slice(1,3)),tzm=Number(tz.slice(4,6));if(tzh>23||tzm>59)return false;}
    const cal=new Date(Date.UTC(y,mo-1,d));
    if(cal.getUTCFullYear()!==y||cal.getUTCMonth()+1!==mo||cal.getUTCDate()!==d)return false;
    return Number.isFinite(Date.parse(s));
  };
  const isValidCancel=v=>isCancelObject(v)&&v.malformed!==true&&(isValidCancelAt(v.cancelledAt)||(v.cancelled===true&&(v.cancelledAt===undefined||v.cancelledAt===null)));
  const readCancelRow=id=>{try{return store.get('directTaskCancellations',id);}catch{return null;}};
  inCancelTx(()=>{
    if(store.get('migrations','directTaskCancellations_canonical_v1'))return;
    const rows=store.db.prepare("SELECT id, body FROM documents WHERE kind='directTaskCancellations'").all();
    let malformedPreserved=0;
    const migratedAt=new Date().toISOString();
    for(const row of rows){
      const sep=row.id.indexOf(':');
      if(sep<1)continue;
      const uid=row.id.slice(0,sep),norm=normReqId(row.id.slice(sep+1));
      if(!norm)continue;
      const canonical=`${uid}:${norm}`;
      if(canonical===row.id)continue;
      let parsed=null;
      try{parsed=JSON.parse(row.body);}catch{parsed=null;}
      // web-r11 GA5: 정규 키 본문이 null이나 비객체면 유효한 취소 기록이 없는 것으로 보고 덮어쓰며, 정규 키에 유효한 기록이 확인된 뒤에만 구 키를 지운다
      const existing=readCancelRow(canonical);
      // web-r12 GA8: 객체여도 취소 기록 필드가 없는 본문(예: {})은 손상 본문과 같이 원본을 보존하고 차단 표식만 남긴다
      if(!isValidCancel(parsed)){
        malformedPreserved++;
        console.error('[company-server] directTaskCancellations migration preserved malformed row:',row.id);
        // web-r12 GA2: 정규 키 행이 아예 없을 때만 차단 표식을 쓴다. 이미 있는 정규 키 본문(손상본 포함)은 복구 가능성을 위해 절대 덮어쓰지 않는다
        if(!hasCancelRow.get(canonical)){
          store.put('directTaskCancellations',canonical,{id:canonical,legacyId:row.id,malformed:true,migratedAt});
        }
        continue;
      }
      if(!isValidCancel(existing)){
        store.put('directTaskCancellations',canonical,{...parsed,id:canonical});
      }
      if(isValidCancel(readCancelRow(canonical))){
        store.remove('directTaskCancellations',row.id);
      }else{
        malformedPreserved++;
        console.error('[company-server] directTaskCancellations migration kept legacy row (canonical not valid):',row.id);
      }
    }
    store.put('migrations','directTaskCancellations_canonical_v1',{version:1,migratedAt,malformedPreserved});
  });
  const isTaskCancelled=(companyUserId,norm)=>Boolean(hasCancelRow.get(`${companyUserId}:${norm}`));
  messenger.removeTaskForCompanyUser=(companyUserId,input)=>inCancelTx(()=>{
    const res=rawRemoveTask(companyUserId,input);
    const norm=typeof companyUserId==='string'&&companyUserId?normReqId(input?.requestId):null;
    if(norm)store.put('directTaskCancellations',`${companyUserId}:${norm}`,{id:`${companyUserId}:${norm}`,cancelledAt:clock()});
    return res;
  });
  messenger.createTaskForCompanyUser=(companyUserId,input)=>inCancelTx(()=>{
    const norm=typeof companyUserId==='string'&&companyUserId?normReqId(input?.requestId):null;
    if(norm&&isTaskCancelled(companyUserId,norm))throw httpError('처음 등록한 업무가 지워졌거나 취소됐어요. 새 업무로 등록해 주세요.',410);
    return rawCreateTask(companyUserId,input);
  });
  const legacyPort=options.legacyMessengerPort??integrationConfig.legacyMessengerPort;
  if(legacyPort!==undefined&&(!Number.isInteger(legacyPort)||legacyPort<1||legacyPort>65535||legacyPort===port))throw new Error('이전 메신저 연결 포트를 확인해 주세요.');
  const redirectServer=legacyPort===undefined?null:createServer((req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return;}
    if(req.url==='/api/health'){const value=JSON.stringify({service:'synk-workspace-redirect',version:1});res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:value);return;}
    res.writeHead(302,{'Location':origin+'/?tab=messenger','Cache-Control':'no-store'});res.end();
  });
  // One YouTube owner-check cache for channel collection, post performance and the comment inbox (shared daily quota).
  const youtubeOwnerCache=options.youtubeOwnerCache??createYoutubeOwnerCache(),collector=options.collector??((input,credentials,collectOptions={})=>collectChannel(input,credentials,{...collectOptions,youtubeOwnerCache}));
  const inflight=new Set();let queue=Promise.resolve();let timer,starterTimer,starterPending,planTimer,planPending,sceneTimer,scenePending,sceneTurn,pushTimer,pathCaseTimer,researchSyncTimer,publicationTimer,publicationInboxTimer,publicationLinkTimer,weeklySummaryTimer,automationHealthTimer,deliveryCheckTimer,socialTimer;
  let ready=false,startTask=null,shutdownTask=null,stopRequested=false;
  const loginNow=options.loginNow??(()=>Date.now()),loginWork=createConcurrencyGuard(4);
  const loginPair=createAttemptLimiter({limit:8,windowMs:15*60000,now:loginNow});
  const loginIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const loginAccount=createAttemptLimiter({limit:50,windowMs:15*60000,now:loginNow});
  const loginGlobal=createAttemptLimiter({limit:120,windowMs:60000,maxEntries:1,now:loginNow});
  // Password-reset links (2026-10-23): an unknown or used link counts against the address like a failed login.
  const resetIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const RESET_LINK_MINUTES=60,RESET_LINK_EXPIRED='이 재설정 링크는 만료됐거나 이미 썼어요. 관리자에게 새 링크를 부탁해 주세요.';
  const pulseAttempts=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const pulseShareAttempts=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  // 내 모델 증표(판 4): 주소(IP)마다 분당 30번.
  const pulseProofIp=createAttemptLimiter({limit:30,windowMs:60000,now:loginNow});
  // 메일 코드로 다시 열기(판 4): 주소(IP)마다 한 시간에 코드 요청 10번 · 틀린 확인 20번.
  const waitlistIp=createAttemptLimiter({limit:10,windowMs:60*60000,now:loginNow});
  const mailOpenIp=createAttemptLimiter({limit:10,windowMs:60*60000,now:loginNow}),mailVerifyIp=createAttemptLimiter({limit:20,windowMs:60*60000,now:loginNow});
  // 공통 초대 조회(/api/invite/inspect): 주소(IP)마다 15분에 30번까지 틀릴 수 있다. 한 종류로 확인된 조회와 저장소 오류는 몫을 돌려받고, 틀렸거나 둘 다 맞은 조회만 남는다(메모리 카운터일 뿐 저장소에는 쓰지 않는다).
  const inviteLookupIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const INVITE_LOOKUP_REFUSED='초대를 확인하지 못했어요. 받은 링크나 코드가 맞는지, 아직 유효한지 확인해 주세요.';
  const clock=()=>options.clock?.()||now();
  const content=createContentService({store,clock,fetchImpl:options.contentFetch,isConnected:hasConnection});
  const dailyTrends=createDailyTrendsService({store,clock,collector:options.dailyTrendsCollector,fetchImpl:options.dailyTrendsFetch});
  let creativeResearchEvents;
  const researchEventAuth=new WeakMap();
  const creativeResearch=createCreativeResearchService({store,clock,fetchImpl:options.creativeResearchFetch,onChanged:()=>creativeResearchEvents?.changed()});
  const researchDrive=options.creativeResearchDrive??createDriveStorage({dataDir:messengerDataDir,fetchImpl:options.creativeResearchDriveFetch});
  const creativeResearchSync=createCreativeResearchSyncService({store,research:creativeResearch,clock,reader:options.creativeResearchReader??(async input=>{const connectionId=input.connectionId??(await researchDrive.active())?.id;const result=await researchDrive.readCreativeResearchDocument({...input,connectionId});if(input.connectionId==null&&(await researchDrive.active())?.id!==connectionId)throw Object.assign(httpError('문서를 읽는 동안 저장 계정이 변경되었습니다.',409),{code:'SYNC_AUTHORITY_CHANGED'});return result;})});
  creativeResearchEvents=createCreativeResearchEvents({resolveAccess(req){const original=researchEventAuth.get(req),latest=session(req);if(stopRequested||!original||!latest||latest.hash!==original.hash||latest.user.id!==original.userId||!['admin','manager','member','viewer'].includes(latest.user.role))return null;return {revision:creativeResearch.revision(latest.user)};},heartbeatMs:options.creativeResearchHeartbeatMs??15000,maxConnections:options.creativeResearchMaxConnections??128});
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
  const clientDelivery=automationReadScope.service(createClientDeliveryService({store,clientProjects,clock,fileInspector:deliveryFileInspector,localeOf:projectLocale}),['get']);
  let deliveryCheckTick=null;
  function scanDeliveryChecks(){
    if(stopRequested||deliveryCheckTick)return deliveryCheckTick;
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
  const customerStateWithFeatures=token=>{const state=pulseStudio.customerState(token);const canSalesUpload=canCustomerSalesUpload(state.project);return {...state,features:{...pulseFeatures.projectView(state.project?.studio?.request?.answers),...(pulseMarketing?{marketing:pulseMarketing.visible(state.project?.id)}:{}),...(canSalesUpload?{salesUpload:true}:{}),...(pulseRequests.canRead?.()?{requestRead:true}:{}),people:pulsePeople.visible()}};};
  const pulseAutoReplySchedule=options.pulseAutoReplySchedule??(workroomScheduleEnabled&&options.schedule!==false);
  let pulseAutoReplyTimer=null,pulseAutoReplySoonTimer=null;
  const scanPulseAutoReplies=()=>pulseAutoReply.tick().catch(()=>{});
  let pulseRequestTimer=null;
  // 6시간마다: 보관 기간 뒤 지우기 → 공개 의뢰서 90일 정리. 서버 시작 직후 회차는 예고만 낸다(판 4 설계 11-6 · Fable 5.2 설계 검토 P3 — 복원 직후 바로 지우지 않게).
  // 같은 회차에 문의 사진(운영 조각 8-B): 붙지 않은 채 한 시간 지난 올려 둔 사진을 거두고 커밋 뒤 파일을 지운다(서버 끝판 카본 A2).
  // 채널 명단 그림 정리(조각 ③)도 같은 6시간 예약에 싣는다 — 명단을 아무도 고치지 않아도 지우는 중인 그림의 파일이 하루 뒤 지워진다.
  const sweepPeopleMedia=async()=>{let names=[];try{names=pulsePeople.sweep();}catch{return;}const done=[];for(const name of names){try{await removePeopleImageFile(store.directory,name);done.push(name);}catch{}}if(done.length)try{pulsePeople.forgetMedia(done);}catch{}};
  // 늦춘 지우기(studio-media-trash.mjs)도 같은 회차에 나이를 쌓고 하루가 찬 파일을 지운다. 지우지 못한 파일이 있으면 로그에 남긴다(문서는 남아 다음 회차가 다시 지운다).
  const sweepMediaTrash=async()=>{const swept=await mediaTrash.sweep().catch(error=>({error}));if(swept?.error||swept?.failed>0)console.error(`SYNK_COMPANY_MEDIA_TRASH_FAILED ${swept?.error?String(swept.error?.code||swept.error?.message||swept.error).slice(0,120):`failed=${swept.failed}`}`);};
  // 도는 중인 회차는 하나만 둔다. 정상 종료는 도는 회차가 끝난 뒤 저장소를 닫는다(GPT pulse-media-trash-20261127-a GA3 — 닫힌 저장소에 지운 파일의 문서를 남기지 않게).
  let pulseSweeping=null;
  const sweepPulseMessageUploads=()=>pulseSweeping||(pulseSweeping=(async()=>{await sweepPeopleMedia();let removed=[];try{removed=pulseStudio.sweepMessageUploads();}catch{removed=[];}for(const file of removed)await pulseRequests.discardProjectFile(file).catch(()=>{});await sweepMediaTrash();})().finally(()=>{pulseSweeping=null;}));
  const retirePulseRequests=()=>pulseRequests.retireUnconfirmed().catch(()=>{}).then(sweepPulseMessageUploads);
  clientProjects.subscribeChanges(()=>{if(!pulseAutoReplyTimer||pulseAutoReplySoonTimer)return;pulseAutoReplySoonTimer=setTimeout(()=>{pulseAutoReplySoonTimer=null;void scanPulseAutoReplies();},1500);pulseAutoReplySoonTimer.unref?.();});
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
  clientNotifications=createClientNotificationsService({store,clientProjects,clientWorkflow,clock,onChange:ids=>{messenger.notifyCompanyUsers(ids);pulseLiveEvents?.changed();notifyPulseDevices();}});
  const pulseLive=createPulseLiveService({store,clientProjects,clientNotifications,documentChanges,clock,localeOf:projectLocale,onChange:()=>{pulseLiveEvents?.changed();notifyPulseDevices();}});
  /* GA3(merge3-r2): DB에 이미 남은 잘못된 연락처 전화('준비 중' 등)는 광고 메일 쪽에서 빈 값으로 본다 — sender.ready · 발송 모두 막힘. */
  const pulseMailStore=new Proxy(store,{get(target,prop,receiver){if(prop==='get')return (kind,id)=>{const row=target.get(kind,id);return kind==='settings'&&id==='company'&&row&&row.contactPhone&&!validContactPhone(row.contactPhone)?{...row,contactPhone:''}:row;};const v=Reflect.get(target,prop,receiver);return typeof v==='function'?v.bind(target):v;}});
  pulseMail=createPulseMailService({store:pulseMailStore,clock,localeOf:projectLocale,fetchImpl:options.pulseMailFetch||globalThis.fetch,notificationsFor:row=>pulseLive.customerPushNotifications(`pulse:${row.id}:${row.inviteRevision}`)});
  const pulseMailOpen=createPulseMailOpen({store,clientProjects,pulseMail,clock});
  // 공개 무료 진단(12-07 Track 1 「내 제품 광고 진단서 1장」): synk.im에서 부른다. 페이지 읽기는 pulse-audit.mjs가 SSRF를 막고, 동의한 연락처만 90일 둔다.
  const pulseAudit=createPulseAuditService({store,clock,...(options.pulseAuditFetch?{fetchPage:options.pulseAuditFetch}:{})});
  // 알림 명단(운영 조각 6-C): 대기까지 찬 동안 남긴 주소로, 자리가 나는 대로 남긴 차례로 한 통씩. 5분마다(메일 타이머와 같은 스위치).
  const pulseWaitlist=createPulseWaitlist({store,pulseMail,capacity:pulseCapacity,clock});
  let pulseWaitlistTimer=null;let pulseAuditTimer=null;
  const pulseMailSchedule=options.pulseMailSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  let pulseMailTimer=null;
  pulseLiveEvents=createCreativeResearchEvents({resolveAccess(req){
    const original=pulseEventAuth.get(req);if(stopRequested||!original)return null;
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
  notifyPulseDevices=()=>{if(!webPushEnabled||pulsePushScheduled||stopRequested)return;pulsePushScheduled=true;queueMicrotask(()=>{pulsePushScheduled=false;if(!stopRequested)void deviceNotifications.tick().catch(()=>{});});};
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
  const scanPulseMail=()=>{if(stopRequested||pulseMailRuntime.running)return;beginRuntime(pulseMailRuntime);return pulseMail.tick().then(()=>finishRuntime(pulseMailRuntime,true),()=>finishRuntime(pulseMailRuntime,false));};
  const inboxRuntime=runtimeJob('inbox',publicationInboxLocal&&(options.publicationInboxSchedule??(options.schedule!==false)),5000);
  function beginRuntime(job){job.running=true;job.lastAttemptAt=clock();}
  function finishRuntime(job,ok){job.running=false;if(ok){job.lastSuccessAt=clock();job.lastErrorAt=null;}else job.lastErrorAt=clock();}
  let publicationInboxTick=Promise.resolve();
  function scanPublicationInbox(){
    if(stopRequested||inboxRuntime.running)return publicationInboxTick;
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
  socialMarketing=createSocialMarketingService({store,studio,publicationPackages,clientProjects:clientProjectSources,performance:postPerformance,directSalesReady,clock,...options.socialMarketingOptions});
  const authorizeSocialPublish=input=>{socialProvider.assertUnique?.(input.channel);return socialPublishing.assertExecution({...input,continuation:input.continuation===true||input.phase==='media-fetch'});};
  const socialPublishMedia=createSocialPublishMedia({store,clock,origin,resolveMedia:socialMarketing.resolveMedia,authorizePublish:authorizeSocialPublish,...options.socialPublishMediaOptions});
  const socialProvider=options.socialProvider??(options.socialProviderFactory||createSocialPublishingProvider)({store,clock,getProviderConfig:providerConfig,getCredentials:credentialsFor,resolveMedia:socialMarketing.resolveMedia,issueMediaUrl:(ref,input)=>socialPublishMedia.issue(ref,input),authorizePublish:authorizeSocialPublish,allowedBaseUrls:(process.env.SYNK_SOCIAL_PROVIDER_ALLOWED_URLS||'').split(',').map(x=>x.trim()).filter(Boolean),...options.socialProviderOptions});
  const dmRegistration=createSocialDmRegistration({store,dataDir:messengerDataDir,clock,
    configuration:()=>store.secret('social-dm-talk')||{projectRef:process.env.SYNK_TALK_PROJECT_REF,serviceRoleKey:process.env.SYNK_TALK_SERVICE_ROLE_KEY},
    ...options.socialDmRegistrationOptions});
  let socialReview;
  socialPublishing=createSocialPublishingService({store,clock,provider:socialProvider,validateSource:socialMarketing.validateSource,onApproved:args=>socialReview?.recordApproval(args),validateReview:args=>socialReview?.validateReview(args),onPublished({post,variant,job,channel,actor}){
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
    const normalized=socialMarketing.validatePostInput(authorize(),row),refs=[...(normalized.media||[]),...(normalized.variants||[]).flatMap(v=>v.media||[])],assetIds=[...new Set(refs.map(ref=>ref.assetId||ref.id).filter(Boolean))];
    if(assetIds.length)await socialMarketing.prepareMedia(authorize(),assetIds,{authorize,signal});
    if(signal?.aborted)throw httpError('요청이 중단됐습니다.',409);
    return socialMarketing.validatePostInput(authorize(),normalized);
  }
  const socialWorkflows=createSocialWorkflowsService({store,publishing:socialPublishing,clock,preparePost:prepareSocialPost,validatePostInput:socialMarketing.validatePostInput});
  socialReview=createSocialReview({store,publishing:socialPublishing,resolveMedia:socialMarketing.resolveMedia,validateSource:socialMarketing.validateSource,clock,origin});
  let socialTick=Promise.resolve(),socialExtras=Promise.resolve();let socialExtrasRunning=false;
  function notifySocialChanges(){
    if(stopRequested)return;
    // SSE only invalidates the notification view; its contents are re-read with
    // each user's current permissions, including after role changes.
    messenger.notifyCompanyUsers(store.all('users').filter(user=>user.active).map(user=>user.id));
  }
  function scanSocialPublishing(){
    if(stopRequested||socialRuntime.running)return socialTick;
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
    if(stopRequested||socialExtrasRunning)return socialExtras;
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
  const externalObservations=createExternalObservations({store,clock,isConnected:hasConnection,audit});
  const collectionProgress=createCollectionProgress({store,clock,connected:hasConnection,enqueue:enqueueCollection,
    currentRun:channelId=>store.latestIn('runs','channelId',[channelId],'startedAt',5).find(r=>['queued','running'].includes(r.status)),
    record:externalObservations.record});
  const socialSimpleSources=user=>{const channels=visibleChannels(user).map(c=>safeChannel(c,user)),schedule=store.get('settings','company');return {channels,collection:collectionHealth(channels,{at:clock(),hourKst:schedule.hourKst,hoursKst:schedule.hoursKst,enabled:schedule.enabled}),performance:postPerformance.observations(user).entries};};
  const socialRoutes=createSocialRoutes({store,dmRegistration,publishing:socialPublishing,marketing:socialMarketing,provider:socialProvider,distribution:socialDistribution,inboxProvider:socialInboxProvider,inboxRecovery:socialInboxRecovery,replies:socialReplies,capacity:socialCapacity,copyInsights:socialCopyInsights,followups:socialFollowups,ai:socialAi,recovery:socialRecovery,tracking:socialTracking,inquiries:socialInquiries,workflows:socialWorkflows,review:socialReview,publicationLinks,simple:socialSimple,simpleSources:socialSimpleSources,signal:socialAbort.signal,session,origin,body,send,sendJson,isStopped:()=>stopRequested,runtime:()=>({...socialRuntime,sources:{...socialSourceRuntime},inbox:{...socialInboxRuntime},health:{...socialHealthRuntime}}),onChange:notifySocialChanges});
  const socialPublicRoutes=createSocialPublicRoutes({review:socialReview,tracking:socialTracking,inquiries:socialInquiries,body,send,origin,signal:socialAbort.signal,clientAddress,isStopped:()=>stopRequested,onReviewChange:notifySocialChanges});
  const trialFeedbackRoutes=createTrialFeedbackRoutes({service:trialFeedback,body,send,session,clientAddress,isStopped:()=>stopRequested});
  const staffStories=staffStoryModules?createStaffStories({store,origin,clock,pages:!!staffStoryScreens}):null;
  const staffStoryRoutes=staffStories?createStaffStoryRoutes({service:staffStories,body,send,session,origin,clientAddress,isStopped:()=>stopRequested}):null;
  // 공유한 게시물(11-16, TIP-SHARES.md): 관리자 화면과 PC 팁 장부 동기 도구가 쓰는 줄 묶음 · 단추 요청.
  const tipShareService=tipShareModules?createTipSharesService({store,clock}):null;
  const tipShareRoutes=tipShareService?createTipShareRoutes({service:tipShareService,body,send,session,origin,isStopped:()=>stopRequested}):null;
  // 수집 서버 토큰 설정은 이 앱이 실제로 연 저장소 폴더(store.directory)의 collected-push.json에서 읽는다. 판에 실린 토큰 해시는 운영 컨테이너 표시 둘
  // (Dockerfile과 deploy/compose.yaml의 NODE_ENV=production · SYNK_COMPANY_DATA=/data)이 모두 있고 그 저장소가 /data일 때만 쓴다(collected.mjs의 collectedPushPlace).
  // 로컬 실행기(launch.mjs)와 dataDir을 따로 준 앱은 꺼진 채로 남는다(GPT collect-server-backend GB2 · b GB1).
  const collectedService=collectedModules?createCollectedService({store,clock,push:options.collectedPush??{env:process.env,dataDir:store.directory,log:line=>console.error(line)}}):null;
  const collectedRoutes=collectedService?createCollectedRoutes({service:collectedService,body,send,session,origin,isStopped:()=>stopRequested}):null;
  const designTemplatesService=collectedService&&designTemplateModules?createDesignTemplatesService({store,collected:collectedService,clock}):null;
  const workflowBoardService=workflowBoardModules?createWorkflowBoardService({store,clock}):null;
  const workflowBoardRoutes=workflowBoardService?createWorkflowBoardRoutes({service:workflowBoardService,body,send,session,origin,isStopped:()=>stopRequested}):null;
  // 상위 25% 후속 제안(기능 4): 성과 학습(publicationLearning)은 아래에서 만들어지므로 부를 때 찾는다(만들기 전에는 부르지 않는다).
  const hitFollowup=opsApprovalModules&&hitFollowupModules?createHitFollowupService({store,publicationLearning:{workspace:user=>publicationLearning.workspace(user)},clock}):null;
  // 운영 승인함 시안 캐시(GB2): 백업 · 복원과 mediaCloud가 다루는 studio-media와 섞지 않게 전용 루트에 둔다.
  // 파일은 <dataDir>/ops-approval-cache/studio-media/<uuid>.<ext>. PC가 원본을 갖고 있어 사라지면 missingMediaIds로 다시 올린다.
  const opsMediaRoot=join(store.directory,'ops-approval-cache');
  // 영업 첫 연락(12-14)은 승인 기록을 맞춘 요청만 회사 메일 중계(pulseMail)로 보낸다.
  const opsApprovalsService=opsApprovalModules?createOpsApprovalsService({store,clock,hitFollowup,
    quoteAcceptances:user=>listQuoteAcceptances({store,websiteInquiries,clock},user),mediaDirectory:join(opsMediaRoot,'studio-media'),pulseMail}):null;
  const opsApprovalRoutes=opsApprovalsService?createOpsApprovalRoutes({service:opsApprovalsService,body,send,session,origin,isStopped:()=>stopRequested,
    storeDirectory:opsMediaRoot,receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia}):null;
  const rsiHealthService=rsiHealthModules?createRsiHealthService({store,clock}):null;
  const rsiHealthRoutes=rsiHealthService?createRsiHealthRoutes({service:rsiHealthService,body,send,session,origin,isStopped:()=>stopRequested}):null;
  const originBoardService=originBoardModules?createOriginBoardService({store,clock}):null;
  const originBoardRoutes=originBoardService?createOriginBoardRoutes({service:originBoardService,body,send,session,origin,isStopped:()=>stopRequested}):null;
  const opsCockpitService=opsCockpitModules?createOpsCockpitService({store,clock}):null;
  const opsCockpitRoutes=opsCockpitService?createOpsCockpitRoutes({service:opsCockpitService,body,send,session,origin,isStopped:()=>stopRequested}):null;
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
  const pulseMarketingRoutes=pulseMarketing?createPulseMarketingRoutes({service:pulseMarketing,salesUploads:pulseSalesUploads,serveUploadMedia:(req,res,doc,authorize)=>serveStudioMedia(req,res,store.directory,doc,authorize),body,send,session,origin,audit,isStopped:()=>stopRequested}):null;
  const pulseCrmRoutes=createPulseCrmRoutes({service:pulseCrm,body,send,session,origin,audit,isStopped:()=>stopRequested});
  // 명단 그림(조각 ③): 작업실 파일 자리(studio-media)에 두고 같은 내주기(serveStudioMedia — 버킷에서 받아 놓기 · nosniff · sandbox)를 쓴다.
  const pulsePeopleRoutes=createPulsePeopleRoutes({service:pulsePeople,body,send,session,origin,audit,isStopped:()=>stopRequested,media:{receive:req=>receivePeopleImage(req,store.directory),commit:upload=>commitPeopleImage(upload,store.directory),discard:upload=>discardPeopleImage(upload,store.directory),remove:name=>removePeopleImageFile(store.directory,name),serve:(req,res,doc,authorize)=>serveStudioMedia(req,res,store.directory,doc,authorize)}});
  // SHIFT 강사 명부(관리자만, 체험 막음). docs/SHIFT/강사관리와_모집공고_설계_20261218.md
  const shiftTrainers=createShiftTrainers({store,clock});
  const shiftTrainerRoutes=createShiftTrainerRoutes({service:shiftTrainers,body,send,session,origin,audit,isStopped:()=>stopRequested});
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
  function scanWeeklySummary(){if(stopRequested)return;beginRuntime(weeklyRuntime);try{const result=weeklySummary.scanDue();weeklySummaryError=false;finishRuntime(weeklyRuntime,true);return result;}catch{weeklySummaryError=true;finishRuntime(weeklyRuntime,false);}}
  function readWeeklySummary(user,options={}){const result=weeklySummary.get(user,options);return {...result,schedule:{...result.schedule,enabled:weeklySummarySchedule,serverMustStayRunning:true,status:weeklySummaryError?'error':weeklySummarySchedule?'enabled':'disabled'}};}
  const publicationAbort=new AbortController();
  const websiteInquiryReader=options.websiteInquiryReader??createGoogleFormsInquiryReader({getCredentials:()=>store.secret(WEBSITE_INQUIRY_SECRET),fetchImpl:options.websiteInquiryFetch,clock});
  const websiteInquiries=createWebsiteInquiryService({store,reader:websiteInquiryReader,origin,clock,directReady:directSalesReady,
    // Google 양식 응답: 새 응답은 분류하고 접수 확인을 보낸다. 원문이 바뀐 수정(isUpdate)은 메일 없이 다시 분류만 한다(일반 → 긴급 승격).
    // 24시간 지난 옛 응답에는 접수 확인 메일도 텔레그램 긴급 경보도 보내지 않는다(처음 연결해 모두 다시 읽을 때 몰아 보내지 않게).
    // 수정(isUpdate)으로 일반 → 긴급이 된 응답은 최근성을 수정 시각(row.updatedAt, 곧 지금)으로 본다(옛 응답의 수정이라도 긴급 경보를 막지 않는다).
    onImported:event=>csTriage&&buildWebsiteTriageEvent?csTriage.onInquiryReceived(buildWebsiteTriageEvent({...event,now:clock})):undefined,
    onErased:id=>csTriage?.onInquiryErased(id),
    tasks:{
    options:u=>messenger.taskOptionsForCompanyUser(u.id),
    create:(u,input)=>messenger.createTaskForCompanyUser(u.id,input),
    find:(u,input)=>messenger.findTaskForCompanyUser(u.id,input),
    get:(u,input)=>messenger.taskForCompanyUser(u.id,input),
    remove:(u,input)=>messenger.removeTaskForCompanyUser(u.id,input),
  }});
  let websiteInquiryTick=null;
  function collectWebsiteInquiries(){
    if(stopRequested||websiteInquiryTick)return websiteInquiryTick;
    websiteInquiryTick=websiteInquiries.tick({signal:publicationAbort.signal}).catch(()=>{}).finally(()=>{websiteInquiryTick=null;});
    return websiteInquiryTick;
  }
  let publicationLinkTick=Promise.resolve();
  function scanPublicationLinks(){
    if(stopRequested||linksRuntime.running)return publicationLinkTick;
    beginRuntime(linksRuntime);
    publicationLinkTick=Promise.resolve().then(()=>publicationLinks.scanDue({signal:publicationAbort.signal})).then(result=>{finishRuntime(linksRuntime,true);return result;},()=>{finishRuntime(linksRuntime,false);});
    return publicationLinkTick;
  }
  let publicationTick=Promise.resolve();
  function collectPublicationPerformance(){
    if(stopRequested||performanceRuntime.running)return publicationTick;
    beginRuntime(performanceRuntime);
    publicationTick=Promise.resolve().then(()=>postPerformance.collectDue({signal:publicationAbort.signal})).then(result=>{finishRuntime(performanceRuntime,true);return result;},()=>{finishRuntime(performanceRuntime,false);});
    return publicationTick;
  }
  const automationHealthSchedule=options.automationHealthSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof automationHealthSchedule!=='boolean')throw httpError('자동화 상태 확인 설정을 확인해 주세요.');
  const automationHealthSource=createAutomationHealthService({store,studio,publicationPackages,publicationInbox,postPerformance,publicationLinks,publicationWorkflow,publicationLearning,clientProjects,clientWorkflow,clientDelivery,clientRights,weeklySummary,clock,runtime:()=>Object.fromEntries(Object.entries(automationRuntime).map(([id,row])=>[id,{...row,...(row.projects?{projects:Object.fromEntries(Object.entries(row.projects).map(([projectId,project])=>[projectId,{...project}]))}:{})}]))});
  const automationRead=read=>automationReadScope.run(()=>store.readScope(read)),automationHealth={get:user=>automationRead(()=>automationHealthSource.get(user)),getForNotifications:(user,ids)=>automationRead(()=>automationHealthSource.getForNotifications(user,ids))};
  automationNotifications=createAutomationNotificationsService({store,automationHealth,clock,onChange:ids=>messenger.notifyCompanyUsers(ids)});
  ownerAlerts=createOwnerAlertsService({store,clock,onChange:ids=>{messenger.notifyCompanyUsers(ids);notifyPulseDevices();},onInternalChange:ids=>messenger.notifyCompanyUsers(ids)});
  // 3단 고객응대관 · 동의 핸드오프(Wave 3C). 긴급 경보 글에는 접수 번호 · 분류 · 시각 · 링크만 있다.
  let csHandoffRoutes=null;
  if(csTriageHandoffModules){
    customerHandoff=createCustomerHandoffService({store,clock});
    // 접수 확인 메일은 주입한 발송기가 없으면 PULSE 메일 중계로 보낸다(중계가 꺼졌거나 구판이면 보내지 않고 상태만 남긴다).
    const csReceiptMail=options.sendCsReceiptMail??defaultCsReceiptMail(pulseMail,{store,clock});
    const csUrgentAlert=options.onCsUrgentAlert??defaultCsUrgentAlert(options.csTelegramFetch);
    csTriage=createCsTriageService({store,origin,websiteInquiries,socialInquiries,ownerAlerts,clock,handoff:customerHandoff,
      onUrgentAlert:csUrgentAlert,sendReceiptMail:csReceiptMail,
      deliveryHealth:()=>({receiptMail:options.sendCsReceiptMail?{mode:'custom',ready:true,reason:null}:csReceiptMail.state(),urgentTelegram:{configured:typeof csUrgentAlert==='function'}})});
    csHandoffRoutes=createCsHandoffRoutes({handoff:customerHandoff,csTriage,tracking:socialTracking,body,send,origin,clientAddress,session,customerIdentity,
      overdueToken:()=>options.csOverdueToken??process.env.SYNK_CS_OVERDUE_TOKEN??'',isStopped:()=>stopRequested,audit:(user,action,subject)=>audit(user,action,subject),
      // 로그인한 고객(SYNK 계정) 세션이 있을 때만 서버가 확인한 고객 값을 넘긴다. 쿠키가 없는 공개 요청은 그대로 null(무로그인 흐름 유지).
      resolveCustomerKey:async req=>{
        if(!req.headers?.cookie)return null;
        const auth=await customerIdentity.authenticate(req);
        const id=auth?.user?.id;
        return typeof id==='string'&&id?id.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,128):null;
      }});
  }
  const automationMonitor={enabled:automationHealthSchedule,lastScanAt:null,status:automationHealthSchedule?'pending':'disabled',intervalMs:60000};
  function scanAutomationHealth(){if(stopRequested)return;try{const result=automationNotifications.scan();automationMonitor.lastScanAt=clock();automationMonitor.status=result.failedUsers?'error':automationHealthSchedule?'enabled':'disabled';return result;}catch{automationMonitor.status='error';}}
  let automationHealthTick=null;
  function scanAutomationHealthScheduled(){
    if(stopRequested||automationHealthTick)return automationHealthTick;
    void collectWebsiteInquiries();
    automationHealthTick=automationNotifications.scanAsync({shouldStop:()=>stopRequested}).then(result=>{if(!result.cancelled){automationMonitor.lastScanAt=clock();automationMonitor.status=result.failedUsers?'error':automationHealthSchedule?'enabled':'disabled';}return result;},()=>{automationMonitor.status='error';}).finally(()=>{automationHealthTick=null;});
    return automationHealthTick;
  }
  function readAutomationHealth(user){return {...automationHealth.get(user),...(user.role==='admin'?{websiteInquiries:{...websiteInquiries.health(user),schedulerEnabled:automationHealthSchedule}}:{}),monitor:{...automationMonitor,serverMustStayRunning:true,inAppOnly:true}};}
  const workspaceProfiles=createWorkspaceAccessService({store,clock});
  const adminRoles=createAdminRoleService({store,clock,recentInteractive:row=>synkIdentity.recentInteractive(row),teamFor,ownerAlerts,onChanged:ids=>messenger.notifyCompanyUsers(ids)});
  const companyWork=createCompanyWork({store,clock});
  // PATH 상담함(AI상담_설계.md 「사람 연결」): 학생 경로 /api/path-student/*(PATH 앱 Bearer)와 직원 경로 /api/path-cases/*.
  // 설정값은 요청마다 읽는다(PATH_CASES_ENABLED · PATH_CASES_ALLOW · PATH_CASE_TICKET_KEY · ACCOUNT_LIVENESS_KEY · PATH_ACCOUNT_LIVENESS_URL · PATH_CASES_ANTHROPIC_API_KEY).
  const pathCasesEnv=options.pathCasesEnv??process.env;
  pathCases=createPathCases({store,clock,env:pathCasesEnv,fetchImpl:options.pathCasesFetch??globalThis.fetch,
    translator:createPathCaseTranslator({store,env:pathCasesEnv,fetchImpl:options.pathCasesTranslateFetch??globalThis.fetch,clock}),
    onChange:ids=>{try{messenger.notifyCompanyUsers(ids);}catch{}},
    onUrgent:()=>{notifyPulseDevices();},
    ownerAlert:text=>ownerAlerts.record({actorId:null,action:'path-case-liveness-stopped',text})});
  const pathStudentIdentity=createPathStudentIdentity({config:options.pathStudentIdentityConfig===undefined?pathStudentIdentityConfig(pathCasesEnv):options.pathStudentIdentityConfig,fetch:options.pathStudentIdentityFetch??globalThis.fetch,now:options.pathStudentIdentityNow});
  const pathStudentRoutes=createPathStudentRoutes({pathCases,identity:pathStudentIdentity,clientAddress,stopping:()=>stopRequested});
  const pathCaseRoutes=createPathCaseStaffRoutes({pathCases,session,origin,body,send,audit:(user,action,subject)=>audit(user,action,subject)});
  let pathCaseTick=null;
  function scanPathCases(){
    if(stopRequested||pathCaseTick)return pathCaseTick;
    pathCaseTick=Promise.resolve().then(()=>{pathCases.maintain();return pathCases.liveness();}).catch(()=>{}).finally(()=>{pathCaseTick=null;});
    return pathCaseTick;
  }
  const readAdminWorkspace=createAdminWorkspace({store,clock,report:memberReportSteps,membersFor:user=>visibleMembers(store,user),channelsFor:user=>visibleChannels(user).map(channel=>safeChannel(channel,user)),workspaceProfiles});
  const readWorkspaceDirectory=createWorkspaceDirectory(store);
  const crewProfiles=createCrewProfileService({store,clock});
  const crmHub=createCrmHubService({store,clientProjects,websiteInquiries,pathCases,companyWork,pulseMail,pulseMarketing,postPerformance,clock,audit});
  crmHubHook=crmHub;
  const workspaceOps=createWorkspaceOpsService({store,crmHub,clientProjects,websiteInquiries,pathCases,companyWork,membersFor:user=>visibleMembers(store,user),channelsFor:user=>visibleChannels(user).map(channel=>safeChannel(channel,user)),readAutomationHealth,workflowBoardRead:workflowBoardService?user=>workflowBoardService.getSnapshot(user):null,rsiHealthRead:rsiHealthService?user=>rsiHealthService.view(user):null,clock,audit});
  const practiceSync=createPracticeSyncService({store,clock});
  const computerInterpretation=createComputerInterpretationService({store,clock,getEnv:options.computerAIEnv,fetchImpl:options.computerAIFetch,customerAuthorized:user=>customerIdentity.isCurrentUser(user)});
  const customerDrafts=createCustomerComputerDraft({store,clock,authorized:user=>customerIdentity.isCurrentUser(user)});
  const customerRoutes=createCustomerRoutes({identity:customerIdentity,interpretation:computerInterpretation,drafts:customerDrafts,origin,send,body,stopping:()=>stopRequested});
  const entryDestinations=createEntryDestinations({origin,customerIdentity,customerConfig,synkIdentity,pulseWorkspaces,readStaffSession:rawSession,
    fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,body,send:writeResponse,stopping:()=>stopRequested,clientAddress});
  // 솔리오 PC 앱의 사업계획서 무료 심사(결정 12-01). PC 앱 로그인 토큰만 받고, 계획서 글은 남기지 않고 횟수와 시각만 센다(solio-bizplan-review.mjs).
  const cakeInbox=createCakeInbox({store,origin,body,clientAddress,now:()=>Date.parse(clock()),stopping:()=>stopRequested,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested})});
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
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    now:()=>Date.parse(clock()),body,send:writeResponse,stopping:()=>stopRequested,clientAddress,credits});
  const bookStore=createBookStore({store,env:options.bookStoreEnv??process.env,fetcher:options.bookStorePgFetcher??globalThis.fetch,clock});
  // 끝 알림이 오지 않은 채 기한이 지난 크레딧 심사 표를 끝낸다. 결제 쪽 1분 차례가 바깥 취소 확인까지 마친 뒤 끝으로 부른다(설계 8-10)
  const settleReviews = () => {
    try { const due = solioBizplanReview.settleDue(); if (due.failed) console.warn('[solio-review] settle failed ' + due.failed); } catch { console.warn('[solio-review] settle deferred'); }
  };
  const solioBilling = createSolioBilling({
    store, env: planEnv, fetcher: options.solioPlanFetcher ?? globalThis.fetch, now: planNow,
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => stopRequested }),
    body, send: writeResponse, stopping: () => stopRequested, clientAddress, credits, perkUntil: bookStore.perkUntil,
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
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => stopRequested }),
    body, send: writeResponse, stopping: () => stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  const solioOrders = createSolioOrders({ store, credits, ownerAlerts, now: planNow,
    billing: { sellable: solioBilling.sellable, discountLeft: solioBilling.discountLeft,
      useDiscount: solioBilling.useDiscount, undoDiscount: solioBilling.undoDiscount },
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => stopRequested }),
    body, send: writeResponse, stopping: () => stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  // 장면 차례. 결제 차례의 끝(8-10)과 10초 타이머가 함께 부른다. 기한이 지난 잡기는 부를 때마다 그 자리에서 끝내고,
  // 만드는 쪽에 묻는 일은 한 번에 한 차례만 돈다(도는 차례가 있으면 tick이 그 차례를 돌려준다). 멈출 때와 쉴 때는 가장 최근 차례만 기다린다
  const runScenes = () => {
    // 멈추기가 시작된 뒤에는(시작에 실패해 멈출 때도) 새 장면 차례를 열지 않는다
    if (stopRequested || shutdownTask) return;
    const turn = solioScenes.tick();
    if (turn === sceneTurn) return;
    sceneTurn = turn;
    scenePending = turn.catch(() => console.warn('[solio-scenes] tick deferred')).finally(() => { if (sceneTurn === turn) scenePending = sceneTurn = undefined; });
  };
  const solioWork = createSolioWork({ store, planOf: solioBilling.planOf, env: options.solioWorkEnv ?? process.env, fetchImpl: options.solioWorkFetch ?? globalThis.fetch,
    pack: options.solioWorkPack === undefined ? sealedWorkPack : options.solioWorkPack,
    identity: createNativeBearerIdentity({ customerConfig, fetch: options.synkEntryIdentityFetch, now: options.synkCustomerIdentityNow, stopping: () => stopRequested }),
    now: () => Date.parse(clock()), body, send: writeResponse, stopping: () => stopRequested, clientAddress, log: event => console.warn(JSON.stringify(event)) });
  // 솔리오 PC 앱의 「피드백 · 문의」. 같은 로그인 토큰 확인을 쓰고, 글은 홈페이지 문의 접수함에 줄로 들어간다(solio-feedback.mjs).
  const solioFeedback=createSolioFeedback({receive:input=>websiteInquiries.receiveSolio(input),
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    now:()=>Date.parse(clock()),body,send:writeResponse,stopping:()=>stopRequested,clientAddress});
  // 솔리오 「내 모티프」 2단계 서버 정본 동기화와 원격 HTTPS MCP(solio-motif-sync.mjs). 같은 로그인 토큰 확인을 쓰고, 회사 칸은 회사 계정 연결이 살아 있을 때만 연다.
  const solioMotif=createSolioMotifSync({store,origin,trialTier:options.solioMotifTrialTier,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    hasCompanyAccess:typeof options.solioMotifCompanyAccess==='function'?options.solioMotifCompanyAccess:synkUserId=>synkIdentity.hasActiveCompanyAccount(synkUserId),
    now:()=>Date.parse(clock()),send:writeResponse,stopping:()=>stopRequested,clientAddress});
  // 모티프 3단계(solio-motif-phase3.mjs): 웹 1길 /api/customer/motif/*(고객 SYNK ID 세션)와 솔리오 /api/native/solio/motif/phase3/*(Bearer).
  // 원장 · 삭제 저널은 solioMotif.phase3Bridge 한 관문으로만 읽고 쓴다. 외부 LLM은 SYNK_MOTIF_AI_ENABLED=1과 주소 · 열쇠 · 모델이 모두 있을 때만 켠다.
  const solioMotifPhase3=createSolioMotifPhase3?createSolioMotifPhase3({motif:solioMotif,customerIdentity,store,origin,send:writeResponse,stopping:()=>stopRequested,clientAddress,
    nativeIdentity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    now:()=>Date.parse(clock()),env:options.solioMotifPhase3Env??process.env,aiConfig:options.solioMotifAiConfig??null,aiFetch:options.solioMotifAiFetch??null,
    wipeGraceMs:options.solioMotifWipeGraceMs??30_000}):null;
  // SYNK 1호 도서 자체결제(홈페이지 + 솔리오 앱 공용, book-store.mjs). 값은 서버 원장만 믿고, 솔리오 서재는 같은 PC 앱 로그인 토큰 확인, 관리자는 회사 관리자 세션 + CSRF다.
  const solioStarterRoutes=createSolioStarterRoutes({store,send:writeResponse,clientAddress,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    env:options.solioStarterEnv??process.env,fetcher:options.solioStarterFetcher??globalThis.fetch,now:()=>Date.parse(clock()),stopping:()=>stopRequested});
  const bookStoreRoutes=createBookStoreRoutes({books:bookStore,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    staffSession:req=>session(req),origin,send:writeResponse,audit:(user,action,subject)=>audit(user,action,subject),now:()=>Date.parse(clock()),stopping:()=>stopRequested,clientAddress});
  // 솔리오 디자인부 공동 템플릿: 관리자 큐레이션 · PC 수집 도구 선조회(회사 관리자 세션)와 솔리오 PC 앱 고객 카탈로그(같은 PC 앱 로그인 토큰 확인).
  // SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT=1이면 이용권 확인 훅(options.solioCatalogAccess)이 없거나 실패할 때 막는다.
  const designTemplatesRoutes=designTemplatesService?createDesignTemplatesRoutes({service:designTemplatesService,body,send,session,origin,isStopped:()=>stopRequested,
    identity:createNativeBearerIdentity({customerConfig,fetch:options.synkEntryIdentityFetch,now:options.synkCustomerIdentityNow,stopping:()=>stopRequested}),
    clientAddress,env:options.solioCatalogEnv??process.env,canAccessCatalog:typeof options.solioCatalogAccess==='function'?options.solioCatalogAccess:null,now:()=>Date.parse(clock())}):null;
  // 솔리오 「사람 멘토 피드백」 1단계(12-05): 멘토 정보 · 정산 원장 · 멘토 웹. 운영자는 회사 관리자 세션, 멘토는 SYNK ID 고객 세션, 자료는 get-mentor-packet 관문 한 길(solio-mentor-ops.mjs)
  const solioMentorEnv=options.solioMentorEnv??process.env;
  const solioMentorOps=createSolioMentorOps({store,now:()=>Date.parse(clock()),gateway:createMentorGateway({env:solioMentorEnv,fetchImpl:options.solioMentorFetch??globalThis.fetch}),
    outboxSecret:()=>solioMentorEnv.SOLIO_MENTOR_OUTBOX_SECRET,staff:req=>session(req),
    adminSynkId:(_req,auth)=>synkIdentity.status(auth)?.synkUserId||null,
    origin,mentorIdentity:req=>customerIdentity.authenticate(req),
    requireMentorCsrf:(req,auth)=>customerIdentity.requireCsrf(req,auth),headers:type=>responseHeaders(type),stopping:()=>stopRequested});
  const aiMarketRoutes=aiMarketEnabled?createAiMarketRoutes({identity:customerIdentity,market:createAiMarketStore({store,now:clock}),origin,send,body,stopping:()=>stopRequested,clientAddress}):null;
  // PULSE 내 모델 회원 경로(판 4, /api/customer/pulse/*): 고객 SYNK ID 세션만, 스위치 myModels가 꺼져 있으면 모두 404.
  const pulseMemberRoutes=createPulseMemberRoutes({identity:customerIdentity,workspaces:pulseWorkspaces,origin,send,body,stopping:()=>stopRequested,clientAddress,enabled:()=>pulseFeatures.read().myModels,serveMedia:(req,res,media,authorize)=>serveStudioMedia(req,res,store.directory,media,authorize)});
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
  function pending(c){const h=c.pendingHandoffId&&store.get('handoffs',c.pendingHandoffId);return h?.status==='awaiting-connection'?h:null;}
  function incoming(user,c){return !!pending(c)?.toOwnerIds.includes(user.id);}
  function visibleChannels(user) {if(!hasWorkspaceFeature(user,'pages'))return [];return store.all('channels').filter(c=>canReadChannel(user,c)||incoming(user,c));}
  function channelFor(user,id,mode='read') {const c=store.get('channels',id);const allowed=c&&(mode==='write'?canWriteChannel(user,c):mode==='connect'?(user.role!=='viewer'&&(canWriteChannel(user,c)||incoming(user,c))):canReadChannel(user,c)||incoming(user,c));if(!allowed)throw httpError('채널을 찾지 못했어요. 새로고침해 주세요.',404);return c;}
  function admin(user) {if(user.role!=='admin')throw httpError('관리자만 바꿀 수 있어요.',403);}
  const inFlightCodeIssues=new Map();
  const acquireCodeIssueSlot=(userId,requestId)=>{
    let map=inFlightCodeIssues.get(userId);
    if(!map){map=new Map();inFlightCodeIssues.set(userId,map);}
    map.set(requestId,(map.get(requestId)||0)+1);
    let released=false;
    return ()=>{
      if(released)return;
      released=true;
      const prev=map.get(requestId)||0;
      if(prev<=1)map.delete(requestId);
      else map.set(requestId,prev-1);
      if(!map.size&&inFlightCodeIssues.get(userId)===map)inFlightCodeIssues.delete(userId);
    };
  };
  const pendingCodeIssuesToday=(userId,excludeRequestId)=>{
    const since=Date.parse(clock())-86400_000,seen=new Set();
    for(const row of store.all('audit')){
      if(row.userId===userId&&row.action==='admin-access-code-issue'&&row.outcome==='ok'&&row.requestId&&row.requestId!==excludeRequestId&&Date.parse(row.at)>since)seen.add(row.requestId);
    }
    const active=inFlightCodeIssues.get(userId);
    if(active){
      for(const [id,count] of active.entries()){
        if(count>0&&id!==excludeRequestId)seen.add(id);
      }
    }
    return seen.size;
  };
  function audit(user,action,subject,details={}) {const id=randomUUID();store.put('audit',id,{id,userId:user.id,action,subject,...details,at:clock()});}
  // 이용 권한 쓰기의 회사 쪽 기록(관리자 직접부여 설계 4절). 하루 상한은 중앙처럼 같은 사람의 같은 op에서 실제로 바뀐(applied) 건을 요청 번호로 센다.
  function grantWritesToday(userId,op,requestId){const since=Date.parse(clock())-86400000,seen=new Set();for(const row of store.all('audit'))if(row.action==='synk-grant'&&row.userId===userId&&row.op===op&&row.result==='ok'&&row.outcome==='applied'&&row.requestId!==requestId&&Date.parse(row.at)>since)seen.add(row.requestId);return seen.size;}
  // 회사 주인 알림 글. 사람 이름은 제어 · 방향 글자를 빼고 40자로 줄인다. 거절은 내부 코드 대신 첫 문장의 한국어 까닭을 쓴다.
  function grantAlertName(value,fallback){const text=String(value||'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim();return !text?fallback:text.length>40?text.slice(0,39)+'…':text;}
  function grantAlertText(actor,request,code,result){
    const label=GRANT_OP_LABELS[request.op],payload=request.payload,name=grantAlertName(actor.name,'관리자');
    const choice=payload.capability&&[...ENTITLEMENT_CHOICES,...ENTITLEMENT_REVOKE_ONLY].find(row=>row.product===payload.product&&row.capability===payload.capability);
    const detail=payload.capability?' ('+(choice?choice.label:grantAlertName(payload.product+'.'+payload.capability,'이용 권한'))+')':'';
    if(code==='GRANTS_UNAVAILABLE'||code==='GRANTS_UNCONFIRMED')return name+' 님의 '+label+' 요청은 결과를 확인하지 못했어요'+detail+'. 이미 반영됐을 수도 있어요.';
    if(code!=='ok')return name+' 님의 '+label+' 요청이 거절됐어요'+detail+'. 까닭: '+(grantMessage(code,null,request.op).match(/^[^.]*\./)?.[0]||grantMessage(code,null,request.op));
    return result?.outcome==='duplicate'?name+' 님이 관리자 화면에서 '+label+'를 눌렀지만 이미 되어 있었어요'+detail+'.':name+' 님이 관리자 화면에서 '+label+'를 했어요'+detail+'.';
  }
  function recordGrantWrite(actor,request,code,result){
    const requestId=request.payload.requestId;
    // 한 요청 번호의 같은 결과는 한 번만 남긴다. 응답을 놓친(503) 쓰기를 같은 번호로 다시 보내 중앙이 replayed로 답하면 그때 처음 성공 줄과 알림을 남긴다.
    if(store.all('audit').some(row=>row.action==='synk-grant'&&row.requestId===requestId&&row.result===code))return;
    const payload=request.payload,targets={synkUserId:payload.synkUserId||null,entitlement:payload.capability?payload.product+'.'+payload.capability:null};
    audit(actor,'synk-grant',targets.synkUserId||'',{op:request.op,requestId,targets,result:code,outcome:result?.outcome||null,change:result?.change||null});
    ownerAlerts.record({actorId:actor.id,action:'synk-grant',text:grantAlertText(actor,request,code,result)});
  }
  // 커뮤니티 신고 처리의 회사 쪽 기록(커뮤니티 · 사람 멘토 설계 1.3절 감사 기록). 원문 · 사유 글은 적지 않고 무엇을 어디에 했는지와 결과만 남긴다.
  // 정본 감사 기록은 Supabase community_audit이다. 이 줄은 회사 관리자 화면에서 누가 눌렀는지를 회사 쪽에서도 따라가기 위한 것이다.
  function recordCommunityWrite(actor,request,code,result){
    try{
      const p=request.payload;
      audit(actor,'community-moderation',p.targetId||p.memberId||p.appealId||p.bountyId||p.targetUserId||'',{op:request.op,targetType:p.targetType||null,level:p.level||null,decision:p.decision||null,outcome:p.outcome||p.bountyOutcome||null,bountyOutcome:p.bountyOutcome||null,winnerCommentId:p.winnerCommentId||null,bountySettled:result?.bountySettled||null,delta:Number.isInteger(p.delta)?p.delta:null,bucket:p.bucket||null,frozen:typeof p.frozen==='boolean'?p.frozen:null,badge:p.badge||null,enabled:typeof p.enabled==='boolean'?p.enabled:null,requestId:p.requestId||null,takedownReason:request.op==='takedown_pii'?p.reason:null,result:code,bodySha256:result?.bodySha256||null,purgedAt:result?.purgedAt||null,alreadyPurged:result?.alreadyPurged===true?true:null,restored:typeof result?.restored==='boolean'?result.restored:null});
    }catch{/* 회사 쪽 기록이 실패해도 운영자 함수의 결과와 정본 감사 기록은 그대로다. */}
  }
  // 72시간 넘은 신고 아침 알림: 관리자가 SYNK ID로 대기열을 읽은 그날(한국 시간) 처음 한 번만 회사 주인 알림에 올린다.
  // 회사 서버는 비밀키 없이 관리자 본인 토큰으로만 읽으므로, 요약이 없거나 오류면 아무것도 하지 않고 기존 알림은 그대로 둔다.
  // 알림 줄을 실제로 남겼거나(또는 그날 이미 남아 있으면) notice를, 0건이거나 기록하지 못했으면 null을 돌려준다(GB8: 부르는 쪽이 재시도를 가린다).
  // 서버가 멈추는 중(stopRequested)에는 새 알림을 남기지 않는다(GB7).
  function noteCommunityOverdue(summary){
    try{
      const notice=buildCommunityOverdueNotice(summary,{now:Date.parse(clock())});if(!notice)return null;
      const today=communityNoticeDay(clock());if(!today)return null;
      if(store.all('ownerAlerts').some(row=>row.action==='community-overdue'&&communityNoticeDay(row.createdAt)===today))return notice;
      if(stopRequested)return null;
      return ownerAlerts.record({actorId:null,action:'community-overdue',text:notice.text})?notice:null;
    }catch{return null;}
  }
  // 72시간 넘은 신고 아침 점검: 관리자가 화면을 열지 않아도 한국 시간 아침 9시 뒤 하루 한 번 요약을 읽어 회사 주인 알림에 올린다.
  // 읽을 길은 둘이다. ① 관리자 SYNK ID 세션(본인 토큰). 쉬는 세션도 중앙에 한 번 다시 묻고, 만료됐으면 저장된 갱신 토큰으로 한 번 갱신해 쓴다(communityOverdueSessions).
  // ② 그런 세션으로 읽지 못했을 때 COMMUNITY_OVERDUE_CHECK_TOKEN(선택).
  // 둘 다 없거나 SYNK ID 연결이 설정 전이면 조용히 건너뛴다. 읽기에 성공한 날은 다시 부르지 않고, 실패하면 다음 점검(10분 뒤)에 다시 해 본다.
  const communityOverdueSchedule=options.communityOverdueSchedule??(options.schedule!==false);
  const communityOverdueToken=()=>{const value=options.communityOverdueCheckToken??process.env.COMMUNITY_OVERDUE_CHECK_TOKEN;return typeof value==='string'&&value.trim()?value.trim():null;};
  const COMMUNITY_OVERDUE_HOUR_KST=9,COMMUNITY_OVERDUE_INTERVAL_MS=10*60_000;
  let communityOverdueTimer=null,communityOverdueTick=null,communityOverdueCheckedDay=null,communityOverdueLastAttemptAt=-Infinity;
  function tickCommunityOverdueScheduled(){
    const now=Date.parse(clock());
    if(Number.isFinite(now)&&now>=communityOverdueLastAttemptAt&&now-communityOverdueLastAttemptAt<COMMUNITY_OVERDUE_INTERVAL_MS)return Promise.resolve({skipped:'throttled'});
    if(Number.isFinite(now))communityOverdueLastAttemptAt=now;
    return scanCommunityOverdue();
  }
  function scanCommunityOverdue(at=clock()){
    if(communityOverdueTick)return communityOverdueTick;
    if(stopRequested)return Promise.resolve({skipped:'stopping'});
    communityOverdueTick=(async()=>{
      const stamp=Date.parse(at),today=communityNoticeDay(at);
      if(!today||!Number.isFinite(stamp))return {skipped:'clock'};
      if(new Date(stamp+9*3600_000).getUTCHours()<COMMUNITY_OVERDUE_HOUR_KST)return {skipped:'before-morning'};
      if(communityOverdueCheckedDay===today)return {skipped:'checked'};
      if(store.all('ownerAlerts').some(row=>row.action==='community-overdue'&&communityNoticeDay(row.createdAt)===today)){communityOverdueCheckedDay=today;return {skipped:'already-noted'};}
      const rows=typeof synkIdentity.communityOverdueSessions==='function'?await synkIdentity.communityOverdueSessions().catch(()=>[]):typeof synkIdentity.communityAdminSessions==='function'?synkIdentity.communityAdminSessions():[];
      const token=communityOverdueToken();
      if(!rows.length&&!token)return {skipped:'no-session'};
      let result=null;
      for(const row of rows){try{result=await synkIdentity.callCommunityAdmin(row,'community-moderate',{action:'overdue_summary'},'overdue_summary');break;}catch{result=null;}}
      if(!result&&token){try{result=await synkIdentity.readCommunityOverdueWithToken(token);}catch{result=null;}}
      if(!result)return {skipped:'unavailable'};
      if(stopRequested)return {skipped:'stopping'};
      // 밀린 신고가 0건이면 그날 점검은 끝이다. 밀린 신고가 있으면 알림 줄을 실제로 남긴 뒤에만 끝으로 적고, 기록이 실패하면 다음 틱(10분 뒤)에 다시 한다(GB8).
      if(!buildCommunityOverdueNotice(result.summary,{now:Date.parse(clock())})){communityOverdueCheckedDay=today;return {checked:true,notice:null};}
      const notice=noteCommunityOverdue(result.summary);
      if(!notice)return {skipped:stopRequested?'stopping':'record-failed'};
      communityOverdueCheckedDay=today;
      return {checked:true,notice};
    })().catch(()=>({skipped:'error'})).finally(()=>{communityOverdueTick=null;});
    return communityOverdueTick;
  }
  function teamFor(id){if(!id)return null;const team=store.get('teams',id);if(!team?.active)throw httpError('운영 중인 팀을 골라 주세요.');return team;}
  // manageAdmins: 다른 직원을 관리자로 올리고 내릴 수 있는 회사 주인에게만 true다. 화면은 role로 짐작하지 않는다.
  function permissions(user){return {manageOrganization:user.role==='admin',manageTeam:['admin','manager'].includes(user.role),readOnly:user.role==='viewer',manageAdmins:isWorkspaceOwner(store,user)};}
  function connection(c) {return store.secret('channel:'+c.id);}
  function providerConfig(platform) {return {...store.secret('provider:'+platform),redirectUri:origin+`/api/oauth/${platform}/callback`};}
  function publicYouTubeReader(c){if(c.platform!=='youtube'||c.collectionDisabled||c.active===false)return null;const reader=store.secret('collection:youtube-public');return reader?.accessToken&&reader.refreshToken&&reader.clientId&&reader.clientSecret&&Array.isArray(reader.channelIds)&&reader.channelIds.includes(c.id)&&store.get('users',reader.connectedBy)?.active?reader:null;}
  function hasConnection(c) {return !c.collectionDisabled&&(!!connection(c)?.accessToken||(c.platform==='youtube'&&!!(connection(c)?.apiKey||providerConfig(c.platform).apiKey||publicYouTubeReader(c))));}
  function disconnectChannel(c){store.transaction(()=>{const handoff=pending(c);if(handoff)store.put('handoffs',handoff.id,{...handoff,status:'cancelled',cancelledAt:clock(),reasonClosed:'connection-disconnected'});store.deleteSecret('channel:'+c.id);const ids=new Set(store.all('posts').filter(p=>p.channelId===c.id).map(p=>p.id));for(const kind of ['snapshots','channelSnapshots','posts','hypeObservations'])for(const row of store.all(kind))if(row.source?.startsWith('api:')&&(row.channelId===c.id||ids.has(row.postId)))store.remove(kind,row.id);store.put('channels',c.id,{...c,pendingHandoffId:null,status:'not-connected',lastCollectedAt:null,recentStatus:'not-connected',recentLastCollectedAt:null,collectionDisabled:true,connectionVersion:(c.connectionVersion||0)+1});});}
  function namedUsers(ids){return ids.map(id=>({id,name:store.get('users',id)?.name||'이전 담당자'}));}
  function safeChannel(c,user) {const connectedBy=connection(c)?.connectedBy;return {...c,owners:namedUsers(c.ownerIds),teamName:(c.teamId&&store.get('teams',c.teamId)?.name)||'팀 없음',connected:hasConnection(c),canEdit:user?canWriteChannel(user,c):false,canManageOwners:user?canManageOwners(user,c):false,canConnect:user?user.role!=='viewer'&&(canWriteChannel(user,c)||incoming(user,c)):false,connectionOwner:connectedBy?namedUsers([connectedBy])[0]:null,pendingHandoff:pending(c),externalCollection:externalCollectionSummary(store,c),collectionProgress:user&&canReadChannel(user,c)?collectionProgress.item(c):null};}
  function scopeTeamId(user,query){return query.get('teamId')||(query.get('scope')==='team'?user.teamId:null)||null;}
  function scopedChannels(user,query){
    let channels=visibleChannels(user);const scope=query.get('scope'),teamId=scopeTeamId(user,query);
    if(scope==='team'&&(!teamId||!store.get('teams',teamId)?.active))return [];
    if(teamId)channels=channels.filter(c=>c.teamId===teamId);
    if(scope==='mine')channels=channels.filter(c=>c.ownerIds.includes(user.id));
    return channels;
  }
  function completeHandoff(c,actor){const h=pending(c);if(!h)return c;const updated={...c,ownerIds:h.toOwnerIds,teamId:h.toTeamId||null,pendingHandoffId:null,connectionVersion:(c.connectionVersion||0)+1};recordOwnershipChange(store,c,updated,{actorId:actor.id,at:clock(),reason:h.reason||'담당자 인계'});store.put('channels',c.id,updated);store.put('handoffs',h.id,{...h,status:'completed',completedAt:clock(),completedBy:actor.id});return updated;}
  function changeOwners(user,c,input){
    if(!canManageOwners(user,c))throw httpError('담당자는 관리자나 이 채널의 팀장만 정할 수 있어요.',403);
    if(!Array.isArray(input.userIds)||!input.userIds.length||input.userIds.length>100)throw httpError('담당자를 한 명 이상 골라 주세요.');
    const ids=[...new Set(input.userIds)],people=ids.map(id=>store.get('users',id));
    if(people.some(u=>!u?.active||u.role==='viewer'))throw httpError('이용 중인 관리자·팀장·실무자 가운데서 골라 주세요.');
    if(user.role==='manager'&&people.some(u=>u.teamId!==user.teamId))throw httpError('같은 팀 크루만 담당자로 정할 수 있어요.',403);
    if(user.role!=='admin'&&input.teamId!==undefined&&input.teamId!==(c.teamId||null))throw httpError('채널의 팀은 관리자만 바꿀 수 있어요.',403);
    const teamId=input.teamId===undefined?(c.teamId||null):(input.teamId||null);teamFor(teamId);
    if(pending(c))throw httpError('담당자를 바꾸는 중이에요. 그 요청이 끝나거나 취소된 뒤 다시 정해 주세요.',409);
    if(teamId===(c.teamId||null)&&ids.length===c.ownerIds.length&&ids.every(id=>c.ownerIds.includes(id)))return {ok:true,requiresReconnect:false};
    const reason=text(input.reason,300)||'담당자 배정';const creds=connection(c);
    if(creds?.accessToken&&creds.connectedBy&&!ids.includes(creds.connectedBy)){
      const h={id:randomUUID(),channelId:c.id,fromOwnerIds:c.ownerIds,fromTeamId:c.teamId||null,toOwnerIds:ids,toTeamId:teamId,requestedBy:user.id,requestedAt:clock(),reason,status:'awaiting-connection'};
      store.transaction(()=>{store.put('handoffs',h.id,h);store.put('channels',c.id,{...c,pendingHandoffId:h.id});audit(user,'handoff-requested',c.id,{handoffId:h.id});});
      return {ok:true,requiresReconnect:true,handoff:h,message:'지금 담당자와 기록은 그대로예요. 새 담당자가 계정을 연결하면 담당자가 바뀌어요.'};
    }
    store.transaction(()=>{const updated={...c,ownerIds:ids,teamId,status:c.status==='collecting'?(hasConnection(c)?'ready':'not-connected'):c.status,lastAttemptAt:c.status==='collecting'?null:c.lastAttemptAt,connectionVersion:(c.connectionVersion||0)+1};recordOwnershipChange(store,c,updated,{actorId:user.id,at:clock(),reason});store.put('channels',c.id,updated);audit(user,'owners',c.id,{beforeOwnerIds:c.ownerIds,afterOwnerIds:ids,beforeTeamId:c.teamId||null,afterTeamId:teamId});});
    return {ok:true,requiresReconnect:false};
  }
  function providerStates(){return providers(Object.fromEntries(['youtube','instagram','facebook','tiktok','threads'].map(p=>[p,providerConfig(p)]))).map(p=>({...p,label:p.label||p.name,redirectUri:origin+`/api/oauth/${p.id}/callback`,publicApiConfigured:p.id==='youtube'&&!!providerConfig(p.id).apiKey}));}
  function rawSession(req){const raw=/\bsynk_company_session=([^;]+)/.exec(req.headers.cookie||'')?.[1];const row=store.readToken(raw,'session');if(!row)return null;const user=store.get('users',row.userId);return user?.active?{...row,user,raw}:null;}
  function session(req){const row=rawSession(req);return row&&synkIdentity.sessionAllowed(row)?row:null;}
  // localOnly(2026-12-04): 기기 알림 배달 차례가 맨 먼저 묻는 확인으로, 이 서버의 기록만 보고 중앙 SYNK ID에는 묻지 않는다. 끝난 로그인
  // (로그아웃 · 회사 세션 만료 · 비활성 계정 · 갱신할 길 없이 만료된 SYNK ID 자격 증명)은 false로 알려 알림 원본을 읽기 전에 기기를 끄게 한다.
  // 중앙 확인은 보낼 알림이 있을 때만 그 뒤에 한다. PULSE 갈래는 원래 이 서버의 기록만 본다.
  async function currentPushSession(userId,sessionHash,{localOnly=false}={}){
    if(stopRequested)return null;
    if(userId.startsWith('pulse:')){
      const remembered=clientProjects.devices.current(sessionHash);
      if(remembered)return userId===`pulse:${remembered.row.id}:${remembered.row.inviteRevision}`;
      const stored=store.db.prepare("SELECT * FROM tokens WHERE hash=? AND purpose='pulse-session' AND expiresAt>?").get(sessionHash,now());
      if(!stored)return false;
      const body=JSON.parse(stored.body),row=store.get('clientProjects',body.projectId);
      return !!row&&row.stage!=='archived'&&!!row.inviteHash&&row.inviteRevision===body.inviteRevision&&Date.parse(row.inviteExpiresAt)>Date.parse(clock())&&userId===`pulse:${row.id}:${row.inviteRevision}`;
    }
    if(userId.startsWith('pulse-staff:'))userId=userId.slice('pulse-staff:'.length);
    const read=()=>{
      const stored=store.db.prepare("SELECT * FROM tokens WHERE hash=? AND purpose='session' AND userId=? AND expiresAt>?").get(sessionHash,userId,now());
      const user=stored&&store.get('users',userId);
      return user?.active?{...stored,body:JSON.parse(stored.body),user}:null;
    };
    const row=read();if(!row)return false;
    if(localOnly)return synkIdentity.checkLocally(row);
    // 쉬는 세션은 쉬기 시작한 뒤에 시작한 중앙 확인만 믿는다(rested). 중앙이 방금 승인했는데 막히는 것은, 확인이 도는 사이 직원이 돌아와
    // 첫 요청이 그 확인을 버렸거나 쉬기 전에 떠난 확인을 타이머가 버린 경우다(2026-12-04, GPT 검수 -c GA1). 쉬는 동안 시작한 확인은 타이머가
    // 버리지 않는다(-d2 GA2). 버려졌으면 한 번만 곧바로 다시 묻고(-d GA2), 그래도 막히면 이 서버에서 끝난 로그인이 아닌 한 기기를 끄지 않고
    // 모른다(null)로 그 차례만 건너뛴다.
    for(let attempt=0;;attempt++){
      let valid;try{valid=await synkIdentity.validateSession(row,{rested:true});}catch{return null;}
      if(stopRequested)return null;
      if(valid!==true)return valid===false?false:null;
      const latest=read();if(!latest)return false;
      if(synkIdentity.sessionAllowed(latest))return true;
      if(synkIdentity.checkLocally(latest)===false)return false;
      if(attempt)return null;
    }
  }
  function setSession(res,user,extra={}){const csrfToken=token(),value=store.mint('session',user.id,{csrfToken,...extra},7*24*60),prior=res.getHeader('Set-Cookie');res.setHeader('Set-Cookie',[...(prior?Array.isArray(prior)?prior:[prior]:[]),`synk_company_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${originUrl.protocol==='https:'?'; Secure':''}`]);return {user:publicUser(user),csrfToken,...(extra.synkIdentity?{sessionHash:hash(value)}:{})};}
  function setPulseCookie(res,name,value,seconds){
    const prior=res.getHeader('Set-Cookie'),cookie=`${name}=${value}; Path=/pulse; HttpOnly; SameSite=Strict; Max-Age=${seconds}${originUrl.protocol==='https:'?'; Secure':''}`;
    res.setHeader('Set-Cookie',[...(prior?Array.isArray(prior)?prior:[prior]:[]),cookie]);
  }
  function pulseDeviceCookie(res,raw,device){setPulseCookie(res,'synk_pulse_device',raw,Math.max(0,Math.floor((Date.parse(device.auth.expiresAt)-Date.parse(clock()))/1000)));}
  // 네 종류를 전부 읽어 지우던 것을 SQLite 조건 삭제로 바꿨다(10-20). 지우는 대상은 같다: 보관 기한이 지난 행, 8일 지난 관측, 게시물이 없는 관측.
  // 수집 기록(runs)은 30분마다 채널 수만큼 쌓인다. 끝난 기록 가운데 시작 시각(startedAt)이 14일보다 오래된 것만 지운다. 대기 중이거나 수집 중인 기록은 남긴다(11-15 검수 P1). 화면은 최근 100건만 읽는다.
  // 지우는 시작 시각은 서버가 Date.toISOString()으로 쓰는 모양(YYYY-MM-DDTHH:MM:SS.sssZ) 그대로인 실제 달력 시각뿐이다(11-15 재검수 P1). SQLite julianday()는 없는 날짜와 시각을 뒤로 넘겨 읽는다. 평년 2월 29일은 3월 1일로, 4월 31일은 5월 1일로, 24시는 다음 날 0시로 읽는다.
  // 그래서 julianday()로 읽은 숫자를 strftime()으로 같은 모양의 글자로 다시 쓰고, 그 글자가 원래 값과 똑같을 때만 지운다. strftime()에 원래 글자를 바로 넣으면 읽은 칸을 고치지 않고 그대로 쓸 수 있어서(예: 24시) 반드시 숫자를 거친다.
  // 이 모양이 아닌 시작 시각은 오래돼도 남긴다. 밀리초가 없는 값, 시간대가 붙은 값, T 대신 띄어쓰기를 쓴 값, 소문자 z로 끝나는 값, 숫자, 빈 값, 없는 값이 여기에 든다.
  const RUN_RETENTION_MS=14*86400000;let lastMaintenanceAt=0;
  function maintainCollectionRecords(at=clock()){const time=Date.parse(at);if(!Number.isFinite(time)||time-lastMaintenanceAt<3600000)return;purgeExpired(at);store.removeWhere('runs',"json_extract(body,'$.status') IN ('success','partial','error','cancelled','interrupted') AND strftime('%Y-%m-%dT%H:%M:%fZ',julianday(json_extract(body,'$.startedAt')))=json_extract(body,'$.startedAt') AND julianday(json_extract(body,'$.startedAt'))<julianday(?)",new Date(time-RUN_RETENTION_MS).toISOString());lastMaintenanceAt=time;}
  const EXPIRED="json_extract(body,'$.expiresAt') IS NOT NULL AND julianday(json_extract(body,'$.expiresAt'))<=julianday(?)";
  const STALE_HYPE="julianday(json_extract(body,'$.checkedAt')) IS NULL OR julianday(json_extract(body,'$.checkedAt'))<=julianday(?)";
  const ORPHAN_HYPE="IFNULL(json_extract(body,'$.postId'),'') NOT IN (SELECT id FROM documents WHERE kind='posts')";
  const hypeCutoff=at=>new Date(Date.parse(at)-HYPE_RETENTION_MS).toISOString();
  function purgeExpired(at=clock()){const cutoff=hypeCutoff(at);store.transaction(()=>{for(const kind of ['snapshots','channelSnapshots','posts','hypeObservations'])store.removeWhere(kind,EXPIRED,at);store.removeWhere('hypeObservations',STALE_HYPE,cutoff);store.removeWhere('hypeObservations',ORPHAN_HYPE);});}
  // 배경 정리가 꺼진 서버에서는 화제 화면을 연 때가 만료된 기록을 지우는 유일한 자리다. 예전에는 응답 앞에서 한 번에 지워서, 오래 아무도 열지 않아
  // 25만 줄이 쌓인 뒤 여는 사람과 그 순간의 모든 고객이 함께 기다려야 했다(2026-12-23). 읽는 쪽은 만료된 줄을 스스로 거르므로 응답 뒤에 조금씩 지운다.
  // 규칙은 purgeExpired와 같다. 날마다의 숫자와 글은 YouTube 보관 연장과 엇갈려 일부만 남지 않게 한 거래로 지운다(기한이 지난 줄은 메모리에서 먼저 고른다).
  // 줄이 많은 화제 관측만 한 번에 200줄씩 훑고, 쓴 시간의 네 배를 쉬어 다른 요청이 먼저 지나가게 한다. 짓고 있는 큰 응답이 있으면 끝난 뒤에 지운다. 한 시간에 한 번만 시작한다.
  const SWEEP_ROWS=200,SWEEP_PAUSE_MS=options.expirySweepPauseMs??40;let expirySweep=null,lastSweepAt=-Infinity;
  function sweepExpired(at=clock()){
    const time=Date.parse(at);if(expirySweep||stopRequested||!Number.isFinite(time)||time-lastSweepAt<3600000)return;
    lastSweepAt=time;
    const inTurn=async(ms,work)=>{await sleep(ms);return takeTurn(()=>stopRequested?null:work());};
    expirySweep=(async()=>{
      const late=row=>row.expiresAt!=null&&!(Date.parse(row.expiresAt)>time);
      const daily=()=>store.transaction(()=>{for(const kind of ['snapshots','channelSnapshots'])store.removeViewed(kind,late,EXPIRED,at);store.removeWhere('posts',EXPIRED,at);return true;});
      if(!await inTurn(SWEEP_PAUSE_MS,daily))return;
      for(let after='',spent=0;after!==null;){
        const step=await inTurn(Math.max(SWEEP_PAUSE_MS,spent*4),()=>{const started=performance.now(),swept=store.sweepWhere('hypeObservations',after,SWEEP_ROWS,`(${EXPIRED}) OR (${STALE_HYPE}) OR (${ORPHAN_HYPE})`,at,hypeCutoff(at));spent=performance.now()-started;return swept;});
        if(!step)return;after=step.after;
      }
    })().catch(()=>{lastSweepAt=-Infinity;console.error('SYNK_COMPANY_EXPIRY_SWEEP_FAILED');}).finally(()=>{expirySweep=null;});
  }
  // 메모리에 들고 있는 얼린 줄에서 고른다. 받은 줄은 고치지 않고 {...row}로 옮겨 쓴다.
  const rowsIn=(kind,field,values)=>{const wanted=new Set(values);return store.view(kind).filter(row=>wanted.has(row[field]));};
  function records(channels){
    const at=Date.parse(clock()),retained=row=>!(row.expiresAt&&Date.parse(row.expiresAt)<=at);
    const channelIds=channels.map(channel=>channel.id);
    const posts=store.allWhere('posts','channelId',channelIds).filter(post=>!post.unavailableAt&&retained(post));
    return {version:1,posts,
      snapshots:rowsIn('snapshots','postId',posts.map(post=>post.id)).filter(retained),
      channelSnapshots:rowsIn('channelSnapshots','channelId',channelIds).filter(retained)};
  }
  function selectRecords(source,channels){const ids=new Set(channels.map(c=>c.id)),posts=source.posts.filter(p=>ids.has(p.channelId)),postIds=new Set(posts.map(p=>p.id));return{version:source.version,posts,snapshots:source.snapshots.filter(s=>postIds.has(s.postId)),channelSnapshots:source.channelSnapshots.filter(s=>ids.has(s.channelId))};}
  function assistantPerformance(user,{scope,asOf}){
    const {catalog,data}=reportSource(user,new URLSearchParams({scope}),asOf);
    const team=typeof user.teamId==='string'&&user.teamId?store.get('teams',user.teamId):null;
    return {channelCount:catalog.channels.length,teamName:team?.active?team.name:null,growth:buildGrowthSummary(data,catalog,{asOf})};
  }
  function teamOverview(user,query){
    const end=query.get('end')||today(),start=query.get('start')||shiftDate(end,-29);
    dateRange(start,end);if(end>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');
    const teams=store.all('teams').filter(team=>team.active&&(user.role==='admin'||team.id===user.teamId));
    const groups=new Map(teams.map(team=>[team.id,{id:team.id,name:team.name,memberCount:0,channels:[],posts:[]} ]));
    if(!groups.size)return {start,end,teams:[]};
    for(const member of visibleMembers(store,user))if(member.active&&groups.has(member.teamId))groups.get(member.teamId).memberCount++;
    const channels=visibleChannels(user).filter(channel=>groups.has(channel.teamId));
    const channelTeams=new Map(channels.map(channel=>[channel.id,channel.teamId]));
    for(const channel of channels)groups.get(channel.teamId).channels.push(channel);
    // Read each record collection once. Expired records are omitted without a write on this GET.
    const at=Date.parse(clock()),retained=row=>!(row.expiresAt&&Date.parse(row.expiresAt)<=at);
    const posts=store.all('posts').filter(post=>channelTeams.has(post.channelId)&&!post.unavailableAt&&post.publishedDate<=end&&retained(post));
    const postIds=new Set(posts.map(post=>post.id));
    for(const post of posts)groups.get(channelTeams.get(post.channelId)).posts.push(post);
    const postIndex=metricIndex(rowsIn('snapshots','postId',postIds).filter(retained),'postId');
    const accountIndex=metricIndex(rowsIn('channelSnapshots','channelId',channelTeams.keys()).filter(retained),'channelId');
    const dayBase=shiftDate(end,-1),periodBase=shiftDate(start,-1);
    return {start,end,teams:[...groups.values()].map(group=>{
      const metrics=Object.fromEntries(METRICS.map(({key})=>{
        const src=key==='followers'?{entities:group.channels,index:accountIndex,isPost:false}:{entities:group.posts,index:postIndex,isPost:true};
        return [key,{...metricPoint(src,key,end),day:compareMetric(src,key,dayBase,end),period:compareMetric(src,key,periodBase,end)}];
      }));
      return {id:group.id,name:group.name,memberCount:group.memberCount,channelCount:group.channels.length,
        connectedCount:group.channels.filter(channel=>channel.active!==false&&hasConnection(channel)).length,
        postCount:group.posts.length,newPosts:group.posts.filter(post=>post.publishedDate>=start).length,metrics};
    })};
  }
  // 성과 셈에 쓸 자료를 한 번에 읽는다. 담당자로 거르는 셈은 읽지 않고 이 자료만 쓰므로 ownerSourceSteps가 나눠 한다.
  function reportInputs(user,query,{overview=false}={}){
    const all=scopedChannels(user,query).map(c=>classifiedChannel(c));const ownerId=['admin','manager'].includes(user.role)?query.get('ownerId'):null;
    const candidates=all.filter(c=>(!query.get('platform')||c.platform===query.get('platform'))&&(!query.get('channel')||c.id===query.get('channel'))&&(!query.get('business')||c.business===query.get('business'))&&(!query.get('country')||c.country===query.get('country')));
    // The overview and selected report share one read and one expiry cutoff.
    const events=store.all('ownershipEvents'),overviewData=overview?records(all):null,raw=overviewData?selectRecords(overviewData,candidates):records(candidates);
    return {all,candidates,ownerId,events,raw,overviewData};
  }
  function* ownerSourceSteps({candidates,ownerId,events,raw},end){
    const {records:data,channels}=ownerId?yield* recordsForOwnerSteps(raw,candidates,events,ownerId,end):{records:raw,channels:candidates};
    const catalog={channels:channels.map(c=>({...c,ready:true,brand:c.displayName,handle:c.handle||'',publicUrl:c.canonicalUrl}))};
    return {events,catalog,data};
  }
  const reportSource=(user,query,end)=>finish(ownerSourceSteps(reportInputs(user,query),end));
  function* contentLeaderSteps(user,query){
    const date=query.get('date')||query.get('end')||today();dateRange(date,date);if(date>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');
    const inputs=reportInputs(user,query),users=visibleMembers(store,user);yield;
    const {data,catalog,events}=yield* ownerSourceSteps(inputs,date);yield;
    return buildContentLeaders(data,catalog,{date,metric:query.get('metric')||'views',mode:query.get('mode')||'change',users,ownershipEvents:events});
  }
  // 크루마다 관측 당시 담당했던 기록만 모아 센다. 관리 화면은 이 셈만 쓴다.
  const MEMBER_BASIS='수집할 때의 담당자로 셌어요. 예전 담당자를 알 수 없는 기록과 담당자가 바뀐 날을 건너는 증감은 크루별 증가량에서 뺐어요. 여럿이 맡은 채널은 사람마다 겹쳐 셀 수 있어요.';
  const REPORT_DEFINITIONS={basis:'수집 시점의 누적값 차이',missing:'—는 미확인 또는 제공되지 않는 지표입니다.',history:'등록 전 날짜별 실적은 누적값으로 복원하지 않습니다.',members:'관측 당시 담당자에 귀속하며 공동 담당은 크루별 합계에 중복될 수 있습니다. 회사 합계는 채널을 한 번만 셉니다.'};
  function* memberGroupSteps(members,{data,catalog,events},{start,end}){
    const groups=[];
    for(const u of members){
      yield;const mine=yield* recordsForOwnerSteps(data,catalog.channels,events,u.id,end),item=yield* analyzeSteps(mine.records,{channels:mine.channels},{start,end},{summaryOnly:true});
      groups.push({id:u.id,name:u.name,active:u.active,teamId:u.teamId,channelCount:mine.channels.length,metrics:item.metrics});
    }
    return groups;
  }
  function reportPeriod(query,day=false){
    const end=query.get('date')||query.get('end')||today();const start=day?end:query.get('start')||shiftDate(end,-29);
    dateRange(start,end);if(end>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');return {start,end};
  }
  function* memberReportSteps(user,query){
    const period=reportPeriod(query),source=reportSource(user,query,period.end);
    return {memberGroups:yield* memberGroupSteps(visibleMembers(store,user),source,period),memberGroupsBasis:MEMBER_BASIS,definitions:REPORT_DEFINITIONS};
  }
  // 읽기는 처음에 한 번에 하고, 셈은 조금씩 나눠 한다. 성과 화면을 여는 동안 다른 직원과 고객의 요청이 사이사이 지나간다(2026-12-23).
  function* reportSteps(user,query,day=false){
    const {start,end}=reportPeriod(query,day);
    const inputs=reportInputs(user,query,{overview:true}),{all,candidates,ownerId,overviewData}=inputs,members=visibleMembers(store,user);
    const observedSteps=externalObservations.forAnalyticsSteps(ownerId?candidates.filter(c=>(c.ownerIds||[]).includes(ownerId)):candidates,{start,end});yield;
    const {events,catalog,data}=yield* ownerSourceSteps(inputs,end);
    const result=yield* analyzeSteps(data,catalog,{start,end,business:query.get('business')||'',country:query.get('country')||''});
    result.unassignedChannelCount=all.filter(c=>c.business==='UNASSIGNED'&&(!query.get('platform')||c.platform===query.get('platform'))&&(!query.get('channel')||c.id===query.get('channel'))).length;
    if(query.get('growth')==='1')result.growth=yield* buildGrowthSummarySteps(data,catalog,{asOf:end});
    if(query.get('history')==='1')result.history=yield* buildGrowthHistorySteps(data,catalog,{asOf:end,selectionStart:query.get('historyStart')||undefined,selectionEnd:query.get('historyEnd')||undefined});
    const groups=yield* result.groupSteps('channel'),memberGroups=yield* memberGroupSteps(members,{data,catalog,events},{start,end});
    const overviewCatalog={channels:all.map(c=>({...c,ready:true,brand:c.displayName,publicUrl:c.canonicalUrl}))};
    const observed=yield* observedSteps,overview=yield* companyOverviewSteps(overviewData,overviewCatalog,end);
    return {...result,groups,memberGroups,externalObservations:observed,memberGroupsBasis:MEMBER_BASIS,overview,_csvSteps:()=>analyticsCsvSteps(result),scope:{...result.scope,ownerId:ownerId||'',teamId:scopeTeamId(user,query)||'',scope:query.get('scope')||'all'},definitions:REPORT_DEFINITIONS};
  }
  function saveCollection(channel,result,runId,withinTransaction=false,mode='full'){
    const live=store.get('channels',channel.id);
    if(!live?.active||(live.connectionVersion||0)!==(channel.connectionVersion||0))throw httpError('수집하는 사이 채널 연결이 바뀌어 이번 결과는 저장하지 않았어요.');
    const externalId=result.channel.externalId||channel.externalId;
    const duplicate=store.all('channels').find(c=>c.id!==channel.id&&c.platform===channel.platform&&externalId&&c.externalId===externalId);
    if(duplicate)throw httpError('같은 계정이 다른 주소로 이미 등록돼 있어요. 그 채널에 담당자를 더해 주세요.');
    const stamp=clock(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(stamp));
    // 페이스북: 이번에 주소를 못 읽은 콘텐츠도 같은 줄(채널:externalId)에 https 주소가 저장돼 있으면 그 주소로 적는다 — 그 줄의 이번 수치가 빠지지 않게(8회차 perf GA2).
    // 다른 줄은 보지 않는다. 목록 완전 여부는 수집기가 정한 그대로다. 저장된 주소를 쓰면 그 주소의 표시(urlFromAttachment)도 저장된 그대로 둔다 — 주소가 바뀌지 않았다.
    const httpsUrl=value=>{try{return new URL(value).protocol==='https:';}catch{return false;}};
    if(channel.platform==='facebook')result={...result,posts:result.posts.map(p=>{if(!p?.externalId||httpsUrl(p.url))return p;const stored=store.get('posts',`${channel.id}:${p.externalId}`);return stored?.channelId===channel.id&&httpsUrl(stored.url)?{...p,url:stored.url,urlFromAttachment:stored.urlFromAttachment===true}:p;})};
    const validPosts=result.posts.filter(p=>{try{return !!p.externalId&&!!p.publishedAt&&!Number.isNaN(Date.parse(p.publishedAt))&&new URL(p.url).protocol==='https:';}catch{return false;}});
    if(validPosts.length!==result.posts.length){
      const omitted=result.posts.length-validPosts.length;
      result={...result,posts:validPosts,coverage:{...result.coverage,status:'partial',inventoryComplete:false,omittedPosts:(result.coverage?.omittedPosts||0)+omitted},warnings:[...(result.warnings||[]),`주소나 게시일이 없는 콘텐츠 ${omitted}개는 집계에서 뺐어요.`]};
    }
    // Renew retention only for data confirmed in this collection. Expired grants do not extend old data.
    const expiresAt=channel.platform==='youtube'?new Date(Date.parse(stamp)+30*86400000).toISOString():null;
    const write=()=>{
      const complete=result.coverage?.status==='complete';
      const successState={status:complete?'success':'partial',lastCollectedAt:stamp,lastSuccessAt:complete?stamp:live.lastSuccessAt,lastError:null,failureKind:null,failureCode:null,lastFailureAt:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,coverage:result.coverage,warnings:result.warnings||[]};
      const recentState=recentFields({...successState,lastSuccessAt:complete?stamp:live.recentLastSuccessAt});
      if(result.coverage?.collectionError)Object.assign(recentState,recentFields(planFailure(result.coverage.collectionError,recentPolicyChannel(live),stamp)),{recentStatus:'error',recentLastError:'일부 수치는 권한이나 호출 한도 때문에 못 받았어요. 권한을 확인하거나 다음 시도를 기다려 주세요.'});
      const collectedChannel={...live,externalId,displayName:result.channel.displayName||live.displayName,...(mode==='full'?successState:{}),...recentState};
      store.put('channels',channel.id,collectedChannel);
      collectionProgress.identifyAfterApi(live,collectedChannel,runId);
      const ownership=ownerAt(store.all('ownershipEvents'),live,stamp);
      const channelSnapshot={id:`${channel.id}:${date}`,channelId:channel.id,date,followers:count(result.channel.followers),views:count(result.channel.views),postCount:count(result.channel.metrics?.posts),collectedPostCount:result.posts.length,checkedAt:stamp,source:`api:${channel.platform}`,expiresAt,ownership};
      if(mode==='full')store.put('channelSnapshots',channelSnapshot.id,channelSnapshot);
      const renewedPosts=new Set();
      for(const p of result.posts){
        if(!p.externalId||!p.publishedAt||Number.isNaN(Date.parse(p.publishedAt)))continue;
        const id=`${channel.id}:${p.externalId}`,previous=store.get('posts',id);
        const publishedDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(p.publishedAt));
        const link=new URL(p.url);if(link.protocol!=='https:')continue;
        const publicationFormat=['youtube-shorts','youtube-video','instagram-reels'].includes(p.publicationFormat)?p.publicationFormat:previous?.publicationFormat||null;
        // 페이스북 줄에는 게시 성과가 같은 게시물을 찾을 칸 둘을 적는다 — 페이지 게시물 번호(pagePostId, 「페이지번호_게시물번호」)와 영상 번호(videoId).
        // 칸으로만 저장하고 같은 게시물의 줄을 잇거나 합치지 않는다(11-19 유호님 결정). 게시물 번호는 수집기가 「이 줄에는 번호가 없다」고 밝힌 줄(null — post_id를
        // 받았는데 그 게시물의 번호 줄이 아닌 영상)에서만 지우고, 밝히지 않은 줄(칸 없음 — post_id를 못 받은 영상)은 앞 값을 둔다(8회차 GA3 · 9회차 GA1 · GA7).
        // 영상 번호는 이번 회차가 다 알 수 있었을 때(전체 수집 · 목록 완전 · 영상 목록을 읽음)만 빈 값으로 지우고, 아니면 앞 값을 둔다.
        // 표시 칸 urlFromAttachment(11-20)는 이번 주소가 게시물 주소가 아니라 첨부 영상의 주소일 때만 true다. 그 밖의 줄은 저장된 값까지 지운다 — 앞 회차 값을
        // 이어 받지 않는다(...previous로 남지 않게 빈 값으로 덮는다).
        const facebook=channel.platform==='facebook',knows=facebook&&mode==='full'&&result.coverage?.inventoryComplete===true&&!!result.coverage?.videoPostIds;
        const pagePostId=facebook&&typeof p.pagePostId==='string'&&/^\d{1,50}_\d{1,50}$/.test(p.pagePostId)?p.pagePostId:null;
        const videoId=facebook&&typeof p.videoId==='string'&&/^\d{1,40}$/.test(p.videoId)?p.videoId:null;
        const keys=!facebook?{}:{pagePostId:pagePostId||(p.pagePostId===null?undefined:previous?.pagePostId)||undefined,videoId:videoId||(knows?undefined:previous?.videoId)||undefined,urlFromAttachment:p.urlFromAttachment===true||undefined};
        store.put('posts',id,{...previous,id,channelId:channel.id,externalId:p.externalId,title:text(p.title,1000)||'제목 없음',url:link.href,publishedDate,publishedAt:p.publishedAt,thumbnailUrl:p.thumbnailUrl||null,publicationFormat,...keys,source:`api:${channel.platform}`,expiresAt,unavailableAt:null,lastSeenAt:stamp});
        const snapshot={id:`${id}:${date}`,postId:id,date,checkedAt:stamp,source:`api:${channel.platform}`,expiresAt,ownership},raw={};
        for(const key of metricKeys)snapshot[key]=raw[key]=count(p.metrics?.[key]);
        // 페이스북 당일 스냅샷: 이번 회차에 못 받은(null) 수치는 같은 날 앞서 받은 값을 지우지 않는다 — 조회수는 따로 받는 영상 목록에서 오고 그 목록만 실패한 회차가
        // 있다(8회차 GA1). 담당(담당자 묶음 · 팀)이 같을 때만 채운다(9회차 GA3 · 10회차 GA2 — 담당자 순서는 보지 않는다). 조회수는 그 값의 영상 번호(videoId)를
        // 스냅샷에 함께 두고, 이번에 적은 줄의 영상 번호(최근 수집이 바꾼 값 포함)와 같을 때만 채운다(9회차 perf GA1). 영상 번호가 없는 스냅샷(배포 전에 쓴 것 포함)의
        // 조회수는 어느 영상 것인지 몰라 채우지 않는다(10회차 GA1). 시각별 관측은 이번 값 그대로다.
        if(facebook&&mode==='full'){
          const owners=value=>Array.isArray(value?.ownerIds)?[...new Set(value.ownerIds)].sort():[];
          const sameOwner=(a,b)=>(a?.teamId??null)===(b?.teamId??null)&&!!a?.known===!!b?.known&&JSON.stringify(owners(a))===JSON.stringify(owners(b));
          const found=store.get('snapshots',snapshot.id),before=found&&sameOwner(found.ownership,ownership)?found:null;
          const rowVideo=keys.videoId??null,keepViews=!!before&&raw.views===null&&typeof before.videoId==='string'&&before.videoId===rowVideo;
          if(before)for(const key of metricKeys)if(snapshot[key]===null&&(key!=='views'||keepViews))snapshot[key]=before[key]??null;
          snapshot.videoId=raw.views!==null?videoId:keepViews?before.videoId:null;
        }
        if(mode==='full')store.put('snapshots',snapshot.id,snapshot);
        if(Date.parse(p.publishedAt)>=Date.parse(stamp)-HYPE_RECENT_MS&&Date.parse(p.publishedAt)<=Date.parse(stamp)){
          const observation={...snapshot,...raw,...(facebook?{videoId}:{}),id:`${id}:${stamp}`,channelId:channel.id,metricPeriods:result.coverage?.metricPeriods||{},expiresAt:new Date(Math.min(Date.parse(stamp)+HYPE_RETENTION_MS,expiresAt?Date.parse(expiresAt):Infinity)).toISOString()};
          store.put('hypeObservations',observation.id,observation);
        }
        renewedPosts.add(id);
      }
      // 소유자 확인 YouTube의 보관 기한 연장. 게시물마다 snapshots 전체를 읽던 것을 한 번 읽기로 바꿨다(10-20: 3만 행·60편에서 9초 멈춤).
      if(mode==='full'&&channel.platform==='youtube'&&result.coverage?.ownerAuthorized){for(const old of store.view('snapshots'))if(renewedPosts.has(old.postId)&&old.source==='api:youtube')store.put('snapshots',old.id,{...old,expiresAt});}
      if(mode==='full'&&channel.platform==='youtube'&&result.coverage?.ownerAuthorized)for(const old of store.view('channelSnapshots').filter(s=>s.channelId===channel.id&&s.source==='api:youtube'))store.put('channelSnapshots',old.id,{...old,expiresAt});
      if(mode==='full'&&result.coverage?.inventoryComplete===true){const seen=new Set(result.posts.map(p=>`${channel.id}:${p.externalId}`));for(const old of store.all('posts'))if(old.channelId===channel.id&&old.source?.startsWith('api:')&&!seen.has(old.id)&&!old.unavailableAt)store.put('posts',old.id,{...old,unavailableAt:stamp});}
      const run=store.get('runs',runId);store.put('runs',runId,{...run,status:complete?'success':'partial',finishedAt:stamp,message:result.warnings?.join(' · ')||`콘텐츠 ${result.posts.length}개를 확인했어요`,postCount:result.posts.length,coverage:result.coverage,measuredMetrics:measuredApiMetrics(result)});
    };
    return withinTransaction?write():store.transaction(write);
  }
  const credentialRefreshes=new Map(),credentialRefreshState='oauthRefreshStates';
  // A separate, explicitly bound reader can fetch public YouTube statistics.
  // It is never passed to publishing, comments or owner-only Analytics calls.
  async function collectionCredentialsFor(c){
    const own=connection(c)||{},provider=providerConfig(c.platform);
    if(c.platform!=='youtube'||own.accessToken||own.apiKey||provider.apiKey||!publicYouTubeReader(c))return credentialsFor(c);
    const key='collection:youtube-public',reader=publicYouTubeReader(c),binding=hash(JSON.stringify(reader));
    const check=()=>{const live=store.get('channels',c.id);if(!live||!publicYouTubeReader(live)||(live.connectionVersion||0)!==(c.connectionVersion||0)||hash(JSON.stringify(publicYouTubeReader(live)))!==binding)throw Object.assign(httpError('공개 통계 조회 연결이 변경됐어요. 다시 확인해 주세요.',409),{code:'CONNECTION_CHANGED'});};
    check();
    const saved=store.get(credentialRefreshState,key);
    if(saved?.binding===binding&&Date.parse(saved.nextRetryAt)>Date.parse(clock())){if(usableToken('youtube',reader,clock()))return {accessToken:reader.accessToken,publicOnly:true};throw Object.assign(httpError('공개 통계 인증 갱신을 기다리고 있어요.',503),{code:saved.code,retryable:saved.retryable,nextRetryAt:saved.nextRetryAt});}
    let pending=credentialRefreshes.get(key);
    if(!pending||pending.binding!==binding){
      const task=Promise.resolve().then(async()=>{
        if(hash(JSON.stringify(store.secret(key)))!==binding)throw Object.assign(httpError('공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
        let renewed;
        try{renewed={...reader,...await refreshCredentials('youtube',reader,reader,{fetchImpl:options.oauthFetch,clock})};}
        catch(error){if(hash(JSON.stringify(store.secret(key)))===binding)store.put(credentialRefreshState,key,{id:key,binding,code:error.code||'token_exchange_failed',retryable:error.retryable===true,nextRetryAt:new Date(Date.parse(clock())+(error.retryable===true?15:60)*60000).toISOString()});if(usableToken('youtube',reader,clock()))return reader;throw error;}
        if(stopRequested||hash(JSON.stringify(store.secret(key)))!==binding)throw Object.assign(httpError('공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
        if(JSON.stringify(renewed)!==JSON.stringify(reader))store.setSecret(key,renewed);
        if(store.get(credentialRefreshState,key))store.remove(credentialRefreshState,key);
        return renewed;
      }).finally(()=>{if(credentialRefreshes.get(key)?.task===task)credentialRefreshes.delete(key);});
      pending={binding,task};credentialRefreshes.set(key,pending);
    }
    const current=await pending.task,live=store.get('channels',c.id);
    if(!live||!publicYouTubeReader(live)||(live.connectionVersion||0)!==(c.connectionVersion||0)||hash(JSON.stringify(publicYouTubeReader(live)))!==hash(JSON.stringify(current)))throw Object.assign(httpError('채널 또는 공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
    return {accessToken:current.accessToken,publicOnly:true};
  }
  async function credentialsFor(c){
    const provider=providerConfig(c.platform),credentials=connection(c)||{};
    if(!credentials.accessToken)return {...provider,...credentials};
    const fingerprint=(channel,value,config)=>hash(JSON.stringify([channel?.id,channel?.platform,channel?.externalId,channel?.handle,channel?.connectionVersion||0,channel?.ownerIds,channel?.teamId,value,config]));
    const binding=fingerprint(c,credentials,provider),check=()=>{
      const live=store.get('channels',c.id),hold=credentialHoldReason(live,c,credentials.connectedBy?store.get('users',credentials.connectedBy)||null:undefined);
      if(hold)throw Object.assign(httpError(hold[1]),{code:hold[0]});
      if(fingerprint(live,connection(c)||{},providerConfig(c.platform))!==binding)throw Object.assign(httpError('계정 인증 정보가 바뀌었어요. 새 연결로 다시 시도해 주세요.',409),{code:'CONNECTION_CHANGED'});
    };check();
    const existing=credentialRefreshes.get(c.id);if(existing?.binding===binding)return existing.task;
    const saved=store.get(credentialRefreshState,c.id);
    if(saved?.binding===binding&&Date.parse(saved.nextRetryAt)>Date.parse(clock())){if(usableToken(c.platform,credentials,clock()))return {...provider,...credentials};throw Object.assign(httpError('인증 갱신을 잠시 기다리고 있어요. 안내된 시각 이후 다시 확인해 주세요.',saved.retryable?503:409),{code:saved.code,retryable:saved.retryable,nextRetryAt:saved.nextRetryAt});}
    // Health, collection and publishing may arrive together. Only one renewal of
    // this exact connection may run; stale responses never overwrite a new login.
    const task=Promise.resolve().then(async()=>{
      check();
      let renewed;
      try{renewed={...credentials,...await refreshCredentials(c.platform,credentials,provider,{fetchImpl:options.oauthFetch,clock})};}
      catch(error){
        check();const retryable=error.retryable===true,nextRetryAt=new Date(Date.parse(clock())+(retryable?15:60)*60000).toISOString();
        store.put(credentialRefreshState,c.id,{id:c.id,binding,code:error.code||'token_exchange_failed',retryable,lastAttemptAt:clock(),nextRetryAt});
        if(usableToken(c.platform,credentials,clock()))return {...provider,...credentials};
        error.nextRetryAt=nextRetryAt;throw error;
      }
      check();
      if(JSON.stringify(renewed)!==JSON.stringify(credentials))store.setSecret('channel:'+c.id,renewed);
      if(store.get(credentialRefreshState,c.id))store.remove(credentialRefreshState,c.id);
      return {...provider,...renewed};
    }).finally(()=>{if(credentialRefreshes.get(c.id)?.task===task)credentialRefreshes.delete(c.id);});
    credentialRefreshes.set(c.id,{binding,task});return task;
  }
  function enqueueCollection(user,c,{mode='full'}={}){
    if(!c.active)throw httpError('보관한 채널은 수집하지 않아요.');
    if(inflight.has(c.id))return {channelId:c.id,status:'already-running'};
    if(!hasConnection(c))throw httpError('먼저 계정을 연결해 주세요. 관리자가 플랫폼 연결을 먼저 준비해야 할 수도 있어요.');
    const id=randomUUID(),startedAt=clock();inflight.add(c.id);
    store.put('runs',id,{id,channelId:c.id,channelName:c.displayName,status:'queued',startedAt,requestedBy:user.id,mode,message:mode==='recent'?'최근 7일 게시물을 곧 수집해요':'전체 게시물을 곧 수집해요',connectionVersion:c.connectionVersion||0});
    store.put('channels',c.id,{...c,...(mode==='recent'?{recentStatus:'collecting',recentLastAttemptAt:startedAt}:{status:'collecting',lastAttemptAt:startedAt})});
    queue=queue.then(async()=>{try{
      const live=store.get('channels',c.id);if(!live?.active)throw httpError('수집하기 전에 채널이 보관됐어요.');if(!hasConnection(live))throw httpError('수집하기 전에 채널 연결이 끊겼어요.');if((live.connectionVersion||0)!==(c.connectionVersion||0))throw httpError('수집하기 전에 담당자나 연결이 바뀌었어요.');
      store.put('runs',id,{...store.get('runs',id),status:'running'});
      const at=clock(),result=await collector(live,await collectionCredentialsFor(live),mode==='recent'?{recentSince:new Date(Date.parse(at)-HYPE_RECENT_MS).toISOString(),now:at}:undefined);saveCollection(live,result,id,false,mode);
    }catch(error){const live=store.get('channels',c.id);
      // 대기 중에 보관한 채널은 실패로 적지 않는다. 실패로 적으면 보관을 풀어도 자동 수집이 다시 돌지 않는다(10-20).
      if(live&&live.active===false){store.put('channels',c.id,{...live,...(mode==='recent'?{recentStatus:'ready',recentLastAttemptAt:null}:{status:'ready',lastAttemptAt:null})});store.put('runs',id,{...store.get('runs',id),status:'cancelled',finishedAt:clock(),message:safeError(error.message)});return;}
      const failure=planFailure(error,mode==='recent'?recentPolicyChannel(live||c):(live||c),clock());if(live&&!live.collectionDisabled&&(live.connectionVersion||0)===(c.connectionVersion||0))store.put('channels',c.id,{...live,...(mode==='recent'?{...recentFields(failure),recentStatus:'error',recentLastError:safeError(error.message)}:{...failure,status:'error',lastError:safeError(error.message)})});store.put('runs',id,{...store.get('runs',id),...failure,status:'error',finishedAt:clock(),message:safeError(error.message)});
    }finally{inflight.delete(c.id);const latest=store.get('channels',c.id);if(mode==='recent'&&latest?.recentStatus==='collecting'&&(latest.connectionVersion||0)!==(c.connectionVersion||0))store.put('channels',c.id,{...latest,recentStatus:hasConnection(latest)?'ready':'not-connected',recentLastAttemptAt:null});
      if(mode==='recent'&&!stopRequested)collectionProgress.afterRecent(c.id,id);
    }})
    // 한 채널의 저장 오류(디스크 가득 등)가 사슬을 끊으면 뒤의 모든 수집이 조용히 멈추고, 처리기가 없으면 프로세스가 죽는다.
      .catch(()=>{});
    return{id,channelId:c.id,status:'queued'};
  }
  async function scheduledTick(at=clock()){
    if(stopRequested||!channelCollectionEnabled)return;
    // 보관 정리(만료 자료와 끝난 수집 기록 지우기)는 배경 작업(BG=1)이 켜졌을 때만 돈다. 작업실 예약만 켠 서버(BG=0, 작업실 예약=1)는 예약 회차에서 자료를 지우지 않는다. 일반 원천의 purgeExpired 관문과 같다(11-15 검수 P1).
    if(backgroundJobsEnabled){try{maintainCollectionRecords(at);}catch{console.error('SYNK_COMPANY_RUN_MAINTENANCE_FAILED');}}const system=ownerFirstAdmin(store,()=>store.all('users').find(u=>u.role==='admin'&&u.active));if(!system)return;
    if(backgroundJobsEnabled&&(options.schedule!==false||options.dailyTrendsCollector||options.dailyTrendsFetch))dailyTrends.tick(at).catch(()=>{});
    const settings=store.get('settings','company');if(!settings.enabled)return;
    for(const c of store.all('channels')){
      const policy={at,enabled:settings.enabled,hourKst:settings.hourKst,hoursKst:settings.hoursKst,connected:hasConnection(c)};
      try{
        // 최근 수집의 실패가 하루 전체 수집까지 막지 않는다(10-20: 한 번 영구·인증 실패로 분류되면 두 수집이 모두 멈췄다).
        // 플랫폼 한도에 걸린 동안만 전체 수집도 한도가 풀릴 때까지 기다린다.
        if(c.recentFailureKind==='rate-limit'&&!c.failureKind&&Date.parse(c.recentNextRetryAt||'')>Date.parse(at))continue;
        if(shouldCollect(c,policy))enqueueCollection(system,c);
        else if(shouldCollectRecent(c,policy))enqueueCollection(system,c,{mode:'recent'});
      }catch{}
    }
  }
  function* hypeFeedSteps(user,query){
    const version=()=>[store.outsideVersion(),...['channels','posts','hypeObservations'].map(kind=>store.generation(kind))].join('/');
    // 화제는 최근 7일에 올린 글의 관측만 본다(buildHypeFeed). 그 글들의 관측만 글마다 골라 읽고 사이사이 다른 요청에 차례를 준다. 예전에는 31만 줄을 모두 읽었다.
    // 읽는 사이 채널, 글, 관측이 바뀌었으면(연결을 끊으면 그 채널의 관측을 한꺼번에 지운다) 기준 시각부터 다시 잡아 처음부터 읽는다. 세 번째에는 쉬지 않고 한 거래 안에서 읽는다.
    const readSteps=function*(){
      const at=clock(),time=Date.parse(at),channels=scopedChannels(user,query).filter(c=>c.active!==false),observations=[],ids=new Set(channels.map(c=>c.id));
      const posts=store.all('posts').filter(p=>ids.has(p.channelId)&&!p.unavailableAt&&!(p.expiresAt&&Date.parse(p.expiresAt)<=time));
      for(const post of posts){
        const published=Date.parse(post.publishedAt);if(!(published<=time&&published>=time-HYPE_RECENT_MS))continue;
        for(const row of store.under('hypeObservations',post.id))if(row.postId===post.id&&ids.has(row.channelId))observations.push(row);
        yield;
      }
      return {at,channels,posts,observations};
    };
    let read;for(let tries=0;tries<2&&!read;tries++){const before=version(),made=yield* readSteps();if(version()===before)read=made;}
    const {at,channels,posts,observations}=read||store.transaction(()=>finish(readSteps()));
    const settings=store.get('settings','company'),safe=channels.map(c=>({...c,connected:hasConnection(c)}));
    const connected=safe.filter(c=>c.connected),busy=connected.filter(c=>inflight.has(c.id));
    const backoffs=connected.flatMap(c=>{const failure=c.recentFailureKind?recentPolicyChannel(c):c;return failure.failureKind?[{channelId:c.id,kind:failure.failureKind,code:failure.failureCode||null,nextRetryAt:failure.nextRetryAt||null,requiresReconnect:failure.requiresReconnect===true}]:[];});
    const next=connected.flatMap(c=>{const due=recentNextCheckAt(c,{at,enabled:settings.enabled,hourKst:settings.hourKst,hoursKst:settings.hoursKst,connected:true});return due?[due]:settings.enabled&&c.nextRetryAt&&!c.requiresReconnect?[new Date(Math.max(Date.parse(at),Date.parse(c.nextRetryAt))).toISOString()]:[];});
    const checked=connected.map(c=>c.recentLastCollectedAt||c.lastCollectedAt).filter(x=>x&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=Date.parse(at));
    return {...buildHypeFeed({channels:safe,posts,observations,users:visibleMembers(store,user),now:at}),collection:{intervalMinutes:RECENT_INTERVAL_MINUTES,activeChannels:channels.length,connectedChannels:connected.length,waitingChannels:connected.filter(c=>!c.recentLastCollectedAt&&!c.lastCollectedAt).length,collectingChannels:busy.length,partialChannels:connected.filter(c=>c.recentCoverage?.status==='partial').length,backoffChannels:backoffs.length,failedChannels:backoffs.filter(x=>!x.nextRetryAt).length,nextCheckAt:next.length?next.sort()[0]:null,lastCheckedAt:checked.length?checked.sort().at(-1):null,enabled:settings.enabled===true,backoffs}};
  }
  // web-r12 GA1: legacy rows already imported into a manually registered channel leave 'legacy:' posts behind.
  // When a later rename breaks the canonicalUrl match, those posts still point at the original channel, so importLegacy must adopt it instead of creating a duplicate.
  // web-r13 GA1: the 'legacy:' posts actually imported from this ledger row are the primary attribution evidence, and an address match comes before
  // any snapshot inference. Snapshot equality is only a last resort for unlinked snapshot-only channels and never resolves an ambiguous match.
  const legacyImportScope=row=>Boolean(row&&((row.channelScope==='기존 운영'&&row.publishable)||row.channelScope==='확장 확보'));
  // web-r14 GA2 · GA3 · GA5: one attribution rule shared by importLegacy and legacyRowIdForChannel.
  // A manual-import snapshot only counts as evidence when both its date and every stored value equal the ledger row's snapshot.
  const legacySnapshotKey=v=>{
    if(!v||typeof v!=='object')return '';
    const {id,channelId,source,...rest}=v;
    return JSON.stringify(Object.keys(rest).sort().map(key=>[key,rest[key]]));
  };
  const legacyChannelSnapshots=legacy=>Array.isArray(legacy?.channelSnapshots)?legacy.channelSnapshots:[];
  const legacyPosts=legacy=>Array.isArray(legacy?.posts)?legacy.posts:[];
  const channelManualSnapshots=chId=>store.all('channelSnapshots').filter(s=>s?.channelId===chId&&s.source==='manual-import'&&s.date);
  const rowSnapshotKeys=(rowId,legacy)=>new Set(legacyChannelSnapshots(legacy).filter(s=>s?.channelId===rowId&&s.date).map(legacySnapshotKey));
  // web-r15 GA2: every manual snapshot the channel stores must come from this row. The ledger may have gained newer snapshots or posts since that import.
  function storedSnapsBelongToRow(chId,rowId,legacy,stored=channelManualSnapshots(chId)){
    if(stored.length===0)return false;
    const keys=rowSnapshotKeys(rowId,legacy);
    return keys.size>0&&stored.every(s=>keys.has(legacySnapshotKey(s)));
  }
  // web-r15 GA3: one shared snapshot is enough for another row to explain the channel's history, so the attribution is ambiguous.
  function anyStoredSnapOverlapsRow(chId,otherRowId,legacy,stored=channelManualSnapshots(chId)){
    if(stored.length===0)return false;
    const keys=rowSnapshotKeys(otherRowId,legacy);
    return stored.some(s=>keys.has(legacySnapshotKey(s)));
  }
  // web-r15 GA1: snapshot evidence never joins two different platforms or two different official account IDs.
  const channelIdentityCompatible=(ch,parsed)=>ch.platform===parsed.platform&&!(parsed.externalId&&ch.externalId&&ch.externalId!==parsed.externalId);
  const hasManualImportPosts=chId=>store.all('posts').some(p=>p.channelId===chId&&p.source==='manual-import');
  function legacyLinkedChannel(rowId,legacy){
    const ids=new Set();
    for(const p of legacyPosts(legacy)){if(p?.channelId!==rowId||p.id==null)continue;const post=store.get('posts','legacy:'+p.id);if(post?.channelId)ids.add(post.channelId);}
    if(ids.size!==1)return null;
    const ch=store.get('channels',[...ids][0]);
    return ch&&(!ch.legacyId||ch.legacyId===rowId)?ch:null;
  }
  // Only runs when no channel matched by legacyId, legacy posts or address: an unlinked channel whose manual snapshots all come from this row
  // (an old snapshot-only import that was renamed since) is adopted. Any ambiguity is reported as a conflict instead of guessing or duplicating.
  function legacySnapshotFallback(rowId,parsed,legacy,scopeRowIds){
    const none={channel:null,conflict:false};
    if(!legacyChannelSnapshots(legacy).some(s=>s?.channelId===rowId&&s.date))return none;
    const cand=store.all('channels').filter(ch=>!ch.legacyId&&!hasManualImportPosts(ch.id)&&storedSnapsBelongToRow(ch.id,rowId,legacy));
    if(cand.length===0)return none;
    if(cand.length>1)return {channel:null,conflict:true};
    const ch=cand[0];
    if(!channelIdentityCompatible(ch,parsed))return {channel:null,conflict:true};
    const stored=channelManualSnapshots(ch.id);
    if(scopeRowIds.some(otherId=>otherId!==rowId&&anyStoredSnapOverlapsRow(ch.id,otherId,legacy,stored)))return {channel:null,conflict:true};
    return {channel:ch,conflict:false};
  }
  // web-r12 GA1: before a rename drops the old address, find the legacy ledger row this channel was actually imported from so its legacyId survives. Any read failure keeps the old behavior.
  // web-r13 GA2 · web-r14 GA5: a bare URL match or a shared snapshot date is not import history. Snapshot evidence must match dates and values,
  // belong to this row alone, and the channel must hold no extra manual snapshots from another row.
  // web-r15 GA3: another row sharing even one stored snapshot leaves the channel unlinked.
  async function legacyRowIdForChannel(channel){
    try{
      const map=JSON.parse(await readFile(legacyMapPath,'utf8'));const rows=Array.isArray(map?.queries?.channels?.rows)?map.queries.channels.rows:[];
      const current=canonicalOf(channel.canonicalUrl);
      let legacy=null;try{legacy=JSON.parse(await readFile(legacyRecordsPath,'utf8'));}catch{legacy=null;}
      const scoped=rows.filter(legacyImportScope),rowIds=new Set(scoped.map(row=>row.id));
      const takenElsewhere=rowId=>store.all('channels').some(x=>x.id!==channel.id&&x.legacyId===rowId);
      const matched=new Set();
      for(const p of legacyPosts(legacy)){if(!rowIds.has(p?.channelId)||p.id==null)continue;if(store.get('posts','legacy:'+p.id)?.channelId===channel.id)matched.add(p.channelId);}
      if(matched.size===1){const rowId=[...matched][0];return takenElsewhere(rowId)?null:rowId;}
      if(matched.size>1)return null;
      if(hasManualImportPosts(channel.id))return null;
      const stored=channelManualSnapshots(channel.id);
      for(const row of scoped){
        let parsedRow=null;try{parsedRow=normalizeChannelUrl(row.publicUrl);}catch{continue;}
        if(parsedRow.canonicalUrl!==current)continue;
        if(!channelIdentityCompatible(channel,parsedRow))continue;
        if(!storedSnapsBelongToRow(channel.id,row.id,legacy,stored))continue;
        if([...rowIds].some(otherId=>otherId!==row.id&&anyStoredSnapOverlapsRow(channel.id,otherId,legacy,stored)))continue;
        if(takenElsewhere(row.id))continue;
        return row.id;
      }
    }catch{}
    return null;
  }
  async function importLegacy(user){admin(user);const map=JSON.parse(await readFile(legacyMapPath,'utf8'));
    let legacy={posts:[],snapshots:[],channelSnapshots:[]};try{legacy=JSON.parse(await readFile(legacyRecordsPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    return store.transaction(()=>{const mappings=new Map(),added=[],skipped=[];
      const scopeRowIds=map.queries.channels.rows.filter(legacyImportScope).map(row=>row.id);
      for(const row of map.queries.channels.rows){if(!legacyImportScope(row))continue;
        let parsed;try{parsed=normalizeChannelUrl(row.publicUrl);}catch{skipped.push({id:row.id,url:row.publicUrl,reason:'지원하지 않는 주소라 예전 기록장에 그대로 뒀어요.'});continue;}
        let c=store.all('channels').find(x=>x.legacyId&&x.legacyId===row.id)||legacyLinkedChannel(row.id,legacy)||null;
        if(!c){
          // web-r14 GA3: an address match always wins over snapshot inference, and a channel already linked to another ledger row is never duplicated.
          const byUrl=store.all('channels').find(x=>canonicalOf(x.canonicalUrl)===parsed.canonicalUrl);
          if(byUrl&&byUrl.legacyId&&byUrl.legacyId!==row.id){skipped.push({id:row.id,url:row.publicUrl,reason:'이미 다른 예전 기록과 연결된 채널이 같은 주소를 쓰고 있어 건너뛰었어요.'});continue;}
          // web-r15 GA1: the same official account ID is the same account even at another address, so it is linked or reported, never duplicated.
          const byExternalId=parsed.externalId?store.all('channels').filter(x=>x.platform===parsed.platform&&x.externalId===parsed.externalId):[];
          if(byExternalId.some(x=>x.legacyId&&x.legacyId!==row.id)){skipped.push({id:row.id,url:row.publicUrl,reason:'이미 다른 예전 기록과 연결된 채널이 같은 공식 계정을 쓰고 있어 건너뛰었어요.'});continue;}
          c=byUrl||byExternalId[0]||null;
        }
        if(!c){
          // web-r14 GA2: a renamed snapshot-only channel from an older manual import is adopted instead of duplicated; ambiguity is skipped.
          const snap=legacySnapshotFallback(row.id,parsed,legacy,scopeRowIds);
          if(snap.conflict){skipped.push({id:row.id,url:row.publicUrl,reason:'예전 수동 가져오기 스냅샷과 겹치는 기존 채널이 있어 귀속을 확정한 뒤 다시 가져와 주세요.'});continue;}
          if(snap.channel)c=snap.channel;
        }
        if(c&&!c.legacyId){c={...c,legacyId:row.id};store.put('channels',c.id,c);}
        if(!c){const id=randomUUID();c={...parsed,id,displayName:[row.brand,row.country,row.handle].filter(Boolean).join(' · '),ownerIds:[user.id],active:true,status:'not-connected',createdAt:clock(),teamId:user.teamId||null,legacyId:row.id};store.put('channels',id,c);seedOwnership(store,c,clock());added.push(id);}
        mappings.set(row.id,c.id);
      }
      for(const p of legacy.posts){const channelId=mappings.get(p.channelId);if(!channelId)continue;const id='legacy:'+p.id;store.put('posts',id,{...p,id,channelId,source:'manual-import'});}
      for(const s of legacy.snapshots){const postId='legacy:'+s.postId;if(!store.get('posts',postId))continue;const id=`${postId}:${s.date}`;store.put('snapshots',id,{...s,id,postId,source:'manual-import'});}
      for(const s of legacy.channelSnapshots){const channelId=mappings.get(s.channelId);if(!channelId)continue;const id=`${channelId}:${s.date}`;store.put('channelSnapshots',id,{...s,id,channelId,source:'manual-import'});}
      audit(user,'import-legacy',`${added.length} channels`);return {added:added.length,skipped};});
  }
  const respondStatic=createStaticResponder({maxEntries:384,maxDigestEntries:512,maxBytes:32*1024*1024});
  // GET /의 첫 화면 스타일 · 스크립트를 /ws-bundle.css · /ws-bundle.js 둘로 묶는다(개별 파일 주소는 그대로 남는다).
  // dataDir 아래에 최근 번들 스냅샷을 제한 보관해 정적 세트 교체 뒤 프로세스가 재시작돼도 직전 HTML의 ?v= 요청이 깨지지 않는다(GA6).
  const workspaceBundler=createWorkspaceBundler({cacheDir:join(dataDir,'ws-bundle-cache')});
  // Only assets directly named by the public workspace entry may be immutable.
  // A new static set may name new ones, so the list follows the entry being served.
  let versionedEntry=null,versionedCompanyAssets=new Set();
  function companyVersionedAssets(){
    let entry=staticSet.file(join(here,'public/index.html'));if(entry===versionedEntry)return versionedCompanyAssets;
    let content;try{content=readFileSync(entry);}catch(error){if(entry===join(here,'public/index.html'))throw error;entry=join(here,'public/index.html');content=readFileSync(entry);}
    const next=publicScriptAndStylePaths(content,'/');next.delete('/notification-sw.js');versionedEntry=entry;versionedCompanyAssets=next;return next;
  }
  companyVersionedAssets();
  // 지금 내보낼 워크스페이스 입구 문서. 정적 세트에 없거나 읽을 수 없으면 이미지의 사본으로 돌아간다(companyVersionedAssets와 같은 기준).
  function companyEntryPath(){companyVersionedAssets();return versionedEntry;}
  function responseHeaders(type){return{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"};}
  function withVaryAcceptEncoding(headers,res){
    const existing=res.getHeader?.('vary');
    if(!existing)return {...headers,'Vary':'Accept-Encoding'};
    const list=String(existing).split(',').map(v=>v.trim().toLowerCase());
    return list.includes('accept-encoding')?headers:{...headers,'Vary':`${existing}, Accept-Encoding`};
  }
  let dataResponseSeq=0;
  const dataVersionPath=rawUrl=>{
    const p=String(rawUrl||'').split('?')[0];
    return p==='/api/workspace-summary'||p==='/api/ops-approvals'||p.startsWith('/api/ops-approvals/')||p==='/api/tip-shares'||p.startsWith('/api/tip-shares/')||p==='/api/collected'||p.startsWith('/api/collected/')||p==='/api/workflow-board'||p.startsWith('/api/workflow-board/')||p==='/api/rsi-health'||p.startsWith('/api/rsi-health/')
      ||p==='/api/origin-board'||p.startsWith('/api/origin-board/')||p==='/api/ops-cockpit'||p.startsWith('/api/ops-cockpit/')||p==='/api/ops-quick-decisions';
  };
  function writeResponse(res,status,body,type='application/json; charset=utf-8'){
    const headers=responseHeaders(type);
    if(status===204||status===304){res.writeHead(status,headers);res.end();return;}
    if(!type.startsWith('application/json')){res.writeHead(status,headers);res.end(res.req?.method==='HEAD'?undefined:body);return;}
    const versionHeader=status>=200&&status<300&&typeof store.dataVersion==='function'&&dataVersionPath(res.req?.url)?{'X-SYNK-Data-Version':`${store.dataVersion()}:${++dataResponseSeq}`}:{};
    const jsonHeaders={...headers,...versionHeader};
    const raw=Buffer.from(JSON.stringify(body));
    if(raw.length>=1024){
      const outHeaders=withVaryAcceptEncoding(jsonHeaders,res);
      if(acceptsGzip(res.req?.headers?.['accept-encoding'])){
        const zipped=gzipSync(raw,{level:1});
        if(zipped.length<raw.length){
          res.writeHead(status,{...outHeaders,'Content-Encoding':'gzip','Content-Length':String(zipped.length)});
          res.end(res.req?.method==='HEAD'?undefined:zipped);
          return;
        }
      }
      res.writeHead(status,{...outHeaders,'Content-Length':String(raw.length)});
      res.end(res.req?.method==='HEAD'?undefined:raw);
      return;
    }
    res.writeHead(status,{...jsonHeaders,'Content-Length':String(raw.length)});
    res.end(res.req?.method==='HEAD'?undefined:raw);
  }
  function send(res,status,body,type='application/json; charset=utf-8'){messenger.disconnectRevoked();writeResponse(res,status,body,type);}
  // 이미 글자로 만든 큰 JSON을 보낸다. 압축은 따로 도는 줄(zlib 스레드)에 맡겨 다른 요청이 기다리지 않는다.
  // 압축을 기다리는 사이 로그아웃하거나 권한이 바뀔 수 있어, 보내기 직전에 still()로 다시 본다. 거짓이면 보내지 않고 false를 준다.
  async function sendJson(res,status,raw,still=()=>true){
    if(!still())return false;raw=Buffer.isBuffer(raw)?raw:Buffer.from(raw);const zipped=raw.length>=1024&&acceptsGzip(res.req?.headers?.['accept-encoding'])?await compressJsonBody(raw):null;
    if(res.destroyed||res.headersSent)return true;if(!still())return false;messenger.disconnectRevoked();
    const headers=raw.length>=1024?withVaryAcceptEncoding(responseHeaders('application/json; charset=utf-8'),res):responseHeaders('application/json; charset=utf-8'),out=zipped||raw;
    res.writeHead(status,{...headers,...(zipped?{'Content-Encoding':'gzip'}:{}),'Content-Length':String(out.length)});res.end(res.req?.method==='HEAD'?undefined:out);return true;
  }
  // 성과와 화제처럼 셈이 많은 응답은 짧게 끊어 만들며 사이사이 다른 요청에 차례를 준다. 한꺼번에 여러 벌을 짓지 않게 하나씩 차례로 만든다.
  // 만드는 사이 로그아웃하거나 볼 수 있는 채널이 바뀌었으면 보내지 않고, 지금 권한으로 다시 만든다(social-routes의 답글함 응답과 같은 약속).
  let reportTurn=Promise.resolve();
  const takeTurn=work=>{const turn=reportTurn.then(work);reportTurn=turn.then(()=>{},()=>{});return turn;};
  const reportAccess=id=>{const live=store.get('users',id);return JSON.stringify([live,live?visibleChannels(live).map(c=>[c.id,canReadChannel(live,c)]):[]]);};
  async function sendInSlices(req,res,auth,stepsFor,type='application/json; charset=utf-8'){
    const json=type.startsWith('application/json');
    const authorize=()=>{if(stopRequested)throw httpError('서버가 종료 중입니다.',503);const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
    for(let tries=0;tries<3;tries++){
      let access;
      const build=()=>{if(res.destroyed)return null;const live=authorize();access=reportAccess(live.id);return finishInSlices(function*(){const made=yield* stepsFor(live);return json?yield* jsonSteps(made):made;}(),{abandoned:()=>res.destroyed||stopRequested});};
      const made=await takeTurn(build),still=()=>reportAccess(authorize().id)===access;
      if(res.destroyed)return;
      if(json?await sendJson(res,200,made,still):still()){if(!json)send(res,200,made,type);return;}
    }
    throw httpError('계정 권한이 방금 바뀌었어요. 잠시 후 새로고침해 주세요.',409);
  }
  const encodeResearchJson=createJsonCompressor();
  async function body(req,{maxBytes=768000,maxChars=256000}={}){
    if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')throw httpError('JSON 입력이 필요합니다.');
    const chunks=[];let bytes=0;
    for await(const part of req.iterator({destroyOnReturn:false})){bytes+=part.length;if(bytes>maxBytes){req.resume();throw httpError('입력이 너무 큽니다. 내용이나 항목 수를 줄여 주세요.',413);}chunks.push(part);}
    let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{throw httpError('UTF-8 JSON 입력을 확인해 주세요.');}
    if(raw.length>maxChars)throw httpError('입력이 너무 큽니다. 내용이나 항목 수를 줄여 주세요.',413);
    try{return JSON.parse(raw);}catch{throw httpError('입력 형식을 확인해 주세요.');}
  }
  const quoteResponse=createQuoteResponseRoutes({origin,store,websiteInquiries,clock,body,clientAddress});
  const server=createServer(async(req,res)=>{try{
    if(req.headers.host!==originUrl.host&&!(options.allowTestHost&&req.headers.host?.startsWith('127.0.0.1:')))throw httpError('등록된 회사 주소로 접속해 주세요.',403);
    const url=new URL(req.url,origin),path=url.pathname,method=req.method;
    // Entry reads precede employee session handling and messenger cleanup. They
    // create no company/customer/project session and always use writeResponse.
    if((path==='/api/native/entry/destinations'||path==='/api/customer/entry/destinations')&&await entryDestinations(req,res,url))return;
    if(path.startsWith('/quote/')||path.startsWith('/api/quote/'))return await quoteResponse(req,res,url);
    if((path.startsWith('/solio-cake/')||path.endsWith('/solio/cake-inbox'))&&await cakeInbox.handle(req,res,url))return;
    if(path===SOLIO_BIZPLAN_REVIEW_PATH&&await solioBizplanReview(req,res,url))return;
    if (path === SOLIO_WORK_PATH && await solioWork(req, res, url)) return;
    if ((path === '/api/native/solio/plan' || path.startsWith('/api/store/solio-plan/')) && await solioBilling.route(req, res, url)) return;
    if (path === SOLIO_SCENES_PATH && await solioScenes(req, res, url)) return;
    if (path === SOLIO_ORDERS_PATH && await solioOrders(req, res, url)) return;
    if(path===SOLIO_FEEDBACK_PATH&&await solioFeedback(req,res,url))return;
    if(isSolioMotifPath(path)&&await solioMotif(req,res,url))return;
    if(solioMotifPhase3&&isSolioMotifPhase3Path(path)&&path.startsWith('/api/native/')&&await solioMotifPhase3(req,res,url))return;
    if((path.startsWith('/api/native/solio/starter/')||path.startsWith('/api/store/solio-starter/'))&&await solioStarterRoutes(req,res,url))return;
    if(isBookStorePath(path)&&await bookStoreRoutes(req,res,url))return;
    if(designTemplatesRoutes&&path==='/api/native/solio/design-templates'&&await designTemplatesRoutes(req,res,{url}))return;
    if((path==='/mentor-review'||path==='/mentor-review.js'||path==='/mentor-review.css'||path.startsWith('/api/admin/solio-mentor/')||path.startsWith('/api/mentor-portal/'))&&await solioMentorOps(req,res,url))return;
    // PATH 앱 학생 경로: Bearer만 받고 쿠키 · 세션을 만들지 않는다. 고객 경로와 직원 세션 확인보다 먼저 끝내고, 오류 답에도 CORS 머리말을 싣는다.
    if(path.startsWith('/api/path-student/')&&await pathStudentRoutes(req,res,url))return;
    // 공개 무료 진단(12-07): 세션 · 쿠키 없이 받는다. synk.im에서만 CORS를 열고(오류 답에도 싣는다), 같은 출처 · 출처 없는 요청도 받는다. 문턱은 주소(IP)마다.
    if(path==='/pulse/api/free-audit'){
      const from=req.headers.origin,cors=from==='https://synk.im'?{'Access-Control-Allow-Origin':'https://synk.im','Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}:{Vary:'Origin'};
      const answer=(status,value)=>{res.writeHead(status,{...responseHeaders('application/json; charset=utf-8'),...cors});res.end(JSON.stringify(value));};
      if(method==='OPTIONS'){res.writeHead(204,{'Cache-Control':'no-store',...cors});return res.end();}
      try{
        if(method!=='POST')throw httpError('진단 요청을 확인해 주세요.',405);
        if(from&&from!==origin&&from!=='https://synk.im')throw httpError('SYNK 화면에서 다시 시도해 주세요.',403);
        if(url.search)throw httpError('주소를 확인해 주세요.');
        const input=await body(req,{maxBytes:24000,maxChars:12000});
        return answer(200,await pulseAudit.run(input,{client:clientAddress(req)}));
      }catch(error){
        const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<500?error.status:500;
        // 5xx는 장애 추적을 위해 서버 로그에 남긴다(입력 글 · 연락처는 남기지 않는다 — CC8).
        if(status>=500)console.error('[pulse] free-audit failed',error?.code||'',error?.message||String(error));
        return answer(status,{error:status<500?safeError(error.message):'잠시 뒤에 다시 시도해 주세요.',...(/^SYNK_PULSE_AUDIT_[A-Z_]+$/.test(String(error?.code||''))?{code:error.code}:{})});
      }
    }
    // 공통 초대 조회(2026-11-14 계약 · 회사67 이후 별도 검수): 같은 출처의 작은 JSON {token} 하나만 받는다. 쿼리 · 임의 목적지 · 클라이언트가 주장한 종류는 받지 않는다.
    // 직원 · 고객 초대의 기존 읽기 확인을 서버가 둘 다 돌려 정확히 한쪽만 맞을 때 종류와 고정 상대 목적지만 준다. 둘 다 맞거나 둘 다 틀리면 같은 오류다.
    // 세션 · 기기 복구 · 쿠키 · send(메신저 정리)보다 먼저 끝내고 writeResponse로만 답한다(오류도 마지막 catch의 writeResponse). 아무것도 쓰지 않으며 인증 · 수락이 아니다.
    // 저장소 · JSON 오류는 시도 몫만 돌려주고 그대로 던진다 — 다른 종류의 초대로 바꾸지 않는다. 원문 토큰은 응답 · 오류 · 기록에 싣지 않는다.
    if(path==='/api/invite/inspect'){
      if(method!=='POST')throw httpError('초대 확인 요청을 확인해 주세요.',405);
      if(req.headers.origin!==origin)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      if(url.search)throw httpError('초대 확인 주소를 확인해 주세요.');
      const input=await body(req,{maxBytes:1024,maxChars:512});
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||typeof input.token!=='string'||!input.token||input.token.length>200)throw httpError('초대 코드를 확인해 주세요.');
      const release=inviteLookupIp.reserve(clientAddress(req));let employee,customer;
      try{
        try{employee=Boolean(workspaceProfiles.check(input.token).invitation);}
        catch(error){
          // Request validation is complete. This check validates the stored
          // employee profile; do not report its corruption as caller input.
          if(error?.status===400&&error.code==='WORKSPACE_ACCESS')throw httpError('저장된 초대 정보를 확인하지 못했습니다.',500);
          throw error;
        }
        customer=clientProjects.checkInvite(input.token)===true;
      }catch(error){release();throw error;}
      if(employee===customer)throw httpError(INVITE_LOOKUP_REFUSED,403);
      release();
      return writeResponse(res,200,employee?{version:1,kind:'employee',destination:'/'}:{version:1,kind:'customer',destination:'/pulse-app/'});
    }
    const workspaceFeature=workspaceRouteFeature(path);
    // 업무 칸 권한은 SYNK ID 확인과 상관없이 쿠키의 직원으로 먼저 본다. 쉬던 세션은 아직 확인 전이라 session()이 비어도 칸을 건너뛰지 않는다(12-04).
    if(workspaceFeature){const current=rawSession(req);if(current)requireWorkspaceFeature(current.user,workspaceFeature);}
    if(method==='GET'&&path==='/api/creative-research/time'){if(url.search)throw httpError('현재 시각 주소를 확인해 주세요.');return writeResponse(res,200,creativeResearchTime(clock()));}
    // Customer capabilities never create a staff session or grant workspace access.
    // 공개 의뢰서(2026-11-04): 초대 없는 손님의 초안 경로. 고객 세션과 따로 돌고, 쓰기는 같은 출처 · 초안 csrf · 문턱을 지나야 한다(pulse-requests.mjs).
    // 공개 첫 화면의 언어(다국어 판 2): 초대 · 의뢰 초안 없이 읽는다. 공개 메뉴 언어만 싣는다(스위치가 꺼져 있으면 한국어 하나).
    if(method==='GET'&&path==='/pulse/api/features'){if(url.search)throw httpError('주소를 확인해 주세요.');return send(res,200,{features:pulseFeatures.publicView()});}
    // 접수 상태(운영 조각 3): 누구나 읽는다 — 상태 · 다시 여는 날 · 담당자가 손님에게 적은 안내뿐이고 건수 · 이름은 없다. 손님마다 다르지 않아 잠깐 캐시해도 된다.
    if(method==='GET'&&path==='/pulse/api/availability'){if(url.search)throw httpError('주소를 확인해 주세요.');res.writeHead(200,{...responseHeaders('application/json; charset=utf-8'),'Cache-Control':'public, max-age=30'});const view=pulseCapacity.publicView();return res.end(JSON.stringify(view.state==='full'&&pulseWaitlist.available()?{...view,notify:true}:view));}
    // 알림 명단(운영 조각 6-C, pulse-waitlist.mjs): 대기까지 찬 동안 「열리면 메일로 알려 드릴까요?」 — 같은 출처 · 작은 몸통 · 주소(IP)마다 문턱, 늘 같은 답.
    if(path==='/pulse/api/waitlist'){
      if(method!=='POST')throw httpError('알림 요청을 받지 못했어요. 다시 시도해 주세요.',405);
      if(req.headers.origin!==origin)throw httpError('PULSE 화면에서 다시 시도해 주세요.',403);
      const input=await body(req,{maxBytes:2000,maxChars:1000});
      // 문턱 글은 이 칸의 말로(공용 문턱 글은 「로그인 요청이 많습니다」 — 최종 화면 검수).
      try{waitlistIp.reserve(clientAddress(req));}catch(error){if(error?.status===429)throw Object.assign(httpError('알림 요청이 많았어요. 한 시간쯤 뒤에 이 화면에서 다시 남겨 주세요.',429),{code:'SYNK_PULSE_WAITLIST_BUSY'});throw error;}
      return send(res,200,pulseWaitlist.register(input));
    }
    if(path==='/pulse/api/request'||path.startsWith('/pulse/api/request/')){
      const requestToken=(req.headers.cookie||'').match(/(?:^|;\s*)synk_pulse_request=([A-Za-z0-9_-]+)/)?.[1];
      const csrf=req.headers['x-pulse-csrf'],draftFile=path.match(/^\/pulse\/api\/request\/media\/([a-f0-9-]{36})$/);
      if(method==='GET'&&path==='/pulse/api/request')return send(res,200,{...pulseRequests.read(requestToken),features:pulseFeatures.publicView()});
      if(['GET','HEAD'].includes(method)&&draftFile)return await streamDraftFile(res,pulseRequests.draftFilePath(requestToken,draftFile[1]),req);
      if(req.headers.origin!==origin)throw httpError('PULSE 화면에서 다시 시도해 주세요.',403);
      if(method==='DELETE'&&draftFile)return send(res,200,await pulseRequests.removeFile(requestToken,csrf,draftFile[1]));
      if(method==='POST'&&path==='/pulse/api/request/media')return send(res,201,await pulseRequests.receive(req,requestToken,csrf,{client:clientAddress(req)}));
      // 주소 먼저 읽기(12-14 B판 의뢰서)와 상세페이지 캡처로 읽기(12-15). 두 길 모두 토큰을 보고 번호표를 받은 뒤에 몸통을 받는다(readPage).
      // 못 읽어도 200(read.ok:false)이고, 서버 전체 28초 안에 끝난다(pulse-request-read.mjs READ_LIMITS). 캡처는 그림을 JSON 안의 base64로 받으니 그 길만 몸통 한도가 크다(석 장, 장마다 1.5MB 안).
      if(method==='POST'&&(path==='/pulse/api/request/read'||path==='/pulse/api/request/read-capture')){
        const capture=path==='/pulse/api/request/read-capture',most=capture?{maxBytes:REQUEST_LIMITS.captureBody,maxChars:REQUEST_LIMITS.captureBody}:{maxBytes:40000,maxChars:20000};
        // 손님이 읽기를 멈추거나 창을 닫으면 연결이 끊기고 이 신호가 꺼진다. 받을 화면이 없는 읽기는 초안에 적지 않는다.
        const open=new AbortController();res.once('close',()=>open.abort());
        return send(res,200,await pulseRequests.readPage(()=>body(req,most),requestToken,csrf,{client:clientAddress(req),capture,signal:open.signal}));
      }
      if(method!=='POST')throw httpError('의뢰서 요청을 확인해 주세요.',405);
      const input=await body(req,{maxBytes:40000,maxChars:20000});
      // 내 모델 다시 쓰기 붙이기의 증표(판 4, 설계 4-1): 초안 쿠키 + 초안 CSRF, 아직 보내지 않은 초안만. 스위치가 꺼져 있으면 없는 주소.
      if(path==='/pulse/api/request/persona-proof'){if(!pulseFeatures.read().myModels)throw httpError('의뢰서 요청을 확인해 주세요.',404);pulseProofIp.reserve(clientAddress(req));return send(res,200,pulseWorkspaces.draftProof(requestToken,csrf,input));}
      if(path==='/pulse/api/request/start'){const {token,draft}=pulseRequests.start(input,{client:clientAddress(req)});setPulseCookie(res,'synk_pulse_request',token,REQUEST_LIMITS.tokenDays*86400);return send(res,201,{draft});}
      if(path==='/pulse/api/request/save')return send(res,200,pulseRequests.save(requestToken,csrf,input,{client:clientAddress(req)}));
      if(path==='/pulse/api/request/submit'){
        const {session,csrf:customerCsrf,...receipt}=await pulseRequests.submit(requestToken,csrf,input,{client:clientAddress(req)});
        if(session){setPulseCookie(res,'synk_pulse_session',session,43200);setPulseCookie(res,'synk_pulse_request','',0);}
        // 접수 확인 메일(판 4): 메일이 켜져 있으면 30초 뒤 한 통. 메일 쪽 문제는 접수를 막지 않는다.
        if(!receipt.duplicate&&receipt.projectId)try{pulseMail.receipt(receipt.projectId);}catch{/* 접수증이 같은 안내를 한다 */}
        return send(res,201,{...receipt,link:`${origin}/pulse-app/#invite=${receipt.invite}`});
      }
      throw httpError('의뢰서 요청을 확인해 주세요.',404);
    }
    // 메일 코드로 다시 열기(판 4, pulse-mail-open.mjs): 세션 없이 오는 손님의 길 — 같은 출처 · 작은 몸통 · 주소(IP)마다 문턱.
    // 요청은 늘 같은 답이고, 확인이 맞으면 /pulse/api/open과 같은 기기 처리를 한 뒤 손님 세션을 심는다.
    if(path==='/pulse/api/mail-open'||path.startsWith('/pulse/api/mail-open/')){
      if(method==='GET'&&path==='/pulse/api/mail-open'){if(url.search)throw httpError('주소를 확인해 주세요.');return send(res,200,{available:pulseMailOpen.available()});}
      if(method!=='POST')throw httpError('다시 열기 요청을 확인해 주세요.',405);
      if(req.headers.origin!==origin)throw httpError('PULSE 화면에서 다시 시도해 주세요.',403);
      const input=await body(req,{maxBytes:2000,maxChars:1000});
      if(path==='/pulse/api/mail-open'){mailOpenIp.reserve(clientAddress(req));return send(res,200,pulseMailOpen.request(input));}
      if(path!=='/pulse/api/mail-open/verify'&&path!=='/pulse/api/mail-open/pick')throw httpError('다시 열기 요청을 확인해 주세요.',404);
      const release=mailVerifyIp.reserve(clientAddress(req));
      const result=path==='/pulse/api/mail-open/verify'?pulseMailOpen.verify(input):pulseMailOpen.pick(input);
      release();
      if(result.choices)return send(res,200,{choices:result.choices});
      const deviceToken=(req.headers.cookie||'').match(/(?:^|;\s*)synk_pulse_device=([A-Za-z0-9_-]+)/)?.[1];
      const previous=clientProjects.devices.read(deviceToken),opened=clientProjects.session(result.opened.session);
      if(previous&&previous.row.id===opened.row.id&&previous.row.inviteRevision===opened.row.inviteRevision)clientProjects.devices.bind(opened,previous);
      else if(deviceToken){if(previous){clientProjects.devices.forget(previous.auth.hash);await deviceNotifications.revokeSession(previous.auth.hash);}setPulseCookie(res,'synk_pulse_device','',0);}
      setPulseCookie(res,'synk_pulse_session',result.opened.session,43200);
      return send(res,200,customerStateWithFeatures(result.opened.session));
    }
    // 읽기 전용 팀원 · 대표님 공유 링크(2026-12-07): 세션 없는 공개 읽기 경로. POST로 토큰을 받아 HttpOnly 쿠키를 심고, 미디어도 같은 쿠키로 검증 서빙한다.
    if(path==='/pulse/api/shared/open'){
      if(method!=='POST')throw httpError('고객 요청을 찾을 수 없습니다.',405);
      if(req.headers.origin!==origin)throw httpError('PULSE 화면에서 다시 시도해 주세요.',403);
      if(url.search)throw httpError('주소를 확인해 주세요.');
      const input=await body(req,{maxBytes:2000,maxChars:500});
      const release=pulseShareAttempts.reserve(clientAddress(req));
      const view=pulseShare.publicView(input?.token);
      release();
      const prior=res.getHeader('Set-Cookie'),sharePath=`/pulse/api/shared/media/${encodeURIComponent(view.project.id)}`,shareCookie=`synk_pulse_share=${encodeURIComponent(input.token)}; Path=${sharePath}; HttpOnly; SameSite=Strict; Max-Age=43200${originUrl.protocol==='https:'?'; Secure':''}`;
      res.setHeader('Set-Cookie',[...(prior?Array.isArray(prior)?prior:[prior]:[]),shareCookie]);
      return send(res,200,view);
    }
    const sharedMediaScoped=path.match(/^\/pulse\/api\/shared\/media\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/i);
    if(sharedMediaScoped){
      if(!['GET','HEAD'].includes(method))throw httpError('고객 요청을 찾을 수 없습니다.',405);
      if(url.search&&url.search!=='?download=1')throw httpError('주소를 확인해 주세요.');
      const expectedProjectId=sharedMediaScoped[1];
      const versionId=sharedMediaScoped[2];
      const rawCookie=(req.headers.cookie||'').match(/(?:^|;\s*)synk_pulse_share=([A-Za-z0-9_%-]+)/)?.[1]||'';
      let shareToken='';try{shareToken=decodeURIComponent(rawCookie);}catch{shareToken='';}
      const release=pulseShareAttempts.reserve(clientAddress(req));
      const doc=pulseShare.mediaDoc(shareToken,versionId,expectedProjectId);
      release();
      return await serveDeliveryMedia(req,res,store.directory,doc,()=>pulseShare.mediaDoc(shareToken,versionId,expectedProjectId),{download:url.search==='?download=1'});
    }
    if(path.startsWith('/pulse/api/')){
      const deviceToken=(req.headers.cookie||'').match(/(?:^|;\s*)synk_pulse_device=([A-Za-z0-9_-]+)/)?.[1];
      let customerToken=(req.headers.cookie||'').match(/(?:^|;\s*)synk_pulse_session=([A-Za-z0-9_-]+)/)?.[1];
      // Recover the short editing session from a separately consented device.
      // Invalid POST origins must not refresh any capability or cookie.
      if(path!=='/pulse/api/open'&&(method==='GET'||method==='HEAD'||req.headers.origin===origin)){
        try{clientProjects.session(customerToken);}catch(error){
          if(error.status!==401)throw error;
          const recovered=clientProjects.devices.resume(deviceToken);
          if(recovered){customerToken=recovered.raw;setPulseCookie(res,'synk_pulse_session',customerToken,43200);}
        }
      }
      const renewCustomerDevice=()=>{
        const {auth}=clientProjects.session(customerToken),device=clientProjects.devices.read(deviceToken);
        if(device&&auth.body.deviceHash===device.auth.hash){const renewed=clientProjects.devices.touch(deviceToken);pulseDeviceCookie(res,deviceToken,renewed);}
      };
      // 손님 전체 받기(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 3절): 요약은 손님 프로젝트 보기에 같은 순간으로
      // 실린다(pulse-studio.mjs customerState — 따로 받는 GET은 없다, 3회차 설계 검토 B). POST는 숨은 프레임의 양식으로 브라우저 다운로드에 바로 흘려보낸다. 출처 검사는 직원 묶음 경로와 같다(같은 출처이거나 Origin: null이면 Sec-Fetch-Site: same-origin과 양식 csrf). 양식 오류는 같은 출처 프레임만 읽는 JSON이다.
      if(path==='/pulse/api/delivery-archive'){
        const formRequest=req.headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded';
        try{
          if(url.search)throw httpError('주소를 확인해 주세요.');
          if(method!=='POST')throw httpError('고객 요청을 찾을 수 없습니다.',405);
          const sameOriginForm=formRequest&&req.headers.origin==='null'&&req.headers['sec-fetch-site']==='same-origin';
          if(req.headers.origin!==origin&&!sameOriginForm)throw httpError('PULSE 고객 화면에서 다시 시도해 주세요.',403);
          if(!formRequest)throw httpError('받을 파일을 다시 확인한 뒤 받아 주세요.');
          const chunks=[];let bytes=0;
          for await(const part of req.iterator({destroyOnReturn:false})){bytes+=part.length;if(bytes>1024){req.resume();throw httpError('받을 파일을 다시 확인한 뒤 받아 주세요.',413);}chunks.push(part);}
          let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{throw httpError('받을 파일을 다시 확인한 뒤 받아 주세요.');}
          const params=new URLSearchParams(raw),keys=[...params.keys()];
          if(new Set(keys).size!==keys.length||keys.length!==3||keys.some(key=>!['fingerprint','csrf','ticket'].includes(key))||!/^[a-f0-9]{64}$/.test(params.get('fingerprint')||'')||!/^[a-f0-9]{32}$/.test(params.get('ticket')||''))throw httpError('받을 파일을 다시 확인한 뒤 받아 주세요.');
          const {auth}=clientProjects.session(customerToken);
          if(params.get('csrf')!==auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
          let archive;const stop=new AbortController();
          // 본문을 읽는 사이 손님이 이미 떠났으면 close는 등록 전에 지나갔다 — 그 자리에서 그만둬 준비가 자리를 붙잡지 않게 한다(3회차 카본 C1).
          const abort=()=>{stop.abort();archive?.stream.destroy();};res.once('close',abort);if(res.destroyed||res.closed||req.socket?.destroyed)abort();
          try{
            archive=await customerDeliveryArchive.download(customerToken,{fingerprint:params.get('fingerprint'),signal:stop.signal});
            // 준비가 끝나는 사이 손님이 떠났으면 머리를 쓰지 않는다 — 위의 확인과 같은 넷을 본다(4회차 카본 D1).
            if(stop.signal.aborted||res.destroyed||res.closed||req.socket?.destroyed){archive.stream.destroy();return;}
            // 받기 표 쿠키(12-18 구현 검수 GA1): ZIP 헤더와 함께 보낸다 — 손님 화면은 이 쿠키가 보일 때만 받기가 시작됐다고 알린다(시간으로 어림하지 않는다).
            // 값은 화면이 만든 무작위 표뿐이고 5분 뒤 사라진다. 화면 스크립트가 읽어야 해서 HttpOnly를 붙이지 않는다.
            const ticketCookie=`pulse_archive_${params.get('ticket')}=1; Path=/pulse-app/; SameSite=Strict; Max-Age=300${originUrl.protocol==='https:'?'; Secure':''}`;
            const headers={...responseHeaders('application/zip'),'Content-Length':archive.contentLength,'Content-Disposition':`attachment; filename="pulse-delivery.zip"; filename*=UTF-8''${encodeURIComponent(archive.fileName).replace(/'/g,'%27')}`,'Set-Cookie':ticketCookie};
            res.writeHead(200,headers);
            await pipeline(archive.stream,res);return;
          }finally{res.off('close',abort);archive?.stream.destroy();}
        }catch(error){
          if(!formRequest||res.headersSent)throw error;
          const failure=publicRequestError(error,{production}),headers=responseHeaders('application/json; charset=utf-8');
          headers['X-Frame-Options']='SAMEORIGIN';headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'");
          res.writeHead(failure.status,headers);return res.end(JSON.stringify({error:safeError(failure.message),status:failure.status}));
        }
      }
      if(path==='/pulse/api/device-notifications'||path.startsWith('/pulse/api/device-notifications/')){
        if(url.search)throw httpError('고객 기기 알림 주소를 확인해 주세요.');
        const original=clientProjects.session(customerToken),principal=`pulse:${original.row.id}:${original.row.inviteRevision}`;
        const recheck=()=>{const current=clientProjects.session(customerToken);if(current.auth.hash!==original.auth.hash)throw httpError('고객 화면을 다시 열어 주세요.',401);return current;};
        const device=clientProjects.devices.current(original.auth.body.deviceHash),pushHash=device?.auth.hash||original.auth.hash;
        const provenDevice=device&&clientProjects.devices.read(deviceToken)?.auth.hash===device.auth.hash?device:null;
        if(method==='GET'&&path==='/pulse/api/device-notifications'){const result=await deviceNotifications.state(principal,pushHash);const current=recheck();return send(res,200,{...result,deviceConnection:clientProjects.devices.describe(provenDevice),sessionExpiresAt:current.auth.expiresAt,inviteExpiresAt:current.row.inviteExpiresAt});}
        const removeId=/^\/pulse\/api\/device-notifications\/([a-f0-9-]{36})$/.exec(path)?.[1];
        if(!(method==='POST'&&path==='/pulse/api/device-notifications'||method==='DELETE'&&removeId))throw httpError('고객 기기 알림 요청을 확인해 주세요.',405);
        if(req.headers.origin!==origin||req.headers['x-pulse-csrf']!==original.auth.body.csrf)throw httpError('고객 화면에서 기기 알림을 설정해 주세요.',403);
        const input=method==='POST'?await body(req):null;recheck();
        if(method==='POST'){
          const remembered=clientProjects.devices.remember(original,deviceToken);
          try{
            const result=await deviceNotifications.register(principal,remembered.device.auth.hash,input);recheck();
            clientProjects.devices.bind(original,remembered.device);const currentDevice=clientProjects.devices.touch(remembered.raw);
            if(device&&device.auth.hash!==currentDevice.auth.hash){clientProjects.devices.forget(device.auth.hash);await deviceNotifications.revokeSession(device.auth.hash);}
            pulseDeviceCookie(res,remembered.raw,currentDevice);
            return send(res,201,{...result,deviceConnection:clientProjects.devices.describe(currentDevice)});
          }catch(error){if(remembered.created){clientProjects.devices.forget(remembered.device.auth.hash);await deviceNotifications.revokeSession(remembered.device.auth.hash);}throw error;}
        }
        const removed=store.db.prepare('SELECT session_hash FROM web_push_subscriptions WHERE user_id=? AND id=?').get(principal,removeId);
        const result=await deviceNotifications.remove(principal,removeId);recheck();
        if(removed&&clientProjects.devices.current(removed.session_hash)){
          clientProjects.devices.forget(removed.session_hash,{keepSessionHash:removed.session_hash===pushHash?original.auth.hash:null});
          await deviceNotifications.revokeSession(removed.session_hash);
          if(removed.session_hash===pushHash)setPulseCookie(res,'synk_pulse_device','',0);
        }
        return send(res,200,result);
      }
      const requestFileRemove=path.match(/^\/pulse\/api\/studio\/request-file\/([a-f0-9-]{36})$/);
      if(method==='DELETE'&&requestFileRemove){
        if(req.headers.origin!==origin)throw httpError('PULSE 고객 화면에서 다시 시도해 주세요.',403);
        const {removed,...result}=pulseStudio.removeRequestFile(customerToken,req.headers['x-pulse-csrf'],requestFileRemove[1]);
        // 쓰기가 켜진 판에서는 파일이 같은 트랜잭션에서 늦춘 지우기에 적혀 removed가 비어 온다(studio-media-trash.mjs).
        if(removed)await pulseRequests.discardProjectFile(removed);renewCustomerDevice();return send(res,200,result);
      }
      if(method==='DELETE'&&path==='/pulse/api/share'){
        if(req.headers.origin!==origin)throw httpError('PULSE 고객 화면에서 다시 시도해 주세요.',403);
        const {auth,row}=clientProjects.session(customerToken);
        if(req.headers['x-pulse-csrf']!==auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
        const result=store.transaction(()=>{const r=pulseShare.revoke(row.id);audit({id:'customer:'+row.id},'pulse-share-revoked',row.id,{byKind:'customer'});return r;});
        renewCustomerDevice();return send(res,200,result);
      }
      if(method==='POST'){
        if(req.headers.origin!==origin)throw httpError('PULSE 고객 화면에서 다시 시도해 주세요.',403);
        if(path==='/pulse/api/notifications/read'){if(url.search)throw httpError('고객 알림 주소를 확인해 주세요.');const input=await body(req,{maxBytes:150000,maxChars:100000});return send(res,200,pulseLive.customerRead(customerToken,req.headers['x-pulse-csrf'],input));}
        // 의뢰 흐름의 파일(되묻기 답 · 자료 더 보내기 · 프로젝트 의뢰서). 초안과 같은 형식 · 문턱을 쓴다(pulse-requests.mjs).
        if(path==='/pulse/api/studio/request-file'){
          const csrf=req.headers['x-pulse-csrf'];
          const file=await pulseRequests.receiveProjectFile(req,{session:()=>{const context=clientProjects.session(customerToken);if(typeof csrf!=='string'||context.auth.body.csrf!==csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);return context;},client:clientAddress(req)});
          try{const result=pulseStudio.addRequestFile(customerToken,csrf,file);renewCustomerDevice();return send(res,201,result);}catch(error){await pulseRequests.discardProjectFile(file);throw error;}
        }
        // 방 안 의뢰서 읽기(12-18 초대 손님): 상세페이지 주소를 읽어 의뢰서를 채운다. 공개 읽기와 같은 차례와 문턱이고, 세션과 CSRF는 번호표를 받을 때 본다.
        // 손님이 읽기를 멈추거나 창을 닫으면 연결이 끊기고, 받을 화면이 없는 읽기는 의뢰서에 적지 않는다.
        if(path==='/pulse/api/studio/request-read'){
          const csrf=req.headers['x-pulse-csrf'],open=new AbortController();res.once('close',()=>open.abort());
          const result=await pulseRequests.readProjectPage(()=>body(req,{maxBytes:40000,maxChars:20000}),{ticket:()=>pulseStudio.startRequestRead(customerToken,csrf),begin:(turn,aborted)=>pulseStudio.beginRequestRead(customerToken,csrf,turn,aborted),finish:(turn,input)=>pulseStudio.finishRequestRead(customerToken,csrf,turn,input),client:clientAddress(req),signal:open.signal});
          renewCustomerDevice();return send(res,200,result);
        }
        // 문의 사진(운영 조각 8-B): 담당자에게 묻는 글에 붙일 JPG · PNG 한 장. 메시지 전용 자산으로 두고, 글에 붙이는 것은 문의 보내기(support의 photos)다.
        // 보내기 전에 끊긴 채 한 시간 지난 사진은 이때 거둬(removed) 커밋 뒤 디스크에서 지운다.
        if(path==='/pulse/api/studio/message-photo'){
          const csrf=req.headers['x-pulse-csrf'];
          const file=await pulseRequests.receiveMessagePhoto(req,{session:()=>{const context=clientProjects.session(customerToken);if(typeof csrf!=='string'||context.auth.body.csrf!==csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);return context;},client:clientAddress(req)});
          let result;try{result=pulseStudio.addMessagePhoto(customerToken,csrf,file);}catch(error){await pulseRequests.discardProjectFile(file);throw error;}
          const {removed,...state}=result;for(const old of removed||[])await pulseRequests.discardProjectFile(old).catch(()=>{});
          renewCustomerDevice();return send(res,201,state);
        }
        // 고객 전용 인물 사진을 고객 방에서 더 보낼 때(판 3). 인물 사진은 프로젝트 자료가 아니라 인물 출처 문서로 간다(초대 링크로 원본이 열리지 않는다).
        if(path==='/pulse/api/persona/source'){
          const csrf=req.headers['x-pulse-csrf'];
          const file=await pulseRequests.receivePersonaFile(req,{session:()=>{const context=clientProjects.session(customerToken);if(typeof csrf!=='string'||context.auth.body.csrf!==csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);return context;},client:clientAddress(req)});
          try{pulsePersonas.addSource(customerToken,csrf,file,file.purpose);}catch(error){await pulseRequests.discardProjectFile(file);throw error;}
          renewCustomerDevice();return send(res,201,customerStateWithFeatures(customerToken));
        }
        if(path==='/pulse/api/sales-upload'){
          const csrf=req.headers['x-pulse-csrf'];
          const initial=clientProjects.session(customerToken);
          if(typeof csrf!=='string'||initial.auth.body.csrf!==csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
          if(!canCustomerSalesUpload(initial.row))throw httpError('고객 요청을 찾을 수 없습니다.',404);
          let upload=null;
          try{
            upload=await pulseSalesUploads.receiveUpload(req);
            const verifySession=()=>{
              const cur=clientProjects.session(customerToken);
              if(cur.auth.hash!==initial.auth.hash||cur.auth.body.csrf!==csrf||cur.row.id!==initial.row.id)throw httpError('고객 화면을 다시 열어 주세요.',403);
              if(!canCustomerSalesUpload(cur.row))throw httpError('고객 요청을 찾을 수 없습니다.',404);
              return cur;
            };
            verifySession();
            await pulseSalesUploads.commitUpload(upload);
            const {entry}=pulseSalesUploads.addUpload(initial.row.id,upload,{by:'customer',verify:verifySession});
            upload=null;
            renewCustomerDevice();
            return send(res,201,{upload:{id:entry.id,kind:entry.kind,fileName:entry.fileName,at:entry.at,status:entry.status,parsedSummary:entry.parsedSummary},uploads:pulseSalesUploads.customerList(initial.row.id)});
          }catch(error){await pulseSalesUploads.discardUpload(upload).catch(()=>{});throw error;}
        }
        if(path==='/pulse/api/studio/media'){
          const csrf=req.headers['x-pulse-csrf'],revision=Number(req.headers['x-project-revision']);let upload;
          try{pulseStudio.assertCustomerUpload(customerToken,csrf,revision);upload=await receiveStudioMedia(req,store.directory,{allowAudio:true});pulseStudio.assertCustomerUpload(customerToken,csrf,revision);await commitStudioMedia(upload,store.directory);const result=pulseStudio.customerUpload(customerToken,csrf,revision,upload.metadata);upload=null;renewCustomerDevice();return send(res,201,result);}catch(error){await discardStudioMedia(upload,store.directory);throw error;}
        }
        const input=await body(req,{maxBytes:40000,maxChars:12000});
        if(path==='/pulse/api/open'){
          const release=pulseAttempts.reserve(clientAddress(req));
          const result=clientProjects.open(input.invite);release();
          const previous=clientProjects.devices.read(deviceToken),opened=clientProjects.session(result.session);
          if(previous&&previous.row.id===opened.row.id&&previous.row.inviteRevision===opened.row.inviteRevision)clientProjects.devices.bind(opened,previous);
          else if(deviceToken){if(previous){clientProjects.devices.forget(previous.auth.hash);await deviceNotifications.revokeSession(previous.auth.hash);}setPulseCookie(res,'synk_pulse_device','',0);}
          setPulseCookie(res,'synk_pulse_session',result.session,43200);
          return send(res,200,customerStateWithFeatures(result.session));
        }
        // 고객이 「이 기기 기억하기」를 눌렀을 때만 이 브라우저를 30일 기억한다(기기 알림 켜기와 같은 기기 기억, 알림 구독은 만들지 않음).
        // 기억한 기기는 초대 기한이 지나도 이어지고, 새 초대·접근 종료·연결 닫기로 끝난다(pulse-devices.mjs).
        if(path==='/pulse/api/remember-device'){
          if(url.search||Object.keys(input||{}).length)throw httpError('기기 기억 요청을 확인해 주세요.');
          const original=clientProjects.session(customerToken);if(req.headers['x-pulse-csrf']!==original.auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
          const previous=clientProjects.devices.current(original.auth.body.deviceHash),remembered=clientProjects.devices.remember(original,deviceToken);
          clientProjects.devices.bind(original,remembered.device);const currentDevice=clientProjects.devices.touch(remembered.raw);
          if(previous&&previous.auth.hash!==currentDevice.auth.hash){clientProjects.devices.forget(previous.auth.hash);await deviceNotifications.revokeSession(previous.auth.hash);}
          pulseDeviceCookie(res,remembered.raw,currentDevice);
          return send(res,201,{deviceConnection:clientProjects.devices.describe(currentDevice)});
        }
        // 고객 방이 「내 모델로 모아 두기」에 쓰는 증표(판 4, 설계 4-1): 초대 세션 + 고객 화면 CSRF. 스위치가 꺼져 있으면 없는 주소.
        if(path==='/pulse/api/project/workspace-proof'){if(!pulseFeatures.read().myModels)throw httpError('고객 요청을 찾을 수 없습니다.',404);pulseProofIp.reserve(clientAddress(req));return send(res,200,pulseWorkspaces.projectProof(customerToken,req.headers['x-pulse-csrf'],input));}
        if(path==='/pulse/api/persona/approve'){
          let result;try{result=pulsePersonas.approve(customerToken,req.headers['x-pulse-csrf'],input);}catch(error){if(error.code==='SYNK_PULSE_PERSONA_STALE')return send(res,409,{error:error.message,code:error.code,persona:error.persona});throw error;}
          renewCustomerDevice();return send(res,200,{...customerStateWithFeatures(customerToken),...(result.duplicate?{duplicate:true}:{})});
        }
        if(path==='/pulse/api/share'){
          const {auth,row}=clientProjects.session(customerToken);
          if(req.headers['x-pulse-csrf']!==auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
          const issued=store.transaction(()=>{const out=pulseShare.issue(row.id,{byKind:'customer',byName:row.customerName});audit({id:'customer:'+row.id},'pulse-share-issued',row.id,{byKind:'customer',expiresAt:out.expiresAt});return out;});
          renewCustomerDevice();
          return send(res,201,{...issued,active:true,url:`${origin}/pulse-app/#share=${issued.token}`});
        }
        if(path==='/pulse/api/action'){const result=pulseStudio.customerAction(customerToken,req.headers['x-pulse-csrf'],input);renewCustomerDevice();return send(res,200,result);}
        if(path==='/pulse/api/studio'){const result=pulseStudio.customerMutate(customerToken,req.headers['x-pulse-csrf'],input);renewCustomerDevice();return send(res,200,result);}
        if(path==='/pulse/api/logout'){const {auth}=clientProjects.session(customerToken);if(req.headers['x-pulse-csrf']!==auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);store.db.prepare('DELETE FROM tokens WHERE hash=?').run(auth.hash);await deviceNotifications.revokeSession(auth.hash);if(auth.body.deviceHash){clientProjects.devices.forget(auth.body.deviceHash);await deviceNotifications.revokeSession(auth.body.deviceHash);}setPulseCookie(res,'synk_pulse_session','',0);setPulseCookie(res,'synk_pulse_device','',0);return send(res,200,{ok:true});}
      }
      if(method==='GET'&&['/pulse/api/live','/pulse/api/events'].includes(path)){
        if(url.search||req.headers['x-synk-demo']==='1')throw httpError('실제 고객 알림 주소를 확인해 주세요.');
        const {auth}=clientProjects.session(customerToken);
        if(path==='/pulse/api/live')return send(res,200,pulseLive.customerState(customerToken));
        pulseEventAuth.set(req,{customerToken,hash:auth.hash});return pulseLiveEvents.connect(req,res);
      }
      if(method==='GET'&&['/pulse/api/project','/pulse/api/studio'].includes(path)){
        const state=customerStateWithFeatures(customerToken);
        if(req.headers['x-pulse-active']==='1')renewCustomerDevice();
        return send(res,200,state);
      }
      if(method==='GET'&&path==='/pulse/api/share'){const {row}=clientProjects.session(customerToken);return send(res,200,pulseShare.status(row.id));}
      if(method==='GET'&&path==='/pulse/api/sales-uploads'){const {row}=clientProjects.session(customerToken);if(!canCustomerSalesUpload(row))throw httpError('고객 요청을 찾을 수 없습니다.',404);return send(res,200,{uploads:pulseSalesUploads.customerList(row.id)});}
      // 마케팅 성과(11-16): 읽기만 한다. 프로젝트는 초대 세션에서만 정하고, 스위치가 꺼져 있으면 둘 다 없는 주소다(pulse-marketing.mjs).
      if(pulseMarketing&&method==='GET'&&path==='/pulse/api/marketing')return send(res,200,pulseMarketing.customerList(customerToken,url.search));
      if(pulseMarketing&&method==='GET'&&path==='/pulse/api/marketing/report')return send(res,200,pulseMarketing.customerReport(customerToken,url.searchParams));
      // 인플루언서 광고 창(11-21): 읽기만 한다. 스위치가 꺼졌거나 고를 채널이 없으면 없는 주소다(pulse-people.mjs).
      if(method==='GET'&&path==='/pulse/api/people')return send(res,200,pulsePeople.customerList(customerToken,url.search));
      // 명단 그림(조각 ③): 공개 주소가 아니다 — 요청마다 스위치 · 손님 세션 · 그 그림을 가리키는 켜진 칸을 본다(pulse-people.mjs customerMedia).
      const peopleMedia=/^\/pulse\/api\/people\/media\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(path);
      if(['GET','HEAD'].includes(method)&&peopleMedia){if(url.search)throw httpError('주소를 확인해 주세요.');return await serveStudioMedia(req,res,store.directory,pulsePeople.customerMedia(customerToken,peopleMedia[1]),()=>pulsePeople.customerMedia(customerToken,peopleMedia[1]));}
      const personaMedia=path.match(/^\/pulse\/api\/persona\/media\/([a-f0-9-]{36})$/);
      if(['GET','HEAD'].includes(method)&&personaMedia)return await serveStudioMedia(req,res,store.directory,pulsePersonas.customerMedia(customerToken,personaMedia[1]),()=>pulsePersonas.customerMedia(customerToken,personaMedia[1]));
      // 앱 안 브라우저의 「파일 받기」는 ?download=1을 붙여 온다(12-23, api.mjs saveUrl): 같은 파일을 손님에게 보이는 이름의 첨부로 내린다. 화면에 띄우는 주소는 그대로다.
      const asFile={download:url.searchParams.get('download')==='1'},studioMedia=path.match(/^\/pulse\/api\/studio\/media\/([a-f0-9-]{36})$/);
      if(['GET','HEAD'].includes(method)&&studioMedia)return await serveStudioMedia(req,res,store.directory,pulseStudio.customerMedia(customerToken,studioMedia[1]),()=>pulseStudio.customerMedia(customerToken,studioMedia[1]),asFile);
      const media=path.match(/^\/pulse\/api\/media\/([a-f0-9-]{36})$/);
      if(['GET','HEAD'].includes(method)&&media)return await serveDeliveryMedia(req,res,store.directory,clientProjects.customerMedia(customerToken,media[1]),()=>clientProjects.customerMedia(customerToken,media[1]),asFile);
      throw httpError('고객 요청을 찾을 수 없습니다.',404);
    }
    const demoRequest=path==='/api/demo'||path.startsWith('/api/demo/')||req.headers['x-synk-demo']==='1'||url.searchParams.get('demo')==='1';
    if(demoRequest&&!['GET','HEAD'].includes(method)&&path!=='/api/logout')throw httpError('데모 화면에서는 보기만 할 수 있어요. 바꾸려면 실제 화면으로 돌아가 주세요.',403);
    if(path.startsWith('/social-publish-media/')&&await socialPublishMedia.handle(req,res,{url,signal:socialAbort.signal}))return;
    if(await socialPublicRoutes(req,res,{url}))return;
    if(csHandoffRoutes&&path.startsWith('/api/public/handoff')&&await csHandoffRoutes.publicRoutes(req,res,{url}))return;
    // Keep unrelated requests on their existing shutdown admission order.
    if(path.startsWith('/trial-feedback/')&&await trialFeedbackRoutes.publicRoutes(req,res,{url}))return;
    if(staffStoryRoutes&&path.startsWith('/story/')&&await staffStoryRoutes.publicRoutes(req,res,{url}))return;
    if(aiMarketRoutes&&(path==='/api/customer/ai-market'||path.startsWith('/api/customer/ai-market/'))&&await aiMarketRoutes(req,res,url))return;
    if((path==='/api/customer/pulse'||path.startsWith('/api/customer/pulse/'))&&await pulseMemberRoutes(req,res,url))return;
    if(solioMotifPhase3&&isSolioMotifPhase3Path(path)&&path.startsWith('/api/customer/')&&await solioMotifPhase3(req,res,url))return;
    if(csHandoffRoutes?.customerRoutes&&path==='/api/customer/handoff'&&await csHandoffRoutes.customerRoutes(req,res,{url}))return;
    if(await customerRoutes(req,res,url))return;
    const identityControl=['/api/logout','/api/synk-id/renew','/api/synk-id/status'].includes(path);
    // SYNK 세션을 쓰는 요청은 응답이 닫힐 때까지 쓰는 중으로 적는다. 열린 메신저 연결 · 긴 업로드 동안 확인 타이머가 지금처럼 그 세션을 확인한다.
    // 쉬던 세션은 타이머가 확인하지 않으므로, 아래 validateSession이 요청을 처리하기 전에 중앙에 먼저 묻는다(12-04).
    if(path.startsWith('/api/')||path.startsWith('/messenger/api/')){const current=rawSession(req);if(current){res.once('close',synkIdentity.hold(current));if(!identityControl)await synkIdentity.validateSession(current);}}
    if(method==='GET'&&path==='/api/synk-id/callback'){
      // 관리자 화면의 「SYNK ID로 다시 로그인」(returnTo admin)은 관리자 화면으로 돌아온다. 그 밖에는 지금처럼 메신저로 간다.
      try{const result=await synkIdentity.callback(req,res,url,()=>session(req),setSession);res.writeHead(302,{Location:'/?tab='+(result?.returnTo==='admin'?'admin':'messenger')+'&synkConnected=1','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}
      catch(error){res.writeHead(302,{Location:'/?tab='+(error?.returnTo==='admin'?'admin':'messenger')+'&synkError='+encodeURIComponent(error.code||'SYNK_LOGIN_FAILED'),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}
    }
    if(path==='/messenger'){if(!['GET','HEAD'].includes(method))throw httpError('메신저 주소를 확인해 주세요.',405);res.writeHead(302,{Location:'/messenger/'});return res.end();}
    if(path==='/pulse-app'){if(!['GET','HEAD'].includes(method))throw httpError('PULSE 주소를 확인해 주세요.',405);res.writeHead(302,{Location:'/pulse-app/'+url.search});return res.end();}
    // 옛 고객 라운지 주소는 PULSE 고객 앱으로 넘긴다(10-20). 쿼리는 그대로 옮기고, 초대가 든 #조각은 브라우저가 새 주소에 이어 붙인다. 고객 앱이 쓰는 /pulse/api/*는 위에서 따로 처리한다.
    if(path==='/pulse'||path==='/pulse/'){if(!['GET','HEAD'].includes(method))throw httpError('PULSE 주소를 확인해 주세요.',405);res.writeHead(302,{Location:'/pulse-app/'+url.search,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}
    if(path.startsWith('/messenger/'))return await messengerHttpScope.run(true,()=>messenger.handler(req,res));
    if(method==='GET'&&path==='/api/health')return send(res,ready?200:503,{ok:ready,app:'synk-company',version:1,workspaceIntegration:true,ready});
    if(method==='GET'&&path==='/api/static-set')return send(res,200,staticSet.status());
    let auth=identityControl?rawSession(req):session(req),user=auth?.user;
    // 미응답 목록은 관리자 세션 또는 아침 점검용 운영 Bearer 값으로 읽는다(cs-handoff-routes.mjs).
    if(csHandoffRoutes&&(path.startsWith('/api/cs-triage/')||path==='/api/consent-ledger'||path.startsWith('/api/consent-ledger/'))&&await csHandoffRoutes.staffRoutes(req,res,{url,auth,demoRequest}))return;
    if(method==='GET'&&path==='/api/synk-id/status')return send(res,200,synkIdentity.status(auth));
    if(method==='GET'&&path==='/api/me')return send(res,200,{user:publicUser(user),csrfToken:auth?.body.csrfToken,synkUserId:auth?.body.synkIdentity||null,passwordSet:Boolean(user?.passwordHash),needsSetup:store.count('users')===0,platformUrl});
    // 오늘 할 일: PATH 상담 할 일은 companyWork에 복사하지 않고 읽을 때마다 path-cases가 같은 권한 검사로 링크 줄만 만든다.
    if(method==='GET'&&path==='/api/company-work/mine')return send(res,200,{...companyWork.mine(user),pathCases:pathCases.today(user)});
    if((path==='/api/path-cases'||path.startsWith('/api/path-cases/'))){if(demoRequest)throw httpError('PATH 상담함은 실제 작업실에서 확인해 주세요.');if(await pathCaseRoutes(req,res,url,auth))return;}
    const companyWorkRoute=path.match(/^\/api\/company-work\/(PATH|SHIFT)(?:\/([a-f0-9-]{36}))?$/);
    if(method==='GET'&&companyWorkRoute&&!companyWorkRoute[2])return send(res,200,companyWork.workspace(user,companyWorkRoute[1]));
    if(method==='GET'&&path==='/api/workspace-access'){if(!user)throw httpError('먼저 로그인해 주세요.',401);return send(res,200,workspaceProfiles.catalog(user));}
    if(method==='GET'&&path==='/api/workspace-invites'){if(!user)throw httpError('먼저 로그인해 주세요.',401);return send(res,200,{invites:workspaceProfiles.list(user)});}
    if(!socialInquiries&&(path==='/api/social/inquiries'||path.startsWith('/api/social/inquiries/')))throw httpError('요청을 찾을 수 없습니다.',404);
    if(path.startsWith('/api/social/')){await socialRoutes(req,res,{url,demoRequest});return;}
    if(path.startsWith('/api/trial-feedback/')&&await trialFeedbackRoutes.staffRoutes(req,res,{url,demoRequest}))return;
    if(tipShareRoutes&&(path==='/api/tip-shares'||path.startsWith('/api/tip-shares/'))&&await tipShareRoutes(req,res,{url,demoRequest}))return;
    // 공동 템플릿 경로는 수집 자료 길보다 먼저 받는다(수집 자료 길은 /api/collected/ 아래 모르는 경로를 404로 막는다, 설계 5.1)
    if(designTemplatesRoutes&&isDesignTemplatesPath(path)&&await designTemplatesRoutes(req,res,{url,demoRequest}))return;
    if(collectedRoutes&&(path==='/api/collected'||path.startsWith('/api/collected/'))&&await collectedRoutes(req,res,{url,demoRequest}))return;
    if(workflowBoardRoutes&&(path==='/api/workflow-board'||path.startsWith('/api/workflow-board/'))&&await workflowBoardRoutes(req,res,{url,demoRequest}))return;
    if(opsApprovalRoutes&&(path==='/api/ops-approvals'||path.startsWith('/api/ops-approvals/'))&&await opsApprovalRoutes(req,res,{url,demoRequest}))return;
    if(rsiHealthRoutes&&(path==='/api/rsi-health'||path.startsWith('/api/rsi-health/'))&&await rsiHealthRoutes(req,res,{url,demoRequest}))return;
    if(originBoardRoutes&&(path==='/api/origin-board'||path.startsWith('/api/origin-board/'))&&await originBoardRoutes(req,res,{url,demoRequest}))return;
    if(opsCockpitRoutes&&(path==='/api/ops-cockpit'||path.startsWith('/api/ops-cockpit/'))&&await opsCockpitRoutes(req,res,{url,demoRequest}))return;
    if(quickDecisionsService&&path==='/api/ops-quick-decisions'){
      // 오늘 1분 결재판: 관리자 · 비데모 · 순수 읽기(store.readScope, CA7). 결정 저장은 기존 정본 POST가 한다.
      res.setHeader('Cache-Control','no-store');
      if(method!=='GET')throw Object.assign(httpError('오늘 1분 결재판 요청을 확인해 주세요.',405),{code:'SYNK_QD_METHOD'});
      const qdAuth=session(req),qdUser=qdAuth?.user;
      if(!qdUser)throw Object.assign(httpError('먼저 로그인해 주세요.',401),{code:'SYNK_QD_LOGIN'});
      if(qdUser.role!=='admin')throw Object.assign(httpError('관리자만 볼 수 있어요.',403),{code:'SYNK_QD_ADMIN'});
      if(demoRequest||req.headers['x-synk-demo']==='1')throw Object.assign(httpError('체험 화면에서는 쓸 수 없어요.',403),{code:'SYNK_QD_DEMO'});
      // 쿼리는 없거나 ?source=<출처 4종 가운데 하나> 하나뿐이다(GA10 · B2). 모르는 열쇠, 겹친 열쇠, 틀린 값은 400.
      let qdSource='';
      if(url.search){
        const keys=[...url.searchParams.keys()],value=url.searchParams.get('source');
        if(keys.length!==1||keys[0]!=='source'||!['ops-approvals','tip-shares','collected','rsi-health'].includes(value))
          throw Object.assign(httpError('오늘 1분 결재판 주소를 확인해 주세요.',400),{code:'SYNK_QUICK_INVALID'});
        qdSource=value;
      }
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw Object.assign(httpError('오늘 1분 결재판 조회 요청을 확인해 주세요.',400),{code:'SYNK_QD_INVALID'});
      return send(res,200,store.readScope(()=>quickDecisionsService.workspace(qdUser,{session:qdAuth.hash,expiresAt:qdAuth.expiresAt},{source:qdSource})));
    }
    if(staffStoryRoutes&&(path==='/api/my-stories'||path.startsWith('/api/my-stories/'))&&await staffStoryRoutes.staffRoutes(req,res,{url,demoRequest}))return;
    if(pulseMarketingRoutes&&(path==='/api/pulse/results'||path.startsWith('/api/client-projects/')&&/\/marketing(?:\/|$)/.test(path))&&await pulseMarketingRoutes(req,res,{url,demoRequest}))return;
    if((path==='/api/pulse/crm'||path==='/api/pulse/crm/save')&&await pulseCrmRoutes(req,res,{url,demoRequest}))return;
    if(path==='/api/pulse/ops-settings'){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('운영 설정 주소를 확인해 주세요.');
      if(method==='GET'){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('운영 설정 조회 요청을 확인해 주세요.');return send(res,200,pulseOpsSettings.staffView(user));}
      if(method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:40000,maxChars:20000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const result=pulseOpsSettings.save(latest.user,input,{
          onCommit:out=>{audit(latest.user,'pulse-ops-settings-saved','pulse-ops-settings',{hasBank:!!out.bankGuide?.formatted,featuresChanged:input?.features!==undefined});},
        });
        return send(res,200,result);
      }
      throw httpError('운영 설정 요청을 확인해 주세요.',405);
    }
    const staffShareRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/share$/);
    if(staffShareRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('공유 링크 주소를 확인해 주세요.');
      const pid=staffShareRoute[1];
      if(method==='GET'){clientProjects.project(user,pid);return send(res,200,pulseShare.status(pid));}
      if(method==='POST'||method==='DELETE'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        if(method==='POST')await body(req,{maxBytes:2000,maxChars:1000});
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        clientProjects.project(latest.user,pid,true);
        if(method==='DELETE'){const result=store.transaction(()=>{const r=pulseShare.revoke(pid);audit(latest.user,'pulse-share-revoked',pid);return r;});return send(res,200,result);}
        const issued=store.transaction(()=>{const out=pulseShare.issue(pid,{byKind:'staff',byName:latest.user.name});audit(latest.user,'pulse-share-issued',pid,{expiresAt:out.expiresAt});return out;});
        return send(res,201,{...issued,active:true,url:`${origin}/pulse-app/#share=${issued.token}`});
      }
      throw httpError('공유 링크 요청을 확인해 주세요.',405);
    }
    if((path==='/api/pulse-people'||path.startsWith('/api/pulse-people/'))&&await pulsePeopleRoutes(req,res,{url,demoRequest}))return;
    if((path==='/api/shift-trainers'||path.startsWith('/api/shift-trainers/'))&&await shiftTrainerRoutes(req,res,{url,demoRequest}))return;
    if(path==='/trial-feedback'&&['GET','HEAD'].includes(method)){res.writeHead(302,{Location:'/trial-feedback/','Cache-Control':'no-store'});res.end();return;}
    if(path==='/api/client-search'){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('프로젝트 검색 주소를 확인해 주세요.');
      if(method!=='POST')throw httpError('프로젝트 검색 요청을 확인해 주세요.',405);
      if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      const input=await body(req,{maxBytes:6000,maxChars:2500}),latest=session(req);
      if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
      if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      return send(res,200,clientSearch.search(latest.user,input));
    }
    const replyTemplatesRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/reply-templates$/);
    if(replyTemplatesRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('내 답변 양식 주소를 확인해 주세요.');
      if(method==='GET'){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('내 답변 양식 조회 주소를 확인해 주세요.');return send(res,200,clientReplyTemplates.workspace(user,replyTemplatesRoute[1]));}
      if(method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:40000,maxChars:40000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        return send(res,200,clientReplyTemplates.mutate(latest.user,replyTemplatesRoute[1],input));
      }
      throw httpError('내 답변 양식 요청을 확인해 주세요.',405);
    }
    const materialUsageRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/material-usage$/);
    if(materialUsageRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('자료 사용 구분 주소를 확인해 주세요.');
      if(method==='GET'){
        if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('자료 사용 구분 조회 주소를 확인해 주세요.');
        return send(res,200,clientMaterialUsage.workspace(user,materialUsageRoute[1]));
      }
      if(method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:2048,maxChars:1200}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const result=clientMaterialUsage.save(latest.user,materialUsageRoute[1],input);
        messenger.notifyCompanyUsers([...new Set([latest.user.id,clientProjects.project(latest.user,materialUsageRoute[1]).ownerId].filter(Boolean))]);
        return send(res,200,result);
      }
      throw httpError('자료 사용 구분 요청을 확인해 주세요.',405);
    }
    const clientRightsRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/rights$/);
    if(clientRightsRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('자료 사용조건 확인 주소를 확인해 주세요.');
      if(method==='GET'){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('자료 사용조건 조회 주소를 확인해 주세요.');return send(res,200,clientRights.workspace(user,clientRightsRoute[1]));}
      if(method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:40000,maxChars:14000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const result=clientRights.save(latest.user,clientRightsRoute[1],input);messenger.notifyCompanyUsers([...new Set([latest.user.id,clientProjects.project(latest.user,clientRightsRoute[1]).ownerId].filter(Boolean))]);return send(res,200,result);
      }
      throw httpError('자료 사용조건 요청을 확인해 주세요.',405);
    }
    const deliveryArchiveRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery-archive$/);
    if(deliveryArchiveRoute){
      // Native form downloads stream straight to the browser's download manager.
      // Only this read-only endpoint accepts a bounded form CSRF token.
      const formRequest=req.headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded';
      try{
        if(!auth)throw httpError('먼저 로그인해 주세요.',401);
        if(demoRequest||url.search)throw httpError('납품 파일 묶음 주소를 확인해 주세요.');
        const projectId=deliveryArchiveRoute[1];
        const authorize=()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,projectId);return latest.user;};
        if(method==='GET'){
          if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('납품 파일 조회 주소를 확인해 주세요.');
          return send(res,200,await clientDeliveryArchive.prepare(authorize(),projectId,{authorize}));
        }
        if(method!=='POST')throw httpError('납품 파일 내려받기 요청을 확인해 주세요.',405);
        // Native forms under no-referrer may send Origin: null. Require browser
        // same-origin fetch metadata and the session CSRF token for that case.
        const sameOriginForm=formRequest&&req.headers.origin==='null'&&req.headers['sec-fetch-site']==='same-origin';
        if(req.headers.origin!==origin&&!sameOriginForm)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        let input;
        if(formRequest){
          const chunks=[];let bytes=0;
          for await(const part of req.iterator({destroyOnReturn:false})){bytes+=part.length;if(bytes>1024){req.resume();throw httpError('내려받기 입력이 너무 큽니다.',413);}chunks.push(part);}
          let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{throw httpError('내려받기 입력을 확인해 주세요.');}
          const params=new URLSearchParams(raw),keys=[...params.keys()];
          if(new Set(keys).size!==keys.length||keys.length!==2||keys.some(key=>!['fingerprint','csrfToken'].includes(key)))throw httpError('내려받기 입력을 확인해 주세요.');
          input=Object.fromEntries(params);
        }else input=await body(req,{maxBytes:512,maxChars:256});
        const actor=authorize(),current=session(req);
        if((formRequest?input.csrfToken:req.headers['x-csrf-token'])!==current.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!(formRequest?['fingerprint','csrfToken']:['fingerprint']).includes(key))||!/^[a-f0-9]{64}$/.test(input.fingerprint||''))throw httpError('내려받을 파일을 다시 확인해 주세요.');
        if(deliveryArchiveActive.has(user.id))throw httpError('이미 납품 파일을 내려받고 있습니다. 다운로드가 끝난 뒤 다시 눌러 주세요.',429);
        deliveryArchiveActive.add(user.id);
        let archive;
        const abort=()=>archive?.stream.destroy();res.once('close',abort);
        try{
          archive=await clientDeliveryArchive.download(actor,projectId,{fingerprint:input.fingerprint,authorize});
          if(res.destroyed){archive.stream.destroy();return;}
          authorize();
          const headers={...responseHeaders('application/zip'),'Content-Length':archive.contentLength,'Content-Disposition':`attachment; filename="synk-final-delivery.zip"; filename*=UTF-8''${encodeURIComponent(archive.fileName).replace(/'/g,'%27')}`};
          res.writeHead(200,headers);
          await pipeline(archive.stream,res);return;
        }finally{res.off('close',abort);archive?.stream.destroy();deliveryArchiveActive.delete(user.id);}
      }catch(error){
        if(!formRequest||res.headersSent)throw error;
        const failure=publicRequestError(error,{production}),headers=responseHeaders('application/json; charset=utf-8');
        headers['X-Frame-Options']='SAMEORIGIN';headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'");
        res.writeHead(failure.status,headers);return res.end(JSON.stringify({error:safeError(failure.message),status:failure.status}));
      }
    }
    const completionRecordsRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/completion-records$/);
    if(completionRecordsRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('완료 기록 주소를 확인해 주세요.');
      const projectId=completionRecordsRoute[1];
      if(method==='GET'){
        if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('완료 기록 조회 주소를 확인해 주세요.');
        return send(res,200,clientCompletionRecords.prepare(user,projectId));
      }
      if(method!=='POST')throw httpError('완료 기록 요청을 확인해 주세요.',405);
      if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      const input=await body(req,{maxBytes:1500,maxChars:500}),latest=session(req);
      if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
      if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['format','fingerprint'].includes(key))||!['pdf','csv'].includes(input.format)||!/^[a-f0-9]{64}$/.test(input.fingerprint||''))throw httpError('파일 형식과 확인한 기록을 다시 선택해 주세요.');
      if(completionRecordsActive.has(user.id))throw httpError('이미 기록 파일을 준비하고 있습니다. 잠시 뒤 다시 시도해 주세요.',429);
      const report=clientCompletionRecords.prepare(latest.user,projectId);
      if(report.fingerprint!==input.fingerprint)throw httpError('기록이 바뀌었습니다. 최신 기록을 다시 확인한 뒤 내려받아 주세요.',409);
      completionRecordsActive.add(user.id);
      const controller=new AbortController(),abort=()=>controller.abort();res.once('close',abort);
      try{
        const bytes=await completionRecordsRenderer[input.format](report,{signal:controller.signal});
        if(controller.signal.aborted)return;
        const current=session(req);
        if(!current||current.hash!==auth.hash||current.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==current.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        if(clientCompletionRecords.prepare(current.user,projectId).fingerprint!==input.fingerprint)throw httpError('파일 준비 중 기록이 바뀌었습니다. 최신 기록을 다시 확인해 주세요.',409);
        if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>64*1024*1024)throw httpError('기록 파일 크기를 확인하지 못했습니다.',413);
        const date=new Date(new Date(report.generatedAt).getTime()+9*3600000).toISOString().slice(0,10);
        const filename='SYNK_'+report.title.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').slice(0,70)+'_기록_'+date+'.'+input.format;
        res.writeHead(200,{...responseHeaders(input.format==='pdf'?'application/pdf':'text/csv; charset=utf-8'),'Content-Length':bytes.length,'Content-Disposition':`attachment; filename="synk-project-records.${input.format}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g,'%27')}`});
        return res.end(bytes);
      }finally{res.off('close',abort);completionRecordsActive.delete(user.id);}
    }
    const startupTemplatesRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/startup-templates$/);
    if(startupTemplatesRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('내 시작 양식 주소를 확인해 주세요.');
      if(method==='GET'){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('내 시작 양식 조회 주소를 확인해 주세요.');return send(res,200,clientStartupTemplates.workspace(user,startupTemplatesRoute[1]));}
      if(method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:220000,maxChars:80000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        return send(res,200,clientStartupTemplates.mutate(latest.user,startupTemplatesRoute[1],input));
      }
      throw httpError('내 시작 양식 요청을 확인해 주세요.',405);
    }
    const clientDraftRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/drafts(?:\/(project|message|follow-up|progress))?$/);
    if(clientDraftRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('개인 초안 주소를 확인해 주세요.');
      if(method==='GET'&&!clientDraftRoute[2]){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('개인 초안 조회 주소를 확인해 주세요.');return send(res,200,clientDrafts.list(user,clientDraftRoute[1]));}
      if(method==='POST'&&clientDraftRoute[2]){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:128000,maxChars:40000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        try{return send(res,200,clientDrafts.mutate(latest.user,clientDraftRoute[1],clientDraftRoute[2],input));}
        catch(error){if(error.status===409&&error.code==='CLIENT_DRAFT_CONFLICT')return send(res,409,{error:safeError(error.message),code:error.code,current:error.current});throw error;}
      }
      throw httpError('개인 초안 요청을 확인해 주세요.',405);
    }
    const projectNewsRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/news(?:\/(read))?$/);
    if(projectNewsRoute){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('프로젝트 새 소식 주소를 확인해 주세요.');
      if(method==='GET'&&!projectNewsRoute[2])return send(res,200,clientNotifications.projectNews(user,projectNewsRoute[1]));
      if(method==='POST'&&projectNewsRoute[2]==='read'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:8000,maxChars:4000}),latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(req.headers['x-csrf-token']!==latest.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        return send(res,200,clientNotifications.readProjectNews(latest.user,projectNewsRoute[1],input));
      }
      throw httpError('프로젝트 새 소식 요청을 확인해 주세요.',405);
    }
    if(['/api/pulse-live','/api/pulse-events','/api/pulse-notifications/read'].includes(path)){
      if(!auth)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest||url.search)throw httpError('실제 PULSE 알림 주소를 확인해 주세요.');
      if(method==='GET'&&path==='/api/pulse-live')return send(res,200,pulseLive.staffState(user));
      if(method==='GET'&&path==='/api/pulse-events'){pulseEventAuth.set(req,{hash:auth.hash,userId:user.id});return pulseLiveEvents.connect(req,res);}
      if(method==='POST'&&path==='/api/pulse-notifications/read'){
        if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
        const input=await body(req,{maxBytes:150000,maxChars:100000}),latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        return send(res,200,pulseLive.staffRead(latest.user,input));
      }
      throw httpError('PULSE 알림 요청을 확인해 주세요.',405);
    }
    if(['/api/device-notifications','/api/pulse-device-notifications'].some(base=>path===base||path.startsWith(base+'/'))){
      if(!auth)throw httpError('회사 계정으로 로그인해 주세요.',401);
      if(url.search)throw httpError('기기 알림 주소를 확인해 주세요.');
      const originalHash=auth.hash,originalUserId=user.id,deviceBase=path.startsWith('/api/pulse-device-notifications')?'/api/pulse-device-notifications':'/api/device-notifications',principal=deviceBase==='/api/pulse-device-notifications'?'pulse-staff:'+user.id:user.id;
      const recheck=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash||latest.user.id!==originalUserId)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest;};
      if(method==='GET'&&path===deviceBase){
        const result=await deviceNotifications.state(principal,auth.hash);recheck();return send(res,200,result);
      }
      const removeId=/^\/api\/(?:pulse-)?device-notifications\/([a-f0-9-]{36})$/.exec(path)?.[1];
      if(!(method==='POST'&&path===deviceBase||method==='DELETE'&&removeId))throw httpError('기기 알림 요청을 확인해 주세요.',405);
      if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('회사 프로그램 화면에서 요청해 주세요.',403);
      const input=method==='POST'?await body(req):null;
      auth=recheck();if(req.headers['x-csrf-token']!==auth.body.csrfToken)throw httpError('로그인 상태를 다시 확인해 주세요.',403);
      const result=method==='POST'?await deviceNotifications.register(principal,auth.hash,input):await deviceNotifications.remove(principal,removeId);
      recheck();return send(res,method==='POST'?201:200,result);
    }
    if(method==='GET'&&path==='/api/computer-interpretation'){if(url.search)throw httpError('AI 상담 상태 주소를 확인해 주세요.');return send(res,200,computerInterpretation.state(user));}
    if(method==='POST'&&['/api/synk-id/challenge','/api/synk-id/start','/api/synk-id/exchange','/api/synk-id/renew'].includes(path)){
      const input=await body(req);auth=identityControl?rawSession(req):session(req);
      if(path.endsWith('/challenge'))return send(res,200,await synkIdentity.challenge(req,res,input,auth,()=>session(req)));
      if(path.endsWith('/start'))return send(res,200,await synkIdentity.start(req,res,input,auth,()=>session(req)));
      if(path.endsWith('/exchange'))return send(res,200,await synkIdentity.exchange(req,res,input,()=>session(req),setSession));
      return send(res,200,await synkIdentity.renew(req,input,()=>rawSession(req)));
    }
    if(method==='POST'){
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
        const purposeHeader=req.headers['x-studio-purpose'],purpose=purposeHeader===undefined?'':['progress','bonus'].includes(purposeHeader)?purposeHeader:null;
        if(purpose===null)throw httpError('올리는 자리를 확인해 주세요.',400);
        const sentType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase(),clip=purpose==='progress'&&['video/mp4','video/webm'].includes(sentType);
        if(purpose==='progress'&&!clip&&!['image/png','image/jpeg'].includes(sentType))throw httpError('작업 소식에는 PNG · JPG 그림과 MP4 · WebM 클립만 올릴 수 있어요.',415);
        if(purpose==='bonus'&&!['video/mp4','image/png','image/jpeg'].includes(sentType))throw httpError('보너스 꾸러미에는 MP4 영상과 PNG · JPG 그림만 올릴 수 있어요.',415);
        const recheck=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);pulseStudio.assertStaffUpload(latest.user,projectId,revision,{purpose,mimeType:purpose?sentType:''});return latest.user;};
        try{recheck();upload=await receiveStudioMedia(req,store.directory,{allowAudio:!purpose,hash:true,...(clip?{maxBytes:20*1024*1024,tooLarge:'작업 소식 클립은 20MB 이하만 올릴 수 있어요.'}:{})});recheck();await commitStudioMedia(upload,store.directory);const result=pulseStudio.staffUpload(recheck(),projectId,revision,{...upload.metadata,...(purpose?{purpose}:{})});upload=null;return send(res,201,result);}catch(error){await discardStudioMedia(upload,store.directory);throw error;}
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
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
        if(path.endsWith('/settings'))await publicationInbox.configure(user,input,{authorize});
        else await publicationInbox.scan({user,authorize});
        return send(res,200,publicationInbox.state(authorize()));
      }
      if(path==='/api/publication-packages'){
        if(demoRequest)throw httpError('게시 묶음은 실제 작업실에서 만들어 주세요.');
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
        const result=await publicationPackages.create(user,input,{authorize});authorize();if(!result.reused)audit(user,'publication-package-created',result.package.id);if(publicationLinkSchedule)void scanPublicationLinks();return send(res,result.reused?200:201,result);
      }
      const publicationLinkCheck=path.match(/^\/api\/publication-links\/(package|post)\/([^/]+)$/);
      if(publicationLinkCheck){
        if(demoRequest)throw httpError('링크 확인은 실제 작업실에서 이용해 주세요.');
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw httpError('저장된 게시·자료 링크만 확인할 수 있습니다.');
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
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
          const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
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
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};await postPerformance.collectDue({user,entryId:publicationCollect[1],signal:publicationAbort.signal,authorize});return send(res,200,postPerformance.list(authorize()));
      }
      const publicationActive=path.match(/^\/api\/post-performance\/([^/]+)\/active$/);
      if(publicationActive){if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 변경해 주세요.');return send(res,200,postPerformance.setActive(user,publicationActive[1],input.active));}
      const deliveryRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery$/);
      if(deliveryRoute){const id=deliveryRoute[1],originalHash=auth.hash,authorize=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,id);};await clientDelivery.refreshChecks(user,id,{authorize});clientDelivery.mutate(user,id,input);return send(res,200,await clientDelivery.refreshChecks(user,id,{authorize}));}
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
        if(stopRequested)throw httpError('서버가 종료 중입니다.',503);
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
      if(path==='/api/studio-productions'){const result=studio.saveProduction(user,input);audit(user,'studio-production-created',result.production.id);return send(res,201,result);}
      if(path==='/api/research-production'){
        if(demoRequest)throw httpError('실제 작업실에서 제작할 양식을 선택해 주세요.');
        const result=researchProduction.create(user,input);
        if(!result.existing)for(const row of result.productions)audit(user,'research-production-created',row.id);
        return send(res,result.existing?200:201,result);
      }
      if(path==='/api/creator-reviews'){if(demoRequest)throw httpError('개인 점검은 실제 작업실에서 저장해 주세요.');const result=creatorReviews.save(user,input);audit(user,'creator-review-created',result.record.id);return send(res,201,result);}
      const creatorReviewRoute=path.match(/^\/api\/creator-reviews\/([^/]+)(?:\/(archive))?$/);
      if(creatorReviewRoute){if(demoRequest)throw httpError('개인 점검은 실제 작업실에서 저장해 주세요.');const result=creatorReviewRoute[2]?creatorReviews.archive(user,creatorReviewRoute[1],input):creatorReviews.save(user,input,creatorReviewRoute[1]);audit(user,creatorReviewRoute[2]?'creator-review-archived':'creator-review-updated',result.record.id);return send(res,200,result);}
      const inquiryReplySend=path.match(/^\/api\/website-inquiries\/([^/]+)\/(send-reply|send-quote-reply)$/);
      if(inquiryReplySend){
        if(demoRequest)throw httpError('문의 메일 발송은 실제 작업실에서 진행해 주세요.');
        const originalHash=auth.hash;
        const authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의 메일을 발송할 수 있어요.',403);return latest.user;};
        authorize();
        const result=await crmHub.sendInquiryReply(user,decodeSegment(inquiryReplySend[1]),input,{authorize,quoteReply:inquiryReplySend[2]==='send-quote-reply'});
        return send(res,200,result);
      }
      const inquiryConvert=path.match(/^\/api\/website-inquiries\/([^/]+)\/convert$/);
      if(inquiryConvert){
        if(demoRequest)throw httpError('문의 전환은 실제 작업실에서 진행해 주세요.');
        const originalHash=auth.hash;
        const authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의를 전환할 수 있어요.',403);return latest.user;};
        authorize();
        return send(res,200,crmHub.convertInquiry(user,decodeSegment(inquiryConvert[1]),input,{authorize}));
      }
      const crmCustomerNote=path.match(/^\/api\/crm\/customers\/([^/]+)\/notes$/);
      if(crmCustomerNote){
        if(demoRequest)throw httpError('고객 메모는 실제 작업실에서 저장해 주세요.');
        return send(res,201,crmHub.addCustomerNote(user,decodeSegment(crmCustomerNote[1]),input));
      }
      const crmCustomerBrandKit=path.match(/^\/api\/crm\/customers\/([^/]+)\/brand-kit$/);
      if(crmCustomerBrandKit){
        if(demoRequest)throw httpError('브랜드 킷은 실제 작업실에서 저장해 주세요.');
        return send(res,200,crmHub.saveBrandKit(user,decodeSegment(crmCustomerBrandKit[1]),input));
      }
      const crmReminderDismiss=path.match(/^\/api\/crm\/reminders\/([^/]+)\/dismiss$/);
      if(crmReminderDismiss){
        if(demoRequest)throw httpError('리마인더 처리는 실제 작업실에서 진행해 주세요.');
        return send(res,200,crmHub.dismissReminder(user,decodeSegment(crmReminderDismiss[1]),input));
      }
      const crmPerfShare=path.match(/^\/api\/crm\/projects\/([a-f0-9-]{36})\/share-performance-report$/);
      if(crmPerfShare){
        if(demoRequest)throw httpError('성과 공유는 실제 작업실에서 진행해 주세요.');
        return send(res,200,crmHub.sharePerformanceReport(user,crmPerfShare[1],input));
      }
      if(path==='/api/crm/messenger-clip'){
        if(demoRequest)throw httpError('메신저 클립은 실제 작업실에서 저장해 주세요.');
        return send(res,201,crmHub.clipMessengerMessage(user,input));
      }
      if(path==='/api/crm/assist'){
        if(demoRequest)throw httpError('AI 도우미는 실제 작업실에서 이용해 주세요.');
        return send(res,200,crmHub.assist(user,input));
      }
      const memberHandoffRoute=path.match(/^\/api\/members\/([^/]+)\/handoff(?:\/(restore))?$/);
      if(memberHandoffRoute){
        if(demoRequest)throw httpError('업무 인수인계는 실제 작업실에서 진행해 주세요.');
        const targetId=decodeSegment(memberHandoffRoute[1]);
        return send(res,200,memberHandoffRoute[2]==='restore'?workspaceOps.restoreHandoff(user,targetId,input):workspaceOps.handoffMember(user,targetId,input));
      }
      const inquiryErase=path.match(/^\/api\/website-inquiries\/([^/]+)\/(erase-check|erase)$/);
      const inquirySales=path.match(/^\/api\/website-inquiries\/(web-[a-f0-9]{64}|[a-f0-9]{64})\/(sales|purpose)$/);
      if(path==='/api/website-inquiries/verify'||path==='/api/website-inquiries/configure'||path==='/api/website-inquiries/collect'||/^\/api\/website-inquiries\/[^/]+$/.test(path)||inquiryErase||inquirySales){
        if(demoRequest)throw httpError('문의 접수는 실제 작업실에서 확인해 주세요.');
        const originalHash=auth.hash,controller=new AbortController(),abort=()=>controller.abort();
        const authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의 접수함을 확인할 수 있습니다.',403);return latest.user;};
        res.once('close',abort);const context={authorize,signal:AbortSignal.any([controller.signal,publicationAbort.signal])};
        try{
          authorize();
          const result=inquirySales?websiteInquiries.sales(user,inquirySales[1],input,context,inquirySales[2]==='purpose'):
            inquiryErase?(inquiryErase[2]==='erase-check'?await websiteInquiries.checkErase(user,inquiryErase[1],input,context):websiteInquiries.erase(user,inquiryErase[1],input,context)):
            path.endsWith('/verify')?await websiteInquiries.verify(user,context):
            path.endsWith('/configure')?await websiteInquiries.configure(user,input,context):
            path.endsWith('/collect')?await websiteInquiries.tick({force:true,user,context,signal:context.signal}):
            websiteInquiries.update(user,path.split('/').at(-1),input,context);
          // The audit names the row and the time only — never the message, email or draft.
          if(inquiryErase?.[2]==='erase'&&!result.erased.repeated)audit(user,'website-inquiry-erased',inquiryErase[1]);
          if(inquirySales)audit(user,inquirySales[2]==='purpose'?'website-inquiry-purpose-'+(input.decision||'reset'):'website-inquiry-sales-recorded',inquirySales[1]);
          authorize();return send(res,200,result);
        }finally{res.removeListener('close',abort);}
      }
      if(path==='/api/creative-research'){const result=creativeResearch.add(user,input);audit(user,'creative-research-created',result.entry.id);return send(res,201,result);}
      if(path==='/api/creative-research/import-report'){
        if(stopRequested)throw httpError('서버가 종료 중입니다.',503);
        const result=creativeResearch.importReport(user,input);
        if(!result.existing)audit(user,'creative-research-report-imported',result.report.id);
        return send(res,result.existing?200:201,{report:result.report,existing:result.existing});
      }
      if(path==='/api/creative-research/sync-settings'){
        admin(user);const result=creativeResearchSync.configure(user,input);
        audit(user,'creative-research-sync-configured','creative-research-sync');
        return send(res,200,result);
      }
      if(path==='/api/creative-research/sync-check'){
        admin(user);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw httpError('완료 결과 확인 요청을 확인해 주세요.');
        const originalHash=auth.hash;await creativeResearchSync.tick(clock(),{force:true});
        const latest=session(req);if(!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        admin(latest.user);return send(res,200,creativeResearchSync.state(latest.user));
      }
      if(['/api/creative-research/import','/api/creative-research/import-top-ad'].includes(path)){
        if(stopRequested)throw httpError('서버가 종료 중입니다.',503);
        const originalHash=auth.hash,result=await creativeResearch.importTopAd(user,input,{assertSession(){const latest=session(req);if(!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);}});
        audit(user,'creative-research-imported',result.entry.id);return send(res,201,result);
      }
      const creativeUsage=path.match(/^\/api\/creative-research\/([^/]+)\/(claim|release)$/);
      if(creativeUsage){const result=creativeResearch[creativeUsage[2]](user,creativeUsage[1],input);audit(user,'creative-research-'+creativeUsage[2],result.entry.id);return send(res,200,result);}
      const creativeItem=path.match(/^\/api\/creative-research\/([^/]+)(?:\/(archive))?$/);
      if(creativeItem){const result=creativeItem[2]?creativeResearch.archive(user,creativeItem[1],input):creativeResearch.update(user,creativeItem[1],input);audit(user,creativeItem[2]?'creative-research-archived':'creative-research-updated',result.entry.id);return send(res,200,result);}
      if(path==='/api/studio-materials'){const result=studio.saveMaterial(user,input);audit(user,'studio-material-created',result.material.id);return send(res,201,result);}
      if(path==='/api/studio-examples/direct'){const result=studio.publishDirectExample(user,input);audit(user,'studio-example-published',result.example.id);return send(res,201,result);}
      if(path==='/api/studio-examples'){const result=studio.publishExample(user,input);audit(user,'studio-example-published',result.example.id);return send(res,201,result);}
      const studioProduction=path.match(/^\/api\/studio-productions\/([^/]+)$/);
      if(studioProduction)return send(res,200,studio.saveProduction(user,input,studioProduction[1]));
      const studioVersion=path.match(/^\/api\/studio-productions\/([^/]+)\/versions$/);
      if(studioVersion)return send(res,201,studio.addVersion(user,studioVersion[1],input));
      const studioNote=path.match(/^\/api\/studio-productions\/([^/]+)\/notes$/);
      if(studioNote)return send(res,201,studio.addNote(user,studioNote[1],input));
      const studioResolve=path.match(/^\/api\/studio-productions\/([^/]+)\/notes\/([^/]+)$/);
      if(studioResolve)return send(res,200,studio.resolveNote(user,studioResolve[1],studioResolve[2],input));
      const studioMaterial=path.match(/^\/api\/studio-materials\/([^/]+)$/);
      if(studioMaterial)return send(res,200,studio.saveMaterial(user,input,studioMaterial[1]));
      const studioExample=path.match(/^\/api\/studio-examples\/([^/]+)$/);
      if(studioExample)return send(res,200,studio.archiveExample(user,studioExample[1],input));
      if(path==='/api/content-generate'){const result=content.generate(user,input);audit(user,'content-generated',result.draft.id);return send(res,201,result);}
      if(path==='/api/content-benchmarks/preview')return send(res,200,content.benchmarkPreview(user,input));
      if(path==='/api/content-benchmarks'){const result=content.benchmarkPublish(user,input);audit(user,'content-benchmark-published',result.issue.id);return send(res,201,result);}
      if(path==='/api/content-references'){const result=content.addReference(user,input);audit(user,'content-reference-created',result.reference.id);return send(res,201,result);}
      if(path==='/api/content-search-settings'){const result=content.configureSearch(user,input);audit(user,'content-search-settings','exa',{configured:result.search.configured});return send(res,200,result);}
      if(path==='/api/content-search'){const result=await content.search(user,input);const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.role==='viewer')throw httpError('로그인 상태를 다시 확인해 주세요.',401);return send(res,200,result);}
      const contentDraft=path.match(/^\/api\/content-drafts\/([^/]+)$/);
      if(contentDraft){const result=content.update(user,contentDraft[1],input);audit(user,'content-draft-updated',result.draft.id);return send(res,200,result);}
      if(path==='/api/teams'){
        admin(user);const name=text(input.name,80);if(!name)throw httpError('팀 이름을 적어 주세요.');if(store.all('teams').some(t=>t.active&&t.name.toLowerCase()===name.toLowerCase()))throw httpError('같은 이름의 팀이 이미 있어요.');
        const team={id:randomUUID(),name,active:true,createdAt:clock()};store.put('teams',team.id,team);audit(user,'team-created',team.id);return send(res,201,{team});
      }
      const teamRoute=path.match(/^\/api\/teams\/([^/]+)$/);
      if(teamRoute){admin(user);const team=store.get('teams',teamRoute[1]);if(!team)throw httpError('팀을 찾지 못했어요. 새로고침해 주세요.',404);const name=input.name===undefined?team.name:text(input.name,80);if(!name)throw httpError('팀 이름을 적어 주세요.');if(store.all('teams').some(t=>t.id!==team.id&&t.active&&t.name.toLowerCase()===name.toLowerCase()))throw httpError('같은 이름의 팀이 이미 있어요.');if(input.active===false&&(store.all('users').some(u=>u.teamId===team.id)||store.all('channels').some(c=>c.teamId===team.id)||store.all('handoffs').some(h=>h.status==='awaiting-connection'&&h.toTeamId===team.id)))throw httpError('이 팀에 크루나 채널이 남아 있어요. 먼저 다른 팀으로 옮겨 주세요.');const updated={...team,name,active:input.active===undefined?team.active:input.active===true};store.put('teams',team.id,updated);audit(user,'team-updated',team.id,{before:team,after:updated});return send(res,200,{team:updated});}
      const organizationRoute=path.match(/^\/api\/members\/([^/]+)\/organization$/);
      if(organizationRoute)return send(res,200,saveMemberOrganization(store,user,organizationRoute[1],input,{clock,audit}));
      // 관리자 올리기와 내리기(관리자 직접부여 설계 4절 ④). 회사 주인의 SYNK ID 세션, 최근 15분 로그인, 시작 링크 세션 거절은 admin-role.mjs가 본다.
      const adminRoleRoute=path.match(/^\/api\/members\/([^/]+)\/admin-role$/);
      if(adminRoleRoute){
        if(demoRequest||url.search)throw httpError('실제 관리자 화면에서 요청해 주세요.',403);
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.body.csrfToken!==req.headers['x-csrf-token'])throw httpError('로그인 상태를 확인해 주세요.',401);
        admin(latest.user);
        try{return send(res,200,adminRoles.change(latest,adminRoleRoute[1],input));}
        catch(error){if(error?.adminRole)return send(res,error.status,{error:safeError(error.message),code:error.code});throw error;}
      }
      const membership=path.match(/^\/api\/members\/([^/]+)\/assignment$/);
      if(membership){
        admin(user);const target=store.get('users',membership[1]),selfAdmin=target?.id===user.id&&target.role==='admin';
        if(!target||target.role==='admin'&&!selfAdmin)throw httpError('다른 관리자의 팀과 역할은 바꿀 수 없어요.',403);
        const role=selfAdmin&&input.role===undefined?target.role:input.role,teamId=input.teamId||null;
        if(selfAdmin&&role!=='admin')throw httpError('관리자는 자기 팀만 바꿀 수 있어요.',403);
        if(!selfAdmin&&!['manager','member','viewer'].includes(role))throw httpError('역할을 골라 주세요.');
        teamFor(teamId);if(role==='manager'&&!teamId)throw httpError('팀장은 팀을 꼭 골라야 해요.');
        const updated={...target,role,teamId};
        store.transaction(()=>{
          store.put('users',target.id,updated);
          // A self-service team change keeps this verified session, while older sessions must sign in again.
          if(selfAdmin)store.db.prepare('DELETE FROM tokens WHERE userId=? AND hash<>?').run(target.id,auth.hash);else store.revokeUser(target.id);
          if(role==='viewer')for(const h of store.all('handoffs'))if(h.status==='awaiting-connection'&&h.toOwnerIds.includes(target.id)){store.put('handoffs',h.id,{...h,status:'cancelled',cancelledAt:clock(),reason:'대상자의 역할이 열람자로 변경되어 취소'});const c=store.get('channels',h.channelId);if(c?.pendingHandoffId===h.id)store.put('channels',c.id,{...c,pendingHandoffId:null});}
          audit(user,'membership-updated',target.id,{before:{role:target.role,teamId:target.teamId||null},after:{role,teamId}});
        });return send(res,200,{member:publicUser(updated)});
      }
      // 원장 관리 계정 등록(11-14): 관리자만. 주소·연결을 지어내지 않고 이미 있는 채널은 그대로 돌려준다(catalog-registration.mjs).
      if(path==='/api/channels/from-catalog'){
        admin(user);
        const teamId=input&&typeof input==='object'&&!Array.isArray(input)&&input.teamId!==undefined?(input.teamId||null):(user.teamId||null);
        if(teamId!==null&&typeof teamId!=='string')throw httpError('운영 중인 팀을 골라 주세요.');
        teamFor(teamId);
        let result;
        try{result=catalogRegistration.register(user,input,{teamId});}
        catch(error){if(/^SYNK_CATALOG_[A-Z_]+$/.test(String(error?.code||''))&&Number.isInteger(error.status))return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.details?{details:error.details}:{})});throw error;}
        const view=row=>({accountId:row.accountId,channel:safeChannel(row.channel,user)});
        return send(res,result.added.length?201:200,{added:result.added.map(view),existing:result.existing.map(view),summary:{requested:result.added.length+result.existing.length,added:result.added.length,existing:result.existing.length}});
      }
      // 로그인한 통계 화면·공식 내보내기·공개 화면 관측 기록(11-14): 기록(POST)은 관리자만 한다. 읽기(GET)는 그 채널을 볼 수 있는 사람에게 열려 있고 아래 GET 구간에서 처리한다. API 수집 성공으로 세지 않는다(external-observations.mjs).
      const externalObservationWrite=path.match(/^\/api\/channels\/([^/]+)\/external-observations$/);
      if(externalObservationWrite){
        admin(user);const c=channelFor(user,externalObservationWrite[1],'write');
        let result;
        try{result=externalObservations.record(user,c,input);}
        catch(error){if(/^SYNK_EXTERNAL_[A-Z_]+$/.test(String(error?.code||''))&&Number.isInteger(error.status))return send(res,error.status,{error:safeError(error.message),code:error.code,...(error.details?{details:error.details}:{})});throw error;}
        return send(res,result.created.length?201:200,{...result,externalCollection:externalCollectionSummary(store,store.get('channels',c.id))});
      }
      if(path==='/api/channels'){
        const urls=Array.isArray(input.urls)?input.urls:String(input.urls||'').split(/[\n\r]+/).map(s=>s.trim()).filter(Boolean);if(!urls.length||urls.length>100)throw httpError('주소는 한 번에 1~100개까지 넣어 주세요. 나머지는 이어서 등록하면 돼요.');
        const ownerId=['admin','manager'].includes(user.role)&&input.ownerId?input.ownerId:user.id;const owner=store.get('users',ownerId);if(!owner?.active||owner.role==='viewer')throw httpError('담당자는 이용 중인 크루 가운데서 골라 주세요.');if(user.role==='manager'&&owner.id!==user.id&&owner.teamId!==user.teamId)throw httpError('같은 팀 크루만 담당자로 고를 수 있어요.',403);
        const teamId=user.role==='admin'&&input.teamId!==undefined?(input.teamId||null):(owner.teamId||null);teamFor(teamId);
        const result={added:[],existing:[],errors:[]};store.transaction(()=>{for(const raw of urls){try{const parsed=normalizeChannelUrl(raw),existing=store.all('channels').find(c=>c.canonicalUrl===parsed.canonicalUrl);if(existing){if(canReadChannel(user,existing))result.existing.push(safeChannel(existing,user));else result.errors.push({url:raw,error:'이미 회사에 등록된 채널이에요. 관리자에게 담당자로 넣어 달라고 해 주세요.'});continue;}const c={...parsed,id:randomUUID(),displayName:parsed.label||parsed.handle||parsed.externalId||parsed.canonicalUrl,ownerIds:[ownerId],teamId,active:true,status:'not-connected',createdAt:clock()};store.put('channels',c.id,c);seedOwnership(store,c,clock());result.added.push(safeChannel(c,user));}catch(e){result.errors.push({url:text(raw,1000),error:safeError(e.message)});}}audit(user,'add-channels',String(result.added.length));});return send(res,201,result);
      }
      const cancelHandoff=path.match(/^\/api\/channels\/([^/]+)\/handoff\/cancel$/);
      if(cancelHandoff){const c=channelFor(user,cancelHandoff[1],'write');if(!canManageOwners(user,c))throw httpError('담당자 바꾸기는 관리자나 팀장만 취소할 수 있어요.',403);const h=pending(c);if(h)store.transaction(()=>{store.put('handoffs',h.id,{...h,status:'cancelled',cancelledAt:clock(),cancelledBy:user.id});store.put('channels',c.id,{...c,pendingHandoffId:null});audit(user,'handoff-cancelled',c.id);});return send(res,200,{ok:true});}
      const publicCollection=path.match(/^\/api\/channels\/([^/]+)\/public-collection$/);
      if(publicCollection){
        admin(user);
        const result=store.transaction(()=>{
          const c=channelFor(user,publicCollection[1],'write');
          if(c.platform!=='youtube'||c.active===false)throw httpError('운영 중인 YouTube 채널의 공개 통계에만 연결할 수 있어요.');
          const reader=store.secret('collection:youtube-public');
          if(!reader?.accessToken||!reader.refreshToken||!reader.clientId||!reader.clientSecret||!store.get('users',reader.connectedBy)?.active)throw httpError('기존 공개 통계 조회 연결을 먼저 확인해 주세요.',409);
          if(reader.channelIds?.includes(c.id)&&!c.collectionDisabled)return {channel:safeChannel(c,user),scope:'public-statistics-only'};
          // 기존 리더와 새 대상 모두 조회 중에는 연결 상태와 allowlist를 바꾸지 않는다.
          if(c.status==='collecting'||c.recentStatus==='collecting'||store.all('channels').some(row=>reader.channelIds?.includes(row.id)&&(row.status==='collecting'||row.recentStatus==='collecting')))throw httpError('공개 통계 수집이 진행 중이에요. 끝난 뒤 연결해 주세요.',409);
          store.setSecret('collection:youtube-public',{...reader,channelIds:[...new Set([...(reader.channelIds||[]),c.id])]});
          store.put('channels',c.id,{...c,...COLLECTION_RESET,collectionDisabled:false,connectionVersion:(c.connectionVersion||0)+1});audit(user,'public-collection-connected',c.id);
          return {channel:safeChannel(store.get('channels',c.id),user),scope:'public-statistics-only'};
        });
        return send(res,200,result);
      }
      const cm=path.match(/^\/api\/channels\/([^/]+)\/(collect|connection|owners|archive|disconnect|details)$/);
      if(cm){const c=channelFor(user,cm[1],'write');if(cm[2]==='collect')return send(res,202,enqueueCollection(user,c));
        if(cm[2]==='owners')return send(res,200,changeOwners(user,c,input));
        if(cm[2]==='details'){
          const detailPatch={};for(const key of ['displayName','brand','country','language'])if(input[key]!==undefined)detailPatch[key]=text(input[key],key==='displayName'?160:80);if(detailPatch.displayName!==undefined&&!detailPatch.displayName)throw httpError('채널 이름을 적어 주세요.');
          if(input.teamId!==undefined&&(input.teamId||null)!==(c.teamId||null)){admin(user);if(pending(c))throw httpError('담당자를 바꾸는 중이에요. 그 요청이 끝난 뒤에 해 주세요.');teamFor(input.teamId);}
          // GA5: compare addresses after the same normalization (module-level canonicalOf), so an unchanged address is idempotent.
          let parsedUrl=null;
          if(input.publicUrl!==undefined){
            if(typeof input.publicUrl!=='string'||!input.publicUrl.trim()){admin(user);throw httpError('채널 주소를 확인해 주세요.',400);}
            try{parsedUrl=normalizeChannelUrl(input.publicUrl);}catch{admin(user);throw httpError('채널 주소를 확인해 주세요.',400);}
            if(parsedUrl.platform!==c.platform){admin(user);throw httpError('같은 플랫폼의 주소만 바꿀 수 있어요.',400);}
          }
          // GA4 · A3: only an actual address change needs an admin; channel writers may resend the current address with other details.
          const urlDiffers=Boolean(parsedUrl&&parsedUrl.canonicalUrl!==canonicalOf(c.canonicalUrl));
          if(urlDiffers)admin(user);
          // web-r12 GA1: keep the legacy ledger link before the old address that matched it disappears.
          const preLegacyId=urlDiffers&&!c.legacyId?await legacyRowIdForChannel(c):null;
          // Connected Instagram/Threads renames must prove the live token's username matches the target handle before mutating DB or clearing ACCOUNT_MISMATCH.
          let verifiedRename=null;
          if(urlDiffers&&['instagram','threads'].includes(c.platform)){
            const preCreds=store.secret('channel:'+c.id);
            // A1: an official account ID pinned without a live token cannot be re-proven, so the address stays locked.
            if(c.externalId&&!preCreds?.accessToken)throw httpError('이미 공식 계정 ID가 확인된 채널은 계정이 연결된 상태에서만 주소를 바꿀 수 있어요.',409);
            if(preCreds?.accessToken){
              if(c.status==='collecting'||c.recentStatus==='collecting')throw httpError('수집이 진행 중인 채널은 끝난 뒤 주소를 바꿔 주세요.',409);
              const preHold=credentialHoldReason(c,c,preCreds.connectedBy?store.get('users',preCreds.connectedBy):undefined);
              if(preHold)throw httpError(preHold[1],409);
              const preCredsSnap=JSON.stringify([preCreds.accessToken,preCreds.authType,preCreds.accountId,preCreds.appScopedId,preCreds.expiresAt,preCreds.dataAccessExpiresAt]);
              const preVersion=c.connectionVersion||0;
              let verified;
              try{
                verified=await verifyRenameIdentity({channel:c,credentials:preCreds,provider:providerConfig(c.platform),targetHandle:parsedUrl.handle,fetchImpl:c.platform==='threads'?options.threadsConnectionFetch:options.metaConnectionFetch,clock,signal:socialAbort.signal,authorize:()=>{const cur=session(req);if(!cur||cur.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return cur.user;}});
              }catch(error){
                if(error?.metaAuthorization)throw error;
                if(error?.metaSafe)throw httpError(error.message,error.status||409);
                throw httpError('연결된 계정의 현재 핸들을 확인하지 못했어요.',502);
              }
              verifiedRename={preVersion,preCredsSnap,identityId:verified?.identity?.id||null,appScopedId:verified?.identity?.appScopedId||null};
            }
          }
          // web-r12 GA3: a connected TikTok rename must prove the live token's open_id and username match the target handle, or the next collection hits ACCOUNT_MISMATCH.
          if(urlDiffers&&c.platform==='tiktok'){
            const preCreds=store.secret('channel:'+c.id);
            if(c.externalId&&!preCreds?.accessToken)throw httpError('이미 공식 계정 ID가 확인된 채널은 계정이 연결된 상태에서만 주소를 바꿀 수 있어요.',409);
            if(preCreds?.accessToken){
              if(c.status==='collecting'||c.recentStatus==='collecting')throw httpError('수집이 진행 중인 채널은 끝난 뒤 주소를 바꿔 주세요.',409);
              const preHold=credentialHoldReason(c,c,preCreds.connectedBy?store.get('users',preCreds.connectedBy):undefined);
              if(preHold)throw httpError(preHold[1],409);
              const preVersion=c.connectionVersion||0;
              const authorizeRename=()=>{const cur=session(req);if(!cur||cur.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);const liveUser=store.get('users',cur.user.id);if(!liveUser?.active)throw httpError('로그인 상태를 다시 확인해 주세요.',401);admin(liveUser);return liveUser;};
              // web-r13 GA3: an expired access token with a valid refresh token must go through the shared renewal path (credentialsFor) instead of failing the rename.
              // The token actually used for /v2/user/info/ is the one the commit transaction later re-checks.
              // web-r14 GA1: authorization loss and connection/hold changes are never softened into a fallback to the old token.
              const RENAME_HOLD_CODES=new Set(['CONNECTION_CHANGED','CHANNEL_INACTIVE','COLLECTION_DISABLED','CONNECTION_OWNER_INACTIVE']);
              const renameFail=(message,status)=>Object.assign(httpError(message,status),{renameMapped:true});
              const changedText='확인하는 동안 계정 연결 상태가 바뀌었어요. 다시 시도해 주세요.';
              let activeCreds=preCreds,refreshed=false;
              const refreshRenameCreds=async()=>{
                let fresh;
                try{fresh=await credentialsFor(c);}
                catch(error){
                  try{authorizeRename();}catch(authError){throw Object.assign(authError,{renameHard:true});}
                  if(RENAME_HOLD_CODES.has(error?.code))throw Object.assign(error,{renameMapped:true,renameHard:true});
                  if(error?.status===409)throw Object.assign(error,{renameMapped:true});
                  if(error?.status===401||error?.code==='reconnect_required')throw renameFail('TikTok 계정 연결이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
                  if(error?.status===503)throw Object.assign(error,{renameMapped:true});
                  throw renameFail('연결된 계정의 현재 핸들을 확인하지 못했어요.',502);
                }
                try{authorizeRename();}catch(authError){throw Object.assign(authError,{renameHard:true});}
                refreshed=true;
                const afterLive=store.get('channels',c.id),stored=store.secret('channel:'+c.id);
                if(!fresh?.accessToken||(afterLive?.connectionVersion||0)!==preVersion||!stored?.accessToken||stored.accessToken!==fresh.accessToken)throw Object.assign(renameFail(changedText,409),{renameHard:true});
                activeCreds=stored;
              };
              const expMs=Date.parse(preCreds.expiresAt||'');
              let tiktokUser=null;
              try{
                const nowMs=Date.parse(clock());
                if(Number.isFinite(expMs)&&expMs<=nowMs+5*60_000){
                  if(expMs<=nowMs)await refreshRenameCreds();
                  else{
                    // web-r14 GA1: the access token is still valid (inside the 5 minute renewal window). If only the renewal fails
                    // (expired refresh token, reconnect_required, transient 502/503), keep proving the identity with the unchanged, still-live token.
                    try{await refreshRenameCreds();}
                    catch(error){
                      if(error?.renameHard)throw error;
                      authorizeRename();
                      const afterLive=store.get('channels',c.id),stored=store.secret('channel:'+c.id);
                      if(refreshed||!afterLive||(afterLive.connectionVersion||0)!==preVersion||!stored?.accessToken||stored.accessToken!==preCreds.accessToken||!(expMs>Date.parse(clock())))throw error;
                      activeCreds=preCreds;
                    }
                  }
                }
                const fetchImpl=options.tiktokConnectionFetch||fetch;
                const fetchUserInfo=async token=>{const response=await fetchImpl('https://open.tiktokapis.com/v2/user/info/?fields=open_id,username',{headers:{Authorization:`Bearer ${token}`},signal:socialAbort.signal});authorizeRename();return response;};
                let response=await fetchUserInfo(activeCreds.accessToken);
                if(!response?.ok&&response?.status===401&&!refreshed&&!Number.isFinite(expMs)&&preCreds.refreshToken){
                  await refreshRenameCreds();
                  response=await fetchUserInfo(activeCreds.accessToken);
                }
                if(!response?.ok)throw Object.assign(new Error('tiktok user info failed'),{tiktokStatus:response?.status||0});
                const body=await response.json();
                authorizeRename();
                tiktokUser=body?.data?.user||null;
              }catch(error){
                if(error?.renameMapped)throw error;
                if(error?.status===401||error?.status===403)throw error;
                if(error?.tiktokStatus===401)throw httpError('TikTok 계정 연결이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
                throw httpError('연결된 계정의 현재 핸들을 확인하지 못했어요.',502);
              }
              if(refreshed){
                const afterLive=store.get('channels',c.id),stored=store.secret('channel:'+c.id);
                if((afterLive?.connectionVersion||0)!==preVersion||stored?.accessToken!==activeCreds.accessToken)throw httpError(changedText,409);
              }
              const preCredsSnap=JSON.stringify([activeCreds.accessToken,activeCreds.authType,activeCreds.accountId,activeCreds.appScopedId,activeCreds.expiresAt,activeCreds.dataAccessExpiresAt]);
              if(typeof tiktokUser?.open_id!=='string'||!tiktokUser.open_id||typeof tiktokUser?.username!=='string'||!tiktokUser.username)throw httpError('연결된 계정의 현재 핸들을 확인하지 못했어요.',502);
              if(tiktokUser.username.toLowerCase()!==(parsedUrl.handle||'').toLowerCase())throw httpError('연결된 TikTok 계정의 사용자명이 새 주소와 달라요. 주소를 확인하거나 맞는 계정으로 다시 연결해 주세요.',409);
              if((preCreds.accountId&&preCreds.accountId!==tiktokUser.open_id)||(activeCreds.accountId&&activeCreds.accountId!==tiktokUser.open_id)||(c.externalId&&c.externalId!==tiktokUser.open_id))throw httpError('연결된 TikTok 계정이 이 채널의 공식 계정 ID와 달라요. 맞는 계정으로 다시 연결해 주세요.',409);
              verifiedRename={preVersion,preCredsSnap,identityId:tiktokUser.open_id,appScopedId:null};
            }
          }
          store.transaction(()=>{
            // P3 #4: the verification await may outlive a logout, deactivation or demotion, so re-read the live session and user.
            const curSession=session(req);if(!curSession||curSession.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
            const liveUser=store.get('users',curSession.user.id);if(!liveUser?.active)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
            const live=store.get('channels',c.id);if(!live)throw httpError('채널을 찾을 수 없어요.',404);
            if(!canWriteChannel(liveUser,live))throw httpError('이 채널을 수정할 권한이 없어요.',403);
            const updated={...live,...detailPatch};if(!updated.displayName)throw httpError('채널 이름을 적어 주세요.');
            const teamChanged=input.teamId!==undefined&&(input.teamId||null)!==(live.teamId||null);
            // GA9 · A2: re-check the admin, pending owner change and target team after the live verification await.
            if(teamChanged){admin(liveUser);if(pending(live))throw httpError('담당자를 바꾸는 중이에요. 그 요청이 끝난 뒤에 해 주세요.');teamFor(input.teamId);updated.teamId=input.teamId||null;updated.connectionVersion=(live.connectionVersion||0)+1;if(live.status==='collecting'){updated.status=hasConnection(live)?'ready':'not-connected';updated.lastAttemptAt=null;}}
            const urlChanged=Boolean(parsedUrl&&parsedUrl.canonicalUrl!==canonicalOf(live.canonicalUrl));
            let renameCreds=null;
            if(urlChanged){
              admin(liveUser);
              if(live.status==='collecting'||live.recentStatus==='collecting')throw httpError('수집이 진행 중인 채널은 끝난 뒤 주소를 바꿔 주세요.',409);
              if(['instagram','threads','tiktok'].includes(live.platform)){
                const curCreds=store.secret('channel:'+live.id);
                if(verifiedRename){
                  // GA2 · GA3: the token proven before the await must still be the live, usable connection.
                  if(!curCreds?.accessToken)throw httpError('확인하는 동안 계정 연결이 해제됐어요. 다시 연결한 뒤 시도해 주세요.',409);
                  const curHold=credentialHoldReason(live,c,curCreds.connectedBy?store.get('users',curCreds.connectedBy):undefined);
                  if(curHold)throw httpError(curHold[1],409);
                  const curSnap=JSON.stringify([curCreds.accessToken,curCreds.authType,curCreds.accountId,curCreds.appScopedId,curCreds.expiresAt,curCreds.dataAccessExpiresAt]);
                  if(verifiedRename.preVersion!==(live.connectionVersion||0)||verifiedRename.preCredsSnap!==curSnap)throw httpError('확인하는 동안 계정 연결 상태가 바뀌었어요. 다시 시도해 주세요.',409);
                  // GA9: the token may have expired while the identity check was in flight, so re-check expiry against the commit-time clock.
                  const commitNowIso=new Date(clock()).toISOString(),commitNowMs=Date.parse(commitNowIso);
                  const expiredText='확인하는 동안 계정 연결이 만료됐어요. 다시 연결한 뒤 시도해 주세요.';
                  if(live.platform==='threads'&&(!curCreds.expiresAt||!Number.isFinite(Date.parse(curCreds.expiresAt))||Date.parse(curCreds.expiresAt)<=commitNowMs))throw httpError(expiredText,409);
                  if(live.platform==='tiktok'&&curCreds.expiresAt!=null&&curCreds.expiresAt!==''&&(!Number.isFinite(Date.parse(curCreds.expiresAt))||Date.parse(curCreds.expiresAt)<=commitNowMs))throw httpError(expiredText,409);
                  if(live.platform==='instagram'&&((curCreds.expiresAt!=null&&curCreds.expiresAt!==''&&(!Number.isFinite(Date.parse(curCreds.expiresAt))||Date.parse(curCreds.expiresAt)<=commitNowMs))||metaDataAccessExpired(live,curCreds,{purpose:'comments',requiredScopes:metaCommentScopes(live.platform,curCreds.authType),now:commitNowIso})))throw httpError(expiredText,409);
                  // P3 #3: promoting an app-scoped externalId to the canonical user_id must move credentials.accountId too, or the collector/replies hit ACCOUNT_MISMATCH right after.
                  if(verifiedRename.identityId&&curCreds.accountId!==verifiedRename.identityId)renameCreds={...curCreds,accountId:verifiedRename.identityId,...(verifiedRename.appScopedId?{appScopedId:verifiedRename.appScopedId}:{})};
                }else if(live.externalId||curCreds?.accessToken)throw httpError('확인하는 동안 계정 연결 상태가 바뀌었어요. 다시 시도해 주세요.',409);
              }
              // Connected Facebook/YouTube channels (including YouTube public-statistics-only channels without externalId yet) lock their official account ID.
              const ytPublic=live.platform==='youtube'&&!live.collectionDisabled&&Boolean(store.secret('collection:youtube-public')?.channelIds?.includes(live.id));
              // An unconnected Facebook channel still keyed by its legacy public profile.php number may move only to the same catalog row's Graph page ID or handle.
              const legacyFbAccount=live.platform==='facebook'&&!hasConnection(live)&&!store.secret('channel:'+live.id)?.accessToken?matchAccount(live):null;
              // GA2: a channel already tied to a different catalog row (catalogAccountId, or a legacyId that is a real catalog row) cannot move onto this one. A non-catalog legacyId is not a conflict.
              // GA1: the legacyId this request restores (from the pre-await ledger lookup) must count as this channel's catalog link before the conflict checks run.
              const restoredLegacyId=!live.legacyId&&preLegacyId&&canonicalOf(live.canonicalUrl)===canonicalOf(c.canonicalUrl)&&!store.all('channels').some(other=>other.id!==c.id&&other.legacyId===preLegacyId)?preLegacyId:null;
              const effectiveLegacyId=live.legacyId||restoredLegacyId||null;
              const conflictsWithOwnCatalog=acct=>Boolean(acct&&((live.catalogAccountId&&live.catalogAccountId!==acct.id)||(effectiveLegacyId&&catalogAccountIds.has(effectiveLegacyId)&&effectiveLegacyId!==acct.id)));
              const legacyFbOwnConflict=conflictsWithOwnCatalog(legacyFbAccount);
              const legacyFbHandle=legacyFbAccount?.handle?String(legacyFbAccount.handle).replace(/^@/,'').toLowerCase():'';
              // GA2: both sides null (a channel that never had a public profile number) must not count as a match.
              const rawLegacyFbPublicId=legacyFbAccount?facebookLegacyPublicId(live,legacyFbAccount):null;
              const legacyFbPublicId=legacyFbOwnConflict?null:rawLegacyFbPublicId;
              const legacyFbGraphTarget=Boolean(!legacyFbOwnConflict&&legacyFbPublicId&&live.externalId&&legacyFbPublicId===live.externalId&&typeof legacyFbAccount.externalId==='string'&&/^\d+$/.test(legacyFbAccount.externalId)
                &&(parsedUrl.externalId===legacyFbAccount.externalId||(!parsedUrl.externalId&&parsedUrl.handle&&legacyFbHandle&&parsedUrl.handle.toLowerCase()===legacyFbHandle)));
              // GA3: a confirmed legacy profile.php channel must not drop to the bare /<number> form of the same profile number and lose its promotion path.
              if(!legacyFbGraphTarget&&rawLegacyFbPublicId&&parsedUrl.externalId===rawLegacyFbPublicId)throw httpError('구식 공개 프로필 번호의 짧은 주소로는 바꿀 수 없어요. 정본 페이지 ID 또는 핸들 주소로 바꿔 주세요.',409);
              if(!legacyFbGraphTarget&&['facebook','youtube'].includes(live.platform)&&(live.externalId||hasConnection(live)||ytPublic)&&(!live.externalId||parsedUrl.externalId!==live.externalId))throw httpError('이미 연결된 공식 계정 ID를 확인할 수 있는 주소만 바꿀 수 있어요.',409);
              // GA1 · A1: an unconnected Facebook/YouTube channel without an official ID cannot claim one just by typing an ID address.
              if(!legacyFbGraphTarget&&['facebook','youtube'].includes(live.platform)&&!live.externalId&&parsedUrl.externalId)throw httpError('공식 계정 ID가 없는 채널은 주소 변경으로 공식 계정 ID를 지정할 수 없어요.',409);
              if(!legacyFbGraphTarget&&parsedUrl.externalId&&live.externalId&&parsedUrl.externalId!==live.externalId)throw httpError('이미 연결된 공식 계정 ID와 다른 주소로는 바꿀 수 없어요.',409);
              // GA7: the live /me proof carries the canonical user_id, promoting an older app-scoped externalId. Facebook/YouTube never take a new official ID from the typed address.
              const nextExternalId=legacyFbGraphTarget?legacyFbAccount.externalId:(verifiedRename?.identityId||live.externalId||(['facebook','youtube'].includes(live.platform)?null:parsedUrl.externalId)||null);
              // A1 · GA3: the catalog row the new address itself points at (looked up without this channel's legacyId/catalogAccountId) must not belong to another catalog link of this channel nor to another channel.
              const targetCatalogAccount=['facebook','youtube'].includes(live.platform)?(legacyFbGraphTarget?legacyFbAccount:matchAccount({platform:live.platform,canonicalUrl:parsedUrl.canonicalUrl,handle:parsedUrl.handle||null,externalId:nextExternalId})):null;
              if(conflictsWithOwnCatalog(targetCatalogAccount))throw httpError('이 채널의 원장 연결과 다른 공식 계정 주소로는 바꿀 수 없어요.',409);
              // GA2: another channel's explicit legacyId/externalId can shadow the catalog row its own address or handle points at, so check each view independently.
              const otherOwnsCatalog=(other,acctId)=>other.catalogAccountId===acctId||other.legacyId===acctId||matchAccount(other)?.id===acctId
                ||matchAccount({platform:other.platform,canonicalUrl:other.canonicalUrl||other.publicUrl||null,handle:other.handle||null,externalId:other.externalId||null})?.id===acctId
                ||matchAccount({platform:other.platform,canonicalUrl:other.canonicalUrl||other.publicUrl||null,handle:other.handle||null,externalId:null})?.id===acctId;
              if(targetCatalogAccount&&store.all('channels').some(other=>other.id!==c.id&&otherOwnsCatalog(other,targetCatalogAccount.id)))throw httpError('이미 등록된 공식 계정 ID예요.',409);
              if(store.all('channels').some(other=>other.id!==c.id&&canonicalOf(other.canonicalUrl)===parsedUrl.canonicalUrl))throw httpError('이미 등록된 채널 주소예요.',409);
              if(nextExternalId&&store.all('channels').some(other=>other.id!==c.id&&other.platform===live.platform&&other.externalId===nextExternalId))throw httpError('이미 등록된 공식 계정 ID예요.',409);
              const prevHealthGen=socialReplies.binding(c.id);
              if(restoredLegacyId)updated.legacyId=restoredLegacyId;
              updated.canonicalUrl=parsedUrl.canonicalUrl;updated.handle=parsedUrl.handle||null;updated.externalId=nextExternalId;updated.label=parsedUrl.label||parsedUrl.handle||nextExternalId||live.label;
              const identityChanged=(updated.canonicalUrl||null)!==(live.canonicalUrl||null)||(updated.handle||null)!==(live.handle||null)||(updated.externalId||null)!==(live.externalId||null);
              if(identityChanged){
                updated.connectionVersion=Math.max(updated.connectionVersion||0,(live.connectionVersion||0)+1);
                // GA6 · CA1: only a live-verified rename or an unconnected channel may clear ACCOUNT_MISMATCH.
                const canClearMismatch=Boolean(verifiedRename)||(!hasConnection(live)&&!ytPublic);
                const inbox=store.get('socialInboxConnections',c.id);
                if(inbox){
                  const nextInbox={...inbox};
                  // Never carry old team's inbox connectionVersion forward when teamId also changed in the same request.
                  if(inbox.connectionVersion===(live.connectionVersion||0)){
                    nextInbox.version=randomUUID();
                    if(!teamChanged)nextInbox.connectionVersion=updated.connectionVersion;
                  }
                  if(canClearMismatch&&inbox.lastErrorCode==='ACCOUNT_MISMATCH'){nextInbox.lastError=null;nextInbox.lastErrorCode=null;nextInbox.lastStatus=null;}
                  if(nextInbox.connectionVersion!==inbox.connectionVersion||nextInbox.version!==inbox.version||nextInbox.lastErrorCode!==inbox.lastErrorCode)store.put('socialInboxConnections',c.id,nextInbox);
                }
                const readyStatus=hasConnection(live)?'ready':'not-connected';
                if(canClearMismatch&&live.failureCode==='ACCOUNT_MISMATCH'){updated.lastError=null;updated.failureCode=null;updated.failureKind=null;updated.requiresReconnect=false;updated.status=readyStatus;}
                if(canClearMismatch&&live.recentFailureCode==='ACCOUNT_MISMATCH'){Object.assign(updated,recentFields({status:readyStatus,lastError:null,failureCode:null,failureKind:null,requiresReconnect:false}));}
                recordOwnershipChange(store,live,updated,{actorId:liveUser.id,at:clock(),reason:'채널 소속 팀 변경'});
                store.put('channels',c.id,updated);
                if(renameCreds)store.setSecret('channel:'+live.id,renameCreds);
                // Preserve native health errors across a pure rename by updating their generation to the new binding.
                const healthRow=store.get('socialNativeHealth',c.id);
                if(canClearMismatch&&healthRow?.errorCode==='ACCOUNT_MISMATCH')store.remove('socialNativeHealth',c.id);
                else if(!teamChanged&&healthRow&&healthRow.generation===prevHealthGen)store.put('socialNativeHealth',c.id,{...healthRow,generation:socialReplies.binding(c.id)});
                audit(liveUser,'channel-url-renamed',c.id,{from:live.canonicalUrl,to:updated.canonicalUrl});
                return;
              }
            }
            recordOwnershipChange(store,live,updated,{actorId:liveUser.id,at:clock(),reason:'채널 소속 팀 변경'});
            store.put('channels',c.id,updated);
          });
        }
        if(cm[2]==='archive'){store.put('channels',c.id,{...c,active:input.active===true});}
        if(cm[2]==='connection'){
          admin(user);
          // A manual token would drop the verified Threads expiry and capabilityVerification, so Threads connects only by OAuth.
          if(c.platform==='threads')throw httpError('Threads 계정은 수동 토큰이 아니라 Threads OAuth(계정 연결)로만 연결할 수 있어요.',400);
          if(['instagram','facebook'].includes(c.platform))await metaConnections.connect(user,c.id,input,{signal:socialAbort.signal,authorize:()=>{const current=session(req);if(!current||current.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return current.user;}});
          else{const allowed=['apiKey','accessToken','accountId','apiVersion','refreshToken','authType'];const creds=Object.fromEntries(allowed.filter(k=>input[k]).map(k=>[k,text(input[k],16000)]));if(!creds.accessToken&&!creds.apiKey)throw httpError('토큰이나 키를 넣어 주세요.');store.setSecret('channel:'+c.id,{...creds,connectedBy:user.id,connectedAt:now()});store.put('channels',c.id,{...c,status:'ready',lastError:null,collectionDisabled:false,failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,...recentFields({status:'ready',failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,lastError:null}),connectionVersion:(c.connectionVersion||0)+1});}
        }
        if(cm[2]==='disconnect')disconnectChannel(c);
        audit(user,cm[2],c.id);return send(res,200,{ok:true});
      }
      if(path==='/api/collect'){
        const q=new URLSearchParams();if(input.scope)q.set('scope',input.scope);if(input.teamId)q.set('teamId',input.teamId);
        return send(res,202,collectionProgress.start(user,scopedChannels(user,q)));
      }
      if(path==='/api/collection-progress/claim'){admin(user);return send(res,200,collectionProgress.claim(input));}
      if(path==='/api/collection-progress/update'){admin(user);return send(res,200,collectionProgress.update(input));}
      if(path==='/api/collection-progress/observations'){admin(user);return send(res,200,collectionProgress.observe(user,input));}
      if(companyWorkRoute)return send(res,companyWorkRoute[2]?200:201,companyWork.save(user,companyWorkRoute[1],companyWorkRoute[2],input));
      if(path==='/api/members/invite'){const result=workspaceProfiles.issue(user,input);return send(res,201,{...result,inviteUrl:origin+'/#invite='+result.code});}
      const profileRoute=path.match(/^\/api\/members\/([^/]+)\/workspace-profile$/);
      if(profileRoute)return send(res,200,workspaceProfiles.save(user,profileRoute[1],input,{sessionHash:auth.hash}));
      const revokeInvite=path.match(/^\/api\/workspace-invites\/([^/]+)\/revoke$/);
      if(revokeInvite)return send(res,200,workspaceProfiles.revoke(user,revokeInvite[1]));
      const passwordReset=path.match(/^\/api\/members\/([^/]+)\/password-reset$/);
      if(passwordReset){
        admin(user);const target=store.get('users',passwordReset[1]);
        if(!target)throw httpError('크루를 찾지 못했어요. 새로고침해 주세요.',404);
        if(target.role==='admin')throw httpError('관리자 계정의 비밀번호는 여기서 다시 정할 수 없어요.',403);
        if(target.active===false)throw httpError('이용을 멈춘 크루예요. 먼저 이용을 다시 허용해 주세요.',409);
        // A new link replaces the previous unused one. The crew's sessions stay until the link is used.
        // Everything about the new link is read inside the same write: another issuer (the operator command) may replace it right after.
        const {value,expiresAt}=store.transaction(()=>{store.revokeTokens(target.id,'password-reset');const value=store.mint('password-reset',target.id,{issuedBy:user.id,via:'admin-link'},RESET_LINK_MINUTES),expiresAt=store.readToken(value,'password-reset').expiresAt;audit(user,'password-reset-link',target.id,{expiresAt});return {value,expiresAt};});
        return send(res,201,{resetUrl:origin+'/#reset='+value,expiresAt,name:target.name,loginId:target.email,delivery:'copy-link'});
      }
      const member=path.match(/^\/api\/members\/([^/]+)\/status$/);
      if(member){admin(user);const target=store.get('users',member[1]);if(!target||target.id===user.id||target.role==='admin')throw httpError('이 크루의 이용 상태는 바꿀 수 없어요.');store.put('users',target.id,{...target,active:input.active===true});store.revokeUser(target.id);if(input.active!==true)for(const c of store.all('channels'))if(connection(c)?.connectedBy===target.id)disconnectChannel(c);audit(user,'member-status',target.id);return send(res,200,{ok:true});}
      if(path==='/api/settings'){admin(user);const current=store.get('settings','company'),hour=Number(input.hourKst??current.hourKst);let hours;try{hours=collectionHours({hourKst:hour,hoursKst:input.hoursKst??(current.hoursKst?.length?[hour,...current.hoursKst.slice(1)]:undefined)});}catch{throw httpError('수집 시각은 0~23시에서 하루 한 번 또는 두 번 골라 주세요.');}/* 광고 메일의 보낸 곳 전화 · 주소(GD1 v4) — 넘긴 때만 고치고 빈 글은 지운다. */const contact={};for(const [key,max,label] of [['contactPhone',40,'연락처 전화'],['businessAddress',200,'사업장 주소']])if(input[key]!==undefined){if(typeof input[key]!=='string')throw httpError(`${label}는 ${max}자 안의 글로 넣어 주세요.`);/* GA2(merge3): 줄바꿈 · 제어 문자는 공백 하나로, 이어진 공백은 한 칸으로 — 한 줄 칸과 같은 값으로 저장한다. */const val=input[key].replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();if(val.length>max)throw httpError(`${label}는 ${max}자 안의 글로 넣어 주세요.`);/* GA3(merge3): 전화는 숫자 · + · - · 공백 · 괄호만, 숫자 7자리 이상. 빈 글은 지우기. *//* GA1 · GA3(merge3-r2): 점 구분자 허용, 중간 + · 연속 구분자 · 깨진 괄호 · 전화 아닌 글은 거절. */if(key==='contactPhone'&&val.length>0&&!validContactPhone(val))throw httpError('연락처 전화는 숫자 7자리 이상의 전화번호로 넣어 주세요.');contact[key]=val;}/* GA2(merge3-r2): 회사 이름도 줄바꿈 · 제어 문자를 공백 하나로 정리해 한 줄로 저장한다. */const nextCompany=typeof input.companyName==='string'?text(input.companyName.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' '),80):'';store.put('settings','company',{...current,hourKst:hours[0],hoursKst:hours,enabled:input.enabled===undefined?current.enabled:input.enabled===true,companyName:nextCompany||current.companyName,...contact});return send(res,200,{ok:true,hoursKst:hours});}
      if(path==='/api/settings/pulse-mail'){const result=pulseMail.configure(user,input);audit(user,'pulse-mail-settings','pulse-mail',{enabled:result.enabled,requested:result.requested,relayChanged:input?.relayUrl!==undefined});return send(res,200,result);}
      if(path==='/api/settings/pulse-mail/ping'){const result=await pulseMail.ping(user);audit(user,'pulse-mail-ping','pulse-mail',{state:result.connection?.state||null,code:result.connection?.code||null});return send(res,200,result);}
      if(path==='/api/settings/pulse-auto-reply'){const result=pulseAutoReply.configure(user,input);audit(user,'pulse-auto-reply-settings','pulse-auto-reply',{enabled:result.enabled,keyChanged:input?.apiKey!==undefined,dailyUsd:result.dailyUsd,monthlyUsd:result.monthlyUsd,perProjectDaily:result.perProjectDaily});return send(res,200,result);}
      if(path==='/api/settings/pulse-features'){const result=pulseFeatures.configure(user,input);audit(user,'pulse-features-settings','pulse-features',{publicLocales:result.publicLocales,projectLocales:result.projectLocales,personaRequest:result.personaRequest,personaReal:result.personaReal,myModels:result.myModels,marketing:result.marketing,people:result.people});return send(res,200,result);}
      if(path==='/api/settings/pulse-capacity'){const result=pulseCapacity.configure(user,input);audit(user,'pulse-capacity-settings','pulse-capacity',{open:result.open,pausedUntil:result.pausedUntil,pauseNote:result.pauseNote,pauseNoteEn:result.pauseNoteEn});return send(res,200,result);}
      // 제작 자리 수 · 손으로 잡은 자리(운영 조각 6-B): 관리자만 · CSRF · 감사 기록(손으로 잡은 자리의 메모는 기록에 남긴다 — 직원만 보는 칸).
      if(path==='/api/settings/pulse-capacity/seats'){const result=pulseCapacity.configureSeats(user,input);audit(user,'pulse-capacity-seats','pulse-capacity',{seats:result.seats});return send(res,200,result);}
      if(path==='/api/settings/pulse-capacity/held'){const before=pulseCapacity.settings(user).held,result=pulseCapacity.configureHeld(user,input);audit(user,'pulse-capacity-held','pulse-capacity',input?.add?{added:result.held.find(item=>!before.some(old=>old.id===item.id))||null}:{removed:before.find(item=>item.id===input?.remove)||null});return send(res,200,result);}
      if(path==='/api/settings/provider'){admin(user);if(!['youtube','instagram','facebook','tiktok','threads'].includes(input.platform))throw httpError('지원하지 않는 플랫폼이에요.');const cfg=store.secret('provider:'+input.platform)||{};for(const key of ['clientId','clientSecret','apiKey'])if(input[key])cfg[key]=text(input[key],16000);store.setSecret('provider:'+input.platform,cfg);audit(user,'provider-config',input.platform);return send(res,200,{ok:true});}
      if(path==='/api/import-legacy')return send(res,200,await importLegacy(user));
      throw httpError('요청을 찾을 수 없습니다.',404);
    }
    const oauth=path.match(/^\/api\/oauth\/(youtube|instagram|facebook|tiktok|threads)\/(start|callback)$/);
    if(method==='GET'&&oauth){if(!auth)throw httpError('로그인한 뒤 계정을 연결해 주세요.',401);const platform=oauth[1];
      if(oauth[2]==='start'){
        const c=channelFor(user,url.searchParams.get('channelId'),'connect');if(c.platform!==platform)throw httpError('채널과 다른 플랫폼이에요.');const cfg=providerConfig(platform);if(!cfg.clientId||!cfg.clientSecret)throw httpError('관리자가 플랫폼 연결을 먼저 준비해야 해요.');
        const meta=['instagram','facebook'].includes(platform),threads=platform==='threads',publishing=['instagram','facebook','youtube','threads'].includes(platform)&&url.searchParams.get('publishing')==='1';
        const previous=connection(c),existingGrantedScopes=previous?.permissionsVerifiedAt&&typeof previous.scope==='string'?previous.scope.split(/[ ,]+/):[],inbox=store.get('socialInboxConnections',c.id);
        // YouTube reads and answers comments with youtube.force-ssl. An upload reconnect keeps force-ssl only when it was
        // already granted (it never adds it on its own), and a comment reconnect keeps an existing youtube.upload grant:
        // the callback then requires both, so a partial Google consent can never replace a working upload token.
        const youtube=platform==='youtube',youtubeCapability=youtube&&(publishing||url.searchParams.get('comments')==='1');
        // A statistics or upload reconnect of a YouTube channel whose stored Google token already holds force-ssl keeps the
        // inbox binding too, with or without permissionsVerifiedAt (older comment tokens were saved without it): the
        // callback asks for force-ssl again, proves it with channels.list(mine) and moves collection to the new version.
        const previousScopes=typeof previous?.scope==='string'?previous.scope.split(/[ ,]+/):[],previousGoogle=youtube&&previous?.authType==='google-oauth';
        // An existing youtube.upload grant is kept by every reconnect, statistics included: the callback then requires it,
        // so a partial Google consent that drops upload can never replace a working upload token.
        const preservePublishing=previousGoogle&&(previousScopes.includes(YOUTUBE_UPLOAD_SCOPE)||existingGrantedScopes.includes(YOUTUBE_UPLOAD_SCOPE));
        // Threads: a reconnect of a threads-login token that collects comments, or already proved reading replies, asks for
        // the comment scopes again and the callback must prove threads_read_replies before anything is replaced.
        const preserveComments=threads?previous?.authType==='threads-login'&&(inbox?.enabled===true||previous.capabilityVerification?.comments?.verifiedRead===true||previousScopes.includes(THREADS_READ_REPLIES_SCOPE)):meta?publishing&&(inbox?.enabled===true||hasVerifiedMetaComments(c,previous)||Boolean(previous?.permissionsVerifiedAt)&&metaCommentScopes(platform,previous.authType).every(scope=>existingGrantedScopes.includes(scope))):previousGoogle&&previousScopes.includes(YOUTUBE_COMMENT_SCOPE);
        // A stored token that already reads YouTube Analytics must keep it (reports.query also needs youtube.readonly);
        // the callback refuses a partial consent without either.
        const preserveAnalytics=previousGoogle&&previousScopes.includes(YOUTUBE_ANALYTICS_SCOPE);
        // A stored youtube.readonly grant (statistics reads) is asked again and required back, like upload and Analytics.
        const preserveReadonly=previousGoogle&&(previousScopes.includes(YOUTUBE_READONLY_SCOPE)||existingGrantedScopes.includes(YOUTUBE_READONLY_SCOPE));
        const comments=(meta||youtubeCapability||threads)&&(url.searchParams.get('comments')==='1'||preserveComments);
        // Threads only connects for comment collection: there is no Threads statistics collector, so a statistics or
        // publishing-only start is refused here before any state or provider redirect.
        if(threads&&!comments)throw httpError(THREADS_COMMENTS_ONLY_MESSAGE,400);
        // The exact scopes asked for are kept in the one-time server state: the callback never reads them from its query.
        const requestedScopes=threads?threadsAuthorizationScopes({comments,publishing}):null;
        const inboxBinding=publishing&&meta||youtube||threads?{enabled:inbox?.enabled===true,version:inbox?.version||null,connectionVersion:inbox?.connectionVersion??null}:null;
        const state=store.mint('oauth',user.id,{channelId:c.id,sessionHash:hash(auth.raw),platform,comments,publishing,preserveComments,preservePublishing,preserveAnalytics,preserveReadonly,requestedScopes,inboxBinding,connectionVersion:c.connectionVersion||0},10);
        const dest=createAuthorization(platform,{...cfg,state,comments,publishing,existingGrantedScopes:[...new Set([...existingGrantedScopes,...(youtube&&preserveComments?[YOUTUBE_COMMENT_SCOPE]:[]),...(preservePublishing?[YOUTUBE_UPLOAD_SCOPE]:[]),...(preserveAnalytics?[YOUTUBE_ANALYTICS_SCOPE,YOUTUBE_READONLY_SCOPE]:[]),...(preserveReadonly?[YOUTUBE_READONLY_SCOPE]:[])])]});res.writeHead(302,{Location:dest,'Referrer-Policy':'no-referrer'});return res.end();
      }
      const state=store.consume(url.searchParams.get('state'),'oauth');if(!state||state.userId!==user.id||state.body.platform!==platform||state.body.sessionHash!==hash(auth.raw))throw httpError('연결 확인 시간이 지났어요. 「계정 연결」을 다시 눌러 주세요.',403);
      try{
        if(url.searchParams.has('error'))throw httpError('계정 연결을 취소했어요.');
        const c=channelFor(user,state.body.channelId,'connect');
        const cfg=providerConfig(platform),cfgPin=JSON.stringify(cfg),comments=state.body.comments===true,publishing=state.body.publishing===true;if(platform==='threads'&&!comments&&state.body.preserveComments!==true)throw httpError(THREADS_COMMENTS_ONLY_MESSAGE,400);if(state.body.connectionVersion!=null&&state.body.connectionVersion!==(c.connectionVersion||0))throw httpError('그사이 계정 연결이 바뀌었어요. 다시 연결해 주세요.',409);
        const assertCurrent=()=>{const latest=session(req);if(!latest?.user?.active||latest.hash!==auth.hash)throw httpError('로그인이 풀렸어요. 다시 로그인해 주세요.',401);const live=channelFor(latest.user,c.id,'connect');if(!live.active||(live.connectionVersion||0)!==(c.connectionVersion||0)||JSON.stringify(providerConfig(platform))!==cfgPin)throw httpError('그사이 계정이나 앱 연결이 바뀌었어요. 다시 연결해 주세요.',409);if(state.body.inboxBinding){const inbox=store.get('socialInboxConnections',c.id),binding={enabled:inbox?.enabled===true,version:inbox?.version||null,connectionVersion:inbox?.connectionVersion??null};if(JSON.stringify(binding)!==JSON.stringify(state.body.inboxBinding))throw httpError('그사이 댓글 수집 설정이 바뀌었어요. 설정을 보고 다시 연결해 주세요.',409);}if(stopRequested)throw httpError('서버가 종료 중입니다.',503);};
        assertCurrent();
        let creds=await exchangeCode(platform,{...cfg,code:url.searchParams.get('code')},{fetchImpl:options.oauthFetch});assertCurrent();
        let verified;
        if(['instagram','facebook'].includes(platform)){verified=await verifyMetaConnection({channel:c,credentials:creds,provider:cfg,purpose:publishing?'publishing':comments?'comments':'statistics',requireComments:publishing&&comments,fetchImpl:options.metaConnectionFetch,clock,signal:socialAbort.signal,authorize:assertCurrent,trustedExpiry:true,trustedGrant:true});creds=verified.credentials;}
        // Every YouTube reconnect that asked again for an existing grant (force-ssl, upload, yt-analytics + readonly) must
        // get all of them back: a partial Google consent is refused here, before the stored token, channel generation or
        // inbox binding are touched, so a statistics reconnect can never silently break comment collection or uploads.
        // Threads: the account (/me string id, pinned to channel.externalId) and every read grant are proven by real probes.
        if(platform==='threads'){verified=await verifyThreadsConnection({channel:c,credentials:creds,requireComments:comments||state.body.preserveComments===true,requirePublishing:publishing,requestedScopes:Array.isArray(state.body.requestedScopes)?state.body.requestedScopes:[],fetchImpl:options.threadsConnectionFetch,clock,signal:socialAbort.signal,authorize:assertCurrent});creds=verified.credentials;}
        const verifyYouTube=platform==='youtube'&&(publishing||comments||state.body.preserveComments===true||state.body.preservePublishing===true||state.body.preserveAnalytics===true||state.body.preserveReadonly===true);
        if(verifyYouTube){verified=await verifyYouTubePublishingConnection({channel:c,credentials:creds,requirePublishing:publishing||state.body.preservePublishing===true,requireComments:comments||state.body.preserveComments===true,requireAnalytics:state.body.preserveAnalytics===true,requireReadonly:state.body.preserveReadonly===true,fetchImpl:options.youtubeConnectionFetch,clock,signal:socialAbort.signal,authorize:assertCurrent});creds=verified.credentials;}
        const result=comments||publishing||platform==='threads'?null:await collector(c,{...cfg,...creds});assertCurrent();
        const externalId=verified?.identity.id||result.channel.externalId;
        const currentAuth=session(req),currentUser=currentAuth?.user;
        if(!currentUser?.active||currentAuth.raw!==auth.raw||currentUser.id!==user.id)throw httpError('로그인이 풀렸어요. 다시 로그인해 주세요.');
        channelFor(currentUser,c.id,'connect');let live=store.get('channels',c.id);
        if(!live.active||(live.connectionVersion||0)!==(c.connectionVersion||0))throw httpError('그사이 채널이 바뀌었어요. 다시 연결해 주세요.');
        if(store.all('channels').some(x=>x.id!==c.id&&x.platform===c.platform&&x.externalId&&x.externalId===externalId))throw httpError('이 계정은 이미 회사의 다른 채널에 있어요. 그 채널에 담당자를 더해 주세요.');
        const h=pending(live);
        if(h&&h.toOwnerIds.includes(user.id)){
          teamFor(h.toTeamId);if(h.toOwnerIds.some(id=>{const target=store.get('users',id);return !target?.active||target.role==='viewer';}))throw httpError('새 담당자를 다시 골라 주세요.');
        }
        const runId=randomUUID();
        store.transaction(()=>{
          assertCurrent();
          if(result)store.put('runs',runId,{id:runId,channelId:c.id,channelName:c.displayName,status:'running',startedAt:clock(),requestedBy:user.id});
          if(h&&h.toOwnerIds.includes(user.id))live=completeHandoff(live,currentUser);
          if(result)saveCollection(live,result,runId,true);
          store.setSecret('channel:'+c.id,{...creds,connectedBy:user.id,connectedAt:clock()});
          store.put('channels',c.id,{...store.get('channels',c.id),externalId,collectionDisabled:false,...((comments||publishing)?COLLECTION_RESET:{}),connectionVersion:(live.connectionVersion||0)+1});
          if(((platform==='youtube'?verifyYouTube&&String(creds.scope||'').split(/[ ,]+/).includes(YOUTUBE_COMMENT_SCOPE):platform==='threads'?(comments||state.body.preserveComments===true)&&creds.capabilityVerification?.comments?.verifiedRead===true:(publishing&&state.body.preserveComments))&&state.body.inboxBinding?.enabled)&&state.body.inboxBinding.connectionVersion===(c.connectionVersion||0)){
            const inbox=store.get('socialInboxConnections',c.id),keepRevision=['youtube','threads'].includes(platform)&&Number.isSafeInteger(inbox?.progress?.revision)&&inbox.progress.revision>0?{revision:inbox.progress.revision}:null;store.put('socialInboxConnections',c.id,{...inbox,version:randomUUID(),connectionVersion:(live.connectionVersion||0)+1,updatedBy:user.id,updatedAt:clock(),progress:keepRevision,lastError:null,lastErrorCode:null});
          }
          audit(user,'oauth-connected',c.id);
        });res.writeHead(302,{Location:'/?connected='+encodeURIComponent(c.id)+(publishing?'&connectionPurpose=publishing':comments?'&connectionPurpose=comments':'')});return res.end();
      }catch(error){const failure=publicRequestError(error,{production});res.writeHead(302,{Location:'/?connectionError='+encodeURIComponent(safeError(failure.message))});return res.end();}
    }
    const creatorAssetRoute=path.match(/^\/api\/creator-sources\/assets\/([a-z0-9-]+)$/);
    if(['GET','HEAD'].includes(method)&&creatorAssetRoute){
      if(!user)throw httpError('먼저 로그인해 주세요.',401);
      const file=await creatorSources.file(user,creatorAssetRoute[1]),bytes=await readFile(file.path),latest=session(req);
      if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
      const headers={...responseHeaders(file.mimeType),'Cache-Control':'private, no-store','Content-Length':bytes.length};
      if(url.searchParams.get('download')==='1')headers['Content-Disposition']=`attachment; filename="synk-brand-asset.${file.fileName.split('.').at(-1).replace(/[^a-z0-9]/gi,'')}"; filename*=UTF-8''${encodeURIComponent(file.fileName).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}`;
      res.writeHead(200,headers);return res.end(method==='HEAD'?undefined:bytes);
    }
    const studioMediaRoute=path.match(/^\/api\/studio-media\/([^/]+)$/);
    const publicationDownload=path.match(/^\/api\/publication-packages\/([^/]+)\/download$/);
    if(['GET','HEAD'].includes(method)&&publicationDownload){
      if(!user)throw httpError('먼저 로그인해 주세요.',401);
      if(demoRequest)throw httpError('게시 묶음은 실제 작업실에서 확인해 주세요.');
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
      const result=await publicationPackages.download(user,publicationDownload[1],{authorize});
      try{
        if(res.destroyed)return;
        authorize();
        res.writeHead(200,{...responseHeaders(result.mimeType),'Cache-Control':'private, no-store','Content-Length':result.contentLength,'Content-Disposition':`attachment; filename="synk-publication.zip"; filename*=UTF-8''${encodeURIComponent(result.fileName).replace(/'/g,'%27')}`});
        if(method==='HEAD')return res.end();
        await pipeline(result.stream,res);return;
      }finally{await result.stream.return();}
    }
    const deliveryMediaRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery\/media\/([a-f0-9-]{36})$/);
    if(['GET','HEAD'].includes(method)&&deliveryMediaRoute){if(!user)throw httpError('먼저 로그인해 주세요.',401);const [,projectId,mediaId]=deliveryMediaRoute;return await serveDeliveryMedia(req,res,store.directory,clientDelivery.mediaFor(user,projectId,mediaId),()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientDelivery.mediaFor(latest.user,projectId,mediaId);});}
    const intakeFileRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/intake-files\/([a-f0-9-]{36})$/);
    if(['GET','HEAD'].includes(method)&&intakeFileRoute){
      if(!user)throw httpError('먼저 로그인해 주세요.',401);
      const getFile=actor=>{const row=clientProjects.project(actor,intakeFileRoute[1]),file=row.intake?.files?.find(f=>f.id===intakeFileRoute[2]);if(!file)throw httpError('접수 자료를 찾을 수 없습니다.',404);return file;};
      return await serveIntakeFile(req,res,store.directory,getFile(user),()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);getFile(latest.user);});
    }
    const personaMediaRoute=path.match(/^\/api\/personas\/([a-f0-9-]{36})\/media\/([a-f0-9-]{36})$/);
    if(['GET','HEAD'].includes(method)&&personaMediaRoute){
      if(!user)throw httpError('먼저 로그인해 주세요.',401);const [,personaId,mediaId]=personaMediaRoute,found=pulsePersonas.staffMedia(user,personaId,mediaId);
      const authorize=()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);pulsePersonas.staffMedia(latest.user,personaId,mediaId);};
      return found.inline?await serveStudioMedia(req,res,store.directory,found,authorize):await serveIntakeFile(req,res,store.directory,found,authorize);
    }
    const pulseStudioMediaRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/studio\/media\/([a-f0-9-]{36})$/);
    if(['GET','HEAD'].includes(method)&&pulseStudioMediaRoute){if(!user)throw httpError('먼저 로그인해 주세요.',401);const [,projectId,assetId]=pulseStudioMediaRoute;return await serveStudioMedia(req,res,store.directory,pulseStudio.staffMedia(user,projectId,assetId),()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);pulseStudio.staffMedia(latest.user,projectId,assetId);});}
    const clientMediaRoute=path.match(/^\/api\/client-media\/([a-f0-9-]{36})$/);
    if(['GET','HEAD'].includes(method)&&clientMediaRoute){if(!user)throw httpError('먼저 로그인해 주세요.',401);return await serveDeliveryMedia(req,res,store.directory,clientProjects.mediaFor(user,clientMediaRoute[1]),()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.mediaFor(latest.user,clientMediaRoute[1]);});}
    if(['GET','HEAD'].includes(method)&&studioMediaRoute){if(!user)throw httpError('먼저 로그인해 주세요.',401);return await serveStudioMedia(req,res,store.directory,studio.readableMedia(user,studioMediaRoute[1]),()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);studio.readableMedia(latest.user,studioMediaRoute[1]);});}
    if(method==='GET'&&path.startsWith('/api/')){if(!user)throw httpError('먼저 로그인해 주세요.',401);
      if(path==='/api/admin-workspace'){
        if(demoRequest)throw httpError('관리자 화면은 실제 작업실에서 확인해 주세요.',403);
        return await sendInSlices(req,res,auth,live=>readAdminWorkspace.steps(live,url.searchParams));
      }
      if(path==='/api/admin/overview'){
        if(demoRequest||url.search)throw httpError('관리자 계기판은 실제 작업실에서 확인해 주세요.',403);
        const live=store.get('users',user.id);
        if(!live?.active||live.role!=='admin')throw httpError('관리자만 통합 계기판을 볼 수 있어요.',403);
        const local=store.readScope(()=>readCompanyAdminSnapshot({store,clock,books:bookStore,workspaceProfiles,actor:live}));
        const hasSynk=Boolean(auth?.body?.synkIdentity&&auth.body.via!=='launch'&&synkIdentity.sessionAllowed(auth));
        if(!hasSynk)return send(res,200,{local,central:null,centralStatus:'synk-login-required',centralCode:'SYNK_LOGIN_REQUIRED',synkConnected:false});
        try{
          const central=await synkIdentity.callAdminOverview(auth,'summary',{});
          const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.role!=='admin')throw httpError('로그인 상태를 확인해 주세요.',401);
          return send(res,200,{local,central,centralStatus:'ok',centralCode:null,synkConnected:true});
        }catch(error){
          if(!error?.hub)throw error;
          const latest=session(req);
          if(!latest||latest.hash!==auth.hash||latest.user.role!=='admin')throw httpError('로그인 상태를 확인해 주세요.',401);
          const needsRelogin=error.code==='AUTH_REQUIRED'||error.status===401;
          const centralStatus=needsRelogin?'synk-login-required':(error.code==='DIRECTORY_FORBIDDEN'||error.code==='PRODUCT_FORBIDDEN'?'forbidden':'unavailable');
          return send(res,200,{local,central:null,centralStatus,centralCode:error.code,centralMessage:safeError(error.message),synkConnected:!needsRelogin});
        }
      }
      if(path==='/api/admin/invites/pulse'){
        if(demoRequest||url.search)throw httpError('관리자 화면은 실제 작업실에서 확인해 주세요.',403);
        const live=store.get('users',user.id);
        if(!live?.active||live.role!=='admin')throw httpError('관리자만 PULSE 초대 현황을 볼 수 있어요.',403);
        return send(res,200,store.readScope(()=>readPulseInvites(store,clock)));
      }
      if(path==='/api/automation-health'){
        if(demoRequest)throw httpError('자동화 상태는 실제 작업실에서 확인해 주세요.');
        if(url.search)throw httpError('내 자동화 상태만 확인할 수 있습니다.');
        return send(res,200,store.readScope(()=>readAutomationHealth(user)));
      }
      // 운영판 장부(운영 조각 8-A · 설계 S4): 그 직원이 지금 읽을 수 있는 프로젝트 줄만(readableSources) 세고 합계도 그 줄의 합 — 관리자는 전부, 직원은 자기가 볼 수 있는 건.
      // ?month=YYYY-MM 하나만 받는다. .csv는 같은 장부를 월 CSV로(수식 첫 글자 막음 · UTF-8 BOM).
      if(path==='/api/pulse/ledger'||path==='/api/pulse/ledger.csv'){
        if(demoRequest)throw httpError('운영판은 실제 작업실에서 확인해 주세요.');
        if([...url.searchParams.keys()].some(key=>key!=='month')||url.searchParams.getAll('month').length>1)throw httpError('볼 달만 골라 주세요.');
        const month=url.searchParams.get('month')||'';if(month&&!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw httpError('볼 달만 골라 주세요.');
        const ledger=pulseLedger(clientProjects.readableSources(user),{month,now:clock()});
        if(path.endsWith('.csv')){res.writeHead(200,{...responseHeaders('text/csv; charset=utf-8'),'Content-Disposition':`attachment; filename="pulse-ledger-${ledger.month}.csv"`});return res.end(pulseLedgerCsv(ledger));}
        return send(res,200,ledger);
      }
      if(path==='/api/weekly-summary'){
        if(demoRequest)throw httpError('주간 정리는 실제 작업실에서 확인해 주세요.');
        if([...url.searchParams.keys()].some(key=>key!=='week')||url.searchParams.getAll('week').length>1)throw httpError('확인할 주만 선택해 주세요.');
        return send(res,200,store.readScope(()=>readWeeklySummary(user,{week:url.searchParams.has('week')?url.searchParams.get('week'):undefined})));
      }
      if(path==='/api/publication-workspace'){
        if(demoRequest)throw httpError('게시 준비와 성과는 실제 작업실에서 확인해 주세요.');
        const originalHash=auth.hash,catalog=await publicationPackages.catalog(user),latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        return send(res,200,store.readScope(()=>({studio:studio.workspace(latest.user),packages:publicationPackages.list(latest.user),catalog,performance:postPerformance.list(latest.user),inbox:publicationInbox.state(latest.user),learning:publicationLearning.workspace(latest.user)})));
      }
      if(path==='/api/publication-learning'){
        if(demoRequest)throw httpError('성과에서 기획하기는 실제 작업실에서 이용해 주세요.');
        return send(res,200,store.readScope(()=>publicationLearning.workspace(user)));
      }
      if(path==='/api/publication-inbox'){
        if(demoRequest)throw httpError('완성본 자동 가져오기는 실제 작업실에서 확인해 주세요.');
        return send(res,200,publicationInbox.state(user));
      }
      const publicationInboxDraft=path.match(/^\/api\/publication-inbox\/([^/]+)\/draft$/);
      if(publicationInboxDraft){
        if(demoRequest||!publicationInboxLocal)throw httpError('완성본 자동 가져오기는 로컬 작업실에서 사용할 수 있습니다.',403);
        return send(res,200,publicationInbox.readDraft(user,publicationInboxDraft[1]));
      }
      if(path==='/api/post-performance/lookup'){
        if(demoRequest)throw httpError('게시 주소 확인은 실제 작업실에서 이용해 주세요.');
        if([...url.searchParams.keys()].some(key=>!['channelId','url'].includes(key))||['channelId','url'].some(key=>url.searchParams.getAll(key).length!==1))throw httpError('확인할 계정과 게시 주소를 하나씩 선택해 주세요.');
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
        const result=await postPerformance.lookup(user,{channelId:url.searchParams.get('channelId'),url:url.searchParams.get('url')},{authorize,signal:publicationAbort.signal});authorize();return send(res,200,result);
      }
      if(path==='/api/post-performance'){if(demoRequest)throw httpError('게시 성과는 실제 작업실에서 확인해 주세요.');return send(res,200,store.readScope(()=>postPerformance.list(user)));}
      if(path==='/api/publication-packages'){if(demoRequest)throw httpError('게시 묶음은 실제 작업실에서 확인해 주세요.');return send(res,200,publicationPackages.list(user));}
      const publicationReviewDetail=path.match(/^\/api\/publication-packages\/([^/]+)\/review$/);
      if(publicationReviewDetail){if(demoRequest)throw httpError('게시 전 점검은 실제 작업실에서 확인해 주세요.');return send(res,200,publicationReview.get(user,publicationReviewDetail[1]));}
      const publicationLinkDetail=path.match(/^\/api\/publication-links\/(package|post)\/([^/]+)$/);
      if(publicationLinkDetail){if(demoRequest)throw httpError('링크 확인은 실제 작업실에서 이용해 주세요.');return send(res,200,publicationLinks.get(user,{kind:publicationLinkDetail[1],id:publicationLinkDetail[2]}));}
      const publicationDetail=path.match(/^\/api\/publication-packages\/([^/]+)$/);
      if(publicationDetail){if(demoRequest)throw httpError('게시 묶음은 실제 작업실에서 확인해 주세요.');return send(res,200,publicationPackages.get(user,publicationDetail[1]));}
      const deliveryRead=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/delivery$/);
      if(deliveryRead){const id=deliveryRead[1],originalHash=auth.hash,authorize=()=>{const latest=session(req);if(!latest||latest.hash!==originalHash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);clientProjects.project(latest.user,id);};return send(res,200,await clientDelivery.refreshChecks(user,id,{authorize}));}
      if(path==='/api/client-projects'){const ws=clientProjects.workspace(user);const pendingMap=pulseSalesUploads.pendingCounts(ws.projects.map(p=>p.id));return send(res,200,{...ws,projects:ws.projects.map(p=>{const n=pendingMap.get(p.id)||0;return n?{...p,pendingSalesUploads:n}:p;})});}
    const startupRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/startup$/);
    if(startupRoute)return send(res,200,clientStartup.workspace(user,startupRoute[1]));
      const progressUpdateRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/progress-update$/);
      if(progressUpdateRoute)return send(res,200,clientProgressUpdate.workspace(user,progressUpdateRoute[1]));
      const materialsRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/materials$/);
      if(materialsRoute)return send(res,200,clientMaterials.workspace(user,materialsRoute[1]));
      const pulseStudioRoute=path.match(/^\/api\/client-projects\/([a-f0-9-]{36})\/studio$/);
      if(pulseStudioRoute)return send(res,200,pulseStudio.staffState(user,pulseStudioRoute[1]));
      if(path==='/api/customer-workspaces')return send(res,200,pulseWorkspaces.staffList(user));
      const workspaceReadRoute=path.match(/^\/api\/customer-workspaces\/([a-f0-9-]{36})$/);
      if(workspaceReadRoute)return send(res,200,pulseWorkspaces.staffRead(user,workspaceReadRoute[1]));
      const personaProjectRoute=path.match(/^\/api\/personas\/project\/([a-f0-9-]{36})$/);
      if(personaProjectRoute)return send(res,200,pulsePersonas.staffList(user,personaProjectRoute[1]));
      const personaReadRoute=path.match(/^\/api\/personas\/([a-f0-9-]{36})$/);
      if(personaReadRoute)return send(res,200,{persona:pulsePersonas.staffRead(user,personaReadRoute[1])});
      const personaConsentRoute=path.match(/^\/api\/personas\/([a-f0-9-]{36})\/consent$/);
      if(personaConsentRoute)return send(res,200,pulsePersonas.consentRead(user,personaConsentRoute[1]));
      if(path==='/api/client-workflow')return send(res,200,clientWorkflow.workspace(user));
      if(path==='/api/publication-workflow'){if(demoRequest)throw httpError('게시 할 일은 실제 작업실에서 확인해 주세요.');return send(res,200,store.readScope(()=>readPublicationWorkday(user)));}
      if(path==='/api/client-intake'){admin(user);const result=await clientIntake.list(),latest=session(req);if(!latest||latest.hash!==auth.hash)throw httpError('로그인 상태를 다시 확인해 주세요.',401);admin(latest.user);return send(res,200,result);}
      if(path==='/api/brand-quality')return send(res,200,brandQuality.workspace(user));
      if(path==='/api/workroom-practice/state'){
        if(url.search||req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw httpError('본인의 실습 계정 저장 주소만 사용할 수 있어요.');
        return send(res,200,practiceSync.read(user));
      }
      if(path==='/api/computer-interpretation/privacy'){
        if(url.search)throw httpError('본인의 서버 응답 인용만 조회할 수 있어요.');
        return send(res,200,computerInterpretation.privacy(user));
      }
      if(path.startsWith('/api/demo/')){
        admin(user);
        if(path==='/api/demo/state')return send(res,200,demo.state(url.searchParams));
        if(path==='/api/demo/day'&&url.searchParams.get('leaders')==='1')return send(res,200,demo.contentLeaders(url.searchParams));
        if(path==='/api/demo/analytics'||path==='/api/demo/day')return send(res,200,demo.report(url.searchParams,path==='/api/demo/day'));
        if(path==='/api/demo/team-overview')return send(res,200,demo.teamOverview(url.searchParams));
        if(path==='/api/demo/team-trends')return send(res,200,demo.teamTrends(url.searchParams));
        if(path==='/api/demo/hype')return send(res,200,demo.hype(url.searchParams));
        if(path==='/api/demo/export.csv'){res.setHeader('Content-Disposition','attachment; filename="synk-demo-growth.csv"');return send(res,200,demo.report(url.searchParams)._csv(),'text/csv; charset=utf-8');}
        throw httpError('데모 요청을 찾을 수 없습니다.',404);
      }
      if(path==='/api/workspace-summary')return send(res,200,store.readScope(()=>({messenger:messenger.summary(req),...(!demoRequest&&user.role==='admin'?{adminBadges:adminBadgesFor(user)}:{})})));
      if(path==='/api/crew-profile'){if(url.search)throw httpError('본인의 업무카드만 조회할 수 있습니다.',400);return send(res,200,crewProfiles.own(user));}
      if(path==='/api/crew-work/roster'){if(url.search)throw httpError('조회할 조직 범위는 현재 계정 권한으로 정해집니다.',400);return send(res,200,crewProfiles.roster(user));}
      if(path==='/api/workroom-guide')return send(res,200,workroomGuide(clock()));
      if(path==='/api/creator-reviews'){if(demoRequest)throw httpError('개인 점검은 실제 작업실에서 확인해 주세요.');return send(res,200,creatorReviews.workspace(user));}
      if(path==='/api/creator-sources')return send(res,200,await creatorSources.workspace(user));
      if(path==='/api/daily-trends'){if(demoRequest)throw httpError('일일 트렌드는 실제 작업실에서 확인해 주세요.',400);return send(res,200,{...dailyTrends.state({date:url.searchParams.has('date')?url.searchParams.get('date'):undefined}),schedulerEnabled:backgroundJobsEnabled&&options.schedule!==false&&!stopRequested});}
      if(path==='/api/website-inquiries/funnel'){
        if(demoRequest)throw httpError('실제 작업실에서 영업 통계를 확인해 주세요.',403);
        const expected=req.headers['x-synk-expected-account'];
        if(typeof expected!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(expected)||synkIdentity.status(auth).synkUserId!==expected.toLowerCase())throw httpError('현재 솔리오와 같은 SYNK 계정으로 회사에 로그인해 주세요.',403);
        return send(res,200,websiteInquiries.funnel(user,url.searchParams));
      }
      if(path==='/api/crm/customers'){
        if(demoRequest)throw httpError('고객 통합함은 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.listCustomers(user,{q:url.searchParams.get('q')||'',track:url.searchParams.get('track')||'all',waitingOnly:url.searchParams.get('waiting')==='1'}));
      }
      const crmCustomerDetail=path.match(/^\/api\/crm\/customers\/([^/]+)$/);
      if(crmCustomerDetail){
        if(demoRequest)throw httpError('고객 상세는 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.getCustomer(user,decodeSegment(crmCustomerDetail[1])));
      }
      if(path==='/api/crm/urgent-queue'){
        if(demoRequest)throw httpError('고객 긴급 대기는 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.urgentQueue(user));
      }
      if(path==='/api/crm/reminders'){
        if(demoRequest)throw httpError('고객 리마인더는 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.listReminders(user,{includeDismissed:url.searchParams.get('all')==='1'}));
      }
      const crmPerfPreview=path.match(/^\/api\/crm\/projects\/([a-f0-9-]{36})\/performance-preview$/);
      if(crmPerfPreview){
        if(demoRequest)throw httpError('성과 미리보기는 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.performancePreview(user,crmPerfPreview[1]));
      }
      if(path==='/api/workspace/search'){
        if(demoRequest)throw httpError('통합 검색은 실제 작업실에서 이용해 주세요.');
        return send(res,200,workspaceOps.globalSearch(user,{q:url.searchParams.get('q')||'',kind:url.searchParams.get('kind')||'all',limit:url.searchParams.get('limit')}));
      }
      if(path==='/api/workspace/daily-wrapup'){
        if(demoRequest)throw httpError('하루 마감 요약은 실제 작업실에서 확인해 주세요.');
        return send(res,200,workspaceOps.dailyWrapup(user));
      }
      if(path==='/api/ops-health/summary'){
        if(demoRequest)throw httpError('통합 운영 현황은 실제 작업실에서 확인해 주세요.');
        return send(res,200,workspaceOps.opsHealthSummary(user));
      }
      const memberWorkloadRoute=path.match(/^\/api\/members\/([^/]+)\/workload$/);
      if(memberWorkloadRoute){
        if(demoRequest)throw httpError('담당 업무 현황은 실제 작업실에서 확인해 주세요.');
        return send(res,200,workspaceOps.memberWorkload(user,decodeSegment(memberWorkloadRoute[1])));
      }
      if(path==='/api/crm/inquiry-meta'){
        if(demoRequest)throw httpError('문의 부가 정보는 실제 작업실에서 확인해 주세요.');
        admin(user);
        const rows=store.all('crmInquiryMeta');
        return send(res,200,{byId:Object.fromEntries(rows.map(r=>[r.id,r]))});
      }
      // 솔리오 글에 함께 온 화면 사진(관리자만, solio-feedback.mjs). 받은 JPG 그대로 내준다(no-store · nosniff)
      const inquiryShot=path.match(/^\/api\/website-inquiries\/([a-f0-9]{64})\/shots\/([0-2])$/);
      if(inquiryShot){
        if(demoRequest||url.search)throw httpError('실제 작업실의 문의 접수 주소를 확인해 주세요.');
        return send(res,200,websiteInquiries.shot(user,inquiryShot[1],Number(inquiryShot[2])),'image/jpeg');
      }
      if(path==='/api/website-inquiries'||/^\/api\/website-inquiries\/[^/]+$/.test(path)){
        if(demoRequest||url.search)throw httpError('실제 작업실의 문의 접수 주소를 확인해 주세요.');
        return send(res,200,path==='/api/website-inquiries'?{...websiteInquiries.workspace(user),schedulerEnabled:automationHealthSchedule}:websiteInquiries.get(user,path.split('/').at(-1)));
      }
      if(path==='/api/creative-research/sync-status'){if(demoRequest||url.search)throw httpError('실제 작업실의 자동 반영 상태 주소를 확인해 주세요.');creativeResearch.revision(user);return send(res,200,creativeResearchSync.state(user));}
      if(path==='/api/creative-research/revision'){if(demoRequest||url.search)throw httpError('실제 작업실의 자료 변경 주소를 확인해 주세요.');return send(res,200,{revision:creativeResearch.revision(user)});}
      if(path==='/api/creative-research/events'){if(demoRequest||url.search)throw httpError('실제 작업실의 자료 변경 주소를 확인해 주세요.');researchEventAuth.set(req,{hash:auth.hash,userId:user.id});return creativeResearchEvents.connect(req,res);}
      if(path==='/api/creative-research'){
        if(demoRequest)throw httpError('제작 참고 자료는 실제 작업실에서 확인해 주세요.',400);
        const archived=url.searchParams.get('includeArchived')??url.searchParams.get('archived');if(archived!==null&&!['0','1'].includes(archived))throw httpError('보관 자료 조회 여부를 확인해 주세요.');
        const workspace=viewer=>{const result=creativeResearch.workspace(viewer,{includeArchived:archived==='1'});result.automation.sync=creativeResearchSync.state(viewer);return result;};
        const result=workspace(user);res.setHeader('Vary','Accept-Encoding');
        const encoded=await encodeResearchJson(result,req.headers['accept-encoding']);
        // Compression yields to other requests. Never return an old permission
        // projection after logout, role/team changes, or source access changes.
        const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);
        if(latest.user.role!==user.role||latest.user.teamId!==user.teamId||creativeResearch.revision(latest.user)!==result.revision)return send(res,200,workspace(latest.user));
        messenger.disconnectRevoked();res.writeHead(200,{...responseHeaders('application/json; charset=utf-8'),'Content-Length':encoded.body.length,...(encoded.encoding?{'Content-Encoding':encoded.encoding}:{})});return res.end(encoded.body);
      }
      const workroomDocument=path.match(/^\/api\/workroom-source\/([a-z0-9-]+)$/);
      if(workroomDocument)return send(res,200,workroomSource(workroomDocument[1]));
      if(path==='/api/team-overview')return send(res,200,teamOverview(user,url.searchParams));
      if(path==='/api/team-trends'){
        const teams=store.all('teams').filter(team=>team.active===true),ids=new Set(teams.map(team=>team.id));
        const channels=store.all('channels').filter(channel=>ids.has(channel.teamId));
        return send(res,200,buildTeamTrends({teams,channels,records:records(channels),ownTeamId:user.teamId,query:url.searchParams,today:today()}));
      }
      if(path==='/api/studio-examples')return send(res,200,studio.examples(user));
      if(path==='/api/studio-workspace')return send(res,200,studio.workspace(user));
      if(path==='/api/research-production'){if(demoRequest||url.search)throw httpError('실제 작업실에서 제작할 양식을 확인해 주세요.');return send(res,200,researchProduction.workspace(user));}
      const studioDetail=path.match(/^\/api\/studio-productions\/([^/]+)$/);
      if(studioDetail)return send(res,200,studio.production(user,studioDetail[1]));
      if(path==='/api/hype'){await sendInSlices(req,res,auth,live=>hypeFeedSteps(live,url.searchParams));sweepExpired();return;}
      if(path==='/api/content-workspace')return send(res,200,content.workspace(user));
      const contentShareTargets=path.match(/^\/api\/content-drafts\/([^/]+)\/share-targets$/);
      if(contentShareTargets){
        const {workspaceLink,readerIds}=content.reviewShare(user,contentShareTargets[1]),readable=new Set(readerIds),targets=messenger.workspaceShareTargets(req);
        const channels=targets.channels.filter(room=>room.kind!=='self').map(room=>{const allowed=room.companyUserIds.length>0&&room.companyUserIds.every(id=>readable.has(id));return{id:room.id,name:room.name,kind:room.kind,scope:room.scope,allowed,reason:allowed?'':'기획을 볼 수 없는 참여자가 있어요'};});
        const people=targets.members.filter(person=>person.companyUserId!==user.id&&readable.has(person.companyUserId)&&store.get('users',person.companyUserId)?.role!=='viewer').map(person=>({id:person.id,name:person.name,teamName:person.teamName||null,allowed:true}));
        return send(res,200,{workspaceLink,channels,people});
      }
      if(path==='/api/content-benchmarks/research-prompt'){admin(user);const document=await readFile(join(here,'BENCHMARK_RESEARCH_PROMPT.md'),'utf8'),prompt=document.match(/<!-- RESEARCH_PROMPT_START -->([\s\S]*?)<!-- RESEARCH_PROMPT_END -->/)?.[1]?.trim();if(!prompt)throw httpError('조사 프롬프트 원문을 확인해 주세요.',500);return send(res,200,{prompt});}
      if(path==='/api/content-benchmarks/template'){admin(user);return send(res,200,{template:JSON.parse(await readFile(join(here,'benchmark-upload-template.json'),'utf8'))});}
      const benchmarkDetail=path.match(/^\/api\/content-benchmarks\/([^/]+)$/);
      if(benchmarkDetail)return send(res,200,content.benchmarkDetail(user,benchmarkDetail[1]));
      const contentDetail=path.match(/^\/api\/content-drafts\/([^/]+)$/);
      if(contentDetail)return send(res,200,content.readDraft(user,contentDetail[1]));
      const contentExport=path.match(/^\/api\/content-drafts\/([^/]+)\/export$/);
      if(contentExport){const result=content.exportDraft(user,contentExport[1]);res.setHeader('Content-Disposition',`attachment; filename="content-${result.id.replace(/[^a-zA-Z0-9-]/g,'')}.md"`);return send(res,200,result.markdown,'text/markdown; charset=utf-8');}
      if(path==='/api/settings/pulse-mail')return send(res,200,pulseMail.settings(user));
      if(path==='/api/settings/pulse-auto-reply')return send(res,200,pulseAutoReply.settings(user));
      if(path==='/api/settings/pulse-features')return send(res,200,pulseFeatures.settings(user));
      if(path==='/api/settings/pulse-capacity')return send(res,200,pulseCapacity.settings(user));
      if(path==='/api/collection-progress')return send(res,200,collectionProgress.list(scopedChannels(user,url.searchParams).filter(c=>canReadChannel(user,c))));
      if(path==='/api/state'){
        const channels=visibleChannels(user),ids=new Set(channels.map(c=>c.id)),absences=workspaceOps.listAbsences(user),members=visibleMembers(store,user).map(m=>absences[m.id]?{...m,absence:absences[m.id]}:m),teamIds=new Set([...channels.map(c=>c.teamId),user.teamId]),schedule=store.get('settings','company');
        /* GA1: 보낸 곳 전화 · 사업장 주소는 관리자 전용 — 그 밖의 역할에는 빼고 내려 준다. */ const {contactPhone:_contactPhone,businessAddress:_businessAddress,...publicSchedule}=schedule||{};
        const teams=store.all('teams').filter(t=>user.role==='admin'||teamIds.has(t.id)).map(t=>({...t,memberCount:members.filter(u=>u.teamId===t.id&&u.active).length,channelCount:channels.filter(c=>c.teamId===t.id&&c.active).length}));
        const safe=channels.map(c=>safeChannel(c,user));
        return send(res,200,{user:publicUser(user),permissions:permissions(user),workspaceCatalog:workspaceProfiles.catalog(user),teams,companyName:schedule.companyName,members,channels:safe,collection:collectionHealth(safe,{at:clock(),hourKst:schedule.hourKst,hoursKst:schedule.hoursKst,enabled:schedule.enabled}),capabilities:PLATFORM_CAPABILITIES,oauthProviders:providerStates(),schedule:user.role==='admin'?schedule:publicSchedule,pulseAutoReply:user.role==='admin'?pulseAutoReply.settings(user):null,runs:store.latestIn('runs','channelId',ids,'startedAt',100),deployment:{localOnly:isLocalHost(host),origin,serverMustStayRunning:true},legacyImportAvailable:user.role==='admin'&&existsSync(legacyMapPath),demoAvailable:user.role==='admin'&&demo.available()});
      }
      // 외부 관측 읽기(11-14): 채널 읽기 권한 그대로. 증거 해시와 출처 주소(경로까지)만 있고 자격증명은 없다.
      const externalObservationRead=path.match(/^\/api\/channels\/([^/]+)\/external-observations$/);
      if(externalObservationRead){
        const c=channelFor(user,externalObservationRead[1]);
        try{return send(res,200,externalObservations.list(user,c,url.searchParams));}
        catch(error){if(/^SYNK_EXTERNAL_[A-Z_]+$/.test(String(error?.code||''))&&Number.isInteger(error.status))return send(res,error.status,{error:safeError(error.message),code:error.code});throw error;}
      }
      const historyRoute=path.match(/^\/api\/channels\/([^/]+)\/history$/);
      if(historyRoute){const c=channelFor(user,historyRoute[1]),events=store.all('ownershipEvents').filter(e=>e.channelId===c.id).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt)||(a.sequence||0)-(b.sequence||0)).map(e=>({...e,beforeOwners:namedUsers(e.beforeOwnerIds),afterOwners:namedUsers(e.afterOwnerIds),actor:e.actorId?namedUsers([e.actorId])[0]:null}));return send(res,200,{events,handoffs:store.all('handoffs').filter(h=>h.channelId===c.id).map(h=>({...h,fromOwners:namedUsers(h.fromOwnerIds),toOwners:namedUsers(h.toOwnerIds)})),baselineAt:events.find(e=>e.baseline)?.effectiveAt||null});}
      if(path==='/api/day'&&url.searchParams.get('leaders')==='1')return await sendInSlices(req,res,auth,live=>contentLeaderSteps(live,url.searchParams));
      if(path==='/api/analytics'||path==='/api/day')return await sendInSlices(req,res,auth,live=>reportSteps(live,url.searchParams,path==='/api/day'));
      if(path==='/api/export.csv'){res.setHeader('Content-Disposition','attachment; filename="synk-company-growth.csv"');return await sendInSlices(req,res,auth,function*(live){const made=yield* reportSteps(live,url.searchParams);return yield* made._csvSteps();},'text/csv; charset=utf-8');}
      throw httpError('요청을 찾을 수 없습니다.',404);
    }
    const files={'/automation-health.js':['public/automation-health.js','text/javascript; charset=utf-8'],'/automation-health.css':['public/automation-health.css','text/css; charset=utf-8'],'/weekly-summary.js':['public/weekly-summary.js','text/javascript; charset=utf-8'],'/weekly-summary.css':['public/weekly-summary.css','text/css; charset=utf-8'],'/studio.js':['public/studio.js','text/javascript; charset=utf-8'],'/studio.css':['public/studio.css','text/css; charset=utf-8'],'/studio-review.js':['public/studio-review.js','text/javascript; charset=utf-8'],'/studio-review.css':['public/studio-review.css','text/css; charset=utf-8'],'/studio-board.js':['public/studio-board.js','text/javascript; charset=utf-8'],'/studio-board.css':['public/studio-board.css','text/css; charset=utf-8'],'/benchmark.js':['public/benchmark.js','text/javascript; charset=utf-8'],'/benchmark.css':['public/benchmark.css','text/css; charset=utf-8'],'/content.js':['public/content.js','text/javascript; charset=utf-8'],'/content.css':['public/content.css','text/css; charset=utf-8'],'/wordmark.svg':['public/wordmark.svg','image/svg+xml'],'/pages.css':['public/pages.css','text/css; charset=utf-8'],'/dialogs.css':['public/dialogs.css','text/css; charset=utf-8'],'/':['public/index.html','text/html; charset=utf-8'],'/app.js':['public/app.js','text/javascript; charset=utf-8'],'/style.css':['public/style.css','text/css; charset=utf-8'],'/font.woff2':['../../../../브랜드_폰트/SUIT/SUIT-Variable.woff2','font/woff2'],'/inter.ttf':['../../../../브랜드_폰트/InterTight/InterTight-Regular.ttf','font/ttf'],'/inter-semibold.ttf':['../../../../브랜드_폰트/InterTight/InterTight-SemiBold.ttf','font/ttf'],'/mono.ttf':['../../../../브랜드_폰트/DM_Mono/DMMono-Regular.ttf','font/ttf'],'/brand-logo.svg':['public/brand-logo.svg','image/svg+xml'],'/favicon.svg':['public/favicon.svg','image/svg+xml']};
    if(tipShareRoutes)Object.assign(files,{'/tip-shares.js':['public/tip-shares.js','text/javascript; charset=utf-8'],'/tip-shares.css':['public/tip-shares.css','text/css; charset=utf-8']});
    if(collectedRoutes)Object.assign(files,{'/collected.js':['public/collected.js','text/javascript; charset=utf-8'],'/collected.css':['public/collected.css','text/css; charset=utf-8']});
    Object.assign(files,{'/shift-trainers.js':['public/shift-trainers.js','text/javascript; charset=utf-8'],'/shift-trainers.css':['public/shift-trainers.css','text/css; charset=utf-8']});
    if(workflowBoardRoutes)Object.assign(files,{'/workflow-board.js':['public/workflow-board.js','text/javascript; charset=utf-8'],'/workflow-board.css':['public/workflow-board.css','text/css; charset=utf-8']});
    if(opsApprovalRoutes)Object.assign(files,{'/ops-approvals.js':['public/ops-approvals.js','text/javascript; charset=utf-8'],'/ops-approvals.css':['public/ops-approvals.css','text/css; charset=utf-8']});
    if(rsiHealthRoutes)Object.assign(files,{'/rsi-health.js':['public/rsi-health.js','text/javascript; charset=utf-8'],'/rsi-health.css':['public/rsi-health.css','text/css; charset=utf-8']});
    if(originBoardRoutes)Object.assign(files,{'/origin-command.js':['public/origin-command.js','text/javascript; charset=utf-8'],'/origin-command.css':['public/origin-command.css','text/css; charset=utf-8']});
    if(opsCockpitRoutes)Object.assign(files,{'/ops-cockpit.js':['public/ops-cockpit.js','text/javascript; charset=utf-8'],'/ops-cockpit.css':['public/ops-cockpit.css','text/css; charset=utf-8']});
    if(quickDecisionsService)Object.assign(files,{'/quick-decisions.js':['public/quick-decisions.js','text/javascript; charset=utf-8'],'/quick-decisions.css':['public/quick-decisions.css','text/css; charset=utf-8']});
    Object.assign(files,{'/admin-workspace.js':['public/admin-workspace.js','text/javascript; charset=utf-8'],'/admin-hub.js':['public/admin-hub.js','text/javascript; charset=utf-8'],'/admin-workspace.css':['public/admin-workspace.css','text/css; charset=utf-8'],'/admin-grants.js':['public/admin-grants.js','text/javascript; charset=utf-8'],'/admin-grants.css':['public/admin-grants.css','text/css; charset=utf-8'],'/admin-community.js':['public/admin-community.js','text/javascript; charset=utf-8'],'/admin-community.css':['public/admin-community.css','text/css; charset=utf-8'],'/admin-solio.js':['public/admin-solio.js','text/javascript; charset=utf-8'],'/admin-solio.css':['public/admin-solio.css','text/css; charset=utf-8']});
    Object.assign(files,{'/crm-hub.js':['public/crm-hub.js','text/javascript; charset=utf-8'],'/crm-hub.css':['public/crm-hub.css','text/css; charset=utf-8'],'/workspace-command.js':['public/workspace-command.js','text/javascript; charset=utf-8'],'/workspace-command.css':['public/workspace-command.css','text/css; charset=utf-8'],'/ops-research.js':['public/ops-research.js','text/javascript; charset=utf-8'],'/ops-research.css':['public/ops-research.css','text/css; charset=utf-8']});
    Object.assign(files,{'/workspace.js':['public/workspace.js','text/javascript; charset=utf-8'],'/workspace.css':['public/workspace.css','text/css; charset=utf-8'],'/signal.css':['public/signal.css','text/css; charset=utf-8'],'/member-organization.js':['public/member-organization.js','text/javascript; charset=utf-8'],'/member-organization.css':['public/member-organization.css','text/css; charset=utf-8'],'/team-overview.js':['public/team-overview.js','text/javascript; charset=utf-8']});
    if(aiMarketEnabled){
      if(path==='/ai-market'&&['GET','HEAD'].includes(method)){res.writeHead(302,{Location:'/ai-market/'});return res.end();}
      files['/ai-market/']=['../../../../../experiences/ai-market/index.html','text/html; charset=utf-8'];
      for(const file of ['app.mjs','style.css'])files['/ai-market/'+file]=['../../../../../experiences/ai-market/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
      files['/ai-market/assets/SUIT-Variable.woff2']=['../../../../브랜드_폰트/SUIT/SUIT-Variable.woff2','font/woff2'];
    }
    // 모티프 3단계 웹 1길(https://workspace.synk.im/motif/): 화면 파일은 public/motif/에 있고 API는 /api/customer/motif/*다.
    if(solioMotifPhase3Modules){
      if(path==='/motif'&&['GET','HEAD'].includes(method)){res.writeHead(302,{Location:'/motif/'});return res.end();}
      files['/motif/']=['public/motif/index.html','text/html; charset=utf-8'];
      files['/motif/app.js']=['public/motif/app.js','text/javascript; charset=utf-8'];
      files['/motif/style.css']=['public/motif/style.css','text/css; charset=utf-8'];
    }
    if(path==='/consultation'&&['GET','HEAD'].includes(method)){res.writeHead(302,{Location:'/consultation/'});return res.end();}
    files['/consultation/']=['public/customer-computer.html','text/html; charset=utf-8'];
    for(const file of ['customer-computer.js','customer-computer-state.mjs','customer-computer-view.mjs','customer-computer.css'])files['/consultation/'+file]=['public/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
    for(const file of ['consultation.mjs','interpretation.mjs','model-host.mjs'])files['/consultation/'+file]=['../../../../../experiences/atlas-lab/'+file,'text/javascript; charset=utf-8'];
    for(const file of ['domain.js','interpretation.js','ask.js'])files['/consultation/core/'+file]=['../../../../../atlas/'+file,'text/javascript; charset=utf-8'];
    for(const file of ['content.js','rules.js'])files['/consultation/computer/'+file]=['../../../맞춤도구/computer/'+file,'text/javascript; charset=utf-8'];
    // Signal layout (2026-10-20): Latin and mono fonts are the PULSE customer files, question objects are the
    // synk.im computer tool's felt objects, and the three consultation objects live in public/.
    files['/consultation/assets/SUIT-Variable.woff2']=['../../../../브랜드_폰트/SUIT/SUIT-Variable.woff2','font/woff2'];
    for(const file of ['SYNKLatin-Regular.woff2','SYNKLatin-SemiBold.woff2','SYNKLatin-Bold.woff2'])files['/consultation/assets/'+file]=['public/pulse-app/assets/'+file,'font/woff2'];
    files['/consultation/assets/DMMono.ttf']=['public/pulse-app/assets/DMMono.ttf','font/ttf'];
    for(const art of ['owned','uses','video','photo','code','localai','multitask','current','place','os','budget'])files['/consultation/assets/computer-art-'+art+'.webp']=['../../../맞춤도구/assets/computer-art-'+art+'.webp','image/webp'];
    for(const art of ['intro','summary','saved'])files['/consultation/assets/consult-'+art+'.webp']=['public/customer-computer-'+art+'.webp','image/webp'];
    for(const file of ['client-delivery-archive.js','client-delivery-archive.css','client-completion-records.js','client-completion-records.css','client-projects.js','client-projects.css','client-search.js','client-search.css','client-reply-templates.js','client-reply-templates.css','client-rights.js','client-rights.css','client-startup.js','client-startup.css','client-progress-update.js','client-progress-update.css','client-materials.js','client-materials.css','client-project-screen-plan.js','client-project-screen.js','client-project-screen.css','client-project-news.js','client-project-news.css','client-drafts.js','client-drafts.css','client-delivery.js','client-delivery.css','client-delivery-check.js','client-delivery-check.css','client-closeout.js','client-closeout.css','client-kickoff.js','client-kickoff.css','client-changes.js','client-changes.css','client-scene-requests.js','client-scene-requests.css','client-schedule.js','client-schedule.css','brand-quality.js','brand-quality.css'])files['/'+file]=['public/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
    for(const file of ['client-material-usage.js','client-material-usage.css'])files['/'+file]=['public/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
    files['/client-desk.css']=['public/client-desk.css','text/css; charset=utf-8'];files['/client-desk-pulse.webp']=['public/client-desk-pulse.webp','image/webp'];for(const stage of ['received','planning','producing','review','delivered','archived'])files['/client-desk-stage-'+stage+'.webp']=['public/client-desk-stage-'+stage+'.webp','image/webp'];
    files['/pulse-app/']=['public/pulse-app/index.html','text/html; charset=utf-8'];
    files['/pulse-app/index.html']=files['/pulse-app/'];
    files['/pulse-app/entry-handoff.mjs']=['public/pulse-app/entry-handoff.mjs','text/javascript; charset=utf-8'];
    files['/workspace-entry.js']=['public/workspace-entry.js','text/javascript; charset=utf-8'];
    files['/entry/']=['public/entry/index.html','text/html; charset=utf-8'];
    files['/entry/entry.mjs']=['public/entry/entry.mjs','text/javascript; charset=utf-8'];
    files['/entry/entry.css']=['public/entry/entry.css','text/css; charset=utf-8'];
    for(const file of ['production-ui.mjs','production-context.mjs','deliverables-view.mjs','feedback-rounds-view.mjs','preview-view.mjs','animatic-player.mjs','app.mjs','views.mjs','casting-view.mjs','casting-catalog.mjs','films-view.mjs','strategy-view.mjs','kickoff-view.mjs','changes-view.mjs','scene-requests-view.mjs','schedule-view.mjs','demo.mjs','api.mjs','live.mjs','push.mjs','install.mjs','push-sw.js','sw.js','motion.mjs','request-data.mjs','request-flow.mjs','request-backend.mjs','request-draft.mjs','film-views.mjs','film-home.mjs','hall.mjs','film-review.mjs','room-view.mjs','marketing-view.mjs','people-view.mjs','people-roster-view.mjs','desk-view.mjs','results-board-view.mjs','demo-film.mjs','i18n.mjs','i18n/en.mjs','staff-helpers.mjs','staff-crm-view.mjs','entry-code.mjs','bonus-plan.mjs','staff-admin-view.mjs','photo-ready.mjs','share-view.mjs','casting-choice.mjs','locale-menu.mjs','ledger-view.mjs','persona-view.mjs','my-models.mjs','brand-desk-view.mjs','boot-locale.js'])files['/pulse-app/'+file]=['public/pulse-app/'+file,'text/javascript; charset=utf-8'];
    if(!pulseMarketing)delete files['/pulse-app/marketing-view.mjs'];
    // 의뢰 흐름(2026-11-04) 스타일 · 그림. 영상 둘은 mp4라 git 밖 — 운영 원문은 회사 릴리스 후보(완성 광고 영상과 같은 길).
    for(const file of ['slate.css','slate-screens.css','slate-legacy.css','film.css','film-legacy.css','staff.css'])files['/pulse-app/'+file]=['public/pulse-app/'+file,'text/css; charset=utf-8'];
    files['/pulse-app/request-draft.css']=['public/pulse-app/request-draft.css','text/css; charset=utf-8'];
    // 12-14 B판 의뢰서 초안(request-draft.mjs): 빈 장면 셋(Seedream 5.5, 시안의 방에서 병을 뺌)과 Suno 창고 곡의 20초 둘.
    for(const name of ['draft-scene-gallery','draft-scene-linen','draft-scene-bar'])files['/pulse-app/assets/request/'+name+'.webp']=['public/pulse-app/assets/request/'+name+'.webp','image/webp'];
    for(const name of ['draft-music-warm','draft-music-night'])files['/pulse-app/assets/request/'+name+'.mp3']=['public/pulse-app/assets/request/'+name+'.mp3','audio/mpeg'];
    // 시사실 판(2026-11-05) 그림 · 영상. 쇼릴 mp4 둘은 git 밖 — 운영 원문은 회사 릴리스 후보(완성 광고 영상과 같은 길).
    // model-scene-<id>-l(폭 1600, 11-12): 의뢰서 큰 칸이 화소비가 높은 큰 화면에서만 srcset으로 받는 큰 판(request-flow.mjs SCENE_SIZES).
    // 12-15 흰 룩북 첫 화면: 1쪽 상영 면의 첫 프레임(film-opalin-seethrough), 만드는 사람 쪽의 NOCTIN 한 장면(still-noctin), 「이렇게 만들어요」의 RIVET 장면 이미지(how-still-rivet), 세 번 확인 컷 그림 네 장(check-ondo-*, 가상 향수 ONDO), 진행 순서 쪽의 보내신 사진과 그 사진으로 만든 장면(how-ondo-pack · how-ondo-scene), 출연진 무대에 서는 오리지널 캐릭터 다섯의 세로 화보(cast-ip01~05).
    // 12-16 기능 중심 첫 화면: 1쪽은 상영 면 대신 같은 향수의 초안 예시(check-ondo-* 네 장)를 돌리고, 「시스루」는 3쪽 작품 칸의 세로 판(film-opalin-seethrough-v, 첫 프레임)으로 옮겼다.
    // 두 팀의 EP.05를 작품관에 표시하고 기존 EP.01~04 주소도 계속 제공한다. 만드는 사람 쪽 그림은
    // 「잠깐」 포스터(films 폴더)로 바뀌어 film-noctin-debut · film-rivet-debut · still-noctin은 이 목록에서만 뺐다(파일은 저장소에 남는다).
    for(const name of ['film-opalin-seethrough','film-opalin-seethrough-v','film-rivet-ep01','film-noctin-ep01','how-still-rivet','how-ondo-pack','how-ondo-scene','check-ondo-linen','check-ondo-gallery','check-ondo-bar','check-ondo-box','cast-ip01','cast-ip02','cast-ip03','cast-ip04','cast-ip05','cast-ip06','film-rivet-ep02','film-noctin-ep02','film-rivet-ep03','film-noctin-ep03','film-rivet-ep04','film-noctin-ep04','film-rivet-ep05','film-noctin-ep05'])files['/pulse-app/assets/request/'+name+'.webp']=['public/pulse-app/assets/request/'+name+'.webp','image/webp'];
    for(const name of ['reel-wide-poster','reel-tall-poster','shard','end','file-dodam-cover','file-dodam-hall','still-opalin',...Array.from({length:11},(_,index)=>'sheet-dodam-'+String(index+1).padStart(2,'0')),...CASTING_MODELS.map(model=>'model-scene-'+model.id.toLowerCase()),...CASTING_MODELS.map(model=>'model-scene-'+model.id.toLowerCase()+'-l')])files['/pulse-app/assets/request/'+name+'.webp']=['public/pulse-app/assets/request/'+name+'.webp','image/webp'];
    // how-film-rivet(12-15): RIVET 데뷔 필름 첫 컷의 받은 판 — 장면 이미지가 움직인 4초, 소리 없음.
    for(const name of ['reel-wide','reel-tall','how-film-rivet'])files['/pulse-app/assets/request/'+name+'.mp4']=['public/pulse-app/assets/request/'+name+'.mp4','video/mp4'];
    files['/pulse-app/assets/NotoSerifKR-300.woff2']=['public/pulse-app/assets/NotoSerifKR-300.woff2','font/woff2'];
    // 첫 방문 무게(11-11): 고객 앱 글꼴 조각(tools/build-pulse-fonts.py). 통째 SUIT · 명조는 직원 화면(app.css)과 옛 탭 · 옛 셸을 위해 그대로 둔다.
    for(const name of ['SYNKSans-pulse-latin','SYNKSans-pulse-first','SYNKSans-pulse-ui','SYNKSans-pulse-rest','NotoSerifKR-300-sym','NotoSerifKR-300-ui','NotoSerifKR-300-rest'])files['/pulse-app/assets/'+name+'.woff2']=['public/pulse-app/assets/'+name+'.woff2','font/woff2'];
    // 11-11 영어 화면 제목 글꼴 B(Noto Serif Display Light 300 라틴 묶음 · OFL — 원본 · 지문은 docs/브랜드_폰트/NotoSerifDisplay).
    files['/pulse-app/assets/NotoSerifDisplay-Light-latin.woff2']=['public/pulse-app/assets/NotoSerifDisplay-Light-latin.woff2','font/woff2'];
    for(const name of ['logo-paper','logo-ink','logo-white','solio-hello','solio-product','solio-place','solio-app','solio-brand','sky-opalin','w-dodam','w-seoullo','how-conti-S05','how-final-S05','demo-can-front','demo-can-side','demo-can-back','demo-logo',...Array.from({length:10},(_,index)=>'cut-'+String(index+1).padStart(2,'0'))])files['/pulse-app/assets/request/'+name+'.webp']=['public/pulse-app/assets/request/'+name+'.webp','image/webp'];
    // 의뢰서 세 막(11-26): 2막 문 장면(시스루 5.30~6.46초) — mp4라 git 밖, 운영 원문은 회사 릴리스 후보(완성 광고 영상과 같은 길).
    // 12-15 완성 작품 칸의 세로 세 장면(film-jamkkan · film-noctin-debut · film-rivet-debut, 540 × 960 · 10초 · 무음, 진열/굽기.cjs app이 최종본에서 굽는다)도 같은 길이다. 깨노니 장면은 뺐다.
    // film-opalin-seethrough(1280 × 1024 · 12초 · 무음, 휴대폰은 720 × 576의 -s)는 1쪽 상영 면을 채우는 「시스루」 여섯 컷이고, 같은 이름의 webp가 그 첫 프레임이다. 느린 연결과 데이터 아끼기에서는 받지 않고 포스터로 선다.
    // film-dodam은 옛 의뢰서 예시(request-data.mjs)가 아직 읽는다.
    // 12-16: 3쪽의 RIVET EP.01 세로 장면(film-rivet-ep01, 540 × 960)과 「시스루」 세로 판(film-opalin-seethrough-v, 540 × 960 · 휴대폰은 -v-s)도 같은 길이다. 두 데뷔 필름 장면은 뺐다.
    for(const name of ['film-dodam','film-seoullo','film-jamkkan','film-rivet-ep01','film-noctin-ep01','film-rivet-ep02','film-noctin-ep02','film-opalin-seethrough','film-opalin-seethrough-s','film-opalin-seethrough-v','film-opalin-seethrough-v-s','door-opalin','film-rivet-ep03','film-noctin-ep03','film-rivet-ep04','film-noctin-ep04','film-rivet-ep05','film-noctin-ep05'])files['/pulse-app/assets/request/'+name+'.mp4']=['public/pulse-app/assets/request/'+name+'.mp4','video/mp4'];
    // 예시 방 · 옛 체험(12-05부터 도담중공업): 1차 시안 영상만 여기 있고, 그림은 assets/request의 도담 장면, 2차 시안은 완성 광고 본편이다.
    // 반려견 구명조끼 예시의 그림 · 영상(reference-* · scene-* · preview-v1 · v2, 요청 그림의 *-vest-*)은 저장소에 그대로 두고 이 목록에서만 뺐다.
    for(const file of ['dodam-v1.mp4'])files['/pulse-app/demo-assets/'+file]=['public/pulse-app/demo-assets/'+file,file.endsWith('.mp4')?'video/mp4':'image/png'];
    for(const file of ['production.css','preview.css'])files['/pulse-app/'+file]=['public/pulse-app/'+file,'text/css; charset=utf-8'];
    files['/pulse-app/app.css']=['public/pulse-app/app.css','text/css; charset=utf-8'];
    files['/pulse-app/casting.css']=['public/pulse-app/casting.css','text/css; charset=utf-8'];
    // 모델 목록은 고객 앱 카탈로그(casting-catalog.mjs) 하나에서 읽는다 — 캐스팅북에 모델이 늘면 카탈로그만 고친다(2026-12-09 옛 스톡모델 12명을 지워 M03 · 아이돌 · 솔로 17명).
    const castingIds=CASTING_MODELS.map(model=>model.id);
    if(castingIds.includes('F04'))files['/pulse-app/assets/casting/photos/f04-hair-1.webp']=['public/pulse-app/assets/casting/photos/f04-hair-1.webp','image/webp'];
    for(const id of castingIds.map(value=>value.toLowerCase()))files['/pulse-app/assets/casting/'+id+'.webp']=['public/pulse-app/assets/casting/'+id+'.webp','image/webp'];
    // 11-03 모델 목소리를 뺐다(유호님 「둘 다 전부 빼기」): 목소리 mp3는 공개 목록에 두지 않는다(원본은 archive/casting-voice-20261103/).
    // 10-22 모델은 사진만: 영상 칸·기획 모음(production-library)·모델 참고 영상은 공개 목록에서 뺀다(파일은 저장소에 그대로). 모델마다 사진 넉 장.
    // 11-10 옷 · 머리 고르기: 머리 2 · 3 사진(hair-2 · hair-3)도 같은 폴더 · 같은 규칙(캐스팅북 빌드 바이트 복사)으로 둔다.
    // 12-08 오리지널 캐릭터 6종(IP01~IP06)의 스튜디오 정본 그림(16:9) — 카탈로그 ORIGINAL_CHARACTERS의 image와 같은 주소다.
    for(const name of ['mongle','solio','noya','yuzu','bito','moru'])files['/pulse-app/assets/casting/ip/'+name+'-studio-169.webp']=['public/pulse-app/assets/casting/ip/'+name+'-studio-169.webp','image/webp'];
    // 12-09 버추얼 아이돌 대표 2팀 순수 벡터 로고(RIVET R5 · NOCTIN N7).
    for(const team of ['rivet','noctin'])files['/pulse-app/assets/casting/logo-'+team+'.svg']=['public/pulse-app/assets/casting/logo-'+team+'.svg','image/svg+xml'];
    for(const id of castingIds.map(value=>value.toLowerCase()))for(const shot of ['fullbody','look-1','look-2','context','hair-2','hair-3'])files['/pulse-app/assets/casting/photos/'+id+'-'+shot+'.webp']=['public/pulse-app/assets/casting/photos/'+id+'-'+shot+'.webp','image/webp'];
    // 완성 광고(films-view.mjs): 2026-11-26부터 남긴 세 편만 공개한다(유호님 11-25 「포트폴리오 영상 전부 내리고 … 3개만 일단 남기자」).
    // 내린 작품의 포스터 · 영상은 저장소와 판에 남아 있고 이 목록에서만 뺐다(주소는 404). 다시 올리려면 이름을 여기에 더한다.
    // 12-15 「영상 보이는 자리는 수상작과 우리 아이돌 최근 영상」(유호님): 「잠깐」(유스업 SDGs 숏츠 부문 대상) · NOCTIN · RIVET 데뷔 필름을 더하고 깨노니를 뺐다.
    // 도담 「이 아이를 보냅니다」는 목록에서 내렸지만 예시 체험(?demo=film)과 옛 의뢰서 예시가 아직 읽어 주소를 남긴다. 「시스루」는 새 뮤직비디오가 나올 때까지 1쪽 뮤직비디오 칸에 선다.
    // 12-16 RIVET의 첫 공식 필름 「EP.01」(30초, 12-16 공개)이 두 데뷔 필름(NOCTIN · RIVET)을 대신한다. 두 편의 포스터 · 영상은 저장소와 판에 남고 이 목록에서만 뺐다.
    // 같은 날 「시스루」는 1쪽에서 3쪽 작품 칸으로 옮겼다(새 뮤직비디오가 나올 때까지 그 칸을 지킨다).
    for(const name of ['dodam-heavy','seoullo-bridge','opalin-seethrough','jamkkan','rivet-ep01','noctin-ep01','rivet-ep02','noctin-ep02','rivet-ep03','noctin-ep03','rivet-ep04','noctin-ep04','rivet-ep05','noctin-ep05'])for(const [file,mime] of [[name+'-poster-v1.webp','image/webp'],[name+'-v1.mp4','video/mp4']])files['/pulse-app/assets/films/'+file]=['public/pulse-app/assets/films/'+file,mime];
    files['/pulse-app/manifest.webmanifest']=['public/pulse-app/manifest.webmanifest','application/manifest+json; charset=utf-8'];
    // 링크를 보낼 때 메신저에 뜨는 카드 그림(12-23, index.html og:image). 그림을 바꾸면 파일 이름의 날짜도 바꾼다 — 메신저가 옛 그림을 기억한다.
    files['/pulse-app/assets/og/pulse-draft-20261223.jpg']=['public/pulse-app/assets/og/pulse-draft-20261223.jpg','image/jpeg'];
    for(const file of ['scrapbook.css','brand-pulse.webp','thread-pulse.webp','SUIT.woff2','InterTight.woff2','SYNKLatin-Regular.woff2','SYNKLatin-SemiBold.woff2','SYNKLatin-Bold.woff2','DMMono.ttf','studio-camera.webp','sticker-check.webp'])files['/pulse-app/assets/'+file]=['public/pulse-app/assets/'+file,file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.woff2')?'font/woff2':file.endsWith('.ttf')?'font/ttf':'image/webp'];
    for(const file of ['hero-camera','stage-strategy','stage-direction','stage-concepts','stage-storyboard','stage-review','stage-history'])files['/pulse-app/assets/stage/'+file+'.webp']=['public/pulse-app/assets/stage/'+file+'.webp','image/webp'];
    for(const file of ['icon-192.png','icon-512.png','synk.svg'])files['/pulse-app/icons/'+file]=['public/pulse-app/icons/'+file,file.endsWith('.svg')?'image/svg+xml':'image/png'];
    // Exact browser dependencies only: server model adapter, fixtures and data
    // directories are intentionally absent from this public asset map.
    if(path==='/atlas-lab'&&['GET','HEAD'].includes(method)){res.writeHead(302,{Location:'/atlas-lab/'});return res.end();}
    files['/atlas-lab/']=['../../../../../experiences/atlas-lab/index.html','text/html; charset=utf-8'];
    for(const file of ['lab.js','lab.css','consultation.mjs','interpretation.mjs','model-host.mjs','matching.mjs','matching-ui.mjs','meeting.mjs','meeting-regions.mjs','meeting-ui.mjs','reconnect.mjs','discovery.mjs','discovery-ui.mjs','journey-memory.mjs'])files['/atlas-lab/'+file]=['../../../../../experiences/atlas-lab/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
    for(const file of ['atlas-learning.js'])files['/learning-hub/'+file]=['../../../../../experiences/learning-hub/'+file,'text/javascript; charset=utf-8'];
    for(const file of ['scrapbook.css','SUIT-Variable.woff2','InterTight-700.woff2','sticker-book.webp','slab-cream-long.webp','slab-blush-long.webp'])files['/learning-hub/assets/'+file]=['../../../../../experiences/learning-hub/assets/'+file,file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.woff2')?'font/woff2':'image/webp'];
    for(const file of ['engine.js','personalization.js','domain.js','interpretation.js','temper-outcomes.js'])files['/consult/core/'+file]=['../../../../../atlas/'+file,'text/javascript; charset=utf-8'];
    for(const file of ['content.js','rules.js'])files['/consult/computer/'+file]=['../../../맞춤도구/computer/'+file,'text/javascript; charset=utf-8'];
    files['/order-rush/learning.mjs']=['../../../../../experiences/order-rush/learning.mjs','text/javascript; charset=utf-8'];
    // 실험실은 「말의 리듬」의 손잡이 값을 읽고, 그 모듈은 아래 파일을 끝까지 부른다. 하나라도 빠지면 실험실 전체가 멈춘다(12-24).
    // 새 import가 생기면 여기와 Dockerfile, Dockerfile.dockerignore에 함께 더한다. container-delivery.test.mjs가 화면에서부터 따라가 본다.
    for(const file of ['personalization.mjs','core.mjs','suno-tracks.mjs','listening.mjs','narration.mjs','supplemental.mjs','supplemental.json','kit/josa.mjs','kit/return-practice.mjs'])files['/korean-rhythm/'+file]=['../../../../../experiences/korean-rhythm/'+file,file.endsWith('.json')?'application/json; charset=utf-8':'text/javascript; charset=utf-8'];
    for(const file of ['holdout.mjs','review/holdout-20261028.json'])files['/topik-items/'+file]=['../../../../../experiences/topik-items/'+file,file.endsWith('.json')?'application/json; charset=utf-8':'text/javascript; charset=utf-8'];
    Object.assign(files,{'/comparison-charts.js':['public/comparison-charts.js','text/javascript; charset=utf-8'],'/comparison-charts.css':['public/comparison-charts.css','text/css; charset=utf-8'],'/demo-ui.js':['public/demo-ui.js','text/javascript; charset=utf-8']});
    Object.assign(files,{'/growth-home.js':['public/growth-home.js','text/javascript; charset=utf-8'],'/growth-home.css':['public/growth-home.css','text/css; charset=utf-8']});
    Object.assign(files,{'/growth-history.js':['public/growth-history.js','text/javascript; charset=utf-8'],'/growth-history.css':['public/growth-history.css','text/css; charset=utf-8']});
    Object.assign(files,{'/team-trends.js':['public/team-trends.js','text/javascript; charset=utf-8'],'/team-trends.css':['public/team-trends.css','text/css; charset=utf-8']});
    Object.assign(files,{'/chart-hover.js':['public/chart-hover.js','text/javascript; charset=utf-8'],'/chart-hover.css':['public/chart-hover.css','text/css; charset=utf-8']});
    Object.assign(files,{'/marin-home.js':['public/marin-home.js','text/javascript; charset=utf-8'],'/marin-home.css':['public/marin-home.css','text/css; charset=utf-8'],'/workspace-lobby.css':['public/workspace-lobby.css','text/css; charset=utf-8'],'/workspace-theme.js':['public/workspace-theme.js','text/javascript; charset=utf-8'],'/marin.webp':['public/marin.webp','image/webp']});
    Object.assign(files,{'/workspace-jelly.css':['public/workspace-jelly.css','text/css; charset=utf-8'],'/workspace-jelly.js':['public/workspace-jelly.js','text/javascript; charset=utf-8']});
    Object.assign(files,{'/workspace-client.css':['public/workspace-client.css','text/css; charset=utf-8']});
    // 워크스페이스 젤리 유리의 방 오브제(쉬는 모습, 일을 마친 모습, 작은 표식, 한 번 도는 움직임과 밤 바탕용)
    for(const room of ['lab','shift','pulse','path','lounge','desk'])for(const part of ['rest','end','ic','rest-n','end-n','play','play-n'])files[`/ws-jelly/${room}-${part}.webp`]=[`public/ws-jelly/${room}-${part}.webp`,'image/webp'];
    Object.assign(files,{'/marin-work.js':['public/marin-work.js','text/javascript; charset=utf-8'],'/marin-work.css':['public/marin-work.css','text/css; charset=utf-8']});
    Object.assign(files,{'/workroom.js':['public/workroom.js','text/javascript; charset=utf-8'],'/workroom.css':['public/workroom.css','text/css; charset=utf-8']});
    Object.assign(files,{'/social-workspace.js':['public/social-workspace.js','text/javascript; charset=utf-8'],'/social-workspace.css':['public/social-workspace.css','text/css; charset=utf-8'],'/social-simple.js':['public/social-simple.js','text/javascript; charset=utf-8'],'/social-simple.css':['public/social-simple.css','text/css; charset=utf-8'],'/marketing-map.js':['public/marketing-map.js','text/javascript; charset=utf-8'],'/marketing-map.css':['public/marketing-map.css','text/css; charset=utf-8'],'/marketing-map.json':['public/marketing-map.json','application/json; charset=utf-8']});
    Object.assign(files,{'/social-tracking.js':['public/social-tracking.js','text/javascript; charset=utf-8'],'/social-review':['public/social-review.html','text/html; charset=utf-8'],'/social-review.js':['public/social-review.js','text/javascript; charset=utf-8'],'/social-review.css':['public/social-review.css','text/css; charset=utf-8']});
    Object.assign(files,{'/workspace-access.js':['public/workspace-access.js','text/javascript; charset=utf-8'],'/workspace-access.css':['public/workspace-access.css','text/css; charset=utf-8']});
    Object.assign(files,{'/trial-feedback/':['public/trial-feedback.html','text/html; charset=utf-8'],'/trial-feedback/trial-feedback.js':['public/trial-feedback.js','text/javascript; charset=utf-8'],'/trial-feedback/trial-feedback.css':['public/trial-feedback.css','text/css; charset=utf-8']});
    Object.assign(files,{'/publication-flow.js':['public/publication-flow.js','text/javascript; charset=utf-8'],'/publication-flow.css':['public/publication-flow.css','text/css; charset=utf-8']});
    files['/publication-learning-plan.js']=['public/publication-learning-plan.js','text/javascript; charset=utf-8'];
    // Fictional practice assets are public. Account records use the authenticated
    // private endpoint above; the source directory is never exposed.
    Object.assign(files,{
      '/workroom-practice.js':['public/workroom-practice.js','text/javascript; charset=utf-8'],
      '/workroom-practice-sync.js':['public/workroom-practice-sync.js','text/javascript; charset=utf-8'],
      '/workroom-practice.css':['public/workroom-practice.css','text/css; charset=utf-8'],
      '/workroom-practice/model.mjs':['workroom-practice/model.mjs','text/javascript; charset=utf-8'],
      '/workroom-practice/storage-upgrade.mjs':['workroom-practice/storage-upgrade.mjs','text/javascript; charset=utf-8'],
      '/workroom-practice/core.js':['../../../../../atlas/engine.js','text/javascript; charset=utf-8'],
      '/workroom-practice/domain.js':['../../../../../atlas/domain.js','text/javascript; charset=utf-8'],
      '/workroom-practice/temper-outcomes.js':['../../../../../atlas/temper-outcomes.js','text/javascript; charset=utf-8'],
      '/workroom-practice/personalization.js':['../../../../../atlas/personalization.js','text/javascript; charset=utf-8'],
    });
    for(const file of ['publish-rules.js','publish-check.js','maker-tools.js','maker-tools.css','subtitle-lab.js','subtitle-lab.css','creator-sources.js','creator-sources.css','website-inquiries.js','website-inquiries.css','path-cases.js','path-cases.css'])files['/'+file]=['public/'+file,file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'];
    Object.assign(files,{'/creative-research.js':['public/creative-research.js','text/javascript; charset=utf-8'],'/creative-research.css':['public/creative-research.css','text/css; charset=utf-8']});
    Object.assign(files,{'/synk-id.js':['public/synk-id.js','text/javascript; charset=utf-8']});
    Object.assign(files,{'/manifest.webmanifest':['public/manifest.webmanifest','application/manifest+json; charset=utf-8'],'/messenger-icon.png':['public/messenger-icon.png','image/png']});
    files['/device-notifications.js']=['public/device-notifications.js','text/javascript; charset=utf-8'];
    files['/device-notifications.css']=['public/device-notifications.css','text/css; charset=utf-8'];
    files['/notification-sw.js']=['public/notification-sw.js','text/javascript; charset=utf-8'];
    if(staffStoryScreens){
      for(const file of ['staff-story.js','staff-stories.js'])files['/'+file]=['public/'+file,'text/javascript; charset=utf-8'];
      for(const file of ['staff-story.css','staff-stories.css'])files['/'+file]=['public/'+file,'text/css; charset=utf-8'];
      // 공개 글 화면: 공개 중인 글만 연다. 없는 · 내린 · 주인이 닫힌 글은 모두 같은 404이고 어느 쪽인지 알리지 않는다.
      // 접수증 화면(/story/receipt)은 글 · 계정 상태와 무관하게 같은 HTML을 준다. 저장된 값을 싣지 않고 쿼리는 받지 않는다(번호 · 코드는 POST 본문으로만).
      const storyPage=staffStoryRoutes.pagePublicId(path),receiptPage=staffStoryRoutes.isReceiptPage(path);
      if(storyPage||receiptPage){
        if(!['GET','HEAD'].includes(method))throw httpError('주소를 확인해 주세요.',405);
        if((receiptPage&&url.search)||(storyPage&&!staffStories.exists(storyPage))){res.writeHead(404,{...responseHeaders('text/plain; charset=utf-8'),'X-Robots-Tag':'noindex, nofollow'});return res.end(method==='HEAD'?undefined:receiptPage?'주소를 확인해 주세요.':'이 글은 지금 볼 수 없어요.');}
        if(storyPage&&url.search){
          res.writeHead(302,{...responseHeaders('text/plain; charset=utf-8'),Location:'/story/'+storyPage,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});
          return res.end();
        }
        messenger.disconnectRevoked();
        const headers={...responseHeaders('text/html; charset=utf-8'),'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':STAFF_STORY_CSP};
        return await respondStatic(req,res,{path:staticSet.file(join(here,'public/staff-story.html')),type:'text/html; charset=utf-8',headers,versioned:false});
      }
    }
    // 묶음에 넣는 파일: 입구 문서가 이름을 적었고 이 서버가 실제로 여는(기능이 켜진) 파일만. @import는 열려 있는 CSS만 펼친다.
    const companyBundleAsset=urlPath=>companyVersionedAssets().has(urlPath)&&files[urlPath]?staticSet.file(join(here,files[urlPath][0])):null;
    const companyBundleImport=urlPath=>files[urlPath]&&files[urlPath][1].startsWith('text/css')?staticSet.file(join(here,files[urlPath][0])):null;
    if(['GET','HEAD'].includes(method)&&(path==='/ws-bundle.css'||path==='/ws-bundle.js')){
      messenger.disconnectRevoked();
      const css=path==='/ws-bundle.css',type=css?'text/css; charset=utf-8':'text/javascript; charset=utf-8',headers=responseHeaders(type);
      // 쿼리가 정확히 v=<43자> 하나일 때만 그 digest를 넘긴다. 정적 세트가 막 바뀌었어도 그 문서와 짝인 바로 앞 묶음을 돌려받고,
      // 현재 묶음에도 최근 이력에도 없는 43자 digest는 다른 버전의 묶음을 200으로 내보내지 않고 404(no-store)로 거절한다(GA1).
      const query=url.searchParams,requestedDigest=query.size===1&&query.getAll('v').length===1&&/^[A-Za-z0-9_-]{43}$/.test(query.get('v'))?query.get('v'):null;
      const entry=css?await workspaceBundler.cssBundle(companyEntryPath(),{resolveAsset:companyBundleAsset,resolveCssImport:companyBundleImport,requestedDigest}):await workspaceBundler.jsBundle(companyEntryPath(),{resolveAsset:companyBundleAsset,requestedDigest});
      if(!entry){res.writeHead(404,{...responseHeaders('text/plain; charset=utf-8'),'Cache-Control':'no-store'});return res.end(method==='HEAD'?undefined:'묶음 버전을 찾을 수 없습니다.');}
      return await respondStatic.prepared(req,res,{entry,type,headers,versioned:true});
    }
    if(['GET','HEAD'].includes(method)&&files[path]){const [file,type]=files[path];messenger.disconnectRevoked();const headers=responseHeaders(type);if(['/social-review','/social-review.js','/social-review.css'].includes(path))headers['Content-Security-Policy']="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";return await respondStatic(req,res,{path:staticSet.file(join(here,file)),type,headers,versioned:companyVersionedAssets().has(path),...(path==='/'?{transformHTML:content=>workspaceBundler.transformEntryHTML(content,{entryPath:companyEntryPath(),resolveAsset:companyBundleAsset,resolveCssImport:companyBundleImport,versionHTML:html=>respondStatic.versionHTML(html,{documentPath:'/',resolveAsset:companyBundleAsset})})}:{})});}
    throw httpError('페이지를 찾을 수 없습니다.',404);
  }catch(e){const failure=publicRequestError(e,{production});if(res.headersSent){res.destroy();return;}writeResponse(res,failure.status,{error:safeError(failure.message),...(typeof e.code==='string'&&(/^(?:SYNK|TEACHING)_[A-Z0-9_]{1,80}$/.test(e.code)||e.replySafe&&['EXISTING_REPLY_REQUIRES_CONFIRMATION','REPLY_HISTORY_CHANGED'].includes(e.code))?{code:e.code}:{})});}});
  // 쉬는 연결은 앱이 아니라 앞의 중계(Caddy, 2분)가 먼저 닫는다. 노드 기본 5초로는 앱이 4~5초 바쁜 사이 쉬던 연결로 들어온 POST를 앱이 끊어,
  // 손님 저장과 로그인이 502로 떨어졌다(12-19 중계 기록 connection reset by peer 네 건). 연결이 오래 남으니 종료 때는 closeListener가 훑어 닫는다.
  server.keepAliveTimeout=130_000;
  // 답하던 요청이 끝나면 그 연결은 쉬는 연결로 남는다 — 닫힐 때까지 되풀이해 훑지 않으면 종료가 keepAliveTimeout만큼 늦어진다.
  // 노드 24(운영)의 closeIdleConnections는 열기만 하고 한 글자도 보내지 않은 연결을 쉬는 연결로 치지 않는다(26은 친다) — 중계나 브라우저가 미리 열어 둔 연결 하나가
  // 종료를 붙잡아 그 뒤의 정리(messenger.close · store.close)까지 밀리므로, 열린 연결을 적어 두고 받은 글자가 없는 것은 직접 끊는다.
  // 첫 요청이 막 닿아 아직 읽지 않은 연결일 수 있으므로 종료를 부른 순간이 아니라 다음 훑기(250ms 뒤)부터 끊는다.
  const opened=new WeakMap();
  for(const listener of [redirectServer,server])if(listener){const sockets=new Set();opened.set(listener,sockets);listener.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});}
  function closeListener(listener){
    const sweep=()=>{listener.closeIdleConnections();for(const socket of opened.get(listener))if(!socket.bytesRead)socket.destroy();};
    return new Promise(resolve=>{const timer=setInterval(sweep,250);listener.close(()=>{clearInterval(timer);resolve();});listener.closeIdleConnections();});
  }
  function listen(listener,listenPort,listenHost){
    return new Promise((resolve,reject)=>{
      const failed=error=>{listener.off('listening',started);reject(error);};
      const started=()=>{listener.off('error',failed);resolve();};
      listener.once('error',failed);listener.once('listening',started);listener.listen(listenPort,listenHost);
    });
  }
  function shutdown(){
    ready=false;clearInterval(timer);clearInterval(starterTimer);clearInterval(planTimer);clearInterval(sceneTimer);clearInterval(pushTimer);clearInterval(pathCaseTimer);clearInterval(communityOverdueTimer);clearInterval(researchSyncTimer);clearInterval(publicationTimer);clearInterval(publicationInboxTimer);clearInterval(publicationLinkTimer);clearInterval(weeklySummaryTimer);clearInterval(automationHealthTimer);clearInterval(deliveryCheckTimer);clearInterval(socialTimer);clearInterval(pulseAutoReplyTimer);clearInterval(pulseRequestTimer);clearInterval(pulseMailTimer);clearInterval(pulseWaitlistTimer);clearInterval(pulseAuditTimer);clearTimeout(pulseAutoReplySoonTimer);pulseAutoReplyTimer=null;socialAbort.abort();publicationAbort.abort();creativeResearchEvents.stop();pulseLiveEvents.stop();clientNotifications.close();const identityStopped=synkIdentity.close(),customerIdentityStopped=customerIdentity.close();
    if(shutdownTask)return shutdownTask;
    shutdownTask=(async()=>{
      customerHandoff?.stop();await Promise.all([expirySweep,reportTurn,planPending,scenePending,starterPending,dmRegistration.close(),websiteInquiries.close(),websiteInquiryTick,pathCaseTick,pathCases.stop(),pulseAutoReply.stop(),pulseMail.stop(),pulseMailOpen.stop(),pulseWaitlist.stop(),socialPublishMedia.stop(),socialPublishing.stop?.(),socialReplies.stop(),socialProvider.stopHealth?.(),socialReview.stop(),socialAi.stop(),socialInboxRecovery.stop(),socialInboxProvider.stop(),socialTick,socialExtras,socialDistribution.waitForIdle(),deliveryFileInspector.close(),deliveryCheckTick,communityOverdueTick,automationHealthTick,identityStopped,customerIdentityStopped,queue,publicationTick,publicationInboxTick,publicationLinkTick,publicationLinks.stop(),publicationInbox.stop(),postPerformance.stop(),publicationPackages.stop(),dailyTrends.stop(),creativeResearchSync.stop(),creativeResearch.stop(),computerInterpretation.stop(),deviceNotifications.stop()]);messenger.endConnections();
      for(const listener of [redirectServer,server])if(listener?.listening)await closeListener(listener);
      // 정상 종료: 마지막 정리 뒤 흐른 가동 시간을 지우는 중인 파일의 나이에 남긴다(명단 그림 · 늦춘 지우기 — GPT pulse-people-media-routes-20261123-b GA2).
      // 요청을 더 받지 않는 때라 한 번만 센다. 하루가 찬 파일은 다음 프로세스의 정리가 지운다.
      await pulseSweeping?.catch(()=>{});
      try{pulsePeople.sweep();}catch{}try{mediaTrash.account();}catch{}
      try{await messenger.close();}finally{synkIdentity.dispose();customerIdentity.dispose();store.close();}
    })();
    return shutdownTask;
  }
  function start(){
    if(startTask)return startTask;
    if(stopRequested)return Promise.reject(httpError('종료한 서버는 다시 생성해 주세요.',503));
    startTask=(async()=>{
      try{
        await messenger.startMounted();
        synkIdentity.startChecks();
        // 판 4 삭제 이어 하기(설계 5-6): 도중에 멈춘 인물 삭제(deleting + pendingUnlink)를 파일 지우기부터 묘비까지 끝낸다(멱등).
        await pulseWorkspaces.resumeDeletions();
        if(mediaCloud&&options.schedule!==false&&!stopRequested)mediaCloud.start();
        // 메모리에 들고 있을 큰 목록을 처음 올리는 1~2초를 손님을 받기 전에 치른다.
        for(const kind of VIEWED_KINDS)store.view(kind);
        await listen(server,port,host);
        if(redirectServer)await listen(redirectServer,legacyPort,'127.0.0.1');
        if(channelCollectionEnabled&&options.schedule!==false&&!stopRequested){timer=setInterval(()=>scheduledTick().catch(()=>{}),60000);timer.unref();await scheduledTick();}
        if(options.schedule!==false&&!stopRequested){const checkResearch=()=>Promise.resolve().then(()=>{
          try{cakeInbox.maintain();}catch{ /* Reads also remove expired inquiries before returning data. */ }
          socialInquiries?.maintain();customerHandoff?.maintain();staffStories?.maintain();trialFeedback.maintain();if(ready&&communityOverdueSchedule&&!stopRequested)void tickCommunityOverdueScheduled();return creativeResearchSync.tick(clock());}).catch(()=>{});researchSyncTimer=setInterval(checkResearch,30000);researchSyncTimer.unref();void checkResearch();}
        // 매분 하는 일들이 같은 순간에 켜지면 그 시간을 모두 더한 만큼 다른 화면이 기다린다(2026-12-23). 켤 때 한 번 돌고, 다음부터는 서로 몇 초씩 띄운다.
        const everyMinute=(offsetSeconds,run,keep)=>{const first=setTimeout(function startEveryMinute(){if(stopRequested)return;const next=setInterval(run,60000);next.unref();keep(next);},offsetSeconds*1000);first.unref();keep(first);};
        // Registered-post observation follows the workroom opt-in while broad
        // background collection can remain paused.
        if(publicationPerformanceSchedule&&!stopRequested){everyMinute(3,collectPublicationPerformance,timer=>{publicationTimer=timer;});void collectPublicationPerformance();}
        if(publicationInboxLocal&&(options.publicationInboxSchedule??(options.schedule!==false))&&!stopRequested){publicationInboxTimer=setInterval(scanPublicationInbox,5000);publicationInboxTimer.unref();void scanPublicationInbox();}
        if(publicationLinkSchedule&&!stopRequested){everyMinute(6,scanPublicationLinks,timer=>{publicationLinkTimer=timer;});void scanPublicationLinks();}
        if(weeklySummarySchedule&&!stopRequested){everyMinute(9,scanWeeklySummary,timer=>{weeklySummaryTimer=timer;});scanWeeklySummary();}
        if(automationHealthSchedule&&!stopRequested){everyMinute(12,scanAutomationHealthScheduled,timer=>{automationHealthTimer=timer;});void scanAutomationHealthScheduled();}
        if(deliveryCheckSchedule&&!stopRequested){everyMinute(18,scanDeliveryChecks,timer=>{deliveryCheckTimer=timer;});void scanDeliveryChecks();}
        if(socialSchedule&&!stopRequested){socialTimer=setInterval(scanSocialPublishing,15000);socialTimer.unref();void scanSocialPublishing();}
        if(pulseMailSchedule&&!stopRequested){pulseMailTimer=setInterval(scanPulseMail,30000);pulseMailTimer.unref();void scanPulseMail();pulseWaitlistTimer=setInterval(()=>{void pulseWaitlist.tick().catch(()=>{});},5*60000);pulseWaitlistTimer.unref();}
        // 공개 무료 진단 정리(GB7): 요청이 없어도 지난 문턱 세기와 90일 지난 리드를 시간마다 지운다.
        if(options.schedule!==false&&!stopRequested){const pruneAudit=()=>{try{pulseAudit.prune();}catch(error){console.error('[pulse] free-audit prune failed',error?.message||error);}};pulseAuditTimer=setInterval(pruneAudit,3600000);pulseAuditTimer.unref();pruneAudit();}
        if(pulseAutoReplySchedule&&!stopRequested){pulseAutoReplyTimer=setInterval(scanPulseAutoReplies,15000);pulseAutoReplyTimer.unref();void scanPulseAutoReplies();pulseRequestTimer=setInterval(retirePulseRequests,6*3600000);pulseRequestTimer.unref();void pulseRequests.retireUnconfirmed({startup:true}).catch(()=>{});}
        ready=!stopRequested;
        if(ready&&webPushEnabled){pushTimer=setInterval(()=>deviceNotifications.tick().catch(()=>{}),30000);pushTimer.unref();void deviceNotifications.tick().catch(()=>{});}
        // PATH 상담함 보관 정리와 계정 정리: 한 시간마다 정리하고, 계정 정리는 그 안에서 하루 한 번만 묻는다. 스위치와 상관없이 돈다.
        // 솔리오 요금제: 1분마다 거두기, 환불, 카드 지우기, 맞춰 보기를 한 차례 돈다. 설정이 없으면 볼 줄이 없어 바로 끝난다.
        // 아래 장면 차례와 함께 배경 작업 스위치와 상관없이 돈다(운영은 배경 작업 0이어도 돈과 크레딧 장부를 맞춘다, server-background-jobs 시험의 허락 목록)
        // 기한이 지난 크레딧 심사 표는 이 차례의 끝(바깥 취소 확인 뒤)에 결제 쪽이 끝낸다(설계 8-10)
        if (ready && options.schedule !== false) {
          const reconcilePlans = () => {
            if (stopRequested || !ready || planPending) return;
            planPending = solioBilling.tick().catch(() => console.warn('[solio-plan] tick deferred')).finally(() => { planPending = undefined; });
          };
          planTimer = setInterval(reconcilePlans, 60000);
          planTimer.unref();
          reconcilePlans();
        }
        // 솔리오 장면: 10초마다 맡긴 일을 본다. 만드는 쪽 연결이 빠져 길이 닫혀도 돌아서, 맡겨 둔 장면의 크레딧을 돌려준다
        if (ready && options.schedule !== false) {
          const tickScenes = () => { if (!stopRequested && ready) runScenes(); };
          sceneTimer = setInterval(tickScenes, 10000);
          sceneTimer.unref();
        }
        if(ready&&options.schedule!==false&&solioStarterRoutes.reconcile){
          const reconcileStarter=()=>{
            if(stopRequested||!ready||starterPending)return;
            starterPending=solioStarterRoutes.reconcile().catch(()=>console.warn('[solio-starter] reconcile deferred'))
              .finally(()=>{starterPending=undefined});
          };
          starterTimer=setInterval(reconcileStarter,60000);starterTimer.unref();reconcileStarter();
        }
        if(ready&&options.schedule!==false){pathCaseTimer=setInterval(scanPathCases,3600000);pathCaseTimer.unref();void scanPathCases();}
        if(ready&&communityOverdueSchedule&&!stopRequested){
          if(options.schedule===false){communityOverdueTimer=setInterval(()=>{void scanCommunityOverdue();},COMMUNITY_OVERDUE_INTERVAL_MS);communityOverdueTimer.unref();}
          void tickCommunityOverdueScheduled();
        }
        return server.address();
      }catch(error){await shutdown().catch(()=>{});throw error;}
    })();
    return startTask;
  }
  async function stop(){ready=false;stopRequested=true;clearInterval(timer);clearInterval(starterTimer);clearInterval(planTimer);clearInterval(sceneTimer);clearInterval(pushTimer);clearInterval(pathCaseTimer);clearInterval(communityOverdueTimer);clearInterval(researchSyncTimer);clearInterval(publicationTimer);clearInterval(publicationInboxTimer);clearInterval(publicationLinkTimer);clearInterval(weeklySummaryTimer);clearInterval(automationHealthTimer);clearInterval(deliveryCheckTimer);clearInterval(socialTimer);clearInterval(pulseAutoReplyTimer);clearInterval(pulseRequestTimer);clearInterval(pulseMailTimer);clearInterval(pulseWaitlistTimer);clearInterval(pulseAuditTimer);clearTimeout(pulseAutoReplySoonTimer);pulseAutoReplyTimer=null;socialAbort.abort();publicationAbort.abort();mediaCloud?.stop();if(startTask)await startTask.catch(()=>{});await shutdown();}
  return {server,store,crmHub,workspaceOps,pathCases,scanPathCases,scanCommunityOverdue,mediaCloud,mediaTrash,pulseRequests,sweepPulseMessageUploads,pulseMail,pulseMailOpen,pulseWaitlist,dmRegistration,researchProduction,websiteInquiries,collectWebsiteInquiries,socialPublishMedia,socialPublishing,socialMarketing,socialProvider,socialDistribution,socialInboxProvider,socialAi,socialRecovery,socialTracking,socialInquiries,staffStories,socialWorkflows,socialReview,socialReplies,socialCapacity,socialCopyInsights,socialFollowups,scanSocialPublishing,clientProjects,pulseAutoReply,scanPulseAutoReplies,clientDelivery,messenger,deviceNotifications,dailyTrends,creativeResearch,creativeResearchSync,computerInterpretation,publicationPackages,publicationInbox,postPerformance,publicationLinks,weeklySummary,scanWeeklySummary,automationHealth,automationNotifications,scanAutomationHealth,scanAutomationHealthScheduled,scanDeliveryChecks,origin,host,port,importLegacy,scheduledTick,collectPublicationPerformance,scanPublicationInbox,scanPublicationLinks,report:(user,query,day)=>finish(reportSteps(user,query,day)),enqueueCollection,waitForIdle:async()=>{await socialTick;await Promise.all([expirySweep,reportTurn,planPending,scenePending,starterPending,websiteInquiryTick,pathCaseTick,socialExtras,socialPublishMedia.waitForIdle(),socialPublishing.waitForIdle(),socialReplies.waitForIdle(),socialProvider.waitForHealthIdle?.(),socialReview.waitForIdle(),socialDistribution.waitForIdle(),socialAi.waitForIdle(),socialInboxProvider.waitForIdle(),queue,deliveryCheckTick,automationHealthTick,publicationTick,publicationInboxTick,publicationLinkTick,publicationLinks.waitForIdle(),publicationInbox.waitForIdle(),postPerformance.waitForIdle(),publicationPackages.waitForIdle(),dailyTrends.waitForIdle(),creativeResearch.waitForIdle(),creativeResearchSync.waitForIdle(),computerInterpretation.waitForIdle()]);/* 결제 차례가 끝에서 연 장면 차례까지 기다린다 */while(planPending||scenePending)await Promise.all([planPending,scenePending]);},start,stop};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  let app;
  const errorLabel=error=>String(error?.code||error?.name||'Error').replace(/[^A-Za-z0-9_]/g,'').slice(0,80)||'Error';
  Promise.resolve().then(async()=>{app=createCompanyApp();await app.start();console.log('SYNK company SNS: '+app.origin);}).catch(async error=>{
    console.error('[company] Startup failed:',errorLabel(error));process.exitCode=1;
    if(app)await app.stop().catch(cleanupError=>console.error('[company] Shutdown failed:',errorLabel(cleanupError)));
  });
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{
    try{if(app)await app.stop();process.exitCode=0;}catch(error){console.error('[company] Shutdown failed:',errorLabel(error));process.exitCode=1;}
  });
}
