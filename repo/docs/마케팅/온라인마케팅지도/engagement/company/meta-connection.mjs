import {canWriteChannel} from './organization.mjs';
import {createHash} from 'node:crypto';

// Only server-observed account identity and granted permissions become credentials.
// Instagram Login's user_id and app-scoped id are different identifiers.
// https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
// https://developers.facebook.com/docs/graph-api/reference/debug_token/
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status,metaSafe:true});
const graphId=value=>typeof value==='string'&&/^\d{1,50}$/.test(value)?value:null;
const string=(value,max=16000)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
const at=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
const epoch=value=>typeof value==='number'&&Number.isFinite(value)&&value>0&&value<253402300799?new Date(value*1000).toISOString():null;
const unique=values=>[...new Set(values)].sort();
const digest=value=>createHash('sha256').update(value).digest('hex');
function facebookMatches(channel,page){
  if(channel.externalId)return page.id===channel.externalId;
  const handle=string(channel.handle,120).toLowerCase();
  if(!handle)return false;
  if(string(page.username,120).toLowerCase()===handle)return true;
  try{
    const url=new URL(page.link);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!['facebook.com','www.facebook.com','m.facebook.com'].includes(url.hostname.toLowerCase()))return false;
    const path=url.pathname.replace(/\/+$/,'');
    if(path==='/profile.php')return graphId(url.searchParams.get('id'))===page.id&&handle===page.id;
    return /^\/[A-Za-z\d_.-]{1,100}$/.test(path)&&path.slice(1).toLowerCase()===handle;
  }catch{return false;}
}

export function instagramIdentity(data,{requireUserId=false}={}){
  const appScopedId=graphId(data?.id),userId=graphId(data?.user_id);
  if(!appScopedId||requireUserId&&!userId||!string(data?.username,120))throw fail('META_ACCOUNT_INVALID','Instagram 계정 ID를 확인하지 못했어요. 연결을 다시 확인해 주세요.',409);
  return {id:userId||appScopedId,appScopedId,username:data.username};
}

export function metaCommentScopes(platform,authType){
  if(platform==='instagram')return authType==='instagram-login'?['instagram_business_basic','instagram_business_manage_comments']:['instagram_basic','instagram_manage_comments','pages_read_engagement'];
  return ['pages_read_engagement','pages_read_user_content','pages_manage_engagement',...(authType==='facebook-user'?['pages_show_list']:[])];
}

export function metaPublishScopes(platform,authType){
  if(platform==='instagram')return authType==='instagram-login'?['instagram_business_basic','instagram_business_content_publish']:['instagram_basic','instagram_content_publish','pages_read_engagement'];
  if(platform==='facebook')return ['pages_read_engagement','pages_manage_posts',...(authType==='facebook-user'?['pages_show_list']:[])];
  return [];
}

// Meta's 90-day data-access clock does not expire these Page permissions.
// Apply the exception to the permissions needed for this Page operation, not to
// every permission on the token. Actual token expiry and API rejection still apply.
// https://developers.facebook.com/documentation/facebook-login/auth-vs-data
const PAGE_DATA_ACCESS_EXEMPT=new Set(['pages_read_engagement','pages_read_user_content','pages_manage_engagement','pages_manage_posts','pages_show_list','business_management']);
export function metaDataAccessExpired(channel,credentials,{purpose,requiredScopes=[],now}={}){
  const value=credentials?.dataAccessExpiresAt;if(value==null||value==='')return false;
  const expiresAt=at(value);if(!expiresAt)return true;
  const exempt=channel?.platform==='facebook'&&['facebook-page','facebook-user'].includes(credentials.authType)&&['comments','publishing'].includes(purpose)&&Array.isArray(requiredScopes)&&requiredScopes.length>0&&requiredScopes.every(scope=>PAGE_DATA_ACCESS_EXEMPT.has(scope));
  return !exempt&&Date.parse(expiresAt)<=Date.parse(now);
}

export function hasVerifiedMetaComments(channel,credentials){
  const proof=credentials?.capabilityVerification;
  return channel?.platform==='instagram'&&credentials?.authType==='instagram-login'&&credentials.metaIdentityVersion===1&&typeof credentials.accessToken==='string'&&
    proof?.method==='owned-media-comments-read'&&Boolean(at(proof.testedAt))&&proof.commentsRead===true&&proof.accountId===credentials.accountId&&proof.appScopedId===credentials.appScopedId&&
    (!channel.externalId||channel.externalId===proof.accountId)&&proof.tokenSha256===digest(credentials.accessToken);
}

