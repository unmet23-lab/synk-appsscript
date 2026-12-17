'use strict';
const http=require('node:http'),crypto=require('node:crypto');
const {requestSpec}=require('./account-requests.cjs');
const {accountResponseContract,missingAsset,purposeOnboarding,platformClient}=require('./account-response-contract.cjs');
const {TRAIL_OPERATIONS,trailSignInLost}=require('./trail-requests.cjs');
const {projectLibrary}=require('./library-access.cjs');
const MESSAGES={AUTH_CONFIG:'로그인 설정을 찾지 못해 로그인할 수 없어요. synk.im에서 PC 앱을 다시 받아 설치해 주세요.',AUTH_REQUIRED:'SYNK ID로 다시 로그인해 주세요.',AUTH_CANCELLED:'로그인을 취소했어요.',AUTH_TIMEOUT:'로그인 시간이 지났어요. 다시 시작해 주세요.',CALLBACK_UNAVAILABLE:'로그인 창과 연결하지 못했어요. 잠시 뒤 다시 해 주세요.',AUTH_FAILED:'로그인을 마치지 못했어요. 다시 해 주세요.',AUTH_CHANGED:'로그인 상태가 바뀌었어요.',SECURE_STORAGE_UNAVAILABLE:'이 PC의 암호화 저장소를 쓸 수 없어 로그인을 저장하지 못했어요.',NETWORK:'서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',INVALID_REQUEST:'요청을 처리하지 못했어요. 다시 해 주세요.',AUTH_SERVER_UNAVAILABLE:'로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.'};
MESSAGES.PLATFORM_AUTH_REQUIRED='SYNK Platform에서 로그인하면 이 앱도 같은 계정으로 연결돼요.';
MESSAGES.PLATFORM_ACCOUNT_MISMATCH='브라우저의 SYNK ID가 플랫폼 계정과 달라요. 브라우저의 SYNK ID에서 로그아웃한 뒤 플랫폼과 같은 계정으로 다시 로그인해 주세요.';
// The browser tab a sign-in ends in: one plain Korean page instead of bare text — no script, its one style allowed by hash.
const CALLBACK_STYLE='body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111113;color:#f4f2ed;font:17px/1.65 system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif}main{max-width:30rem;padding:2rem}.mark{margin:0 0 1.25rem;font-size:.78rem;font-weight:800;letter-spacing:.14em;color:#8f8b82}h1{margin:0 0 .75rem;font-size:1.9rem;line-height:1.3}p{margin:0;color:#cfcbc2}';
const CALLBACK_CSP=`default-src 'none'; style-src 'sha256-${crypto.createHash('sha256').update(CALLBACK_STYLE).digest('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const escapeHtml=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function callbackPage(code,text){return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SYNK ID</title><style>${CALLBACK_STYLE}</style></head><body><main><p class="mark">SYNK ID</p><h1>${code===200?'SYNK 앱으로 돌아가요':'로그인을 마치지 못했어요'}</h1><p>${escapeHtml(text)}</p></main></body></html>`;}
function fault(code,status,retryable=false){return Object.assign(new Error(MESSAGES[code]||'요청을 완료하지 못했어요.'),{code,status,retryable});}
function publicError(error){return {code:error.code||'AUTH_FAILED',message:MESSAGES[error.code]||'요청을 완료하지 못했어요.',retryable:!!error.retryable,...(error.status?{status:error.status}:{}),...missingAsset(error)};}
function createAuthService({config,store,openExternal,fetcher=globalThis.fetch,appVersion='0.1.0',device=null,now=Date.now,timeoutMs=12000,loginTimeoutMs=300000,onChange=()=>{}}){
  let status=config?'signed-out':'unconfigured',lastError=null,session=null,account=null,librarySource=null,pending=null,starting=null,epoch=0,accountLoadSequence=0,refreshing=null,initialized=false;
  const controllers=new Set();let platformBinding=null,confirmedBinding=null;
  // verifiedOwner is the SYNK ID this epoch last verified (renewingAccountId). onboarding is the platform entry's
  // visit-purpose state read with that verified account. onboardingClosed is the account whose completion this
  // epoch confirmed, so a read that started earlier and answers 'pending' cannot reopen the question.
  let verifiedOwner=null,onboarding=null,onboardingClosed=null;
  // The wire accountGeneration (company-entry-contract-v1 §7): one random UUID for each epoch, issued when first read.
  // It is no credential and never the numeric sessionGeneration. A same-account renewal stays in its epoch and keeps
  // it; a sign-out, a new sign-in, a confirmed rejection and a platform account change move the epoch and replace it.
  let issuedGeneration=null;
  const accountGeneration=()=>{if(issuedGeneration?.epoch!==epoch)issuedGeneration={epoch,id:crypto.randomUUID()};return issuedGeneration.id;};
  const bindingAllows=()=>!platformBinding||platformBinding.status==='signed-in'&&account?.synk_user_id===platformBinding.accountId;
  // Only the platform's own verified sign-in carries the visit-purpose state; restoring, failed and other clients' states never show it pending.
  const onboardingState=allowed=>allowed&&status==='signed-in'&&session?.verified===true&&!!account&&onboarding?.accountId===account.synk_user_id?{purpose:onboarding.purpose}:null;
  const snapshot=()=>{const allowed=bindingAllows();return {configured:!!config,status:platformBinding&&platformBinding.status!=='signed-in'?(platformBinding.status==='signed-out'?'signed-out':'restoring'):status,signedIn:allowed&&status==='signed-in'&&!!session,sessionGeneration:epoch,accountGeneration:accountGeneration(),secureStorage:store.available(),account:allowed&&account?{synk_user_id:account.synk_user_id,display_name:account.profile?.display_name||''}:null,learningSync:allowed&&status==='signed-in'&&session?.verified===true&&librarySource?.capabilities?.learningSync===true,library:projectLibrary(allowed&&status==='signed-in'&&session?.verified?librarySource:null,now()),...(platformClient(config)?{onboarding:onboardingState(allowed)}:{}),error:lastError};};
  function noteOnboarding(accountId,data){if(platformClient(config))onboarding={accountId,purpose:onboardingClosed===accountId?'none':purposeOnboarding(data)};}
  // A platform binding is only an account expectation. It carries no token and
  // cannot authorize a request; the normal OAuth/user/account checks still run.
  function bindPlatform(next){
    if(next!==null&&(!next||!['signed-in','signed-out','checking'].includes(next.status)||typeof next.generation!=='string'||next.generation.length>160||next.status==='signed-in'&&(typeof next.accountId!=='string'||!next.accountId||next.accountId.length>128)))throw fault('INVALID_REQUEST');
    const value=next===null?null:{status:next.status,accountId:next.status==='signed-in'?next.accountId:null,generation:next.generation};
    if(JSON.stringify(value)===JSON.stringify(platformBinding))return snapshot();
    // A transient metadata read error masks product access, but is not an
    // identity change. Finish/save any in-flight refresh-token rotation.
    const identityChanged=value?.status!=='checking'&&JSON.stringify(value)!==JSON.stringify(confirmedBinding);
    const interrupted=identityChanged&&(!!pending||!!starting);
    platformBinding=value;accountLoadSequence++;
    if(identityChanged){confirmedBinding=value;epoch++;closePending();for(const controller of controllers)controller.abort();starting=null;refreshing=null;}
    if(interrupted){status=session?.verified?'signed-in':session?'restoring':'signed-out';lastError=null;}
    emit();return {...snapshot(),interrupted};
  }
  function emit(){onChange(snapshot());}
  function check(expected){if(expected!==epoch)throw fault('AUTH_CHANGED');}
  async function json(url,options={},maxBytes=33554432,waitMs=timeoutMs){
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),waitMs);controllers.add(abort);
    try{const response=await fetcher(url,{...options,signal:abort.signal,redirect:'error',credentials:'omit',cache:'no-store'});let size=0;const chunks=[];
      if(response.body){for await(const chunk of response.body){size+=chunk.length;if(size>maxBytes){abort.abort();throw fault('AUTH_FAILED');}chunks.push(Buffer.from(chunk));}}
      let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{if(response.status===429||response.status>=500)data=null;else throw fault('AUTH_SERVER_UNAVAILABLE',response.status,true);}
      return {response,data};
    }catch(error){if(error.code&&MESSAGES[error.code])throw error;throw fault('NETWORK',undefined,true);}finally{clearTimeout(timer);controllers.delete(abort);}
  }
  async function tokens(fields){const {response,data}=await json(config.supabaseUrl+'/auth/v1/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)},65536);
    if(!response.ok){if(response.status>=500||response.status===429)throw fault('AUTH_SERVER_UNAVAILABLE',response.status,true);throw fault('AUTH_REQUIRED',response.status);}
    if(typeof data.access_token!=='string'||data.access_token.length>16384||typeof data.refresh_token!=='string'||!data.refresh_token||data.refresh_token.length>16384||!Number.isFinite(data.expires_in)||data.expires_in<=0||data.expires_in>604800||data.token_type?.toLowerCase()!=='bearer')throw fault('AUTH_SERVER_UNAVAILABLE',response.status,true);
    return {accessToken:data.access_token,refreshToken:data.refresh_token,expiresAt:now()+data.expires_in*1000};
  }
  const headers=token=>({apikey:config.publishableKey,Authorization:'Bearer '+token,'X-SYNK-Product':config.product,'X-SYNK-Contract':'1','X-SYNK-App-Version':appVersion});
  // The suite's device ID (suite-session `suiteDevice`) goes to SYNK functions only, never to the identity server.
  const functionHeaders=token=>({...headers(token),...(typeof device==='string'&&device?{'X-SYNK-Device':device}:{})});
  async function verify(next,expectedSubject){
    const verified=await json(config.supabaseUrl+'/auth/v1/user',{headers:headers(next.accessToken)},65536);
    if(!verified.response.ok){if([401,403].includes(verified.response.status))throw fault('AUTH_REQUIRED',verified.response.status);throw fault('AUTH_SERVER_UNAVAILABLE',verified.response.status,true);}
    if(typeof verified.data?.id!=='string'||!verified.data.id)throw fault('AUTH_SERVER_UNAVAILABLE',verified.response.status,true);
    if(expectedSubject&&expectedSubject!==verified.data.id)throw fault('AUTH_REQUIRED',verified.response.status);
    const result=await json(config.accountApiUrl+'/functions/v1/synk-account',{headers:functionHeaders(next.accessToken)});
    if(!result.response.ok||result.data?.ok!==true||typeof result.data.account?.synk_user_id!=='string'){
      if([401,403].includes(result.response.status)||['SESSION_REVOKED','AUTH_REQUIRED','AUTH_SESSION_MISSING'].includes(result.data?.error?.code))throw fault('AUTH_REQUIRED',result.response.status);
      throw fault('AUTH_SERVER_UNAVAILABLE',result.response.status,true);
    }
    const expectedBinding=platformBinding?.status==='checking'?confirmedBinding:platformBinding;
    if(expectedBinding&&expectedBinding.status!=='signed-in')throw fault('AUTH_CHANGED');
    if(expectedBinding&&result.data.account.synk_user_id!==expectedBinding.accountId)throw fault('PLATFORM_ACCOUNT_MISMATCH');
    return {next:{...next,subject:verified.data.id,accountId:result.data.account.synk_user_id,currentSessionId:(result.data.sessions||[]).find(s=>s.current&&!s.revoked)?.id||null},account:result.data.account,librarySource:result.data};
  }
  async function install(next,expected,expectedSubject){
    check(expected);await store.save({refreshToken:next.refreshToken,subject:expectedSubject||null});check(expected);
    session={...next,subject:expectedSubject||null,verified:false};account=null;librarySource=null;status='restoring';lastError=null;emit();
    const verified=await verify(next,expectedSubject);check(expected);await store.save({refreshToken:verified.next.refreshToken,subject:verified.next.subject});check(expected);session={...verified.next,verified:true};account=verified.account;librarySource=verified.librarySource;
    verifiedOwner={accountId:account.synk_user_id,epoch:expected};noteOnboarding(account.synk_user_id,verified.librarySource);status='signed-in';lastError=null;emit();
  }
  function closePending(){if(!pending)return;clearTimeout(pending.timer);pending.server.close();pending.server.closeAllConnections?.();pending=null;}
  async function discard(code){epoch++;accountLoadSequence++;closePending();for(const c of controllers)c.abort();session=null;account=null;librarySource=null;verifiedOwner=null;onboarding=null;onboardingClosed=null;status=config?'signed-out':'unconfigured';lastError=code?publicError(fault(code)):null;emit();await store.clear();}
  // Main keeps an open PULSE window, its drafts and its storage while the SYNK ID it was opened for renews its token
  // in this same epoch, or waits to retry after a retryable failure (pulse-app.cjs getRenewingAccount). Only main reads
  // this. It is no credential and no renderer state: the public snapshot still says restoring or error, and nothing
  // new opens until the account is verified again. A sign-out, a new sign-in or a confirmed rejection (discard) and a
  // platform account change (bindPlatform) move the epoch first, so they never count as a renewal.
  function renewingAccountId(){
    if(!verifiedOwner||verifiedOwner.epoch!==epoch||!session||pending||starting)return null;
    if(platformBinding&&(platformBinding.status!=='signed-in'||platformBinding.accountId!==verifiedOwner.accountId))return null;
    return status==='restoring'||status==='error'&&lastError?.retryable===true?verifiedOwner.accountId:null;
  }
  async function refresh(){
    if(refreshing)return refreshing;
    const expected=epoch,old=session;
    if(!old?.refreshToken)throw fault('AUTH_REQUIRED');
    const promise=(async()=>{try{const next=await tokens({grant_type:'refresh_token',client_id:config.clientId,refresh_token:old.refreshToken});check(expected);await install(next,expected,old.subject);return session.accessToken;}catch(error){if(expected===epoch){if(!error.retryable)await discard(error.code==='SECURE_STORAGE_UNAVAILABLE'?error.code:'AUTH_REQUIRED');else{status='error';account=null;lastError=publicError(error);emit();}}throw error;}finally{if(refreshing===promise)refreshing=null;}})();
    refreshing=promise;return promise;
  }
  async function initialize(){if(initialized)return snapshot();initialized=true;if(!config)return snapshot();if(!store.available()){status='error';lastError=publicError(fault('SECURE_STORAGE_UNAVAILABLE'));emit();return snapshot();}
    const expected=epoch;status='restoring';emit();
    try{const saved=await store.load();check(expected);if(!saved){status='signed-out';emit();return snapshot();}session={...saved,accessToken:null,expiresAt:0};await refresh();}
    catch(error){if(expected===epoch){if(error.retryable){status='error';account=null;lastError=publicError(error);emit();}else await discard(error.code==='SECURE_STORAGE_UNAVAILABLE'?error.code:'AUTH_REQUIRED');}}
    return snapshot();
  }
  async function signIn(){if(!config)throw fault('AUTH_CONFIG');if(platformBinding&&platformBinding.status!=='signed-in')throw fault('PLATFORM_AUTH_REQUIRED');if(!store.available())throw fault('SECURE_STORAGE_UNAVAILABLE');
    if(starting?.expected===epoch)return starting.promise;if(pending)return snapshot();
    // discard changes the epoch synchronously, before waiting for encrypted storage.
    // Capture that transition now so later sign-out/cancel also fences preparation.
    const expected=epoch+1,operation={expected,promise:prepareSignIn(expected)};starting=operation;
    try{return await operation.promise;}finally{if(starting===operation)starting=null;}
  }
  async function prepareSignIn(expected){
    await discard();check(expected);const redirect=new URL(config.redirectUri),state=crypto.randomBytes(32).toString('base64url'),verifier=crypto.randomBytes(32).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url'),expiresAt=now()+loginTimeoutMs;
    const server=http.createServer({maxHeaderSize:8192},(req,res)=>{
      const reply=(code,text)=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':CALLBACK_CSP,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Connection':'close'});res.end(callbackPage(code,text));};
      if(!pending||pending.expected!==expected||pending.consumed)return reply(410,'이미 끝났거나 취소한 로그인이에요. SYNK 앱에서 다시 로그인해 주세요.');
      if(now()>expiresAt||now()<expiresAt-loginTimeoutMs){reply(410,'로그인 시간이 지났어요. SYNK 앱에서 다시 시작해 주세요.');void discard('AUTH_TIMEOUT');return;}
      if(req.method!=='GET'||req.headers.host!==redirect.host||req.socket.remoteAddress!=='127.0.0.1'||typeof req.url!=='string'||!req.url.startsWith(redirect.pathname+'?')||req.url.length>8192)return reply(400,'SYNK 앱이 연 로그인 주소가 아니에요. SYNK 앱에서 다시 로그인해 주세요.');
      const incoming=new URL(req.url,redirect.origin),params=incoming.searchParams;
      if(incoming.pathname!==redirect.pathname||incoming.hash||params.getAll('state').length!==1||params.get('state')!==state||[...params.keys()].some(k=>!['state','code','error','error_description'].includes(k))||params.has('code')===params.has('error')||params.getAll('code').length>1||params.getAll('error').length>1)return reply(400,'로그인 요청을 확인하지 못했어요. SYNK 앱에서 다시 로그인해 주세요.');
      const code=params.get('code');if(code&&code.length>4096||!code&&!params.get('error'))return reply(400,'로그인 코드를 확인하지 못했어요. SYNK 앱에서 다시 로그인해 주세요.');
      pending.consumed=true;reply(200,'로그인 정보를 SYNK 앱에 넘겼어요. 앱 창이 보이지 않으면 SYNK 앱 아이콘을 눌러 주세요. 이 탭은 닫아도 돼요.');server.close();
      if(params.has('error')){void discard(params.get('error')==='access_denied'?'AUTH_CANCELLED':'AUTH_FAILED');return;}
      void (async()=>{try{const next=await tokens({grant_type:'authorization_code',client_id:config.clientId,redirect_uri:config.redirectUri,code,code_verifier:verifier});check(expected);if(now()>expiresAt)throw fault('AUTH_TIMEOUT');await install(next,expected);closePending();}catch(error){if(expected===epoch){if(error.retryable){closePending();status='error';account=null;lastError=publicError(error);emit();}else await discard(error.code||'AUTH_FAILED');}}})();
    });
    server.maxHeadersCount=20;server.requestTimeout=5000;server.headersTimeout=5000;server.on('clientError',(_error,socket)=>socket.destroy());
    pending={server,expected,consumed:false,timer:setTimeout(()=>{void discard('AUTH_TIMEOUT');},loginTimeoutMs)};
    try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port:Number(redirect.port),exclusive:true},resolve);});check(expected);status='signing-in';lastError=null;emit();
      const url=new URL(config.supabaseUrl+'/auth/v1/oauth/authorize');url.search=new URLSearchParams({response_type:'code',client_id:config.clientId,redirect_uri:config.redirectUri,state,code_challenge:challenge,code_challenge_method:'S256',scope:'openid email profile'});await openExternal(url.href);check(expected);return snapshot();
    }catch(error){if(expected===epoch)await discard(error.code==='EADDRINUSE'?'CALLBACK_UNAVAILABLE':'AUTH_FAILED');throw fault(error.code==='EADDRINUSE'?'CALLBACK_UNAVAILABLE':'AUTH_FAILED');}
  }
  function requireBindingAccess(){if(platformBinding?.status==='checking')throw fault('AUTH_SERVER_UNAVAILABLE',undefined,true);if(platformBinding&&(platformBinding.status!=='signed-in'||session?.verified&&session.accountId!==platformBinding.accountId))throw fault('AUTH_CHANGED');}
  async function resolveAccessToken(){requireBindingAccess();if(!session)throw fault('AUTH_REQUIRED');if(session.expiresAt<=now()+30000)return refresh();
    if(!session.verified){if(refreshing)return refreshing;const expected=epoch,next=session;
      const promise=(async()=>{try{await install(next,expected,next.subject);return session.accessToken;}catch(error){if(expected===epoch){if(error.retryable){status='error';lastError=publicError(error);emit();}else await discard('AUTH_REQUIRED');}throw error;}finally{if(refreshing===promise)refreshing=null;}})();refreshing=promise;return promise;
    }return session.accessToken;
  }
  async function getAccessToken(){const expected=epoch,token=await resolveAccessToken();check(expected);requireBindingAccess();return token;}
  async function signOut(){const old=session;let localError;try{await discard();}catch(error){localError=error;}
    let refreshRevoked=!old,serverSessionRevoked=!old;
    if(old?.refreshToken){let token=old.accessToken;try{if(old.expiresAt<=now()+5000)token=(await tokens({grant_type:'refresh_token',client_id:config.clientId,refresh_token:old.refreshToken})).accessToken;}catch{token=null;}
      if(token){if(old.currentSessionId){try{const result=await json(config.accountApiUrl+'/functions/v1/synk-account',{method:'POST',headers:{...functionHeaders(token),'Content-Type':'application/json'},body:JSON.stringify({action:'revoke-session',session_id:old.currentSessionId})});serverSessionRevoked=result.response.ok&&result.data.ok===true||result.response.status===404;
          // The central server already logs out this exact current provider session
          // after committing the SYNK fence. Preserve its confirmation instead of
          // retrying with a token whose Auth session has just been removed.
          refreshRevoked=result.response.ok&&result.data.ok===true&&result.data.current===true&&result.data.refreshRevoked===true;
        }catch{}}
        if(!refreshRevoked)try{const response=await fetcher(config.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:headers(token),redirect:'error',signal:AbortSignal.timeout(timeoutMs)});refreshRevoked=response.ok||response.status===404||serverSessionRevoked&&response.status===401;}catch{}
      }
    }
    return {ok:!localError,status:snapshot(),serverRevoked:serverSessionRevoked&&refreshRevoked,serverSessionRevoked,refreshRevoked,...(localError?{error:publicError(fault('AUTH_FAILED'))}:{})};
  }
  // The entry portal's visit-purpose question ends once (SYNK-talk lib/synk-account-purpose-onboarding.js). The record
  // belongs to the verified SYNK ID the question was shown to (expectedAccountId, never sent). A sign-out or another
  // account before the answer is AUTH_CHANGED and writes nothing for the new one, while a token renewal of that same
  // account carries on. A failure keeps its own code and is never reported as success. It clears neither this
  // sign-in nor the library, except the server's session rejection, which is handled as for every other request.
  async function completePurposeOnboarding(params){
    let expected;
    try{
      const contract=accountResponseContract('completePurposeOnboarding',params,config,fault),spec=requestSpec('completePurposeOnboarding',params,appVersion,config?.product,config?.clientKey),owner=spec.expectedAccountId;
      expected=epoch;
      // Another SYNK ID verified in this sign-in is an account change, decided before any token is read or renewed:
      // that account's renewal and its failures are not this answer's.
      if(verifiedOwner?.epoch===epoch&&verifiedOwner.accountId!==owner)throw fault('AUTH_CHANGED');
      // The verified token of that same account, after any renewal this request had to wait for.
      const ownerToken=()=>{check(expected);requireBindingAccess();if(!session?.verified)throw fault('AUTH_SERVER_UNAVAILABLE',undefined,true);if(session.accountId!==owner)throw fault('AUTH_CHANGED');return session.accessToken;};
      const send=token=>json(config.accountApiUrl+'/functions/v1/'+spec.path,{method:spec.method,headers:{...functionHeaders(token),'Content-Type':'application/json'},body:JSON.stringify(spec.body)},contract.maxBytes);
      await getAccessToken();let token=ownerToken(),result=await send(token);check(expected);requireBindingAccess();
      if(contract.shouldRefresh(result)){if(session?.accessToken===token)await refresh();else await getAccessToken();token=ownerToken();result=await send(token);check(expected);requireBindingAccess();}
      const decoded=contract.decode(result,owner);
      if(decoded.kind==='error'){
        // As for every request, an older token's rejection cannot close the replacement token's session.
        if(decoded.discard){if(session?.accessToken!==token)throw fault('AUTH_CHANGED');await discard('AUTH_REQUIRED');}
        return decoded.data;
      }
      onboardingClosed=owner;
      if(onboarding?.accountId===owner&&onboarding.purpose!=='none'){onboarding={accountId:owner,purpose:'none'};emit();}
      return decoded.data;
    }catch(error){
      // A sign-out or another sign-in aborts the request in flight; that transport failure is the account change.
      if(expected!==undefined&&expected!==epoch&&error.retryable)return {ok:false,error:publicError(fault('AUTH_CHANGED'))};
      return {ok:false,error:publicError(error)};
    }
  }
  async function accountRequest(operation,params){if(operation==='completePurposeOnboarding')return completePurposeOnboarding(params);let spec,loadSequence,requestEpoch,requestToken,requestOwner;
    // This account renewed its token while an Atlas record-path request was away. The request keeps its own answer then: the
    // device drops the events a 409 names, keeps the rest, and sends again what was lost on the way. verifiedOwner is the SYNK ID
    // last verified in this sign-in; it stays while a renewal is checked or waits to retry, and callers hold the epoch.
    const renewedTrail=()=>TRAIL_OPERATIONS.includes(operation)&&verifiedOwner?.accountId===requestOwner;
    // A record-path request is the SYNK ID's that sent it. After a 401 it goes again only with a token verified for that same ID:
    // a renewal that verified another SYNK ID in this sign-in ends it as an account change, so a clear or a batch of this account
    // never reaches that account. It waits for a renewal still being checked instead of sending a token not yet verified, and
    // checks again right before it sends, with no wait in between, so a sign-out that lands after the renewal also ends it.
    const trailRetryToken=old=>session?.accessToken===old?refresh():getAccessToken();
    const trailRetryReady=(next,expected)=>{check(expected);requireBindingAccess();
      if(!session?.verified||session.accessToken!==next||session.accountId!==requestOwner)throw fault('AUTH_CHANGED');};
    try{const contract=accountResponseContract(operation,params,config,fault);spec=requestSpec(operation,params,appVersion,config?.product,config?.clientKey);const expected=epoch;requestEpoch=expected;if(operation==='load'){loadSequence=++accountLoadSequence;librarySource=null;emit();}let token=await getAccessToken();check(expected);const ownerId=account?.synk_user_id;requestOwner=verifiedOwner?.accountId;
      const send=t=>{requestToken=t;return json(config.accountApiUrl+'/functions/v1/'+spec.path,{method:spec.method||(spec.body===undefined?'GET':'POST'),headers:{...functionHeaders(t),...(spec.contractVer?{'X-Contract-Ver':spec.contractVer}:{}),...(spec.body===undefined?{}:{'Content-Type':'application/json'})},...(spec.body===undefined?{}:{body:JSON.stringify(spec.body)})},contract.maxBytes,spec.timeoutMs||timeoutMs);};
      let result=await send(token);check(expected);requireBindingAccess();if(contract.shouldRefresh(result)){if(TRAIL_OPERATIONS.includes(operation)){token=await trailRetryToken(token);trailRetryReady(token,expected);}else{if(session.accessToken===token)token=await refresh();else token=session.accessToken;check(expected);requireBindingAccess();}result=await send(token);check(expected);requireBindingAccess();}
      const decoded=contract.decode(result,ownerId);
      if(decoded.kind==='classroom')return decoded.data;
      if(decoded.kind==='error'){
        if(session?.accessToken!==token){
          if(!renewedTrail())throw fault('AUTH_CHANGED');
          // A lost sign-in is the old token's own and says nothing about the new one, so the device asks again.
          if(trailSignInLost(decoded.data.error))throw fault('NETWORK',undefined,true);
          return decoded.data;
        }
        if(decoded.discard)await discard('AUTH_REQUIRED');else if(loadSequence===accountLoadSequence){librarySource=null;emit();}
        return decoded.data;
      }
      const data=decoded.data;
      if(decoded.mismatch){await discard('AUTH_REQUIRED');return {ok:false,error:publicError(fault('AUTH_REQUIRED'))};}
      if(operation==='load'&&loadSequence===accountLoadSequence){
        if(typeof data.account?.synk_user_id!=='string'||data.account.synk_user_id!==ownerId){await discard('AUTH_REQUIRED');return {ok:false,error:publicError(fault('AUTH_REQUIRED'))};}
        // A same-account refresh temporarily clears identity while verifying its new token.
        // An older token's response must neither discard it nor replace the new verified rights.
        if(status==='signed-in'&&session?.verified&&session.accessToken===token){account=data.account;librarySource=data;noteOnboarding(data.account.synk_user_id,data);emit();}
      }
      // A saved name shows in the title bar at once; a full reload would empty the library meanwhile.
      if(operation==='updateProfile'||operation==='accountView'){
        if(typeof data.account?.synk_user_id!=='string'||data.account.synk_user_id!==ownerId){await discard('AUTH_REQUIRED');return {ok:false,error:publicError(fault('AUTH_REQUIRED'))};}
        if(status==='signed-in'&&session?.verified&&session.accessToken===token){account=data.account;if(librarySource)librarySource={...librarySource,account:data.account};if(operation==='accountView')noteOnboarding(data.account.synk_user_id,data);emit();}
      }
      if(operation==='revokeAll'||operation==='revokeSession'&&(data.current===true||data.currentRevoked===true))await discard();return data;
    }catch(error){
      // Token rotation can keep the same account epoch. A rejected old request
      // has no authority to clear the replacement token's verified library.
      if(requestEpoch===epoch&&requestToken&&session?.accessToken!==requestToken&&!renewedTrail())return {ok:false,error:publicError(fault('AUTH_CHANGED'))};
      // A 401 that did not come as the server's answer (a retryable fault) decides nothing about the sign-in, and the page ends its
      // sign-in for any 401 on this path. A renewal the identity server refused is not retryable and stays as it is.
      if(TRAIL_OPERATIONS.includes(operation)&&error.retryable&&error.status===401)return {ok:false,error:publicError(fault('NETWORK',undefined,true))};
      if(requestEpoch===epoch&&loadSequence===accountLoadSequence){librarySource=null;emit();}return {ok:false,error:publicError(error)};
    }
  }
  // The member's own sign-in facts for the platform's account screen: e-mail, a pending e-mail change,
  // sign-up date and linked providers, read from Auth with this app's token. The account server does not
  // return e-mail (C0 contract); the platform's OAuth consent already includes 「이메일 주소」.
  async function identity(){
    let requestEpoch,requestToken;
    try{
      if(config?.clientKey!=='platform')throw fault('INVALID_REQUEST');
      const expected=epoch;requestEpoch=expected;let token=await getAccessToken();check(expected);
      const send=t=>{requestToken=t;return json(config.supabaseUrl+'/auth/v1/user',{headers:headers(t)},65536);};
      let result=await send(token);check(expected);requireBindingAccess();
      if(result.response.status===401){token=session.accessToken===token?await refresh():session.accessToken;check(expected);requireBindingAccess();result=await send(token);check(expected);requireBindingAccess();}
      if(!result.response.ok||typeof result.data?.id!=='string'){if(session?.accessToken!==token)throw fault('AUTH_CHANGED');if([401,403].includes(result.response.status)){await discard('AUTH_REQUIRED');throw fault('AUTH_REQUIRED',result.response.status);}throw fault('AUTH_SERVER_UNAVAILABLE',result.response.status,true);}
      if(!session?.verified||result.data.id!==session.subject){await discard('AUTH_REQUIRED');throw fault('AUTH_REQUIRED');}
      const email=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+$/.test(value)?value:null,instant=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;
      const identities=(Array.isArray(result.data.identities)?result.data.identities:[]).filter(row=>typeof row?.provider==='string'&&/^[a-z0-9_-]{1,32}$/.test(row.provider)).slice(0,10)
        .map(row=>({provider:row.provider,email:email(row.identity_data?.email)??email(row.email),createdAt:instant(row.created_at)}));
      return {ok:true,accountId:session.accountId,email:email(result.data.email),newEmail:email(result.data.new_email),createdAt:instant(result.data.created_at),identities};
    }catch(error){
      if(requestEpoch===epoch&&requestToken&&session?.accessToken!==requestToken&&error.code!=='AUTH_REQUIRED')return {ok:false,error:publicError(fault('AUTH_CHANGED'))};
      return {ok:false,error:publicError(error)};
    }
  }
  return {status:snapshot,initialize,signIn,bindPlatform,identity,cancel:async()=>{if(pending||starting?.expected===epoch)await discard('AUTH_CANCELLED');return snapshot();},signOut,accountRequest,getAccessToken,renewingAccountId,accountGeneration,dispose:()=>{epoch++;accountLoadSequence++;closePending();for(const c of controllers)c.abort();session=null;account=null;librarySource=null;verifiedOwner=null;onboarding=null;onboardingClosed=null;}};
}
module.exports={createAuthService,publicError};
