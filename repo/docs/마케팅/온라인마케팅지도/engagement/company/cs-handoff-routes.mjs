import {createHash,timingSafeEqual} from 'node:crypto';

// 공개 핸드오프 주소(SYNK 홈페이지 출처만)와 관리자 · 아침 점검용 고객응대 주소.
const PUBLIC=new Map([
  ['/api/public/handoff','create'],
  ['/api/public/handoff/preview','preview'],
  ['/api/public/handoff/redeem','redeem'],
  ['/api/public/handoff/withdraw','withdraw'],
]);
const STAFF=new Set(['/api/cs-triage/overdue','/api/cs-triage/summary','/api/consent-ledger','/api/consent-ledger/withdraw']);
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status});
const digest=value=>createHash('sha256').update(String(value)).digest();

// 마케팅 추적이 꺼져 있어도(allowOrigin false) 공식 SYNK 홈페이지 · 이 서버 자신의 출처에서 온 핸드오프 요청은 받는다.
export const OFFICIAL_HANDOFF_ORIGINS=Object.freeze(['https://synk.im','https://www.synk.im']);

export function createCsHandoffRoutes({handoff,csTriage,tracking,body,send,origin='',clientAddress=()=>'',overdueToken=()=>process.env.SYNK_CS_OVERDUE_TOKEN||'',isStopped=()=>false,audit=()=>{},session=null,officialOrigins=OFFICIAL_HANDOFF_ORIGINS,resolveCustomerKey=null,customerIdentity=null}){
  const tokenValue=typeof overdueToken==='function'?overdueToken:()=>overdueToken||'';
  const ownOrigin=(()=>{try{return origin?new URL(origin).origin:'';}catch{return '';}})();
  const official=new Set([...officialOrigins,...(ownOrigin?[ownOrigin]:[])]);
  const originAllowed=value=>typeof value==='string'&&(official.has(value)||!!tracking?.allowOrigin?.(value));
  function headers(res){res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');}
  function running(){if(isStopped())throw fail('UNAVAILABLE','지금은 요청을 받을 수 없습니다. 잠시 후 다시 시도해 주세요.',503);}
  function failure(res,error){
    const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<600?error.status:500;
    if(status===429)res.setHeader('Retry-After','60');
    send(res,status,{ok:false,error:status<500?String(error.message||'요청을 확인해 주세요.'):'잠시 후 다시 시도해 주세요.',code:status<500&&/^[A-Z0-9_]+$/.test(String(error?.code||''))?error.code:status<500?'INVALID':'UNAVAILABLE'});
  }
  async function publicRoutes(req,res,{url}){
    const action=PUBLIC.get(url.pathname);if(!action)return false;
    headers(res);
    try{
      running();
      const requestOrigin=req.headers.origin;
      if(!originAllowed(requestOrigin))throw fail('ORIGIN_FORBIDDEN','SYNK 홈페이지에서 요청해 주세요.',403);
      res.setHeader('Access-Control-Allow-Origin',requestOrigin);res.setHeader('Vary','Origin');
      if(url.searchParams.get('demo')==='1'||req.headers['x-synk-demo']==='1')throw fail('DEMO_FORBIDDEN','실제 기능 주소를 확인해 주세요.',403);
      if(url.search)throw fail('INVALID','요청 주소를 확인해 주세요.');
      if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Cache-Control':'no-store'});res.end();return true;}
      if(req.method!=='POST')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail('UNSUPPORTED_MEDIA_TYPE','JSON으로 보내 주세요.',415);
      req.headers['content-type']=req.headers['content-type'].toLowerCase();
      // 본문을 읽기 전에 센다(너무 큰 본문 · 깨진 JSON 도배도 요청 제한에 들어간다).
      const client=clientAddress(req);
      handoff.checkRate(client);
      const input=await body(req,{maxBytes:16000,maxChars:16000});running();
      if(!input||typeof input!=='object'||Array.isArray(input))throw fail('INVALID','요청 내용을 확인해 주세요.');
      // 만들기(create)에서 로그인한 고객 세션이 있으면 서버가 확인한 고객 값(verifiedCustomerKey)을 넘긴다. 비로그인 요청은 그대로 null(무로그인 흐름 유지).
      let verifiedCustomerKey=null;
      if(action==='create'&&typeof resolveCustomerKey==='function'){
        try{const value=await resolveCustomerKey(req);verifiedCustomerKey=typeof value==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(value)?value:null;}catch{verifiedCustomerKey=null;}
        running();
      }
      const context={origin:requestOrigin,client,rateChecked:true,...(verifiedCustomerKey?{verifiedCustomerKey}:{})};
      const result=handoff[action](input,context);
      send(res,action==='create'&&!result.duplicate?201:200,result);
    }catch(error){failure(res,error);}
    return true;
  }
  // 아침 점검 스크립트는 로그인하지 않으므로 운영 전용 Bearer 값으로만 미응답 목록을 읽는다.
  function bearerAllowed(req){
    const expected=String(tokenValue()||'');if(expected.length<16)return false;
    const match=/^Bearer ([A-Za-z0-9._~+/=-]{16,512})$/.exec(req.headers.authorization||'');
    return !!match&&timingSafeEqual(digest(match[1]),digest(expected));
  }
  const isAdmin=user=>user?.active!==false&&user?.role==='admin';
  async function staffRoutes(req,res,{url,auth=null,user=auth?.user,demoRequest=false}){
    if(!STAFF.has(url.pathname))return false;
    headers(res);
    try{
      running();
      // 데모 화면에서는 실제 장부 · 미응답 목록을 읽지도 바꾸지도 못한다(4개 주소 모두 가장 먼저 본다).
      if(demoRequest||req.headers['x-synk-demo']==='1'||url.searchParams.get('demo')==='1')throw fail('DEMO_FORBIDDEN','데모 화면에서는 볼 수 없습니다.',403);
      if(url.pathname==='/api/cs-triage/overdue'){
        if(req.method!=='GET')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);
        if(!isAdmin(user)&&!bearerAllowed(req))throw fail('CS_AUTH_REQUIRED','관리자 로그인이나 운영 확인 값이 필요합니다.',user?403:401);
        send(res,200,csTriage.listOverdue());return true;
      }
      if(!user)throw fail('CS_AUTH_REQUIRED','먼저 로그인해 주세요.',401);
      if(!isAdmin(user))throw fail('CS_FORBIDDEN','관리자만 볼 수 있습니다.',403);
      if(url.pathname==='/api/cs-triage/summary'){if(req.method!=='GET')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);send(res,200,csTriage.summary(user));return true;}
      if(url.pathname==='/api/consent-ledger'){if(req.method!=='GET')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);send(res,200,handoff.listLedger(user));return true;}
      if(req.method!=='POST')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);
      if(req.headers.origin!==origin||typeof auth?.body?.csrfToken!=='string'||req.headers['x-csrf-token']!==auth.body.csrfToken)throw fail('CSRF_FORBIDDEN','회사 프로그램 화면에서 요청해 주세요.',403);
      const input=await body(req,{maxBytes:4000,maxChars:4000});running();
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['consentId','reason','cascadeCustomer'].includes(key))
        ||(input.cascadeCustomer!==undefined&&typeof input.cascadeCustomer!=='boolean'))throw fail('INVALID','요청 내용을 확인해 주세요.');
      // 본문을 기다리는 동안 로그아웃 · 역할 변경이 있었으면 멈춘다(같은 세션 · 같은 사람 · 아직 관리자).
      let actor=user;
      if(typeof session==='function'){
        const latest=session(req);
        if(!latest||latest.hash!==auth?.hash||latest.user?.id!==user.id)throw fail('CS_AUTH_REQUIRED','로그인 상태를 다시 확인해 주세요.',401);
        if(!isAdmin(latest.user))throw fail('CS_FORBIDDEN','관리자만 철회할 수 있습니다.',403);
        actor=latest.user;
      }
      const result=handoff.withdrawByStaff(actor,input.consentId,input.reason,{cascadeCustomer:input.cascadeCustomer===true});
      try{audit(actor,'consent-withdraw',input.consentId);}catch{}
      send(res,200,result);
    }catch(error){failure(res,error);}
    return true;
  }
  // 로그인한 고객 세션 쿠키(Path=/api/customer)와 CSRF를 검증해 서버가 확인한 고객 키(verifiedCustomerKey)로 핸드오프를 만든다.
  async function customerRoutes(req,res,{url}){
    if(url.pathname!=='/api/customer/handoff')return false;
    headers(res);
    try{
      running();
      if(url.searchParams.get('demo')==='1'||req.headers['x-synk-demo']==='1')throw fail('DEMO_FORBIDDEN','실제 기능 주소를 확인해 주세요.',403);
      if(url.search)throw fail('INVALID','요청 주소를 확인해 주세요.');
      if(req.method!=='POST')throw fail('METHOD_NOT_ALLOWED','요청 방식을 확인해 주세요.',405);
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail('UNSUPPORTED_MEDIA_TYPE','JSON으로 보내 주세요.',415);
      req.headers['content-type']=req.headers['content-type'].toLowerCase();
      if(!ownOrigin||req.headers.origin!==ownOrigin)throw fail('CUSTOMER_ORIGIN','고객 로그인 화면에서 요청해 주세요.',403);
      if(!customerIdentity||typeof customerIdentity.authenticate!=='function'||typeof customerIdentity.requireCsrf!=='function')throw fail('CUSTOMER_NOT_CONFIGURED','고객 로그인이 준비되지 않았습니다.',503);
      const client=clientAddress(req);
      handoff.checkRate(client);
      const auth=await customerIdentity.authenticate(req);running();
      customerIdentity.requireCsrf(req,auth);
      const input=await body(req,{maxBytes:16000,maxChars:16000});running();
      if(typeof customerIdentity.isCurrent==='function'&&!customerIdentity.isCurrent(auth))throw fail('CUSTOMER_IDENTITY_REJECTED','SYNK ID로 다시 로그인해 주세요.',401);
      if(!input||typeof input!=='object'||Array.isArray(input))throw fail('INVALID','요청 내용을 확인해 주세요.');
      const rawId=typeof auth?.user?.id==='string'?auth.user.id.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,128):'';
      if(!/^[A-Za-z0-9_-]{8,128}$/.test(rawId))throw fail('CUSTOMER_IDENTITY_REJECTED','SYNK ID로 다시 로그인해 주세요.',401);
      const result=handoff.create(input,{origin:ownOrigin,client,rateChecked:true,verifiedCustomerKey:rawId});
      send(res,!result.duplicate?201:200,result);
    }catch(error){failure(res,error);}
    return true;
  }
  return {publicRoutes,customerRoutes,staffRoutes};
}
