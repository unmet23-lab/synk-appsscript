// 오리진 직통 지시창과 진행 현황판 API(2026-12-07). 운영 승인함(ops-approval-routes.mjs)과 같은 관문이다.
// 모든 경로는 로그인한 관리자만 쓰고, 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고,
// 본문을 다 읽은 뒤 세션과 관리자 권한, CSRF 토큰이 그대로인지 한 번 더 본다(읽는 동안 로그아웃하거나 권한을 거둔 경우).
import {originBoardError,ORIGIN_BOARD_LIMITS} from './origin-board.mjs';

const ROOT='/api/origin-board';
const POSTS=new Map([
  [ROOT+'/directives','createDirective'],
  [ROOT+'/directives/cancel','cancelDirective'],
  [ROOT+'/cards/decide','decideCard'],
  [ROOT+'/cards/cancel','cancelCardAction'],
  [ROOT+'/sync','sync'],
]);
// 지시 본문은 2,000자까지라 한글 3바이트 기준으로 넉넉히 잡는다. 스냅샷 올리기는 900KB까지다.
const SMALL_BODY={maxBytes:16000,maxChars:6000};
const SYNC_BODY={maxBytes:ORIGIN_BOARD_LIMITS.bytes,maxChars:ORIGIN_BOARD_LIMITS.bytes};

export function createOriginBoardRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw originBoardError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_ORIGIN_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw originBoardError('먼저 로그인해 주세요.',401,'SYNK_ORIGIN_LOGIN');
    if(auth.user.role!=='admin')throw originBoardError('관리자만 볼 수 있어요.',403,'SYNK_ORIGIN_ADMIN');
    return auth.user;
  }
  // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
  const csrfOk=(req,token)=>typeof origin==='string'&&Boolean(origin)&&req.headers.origin===origin&&typeof token==='string'&&Boolean(token)&&req.headers['x-csrf-token']===token;
  return async function originBoardRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw originBoardError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_ORIGIN_DEMO');
    if(url.search)throw originBoardError('오리진 현황판 주소를 확인해 주세요.',400,'SYNK_ORIGIN_INVALID');
    if(path===ROOT){
      if(req.method!=='GET')throw originBoardError('오리진 현황판 요청을 확인해 주세요.',405,'SYNK_ORIGIN_METHOD');
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw originBoardError('오리진 현황판 조회 요청을 확인해 주세요.',400,'SYNK_ORIGIN_INVALID');
      send(res,200,service.workspace(auth.user));return true;
    }
    const action=POSTS.get(path);
    if(!action)throw originBoardError('오리진 현황판 주소를 확인해 주세요.',404,'SYNK_ORIGIN_NOT_FOUND');
    if(req.method!=='POST')throw originBoardError('오리진 현황판 요청을 확인해 주세요.',405,'SYNK_ORIGIN_METHOD');
    if(!csrfOk(req,auth.body?.csrfToken))throw originBoardError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_ORIGIN_CSRF');
    const input=await body(req,action==='sync'?SYNC_BODY:SMALL_BODY);
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw originBoardError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_ORIGIN_LOGIN');
    const user=adminOf(latest);
    if(!csrfOk(req,latest.body?.csrfToken))throw originBoardError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_ORIGIN_CSRF');
    send(res,200,service[action](user,input));
    return true;
  };
}
