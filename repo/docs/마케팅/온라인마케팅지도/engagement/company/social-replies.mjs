import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {canReadChannel,canWriteChannel} from './organization.mjs';
import {instagramIdentity,hasVerifiedMetaComments,metaDataAccessExpired,parseMetaUsageHeaders,mergeMetaUsage,metaAppBucketKey,metaAppGroupId,evaluateMetaThrottle,evaluateCombinedMetaThrottle} from './meta-connection.mjs';
import {inboxReplyState,observedReplyAcknowledgmentKey,replySetHash} from './social-reply-observations.mjs';
import {finishSteps,YIELD_ROWS} from './response-slices.mjs';
import {youtubeCommentId,youtubeVideoId,youtubeChannelId} from './social-inbox-progress.mjs';
import {THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE,THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE,readLimitedText,threadsRegisteredHandle} from './oauth.mjs';

// Meta's generated official SDK confirms POST /{comment-id}/replies (IG) and
// POST /{comment-id}/comments (Page), both with the final message parameter.
// https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/igcomment.py
// https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/comment.py
// Permissions: instagram_business_manage_comments (IG Login), or
// instagram_manage_comments (FB Login); Page replies require pages_manage_engagement.
// https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/comment-moderation
// https://developers.facebook.com/docs/permissions/reference/pages_manage_engagement
// YouTube Data API v3: comments.list (id / parentId) and comments.insert both need youtube.force-ssl with OAuth.
// https://developers.google.com/youtube/v3/docs/comments/insert and https://developers.google.com/youtube/v3/determine_quota_cost
// The YouTube Data API quota is one daily pool per Google Cloud project (10,000 units by default), shared by every
// channel connected to the project and every Data API call. comments.insert costs 50 units and list reads 1 unit.
// Comment writes are capped twice in one transaction so they never take more than 4,000 of the 10,000 shared units:
// 30 a day per channel and 80 a day for the whole project (80 × 50 = 4,000 units).
// Threads: https://developers.facebook.com/docs/threads/reply-management and /docs/threads/posts — a reply is a TEXT
// container with reply_to_id (POST /{user-id}/threads) published by POST /{user-id}/threads_publish, which needs
// threads_content_publish next to threads_manage_replies. Text is at most 500 characters. SYNK sends at most 100 replies
// per account in a rolling 24 hours (Threads allows 1,000), and never repeats a publish whose result is unknown.
const K={previews:'socialReplyPreviews',attempts:'socialReplyAttempts',dedupe:'socialReplyDedupe',health:'socialNativeHealth',budget:'socialInboxRequests',writes:'socialReplyRequests',youtubeWrites:'socialReplyYouTubeWrites',threadsWrites:'socialReplyThreadsWrites',moderations:'socialModerationRequests',moderationAttempts:'socialModerationAttempts'};
// IG/FB: 150 writes/hour. Collection uses times (300), reply reads use replyTimes (450).
// The 600 hourly read cap leaves room for both under real-time Meta usage throttling.
// YouTube & Threads (no real-time Meta usage throttle / shared YouTube daily quota): keep conservative 60 writes & 200 reads/hour.
const META_WRITE_HOURLY_LIMIT=150,META_READ_HOURLY_LIMIT=450,META_TOTAL_READ_LIMIT=600,DEFAULT_WRITE_HOURLY_LIMIT=60,DEFAULT_READ_HOURLY_LIMIT=200,MODERATION_HOURLY_LIMIT=30,ACCOUNT_CACHE_MS=10*60000,POST_CACHE_MS=30*60000;
const isMetaThrottledPlatform=platform=>platform==='instagram'||platform==='facebook';
const isMetaChild=(row,channel)=>isMetaThrottledPlatform(channel.platform)&&Boolean(row.parentExternalId);
const attemptTarget=a=>a.threadTargetId||a.externalId;
const activeReply=a=>['preparing','submitting','unknown'].includes(a.status);
const localOwn=(row,channel)=>row.isOwnComment===true||row.isAccountReply===true||!!row.metaAccountReply||row.authorExternalId===channel.externalId
  ||channel.platform==='instagram'&&!!channel.handle&&handleKey(row.author)===handleKey(channel.handle);
const handleKey=value=>String(value||'').trim().replace(/^@/,'').toLowerCase();
const stripLeadingMention=value=>normalizedText(String(value||'').trim().replace(/^@[A-Za-z0-9._]{1,30}\s+/,''));
const THREADS_DAILY_WRITES=100,THREADS_MAX_CHARS=500;
// hide_status allowlist: only NOT_HUSHED / UNHUSHED (or no status) is public; every other value counts as hidden.
const threadsVisible=value=>value==null||['NOT_HUSHED','UNHUSHED'].includes(value);
// GB7 / GA5 / GA9 (R3): Threads counts an emoji by its UTF-8 bytes toward the 500 limit (🙂 = 4, keycap 1️⃣ = 7). Text is
// read by grapheme: an emoji grapheme (pictographic, flag or keycap) counts its bytes; any other grapheme counts its code
// points, so a supplementary-plane Han character such as 𠮷 counts as 1.
// GA5 (R5): only a grapheme that starts with an emoji base counts all its bytes. A grapheme that starts with ordinary text
// (가 followed by the modifier 🏻) is split by code point: emoji code points count their bytes, the others 1 each (가🏻 = 5).
const GRAPHEME=new Intl.Segmenter('en',{granularity:'grapheme'}),EMOJI_BASE_RE=/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]\uFE0F?\u20E3)/u,EMOJI_POINT_RE=/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u20E3)$/u;
const threadsTextLength=value=>{let total=0;for(const {segment} of GRAPHEME.segment(String(value??'')))total+=EMOJI_BASE_RE.test(segment)?Buffer.byteLength(segment,'utf8'):[...segment].reduce((sum,point)=>sum+(EMOJI_POINT_RE.test(point)?Buffer.byteLength(point,'utf8'):1),0);return total;};
const YOUTUBE_FORCE_SSL='https://www.googleapis.com/auth/youtube.force-ssl',YOUTUBE_DAILY_WRITES=30,YOUTUBE_PROJECT_DAILY_WRITES=80,YOUTUBE_GLOBAL='__global__';
// The YouTube Data API daily quota resets at midnight Pacific Time, so the daily reply limits count the writes of the
// same Pacific calendar day (a 23- or 25-hour day around daylight saving), not a rolling 24 hours.
const youtubeQuotaFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
const youtubeQuotaDay=ms=>youtubeQuotaFormat.format(new Date(ms));
// A daily quota error (quotaExceeded / dailyLimitExceeded) waits for the next 00:00 Pacific reset plus 5 minutes, never
// more than 6 hours and at least 1 minute. The Pacific offset is read for the target instant itself, so the 23- and 25-hour
// daylight-saving days land exactly on local midnight.
const pacificClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function pacificParts(ms){const parts=Object.fromEntries(pacificClock.formatToParts(new Date(ms)).filter(part=>part.type!=='literal').map(part=>[part.type,Number(part.value)]));return parts;}
function youtubeDailyRetryAt(nowMs){
  const today=pacificParts(nowMs),wall=Date.UTC(today.year,today.month-1,today.day+1);let guess=wall;
  for(let i=0;i<2;i++){const seen=pacificParts(guess),offset=Date.UTC(seen.year,seen.month-1,seen.day,seen.hour,seen.minute,seen.second)-guess;guess=wall-offset;}
  return Math.max(nowMs+MINUTE,Math.min(nowMs+6*HOUR,guess+5*MINUTE));
}
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const josa=w=>{const s=String(w),c=s.charCodeAt(s.length-1);return c>=0xac00&&c<=0xd7a3?((c-0xac00)%28?'을':'를'):/id$/i.test(s)?'를':'을';};
const text=(value,max,label,required=false)=>{if(value==null&&!required)return '';if(typeof value!=='string'||value.length>max||required&&!value.trim())throw fail('INVALID_INPUT',label+josa(label)+' 확인해 주세요.',400);return value.trim();};
const id=value=>typeof value==='string'&&/^\d{1,50}(?:_\d{1,50})?$/.test(value)?value:null;
// Remote ids per platform: Meta keeps numeric Graph ids, YouTube uses its own comment/video/channel ids.
const ids=platform=>platform==='youtube'?{comment:v=>youtubeCommentId(v)?v:null,post:v=>youtubeVideoId(v)?v:null,account:v=>youtubeChannelId(v)?v:null}:{comment:id,post:id,account:id};
// Threads may normalize Unicode and whitespace: wording is compared after NFC and collapsing every whitespace run.
const normalizedText=value=>value.normalize('NFC').replace(/\s+/g,' ').trim();
const sameTextNormalized=(a,b)=>typeof a==='string'&&typeof b==='string'&&normalizedText(a)===normalizedText(b);
const sameText=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.replace(/\r\n?/g,'\n').trim()===b.replace(/\r\n?/g,'\n').trim();
const fail=(code,message,status=409,extra={})=>Object.assign(new Error(message),{code,status,replySafe:true,...extra});
const HOUR=3600000,MINUTE=60000,SETTLE=10*MINUTE,ACTIVE=new Set(['preparing','submitting','sent','unknown']);
const OVERFLOW_CACHE_MS=5*MINUTE,PAGE_ALIAS_CACHE_MS=30*MINUTE;
const INSTAGRAM_CHILD_FIELDS='id,from,user,username,parent_id,timestamp,hidden,text';
const credentialIdentity=c=>[c?.accessToken,c?.authType,c?.scope,c?.expiresAt,c?.dataAccessExpiresAt,c?.accountId,c?.appScopedId,c?.apiVersion,c?.metaIdentityVersion,c?.capabilityVerification];
const fieldsOf=row=>[row.id,row.channelId,row.kind,row.source,row.externalId,row.sourceAccountId,row.nativePostId,row.parentExternalId,row.text,row.author,row.url];
const replyFields=channel=>channel.platform==='threads'?'id,text,username,timestamp,is_reply_owned_by_me,hide_status,replied_to,root_post,media_type':channel.platform==='instagram'?'id,text,parent_id,media,user,from,timestamp,hidden':'id,message,parent,object,from,created_time,is_hidden,is_private';
function scopesFor(channel,credentials,reply=false){if(channel.platform==='youtube')return [YOUTUBE_FORCE_SSL];if(channel.platform==='threads')return [THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE,...(reply?[THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE]:[])];return channel.platform==='instagram'?(credentials?.authType==='instagram-login'?['instagram_business_basic','instagram_business_manage_comments']:['instagram_basic','instagram_manage_comments','pages_read_engagement']):['pages_read_engagement','pages_read_user_content',...(credentials?.authType==='facebook-user'?['pages_show_list']:[]),...(reply?['pages_manage_engagement']:[])];}

