import { pipeline } from 'node:stream/promises';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { today, hash, publicUser } from './store.mjs';
import { publicRequestError } from './request-security.mjs';
import { PLATFORM_CAPABILITIES } from './collectors.mjs';
import {
  createAuthorization, exchangeCode, verifyYouTubePublishingConnection, verifyThreadsConnection,
  threadsAuthorizationScopes, YOUTUBE_COMMENT_SCOPE, YOUTUBE_UPLOAD_SCOPE, YOUTUBE_ANALYTICS_SCOPE,
  YOUTUBE_READONLY_SCOPE, THREADS_READ_REPLIES_SCOPE, THREADS_COMMENTS_ONLY_MESSAGE,
} from './oauth.mjs';
import { verifyMetaConnection, hasVerifiedMetaComments, metaCommentScopes } from './meta-connection.mjs';
import { canReadChannel, visibleMembers } from './organization.mjs';
import { collectionHealth } from './collection-policy.mjs';
import { serveDeliveryMedia } from './client-delivery-media.mjs';
import { pulseLedger, pulseLedgerCsv } from './pulse-ledger.mjs';
import { serveIntakeFile } from './client-intake.mjs';
import { workroomGuide,workroomSource } from './workroom-guide.mjs';
import { buildTeamTrends } from './team-trends.mjs';
import { readCompanyAdminSnapshot, readPulseInvites } from './admin-hub.mjs';
import { serveStudioMedia } from './studio-media.mjs';
import { here, httpError, safeError, decodeSegment, isLocalHost } from './server-runtime.mjs';
import { COLLECTION_RESET } from './server-channels.mjs';

export function createReads(runtime, channels, services, serveStatic) {
  const {
    options, lifecycle, responseHeaders, legacyMapPath, backgroundJobsEnabled, host, production, origin,
    store, messenger, synkIdentity, collector, clock, admin, audit, teamFor, permissions, session, send,
    encodeResearchJson,
  } = runtime;
  const {
    dailyTrends, externalObservations, collectionProgress, pending, visibleChannels, channelFor,
    connection, providerConfig, namedUsers, safeChannel, scopedChannels, completeHandoff,
    providerStates, records, teamOverview, contentLeaderSteps, reportSteps, saveCollection, hypeFeedSteps, sweepExpired, sendInSlices,
  } = channels;
  const {
    content, creativeResearchEvents, researchEventAuth, creativeResearch, creativeResearchSync,
    creatorReviews, creatorSources, pulseFeatures, clientProjects, pulsePersonas, pulseWorkspaces,
    clientDelivery, pulseMail, pulseCapacity, pulseStudio, pulseAutoReply, pulseSalesUploads,
    clientStartup, clientProgressUpdate, clientMaterials, clientWorkflow, clientIntake, brandQuality,
    studio, researchProduction, publicationPackages, publicationInboxLocal, publicationInbox,
    postPerformance, socialAbort, publicationLinks, adminBadgesFor, publicationReview,
    readPublicationWorkday, publicationLearning, readWeeklySummary, publicationAbort, websiteInquiries,
    automationHealthSchedule, readAutomationHealth, workspaceProfiles, readAdminWorkspace, crewProfiles,
    crmHub, workspaceOps, practiceSync, computerInterpretation, bookStore, demo,
  } = services;

  return async function reads(req, res, { url, path, method, demoRequest, auth, user }) {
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
        const assertCurrent=()=>{const latest=session(req);if(!latest?.user?.active||latest.hash!==auth.hash)throw httpError('로그인이 풀렸어요. 다시 로그인해 주세요.',401);const live=channelFor(latest.user,c.id,'connect');if(!live.active||(live.connectionVersion||0)!==(c.connectionVersion||0)||JSON.stringify(providerConfig(platform))!==cfgPin)throw httpError('그사이 계정이나 앱 연결이 바뀌었어요. 다시 연결해 주세요.',409);if(state.body.inboxBinding){const inbox=store.get('socialInboxConnections',c.id),binding={enabled:inbox?.enabled===true,version:inbox?.version||null,connectionVersion:inbox?.connectionVersion??null};if(JSON.stringify(binding)!==JSON.stringify(state.body.inboxBinding))throw httpError('그사이 댓글 수집 설정이 바뀌었어요. 설정을 보고 다시 연결해 주세요.',409);}if(lifecycle.stopRequested)throw httpError('서버가 종료 중입니다.',503);};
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
      const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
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
        const originalHash=auth.hash,authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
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
      if(path==='/api/daily-trends'){if(demoRequest)throw httpError('일일 트렌드는 실제 작업실에서 확인해 주세요.',400);return send(res,200,{...dailyTrends.state({date:url.searchParams.has('date')?url.searchParams.get('date'):undefined}),schedulerEnabled:backgroundJobsEnabled&&options.schedule!==false&&!lifecycle.stopRequested});}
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
      if(path==='/api/crm/reply-card'){
        if(demoRequest)throw httpError('답장 초안은 실제 작업실에서 확인해 주세요.');
        return send(res,200,crmHub.replyCard(user,{id:url.searchParams.get('id')||'',fingerprint:url.searchParams.get('fingerprint')||''}));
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
    return serveStatic(req, res, { url, path, method });
  };
}
