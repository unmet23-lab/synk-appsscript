import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { VIEWED_KINDS } from './store.mjs';
import { publicRequestError } from './request-security.mjs';
import { removePeopleImageFile } from './pulse-people-media.mjs';
import { CASTING_MODELS } from './public/pulse-app/casting-catalog.mjs';
import { createStaticResponder, publicScriptAndStylePaths } from './static-response.mjs';
import { createWorkspaceBundler } from './workspace-bundle.mjs';
import {loadOptionalFeature} from './optional-feature-modules.mjs';
import { here, httpError, safeError, createServerRuntime } from './server-runtime.mjs';
import { createChannelServices } from './server-channels.mjs';
import { createCompanyServices } from './server-services.mjs';
import { createPublicRoutes } from './server-public-routes.mjs';
import { createWorkspaceRoutes } from './server-workspace-routes.mjs';
import { createAccountWrites } from './server-account-writes.mjs';
import { createWorkspaceWrites } from './server-workspace-writes.mjs';
import { createReads } from './server-reads.mjs';

export { credentialHoldReason } from './server-channels.mjs';

// This service also loads Domain. Wait until the interpretation runtime has
// observed its source through the static service dependency before sharing it.
const { createPracticeSyncService } = await import('./workroom-practice-sync-service.mjs');

