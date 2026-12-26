import {createHash,randomUUID} from 'node:crypto';
import {canReadChannel,canWriteChannel,canManageOwners} from './organization.mjs';
import {instagramIdentity,hasVerifiedMetaComments,metaDataAccessExpired,parseMetaUsageHeaders,mergeMetaUsage,metaAppBucketKey,metaAppGroupId,evaluateCombinedMetaThrottle,META_USAGE_TTL_MS} from './meta-connection.mjs';
import {THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE,THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE,readLimitedText,threadsRegisteredHandle} from './oauth.mjs';
import {inboxProgressBinding,loadInboxProgress,newInboxTraversal,nextInboxPage,inboxProgressView,youtubeCommentId,youtubeVideoId,youtubeChannelId,youtubeProgressBinding,loadYouTubeProgress,youtubeProgressView,YOUTUBE_REPLY_CURSORS,YOUTUBE_RECENT_CATCHUP} from './social-inbox-progress.mjs';

// Read-only Graph API contract checked 2026-10-13. No reply, DM, hide or delete call.
// https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/comment-moderation
// https://developers.facebook.com/docs/graph-api/reference/object/comments/
// https://developers.facebook.com/docs/graph-api/reference/page/feed/
// YouTube Data API v3 (this file only reads): channels.list(mine) + commentThreads.list(allThreadsRelatedToChannelId) +
// comments.list(parentId). https://developers.google.com/youtube/v3/docs/commentThreads/list — with an OAuth Bearer token
// Google answers 403 insufficientPermissions to youtube.readonly alone. Reading comments and replying to them
// (social-replies.mjs, comments.insert) both need youtube.force-ssl; there is deliberately no API-key read path.
// Threads API v1.0 (graph.threads.net, read only here): /me, /{user-id}/threads, /{user-id}/replies, /{media-id}/replies.
// https://developers.facebook.com/docs/threads/reply-management — replies are read with threads_read_replies.
const SETTINGS='socialInboxConnections',ROWS='socialInbox',BUDGET='socialInboxRequests',SUPPORTED=['instagram','facebook','youtube','threads'];
const THREADS_ORIGIN='https://graph.threads.net',THREADS_HOSTS=['threads.net','www.threads.net','threads.com','www.threads.com'];
// hide_status allowlist: only these (or no status) are shown to everyone. HIDDEN, COVERED, BLOCKED, RESTRICTED and any
// value Threads adds later count as hidden.
export const threadsVisible=value=>value==null||['NOT_HUSHED','UNHUSHED'].includes(value);
const YOUTUBE_FORCE_SSL='https://www.googleapis.com/auth/youtube.force-ssl',YOUTUBE_SCAN_REQUESTS=20;
const clean=(value,max=1000)=>typeof value==='string'?value.trim().slice(0,max):'';
const hash=value=>createHash('sha256').update(value).digest('hex');
const id=value=>typeof value==='string'&&/^\d{1,50}(?:_\d{1,50})?$/.test(value)?value:null;
const instant=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
const scopes=credentials=>new Set(typeof credentials?.scope==='string'?credentials.scope.split(/[ ,]+/).filter(Boolean):[]);
const validNextToken=value=>value.length>0&&value.length<=2000&&!/[\s\x00-\x1f\x7f]/.test(value);
const fail=(code,message,status=409,extra={})=>Object.assign(new Error(message),{code,status,inboxSafe:true,...extra});
// The YouTube Data API daily quota resets at 00:00 Pacific Time. A daily quota error waits for that reset plus 5 minutes,
// at most 6 hours and at least 1 minute. The Pacific offset is read at the target instant itself (two passes), so the
// 23- and 25-hour daylight-saving days still land on local midnight.
const pacificClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const pacificParts=ms=>Object.fromEntries(pacificClock.formatToParts(new Date(ms)).filter(part=>part.type!=='literal').map(part=>[part.type,Number(part.value)]));
function youtubeDailyRetryAt(nowMs){
  const today=pacificParts(nowMs),wall=Date.UTC(today.year,today.month-1,today.day+1);let guess=wall;
  for(let i=0;i<2;i++){const seen=pacificParts(guess);guess=wall-(Date.UTC(seen.year,seen.month-1,seen.day,seen.hour,seen.minute,seen.second)-guess);}
  return Math.max(nowMs+60000,Math.min(nowMs+6*3600000,guess+5*60000));
}
function sourceUrl(value,platform){try{if(typeof value!=='string'||value.length>4096)return '';const url=new URL(value),host=url.hostname.toLowerCase();if(platform==='threads'){if(url.protocol!=='https:'||url.username||url.password||url.port||!THREADS_HOSTS.includes(host))return '';url.search='';url.hash='';return url.href;}if(url.protocol!=='https:'||url.username||url.password||url.port||!(platform==='instagram'?['instagram.com','www.instagram.com']:platform==='youtube'?['youtube.com','www.youtube.com','m.youtube.com']:['facebook.com','www.facebook.com','m.facebook.com']).includes(host))return '';if(platform==='youtube'&&(url.pathname!=='/watch'||!youtubeVideoId(url.searchParams.get('v'))||url.searchParams.has('lc')&&!youtubeCommentId(url.searchParams.get('lc'))))return '';url.hash='';const keep=platform==='youtube'?['v','lc']:['id','story_fbid','fbid'];for(const key of [...url.searchParams.keys()])if(!keep.includes(key))url.searchParams.delete(key);return url.href;}catch{return '';}}
function youtubeVideoFromUrl(value){try{const url=new URL(value),host=url.hostname.replace(/^(www|m)\./,'').toLowerCase();const candidate=host==='youtu.be'?url.pathname.slice(1):host==='youtube.com'?(url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1]):null;return youtubeVideoId(candidate)?candidate:null;}catch{return null;}}
// Upload-only grants (youtube.readonly + youtube.upload) cannot list comment threads; only force-ssl reads (and replies).
const youtubeCommentsGranted=credentials=>scopes(credentials).has(YOUTUBE_FORCE_SSL);
const comparableUrl=value=>{try{const url=new URL(value),identity=new URLSearchParams();for(const key of ['fbid','id','story_fbid'])if(url.searchParams.has(key))identity.set(key,url.searchParams.get(key));return url.hostname.replace(/^www\./,'').toLowerCase().replace(/^threads\.com$/,'threads.net')+url.pathname.replace(/\/$/,'')+(identity.size?'?'+identity:'');}catch{return null;}};
function requiredScopes(channel,credentials){
  if(channel.platform==='youtube')return [YOUTUBE_FORCE_SSL];
  if(channel.platform==='threads')return [THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE,THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE];
  if(!['instagram','facebook'].includes(channel.platform))return [];
  if(channel.platform==='instagram')return credentials?.authType==='instagram-login'?['instagram_business_basic','instagram_business_manage_comments']:['instagram_basic','instagram_manage_comments','pages_read_engagement'];
  return ['pages_read_engagement','pages_read_user_content',...(credentials?.authType==='facebook-user'?['pages_show_list']:[])];
}
// Stored YouTube access tokens live one hour; the server renews them before every read, so only a token that cannot be
// renewed counts as expired here. The renewed token is checked again with fresh=true before any request.
function youtubeIssue(channel,credentials,at,fresh=false){
  if(!credentials?.accessToken)return ['NOT_CONNECTED','댓글 조회 권한이 있는 YouTube 계정을 연결해 주세요.'];
  if(channel.collectionDisabled)return ['NOT_CONNECTED','SNS 조회 연결이 해제돼 있어요.'];
  const expired=credentials.expiresAt&&(!instant(credentials.expiresAt)||Date.parse(credentials.expiresAt)<=Date.parse(at));
  if(expired&&(fresh||!credentials.refreshToken)||credentials.refreshExpiresAt&&(!instant(credentials.refreshExpiresAt)||Date.parse(credentials.refreshExpiresAt)<=Date.parse(at)))return ['AUTH_REQUIRED','YouTube 연결이 만료됐어요. 다시 연결해 주세요.'];
  if(credentials.authType!=='google-oauth')return ['AUTH_TYPE_REQUIRED','YouTube 댓글은 Google 로그인으로 연결한 채널에서만 읽어요.'];
  if(!youtubeChannelId(channel.externalId))return ['ACCOUNT_ID_REQUIRED','YouTube 채널 ID(UC…)를 먼저 확인해 주세요.'];
  if(!youtubeCommentsGranted(credentials))return ['SCOPES_REQUIRED','지금 연결에서 YouTube 댓글 조회 권한이 확인되지 않아요. 댓글 권한을 허용해 다시 연결해 주세요.',[YOUTUBE_FORCE_SSL]];
  return null;
}
// Threads reads need a threads-login token proven for reading replies (the callback's /replies probe) or holding both
// read scopes. Writing is judged separately in capability (threads_manage_replies + threads_content_publish).
function threadsIssue(channel,credentials,at){
  if(!credentials?.accessToken)return ['NOT_CONNECTED','댓글 조회 권한이 있는 Threads 계정을 연결해 주세요.'];
  if(channel.collectionDisabled)return ['NOT_CONNECTED','SNS 조회 연결이 해제돼 있어요.'];
  if(!instant(credentials.expiresAt)||Date.parse(credentials.expiresAt)<=Date.parse(at))return ['AUTH_REQUIRED','Threads 연결이 만료됐어요. 다시 연결해 주세요.'];
  if(credentials.authType!=='threads-login')return ['AUTH_TYPE_REQUIRED','Threads 댓글은 Threads 로그인으로 연결한 계정에서만 읽어요.'];
  if(!id(channel.externalId))return ['ACCOUNT_ID_REQUIRED','Threads 계정 ID를 먼저 확인해 주세요. 계정을 다시 연결해 주세요.'];
  const granted=scopes(credentials);
  if(credentials.capabilityVerification?.comments?.verifiedRead!==true&&!(granted.has(THREADS_BASIC_SCOPE)&&granted.has(THREADS_READ_REPLIES_SCOPE)))return ['SCOPES_REQUIRED','지금 연결에서 Threads 답글 읽기 권한이 확인되지 않아요. 댓글 권한을 허용해 다시 연결해 주세요.',[THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE].filter(scope=>!granted.has(scope))];
  return null;
}
function credentialIssue(channel,credentials,at,fresh=false){
  if(channel.platform==='youtube')return youtubeIssue(channel,credentials,at,fresh);
  if(channel.platform==='threads')return threadsIssue(channel,credentials,at);
  if(!['instagram','facebook'].includes(channel.platform))return ['UNSUPPORTED_PLATFORM','Instagram·Facebook 페이지, YouTube 채널, Threads 계정의 댓글만 자동으로 수집해요.'];
  if(!credentials?.accessToken)return ['NOT_CONNECTED','댓글 조회 권한이 있는 SNS 계정을 연결해 주세요.'];
  if(channel.collectionDisabled)return ['NOT_CONNECTED','SNS 조회 연결이 해제돼 있어요.'];
  if(credentials.expiresAt&&(!instant(credentials.expiresAt)||Date.parse(credentials.expiresAt)<=Date.parse(at)))return ['AUTH_REQUIRED','SNS 연결이 만료됐어요. 댓글 조회 권한을 허용해 다시 연결해 주세요.'];
  if(metaDataAccessExpired(channel,credentials,{purpose:'comments',requiredScopes:requiredScopes(channel,credentials),now:at}))return ['AUTH_REQUIRED','SNS 데이터 접근 권한이 만료됐어요. 다시 연결해 주세요.'];
  const types=channel.platform==='instagram'?['instagram-login','instagram-facebook','facebook-page']:['facebook-user','facebook-page'];
  if(!types.includes(credentials.authType))return ['AUTH_TYPE_REQUIRED','댓글 조회용 Instagram 로그인 또는 Facebook 페이지 연결을 확인해 주세요.'];
  if(channel.platform==='facebook'&&!id(channel.externalId))return ['ACCOUNT_ID_REQUIRED','Facebook 페이지를 먼저 조회해 공식 계정 ID를 확인해 주세요.'];
  if(channel.platform==='instagram'&&credentials.authType!=='instagram-login'&&!id(credentials.accountId||channel.externalId))return ['ACCOUNT_ID_REQUIRED','Instagram 프로페셔널 계정 ID를 확인해 주세요.'];
  const granted=scopes(credentials),missing=requiredScopes(channel,credentials).filter(scope=>!granted.has(scope));
  if(missing.length&&!hasVerifiedMetaComments(channel,credentials))return ['SCOPES_REQUIRED','지금 연결에서 댓글 조회 권한이 확인되지 않아요. 이 권한을 허용해 다시 연결해 주세요.',missing];
  return null;
}