export async function verifyMetaConnection({channel,credentials={},provider={},purpose='comments',requireComments=false,fetchImpl=globalThis.fetch,clock=()=>new Date().toISOString(),signal,authorize,trustedExpiry=false,trustedGrant=false}={}){
  const platform=channel?.platform,authType=credentials.authType,accessToken=string(credentials.accessToken),apiVersion=credentials.apiVersion||provider.apiVersion||'v26.0';
  if(!['instagram','facebook'].includes(platform))throw fail('META_PLATFORM_REQUIRED','Instagram 또는 Facebook 페이지를 선택해 주세요.');
  const types=platform==='instagram'?['instagram-login','instagram-facebook','facebook-page']:['facebook-user','facebook-page'];
  if(!types.includes(authType)||!accessToken||/[\r\n]/.test(accessToken)||!/^v\d{1,2}\.\d{1,2}$/.test(apiVersion))throw fail('META_CONNECTION_INVALID','로그인 방식, 토큰과 API 버전을 확인해 주세요.');
  const requestedId=credentials.accountId==null?'':string(credentials.accountId,50);
  if(!trustedGrant&&!requestedId)throw fail('META_ACCOUNT_REQUIRED','직접 연결할 계정 ID를 입력해 주세요.');
  if(requestedId&&!graphId(requestedId))throw fail('META_ACCOUNT_INVALID','계정 ID는 Meta에서 확인한 숫자 ID를 입력해 주세요.');
  const direct=platform==='instagram'&&authType==='instagram-login',origin=direct?'https://graph.instagram.com':'https://graph.facebook.com';
  const assertIdentity=identity=>{
    if(requestedId&&requestedId!==identity.id&&(!direct||requestedId!==identity.appScopedId))throw fail('META_ACCOUNT_MISMATCH','토큰의 실제 계정이 입력한 계정 ID와 달라요.',409);
    if(channel.externalId&&channel.externalId!==identity.id&&(!direct||channel.externalId!==identity.appScopedId))throw fail('META_ACCOUNT_MISMATCH','토큰의 실제 계정이 기존 SYNK 채널과 달라요.',409);
    if(channel.handle&&platform==='instagram'&&identity.username.toLowerCase()!==channel.handle.replace(/^@/,'').toLowerCase())throw fail('META_ACCOUNT_MISMATCH','토큰의 실제 Instagram 이름이 SYNK 채널 주소와 달라요.',409);
    if(platform==='facebook'&&!facebookMatches(channel,identity))throw fail('META_ACCOUNT_MISMATCH','Facebook 페이지 주소로 실제 페이지를 찾지 못했어요. 숫자 페이지 ID가 든 주소를 넣어 주세요.',409);
  };
  const check=()=>{try{authorize?.();}catch(error){throw Object.assign(error,{metaAuthorization:true});}if(signal?.aborted)throw fail('META_CONNECTION_CANCELLED','계정 연결 확인이 취소됐어요.',409);};
  async function get(path,params={},token=accessToken,host=origin){
    check();const url=new URL('/'+apiVersion+'/'+path,host);for(const [key,value]of Object.entries(params))if(value!==undefined)url.searchParams.set(key,String(value));
    let response,data;
    try{
      response=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json','Cache-Control':'no-store'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});
      check();if(Number(response.headers?.get?.('content-length')||0)>1024*1024)throw Error();const raw=await response.text();if(Buffer.byteLength(raw)>1024*1024)throw Error();data=JSON.parse(raw);check();
    }catch(error){if(error.metaSafe||error.metaAuthorization)throw error;throw fail('META_VERIFICATION_UNAVAILABLE','Meta가 연결 확인에 응답하지 않았어요. 저장하지 않았으니 잠시 후 다시 확인해 주세요.',502);}
    if(response.status===429)throw fail('META_RATE_LIMIT','Meta 조회 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429);
    if(response.status>=500)throw fail('META_VERIFICATION_UNAVAILABLE','Meta 연결 확인이 잠시 늦어지고 있어요. 저장하지 않았으니 잠시 후 다시 확인해 주세요.',502);
    if(!response.ok||data?.error)throw fail('META_VERIFICATION_REJECTED','Meta가 계정이나 권한 조회를 허용하지 않았어요. 로그인 방식과 앱 권한을 확인해 주세요.',409);
    return data;
  }
  let identity,scope=[],expiresAt=null,dataAccessExpiresAt=null,expiryStatus='not-provided',pageToken=accessToken,capabilityVerification=null,selectedPageId=null,verifiedAppId=null;
  if(direct){
    identity=instagramIdentity(await get('me',{fields:'id,user_id,username'}),{requireUserId:true});
    assertIdentity(identity);
    if(trustedGrant){
      // Only the OAuth code-exchange response, never an HTTP client's scope.
      scope=unique(typeof credentials.scope==='string'?credentials.scope.split(/[ ,]+/).filter(Boolean):[]);
    }else{
      if(purpose==='publishing')throw fail('META_PUBLISH_OAUTH_REQUIRED','게시 권한은 Instagram 로그인으로 허용해 주세요. 댓글 조회 확인만으로 자동 게시를 켜지 않아요.',409);
      // IG Login has no working permissions edge. Meta's official collection
      // requires basic + manage_comments for both GET comments and POST replies.
      // This proves read capability, not a granted-scope list or a sent reply.
      // https://github.com/fbsamples/messenger-platform-samples/blob/main/postman/instagram-platform-api.postman_collection.json
      const media=await get(identity.id+'/media',{fields:'id',limit:1});
      if(purpose==='statistics'){
        if(!Array.isArray(media.data)||media.data.some(row=>!graphId(row?.id)))throw fail('META_MEDIA_INVALID','게시물 목록의 조회 결과를 확인하지 못했어요.',409);
        if(media.data.length){const owned=await get(media.data[0].id,{fields:'id,owner'});if(owned.id!==media.data[0].id||owned.owner?.id!==identity.appScopedId)throw fail('META_MEDIA_OWNER_MISMATCH','게시물의 주인이 연결 계정과 달라요.',409);}
        capabilityVerification={method:'owned-media-read',testedAt:new Date(clock()).toISOString(),accountId:identity.id,appScopedId:identity.appScopedId,tokenSha256:digest(accessToken),mediaRead:true,commentsRead:false,replyPermissionInferred:false,replySendVerified:false};
      }else{
      if(!Array.isArray(media.data)||!graphId(media.data[0]?.id))throw fail('META_COMMENT_PROOF_REQUIRED','계정은 확인했지만 댓글 권한을 확인할 게시물이 없어요. 「계정 연결」 창의 「댓글 권한 연결」로 연결해 주세요.',409);
      const mediaId=media.data[0].id,owned=await get(mediaId,{fields:'id,owner'});
      if(owned.id!==mediaId||owned.owner?.id!==identity.appScopedId)throw fail('META_MEDIA_OWNER_MISMATCH','댓글 권한을 확인할 게시물의 주인이 실제 연결 계정과 달라요.',409);
      const comments=await get(mediaId+'/comments',{fields:'id',limit:1});
      if(!Array.isArray(comments.data)||comments.data.some(row=>!graphId(row?.id)))throw fail('META_COMMENTS_INVALID','이 계정의 댓글 읽기 권한을 확인하지 못했어요.',409);
      capabilityVerification={method:'owned-media-comments-read',testedAt:new Date(clock()).toISOString(),accountId:identity.id,appScopedId:identity.appScopedId,tokenSha256:digest(accessToken),commentsRead:true,replyPermissionInferred:true,replySendVerified:false};
      }
    }
    if(trustedGrant&&string(provider.clientId,150))verifiedAppId=string(provider.clientId,150);
    if(trustedExpiry&&credentials.expiresAt!=null){expiresAt=at(credentials.expiresAt);if(!expiresAt)throw fail('META_EXPIRY_INVALID','서버에서 받은 토큰 만료 정보를 확인해 주세요.',409);expiryStatus='provider';}
  }else{
    if(!string(provider.clientId,150)||!string(provider.clientSecret))throw fail('META_APP_REQUIRED','이 Facebook 로그인 방식은 앱 연결 설정이 있어야 토큰 권한과 만료를 확인할 수 있어요.',409);
    const debug=await get('debug_token',{input_token:accessToken},provider.clientId+'|'+provider.clientSecret,'https://graph.facebook.com');
    const info=debug.data;
    if(!info||info.is_valid!==true||String(info.app_id)!==provider.clientId||!Array.isArray(info.scopes)||!info.scopes.every(s=>typeof s==='string'))throw fail('META_TOKEN_INVALID','이 앱에서 쓸 수 있는 토큰과 승인 권한을 확인하지 못했어요.',409);
    verifiedAppId=String(info.app_id);
    scope=unique(info.scopes);expiresAt=epoch(info.expires_at);dataAccessExpiresAt=epoch(info.data_access_expires_at);expiryStatus=expiresAt?'provider':info.expires_at===0?'provider-no-expiry':'not-provided';
    if(info.expires_at!=null&&info.expires_at!==0&&!expiresAt||info.data_access_expires_at!=null&&info.data_access_expires_at!==0&&!dataAccessExpiresAt)throw fail('META_EXPIRY_INVALID','Meta가 보낸 만료 정보를 확인하지 못했어요.',409);
    if(platform==='facebook'&&authType==='facebook-user'){
      let cursor,matched;const cursors=new Set();for(let n=0;n<5&&!matched;n++){
        const page=await get('me/accounts',{fields:'id,name,username,link,access_token,tasks',limit:100,after:cursor});
        if(!Array.isArray(page.data))throw fail('META_PAGES_INVALID','관리하는 Facebook 페이지 목록을 불러오지 못했어요.',409);
        matched=page.data.find(row=>(!requestedId||row.id===requestedId)&&facebookMatches(channel,row));
        if(matched||!page.paging?.next)break;const next=page.paging?.cursors?.after;if(typeof next!=='string'||!next||next.length>2000||cursors.has(next))break;cursors.add(next);cursor=next;
      }
      if(!matched?.access_token||(purpose==='comments'||requireComments)&&!matched.tasks?.includes('MODERATE')||purpose==='publishing'&&!matched.tasks?.some(task=>['CREATE_CONTENT','MANAGE'].includes(task)))throw fail('META_PAGE_ACCESS_REQUIRED',purpose==='publishing'?'선택한 Facebook 페이지의 콘텐츠 게시 권한을 확인해 주세요.':'선택한 Facebook 페이지와 댓글 관리 권한을 확인해 주세요.',409);
      pageToken=matched.access_token;selectedPageId=matched.id;
    }
    const account=await get(platform==='instagram'?(requestedId||channel.externalId):'me',{fields:platform==='instagram'?'id,username':'id,name,username,link'},pageToken);
    if(!graphId(account?.id))throw fail('META_ACCOUNT_INVALID','Meta 계정 ID를 확인하지 못했어요.',409);
    if(selectedPageId&&account.id!==selectedPageId)throw fail('META_ACCOUNT_MISMATCH','확인하는 동안 선택한 Facebook 페이지가 바뀌었어요. 다시 연결해 주세요.',409);
    identity={id:account.id,appScopedId:null,username:account.username||'',name:account.name||'',...(platform==='facebook'?{link:account.link||''}:{})};
  }
  const verifiedAt=new Date(clock()).toISOString();
  const needed=[...new Set([...(purpose==='publishing'?metaPublishScopes(platform,authType):purpose==='comments'?metaCommentScopes(platform,authType):platform==='instagram'?[direct?'instagram_business_basic':'instagram_basic']:['pages_read_engagement']),...(requireComments?metaCommentScopes(platform,authType):[])])];
  if(expiresAt&&Date.parse(expiresAt)<=Date.parse(verifiedAt)||metaDataAccessExpired(channel,{authType,dataAccessExpiresAt},{purpose,requiredScopes:needed,now:verifiedAt}))throw fail('META_TOKEN_EXPIRED','연결 토큰이나 데이터 접근 권한이 만료됐어요. 다시 연결해 주세요.',409);
  assertIdentity(identity);
  if((purpose==='publishing'||!capabilityVerification)&&needed.some(value=>!scope.includes(value)))throw fail('META_SCOPES_REQUIRED',purpose==='publishing'?'자동 게시에 필요한 권한이 허용되지 않았어요. 게시 권한을 허용한 뒤 다시 연결해 주세요.':'승인한 권한에 이 연결에 필요한 댓글이나 계정 조회 권한이 없어요. 권한을 허용한 뒤 다시 연결해 주세요.',409);
  check();return {identity,credentials:{accessToken,authType,apiVersion,accountId:identity.id,...(verifiedAppId?{appId:verifiedAppId}:{}),...(identity.appScopedId?{appScopedId:identity.appScopedId}:{}),scope:scope.join(' '),expiresAt,dataAccessExpiresAt,expiryStatus,verifiedAt,permissionsVerifiedAt:scope.length?verifiedAt:null,capabilityVerification,refreshMode:trustedExpiry&&credentials.longLived===true?'oauth-long-lived':'external-manual',metaIdentityVersion:1,graphHost:new URL(origin).hostname,...(trustedExpiry&&at(credentials.issuedAt)?{issuedAt:at(credentials.issuedAt),longLived:credentials.longLived===true}:{})}};
}

export async function verifyRenameIdentity({channel,credentials={},provider={},targetHandle,fetchImpl=globalThis.fetch,clock=()=>new Date().toISOString(),signal,authorize}={}){
  const platform=channel?.platform,authType=credentials?.authType,accessToken=string(credentials?.accessToken);
  const expected=string(targetHandle,120).replace(/^@+/,'').toLowerCase();
  if(!['instagram','threads'].includes(platform)||!expected)throw fail('RENAME_HANDLE_REQUIRED','변경할 계정 핸들(@사용자명)을 확인해 주세요.',400);
  if(!accessToken||/[\r\n]/.test(accessToken))throw fail('AUTH_REQUIRED','연결 토큰을 확인하지 못했어요. 다시 연결해 주세요.',409);
  const nowIso=new Date(clock()).toISOString(),nowMs=Date.parse(nowIso);
  const expiresMs=typeof credentials.expiresAt==='string'&&credentials.expiresAt?Date.parse(credentials.expiresAt):NaN;
  // Same expiry rules as the comment collector (social-inbox-provider credentialIssue).
  if(platform==='threads'){
    if(!Number.isFinite(expiresMs)||expiresMs<=nowMs)throw fail('AUTH_REQUIRED','Threads 연결이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
  }else{
    if(credentials.expiresAt!=null&&credentials.expiresAt!==''&&(!Number.isFinite(expiresMs)||expiresMs<=nowMs))throw fail('AUTH_REQUIRED','연결 토큰이 만료됐어요. 계정을 다시 연결한 뒤 주소를 바꿔 주세요.',409);
    if(metaDataAccessExpired(channel,credentials,{purpose:'comments',requiredScopes:metaCommentScopes(platform,authType),now:nowIso}))throw fail('AUTH_REQUIRED','SNS 데이터 접근 권한이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
  }
  const check=()=>{try{authorize?.();}catch(error){throw Object.assign(error,{metaAuthorization:true});}if(signal?.aborted)throw fail('META_CONNECTION_CANCELLED','계정 주소 확인이 취소됐어요.',409);};
  const apiVersion=credentials.apiVersion||provider?.apiVersion||'v26.0';
  if(platform==='instagram'&&!/^v\d{1,2}\.\d{1,2}$/.test(apiVersion))throw fail('META_CONNECTION_INVALID','Meta API 버전을 확인해 주세요.',409);
  let url;
  if(platform==='threads'){
    if(authType!=='threads-login')throw fail('AUTH_TYPE_REQUIRED','Threads 로그인 연결을 확인해 주세요.',409);
    url=new URL('/v1.0/me','https://graph.threads.net');url.searchParams.set('fields','id,username');
  }else if(authType==='instagram-login'){
    url=new URL('/'+apiVersion+'/me','https://graph.instagram.com');url.searchParams.set('fields','id,user_id,username');
  }else if(['instagram-facebook','facebook-page'].includes(authType)){
    const accountId=graphId(credentials.accountId||channel.externalId);
    if(!accountId)throw fail('META_ACCOUNT_REQUIRED','Instagram 프로페셔널 계정 ID를 확인하지 못했어요.',409);
    url=new URL('/'+apiVersion+'/'+accountId,'https://graph.facebook.com');url.searchParams.set('fields','id,username');
  }else throw fail('AUTH_TYPE_REQUIRED','연결된 계정 방식을 확인하지 못했어요. 다시 연결해 주세요.',409);
  check();
  let response,data,raw='';
  try{
    response=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+accessToken,Accept:'application/json','Cache-Control':'no-store'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});
    check();if(Number(response.headers?.get?.('content-length')||0)>1024*1024)throw Error();raw=await response.text();if(Buffer.byteLength(raw)>1024*1024)throw Error();check();
  }catch(error){if(error.metaSafe||error.metaAuthorization)throw error;throw fail('META_VERIFICATION_UNAVAILABLE','연결된 SNS 계정의 현재 핸들을 확인하지 못했어요. 저장하지 않았으니 잠시 후 다시 시도해 주세요.',502);}
  // HTTP status first: rate-limit and auth failures often come with an empty or non-JSON body.
  if(response.status===429)throw fail('META_RATE_LIMIT','SNS 조회 한도를 다 썼어요. 잠시 후 다시 시도해 주세요.',429);
  if(response.status>=500)throw fail('META_VERIFICATION_UNAVAILABLE','SNS 연결 확인이 잠시 늦어지고 있어요. 저장하지 않았으니 잠시 후 다시 시도해 주세요.',502);
  if(response.status===401)throw fail('AUTH_REQUIRED','연결 토큰이 만료됐거나 거부됐어요. 계정을 다시 연결해 주세요.',409);
  // GA5: an HTTP 200 with an HTML/non-JSON body is a transient upstream fault, not a rejection of the account.
  try{data=raw?JSON.parse(raw):null;}catch{if(response.ok)throw fail('META_VERIFICATION_UNAVAILABLE','연결된 SNS 계정의 응답을 해석하지 못했어요. 잠시 후 다시 시도해 주세요.',502);data=null;}
  if(Number(data?.error?.code)===190)throw fail('AUTH_REQUIRED','연결 토큰이 만료됐거나 거부됐어요. 계정을 다시 연결해 주세요.',409);
  if(!response.ok||!data||data?.error)throw fail('META_VERIFICATION_REJECTED','연결된 SNS 계정 정보를 확인하지 못했어요. 저장하지 않았으니 연결 상태를 확인해 주세요.',409);
  const direct=platform==='instagram'&&authType==='instagram-login';
  const identity=direct?instagramIdentity(data,{requireUserId:false}):{id:graphId(data?.id),appScopedId:null,username:string(data?.username,120)};
  if(!identity.id||!identity.username)throw fail('META_ACCOUNT_INVALID','연결된 계정의 ID와 핸들을 확인하지 못했어요.',409);
  const pinnedAccountId=graphId(credentials.accountId);
  if(pinnedAccountId&&pinnedAccountId!==identity.id&&(!direct||pinnedAccountId!==identity.appScopedId))throw fail('ACCOUNT_MISMATCH','연결된 토큰의 계정이 기존 계정 ID와 달라요.',409);
  if(channel.externalId&&channel.externalId!==identity.id&&(!direct||channel.externalId!==identity.appScopedId))throw fail('ACCOUNT_MISMATCH','연결된 토큰의 계정이 기존 SYNK 채널과 달라요.',409);
  if(identity.username.replace(/^@+/,'').toLowerCase()!==expected)throw fail('ACCOUNT_MISMATCH','연결된 계정의 실제 핸들(@사용자명)이 입력한 주소와 달라요. 오타가 없는지 확인해 주세요.',409);
  // GA9: the token may have expired while the request was in flight, so re-check against the post-response clock.
  const afterIso=new Date(clock()).toISOString(),afterMs=Date.parse(afterIso);
  if(platform==='threads'){
    if(!Number.isFinite(expiresMs)||expiresMs<=afterMs)throw fail('AUTH_REQUIRED','Threads 연결이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
  }else{
    if(credentials.expiresAt!=null&&credentials.expiresAt!==''&&(!Number.isFinite(expiresMs)||expiresMs<=afterMs))throw fail('AUTH_REQUIRED','연결 토큰이 만료됐어요. 계정을 다시 연결한 뒤 주소를 바꿔 주세요.',409);
    if(metaDataAccessExpired(channel,credentials,{purpose:'comments',requiredScopes:metaCommentScopes(platform,authType),now:afterIso}))throw fail('AUTH_REQUIRED','SNS 데이터 접근 권한이 만료됐어요. 다시 연결한 뒤 주소를 바꿔 주세요.',409);
  }
  return {identity};
}

// Real-time Meta Graph API usage headers (X-App-Usage and X-Business-Use-Case-Usage).
// https://developers.facebook.com/docs/graph-api/overview/rate-limiting
export const META_USAGE_TTL_MS=15*60000;
const META_USAGE_HEADER_MAX=16384,META_REGAIN_MAX_MIN=1440;
const BUC_COMMENT_TYPES={facebook:new Set(['pages','page']),instagram:new Set(['instagram','instagram_basic','instagram_manage_comments','instagram_graph_api','pages','page'])};
const DEFAULT_BUC_TYPES=new Set(['instagram','instagram_basic','instagram_manage_comments','instagram_graph_api','pages','page']);
const usageNumber=value=>{const n=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;return Number.isFinite(n)&&n>=0?n:null;};
const newerIso=(a,b)=>{const ta=at(a)?Date.parse(a):NaN,tb=at(b)?Date.parse(b):NaN;if(Number.isFinite(ta)&&Number.isFinite(tb))return tb>=ta?new Date(tb).toISOString():new Date(ta).toISOString();return Number.isFinite(tb)?new Date(tb).toISOString():Number.isFinite(ta)?new Date(ta).toISOString():null;};
function normalizeScopeUsage(entry,withRegain=false){
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return null;
  const iso=at(entry.observedAt);if(!iso)return null;
  const callCount=usageNumber(entry.callCount)??0,cpuTime=usageNumber(entry.cpuTime)??0,totalTime=usageNumber(entry.totalTime)??0;
  const pct=usageNumber(entry.pct)??Math.max(callCount,cpuTime,totalTime);
  if(!withRegain)return {pct,callCount,cpuTime,totalTime,observedAt:iso};
  const rawRegain=usageNumber(entry.regainMinutes)??0,regainMinutes=rawRegain>0?Math.min(rawRegain,META_REGAIN_MAX_MIN):0;
  const maxUntilMs=Date.parse(iso)+META_REGAIN_MAX_MIN*60000;
  // A1 / GA3 / CA1: preserve exact regainUntil verbatim (capped at 24h from observedAt) without recomputing from rounded regainMinutes.
  const explicitUntil=at(entry.regainUntil);
  const regainUntil=explicitUntil?new Date(Math.min(Date.parse(explicitUntil),maxUntilMs)).toISOString():(regainMinutes>0?new Date(Date.parse(iso)+regainMinutes*60000).toISOString():null);
  return {pct,callCount,cpuTime,totalTime,regainMinutes,regainUntil,observedAt:iso};
}
function unpackMetaUsage(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {app:null,buc:null};
  if(raw.app||raw.buc)return {app:normalizeScopeUsage(raw.app,false),buc:normalizeScopeUsage(raw.buc,true)};
  if(raw.source==='app')return {app:normalizeScopeUsage(raw,false),buc:null};
  if(raw.source==='buc')return {app:null,buc:normalizeScopeUsage(raw,true)};
  const generic=normalizeScopeUsage(raw,true);if(!generic)return {app:null,buc:null};
  return generic.regainUntil?{app:null,buc:generic}:{app:normalizeScopeUsage(raw,false),buc:null};
}
function packMetaUsage(app,buc){
  if(!app&&!buc)return null;
  const observedAt=newerIso(app?.observedAt,buc?.observedAt);
  const callCount=Math.max(app?.callCount??0,buc?.callCount??0),cpuTime=Math.max(app?.cpuTime??0,buc?.cpuTime??0),totalTime=Math.max(app?.totalTime??0,buc?.totalTime??0);
  const pct=Math.max(app?.pct??0,buc?.pct??0,callCount,cpuTime,totalTime);
  const regainMinutes=buc?.regainMinutes??0,regainUntil=buc?.regainUntil||null;
  const source=app&&buc?'app+buc':app?'app':'buc';
  return {pct,callCount,cpuTime,totalTime,regainMinutes,regainUntil,source,observedAt,...(app?{app}:{}),...(buc?{buc}:{})};
}
// GA1: share an app-level usage bucket only when credentials carry a verified appId.
export function metaAppBucketKey(channel,credentials){
  if(!channel||!['instagram','facebook'].includes(channel.platform))return null;
  const appId=typeof credentials?.appId==='string'&&credentials.appId.trim()?credentials.appId.trim():null;
  return appId?'__meta_app__:'+appId:null;
}
export function metaAppGroupId(channel,credentials){
  const key=metaAppBucketKey(channel,credentials);
  return key?'app:'+digest(key).slice(0,12):null;
}
export function parseMetaUsageHeaders(headers,observedAt=new Date().toISOString(),scope={}){
  if(!headers||typeof headers.get!=='function')return null;
  const iso=at(observedAt)||new Date().toISOString();
  const absorb=(entry,target)=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return false;
    const c=usageNumber(entry.call_count),cpu=usageNumber(entry.total_cputime),t=usageNumber(entry.total_time),r=usageNumber(entry.estimated_time_to_regain_access);
    if(c===null&&cpu===null&&t===null&&r===null)return false;
    if(c!==null)target.callCount=Math.max(target.callCount,c);
    if(cpu!==null)target.cpuTime=Math.max(target.cpuTime,cpu);
    if(t!==null)target.totalTime=Math.max(target.totalTime,t);
    if(r!==null&&target.regainMinutes!==undefined)target.regainMinutes=Math.max(target.regainMinutes,Math.min(r,META_REGAIN_MAX_MIN));
    return true;
  };
  let app=null,buc=null;
  try{
    const raw=headers.get('x-app-usage');
    if(typeof raw==='string'&&raw.length>0&&raw.length<=META_USAGE_HEADER_MAX){
      const parsed=JSON.parse(raw),box={callCount:0,cpuTime:0,totalTime:0};
      if(absorb(parsed,box))app={pct:Math.max(box.callCount,box.cpuTime,box.totalTime),...box,observedAt:iso};
    }
  }catch{}
  try{
    const raw=headers.get('x-business-use-case-usage');
    if(typeof raw==='string'&&raw.length>0&&raw.length<=META_USAGE_HEADER_MAX){
      const parsed=JSON.parse(raw);
      if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
        // GA2 / GA6: scope BUC by matching account/appScoped/business ID when present, ignore unrelated API use-case types (e.g. ads_management),
        // and never aggregate multiple unrelated business keys when a known account/business scope matches none of them.
        const allowedTypes=BUC_COMMENT_TYPES[scope?.platform]||DEFAULT_BUC_TYPES;
        const ids=[scope?.accountId,scope?.appScopedId,scope?.businessId].filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim());
        const matchedLists=ids.filter(id=>Object.hasOwn(parsed,id)).map(id=>parsed[id]);
        const keys=Object.keys(parsed);
        const lists=matchedLists.length?matchedLists:(!ids.length||keys.length<=1?Object.values(parsed):[]);
        const box={callCount:0,cpuTime:0,totalTime:0,regainMinutes:0};let hit=false;
        for(const list of lists){
          if(!Array.isArray(list))continue;
          for(const item of list.slice(0,50)){
            if(!item||typeof item!=='object'||Array.isArray(item))continue;
            const itemType=typeof item.type==='string'?item.type.trim().toLowerCase():'';
            if(itemType&&!allowedTypes.has(itemType))continue;
            if(absorb(item,box))hit=true;
          }
        }
        if(hit)buc={pct:Math.max(box.callCount,box.cpuTime,box.totalTime),...box,regainUntil:box.regainMinutes>0?new Date(Date.parse(iso)+box.regainMinutes*60000).toISOString():null,observedAt:iso};
      }
    }
  }catch{}
  return packMetaUsage(app,buc);
}
export function mergeMetaUsage(existing,incoming){
  const a=unpackMetaUsage(existing),b=unpackMetaUsage(incoming);
  if(!b.app&&!b.buc)return packMetaUsage(a.app,a.buc);
  const pickScope=(oldScope,newScope,preserveRegain=false)=>{
    if(!newScope)return oldScope;
    if(!oldScope)return newScope;
    const oldMs=Date.parse(oldScope.observedAt),newMs=Date.parse(newScope.observedAt);
    let chosen;
    if(newMs>oldMs)chosen=newScope;
    else if(newMs<oldMs)chosen=oldScope;
    else{
      const callCount=Math.max(oldScope.callCount??0,newScope.callCount??0),cpuTime=Math.max(oldScope.cpuTime??0,newScope.cpuTime??0),totalTime=Math.max(oldScope.totalTime??0,newScope.totalTime??0);
      const pct=Math.max(oldScope.pct??0,newScope.pct??0,callCount,cpuTime,totalTime);
      chosen={...oldScope,...newScope,pct,callCount,cpuTime,totalTime,observedAt:newScope.observedAt};
    }
    if(!preserveRegain)return chosen;
    const bestUntil=newerIso(oldScope.regainUntil,newScope.regainUntil);
    const chosenMs=Date.parse(chosen.observedAt);
    if(bestUntil&&Date.parse(bestUntil)>chosenMs){
      const cappedUntil=new Date(Math.min(Date.parse(bestUntil),chosenMs+META_REGAIN_MAX_MIN*60000)).toISOString();
      return {...chosen,regainUntil:cappedUntil};
    }
    return chosen;
  };
  return packMetaUsage(pickScope(a.app,b.app,false),pickScope(a.buc,b.buc,true));
}
export function evaluateMetaThrottle(metaUsage,nowMs=Date.now()){
  const {app,buc}=unpackMetaUsage(metaUsage);
  const activeApp=app&&nowMs-Date.parse(app.observedAt)<META_USAGE_TTL_MS?app:null;
  const bucFresh=Boolean(buc&&nowMs-Date.parse(buc.observedAt)<META_USAGE_TTL_MS);
  const bucRegainActive=Boolean(buc?.regainUntil&&Date.parse(buc.regainUntil)>nowMs);
  const activeBuc=buc&&(bucFresh||bucRegainActive)?buc:null;
  if(!activeApp&&!activeBuc)return {level:'normal',stale:true,usage:null,pauseUntil:null};
  const pct=Math.max(activeApp?.pct??0,bucFresh?(activeBuc?.pct??0):0);
  const level=bucRegainActive||pct>=80?'pause':pct>=60?'slow':'normal';
  const callCount=Math.max(activeApp?.callCount??0,bucFresh?(activeBuc?.callCount??0):0);
  const cpuTime=Math.max(activeApp?.cpuTime??0,bucFresh?(activeBuc?.cpuTime??0):0);
  const totalTime=Math.max(activeApp?.totalTime??0,bucFresh?(activeBuc?.totalTime??0):0);
  const regainMinutes=bucRegainActive?Math.max(1,Math.ceil((Date.parse(activeBuc.regainUntil)-nowMs)/60000)):0;
  // GA3: compute the latest unblock instant across all active pause causes (app pct >= 80, buc pct >= 80, buc regainUntil).
  const pauseUntilMs=Math.max(
    activeApp&&(activeApp.pct??0)>=80?Date.parse(activeApp.observedAt)+META_USAGE_TTL_MS:0,
    bucFresh&&(activeBuc?.pct??0)>=80?Date.parse(activeBuc.observedAt)+META_USAGE_TTL_MS:0,
    bucRegainActive?Date.parse(activeBuc.regainUntil):0,
  );
  const pauseUntil=level==='pause'&&pauseUntilMs>nowMs?new Date(pauseUntilMs).toISOString():null;
  const usage={pct,callCount,cpuTime,totalTime,regainMinutes,regainUntil:bucRegainActive?activeBuc.regainUntil:null,source:activeApp&&activeBuc?'app+buc':activeApp?'app':'buc',observedAt:newerIso(activeApp?.observedAt,activeBuc?.observedAt)};
  return {level,stale:false,usage,pauseUntil};
}
export function evaluateCombinedMetaThrottle(channelUsage,appUsage,nowMs=Date.now()){
  const merged=mergeMetaUsage(channelUsage,appUsage?packMetaUsage(unpackMetaUsage(appUsage).app,null):null);
  return evaluateMetaThrottle(merged,nowMs);
}

