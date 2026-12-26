import {receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia} from './studio-media.mjs';
import {socialOnboarding} from './social-onboarding.mjs';
import {finishInSlices,jsonSteps} from './response-slices.mjs';
import {canReadChannel,canWriteChannel} from './organization.mjs';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const parameter=value=>{try{return value===undefined?undefined:decodeURIComponent(value);}catch{throw fail('SNS 항목 주소를 확인해 주세요.');}};

// Requests that save nothing (previews, cost quotes, read-only insights, private recovery copies) do not tell every screen to refresh.
// 편 요약(30분마다 자동화 계정이 보냄)은 화면이 스스로 다시 읽으므로 모두에게 알리지 않는다.
const QUIET_PATHS=new Set(['/api/social/ai/quote','/api/social/insights/variants','/api/social/repo-digest']);
export function socialChangeNotifies(path){return !path.startsWith('/api/social/recovery/')&&!/[/-]preview$/.test(path)&&!QUIET_PATHS.has(path);}
export function createSocialRoutes({store,dmRegistration,publishing,marketing,provider,distribution,inboxProvider,inboxRecovery,replies,capacity,copyInsights,followups,ai,recovery,tracking,inquiries,workflows,review,publicationLinks,simple,simpleSources=()=>({}),signal,session,origin,body,send,sendJson,isStopped=()=>false,onChange=()=>{},runtime=()=>({})}){
  // 답글함이 든 응답은 수십 MB라 짧게 끊어 만들고, 한꺼번에 여러 벌을 짓지 않게 하나씩 차례로 만든다.
  let building=Promise.resolve();
  const inTurn=build=>{const turn=building.then(build);building=turn.then(()=>{},()=>{});return turn;};
  // 응답에 담기는 줄을 가르는 권한. 조각을 만들기 전마다, 그리고 보내기 직전에 처음과 견줘 한 번이라도 달라졌으면 버리고 지금 권한으로 다시 만든다.
  const accessOf=id=>{const live=store.get('users',id);return JSON.stringify([live,store.all('channels').map(c=>[c.id,c.active!==false,c.hidden===true,canReadChannel(live,c),canWriteChannel(live,c)])]);};
  return async function handle(req,res,{url,demoRequest=false}){
    const path=url.pathname;if(!path.startsWith('/api/social/'))return false;
    const auth=session(req);if(!auth)throw fail('먼저 로그인해 주세요.',401);
    if(demoRequest)throw fail('SNS 게시 관리는 실제 워크스페이스에서 이용해 주세요.',403);
    function authorize(){const latest=session(req);if(isStopped()||!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw fail('로그인 상태를 다시 확인해 주세요.',401);return latest.user;}
    const user=authorize(),media=path.match(/^\/api\/social\/media\/([^/]+)$/);
    if(['GET','HEAD'].includes(req.method)&&media){await serveStudioMedia(req,res,store.directory,marketing.ownMedia(user,media[1]),()=>marketing.ownMedia(authorize(),media[1]));return true;}
    const handoffMedia=path.match(/^\/api\/social\/jobs\/([^/]+)\/media\/(\d+)\/download$/);
    if(['GET','HEAD'].includes(req.method)&&handoffMedia){
      const context=publishing.handoff(authorize(),parameter(handoffMedia[1])),ref=[...context.variant.media,...(context.variant.cover?[context.variant.cover]:[])][Number(handoffMedia[2])];
      if(!ref)throw fail('이 게시 버전에서 파일을 찾을 수 없어요.',404);
      const file=await marketing.downloadHandoff(authorize(),ref,{...context,authorize,signal});authorize();
      res.writeHead(200,{'Content-Type':file.mimeType,'Content-Length':file.bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.fileName||'sns-media')});res.end(req.method==='HEAD'?undefined:file.bytes);return true;
    }
    if(req.method==='GET'){
      if(path==='/api/social/workspace'){
        const steps=function*(user){
        const filters=Object.fromEntries(url.searchParams),social=publishing.workspace(user,filters),paged=!!social.pagination,complete=paged?publishing.summary(user,filters):social,extra=yield* marketing.workspaceSteps(user,complete,paged?{includeInsights:filters.section==='results',includeNotifications:false}:{});yield;
        const jobs=social.jobs.map(job=>{let linkCheck=null;if(job.performanceEntryId&&publicationLinks)try{linkCheck=publicationLinks.get(user,{kind:'post',id:job.performanceEntryId}).check;}catch(error){if(![403,404,409].includes(error.status))throw error;}return {...job,linkCheck};});yield;
        const result={...social,...extra,jobs,dmRegistration:dmRegistration?.status(user),...distribution?.workspace(user),provider:(yield,provider.settings(user)),connectionHealth:(yield,provider.health?.(user)),inboxProvider:(yield,inboxProvider?.settings(user)),inboxHealth:(yield,replies?.health(user)),replies:replies?yield* replies.workspaceSteps(user):undefined,...(!paged||filters.section==='queue'?{capacity:capacity?.workspace(user,paged?{pageSize:50}:{})}:{}),followups:followups?yield* followups.listSteps(user):undefined,ai:ai?.state(user),recovery:recovery?.summary?recovery.summary(user):recovery?.list(user),tracking:tracking?.workspace(user),inquiries:inquiries?.settings(user),workflows:workflows?.workspace(user),runtime:runtime()};
        if(result.inboxProvider&&inboxRecovery){const recoveryByChannel=new Map(inboxRecovery.workspace(user).channels.map(row=>[row.channelId,row.recovery]));result.inboxProvider={...result.inboxProvider,channels:result.inboxProvider.channels.map(row=>({...row,recovery:recoveryByChannel.get(row.channelId)||null}))};}
        yield;result.onboarding=socialOnboarding(paged?{...result,...publishing.summary(user)}:result,{origin});yield;return yield* jsonSteps(result);
        };
        const enter=run=>store.readScope(run);
        for(let tries=0;tries<3;tries++){
          let access,written;const writes=()=>store.generation('users')+'/'+store.generation('channels');
          // 사람이나 계정 기록이 새로 적힌 때만 권한을 다시 읽는다.
          const moved=()=>{const latest=writes();if(latest===written)return false;written=latest;return accessOf(user.id)!==access;};
          const json=await inTurn(()=>{const live=authorize();written=writes();access=accessOf(live.id);return finishInSlices(steps(live),{enter,abandoned:()=>res.destroyed||moved()});});
          if(res.destroyed)return true;
          if(json&&await sendJson(res,200,json,()=>accessOf(authorize().id)===access))return true;
        }
        throw fail('계정 권한이 방금 바뀌었어요. 잠시 후 새로고침해 주세요.',409);
      }
      // 간편판 세 장(오늘·성과·계정) — 서버 사실과 저장소 편 요약을 합친 한 벌(social-simple.mjs)
      if(path==='/api/social/simple'&&simple){send(res,200,store.readScope(()=>simple.workspace(user,simpleSources(user))));return true;}
      if(path==='/api/social/capacity'){send(res,200,store.readScope(()=>capacity.workspace(user,{pageSize:50,...Object.fromEntries(url.searchParams)})));return true;}
      const followup=path.match(/^\/api\/social\/inbox\/([^/]+)\/followup$/);
      if(followup){send(res,200,followups.workspace(user,{inboxId:parameter(followup[1])}));return true;}
      if(path==='/api/social/copy-insights'){send(res,200,copyInsights.comparison(user,Object.fromEntries(url.searchParams)));return true;}
      if(path==='/api/social/recovery'){send(res,200,recovery.list(user));return true;}
      const reviewPost=path.match(/^\/api\/social\/posts\/([^/]+)\/review$/);
      if(reviewPost){send(res,200,review.workspace(user,{postId:parameter(reviewPost[1])}));return true;}
      const detailPost=path.match(/^\/api\/social\/posts\/([^/]+)$/);
      if(detailPost){send(res,200,store.readScope(()=>publishing.get(user,parameter(detailPost[1]))));return true;}
      throw fail('SNS 조회 주소를 찾을 수 없어요.',404);
    }
    if(req.method!=='POST')throw fail('SNS 요청 방식을 확인해 주세요.',405);
    if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.body.csrfToken)throw fail('워크스페이스 화면에서 요청해 주세요.',403);
    if(url.search)throw fail('SNS 변경 주소를 확인해 주세요.');
    if(path==='/api/social/media'){
      if(user.role==='viewer')throw fail('열람 계정으로는 업로드할 수 없어요.',403);
      let upload;try{upload=await receiveStudioMedia(req,store.directory);authorize();await commitStudioMedia(upload,store.directory);const result=await marketing.addMedia(authorize(),upload.metadata,{authorize});upload=null;send(res,201,result);return true;}finally{await discardStudioMedia(upload,store.directory);}
    }
    const input=await body(req,{maxBytes:2*1024*1024,maxChars:2*1024*1024});const actor=authorize();
    async function preparePost(row){
      const normalized=marketing.validatePostInput(authorize(),row),refs=[...(normalized.media||[]),...(normalized.variants||[]).flatMap(v=>[...(v.media||[]),...(v.cover?[v.cover]:[])])],assetIds=[...new Set(refs.map(ref=>ref.assetId||ref.id).filter(Boolean))];
      if(assetIds.length)await marketing.prepareMedia(authorize(),assetIds,{authorize,signal});
      return marketing.validatePostInput(authorize(),normalized);
    }
    let result,match;
    if(path==='/api/social/recovery/save')result=recovery.save(actor,input);
    else if((match=path.match(/^\/api\/social\/inbox\/([^/]+)\/followup$/)))result=followups.create(actor,{...input,inboxId:parameter(match[1])},{authorize,signal});
    else if(path==='/api/social/repo-digest'&&simple)result=simple.saveDigest(actor,input);
    else if(path==='/api/social/capacity/preview')result=capacity.preview(actor,input);
    else if(path==='/api/social/capacity/apply')result=capacity.apply(actor,input);
    else if(path==='/api/social/copy-insights/template-preview')result=await copyInsights.templatePreview(actor,input,{authorize,signal});
    else if(path==='/api/social/provider/health')result=await provider.checkHealth(actor,input,{authorize,signal});
    else if(path==='/api/social/inbox/health')result=await replies.checkHealth(actor,input,{authorize,signal});
    else if(path==='/api/social/inbox/provider/recovery/verify')result=await inboxRecovery.verify(actor,input,{authorize,signal});
    else if(path==='/api/social/inbox/provider/recovery/resume')result=await inboxRecovery.resume(actor,input,{authorize,signal});
    // GE8: a closed reply window answers 409 REPLY_WINDOW_EXPIRED with preAttempt (nothing was posted), so the caller can stop cleanly.
    // Phase 2 (GB1): 429 throttle/cooldown responses preserve their code and metadata so automation clients defer instead of double-counting strikes.
    else if(path==='/api/social/inbox/reply/preview'||path==='/api/social/inbox/reply/send'){try{result=await(path.endsWith('/preview')?replies.preview(actor,input,{authorize,signal}):replies.send(actor,input,{authorize,signal}));}catch(error){if(error?.replySafe===true&&(error.status===409&&error.code==='REPLY_WINDOW_EXPIRED'||error.status===429&&['META_USAGE_THROTTLED','META_RATE_LIMIT'].includes(error.code))){authorize();send(res,error.status,{error:error.message,code:error.code,...(error.status===409||error.preAttempt?{preAttempt:true}:{}),...(error.localCooldown?{localCooldown:true}:{}),...(error.localBudgetLimit?{localBudgetLimit:true}:{}),...(error.budgetScope?{budgetScope:error.budgetScope}:{}),...(error.metaThrottle?{metaThrottle:error.metaThrottle}:{})});return true;}throw error;}}
    // A refusal before any attempt was saved (preAttempt: no POST was made) keeps its code and preAttempt in the body, so an
    // automation client records it as failed instead of unknown; an expired reply window and Meta throttle/cooldown keep their codes too.
    else if(path==='/api/social/inbox/reply/quick'){try{result=await replies.quickSend(actor,input,{authorize,signal});}catch(error){if(error?.replySafe===true&&error.status!==401&&(error.preAttempt===true&&error.status>=500||error.status===409&&(error.code==='REPLY_WINDOW_EXPIRED'||error.code==='QUICK_REPLY_UNSUPPORTED')||error.status===429&&['META_USAGE_THROTTLED','META_RATE_LIMIT'].includes(error.code))){authorize();send(res,error.status,{error:error.message,code:error.code,...(error.preAttempt?{preAttempt:true}:{}),...(error.localCooldown?{localCooldown:true}:{}),...(error.localBudgetLimit?{localBudgetLimit:true}:{}),...(error.budgetScope?{budgetScope:error.budgetScope}:{}),...(error.metaThrottle?{metaThrottle:error.metaThrottle}:{})});return true;}throw error;}}
    // Protection refusals and Meta throttle/cooldown keep their code in the body: the generic error response drops it and automation clients need it.
    else if(path==='/api/social/inbox/moderation/delete'){try{result=await replies.deleteComment(actor,input,{authorize,signal});}catch(error){if(error?.status===409&&/^(OWN_COMMENT_PROTECTED|ALREADY_ANSWERED_PROTECTED|ALREADY_DELETED|RISK_PROTECTED|COMMENT_AUTHOR_UNVERIFIED|DELETE_PENDING|REPLY_PENDING|REPLY_HISTORY_INCOMPLETE|REPLY_AUTHOR_UNVERIFIED|UNSUPPORTED_PLATFORM)$/.test(error.code||'')||error?.replySafe===true&&error.status===429&&['META_USAGE_THROTTLED','META_RATE_LIMIT','MODERATION_RATE_LIMIT'].includes(error.code)){authorize();send(res,error.status,{error:error.message,code:error.code,...(error.preAttempt?{preAttempt:true}:{}),...(error.localCooldown?{localCooldown:true}:{}),...(error.localBudgetLimit?{localBudgetLimit:true}:{}),...(error.budgetScope?{budgetScope:error.budgetScope}:{}),...(error.metaThrottle?{metaThrottle:error.metaThrottle}:{})});return true;}throw error;}}
    else if(path==='/api/social/inbox/moderation/recheck')result=await replies.recheckDelete(actor,input,{authorize,signal});
    else if(path==='/api/social/inbox/reply/reconcile')result=await replies.reconcile(actor,input,{authorize,signal});
    else if(path==='/api/social/inbox/reply/recheck')result=await replies.recheck(actor,input,{authorize,signal});
    else if(path==='/api/social/recovery/check')result=recovery.check(actor,input);
    else if(path==='/api/social/recovery/discard')result=recovery.discard(actor,input);
    else if(path==='/api/social/tracking/configure')result=tracking.configure(actor,input);
    else if(path==='/api/social/tracking/key')result=tracking.rotateKey(actor,input);
    else if(path==='/api/social/inquiries/configure')result=inquiries.configure(actor,input);
    else if((match=path.match(/^\/api\/social\/inquiries\/([^/]+)\/delete$/)))result=inquiries.removeByStaff(actor,parameter(match[1]));
    else if(path==='/api/social/tracking/links')result=tracking.createLink(actor,input);
    else if((match=path.match(/^\/api\/social\/tracking\/links\/([^/]+)$/)))result=tracking.updateLink(actor,parameter(match[1]),input);
    else if(path==='/api/social/templates/preview')result=await workflows.templatePreview(actor,input,{authorize,signal});
    else if((match=path.match(/^\/api\/social\/templates(?:\/([^/]+))?$/)))result=await workflows.saveTemplate(actor,input,parameter(match[1]),{authorize,signal});
    else if(path==='/api/social/workflow/preview')result=await workflows.bulkPreview(actor,input,{authorize,signal});
    else if(path==='/api/social/workflow/apply')result=await workflows.apply(actor,input,{authorize,signal});
    else if(path==='/api/social/queue-policy')result=workflows.saveQueuePolicy(actor,input);
    else if(path==='/api/social/queue/preview')result=await workflows.queuePreview(actor,input,{authorize,signal});
    else if((match=path.match(/^\/api\/social\/posts\/([^/]+)\/review-links$/)))result=await review.create(actor,{...input,postId:parameter(match[1])},{authorize,signal});
    else if((match=path.match(/^\/api\/social\/review-links\/([^/]+)\/revoke$/)))result=review.revoke(actor,{...input,id:parameter(match[1])});
    else if(path==='/api/social/posts'){const prepared=await preparePost(input);result=publishing.savePost(authorize(),prepared);}
    else if((match=path.match(/^\/api\/social\/posts\/([^/]+)$/))){const prepared=await preparePost(input);result=publishing.savePost(authorize(),prepared,match[1]);}
    else if(path==='/api/social/media/prepare')result=await marketing.prepareMedia(actor,input.assetIds,{authorize,signal});
    else if((match=path.match(/^\/api\/social\/posts\/([^/]+)\/action$/)))result=await publishing.action(actor,match[1],input);
    else if((match=path.match(/^\/api\/social\/posts\/([^/]+)\/comments$/)))result=publishing.comment(actor,match[1],input);
    else if((match=path.match(/^\/api\/social\/jobs\/([^/]+)\/link-check$/))){
      const job=publishing.getJob?publishing.getJob(actor,parameter(match[1])):publishing.workspace(actor).jobs.find(row=>row.id===match[1]);
      if(!job?.performanceEntryId||job.status!=='published')throw fail('게시 주소가 기록된 작업을 선택해 주세요.',409);
      result=await publicationLinks.check(actor,{kind:'post',id:job.performanceEntryId},{authorize,signal});
    }
    else if((match=path.match(/^\/api\/social\/jobs\/([^/]+)\/action$/)))result=await publishing.jobAction(actor,match[1],input);
    else if(path==='/api/social/settings')result=publishing.saveSettings(actor,input);
    else if(path==='/api/social/slots')result=publishing.saveSlots(actor,input);
    else if(path==='/api/social/sources/ingest'){const prepared=await preparePost(input.post||{});result=publishing.ingestSource(authorize(),{...input,post:prepared});}
    else if(path==='/api/social/sources/scan')result=await distribution.scan({user:actor,ruleId:input.ruleId,signal,authorize});
    else if((match=path.match(/^\/api\/social\/rules(?:\/([^/]+))?$/))){
      if(input.sourceId&&input.enabled!==false)distribution?.validateRuleSource(actor,input.sourceId);
      result=store.transaction(()=>{const saved=publishing.saveRule(actor,input,match[1]);if(saved.rule.enabled)distribution?.initializeRule(actor,saved.rule.id);return saved;});
    }
    else if(path==='/api/social/bulk/preview'||path==='/api/social/bulk/import'){
      if(!Array.isArray(input.rows))throw fail('가져올 게시물 목록을 확인해 주세요.');
      // Preview keeps row errors visible. Import revalidates every reference.
      const rows=input.rows.map(row=>{try{return marketing.validatePostInput(actor,structuredClone(row));}catch(error){return {...row,__sourceError:error.message};}});
      if(path.endsWith('/import')&&rows.some(row=>row.__sourceError))throw fail('미디어·캠페인 접근 오류를 먼저 수정해 주세요.',409);
      if(path.endsWith('/import'))for(let i=0;i<rows.length;i++)rows[i]=await preparePost(rows[i]);
      result=path.endsWith('/preview')?publishing.bulkPreview(authorize(),{...input,rows}):publishing.bulkImport(authorize(),{...input,rows});
      if(path.endsWith('/preview')&&result.rows)result.rows=result.rows.map((row,i)=>rows[i]?.__sourceError?{...row,valid:false,errors:[...(row.errors||[]),rows[i].__sourceError]}:row);
    }
    else if(path==='/api/social/reschedule/preview')result=publishing.reschedulePreview(actor,input);
    else if(path==='/api/social/reschedule/apply')result=publishing.rescheduleApply(actor,input);
    else if((match=path.match(/^\/api\/social\/accounts\/([^/]+)$/)))result=marketing.saveAccount(actor,match[1],input);
    else if((match=path.match(/^\/api\/social\/campaigns(?:\/([^/]+))?$/)))result=marketing.saveCampaign(actor,input,match[1]);
    else if((match=path.match(/^\/api\/social\/inbox\/provider\/(configure|sync)$/))){try{result=await inboxProvider[match[1]](actor,input,{authorize,signal});}catch(error){if(match[1]==='sync'&&error?.inboxSafe===true&&error.status===429&&error.metaUsageThrottled===true){authorize();send(res,429,{error:error.message,code:error.code,metaUsageThrottled:true,...(error.nextRetryAt?{nextRetryAt:error.nextRetryAt}:{}),...(error.metaThrottle?{metaThrottle:error.metaThrottle}:{})});return true;}throw error;}}
    else if((match=path.match(/^\/api\/social\/inbox(?:\/([^/]+))?$/)))result=marketing.saveInbox(actor,input,parameter(match[1]));
    else if(path==='/api/social/ai/quote')result=ai.quote(actor,input);
    else if(path==='/api/social/ai/generate')result=await ai.generate(actor,input,{authorize,signal});
    else if(path==='/api/social/insights/variants')result=marketing.variants(actor,input);
    else if(path==='/api/social/provider/reconcile'){
      await provider.reconcile(actor,input,{authorize});
      result=await publishing.jobAction(authorize(),input.jobId,{action:'reconcile'});
    }
    else if((match=path.match(/^\/api\/social\/provider\/(configure|refresh|connect|disconnect)$/))){result=await provider[match[1]](actor,input,{authorize});}
    else throw fail('SNS 변경 주소를 찾을 수 없어요.',404);
    authorize();if(socialChangeNotifies(path))onChange(actor);send(res,200,result??{ok:true});return true;
  };
}