/** Explicitly enabled, bounded imports. Graph responses never become executable URLs. */
// IG/FB: up to 300 collection reads in times and 450 reply reads in replyTimes per hour.
// The 600 combined cap leaves room for both. Each scan defaults to 50 requests and 300 comments.
// Threads and YouTube (no real-time Meta usage throttle / shared YouTube daily quota) keep 160 of 200 hourly reads,
// 40 requests/scan and 200 default maxComments.
const META_COLLECTION_LIMIT=300,META_TOTAL_READ_LIMIT=600,META_SCAN_REQUESTS=50,META_MAX_COMMENTS=300;
const DEFAULT_COLLECTION_LIMIT=160,DEFAULT_SCAN_REQUESTS=40,DEFAULT_MAX_COMMENTS=200,SCAN_HEADROOM=15;
const isMetaThrottledPlatform=platform=>platform==='instagram'||platform==='facebook';
const collectionLimitFor=channel=>isMetaThrottledPlatform(channel?.platform)?META_COLLECTION_LIMIT:DEFAULT_COLLECTION_LIMIT;
const scanRequestsFor=channel=>isMetaThrottledPlatform(channel?.platform)?META_SCAN_REQUESTS:DEFAULT_SCAN_REQUESTS;
const defaultMaxCommentsFor=channel=>isMetaThrottledPlatform(channel?.platform)?META_MAX_COMMENTS:DEFAULT_MAX_COMMENTS;
// Scheduled scans start at most once per interval per channel. YouTube waits 30 minutes (2026-12-14): every YouTube channel
// shares one Google project's 10,000 daily units, and a 5-minute scan per channel (channels.list mine + commentThreads.list,
// about 17 channels) spent ~10,200 units a day, so uploads failed with YOUTUBE_QUOTA from mid-morning KST. A manual sync()
// is not limited by this interval.
const SCAN_INTERVAL_MS=5*60000,YOUTUBE_SCAN_INTERVAL_MS=30*60000;
const scanIntervalFor=channel=>channel?.platform==='youtube'?YOUTUBE_SCAN_INTERVAL_MS:SCAN_INTERVAL_MS;
// Author fields added 2026-12-07 and threadExternalId 2026-12-08: rows saved before gain them without a revision bump.
const ADDED_FIELDS=new Set(['authorExternalId','isOwnComment','threadExternalId','rootExternalId']);
// youtubeOwnerCache (collectors.mjs createYoutubeOwnerCache) keeps a passed channels.list mine owner check per connection for
// a few hours; the server shares one with channel collection and post performance. Without it every scan checks again.
export function createSocialInboxProvider({store,getCredentials,fetchImpl=globalThis.fetch,clock=()=>new Date().toISOString(),youtubeOwnerCache=null}={}){
  if(!store)throw new TypeError('store is required');
  const now=()=>new Date(clock()).toISOString(),inFlight=new Set(),controllers=new Set(),idleWaiters=[];let closed=false,scanning=false,scanTask=null;
  function settleIdle(){if(!inFlight.size&&!scanning)for(const resolve of idleWaiters.splice(0))resolve();}
  const transaction=fn=>store.transaction(fn);
  function authorized(user,channelId,context={},manage=false){
    context.authorize?.();const live=store.get('users',user?.id),channel=store.get('channels',channelId);
    if(!live?.active)throw fail('AUTH_REQUIRED','현재 로그인 상태를 확인해 주세요.',401);
    if(!channel||channel.active===false||channel.hidden===true||!(manage?canManageOwners(live,channel):canWriteChannel(live,channel)))throw fail('CHANNEL_FORBIDDEN','댓글을 수집할 채널의 담당 권한을 확인해 주세요.',403);
    return {user:live,channel};
  }
  function channelMetaThrottle(channel,credentials=store.secret('channel:'+channel.id),atMs=Date.parse(now())){
    if(!['instagram','facebook'].includes(channel?.platform))return {level:'normal',stale:true,usage:null};
    const appKey=metaAppBucketKey(channel,credentials);
    return evaluateCombinedMetaThrottle(store.get(BUDGET,channel.id)?.metaUsage,appKey?store.get(BUDGET,appKey)?.metaUsage:null,atMs);
  }
  function saveMetaUsage(channel,credentials,parsedUsage){
    if(!parsedUsage)return;
    const appKey=parsedUsage.app?metaAppBucketKey(channel,credentials):null;
    transaction(()=>{
      const prev=store.get(BUDGET,channel.id)||{};
      store.put(BUDGET,channel.id,{...prev,metaUsage:mergeMetaUsage(prev.metaUsage,parsedUsage)});
      if(appKey){const prevApp=store.get(BUDGET,appKey)||{};store.put(BUDGET,appKey,{...prevApp,metaUsage:mergeMetaUsage(prevApp.metaUsage,{app:parsedUsage.app,observedAt:parsedUsage.app.observedAt})});}
    });
  }
  function capability(channel){
    const state=store.get(SETTINGS,channel.id),credentials=store.secret('channel:'+channel.id),issue=credentialIssue(channel,credentials,now());
    const reason=channel.active===false?'보관한 채널이에요.':issue?.[0]==='UNSUPPORTED_PLATFORM'?issue[1]:!state?.enabled?'이 계정의 댓글 자동 수집을 켜 주세요.':state.connectionVersion!==(channel.connectionVersion||0)?'계정 연결이나 담당이 바뀌었어요. 댓글 수집을 다시 설정해 주세요.':issue?.[1]||(['AUTH_REQUIRED','SCOPES_REQUIRED','ACCOUNT_MISMATCH','PAGE_ACCESS_REQUIRED'].includes(state.lastErrorCode)?state.lastError:null);
    // YouTube reads and replies with the same youtube.force-ssl grant (commentThreads.list needs it with OAuth), so a
    // readable channel can always reply and a channel without it is unavailable (SCOPES_REQUIRED) for both.
    const youtube=channel.platform==='youtube',threads=channel.platform==='threads',granted=scopes(credentials);
    // Threads replies are posts (reply_to_id), so they need threads_manage_replies and threads_content_publish proven at
    // connection time (threads_publishing_limit, writeStatus 'verified'). A merely requested grant (older connections
    // saved writeStatus 'requested') or one a send saw revoked never replies.
    const replyReady=youtube?!reason:threads?!reason&&credentials?.capabilityVerification?.comments?.writeStatus==='verified'&&granted.has(THREADS_MANAGE_REPLIES_SCOPE)&&granted.has(THREADS_PUBLISH_SCOPE):false;
    const throttle=channelMetaThrottle(channel,credentials),metaAppGroup=metaAppGroupId(channel,credentials);
    return {provider:youtube?'youtube':threads?'threads':'meta',mode:reason?'unavailable':'read-only',available:!reason,canSync:!reason,enabled:state?.enabled===true,kinds:['comment'],canReply:replyReady,...(youtube?{replyMode:reason?'unavailable':'reply',replyScope:YOUTUBE_FORCE_SSL}:threads?{replyMode:replyReady?'reply':'unavailable'}:{}),canReadMessages:false,reason:reason||'권한이 허용하는 최근 게시물의 댓글·답글을 읽어 와요. 지난 기록을 빠짐없이 가져오지는 못할 수 있어요.',requiredScopes:requiredScopes(channel,credentials),missingScopes:issue?.[2]||[],errorCode:reason?(issue?.[0]||state?.lastErrorCode||'NOT_ENABLED'):null,lastSyncedAt:state?.lastSyncedAt||null,lastAttemptAt:state?.lastAttemptAt||null,intervalMinutes:5,lastStatus:state?.lastStatus||null,lastError:state?.lastError||null,coverage:state?.coverage||null,metaUsage:throttle.usage,throttleLevel:throttle.level,metaAppGroup};
  }
  function settings(user){const live=store.get('users',user?.id);return {supports:{comments:true,directMessages:false,replies:false},channels:live?.active?store.all('channels').filter(c=>c.active!==false&&c.hidden!==true&&canReadChannel(live,c)).map(c=>{const cap=capability(c);return {channelId:c.id,...cap,canConfigure:SUPPORTED.includes(c.platform)&&canManageOwners(live,c),canSync:canWriteChannel(live,c)&&cap.canSync};}):[]};}
  function configure(user,input={},context={}){
    const {channel}=authorized(user,input.channelId,context,true);if(input.enabled!==true&&input.enabled!==false)throw fail('INVALID_SETTINGS','댓글 수집 사용 여부를 선택해 주세요.',400);
    if(!SUPPORTED.includes(channel.platform))throw fail('UNSUPPORTED_PLATFORM','Instagram·Facebook 페이지, YouTube 채널, Threads 계정만 연결할 수 있어요.',400);
    // The progress revision never goes back: rows keep the revision they were first saved under (firstSyncRevision) and a gap
    // closes only on a row first saved before it opened, so a reset cursor keeps counting from the saved revision.
    const previous=store.get(SETTINGS,channel.id)||{},prevRev=Number.isSafeInteger(previous.progress?.revision)&&previous.progress.revision>0?previous.progress.revision:0;
    store.put(SETTINGS,channel.id,{...previous,id:channel.id,enabled:input.enabled,version:randomUUID(),connectionVersion:channel.connectionVersion||0,updatedBy:user.id,updatedAt:now(),lastError:null,lastErrorCode:null,progress:prevRev?{revision:prevRev}:null});return {channelId:channel.id,...capability(channel)};
  }
  // Legacy reads stay in times until they expire. Threads and YouTube still share one array.
  function reserveRequest(channelId){
    transaction(()=>{
      const at=Date.parse(now()),row=store.get(BUDGET,channelId)||{},channel=store.get('channels',channelId);
      const meta=isMetaThrottledPlatform(channel?.platform),limit=collectionLimitFor(channel);
      const times=(Array.isArray(row.times)?row.times:[]).filter(t=>Number.isFinite(t)&&t>at-3600000);
      const replyTimes=meta?(Array.isArray(row.replyTimes)?row.replyTimes:[]).filter(t=>Number.isFinite(t)&&t>at-3600000):[];
      const collectionBlocked=times.length>=limit,totalBlocked=meta&&times.length+replyTimes.length>=META_TOTAL_READ_LIMIT;
      if(row.retryAt>at||collectionBlocked||totalBlocked){
        const expireAt=(list,cap)=>{
          const sorted=[...list].sort((a,b)=>a-b),idx=sorted.length-cap;
          return (idx>=0?sorted[idx]:at)+3600000;
        };
        const collectionNext=collectionBlocked?expireAt(times,limit):0;
        const totalNext=totalBlocked?expireAt([...times,...replyTimes],META_TOTAL_READ_LIMIT):0;
        const nextMs=Math.max(row.retryAt||0,collectionNext,totalNext);
        throw fail('RATE_LIMIT','댓글 조회 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,nextRetryAt:new Date(nextMs).toISOString(),...(row.retryAt>at?{}:{localCollectionLimit:true})});
      }
      store.put(BUDGET,channelId,{times:[...times,at],...(meta&&replyTimes.length?{replyTimes}:{}),retryAt:row.retryAt||null,...(row.metaUsage?{metaUsage:row.metaUsage}:{})});
    });
  }
  async function sync(user,input={},context={}){
    if(closed)throw fail('INBOX_STOPPED','댓글 수집기가 멈춰 있어 새 요청을 받지 않아요.',503);
    const initial=authorized(user,input.channelId,context),channel=initial.channel,state=store.get(SETTINGS,channel.id),ready=capability(channel);
    if(!ready.canSync)throw fail(ready.errorCode||'NOT_AVAILABLE',ready.reason);
    if(inFlight.has(channel.id))return {channelId:channel.id,status:'running',imported:0,updated:0};
    const scanLimit=scanRequestsFor(channel);
    const maxPosts=input.maxPosts??10,maxComments=input.maxComments??defaultMaxCommentsFor(channel),maxRequests=input.maxRequests??scanLimit;
    if(!Number.isInteger(maxPosts)||maxPosts<1||maxPosts>25||!Number.isInteger(maxComments)||maxComments<1||maxComments>1000)throw fail('INVALID_LIMIT','한 번에 게시물 1~25개, 댓글 1~1000개까지 확인할 수 있어요.',400);
    if(!Number.isInteger(maxRequests)||maxRequests<1)throw fail('INVALID_LIMIT','한 번에 쓸 댓글 조회 요청 수를 확인해 주세요.',400);
    // Real-time Meta usage guard on both manual sync() and scheduled scanDue().
    const startThrottle=channelMetaThrottle(channel);
    if(startThrottle.level==='pause'){
      const u=startThrottle.usage,obsMs=u?.observedAt?Date.parse(u.observedAt):NaN,regainMs=u?.regainUntil?Date.parse(u.regainUntil):NaN;
      const pauseMs=startThrottle.pauseUntil?Date.parse(startThrottle.pauseUntil):NaN;
      const retryMs=Number.isFinite(pauseMs)?pauseMs:Math.max(Number.isFinite(regainMs)?regainMs:0,Number.isFinite(obsMs)?obsMs+META_USAGE_TTL_MS:Date.parse(now())+META_USAGE_TTL_MS);
      throw fail('RATE_LIMIT','Meta API 사용량이 높아 댓글 수집을 잠시 쉬고 있어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,metaUsageThrottled:true,nextRetryAt:new Date(retryMs).toISOString(),metaThrottle:{level:startThrottle.level,usage:u,appGroup:metaAppGroupId(channel,store.secret('channel:'+channel.id))}});
    }
    // effectiveRequestLimit: a scheduled scan passes the hourly requests still left (maxRequests). Reaching it is a bounded,
    // saved stop (partial, reason budget-headroom), never a RATE_LIMIT failure in the middle of a scan.
    let effectiveRequestLimit=Math.min(scanLimit,maxRequests);
    if(startThrottle.level==='slow')effectiveRequestLimit=Math.min(effectiveRequestLimit,Math.max(1,Math.floor(scanLimit/2)));
    const youtubeLimit=Math.min(YOUTUBE_SCAN_REQUESTS,effectiveRequestLimit);
    let budgetCapped=effectiveRequestLimit<scanLimit;
    // YouTube plans at most YOUTUBE_SCAN_REQUESTS a run, so only a budget below that caps it (maxRequests 30 does not).
    const youtubeBudgetCapped=maxRequests<YOUTUBE_SCAN_REQUESTS;
    // Another reader (replies) can take the last of collection's hourly share after a scan started: once collection is
    // under way that ends the scan as a saved partial result (budget-headroom), never a RATE_LIMIT failure.
    const localLimit=error=>error?.code==='RATE_LIMIT'&&error.localCollectionLimit===true||error?.code==='SCAN_LIMIT'&&error.metaUsageThrottled===true;
    const controller=new AbortController();controllers.add(controller);context={...context,signal:context.signal?AbortSignal.any([context.signal,controller.signal]):controller.signal};
    inFlight.add(channel.id);let tokenFingerprint,requests=0,partial=false,progress=null,recentStatus='not-polled',expectedRevision=state.progress?.revision||0;
    const partialReasons=new Set();
    function limited(reason){partial=true;partialReasons.add(reason);}
    const warnings=[],counts={recentPosts:0,historyPosts:0,recentComments:0,historyComments:0};let imported=0,updated=0,unchanged=0;
    const initialAuthority=hash(JSON.stringify([channel.ownerIds,channel.teamId,initial.user.role,initial.user.teamId]));
    function check(){
      const live=authorized(user,channel.id,context).channel,config=store.get(SETTINGS,channel.id);
      if(!config?.enabled||config.version!==state.version||(live.connectionVersion||0)!==(channel.connectionVersion||0))throw fail('CONNECTION_CHANGED','댓글을 읽는 동안 담당이나 연결 설정이 바뀌었어요. 읽은 결과는 저장하지 않았어요.');
      if(tokenFingerprint&&hash(store.secret('channel:'+channel.id)?.accessToken||'')!==tokenFingerprint)throw fail('CONNECTION_CHANGED','댓글 조회 연결이 바뀌었어요. 읽은 결과는 저장하지 않았어요.');
      const actor=store.get('users',user.id);
      if(hash(JSON.stringify([live.ownerIds,live.teamId,actor?.role,actor?.teamId]))!==initialAuthority)throw fail('CONNECTION_CHANGED','댓글 수집 권한이 바뀌었어요. 마지막으로 저장한 위치에서 다시 확인해 주세요.');
      if(context.signal?.aborted)throw fail('CANCELLED','댓글 수집이 취소됐어요.');
    }
    // YouTube: bounded recent + history passes over commentThreads(allThreadsRelatedToChannelId, order=time), like Meta.
    // Each run first reads the newest pages (until it meets a thread saved by an earlier run or uses its recent share),
    // then continues the history page cursor saved in state.progress (bound to connectionVersion and settings.version)
    // until the oldest page. maxPosts caps the distinct videos and maxComments the saved comments (top-level + replies)
    // of a run. A page cut by a limit stays as the cursor with the ids already handled, so no thread is ever skipped.
    async function syncYouTube(credentials){
      const channelId=channel.externalId,origin='https://www.googleapis.com';
      async function api(path,params){
        check();if(requests>=youtubeLimit)throw fail('SCAN_LIMIT','한 번에 할 수 있는 댓글 조회량을 다 썼어요.',429,{partial:true});reserveRequest(channel.id);requests++;
        const url=new URL('/youtube/v3/'+path,origin);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null)url.searchParams.set(key,String(value));
        let response;try{response=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+credentials.accessToken,Accept:'application/json'},signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('PROVIDER_NETWORK','YouTube에서 댓글 조회 응답을 받지 못했어요.',502,{retryable:true});}check();
        let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const body=await response.text();if(Buffer.byteLength(body)>2*1024*1024)throw Error();data=JSON.parse(body);}catch{throw fail('INVALID_RESPONSE','YouTube 댓글 응답을 읽을 수 없어요.',502);}check();
        const reasons=Array.isArray(data?.error?.errors)?data.error.errors.map(e=>e?.reason):[];
        if(response.status===429||reasons.some(reason=>['quotaExceeded','rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded'].includes(reason))){
          const retryAt=reasons.includes('quotaExceeded')||reasons.includes('dailyLimitExceeded')?youtubeDailyRetryAt(Date.parse(now())):Date.parse(now())+3600000;const budget=store.get(BUDGET,channel.id)||{};store.put(BUDGET,channel.id,{...budget,retryAt});
          throw fail('RATE_LIMIT','YouTube 댓글 조회 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,nextRetryAt:new Date(retryAt).toISOString()});
        }
        if(response.status===403&&reasons.includes('commentsDisabled'))return {commentsDisabled:true};
        // comments.list(parentId) of a top-level comment deleted on YouTube: the caller decides whether that is fatal.
        if(response.status===404&&reasons.includes('commentNotFound')&&path==='comments')throw fail('COMMENT_GONE','YouTube에서 원댓글이 삭제돼 답글을 읽을 수 없어요.',502);
        // An expired or foreign pageToken: the caller drops its saved cursor and the next run starts that list again.
        if(response.status===400&&reasons.includes('invalidPageToken')&&params.pageToken)throw fail('CURSOR_REJECTED','YouTube의 이어 읽기 위치가 만료됐어요. 다음 확인에서 처음부터 다시 읽어요.',502);
        // A token without youtube.force-ssl gets 403 insufficientPermissions; the channel stays unavailable until reconnected.
        if(response.status===403&&reasons.includes('insufficientPermissions'))throw fail('SCOPES_REQUIRED','지금 연결에서 YouTube 댓글 조회 권한이 확인되지 않아요. 댓글 권한을 허용해 다시 연결해 주세요.',409,{missingScopes:[YOUTUBE_FORCE_SSL]});
        if([401,403].includes(response.status))throw fail('AUTH_REQUIRED','YouTube 댓글 조회 토큰이나 권한이 만료됐어요. 다시 연결해 주세요.',409);
        if(response.status<200||response.status>=300||data?.error)throw fail('PROVIDER_REJECTED','YouTube가 댓글 조회 요청을 거절했어요. 채널·권한 상태를 확인해 주세요.',502);
        return data;
      }
      if(credentials.accountId&&credentials.accountId!==channelId)throw fail('ACCOUNT_MISMATCH','연결한 YouTube 계정이 SYNK 채널과 달라요.');
      // The owner-check identity is fixed before the request; any check that does not pass, an error included, drops the earlier pass.
      const ownerTicket=youtubeOwnerCache?.start(channel,credentials);
      if(!ownerTicket?.verified(channelId)){
        let mine;
        try{mine=await api('channels',{part:'id',mine:'true',maxResults:50});}catch(error){ownerTicket?.failed(channelId);throw error;}
        if(!Array.isArray(mine?.items)||!mine.items.some(item=>item?.id===channelId)){ownerTicket?.failed(channelId);throw fail('ACCOUNT_MISMATCH','연결한 YouTube 계정이 SYNK 채널과 달라요.');}
        ownerTicket?.passed(channelId);
      }
      progress=loadYouTubeProgress(state.progress,youtubeProgressBinding(channel,state));
      const rowKey=externalId=>'youtube:'+hash('youtube:'+channelId+':'+externalId);
      const commentText=snippet=>typeof snippet?.textDisplay==='string'?snippet.textDisplay:typeof snippet?.textOriginal==='string'?snippet.textOriginal:'';
      function normalize(comment,videoId,parentId=null){
        const snippet=comment?.snippet;if(!youtubeCommentId(comment?.id)||!snippet||parentId&&snippet.parentId!==undefined&&snippet.parentId!==parentId)throw fail('INVALID_RESPONSE','YouTube 댓글 응답의 ID가 올바르지 않아요.',502);
        if(snippet.videoId!==undefined&&snippet.videoId!==videoId)throw fail('INVALID_RESPONSE','YouTube 댓글이 다른 영상에 연결돼 있어요.',502);
        const body=commentText(snippet),author=youtubeChannelId(snippet.authorChannelId?.value)?snippet.authorChannelId.value:null,own=author===channelId;
        const url=sourceUrl('https://www.youtube.com/watch?v='+videoId+'&lc='+encodeURIComponent(comment.id),'youtube');
        return {externalId:comment.id,authorExternalId:author,isOwnComment:own,nativePostId:videoId,parentExternalId:parentId,author:clean(snippet.authorDisplayName,120),text:clean(body,10000),remoteCreatedAt:instant(snippet.publishedAt),url,contentTruncated:body.length>10000,
          hidden:typeof snippet.moderationStatus==='string'&&snippet.moderationStatus!=='published'};
      }
      const collectors=new Map(),published=new Map(),childIndex=new Map();
      for(const p of store.all('posts'))if(p.channelId===channel.id&&p.source==='api:youtube'&&!collectors.has(p.externalId))collectors.set(p.externalId,p);
      for(const j of store.all('socialPublishJobs'))if(j.channelId===channel.id&&j.status==='published'){const video=youtubeVideoFromUrl(j.publicationUrl);if(video){if(!published.has(video))published.set(video,[]);published.get(video).push(j);}}
      const addChild=row=>{let keys=childIndex.get(row.parentExternalId);if(!keys)childIndex.set(row.parentExternalId,keys=new Set());keys.add(row.id);};
      for(const row of store.view(ROWS))if(row.parentExternalId&&row.channelId===channel.id&&row.source==='api:youtube')addChild(row);
      // firstSyncRevision: the progress revision when the row was first saved (never changed later; rows saved before it
      // existed read as 0). A gap in the newest pages closes only on a comment first saved before the gap opened.
      function save(raw,at,proof=null){
        const {hidden,...item}=raw,key=rowKey(item.externalId),old=store.get(ROWS,key);
        if(old&&old.channelId!==channel.id)throw fail('DUPLICATE_ACCOUNT','같은 SNS 댓글이 다른 채널에 연결돼 있어요.');
        const matches=published.get(item.nativePostId)||[],collector=collectors.get(item.nativePostId);
        const postId=old?.postId||(matches.length===1?matches[0].postId:''),same=old&&Object.entries(item).every(([k,v])=>old[k]===v||ADDED_FIELDS.has(k)&&old[k]===undefined)&&old.postId===postId&&old.collectorPostId===(collector?.id||null);
        const metaAccountReply=proof?{...(old?.metaAccountReply||{}),source:'youtube-read',connectionVersion:channel.connectionVersion||0,confirmed:!hidden,hidden,deleted:false}:old?.metaAccountReply||null;
        const proofChanged=Boolean(proof&&old&&['source','connectionVersion','confirmed','hidden','deleted'].some(k=>old.metaAccountReply?.[k]!==metaAccountReply[k]&&!(k==='deleted'&&old.metaAccountReply?.deleted===undefined)));
        const fresh=same&&!proofChanged;
        const row={...old,...item,id:key,channelId:channel.id,postId,collectorPostId:collector?.id||null,kind:'comment',source:'api:youtube',sourceAccountId:channelId,revision:(old?.revision||0)+(fresh?0:1),status:old?.status||'open',assigneeId:old?.assigneeId||initial.user.id,replyDraft:old?.replyDraft||'',outboundSent:old?.outboundSent===true,createdBy:old?.createdBy||user.id,createdAt:old?.createdAt||at,updatedAt:fresh?old.updatedAt:at,importedAt:old?.importedAt||at,lastCollectedAt:at,metaAccountReply,...(old?{}:{firstSyncRevision:expectedRevision})};
        store.put(ROWS,key,row);if(!old&&row.parentExternalId)addChild(row);if(!old)imported++;else if(!fresh)updated++;else unchanged++;return row;
      }
      // Own replies seen on the thread prove an answer (author channel id match). A thread whose replies are all listed is
      // complete: own reply rows missing from that full list were deleted on YouTube and stop counting as answers.
      // observedAt is when the request started, so a slow response cannot replace newer evidence (e.g. a reply preview).
      // listedComplete: every reply id was listed to the last page, but some author ids were unreadable, so the read is not
      // complete. Own reply rows missing from that full list were still deleted on YouTube (dropped from proof and marked
      // deleted), while earlier proof still listed (its author id unreadable now) is kept.
      // hiddenIds: own replies this read saw as not public (heldForReview, likelySpam, ...), whether or not their rows were
      // saved under the comment limit. They never prove an answer and their reply rows stop counting at once.
      // Returns {row, applied}: applied is false when newer evidence turned this read away, so the caller must not mark the
      // thread as scanned (replyScannedAt).
      function evidence(parent,ownReplies,complete,observedAt,listedIds,{listedComplete=false,hiddenIds=new Set()}={}){
        const live=store.get(ROWS,parent.id)||parent,prior=live.externalReplyEvidence,priorBound=prior?.source==='youtube-read'&&prior.sourceAccountId===channelId&&prior.connectionVersion===(channel.connectionVersion||0);
        if(priorBound&&Date.parse(prior.observedAt)>Date.parse(observedAt))return {row:live,applied:false};
        // A partial read adds to the earlier proof: the full metaReplyProofIds list, not the 20 ids shown in replyIds.
        const priorIds=Array.isArray(live.metaReplyProofIds)?live.metaReplyProofIds:prior?.replyIds||[],proven=new Set(priorIds);
        const visible=ownReplies.filter(reply=>!reply.hidden&&!hiddenIds.has(reply.externalId));
        // A partial read that only sees replies already proven, and hides none of them, adds nothing: observedAt stays, so a
        // run's own full read that began earlier (a newest pass that only saw a known embedded own reply) cannot turn it away.
        const hidesProof=[...hiddenIds].some(id=>proven.has(id)||store.get(ROWS,rowKey(id))?.metaAccountReply?.confirmed===true);
        if(!complete&&!listedComplete&&priorBound&&!hidesProof&&visible.every(reply=>proven.has(reply.externalId)))return {row:live,applied:true};
        // Every write that changes the proof records this read's start (observedAt), adding writes too: an own reply saved now
        // is never removed by an older read that began before it was seen. A full listing is always read inside one run and
        // writes its evidence once at its end (see resumeReplyCursor), so no earlier listing waits on an older observedAt.
        const listed=complete||listedComplete;
        for(const key of childIndex.get(live.externalId)||[]){
          const child=store.get(ROWS,key);
          if(!child||child.channelId!==channel.id||child.source!=='api:youtube'||child.parentExternalId!==live.externalId||child.metaAccountReply?.confirmed!==true)continue;
          const hiddenNow=hiddenIds.has(child.externalId);
          if(!hiddenNow&&(!listed||listedIds.has(child.externalId)))continue;
          store.put(ROWS,child.id,{...child,metaAccountReply:{...child.metaAccountReply,confirmed:false,...(hiddenNow?{hidden:true}:{deleted:true})},revision:(child.revision||0)+1,updatedAt:observedAt});updated++;
        }
        const keep=id=>youtubeCommentId(id)&&!hiddenIds.has(id)&&(!listedComplete||listedIds.has(id)&&store.get(ROWS,rowKey(id))?.metaAccountReply?.hidden!==true);
        const ids=[...new Set([...visible.map(reply=>reply.externalId),...(!complete&&priorBound?priorIds.filter(keep):[])])].sort();
        if(!ids.length&&!priorBound)return {row:live,applied:true};
        // The newest of every reply still proven: those seen now, the earlier proof's latest reply, and the other kept ids
        // (dated from their saved rows). A tail read that finds an older own reply (21:55) never replaces a newer one already
        // proven (22:00), and a kept proof never loses its latest reply when the newest one was deleted.
        const candidates=new Map();
        for(const reply of visible)candidates.set(reply.externalId,reply.remoteCreatedAt||null);
        if(priorBound&&prior?.latestReplyExternalId&&ids.includes(prior.latestReplyExternalId)&&!candidates.has(prior.latestReplyExternalId))candidates.set(prior.latestReplyExternalId,prior.latestReplyAt||null);
        for(const id of ids)if(!candidates.has(id))candidates.set(id,store.get(ROWS,rowKey(id))?.remoteCreatedAt||null);
        const latest=[...candidates].map(([externalId,remoteCreatedAt])=>({externalId,remoteCreatedAt})).filter(reply=>ids.includes(reply.externalId)).sort((a,b)=>(b.remoteCreatedAt||'').localeCompare(a.remoteCreatedAt||'')||b.externalId.localeCompare(a.externalId))[0]||null;
        const next={source:'youtube-read',method:'author-id-match',connectionVersion:channel.connectionVersion||0,sourceAccountId:channelId,replyIds:ids.slice(0,20),replyCount:ids.length,replySetHash:hash(JSON.stringify(ids)),latestReplyExternalId:latest?.externalId||null,latestReplyAt:latest?.remoteCreatedAt||null,observedAt,complete};
        const changed=!prior||['replySetHash','complete','connectionVersion','sourceAccountId','latestReplyAt'].some(key=>prior[key]!==next[key]);
        const row={...live,externalReplyEvidence:next,metaReplyProofIds:ids,metaReplyCompleteAt:complete?observedAt:live.metaReplyCompleteAt||null,revision:live.revision+(changed?1:0),updatedAt:changed?observedAt:live.updatedAt};
        store.put(ROWS,live.id,row);if(changed)updated++;return {row,applied:true};
      }
      // commentThreads.list embeds at most 5 replies; longer threads are read with comments.list(parentId) inside the
      // scan's request budget. A thread not read to the end stays incomplete instead of claiming "no own reply".
      // Once comments.list answered, only its items form the reply list: the thread's older embedded copy is dropped, so a
      // reply deleted between the two requests cannot stay behind as ghost evidence. pageOf keeps the page token each
      // reply came from, so a thread cut by maxComments can resume exactly where its saved rows stop.
      let requestLimit=youtubeLimit;
      async function allReplies(parent,embedded){
        const listed=new Map(),pageOf=new Map(),tokens=new Set();let pageToken,read=false;
        const replies=()=>read?[...listed.values()]:embedded;
        while(true){
          // nextPageToken is the page to read next (null: from the first page), so a reply cursor resumes exactly there.
          if(budgetOut||requests>=requestLimit){limited(budgetOut||youtubeBudgetCapped&&requests>=youtubeLimit?'budget-headroom':'reply-budget-limit');return {replies:replies(),complete:false,pageOf,nextPageToken:read?(pageToken||null):null,gone:false};}
          let result;
          try{result=await api('comments',{part:'snippet',parentId:parent.externalId,maxResults:100,textFormat:'plainText',pageToken});}
          catch(error){
            if(localLimit(error)){budgetOut=true;limited('budget-headroom');return {replies:replies(),complete:false,pageOf,nextPageToken:read?(pageToken||null):null,gone:false};}
            // A parent deleted on YouTube ends only its own thread; the other threads on the page are still saved.
            if(error.code==='COMMENT_GONE'){warnings.push('답글을 읽던 원댓글이 YouTube에서 삭제돼 그 답글은 더 읽지 않아요.');return {replies:replies(),complete:false,pageOf,nextPageToken:null,gone:true};}
            if(error.code!=='CURSOR_REJECTED')throw error;limited('cursor-unavailable');warnings.push('답글 목록의 이어 읽기 위치가 만료돼 다음 확인에서 다시 읽어요.');return {replies:replies(),complete:false,pageOf,nextPageToken:null,gone:false};
          }
          if(result?.commentsDisabled){warnings.push('답글을 읽던 댓글의 영상에서 댓글이 꺼져 그 답글은 더 읽지 않아요.');return {replies:replies(),complete:false,pageOf,nextPageToken:null,gone:true};}
          if(!Array.isArray(result?.items)||result.items.length>100)throw fail('INVALID_RESPONSE','YouTube 답글 목록을 확인하지 못했어요.',502);
          read=true;
          for(const reply of result.items){const item=normalize(reply,parent.nativePostId,parent.externalId);if(!listed.has(item.externalId))pageOf.set(item.externalId,pageToken||null);listed.set(item.externalId,item);}
          const next=result.nextPageToken;if(!next)return {replies:replies(),complete:true,pageOf,nextPageToken:null,gone:false};
          if(typeof next!=='string'||!validNextToken(next)||tokens.has(next)){limited('cursor-unavailable');return {replies:replies(),complete:false,pageOf,nextPageToken:pageToken||null,gone:false};}
          tokens.add(next);pageToken=next;
        }
      }
      // A thread whose replies exceed a run's comment limit leaves a cursor (parent, video, page token, ids saved on that
      // page) in replyCursors, a FIFO queue of at most YOUTUBE_REPLY_CURSORS threads. The next run first saves the
      // remaining replies from there, oldest cursor first, inside its comment, post and request limits. A cursor whose
      // parent comment was deleted (404 commentNotFound) or whose comments were turned off (403 commentsDisabled) is
      // dropped with a warning and the rest of the run goes on.
      function addReplyCursor(cursor){
        const queue=progress.replyCursors||[];
        // A cursor already waiting for this thread usually stands further along than a fresh one, so it is kept.
        if(queue.some(other=>other.parentId===cursor.parentId))return;
        // A full queue keeps its waiting cursors (some already part-way through a long thread) and skips the new one, so
        // threads cut by the request limit never push out a tail that is still being read. The skipped thread is offered
        // again whenever a later run reads it and finds it unfinished.
        if(queue.length>=YOUTUBE_REPLY_CURSORS){warnings.push('남은 답글을 이어 읽을 댓글이 이미 많아 새 댓글의 남은 답글은 앞선 댓글을 다 읽은 뒤 이어 읽어요.');return;}
        progress.replyCursors=[...queue,cursor];
      }
      const setReplyCursor=(parentId,cursor)=>{progress.replyCursors=cursor?(progress.replyCursors||[]).map(other=>other.parentId===parentId?cursor:other):(progress.replyCursors||[]).filter(other=>other.parentId!==parentId);};
      async function resumeReplies(limit){
        let saved=0;
        for(const cursor of [...(progress.replyCursors||[])]){
          if(saved>=limit){limited('reply-tail-limit');break;}
          if(budgetOut)break;
          if(requests>=requestLimit){limited(youtubeBudgetCapped&&requests>=youtubeLimit?'budget-headroom':'reply-budget-limit');break;}
          const parentRow=store.get(ROWS,rowKey(cursor.parentId));
          if(!parentRow||parentRow.channelId!==channel.id||parentRow.source!=='api:youtube'||parentRow.nativePostId!==cursor.videoId){checkpoint(()=>setReplyCursor(cursor.parentId,null));continue;}
          // The thread's video counts toward maxPosts like any other video read in this run (once per run, whichever lane).
          if(!visitedVideos.has(cursor.videoId)&&visitedVideos.size>=maxPosts){limited('reply-tail-post-limit');continue;}
          saved+=await resumeReplyCursor(cursor,parentRow,limit-saved);
        }
        return saved;
      }
      // A reply cursor is only the place to resume saving rows. Reply evidence comes from what one call read: a call that
      // starts on the first page (pageToken null) and reads every page to the last one, each handled to its last item, lists
      // every reply in one atomic read, so own reply rows missing from it were deleted on YouTube. With every author id
      // readable it is complete proof; otherwise a complete listing only (see evidence listedComplete). The pages of that
      // read are collected here and the evidence is written once, at the checkpoint of the page where the call stops, with
      // the start time of its first page: a middle page that finds a new or hidden own reply never writes on its own, so it
      // cannot turn away the read it belongs to. A first page cut by the limit is read again whole on the next run, and only
      // the run that saves its last row writes the full listing, from the response it just read: a reply listed by an
      // earlier run but deleted before it was saved never becomes proof. A thread continued from a later page (a tail over
      // several runs) never claims a full listing: it only adds the own replies it saved and the hidden ones it saw.
      async function resumeReplyCursor(cursor,parentRow,limit){
        let token=cursor.pageToken,seen=new Set(cursor.seenIds),saved=0,firstStartedAt=null,runUnverified=false;
        const tokens=new Set(),fromFirst=cursor.pageToken===null,runOwn=new Map(),runSavedOwn=new Map(),runHidden=new Set(),runListed=new Set();
        // Partial evidence: own replies saved by this call that are not proven yet, and own replies seen as not public.
        function addPartial(){
          const live=store.get(ROWS,parentRow.id);if(!live)return;
          const known=new Set(Array.isArray(live.metaReplyProofIds)?live.metaReplyProofIds:live.externalReplyEvidence?.replyIds||[]),own=[...runSavedOwn.values()].filter(item=>!known.has(item.externalId));
          if(own.length||runHidden.size)evidence(live,own,false,firstStartedAt||now(),new Set(),{hiddenIds:runHidden});
        }
        function addComplete(at){
          const live=store.get(ROWS,parentRow.id);if(!live)return;
          const {applied}=evidence(live,[...runOwn.values()],!runUnverified,firstStartedAt,runListed,{listedComplete:runUnverified,hiddenIds:runHidden});
          if(applied){const scanned=store.get(ROWS,parentRow.id);store.put(ROWS,scanned.id,{...scanned,replyScannedAt:at});}
        }
        while(true){
          if(saved>=limit){limited('reply-tail-limit');return saved;}
          if(budgetOut||requests>=requestLimit){limited(budgetOut||youtubeBudgetCapped&&requests>=youtubeLimit?'budget-headroom':'reply-budget-limit');return saved;}
          const startedAt=now();let result;
          try{result=await api('comments',{part:'snippet',parentId:cursor.parentId,maxResults:100,textFormat:'plainText',pageToken:token||undefined});}
          catch(error){
            if(localLimit(error)){budgetOut=true;limited('budget-headroom');if(firstStartedAt)checkpoint(()=>addPartial());return saved;}
            if(error.code==='COMMENT_GONE'){warnings.push('남은 답글을 이어 읽던 원댓글이 YouTube에서 삭제돼 그 답글은 더 읽지 않아요.');checkpoint(()=>setReplyCursor(cursor.parentId,null));return saved;}
            if(error.code!=='CURSOR_REJECTED')throw error;
            limited('cursor-unavailable');warnings.push('긴 답글 목록의 이어 읽기 위치가 만료돼 다음 확인에서 처음부터 다시 읽어요.');checkpoint(()=>{addPartial();setReplyCursor(cursor.parentId,{parentId:cursor.parentId,videoId:cursor.videoId,pageToken:null,seenIds:[]});});return saved;
          }
          if(result?.commentsDisabled){warnings.push('남은 답글을 이어 읽던 댓글의 영상에서 댓글이 꺼져 그 답글은 더 읽지 않아요.');checkpoint(()=>setReplyCursor(cursor.parentId,null));return saved;}
          if(!Array.isArray(result?.items)||result.items.length>100)throw fail('INVALID_RESPONSE','YouTube 답글 목록을 확인하지 못했어요.',502);
          const items=result.items.map(reply=>normalize(reply,cursor.videoId,cursor.parentId));firstStartedAt??=startedAt;
          for(const item of items){
            runListed.add(item.externalId);if(!item.authorExternalId)runUnverified=true;
            if(!item.isOwnComment)continue;
            if(item.hidden){runHidden.add(item.externalId);runOwn.delete(item.externalId);}else{runOwn.set(item.externalId,item);runHidden.delete(item.externalId);}
          }
          const fresh=items.filter(item=>!seen.has(item.externalId)),take=fresh.slice(0,limit-saved),next=result.nextPageToken,whole=take.length===fresh.length;let after;
          for(const item of take)if(item.isOwnComment&&!item.hidden)runSavedOwn.set(item.externalId,item);
          if(!whole)after={parentId:cursor.parentId,videoId:cursor.videoId,pageToken:token||null,seenIds:[...seen,...take.map(item=>item.externalId)].slice(-100)};
          else if(!next)after=null;
          else if(typeof next!=='string'||!validNextToken(next)||tokens.has(next)){limited('cursor-unavailable');warnings.push('긴 답글 목록을 끝까지 이어 읽지 못했어요.');after=null;}
          else after={parentId:cursor.parentId,videoId:cursor.videoId,pageToken:next,seenIds:[]};
          // The call stops on this page when the page is cut, the thread ends, or the next page cannot be read inside the
          // limits (the same checks the loop makes before its next request): the evidence is written with this checkpoint.
          const finished=fromFirst&&!next&&whole,stops=!after||!whole||saved+take.length>=limit||requests>=requestLimit;
          checkpoint(at=>{
            if(take.length){visitedVideos.add(cursor.videoId);if(!laneVideos.history.has(cursor.videoId)){laneVideos.history.add(cursor.videoId);counts.historyPosts++;}}
            for(const item of take){save(item,at,item.isOwnComment);counts.historyComments++;}
            if(finished)addComplete(at);else if(stops)addPartial();
            setReplyCursor(cursor.parentId,after);
          });
          saved+=take.length;
          if(!after||!whole)return saved;
          tokens.add(next);token=next;seen=new Set();
        }
      }
      function checkpoint(fn){
        const at=now();
        transaction(()=>{
          check();const current=store.get(SETTINGS,channel.id);
          if((current.progress?.revision||0)!==expectedRevision)throw fail('PROGRESS_CHANGED','다른 수집이 먼저 진행 위치를 갱신했어요. 저장된 위치에서 다시 이어가요.');
          fn?.(at);progress={...progress,revision:expectedRevision+1,lastCheckpointAt:at};
          store.put(SETTINGS,channel.id,{...store.get(SETTINGS,channel.id),progress});
        });expectedRevision=progress.revision;
      }
      // laneVideos only feed the per-lane progress counts; maxPosts and postsChecked use visitedVideos, the distinct videos
      // of the whole run, so a video read by a reply tail and again by the newest pages costs one post, not two.
      // savedParentIds: top-level comments the newest pages (head or gaps) saved in this run; history passes over them.
      let disabled=false,budgetOut=false;const laneVideos={recent:new Set(),history:new Set()},visitedVideos=new Set(),savedParentIds=new Set();
      // One lane over the thread pages. Returns the cursor to resume from (null once the oldest page was read).
      async function pass(lane,start,{postLimit,commentLimit,stopAtKnown=false,persist=false,requestBudget=youtubeLimit,gap=false}){
        let token=start.token,skip=new Set(start.skip),comments=0;const videos=new Set(),tokens=new Set();
        // Inside a gap only a comment first saved before the gap opened (firstSyncRevision below beforeRevision) closes it.
        // Every gap carries beforeRevision (a gap loaded without one is dropped as lost, see loadYouTubeProgress); should one
        // still lack it, no saved comment closes it (0), so it is read on to its end or limit rather than closed too early.
        const gapBefore=!gap?Infinity:Number.isSafeInteger(start.beforeRevision)&&start.beforeRevision>=0?start.beforeRevision:0;
        // postLimit is the number of videos this pass may add to the run; a video already read in this run is free.
        const isNew=videoId=>!visitedVideos.has(videoId)&&!videos.has(videoId);let added=0,fetched=0;requestLimit=Math.min(youtubeLimit,requestBudget);
        while(true){
          if(comments>=commentLimit){limited(lane+'-comment-limit');return {cursor:{token,skip:[...skip]},stopped:'limit'};}
          if(budgetOut){limited('budget-headroom');return {cursor:fetched?{token,skip:[...skip]}:null,stopped:fetched?'limit':'budget-before-read'};}
          if(requests>=requestLimit){limited(youtubeBudgetCapped&&requests>=youtubeLimit?'budget-headroom':lane+'-request-limit');return {cursor:fetched?{token,skip:[...skip]}:null,stopped:fetched?'limit':'budget-before-read'};}
          const startedAt=now();let result;
          try{result=await api('commentThreads',{part:'snippet,replies',allThreadsRelatedToChannelId:channelId,order:'time',textFormat:'plainText',maxResults:Math.min(50,commentLimit-comments+skip.size),pageToken:token||undefined});}
          catch(error){
            if(localLimit(error)){budgetOut=true;limited('budget-headroom');return {cursor:fetched?{token,skip:[...skip]}:null,stopped:fetched?'limit':'budget-before-read'};}
            if(error.code!=='CURSOR_REJECTED')throw error;
            // The saved history page token expired: forget it (history restarts from the newest page next run) and warn.
            limited('cursor-unavailable');warnings.push(gap?'최근 댓글 사이에 남은 틈의 이어 읽기 위치가 만료돼 그 틈은 더 읽지 않아요.':'저장된 댓글 이어 읽기 위치가 만료돼 다음 확인에서 처음부터 다시 읽어요.');
            if(persist)checkpoint(()=>{progress.historyPending=true;progress.historyPageToken=null;progress.historySkipIds=[];progress.historyFullSweep=true;progress.gapResweepNeeded=false;});
            return {cursor:null,stopped:'cursor-rejected'};
          }
          fetched++;
          if(result.commentsDisabled){disabled=true;limited('comments-disabled');warnings.push('댓글이 꺼진 채널이나 영상이 있어 그 댓글은 건너뛰었어요.');return {cursor:{token,skip:[...skip]},stopped:'disabled'};}
          if(!Array.isArray(result.items)||result.items.length>50)throw fail('INVALID_RESPONSE','YouTube 댓글 목록 응답이 올바르지 않아요.',502);
          const chosen=[],passed=[];let cut=false,metKnown=false;
          for(const thread of result.items){
            const top=thread?.snippet?.topLevelComment,videoId=thread?.snippet?.videoId??top?.snippet?.videoId;
            if(!youtubeVideoId(videoId)||thread.snippet.channelId!==undefined&&thread.snippet.channelId!==channelId)throw fail('ACCOUNT_MISMATCH','연결한 채널의 영상 댓글인지 확인할 수 없어요.');
            const parent=normalize(top,videoId),embedded=Array.isArray(thread.replies?.comments)?thread.replies.comments:[];
            if(youtubeCommentId(thread?.id))parent.threadExternalId=thread.id;
            if(embedded.length>100)throw fail('INVALID_RESPONSE','YouTube 답글 목록을 확인하지 못했어요.',502);
            const replies=embedded.map(reply=>normalize(reply,videoId,parent.externalId));
            if(skip.has(parent.externalId))continue;
            // A thread the newest pages saved earlier in this run is already current: history passes over it at no cost (it
            // still joins the handled ids of the page), so a history read restarted from the newest page reaches older threads.
            if(lane==='history'&&savedParentIds.has(parent.externalId)){passed.push(parent.externalId);continue;}
            // While a gap waits (or inside a gap) the first known thread ends the pass: re-reading known threads would spend
            // the recent share the gap needs, so the pass returns caught-up and leaves the rest of the share to the gap.
            // Inside a gap, a comment saved since the gap opened (newer than the gap, saved by a later newest pass) is not the
            // gap's lower edge: it is passed over at no cost and the gap goes on until an older saved comment.
            const existing=stopAtKnown&&(gap||progress.recentCatchup?.length>0)?store.get(ROWS,rowKey(parent.externalId)):null;
            if(existing){if(gap&&(existing.firstSyncRevision??0)>=gapBefore)continue;metKnown=true;break;}
            const total=Number.isSafeInteger(thread.snippet.totalReplyCount)&&thread.snippet.totalReplyCount>=0?thread.snippet.totalReplyCount:null;
            if(isNew(videoId)&&added>=postLimit){cut=true;limited(lane+'-post-limit');continue;}
            const cost=1+Math.max(total??0,replies.length),room=commentLimit-comments;
            if(cost>room&&(comments>0||chosen.length)){cut=true;limited(lane+'-comment-limit');continue;}
            // A single thread larger than the whole limit is saved up to the limit and stays incomplete.
            if(cost>room)limited(lane+'-comment-limit');
            if(isNew(videoId))added++;videos.add(videoId);comments+=Math.min(cost,room);chosen.push({parent,replies,total,cap:Math.min(cost,room)-1});
          }
          // Full reply reads go first to threads never read to the end (no replyScannedAt), then to the longest-unchecked,
          // so a thread left out of a full cursor queue is never starved by the same threads every run.
          const readOrder=chosen.map((thread,index)=>({thread,index,scannedAt:store.get(ROWS,rowKey(thread.parent.externalId))?.replyScannedAt||''})).sort((a,b)=>a.scannedAt.localeCompare(b.scannedAt)||a.index-b.index).map(entry=>entry.thread);
          for(const thread of readOrder){
            let complete=thread.total!==null&&thread.total<=thread.replies.length,pageOf=null,full=null;
            if(thread.total!==null&&thread.total>thread.replies.length&&thread.cap>thread.replies.length){full=await allReplies(thread.parent,thread.replies);thread.replies=full.replies;complete=full.complete;pageOf=full.pageOf;}
            // Own-reply evidence comes from every reply read, before the saved rows are cut to the comment limit: hidden own
            // replies too, so one held for review stops proving the answer even when its row is not saved again now.
            thread.own=thread.replies.filter(reply=>reply.isOwnComment);thread.listedIds=new Set(thread.replies.map(reply=>reply.externalId));
            thread.hiddenOwnIds=new Set(thread.own.filter(reply=>reply.hidden===true).map(reply=>reply.externalId));
            // A fully listed thread with a reply whose author id is missing is not complete proof, only a complete listing.
            const unverified=thread.replies.some(reply=>!reply.authorExternalId);thread.listedComplete=complete&&unverified;if(unverified)complete=false;thread.complete=complete;
            if(thread.replies.length>thread.cap){
              const rest=thread.replies.slice(thread.cap);thread.replies=thread.replies.slice(0,thread.cap);limited(lane+'-comment-limit');
              // Rows not saved yet are read on the next run from the page where this run stopped.
              if(rest.some(reply=>!store.get(ROWS,rowKey(reply.externalId)))){
                const pageToken=pageOf?.get(rest[0].externalId)??null,seenIds=thread.replies.filter(reply=>(pageOf?.get(reply.externalId)??null)===pageToken).map(reply=>reply.externalId).slice(-100);
                thread.replyCursor={parentId:thread.parent.externalId,videoId:thread.parent.nativePostId,pageToken,seenIds};
              }
            }
            // Replies not read to the end (request budget, an unusable next page, or only the 5 embedded replies while the
            // thread has more) also wait in the reply cursor queue, from the page where the read stopped. The saved row count
            // is not compared with YouTube's total: one deleted and one new reply keep the total, yet the new one is unread.
            // A deleted parent or disabled comments end there.
            if(!thread.replyCursor&&!complete&&!thread.listedComplete&&!full?.gone&&thread.total!==null&&thread.total>thread.replies.length)
              thread.replyCursor={parentId:thread.parent.externalId,videoId:thread.parent.nativePostId,pageToken:full?.nextPageToken??null,seenIds:[]};
          }
          const handled=[...new Set([...skip,...passed,...chosen.map(thread=>thread.parent.externalId)])],next=result.nextPageToken;let after,stopped=null,known=metKnown;
          // A thread skipped by a limit on this page (cut) wins over a known thread met after it: the page stays a gap
          // ('limit') so the skipped thread is read later, instead of the pass reporting itself caught up.
          if(cut){after={token,skip:handled.slice(-50)};stopped='limit';}
          else if(metKnown)after={token,skip:handled.slice(-50)};
          else if(!next){after=null;stopped='end';}
          else if(typeof next!=='string'||!validNextToken(next)||tokens.has(next)){limited('cursor-unavailable');warnings.push('다음 댓글 목록을 이어서 불러오지 못했어요.');after={token,skip:handled.slice(-50)};stopped='cursor';}
          else after={token:next,skip:[]};
          checkpoint(at=>{
            for(const {parent,replies,complete,listedComplete,own,listedIds,hiddenOwnIds,replyCursor} of chosen){
              if(store.get(ROWS,rowKey(parent.externalId)))known=true;
              visitedVideos.add(parent.nativePostId);if(!laneVideos[lane].has(parent.nativePostId)){laneVideos[lane].add(parent.nativePostId);counts[lane+'Posts']++;}
              let saved=save(parent,at);counts[lane+'Comments']++;if(lane==='recent')savedParentIds.add(parent.externalId);
              for(const reply of replies){save(reply,at,reply.isOwnComment);counts[lane+'Comments']++;}
              let applied=true;if(own.length||complete||listedComplete||hiddenOwnIds.size)({row:saved,applied}=evidence(saved,own,complete,startedAt,listedIds,{listedComplete,hiddenIds:hiddenOwnIds}));
              if((complete||listedComplete)&&applied){const scanned=store.get(ROWS,saved.id);store.put(ROWS,scanned.id,{...scanned,replyScannedAt:at});}
              if(replyCursor)addReplyCursor(replyCursor);
            }
            if(persist){progress.historyPending=Boolean(after);progress.historyPageToken=after?.token||null;progress.historySkipIds=after?.skip||[];if(!after)progress.historyCompletedAt=at;
              // A lost gap restarts history from the newest page (historyFullSweep, see recentCatchup below), so history read
              // from there to the oldest page has covered the lost gap: it clears even while other gaps wait (those keep the
              // newest comments limited on their own until they are filled). A gap lost while this sweep was already part-way
              // (gapResweepNeeded) may lie above where it started reading: one more sweep from the newest page follows.
              if(!after&&lane==='history'){
                if(progress.gapResweepNeeded===true){progress.gapResweepNeeded=false;progress.historyPending=true;progress.historyPageToken=null;progress.historySkipIds=[];progress.historyFullSweep=true;}
                else if(progress.historyFullSweep){progress.recentGapLost=false;progress.historyFullSweep=false;}
              }}
          });
          if(stopped)return {cursor:after,stopped};
          if(stopAtKnown&&known)return {cursor:after,stopped:'caught-up'};
          tokens.add(next);token=next;skip=new Set();
        }
      }
      // Bounded work is shared three ways. Reply tails left by earlier runs (replyCursors) come first, then the newest
      // pages, then the saved history cursor. While history is pending, tails and newest pages together use at most half
      // of maxComments (tails at most half of that half) and half of the scan requests, so history always keeps the other
      // half and a 650-reply thread can never starve it. Without pending history the tails take at most half of
      // maxComments and the newest pages the rest. One-item limits alternate history with tails and newest pages.
      // A lost gap clears only when history read from the newest page reaches the oldest one (historyFullSweep). Progress
      // carried over without that mark may hold a history cursor older than the lost gap, so history restarts from the newest page.
      // A gap that can no longer be filled (expired cursor, or pushed out of a full recentCatchup) is lost: history restarts
      // from the newest page and the newest comments stay limited until that read reaches the oldest page. A sweep already
      // part-way past the newest page is not sent back to it (a gap lost every run would restart it every run and it would
      // never reach older pages): it goes on, and gapResweepNeeded starts one more sweep from the newest page when it ends.
      function loseGap(){
        progress.recentGapLost=true;
        if(progress.historyFullSweep===true&&progress.historyPending===true&&(progress.historyPageToken!==null||(progress.historySkipIds?.length||0)>0)){progress.gapResweepNeeded=true;return;}
        progress.historyPending=true;progress.historyPageToken=null;progress.historySkipIds=[];progress.historyFullSweep=true;progress.gapResweepNeeded=false;
      }
      if(progress.recentGapLost&&progress.historyFullSweep!==true)checkpoint(loseGap);
      const hadHistory=progress.historyPending===true,historyStart=()=>({token:progress.historyPageToken,skip:progress.historySkipIds});
      const front=hadHistory?Math.max(1,Math.floor(maxComments/2)):maxComments,tailCap=hadHistory?Math.max(1,Math.floor(front/2)):Math.max(1,Math.floor(maxComments/2));
      const recentPosts=Math.max(1,Math.floor(maxPosts/2));let tailSaved=0;
      if(hadHistory&&(maxPosts===1||maxComments===1)&&progress.smallTurn!=='recent'){
        progress.smallTurn='recent';await pass('history',historyStart(),{postLimit:maxPosts,commentLimit:maxComments,persist:true});
      }else{
        progress.smallTurn='history';
        // With history pending the newest pages get at most half the scan requests, so the history cursor never starves.
        // GA1: reply tails share that half with the newest pages, so they stop 1~2 requests short of it and the newest
        // comments are always read at least once (a small budget like 15 used to leave nothing for them).
        const recentRequests=hadHistory?Math.floor(youtubeLimit/2):youtubeLimit,reserveForRecent=Math.min(2,Math.max(1,recentRequests-requests));
        requestLimit=Math.max(requests,Math.min(Math.floor(youtubeLimit/2),recentRequests-reserveForRecent));if(progress.replyCursors?.length)tailSaved=await resumeReplies(tailCap);
        const recentComments=front-tailSaved,postsLeft=maxPosts-visitedVideos.size;let headDone=false;
        if(recentComments<1||postsLeft<1)limited(recentComments<1?'recent-comment-limit':'recent-post-limit');
        else{
          const postBudget=hadHistory?Math.min(recentPosts,postsLeft):postsLeft;
          const videosBefore=visitedVideos.size,commentsBefore=counts.recentComments,recentStartRevision=expectedRevision;
          const recent=await pass('recent',{token:null,skip:[]},{postLimit:postBudget,commentLimit:recentComments,stopAtKnown:hadHistory,persist:!hadHistory,requestBudget:recentRequests});
          headDone=['end','caught-up'].includes(recent.stopped);
          // A newest pass that read to the oldest page leaves no gap anywhere, including one whose cursor expired.
          if(recent.stopped==='end'&&(progress.recentCatchup?.length||progress.recentGapLost))checkpoint(()=>{progress.recentCatchup=[];progress.recentGapLost=false;progress.historyFullSweep=false;progress.gapResweepNeeded=false;});
          // While history is pending the newest pass stops at the first known thread, so a burst larger than its share
          // (101 new comments over a 100 share) would leave a gap the next run never reaches: it meets the newest saved
          // comment and stops. The place where this pass stopped is kept in recentCatchup (newest gap first, at most 5).
          if(hadHistory&&['limit','cursor'].includes(recent.stopped)&&recent.cursor){
            // beforeRevision: rows first saved from here on (this pass included) are newer than the gap and never close it.
            const gapCursor={token:recent.cursor.token??null,skip:(recent.cursor.skip||[]).slice(-50),beforeRevision:recentStartRevision};
            // A full queue pushes out its oldest gap unfilled: that gap is lost like an expired one (loseGap).
            checkpoint(()=>{if((progress.recentCatchup?.length||0)>=YOUTUBE_RECENT_CATCHUP){warnings.push('최근 댓글 사이에 남은 틈이 많아 가장 오래된 틈은 처음부터 다시 읽는 이력 확인에서 채워요.');loseGap();}progress.recentCatchup=[gapCursor,...(progress.recentCatchup||[])].slice(0,YOUTUBE_RECENT_CATCHUP);});
          }
          // Once the head is caught up, earlier gaps are filled from where they stopped, newest first, until each meets
          // a known thread, inside what is left of the recent comment, post and request shares.
          // With no new video left, a gap is still read for comments on videos this run already visited (they are free).
          while(headDone&&progress.recentCatchup?.length&&!disabled){
            const commentsLeft=recentComments-(counts.recentComments-commentsBefore),postsFree=Math.max(0,Math.min(postBudget-(visitedVideos.size-videosBefore),maxPosts-visitedVideos.size));
            if(commentsLeft<1||postsFree<1&&visitedVideos.size<1||requests>=Math.min(youtubeLimit,recentRequests))break;
            const waiting=progress.recentCatchup[0],filled=await pass('recent',waiting,{postLimit:postsFree,commentLimit:commentsLeft,stopAtKnown:true,requestBudget:recentRequests,gap:true});
            // An expired gap cursor is dropped but its gap was never filled: recentGapLost is saved and history restarts from
            // the newest page, so the lost gap is read again inside the history share. The newest comments stay limited until
            // that history read reaches the oldest page (or a newest pass reads to the oldest page, stopped 'end').
            if(filled.stopped==='cursor-rejected')checkpoint(()=>{loseGap();progress.recentCatchup=(progress.recentCatchup||[]).slice(1);});
            else if(['end','caught-up'].includes(filled.stopped))checkpoint(()=>{progress.recentCatchup=(progress.recentCatchup||[]).slice(1);});
            else{if(filled.cursor)checkpoint(()=>{progress.recentCatchup=[{token:filled.cursor.token??null,skip:(filled.cursor.skip||[]).slice(-50),beforeRevision:waiting.beforeRevision},...(progress.recentCatchup||[]).slice(1)];});break;}
          }
        }
        const historyPosts=maxPosts-visitedVideos.size,historyComments=maxComments-tailSaved-counts.recentComments;
        if(hadHistory&&!disabled&&historyPosts>=1&&historyComments>=1&&requests<youtubeLimit)
          await pass('history',historyStart(),{postLimit:historyPosts,commentLimit:historyComments,persist:true});
        // Judged after history: a history read that reached the oldest page may have cleared a lost gap in this run.
        if(progress.recentCatchup?.length)limited('recent-catchup-pending');
        if(progress.recentGapLost)limited('recent-gap-lost');
        recentStatus=headDone&&!progress.recentGapLost&&!progress.recentCatchup?.length?'complete':'limited';
      }
      if(youtubeBudgetCapped&&requests>=youtubeLimit&&(partial||progress.historyPending||progress.replyCursors?.length||progress.recentCatchup?.length))limited('budget-headroom');
      if(progress.replyCursors?.length)limited('reply-tail-pending');
      const pending=progress.historyPending===true;
      const coverage={scope:'recent-and-history',postLimit:maxPosts,commentLimit:maxComments,postsChecked:visitedVideos.size,commentsReceived:counts.recentComments+counts.historyComments,status:partial||pending?'partial':'scanned',partialReasons:[...new Set([...partialReasons,...(pending?['history-pending']:[])])],recentStatus,requestsUsed:requests,requestsLimit:youtubeLimit,includesReplies:true,includesMessages:false,completeHistory:false,commentsDisabled:disabled,progress:youtubeProgressView(progress,counts)};
      check();checkpoint(at=>{const current=store.get(SETTINGS,channel.id);store.put(SETTINGS,channel.id,{...current,lastSyncedAt:at,lastStatus:coverage.status,lastError:null,lastErrorCode:null,coverage});});
      return {channelId:channel.id,status:coverage.status,imported,updated,unchanged,coverage,warnings:[...new Set(warnings)],outboundSent:false};
    }
    // Threads: one bounded pass over the newest own posts and their direct replies (the comments). No saved history
    // cursor: every run reads the newest posts again within maxPosts / maxComments / SCAN_REQUESTS.
    // Only the hardcoded graph.threads.net origin is requested. paging.next is never followed: paging.cursors.after is
    // sent as a query value, and a repeated cursor ends the list at once.
    async function syncThreads(credentials){
      let budgetStopped=false;
      async function api(path,params={}){
        check();if(requests>=effectiveRequestLimit)throw fail('SCAN_LIMIT','한 번에 할 수 있는 댓글 조회량을 다 썼어요.',429,{partial:true});reserveRequest(channel.id);requests++;
        const url=new URL('/v1.0/'+path,THREADS_ORIGIN);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null)url.searchParams.set(key,String(value));
        let response;try{response=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+credentials.accessToken,Accept:'application/json'},signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('PROVIDER_NETWORK','Threads에서 댓글 조회 응답을 받지 못했어요.',502,{retryable:true});}check();
        // GA5: a 5xx (JSON or not) is a temporary outage: the run stops and keeps its resume point instead of skipping the post.
        const unavailable=()=>fail('PROVIDER_UNAVAILABLE','Threads 서버가 일시적으로 응답하지 못했어요. 잠시 후 이어서 확인해요.',502,{retryable:true});
        let data;try{data=JSON.parse(await readLimitedText(response));}catch{if(response.status>=500)throw unavailable();throw fail('INVALID_RESPONSE','Threads 댓글 응답을 읽을 수 없어요.',502);}check();
        // error.code is read before the HTTP status: a rate limit answered with 400/403 is a rate limit, never lost auth.
        // 80001 is the Threads API's own rate-limit code.
        const code=Number(data?.error?.code);
        if(response.status===429||[4,17,32,613,80001].includes(code)){const retryAt=Date.parse(now())+3600000;const budget=store.get(BUDGET,channel.id)||{};store.put(BUDGET,channel.id,{...budget,retryAt});throw fail('RATE_LIMIT','Threads 댓글 조회 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,nextRetryAt:new Date(retryAt).toISOString()});}
        if([10,102,190,200].includes(code)||response.status===401)throw fail('AUTH_REQUIRED','Threads 댓글 조회 토큰이나 권한이 만료됐어요. 다시 연결해 주세요.',409);
        if(response.status>=500)throw unavailable();
        if(response.status<200||response.status>=300||data?.error){
          if(params.after&&code===100)throw fail('CURSOR_REJECTED','Threads의 이어받기 위치가 만료됐어요. 최근 목록부터 다시 확인해요.',502);
          // An object-level 403/404 (a deleted or restricted post) never turns off the whole connection.
          throw fail('PROVIDER_REJECTED','Threads가 댓글 조회 요청을 거절했어요. 게시물 상태를 확인해 주세요.',502);
        }
        return data;
      }
      const nextCursor=(result,seen)=>{
        if(!result?.paging?.next)return null;const next=result.paging?.cursors?.after;
        if(typeof next!=='string'||!validNextToken(next)||seen.has(next)){limited('cursor-unavailable');warnings.push('다음 Threads 목록을 이어서 불러오지 못했어요.');return null;}
        seen.add(next);return next;
      };
      const account=await api('me',{fields:'id,username'}),registeredHandle=threadsRegisteredHandle(channel);
      // The id is pinned, and a registered handle (channel.handle or the profile URL) must match /me.username as well.
      if(!id(account?.id)||account.id!==channel.externalId||registeredHandle&&clean(account.username,120).replace(/^@/,'').toLowerCase()!==registeredHandle)throw fail('ACCOUNT_MISMATCH','연결한 Threads 계정이 SYNK 채널과 달라요.');
      const accountId=account.id,accountName=clean(account.username,120).toLowerCase();
      // Budget: the account's own recent replies are read once (replied_to → own reply ids) instead of a replies read
      // for every comment. It is partial proof (complete:false); social-replies reads the full list right before a send.
      // GA1: GET /{user-id}/replies refuses hide_status (400 / code 100), so it is never requested on this list.
      const ownObservedAt=now(),ownIndex=await api(accountId+'/replies',{fields:'id,replied_to,root_post,timestamp',limit:100});
      if(!Array.isArray(ownIndex?.data)||ownIndex.data.length>100)throw fail('INVALID_RESPONSE','Threads 내 답글 목록을 확인하지 못했어요.',502);
      // hiddenOwnReplies: own replies this run read as hidden (HIDDEN, COVERED, ...). Unlike a reply merely missing from the
      // bounded read, an explicitly hidden one is removed from earlier proof, so a hidden answer never counts as answered.
      // GA3 (R3): the index carries no hide_status, so an indexed own reply is only a candidate (ownCandidates). It becomes
      // public proof (ownReplies) only after GET /{reply-id}?fields=id,hide_status reads it visible; a hidden one goes to
      // hiddenOwnReplies. A reply whose status could not be read (budget or refusal) is neither: earlier proof stays as it was.
      // GA4 (R3): allOwnReplyIds keeps every own reply id the index listed, so a reply still listed is hidden, never deleted.
      const ownReplies=new Map(),hiddenOwnReplies=new Map(),ownCandidates=new Map(),allOwnReplyIds=new Set(),ownStatus=new Map();
      // GA3 / GA4 / GA7 / GA8 / GA9 (R5): whether a preview or send stored newer evidence while a read was in flight is decided
      // by comparing the comment row's evidence snapshot taken right before the request with the one live at save time, never
      // by wall-clock milliseconds: a write in the same millisecond before the request leaves the snapshot unchanged, one
      // after the request started changes it. statusSnapshots: own reply id -> its comment's snapshot before GET /{reply-id}.
      const snapshotOf=row=>{const evidence=row?.externalReplyEvidence;return JSON.stringify([evidence?.observedAt||null,evidence?.replySetHash||null,evidence?.replyCount??null]);};
      const statusSnapshots=new Map();
      const markHidden=(parent,replyId)=>{let set=hiddenOwnReplies.get(parent);if(!set)hiddenOwnReplies.set(parent,set=new Set());set.add(replyId);};
      for(const reply of ownIndex.data){
        if(!id(reply?.id))continue;allOwnReplyIds.add(reply.id);
        const parent=id(reply?.replied_to?.id);if(!parent)continue;
        let list=ownCandidates.get(parent);if(!list)ownCandidates.set(parent,list=[]);if(!list.some(item=>item.id===reply.id))list.push({id:reply.id,at:instant(reply.timestamp)});
      }
      if(ownIndex.paging?.next)limited('own-replies-limit');
      // Reads the hide_status of the indexed own replies to these comments once per run (cached by reply id), within SCAN_REQUESTS.
      // GA1 (R4): a reply already read in this cycle (checkedStatusIds) is not read again; returns true when the request limit
      // left a reply unread, so the caller keeps the page instead of finishing it.
      // GA6 (R4): only an explicit NOT_HUSHED / UNHUSHED is public; a missing hide_status is unknown, never public.
      async function confirmOwnReplies(parents,checkedStatusIds){
        let cut=false;
        for(const parent of parents)for(const reply of ownCandidates.get(parent)||[]){
          if(!ownStatus.has(reply.id)){
            if(checkedStatusIds.has(reply.id))continue;
            if(requests>=effectiveRequestLimit){limited(budgetCapped?'budget-headroom':'own-reply-status-limit');cut=true;continue;}
            statusSnapshots.set(reply.id,snapshotOf(store.get(ROWS,rowKey(parent))));
            let detail;try{detail=await api(reply.id,{fields:'id,hide_status'});}
            catch(error){if(localLimit(error)){budgetStopped=true;limited('budget-headroom');cut=true;break;}if(!['PROVIDER_REJECTED','PROVIDER_UNAVAILABLE','INVALID_RESPONSE','PROVIDER_NETWORK'].includes(error.code))throw error;limited('own-reply-status-limit');ownStatus.set(reply.id,'unknown');continue;}
            const status=detail?.hide_status;
            ownStatus.set(reply.id,detail?.id!==reply.id||typeof status!=='string'?'unknown':status==='NOT_HUSHED'||status==='UNHUSHED'?'visible':'hidden');
            if(ownStatus.get(reply.id)==='unknown')limited(detail?.id===reply.id?'own-reply-status-unknown':'own-reply-status-limit');
          }
          const status=ownStatus.get(reply.id);
          if(status==='hidden'){markHidden(parent,reply.id);const list=ownReplies.get(parent);if(list)ownReplies.set(parent,list.filter(item=>item.id!==reply.id));}
          else if(status==='visible'&&!hiddenOwnReplies.get(parent)?.has(reply.id)){let list=ownReplies.get(parent);if(!list)ownReplies.set(parent,list=[]);if(!list.some(item=>item.id===reply.id))list.push(reply);}
        }
        return cut;
      }
      const rowKey=externalId=>'threads:'+hash('threads:'+accountId+':'+externalId);
      const collectors=new Map(),published=new Map();
      for(const p of store.all('posts'))if(p.channelId===channel.id&&p.source==='api:threads'&&!collectors.has(p.externalId))collectors.set(p.externalId,p);
      for(const j of store.all('socialPublishJobs'))if(j.channelId===channel.id&&j.status==='published'){const key=comparableUrl(j.publicationUrl);if(!key)continue;if(!published.has(key))published.set(key,[]);published.get(key).push(j);}
      function normalize(comment,post){
        if(!id(comment?.id))throw fail('INVALID_RESPONSE','Threads 답글 응답의 ID가 올바르지 않아요.',502);
        if(comment.root_post?.id!==undefined&&comment.root_post.id!==post.id)throw fail('INVALID_RESPONSE','Threads 답글이 다른 게시물에 연결돼 있어요.',502);
        // An image-only reply has no text: it is kept with empty text instead of failing the scan.
        const body=typeof comment.text==='string'?comment.text:'',repliedTo=id(comment.replied_to?.id);
        const own=comment.is_reply_owned_by_me===true||Boolean(accountName)&&clean(comment.username).toLowerCase()===accountName;
        return {externalId:comment.id,authorExternalId:own?accountId:null,isOwnComment:own,nativePostId:post.id,parentExternalId:repliedTo&&repliedTo!==post.id?repliedTo:null,author:clean(comment.username,120),text:clean(body,10000),remoteCreatedAt:instant(comment.timestamp),url:sourceUrl(comment.permalink||post.permalink,'threads'),contentTruncated:body.length>10000,hidden:!threadsVisible(comment.hide_status)};
      }
      // Own replies seen in the one /me/replies read become partial evidence on the comment they answer. Earlier proof of
      // the same account and connection version is kept: an own reply missing from that bounded read is not deleted.
      // An own reply read as hidden in this run (hiddenOwnReplies) is removed from the earlier proof; when no visible own reply
      // is left the evidence is cleared, so the comment is no longer counted as answered.
      // GA4: has_replies false means Threads says the comment has no reply at all, so earlier proof is cleared at once.
      // GA2 / GA6 (R3): unless a preview or send stored newer evidence after this read started (list snapshot), which a late
      // has_replies false never overwrites, and an evidence that already shows no reply is left as it is (no revision bump).
      // R5: "newer" means the row's evidence snapshot changed after the request started (listSnapshot: before GET
      // /{post-id}/replies; statusSnapshots: before GET /{reply-id}), whatever the millisecond.
      // GA2 (R4) / GA3 / GA7 (R5): a hidden status never removes proof a preview or send stored after that hidden status was
      // requested; proof stored before GET /{reply-id} started is older than the HIDDEN answer and is removed.
      function evidenceFor(item,old,{hasReplies=null,listSnapshot=null}={}){
        const top=!item.parentExternalId&&!item.isOwnComment,prior=old?.externalReplyEvidence,nowSnapshot=snapshotOf(old);
        const newerPrior=listSnapshot!=null&&listSnapshot!==nowSnapshot;
        if(top&&hasReplies===false){
          if(newerPrior)return {evidence:prior,proofIds:old?.metaReplyProofIds,changed:false,newer:true};
          if(!(prior?.replyCount>0)&&!old?.metaReplyProofIds?.length)return {evidence:prior||null,proofIds:old?.metaReplyProofIds,changed:false};
          return {evidence:null,proofIds:[],changed:true};
        }
        const hiddenIds=top?hiddenOwnReplies.get(item.externalId):null,mine=top?(ownReplies.get(item.externalId)||[]).filter(reply=>!hiddenIds?.has(reply.id)):[];
        const priorIds=[...(Array.isArray(old?.metaReplyProofIds)?old.metaReplyProofIds:[]),...(Array.isArray(prior?.replyIds)?prior.replyIds:[]),...(prior?.latestReplyExternalId?[prior.latestReplyExternalId]:[])];
        const hiddenHit=Boolean(hiddenIds?.size)&&priorIds.some(value=>hiddenIds.has(value));
        if(!mine.length&&!hiddenHit)return {evidence:prior||null,proofIds:old?.metaReplyProofIds};
        const priorBound=prior?.source==='threads-read'&&prior.sourceAccountId===accountId&&prior.connectionVersion===(channel.connectionVersion||0),known=new Map();
        if(hiddenHit&&priorBound){
          // Each hidden id that hits the proof is compared with the snapshot taken before its own GET /{reply-id}; one read
          // hidden from the comment list page itself (no status read) is compared with the list snapshot.
          const hiddenNewer=priorIds.filter(value=>hiddenIds.has(value)).some(value=>statusSnapshots.has(value)?statusSnapshots.get(value)!==nowSnapshot:newerPrior);
          if(hiddenNewer)return {evidence:prior,proofIds:old?.metaReplyProofIds,changed:false};
        }
        // Proof from another account or connection version is never carried over (observedReply ignores it anyway).
        if(priorBound){for(const value of (Array.isArray(old?.metaReplyProofIds)?old.metaReplyProofIds:prior?.replyIds||[]))if(id(value))known.set(value,null);if(id(prior?.latestReplyExternalId))known.set(prior.latestReplyExternalId,prior.latestReplyAt||null);}
        if(hiddenIds)for(const value of hiddenIds)known.delete(value);
        for(const reply of mine)known.set(reply.id,reply.at);
        if(!known.size)return {evidence:null,proofIds:[],changed:true};
        const replyIds=[...known.keys()].sort(),latest=[...known].map(([externalId,at])=>({externalId,at})).sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.externalId.localeCompare(a.externalId))[0];
        const next={source:'threads-read',method:'threads-own-replies',connectionVersion:channel.connectionVersion||0,sourceAccountId:accountId,replyIds:replyIds.slice(0,20),replyCount:replyIds.length,replySetHash:hash(JSON.stringify(replyIds)),latestReplyExternalId:latest.externalId,latestReplyAt:latest.at||null,observedAt:ownObservedAt,complete:false};
        if(priorBound&&['replySetHash','latestReplyAt','latestReplyExternalId'].every(key=>prior[key]===next[key]))return {evidence:prior,proofIds:old.metaReplyProofIds};
        return {evidence:next,proofIds:replyIds,changed:true};
      }
      function save(item,post,at,{hasReplies=null,listSnapshot=null}={}){
        const key=rowKey(item.externalId),old=store.get(ROWS,key);
        if(old&&old.channelId!==channel.id)throw fail('DUPLICATE_ACCOUNT','같은 SNS 댓글이 다른 채널에 연결돼 있어요.');
        const matches=published.get(comparableUrl(post.permalink))||[],collector=collectors.get(item.nativePostId),postId=old?.postId||(matches.length===1?matches[0].postId:'');
        const {evidence,proofIds,changed,newer}=evidenceFor(item,old,{hasReplies,listSnapshot});
        // The own reply rows saved under a comment that now has no replies are no longer confirmed. GA3 / GA7 (R4): a reply
        // still in this account's replies index is hidden (not deleted); one missing from it keeps its deleted flag, since
        // has_replies false only says this account sees no reply. Newer evidence saved during this read is kept.
        if(hasReplies===false&&!newer&&!item.parentExternalId&&!item.isOwnComment)for(const child of store.view(ROWS)){
          if(child.channelId!==channel.id||child.parentExternalId!==item.externalId||!child.metaAccountReply)continue;
          const next=allOwnReplyIds.has(child.externalId)?{...child.metaAccountReply,confirmed:false,hidden:true,deleted:false}:{...child.metaAccountReply,confirmed:false,deleted:child.metaAccountReply.deleted===true};
          if(JSON.stringify(next)!==JSON.stringify(child.metaAccountReply))store.put(ROWS,child.id,{...child,metaAccountReply:next,revision:(child.revision||0)+1,updatedAt:at});
        }
        const metaAccountReply=item.isOwnComment&&item.parentExternalId?{...(old?.metaAccountReply||{}),source:'threads-read',connectionVersion:channel.connectionVersion||0,confirmed:!item.hidden,hidden:item.hidden,deleted:false}:old?.metaAccountReply||null;
        const same=old&&!changed&&Object.entries(item).every(([k,v])=>old[k]===v)&&old.postId===postId&&old.collectorPostId===(collector?.id||null)&&JSON.stringify(old.metaAccountReply||null)===JSON.stringify(metaAccountReply);
        const row={...old,...item,id:key,channelId:channel.id,postId,collectorPostId:collector?.id||null,kind:'comment',source:'api:threads',sourceAccountId:accountId,revision:(old?.revision||0)+(same?0:1),status:old?.status||'open',assigneeId:old?.assigneeId||initial.user.id,replyDraft:old?.replyDraft||'',outboundSent:old?.outboundSent===true,createdBy:old?.createdBy||user.id,createdAt:old?.createdAt||at,updatedAt:same?old.updatedAt:at,importedAt:old?.importedAt||at,lastCollectedAt:at,metaAccountReply,externalReplyEvidence:evidence,...(proofIds?{metaReplyProofIds:proofIds}:{})};
        store.put(ROWS,key,row);if(!old)imported++;else if(!same)updated++;else unchanged++;
      }
      // Resume point (state.progress.threads), bound to this account, connection version and settings version. A run cut
      // by maxComments or the request limit saves exactly where it stopped: the post being read (resumePostId and its next
      // replies cursor), the posts already finished in this cycle (skipPostIds) and the cursor of the posts page they are
      // on (nextPostCursor). The next run continues there, so a second recent post is never starved by the first one's
      // comments. A cycle that reaches maxPosts or the end of the list, or a rejected cursor, clears the resume point and
      // the next run reads the newest posts again.
      const bindingOf={accountId,connectionVersion:channel.connectionVersion||0,settingsVersion:state.version};
      const savedCycle=state.progress?.threads,cursorOk=value=>value==null||typeof value==='string'&&validNextToken(value);
      const resumable=savedCycle&&typeof savedCycle==='object'&&savedCycle.accountId===bindingOf.accountId&&savedCycle.connectionVersion===bindingOf.connectionVersion&&savedCycle.settingsVersion===bindingOf.settingsVersion&&cursorOk(savedCycle.nextPostCursor)&&cursorOk(savedCycle.resumeReplyCursor)&&Array.isArray(savedCycle.skipPostIds)&&savedCycle.skipPostIds.length<=25&&savedCycle.skipPostIds.every(value=>id(value))&&(savedCycle.resumePostId==null||id(savedCycle.resumePostId));
      // GA1 (R4): checkedReplyStatusIds are the own replies whose hide_status this cycle already read (at most 500). A page held
      // by the request limit is read again next run without reading those again, so the reply after them is reached.
      const savedChecked=resumable&&Array.isArray(savedCycle.checkedReplyStatusIds)?savedCycle.checkedReplyStatusIds.filter(value=>id(value)).slice(-500):[];
      const cycle={pageAfter:resumable?savedCycle.nextPostCursor||null:null,done:new Set(resumable?savedCycle.skipPostIds:[]),current:null,startedAt:resumable&&instant(savedCycle.cycleStartedAt)||now(),checked:new Set(savedChecked)};
      let resetCycle=false,cycleComplete=false;
      const cycleValue=()=>({...bindingOf,nextPostCursor:cycle.pageAfter||null,skipPostIds:[...cycle.done].slice(-25),resumePostId:cycle.current?.id||null,resumePostPermalink:cycle.current?.permalink||null,resumeReplyCursor:cycle.current?.replyCursor||null,cycleStartedAt:cycle.startedAt,checkedReplyStatusIds:[...cycle.checked].slice(-500)});
      // Runs inside a transaction (after check()).
      function persistCycle(value=cycleValue()){const current=store.get(SETTINGS,channel.id);store.put(SETTINGS,channel.id,{...current,progress:{...(current?.progress||{}),threads:value}});}
      let comments=0;
      // Returns true when the post was read to its end (or skipped), false when a limit stopped it.
      async function readPost(post,startAfter=null){
        const cursors=new Set();let after=startAfter||undefined;if(after)cursors.add(after);
        cycle.current={id:post.id,permalink:post.permalink||null,replyCursor:after||null};
        const finishPost=()=>{cycle.done.add(post.id);cycle.current=null;};
        while(true){
          if(comments>=maxComments){limited('recent-comment-limit');return false;}
          if(requests>=effectiveRequestLimit){limited(budgetCapped?'budget-headroom':'recent-request-limit');return false;}
          // R5: evidence snapshots of this post's stored comments right before the list request (a comment not stored yet
          // has the empty snapshot).
          const listSnapshots=new Map();for(const row of store.view(ROWS))if(row.channelId===channel.id&&row.nativePostId===post.id&&!row.parentExternalId)listSnapshots.set(row.externalId,snapshotOf(row));
          let result;
          try{result=await api(post.id+'/replies',{fields:'id,text,username,timestamp,permalink,is_reply,is_reply_owned_by_me,hide_status,replied_to,root_post,has_replies',limit:Math.min(50,maxComments-comments),after});}
          catch(error){
            if(localLimit(error)){budgetStopped=true;limited('budget-headroom');return false;}
            if(error.code==='CURSOR_REJECTED'){limited('cursor-expired');warnings.push('Threads 답글 목록의 이어 읽기 위치가 만료돼 다음 확인에서 최근 게시물부터 다시 읽어요.');resetCycle=true;finishPost();return true;}
            // GA5: a temporary 5xx keeps the saved resume point (post and replies cursor): the next run continues there.
            if(error.code==='PROVIDER_UNAVAILABLE'){limited('provider-unavailable');warnings.push('Threads 서버가 일시적으로 응답하지 못해 다음 확인에서 이어서 읽어요.');return false;}
            if(error.code==='PROVIDER_REJECTED'){limited('post-unavailable');warnings.push('Threads가 일부 게시물의 답글 조회를 거절해 그 게시물은 건너뛰었어요.');finishPost();return true;}
            throw error;
          }
          if(!Array.isArray(result?.data)||result.data.length>50)throw fail('INVALID_RESPONSE','Threads 답글 목록 응답이 올바르지 않아요.',502);
          const raw=result.data.slice(0,maxComments-comments),items=raw.map(comment=>normalize(comment,post)),trimmed=items.length<result.data.length;
          // Own replies read as hidden on this page are known before any comment of the page is saved.
          for(const item of result.data.map(comment=>normalize(comment,post)))if(item.isOwnComment&&item.parentExternalId&&item.hidden)markHidden(item.parentExternalId,item.externalId);
          // GA3 (R3): the hide_status of indexed own replies to this page's comments is read before any of them is saved.
          // GA1 (R4): a page whose own reply statuses the request limit cut (statusCut) is saved but kept, like a trimmed page.
          // GA1 / GA6 (R5): every status read this run (visible, hidden or unknown) joins cycle.checked, so a resumed page never
          // reads an unknown status again and reaches the reply and post after it.
          const statusCut=await confirmOwnReplies(items.filter((item,index)=>!item.parentExternalId&&!item.isOwnComment&&raw[index]?.has_replies!==false).map(item=>item.externalId),cycle.checked);
          // A trimmed page is read again from the same cursor next time (saving is idempotent), never skipped.
          const next=trimmed||statusCut?null:nextCursor(result,cursors);
          transaction(()=>{check();const at=now();items.forEach((item,index)=>{save(item,post,at,{hasReplies:typeof raw[index]?.has_replies==='boolean'?raw[index].has_replies:null,listSnapshot:listSnapshots.get(item.externalId)??snapshotOf(null)});comments++;counts.recentComments++;});for(const replyId of ownStatus.keys())cycle.checked.add(replyId);if(trimmed||statusCut)cycle.current.replyCursor=after||null;else if(next)cycle.current.replyCursor=next;else finishPost();persistCycle();});
          if(trimmed){limited('recent-comment-limit');return false;}
          if(statusCut)return false;
          if(!next)return true;
          after=next;
        }
      }
      const postCursors=new Set();let posts=cycle.done.size,stopped=false;
      if(resumable&&savedCycle.resumePostId&&!cycle.done.has(savedCycle.resumePostId)){
        posts++;counts.recentPosts++;
        if(!await readPost({id:savedCycle.resumePostId,permalink:sourceUrl(savedCycle.resumePostPermalink,'threads')},savedCycle.resumeReplyCursor||null))stopped=true;
      }
      let after=cycle.pageAfter||undefined;if(after)postCursors.add(after);
      scan:while(!stopped&&!resetCycle&&!budgetStopped){
        if(posts>=maxPosts){cycleComplete=true;break;}
        if(requests>=effectiveRequestLimit){limited(budgetCapped?'budget-headroom':'recent-request-limit');stopped=true;break;}
        let page;
        try{page=await api(accountId+'/threads',{fields:'id,text,timestamp,permalink,username,media_type,is_quote_post',limit:Math.min(25,Math.max(1,maxPosts-posts+cycle.done.size)),after});}
        catch(error){if(localLimit(error)){budgetStopped=true;limited('budget-headroom');stopped=true;break;}if(error.code==='CURSOR_REJECTED'){limited('cursor-expired');warnings.push('Threads 게시물 목록의 이어 읽기 위치가 만료돼 다음 확인에서 최근 게시물부터 다시 읽어요.');resetCycle=true;break;}throw error;}
        if(!Array.isArray(page?.data)||page.data.length>25)throw fail('INVALID_RESPONSE','Threads 게시물 목록 응답이 올바르지 않아요.',502);
        cycle.pageAfter=after||null;
        for(const post of page.data){
          if(!id(post?.id))throw fail('INVALID_RESPONSE','Threads 게시물 ID가 올바르지 않아요.',502);
          // A repost is someone else's post shown on this profile: its replies are not this account's comments.
          if(post.media_type==='REPOST_FACADE'||cycle.done.has(post.id))continue;
          if(posts>=maxPosts){limited('recent-post-limit');cycleComplete=true;break scan;}
          if(comments>=maxComments){limited('recent-comment-limit');stopped=true;break scan;}
          posts++;counts.recentPosts++;
          if(!await readPost({id:post.id,permalink:sourceUrl(post.permalink,'threads')})){stopped=true;break scan;}
          if(resetCycle)break scan;
        }
        if(posts>=maxPosts){if(page.paging?.next)limited('recent-post-limit');cycleComplete=true;break;}
        const next=nextCursor(page,postCursors);if(!next){cycleComplete=true;break;}
        after=next;
        // The finished posts of earlier pages stay in skipPostIds; the page cursor moves on.
        transaction(()=>{check();cycle.pageAfter=next;persistCycle();});
      }
      const pendingCycle=!resetCycle&&!cycleComplete&&(stopped||budgetStopped);
      if(pendingCycle)limited('recent-cycle-pending');
      recentStatus=partial?'limited':'complete';
      const coverage={scope:'recent',postLimit:maxPosts,commentLimit:maxComments,postsChecked:counts.recentPosts,commentsReceived:counts.recentComments,status:partial?'partial':'scanned',partialReasons:[...partialReasons],recentStatus,requestsUsed:requests,requestsLimit:effectiveRequestLimit,includesReplies:false,includesMessages:false,completeHistory:false,resumePending:pendingCycle};
      check();const at=now();transaction(()=>{check();const current=store.get(SETTINGS,channel.id);store.put(SETTINGS,channel.id,{...current,progress:{...(current?.progress||{}),threads:pendingCycle?cycleValue():null},lastSyncedAt:at,lastStatus:coverage.status,lastError:null,lastErrorCode:null,coverage});});
      return {channelId:channel.id,status:coverage.status,imported,updated,unchanged,coverage,warnings:[...new Set(warnings)],outboundSent:false};
    }
    try{
      check();store.put(SETTINGS,channel.id,{...store.get(SETTINGS,channel.id),lastAttemptAt:now()});
      const credentials=await (getCredentials?getCredentials(channel):store.secret('channel:'+channel.id));check();const issue=credentialIssue(channel,credentials,now());if(issue)throw fail(issue[0],issue[1]);
      tokenFingerprint=hash(credentials.accessToken);check();
      if(channel.platform==='youtube'){const freshIssue=credentialIssue(channel,credentials,now(),true);if(freshIssue)throw fail(freshIssue[0],freshIssue[1]);return await syncYouTube(credentials);}
      if(channel.platform==='threads')return await syncThreads(credentials);
      const version=credentials.apiVersion||'v26.0';if(!/^v\d{1,2}\.\d{1,2}$/.test(version))throw fail('INVALID_CONFIG','Meta API 버전 설정을 확인해 주세요.');
      const direct=channel.platform==='instagram'&&credentials.authType==='instagram-login',origin=direct?'https://graph.instagram.com':'https://graph.facebook.com';let token=credentials.accessToken;
      async function api(path,params={}){
        check();
        const preThrottle=channelMetaThrottle(channel,credentials);
        if(preThrottle.level==='pause')throw fail('SCAN_LIMIT','Meta API 사용량이 높아 이번 댓글 조회를 잠시 멈췄어요.',429,{partial:true,metaUsageThrottled:true});
        if(preThrottle.level==='slow'){effectiveRequestLimit=Math.min(effectiveRequestLimit,Math.max(1,Math.floor(scanLimit/2)));budgetCapped=effectiveRequestLimit<scanLimit;}
        if(requests>=effectiveRequestLimit)throw fail('SCAN_LIMIT','한 번에 할 수 있는 댓글 조회량을 다 썼어요.',429,{partial:true,...(budgetCapped?{metaUsageThrottled:true}:{})});
        reserveRequest(channel.id);requests++;
        const url=new URL('/'+version+'/'+path,origin);for(const [key,value] of Object.entries(params))if(value!==undefined)url.searchParams.set(key,String(value));
        let response;try{response=await fetchImpl(url.href,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('PROVIDER_NETWORK','Meta에서 댓글 조회 응답을 받지 못했어요.',502,{retryable:true});}
        check();
        const parsedUsage=parseMetaUsageHeaders(response.headers,now(),{platform:channel.platform,accountId:credentials?.accountId||channel.externalId,appScopedId:credentials?.appScopedId||null,businessId:credentials?.businessId||null});
        if(parsedUsage){
          saveMetaUsage(channel,credentials,parsedUsage);
          if(channelMetaThrottle(channel,credentials).level==='slow'){effectiveRequestLimit=Math.min(effectiveRequestLimit,Math.max(1,Math.floor(scanLimit/2)));budgetCapped=effectiveRequestLimit<scanLimit;}
        }
        let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const body=await response.text();if(Buffer.byteLength(body)>2*1024*1024)throw Error();data=JSON.parse(body);}catch{throw fail('INVALID_RESPONSE','Meta 댓글 응답을 읽을 수 없어요.',502);}check();
        const code=Number(data?.error?.code);if(response.status===429||[4,17,32,613,80001].includes(code)){const retryAt=Date.parse(now())+3600000;const budget=store.get(BUDGET,channel.id)||{};store.put(BUDGET,channel.id,{...budget,retryAt});throw fail('RATE_LIMIT','Meta 댓글 조회 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,nextRetryAt:new Date(retryAt).toISOString()});}
        if([401,403].includes(response.status)||[102,190,200,283,459].includes(code))throw fail('AUTH_REQUIRED','댓글 조회 토큰이나 권한이 만료됐어요. 다시 연결해 주세요.',409);
        if(response.status<200||response.status>=300||data?.error){if(params.after&&code===100)throw fail('CURSOR_REJECTED','Meta의 이어받기 위치가 만료됐어요. 최근 목록부터 다시 확인해요.',502);throw fail('PROVIDER_REJECTED','Meta가 댓글 조회 요청을 거절했어요. 계정·권한·게시물 상태를 확인해 주세요.',502);}
        return data;
      }
      // onRow returning true ends the walk at once (found). A list stopped with a next page still waiting (request
      // headroom, page limit or an unusable cursor) reports truncated, so a missing row is never read as absent.
      async function pages(path,params,limit,onRow,firstAfter){
        let after=firstAfter,count=0;const cursors=new Set();
        do{let result;try{result=await api(path,{...params,limit:Math.min(50,limit-count),after});}catch(error){if(localLimit(error)){limited('budget-headroom');return {truncated:true,reason:'budget-headroom'};}throw error;}if(!Array.isArray(result.data))throw fail('INVALID_RESPONSE','Meta 목록 응답이 올바르지 않아요.',502);
          for(const row of result.data){if(count>=limit){partial=true;break;}count++;if(await onRow(row)===true)return {truncated:false,reason:null,found:true};}
          if(!result.paging?.next)return {truncated:false,reason:null};const next=result.paging?.cursors?.after;if(typeof next!=='string'||!next||next.length>2000||/[\s\x00-\x1f\x7f]/.test(next)||cursors.has(next)){limited('cursor-unavailable');warnings.push('다음 목록을 이어서 불러오지 못했어요.');return {truncated:true,reason:'cursor-unavailable'};}if(count>=limit||requests>=effectiveRequestLimit-1){const reason=budgetCapped&&requests>=effectiveRequestLimit-1?'budget-headroom':'account-page-limit';limited(reason);return {truncated:true,reason};}after=next;cursors.add(next);
        }while(true);
      }
      let account;
      if(channel.platform==='facebook'&&credentials.authType==='facebook-user'){
        let matched;const list=await pages('me/accounts',{fields:'id,access_token,tasks'},500,row=>{if(row.id===channel.externalId){matched=row;return true;}});
        // A page list cut before its end never proves the Page is missing: PAGE_ACCESS_REQUIRED would stop collection for good.
        if(!matched&&list.truncated===true){
          if(list.reason==='budget-headroom')throw fail('BUDGET_HEADROOM','요청 여유가 부족해 Facebook 페이지 목록을 끝까지 확인하지 못했어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});
          throw fail('PAGE_LIST_INCOMPLETE','Facebook 페이지 목록을 끝까지 확인하지 못했어요. 잠시 후 다시 확인해 주세요.',502,{retryable:true});
        }
        if(!matched?.access_token||!Array.isArray(matched.tasks)||!matched.tasks.includes('MODERATE'))throw fail('PAGE_ACCESS_REQUIRED','연결한 페이지의 MODERATE 관리 권한과 페이지 토큰을 확인해 주세요.');token=matched.access_token;
      }
      try{
        account=await api(channel.platform==='instagram'&&!direct?(credentials.accountId||channel.externalId):'me',{fields:channel.platform==='instagram'?(direct?'id,user_id,username':'id,username'):'id,name'});
      }catch(error){
        // GB3: if me/accounts pushed Meta usage into pause, stop before reading /me as a saved partial (never lastStatus:'error'/failed:1) and preserve existing progress.
        // Only intercept mid-scan Meta usage pause here; an already-exhausted hourly collection budget (localCollectionLimit on the very first call) still rejects with RATE_LIMIT.
        if(error?.code==='SCAN_LIMIT'&&error.metaUsageThrottled===true){
          limited('budget-headroom');
          const earlyCoverage={scope:'recent-and-history',postLimit:maxPosts,commentLimit:maxComments,postsChecked:0,commentsReceived:0,status:'partial',partialReasons:[...new Set([...partialReasons,...(state.progress?.history?.length?['history-pending']:[])])],recentStatus:'not-polled',requestsUsed:requests,requestsLimit:effectiveRequestLimit,includesReplies:true,includesMessages:false,completeHistory:false,progress:state.progress?inboxProgressView(state.progress,counts):null};
          const at=now();transaction(()=>{check();const live=store.get(SETTINGS,channel.id);if((live?.progress?.revision||0)===expectedRevision)store.put(SETTINGS,channel.id,{...live,lastSyncedAt:at,lastStatus:'partial',lastError:null,lastErrorCode:null,coverage:earlyCoverage});});
          return {channelId:channel.id,status:'partial',imported:0,updated:0,unchanged:0,coverage:earlyCoverage,warnings:[...new Set(warnings)],outboundSent:false};
        }
        throw error;
      }
      if(direct)account=instagramIdentity(account,{requireUserId:credentials.metaIdentityVersion===1});
      if(!id(account?.id)||channel.externalId&&account.id!==channel.externalId||channel.platform==='instagram'&&channel.handle&&clean(account.username).toLowerCase()!==channel.handle.replace(/^@/,'').toLowerCase())throw fail('ACCOUNT_MISMATCH','연결한 SNS 계정이 SYNK 채널과 달라요.');
      const accountId=account.id,ownIds=new Set([accountId,account.appScopedId].filter(Boolean));
      const binding=inboxProgressBinding(channel,state,credentials,store.get('users',state.updatedBy));
      progress=loadInboxProgress(state.progress,binding,now());
      const seedHistory=!progress.history?.length;
      const replyFields=channel.platform==='instagram'?'id,text,timestamp,username,from,user,parent_id,hidden':'id,message,created_time,from,parent,is_hidden,is_private';
      const fields=channel.platform==='instagram'?replyFields+',replies.limit(50){'+replyFields+'}':replyFields;
      const rowKey=externalId=>'meta:'+hash(channel.platform+':'+accountId+':'+externalId);
      // Look-ups instead of a full table scan for every saved comment (5,000 stored comments: one scan took 53~151 s and
      // held the server for 7~45 s). Reply rows are created only by this scan, so the per-parent index is built once and
      // grows as rows are saved; posts and published jobs are indexed once per checkpoint transaction.
      const repliedParents=new Set(),childIndex=new Map();let lookups=null;
      function addChild(row){let keys=childIndex.get(row.parentExternalId);if(!keys)childIndex.set(row.parentExternalId,keys=new Set());keys.add(row.id);}
      for(const row of store.view(ROWS))if(row.parentExternalId){addChild(row);if(row.channelId===channel.id&&row.sourceAccountId===accountId)repliedParents.add(row.parentExternalId);}
      function sweep(){const collectors=new Map(),published=new Map();
        for(const p of store.all('posts'))if(p.channelId===channel.id&&p.source==='api:'+channel.platform&&!collectors.has(p.externalId))collectors.set(p.externalId,p);
        for(const j of store.all('socialPublishJobs'))if(j.channelId===channel.id&&j.status==='published'){const key=comparableUrl(j.publicationUrl);if(!published.has(key))published.set(key,[]);published.get(key).push(j);}
        return {collectors,published};}
      const coverage=()=>({scope:'recent-and-history',postLimit:maxPosts,commentLimit:maxComments,postsChecked:counts.recentPosts+counts.historyPosts,commentsReceived:counts.recentComments+counts.historyComments,status:partial||progress.history?.length?'partial':'scanned',partialReasons:[...new Set([...partialReasons,...(progress.history?.length?['history-pending']:[])])],recentStatus,requestsUsed:requests,requestsLimit:effectiveRequestLimit,includesReplies:true,includesMessages:false,completeHistory:false,progress:inboxProgressView(progress,counts)});
      function normalize(comment,post,parentId=null){
        if(!id(comment?.id))throw fail('INVALID_RESPONSE','댓글 응답의 ID가 올바르지 않아요.',502);
        const body=typeof comment.text==='string'?comment.text:typeof comment.message==='string'?comment.message:'';
        const parent=id(parentId||comment.parent_id||comment.parent?.id),authors=(channel.platform==='facebook'?[comment.from?.id]:[comment.from?.id,comment.user?.id]).filter(value=>id(value));
        const isOwnComment=channel.platform==='facebook'?comment.from?.id===accountId:Boolean(authors.length&&authors.every(value=>ownIds.has(value)));
        const ownAuthor=Boolean(parent&&isOwnComment),hidden=comment.hidden===true||comment.is_hidden===true||comment.is_private===true;
        const authorExternalId=authors.length===1?authors[0]:(authors.find(value=>ownIds.has(value))||authors[0]||null);
        return {externalId:comment.id,authorExternalId,isOwnComment,nativePostId:post.id,parentExternalId:parent,author:clean(comment.username||comment.from?.username||comment.from?.name,120),text:clean(body,10000),remoteCreatedAt:instant(comment.timestamp||comment.created_time),url:sourceUrl(post.url,channel.platform),contentTruncated:body.length>10000,authorKnown:authors.length>0&&!(authors.some(value=>ownIds.has(value))&&authors.some(value=>!ownIds.has(value))),accountReply:ownAuthor&&!hidden,hiddenAccountReply:ownAuthor&&hidden};
      }
      function facebookRoot(parent,postId){
        if(channel.platform!=='facebook'||!parent?.parentExternalId||parent.channelId!==channel.id||parent.sourceAccountId!==accountId||parent.nativePostId!==postId)return null;
        const root=store.get(ROWS,rowKey(parent.parentExternalId));
        return root&&!root.parentExternalId&&root.channelId===channel.id&&root.sourceAccountId===accountId&&root.nativePostId===postId?root:null;
      }
      const connectionVersion=channel.connectionVersion||0;
      const samePost=(row,postId)=>row.channelId===channel.id&&row.sourceAccountId===accountId&&row.nativePostId===postId;
      const validNested=row=>row.metaAccountReply?.connectionVersion===connectionVersion&&!row.deleted&&!row.metaAccountReply.deleted
        &&row.metaAccountReply.confirmed!==false&&row.metaAccountReply.hidden!==true;
      function validForRoot(child,root){
        return child.rootExternalId===root.externalId&&samePost(child,root.nativePostId)&&validNested(child);
      }
      function updateEvidence(parentId,postId,lane,scanId,complete,at,startedAt=at){
        const parent=store.get(ROWS,rowKey(parentId));
        if(!parent||!samePost(parent,postId))return;
        const root=facebookRoot(parent,postId);
        if(parent.parentExternalId&&!root)return;
        if(parent.metaReplyCompleteAt&&parent.metaReplyCompleteAt>at)return;
        if(parent.metaReplyCompleteAt&&parent.metaReplyCompleteAt>startedAt)complete=false;
        const prior=parent.externalReplyEvidence;
        const linked=[...(childIndex.get(parentId)||[])].map(key=>store.get(ROWS,key))
          .filter(row=>row&&samePost(row,postId)&&row.parentExternalId===parentId);
        const children=linked.filter(row=>row.metaAccountReply?.connectionVersion===connectionVersion);
        // Complete scans replace the observed set; partial scans retain earlier proof.
        const seenInScan=row=>scanId===null||row.metaAccountReply?.[lane+'ScanId']===scanId;
        const observed=children.filter(seenInScan);
        const rows=(complete?observed:children).filter(row=>row.metaAccountReply?.confirmed!==false&&row.metaAccountReply?.hidden!==true);
        if(root){
          // L0 요약에는 최대 20개만 들어 있으므로 잘린 요약으로 전체 증명을 만들 수 없다.
          const rootPrior=root.externalReplyEvidence;
          const rootPriorBound=rootPrior?.sourceAccountId===accountId&&rootPrior.connectionVersion===connectionVersion;
          const saved=Array.isArray(root.metaReplyProofIds)?root.metaReplyProofIds:null;
          if(rootPriorBound&&rootPrior.replyCount>20&&!saved)return;
          const baseline=saved??(rootPriorBound&&Array.isArray(rootPrior.replyIds)?rootPrior.replyIds:[]);
          const baseSorted=[...new Set(baseline)].sort();
          const ids=new Set(baseSorted);
          for(const child of linked){
            if(!validNested(child))ids.delete(child.externalId);
            else if(complete&&!seenInScan(child)){
              ids.delete(child.externalId);
              // 다음 부분 수집에서 이번 전체 목록에 없던 답장이 다시 합산되지 않게 한다.
              store.put(ROWS,child.id,{...child,metaAccountReply:{...child.metaAccountReply,confirmed:false}});
            }
          }
          for(const row of rows)if(validNested(row))ids.add(row.externalId);
          const nextIds=[...ids].sort();
          if(nextIds.length!==baseSorted.length||nextIds.some((value,i)=>value!==baseSorted[i]))
            store.put(ROWS,root.id,{...root,metaReplyProofIds:nextIds});
          return;
        }
        if(!complete&&!observed.length)return;
        const priorBound=prior?.sourceAccountId===accountId&&prior.connectionVersion===connectionVersion;
        if(!complete&&priorBound&&prior.replyCount>20&&!Array.isArray(parent.metaReplyProofIds))return;
        const hiddenIds=new Set(children.filter(row=>row.metaAccountReply?.hidden===true).map(row=>row.externalId));
        // 무효가 된 L2도 L0의 직계 답글로 다시 들어가지 않게 먼저 분리한다.
        const nestedIds=new Set(),priorIds=[];
        const savedIds=Array.isArray(parent.metaReplyProofIds)?parent.metaReplyProofIds:priorBound?prior.replyIds||[]:[];
        for(const value of savedIds){
          if(!id(value))continue;
          const child=channel.platform==='facebook'?store.get(ROWS,rowKey(value)):null;
          if(child?.rootExternalId){
            if(validForRoot(child,parent))nestedIds.add(value);
          }else if(priorBound&&!hiddenIds.has(value))priorIds.push(value);
        }
        const ids=[...new Set([...rows.map(row=>row.externalId),...(!complete?priorIds:[])])].sort();
        const candidates=[...rows];if(!complete&&ids.includes(prior?.latestReplyExternalId))candidates.push({externalId:prior.latestReplyExternalId,remoteCreatedAt:prior.latestReplyAt});
        const latest=candidates.sort((a,b)=>(b.remoteCreatedAt||'').localeCompare(a.remoteCreatedAt||'')||b.externalId.localeCompare(a.externalId))[0];
        if(complete)for(const child of children)store.put(ROWS,child.id,{...child,metaAccountReply:{...child.metaAccountReply,confirmed:ids.includes(child.externalId)}});
        const observedAt=scanId===null?observed.map(row=>row.lastCollectedAt).filter(Boolean).sort().at(-1)||at:at;
        const evidence={source:'meta-read',method:'author-id-match',connectionVersion:channel.connectionVersion||0,sourceAccountId:accountId,replyIds:ids.slice(0,20),replyCount:ids.length,replySetHash:hash(JSON.stringify(ids)),latestReplyExternalId:latest?.externalId||null,latestReplyAt:latest?.remoteCreatedAt||null,observedAt,complete};
        const proofIds=nestedIds.size?[...ids,...nestedIds].sort():ids;
        if(!ids.length&&!prior){if(complete)store.put(ROWS,parent.id,{...parent,metaReplyCompleteAt:at,metaReplyProofIds:proofIds});return;}
        const changed=!prior||['replySetHash','complete','connectionVersion','sourceAccountId','latestReplyAt'].some(key=>prior[key]!==evidence[key]);
        store.put(ROWS,parent.id,{...parent,externalReplyEvidence:evidence,metaReplyProofIds:proofIds,metaReplyCompleteAt:complete?at:parent.metaReplyCompleteAt||null,revision:parent.revision+(changed?1:0),updatedAt:changed?at:parent.updatedAt});
      }
      // Facebook stream은 최신순이라 L2가 먼저 오고 부모들이 다른 페이지에서 뒤늦게 올 수 있다.
      function linkFacebookChildren(parent,lane,at){
        const root=facebookRoot(parent,parent.nativePostId);
        if(!root)return;
        for(const key of childIndex.get(parent.externalId)||[]){
          const child=store.get(ROWS,key);
          if(child?.channelId!==channel.id||child.sourceAccountId!==accountId||child.nativePostId!==parent.nativePostId||child.parentExternalId!==parent.externalId)continue;
          if(child.rootExternalId!==root.externalId)store.put(ROWS,key,{...child,rootExternalId:root.externalId});
        }
        updateEvidence(parent.externalId,parent.nativePostId,lane,null,false,at);
      }
      function saveItem(task,lane,at){
        const {accountReply,hiddenAccountReply,authorKnown,...rawItem}=task.item,key=rowKey(rawItem.externalId),old=store.get(ROWS,key);
        if(old&&old.channelId!==channel.id)throw fail('DUPLICATE_ACCOUNT','같은 SNS 댓글이 다른 채널에 연결돼 있어요.');
        const observedAt=task.observedAt||at;
        if(old?.lastCollectedAt>observedAt){unchanged++;return;}
        // If a later Meta response omits or conflicts on author ids, keep the already-verified author id and own-comment flag.
        const item=!authorKnown&&old?.sourceAccountId===accountId&&old.authorExternalId!=null?{...rawItem,authorExternalId:old.authorExternalId,isOwnComment:old.isOwnComment===true}:rawItem;
        const parent=item.parentExternalId?store.get(ROWS,rowKey(item.parentExternalId)):null;
        if(channel.platform==='facebook')item.rootExternalId=facebookRoot(parent,item.nativePostId)?.externalId||null;
        const collector=lookups?lookups.collectors.get(item.nativePostId):store.all('posts').find(p=>p.channelId===channel.id&&p.externalId===item.nativePostId&&p.source==='api:'+channel.platform);
        const matches=item.url?(lookups?lookups.published.get(comparableUrl(item.url))||[]:store.all('socialPublishJobs').filter(j=>j.channelId===channel.id&&j.status==='published'&&comparableUrl(j.publicationUrl)===comparableUrl(item.url))):[];
        const postId=old?.postId||(matches.length===1?matches[0].postId:''),same=old&&Object.entries(item).every(([k,v])=>old[k]===v||ADDED_FIELDS.has(k)&&old[k]===undefined)&&old.postId===postId&&old.collectorPostId===(collector?.id||null);
        const currentAuthorProof=accountReply&&!(parent?.metaReplyCompleteAt>observedAt&&!old?.metaAccountReply?.confirmed);
        const currentHiddenProof=hiddenAccountReply&&!(parent?.metaReplyCompleteAt>observedAt);
        const metaAccountReply=currentAuthorProof||currentHiddenProof?{...(old?.metaAccountReply||{}),connectionVersion:channel.connectionVersion||0,[lane+'ScanId']:task.scanId,confirmed:!currentHiddenProof,hidden:currentHiddenProof===true}:old?.metaAccountReply||null;
        const row={...old,...item,id:key,channelId:channel.id,postId,collectorPostId:collector?.id||null,kind:'comment',source:'api:'+channel.platform,sourceAccountId:accountId,revision:(old?.revision||0)+(same?0:1),status:old?.status||'open',assigneeId:old?.assigneeId||initial.user.id,replyDraft:old?.replyDraft||'',outboundSent:old?.outboundSent===true,createdBy:old?.createdBy||user.id,createdAt:old?.createdAt||at,updatedAt:same?old.updatedAt:at,importedAt:old?.importedAt||at,lastCollectedAt:observedAt,metaAccountReply};
        if(channel.platform==='facebook'){
          // L0만 다시 받은 경우에도 삭제되거나 이전 연결에서 확인한 L2 증명은 걷어낸다.
          if(!row.parentExternalId&&Array.isArray(row.metaReplyProofIds)){
            row.metaReplyProofIds=row.metaReplyProofIds.filter(value=>{
              const child=store.get(ROWS,rowKey(value));
              return !child?.rootExternalId||validForRoot(child,row);
            });
          }
          const validEdgeProof=task.fromPostCommentsEdge===true&&task.sourcePostId===item.nativePostId&&item.nativePostId.startsWith(accountId+'_');
          const prior=old?.metaPostProof;
          row.metaPostProof=validEdgeProof?{
            source:'meta-post-comments',channelId:channel.id,sourceAccountId:accountId,nativePostId:item.nativePostId,
            externalId:item.externalId,parentExternalId:item.parentExternalId||null,connectionVersion:channel.connectionVersion||0,observedAt
          }:prior?.source==='meta-post-comments'&&prior.channelId===channel.id&&prior.sourceAccountId===accountId&&
            prior.nativePostId===item.nativePostId&&prior.externalId===item.externalId&&
            (prior.parentExternalId??null)===(item.parentExternalId??null)?prior:null;
        }
        store.put(ROWS,key,row);
        if(row.parentExternalId&&(!old||channel.platform==='facebook'&&old.parentExternalId!==row.parentExternalId))addChild(row);
        if(!old)imported++;else if(!same)updated++;else unchanged++;
        if(currentAuthorProof||currentHiddenProof)updateEvidence(item.parentExternalId,item.nativePostId,lane,task.scanId,false,observedAt,task.startedAt||observedAt);
        if(!item.parentExternalId&&!old?.externalReplyEvidence)updateEvidence(item.externalId,item.nativePostId,lane,null,false,at);
        if(channel.platform==='facebook'&&(!old||old.parentExternalId!==row.parentExternalId)&&childIndex.has(row.externalId)){
          if(row.parentExternalId)linkFacebookChildren(row,lane,at);
          else for(const childKey of childIndex.get(row.externalId)){
            const child=store.get(ROWS,childKey);
            if(child?.parentExternalId===row.externalId&&childIndex.has(child.externalId))linkFacebookChildren(child,lane,at);
          }
        }
      }
      function checkpoint(tasks,lane,{items=[],ends=[],done=false}={}){
        const at=now();
        transaction(()=>{
          check();const current=store.get(SETTINGS,channel.id);
          if((current.progress?.revision||0)!==expectedRevision)throw fail('PROGRESS_CHANGED','다른 수집이 먼저 진행 위치를 갱신했어요. 저장된 위치에서 다시 이어가요.');
          lookups=items.length?sweep():null;
          try{for(const task of items)saveItem(task,task.scanLane||lane,at);}finally{lookups=null;}
          for(const task of ends)updateEvidence(task.parentId,task.postId,task.scanLane||lane,task.scanId,task.complete,task.observedAt||at,task.startedAt||at);
          if(lane==='history'||seedHistory)progress.history=tasks;
          if(done&&lane==='history')progress.historyCompletedAt=at;
          progress={...progress,revision:expectedRevision+1,lastCheckpointAt:at};
          store.put(SETTINGS,channel.id,{...current,progress,coverage:coverage()});
        });expectedRevision=progress.revision;
      }
      async function traverse(lane,start,{postLimit,commentLimit,requestLimit}){
        const tasks=structuredClone(start),posts=new Set(),capped=budgetCapped&&requestLimit>=effectiveRequestLimit;requestLimit=Math.min(requestLimit,effectiveRequestLimit);let comments=0;
        function drain(){
          const items=[],ends=[];
          while(tasks.length){const task=tasks[0];if(task.kind==='reply-end'){ends.push(tasks.shift());continue;}if(task.kind!=='item'||comments>=commentLimit)break;if(!posts.has(task.item.nativePostId)){if(posts.size>=postLimit)break;posts.add(task.item.nativePostId);counts[lane+'Posts']++;}items.push(tasks.shift());comments++;}
          counts[lane+'Comments']+=items.length;
          checkpoint(tasks,lane,{items,ends,done:!tasks.length});
        }
        while(tasks.length&&!budgetStopped){
          check();drain();if(!tasks.length)break;
          if(comments>=commentLimit){limited(lane+'-comment-limit');break;}
          if(requests>=Math.min(requestLimit,effectiveRequestLimit)){limited(capped||budgetCapped&&requests>=effectiveRequestLimit?'budget-headroom':lane+'-request-limit');break;}
          const task=tasks[0];
          if(task.kind==='item'){limited(lane+'-post-limit');break;}
          if(task.kind!=='posts'&&!posts.has(task.post.id)){if(posts.size>=postLimit){limited(lane+'-post-limit');break;}posts.add(task.post.id);counts[lane+'Posts']++;}
          if(task.kind==='posts'&&posts.size>=postLimit){limited(lane+'-post-limit');break;}
          if(channel.platform==='facebook'&&task.kind==='comments'&&!task.post?.id?.startsWith(accountId+'_'))throw fail('ACCOUNT_MISMATCH','연결한 계정의 게시물인지 확인할 수 없어요.');
          const path=task.kind==='posts'?accountId+(channel.platform==='instagram'?'/media':'/posts'):task.kind==='comments'?task.post.id+'/comments':task.parentId+'/replies';
          const params=task.kind==='posts'?{fields:channel.platform==='instagram'?'id,permalink,timestamp':'id,permalink_url,created_time',limit:Math.min(25,postLimit-posts.size)}:{fields:task.kind==='replies'?replyFields:fields,limit:Math.min(50,commentLimit-comments),...(channel.platform==='facebook'&&task.kind==='comments'?{filter:'stream',order:'reverse_chronological'}:{})};
          // observedAt is the request start: a slow response must not look newer than a reply preview read meanwhile.
          const requestStartedAt=now();let result;try{result=await api(path,{...params,after:task.after??undefined});}catch(error){if(localLimit(error)){budgetStopped=true;limited('budget-headroom');break;}if(error.code==='CURSOR_REJECTED'){tasks[0]={...task,after:null,cursors:[]};progress.resetReason='expired-cursor';limited('cursor-expired');checkpoint(tasks,lane);break;}throw error;}
          if(!Array.isArray(result.data)||result.data.length>50)throw fail('INVALID_RESPONSE','Meta 목록 응답이 올바르지 않아요.',502);
          const next=nextInboxPage(result,task),expanded=[],observedAt=requestStartedAt;let identityComplete=task.identityComplete!==false;
          if(result.paging?.next&&!next.after){limited('cursor-unavailable');warnings.push('다음 목록 커서를 확인하지 못해 마지막 위치부터 다시 확인해요.');}
          if(task.kind==='posts'){
            for(const post of result.data){if(!id(post.id)||channel.platform==='facebook'&&!post.id.startsWith(accountId+'_'))throw fail('ACCOUNT_MISMATCH','연결한 계정의 게시물인지 확인할 수 없어요.');expanded.push({kind:'comments',post:{id:post.id,url:sourceUrl(post.permalink||post.permalink_url,channel.platform)},after:null,cursors:[]});}
          }else{
            for(const comment of result.data){
              const scanId=task.scanId||randomUUID(),scanLane=task.scanLane||(seedHistory?'history':lane),startedAt=task.startedAt||observedAt,item=normalize(comment,task.post,task.kind==='replies'?task.parentId:null);
              if(task.kind==='replies'&&!item.authorKnown)identityComplete=false;
              expanded.push({kind:'item',item,scanId,scanLane,observedAt,startedAt,
                ...(channel.platform==='facebook'&&task.kind==='comments'?{fromPostCommentsEdge:true,sourcePostId:task.post.id}:{})});
              if(task.kind==='comments'&&channel.platform==='instagram'&&!item.parentExternalId){
                // Meta leaves `replies` out when a comment has none (10-14 live scan: 1 post, 6 comments, 14 GETs, one empty
                // /replies lookup per comment). A missing field is an empty, complete list unless the comment had replies
                // before; then its /replies edge is still read so a missing field cannot erase them.
                const replies=comment.replies,known=replies?null:store.get(ROWS,rowKey(item.externalId)),hadReplies=!replies&&(repliedParents.has(item.externalId)||known?.externalReplyEvidence?.replyCount>0||known?.metaReplyProofIds?.length>0);
                if(replies&&!Array.isArray(replies.data)||replies?.data?.length>50)throw fail('INVALID_RESPONSE','Meta 답글 목록을 확인하지 못했어요.',502);
                let replyIdentityComplete=true;
                for(const reply of replies?.data||[]){const replyItem=normalize(reply,task.post,item.externalId);if(!replyItem.authorKnown)replyIdentityComplete=false;expanded.push({kind:'item',item:replyItem,scanId,scanLane,observedAt,startedAt});}
                const following=replies?nextInboxPage(replies,{after:null,cursors:[]}):{after:null,complete:!hadReplies,cursors:[]};
                if(following.after||!following.complete)expanded.push({kind:'replies',post:task.post,parentId:item.externalId,scanId,scanLane,startedAt,identityComplete:replyIdentityComplete,after:following.after,cursors:following.cursors});
                else expanded.push({kind:'reply-end',parentId:item.externalId,postId:task.post.id,scanId,scanLane,observedAt,startedAt,complete:following.complete&&replyIdentityComplete});
              }
            }
          }
          if(next.after)expanded.push({...task,after:next.after,cursors:next.cursors,identityComplete});
          else if(!next.complete)expanded.push({...task,after:task.after,cursors:task.cursors});
          else if(task.kind==='replies')expanded.push({kind:'reply-end',parentId:task.parentId,postId:task.post.id,scanId:task.scanId,scanLane:task.scanLane,observedAt,startedAt:task.startedAt,complete:identityComplete});
          // The recent lane reads the first page of every new post before any post's next page, so one busy post cannot use up
          // the lane while the next posts' new comments wait for the history lane.
          const later=lane==='recent'&&task.kind==='comments'&&expanded.at(-1)?.kind==='comments'&&expanded.at(-1).post?.id===task.post.id?expanded.pop():null;
          tasks.splice(0,1,...expanded);if(later){const before=tasks.findIndex(next=>next.kind==='posts');tasks.splice(before<0?tasks.length:before,0,later);}drain();
          if(result.paging?.next&&!next.after)break;
        }
        return tasks;
      }
      // Reserve half the bounded work for a fresh head poll before historical work.
      // A single-post/comment test remains useful; production defaults are 10/300.
      const recentPosts=Math.max(1,Math.floor(maxPosts/2)),recentComments=Math.max(1,Math.floor(maxComments/2));
      const hadHistory=Boolean(progress.history?.length);let budgetStopped=false;
      if(hadHistory&&(maxPosts===1||maxComments===1)&&progress.smallTurn!=='recent'){
        progress.smallTurn='recent';await traverse('history',progress.history,{postLimit:maxPosts,commentLimit:maxComments,requestLimit:scanLimit});
      }else{
        progress.smallTurn='history';
        // With history pending the newest pages get half of the requests still left, so history moves on a low budget too.
        const remainingMeta=Math.max(0,effectiveRequestLimit-requests);
        const recentRequestLimit=hadHistory?Math.min(Math.floor(scanLimit/2),requests+Math.max(1,Math.floor(remainingMeta/2))):effectiveRequestLimit;
        const recent=await traverse('recent',newInboxTraversal(),{postLimit:hadHistory?recentPosts:maxPosts,commentLimit:hadHistory?recentComments:maxComments,requestLimit:recentRequestLimit});
        recentStatus=recent.length?'limited':'complete';
        if(recent.length)partial=true;
        if(!hadHistory){progress.history=recent;checkpoint(recent,'history',{done:!recent.length});}
        else if(!budgetStopped&&counts.recentPosts<maxPosts&&counts.recentComments<maxComments&&requests<effectiveRequestLimit){
          await traverse('history',progress.history,{postLimit:maxPosts-counts.recentPosts,commentLimit:maxComments-counts.recentComments,requestLimit:effectiveRequestLimit});
        }
      }
      check();const finalCoverage=coverage(),at=now();transaction(()=>{check();store.put(SETTINGS,channel.id,{...store.get(SETTINGS,channel.id),lastSyncedAt:at,lastStatus:finalCoverage.status,lastError:null,lastErrorCode:null,coverage:finalCoverage});});
      return {channelId:channel.id,status:finalCoverage.status,imported,updated,unchanged,coverage:finalCoverage,warnings:[...new Set(warnings)],outboundSent:false};
    }catch(error){
      const safe=error.inboxSafe?error:fail('PROVIDER_ERROR','댓글 수집을 마치지 못했어요. 연결 상태를 확인해 주세요.',502);
      try{transaction(()=>{check();const current=store.get(SETTINGS,channel.id);if((current.progress?.revision||0)===expectedRevision)store.put(SETTINGS,channel.id,{...current,lastStatus:'error',lastError:safe.message,lastErrorCode:safe.code});});}catch{}
      throw safe;
    }finally{inFlight.delete(channel.id);controllers.delete(controller);settleIdle();}
  }
  function scanDue({signal}={}){
    if(scanTask)return scanTask;
    if(closed||signal?.aborted)return Promise.resolve({checked:0,imported:0,updated:0,failed:0});
    scanning=true;const controller=new AbortController();controllers.add(controller);const joined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
    const run=(async()=>{
      const result={checked:0,imported:0,updated:0,failed:0};
      for(const saved of store.all(SETTINGS)){
        if(closed||joined.aborted)break;
        const channel=store.get('channels',saved.id),actor=store.get('users',saved.updatedBy),state=store.get(SETTINGS,saved.id);
        if(!state?.enabled||!channel||channel.active===false||channel.hidden===true||!actor?.active||!canWriteChannel(actor,channel)||inFlight.has(channel.id)||!capability(channel).canSync)continue;
        if(state.lastAttemptAt&&Date.parse(state.lastAttemptAt)>Date.parse(now())-scanIntervalFor(channel))continue;
        const budget=store.get(BUDGET,channel.id),nowMs=Date.parse(now()),hourAgo=nowMs-3600000;if(budget?.retryAt>nowMs)continue;
        // Real-time Meta usage throttling: skip scheduled scan at >=80% (or active regain cooldown) and halve cap at 60~79%.
        const metaThrottle=channelMetaThrottle(channel,store.secret('channel:'+channel.id),nowMs);
        if(metaThrottle.level==='pause')continue;
        // A scheduled scan (every 5 minutes) starts only while at least SCAN_HEADROOM requests stay in collection's share.
        const channelCollectionLimit=collectionLimitFor(channel),channelScanLimit=scanRequestsFor(channel);
        const collectionUsed=(Array.isArray(budget?.times)?budget.times:[]).filter(t=>Number.isFinite(t)&&t>hourAgo).length;
        const meta=isMetaThrottledPlatform(channel.platform);
        const replyUsed=meta?(Array.isArray(budget?.replyTimes)?budget.replyTimes:[]).filter(t=>Number.isFinite(t)&&t>hourAgo).length:0;
        const available=meta?Math.min(channelCollectionLimit-collectionUsed,META_TOTAL_READ_LIMIT-(collectionUsed+replyUsed)):channelCollectionLimit-collectionUsed;
        if(available<SCAN_HEADROOM)continue;
        const scanCap=metaThrottle.level==='slow'?Math.max(1,Math.floor(channelScanLimit/2)):channelScanLimit;
        result.checked++;
        try{const imported=await sync(actor,{channelId:channel.id,maxRequests:Math.min(scanCap,available)},{signal:joined});result.imported+=imported.imported||0;result.updated+=imported.updated||0;}catch{result.failed++;}
      }
      return result;
    })();
    scanTask=run.finally(()=>{controllers.delete(controller);scanning=false;scanTask=null;settleIdle();});return scanTask;
  }
  const waitForIdle=()=>inFlight.size||scanning?new Promise(resolve=>idleWaiters.push(resolve)):Promise.resolve();
  async function stop(){closed=true;for(const controller of controllers)controller.abort();await waitForIdle();}
  return {settings,capability,configure,sync,scanDue,waitForIdle,stop};
}
