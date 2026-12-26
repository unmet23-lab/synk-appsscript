import { pipeline } from 'node:stream/promises';
import { publicRequestError } from './request-security.mjs';
import { creativeResearchTime } from './creative-research.mjs';
import { serveDeliveryMedia } from './client-delivery-media.mjs';
import { streamDraftFile, REQUEST_LIMITS } from './pulse-requests.mjs';
import { requireWorkspaceFeature, workspaceRouteFeature } from './workspace-access.mjs';
import { receiveStudioMedia,commitStudioMedia,discardStudioMedia,serveStudioMedia } from './studio-media.mjs';
import { SOLIO_BIZPLAN_REVIEW_PATH } from './solio-bizplan-review.mjs';
import { SOLIO_WORK_PATH } from './solio-work.mjs';
import { SOLIO_SCENES_PATH } from './solio-scenes.mjs';
import { SOLIO_ORDERS_PATH } from './solio-orders.mjs';
import { SOLIO_FEEDBACK_PATH } from './solio-feedback.mjs';
import { isSolioMotifPath } from './solio-motif-sync.mjs';
import { isBookStorePath } from './book-store-routes.mjs';
import { httpError, safeError } from './server-runtime.mjs';

export function createPublicRoutes(runtime, services, workspaceRoutes) {
  const {
    options, responseHeaders, clientAddress, production, originUrl, origin, store, pulseAttempts,
    pulseShareAttempts, pulseProofIp, waitlistIp, mailOpenIp, mailVerifyIp, inviteLookupIp,
    INVITE_LOOKUP_REFUSED, clock, audit, rawSession, setPulseCookie, pulseDeviceCookie, writeResponse,
    send, body,
  } = runtime;
  const {
    isSolioMotifPhase3Path, pulseFeatures, clientProjects, pulsePersonas, pulseWorkspaces, pulseMail,
    pulseCapacity, pulsePeople, customerDeliveryArchive, pulseStudio, pulseRequests, pulseSalesUploads,
    pulseShare, pulseMarketing, canCustomerSalesUpload, customerStateWithFeatures, pulseLiveEvents,
    pulseEventAuth, pulseLive, pulseMailOpen, pulseAudit, pulseWaitlist, deviceNotifications,
    workspaceProfiles, pathStudentRoutes, entryDestinations, cakeInbox, solioBizplanReview,
    solioBilling, solioScenes, solioOrders, solioWork, solioFeedback, solioMotif, solioMotifPhase3,
    solioStarterRoutes, bookStoreRoutes, designTemplatesRoutes, solioMentorOps, quoteResponse,
  } = services;

  return async function publicRoutes(req, res) {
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
      if(method==='GET'&&path==='/pulse/api/request')return send(res,200,{...pulseRequests.read(requestToken),features:pulseFeatures.publicView(),takesFrom:true});
      if(['GET','HEAD'].includes(method)&&draftFile)return await streamDraftFile(res,pulseRequests.draftFilePath(requestToken,draftFile[1]),req);
      if(req.headers.origin!==origin)throw httpError('PULSE 화면에서 다시 시도해 주세요.',403);
      if(method==='DELETE'&&draftFile)return send(res,200,await pulseRequests.removeFile(requestToken,csrf,draftFile[1]));
      if(method==='POST'&&path==='/pulse/api/request/media')return send(res,201,await pulseRequests.receive(req,requestToken,csrf,{client:clientAddress(req)}));
      // 주소 먼저 읽기(12-14 B판 의뢰서)와 상세페이지 캡처로 읽기(12-15). 두 길 모두 토큰을 보고 번호표를 받은 뒤에 몸통을 받는다(readPage).
      // 못 읽어도 200(read.ok:false)이고, 서버 전체 28초 안에 끝난다(pulse-request-read.mjs READ_LIMITS). 캡처는 그림을 JSON 안의 base64로 받으니 그 길만 몸통 한도가 크다(석 장, 장마다 1.5MB 안).
      if(method==='POST'&&(path==='/pulse/api/request/read'||path==='/pulse/api/request/read-capture')){
        const capture=path==='/pulse/api/request/read-capture',most=capture?{maxBytes:REQUEST_LIMITS.captureBody,maxChars:REQUEST_LIMITS.captureBody}:{maxBytes:REQUEST_LIMITS.answersBody,maxChars:REQUEST_LIMITS.answersChars};
        // 손님이 읽기를 멈추거나 창을 닫으면 연결이 끊기고 이 신호가 꺼진다. 받을 화면이 없는 읽기는 초안에 적지 않는다.
        const open=new AbortController();res.once('close',()=>open.abort());
        return send(res,200,await pulseRequests.readPage(()=>body(req,most),requestToken,csrf,{client:clientAddress(req),capture,signal:open.signal}));
      }
      if(method!=='POST')throw httpError('의뢰서 요청을 확인해 주세요.',405);
      const input=await body(req,{maxBytes:REQUEST_LIMITS.answersBody,maxChars:REQUEST_LIMITS.answersChars});
      // 내 모델 다시 쓰기 붙이기의 증표(판 4, 설계 4-1): 초안 쿠키 + 초안 CSRF, 아직 보내지 않은 초안만. 스위치가 꺼져 있으면 없는 주소.
      if(path==='/pulse/api/request/persona-proof'){if(!pulseFeatures.read().myModels)throw httpError('의뢰서 요청을 확인해 주세요.',404);pulseProofIp.reserve(clientAddress(req));return send(res,200,pulseWorkspaces.draftProof(requestToken,csrf,input));}
      if(path==='/pulse/api/request/start'){const {token,draft}=pulseRequests.start(input,{client:clientAddress(req)});setPulseCookie(res,'synk_pulse_request',token,REQUEST_LIMITS.tokenDays*86400);return send(res,201,{draft});}
      if(path==='/pulse/api/request/save')return send(res,200,pulseRequests.save(requestToken,csrf,input,{client:clientAddress(req)}));
      if(path==='/pulse/api/request/submit'){
        const {session,csrf:customerCsrf,...receipt}=await pulseRequests.submit(requestToken,csrf,input,{client:clientAddress(req)});
        if(session){setPulseCookie(res,'synk_pulse_session',session,43200);setPulseCookie(res,'synk_pulse_request','',0);}
        // 접수 확인 메일(판 4): 메일이 켜져 있으면 30초 뒤 한 통. 메일 쪽 문제는 접수를 막지 않는다.
        if(!receipt.duplicate&&receipt.projectId)try{pulseMail.receipt(receipt.projectId);}catch{/* 접수증이 같은 안내를 한다 */}
        // 번호만 적은 손님: 완료 화면이 메일을 한 번 더 여쭙는다(메일이 실제로 나갈 때만). 못 읽으면 묻지 않는다.
        let mailAsk=false;try{mailAsk=pulseMail.customerState(store.get('clientProjects',receipt.projectId)).ask===true;}catch{}
        return send(res,201,{...receipt,...(mailAsk?{mailAsk}:{}),link:`${origin}/pulse-app/#invite=${receipt.invite}`});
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
      const result=path==='/pulse/api/mail-open/verify'?pulseMailOpen.verify(input,{attempt:req.headers['x-pulse-attempt']}):pulseMailOpen.pick(input);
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
        // 방 안에서 고쳐 보내는 의뢰서도 함께 보낸 가게 한 장까지 받는다(공개 의뢰서와 같은 한도).
        const input=await body(req,path==='/pulse/api/studio'?{maxBytes:REQUEST_LIMITS.answersBody,maxChars:REQUEST_LIMITS.answersChars}:{maxBytes:40000,maxChars:12000});
        if(path==='/pulse/api/open'){
          const release=pulseAttempts.reserve(clientAddress(req));
          const result=clientProjects.open(input.invite);release();
          const previous=clientProjects.devices.read(deviceToken),opened=clientProjects.session(result.session);
          if(previous&&previous.row.id===opened.row.id&&previous.row.inviteRevision===opened.row.inviteRevision)clientProjects.devices.bind(opened,previous);
          else if(deviceToken){if(previous){clientProjects.devices.forget(previous.auth.hash);await deviceNotifications.revokeSession(previous.auth.hash);}setPulseCookie(res,'synk_pulse_device','',0);}
          setPulseCookie(res,'synk_pulse_session',result.session,43200);
          return send(res,200,customerStateWithFeatures(result.session));
        }
        // 앱 안 화면(카카오톡 등)에서 다른 브라우저로 이어 열 때 쓰는 30분짜리 열쇠(12-25, client-projects.mjs pass). 지금 열린 고객 세션과 화면이 맞을 때만 만든다.
        if(path==='/pulse/api/pass'){
          if(url.search||Object.keys(input||{}).length)throw httpError('입력 형식을 확인해 주세요.');
          if(req.headers['x-pulse-csrf']!==clientProjects.session(customerToken).auth.body.csrf)throw httpError('고객 화면을 다시 열어 주세요.',403);
          return send(res,201,{pass:clientProjects.pass(customerToken)});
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
        if(path==='/pulse/api/studio'){const result=pulseStudio.customerMutate(customerToken,req.headers['x-pulse-csrf'],input);renewCustomerDevice();
          // 나중에 적은 메일(12-25): 아직 방향도 판도 가지 않은 의뢰라면 접수 확인이 그 주소로 한 통 간다. 그 뒤로는 다음 안내가 곧 메일로 가니 지난 접수 확인을 다시 보내지 않는다.
          if(input.action!=='request_mail')return send(res,200,result);
          const sent=result.project.studio?.request,early=sent&&!sent.directionProposal&&!sent.rounds?.length&&!sent.payment;let mailReceipt=false;
          if(early)try{mailReceipt=Boolean(pulseMail.receipt(result.project.id));}catch{}
          return send(res,200,{...result,mailReceipt});}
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
    return workspaceRoutes(req, res, { url, path, method, workspaceFeature });
  };
}
