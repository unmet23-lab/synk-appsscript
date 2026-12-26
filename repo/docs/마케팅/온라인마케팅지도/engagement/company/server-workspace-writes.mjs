import { saveMemberOrganization } from './member-organization.mjs';
import { randomUUID } from 'node:crypto';
import { now, publicUser } from './store.mjs';
import { normalizeChannelUrl } from './collectors.mjs';
import { verifyRenameIdentity, metaCommentScopes, metaDataAccessExpired } from './meta-connection.mjs';
import {
  canReadChannel, canWriteChannel, canManageOwners, seedOwnership, recordOwnershipChange,
} from './organization.mjs';
import { collectionHours } from './collection-policy.mjs';
import { matchAccount, facebookLegacyPublicId } from './account-catalog.mjs';
import { externalCollectionSummary } from './external-observations.mjs';
import { httpError, safeError, decodeSegment, text, validContactPhone } from './server-runtime.mjs';
import { canonicalOf, catalogAccountIds, COLLECTION_RESET, credentialHoldReason, recentFields } from './server-channels.mjs';

export function createWorkspaceWrites(runtime, channels, services) {
  const {
    options, lifecycle, origin, store, RESET_LINK_MINUTES, clock, admin, audit, teamFor, session, send,
  } = runtime;
  const {
    externalObservations, collectionProgress, pending, channelFor, connection, providerConfig,
    hasConnection, disconnectChannel, safeChannel, scopedChannels, changeOwners, credentialsFor,
    enqueueCollection, legacyRowIdForChannel, importLegacy,
  } = channels;
  const {
    content, creativeResearch, creativeResearchSync, creatorReviews, pulseFeatures, pulseMail,
    pulseCapacity, pulseAutoReply, studio, researchProduction, socialAbort, metaConnections,
    socialReplies, catalogRegistration, publicationAbort, websiteInquiries, workspaceProfiles,
    adminRoles, companyWork, crmHub, workspaceOps,
  } = services;

  return async function workspaceWrites(req, res, { url, path, demoRequest, auth, user, companyWorkRoute, input }) {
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
      const authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의 메일을 발송할 수 있어요.',403);return latest.user;};
      authorize();
      const result=await crmHub.sendInquiryReply(user,decodeSegment(inquiryReplySend[1]),input,{authorize,quoteReply:inquiryReplySend[2]==='send-quote-reply'});
      return send(res,200,result);
    }
    const inquiryConvert=path.match(/^\/api\/website-inquiries\/([^/]+)\/convert$/);
    if(inquiryConvert){
      if(demoRequest)throw httpError('문의 전환은 실제 작업실에서 진행해 주세요.');
      const originalHash=auth.hash;
      const authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의를 전환할 수 있어요.',403);return latest.user;};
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
      const authorize=()=>{const latest=session(req);if(lifecycle.stopRequested||!latest||latest.hash!==originalHash||latest.user.id!==user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);if(latest.user.role!=='admin')throw httpError('관리자만 문의 접수함을 확인할 수 있습니다.',403);return latest.user;};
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
      if(lifecycle.stopRequested)throw httpError('서버가 종료 중입니다.',503);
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
      if(lifecycle.stopRequested)throw httpError('서버가 종료 중입니다.',503);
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
  };
}