/** Explicit preview + confirmation only. Scanners never issue a POST. */
const defaultWait=(ms,signal)=>new Promise((resolve,reject)=>{if(signal?.aborted)return reject(fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409));const timer=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409));},{once:true});});
export function createSocialReplies({store,getCredentials,fetchImpl=globalThis.fetch,clock=()=>new Date().toISOString(),waitImpl=defaultWait}={}){
  if(!store)throw new TypeError('store is required');const now=()=>new Date(clock()).toISOString(),stamp=()=>Date.parse(now());
  const pending=new Set(),controllers=new Set(),healthRuns=new Map(),verifiedAccounts=new Map(),verifiedPosts=new Map(),verifiedPageAliases=new Map(),facebookMembershipOverflow=new Map(),moderating=new Set();let closed=false,scanTask=null;
  function actor(user,channelId,context={},write=true){
    const authorized=context.authorize?.(),live=store.get('users',user?.id),channel=store.get('channels',channelId);
    if(!live?.active||authorized?.id&&authorized.id!==live.id)throw fail('AUTH_REQUIRED','현재 로그인 상태를 확인해 주세요.',401);
    if(!channel||channel.active===false||channel.hidden||!(write?canWriteChannel:canReadChannel)(live,channel))throw fail('CHANNEL_FORBIDDEN','이 계정의 담당 권한을 확인해 주세요.',403);
    if(closed||context.signal?.aborted)throw fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409);return {user:live,channel};
  }
  function credentialsFor(channel){return store.secret('channel:'+channel.id);}
  function facebookAncestors(row,lookup){
    if(!lookup){
      const inbox=store.view('socialInbox');
      lookup=externalId=>inbox.find(r=>r.channelId===row.channelId&&r.sourceAccountId===row.sourceAccountId&&r.externalId===externalId);
    }
    const parent=lookup(row.parentExternalId),root=parent?.parentExternalId?lookup(parent.parentExternalId):null;
    const valid=parent?.isOwnComment===true&&parent.nativePostId===row.nativePostId&&!!id(root?.externalId)
      &&!root.parentExternalId&&root.nativePostId===row.nativePostId&&root.externalId!==row.externalId
      &&(row.rootExternalId==null||row.rootExternalId===root.externalId);
    return {parent,root,valid};
  }
  function threadTarget(row,channel,ancestors){
    if(!isMetaChild(row,channel))return row.externalId;
    if(channel.platform==='facebook'){
      if(id(row.rootExternalId))return row.rootExternalId;
      const chain=ancestors||facebookAncestors(row);
      if(chain.valid)return chain.root.externalId;
    }
    return row.parentExternalId;
  }
  function replyThread(row,channel){
    const threadTargetId=threadTarget(row,channel);
    return channel.platform==='facebook'&&row.parentExternalId&&row.parentExternalId!==threadTargetId
      ?{threadTargetId,directParentId:row.parentExternalId}:{threadTargetId};
  }
  // 예전 수집 행에 루트가 없더라도 이미 확인한 L0를 바뀐 L1 행에서 다시 추론하지 않는다.
  function sameThread(row,channel,record){
    if(channel.platform==='facebook'&&record.directParentId)return row.parentExternalId===record.directParentId
      &&(row.rootExternalId==null||row.rootExternalId===record.threadTargetId);
    return threadTarget(row,channel)===attemptTarget(record);
  }
  function binding(channelId,renewable=false){const c=store.get('channels',channelId),settings=store.get('socialInboxConnections',channelId),credentials=c?credentialsFor(c):null;return hash([c?.id,c?.platform,c?.externalId,c?.handle,c?.connectionVersion,c?.collectionDisabled,c?.ownerIds,c?.teamId,c?.active,c?.hidden,settings?.version,credentialIdentity(renewable&&credentials?{...credentials,accessToken:null,expiresAt:null}:credentials)]);}
  async function renewBeforeRead(user,channel,context){
    actor(user,channel.id,context);const original=binding(channel.id,true);
    if(getCredentials){const credentials=await getCredentials(channel);actor(user,channel.id,context);if(binding(channel.id,true)!==original||hash(credentialIdentity(credentials))!==hash(credentialIdentity(credentialsFor(channel))))throw fail('CONNECTION_CHANGED','계정 연결이나 권한 설정이 바뀌었어요. 다시 확인해 주세요.');}
    return binding(channel.id);
  }
  // fresh=true is used on credentials just returned by the renewal path; stored YouTube access tokens expire hourly and are renewed before use.
  function youtubeIssue(channel,credentials,reply,fresh){
    if(channel.collectionDisabled||!credentials?.accessToken)return ['NOT_CONNECTED','댓글 권한이 있는 YouTube 계정을 연결해 주세요.'];
    const expired=credentials.expiresAt&&(!Number.isFinite(Date.parse(credentials.expiresAt))||Date.parse(credentials.expiresAt)<=stamp());
    if(expired&&(fresh||!credentials.refreshToken)||credentials.refreshExpiresAt&&(!Number.isFinite(Date.parse(credentials.refreshExpiresAt))||Date.parse(credentials.refreshExpiresAt)<=stamp()))return ['AUTH_REQUIRED','YouTube 연결이 만료됐어요. 필요한 권한을 허용해 다시 연결해 주세요.'];
    if(credentials.authType!=='google-oauth')return ['AUTH_TYPE_REQUIRED','YouTube 댓글은 Google 로그인으로 연결한 채널에서만 다룰 수 있어요.'];
    if(!youtubeChannelId(channel.externalId))return ['ACCOUNT_ID_REQUIRED','YouTube 채널 ID가 필요해요. 채널을 조회해 ID를 먼저 확인해 주세요.'];
    const granted=new Set(typeof credentials.scope==='string'?credentials.scope.split(/[ ,]+/).filter(Boolean):[]);
    // With OAuth, reading comments (commentThreads.list / comments.list) and replying (comments.insert) both need
    // youtube.force-ssl; youtube.readonly alone gets 403 insufficientPermissions. There is no read-only YouTube mode, and
    // no unauthenticated API-key read path on purpose: without force-ssl the channel can neither read nor reply.
    if(!granted.has(YOUTUBE_FORCE_SSL))return ['SCOPES_REQUIRED','지금 연결에서 YouTube 댓글 조회·답장 권한이 확인되지 않아요. 댓글 관리 권한을 허용해 다시 연결해 주세요.',[YOUTUBE_FORCE_SSL]];
    return null;
  }
  // Threads: a threads-login token, proven for reading replies, and for replies both write grants proven at connection
  // time (threads_publishing_limit, capabilityVerification.comments.writeStatus 'verified'). A merely requested grant
  // ('requested', saved by older connections) or one a send saw revoked ('revoked') never sends.
  function threadsIssue(channel,credentials,reply){
    if(channel.collectionDisabled||!credentials?.accessToken)return ['NOT_CONNECTED','댓글 권한이 있는 Threads 계정을 연결해 주세요.'];
    if(!Number.isFinite(Date.parse(credentials.expiresAt))||Date.parse(credentials.expiresAt)<=stamp())return ['AUTH_REQUIRED','Threads 연결이 만료됐어요. 필요한 권한을 허용해 다시 연결해 주세요.'];
    if(credentials.authType!=='threads-login')return ['AUTH_TYPE_REQUIRED','Threads 댓글은 Threads 로그인으로 연결한 계정에서만 다룰 수 있어요.'];
    if(!id(channel.externalId))return ['ACCOUNT_ID_REQUIRED','Threads 계정 ID가 필요해요. 계정을 다시 연결해 주세요.'];
    const granted=new Set(typeof credentials.scope==='string'?credentials.scope.split(/[ ,]+/).filter(Boolean):[]),verification=credentials.capabilityVerification?.comments;
    const missing=scopesFor(channel,credentials,reply).filter(value=>!granted.has(value)),readMissing=missing.filter(value=>[THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE].includes(value));
    if(readMissing.length&&verification?.verifiedRead!==true)return ['SCOPES_REQUIRED','지금 연결에서 Threads 답글 읽기 권한이 확인되지 않아요. 댓글 권한을 허용해 다시 연결해 주세요.',readMissing];
    if(reply&&(missing.some(value=>!readMissing.includes(value))||verification?.writeStatus!=='verified'))return ['SCOPES_REQUIRED','지금 연결에는 Threads 답글 관리·게시 권한이 확인되지 않아요. 권한을 허용해 다시 연결해 주세요.',[THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE].filter(value=>!granted.has(value)||verification?.writeStatus!=='verified')];
    return null;
  }
  function localIssue(channel,credentials,reply=false,fresh=false){
    if(channel.platform==='youtube')return youtubeIssue(channel,credentials,reply,fresh);
    if(channel.platform==='threads')return threadsIssue(channel,credentials,reply);
    if(!['instagram','facebook'].includes(channel.platform))return ['UNSUPPORTED_PLATFORM','Instagram·Facebook 페이지, YouTube, Threads에서 수집한 댓글에만 답장할 수 있어요.'];
    if(channel.collectionDisabled||!credentials?.accessToken)return ['NOT_CONNECTED','댓글 권한이 있는 SNS 계정을 연결해 주세요.'];
    if(credentials.expiresAt&&(!Number.isFinite(Date.parse(credentials.expiresAt))||Date.parse(credentials.expiresAt)<=stamp()))return ['AUTH_REQUIRED','SNS 연결이 만료됐어요. 필요한 권한을 허용해 다시 연결해 주세요.'];
    if(metaDataAccessExpired(channel,credentials,{purpose:'comments',requiredScopes:scopesFor(channel,credentials,reply),now:now()}))return ['AUTH_REQUIRED','SNS 데이터 접근 권한이 만료됐어요. 다시 연결해 주세요.'];
    const types=channel.platform==='instagram'?['instagram-login','instagram-facebook','facebook-page']:['facebook-user','facebook-page'];
    if(!types.includes(credentials.authType))return ['AUTH_TYPE_REQUIRED','댓글을 관리할 수 있는 로그인 연결을 확인해 주세요.'];
    if(!id(channel.externalId))return ['ACCOUNT_ID_REQUIRED','SNS 계정 ID가 필요해요. 계정을 조회해 ID를 먼저 확인해 주세요.'];
    const granted=new Set(typeof credentials.scope==='string'?credentials.scope.split(/[ ,]+/).filter(Boolean):[]),missing=scopesFor(channel,credentials,reply).filter(value=>!granted.has(value));
    if(missing.length&&!hasVerifiedMetaComments(channel,credentials))return ['SCOPES_REQUIRED','지금 연결에는 댓글 답장 권한이 없어요. 답장 권한을 허용해 다시 연결해 주세요.',missing];return null;
  }
  function itemIssue(row,channel,credentials,reply=true){
    const issue=localIssue(channel,credentials,reply);if(issue)return issue;
    if(row.source!=='api:'+channel.platform||row.kind!=='comment'||!row.importedAt)return ['MANUAL_ITEM','여기서는 자동 수집한 원댓글에만 답장할 수 있어요. 직접 기록한 문의와 메시지는 SNS에서 처리해 주세요.'];
    const remote=ids(channel.platform);if(!remote.comment(row.externalId)||!remote.post(row.nativePostId)||!remote.account(row.sourceAccountId)||row.sourceAccountId!==channel.externalId)return ['ACCOUNT_MISMATCH','원댓글과 발신 계정의 ID가 맞지 않아요. 댓글을 다시 수집해 주세요.'];
    if(row.deletedAt||row.deleted||row.hidden||row.unavailable)return ['COMMENT_UNAVAILABLE','삭제됐거나 숨겨진 댓글에는 답장할 수 없어요.'];
    if(row.parentExternalId){
      if(!isMetaChild(row,channel)||!id(row.parentExternalId))return ['NESTED_REPLY_UNSUPPORTED','여기서는 이 답글에 답장할 수 없어요.'];
      if(row.parentExternalId===row.externalId)return ['COMMENT_MISMATCH','원댓글과 답글의 번호가 같아요.'];
      if(localOwn(row,channel))return ['OWN_COMMENT_PROTECTED','우리 계정이 작성한 답글이에요.'];
    }
    if(row.contentTruncated)return ['COMMENT_TRUNCATED','원댓글이 너무 길어 일부만 수집됐어요. SNS에서 원문을 보고 답장해 주세요.'];return null;
  }
  function getItem(user,inboxId,context={},write=true){const row=store.get('socialInbox',text(inboxId,150,'댓글 ID',true));if(!row)throw fail('COMMENT_NOT_FOUND','댓글을 찾을 수 없어요. 새로고침해 주세요.',404);return {row,...actor(user,row.channelId,context,write)};}
  function attemptView(row){return Object.fromEntries(['id','inboxId','channelId','text','status','remoteReplyId','message','errorCode','createdAt','submittedAt','sentAt','retryable','observedAt',...(row.directParentId?['threadTargetId','directParentId']:[])].map(key=>[key,row[key]??null]));}
  // 목록은 나눠 만들어, 받아 둔 줄이 그사이 전송을 마쳤거나 다른 칸이 바뀐 기록일 수 있다. 만료로 적을 때는 지금 기록을 다시 읽어 그 위에 적는다.
  const replyLapsed=row=>['preparing','submitting'].includes(row.status)&&!(row.leaseUntil>now());
  const deleteLapsed=row=>['preparing','submitting'].includes(row.status)&&!!row.leaseUntil&&!(row.leaseUntil>now());
  function normalizeLease(row){if(!row||!replyLapsed(row))return row;const live=store.get(K.attempts,row.id);if(!live||!replyLapsed(live))return live||row;row=live;const next={...row,status:row.status==='submitting'?'unknown':'failed',errorCode:row.status==='submitting'?'REPLY_RESULT_UNKNOWN':'PREPARATION_INTERRUPTED',message:row.status==='submitting'?'전송됐는지 알 수 없어요. SNS에서 확인하기 전까지 다시 보내지 않아요.':'보내기 전에 준비가 중단됐어요. 미리보기를 새로 만들어 다시 확인해 주세요.',retryable:row.status==='preparing',updatedAt:now()};store.put(K.attempts,row.id,next);return next;}
  function blockingAttempt(row,channel,{forDelete=false,thread}={}){
    const threaded=!forDelete&&isMetaThrottledPlatform(channel.platform);
    const target=threaded&&(thread?.threadTargetId||threadTarget(row,channel));
    return store.view(K.attempts).filter(a=>a.channelId===row.channelId&&(threaded
      ?a.inboxId===row.id||attemptTarget(a)===target||a.directParentId&&a.directParentId===row.parentExternalId
      :a.inboxId===row.id||a.sourceAccountId===row.sourceAccountId&&a.externalId===row.externalId)).map(normalizeLease).find(activeReply);
  }
  // Deletion records (socialModerationAttempts) carry the same lease: an expired preparing record failed before any remote
  // write, an expired submitting record may have reached the platform and turns unknown.
  function normalizeModerationLease(row){if(!row||!deleteLapsed(row))return row;const live=store.get(K.moderationAttempts,row.id);if(!live||!deleteLapsed(live))return live||row;row=live;const next={...row,status:row.status==='submitting'?'unknown':'failed',errorCode:row.status==='submitting'?'DELETE_RESULT_UNKNOWN':'PREPARATION_INTERRUPTED',message:row.status==='submitting'?'SNS에서 삭제됐는지 알 수 없어요. SNS에서 댓글 상태를 확인해 주세요.':'삭제 요청을 보내기 전에 준비가 중단됐어요.',leaseUntil:null,updatedAt:now()};store.put(K.moderationAttempts,row.id,next);return next;}
  // GC3: an unknown deletion settles like a reply recheck: the platform can apply a deletion late, so "still there" only proves
  // the deletion did not apply once SETTLE (10 minutes) has passed since the request was submitted.
  function deleteSettled(record){return Date.parse(record.submittedAt||record.createdAt)+SETTLE<=stamp();}
  // includeUnknown=false (a new deletion only): an unknown deletion older than SETTLE does not stop another deletion, because that
  // one reads the comment on the platform first (gone → already_deleted, still there → the earlier deletion did not apply).
  // A younger unknown deletion still blocks (DELETE_PENDING): only its own idempotencyKey can read it again meanwhile.
  function blockingModeration(row,{target=row.externalId,directParentId,includeUnknown=true,except=null}={}){
    return store.all(K.moderationAttempts).filter(m=>m.id!==except&&m.channelId===row.channelId
      &&(m.externalId===row.externalId||m.externalId===target||directParentId&&m.externalId===directParentId)&&(m.sourceAccountId==null||m.sourceAccountId===row.sourceAccountId))
      .map(normalizeModerationLease).find(m=>['preparing','submitting'].includes(m.status)||m.status==='unknown'&&(includeUnknown||!deleteSettled(m)));
  }
  function assertNotDeleting(row,channel,{forDelete=false,except=null,thread}={}){
    const {threadTargetId:target,directParentId}=forDelete?{threadTargetId:row.externalId}:thread||replyThread(row,channel);
    if((!forDelete&&[row.externalId,target,directParentId].some(value=>value&&moderating.has(row.channelId+'|'+value)))
      ||blockingModeration(row,{target,directParentId,includeUnknown:!forDelete,except}))
      throw fail('DELETE_PENDING','이 댓글을 삭제하고 있거나 삭제 결과를 아직 모르는 요청이 있어요. 삭제 결과부터 확인해 주세요.');
  }
  function assertUnblocked(row,{forDelete=false,except=null,thread}={}){
    const channel=store.get('channels',row.channelId);
    if(blockingAttempt(row,channel,{forDelete,thread}))throw fail('REPLY_PENDING','이 원댓글에 보내는 중이거나 전송 여부를 모르는 답장이 있어요. 그 답장의 결과부터 확인해 주세요.');
    assertNotDeleting(row,channel,{forDelete,except,thread});
  }
  function workspace(user){return finishSteps(workspaceSteps(user));}
  function* workspaceSteps(user){
    const live=store.get('users',user?.id);if(!live?.active)return {items:[],attempts:[]};
    // These snapshots live only for this one response, which may be built in short slices. Submission still
    // rechecks current permissions, credentials and every blocking attempt.
    let seen=0;const due=()=>++seen%YIELD_ROWS===0;
    const channels=new Map(),credentials=new Map(),targets=new Map(),blockedThreads=new Set(),latestByInbox=new Map(),knownByInbox=new Map();
    const channelFor=id=>{if(!channels.has(id))channels.set(id,store.get('channels',id));return channels.get(id);};
    function target(row,create=false){let accounts=targets.get(row.channelId);if(!accounts&&create)targets.set(row.channelId,accounts=new Map());let comments=accounts?.get(row.sourceAccountId);if(!comments&&create)accounts.set(row.sourceAccountId,comments=new Map());let group=comments?.get(row.externalId);if(!group&&create)comments.set(row.externalId,group={blocked:null});return group;}
    const items=store.view('socialInbox').filter(row=>{const c=channelFor(row.channelId);return c&&c.active!==false&&!c.hidden&&canReadChannel(live,c);});
    const visibleChannels=new Set(items.map(row=>row.channelId));
    const scopedKey=(channelId,accountId,externalId)=>channelId+'|'+(accountId||'')+'|'+externalId;
    const visible=new Set(items.map(row=>row.id)),attempts=[],moderations=new Map(),parents=new Map(),deletingTargets=new Set(moderating);
    for(const row of items){
      if(due())yield;
      target(row,true).item=row;
      if(!row.parentExternalId&&isMetaThrottledPlatform(channelFor(row.channelId).platform))parents.set(scopedKey(row.channelId,row.sourceAccountId,row.externalId),row.id);
    }
    function remember(inboxId,replyId){
      if(!knownByInbox.has(inboxId))knownByInbox.set(inboxId,new Set());
      knownByInbox.get(inboxId).add(replyId);
    }
    // GC2: the collected replies of each YouTube original, read once for this response (keyed like youtubeChildren).
    const youtubeReplies=new Map();for(const child of store.view('socialInbox')){if(due())yield;if(child.source==='api:youtube'&&child.parentExternalId){const key=child.channelId+'|'+child.sourceAccountId+'|'+child.parentExternalId;if(!youtubeReplies.has(key))youtubeReplies.set(key,[]);youtubeReplies.get(key).push(child);}}
    for(const record of store.all(K.moderationAttempts)){
      if(due())yield;
      if(!visible.has(record.inboxId))continue;
      const m=normalizeModerationLease(record);
      if(!moderations.has(m.inboxId))moderations.set(m.inboxId,[]);
      moderations.get(m.inboxId).push(m);
      if(['preparing','submitting','unknown'].includes(m.status)&&(m.sourceAccountId==null||m.sourceAccountId===channelFor(m.channelId)?.externalId))
        deletingTargets.add(m.sourceAccountId==null?m.channelId+'|'+m.externalId:scopedKey(m.channelId,m.sourceAccountId,m.externalId));
    }
    for(const original of store.view(K.attempts)){
      if(due())yield;
      if(!visibleChannels.has(original.channelId))continue;
      const group=target(original),isVisible=visible.has(original.inboxId);
      const meta=isMetaThrottledPlatform(channelFor(original.channelId)?.platform);
      if(!isVisible&&!group&&!meta)continue;
      const row=normalizeLease(original);
      if(group&&!group.blocked&&['preparing','submitting','unknown'].includes(row.status))group.blocked=row;
      if(meta&&activeReply(row)){
        blockedThreads.add(scopedKey(row.channelId,row.sourceAccountId,attemptTarget(row)));
        if(row.directParentId)blockedThreads.add(scopedKey(row.channelId,row.sourceAccountId,row.directParentId));
      }
      if(row.status==='sent'&&row.remoteReplyId){
        if(isVisible)remember(row.inboxId,row.remoteReplyId);
        const parentId=meta&&parents.get(scopedKey(row.channelId,row.sourceAccountId,attemptTarget(row)));
        if(parentId&&parentId!==row.inboxId)remember(parentId,row.remoteReplyId);
      }
      if(!isVisible)continue;attempts.push(row);latestByInbox.set(row.inboxId,row);
    }
    const itemView=row=>{
      const c=channelFor(row.channelId);if(!credentials.has(c.id))credentials.set(c.id,credentialsFor(c));const credential=credentials.get(c.id);
      const chain=c.platform==='facebook'&&row.parentExternalId?facebookAncestors(row,externalId=>target({...row,externalId})?.item):null;
      const unsupported=chain&&(row.rootExternalId||chain.parent?.parentExternalId)&&(!chain.valid||chain.parent.deleted||chain.root.deleted);
      const issue=itemIssue(row,c,credential),blocked=target(row).blocked,latest=latestByInbox.get(row.id),writable=canWriteChannel(live,c);
      const threadId=threadTarget(row,c,chain);
      const threadKey=scopedKey(row.channelId,row.sourceAccountId,threadId),parentKey=chain&&scopedKey(row.channelId,row.sourceAccountId,row.parentExternalId);
      const replyBlocked=blocked||blockedThreads.has(threadKey)||blockedThreads.has(parentKey);
      // Threads reconcile/recheck only read (GET), so a revoked write grant never hides the check of an unknown send.
      // GB6: an unknown Threads send stays checkable after its comment was hidden or deleted (the container may have expired).
      const readIssue=c.platform==='threads'?itemIssue(row,c,credential,false):issue,reconcileIssue=c.platform==='threads'&&blocked?.status==='unknown'&&readIssue?.[0]==='COMMENT_UNAVAILABLE'?null:readIssue;
      const replyState=inboxReplyState(row,c),knownIds=knownByInbox.get(row.id),deleteIssue=deleteItemIssue(row,c,credential,{children:youtubeReplies.get(row.channelId+'|'+row.sourceAccountId+'|'+row.externalId)||[]}),records=moderations.get(row.id)||[],history=[...records].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,5).map(moderationView);
      // 메모리 잠금과 계정 정보가 없는 예전 삭제 기록은 채널과 댓글 ID만 쓴다.
      const deleting=records.some(m=>['preparing','submitting','unknown'].includes(m.status))
        ||deletingTargets.has(threadKey)||deletingTargets.has(row.channelId+'|'+threadId)
        ||Boolean(chain&&(deletingTargets.has(parentKey)||deletingTargets.has(row.channelId+'|'+row.parentExternalId)));
      const deletingNow=records.some(m=>['preparing','submitting'].includes(m.status)||m.status==='unknown'&&!deleteSettled(m));
      return {inboxId:row.id,...replyState,observedReply:replyState.observedReply?{...replyState.observedReply,knownLocal:replyState.observedReply.replyCount===replyState.observedReply.replyIds.length&&replyState.observedReply.replyIds.every(value=>knownIds?.has(value))}:null,canReply:writable&&!issue&&!unsupported&&!replyBlocked&&!deleting,canReconcile:writable&&!reconcileIssue&&blocked?.status==='unknown',reason:issue?.[1]||(unsupported?'Facebook에서 우리 답글 아래 달린 대댓글만 답장할 수 있어요.':replyBlocked?'이 원댓글의 기존 전송 결과를 먼저 확인해 주세요.':deleting?'이 댓글의 삭제 결과를 먼저 확인해 주세요.':!writable?'이 계정으로 답장할 권한이 없어요.':null),requiredScopes:scopesFor(c,credential,true),missingScopes:issue?.[2]||[],latestAttempt:latest?attemptView(latest):null,canDelete:writable&&!deleteIssue&&!row.deleted&&!blocked&&!deletingNow,deleteReason:writable&&deleteIssue?deleteIssue[1]:writable&&blocked?'이 댓글에 보내는 중이거나 결과를 모르는 답장이 있어요.':null,moderations:history};
    };
    const result={items:[],attempts:[]};
    for(const row of items){if(due())yield;result.items.push(itemView(row));}
    for(const row of attempts){if(due())yield;result.attempts.push(attemptView(row));}
    return result;
  }
  function run(fn,outerSignal){if(closed)return Promise.reject(fail('REPLY_STOPPED','답장 서비스가 멈췄어요. 잠시 후 다시 시도해 주세요.',503));if(pending.size>=8)return Promise.reject(fail('REPLY_BUSY','처리 중인 요청이 많아요. 잠시 후 다시 시도해 주세요.',429));const controller=new AbortController();controllers.add(controller);const signal=outerSignal?AbortSignal.any([outerSignal,controller.signal]):controller.signal;const task=Promise.resolve().then(()=>fn(signal)).finally(()=>{pending.delete(task);controllers.delete(controller);});pending.add(task);return task;}
  function channelMetaThrottle(channel,credentials=credentialsFor(channel)){
    if(!['instagram','facebook'].includes(channel?.platform))return {level:'normal',stale:true,usage:null};
    const appKey=metaAppBucketKey(channel,credentials);
    return evaluateCombinedMetaThrottle(store.get(K.budget,channel.id)?.metaUsage,appKey?store.get(K.budget,appKey)?.metaUsage:null,stamp());
  }
  function saveMetaUsage(channel,credentials,parsedUsage){
    if(!parsedUsage)return;
    const appKey=parsedUsage.app?metaAppBucketKey(channel,credentials):null;
    store.transaction(()=>{
      const prev=store.get(K.budget,channel.id)||{};
      store.put(K.budget,channel.id,{...prev,metaUsage:mergeMetaUsage(prev.metaUsage,parsedUsage)});
      if(appKey){const prevApp=store.get(K.budget,appKey)||{};store.put(K.budget,appKey,{...prevApp,metaUsage:mergeMetaUsage(prevApp.metaUsage,{app:parsedUsage.app,observedAt:parsedUsage.app.observedAt})});}
    });
  }
  function metaThrottleSummary(channel,credentials=credentialsFor(channel)){
    if(!['instagram','facebook'].includes(channel?.platform))return null;
    const t=channelMetaThrottle(channel,credentials),appKey=metaAppBucketKey(channel,credentials),appGroup=metaAppGroupId(channel,credentials);
    const appT=appKey?evaluateMetaThrottle(store.get(K.budget,appKey)?.metaUsage,stamp()):null;
    return {level:t.level,usage:t.usage,appGroup,...(appT?{appLevel:appT.level,appUsage:appT.usage}:{})};
  }
  function assertMetaUsageAllowed(channel){
    if(!['instagram','facebook'].includes(channel?.platform))return;
    const t=channelMetaThrottle(channel);
    if(t.level==='pause')throw fail('META_USAGE_THROTTLED','Meta API 사용량이 높아 답장과 삭제를 잠시 쉬고 있어요. 잠시 후 다시 시도해 주세요.',429,{retryable:true,preAttempt:true,metaThrottle:metaThrottleSummary(channel)});
  }
  function hourlyLimitFor(channelId,write){const platform=store.get('channels',channelId)?.platform;return isMetaThrottledPlatform(platform)?(write?META_WRITE_HOURLY_LIMIT:META_READ_HOURLY_LIMIT):(write?DEFAULT_WRITE_HOURLY_LIMIT:DEFAULT_READ_HOURLY_LIMIT);}
  function reserve(channelId,write=false,youtube=false,threadsReply=false){store.transaction(()=>{
    if(!write&&isMetaThrottledPlatform(store.get('channels',channelId)?.platform)){
      const row=store.get(K.budget,channelId)||{},nowMs=stamp();
      const times=(Array.isArray(row.times)?row.times:[]).filter(at=>Number.isFinite(at)&&at>nowMs-HOUR);
      const replyTimes=(Array.isArray(row.replyTimes)?row.replyTimes:[]).filter(at=>Number.isFinite(at)&&at>nowMs-HOUR);
      if(row.retryAt>nowMs)throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,localCooldown:true});
      if(replyTimes.length>=META_READ_HOURLY_LIMIT||times.length+replyTimes.length>=META_TOTAL_READ_LIMIT)
        throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,localBudgetLimit:true,budgetScope:'read'});
      store.put(K.budget,channelId,{times,replyTimes:[...replyTimes,nowMs],retryAt:row.retryAt||null,...(row.metaUsage?{metaUsage:row.metaUsage}:{})});
      return;
    }
    const table=write?K.writes:K.budget,row=store.get(table,channelId)||{},times=(row.times||[]).filter(at=>at>stamp()-HOUR);if(row.retryAt>stamp())throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,localCooldown:true});if(times.length>=hourlyLimitFor(channelId,write))throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,localBudgetLimit:true,budgetScope:write?'write':'read'});
    let daily=null,project=null;if(youtube&&write){
      const saved=store.get(K.youtubeWrites,channelId)||{},shared=store.get(K.youtubeWrites,YOUTUBE_GLOBAL)||{};const today=youtubeQuotaDay(stamp()),sameDay=at=>Number.isFinite(at)&&youtubeQuotaDay(at)===today;daily=(saved.times||[]).filter(sameDay);project=(shared.times||[]).filter(sameDay);
      if(daily.length>=YOUTUBE_DAILY_WRITES)throw fail('YOUTUBE_DAILY_LIMIT','이 YouTube 채널의 오늘 답장 한도(30건)를 다 썼어요. 내일 다시 보낼 수 있어요.',429,{retryable:true});
      if(project.length>=YOUTUBE_PROJECT_DAILY_WRITES)throw fail('YOUTUBE_PROJECT_DAILY_LIMIT','모든 YouTube 채널이 함께 쓰는 오늘 답장 한도(80건)를 다 썼어요. 프로젝트 공유 일일 YouTube Data API 쿼터(10,000단위) 중 댓글 쓰기는 4,000단위까지만 써서 내일 다시 보낼 수 있어요.',429,{retryable:true});
    }
    let threadsDaily=null;if(threadsReply){threadsDaily=(store.get(K.threadsWrites,channelId)?.times||[]).filter(at=>Number.isFinite(at)&&at>stamp()-24*HOUR);if(threadsDaily.length>=THREADS_DAILY_WRITES)throw fail('THREADS_DAILY_LIMIT','이 Threads 계정의 24시간 답장 한도(100건)를 다 썼어요. 잠시 후 다시 보낼 수 있어요.',429,{retryable:true});}
    store.put(table,channelId,{times:[...times,stamp()],retryAt:row.retryAt||null,...(row.metaUsage?{metaUsage:row.metaUsage}:{})});if(threadsDaily)store.put(K.threadsWrites,channelId,{id:channelId,times:[...threadsDaily,stamp()]});if(daily){store.put(K.youtubeWrites,channelId,{id:channelId,times:[...daily,stamp()]});store.put(K.youtubeWrites,YOUTUBE_GLOBAL,{id:YOUTUBE_GLOBAL,times:[...project,stamp()]});}});}
  // Spam deletions: 30 an hour per channel in their own table, behind the same remote cooldown as replies. A YouTube
  // deletion also takes a slot of the channel's and the project's daily YouTube write limits (30 / 80), like a reply.
  function takeModeration(channelId,youtube=false){
    const row=store.get(K.moderations,channelId)||{},times=(row.times||[]).filter(at=>at>stamp()-HOUR),cooldown=Math.max(store.get(K.writes,channelId)?.retryAt||0,store.get(K.budget,channelId)?.retryAt||0);
    if(times.length>=MODERATION_HOURLY_LIMIT)throw fail('MODERATION_RATE_LIMIT','이 계정의 시간당 댓글 삭제 한도(30건)를 다 썼어요. 잠시 후 다시 시도해 주세요.',429,{retryable:true,localBudgetLimit:true});
    if(cooldown>stamp())throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,localCooldown:true});
    let daily=null,project=null;if(youtube){
      const saved=store.get(K.youtubeWrites,channelId)||{},shared=store.get(K.youtubeWrites,YOUTUBE_GLOBAL)||{};const today=youtubeQuotaDay(stamp()),sameDay=at=>Number.isFinite(at)&&youtubeQuotaDay(at)===today;daily=(saved.times||[]).filter(sameDay);project=(shared.times||[]).filter(sameDay);
      if(daily.length>=YOUTUBE_DAILY_WRITES)throw fail('YOUTUBE_DAILY_LIMIT','이 YouTube 채널의 오늘 댓글 쓰기 한도(답장·삭제 30건)를 다 썼어요. 내일 다시 할 수 있어요.',429,{retryable:true});
      if(project.length>=YOUTUBE_PROJECT_DAILY_WRITES)throw fail('YOUTUBE_PROJECT_DAILY_LIMIT','모든 YouTube 채널이 함께 쓰는 오늘 댓글 쓰기 한도(80건)를 다 썼어요. 내일 다시 할 수 있어요.',429,{retryable:true});
    }
    store.put(K.moderations,channelId,{id:channelId,times:[...times,stamp()]});if(daily){store.put(K.youtubeWrites,channelId,{id:channelId,times:[...daily,stamp()]});store.put(K.youtubeWrites,YOUTUBE_GLOBAL,{id:YOUTUBE_GLOBAL,times:[...project,stamp()]});}
  }
  function reserveModeration(channelId,youtube=false){store.transaction(()=>takeModeration(channelId,youtube));}
  // Account and post cache hits require useCache. Page aliases are shared across preview and send. Keys carry the full binding
  // (generation: channel, owners, settings and every credential field), so any reconnect, token or owner change misses.
  function remember(cache,key,value){if(cache.size>=500)for(const [k,v] of cache)if(v.expiresAt<=stamp()||cache.size>=500)cache.delete(k);cache.set(key,value);}
  function cached(cache,key){const value=cache.get(key);if(value&&value.expiresAt>stamp())return value;if(value)cache.delete(key);return null;}
  async function accountSession(user,channel,context,expectedBinding,reply=false,{useCache=false}={}){
    const check=()=>{actor(user,channel.id,context);if(binding(channel.id)!==expectedBinding)throw fail('CONNECTION_CHANGED','계정 연결이나 권한 설정이 바뀌었어요. 미리보기부터 다시 확인해 주세요.');};check();
    const credentials=await(getCredentials?getCredentials(channel):credentialsFor(channel));check();if(hash(credentialIdentity(credentials))!==hash(credentialIdentity(credentialsFor(channel))))throw fail('CONNECTION_CHANGED','저장된 SNS 연결과 지금 조회한 연결이 달라요.');
    const issue=localIssue(channel,credentials,reply,channel.platform==='youtube');if(issue)throw fail(issue[0],issue[1]);
    const cacheKey=channel.id+'|'+expectedBinding;if(channel.platform==='youtube')return youtubeSession(channel,credentials,context,check,{useCache,cacheKey,generation:expectedBinding});
    if(channel.platform==='threads')return threadsSession(channel,credentials,context,check);
    const version=credentials.apiVersion||'v26.0';if(!/^v\d{1,2}\.\d{1,2}$/.test(version))throw fail('INVALID_API_VERSION','Meta API 버전을 확인해 주세요.');
    const direct=channel.platform==='instagram'&&credentials.authType==='instagram-login',origin=direct?'https://graph.instagram.com':'https://graph.facebook.com';let token=credentials.accessToken;
    async function api(path,params={},method='GET'){
      check();if(method!=='DELETE')reserve(channel.id,method==='POST');const url=new URL('/'+version+'/'+path,origin);if(method==='GET')for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
      let response;try{response=await fetchImpl(url.href,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:method==='POST'?new URLSearchParams(params).toString():undefined,signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('META_NETWORK','Meta에서 응답을 받지 못했어요.',502,{uncertain:method!=='GET',retryable:method==='GET'});}
      if(method==='GET')check();
      const parsedUsage=parseMetaUsageHeaders(response.headers,now(),{platform:channel.platform,accountId:credentials?.accountId||channel.externalId,appScopedId:credentials?.appScopedId||null,businessId:credentials?.businessId||null});
      if(parsedUsage)saveMetaUsage(channel,credentials,parsedUsage);
      let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const raw=await response.text();if(Buffer.byteLength(raw)>2*1024*1024)throw Error();data=raw===''&&(Number(response.status)===204||method==='DELETE')?{}:JSON.parse(raw);}catch{throw fail('META_INVALID_RESPONSE','Meta 응답을 읽을 수 없어요.',502,{uncertain:method!=='GET'});}
      if(method==='GET')check();const status=Number(response.status),code=Number(data?.error?.code);
      if(status>=500)throw fail('META_UNAVAILABLE','Meta 처리 결과를 알 수 없어요.',502,{uncertain:method!=='GET'});
      if(status===429||[4,17,32,613,80001].includes(code)){
        const header=response.headers?.get?.('retry-after'),seconds=Number(header),retryAt=Number.isFinite(seconds)&&seconds>0?stamp()+Math.min(seconds,86400)*1000:Number.isFinite(Date.parse(header))?Math.min(stamp()+86400000,Math.max(stamp()+MINUTE,Date.parse(header))):stamp()+15*MINUTE;
        // Both read and write calls share the remote account's cooldown.
        store.transaction(()=>{for(const kind of [K.budget,K.writes]){const previous=store.get(kind,channel.id)||{};store.put(kind,channel.id,{...previous,retryAt:Math.max(previous.retryAt||0,retryAt)});}});
        const metaThrottle=metaThrottleSummary(channel);
        throw fail('META_RATE_LIMIT','Meta 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,...(metaThrottle?{metaThrottle}:{})});
      }
      if(method==='POST'&&code===368)throw fail('ACTION_BLOCKED','Meta 정책으로 답장 게시가 일시 제한됐어요.',409);
      if([401,403].includes(status)||[102,190,200,283,459].includes(code))throw fail('AUTH_REQUIRED','댓글 토큰 또는 관리 권한을 다시 연결해 주세요.');
      if(status<200||status>=300||data?.error)throw fail('COMMENT_UNAVAILABLE','댓글이 삭제됐거나 이 계정으로는 볼 수 없어요.',409,{httpStatus:status,metaCode:Number.isFinite(code)?code:null,metaSubcode:Number.isFinite(Number(data?.error?.error_subcode))?Number(data.error.error_subcode):null});
      return data;
    }
    const hit=useCache?cached(verifiedAccounts,cacheKey):null;if(hit){token=hit.token;check();return {api,check,account:hit.account,generation:expectedBinding};}
    if(channel.platform==='facebook'&&credentials.authType==='facebook-user'){
      let match,after;for(let page=0;page<5;page++){const result=await api('me/accounts',{fields:'id,access_token,tasks',limit:100,after});if(!Array.isArray(result.data))throw fail('META_INVALID_RESPONSE','Facebook 페이지 목록을 불러오지 못했어요.',502);match=result.data.find(row=>row.id===channel.externalId);if(match)break;const next=result.paging?.cursors?.after;if(!result.paging?.next||typeof next!=='string'||next.length>2000||next===after)break;after=next;}
      if(!match?.access_token||!match.tasks?.includes('MODERATE'))throw fail('PAGE_ACCESS_REQUIRED','연결한 Facebook 페이지의 MODERATE 관리 권한을 확인해 주세요.');token=match.access_token;
    }
    let account=await api(channel.platform==='instagram'&&!direct?(credentials.accountId||channel.externalId):'me',{fields:channel.platform==='instagram'?(direct?'id,user_id,username':'id,username'):'id,name,username'});
    if(direct)account=instagramIdentity(account,{requireUserId:credentials.metaIdentityVersion===1});
    if(account.id!==channel.externalId||channel.platform==='instagram'&&channel.handle&&String(account.username||'').toLowerCase()!==channel.handle.replace(/^@/,'').toLowerCase())throw fail('ACCOUNT_MISMATCH','SNS에서 확인한 발신 계정이 선택한 계정과 달라요.');
    remember(verifiedAccounts,cacheKey,{account,token,expiresAt:stamp()+ACCOUNT_CACHE_MS});return {api,check,account,generation:expectedBinding};
  }
  async function youtubeSession(channel,credentials,context,check,{useCache=false,cacheKey,generation}={}){
    const token=credentials.accessToken;
    // moderation=true: comments.setModerationStatus, already reserved by the caller through takeModeration.
    async function api(path,params={},method='GET',body,{moderation=false}={}){
      check();if(!moderation)reserve(channel.id,method==='POST',true);const url=new URL('/youtube/v3/'+path,'https://www.googleapis.com');for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
      let response;try{response=await fetchImpl(url.href,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},body:method==='POST'?JSON.stringify(body):undefined,signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('YOUTUBE_NETWORK','YouTube에서 응답을 받지 못했어요.',502,{uncertain:method==='POST',retryable:method==='GET'});}
      if(method==='GET')check();let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const raw=await response.text();if(Buffer.byteLength(raw)>2*1024*1024)throw Error();data=raw===''&&Number(response.status)===204?{}:JSON.parse(raw);}catch{throw fail('YOUTUBE_INVALID_RESPONSE','YouTube 응답을 읽을 수 없어요.',502,{uncertain:method==='POST'});}
      if(method==='GET')check();const status=Number(response.status),reasons=Array.isArray(data?.error?.errors)?data.error.errors.map(e=>e?.reason):[];
      if(status>=500)throw fail('YOUTUBE_UNAVAILABLE','YouTube 처리 결과를 알 수 없어요.',502,{uncertain:method==='POST'});
      if(status===429||reasons.some(reason=>['quotaExceeded','rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded'].includes(reason))){
        const retryAt=reasons.includes('quotaExceeded')||reasons.includes('dailyLimitExceeded')?youtubeDailyRetryAt(stamp()):stamp()+15*MINUTE;
        store.transaction(()=>{for(const kind of [K.budget,K.writes]){const previous=store.get(kind,channel.id)||{};store.put(kind,channel.id,{...previous,retryAt:Math.max(previous.retryAt||0,retryAt)});}});
        throw fail('META_RATE_LIMIT','YouTube 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});
      }
      // 401, a missing scope, or any 403 on the channel identity read is an auth problem; other 403s (comments disabled,
      // a comment that cannot be answered) stay with the comment.
      if(status===401||status===403&&(path==='channels'||reasons.some(reason=>['insufficientPermissions','authError'].includes(reason))))throw fail('AUTH_REQUIRED','YouTube 토큰 또는 댓글 관리 권한을 다시 연결해 주세요.');
      if(status<200||status>=300||data?.error)throw fail('COMMENT_UNAVAILABLE','댓글이 삭제됐거나 이 채널로는 답장할 수 없어요.',409,{httpStatus:status,reasons});
      return data;
    }
    if(useCache&&cached(verifiedAccounts,cacheKey)){check();return {api,check,account:{id:channel.externalId},youtube:true,generation};}
    const mine=await api('channels',{part:'id',mine:'true',maxResults:50});
    if(!Array.isArray(mine?.items)||!mine.items.some(item=>item?.id===channel.externalId)||credentials.accountId&&credentials.accountId!==channel.externalId)throw fail('ACCOUNT_MISMATCH','YouTube에서 확인한 발신 채널이 선택한 채널과 달라요.');
    if(cacheKey)remember(verifiedAccounts,cacheKey,{account:{id:channel.externalId},expiresAt:stamp()+ACCOUNT_CACHE_MS});return {api,check,account:{id:channel.externalId},youtube:true,generation};
  }
  // Threads Graph API v1.0 (graph.threads.net). Reads with GET, a reply is a two-step publish: POST /{user-id}/threads
  // (media_type TEXT, reply_to_id) creates a container, POST /{user-id}/threads_publish publishes it.
  // error.code is read before the HTTP status: a rate limit answered with 400/403 is never lost auth, and a revoked
  // write grant (code 10 / 200 on a POST) marks capabilityVerification.comments.writeStatus 'revoked'.
  async function threadsSession(channel,credentials,context,check){
    const token=credentials.accessToken;
    async function api(path,params={},method='GET'){
      check();reserve(channel.id,method==='POST',false,method==='POST'&&/\/threads$/.test(path));const url=new URL('/v1.0/'+path,'https://graph.threads.net');if(method==='GET')for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
      let response;try{response=await fetchImpl(url.href,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:method==='POST'?new URLSearchParams(params).toString():undefined,signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('THREADS_NETWORK','Threads에서 응답을 받지 못했어요.',502,{uncertain:method==='POST',retryable:method==='GET'});}
      const cooldown=()=>{const header=response.headers?.get?.('retry-after'),seconds=Number(header),retryAt=Number.isFinite(seconds)&&seconds>0?stamp()+Math.min(seconds,86400)*1000:stamp()+15*MINUTE;
        store.transaction(()=>{for(const kind of [K.budget,K.writes]){const previous=store.get(kind,channel.id)||{};store.put(kind,channel.id,{...previous,retryAt:Math.max(previous.retryAt||0,retryAt)});}});};
      // GB8: an HTTP 429 records its cooldown before the body is read, so an empty or HTML body still keeps Retry-After.
      if(Number(response.status)===429){cooldown();throw fail('META_RATE_LIMIT','Threads 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});}
      if(method==='GET')check();let data;try{data=JSON.parse(await readLimitedText(response));}catch{throw fail('THREADS_INVALID_RESPONSE','Threads 응답을 읽을 수 없어요.',502,{uncertain:method==='POST'});}
      if(method==='GET')check();const status=Number(response.status),code=Number(data?.error?.code);
      // 80001 is the Threads API's own rate-limit code. A POST answered with a 5xx may still have been carried out, even
      // when the body names a rate limit: the cooldown is recorded and the result stays unknown (never retried).
      if([4,17,32,613,80001].includes(code)){
        cooldown();
        if(method==='POST'&&status>=500)throw fail('THREADS_UNAVAILABLE','Threads 처리 결과를 알 수 없어요.',502,{uncertain:true});
        throw fail('META_RATE_LIMIT','Threads 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});
      }
      if(method==='POST'&&status>=500)throw fail('THREADS_UNAVAILABLE','Threads 처리 결과를 알 수 없어요.',502,{uncertain:true});
      if([10,200].includes(code)){
        if(method==='POST')setThreadsWriteStatus(channel,token,'revoked');
        throw fail('SCOPES_REQUIRED','Threads 답글 관리·게시 권한이 없어요. 권한을 허용해 다시 연결해 주세요.',409,{missingScopes:[THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE]});
      }
      if([102,190].includes(code)||status===401)throw fail('AUTH_REQUIRED','Threads 토큰을 다시 연결해 주세요.');
      if(status>=500)throw fail('THREADS_UNAVAILABLE','Threads 처리 결과를 알 수 없어요.',502,{uncertain:method==='POST'});
      if(status<200||status>=300||data?.error)throw fail('COMMENT_UNAVAILABLE','댓글이 삭제됐거나 이 계정으로는 볼 수 없어요.');
      return data;
    }
    const account=await api('me',{fields:'id,username'}),registeredHandle=threadsRegisteredHandle(channel);
    // The id is pinned, and a registered handle (channel.handle or the profile URL) must match /me.username as well.
    if(!id(account?.id)||account.id!==channel.externalId||registeredHandle&&(typeof account.username!=='string'||account.username.trim().replace(/^@/,'').toLowerCase()!==registeredHandle))throw fail('ACCOUNT_MISMATCH','Threads에서 확인한 발신 계정이 선택한 계정과 달라요.');
    return {api,check,account:{id:account.id,username:typeof account.username==='string'?account.username:''},threads:true,token};
  }
  // Moves the stored write proof of this exact token: 'revoked' after a refused write, 'verified' after a reply this send
  // published. A reply found later by reconcile/recheck proves an earlier write only, so it never lifts 'revoked'.
  function setThreadsWriteStatus(channel,token,writeStatus,{published=false}={}){
    store.transaction(()=>{const live=credentialsFor(channel);if(live?.accessToken!==token||live.authType!=='threads-login')return;const comments=live.capabilityVerification?.comments||{};if(comments.writeStatus===writeStatus)return;
      // GB1: 'revoked' is final for this token (a late success of an earlier concurrent send never lifts it); only a new OAuth token is verified again.
      if(writeStatus==='verified'&&(comments.writeStatus==='revoked'||!published&&comments.writeStatus!=='verified'))return;
      store.setSecret('channel:'+channel.id,{...live,capabilityVerification:{...(live.capabilityVerification||{}),comments:{...comments,writeStatus,writeStatusAt:now()}}});});
  }
  // GA7 (R3): Meta says a container can take about 30 seconds, so it is read at once and then after 1, 2, 4, 6, 8 and 9
  // seconds (30 seconds in all, at most 7 reads) before the send gives up as REPLY_CONTAINER_PENDING.
  const THREADS_CONTAINER_DELAYS=[1000,2000,4000,6000,8000,9000];
  async function waitForThreadsContainer(session,creationId,signal,onPublished){
    for(let round=0;round<=THREADS_CONTAINER_DELAYS.length;round++){
      const container=await session.api(creationId,{fields:'id,status,error_message'});
      if(container?.id!==creationId||['ERROR','EXPIRED'].includes(container.status))throw fail('REPLY_CONTAINER_FAILED','Threads가 답장 컨테이너를 준비하지 못했어요. 게시 전 단계라 올라가지 않았으니 다시 보낼 수 있어요.',502,{uncertain:false});
      if(container.status==='FINISHED')return;
      if(container.status==='PUBLISHED'){onPublished?.();throw fail('REPLY_RESULT_UNKNOWN','Threads 답장 컨테이너가 이미 게시된 상태예요. Threads에서 확인해 주세요.',502,{uncertain:true});}
      if(container.status!=='IN_PROGRESS')break;
      if(round<THREADS_CONTAINER_DELAYS.length)await waitImpl(THREADS_CONTAINER_DELAYS[round],signal);
    }
    throw fail('REPLY_CONTAINER_PENDING','Threads 답장 컨테이너가 아직 준비되지 않아 게시하지 않았어요. 잠시 후 다시 보내 주세요.',409,{uncertain:false});
  }
  // A Threads attempt that never reached threads_publish (no creationId), or whose container is ERROR / EXPIRED, was not posted.
  function settleThreadsNotPosted(user,attempt,containerStatus,message){
    return finish(attempt,{status:'failed',verifiedAbsent:true,errorCode:'REPLY_NOT_POSTED',retryable:true,...(containerStatus?{containerStatus}:{}),observedAt:now(),checkedBy:user.id,checkedAt:now(),message});
  }
  const NO_CONTAINER_MESSAGE='Threads 답장 컨테이너가 만들어지기 전에 중단돼 게시되지 않았어요. 미리보기부터 다시 보낼 수 있어요.';
  const containerMessage=status=>status==='EXPIRED'?'Threads 답장 컨테이너가 게시되지 않은 채 만료됐어요. 미리보기부터 다시 보낼 수 있어요.':'Threads가 답장 컨테이너를 게시하지 못했어요. 미리보기부터 다시 보낼 수 있어요.';
  // GB2 / GB6: reconcile and recheck read the container before the comment. Returns the settled attempt for ERROR / EXPIRED,
  // throws RECHECK_PENDING for IN_PROGRESS / FINISHED and returns null only for PUBLISHED.
  async function threadsContainerGate(user,session,attempt,check){
    const container=await session.api(attempt.creationId,{fields:'id,status,error_message'});check();
    if(container?.id!==attempt.creationId)throw fail('RECHECK_AMBIGUOUS','Threads 답장 컨테이너를 확인하지 못했어요. Threads에서 확인한 답장 ID로 확인해 주세요.');
    if(['ERROR','EXPIRED'].includes(container.status))return settleThreadsNotPosted(user,attempt,container.status,containerMessage(container.status));
    if(['IN_PROGRESS','FINISHED'].includes(container.status))throw fail('RECHECK_PENDING','Threads 컨테이너가 아직 게시 완료되지 않았어요. 잠시 후 다시 확인해 주세요.',409);
    if(container.status!=='PUBLISHED')throw fail('RECHECK_AMBIGUOUS','Threads 답장 컨테이너 상태를 알 수 없어요. Threads에서 확인한 답장 ID로 확인해 주세요.');
    return null;
  }
  // Only an original comment directly under one of this account's own posts can be answered.
  // GA8 (R3): the root post is read first and the original comment last, so no other remote read waits between the final
  // comment check and threads_publish: an edit made while the post was being read is caught here.
  async function inspectThreadsComment(session,row,channel,{allowReadOnly=false}={}){
    const post=await session.api(row.nativePostId,{fields:'id,username,is_reply'});session.check();
    if(post?.id!==row.nativePostId||post.is_reply===true||!session.account.username||typeof post.username!=='string'||post.username.toLowerCase()!==session.account.username.toLowerCase())throw fail('ACCOUNT_MISMATCH','발신 계정의 Threads 게시물인지 확인할 수 없어요.');
    const comment=await session.api(row.externalId,{fields:'id,text,username,timestamp,permalink,is_reply,is_reply_owned_by_me,hide_status,replied_to,root_post'});
    if(comment?.id!==row.externalId)throw fail('COMMENT_UNAVAILABLE','지금은 이 댓글에 답장할 수 없어요. Threads에서 댓글 상태를 확인해 주세요.');
    if(!allowReadOnly&&!threadsVisible(comment.hide_status))throw fail('COMMENT_UNAVAILABLE','숨겨졌거나 제한된 Threads 댓글에는 답장할 수 없어요.');
    if(comment.root_post?.id!==row.nativePostId||comment.replied_to?.id!==row.nativePostId)throw fail('COMMENT_MISMATCH','원댓글이 달린 게시물이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.');
    if(!sameTextNormalized(typeof comment.text==='string'?comment.text:'',row.text))throw fail('COMMENT_CHANGED','원댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 답장해 주세요.');
    session.check();return {comment:{id:comment.id},verifiedPostId:row.nativePostId,verifiedAccountId:session.account.id};
  }
  // The comment's own replies (4 pages of 50, paging.cursors.after only) plus the account's newest own replies, so an own
  // reply missing from the comment's list is still seen. An item whose is_reply_owned_by_me is not a boolean makes the
  // list incomplete unless it was recorded before the send or is clearly older than the attempt.
  async function inspectThreadsReplies(session,row,channel,attempt=null){
    const floor=attempt?Date.parse(attempt.createdAt)-5*MINUTE:NaN,prior=new Set(Array.isArray(attempt?.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]);
    const fields='id,text,username,timestamp,is_reply_owned_by_me,hide_status,replied_to,root_post,media_type',own=new Map(),visible=new Map(),listed=new Set(),cursors=new Set(),undecided=new Set();let after,ended=false;
    const at=value=>Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
    const addOwn=reply=>{const hidden=!threadsVisible(reply.hide_status),when=at(reply.timestamp);own.set(reply.id,{id:reply.id,at:when,hidden,remote:reply});if(hidden)visible.delete(reply.id);else visible.set(reply.id,{id:reply.id,at:when});};
    for(let page=0;page<4&&!ended;page++){
      const result=await session.api(row.externalId+'/replies',{fields,limit:50,after});
      if(!Array.isArray(result?.data)||result.data.length>50)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
      for(const reply of result.data){
        if(!id(reply?.id))throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
        if(reply.replied_to?.id!==undefined&&reply.replied_to.id!==row.externalId)throw fail('REPLY_HISTORY_INVALID','기존 답장이 이 원댓글에 속하는지 확인하지 못했어요.');
        listed.add(reply.id);
        if(typeof reply.is_reply_owned_by_me!=='boolean'){const published=Date.parse(reply.timestamp);if(!(prior.has(reply.id)||Number.isFinite(floor)&&Number.isFinite(published)&&published<floor))undecided.add(reply.id);continue;}
        if(reply.is_reply_owned_by_me)addOwn(reply);
      }
      if(!result.paging?.next){ended=true;break;}
      const cursor=result.paging?.cursors?.after;
      if(typeof cursor!=='string'||!cursor||cursor.length>2000||/[\s\u0000-\u001f\u007f]/.test(cursor)||cursors.has(cursor))throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장 목록을 끝까지 확인하지 못했어요. Threads 원문을 확인해 주세요.');cursors.add(cursor);after=cursor;
    }
    if(!ended)throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장이 많아 이번 확인 범위를 넘었어요. Threads 원문에서 확인해 주세요.');
    // GA1: the account's own replies list refuses hide_status (400 / code 100); the comment's list above still reads it.
    const mine=await session.api(session.account.id+'/replies',{fields:'id,text,username,timestamp,is_reply_owned_by_me,replied_to,root_post,media_type',limit:50});
    if(!Array.isArray(mine?.data)||mine.data.length>50)throw fail('REPLY_HISTORY_INVALID','이 계정의 답글 목록을 확인하지 못했어요. 다시 확인해 주세요.');
    for(const reply of mine.data){if(!id(reply?.id)||reply.replied_to?.id!==row.externalId||own.has(reply.id)||reply.is_reply_owned_by_me===false)continue;listed.add(reply.id);addOwn(reply);undecided.delete(reply.id);}
    // A reply without is_reply_owned_by_me that the account's own reply list does not name either could still be this
    // account's: before a send (preview / send) that blocks, like Meta's unreadable author; a recheck stays incomplete.
    const unverified=undecided.size>0;
    if(unverified&&!attempt)throw fail('REPLY_AUTHOR_UNVERIFIED','기존 Threads 답장의 발신 계정을 확인하지 못했어요. Threads 원문에서 기존 답장을 확인해 주세요.');
    const sorted=[...visible.values()].sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.id.localeCompare(a.id)),list=sorted.map(value=>value.id);
    return {source:'threads-read',method:'threads-own-replies',connectionVersion:channel.connectionVersion,sourceAccountId:channel.externalId,latestReplyExternalId:sorted[0]?.id||null,latestReplyAt:sorted[0]?.at||null,observedAt:now(),replyCount:list.length,replyIds:list.slice(0,20),replySetHash:replySetHash(list),complete:!unverified,verifiedReplyIds:list,ownReplies:[...own.values()],listedReplyIds:[...listed].slice(0,500),listedComplete:listed.size<=500};
  }
  // A Threads reply proves this attempt only with the same id, original comment, root post, own authorship and wording,
  // published no earlier than 5 minutes before the attempt, and never one recorded before the send.
  function threadsReplyProof(remote,replyId,attempt){
    if((Array.isArray(attempt.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]).includes(replyId))throw fail('REPLY_PROOF_MISMATCH','이번 전송 전에 이미 있던 답장이라 이번 답장의 증거로 쓸 수 없어요.');
    // GA1 (R3): SYNK publishes TEXT replies only, so an image / video / carousel reply with the same caption is never proof.
    if(remote?.media_type!=null&&!['TEXT','TEXT_POST'].includes(remote.media_type))throw fail('REPLY_PROOF_MISMATCH','Threads 텍스트 답장 형식이 전송 기록과 맞지 않아요.');
    if(remote?.id!==replyId||remote.replied_to?.id!==attempt.externalId||remote.root_post?.id!==attempt.nativePostId||remote.is_reply_owned_by_me!==true||typeof remote.text!=='string'||!sameTextNormalized(remote.text,attempt.text))throw fail('REPLY_PROOF_MISMATCH','Threads 답장의 계정·원댓글·게시물·최종 문구가 전송 기록과 맞지 않아요.');
    // Without a readable timestamp an older reply with the same wording could pass, so it is never proof.
    const parsed=Date.parse(remote.timestamp);if(!Number.isFinite(parsed))throw fail('REPLY_PROOF_MISMATCH','Threads 답장의 작성 시각을 확인할 수 없어요.');
    const sentAt=new Date(parsed).toISOString();if(parsed<Date.parse(attempt.createdAt)-5*MINUTE)throw fail('REPLY_PROOF_MISMATCH','이번 전송 요청보다 먼저 작성된 답장이에요.');
    return sentAt;
  }
  // Own replies already on the platform before a send. A later recheck never accepts one of these as this attempt's
  // reply, even with the same text inside the 5-minute window.
  // Every reply id listed before the send counts too (listedReplyIds), including replies whose author channel id was not
  // readable then: when YouTube shows that author id on a later recheck, the old reply is still not this attempt's.
  // The 500-id cap keeps priority order: ids read right before the send (listed, then own) come first, then the stored
  // proof lists, then active own-reply rows. Rows already confirmed deleted on the platform never take a slot.
  function priorOwnReplyIds(row,channel,evidence,thread){
    // Facebook 대댓글은 가지마다 최대 500건이므로 재확인 때 모든 목록과 기존 장부가 필요하다.
    if(channel.platform==='facebook'&&row.parentExternalId){
      const prior=new Set(evidence.listedReplyIds);
      for(const reply of evidence.ownReplies)prior.add(reply.id);
      for(const value of knownOwnReplyIdsFor(row,channel,store.view('socialInbox'),thread))if(id(value))prior.add(value);
      return [...prior];
    }
    const valid=ids(channel.platform).comment,found=new Set();
    const add=values=>{for(const value of values){if(found.size>=500)return;if(valid(value))found.add(value);}};
    add(Array.isArray(evidence?.listedReplyIds)?evidence.listedReplyIds:[]);
    add((Array.isArray(evidence?.ownReplies)?evidence.ownReplies:[]).map(reply=>reply?.id));
    add([...(row.externalReplyEvidence?.replyIds||[]),...(inboxReplyState(row,channel).observedReply?.replyIds||[]),...(Array.isArray(row.metaReplyProofIds)?row.metaReplyProofIds:[])]);
    if(found.size<500)add(store.view('socialInbox').filter(child=>child.channelId===channel.id&&child.parentExternalId===thread.threadTargetId&&child.sourceAccountId===channel.externalId&&child.metaAccountReply&&child.metaAccountReply.deleted!==true).map(child=>child.externalId).sort());
    return [...found];
  }
  // A top-level comment id is also its thread id on YouTube. Collection keys rows by topLevelComment.id, so only that id is
  // compared here (like social-inbox-provider). commentThreads.list(id) answers the thread's snippet.videoId, which
  // comments.list(id) leaves out, so the video the reply lands under is always checked against the collected row.
  async function inspectYouTubeComment(session,row,channel,{allowReadOnly=false}={}){
    const result=await session.api('commentThreads',{part:'snippet',id:row.externalId,textFormat:'plainText'}),thread=Array.isArray(result?.items)&&result.items.length===1?result.items[0]:null;
    const comment=thread?.snippet?.topLevelComment,snippet=comment?.snippet;
    if(!thread||!comment||comment.id!==row.externalId||!snippet)throw fail('COMMENT_UNAVAILABLE','지금은 이 댓글에 답장할 수 없어요. YouTube에서 댓글 상태를 확인해 주세요.');
    if(snippet.parentId||thread.snippet.videoId!==row.nativePostId||snippet.videoId!==undefined&&snippet.videoId!==row.nativePostId)throw fail('COMMENT_MISMATCH','원댓글이 달린 영상이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.');
    if(thread.snippet.channelId!==undefined&&thread.snippet.channelId!==channel.externalId||snippet.channelId!==undefined&&snippet.channelId!==channel.externalId)throw fail('ACCOUNT_MISMATCH','발신 채널의 영상 댓글인지 확인할 수 없어요.');
    if(typeof snippet.moderationStatus==='string'&&snippet.moderationStatus!=='published')throw fail('COMMENT_UNAVAILABLE','검토 대기·거부된 댓글에는 답장할 수 없어요.');
    // YouTube says the thread takes no reply (snippet.canReply false): stop at preview instead of failing the POST.
    // reconcile/recheck only read a reply that may already be up (allowReadOnly), so a thread closed since then is fine.
    if(!allowReadOnly&&thread.snippet.canReply===false)throw fail('COMMENT_UNAVAILABLE','이 YouTube 댓글에는 답장할 수 없어요.');
    if(!sameText(snippet.textDisplay,row.text)&&!sameText(snippet.textOriginal,row.text))throw fail('COMMENT_CHANGED','원댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 답장해 주세요.');
    session.check();return {comment:{id:comment.id},verifiedPostId:row.nativePostId,verifiedAccountId:channel.externalId};
  }
  // attempt (recheck only): a reply without an author channel id published clearly before the attempt (more than the
  // 5-minute clock allowance) cannot be this attempt's reply, so it does not make the absence proof incomplete.
  // An author-less reply already recorded before the send (attempt.priorOwnReplyIds) cannot be this attempt's reply either.
  // Pages hold up to 100 replies like collection (comments.list maxResults 100), so 4 pages read up to 400 replies.
  async function inspectYouTubeReplies(session,row,channel,attempt=null){
    const floor=attempt?Date.parse(attempt.createdAt)-5*MINUTE:NaN,prior=new Set(Array.isArray(attempt?.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]);
    const replies=new Map(),own=new Map(),tokens=new Set(),listed=new Set();let pageToken,unverified=false;
    for(let page=0;page<4;page++){
      const result=await session.api('comments',{part:'snippet',parentId:row.externalId,maxResults:100,textFormat:'plainText',pageToken});
      if(!Array.isArray(result?.items)||result.items.length>100)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
      for(const reply of result.items){
        if(!youtubeCommentId(reply?.id)||!reply.snippet)throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
        if(reply.snippet.parentId&&reply.snippet.parentId!==row.externalId)throw fail('REPLY_HISTORY_INVALID','기존 답장이 이 원댓글에 속하는지 확인하지 못했어요.');
        listed.add(reply.id);
        // A reply without a readable author channel id could be this channel's own: the list is then not complete proof.
        const author=reply.snippet.authorChannelId?.value;
        if(!youtubeChannelId(author)){const published=Date.parse(reply.snippet.publishedAt);if(!(prior.has(reply.id)||Number.isFinite(floor)&&Number.isFinite(published)&&published<floor))unverified=true;continue;}if(author!==channel.externalId)continue;
        const at=Number.isFinite(Date.parse(reply.snippet.publishedAt))?new Date(reply.snippet.publishedAt).toISOString():null,hidden=typeof reply.snippet.moderationStatus==='string'&&reply.snippet.moderationStatus!=='published';
        // Pages can overlap: one reply id counts once (the later page's view wins).
        own.set(reply.id,{id:reply.id,at,hidden,remote:reply});if(hidden)replies.delete(reply.id);else replies.set(reply.id,{id:reply.id,at});
      }
      const next=result.nextPageToken;
      if(!next){
        const sorted=[...replies.values()].sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.id.localeCompare(a.id)),list=sorted.map(value=>value.id);
        return {source:'youtube-read',method:'author-id-match',connectionVersion:channel.connectionVersion,sourceAccountId:channel.externalId,latestReplyExternalId:sorted[0]?.id||null,latestReplyAt:sorted[0]?.at||null,observedAt:now(),replyCount:list.length,replyIds:list.slice(0,20),replySetHash:replySetHash(list),complete:!unverified,verifiedReplyIds:list,ownReplies:[...own.values()],listedReplyIds:[...listed].slice(0,500),listedComplete:listed.size<=500};
      }
      if(typeof next!=='string'||next.length>2000||/[\s\u0000-\u001f\u007f]/.test(next)||tokens.has(next))throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장 목록을 끝까지 확인하지 못했어요. YouTube 원문을 확인해 주세요.');tokens.add(next);pageToken=next;
    }
    throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장이 많아 이번 확인 범위를 넘었어요. YouTube 원문에서 확인해 주세요.');
  }
  // Only textOriginal (the exact posted text, compared strictly like Meta's replyProof) can prove the wording. textDisplay is never used: YouTube may rewrite it
  // (a video link shown as its title), so a reply whose textOriginal is missing cannot be proven by its text.
  // An own reply recorded before this send (attempt.priorOwnReplyIds) is never proof of this attempt, on any path.
  function youtubeReplyProof(remote,replyId,attempt,channel){
    const snippet=remote?.snippet;
    if((Array.isArray(attempt.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]).includes(replyId))throw fail('REPLY_PROOF_MISMATCH','이번 전송 전에 이미 있던 답장이라 이번 답장의 증거로 쓸 수 없어요.');
    if(remote?.id!==replyId||snippet?.parentId!==attempt.externalId||snippet?.authorChannelId?.value!==channel.externalId||typeof snippet?.textOriginal!=='string'||snippet.textOriginal!==attempt.text)throw fail('REPLY_PROOF_MISMATCH','SNS 답장의 계정·원댓글·최종 문구가 전송 기록과 맞지 않아요.');
    const sentAt=Number.isFinite(Date.parse(snippet.publishedAt))?new Date(snippet.publishedAt).toISOString():null;if(sentAt&&Date.parse(sentAt)<Date.parse(attempt.createdAt)-5*MINUTE)throw fail('REPLY_PROOF_MISMATCH','이번 전송 요청보다 먼저 작성된 답장이에요.');
    return sentAt;
  }
  // forDelete (deleteComment only): a nested reply is proven in the post's full comment stream (filter=stream: same id, same
  // parent, same text, exactly once); an original comment uses the same top-level scan, but a hidden or private spam comment
  // still counts as a member of the post and the text compares like the deletion's own comment read (sameText).
  async function inspectFacebookPostMembership(session,row,{forDelete=false,postInfo=null,channelId=null}={}){
    const nested=forDelete&&!!row.parentExternalId,cursors=new Set(),seenIds=new Set();let after,matches=0;
    const overflow=()=>fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글이 많아 확인 범위를 넘었어요. 댓글을 다시 수집하거나 SNS 원문에서 확인해 주세요.');
    if(postInfo?.topLevelCount!=null&&postInfo.topLevelCount>200)throw overflow();
    const overflowKey=channelId&&session.generation?channelId+'|'+session.generation+'|'+row.nativePostId+'|'+(nested?'stream':'toplevel'):null;
    if(overflowKey&&cached(facebookMembershipOverflow,overflowKey))throw overflow();
    for(let page=0;page<4;page++){
      const result=await session.api(row.nativePostId+'/comments',{fields:'id,message,parent,is_hidden,is_private',filter:nested?'stream':'toplevel',order:'reverse_chronological',limit:50,after});
      if(!Array.isArray(result.data)||result.data.length>50)throw fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글 목록을 확인하지 못했어요. SNS 원문을 확인해 주세요.');
      for(const comment of result.data){
        if(!id(comment?.id)||seenIds.has(comment.id))throw fail('COMMENT_PROOF_INCOMPLETE','게시물 댓글 목록이 겹치거나 식별자가 불분명해요. 다시 확인해 주세요.');seenIds.add(comment.id);
        if(comment.id!==row.externalId)continue;matches++;
        if(nested){if((comment.parent?.id||null)!==row.parentExternalId||!sameText(comment.message,row.text))throw fail('COMMENT_MISMATCH','게시물 목록에서 댓글의 내용이나 구조가 달라졌어요. 댓글을 다시 수집해 주세요.');continue;}
        if(comment.parent?.id||!forDelete&&(comment.is_hidden===true||comment.is_private===true)||(forDelete?!sameText(comment.message,row.text):typeof comment.message!=='string'||comment.message.trim()!==row.text))throw fail('COMMENT_MISMATCH','게시물 목록에서 원댓글의 내용이나 구조가 달라졌어요. 댓글을 다시 수집해 주세요.');
      }
      if(!result.paging?.next){if(matches!==1)throw fail('COMMENT_MISMATCH',nested?'선택한 게시물의 댓글인지 확인하지 못했어요. 댓글을 다시 수집해 주세요.':'선택한 게시물의 원댓글인지 확인하지 못했어요. 댓글을 다시 수집해 주세요.');return;}
      const cursor=result.paging?.cursors?.after;
      if(typeof cursor!=='string'||!cursor||cursor.length>2000||/[\s\u0000-\u001f\u007f]/.test(cursor)||cursors.has(cursor))throw fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글 목록을 끝까지 확인하지 못했어요. SNS 원문을 확인해 주세요.');
      cursors.add(cursor);after=cursor;
    }
    if(overflowKey)remember(facebookMembershipOverflow,overflowKey,{expiresAt:stamp()+OVERFLOW_CACHE_MS});
    throw overflow();
  }
  // The post must belong to the sending account. useCache (quickSend / deleteComment only) reuses an ownership GET of the
  // same channel, binding and post for 30 minutes; the local Page-post id check runs every time.
  async function verifyPostOwnership(session,row,channel,useCache=false){
    const ig=channel.platform==='instagram',key=channel.id+'|'+session.generation+'|'+row.nativePostId;
    const pageMismatch=!ig&&!row.nativePostId.startsWith(channel.externalId+'_'),hit=useCache&&session.generation?cached(verifiedPosts,key):null;
    if(hit&&hit.accountId===session.account.id&&!pageMismatch)return {topLevelCount:hit.topLevelCount??null};
    const post=await session.api(row.nativePostId,{fields:ig?'id,owner':'id,from,comments.limit(0).summary(true)'}),owner=ig?post.owner?.id:post.from?.id;
    const owned=owner===session.account.id||ig&&session.account.appScopedId&&owner===session.account.appScopedId;
    if(post.id!==row.nativePostId||!owned||pageMismatch)throw fail('ACCOUNT_MISMATCH','발신 계정의 게시물인지 확인할 수 없어요.');
    const count=post?.comments?.summary?.total_count;
    const topLevelCount=!ig&&Number.isSafeInteger(count)&&count>=0?count:null;
    if(session.generation)remember(verifiedPosts,key,{accountId:session.account.id,topLevelCount,expiresAt:stamp()+POST_CACHE_MS});
    return {topLevelCount};
  }
  function hasValidFacebookPostProof(row,channel){
    const proof=row?.metaPostProof;
    return !!proof&&typeof proof==='object'&&!Array.isArray(proof)&&
      channel?.platform==='facebook'&&row.source==='api:facebook'&&proof.source==='meta-post-comments'&&
      proof.channelId===channel.id&&row.channelId===channel.id&&
      !!id(channel.externalId)&&proof.sourceAccountId===channel.externalId&&row.sourceAccountId===channel.externalId&&
      !!id(row.nativePostId)&&row.nativePostId.startsWith(channel.externalId+'_')&&proof.nativePostId===row.nativePostId&&
      !!id(row.externalId)&&proof.externalId===row.externalId&&(proof.parentExternalId??null)===(row.parentExternalId??null)&&
      (proof.connectionVersion===undefined||Number.isSafeInteger(proof.connectionVersion)&&proof.connectionVersion>=0)&&
      typeof proof.observedAt==='string'&&Number.isFinite(Date.parse(proof.observedAt));
  }
  function metaOwn(comment,channel,session){
    if(channel.platform==='facebook')return comment.from?.id===channel.externalId;
    const owners=[channel.externalId,session.account.appScopedId].filter(Boolean);
    const handle=handleKey(channel.handle||session.account.username);
    return [comment.from?.id,comment.user?.id].some(value=>owners.includes(value))
      ||!!handle&&[comment.username,comment.from?.username,comment.user?.username].some(value=>handleKey(value)===handle);
  }

  async function verifyFacebookTags(session,channel,tags,{replyToOwnParent,parentOwnName,message}){
    const ownTagIds=new Set([channel.externalId,channel.legacyId,session.account.id,session.account.appScopedId].filter(Boolean).map(String));
    const nameKey=value=>typeof value==='string'?value.trim().toLowerCase():'';
    const names=new Set([channel.name,session.account.name].map(nameKey).filter(Boolean));
    const ownNames=new Set([parentOwnName,session.account.name].map(nameKey).filter(Boolean));
    const ownHandle=typeof session.account.username==='string'?handleKey(session.account.username):'';
    const other=()=>fail('CHILD_MENTIONS_OTHER','다른 사람을 언급한 답글이에요.');
    let usedAutoReplyPrefix=false;
    for(const tag of tags){
      const tagId=String(tag?.id??'');
      if(ownTagIds.has(tagId))continue;
      if(!id(tagId))throw other();
      // 새 페이지 경험에서 자동으로 붙은 사용자 태그는 원격에서 확인한 페이지명과 본문 첫머리가 맞을 때만 한 번 허용한다.
      if(replyToOwnParent===true&&!usedAutoReplyPrefix&&(tag.type==null||tag.type==='user')
        &&tag.offset===0&&typeof tag.name==='string'&&tag.name.trim().length>0
        &&Number.isInteger(tag.length)&&tag.length===tag.name.length&&ownNames.has(nameKey(tag.name))
        &&typeof message==='string'&&message.slice(0,tag.length)===tag.name){
        if(/^(?:$|[\s\p{P}\p{S}])/u.test(message.slice(tag.length))){
          usedAutoReplyPrefix=true;
          continue;
        }
      }
      // 이름은 조회 후보만 좁힌다. 캐시를 쓸 때도 이 태그의 종류와 이름을 먼저 확인한다.
      if(tag.type&&tag.type!=='page'||!names.has(nameKey(tag.name)))throw other();
      // /me의 사용자 이름이 달라지면 다시 확인하고, 요청마다 취소 신호가 다르므로 성공한 결과만 공유한다.
      const key=channel.id+'|'+session.generation+'|'+tagId+'|'+ownHandle;
      if(cached(verifiedPageAliases,key)?.verified===true)continue;
      let page;
      try{page=await session.api(tagId,{fields:'id,name,username'});}
      catch{session.check();throw other();}
      const verified=page?.id===channel.externalId||!!ownHandle&&typeof page?.username==='string'&&handleKey(page.username)===ownHandle;
      if(!verified)throw other();
      remember(verifiedPageAliases,key,{verified:true,expiresAt:stamp()+PAGE_ALIAS_CACHE_MS});
    }
  }

  async function inspectMetaChild(session,row,channel,useCache,thread){
    const ig=channel.platform==='instagram',target=row.parentExternalId;
    const fields=ig?'id,text,username,media,parent_id,hidden,user,from,timestamp':'id,message,parent,object,from,created_time,is_hidden,is_private,can_comment,message_tags';
    const child=await session.api(row.externalId,{fields});
    const unavailable=(comment,expected)=>comment?.id!==expected||comment.hidden||comment.is_hidden||comment.is_private||(!ig&&comment.can_comment===false);
    if(unavailable(child,row.externalId))throw fail('COMMENT_UNAVAILABLE','지금은 이 답글에 답장할 수 없어요.');
    const postId=ig?child.media?.id:child.object?.id;
    if((ig?child.parent_id:child.parent?.id)!==target||postId!=null&&postId!==row.nativePostId)
      throw fail('COMMENT_MISMATCH','답글이 다른 원댓글이나 게시물에 달려 있어요.');
    if(!sameText(ig?child.text:child.message,row.text))throw fail('COMMENT_CHANGED','답글 내용이 달라졌어요.');
    if(localOwn(row,channel)||metaOwn(child,channel,session))throw fail('OWN_COMMENT_PROTECTED','우리 계정이 작성한 답글이에요.');
    if(knownOwnReplyIdsFor(row,channel,store.view('socialInbox'),thread).has(row.externalId)){
      if(child.from==null&&child.user==null&&child.username==null)
        throw fail('OWN_COMMENT_PROTECTED','우리 계정의 답장 기록이 있어요.');
      throw unverifiedReplyAuthor();
    }
    const childAtMs=Date.parse(ig?child.timestamp:child.created_time);
    if(!Number.isFinite(childAtMs))throw fail('CHILD_TIMESTAMP_UNAVAILABLE','답글을 쓴 시각을 확인할 수 없어요.');
    const parent=await session.api(target,{fields:ig?fields+',replies.limit(50){'+INSTAGRAM_CHILD_FIELDS+'}':fields});
    if(unavailable(parent,target))throw fail('COMMENT_UNAVAILABLE','원댓글에 답장할 수 없어요.');
    const mismatch=()=>fail('COMMENT_MISMATCH','원댓글의 게시물이나 구조가 달라졌어요.');
    const rootId=parent.parent?.id,parentIsOwn=metaOwn(parent,channel,session);
    if(parent.parent_id||ig&&(rootId||parent.media?.id!==row.nativePostId)||!ig&&parent.object!=null&&parent.object.id!==row.nativePostId)throw mismatch();
    if(!ig&&Array.isArray(child.message_tags))await verifyFacebookTags(session,channel,child.message_tags,{
      replyToOwnParent:parentIsOwn,parentOwnName:parent.from?.name||'',message:child.message,
    });
    let root=parent;
    if(rootId!=null){
      // 직계 부모가 페이지 답글인지 단건 조회의 from.id로만 확인한다.
      if(channel.platform!=='facebook'||!parentIsOwn||!id(rootId)||rootId===target||rootId===row.externalId
        ||thread.directParentId!==target||thread.threadTargetId!==rootId||row.rootExternalId!=null&&row.rootExternalId!==rootId)throw mismatch();
      root=await session.api(rootId,{fields});
      if(unavailable(root,rootId))throw fail('COMMENT_UNAVAILABLE','원댓글에 답장할 수 없어요.');
      if(root.parent?.id||root.parent_id||root.object!=null&&root.object.id!==row.nativePostId)throw mismatch();
    }else if(thread.directParentId||!ig&&row.rootExternalId!=null)throw mismatch();
    const postInfo=await verifyPostOwnership(session,row,channel,useCache);
    if(!ig){
      let inbox;
      const prove=async(comment,parentExternalId)=>{
        if(comment.object?.id!=null)return;
        const stored=comment===child?row:(inbox??=store.view('socialInbox')).find(r=>r.channelId===channel.id
          &&r.externalId===comment.id&&r.nativePostId===row.nativePostId&&(r.parentExternalId||null)===parentExternalId);
        if(hasValidFacebookPostProof(stored,channel))return;
        if(typeof comment.message!=='string')throw mismatch();
        await inspectFacebookPostMembership(session,{...row,externalId:comment.id,parentExternalId,text:comment.message.trim()},
          {forDelete:!!parentExternalId,postInfo,channelId:channel.id});
      };
      await prove(root,null);
      if(rootId){
        await prove(parent,rootId);
        await prove(child,target);
      }
    }
    session.check();
    const inlineReplies=ig&&Array.isArray(parent.replies?.data)&&parent.replies.data.length&&!parent.replies.paging?.next?parent.replies:null;
    return {comment:child,childAtMs,parentIsOwn,thread,ownParent:rootId?parent:null,inlineReplies,verifiedPostId:row.nativePostId,verifiedAccountId:session.account.id};
  }

  function assertChildReply(row,channel,proof,evidence,message){
    if(!isMetaChild(row,channel))return;
    if(evidence.complete!==true||!evidence.listedComplete)throw fail('REPLY_HISTORY_INCOMPLETE','답글을 끝까지 확인할 수 없어요.');
    const own=[...evidence.ownReplies],target=proof.thread.threadTargetId;
    // L1 단건에서 본 페이지 답글은 목록 반영이 늦더라도 첫 한 번으로 센다.
    const parent=proof.ownParent;
    if(parent&&!own.some(r=>r.id===parent.id))own.push({id:parent.id,text:parent.message,at:Number.isFinite(Date.parse(parent.created_time))?parent.created_time:null});
    if(own.some(r=>r.id===row.externalId))throw fail('OWN_COMMENT_PROTECTED','답글 목록에서 우리 계정의 답장으로 확인됐어요.');
    const sent=store.view(K.attempts).filter(a=>a.channelId===channel.id&&a.status==='sent'
      &&(attemptTarget(a)===target||a.inboxId===row.id||a.externalId===row.externalId||parent&&(a.externalId===parent.id||a.externalId===target)));
    if(sent.some(a=>a.inboxId===row.id||a.externalId===row.externalId||Date.parse(a.sentAt||a.createdAt)>=proof.childAtMs))
      throw fail('CHILD_ALREADY_ANSWERED','이 답글에 이미 답했거나 그 뒤에 보낸 답장이 있어요.');
    const body=stripLeadingMention(message);
    if(sent.some(a=>stripLeadingMention(a.text)===body))
      throw fail('DUPLICATE_THREAD_REPLY','이 대화에 같은 답장을 이미 보냈어요.');
    const mergedIds=new Set([...own.map(r=>r.id),...sent.map(a=>a.remoteReplyId).filter(Boolean)]);
    if(Math.max(mergedIds.size,sent.length)>=2)throw fail('THREAD_REPLY_LIMIT','이 원댓글에 이미 두 번 답했어요.');
    if(own.some(r=>!r.at))throw fail('CHILD_TIMESTAMP_UNAVAILABLE','기존 답장 시각을 확인할 수 없어요.');
    if(own.some(r=>Date.parse(r.at)>=proof.childAtMs))throw fail('CHILD_ALREADY_ANSWERED','이 답글 뒤에 이미 답했어요.');
    if(!proof.parentIsOwn&&!own.some(r=>!r.hidden&&Date.parse(r.at)<proof.childAtMs))
      throw fail('CHILD_PARENT_UNANSWERED','우리 계정이 참여한 대화가 아니에요.');
    if(own.some(r=>stripLeadingMention(r.text)===body))
      throw fail('DUPLICATE_THREAD_REPLY','이 대화에 같은 답장을 이미 보냈어요.');
  }
  async function inspectComment(session,row,channel,{allowReadOnly=false,useCache=false,thread}={}){
    if(channel.platform==='youtube')return inspectYouTubeComment(session,row,channel,{allowReadOnly});
    if(channel.platform==='threads')return inspectThreadsComment(session,row,channel,{allowReadOnly});
    if(isMetaChild(row,channel))return inspectMetaChild(session,row,channel,useCache,thread||replyThread(row,channel));
    const ig=channel.platform==='instagram',comment=await session.api(row.externalId,{fields:ig?'id,text,username,media,parent_id,hidden':'id,message,from,parent,object,can_comment,is_hidden,is_private'});
    if(comment.id!==row.externalId||comment.hidden||comment.is_hidden||comment.is_private||!ig&&comment.can_comment!==true)throw fail('COMMENT_UNAVAILABLE','지금은 이 댓글에 답장할 수 없어요. SNS에서 댓글 상태를 확인해 주세요.');
    const missingFacebookObject=!ig&&comment.object==null;
    if(comment.parent_id||comment.parent?.id||!missingFacebookObject&&String(ig?comment.media?.id:comment.object?.id)!==row.nativePostId)throw fail('COMMENT_MISMATCH','원댓글이 달린 게시물이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.');
    const remoteText=ig?comment.text:comment.message;if(typeof remoteText!=='string'||remoteText.trim()!==row.text)throw fail('COMMENT_CHANGED','원댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 답장해 주세요.');
    const postInfo=await verifyPostOwnership(session,row,channel,useCache);
    if(missingFacebookObject&&!hasValidFacebookPostProof(row,channel))await inspectFacebookPostMembership(session,row,{postInfo,channelId:channel.id});session.check();return {comment,verifiedPostId:row.nativePostId,verifiedAccountId:session.account.id};
  }
  function facebookL1Ids(inbox,channel,target){
    return new Set(inbox.filter(item=>item.channelId===channel.id&&item.parentExternalId===target).map(item=>item.externalId));
  }
  function knownOwnReplyIdsFor(row,channel,inbox=store.view('socialInbox'),thread=replyThread(row,channel),l1IdsOfTarget){
    const known=new Set(),prior=row.externalReplyEvidence;
    if(prior?.sourceAccountId===channel.externalId&&prior.connectionVersion===channel.connectionVersion){
      for(const value of Array.isArray(prior.replyIds)?prior.replyIds:[])known.add(value);
      if(prior.latestReplyExternalId)known.add(prior.latestReplyExternalId);
    }
    for(const value of Array.isArray(row.metaReplyProofIds)?row.metaReplyProofIds:[])known.add(value);
    const childThread=isMetaChild(row,channel),target=attemptTarget(thread),direct=channel.platform==='facebook'&&thread.directParentId;
    if(direct)known.add(direct);
    const facebookChild=childThread&&channel.platform==='facebook';
    if(facebookChild)l1IdsOfTarget??=facebookL1Ids(inbox,channel,target);
    for(const attempt of store.view(K.attempts)){
      if(attempt.channelId!==channel.id||!attempt.remoteReplyId)continue;
      if(attemptTarget(attempt)===target||attempt.externalId===target||direct&&attempt.externalId===direct
        ||attempt.externalId===row.externalId)known.add(attempt.remoteReplyId);
    }
    for(const item of inbox){
      if(item.channelId!==channel.id)continue;
      if(childThread){
        const descendant=item.parentExternalId===target||facebookChild&&(item.rootExternalId===target
          ||l1IdsOfTarget.has(item.parentExternalId)||direct&&item.parentExternalId===direct);
        if((item.externalId===target||direct&&item.externalId===direct||facebookChild&&descendant)&&Array.isArray(item.metaReplyProofIds))
          for(const value of item.metaReplyProofIds)known.add(value);
        if((descendant||item.externalId===row.externalId)&&localOwn(item,channel))known.add(item.externalId);
      }else if(item.parentExternalId===target&&(item.isOwnComment===true||item.metaAccountReply?.confirmed===true))known.add(item.externalId);
    }
    return known;
  }
  const unverifiedReplyAuthor=()=>fail('REPLY_AUTHOR_UNVERIFIED','기존 답장의 발신 계정을 확인하지 못했어요. SNS 원문에서 답장을 확인해 주세요.');
  function instagramChildContext(session,row,channel,target,owners,{pendingText,attempt}){
    const inbox=store.view('socialInbox'),knownOwnIds=knownOwnReplyIdsFor(row,channel,inbox),knownOtherIds=new Set();
    for(const item of inbox){
      if(item.channelId===channel.id&&item.parentExternalId===target&&item.isOwnComment===false&&!localOwn(item,channel)
        &&id(item.authorExternalId)&&!owners.has(item.authorExternalId))knownOtherIds.add(item.externalId);
    }
    return {session,childId:row.externalId,ownHandle:handleKey(channel.handle||session.account.username),knownOwnIds,knownOtherIds,
      pendingText:pendingText??attempt?.text,recheck:!!attempt,lookups:0};
  }
  // true는 본인, false는 확인된 타인, null은 작성자를 확인할 근거가 더 필요한 경우다.
  function metaReplyOwner(reply,ig,owners,instagramChild){
    if(instagramChild){
      const validUsername=value=>typeof value==='string'&&/[\p{L}\p{N}]/u.test(handleKey(value));
      for(const actor of [reply.from,reply.user]){
        if(actor==null)continue;
        if(typeof actor!=='object'||Array.isArray(actor))throw unverifiedReplyAuthor();
        if(actor.id!=null&&!id(actor.id))throw unverifiedReplyAuthor();
        if(actor.username!=null&&!validUsername(actor.username))throw unverifiedReplyAuthor();
        if(actor.id==null&&actor.username==null)throw unverifiedReplyAuthor();
      }
      if(reply.username!=null&&!validUsername(reply.username))throw unverifiedReplyAuthor();
    }
    const authors=(ig?[reply.from?.id,reply.user?.id]:[reply.from?.id]).filter(id);
    const mine=authors.length?authors.some(value=>owners.has(value)):null;
    if(mine&&authors.some(value=>!owners.has(value)))throw fail('REPLY_AUTHOR_UNVERIFIED','기존 답장의 발신 계정 정보가 서로 달라요. SNS 원문을 확인해 주세요.');
    if(!instagramChild)return mine;
    const {ownHandle,knownOwnIds,knownOtherIds,childId,pendingText}=instagramChild;
    const usernames=[reply.username,reply.from?.username,reply.user?.username].filter(value=>value!=null);
    if(usernames.some(value=>typeof value!=='string'))throw unverifiedReplyAuthor();
    const handles=new Set(usernames.map(handleKey).filter(Boolean));
    if(handles.size>1)throw unverifiedReplyAuthor();
    const knownOwn=knownOwnIds.has(reply.id),ownByHandle=handles.has(ownHandle);
    if(mine!==null){
      if(mine&&handles.size&&!ownByHandle)throw unverifiedReplyAuthor();
      if(!mine&&(ownByHandle||knownOwn))throw unverifiedReplyAuthor();
      return mine;
    }
    if(ownByHandle)return true;
    const matchesText=pendingText&&sameText(reply.text,pendingText);
    if(handles.size){
      if(!ownHandle||knownOwn||matchesText)throw unverifiedReplyAuthor();
      return false;
    }
    if(reply.from!=null||reply.user!=null)throw unverifiedReplyAuthor();
    if(knownOwn)return true;
    if(matchesText){
      // 전송 전에는 중복을 막고, 전송 후에는 같은 문구를 쓴 작성자를 단건 조회로 확인한다.
      if(instagramChild.recheck)return null;
      throw unverifiedReplyAuthor();
    }
    if(reply.id===childId||knownOtherIds.has(reply.id))return false;
    return null;
  }
  // A complete list can still contain Facebook replies with no author. Keep their ids for deletion checks.
  async function absorbMetaReplies(data,ig,row,owners,replies,own,{allowFacebookUnattributed=false,facebookChild=false,instagramChild,knownOwnIds,pendingText,attempt,listedReplyIds,allowedParentIds=null}={}){
    let unattributedCount=0,unverified=false;
    const floor=attempt?Date.parse(attempt.createdAt)-5*MINUTE:NaN;
    for(let reply of data){
      if(!id(reply?.id))throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
      const parent=ig?reply.parent_id:reply.parent?.id;
      const parentOk=allowedParentIds?allowedParentIds.has(parent):parent===row.externalId;
      if(parent&&!parentOk)throw fail('REPLY_HISTORY_INVALID','기존 답장이 이 원댓글에 속하는지 확인하지 못했어요.');
      listedReplyIds?.push(reply.id);
      let mine=metaReplyOwner(reply,ig,owners,instagramChild);
      if(mine===null&&instagramChild){
        // 조회 한도는 모든 페이지가 공유한다. 전송 후에는 미상 답글을 미발송의 근거로 쓰지 않는다.
        if(instagramChild.lookups>=5)throw unverifiedReplyAuthor();
        instagramChild.lookups++;
        let detail;
        try{detail=await instagramChild.session.api(reply.id,{fields:INSTAGRAM_CHILD_FIELDS});}
        catch{instagramChild.session.check();throw unverifiedReplyAuthor();}
        if(detail?.id!==reply.id||detail.parent_id!=null&&detail.parent_id!==row.externalId)throw unverifiedReplyAuthor();
        reply={...reply,...detail,hidden:reply.hidden||detail.hidden};
        mine=metaReplyOwner(reply,ig,owners,instagramChild);
        if(mine===null)throw unverifiedReplyAuthor();
      }
      // Facebook은 일반 이용자의 from을 생략한다. 대댓글 목록에서만 장부로 페이지 답글을 구분한다.
      if(mine===null&&facebookChild&&!reply.from?.id)mine=knownOwnIds.has(reply.id);
      if(mine===null){
        if(!allowFacebookUnattributed||ig||reply.from!=null||reply.user!=null||knownOwnIds.has(reply.id)||(pendingText&&sameText(reply.message,pendingText))){
          throw unverifiedReplyAuthor();
        }
        if(attempt){
          const published=Date.parse(reply.created_time);
          if(Number.isFinite(floor)&&Number.isFinite(published)&&published<floor)continue;
        }else unattributedCount++;
        unverified=true;
        continue;
      }
      if(mine){
        const at=ig?reply.timestamp:reply.created_time,when=Number.isFinite(Date.parse(at))?new Date(at).toISOString():null;own.push({id:reply.id,text:ig?reply.text:reply.message,at:when,hidden:!!(reply.hidden||reply.is_hidden||reply.is_private)});if(!reply.hidden&&!reply.is_hidden&&!reply.is_private)replies.set(reply.id,{id:reply.id,at:when});
      }
    }
    return {unattributedCount,unverified};
  }
  function metaReplyEvidence(channel,replies,own,{complete=true,listedReplyIds=null,listedComplete=false,listedLimit=500,unattributedCount=0}={}){
    const sorted=[...replies.values()].sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.id.localeCompare(a.id)),ids=sorted.map(value=>value.id);
    return {source:'meta-read',method:'author-id-match',connectionVersion:channel.connectionVersion,sourceAccountId:channel.externalId,latestReplyExternalId:sorted[0]?.id||null,latestReplyAt:sorted[0]?.at||null,observedAt:now(),replyCount:ids.length,replyIds:ids.slice(0,20),replySetHash:replySetHash(ids),
      complete:unattributedCount===0&&complete,...(unattributedCount>0?{unattributedCount}:{}),verifiedReplyIds:ids,ownReplies:own,
      listedReplyIds:listedReplyIds?.slice(0,listedLimit)??null,listedComplete:listedComplete&&listedReplyIds!==null&&listedReplyIds.length<=listedLimit};
  }
  // quickSend on Instagram: one GET proves the original (exists, same text, not hidden, top-level, same media) and reads its
  // first replies inline. A reply list with a next page falls back to inspectExistingReplies (evidence null).
  async function inspectInstagramQuick(session,row,channel){
    const comment=await session.api(row.externalId,{fields:'id,text,username,media,parent_id,hidden,replies.limit(10){id,from,user,parent_id,timestamp,hidden}'});
    if(comment.id!==row.externalId||comment.hidden)throw fail('COMMENT_UNAVAILABLE','지금은 이 댓글에 답장할 수 없어요. SNS에서 댓글 상태를 확인해 주세요.');
    if(comment.parent_id||String(comment.media?.id)!==row.nativePostId)throw fail('COMMENT_MISMATCH','원댓글이 달린 게시물이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.');
    if(typeof comment.text!=='string'||comment.text.trim()!==row.text)throw fail('COMMENT_CHANGED','원댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 답장해 주세요.');
    await verifyPostOwnership(session,row,channel,true);session.check();
    // Meta leaves the replies edge out when it is empty, but a missing edge never erases local signs of a reply: with any
    // local trace the full reply list is read (evidence null) instead of concluding there are none.
    if(comment.replies==null&&hasLocalReplyTrace(row,channel))return {comment,evidence:null};
    const inline=comment.replies??{data:[]};if(inline.paging?.next)return {comment,evidence:null};
    if(!Array.isArray(inline.data)||inline.data.length>50)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
    const owners=new Set([session.account.id,session.account.appScopedId].filter(Boolean)),replies=new Map(),own=[];await absorbMetaReplies(inline.data,true,row,owners,replies,own);
    return {comment,evidence:metaReplyEvidence(channel,replies,own)};
  }
  function hasLocalReplyTrace(row,channel){return row.outboundSent===true||Number(row.externalReplyEvidence?.replyCount)>0||Array.isArray(row.metaReplyProofIds)&&row.metaReplyProofIds.length>0||store.view('socialInbox').some(child=>child.channelId===channel.id&&child.parentExternalId===row.externalId);}
  function facebookReplyBranches(channel,thread,target,replies,inbox,l1Ids){
    const branches=new Set();
    function add(value){
      if(value===target)return;
      if(!id(value))throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
      branches.add(value);
    }
    if(thread.directParentId)add(thread.directParentId);
    for(const reply of replies){
      if(!id(reply?.id))throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
      if(reply.parent?.id&&reply.parent.id!==target)continue;
      l1Ids.add(reply.id);
      const count=reply.comment_count;
      if(count!=null&&(!Number.isInteger(count)||count<0))throw fail('REPLY_HISTORY_INVALID','기존 답글 수를 확인하지 못했어요.');
      if(count!==0)add(reply.id);
    }
    // Meta의 댓글 수가 늦게 갱신돼도 이 원댓글에서 이미 본 가지는 다시 읽는다.
    for(const item of inbox)if(item.channelId===channel.id&&item.parentExternalId
      &&(item.rootExternalId===target||l1Ids.has(item.parentExternalId)))add(item.parentExternalId);
    for(const attempt of store.view(K.attempts))if(attempt.channelId===channel.id&&attemptTarget(attempt)===target
      &&attempt.directParentId)add(attempt.directParentId);
    if(branches.size>16)throw fail('REPLY_HISTORY_INCOMPLETE','기존 답글 가지가 많아 전체 대화를 확인하지 못했어요. SNS 원문에서 확인해 주세요.');
    return [...branches];
  }
  async function inspectExistingReplies(session,row,channel,{attempt=null,thread=attempt||replyThread(row,channel),pendingText,inlineReplies,allowFacebookUnattributed=false}={}){
    if(channel.platform==='youtube')return inspectYouTubeReplies(session,row,channel,attempt);
    if(channel.platform==='threads')return inspectThreadsReplies(session,row,channel,attempt);
    const child=isMetaChild(row,channel),target=attemptTarget(thread);
    const ig=channel.platform==='instagram',owners=new Set([session.account.id,session.account.appScopedId].filter(Boolean)),replies=new Map(),own=[];
    const facebook=channel.platform==='facebook';
    const facebookChild=child&&facebook,instagramChild=child&&ig;
    const allow=!child&&allowFacebookUnattributed&&facebook,listedReplyIds=[];
    const fields=instagramChild?INSTAGRAM_CHILD_FIELDS:ig?'id,from,user,parent_id,timestamp,hidden':
      'id,from,parent,created_time,is_hidden,is_private,message'+(facebookChild?',comment_count':'');
    // 각 목록의 커서와 페이지 한도는 독립적이고, 중복 ID는 전체 대화에서 확인한다.
    const seen=new Map(),rootFlattened=new Map();
    const overlap=()=>fail('REPLY_HISTORY_INCOMPLETE','답글 목록이 겹쳐 전체 대화를 확인하지 못했어요.');
    async function* pages(externalId){
      const cursors=new Set(),edgeSeen=new Set();
      let after;
      for(let page=1;;page++){
        const result=instagramChild&&inlineReplies?inlineReplies:await session.api(externalId+(ig?'/replies':'/comments'),{fields,limit:50,after});
        if(!Array.isArray(result.data)||result.data.length>50)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
        const data=result.data.filter(reply=>{
          const key=reply?.id;
          if(edgeSeen.has(key))throw overlap();
          edgeSeen.add(key);
          if(!facebookChild)return true;
          if(!seen.has(key)){
            seen.set(key,externalId===target?reply:null);
            return true;
          }
          // L0에서 먼저 읽은 L2가 자기 부모의 목록에 그대로 실린 경우만 한 번 건너뛴다.
          const original=seen.get(key);
          if(!original||rootFlattened.get(key)!==externalId||reply.parent?.id!==externalId
            ||original.from?.id!==reply.from?.id||original.message!==reply.message
            ||original.is_hidden!==reply.is_hidden||original.is_private!==reply.is_private)throw overlap();
          return false;
        });
        yield data;
        if(!result.paging?.next)break;
        if(page>=(child?10:4))throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장이 많아 이번 확인 범위를 넘었어요. SNS 원문에서 확인해 주세요.');
        const cursor=result.paging?.cursors?.after;if(typeof cursor!=='string'||!cursor||cursor.length>2000||/[\u0000-\u001f\u007f]/.test(cursor)||cursors.has(cursor))throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장 목록을 끝까지 확인하지 못했어요. SNS 원문을 확인해 주세요.');after=cursor;cursors.add(cursor);
      }
    }
    const edges=[target],rootReplies=[],options={allowFacebookUnattributed:allow,facebookChild,pendingText,attempt,listedReplyIds};
    const validTargetParents=new Set([target]);
    if(facebook){
      for await(const data of pages(target))rootReplies.push(...data);
      // L2가 부모보다 앞 페이지에 올 수 있다. L1은 원격 목록과 단건 조회로만 확인한다.
      for(const reply of rootReplies){
        if(!id(reply?.id))continue;
        if(!reply.parent?.id||reply.parent.id===target)validTargetParents.add(reply.id);
        else rootFlattened.set(reply.id,reply.parent.id);
      }
      if(facebookChild&&thread.directParentId)validTargetParents.add(thread.directParentId);
    }
    if(facebookChild){
      const inbox=store.view('socialInbox'),l1Ids=facebookL1Ids(inbox,channel,target);
      edges.push(...facebookReplyBranches(channel,thread,target,rootReplies,inbox,l1Ids));
      options.knownOwnIds=knownOwnReplyIdsFor(row,channel,inbox,thread,l1Ids);
    }else if(allow)options.knownOwnIds=knownOwnReplyIdsFor(row,channel,store.view('socialInbox'),thread);
    if(instagramChild)options.instagramChild=instagramChildContext(session,row,channel,target,owners,options);
    let complete=true,unattributedCount=0;
    for(const externalId of edges){
      const expected=child?{...row,externalId}:row;
      const facebookRoot=facebook&&externalId===target;
      const dataPages=facebookRoot?[rootReplies]:pages(externalId);
      const edgeOptions=facebookRoot?{...options,allowedParentIds:validTargetParents}:options;
      for await(const data of dataPages){
        const observed=await absorbMetaReplies(data,ig,expected,owners,replies,own,edgeOptions);
        unattributedCount+=observed.unattributedCount;
        if(observed.unverified)complete=false;
      }
    }
    return metaReplyEvidence(channel,replies,own,{complete,listedReplyIds,listedComplete:true,listedLimit:500*edges.length,unattributedCount});
  }
  function recordObservation(user,row,channel,evidence,generation,context){
    // 부모의 답글 목록을 대댓글 자체의 답장 증거로 저장하지 않는다.
    if(isMetaChild(row,channel))return row;
    return store.transaction(()=>{actor(user,channel.id,context);const live=store.get('socialInbox',row.id);if(!live||live.revision!==row.revision||hash(fieldsOf(live))!==hash(fieldsOf(row))||binding(channel.id)!==generation)throw fail('PREVIEW_CHANGED','댓글이나 계정이 바뀌었어요. 다시 확인해 주세요.');
      const {verifiedReplyIds,ownReplies,listedReplyIds,listedComplete,...publicEvidence}=evidence,complete=evidence.complete===true;
      // Every reply of the thread was listed (to the last page) even if one author id was unreadable: an id missing from that
      // full list was deleted on the platform, so an incomplete read never keeps it as proof or as a confirmed child.
      const listedSet=!complete&&listedComplete===true&&Array.isArray(listedReplyIds)?new Set(listedReplyIds):null;
      // An own reply read as hidden (heldForReview, hidden, private) in this response is never proof, even on an incomplete read.
      const hiddenObserved=new Set((Array.isArray(ownReplies)?ownReplies:[]).filter(reply=>reply?.hidden===true).map(reply=>reply.id)),proven=new Set(verifiedReplyIds.filter(value=>!hiddenObserved.has(value)));
      // An incomplete read (a reply without a readable author) only adds proof: replies already proven stay proven, the
      // earlier proof list is merged, the newer latest reply is kept and metaReplyCompleteAt stays as it was.
      let observed=publicEvidence;
      if(!complete){
        const prior=live.externalReplyEvidence,priorBound=prior?.source===evidence.source&&prior.sourceAccountId===channel.externalId&&prior.connectionVersion===channel.connectionVersion,valid=ids(channel.platform).comment,order=[...proven];
        // Earlier proof only carries over from the same account and connection version: ids from before a reconnect stay out.
        for(const value of priorBound?[...(Array.isArray(prior.replyIds)?prior.replyIds:[]),...(Array.isArray(live.metaReplyProofIds)?live.metaReplyProofIds:[])]:[])if(valid(value)&&!proven.has(value)&&!hiddenObserved.has(value)&&(!listedSet||listedSet.has(value))){proven.add(value);order.push(value);}
        const latest=[...(hiddenObserved.has(evidence.latestReplyExternalId)?[]:[{externalId:evidence.latestReplyExternalId,at:evidence.latestReplyAt}]),...(priorBound&&prior.latestReplyExternalId&&proven.has(prior.latestReplyExternalId)?[{externalId:prior.latestReplyExternalId,at:prior.latestReplyAt||null}]:[])].filter(value=>value.externalId).sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.externalId.localeCompare(a.externalId))[0]||null;
        observed={...publicEvidence,latestReplyExternalId:latest?.externalId||null,latestReplyAt:latest?.at||null,replyCount:order.length,replyIds:order.slice(0,20),replySetHash:replySetHash(order),complete:false};
      }
      for(const child of store.view('socialInbox'))if(child.channelId===channel.id&&child.sourceAccountId===channel.externalId&&child.nativePostId===row.nativePostId&&child.metaAccountReply?.connectionVersion===channel.connectionVersion){
        // L0의 직계 목록을 끝까지 읽어도 L1 아래의 답글이 사라졌다는 뜻은 아니다.
        if(channel.platform==='facebook'&&child.rootExternalId===row.externalId&&child.metaAccountReply?.confirmed&&!child.metaAccountReply.hidden&&!child.metaAccountReply.deleted&&!child.deleted)proven.add(child.externalId);
        if(child.parentExternalId!==row.externalId)continue;
        const shown=proven.has(child.externalId),held=hiddenObserved.has(child.externalId),gone=listedSet!==null&&!listedSet.has(child.externalId);
        if(!complete&&!shown&&!held&&!gone)continue;
        store.put('socialInbox',child.id,{...child,metaAccountReply:{...child.metaAccountReply,confirmed:shown,hidden:held?true:shown?false:child.metaAccountReply.hidden===true,...(gone?{deleted:true}:shown?{deleted:false}:{})}});
      }
      const next={...live,externalReplyEvidence:observed,metaReplyProofIds:[...proven],metaReplyCompleteAt:complete?evidence.observedAt:live.metaReplyCompleteAt||null},changed=observedReplyAcknowledgmentKey(live,channel)!==observedReplyAcknowledgmentKey(next,channel);
      if(changed){next.revision=live.revision+1;next.updatedAt=now();}store.put('socialInbox',live.id,next);return next;
    });
  }
  function preview(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let {row,channel}=getItem(user,input.inboxId,context);if(input.revision!==row.revision)throw fail('COMMENT_CHANGED','댓글이 바뀌었어요. 새로고침해 주세요.');
    // GE8: the caller's reply window (deadlineAt) is checked in every check() and saved with the preview, so send keeps it.
    const deadlineMs=deadlineOf(input.deadlineAt),expired=()=>deadlineMs!=null&&stamp()>deadlineMs;if(expired())throw fail('REPLY_WINDOW_EXPIRED','허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',409,{preAttempt:true});
    const issue=itemIssue(row,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);const thread=replyThread(row,channel);assertUnblocked(row,{thread});const message=text(input.text,2000,'최종 답장',true),sourceHash=hash(fieldsOf(row));if(channel.platform==='threads'&&threadsTextLength(message)>THREADS_MAX_CHARS)throw fail('INVALID_INPUT','Threads 답장은 500자까지 보낼 수 있어요.',400);let generation=binding(channel.id);
    const check=()=>{const live=getItem(user,row.id,context).row;if(live.revision!==row.revision||hash(fieldsOf(live))!==sourceHash||!sameThread(live,channel,thread)||binding(channel.id)!==generation)throw fail('PREVIEW_CHANGED','댓글·담당·계정 중 바뀐 것이 있어요. 미리보기를 다시 확인해 주세요.');if(expired())throw fail('REPLY_WINDOW_EXPIRED','허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',409,{preAttempt:true});};
    // A read-only preview can renew first, then pin the exact token for approval.
    // Sending an existing preview still requires its original full binding.
    generation=await renewBeforeRead(user,channel,context);check();
    const session=await accountSession(user,channel,context,generation,true);const proof=await inspectComment(session,row,channel,{thread});check();assertUnblocked(row,{thread});
    const evidence=await inspectExistingReplies(session,row,channel,{allowFacebookUnattributed:channel.platform==='facebook',thread,pendingText:message,inlineReplies:proof?.inlineReplies});check();
    assertChildReply(row,channel,proof,evidence,message);
    row=recordObservation(user,row,channel,evidence,generation,context);const observationKey=isMetaChild(row,channel)?null:observedReplyAcknowledgmentKey(row,channel);
    if(observationKey&&input.observedReplyAcknowledgmentKey!==observationKey)throw fail('EXISTING_REPLY_REQUIRES_CONFIRMATION','SNS에서 이미 보낸 답장이 있어요. 기존 답장을 확인하고 추가 답장 여부를 선택해 주세요.');
    for(const old of store.all(K.previews))if(old.expiresAt<new Date(stamp()-86400000).toISOString())store.remove(K.previews,old.id);
    if(store.all(K.previews).filter(p=>p.createdBy===user.id&&p.expiresAt>now()).length>=100)throw fail('PREVIEW_LIMIT','열려 있는 답장 미리보기가 너무 많아요. 잠시 후 다시 시도해 주세요.',429);
    const previewId=randomUUID(),raw=randomBytes(32).toString('base64url'),idempotencyKey=randomUUID(),at=now(),publicPreview={id:previewId,inboxId:row.id,revision:row.revision,account:{channelId:channel.id,name:channel.displayName||channel.name||channel.handle||channel.id,platform:channel.platform,profile:channel.handle||channel.url||''},comment:{id:row.externalId,text:row.text,author:row.author||'',url:row.url||'',postId:row.nativePostId},text:message,expiresAt:new Date(stamp()+2*MINUTE).toISOString()};
    publicPreview.observedReply=inboxReplyState(row,channel).observedReply;
    if(thread.directParentId)Object.assign(publicPreview,thread);
    const saved={...publicPreview,...thread,createdBy:user.id,createdAt:at,tokenHash:hash(raw),idempotencyKey,generation,sourceHash,observationKey,priorOwnReplyIds:priorOwnReplyIds(row,channel,evidence,thread),sourceAccountId:row.sourceAccountId,deadlineAt:deadlineMs!=null?new Date(deadlineMs).toISOString():null,dedupeKey:hash([channel.platform,row.sourceAccountId,row.externalId,message])};
    store.transaction(()=>{check();assertUnblocked(row,{thread});assertChildReply(row,channel,proof,evidence,message);store.put(K.previews,previewId,saved);});return {preview:publicPreview,confirmationToken:raw,idempotencyKey};
  },context.signal);}
  function finish(attempt,outcome){
    return store.transaction(()=>{const live=store.get(K.attempts,attempt.id);if(!live||!(['preparing','submitting'].includes(live.status)||live.status==='unknown'&&(outcome.status==='sent'||outcome.status==='failed'&&outcome.verifiedAbsent===true)||live.status==='failed'&&live.errorCode==='REPLY_NOT_POSTED'&&outcome.status==='sent'))return live;const next={...live,...outcome,...(outcome.status==='sent'?{verifiedAbsent:false}:{}),leaseUntil:null,updatedAt:now()};store.put(K.attempts,next.id,next);
      if(next.status==='sent'){const row=store.get('socialInbox',next.inboxId);if(row&&hash(fieldsOf(row))===next.sourceHash)store.put('socialInbox',row.id,{...row,outboundSent:true,outboundAttemptId:next.id,outboundSentAt:next.sentAt,revision:row.revision+1,updatedAt:now()});}
      return next;});
  }
  function send(user,input={},context={}){return run(async signal=>{
    context={...context,signal};const saved=store.get(K.previews,text(input.previewId,100,'미리보기 ID',true));if(!saved||saved.createdBy!==user?.id||hash(text(input.confirmationToken,100,'확인 토큰',true))!==saved.tokenHash||input.idempotencyKey!==saved.idempotencyKey)throw fail('CONFIRMATION_REQUIRED','전송할 답장의 최종 미리보기를 다시 확인해 주세요.');
    const {row,channel}=getItem(user,saved.inboxId,context);const prior=store.get(K.attempts,saved.idempotencyKey);if(prior)return {attempt:attemptView(normalizeLease(prior))};
    // GE8: the reply window of the preview (or a tighter one sent now) is checked in every check(), so a Threads container that
    // finishes after the deadline is never published (the check right before threads_publish refuses it).
    const thread=saved.threadTargetId?{threadTargetId:saved.threadTargetId,...(saved.directParentId?{directParentId:saved.directParentId}:{})}:replyThread(row,channel);
    const deadlines=[deadlineOf(input.deadlineAt),deadlineOf(saved.deadlineAt??null)].filter(value=>value!=null),deadlineMs=deadlines.length?Math.min(...deadlines):null;
    const check=()=>{const live=getItem(user,saved.inboxId,context).row;if(saved.expiresAt<=now()||live.revision!==saved.revision||hash(fieldsOf(live))!==saved.sourceHash||!sameThread(live,channel,thread)||binding(channel.id)!==saved.generation)throw fail('PREVIEW_CHANGED','미리보기가 만료됐거나 내용·계정이 바뀌었어요. 미리보기를 다시 확인해 주세요.');const issue=itemIssue(live,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);if(deadlineMs!=null&&stamp()>deadlineMs)throw fail('REPLY_WINDOW_EXPIRED','허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',409);};check();
    if(channel.platform==='threads'&&threadsTextLength(saved.text)>THREADS_MAX_CHARS)throw fail('INVALID_INPUT','Threads 답장은 500자까지 보낼 수 있어요.',400);
    assertMetaUsageAllowed(channel);assertWriteCapacity(channel.id);
    let attempt=store.transaction(()=>{check();const duplicateId=store.get(K.dedupe,saved.dedupeKey)?.attemptId,duplicate=duplicateId?normalizeLease(store.get(K.attempts,duplicateId)):null;if(duplicate&&ACTIVE.has(duplicate.status))return duplicate;assertUnblocked(row,{thread});assertMetaUsageAllowed(channel);assertWriteCapacity(channel.id);
      const value={id:saved.idempotencyKey,inboxId:row.id,channelId:channel.id,platform:channel.platform,sourceAccountId:saved.sourceAccountId,externalId:row.externalId,...thread,parentExternalId:row.parentExternalId||null,nativePostId:row.nativePostId,sourceHash:saved.sourceHash,text:saved.text,priorOwnReplyIds:Array.isArray(saved.priorOwnReplyIds)?saved.priorOwnReplyIds:[],status:'preparing',generation:saved.generation,createdBy:user.id,createdAt:now(),updatedAt:now(),leaseUntil:new Date(stamp()+2*MINUTE).toISOString(),retryable:false};store.put(K.attempts,value.id,value);store.put(K.dedupe,saved.dedupeKey,{id:saved.dedupeKey,attemptId:value.id});return value;});
    if(attempt.id!==saved.idempotencyKey)return {attempt:attemptView(attempt)};
    try{
      const session=await accountSession(user,channel,context,saved.generation,true);const proof=await inspectComment(session,row,channel,{thread});check();
      const evidence=await inspectExistingReplies(session,row,channel,{allowFacebookUnattributed:channel.platform==='facebook',thread,pendingText:saved.text,inlineReplies:proof?.inlineReplies});check();const observed=recordObservation(user,row,channel,evidence,saved.generation,context);
      if(!isMetaChild(row,channel)&&observedReplyAcknowledgmentKey(observed,channel)!==(saved.observationKey??null))throw fail('REPLY_HISTORY_CHANGED','미리보기 뒤 SNS의 답장 내역이 달라졌어요. 기존 답장을 확인하고 새로 미리보기를 만들어 주세요.');
      check();
      store.transaction(()=>{check();if(isMetaChild(row,channel))assertNotDeleting(row,channel,{thread});assertChildReply(row,channel,proof,evidence,saved.text);const live=store.get(K.attempts,attempt.id);if(live.status!=='preparing')throw fail('ALREADY_SUBMITTED','이미 처리 중인 답장이에요.');assertMetaUsageAllowed(channel);assertWriteCapacity(channel.id);attempt={...live,status:'submitting',submittedAt:now(),priorOwnReplyIds:[...new Set([...priorOwnReplyIds(observed,channel,evidence,thread),...(live.priorOwnReplyIds||[])])].slice(0,channel.platform==='facebook'&&row.parentExternalId?undefined:500),leaseUntil:new Date(stamp()+2*MINUTE).toISOString()};store.put(K.attempts,attempt.id,attempt);});
      if(session.threads){
        // Step 1 creates the reply container. Nothing is public before threads_publish, so every failure here (network
        // and 5xx included) is a safe, retryable failure: there is no creationId to publish.
        let created;
        try{created=await session.api(session.account.id+'/threads',{media_type:'TEXT',text:saved.text,reply_to_id:row.externalId},'POST');}
        catch(error){const safe=error.replySafe?error:fail('REPLY_CONTAINER_FAILED','Threads 답장을 준비하지 못했어요.',502);throw fail(safe.code,safe.uncertain?'Threads 답장을 준비하는 단계에서 응답을 받지 못했어요. 게시 전 단계라 올라가지 않았으니 다시 보낼 수 있어요.':safe.message,safe.status||502,{uncertain:false,...(safe.missingScopes?{missingScopes:safe.missingScopes}:{})});}
        if(!id(created?.id))throw fail('REPLY_CONTAINER_FAILED','Threads 답장 컨테이너 ID를 받지 못했어요. 게시 전 단계라 올라가지 않았으니 다시 보낼 수 있어요.',502,{uncertain:false});
        // GB4 / GA7 (R3): the container is published only once Threads reports it FINISHED (up to 7 reads over 30 seconds). Still nothing is public, so
        // ERROR / EXPIRED or a container still IN_PROGRESS ends the send as a plain failure without threads_publish.
        // A container already PUBLISHED keeps its id on the attempt, so recheck settles it from the container (never as unsent).
        await waitForThreadsContainer(session,created.id,context.signal,()=>store.transaction(()=>{const live=store.get(K.attempts,attempt.id);if(live?.status==='submitting'){attempt={...live,creationId:created.id,updatedAt:now()};store.put(K.attempts,attempt.id,attempt);}}));check();
        // GB5: the original comment is read again on Threads right before publishing: an edit or hide during step 1 stops here.
        await inspectThreadsComment(session,row,channel);check();
        // Write-ahead: the container id is saved before publishing, so an unknown publish is settled from the container's
        // status by recheck and is never published twice.
        // The original comment (revision, text hash), the preview's expiry, the connection and the grants are checked again
        // after step 1 and right before step 2: nothing is public yet, so a change ends the send as a plain failure.
        check();
        store.transaction(()=>{check();const live=store.get(K.attempts,attempt.id);if(live?.status!=='submitting')throw fail('ALREADY_SUBMITTED','이미 처리 중인 답장이에요.');attempt={...live,creationId:created.id,phase:'publishing',updatedAt:now()};store.put(K.attempts,attempt.id,attempt);});
        // Step 2 publishes. A network error, a 5xx or an answer without a valid id leaves the result unknown.
        // A plain 4xx refusal of threads_publish is a publish failure, not a missing comment.
        let published;try{published=await session.api(session.account.id+'/threads_publish',{creation_id:created.id},'POST');}
        catch(error){if(error.code==='COMMENT_UNAVAILABLE')throw fail('REPLY_PUBLISH_FAILED','Threads 답장을 게시하지 못했어요. 잠시 후 다시 확인해 주세요.',409,{uncertain:false});throw error;}
        if(!id(published?.id))throw fail('REPLY_RESULT_UNKNOWN','Threads 게시 결과 ID를 받지 못했어요.',502,{uncertain:true});
        attempt=finish(attempt,{status:'sent',remoteReplyId:published.id,phase:'published',sentAt:now(),observedAt:now(),retryable:false,message:'Threads가 답장을 게시했다고 응답했어요.',errorCode:null});
        if(attempt.status==='sent')setThreadsWriteStatus(channel,session.token,'verified',{published:true});
      }else{
      const youtube=channel.platform==='youtube',result=youtube?await session.api('comments',{part:'snippet'},'POST',{snippet:{parentId:row.externalId,textOriginal:saved.text}}):await session.api(attemptTarget(attempt)+(channel.platform==='instagram'?'/replies':'/comments'),{message:saved.text},'POST');if(!(youtube?ids('youtube').comment(result?.id):id(result?.id)))throw fail('REPLY_RESULT_UNKNOWN','답장 접수 ID를 받지 못했어요.',502,{uncertain:true});
      attempt=attempt.directParentId?await confirmFacebookLanding(session,channel,attempt,result.id,proof)
        :finish(attempt,{status:'sent',remoteReplyId:result.id,sentAt:now(),observedAt:now(),retryable:false,message:'SNS가 답장을 등록했다고 응답했어요.',errorCode:null});
      }
    }catch(error){
      // B1 / GB1 / B2 / GB2: pre-submission throttle or local cooldown/budget refusals clean up the preparing attempt and rethrow 429 preAttempt.
      if(attempt.status==='preparing'&&error?.replySafe===true&&(error.code==='META_USAGE_THROTTLED'||error.localCooldown===true||error.localBudgetLimit===true)){
        store.transaction(()=>{const live=store.get(K.attempts,attempt.id);if(live?.status==='preparing')store.remove(K.attempts,attempt.id);const dedupe=store.get(K.dedupe,saved.dedupeKey);if(dedupe?.attemptId===attempt.id)store.remove(K.dedupe,saved.dedupeKey);});
        error.preAttempt=true;throw error;
      }
      const safe=error.replySafe?error:fail('REPLY_FAILED','답장 요청을 처리하지 못했어요. 계정과 권한을 확인해 주세요.',502),uncertain=attempt.status==='submitting'&&(safe.uncertain===true||!error.replySafe);attempt=finish(attempt,{status:uncertain?'unknown':'failed',retryable:!uncertain,errorCode:uncertain?'REPLY_RESULT_UNKNOWN':safe.code,message:uncertain?'전송됐는지 알 수 없어요. SNS에서 답장이 올라갔는지 확인하기 전까지 다시 보내지 않아요.':safe.message});
    }
    actor(user,channel.id,context);const metaThrottle=metaThrottleSummary(channel);return {attempt:attemptView(attempt),...(metaThrottle?{metaThrottle}:{})};
  },context.signal);}
  // One-step send for a final text the caller already confirmed: the same actor, revision, item, binding, existing-reply
  // acknowledgment, dedupe and lease rules as preview + send, without the preview round trip. Account and post-ownership
  // reads are cached in memory (useCache) and an Instagram original plus its first replies come from a single GET, so a warm
  // Instagram reply costs one GET and one POST. The attempt row is the same socialReplyAttempts shape (recheck/reconcile).
  // The hourly write limit is checked before an attempt is saved, so a full hour answers 429 instead of a failed attempt.
  function assertWriteCapacity(channelId){const row=store.get(K.writes,channelId)||{},readRow=store.get(K.budget,channelId)||{},times=(row.times||[]).filter(at=>at>stamp()-HOUR);if(row.retryAt>stamp()||readRow.retryAt>stamp())throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,preAttempt:true,localCooldown:true});if(times.length>=hourlyLimitFor(channelId,true))throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true,preAttempt:true,localBudgetLimit:true,budgetScope:'write'});}
  // deadlineAt (optional ISO time): the caller's reply window closes then. It is checked in every check() (before the remote
  // GETs, after them, and in the submitting transaction right before the POST), so a slow verification never posts late.
  // Every refusal before the attempt is saved carries preAttempt: no POST was made and no attempt record exists.
  const ISO_TIME=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  function deadlineOf(value){if(value==null)return null;const ms=typeof value==='string'&&ISO_TIME.test(value)?Date.parse(value):NaN;if(!Number.isFinite(ms))throw fail('INVALID_DEADLINE','답장 마감 시각을 확인해 주세요.',400);return ms;}
  function quickSend(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let {row,channel}=getItem(user,input.inboxId,context);
    if(row.parentExternalId&&!isMetaThrottledPlatform(channel.platform))throw fail('NESTED_REPLY_UNSUPPORTED','이 채널에서는 원댓글에만 답장할 수 있어요.',409,{preAttempt:true});
    if(channel.platform==='threads')throw fail('QUICK_REPLY_UNSUPPORTED','Threads 답장은 미리보기 확인 후 전송해 주세요.',409,{preAttempt:true});
    const deadlineMs=deadlineOf(input.deadlineAt);
    const idempotencyKey=input.idempotencyKey==null?randomUUID():text(input.idempotencyKey,100,'요청 키',true),owned=a=>a.createdBy===user.id&&a.inboxId===row.id&&a.channelId===channel.id;
    const prior=store.get(K.attempts,idempotencyKey);if(prior){if(!owned(prior))throw fail('CONFIRMATION_REQUIRED','이 요청 키는 다른 답장 기록에 쓰였어요. 새 요청으로 다시 보내 주세요.');return {attempt:attemptView(normalizeLease(prior))};}
    if(input.revision!==row.revision)throw fail('COMMENT_CHANGED','댓글이 바뀌었어요. 새로고침해 주세요.');
    const issue=itemIssue(row,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);const thread=replyThread(row,channel);assertUnblocked(row,{thread});assertMetaUsageAllowed(channel);const message=text(input.text,2000,'최종 답장',true),sourceHash=hash(fieldsOf(row));
    let created=false,attempt,evidence,session,proof;
    try{
    const generation=await renewBeforeRead(user,channel,context);
    const check=()=>{const live=getItem(user,row.id,context).row;if(live.revision!==row.revision||hash(fieldsOf(live))!==sourceHash||!sameThread(live,channel,thread)||binding(channel.id)!==generation)throw fail('PREVIEW_CHANGED','댓글·담당·계정 중 바뀐 것이 있어요. 새로고침한 뒤 다시 보내 주세요.');const issue=itemIssue(live,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);if(deadlineMs!=null&&stamp()>deadlineMs)throw fail('REPLY_WINDOW_EXPIRED','허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',409);};check();
    session=await accountSession(user,channel,context,generation,true,{useCache:true});
    if(channel.platform==='instagram'&&!row.parentExternalId){const quick=await inspectInstagramQuick(session,row,channel);check();evidence=quick.evidence||await inspectExistingReplies(session,row,channel);}
    else{proof=await inspectComment(session,row,channel,{useCache:true,thread});check();evidence=await inspectExistingReplies(session,row,channel,{allowFacebookUnattributed:channel.platform==='facebook',thread,pendingText:message,inlineReplies:proof?.inlineReplies});}
    check();row=recordObservation(user,row,channel,evidence,generation,context);const observationKey=isMetaChild(row,channel)?null:observedReplyAcknowledgmentKey(row,channel);
    if(observationKey&&input.observedReplyAcknowledgmentKey!==observationKey)throw fail('EXISTING_REPLY_REQUIRES_CONFIRMATION','SNS에서 이미 보낸 답장이 있어요. 기존 답장을 확인하고 추가 답장 여부를 선택해 주세요.');
    const dedupeKey=hash([channel.platform,row.sourceAccountId,row.externalId,message]);
    attempt=store.transaction(()=>{check();const raced=store.get(K.attempts,idempotencyKey);if(raced){if(!owned(raced))throw fail('CONFIRMATION_REQUIRED','이 요청 키는 다른 답장 기록에 쓰였어요. 새 요청으로 다시 보내 주세요.');return normalizeLease(raced);}
      const duplicateId=store.get(K.dedupe,dedupeKey)?.attemptId,duplicate=duplicateId?normalizeLease(store.get(K.attempts,duplicateId)):null;if(duplicate&&ACTIVE.has(duplicate.status))return duplicate;assertUnblocked(row,{thread});assertChildReply(row,channel,proof,evidence,message);assertMetaUsageAllowed(channel);assertWriteCapacity(channel.id);
      const at=now(),value={id:idempotencyKey,inboxId:row.id,channelId:channel.id,platform:channel.platform,sourceAccountId:row.sourceAccountId,externalId:row.externalId,...thread,parentExternalId:row.parentExternalId||null,nativePostId:row.nativePostId,sourceHash,text:message,priorOwnReplyIds:priorOwnReplyIds(row,channel,evidence,thread),status:'preparing',generation,createdBy:user.id,createdAt:at,updatedAt:at,leaseUntil:new Date(stamp()+2*MINUTE).toISOString(),retryable:false,quick:true};
      const submitting={...value,status:'submitting',submittedAt:at};store.put(K.attempts,value.id,submitting);store.put(K.dedupe,dedupeKey,{id:dedupeKey,attemptId:value.id});created=true;return submitting;});
    }catch(error){const raced=store.get(K.attempts,idempotencyKey);if(raced&&owned(raced)){actor(user,channel.id,context);return {attempt:attemptView(normalizeLease(raced))};}if(error?.replySafe===true&&!created)error.preAttempt=true;throw error;}
    if(!created)return {attempt:attemptView(attempt)};
    try{
      const youtube=channel.platform==='youtube',result=youtube?await session.api('comments',{part:'snippet'},'POST',{snippet:{parentId:row.externalId,textOriginal:message}}):await session.api(attemptTarget(attempt)+(channel.platform==='instagram'?'/replies':'/comments'),{message},'POST');if(!(youtube?ids('youtube').comment(result?.id):id(result?.id)))throw fail('REPLY_RESULT_UNKNOWN','답장 접수 ID를 받지 못했어요.',502,{uncertain:true});
      attempt=attempt.directParentId?await confirmFacebookLanding(session,channel,attempt,result.id,proof)
        :finish(attempt,{status:'sent',remoteReplyId:result.id,sentAt:now(),observedAt:now(),retryable:false,message:'SNS가 답장을 등록했다고 응답했어요.',errorCode:null});
    }catch(error){const safe=error.replySafe?error:fail('REPLY_FAILED','답장 요청을 처리하지 못했어요. 계정과 권한을 확인해 주세요.',502),uncertain=safe.uncertain===true||!error.replySafe;attempt=finish(attempt,{status:uncertain?'unknown':'failed',retryable:!uncertain,errorCode:uncertain?'REPLY_RESULT_UNKNOWN':safe.code,message:uncertain?'전송됐는지 알 수 없어요. SNS에서 답장이 올라갔는지 확인하기 전까지 다시 보내지 않아요.':safe.message});}
    actor(user,channel.id,context);const metaThrottle=metaThrottleSummary(channel);return {attempt:attemptView(attempt),...(metaThrottle?{metaThrottle}:{})};
  },context.signal);}
  // A hidden or private own reply with the exact text was still posted; it proves the send and is marked as hidden.
  const hiddenOnPlatform=remote=>remote?.hidden===true||remote?.is_hidden===true||remote?.is_private===true;
  async function confirmFacebookLanding(session,channel,attempt,remoteReplyId,proof){
    // POST 접수 뒤의 조회 실패는 미발송이 아니다. ID를 남기고 같은 건의 재전송을 막는다.
    let remote,sentAt;
    try{
      remote=await session.api(remoteReplyId,{fields:replyFields(channel)});
      sentAt=replyProof(remote,remoteReplyId,attempt,session,channel,proof);
    }catch{
      return finish(attempt,{status:'unknown',remoteReplyId,retryable:false,errorCode:'REPLY_RESULT_UNKNOWN',
        message:'Facebook이 답장을 접수했지만 어느 댓글에 올라갔는지 확인하지 못했어요. 다시 확인해 주세요.'});
    }
    return finish(attempt,{status:'sent',remoteReplyId,sentAt,observedAt:now(),hiddenOnPlatform:hiddenOnPlatform(remote),
      retryable:false,message:'Facebook에서 원댓글에 달린 답장을 확인했어요.',errorCode:null});
  }
  function replyProof(remote,replyId,attempt,session,channel,originalProof){
    if(!remote||remote.id!==replyId||attempt.priorOwnReplyIds?.includes(replyId)||attempt.directParentId&&attempt.remoteReplyId&&attempt.remoteReplyId!==replyId)throw fail('REPLY_PROOF_MISMATCH','이번 요청으로 새로 작성된 답글인지 확인할 수 없어요.');
    const ig=channel.platform==='instagram',parent=ig?remote.parent_id:remote.parent?.id,body=ig?remote.text:remote.message,postId=ig?remote.media?.id:remote.object?.id;
    const authors=(ig?[remote.user?.id,remote.from?.id]:[remote.from?.id]).filter(Boolean);
    const owned=authors.length>0&&authors.every(owner=>owner===session.account.id||ig&&owner===session.account.appScopedId);
    const postMatches=postId===attempt.nativePostId||!ig&&remote.object==null&&originalProof?.comment?.id===attempt.externalId&&originalProof.verifiedPostId===attempt.nativePostId&&originalProof.verifiedAccountId===session.account.id;
    if(parent!==attemptTarget(attempt)||!owned||!sameText(body,attempt.text)||!postMatches)throw fail('REPLY_PROOF_MISMATCH','SNS 답장의 계정·원댓글·게시물·최종 문구가 전송 기록과 맞지 않아요.');
    const timestamp=ig?remote.timestamp:remote.created_time,sentMs=Date.parse(timestamp);
    if(!Number.isFinite(sentMs)||!(sentMs>=Date.parse(attempt.createdAt)-5*MINUTE))throw fail('REPLY_PROOF_MISMATCH','이번 전송 요청의 작성 시각을 확인할 수 없어요.');
    return new Date(sentMs).toISOString();
  }
  function reconcile(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let attempt=normalizeLease(store.get(K.attempts,text(input.attemptId,100,'답장 기록 ID',true)));if(!attempt)throw fail('REPLY_NOT_FOUND','답장 전송 기록을 찾을 수 없어요.',404);
    const {row,channel}=getItem(user,attempt.inboxId,context),replyId=ids(channel.platform).comment(input.remoteReplyId);if(!replyId)throw fail('INVALID_REPLY_ID','SNS에서 확인한 답장 번호를 넣어 주세요.',400);
    if(attempt.status==='sent'&&attempt.remoteReplyId===replyId)return {attempt:attemptView(attempt)};
    if(store.view(K.attempts).some(other=>other.id!==attempt.id&&other.remoteReplyId===replyId))throw fail('REPLY_ALREADY_RECORDED','이 답장 ID는 다른 전송 기록에 이미 연결돼 있어요.',409);if(attempt.status!=='unknown')throw fail('RECONCILE_NOT_NEEDED','전송 여부를 모르는 답장만 SNS 답장 ID로 확인할 수 있어요.');
    const generation=await renewBeforeRead(user,channel,context),check=()=>{const current=getItem(user,row.id,context).row;if(binding(channel.id)!==generation||channel.platform!==attempt.platform||current.externalId!==attempt.externalId||!sameThread(current,channel,attempt)||current.nativePostId!==attempt.nativePostId||current.sourceAccountId!==attempt.sourceAccountId||current.source!=='api:'+channel.platform)throw fail('CONNECTION_CHANGED','원댓글이나 발신 계정이 바뀌었어요.');};check();
    // Threads reconcile only reads (GET), so a write grant revoked since the send never blocks it.
    const session=await accountSession(user,channel,context,generation,channel.platform!=='threads');
    // GB2: a Threads reply id is linked only when this attempt's container was PUBLISHED. Without a container
    // (threads_publish never called) or with an ERROR / EXPIRED one, the attempt was not posted and no id is linked.
    if(session.threads){
      const settled=attempt.creationId?await threadsContainerGate(user,session,attempt,check):(check(),settleThreadsNotPosted(user,attempt,null,NO_CONTAINER_MESSAGE));
      if(settled)throw fail('REPLY_NOT_POSTED','이 Threads 답장은 게시되지 않아 답장 ID를 연결할 수 없어요. 미리보기부터 다시 보낼 수 있어요.',409,{attempt:attemptView(settled)});
    }
    const originalProof=await inspectComment(session,row,channel,{allowReadOnly:true,thread:attempt});
    let remote,sentAt;if(session.youtube){const found=await session.api('comments',{part:'snippet',id:replyId,textFormat:'plainText'});check();remote=Array.isArray(found?.items)&&found.items.length===1?found.items[0]:null;sentAt=youtubeReplyProof(remote,replyId,attempt,channel);}
    else if(session.threads){remote=await session.api(replyId,{fields:replyFields(channel)});check();sentAt=threadsReplyProof(remote,replyId,attempt);}
    else{remote=await session.api(replyId,{fields:replyFields(channel)});check();sentAt=replyProof(remote,replyId,attempt,session,channel,originalProof);}
    const hidden=session.youtube?typeof remote.snippet?.moderationStatus==='string'&&remote.snippet.moderationStatus!=='published':session.threads?!threadsVisible(remote.hide_status):hiddenOnPlatform(remote);check();attempt=finish(attempt,{status:'sent',remoteReplyId:replyId,sentAt,hiddenOnPlatform:hidden,observedAt:now(),reconciledBy:user.id,reconciledAt:now(),retryable:false,message:'SNS에서 원댓글·발신 계정·답장 내용을 조회해 확인했어요.'+(hidden?' 다만 SNS에서 숨김 상태라 다른 사람에게는 보이지 않을 수 있어요.':''),errorCode:null});if(attempt.status!=='sent'||attempt.remoteReplyId!==replyId)throw fail('RECONCILE_CONFLICT','그사이 이 답장 기록이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409);if(session.threads)setThreadsWriteStatus(channel,session.token,'verified');return {attempt:attemptView(attempt)};
  },context.signal);}
  // An unknown result clears only from a fresh read of the original comment's replies: an own-account reply
  // with the exact text proves it was sent, and no own-account reply since the attempt proves it was not posted.