const socialInquiriesModules=await loadOptionalFeature('socialInquiriesModules',[{file:'./social-inquiries.mjs',exports:['createSocialInquiries']}]);
const tipShareModules=await loadOptionalFeature('tipShareModules',[{file:'./tip-shares.mjs',exports:['createTipSharesService']},{file:'./tip-share-routes.mjs',exports:['createTipShareRoutes']},{file:'./public/tip-shares.js',kind:'asset'},{file:'./public/tip-shares.css',kind:'asset'}]);
// 수집 자료(2026-12-01, COLLECTED.md): PC 수집 도구가 칸마다 판을 올리고 관리자가 판단을 남긴다. 화면은 public/collected.js · collected.css.
const collectedModules=await loadOptionalFeature('collectedModules',[{file:'./collected.mjs',exports:['createCollectedService']},{file:'./collected-routes.mjs',exports:['createCollectedRoutes']},{file:'./public/collected.js',kind:'asset'},{file:'./public/collected.css',kind:'asset'}]);
// 솔리오 디자인부 공동 템플릿(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md · COLLECTED.md): 수집함 디자인 참고 칸의 큐레이션 원장과
// PC 수집 도구 선조회, 솔리오 PC 앱 고객 카탈로그. 수집 자료(collected.mjs)의 세션 가르기를 같은 트랜잭션에서 쓰므로 수집 자료가 있을 때만 켠다.
const designTemplateModules=await loadOptionalFeature('designTemplateModules',[{file:'./design-templates.mjs',exports:['createDesignTemplatesService']},{file:'./design-templates-routes.mjs',exports:['createDesignTemplatesRoutes','isDesignTemplatesPath']}]);
// 워크플로우 계기판(2026-12-02): PC의 통합 계기판이 마스킹 스냅샷을 올리고, 관리자가 더보기 서랍에서 본다. 화면은 public/workflow-board.js, workflow-board.css.
const workflowBoardModules=await loadOptionalFeature('workflowBoardModules',[{file:'./workflow-board.mjs',exports:['createWorkflowBoardService']},{file:'./workflow-board-routes.mjs',exports:['createWorkflowBoardRoutes']},{file:'./public/workflow-board.js',kind:'asset'},{file:'./public/workflow-board.css',kind:'asset'}]);
// 운영 승인함(2026-12-07): PC가 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 대기를 올리고 관리자가 워크스페이스에서 결정한다. 화면은 public/ops-approvals.js, ops-approvals.css.
const opsApprovalModules=await loadOptionalFeature('opsApprovalModules',[{file:'./ops-approvals.mjs',exports:['createOpsApprovalsService']},{file:'./ops-approval-routes.mjs',exports:['createOpsApprovalRoutes']},{file:'./public/ops-approvals.js',kind:'asset'},{file:'./public/ops-approvals.css',kind:'asset'}]);
// 시스템 건강(2026-12-02, RSI-HEALTH.md): PC 자기 개선 동기화 도구가 계기판 판을 올리고 관리자가 재설계 제안을 고른다. 화면은 public/rsi-health.js와 rsi-health.css.
const rsiHealthModules=await loadOptionalFeature('rsiHealthModules',[{file:'./rsi-health.mjs',exports:['createRsiHealthService']},{file:'./rsi-health-routes.mjs',exports:['createRsiHealthRoutes']},{file:'./public/rsi-health.js',kind:'asset'},{file:'./public/rsi-health.css',kind:'asset'}]);
// 5대 생산성(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md): 오리진 직통 지시창(기능 3), AI 연료통과 서버 조종석(기능 5),
// 오늘 1분 결재판(기능 2), 72시간 상위 25% 후속 제안(기능 4). 서버 모듈과 화면을 함께 싣는다(일부만 있으면 시작하지 않는다).
const originBoardModules=await loadOptionalFeature('originBoardModules',[{file:'./origin-board.mjs',exports:['createOriginBoardService']},{file:'./origin-board-routes.mjs',exports:['createOriginBoardRoutes']},{file:'./public/origin-command.js',kind:'asset'},{file:'./public/origin-command.css',kind:'asset'}]);
const opsCockpitModules=await loadOptionalFeature('opsCockpitModules',[{file:'./ops-cockpit.mjs',exports:['createOpsCockpitService']},{file:'./ops-cockpit-routes.mjs',exports:['createOpsCockpitRoutes']},{file:'./public/ops-cockpit.js',kind:'asset'},{file:'./public/ops-cockpit.css',kind:'asset'}]);
const quickDecisionModules=await loadOptionalFeature('quickDecisionModules',[{file:'./quick-decisions.mjs',exports:['createQuickDecisionsService']},{file:'./public/quick-decisions.js',kind:'asset'},{file:'./public/quick-decisions.css',kind:'asset'}]);
const hitFollowupModules=await loadOptionalFeature('hitFollowupModules',[{file:'./hit-followup.mjs',exports:['createHitFollowupService']}]);
const pulseMarketingModules=await loadOptionalFeature('pulseMarketingModules',[{file:'./pulse-marketing.mjs',exports:['createPulseMarketing']},{file:'./pulse-marketing-routes.mjs',exports:['createPulseMarketingRoutes']},{file:'./public/pulse-app/marketing-view.mjs',kind:'asset'}]);
// 내 글감(11-20): 서버 둘과 화면 다섯은 따로 싣는다. 화면이 없으면 API만 돌고, 서버 없이 화면만 있거나 어느 쪽이든 일부만 있으면 시작하지 않는다.
const staffStoryModules=await loadOptionalFeature('staffStoryModules',[{file:'./staff-stories.mjs',exports:['createStaffStories']},{file:'./staff-story-routes.mjs',exports:['createStaffStoryRoutes']}]);
const staffStoryScreens=await loadOptionalFeature('staffStoryScreens',['staff-story.html','staff-story.js','staff-story.css','staff-stories.js','staff-stories.css'].map(file=>({file:'./public/'+file,kind:'asset'})));
if(staffStoryScreens&&!staffStoryModules)throw new Error('Incomplete optional feature: staffStoryScreens');
// 3단 고객응대관 · 동의 핸드오프(Wave 3C): 회사 서버에 아직 싣지 않은 판에서는 통째로 생략하고, 일부 파일만 있으면 시작하지 않는다.
const csTriageHandoffModules=await loadOptionalFeature('csTriageHandoffModules',[
  {file:'./cs-triage.mjs',exports:['createCsTriageService','createReceiptMailLimiter','buildWebsiteTriageEvent']},
  {file:'./customer-handoff.mjs',exports:['createCustomerHandoffService']},
  {file:'./cs-handoff-routes.mjs',exports:['createCsHandoffRoutes']},
]);
const createReceiptMailLimiter=csTriageHandoffModules?.[0].createReceiptMailLimiter;
// 모티프 3단계(solio-motif-phase3.mjs): 회사 서버에 아직 싣지 않은 판에서는 통째로 생략하고, 일부 파일만 있으면 시작하지 않는다.
const solioMotifPhase3Modules=await loadOptionalFeature('solioMotifPhase3Modules',[
  {file:'./solio-motif-phase3.mjs',exports:['createSolioMotifPhase3','isSolioMotifPhase3Path']},
  {file:'./public/motif/index.html',kind:'asset'},
  {file:'./public/motif/app.js',kind:'asset'},
  {file:'./public/motif/style.css',kind:'asset'},
]);
const STAFF_STORY_CSP="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