// Also usable by an explicitly authorized administrative operation, without
// starting an HTTP server, migrations, background jobs or any write to Meta.
export function createMetaConnectionService({store,clock=()=>new Date().toISOString(),fetchImpl=globalThis.fetch,getProviderConfig=()=>({})}={}){
  async function connect(user,channelId,input={},context={}){
    const check=()=>{context.authorize?.();const actor=store.get('users',user?.id),channel=store.get('channels',channelId);if(!actor?.active||actor.role!=='admin')throw fail('META_ADMIN_REQUIRED','계정 직접 연결은 관리자만 할 수 있어요.',403);if(!channel||channel.active===false||channel.hidden||!canWriteChannel(actor,channel))throw fail('META_CHANNEL_FORBIDDEN','연결할 채널의 현재 권한을 확인해 주세요.',403);return channel;};
    const channel=check(),version=channel.connectionVersion||0,provider=getProviderConfig(channel.platform),providerPin=JSON.stringify(provider);
    const current=()=>{const live=check();if((live.connectionVersion||0)!==version||live.platform!==channel.platform||live.externalId!==channel.externalId||live.handle!==channel.handle||JSON.stringify(getProviderConfig(channel.platform))!==providerPin)throw fail('META_CONNECTION_CHANGED','확인하는 동안 계정이나 앱 연결이 바뀌었어요. 다시 연결해 주세요.',409);return live;};
    const result=await verifyMetaConnection({channel,credentials:input,provider,purpose:input.purpose==='statistics'?'statistics':'comments',clock,fetchImpl,signal:context.signal,authorize:current});
    store.transaction(()=>{const live=current();if(store.all('channels').some(row=>row.id!==channel.id&&row.platform===channel.platform&&row.externalId===result.identity.id))throw fail('META_DUPLICATE_ACCOUNT','이 계정은 이미 회사의 다른 채널에 연결돼 있어요.',409);
      store.setSecret('channel:'+channel.id,{...result.credentials,connectedBy:user.id,connectedAt:result.credentials.verifiedAt});
      store.put('channels',channel.id,{...live,externalId:result.identity.id,status:'ready',lastError:null,collectionDisabled:false,failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,recentStatus:'ready',recentFailureKind:null,recentFailureCode:null,recentRetryCount:0,recentNextRetryAt:null,recentRequiresReconnect:false,recentLastFailureAt:null,recentLastAttemptAt:null,recentLastError:null,connectionVersion:version+1});
    });return {ok:true,verifiedAt:result.credentials.verifiedAt,expiryStatus:result.credentials.expiryStatus};
  }
  return {connect};
}
