// PULSE 「마케팅 성과」 직원 경로(2026-11-16, docs/마케팅/PULSE_마케팅성과_20261116/서버_설계.md 4절). 본보기는 tip-share-routes.mjs다.
// 회사 세션으로 인증한다. 누가 무엇을 볼지는 pulse-marketing.mjs가 clientProjects.project로 정한다(담당자 · 그 팀의 팀장 · 관리자만 쓴다).
//   GET  /api/client-projects/<id>/marketing                 목록
//   POST /api/client-projects/<id>/marketing/report          올리기 {report}
//   POST /api/client-projects/<id>/marketing/report/remove   지우기 {kind,runId}
//   POST /api/client-projects/<id>/marketing/links           전용 주소 묶음 저장 {store,films}(11-30, 담당자 「결과」 칸 — 통째로 덮는다)
//   GET  /api/pulse/results[?month=YYYY-MM]                   담당자 받은편지함(11-30, 시안 바): 볼 수 있는 프로젝트의 영상마다 그 달의 차례
// 시범(데모) 요청과 주소 뒤 질의는 받지 않는다. 쓰기는 같은 출처와 그 세션의 CSRF 토큰을 요구하고, 몸통을 다 읽은 뒤 세션이 그대로인지 한 번 더 본다.
const ROUTE=/^\/api\/client-projects\/([^/]+)\/marketing(\/.*)?$/,PROJECT_ID=/^[a-f0-9-]{36}$/,BOARD='/api/pulse/results',MONTH=/^\d{4}-(?:0[1-9]|1[0-2])$/;
const UPLOAD_MEDIA=/^\/upload-media\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
const LIMITS={'/report':{maxBytes:900000,maxChars:300000},'/report/remove':{maxBytes:2000,maxChars:1000},'/links':{maxBytes:60000,maxChars:30000},'/upload-status':{maxBytes:2000,maxChars:1000}};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});

export function createPulseMarketingRoutes({service,salesUploads=null,serveUploadMedia=null,body,send,session,origin,audit,isStopped=()=>false}){
  function running(){if(isStopped())throw fail('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503);}
  // 받은편지함 읽기: 질의는 month 하나만, 한 번만 받는다. 달이 목록 밖이면 서비스가 400으로 막는다.
  function board(req,res,{url,demoRequest}){
    running();
    const auth=session(req);if(!auth?.user)throw fail('먼저 로그인해 주세요.',401);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw fail('체험 화면에서는 쓸 수 없어요.',403);
    if(req.method!=='GET')throw fail('마케팅 성과 요청을 확인해 주세요.',405);
    if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw fail('마케팅 성과 조회 요청을 확인해 주세요.');
    const keys=[...url.searchParams.keys()],month=url.searchParams.get('month');
    if(keys.length>1||keys.length&&(keys[0]!=='month'||!MONTH.test(month))||!keys.length&&url.search)throw fail('마케팅 성과 주소를 확인해 주세요.');
    send(res,200,service.staffBoard(auth.user,keys.length?month:null));return true;
  }
  return async function pulseMarketingRoutes(req,res,{url,demoRequest=false}){
    if(url.pathname===BOARD)return board(req,res,{url,demoRequest});
    const match=ROUTE.exec(url.pathname);if(!match)return false;
    running();
    const auth=session(req);if(!auth?.user)throw fail('먼저 로그인해 주세요.',401);
    const id=match[1],rest=match[2]||'';
    const mediaMatch=UPLOAD_MEDIA.exec(rest);
    if(!PROJECT_ID.test(id)||rest&&!mediaMatch&&!Object.hasOwn(LIMITS,rest))throw fail('마케팅 성과 주소를 확인해 주세요.',404);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw fail('체험 화면에서는 쓸 수 없어요.',403);
    if(url.search)throw fail('마케팅 성과 주소를 확인해 주세요.');
    if(mediaMatch){
      if(!['GET','HEAD'].includes(req.method))throw fail('마케팅 성과 요청을 확인해 주세요.',405);
      if(!salesUploads||!serveUploadMedia)throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
      const doc=salesUploads.staffMedia(auth.user,id,mediaMatch[1]);
      if(doc.kind==='csv'){
        const bodyBuf=Buffer.isBuffer(doc.buffer)?doc.buffer:Buffer.from(doc.text||'','utf8');
        const safeName=String(doc.fileName||'sales.csv').replace(/["\r\n\\]/g,'_');
        res.writeHead(200,{
          'Content-Type':doc.mimeType||'text/plain; charset=utf-8',
          'Content-Length':bodyBuf.length,
          'Content-Disposition':`attachment; filename="sales.csv"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff',
        });
        res.end(req.method==='HEAD'?undefined:bodyBuf);
        return true;
      }
      await serveUploadMedia(req,res,doc,()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw fail('로그인 상태를 다시 확인해 주세요.',401);salesUploads.staffMedia(latest.user,id,mediaMatch[1]);});
      return true;
    }
    if(!rest){
      if(req.method!=='GET')throw fail('마케팅 성과 요청을 확인해 주세요.',405);
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw fail('마케팅 성과 조회 요청을 확인해 주세요.');
      send(res,200,service.staffList(auth.user,id));return true;
    }
    if(req.method!=='POST')throw fail('마케팅 성과 요청을 확인해 주세요.',405);
    // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw fail('회사 프로그램 화면에서 요청해 주세요.',403);
    const input=await body(req,LIMITS[rest]);
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw fail('로그인 상태를 다시 확인해 주세요.',401);
    if(typeof latest.body?.csrfToken!=='string'||!latest.body.csrfToken||req.headers['x-csrf-token']!==latest.body.csrfToken)throw fail('회사 프로그램 화면에서 요청해 주세요.',403);
    if(rest==='/report'){
      const result=service.save(latest.user,id,input);
      // 스위치를 켠 뒤에는 올리기가 곧 공개다. 어디에 올렸는지와 덮어썼는지를 감사 기록에 남긴다.
      audit(latest.user,'pulse-marketing-report-saved',`${id}:${result.head.kind}:${result.head.runId}`,{replaced:result.replaced});
      send(res,200,result);return true;
    }
    if(rest==='/links'){
      const result=service.saveLinks(latest.user,id,input);
      audit(latest.user,'pulse-sales-links-saved',id,{films:result.links.films.length});
      send(res,200,result);return true;
    }
    if(rest==='/upload-status'){
      if(!salesUploads)throw fail('통계 파일 상태를 바꿀 수 없어요.',404);
      const result=salesUploads.setStatus(latest.user,id,input);
      audit(latest.user,'pulse-sales-upload-status',`${id}:${input.uploadId}`,{status:input.status});
      send(res,200,result);return true;
    }
    const result=service.remove(latest.user,id,input);
    audit(latest.user,'pulse-marketing-report-removed',`${id}:${input.kind}:${input.runId}`);
    send(res,200,result);return true;
  };
}
