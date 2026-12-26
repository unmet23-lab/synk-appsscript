// 솔리오 디자인부 공동 템플릿 HTTP 길(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md 5절, COLLECTED.md).
// 1) 관리자 큐레이션(워크스페이스 브라우저 전용): GET /api/collected/design/curation,
//    POST /api/collected/design/curation/{save,toggle,reorder,delete,restore,purge,purge-exclusions}.
//    관리자 세션 · 체험 차단 · 쿼리 거절. POST는 Origin + X-CSRF-Token + Sec-Fetch-Site: same-origin, 본문을 읽은 뒤 세션 · CSRF를 다시 본다.
//    판을 올린 자동화 세션(pusher)은 GET · POST 모두 403이다(service가 같은 트랜잭션에서 본다).
// 2) PC 수집 도구 선조회: GET /api/collected/design/exclusions(pusher 세션도 읽는다, 관리자 로그인 필수, 본문 · 쿼리 금지).
// 3) 솔리오 PC 앱 고객 읽기: GET /api/native/solio/design-templates — PC 앱 Bearer(createNativeBearerIdentity), 쿠키 403, 쿼리 · 본문 금지,
//    주소 · 계정마다 분당 60회, SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT=1이면 이용권 확인 실패 시 막는다(fail-closed), 정책별 ETag와 RFC 9110 약한 비교 304.
// server.mjs는 이 길을 collectedRoutes보다 먼저 부른다(collected-routes.mjs도 이 접두사를 넘긴다).
import {createAttemptLimiter,createClientAddress} from './request-security.mjs';
import {isEntryFault} from './entry-destinations.mjs';
import {collectedError} from './collected.mjs';
import {designPolicyEtag} from './design-templates.mjs';

export const DESIGN_CURATION_PATH='/api/collected/design/curation';
export const DESIGN_EXCLUSIONS_PATH='/api/collected/design/exclusions';
export const DESIGN_TEMPLATES_NATIVE_PATH='/api/native/solio/design-templates';
export const DESIGN_ENTITLEMENT_ENV='SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT';
const ACTIONS=Object.freeze({save:'save',toggle:'toggle',reorder:'reorder',delete:'remove',restore:'restore',purge:'purge','purge-exclusions':'purgeExclusions'});
const ACTION_PATH=/^\/api\/collected\/design\/curation\/([a-z-]+)$/;
// 오류 답에 함께 싣는 칸(화면이 부족한 칸 강조 · 용량 안내에 쓴다)
const EXTRA_FIELDS=['missingFields','field','itemBytes','maxItemBytes','catalogBytes','maxCatalogBytes'];
const BODY_LIMIT={maxBytes:64*1024,maxChars:64*1024};

export const isDesignTemplatesPath=path=>path===DESIGN_CURATION_PATH||path.startsWith(DESIGN_CURATION_PATH+'/')||path===DESIGN_EXCLUSIONS_PATH||path.startsWith(DESIGN_EXCLUSIONS_PATH+'/')||path===DESIGN_TEMPLATES_NATIVE_PATH;