// 급하지 않은 문의(silent)는 소리 없이 보낸다. 긴급 경보는 지금처럼 소리가 난다.
// 긴급 CS 경보 기본 발송: 봇 값과 받을 방이 모두 있을 때만 텔레그램으로 한 줄 보낸다. 시험 실행에서는 보내지 않는다(fetchImpl을 넘긴 시험은 그대로 본다).
// HTTP 상태(401 · 429 · 5xx)와 텔레그램 본문의 ok를 확인해 성공만 {ok:true}로 돌려준다 — 실패한 갈래는 cs-triage.mjs가 다음에 다시 보낸다.
export function defaultCsUrgentAlert(fetchImpl,env=process.env){
  const tokenValue=env.SYNK_TELEGRAM_BOT_TOKEN,chatId=env.SYNK_CS_TELEGRAM_CHAT_ID;
  if(!tokenValue||!chatId||(env.NODE_TEST_CONTEXT&&!fetchImpl))return null;
  const request=fetchImpl||globalThis.fetch;
  return async({text,silent=false})=>{
    try{
      const res=await request(`https://api.telegram.org/bot${tokenValue}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:chatId,text,disable_web_page_preview:true,...(silent?{disable_notification:true}:{})}),signal:AbortSignal.timeout(5000)});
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

const features = {
  createPracticeSyncService, socialInquiriesModules, tipShareModules, collectedModules,
  designTemplateModules, workflowBoardModules, opsApprovalModules, rsiHealthModules, originBoardModules,
  opsCockpitModules, quickDecisionModules, hitFollowupModules, pulseMarketingModules, staffStoryModules,
  staffStoryScreens, csTriageHandoffModules, solioMotifPhase3Modules, defaultCsUrgentAlert,
  defaultCsReceiptMail,
};

function responseHeaders(type){return{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"};}

function createStaticRoutes(runtime, services) {
  const { dataDir, staticSet, messenger } = runtime;
  const {
    pulseMarketing, staffStories, staffStoryRoutes, tipShareRoutes, collectedRoutes,
    workflowBoardRoutes, opsApprovalRoutes, rsiHealthRoutes, originBoardRoutes, opsCockpitRoutes,
    quickDecisionsService,
  } = services;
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

  return async function serveStatic(req, res, { url, path, method }) {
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
    for(const file of ['production-ui.mjs','production-context.mjs','deliverables-view.mjs','feedback-rounds-view.mjs','preview-view.mjs','animatic-player.mjs','app.mjs','views.mjs','casting-view.mjs','casting-catalog.mjs','films-view.mjs','strategy-view.mjs','kickoff-view.mjs','changes-view.mjs','scene-requests-view.mjs','schedule-view.mjs','demo.mjs','api.mjs','live.mjs','push.mjs','install.mjs','push-sw.js','sw.js','motion.mjs','touch.mjs','door-stage.mjs','cut-strip.mjs','room-door.mjs','premiere.mjs','slide-decide.mjs','keep-file.mjs','came-from.mjs','shop-sheet.mjs','sheet-in.mjs','press.mjs','way-wipe.mjs','point-note.mjs','fixed-look.mjs','post-look.mjs','picture-focus.mjs','back-steps.mjs','request-data.mjs','request-flow.mjs','request-backend.mjs','request-draft.mjs','film-views.mjs','film-home.mjs','hall.mjs','film-review.mjs','room-view.mjs','marketing-view.mjs','people-view.mjs','people-roster-view.mjs','desk-view.mjs','results-board-view.mjs','demo-film.mjs','i18n.mjs','i18n/en.mjs','staff-helpers.mjs','staff-crm-view.mjs','entry-code.mjs','bonus-plan.mjs','staff-admin-view.mjs','photo-ready.mjs','share-view.mjs','casting-choice.mjs','locale-menu.mjs','ledger-view.mjs','persona-view.mjs','my-models.mjs','brand-desk-view.mjs','boot-locale.js'])files['/pulse-app/'+file]=['public/pulse-app/'+file,'text/javascript; charset=utf-8'];
    if(!pulseMarketing)delete files['/pulse-app/marketing-view.mjs'];
    // 방의 문 무대(2026-12-25): 하늘 둘, 풀 셋, 문틀과 문짝.
    for(const name of ['sky-tall','sky-wide','grass-back','grass-front','grass-near','frame','leaf'])files['/pulse-app/assets/door/'+name+'.webp']=['public/pulse-app/assets/door/'+name+'.webp','image/webp'];
    // 의뢰 흐름(2026-11-04) 스타일 · 그림. 영상 둘은 mp4라 git 밖 — 운영 원문은 회사 릴리스 후보(완성 광고 영상과 같은 길).
    for(const file of ['slate.css','slate-screens.css','slate-legacy.css','film.css','film-legacy.css','staff.css'])files['/pulse-app/'+file]=['public/pulse-app/'+file,'text/css; charset=utf-8'];
    files['/pulse-app/request-draft.css']=['public/pulse-app/request-draft.css','text/css; charset=utf-8'];
    // 12-14 B판 의뢰서 초안(request-draft.mjs): 빈 장면 넷(셋은 시안의 방에서 병을 뺀 그림, table은 12-26에 더한 식탁)과 Suno 창고 곡의 20초 둘.
    for(const name of ['draft-scene-gallery','draft-scene-linen','draft-scene-table','draft-scene-bar'])files['/pulse-app/assets/request/'+name+'.webp']=['public/pulse-app/assets/request/'+name+'.webp','image/webp'];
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
    // 12-25: 예시 제작 장면의 컷 넷(1차 시안에서 그 컷 자리만 잘라 검은 띠를 걷은 소리 없는 파일)도 같은 길이다.
    for(const file of ['dodam-v1.mp4','dodam-cut-01.mp4','dodam-cut-02.mp4','dodam-cut-03.mp4','dodam-cut-04.mp4'])files['/pulse-app/demo-assets/'+file]=['public/pulse-app/demo-assets/'+file,file.endsWith('.mp4')?'video/mp4':'image/png'];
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
    // 순간 맞춤 실험실: 「한 잔」과 「한 컷」(12-24). 새 파일은 여기와 Dockerfile, Dockerfile.dockerignore에 함께 더한다.
    // container-delivery.test.mjs가 화면에서부터 따라가 보고, 그림은 art/ 폴더와 이 목록을 대 본다.
    const lab=(file,type)=>{files['/atlas-lab/'+file]=['../../../../../experiences/atlas-lab/'+file,type];};
    files['/atlas-lab/']=['../../../../../experiences/atlas-lab/index.html','text/html; charset=utf-8'];lab('lab.css','text/css; charset=utf-8');lab('fonts/InterTight.woff2','font/woff2');lab('art/share.jpg','image/jpeg');
    for(const file of ['lab','cup','cut','words','sound','parts','glass-gl','focus-gl','lens-gl'])lab(file+'.js','text/javascript; charset=utf-8');
    for(const cup of [1,2,3,4,5])for(const part of [0,1,2,3,4,5])lab(`art/cup${cup}-${part}.webp`,'image/webp');
    for(const face of ['f08','f09','f10','f11','m07','m08','m09','m10'])for(const part of ['','-a','-b','-d'])lab(`art/${face}${part}.webp`,'image/webp');
    for(const file of ['lens','knurl','shade','white'])lab(`art/${file}.webp`,'image/webp');
    for(const file of ['cups','photos','lens'])lab(`art/${file}.json`,'application/json; charset=utf-8');
    for(const file of ['synk-white','synk-black'])lab(`art/${file}.svg`,'image/svg+xml');
    for(const file of ['temper.js','flow.js'])files['/consult/core/'+file]=['../../../../../atlas/'+file,'text/javascript; charset=utf-8'];
    files['/learning-hub/assets/SUIT-Variable.woff2']=['../../../../../experiences/learning-hub/assets/SUIT-Variable.woff2','font/woff2'];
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
  };
}

export function createCompanyApp(options={}) {
  let timer, starterTimer, starterPending, planTimer, planPending, sceneTimer, pushTimer, pathCaseTimer;
  let researchSyncTimer, publicationTimer, publicationInboxTimer, publicationLinkTimer;
  let weeklySummaryTimer, automationHealthTimer, deliveryCheckTimer, socialTimer;
  let startTask = null;
  const lifecycle = { ready: false, stopRequested: false, shutdownTask: null, pulseAutoReplyTimer: null, pulseAutoReplySoonTimer: null };
  // 메신저가 연결된 뒤에 알림과 작업실 링크를 조회할 때만 서비스를 읽는다.
  let services;
  const runtime = createServerRuntime(options, lifecycle, () => services, responseHeaders);
  const channels = createChannelServices(runtime);
  services = createCompanyServices(runtime, channels, features);

  const {
    deliveryCheckSchedule, channelCollectionEnabled, publicationPerformanceSchedule, port, host,
    production, origin, webPushEnabled, store, mediaCloud, messenger, synkIdentity, customerIdentity,
    legacyPort, redirectServer, clock, communityOverdueSchedule, COMMUNITY_OVERDUE_INTERVAL_MS,
    tickCommunityOverdueScheduled, scanCommunityOverdue, writeResponse,
  } = runtime;
  const { dailyTrends, report, enqueueCollection, scheduledTick, importLegacy } = channels;
  const {
    creativeResearchEvents, creativeResearch, creativeResearchSync, clientProjects, mediaTrash,
    pulseWorkspaces, deliveryFileInspector, clientDelivery, scanDeliveryChecks, pulseMail, pulsePeople,
    pulseStudio, pulseRequests, pulseAutoReply, pulseAutoReplySchedule, scanPulseAutoReplies,
    pulseLiveEvents, clientNotifications, pulseMailOpen, pulseAudit, pulseWaitlist, pulseMailSchedule,
    deviceNotifications, researchProduction, publicationPackages, publicationInboxLocal,
    publicationInbox, scanPulseMail, scanPublicationInbox, postPerformance, socialMarketing,
    socialPublishMedia, socialProvider, dmRegistration, socialReview, socialPublishing, socialSchedule,
    socialAbort, socialDistribution, socialInboxProvider, socialInboxRecovery, socialReplies, socialAi,
    socialRecovery, socialTracking, customerHandoff, socialInquiries, trialFeedback, socialCapacity,
    socialCopyInsights, socialFollowups, socialWorkflows, scanSocialPublishing, publicationLinks,
    staffStories, publicationLinkSchedule, weeklySummarySchedule, weeklySummary, scanWeeklySummary,
    publicationAbort, websiteInquiries, collectWebsiteInquiries, scanPublicationLinks,
    collectPublicationPerformance, automationHealthSchedule, automationHealth, automationNotifications,
    scanAutomationHealth, scanAutomationHealthScheduled, pathCases, scanPathCases, crmHub, workspaceOps,
    computerInterpretation, cakeInbox, solioBilling, runScenes, solioStarterRoutes,
  } = services;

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
  let pulseWaitlistTimer=null;let pulseAuditTimer=null;
  let pulseMailTimer=null;
  let communityOverdueTimer = null;

  const serveStatic = createStaticRoutes(runtime, services);

  // 순서대로 다음 처리기를 호출한다. 응답한 요청은 다음 처리기로 넘어가지 않는다.
  const workspaceWrites = createWorkspaceWrites(runtime, channels, services);
  const accountWrites = createAccountWrites(runtime, channels, services, workspaceWrites);
  const reads = createReads(runtime, channels, services, serveStatic);
  const workspaceRoutes = createWorkspaceRoutes(runtime, services, { accountWrites, reads });
  const publicRoutes = createPublicRoutes(runtime, services, workspaceRoutes);
  const server = createServer(async (req, res) => {
    try {
      await publicRoutes(req, res);
    } catch (e) {
      const failure = publicRequestError(e, { production });
      if (res.headersSent) { res.destroy(); return; }
      const includeCode = typeof e.code === 'string' && (
        /^(?:SYNK|TEACHING)_[A-Z0-9_]{1,80}$/.test(e.code) ||
        e.replySafe && ['EXISTING_REPLY_REQUIRES_CONFIRMATION', 'REPLY_HISTORY_CHANGED'].includes(e.code)
      );
      writeResponse(res, failure.status, { error: safeError(failure.message), ...(includeCode ? { code: e.code } : {}) });
    }
  });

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
  function cancelScheduledWork() {
    for (const handle of [
      timer, starterTimer, planTimer, sceneTimer, pushTimer, pathCaseTimer, communityOverdueTimer,
      researchSyncTimer, publicationTimer, publicationInboxTimer, publicationLinkTimer,
      weeklySummaryTimer, automationHealthTimer, deliveryCheckTimer, socialTimer,
    ]) clearInterval(handle);
    clearInterval(lifecycle.pulseAutoReplyTimer);
    clearInterval(pulseRequestTimer); clearInterval(pulseMailTimer);
    clearInterval(pulseWaitlistTimer); clearInterval(pulseAuditTimer);
    clearTimeout(lifecycle.pulseAutoReplySoonTimer);
    lifecycle.pulseAutoReplyTimer = null;
    socialAbort.abort();
    publicationAbort.abort();
  }
  function shutdown(){
    lifecycle.ready = false;
    cancelScheduledWork();
    creativeResearchEvents.stop();
    pulseLiveEvents.stop();
    clientNotifications.close();
    const identityStopped=synkIdentity.close(),customerIdentityStopped=customerIdentity.close();
    if(lifecycle.shutdownTask)return lifecycle.shutdownTask;
    lifecycle.shutdownTask=(async()=>{
      customerHandoff?.stop();
      await Promise.all([
        channels.slicesIdle, planPending, services.scenePending, starterPending, dmRegistration.close(), websiteInquiries.close(),
        services.websiteInquiryTick, services.pathCaseTick, pathCases.stop(), pulseAutoReply.stop(), pulseMail.stop(),
        pulseMailOpen.stop(), pulseWaitlist.stop(), socialPublishMedia.stop(), socialPublishing.stop?.(), socialReplies.stop(),
        socialProvider.stopHealth?.(), socialReview.stop(), socialAi.stop(), socialInboxRecovery.stop(),
        socialInboxProvider.stop(), services.socialTick, services.socialExtras, socialDistribution.waitForIdle(),
        deliveryFileInspector.close(), services.deliveryCheckTick, runtime.communityOverdueTick, services.automationHealthTick,
        identityStopped, customerIdentityStopped, channels.queue, services.publicationTick, services.publicationInboxTick,
        services.publicationLinkTick, publicationLinks.stop(), publicationInbox.stop(), postPerformance.stop(),
        publicationPackages.stop(), dailyTrends.stop(), creativeResearchSync.stop(), creativeResearch.stop(),
        computerInterpretation.stop(), deviceNotifications.stop(),
      ]);
      messenger.endConnections();
      for(const listener of [redirectServer,server])if(listener?.listening)await closeListener(listener);
      // 정상 종료: 마지막 정리 뒤 흐른 가동 시간을 지우는 중인 파일의 나이에 남긴다(명단 그림 · 늦춘 지우기 — GPT pulse-people-media-routes-20261123-b GA2).
      // 요청을 더 받지 않는 때라 한 번만 센다. 하루가 찬 파일은 다음 프로세스의 정리가 지운다.
      await pulseSweeping?.catch(()=>{});
      try{pulsePeople.sweep();}catch{}try{mediaTrash.account();}catch{}
      try{await messenger.close();}finally{synkIdentity.dispose();customerIdentity.dispose();store.close();}
    })();
    return lifecycle.shutdownTask;
  }
  function start(){
    if(startTask)return startTask;
    if(lifecycle.stopRequested)return Promise.reject(httpError('종료한 서버는 다시 생성해 주세요.',503));
    startTask=(async()=>{
      try{
        await messenger.startMounted();
        synkIdentity.startChecks();
        // 판 4 삭제 이어 하기(설계 5-6): 도중에 멈춘 인물 삭제(deleting + pendingUnlink)를 파일 지우기부터 묘비까지 끝낸다(멱등).
        await pulseWorkspaces.resumeDeletions();
        if(mediaCloud&&options.schedule!==false&&!lifecycle.stopRequested)mediaCloud.start();
        // 메모리에 들고 있을 큰 목록을 처음 올리는 1~2초를 손님을 받기 전에 치른다.
        for(const kind of VIEWED_KINDS)store.view(kind);
        await listen(server,port,host);
        if(redirectServer)await listen(redirectServer,legacyPort,'127.0.0.1');
        if(channelCollectionEnabled&&options.schedule!==false&&!lifecycle.stopRequested){timer=setInterval(()=>scheduledTick().catch(()=>{}),60000);timer.unref();await scheduledTick();}
        if(options.schedule!==false&&!lifecycle.stopRequested){const checkResearch=()=>Promise.resolve().then(()=>{
          try{cakeInbox.maintain();}catch{ /* Reads also remove expired inquiries before returning data. */ }
          socialInquiries?.maintain();customerHandoff?.maintain();staffStories?.maintain();trialFeedback.maintain();if(lifecycle.ready&&communityOverdueSchedule&&!lifecycle.stopRequested)void tickCommunityOverdueScheduled();return creativeResearchSync.tick(clock());}).catch(()=>{});researchSyncTimer=setInterval(checkResearch,30000);researchSyncTimer.unref();void checkResearch();}
        // 매분 하는 일들이 같은 순간에 켜지면 그 시간을 모두 더한 만큼 다른 화면이 기다린다(2026-12-23). 켤 때 한 번 돌고, 다음부터는 서로 몇 초씩 띄운다.
        const everyMinute=(offsetSeconds,run,keep)=>{const first=setTimeout(function startEveryMinute(){if(lifecycle.stopRequested)return;const next=setInterval(run,60000);next.unref();keep(next);},offsetSeconds*1000);first.unref();keep(first);};
        // Registered-post observation follows the workroom opt-in while broad
        // background collection can remain paused.
        if(publicationPerformanceSchedule&&!lifecycle.stopRequested){everyMinute(3,collectPublicationPerformance,timer=>{publicationTimer=timer;});void collectPublicationPerformance();}
        if(publicationInboxLocal&&(options.publicationInboxSchedule??(options.schedule!==false))&&!lifecycle.stopRequested){publicationInboxTimer=setInterval(scanPublicationInbox,5000);publicationInboxTimer.unref();void scanPublicationInbox();}
        if(publicationLinkSchedule&&!lifecycle.stopRequested){everyMinute(6,scanPublicationLinks,timer=>{publicationLinkTimer=timer;});void scanPublicationLinks();}
        if(weeklySummarySchedule&&!lifecycle.stopRequested){everyMinute(9,scanWeeklySummary,timer=>{weeklySummaryTimer=timer;});scanWeeklySummary();}
        if(automationHealthSchedule&&!lifecycle.stopRequested){everyMinute(12,scanAutomationHealthScheduled,timer=>{automationHealthTimer=timer;});void scanAutomationHealthScheduled();}
        if(deliveryCheckSchedule&&!lifecycle.stopRequested){everyMinute(18,scanDeliveryChecks,timer=>{deliveryCheckTimer=timer;});void scanDeliveryChecks();}
        if(socialSchedule&&!lifecycle.stopRequested){socialTimer=setInterval(scanSocialPublishing,15000);socialTimer.unref();void scanSocialPublishing();}
        if(pulseMailSchedule&&!lifecycle.stopRequested){pulseMailTimer=setInterval(scanPulseMail,30000);pulseMailTimer.unref();void scanPulseMail();pulseWaitlistTimer=setInterval(()=>{void pulseWaitlist.tick().catch(()=>{});},5*60000);pulseWaitlistTimer.unref();}
        // 공개 무료 진단 정리(GB7): 요청이 없어도 지난 문턱 세기와 90일 지난 리드를 시간마다 지운다.
        if(options.schedule!==false&&!lifecycle.stopRequested){const pruneAudit=()=>{try{pulseAudit.prune();}catch(error){console.error('[pulse] free-audit prune failed',error?.message||error);}};pulseAuditTimer=setInterval(pruneAudit,3600000);pulseAuditTimer.unref();pruneAudit();}
        if(pulseAutoReplySchedule&&!lifecycle.stopRequested){lifecycle.pulseAutoReplyTimer=setInterval(scanPulseAutoReplies,15000);lifecycle.pulseAutoReplyTimer.unref();void scanPulseAutoReplies();pulseRequestTimer=setInterval(retirePulseRequests,6*3600000);pulseRequestTimer.unref();void pulseRequests.retireUnconfirmed({startup:true}).catch(()=>{});}
        lifecycle.ready=!lifecycle.stopRequested;
        if(lifecycle.ready&&webPushEnabled){pushTimer=setInterval(()=>deviceNotifications.tick().catch(()=>{}),30000);pushTimer.unref();void deviceNotifications.tick().catch(()=>{});}
        // PATH 상담함 보관 정리와 계정 정리: 한 시간마다 정리하고, 계정 정리는 그 안에서 하루 한 번만 묻는다. 스위치와 상관없이 돈다.
        // 솔리오 요금제: 1분마다 거두기, 환불, 카드 지우기, 맞춰 보기를 한 차례 돈다. 설정이 없으면 볼 줄이 없어 바로 끝난다.
        // 아래 장면 차례와 함께 배경 작업 스위치와 상관없이 돈다(운영은 배경 작업 0이어도 돈과 크레딧 장부를 맞춘다, server-background-jobs 시험의 허락 목록)
        // 기한이 지난 크레딧 심사 표는 이 차례의 끝(바깥 취소 확인 뒤)에 결제 쪽이 끝낸다(설계 8-10)
        if (lifecycle.ready && options.schedule !== false) {
          const reconcilePlans = () => {
            if (lifecycle.stopRequested || !lifecycle.ready || planPending) return;
            planPending = solioBilling.tick().catch(() => console.warn('[solio-plan] tick deferred')).finally(() => { planPending = undefined; });
          };
          planTimer = setInterval(reconcilePlans, 60000);
          planTimer.unref();
          reconcilePlans();
        }
        // 솔리오 장면: 10초마다 맡긴 일을 본다. 만드는 쪽 연결이 빠져 길이 닫혀도 돌아서, 맡겨 둔 장면의 크레딧을 돌려준다
        if (lifecycle.ready && options.schedule !== false) {
          const tickScenes = () => { if (!lifecycle.stopRequested && lifecycle.ready) runScenes(); };
          sceneTimer = setInterval(tickScenes, 10000);
          sceneTimer.unref();
        }
        if(lifecycle.ready&&options.schedule!==false&&solioStarterRoutes.reconcile){
          const reconcileStarter=()=>{
            if(lifecycle.stopRequested||!lifecycle.ready||starterPending)return;
            starterPending=solioStarterRoutes.reconcile().catch(()=>console.warn('[solio-starter] reconcile deferred'))
              .finally(()=>{starterPending=undefined});
          };
          starterTimer=setInterval(reconcileStarter,60000);starterTimer.unref();reconcileStarter();
        }
        if(lifecycle.ready&&options.schedule!==false){pathCaseTimer=setInterval(scanPathCases,3600000);pathCaseTimer.unref();void scanPathCases();}
        if(lifecycle.ready&&communityOverdueSchedule&&!lifecycle.stopRequested){
          if(options.schedule===false){communityOverdueTimer=setInterval(()=>{void scanCommunityOverdue();},COMMUNITY_OVERDUE_INTERVAL_MS);communityOverdueTimer.unref();}
          void tickCommunityOverdueScheduled();
        }
        return server.address();
      }catch(error){await shutdown().catch(()=>{});throw error;}
    })();
    return startTask;
  }
  async function stop(){
    lifecycle.ready = false;
    lifecycle.stopRequested = true;
    cancelScheduledWork();
    mediaCloud?.stop();
    if(startTask)await startTask.catch(()=>{});
    await shutdown();
  }

  return {
    server, store, crmHub, workspaceOps, pathCases, scanPathCases, scanCommunityOverdue, mediaCloud, mediaTrash,
    pulseRequests, sweepPulseMessageUploads, pulseMail, pulseMailOpen, pulseWaitlist, dmRegistration, researchProduction,
    websiteInquiries, collectWebsiteInquiries, socialPublishMedia, socialPublishing, socialMarketing, socialProvider,
    socialDistribution, socialInboxProvider, socialAi, socialRecovery, socialTracking, socialInquiries, staffStories,
    socialWorkflows, socialReview, socialReplies, socialCapacity, socialCopyInsights, socialFollowups, scanSocialPublishing,
    clientProjects, pulseAutoReply, scanPulseAutoReplies, clientDelivery, messenger, deviceNotifications, dailyTrends,
    creativeResearch, creativeResearchSync, computerInterpretation, publicationPackages, publicationInbox, postPerformance,
    publicationLinks, weeklySummary, scanWeeklySummary, automationHealth, automationNotifications, scanAutomationHealth,
    scanAutomationHealthScheduled, scanDeliveryChecks, origin, host, port, importLegacy, scheduledTick,
    collectPublicationPerformance, scanPublicationInbox, scanPublicationLinks, report, enqueueCollection,
    waitForIdle: async () => {
      await services.socialTick;
      await Promise.all([
        channels.slicesIdle, planPending, services.scenePending, starterPending, services.websiteInquiryTick, services.pathCaseTick,
        services.socialExtras, socialPublishMedia.waitForIdle(), socialPublishing.waitForIdle(), socialReplies.waitForIdle(),
        socialProvider.waitForHealthIdle?.(), socialReview.waitForIdle(), socialDistribution.waitForIdle(),
        socialAi.waitForIdle(), socialInboxProvider.waitForIdle(), channels.queue, services.deliveryCheckTick,
        services.automationHealthTick, services.publicationTick, services.publicationInboxTick, services.publicationLinkTick,
        publicationLinks.waitForIdle(), publicationInbox.waitForIdle(), postPerformance.waitForIdle(),
        publicationPackages.waitForIdle(), dailyTrends.waitForIdle(), creativeResearch.waitForIdle(),
        creativeResearchSync.waitForIdle(), computerInterpretation.waitForIdle(),
      ]);
      /* 결제 차례가 끝에서 연 장면 차례까지 기다린다 */
      while(planPending||services.scenePending)await Promise.all([planPending,services.scenePending]);
    },
    start, stop,
  };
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
