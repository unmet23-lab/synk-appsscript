// 운영 승인함 API(2026-12-07). 모든 경로는 로그인한 관리자만 쓴다. 공유한 게시물(tip-share-routes.mjs)과 같은 관문이다.
// 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고,
// 본문을 다 읽은 뒤 세션과 관리자 권한, CSRF 토큰이 그대로인지 한 번 더 본다(읽는 동안 로그아웃하거나 권한을 거둔 경우).
import {opsApprovalError,OPS_APPROVAL_LIMITS} from './ops-approvals.mjs';

const ROOT='/api/ops-approvals';
const POSTS=new Map([[ROOT+'/decide','decide'],[ROOT+'/cancel','cancel'],[ROOT+'/sync','sync']]);
// 결정과 되돌리기는 작은 본문이다(다시 요청 사유 600자까지). 판 올리기는 900KB까지다.
const SMALL_BODY={maxBytes:8000,maxChars:4000};
const SYNC_BODY={maxBytes:OPS_APPROVAL_LIMITS.bytes,maxChars:OPS_APPROVAL_LIMITS.bytes};

export function createOpsApprovalRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw opsApprovalError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_OPS_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw opsApprovalError('먼저 로그인해 주세요.',401,'SYNK_OPS_LOGIN');
    if(auth.user.role!=='admin')throw opsApprovalError('관리자만 볼 수 있어요.',403,'SYNK_OPS_ADMIN');
    return auth.user;
  }
  // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
  const csrfOk=(req,token)=>typeof origin==='string'&&Boolean(origin)&&req.headers.origin===origin&&typeof token==='string'&&Boolean(token)&&req.headers['x-csrf-token']===token;
  return async function opsApprovalRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw opsApprovalError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_OPS_DEMO');
    if(url.search)throw opsApprovalError('운영 승인함 주소를 확인해 주세요.',400,'SYNK_OPS_INVALID');
    if(path===ROOT){
      if(req.method!=='GET')throw opsApprovalError('운영 승인함 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw opsApprovalError('운영 승인함 조회 요청을 확인해 주세요.',400,'SYNK_OPS_INVALID');
      send(res,200,service.workspace(auth.user));return true;
    }
    const action=POSTS.get(path);
    if(!action)throw opsApprovalError('운영 승인함 주소를 확인해 주세요.',404,'SYNK_OPS_NOT_FOUND');
    if(req.method!=='POST')throw opsApprovalError('운영 승인함 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
    if(!csrfOk(req,auth.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
    const input=await body(req,action==='sync'?SYNC_BODY:SMALL_BODY);
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw opsApprovalError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_OPS_LOGIN');
    const user=adminOf(latest);
    if(!csrfOk(req,latest.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
    send(res,200,service[action](user,input));
    return true;
  };
}