// If-None-Match가 지금 ETag와 맞는지(RFC 9110 8.8.3 · 13.1.2 약한 비교). 앞뒤 빈칸을 뺀 전체가 *일 때만 와일드카드다.
// 그 밖에는 따옴표 경계를 지키는 entity-tag 목록으로 읽는다: 따옴표 안의 쉼표 · *는 태그 본문이고, 문법이 틀리면 맞지 않는다고 본다.
// 태그 본문은 RFC 9110 etagc(%x21 / %x23-7E / obs-text)만 받는다 — 빈칸 · 탭 · 제어 문자가 든 태그는 문법 오류다(GPT 6.2 SOL MAX GC1).
export function ifNoneMatchHits(header,etag){
  if(typeof header!=='string'||typeof etag!=='string')return false;
  const value=header.trim();
  if(value==='*')return true;
  const scanner=/(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"/y;
  let at=0,hit=false;
  const skip=()=>{while(at<value.length&&(value[at]===' '||value[at]==='\t'))at++;};
  while(at<value.length){
    skip();
    if(value[at]===','){at++;continue;}
    if(at>=value.length)break;
    scanner.lastIndex=at;
    const found=scanner.exec(value);
    if(!found)return false;
    if(found[0].replace(/^W\//,'')===etag)hit=true;
    at=scanner.lastIndex;
    skip();
    if(at<value.length&&value[at]!==',')return false;
  }
  return hit;
}

class NativeFault extends Error{constructor(status,code,retryable=false,headers={}){super(code);this.status=status;this.code=code;this.retryable=retryable;this.headers=headers;}}
// headers: 오류 답에 함께 싣는 머리말(405의 Allow: GET, RFC 9110 15.5.6)
const nativeFault=(status,code,retryable=false,headers={})=>new NativeFault(status,code,retryable,headers);

export function createDesignTemplatesRoutes({service,body,send,session,origin,isStopped=()=>false,identity=null,clientAddress=createClientAddress(),
  env=process.env,canAccessCatalog=null,now=()=>Date.now(),limits={},accessTimeoutMs=10_000}){
  const running=()=>{if(isStopped())throw collectedError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_COLLECTED_STOPPING');};
  const hasBody=req=>Boolean(req.headers['transfer-encoding'])||Number(req.headers['content-length']||0)>0;
  function adminOf(auth){
    if(!auth?.user)throw collectedError('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(auth.user.role!=='admin')throw collectedError('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
    return auth.user;
  }
  function sameOrigin(req,auth){
    const token=auth.body?.csrfToken;
    if(typeof origin!=='string'||!origin||req.headers.origin!==origin||typeof token!=='string'||!token||req.headers['x-csrf-token']!==token)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
    // 브라우저만 스스로 붙이는 머리말이다. PC 수집 도구(Node fetch)는 어느 세션으로도 큐레이션을 쓰지 못한다.
    if(req.headers['sec-fetch-site']!=='same-origin')throw collectedError('공동 템플릿은 회사 프로그램 화면에서 다뤄 주세요.',403,'SYNK_COLLECTED_BROWSER');
  }
  function sessionStill(req,auth){
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw collectedError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(typeof latest.body?.csrfToken!=='string'||req.headers['x-csrf-token']!==latest.body.csrfToken)throw collectedError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_COLLECTED_CSRF');
    return {user:adminOf(latest),latestCtx:{session:latest.hash,expiresAt:latest.expiresAt}};
  }

  async function collectedPath(req,res,url,demoRequest){
    const path=url.pathname;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw collectedError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_COLLECTED_DEMO');
    if(url.search)throw collectedError('수집 자료 주소를 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');
    const ctx={session:auth.hash,expiresAt:auth.expiresAt};
    const noBody=()=>{if(hasBody(req))throw collectedError('수집 자료 조회 요청을 확인해 주세요.',400,'SYNK_COLLECTED_INVALID');};
    if(path===DESIGN_EXCLUSIONS_PATH){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.exclusions(auth.user,ctx));return;
    }
    if(path===DESIGN_CURATION_PATH){
      if(req.method!=='GET')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
      noBody();send(res,200,service.curation(auth.user,ctx));return;
    }
    const action=ACTION_PATH.exec(path)?.[1];
    if(!action||!Object.hasOwn(ACTIONS,action))throw collectedError('수집 자료 주소를 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');
    if(req.method!=='POST')throw collectedError('수집 자료 요청을 확인해 주세요.',405,'SYNK_COLLECTED_METHOD');
    sameOrigin(req,auth);
    const input=await body(req,BODY_LIMIT);
    running();
    const {user,latestCtx}=sessionStill(req,auth);
    send(res,200,service[ACTIONS[action]](user,input,latestCtx));
  }

  // 솔리오 PC 앱 길. 응답은 이 길이 직접 쓴다(Cache-Control: private, no-cache와 ETag를 싣기 위해).
  const perMinute=limits.perMinute??60;
  const byAddress=createAttemptLimiter({limit:perMinute,windowMs:60_000,maxEntries:5000,now});
  const byAccount=createAttemptLimiter({limit:perMinute,windowMs:60_000,maxEntries:5000,now});
  const reserve=(limiter,key)=>{try{limiter.reserve(key);}catch(error){if(error?.status===429)throw nativeFault(429,'RATE_LIMITED',true);throw error;}};
  const baseHeaders={'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Authorization'};
  function nativeAnswer(res,status,payload,headers={}){
    if(res.headersSent||res.writableEnded)return;
    const raw=status===304?null:Buffer.from(JSON.stringify(payload));
    res.writeHead(status,{...baseHeaders,'Cache-Control':'no-store',...headers,...(raw?{'Content-Length':String(raw.length)}:{})});
    res.end(raw&&res.req?.method!=='HEAD'?raw:undefined);
  }
  async function nativePath(req,res,url){
    try{
      if(isStopped())throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      if(req.method!=='GET')throw nativeFault(405,'METHOD_NOT_ALLOWED',false,{Allow:'GET'});
      if(req.headers.cookie!==undefined)throw nativeFault(403,'COOKIE_REJECTED');
      if(url.search)throw nativeFault(400,'INVALID_INPUT');
      if(hasBody(req))throw nativeFault(400,'INVALID_INPUT');
      reserve(byAddress,clientAddress(req));
      if(typeof identity!=='function')throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      let account;
      try{account=await identity(req);}catch(error){if(isEntryFault(error))throw nativeFault(error.status,error.code,error.retryable===true);throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);}
      if(typeof account!=='string'||!account)throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      reserve(byAccount,'account:'+account.toLowerCase());
      // 이용권 정책: 스위치가 켜지면 훅이 없거나 실패해도 막는다(fail-closed). 꺼져 있으면 훅이 있을 때만 그 답을 따른다.
      const mode=String(env?.[DESIGN_ENTITLEMENT_ENV]??'').trim()==='1'?'entitlement':'open';
      if(mode==='entitlement'&&typeof canAccessCatalog!=='function')throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      if(typeof canAccessCatalog==='function'){
        // 훅이 답하지 않으면(멈춘 Promise) 요청을 붙잡지 않고 accessTimeoutMs(기본 10초) 뒤 503으로 끝낸다(GPT 6.2 SOL MAX GC2)
        let allowed,timer;
        const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('entitlement timeout')),accessTimeoutMs);timer.unref?.();});
        try{allowed=await Promise.race([Promise.resolve().then(()=>canAccessCatalog(account)),timeout]);}
        catch{throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);}
        finally{clearTimeout(timer);}
        if(allowed!==true)throw nativeFault(403,'ENTITLEMENT_REQUIRED');
      }
      if(isStopped())throw nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      const catalog=service.customerCatalog();
      const etag=designPolicyEtag(mode,catalog.catalogRevision,catalog.hash);
      const headers={'Cache-Control':'private, no-cache',ETag:etag};
      if(ifNoneMatchHits(req.headers['if-none-match'],etag)){nativeAnswer(res,304,null,headers);return;}
      nativeAnswer(res,200,{version:1,accessMode:mode,catalogRevision:catalog.catalogRevision,updatedAt:catalog.updatedAt,templates:catalog.templates},headers);
    }catch(error){
      const safe=error instanceof NativeFault?error:nativeFault(503,'TEMPORARY_UNAVAILABLE',true);
      nativeAnswer(res,safe.status,{error:{code:safe.code,retryable:safe.retryable}},{...safe.headers,...(safe.status===429?{'Retry-After':'60'}:{})});
    }
  }

  return async function designTemplatesRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(!isDesignTemplatesPath(path))return false;
    if(path===DESIGN_TEMPLATES_NATIVE_PATH){await nativePath(req,res,url);return true;}
    try{await collectedPath(req,res,url,demoRequest);}
    catch(error){
      // 우리 오류(SYNK_ 코드 · 4xx)는 부족한 칸 · 용량 같은 덧붙임과 함께 답한다. 그 밖은 서버 공통 처리로 넘긴다.
      if(Number.isInteger(error?.status)&&error.status>=400&&error.status<500&&/^SYNK_[A-Z0-9_]+$/.test(String(error.code||''))&&!res.headersSent){
        const extra=Object.fromEntries(EXTRA_FIELDS.filter(key=>error[key]!==undefined).map(key=>[key,error[key]]));
        // 화면 api()는 details만 넘겨 주므로 field · missingFields를 details에도 싣는다(Fable r2 FA2).
        const details=Object.fromEntries(['field','missingFields'].filter(key=>error[key]!==undefined).map(key=>[key,error[key]]));
        send(res,error.status,{error:error.message,code:error.code,...extra,...(Object.keys(details).length?{details}:{})});
        return true;
      }
      throw error;
    }
    return true;
  };
}
