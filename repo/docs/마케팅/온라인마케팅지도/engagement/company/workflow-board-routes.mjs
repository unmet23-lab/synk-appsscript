// 워크플로우 계기판 API(2026-12-02). 모든 경로는 로그인한 관리자만 쓴다. 수집 자료(collected-routes.mjs)와 같은 관문이다.
// 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고,
// 본문을 다 읽은 뒤 세션과 관리자 권한이 그대로인지 한 번 더 본다(읽는 동안 로그아웃하거나 권한을 거둔 경우).
import {workflowBoardError,WORKFLOW_BOARD_LIMITS} from './workflow-board.mjs';

const ROOT='/api/workflow-board';
const SNAPSHOT=ROOT+'/snapshot';

export function createWorkflowBoardRoutes({service,body,send,session,origin,isStopped=()=>false}){
  function running(){if(isStopped())throw workflowBoardError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_WORKFLOW_BOARD_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw workflowBoardError('먼저 로그인해 주세요.',401,'SYNK_WORKFLOW_BOARD_LOGIN');
    if(auth.user.role!=='admin')throw workflowBoardError('관리자만 볼 수 있어요.',403,'SYNK_WORKFLOW_BOARD_ADMIN');
    return auth.user;
  }
  const csrfOk=(req,token)=>typeof origin==='string'&&Boolean(origin)&&req.headers.origin===origin&&typeof token==='string'&&Boolean(token)&&req.headers['x-csrf-token']===token;
  return async function workflowBoardRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw workflowBoardError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_WORKFLOW_BOARD_DEMO');
    if(url.search)throw workflowBoardError('계기판 주소를 확인해 주세요.',400,'SYNK_WORKFLOW_BOARD_INVALID');
    if(path===ROOT){
      if(req.method!=='GET')throw workflowBoardError('계기판 요청을 확인해 주세요.',405,'SYNK_WORKFLOW_BOARD_METHOD');
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw workflowBoardError('계기판 조회 요청을 확인해 주세요.',400,'SYNK_WORKFLOW_BOARD_INVALID');
      send(res,200,service.getSnapshot(auth.user));return true;
    }
    if(path!==SNAPSHOT)throw workflowBoardError('계기판 주소를 확인해 주세요.',404,'SYNK_WORKFLOW_BOARD_NOT_FOUND');
    if(req.method!=='POST')throw workflowBoardError('계기판 요청을 확인해 주세요.',405,'SYNK_WORKFLOW_BOARD_METHOD');
    // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
    if(!csrfOk(req,auth.body?.csrfToken))throw workflowBoardError('회사 프로그램에서 요청해 주세요.',403,'SYNK_WORKFLOW_BOARD_CSRF');
    const input=await body(req,{maxBytes:WORKFLOW_BOARD_LIMITS.bytes,maxChars:WORKFLOW_BOARD_LIMITS.bytes});
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw workflowBoardError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_WORKFLOW_BOARD_LOGIN');
    if(!csrfOk(req,latest.body?.csrfToken))throw workflowBoardError('회사 프로그램에서 요청해 주세요.',403,'SYNK_WORKFLOW_BOARD_CSRF');
    send(res,200,service.saveSnapshot(adminOf(latest),input));
    return true;
  };
}
