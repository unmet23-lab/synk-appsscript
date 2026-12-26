// 수집 자료 API(2026-12-01, 2판 2026-12-03, COLLECTED.md). 자격이 둘로 나뉜다.
// 1) 사람 관리자 세션(지금 그대로): GET /api/collected · /api/collected/<칸>, POST /api/collected/<칸>/snapshot · /decision,
//    공모 지도 GET · POST /api/collected/contest-map(2026-12-07).
//    보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처 · 세션의 CSRF 토큰을 요구하고,
//    본문을 다 읽은 뒤 세션이 그대로인지 한 번 더 본다(읽는 동안 로그아웃 · 권한 회수). 공유한 게시물(tip-share-routes.mjs)과 같은 관문이다.
// 2) 수집 서버 올리기 토큰 전용(2판): POST /api/collected/<칸>/push, GET /api/collected/<칸>/decisions, POST /api/collected/status.
//    Authorization: Bearer만 받고 쿠키 머리말이 실려 오면 거절한다. CSRF는 없다. 토큰 해시를 설정하지 않으면 셋 다 없는 주소(404)다.
//    토큰은 본문을 읽기 전과 읽은 뒤에 두 번 확인한다. 이 길로는 판단을 쓰지 못한다. 시스템 건강(rsi-health-routes.mjs)의 토큰 길과 같은 꼴이다.
import {collectedError,collectedSection,COLLECTED_LIMITS} from './collected.mjs';

const ROOT='/api/collected';
// 공모 지도(2026-12-07): 관리자 세션 길만. GET은 읽기, POST는 자동화 연결이 한 판을 통째로 올린다(snapshot과 같은 관문).
const MAP_PATH='/api/collected/contest-map';
const PATTERN=/^\/api\/collected\/([a-z]+)(?:\/(snapshot|decision))?$/;
// 토큰 길의 칸 자리는 어떤 글자든 받아 칸 검사(모르는 칸 404)까지 보낸다 — 대문자 · 하이픈 오타가 세션 길의 401로 새지 않게(GPT collect-server-backend GA4)
const TOKEN_PATTERN=/^\/api\/collected\/(?:([^/]+)\/(push|decisions)|(status))$/;
const BEARER=/^Bearer ([!-~]+)$/i;
// 솔리오 디자인부 공동 템플릿 경로(design-templates-routes.mjs)는 여기서 404로 막지 않고 넘긴다(설계 5.1 이중 방어 — server.mjs도 그 경로를 먼저 연결한다)
const DESIGN_CURATION='/api/collected/design/curation',DESIGN_EXCLUSIONS='/api/collected/design/exclusions';
export const isDesignTemplatesCollectedPath=path=>path===DESIGN_CURATION||path.startsWith(DESIGN_CURATION+'/')||path===DESIGN_EXCLUSIONS||path.startsWith(DESIGN_EXCLUSIONS+'/');

