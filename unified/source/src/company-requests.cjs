'use strict';
const {redact}=require('./account-requests.cjs');
function createCompanyRequests({entry,clientId,session,auth}){
  return async function companyRequest(operation,params={}){
    const bad=()=>{throw Object.assign(new Error('회사 요청을 처리하지 못했어요. 다시 해 주세요.'),{code:'INVALID_REQUEST'});};
    try{if(clientId!=='messenger'||!params||typeof params!=='object'||Array.isArray(params))bad();
      const operations={status:[],challenge:['action','currentPassword','csrfToken','confirm'],exchange:['challenge','confirm'],renew:['csrfToken'],logout:['csrfToken']};
      if(typeof operation!=='string'||!Object.hasOwn(operations,operation))bad();
      const allowed=operations[operation];if(Object.keys(params).some(k=>!allowed.includes(k)))bad();
      const headers={Origin:new URL(entry).origin},body={};
      if(['challenge','renew','logout'].includes(operation)&&params.csrfToken!==undefined){if(typeof params.csrfToken!=='string'||params.csrfToken.length>2048||/[\r\n]/.test(params.csrfToken))bad();headers['X-CSRF-Token']=params.csrfToken;}
      if(operation==='challenge'){if(!['login','link','unlink'].includes(params.action))bad();body.action=params.action;if(params.confirm!==undefined)body.confirm=params.confirm===true;if(params.action!=='login'){if(typeof params.currentPassword!=='string'||!params.currentPassword||params.currentPassword.length>1024||!params.csrfToken||params.confirm!==true)bad();body.currentPassword=params.currentPassword;}}
      if(operation==='exchange'){if(typeof params.challenge!=='string'||!params.challenge||params.challenge.length>256||params.confirm!==true)bad();body.challenge=params.challenge;body.confirm=true;}
      if(['exchange','renew'].includes(operation))headers.Authorization='Bearer '+await auth.getAccessToken();
      const url=new URL(operation==='logout'?'/api/logout':'/api/synk-id/'+operation,entry).href;
      if(operation!=='status')headers['Content-Type']='application/json';
      // auth.current(있으면): 보내기 바로 앞에서 그 통이 아직 지금 계정의 것인지 본다. 토큰 받기와 보내기 사이(await)에 계정이 바뀌고 뷰가 닫히면 보내지 않는다
      // (Workspace 뷰, 4단계 GPT 엔진 검수 c GA4 · d GA1). 회사 입구처럼 주지 않는 곳은 그대로다
      if(typeof auth?.current==='function'&&auth.current()!==true)throw Object.assign(new Error('WORKSPACE_ACCOUNT_CHANGED'),{code:'WORKSPACE_ACCOUNT_CHANGED'});
      const response=await session.fetch(url,{method:operation==='status'?'GET':'POST',headers,credentials:'include',redirect:'error',signal:AbortSignal.timeout(12000),...(operation==='status'?{}:{body:JSON.stringify(body)})});
      const raw=await response.text();if(raw.length>1048576)bad();const data=JSON.parse(raw);
      if(!response.ok)return {ok:false,error:{code:typeof data.code==='string'&&/^[A-Z_]{1,80}$/.test(data.code)?data.code:'COMPANY_UNAVAILABLE',message:typeof data.error==='string'?data.error.slice(0,500):'회사 서버에 요청하지 못했어요. 잠시 뒤 다시 해 주세요.',status:response.status}};
      return redact(data);
    }catch(error){return {ok:false,error:{code:error.code||'COMPANY_UNAVAILABLE',message:'회사 서버에 요청하지 못했어요. 잠시 뒤 다시 해 주세요.'}};}
  };
}
module.exports={createCompanyRequests};
