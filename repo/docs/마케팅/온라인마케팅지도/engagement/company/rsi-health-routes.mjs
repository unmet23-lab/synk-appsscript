// 시스템 건강 API(2026-12-02, RSI-HEALTH.md). 자격이 둘로 나뉜다.
// 1) 사람 관리자 세션 전용: GET /api/rsi-health, POST /api/rsi-health/decision, POST · DELETE /api/rsi-health/upload-token.
//    Authorization 머리말이 실려 오면 업로드 토큰을 붙인 요청으로 보고 거절한다(SYNK_RSI_HEALTH_SESSION_ONLY).
//    쓰기는 같은 출처, 세션의 CSRF 토큰, 브라우저가 붙이는 Sec-Fetch-Site: same-origin을 요구하고, 본문을 다 읽은 뒤 세션이 그대로인지 한 번 더 본다.
// 2) 업로드 전용 Bearer 토큰 전용: POST /api/rsi-health/snapshot. 회사 세션 쿠키가 실려 오면 거절한다(SYNK_RSI_HEALTH_TOKEN_ONLY).
//    토큰은 본문을 읽기 전과 읽은 뒤에 두 번 확인한다(읽는 사이 폐기 · 교체 · 발급 관리자 끄기를 막는다).
// 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 어느 길에서도 받지 않는다. 수집 자료(collected-routes.mjs)와 같은 관문 위에 자격 가르기를 더했다.
import {rsiHealthError,RSI_LIMITS} from './rsi-health.mjs';

const ROOT='/api/rsi-health';
const SESSION_PATHS=Object.freeze({[ROOT]:'view',[ROOT+'/decision']:'decision',[ROOT+'/upload-token']:'upload-token'});
const SNAPSHOT_PATH=ROOT+'/snapshot';
const TOKEN_BODY_BYTES=256;
const SESSION_COOKIE=/\bsynk_company_session=/;
const BEARER=/^Bearer ([!-~]+)$/i;
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

export function createRsiHealthRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw rsiHealthError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_RSI_HEALTH_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw rsiHealthError('먼저 로그인해 주세요.',401,'SYNK_RSI_HEALTH_LOGIN');
    if(auth.user.role!=='admin')throw rsiHealthError('관리자만 볼 수 있어요.',403,'SYNK_RSI_HEALTH_ADMIN');
    return auth.user;
  }
  const noBody=req=>!req.headers['transfer-encoding']&&!(Number(req.headers['content-length']||0)>0);

  // 판 올리기: 업로드 전용 토큰만 받는다. 회사 세션 쿠키로는 어떤 경우에도 올리지 못한다.
  async function snapshotRoute(req,res,{url,demoRequest}){
    if(SESSION_COOKIE.test(String(req.headers.cookie||'')))throw rsiHealthError('시스템 건강 판은 업로드 전용 토큰으로만 올릴 수 있어요. 로그인 세션은 쓰지 않아요.',403,'SYNK_RSI_HEALTH_TOKEN_ONLY');
    const raw=BEARER.exec(typeof req.headers.authorization==='string'?req.headers.authorization:'')?.[1];
    if(!raw)throw rsiHealthError('시스템 건강 업로드 토큰을 Authorization: Bearer 머리말로 보내 주세요.',401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN');
    if(demoRequest||req.headers['x-synk-demo']==='1')throw rsiHealthError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_RSI_HEALTH_DEMO');
    if(url.search)throw rsiHealthError('시스템 건강 주소를 확인해 주세요.',400,'SYNK_RSI_HEALTH_INVALID');
    if(req.method!=='POST')throw rsiHealthError('시스템 건강 요청을 확인해 주세요.',405,'SYNK_RSI_HEALTH_METHOD');
    const first=service.authenticateUploadToken(raw);
    const input=await body(req,{maxBytes:RSI_LIMITS.bytes,maxChars:RSI_LIMITS.bytes});
    running();
    const latest=service.authenticateUploadToken(raw);
    if(latest.hash!==first.hash||latest.user.id!==first.user.id)throw rsiHealthError('시스템 건강 업로드 토큰을 확인해 주세요.',401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN');
    send(res,200,service.snapshot(latest.user,input));
    return true;
  }

  // 보기 · 판단 · 토큰 관리: 사람 관리자 세션만 받는다.
  async function sessionRoute(req,res,{url,demoRequest,action}){
    if(req.headers.authorization!==undefined)throw rsiHealthError('이 기능은 회사 프로그램 화면의 로그인으로만 쓸 수 있어요. 업로드 토큰은 판 올리기에만 써요.',403,'SYNK_RSI_HEALTH_SESSION_ONLY');
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw rsiHealthError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_RSI_HEALTH_DEMO');
    if(url.search)throw rsiHealthError('시스템 건강 주소를 확인해 주세요.',400,'SYNK_RSI_HEALTH_INVALID');
    if(!action)throw rsiHealthError('시스템 건강 주소를 확인해 주세요.',404,'SYNK_RSI_HEALTH_NOT_FOUND');
    if(action==='view'){
      if(req.method!=='GET')throw rsiHealthError('시스템 건강 요청을 확인해 주세요.',405,'SYNK_RSI_HEALTH_METHOD');
      if(!noBody(req))throw rsiHealthError('시스템 건강 조회 요청을 확인해 주세요.',400,'SYNK_RSI_HEALTH_INVALID');
      send(res,200,service.view(auth.user));return true;
    }
    const allowed=action==='decision'?['POST']:['POST','DELETE'];
    if(!allowed.includes(req.method))throw rsiHealthError('시스템 건강 요청을 확인해 주세요.',405,'SYNK_RSI_HEALTH_METHOD');
    // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw rsiHealthError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_RSI_HEALTH_CSRF');
    // 브라우저가 스스로 붙이는 머리말이다. 본문을 읽기 전에 본다.
    if(req.headers['sec-fetch-site']!=='same-origin')throw rsiHealthError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_RSI_HEALTH_BROWSER');
    let input=null;
    if(action==='decision')input=await body(req,{maxBytes:RSI_LIMITS.decisionBytes,maxChars:RSI_LIMITS.decisionBytes/2});
    else if(req.method==='POST'){
      input=await body(req,{maxBytes:TOKEN_BODY_BYTES,maxChars:TOKEN_BODY_BYTES});
      if(!plain(input)||Object.keys(input).length)throw rsiHealthError('업로드 토큰 요청을 확인해 주세요.',400,'SYNK_RSI_HEALTH_INVALID');
    }else if(!noBody(req))throw rsiHealthError('업로드 토큰 폐기 요청을 확인해 주세요.',400,'SYNK_RSI_HEALTH_INVALID');
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw rsiHealthError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_RSI_HEALTH_LOGIN');
    if(typeof latest.body?.csrfToken!=='string'||!latest.body.csrfToken||req.headers['x-csrf-token']!==latest.body.csrfToken)throw rsiHealthError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_RSI_HEALTH_CSRF');
    const user=adminOf(latest);
    if(action==='decision')send(res,200,service.decide(user,input));
    else send(res,200,req.method==='POST'?service.issueUploadToken(user):service.revokeUploadToken(user));
    return true;
  }

  return async function rsiHealthRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    if(path===SNAPSHOT_PATH)return snapshotRoute(req,res,{url,demoRequest});
    return sessionRoute(req,res,{url,demoRequest,action:Object.hasOwn(SESSION_PATHS,path)?SESSION_PATHS[path]:null});
  };
}