// Own replies recorded before the send (attempt.priorOwnReplyIds) are never evidence for this attempt.
  // Anything else (another own reply, a hidden one, too many) stays unknown for the reply-ID check above.
  function recheck(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let attempt=normalizeLease(store.get(K.attempts,text(input.attemptId,100,'답장 기록 ID',true)));if(!attempt)throw fail('REPLY_NOT_FOUND','답장 전송 기록을 찾을 수 없어요.',404);
    const {row,channel}=getItem(user,attempt.inboxId,context);if(attempt.status!=='unknown')throw fail('RECHECK_NOT_NEEDED','전송 여부를 모르는 답장만 SNS에서 다시 확인할 수 있어요.');
    const settledAt=Date.parse(attempt.submittedAt||attempt.createdAt)+SETTLE;if(!(settledAt<=stamp()))throw fail('RECHECK_TOO_EARLY','보낸 뒤 10분이 지나야 SNS에서 다시 확인할 수 있어요. SNS에 늦게 반영될 수 있어서예요.',409,{retryAt:Number.isFinite(settledAt)?new Date(settledAt).toISOString():null});
    const generation=await renewBeforeRead(user,channel,context),check=()=>{const current=getItem(user,row.id,context).row;if(binding(channel.id)!==generation||channel.platform!==attempt.platform||current.externalId!==attempt.externalId||!sameThread(current,channel,attempt)||current.nativePostId!==attempt.nativePostId||current.sourceAccountId!==attempt.sourceAccountId||current.source!=='api:'+channel.platform)throw fail('CONNECTION_CHANGED','원댓글이나 발신 계정이 바뀌었어요.');};check();
    const session=await accountSession(user,channel,context,generation,channel.platform!=='threads');
    // GB3 / GB6: a Threads attempt is settled from its container before the comment is read, so a hidden or deleted
    // comment never blocks it. Without a creationId threads_publish was never called: the attempt was not posted.
    if(session.threads){
      if(!attempt.creationId){check();attempt=settleThreadsNotPosted(user,attempt,null,NO_CONTAINER_MESSAGE);return {attempt:attemptView(attempt)};}
      return recheckThreadsContainer(user,session,row,channel,attempt,check);
    }
    const originalProof=await inspectComment(session,row,channel,{allowReadOnly:true,thread:attempt});check();
    const evidence=await inspectExistingReplies(session,row,channel,{allowFacebookUnattributed:channel.platform==='facebook',attempt,inlineReplies:originalProof?.inlineReplies});check();
    const floor=Date.parse(attempt.createdAt)-5*MINUTE,prior=new Set(Array.isArray(attempt.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]),candidates=[...new Map(evidence.ownReplies.filter(reply=>!prior.has(reply.id)&&(!reply.at||Date.parse(reply.at)>=floor)).map(reply=>[reply.id,reply])).values()];
    if(candidates.length>5)throw fail('RECHECK_AMBIGUOUS','이 계정이 그 뒤 단 답장이 많아 자동으로 가릴 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    // Every candidate is checked: two replies with the same wording (an automatic send whose answer was lost and a manual
    // one) cannot be told apart, so only a single match settles the attempt.
    const matchedById=new Map();let unreadableCandidate=false;
    for(const candidate of candidates){const remote=session.youtube||session.threads?candidate.remote:await session.api(candidate.id,{fields:replyFields(channel)});check();
      // An own reply after the send whose textOriginal is missing could be this attempt's reply: its wording cannot be read.
      if(session.youtube&&typeof remote?.snippet?.textOriginal!=='string'||session.threads&&typeof remote?.text!=='string')unreadableCandidate=true;let sentAt;try{sentAt=session.youtube?youtubeReplyProof(remote,candidate.id,attempt,channel):session.threads?threadsReplyProof(remote,candidate.id,attempt):replyProof(remote,candidate.id,attempt,session,channel,originalProof);}catch(error){if(error.code==='REPLY_PROOF_MISMATCH')continue;throw error;}if(!matchedById.has(candidate.id))matchedById.set(candidate.id,{candidate,remote,sentAt});}
    const matched=[...matchedById.values()];
    if(matched.length>1)throw fail('RECHECK_AMBIGUOUS','같은 문구의 답장이 여럿 확인돼 어느 답장인지 자동으로 가릴 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    // A reply whose author channel id could not be read (evidence incomplete) may be this attempt's real reply, so a single
    // match among the readable ones (possibly a manual reply with the same wording) does not settle the attempt.
    if(matched.length===1&&evidence.complete!==true)throw fail('RECHECK_AMBIGUOUS','작성 채널을 확인할 수 없는 답글이 함께 있어 어느 답장이 이번 전송인지 자동으로 가릴 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    // An own reply whose wording could not be read (textOriginal missing) may be the real one next to a manual twin.
    if(matched.length===1&&unreadableCandidate)throw fail('RECHECK_AMBIGUOUS','문구를 읽을 수 없는 이 채널의 답글이 함께 있어 어느 답장이 이번 전송인지 자동으로 가릴 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    if(matched.length===1){const {candidate,remote,sentAt}=matched[0];
      const hidden=session.youtube||session.threads?candidate.hidden===true:hiddenOnPlatform(remote);check();attempt=finish(attempt,{status:'sent',remoteReplyId:candidate.id,sentAt,hiddenOnPlatform:hidden,observedAt:now(),reconciledBy:user.id,reconciledAt:now(),retryable:false,message:'SNS에서 원댓글의 답글을 다시 읽어 이 답장이 올라간 것을 확인했어요.'+(hidden?' 다만 SNS에서 숨김 상태라 다른 사람에게는 보이지 않을 수 있어요.':''),errorCode:null});return {attempt:attemptView(attempt)};}
    if(attempt.directParentId&&attempt.remoteReplyId)throw fail('RECHECK_AMBIGUOUS','Facebook이 접수한 답장 번호와 원댓글을 대조하지 못했어요. SNS에서 확인해 주세요.');
    if(candidates.length)throw fail('RECHECK_AMBIGUOUS','이 계정이 그 뒤 단 답장이 있지만 이번 문구와 같은지 가릴 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    if(evidence.complete!==true)throw fail('RECHECK_INCOMPLETE','작성 채널을 확인할 수 없는 답글이 있어 이 답장이 올라가지 않았다고 확정할 수 없어요. SNS에서 확인한 답장 ID로 확인해 주세요.');
    check();attempt=finish(attempt,{status:'failed',verifiedAbsent:true,errorCode:'REPLY_NOT_POSTED',retryable:true,observedAt:now(),checkedBy:user.id,checkedAt:now(),message:'SNS에서 원댓글의 답글을 다시 읽어 보니 이 답장은 올라가지 않았어요. 미리보기부터 다시 보낼 수 있어요.'});return {attempt:attemptView(attempt)};
  },context.signal);}
  // Threads unknown publish with a saved container id: the container's own status is the first evidence.
  // ERROR / EXPIRED: it can never be published, so the reply was not posted. IN_PROGRESS / FINISHED: not published yet,
  // the attempt stays unknown (a new container would risk a duplicate). PUBLISHED: the public reply must be found among
  // this account's replies to the comment (exact wording, not recorded before the send) or the attempt stays unknown.
  async function recheckThreadsContainer(user,session,row,channel,attempt,check){
    const settled=await threadsContainerGate(user,session,attempt,check);if(settled)return {attempt:attemptView(settled)};
    await inspectComment(session,row,channel,{allowReadOnly:true});check();
    const evidence=await inspectThreadsReplies(session,row,channel,attempt);check();
    const prior=new Set(Array.isArray(attempt.priorOwnReplyIds)?attempt.priorOwnReplyIds:[]),matched=[],floor=Date.parse(attempt.createdAt)-5*MINUTE;let unreadableCandidate=false;
    // GB9: a non-text reply (SYNK only publishes TEXT) or one clearly older than the attempt can never be this attempt's reply.
    const possible=reply=>{const media=reply.remote?.media_type;return !(typeof media==='string'&&!['TEXT','TEXT_POST'].includes(media))&&!(reply.at&&Date.parse(reply.at)<floor);};
    for(const reply of evidence.ownReplies){if(prior.has(reply.id)||matched.some(item=>item.reply.id===reply.id))continue;if(typeof reply.remote?.text!=='string'&&possible(reply))unreadableCandidate=true;try{matched.push({reply,sentAt:threadsReplyProof(reply.remote,reply.id,attempt)});}catch(error){if(error.code!=='REPLY_PROOF_MISMATCH')throw error;}}
    // The same safety rules as recheck: a reply whose author could not be told (evidence incomplete) or an own reply whose
    // wording cannot be read may be the real one next to a manual reply with the same wording, so neither settles it.
    if(evidence.complete!==true)throw fail('RECHECK_AMBIGUOUS','작성 계정을 확인할 수 없는 답글이 함께 있어 어느 답장이 이번 전송인지 자동으로 가릴 수 없어요. Threads에서 확인한 답장 ID로 확인해 주세요.');
    if(unreadableCandidate)throw fail('RECHECK_AMBIGUOUS','문구를 읽을 수 없는 이 계정의 답글이 함께 있어 어느 답장이 이번 전송인지 자동으로 가릴 수 없어요. Threads에서 확인한 답장 ID로 확인해 주세요.');
    if(matched.length!==1)throw fail('RECHECK_AMBIGUOUS',matched.length?'같은 문구의 Threads 답장이 여럿 있어 어느 답장인지 자동으로 가릴 수 없어요. Threads에서 확인한 답장 ID로 확인해 주세요.':'Threads는 게시됐다고 하지만 이 원댓글에서 같은 문구의 답장을 아직 찾지 못했어요. 잠시 후 다시 확인하거나 답장 ID로 확인해 주세요.');
    const {reply,sentAt}=matched[0];check();
    attempt=finish(attempt,{status:'sent',remoteReplyId:reply.id,sentAt,containerStatus:'PUBLISHED',hiddenOnPlatform:reply.hidden===true,observedAt:now(),reconciledBy:user.id,reconciledAt:now(),retryable:false,message:'Threads 컨테이너가 게시됐고, 원댓글의 답글에서 이 답장을 확인했어요.'+(reply.hidden?' 다만 숨김 상태라 다른 사람에게는 보이지 않을 수 있어요.':''),errorCode:null});
    if(attempt.status==='sent')setThreadsWriteStatus(channel,session.token,'verified');
    return {attempt:attemptView(attempt)};
  }
  // Spam deletion. Never the sending account's own comment or reply, never a comment already deleted, never one that already
  // has a reply (sent from here or seen on the platform) and never a needs_human comment: those are always handled on the SNS
  // itself (GC1, there is no request option that lifts them). Another person's nested spam reply (parentExternalId) can be deleted.
  // GC2: rejecting a YouTube original hides every reply under it, so an original with a collected needs_human reply or a reply
  // of this channel is protected too. children (workspace only) is a precomputed list of the original's collected replies.
  function youtubeChildren(row,channel){return store.view('socialInbox').filter(child=>child.channelId===channel.id&&child.source==='api:youtube'&&child.sourceAccountId===row.sourceAccountId&&child.parentExternalId===row.externalId);}
  function deleteItemIssue(row,channel,credentials,{children=null}={}){
    if(channel.platform==='threads')return ['UNSUPPORTED_PLATFORM','Threads 댓글은 여기서 삭제하지 않고 SNS에서 직접 숨기거나 처리해 주세요.'];
    const issue=localIssue(channel,credentials,true);if(issue)return issue;
    if(row.source!=='api:'+channel.platform||row.kind!=='comment'||!row.importedAt)return ['MANUAL_ITEM','자동 수집한 SNS 댓글만 여기서 삭제할 수 있어요. 직접 기록한 문의와 메시지는 SNS에서 처리해 주세요.'];
    const remote=ids(channel.platform);if(!remote.comment(row.externalId)||!remote.post(row.nativePostId)||!remote.account(row.sourceAccountId)||row.sourceAccountId!==channel.externalId)return ['ACCOUNT_MISMATCH','댓글과 계정의 ID가 맞지 않아요. 댓글을 다시 수집해 주세요.'];
    if(row.isOwnComment===true||row.isAccountReply===true||row.authorExternalId&&row.authorExternalId===channel.externalId||row.metaAccountReply?.confirmed===true||row.metaAccountReply&&typeof row.metaAccountReply==='object')return ['OWN_COMMENT_PROTECTED','내 계정이 쓴 댓글·답글은 삭제하지 않아요.'];
    if(row.deleted===true)return ['ALREADY_DELETED','이미 삭제한 댓글이에요.'];
    if(row.outboundSent===true||Number(row.externalReplyEvidence?.replyCount)>0)return ['ALREADY_ANSWERED_PROTECTED','이미 답장한 댓글은 삭제하지 않아요. SNS에서 직접 확인해 주세요.'];
    // A comment the triage marked for a person (needs_human: complaint, legal, safety) is never deleted here.
    if(row.autoTriage?.state==='needs_human')return ['RISK_PROTECTED','사람이 확인해야 하는 댓글은 삭제하지 않아요. SNS에서 직접 확인해 주세요.'];
    if(channel.platform==='youtube'&&!row.parentExternalId){
      const list=children??youtubeChildren(row,channel);
      if(list.some(child=>child.autoTriage?.state==='needs_human'))return ['RISK_PROTECTED','사람이 확인해야 하는 답글이 달린 원댓글은 삭제하지 않아요. YouTube에서 직접 확인해 주세요.'];
      if(list.some(child=>child.isOwnComment===true||child.isAccountReply===true||child.authorExternalId&&child.authorExternalId===channel.externalId||child.metaAccountReply?.confirmed===true||child.metaAccountReply&&typeof child.metaAccountReply==='object'))return ['ALREADY_ANSWERED_PROTECTED','이 채널이 이미 답장한 답글이 달린 원댓글은 삭제하지 않아요. YouTube에서 직접 확인해 주세요.'];
    }
    return null;
  }
  // Remote proof before a deletion: the comment still exists with the collected text and structure, its author is readable and
  // is not the sending account, and the post belongs to the account. Only an HTTP 404 on the comment's own read (YouTube
  // commentNotFound, Meta 404) throws COMMENT_UNAVAILABLE with commentGone. An empty YouTube list (also answered for a comment
  // held for review), Meta 400 code 100 / subcode 33 (also answered without read permission), a failed post read or a
  // permission error (code 10 and the like) never counts as "already deleted": they throw commentGone false.
  async function inspectCommentForDelete(session,row,channel){
    const own=()=>fail('OWN_COMMENT_PROTECTED','내 계정이 쓴 댓글·답글은 삭제하지 않아요.',409),mismatch=(same=false)=>fail('COMMENT_MISMATCH','댓글이 달린 게시물이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.',409,same?{sameCommentId:true}:{}),changed=()=>fail('COMMENT_CHANGED','댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 확인해 주세요.');
    const gone=platform=>fail('COMMENT_UNAVAILABLE',platform+'에서 이미 삭제된 댓글이에요.',409,{commentGone:true});
    const unreadable=()=>fail('COMMENT_UNAVAILABLE','댓글 상태를 이 계정 권한으로 확인하지 못해 삭제하지 않았어요. 권한을 확인하거나 SNS에서 직접 확인해 주세요.',409,{commentGone:false});
    if(session.youtube){
      // GC5 / GC1: comments.list(id) has no snippet.videoId, so an original is read through commentThreads (topLevelComment.id
      // + videoId must match). If commentThreads returns 404 (thread id differs), comments.list verifies whether the comment itself
      // is actually gone before reporting commentGone.
      const listed=async(resource,params,notFound)=>{
        let found;try{found=await session.api(resource,{part:'snippet',textFormat:'plainText',...params});}catch(error){if(error.code==='COMMENT_UNAVAILABLE'){if(error.httpStatus===404){notFound();return [];}throw unreadable();}throw error;}
        const items=found?.items;if(!Array.isArray(items)||items.length>1)throw fail('COMMENT_PROOF_INCOMPLETE','YouTube 댓글 상태를 확인하지 못했어요. 다시 시도해 주세요.',502);return items;
      };
      const accountMismatch=()=>fail('ACCOUNT_MISMATCH','발신 채널의 영상 댓글인지 확인할 수 없어요.');
      const hidden=()=>fail('COMMENT_UNAVAILABLE','YouTube에서 댓글을 확인하지 못해 삭제하지 않았어요. 검토 대기 상태이거나 이미 삭제됐을 수 있으니 YouTube에서 직접 확인해 주세요.',409,{commentGone:false});
      const proveComment=(comment,snippet)=>{
        const author=snippet.authorChannelId?.value;if(author===channel.externalId)throw own();
        if(!youtubeChannelId(author))throw fail('COMMENT_AUTHOR_UNVERIFIED','댓글 작성 채널을 확인하지 못해 삭제하지 않았어요. YouTube에서 직접 확인해 주세요.');
        if((snippet.parentId||null)!==(row.parentExternalId||null)||snippet.videoId!==undefined&&snippet.videoId!==row.nativePostId)throw mismatch(true);
        if(snippet.channelId!==undefined&&snippet.channelId!==channel.externalId)throw accountMismatch();
        if(!sameText(snippet.textOriginal,row.text)&&!sameText(snippet.textDisplay,row.text))throw changed();
      };
      if(!row.parentExternalId){
        // GA7/GC1: prefer stored threadExternalId (set at collection) so a thread id differing from topLevelComment.id resolves in 1 call.
        const threadQueryId=youtubeCommentId(row.threadExternalId)?row.threadExternalId:row.externalId;
        let thread404=false;const items=await listed('commentThreads',{part:'snippet,replies',id:threadQueryId},()=>{thread404=true;});
        let thread=items[0]||null;
        if(thread404){
          const direct=await listed('comments',{id:row.externalId},()=>{throw gone('YouTube');});if(!direct.length)throw hidden();
          if(direct[0]?.snippet?.videoId!==undefined&&direct[0].snippet.videoId!==row.nativePostId)throw mismatch(true);
          // Fallback for legacy rows collected before threadExternalId was stored: bounded 4-page scan (same quota guard as Facebook).
          let pageToken,morePages=false;const seenTokens=new Set();
          for(let page=0;page<4&&!thread;page++){
            let list;try{list=await session.api('commentThreads',{part:'snippet,replies',videoId:row.nativePostId,maxResults:100,textFormat:'plainText',pageToken});}catch(error){if(error.code==='COMMENT_UNAVAILABLE')throw unreadable();throw error;}
            if(!Array.isArray(list?.items)||list.items.length>100)throw fail('COMMENT_PROOF_INCOMPLETE','YouTube 댓글 상태를 확인하지 못했어요. 다시 시도해 주세요.',502);
            thread=list.items.find(item=>item?.snippet?.topLevelComment?.id===row.externalId)||null;
            const next=list.nextPageToken;if(thread||!next||typeof next!=='string'||seenTokens.has(next))break;
            if(page===3){morePages=true;break;}
            seenTokens.add(next);pageToken=next;
          }
          if(!thread){
            if(morePages)throw fail('COMMENT_PROOF_INCOMPLETE','영상에 댓글이 많아 기존 댓글의 스레드를 확인 범위를 넘어 찾지 못했어요. 댓글을 다시 수집하거나 YouTube에서 직접 확인해 주세요.',409,{sameCommentId:direct[0]?.id===row.externalId});
            throw mismatch(direct[0]?.id===row.externalId);
          }
        }
        if(!thread)throw hidden();
        const tSnippet=thread?.snippet,comment=tSnippet?.topLevelComment,snippet=comment?.snippet;
        if(comment?.id!==row.externalId||!tSnippet||!snippet)throw mismatch();
        if(tSnippet.videoId!==row.nativePostId)throw mismatch(true);
        if(tSnippet.channelId!==undefined&&tSnippet.channelId!==channel.externalId)throw accountMismatch();
        proveComment(comment,snippet);session.check();
        const embeddedReplies=Array.isArray(thread.replies?.comments)?thread.replies.comments:[];
        return {comment,totalReplyCount:Number.isSafeInteger(tSnippet.totalReplyCount)?tSnippet.totalReplyCount:null,embeddedReplies};
      }
      const items=await listed('comments',{id:row.externalId},()=>{throw gone('YouTube');});if(!items.length)throw hidden();
      const comment=items[0],snippet=comment?.snippet;if(comment?.id!==row.externalId||!snippet)throw mismatch();
      proveComment(comment,snippet);
      // The parent thread proves the video. Its read failing (even a 404) never makes the reply already_deleted: the reply was just read.
      const parentUnavailable=()=>fail('COMMENT_UNAVAILABLE','답글이 달린 원댓글을 YouTube에서 확인하지 못해 삭제하지 않았어요. YouTube에서 직접 확인해 주세요.',409,{commentGone:false});
      const threads=await listed('commentThreads',{id:row.parentExternalId},()=>{throw parentUnavailable();});if(!threads.length)throw parentUnavailable();
      const parent=threads[0],pSnippet=parent?.snippet;
      if(parent?.id!==row.parentExternalId||!pSnippet||pSnippet.videoId!==row.nativePostId)throw mismatch(true);
      if(pSnippet.channelId!==undefined&&pSnippet.channelId!==channel.externalId)throw accountMismatch();
      session.check();return {comment};
    }
    // An Instagram original comment reads its first replies inline (GA2), so a reply posted on the platform is seen without an extra GET.
    const ig=channel.platform==='instagram',inlineReplies=ig&&!row.parentExternalId?',replies.limit(10){id,from,user,parent_id,timestamp,hidden}':'';let comment;
    try{comment=await session.api(row.externalId,{fields:ig?'id,text,username,media,parent_id,hidden,from,user'+inlineReplies:'id,message,from,parent,object,is_hidden'});}
    catch(error){if(error.code!=='COMMENT_UNAVAILABLE')throw error;if(error.httpStatus===404)throw gone(ig?'Instagram':'Facebook');throw unreadable();}
    if(comment.id!==row.externalId)throw mismatch();
    const owners=new Set([channel.externalId,session.account.id,session.account.appScopedId].filter(Boolean).map(String)),authors=[comment.from?.id,comment.user?.id].filter(value=>value!=null&&String(value)!=='').map(String),handle=String(channel.handle||'').replace(/^@/,'').toLowerCase();
    if(authors.some(value=>owners.has(value))||ig&&handle&&[comment.username,comment.from?.username].some(name=>typeof name==='string'&&name.toLowerCase()===handle))throw own();
    // Fail closed like YouTube: without a remote author id the comment could be the account's own.
    if(!authors.length)throw fail('COMMENT_AUTHOR_UNVERIFIED','댓글 작성 계정을 SNS에서 확인하지 못해 삭제하지 않았어요. SNS에서 직접 확인해 주세요.');
    if(!sameText(ig?comment.text:comment.message,row.text))throw changed();
    const parent=ig?comment.parent_id:comment.parent?.id,postId=ig?comment.media?.id:comment.object?.id;
    if((parent||null)!==(row.parentExternalId||null)||postId!=null&&String(postId)!==row.nativePostId)throw mismatch(true);
    let postInfo=null;
    try{postInfo=await verifyPostOwnership(session,row,channel,true);}catch(error){if(error.code==='COMMENT_UNAVAILABLE')throw fail('POST_UNAVAILABLE','게시물을 이 계정 권한으로 확인하지 못해 삭제하지 않았어요. 권한을 확인해 주세요.',409);throw error;}
    if(!ig&&comment.object==null&&!hasValidFacebookPostProof(row,channel))await inspectFacebookPostMembership(session,row,{forDelete:true,postInfo,channelId:channel.id});
    session.check();return {comment};
  }
  // GA2: before deleting an original comment, the platform's replies are read again: a public reply of the
  // sending account posted after the last collection protects the comment like a reply sent from here.
  async function remoteReplyEvidenceForDelete(session,row,channel,inspected){
    if(channel.platform==='instagram'){
      const inline=inspected?.comment?.replies;
      if(inline==null&&!hasLocalReplyTrace(row,channel)||inline!=null&&!inline.paging?.next){
        const list=inline??{data:[]};if(!Array.isArray(list.data)||list.data.length>50)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
        const owners=new Set([session.account.id,session.account.appScopedId].filter(Boolean)),replies=new Map(),own=[];await absorbMetaReplies(list.data,true,row,owners,replies,own);return metaReplyEvidence(channel,replies,own);
      }
    }
    return inspectExistingReplies(session,row,channel,{allowFacebookUnattributed:false});
  }
  function moderationView(row){return Object.fromEntries(['id','inboxId','channelId','platform','externalId','parentExternalId','originalText','author','reason','action','status','errorCode','message','createdAt','submittedAt','deletedAt','updatedAt'].map(key=>[key,row[key]??null]));}
  // Saves the ledger record as deleted and closes the inbox row (deleted, resolved; a spam deletion also records the triage).
  // A YouTube original hidden as rejected takes its replies with it, so the collected child replies close too (deleted,
  // resolved) without the spam triage: they can be other people's ordinary replies.
  function markDeleted(record,spam){
    const at=now(),next={...record,deletedAt:at,updatedAt:at};store.put(K.moderationAttempts,next.id,next);const live=store.get('socialInbox',next.inboxId);
    if(live&&live.channelId===next.channelId&&live.externalId===next.externalId&&live.sourceAccountId===next.sourceAccountId&&live.deleted!==true){
      // GC2: a needs_human risk note saved while the remote DELETE was in flight is preserved and stays open for review.
      const keepRisk=live.autoTriage?.state==='needs_human';
      store.put('socialInbox',live.id,{...live,deleted:true,deletedAt:at,status:keepRisk?live.status:'resolved',...(spam&&!keepRisk?{autoTriage:{state:'spam_deleted',reasonKo:next.reason||'스팸·광고 댓글 삭제',commentKo:live.autoTriage?.commentKo||'',category:'spam_ad',personaId:live.autoTriage?.personaId||'',updatedAt:at}}:{}),revision:live.revision+1,updatedAt:at});
      if(live.source==='api:youtube'&&!live.parentExternalId)for(const child of store.view('socialInbox'))if(child.channelId===live.channelId&&child.source==='api:youtube'&&child.sourceAccountId===live.sourceAccountId&&child.parentExternalId===live.externalId&&child.deleted!==true)store.put('socialInbox',child.id,{...child,deleted:true,deletedAt:at,status:child.autoTriage?.state==='needs_human'?child.status:'resolved',revision:child.revision+1,updatedAt:at});
    }
    return next;
  }
  // deleteComment: explicit deletion of one collected comment. Protection refusals (own comment, already deleted, already
  // answered, risk) are thrown 409 errors; a deletion that reached the platform answers {moderation} with deleted /
  // already_deleted / failed / unknown. The socialModerationAttempts ledger keeps the original text, author and reason for good.
  // The same idempotencyKey returns the saved record without any new remote write (an unknown record is only read again, see recoverUnknownDelete).
  // The ledger record is saved first as preparing (with a lease) in the same transaction that checks reply attempts, then turns
  // submitting right before the remote write, so a reply and a deletion of the same comment never run together. A refusal
  // before the remote write removes the preparing record again.
  // Settles earlier deletions of the same comment whose result is unknown, from a fresh read of the comment (inside a transaction).
  // Gone settles every unknown record at once; still there settles only the records older than SETTLE (GC3).
  function settleUnknownDeletes(channel,row,except,gone){
    const at=now();
    for(const old of store.all(K.moderationAttempts))if(old.id!==except&&old.status==='unknown'&&old.channelId===channel.id&&old.externalId===row.externalId&&(gone||deleteSettled(old)))store.put(K.moderationAttempts,old.id,{...old,status:gone?'already_deleted':'failed',errorCode:gone?null:'DELETE_NOT_APPLIED',message:gone?'다시 확인해 보니 SNS에서 삭제된 댓글이에요.':'다시 확인해 보니 이 삭제 요청은 SNS에 반영되지 않았어요.',leaseUntil:null,updatedAt:at});
  }
  // A comment read that succeeded and still found the comment (changed, moved, own or without a readable author) proves the
  // earlier deletion did not apply. Read failures (AUTH_REQUIRED, network, COMMENT_UNAVAILABLE without commentGone) prove nothing.
  const COMMENT_ALIVE=new Set(['COMMENT_CHANGED','OWN_COMMENT_PROTECTED','COMMENT_AUTHOR_UNVERIFIED']);
  // The same idempotencyKey on an unknown deletion never sends a new DELETE: it only reads the comment again. Gone settles the
  // record as already_deleted, still there settles it as failed (DELETE_NOT_APPLIED), and a failed read keeps it unknown.
  async function recoverUnknownDelete(user,row,channel,prior,context){
    const lock=channel.id+'|'+row.externalId;if(moderating.has(lock)){actor(user,channel.id,context);return {moderation:moderationView(prior)};}moderating.add(lock);
    try{
      // A failed read (connection, permission, network, rate limit, unreadable comment) keeps the record unknown; the actor
      // check before the answer still refuses a caller who lost the channel meanwhile.
      let gone=false,alive=false;
      try{const generation=await renewBeforeRead(user,channel,context),session=await accountSession(user,channel,context,generation,true,{useCache:true});await inspectCommentForDelete(session,row,channel);alive=true;}
      catch(error){if(error.code==='COMMENT_UNAVAILABLE'&&error.commentGone===true)gone=true;else if(COMMENT_ALIVE.has(error.code)||(error.code==='COMMENT_MISMATCH'||error.code==='COMMENT_PROOF_INCOMPLETE')&&error.sameCommentId===true)alive=true;else if(!error.replySafe||error.status===401||error.code==='CHANNEL_FORBIDDEN'||error.code==='REPLY_CANCELLED')throw error;}
      const settled=store.transaction(()=>{
        const live=normalizeModerationLease(store.get(K.moderationAttempts,prior.id));if(!live||live.status!=='unknown'||!(gone||alive))return live||prior;
        if(gone)return markDeleted({...live,status:'already_deleted',errorCode:null,leaseUntil:null,message:'다시 확인해 보니 SNS에서 삭제된 댓글이에요.'},false);
        // GC3: still there before SETTLE proves nothing yet (the platform may apply the deletion late): it stays unknown.
        if(!deleteSettled(live))return {...live,message:'삭제 요청 후 10분이 지나기 전에는 반영 여부를 확정할 수 없어요. 잠시 후 다시 확인해 주세요.'};
        const next={...live,status:'failed',errorCode:'DELETE_NOT_APPLIED',leaseUntil:null,message:'다시 확인해 보니 이 삭제 요청은 SNS에 반영되지 않았어요.',updatedAt:now()};store.put(K.moderationAttempts,next.id,next);return next;
      });
      actor(user,channel.id,context);const metaThrottle=metaThrottleSummary(channel);return {moderation:moderationView(settled),...(metaThrottle?{metaThrottle}:{})};
    }finally{moderating.delete(lock);}
  }
  function deleteComment(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let {row,channel}=getItem(user,input.inboxId,context);
    const idempotencyKey=input.idempotencyKey==null?randomUUID():text(input.idempotencyKey,100,'요청 키',true),owned=m=>m.createdBy===user.id&&m.inboxId===row.id&&m.channelId===channel.id;
    const prior=store.get(K.moderationAttempts,idempotencyKey);if(prior){if(!owned(prior))throw fail('CONFIRMATION_REQUIRED','이 요청 키는 다른 삭제 기록에 쓰였어요. 새 요청으로 다시 시도해 주세요.');const settledPrior=normalizeModerationLease(prior);if(settledPrior.status==='unknown')return recoverUnknownDelete(user,row,channel,settledPrior,context);return {moderation:moderationView(settledPrior)};}
    if(input.recheckOnly===true){actor(user,channel.id,context);const at=now();return {moderation:moderationView({id:idempotencyKey,inboxId:row.id,channelId:channel.id,platform:channel.platform,externalId:row.externalId,parentExternalId:row.parentExternalId||null,originalText:row.text,author:row.author||'',reason:'',action:'delete',status:'failed',errorCode:'DELETE_NOT_FOUND',message:'서버에 삭제 기록이 없어 삭제 요청이 도달하지 않았어요.',createdAt:at,updatedAt:at})};}
    if(input.revision!==row.revision)throw fail('COMMENT_CHANGED','댓글이 바뀌었어요. 새로고침해 주세요.');
    const reason=text(input.reason,500,'삭제 사유'),youtube=channel.platform==='youtube';
    const issue=deleteItemIssue(row,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);assertUnblocked(row,{forDelete:true});assertMetaUsageAllowed(channel);
    const lock=channel.id+'|'+row.externalId;if(moderating.has(lock))throw fail('DELETE_PENDING','이 댓글을 삭제하고 있어요. 잠시 후 결과를 확인해 주세요.');moderating.add(lock);
    let reserved=false,submitted=false;
    try{
      const sourceHash=hash(fieldsOf(row)),created=now(),lease=()=>new Date(stamp()+2*MINUTE).toISOString();
      const base={id:idempotencyKey,inboxId:row.id,channelId:channel.id,platform:channel.platform,sourceAccountId:row.sourceAccountId,externalId:row.externalId,parentExternalId:row.parentExternalId||null,originalText:row.text,author:row.author||'',reason,action:'delete',createdBy:user.id,createdAt:created,updatedAt:created,deletedAt:null};
      let early=null;store.transaction(()=>{const raced=store.get(K.moderationAttempts,idempotencyKey);if(raced){if(!owned(raced))throw fail('CONFIRMATION_REQUIRED','이 요청 키는 다른 삭제 기록에 쓰였어요. 새 요청으로 다시 시도해 주세요.');early=raced;return;}
        assertUnblocked(row,{forDelete:true});store.put(K.moderationAttempts,idempotencyKey,{...base,status:'preparing',errorCode:null,message:'삭제하기 전에 SNS에서 댓글을 확인하고 있어요.',leaseUntil:lease()});reserved=true;});
      if(early)return {moderation:moderationView(normalizeModerationLease(early))};
      const generation=await renewBeforeRead(user,channel,context);
      const check=()=>{const live=getItem(user,row.id,context).row;if(live.revision!==row.revision||hash(fieldsOf(live))!==sourceHash||binding(channel.id)!==generation)throw fail('PREVIEW_CHANGED','댓글·담당·계정 중 바뀐 것이 있어요. 새로고침한 뒤 다시 확인해 주세요.');const issue=deleteItemIssue(live,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);};check();
      const session=await accountSession(user,channel,context,generation,true,{useCache:true});let gone=false,inspected=null;
      try{inspected=await inspectCommentForDelete(session,row,channel);}catch(error){if(error.code!=='COMMENT_UNAVAILABLE'||error.commentGone!==true)throw error;gone=true;}check();
      // The comment is still on the platform: an earlier deletion with an unknown result did not apply. It is settled before the
      // reply check below, so a refusal there (ALREADY_ANSWERED_PROTECTED) never leaves it unknown and blocking replies for good.
      if(!gone)store.transaction(()=>settleUnknownDeletes(channel,row,idempotencyKey,false));
      if(!gone&&!row.parentExternalId){
        const evidence=await remoteReplyEvidenceForDelete(session,row,channel,inspected);check();row=recordObservation(user,row,channel,evidence,generation,context);
        // GC4: a held for review, hidden or private own reply is not in replyCount but still means this account answered.
        if(Number(evidence.replyCount)>0||Array.isArray(evidence.ownReplies)&&evidence.ownReplies.length>0)throw fail('ALREADY_ANSWERED_PROTECTED','SNS에서 이 계정이 이미 답장한 댓글이라 삭제하지 않아요. SNS에서 직접 확인해 주세요.');
        // A reply without a readable author channel id could be this account's own: fail closed.
        if(evidence.complete!==true)throw fail('REPLY_HISTORY_INCOMPLETE','작성 채널을 확인할 수 없는 답글이 있어 이 계정이 이미 답장했는지 확정할 수 없어요. SNS에서 직접 확인해 주세요.');
        // GC3 / GA1 / GA5: re-read the YouTube original right before rejecting. Detect both text edits AND any reply
        // added/swapped (even a 1->1 swap where a third-party reply vanished and the channel posted a new reply).
        if(youtube){
          const again=await inspectCommentForDelete(session,row,channel);
          const knownIds=new Set(Array.isArray(evidence.listedReplyIds)?evidence.listedReplyIds:[]);
          const embedded=Array.isArray(again?.embeddedReplies)?again.embeddedReplies:[];
          const hasOwnEmbedded=embedded.some(reply=>reply?.snippet?.authorChannelId?.value===channel.externalId);
          if(hasOwnEmbedded)throw fail('ALREADY_ANSWERED_PROTECTED','SNS에서 이 계정이 이미 답장한 댓글이라 삭제하지 않아요. SNS에서 직접 확인해 주세요.');
          const hasNewEmbedded=embedded.some(reply=>!youtubeCommentId(reply?.id)||!knownIds.has(reply.id));
          if(hasNewEmbedded||again?.totalReplyCount!=null&&(again.totalReplyCount>(inspected?.totalReplyCount??0)||again.totalReplyCount>knownIds.size))throw fail('COMMENT_CHANGED','삭제 확인 중 새 답글이 달려 삭제하지 않았어요. 새로고침한 뒤 다시 확인해 주세요.',409);
          // R7-GA2: never insert another reply-list read after the final commentThreads read (which would reopen a text-edit gap before POST).
          // When totalReplyCount is unreadable or exceeds the inline replies returned by commentThreads (>5 replies), fail closed.
          if(again?.totalReplyCount==null||again.totalReplyCount>embedded.length)throw fail('REPLY_HISTORY_INCOMPLETE','답글이 많아 삭제 직전 원댓글과 답글을 한 번에 확인할 수 없어요. YouTube에서 직접 확인해 주세요.',409);
        }
        check();
      }
      let claimed=null;store.transaction(()=>{check();const live=normalizeModerationLease(store.get(K.moderationAttempts,idempotencyKey));if(!live||live.status!=='preparing'||!owned(live))throw fail('DELETE_INTERRUPTED','삭제 준비가 중단됐어요. 새로고침한 뒤 다시 시도해 주세요.');
        assertUnblocked(row,{forDelete:true,except:idempotencyKey});const at=now();
        // An earlier deletion with an unknown result is settled by this fresh read of the comment.
        settleUnknownDeletes(channel,row,idempotencyKey,gone);
        if(gone){claimed=markDeleted({...live,status:'already_deleted',leaseUntil:null,errorCode:null,message:'SNS에서 이미 삭제된 댓글이라 삭제 요청은 보내지 않았어요.'},false);return;}
        assertMetaUsageAllowed(channel);takeModeration(channel.id,youtube);claimed={...live,status:'submitting',errorCode:'DELETE_IN_PROGRESS',message:'SNS에 댓글 삭제를 요청하고 있어요.',submittedAt:at,leaseUntil:lease(),updatedAt:at};store.put(K.moderationAttempts,claimed.id,claimed);});
      submitted=true;if(gone){actor(user,channel.id,context);const metaThrottle=metaThrottleSummary(channel);return {moderation:moderationView(claimed),...(metaThrottle?{metaThrottle}:{})};}
      let outcome;
      try{
        if(youtube)await session.api('comments/setModerationStatus',{id:row.externalId,moderationStatus:'rejected'},'POST',undefined,{moderation:true});
        else{
          // Meta answers {"success": true} for a deletion; only that closes the comment as deleted (YouTube alone answers 204).
          const result=await session.api(row.externalId,{},'DELETE');
          if(result?.success===false)throw fail('DELETE_REJECTED','SNS가 댓글 삭제를 거절했어요. SNS에서 댓글 상태를 확인해 주세요.',502);
          if(result?.success!==true)throw fail('DELETE_RESULT_UNKNOWN','SNS가 삭제 결과를 알려 주지 않았어요. SNS에서 댓글 상태를 확인해 주세요.',502,{uncertain:true});
        }
        outcome={status:'deleted',errorCode:null,message:'SNS에서 댓글을 삭제했어요.'};
      }catch(error){const safe=error.replySafe?error:fail('DELETE_FAILED','댓글 삭제 요청을 처리하지 못했어요. 계정과 권한을 확인해 주세요.',502),uncertain=safe.uncertain===true||!error.replySafe;outcome={status:uncertain?'unknown':'failed',errorCode:uncertain?'DELETE_RESULT_UNKNOWN':safe.code,message:uncertain?'SNS에서 삭제됐는지 알 수 없어요. SNS에서 댓글 상태를 확인해 주세요.':safe.message};}
      const settled=store.transaction(()=>{const next={...store.get(K.moderationAttempts,idempotencyKey),...outcome,leaseUntil:null,updatedAt:now()};if(outcome.status==='deleted')return markDeleted(next,true);store.put(K.moderationAttempts,next.id,next);return next;});
      actor(user,channel.id,context);const metaThrottle=metaThrottleSummary(channel);return {moderation:moderationView(settled),...(metaThrottle?{metaThrottle}:{})};
    }catch(error){
      if(reserved&&!submitted)store.transaction(()=>{const live=store.get(K.moderationAttempts,idempotencyKey);if(live?.status==='preparing'&&owned(live))store.remove(K.moderationAttempts,idempotencyKey);});
      if(!submitted&&error?.replySafe===true)error.preAttempt=true;
      throw error;
    }finally{moderating.delete(lock);}
  },context.signal);}
  // Dedicated read-only check for an unknown deletion: never starts a new DELETE even if prior is missing (GA3/GE1).
  function recheckDelete(user,input={},context={}){return deleteComment(user,{...input,recheckOnly:true},context);}
  function health(user){
    const live=store.get('users',user?.id);
    return {provider:'meta',intervalMinutes:60,channels:live?.active?store.all('channels').filter(c=>c.active!==false&&!c.hidden&&canReadChannel(live,c)).map(c=>{
      const local=localIssue(c,credentialsFor(c)),reply=localIssue(c,credentialsFor(c),true),stored=store.get(K.health,c.id),saved=stored?.generation===binding(c.id)?stored:null,youtube=c.platform==='youtube',threads=c.platform==='threads';
      const creds=credentialsFor(c),throttle=channelMetaThrottle(c,creds),metaAppGroup=metaAppGroupId(c,creds);
      return {channelId:c.id,provider:youtube?'youtube':threads?'threads':'meta',state:local?['AUTH_REQUIRED','SCOPES_REQUIRED'].includes(local[0])?'auth_required':'unconfigured':['AUTH_REQUIRED','SCOPES_REQUIRED'].includes(saved?.errorCode)?'auth_required':saved?.state||'unknown',apiState:saved?.apiState||'unknown',checkedAt:saved?.checkedAt||null,lastAttemptAt:saved?.lastAttemptAt||null,nextCheckAt:saved?.nextCheckAt||null,stale:!saved?.checkedAt||stamp()-Date.parse(saved.checkedAt)>HOUR,message:local?.[1]||saved?.message||(youtube?'아직 YouTube 채널 연결을 점검하지 않았어요.':threads?'아직 Threads 계정 연결을 점검하지 않았어요.':'아직 Meta 계정 연결을 점검하지 않았어요.'),errorCode:local?.[0]||saved?.errorCode||null,canCheck:canWriteChannel(live,c)&&!local,canReply:canWriteChannel(live,c)&&!reply&&!['ACCOUNT_MISMATCH','AUTH_REQUIRED','SCOPES_REQUIRED'].includes(saved?.errorCode),missingScopes:reply?.[2]||[],metaUsage:throttle.usage,throttleLevel:throttle.level,metaAppGroup};
    }):[]};
  }
  function checkHealth(user,input={},context={}){const {channel}=actor(user,input.channelId,context);if(healthRuns.has(channel.id))return healthRuns.get(channel.id).then(()=>{actor(user,channel.id,context);return health(user);});let generation=binding(channel.id);const saved=store.get(K.health,channel.id);if(saved?.generation===generation&&saved.lastAttemptAt&&stamp()-Date.parse(saved.lastAttemptAt)<MINUTE)return Promise.resolve({...health(user),cached:true});
    const issue=localIssue(channel,credentialsFor(channel)),youtube=channel.platform==='youtube',threads=channel.platform==='threads';if(issue)return Promise.resolve(health(user));
    const task=run(async signal=>{const joined={...context,signal},check=()=>{actor(user,channel.id,joined);if(binding(channel.id)!==generation)throw fail('CONNECTION_CHANGED','점검하는 동안 계정 설정이 바뀌었어요. 다시 점검해 주세요.');};check();const attempted=now();store.put(K.health,channel.id,{...(saved?.generation===generation?saved:{}),id:channel.id,generation,lastAttemptAt:attempted,nextCheckAt:new Date(stamp()+HOUR).toISOString(),checkedBy:user.id});
      try{generation=await renewBeforeRead(user,channel,joined);check();await accountSession(user,channel,joined,generation);check();store.put(K.health,channel.id,{id:channel.id,generation,checkedBy:user.id,lastAttemptAt:attempted,checkedAt:now(),nextCheckAt:new Date(stamp()+HOUR).toISOString(),apiState:'connected',state:'connected',provider:youtube?'youtube':threads?'threads':'meta',message:youtube?'YouTube API 응답과 채널 ID를 확인했어요.':threads?'Threads API 응답과 계정 ID를 확인했어요.':'Meta API 응답과 계정 ID를 확인했어요.',errorCode:null});}
      catch(error){check();store.put(K.health,channel.id,{...(saved?.generation===generation?saved:{}),id:channel.id,generation,checkedBy:user.id,lastAttemptAt:attempted,nextCheckAt:new Date(stamp()+HOUR).toISOString(),apiState:error.code==='ACCOUNT_MISMATCH'?'connected':['AUTH_REQUIRED','SCOPES_REQUIRED'].includes(error.code)?'auth_required':'error',state:error.code==='ACCOUNT_MISMATCH'?'mismatch':'error',provider:youtube?'youtube':threads?'threads':'meta',message:error.replySafe?error.message:youtube?'YouTube 연결 상태를 확인하지 못했어요.':threads?'Threads 연결 상태를 확인하지 못했어요.':'Meta 연결 상태를 확인하지 못했어요.',errorCode:error.replySafe?error.code:youtube?'YOUTUBE_ERROR':threads?'THREADS_ERROR':'META_ERROR'});}return health(user);
    },context.signal).finally(()=>healthRuns.delete(channel.id));healthRuns.set(channel.id,task);return task;
  }
  function scanHealthDue({signal}={}){if(scanTask)return scanTask;if(closed||signal?.aborted)return Promise.resolve({checked:0,failed:0});scanTask=(async()=>{let checked=0,failed=0;const settingsRows=store.all('socialInboxConnections').sort((a,b)=>(store.get(K.health,a.id)?.lastAttemptAt||'').localeCompare(store.get(K.health,b.id)?.lastAttemptAt||''));for(const settings of settingsRows){if(closed||signal?.aborted)break;if(!settings.enabled)continue;const c=store.get('channels',settings.id),user=store.get('users',settings.updatedBy);if(!c||c.active===false||c.hidden||!user?.active||!canWriteChannel(user,c)||localIssue(c,credentialsFor(c)))continue;const saved=store.get(K.health,c.id);if(saved?.generation===binding(c.id)&&saved.nextCheckAt>now())continue;checked++;try{const result=await checkHealth(user,{channelId:c.id},{signal});if(result.channels.find(row=>row.channelId===c.id)?.errorCode)failed++;}catch{failed++;}if(checked>=10)break;}return {checked,failed};})().finally(()=>scanTask=null);return scanTask;}
  const waitForIdle=async()=>{while(pending.size)await Promise.allSettled([...pending]);if(scanTask)await scanTask.catch(()=>{});};const stop=async()=>{closed=true;for(const controller of controllers)controller.abort();await waitForIdle();};
  return {workspace,workspaceSteps,preview,send,quickSend,deleteComment,recheckDelete,reconcile,recheck,health,checkHealth,scanHealthDue,binding,waitForIdle,stop};
}
