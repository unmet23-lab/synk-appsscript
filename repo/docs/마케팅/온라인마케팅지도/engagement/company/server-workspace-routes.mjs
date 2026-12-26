import { pipeline } from 'node:stream/promises';
import { publicUser } from './store.mjs';
import { publicRequestError } from './request-security.mjs';
import { httpError, safeError } from './server-runtime.mjs';

export function createWorkspaceRoutes(runtime, services, { accountWrites, reads }) {
  const {
    lifecycle, responseHeaders, production, origin, platformUrl, store, staticSet, messenger,
    synkIdentity, messengerHttpScope, audit, rawSession, session, setSession, send, body,
  } = runtime;
  const {
    isDesignTemplatesPath, isSolioMotifPhase3Path, clientProjects, pulseOpsSettings, pulseShare,
    clientStartupTemplates, clientSearch, clientReplyTemplates, clientMaterialUsage, clientRights,
    clientDeliveryArchive, deliveryArchiveActive, clientCompletionRecords, completionRecordsRenderer,
    completionRecordsActive, clientDrafts, pulseLiveEvents, pulseEventAuth, clientNotifications,
    pulseLive, deviceNotifications, socialPublishMedia, socialAbort, socialInquiries, socialRoutes,
    socialPublicRoutes, trialFeedbackRoutes, staffStoryRoutes, tipShareRoutes, collectedRoutes,
    workflowBoardRoutes, opsApprovalRoutes, rsiHealthRoutes, originBoardRoutes, opsCockpitRoutes,
    quickDecisionsService, pulseMarketingRoutes, pulseCrmRoutes, pulsePeopleRoutes, shiftTrainerRoutes,
    csHandoffRoutes, workspaceProfiles, companyWork, pathCases, pathCaseRoutes, computerInterpretation,
    customerRoutes, solioMotifPhase3, designTemplatesRoutes, pulseMemberRoutes,
  } = services;

  return async function workspaceRoutes(req, res, { url, path, method, workspaceFeature }) {
    const demoRequest=path==='/api/demo'||path.startsWith('/api/demo/')||req.headers['x-synk-demo']==='1'||url.searchParams.get('demo')==='1';
    if(demoRequest&&!['GET','HEAD'].includes(method)&&path!=='/api/logout')throw httpError('데모 화면에서는 보기만 할 수 있어요. 바꾸려면 실제 화면으로 돌아가 주세요.',403);
    if(path.startsWith('/social-publish-media/')&&await socialPublishMedia.handle(req,res,{url,signal:socialAbort.signal}))return;
    if(await socialPublicRoutes(req,res,{url}))return;
    if(csHandoffRoutes&&path.startsWith('/api/public/handoff')&&await csHandoffRoutes.publicRoutes(req,res,{url}))return;
    // Keep unrelated requests on their existing shutdown admission order.
    if(path.startsWith('/trial-feedback/')&&await trialFeedbackRoutes.publicRoutes(req,res,{url}))return;
    if(staffStoryRoutes&&path.startsWith('/story/')&&await staffStoryRoutes.publicRoutes(req,res,{url}))return;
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
    if(method==='GET'&&path==='/api/health'){const {ready}=lifecycle;return send(res,ready?200:503,{ok:ready,app:'synk-company',version:1,workspaceIntegration:true,ready});}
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
    if (method === 'POST') {
      return accountWrites(req, res, { url, path, workspaceFeature, demoRequest, identityControl, auth, user, companyWorkRoute });
    }
    return reads(req, res, { url, path, method, demoRequest, auth, user });
  };
}
