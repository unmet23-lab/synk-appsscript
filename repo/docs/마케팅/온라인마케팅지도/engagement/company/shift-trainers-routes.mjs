// SYNK SHIFT 강사 명부 경로(2026-12-18). 설계는 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 2절과 3절, 본보기는 pulse-people-routes.mjs와 collected-routes.mjs다.
// 회사 세션으로 인증하고 관리자만 읽고 쓴다(shift-trainers.mjs의 trainerReader가 정한다).
//   GET    /api/shift-trainers                 보관하지 않은 강사 전부와 보관 수
//   GET    /api/shift-trainers?archived=1      보관한 강사
//   POST   /api/shift-trainers                 새 강사 {requestId, trainer}
//   PUT    /api/shift-trainers/<id>            고치기 {revision, trainer}. 판이 다르면 409와 current
//   POST   /api/shift-trainers/<id>/archive    보관 {revision}
//   POST   /api/shift-trainers/<id>/restore    되살리기 {revision}
//   DELETE /api/shift-trainers/<id>?revision=N 보관한 강사만 아주 지운다
// 모든 응답은 no-store다. 관리자 검사 뒤 체험(데모) 요청은 읽기까지 403이다. 쓰기는 같은 출처와 그 세션의 CSRF 토큰을 요구하고,
// 몸통을 다 읽은 뒤 세션이 그대로인지 한 번 더 본다.
const ROUTE=/^\/api\/shift-trainers(?:\/(tr_[a-z0-9]{16})(?:\/(archive|restore))?)?$/;
// 문서 하나 64KB(저장 꼴)를 JSON 문자열로 감싸 다시 보내도 넉넉한 크기다.
const LIMIT={maxBytes:200000,maxChars:100000};
const SMALL={maxBytes:400,maxChars:400};
const fail=(message,status=400,code='SYNK_TRAINERS_INVALID')=>Object.assign(new Error(message),{status,code});

export function createShiftTrainerRoutes({service,body,send,session,origin,audit,isStopped=()=>false}){
  function running(){if(isStopped())throw fail('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_TRAINERS_STOPPING');}
  function sameOrigin(req,auth){
    const token=auth?.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw fail('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_TRAINERS_ORIGIN');
  }
  function fresh(req,auth){
    const latest=session(req);
    if(!latest?.user||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw fail('로그인 상태를 다시 확인해 주세요.',401,'SYNK_TRAINERS_LOGIN');
    sameOrigin(req,latest);
    service.reader(latest.user);
    return latest;
  }
  function noBody(req,what){if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw fail(`${what} 요청을 확인해 주세요.`);}
  // 판이 어긋난 409는 최신 판을 함께 보낸다. 화면의 api()는 details만 건네므로 details.current에도 같은 것을 싣는다.
  function conflictOr(res,error){
    if(error?.code!=='SYNK_TRAINERS_CONFLICT'||!error.current)throw error;
    send(res,409,{error:error.message,code:error.code,current:error.current,details:{current:error.current}});
    return true;
  }
  return async function shiftTrainerRoutes(req,res,{url,demoRequest=false}){
    if(url.pathname!=='/api/shift-trainers'&&!url.pathname.startsWith('/api/shift-trainers/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);if(!auth?.user)throw fail('먼저 로그인해 주세요.',401,'SYNK_TRAINERS_LOGIN');
    service.reader(auth.user);
    // 관리자가 체험 화면으로 바깥 사람에게 워크스페이스를 보여 줄 때 강사 연락처와 강사료가 나오지 않게 한다.
    if(demoRequest||req.headers['x-synk-demo']==='1'||url.searchParams.has('demo'))throw fail('체험 화면에서는 강사 명부를 열지 않아요.',403,'SYNK_TRAINERS_DEMO');
    const match=ROUTE.exec(url.pathname);if(!match)throw fail('강사 명부 주소를 확인해 주세요.',404,'SYNK_TRAINERS_NOT_FOUND');
    const [,id,action]=match,method=req.method,query=[...url.searchParams.keys()];
    if(!id){
      if(method==='GET'){
        const archived=url.searchParams.getAll('archived');
        if(query.some(key=>key!=='archived')||archived.length>1||archived.length&&archived[0]!=='1')throw fail('강사 명부 주소를 확인해 주세요.');
        noBody(req,'강사 명부 조회');
        send(res,200,service.list(auth.user,{archived:archived[0]==='1'}));return true;
      }
      if(method!=='POST')throw fail('강사 명부 요청을 확인해 주세요.',405,'SYNK_TRAINERS_METHOD');
      if(query.length)throw fail('강사 명부 주소를 확인해 주세요.');
      sameOrigin(req,auth);
      const input=await body(req,LIMIT);running();
      const latest=fresh(req,auth);
      const result=service.create(latest.user,input);
      if(result.created)audit(latest.user,'shift-trainer-created',result.item.id,{stage:result.item.stage});
      send(res,result.created?201:200,{item:result.item,created:result.created});return true;
    }
    if(action){
      if(method!=='POST')throw fail('강사 명부 요청을 확인해 주세요.',405,'SYNK_TRAINERS_METHOD');
      if(query.length)throw fail('강사 명부 주소를 확인해 주세요.');
      sameOrigin(req,auth);
      const input=await body(req,SMALL);running();
      const latest=fresh(req,auth);
      let result;
      try{result=action==='archive'?service.archive(latest.user,id,input):service.restore(latest.user,id,input);}catch(error){return conflictOr(res,error);}
      // 이미 그 상태였으면(changed:false) 바뀐 것이 없어 감사 기록을 남기지 않는다.
      if(result.changed)audit(latest.user,action==='archive'?'shift-trainer-archived':'shift-trainer-restored',id,{revision:result.item.revision});
      send(res,200,{item:result.item});return true;
    }
    if(method==='PUT'){
      if(query.length)throw fail('강사 명부 주소를 확인해 주세요.');
      sameOrigin(req,auth);
      const input=await body(req,LIMIT);running();
      const latest=fresh(req,auth);
      let result;try{result=service.update(latest.user,id,input);}catch(error){return conflictOr(res,error);}
      audit(latest.user,'shift-trainer-updated',id,{revision:result.item.revision});
      send(res,200,result);return true;
    }
    if(method==='DELETE'){
      const raw=url.searchParams.getAll('revision');
      if(query.length!==1||query[0]!=='revision'||raw.length!==1||!/^[1-9]\d{0,8}$/.test(raw[0]))throw fail('지울 강사의 판을 확인해 주세요.');
      sameOrigin(req,auth);
      noBody(req,'강사 지우기');
      const latest=fresh(req,auth);
      let result;try{result=service.remove(latest.user,id,Number(raw[0]));}catch(error){return conflictOr(res,error);}
      audit(latest.user,'shift-trainer-deleted',id);
      send(res,200,result);return true;
    }
    throw fail('강사 명부 요청을 확인해 주세요.',405,'SYNK_TRAINERS_METHOD');
  };
}