export function createCollectedRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw collectedError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_COLLECTED_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw collectedError('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(auth.user.role!=='admin')throw collectedError('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
    return auth.user;
  }
  const hasBody=req=>Boolean(req.headers['transfer-encoding'])||Number(req.headers['content-length']||0)>0;

  // 수집 서버 길: 올리기 토큰만 받는다. 회사 로그인 쿠키로는 어떤 경우에도 쓰지 못한다.
  async function tokenRoute(req,res,{url,demoRequest,section,action}){
    if(typeof service.pushEnabled!=='function'||!service.pushEnabled())throw collectedError('수집 자료 주소를 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');
    if(req.headers.cookie!==undefined)throw collectedError('수집 서버 길은 올리기 토큰으로만 써요. 쿠키를 싣지 말아 주세요.',403,'SYNK_COLLECTED_TOKEN_ONLY');
    const raw=BEARER.exec(typeof req.headers.authorization==='string'?req.headers.authorization:'')?.[1];
    if(!raw)throw collectedError('수집 서버 올리기 토큰을 Authorization: Bearer 머리말로 보내 주세요.',401,'SYNK_COLLECTED_PUSH_TOKEN');
    if(demoRequest||req.headers['x-synk-demo']==='1')throw collectedError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_COLLECTED_DEMO');
    if(url.search)throw collectedError('수집 자료 주소를 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');
    if(req.method!==(action==='decisions'?'GET':'POST'))throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
    // 토큰과 칸을 설정 한 판으로 함께 본다(GPT collect-server-backend b GA1)
    service.authenticatePush(raw,section);
    if(action==='decisions'){
      if(hasBody(req))throw collectedError('수집 자료 조회 요청을 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');
      send(res,200,service.pushDecisions(raw,section));return true;
    }
    const limit=action==='status'?COLLECTED_LIMITS.statusBytes:COLLECTED_LIMITS.pushBytes;
    const input=await body(req,{maxBytes:limit,maxChars:limit});
    running();
    // 본문을 읽은 뒤 토큰과 칸을 다시 본다(pushBoard · pushStatus가 처음에 설정 한 판으로 확인한다).
    send(res,200,action==='status'?service.pushStatus(raw,input):service.pushBoard(raw,section,input));
    return true;
  }

  // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
  function sameOrigin(req,auth){
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
  }
  // 본문을 다 읽은 뒤 세션이 그대로인지(읽는 동안 로그아웃 · 권한 회수) 한 번 더 본다
  function sessionStill(req,auth){
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw collectedError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(typeof latest.body?.csrfToken!=='string'||req.headers['x-csrf-token']!==latest.body.csrfToken)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
    return {user:adminOf(latest),latestCtx:{session:latest.hash,expiresAt:latest.expiresAt}};
  }
  async function contestMapRoute(req,res,auth,noBody){
    if(req.method==='GET'){noBody();send(res,200,service.contestMap(auth.user));return true;}
    if(req.method!=='POST')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
    sameOrigin(req,auth);
    const input=await body(req,{maxBytes:COLLECTED_LIMITS.bytes,maxChars:COLLECTED_LIMITS.bytes});
    running();
    const {user,latestCtx}=sessionStill(req,auth);
    send(res,200,service.saveContestMap(user,input,latestCtx));
    return true;
  }

  return async function collectedRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    if(isDesignTemplatesCollectedPath(path))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const tokenPath=TOKEN_PATTERN.exec(path);
    if(tokenPath)return tokenRoute(req,res,{url,demoRequest,section:tokenPath[1]||null,action:tokenPath[2]||'status'});
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw collectedError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_COLLECTED_DEMO');
    if(url.search)throw collectedError('수집 자료 주소를 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');
    const ctx={session:auth.hash,expiresAt:auth.expiresAt};
    const noBody=()=>{if(hasBody(req))throw collectedError('수집 자료 조회 요청을 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');};
    if(path===ROOT){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.sections(auth.user,ctx));return true;
    }
    if(path===MAP_PATH)return contestMapRoute(req,res,auth,noBody);
    const match=PATTERN.exec(path);
    if(!match)throw collectedError('수집 자료 주소를 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');
    const section=collectedSection(match[1]),action=match[2]||null;
    if(!action){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.view(auth.user,section,ctx));return true;
    }
    if(req.method!=='POST')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
    sameOrigin(req,auth);
    // 판단은 브라우저 화면에서만 받는다. 브라우저는 같은 출처 fetch에 Sec-Fetch-Site: same-origin을 스스로 붙이고 지우지 못한다.
    // PC 수집 도구(Node fetch)는 이 머리말을 보내지 않아, 어느 세션으로도 판단을 쓰지 못한다(GPT collected-backend d GA5 · 경로 사례 path-case-routes와 같은 방법).
    if(action==='decision'&&req.headers['sec-fetch-site']!=='same-origin')throw collectedError('판단은 회사 프로그램 화면에서 남겨 주세요.',403,'SYNK_COLLECTED_BROWSER');
    const input=await body(req,action==='decision'?{maxBytes:4000,maxChars:2000}:{maxBytes:COLLECTED_LIMITS.bytes,maxChars:COLLECTED_LIMITS.bytes});
    running();
    const {user,latestCtx}=sessionStill(req,auth);
    if(action==='decision'){send(res,200,service.decide(user,section,input,latestCtx));return true;}
    let result;
    try{result=service.snapshot(user,section,input,latestCtx);}
    catch(error){
      // 디자인 참고 판의 제외 목록 번호가 낡았으면 최신 목록(날짜로 자르지 않은 전부)을 409 답에 싣는다(설계 5.2)
      if(error?.code==='SYNK_COLLECTED_EXCLUSIONS_STALE'&&error.exclusions){send(res,409,{error:error.message,code:error.code,...error.exclusions});return true;}
      throw error;
    }
    send(res,200,result);
    return true;
  };
}
