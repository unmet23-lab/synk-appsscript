// PULSE 사장님 미니 CRM 직원 경로(2026-12-07).
//   GET  /api/pulse/crm        고객 목록 · 브랜드 킷 · 누적 성과
//   POST /api/pulse/crm/save   고객 브랜드 킷 · 메모 · 다음 제안 일정 저장
import {createHash} from 'node:crypto';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const SAVE_LIMIT={maxBytes:30000,maxChars:15000};
const auditSubject=key=>'crm:'+createHash('sha256').update(String(key||''),'utf8').digest('hex').slice(0,16);

export function createPulseCrmRoutes({service,body,send,session,origin,audit,isStopped=()=>false}){
  function running(){if(isStopped())throw fail('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503);}
  return async function pulseCrmRoutes(req,res,{url,demoRequest=false}){
    if(url.pathname!=='/api/pulse/crm'&&url.pathname!=='/api/pulse/crm/save')return false;
    running();
    const auth=session(req);if(!auth?.user)throw fail('먼저 로그인해 주세요.',401);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw fail('체험 화면에서는 쓸 수 없어요.',403);
    if(url.search)throw fail('CRM 주소를 확인해 주세요.');

    if(url.pathname==='/api/pulse/crm'){
      if(req.method!=='GET')throw fail('CRM 요청을 확인해 주세요.',405);
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw fail('CRM 조회 요청을 확인해 주세요.');
      send(res,200,service.list(auth.user));
      return true;
    }

    if(req.method!=='POST')throw fail('CRM 요청을 확인해 주세요.',405);
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw fail('회사 프로그램 화면에서 요청해 주세요.',403);
    const input=await body(req,SAVE_LIMIT);
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw fail('로그인 상태를 다시 확인해 주세요.',401);
    if(typeof latest.body?.csrfToken!=='string'||!latest.body.csrfToken||req.headers['x-csrf-token']!==latest.body.csrfToken)throw fail('회사 프로그램 화면에서 요청해 주세요.',403);

    const result=service.save(latest.user,input,{
      onCommit:res=>{audit(latest.user,'pulse-crm-saved',auditSubject(res.client?.clientKey||input?.clientKey));},
    });
    send(res,200,result);
    return true;
  };
}
