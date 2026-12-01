// 수집 자료 API(2026-12-01, COLLECTED.md). 모든 경로는 로그인한 관리자만 쓴다(판 1 — 직무에 열 때는 서버 읽기 검사를 따로 넣는다, Fable P2-6).
// 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처 · 세션의 CSRF 토큰을 요구하고,
// 본문을 다 읽은 뒤 세션이 그대로인지 한 번 더 본다(읽는 동안 로그아웃 · 권한 회수). 공유한 게시물(tip-share-routes.mjs)과 같은 관문이다.
import {collectedError,collectedSection,COLLECTED_LIMITS} from './collected.mjs';

const ROOT='/api/collected';
const PATTERN=/^\/api\/collected\/([a-z]+)(?:\/(snapshot|decision))?$/;

export function createCollectedRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw collectedError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_COLLECTED_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw collectedError('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(auth.user.role!=='admin')throw collectedError('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
    return auth.user;
  }
  return async function collectedRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw collectedError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_COLLECTED_DEMO');
    if(url.search)throw collectedError('수집 자료 주소를 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');
    const ctx={session:auth.hash,expiresAt:auth.expiresAt};
    const noBody=()=>{if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw collectedError('수집 자료 조회 요청을 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');};
    if(path===ROOT){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.sections(auth.user,ctx));return true;
    }
    const match=PATTERN.exec(path);
    if(!match)throw collectedError('수집 자료 주소를 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');
    const section=collectedSection(match[1]),action=match[2]||null;
    if(!action){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.view(auth.user,section,ctx));return true;
    }
    if(req.method!=='POST')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
    // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
    // 판단은 브라우저 화면에서만 받는다. 브라우저는 같은 출처 fetch에 Sec-Fetch-Site: same-origin을 스스로 붙이고 지우지 못한다.
    // PC 수집 도구(Node fetch)는 이 머리말을 보내지 않아, 어느 세션으로도 판단을 쓰지 못한다(GPT collected-backend d GA5 · 경로 사례 path-case-routes와 같은 방법).
    if(action==='decision'&&req.headers['sec-fetch-site']!=='same-origin')throw collectedError('판단은 회사 프로그램 화면에서 남겨 주세요.',403,'SYNK_COLLECTED_BROWSER');
    const input=await body(req,action==='decision'?{maxBytes:4000,maxChars:2000}:{maxBytes:COLLECTED_LIMITS.bytes,maxChars:COLLECTED_LIMITS.bytes});
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw collectedError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(typeof latest.body?.csrfToken!=='string'||req.headers['x-csrf-token']!==latest.body.csrfToken)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
    const user=adminOf(latest),latestCtx={session:latest.hash,expiresAt:latest.expiresAt};
    send(res,200,action==='decision'?service.decide(user,section,input,latestCtx):service.snapshot(user,section,input,latestCtx));
    return true;
  };
}
