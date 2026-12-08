import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {canReadChannel,canWriteChannel} from './organization.mjs';
import {instagramIdentity,hasVerifiedMetaComments,metaDataAccessExpired} from './meta-connection.mjs';
import {inboxReplyState,observedReplyAcknowledgmentKey,replySetHash} from './social-reply-observations.mjs';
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
const K={previews:'socialReplyPreviews',attempts:'socialReplyAttempts',dedupe:'socialReplyDedupe',health:'socialNativeHealth',budget:'socialInboxRequests',writes:'socialReplyRequests',youtubeWrites:'socialReplyYouTubeWrites',threadsWrites:'socialReplyThreadsWrites'};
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
const credentialIdentity=c=>[c?.accessToken,c?.authType,c?.scope,c?.expiresAt,c?.dataAccessExpiresAt,c?.accountId,c?.appScopedId,c?.apiVersion,c?.metaIdentityVersion,c?.capabilityVerification];
const fieldsOf=row=>[row.id,row.channelId,row.kind,row.source,row.externalId,row.sourceAccountId,row.nativePostId,row.parentExternalId,row.text,row.author,row.url];
const replyFields=channel=>channel.platform==='threads'?'id,text,username,timestamp,is_reply_owned_by_me,hide_status,replied_to,root_post,media_type':channel.platform==='instagram'?'id,text,parent_id,media,user,from,timestamp,hidden':'id,message,parent,object,from,created_time,is_hidden,is_private';
function scopesFor(channel,credentials,reply=false){if(channel.platform==='youtube')return [YOUTUBE_FORCE_SSL];if(channel.platform==='threads')return [THREADS_BASIC_SCOPE,THREADS_READ_REPLIES_SCOPE,...(reply?[THREADS_MANAGE_REPLIES_SCOPE,THREADS_PUBLISH_SCOPE]:[])];return channel.platform==='instagram'?(credentials?.authType==='instagram-login'?['instagram_business_basic','instagram_business_manage_comments']:['instagram_basic','instagram_manage_comments','pages_read_engagement']):['pages_read_engagement','pages_read_user_content',...(credentials?.authType==='facebook-user'?['pages_show_list']:[]),...(reply?['pages_manage_engagement']:[])];}

/** Explicit preview + confirmation only. Scanners never issue a POST. */
const defaultWait=(ms,signal)=>new Promise((resolve,reject)=>{if(signal?.aborted)return reject(fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409));const timer=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409));},{once:true});});
export function createSocialReplies({store,getCredentials,fetchImpl=globalThis.fetch,clock=()=>new Date().toISOString(),waitImpl=defaultWait}={}){
  if(!store)throw new TypeError('store is required');const now=()=>new Date(clock()).toISOString(),stamp=()=>Date.parse(now());
  const pending=new Set(),controllers=new Set(),healthRuns=new Map();let closed=false,scanTask=null;
  function actor(user,channelId,context={},write=true){
    const authorized=context.authorize?.(),live=store.get('users',user?.id),channel=store.get('channels',channelId);
    if(!live?.active||authorized?.id&&authorized.id!==live.id)throw fail('AUTH_REQUIRED','현재 로그인 상태를 확인해 주세요.',401);
    if(!channel||channel.active===false||channel.hidden||!(write?canWriteChannel:canReadChannel)(live,channel))throw fail('CHANNEL_FORBIDDEN','이 계정의 담당 권한을 확인해 주세요.',403);
    if(closed||context.signal?.aborted)throw fail('REPLY_CANCELLED','답장 요청이 중단됐어요.',409);return {user:live,channel};
  }
  function credentialsFor(channel){return store.secret('channel:'+channel.id);}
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
    if(row.parentExternalId)return ['NESTED_REPLY_UNSUPPORTED','여기서는 원댓글에만 공개 답장을 보낼 수 있어요. 답글의 답글은 SNS에서 달아 주세요.'];
    if(row.contentTruncated)return ['COMMENT_TRUNCATED','원댓글이 너무 길어 일부만 수집됐어요. SNS에서 원문을 보고 답장해 주세요.'];return null;
  }
  function getItem(user,inboxId,context={},write=true){const row=store.get('socialInbox',text(inboxId,150,'댓글 ID',true));if(!row)throw fail('COMMENT_NOT_FOUND','댓글을 찾을 수 없어요. 새로고침해 주세요.',404);return {row,...actor(user,row.channelId,context,write)};}
  function attemptView(row){return Object.fromEntries(['id','inboxId','channelId','text','status','remoteReplyId','message','errorCode','createdAt','submittedAt','sentAt','retryable','observedAt'].map(key=>[key,row[key]??null]));}
  function normalizeLease(row){if(!row||!['preparing','submitting'].includes(row.status)||row.leaseUntil>now())return row;const next={...row,status:row.status==='submitting'?'unknown':'failed',errorCode:row.status==='submitting'?'REPLY_RESULT_UNKNOWN':'PREPARATION_INTERRUPTED',message:row.status==='submitting'?'전송됐는지 알 수 없어요. SNS에서 확인하기 전까지 다시 보내지 않아요.':'보내기 전에 준비가 중단됐어요. 미리보기를 새로 만들어 다시 확인해 주세요.',retryable:row.status==='preparing',updatedAt:now()};store.put(K.attempts,row.id,next);return next;}
  function blockingAttempt(row){return store.all(K.attempts).filter(a=>a.channelId===row.channelId&&a.sourceAccountId===row.sourceAccountId&&a.externalId===row.externalId).map(normalizeLease).find(a=>['preparing','submitting','unknown'].includes(a.status));}
  function assertUnblocked(row){if(blockingAttempt(row))throw fail('REPLY_PENDING','이 원댓글에 보내는 중이거나 전송 여부를 모르는 답장이 있어요. 그 답장의 결과부터 확인해 주세요.');}
  function workspace(user){
    const live=store.get('users',user?.id);if(!live?.active)return {items:[],attempts:[]};
    // These snapshots live only for this synchronous response. Submission still
    // rechecks current permissions, credentials and every blocking attempt.
    const channels=new Map(),credentials=new Map(),targets=new Map(),latestByInbox=new Map(),knownByInbox=new Map();
    const channelFor=id=>{if(!channels.has(id))channels.set(id,store.get('channels',id));return channels.get(id);};
    function target(row,create=false){let accounts=targets.get(row.channelId);if(!accounts&&create)targets.set(row.channelId,accounts=new Map());let comments=accounts?.get(row.sourceAccountId);if(!comments&&create)accounts.set(row.sourceAccountId,comments=new Map());let group=comments?.get(row.externalId);if(!group&&create)comments.set(row.externalId,group={blocked:null});return group;}
    const items=store.all('socialInbox').filter(row=>{const c=channelFor(row.channelId);return c&&c.active!==false&&!c.hidden&&canReadChannel(live,c);});
    const visible=new Set(items.map(row=>row.id)),attempts=[];for(const row of items)target(row,true);
    for(const original of store.all(K.attempts)){
      const group=target(original),isVisible=visible.has(original.inboxId);if(!isVisible&&!group)continue;
      const row=normalizeLease(original);
      if(group&&!group.blocked&&['preparing','submitting','unknown'].includes(row.status))group.blocked=row;
      if(!isVisible)continue;attempts.push(row);latestByInbox.set(row.inboxId,row);
      if(row.status==='sent'){if(!knownByInbox.has(row.inboxId))knownByInbox.set(row.inboxId,new Set());knownByInbox.get(row.inboxId).add(row.remoteReplyId);}
    }
    return {items:items.map(row=>{
      const c=channelFor(row.channelId);if(!credentials.has(c.id))credentials.set(c.id,credentialsFor(c));const credential=credentials.get(c.id);
      const issue=itemIssue(row,c,credential),blocked=target(row).blocked,latest=latestByInbox.get(row.id),writable=canWriteChannel(live,c);
      // Threads reconcile/recheck only read (GET), so a revoked write grant never hides the check of an unknown send.
      // GB6: an unknown Threads send stays checkable after its comment was hidden or deleted (the container may have expired).
      const readIssue=c.platform==='threads'?itemIssue(row,c,credential,false):issue,reconcileIssue=c.platform==='threads'&&blocked?.status==='unknown'&&readIssue?.[0]==='COMMENT_UNAVAILABLE'?null:readIssue;
      const replyState=inboxReplyState(row,c),knownIds=knownByInbox.get(row.id);
      return {inboxId:row.id,...replyState,observedReply:replyState.observedReply?{...replyState.observedReply,knownLocal:replyState.observedReply.replyCount===replyState.observedReply.replyIds.length&&replyState.observedReply.replyIds.every(value=>knownIds?.has(value))}:null,canReply:writable&&!issue&&!blocked,canReconcile:writable&&!reconcileIssue&&blocked?.status==='unknown',reason:issue?.[1]||(blocked?'이 원댓글의 기존 전송 결과를 먼저 확인해 주세요.':!writable?'이 계정으로 답장할 권한이 없어요.':null),requiredScopes:scopesFor(c,credential,true),missingScopes:issue?.[2]||[],latestAttempt:latest?attemptView(latest):null};
    }),attempts:attempts.map(attemptView)};
  }
  function run(fn,outerSignal){if(closed)return Promise.reject(fail('REPLY_STOPPED','답장 서비스가 멈췄어요. 잠시 후 다시 시도해 주세요.',503));if(pending.size>=8)return Promise.reject(fail('REPLY_BUSY','처리 중인 요청이 많아요. 잠시 후 다시 시도해 주세요.',429));const controller=new AbortController();controllers.add(controller);const signal=outerSignal?AbortSignal.any([outerSignal,controller.signal]):controller.signal;const task=Promise.resolve().then(()=>fn(signal)).finally(()=>{pending.delete(task);controllers.delete(controller);});pending.add(task);return task;}
  function reserve(channelId,write=false,youtube=false,threadsReply=false){store.transaction(()=>{const table=write?K.writes:K.budget,row=store.get(table,channelId)||{},times=(row.times||[]).filter(at=>at>stamp()-HOUR);if(times.length>=(write?20:120)||row.retryAt>stamp())throw fail('META_RATE_LIMIT','댓글 API 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});
    let daily=null,project=null;if(youtube&&write){
      const saved=store.get(K.youtubeWrites,channelId)||{},shared=store.get(K.youtubeWrites,YOUTUBE_GLOBAL)||{};const today=youtubeQuotaDay(stamp()),sameDay=at=>Number.isFinite(at)&&youtubeQuotaDay(at)===today;daily=(saved.times||[]).filter(sameDay);project=(shared.times||[]).filter(sameDay);
      if(daily.length>=YOUTUBE_DAILY_WRITES)throw fail('YOUTUBE_DAILY_LIMIT','이 YouTube 채널의 오늘 답장 한도(30건)를 다 썼어요. 내일 다시 보낼 수 있어요.',429,{retryable:true});
      if(project.length>=YOUTUBE_PROJECT_DAILY_WRITES)throw fail('YOUTUBE_PROJECT_DAILY_LIMIT','모든 YouTube 채널이 함께 쓰는 오늘 답장 한도(80건)를 다 썼어요. 프로젝트 공유 일일 YouTube Data API 쿼터(10,000단위) 중 댓글 쓰기는 4,000단위까지만 써서 내일 다시 보낼 수 있어요.',429,{retryable:true});
    }
    let threadsDaily=null;if(threadsReply){threadsDaily=(store.get(K.threadsWrites,channelId)?.times||[]).filter(at=>Number.isFinite(at)&&at>stamp()-24*HOUR);if(threadsDaily.length>=THREADS_DAILY_WRITES)throw fail('THREADS_DAILY_LIMIT','이 Threads 계정의 24시간 답장 한도(100건)를 다 썼어요. 잠시 후 다시 보낼 수 있어요.',429,{retryable:true});}
    store.put(table,channelId,{times:[...times,stamp()],retryAt:row.retryAt||null});if(threadsDaily)store.put(K.threadsWrites,channelId,{id:channelId,times:[...threadsDaily,stamp()]});if(daily){store.put(K.youtubeWrites,channelId,{id:channelId,times:[...daily,stamp()]});store.put(K.youtubeWrites,YOUTUBE_GLOBAL,{id:YOUTUBE_GLOBAL,times:[...project,stamp()]});}});}
  async function accountSession(user,channel,context,expectedBinding,reply=false){
    const check=()=>{actor(user,channel.id,context);if(binding(channel.id)!==expectedBinding)throw fail('CONNECTION_CHANGED','계정 연결이나 권한 설정이 바뀌었어요. 미리보기부터 다시 확인해 주세요.');};check();
    const credentials=await(getCredentials?getCredentials(channel):credentialsFor(channel));check();if(hash(credentialIdentity(credentials))!==hash(credentialIdentity(credentialsFor(channel))))throw fail('CONNECTION_CHANGED','저장된 SNS 연결과 지금 조회한 연결이 달라요.');
    const issue=localIssue(channel,credentials,reply,channel.platform==='youtube');if(issue)throw fail(issue[0],issue[1]);
    if(channel.platform==='youtube')return youtubeSession(channel,credentials,context,check);
    if(channel.platform==='threads')return threadsSession(channel,credentials,context,check);
    const version=credentials.apiVersion||'v26.0';if(!/^v\d{1,2}\.\d{1,2}$/.test(version))throw fail('INVALID_API_VERSION','Meta API 버전을 확인해 주세요.');
    const direct=channel.platform==='instagram'&&credentials.authType==='instagram-login',origin=direct?'https://graph.instagram.com':'https://graph.facebook.com';let token=credentials.accessToken;
    async function api(path,params={},method='GET'){
      check();reserve(channel.id,method==='POST');const url=new URL('/'+version+'/'+path,origin);if(method==='GET')for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
      let response;try{response=await fetchImpl(url.href,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:method==='POST'?new URLSearchParams(params).toString():undefined,signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('META_NETWORK','Meta에서 응답을 받지 못했어요.',502,{uncertain:method==='POST',retryable:method==='GET'});}
      if(method==='GET')check();let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const raw=await response.text();if(Buffer.byteLength(raw)>2*1024*1024)throw Error();data=JSON.parse(raw);}catch{throw fail('META_INVALID_RESPONSE','Meta 응답을 읽을 수 없어요.',502,{uncertain:method==='POST'});}
      if(method==='GET')check();const status=Number(response.status),code=Number(data?.error?.code);
      if(status>=500)throw fail('META_UNAVAILABLE','Meta 처리 결과를 알 수 없어요.',502,{uncertain:method==='POST'});
      if(status===429||[4,17,32,613,80001].includes(code)){
        const header=response.headers?.get?.('retry-after'),seconds=Number(header),retryAt=Number.isFinite(seconds)&&seconds>0?stamp()+Math.min(seconds,86400)*1000:Number.isFinite(Date.parse(header))?Math.min(stamp()+86400000,Math.max(stamp()+MINUTE,Date.parse(header))):stamp()+15*MINUTE;
        // Both read and write calls share the remote account's cooldown.
        store.transaction(()=>{for(const kind of [K.budget,K.writes]){const previous=store.get(kind,channel.id)||{};store.put(kind,channel.id,{...previous,retryAt:Math.max(previous.retryAt||0,retryAt)});}});
        throw fail('META_RATE_LIMIT','Meta 요청 한도를 다 썼어요. 잠시 후 다시 확인해 주세요.',429,{retryable:true});
      }
      if([401,403].includes(status)||[102,190,200,283,459].includes(code))throw fail('AUTH_REQUIRED','댓글 토큰 또는 관리 권한을 다시 연결해 주세요.');
      if(status<200||status>=300||data?.error)throw fail('COMMENT_UNAVAILABLE','댓글이 삭제됐거나 이 계정으로는 볼 수 없어요.');
      return data;
    }
    if(channel.platform==='facebook'&&credentials.authType==='facebook-user'){
      let match,after;for(let page=0;page<5;page++){const result=await api('me/accounts',{fields:'id,access_token,tasks',limit:100,after});if(!Array.isArray(result.data))throw fail('META_INVALID_RESPONSE','Facebook 페이지 목록을 불러오지 못했어요.',502);match=result.data.find(row=>row.id===channel.externalId);if(match)break;const next=result.paging?.cursors?.after;if(!result.paging?.next||typeof next!=='string'||next.length>2000||next===after)break;after=next;}
      if(!match?.access_token||!match.tasks?.includes('MODERATE'))throw fail('PAGE_ACCESS_REQUIRED','연결한 Facebook 페이지의 MODERATE 관리 권한을 확인해 주세요.');token=match.access_token;
    }
    let account=await api(channel.platform==='instagram'&&!direct?(credentials.accountId||channel.externalId):'me',{fields:channel.platform==='instagram'?(direct?'id,user_id,username':'id,username'):'id,name'});
    if(direct)account=instagramIdentity(account,{requireUserId:credentials.metaIdentityVersion===1});
    if(account.id!==channel.externalId||channel.platform==='instagram'&&channel.handle&&String(account.username||'').toLowerCase()!==channel.handle.replace(/^@/,'').toLowerCase())throw fail('ACCOUNT_MISMATCH','SNS에서 확인한 발신 계정이 선택한 계정과 달라요.');
    return {api,check,account};
  }
  async function youtubeSession(channel,credentials,context,check){
    const token=credentials.accessToken;
    async function api(path,params={},method='GET',body){
      check();reserve(channel.id,method==='POST',true);const url=new URL('/youtube/v3/'+path,'https://www.googleapis.com');for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,String(value));
      let response;try{response=await fetchImpl(url.href,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},body:method==='POST'?JSON.stringify(body):undefined,signal:context.signal?AbortSignal.any([context.signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail('YOUTUBE_NETWORK','YouTube에서 응답을 받지 못했어요.',502,{uncertain:method==='POST',retryable:method==='GET'});}
      if(method==='GET')check();let data;try{if(Number(response.headers?.get?.('content-length')||0)>2*1024*1024)throw Error();const raw=await response.text();if(Buffer.byteLength(raw)>2*1024*1024)throw Error();data=JSON.parse(raw);}catch{throw fail('YOUTUBE_INVALID_RESPONSE','YouTube 응답을 읽을 수 없어요.',502,{uncertain:method==='POST'});}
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
      if(status<200||status>=300||data?.error)throw fail('COMMENT_UNAVAILABLE','댓글이 삭제됐거나 이 채널로는 답장할 수 없어요.');
      return data;
    }
    const mine=await api('channels',{part:'id',mine:'true',maxResults:50});
    if(!Array.isArray(mine?.items)||!mine.items.some(item=>item?.id===channel.externalId)||credentials.accountId&&credentials.accountId!==channel.externalId)throw fail('ACCOUNT_MISMATCH','YouTube에서 확인한 발신 채널이 선택한 채널과 달라요.');
    return {api,check,account:{id:channel.externalId},youtube:true};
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
  function priorOwnReplyIds(row,channel,evidence){
    const valid=ids(channel.platform).comment,found=new Set();
    const add=values=>{for(const value of values){if(found.size>=500)return;if(valid(value))found.add(value);}};
    add(Array.isArray(evidence?.listedReplyIds)?evidence.listedReplyIds:[]);
    add((Array.isArray(evidence?.ownReplies)?evidence.ownReplies:[]).map(reply=>reply?.id));
    add([...(row.externalReplyEvidence?.replyIds||[]),...(inboxReplyState(row,channel).observedReply?.replyIds||[]),...(Array.isArray(row.metaReplyProofIds)?row.metaReplyProofIds:[])]);
    if(found.size<500)add(store.all('socialInbox').filter(child=>child.channelId===channel.id&&child.parentExternalId===row.externalId&&child.sourceAccountId===channel.externalId&&child.metaAccountReply&&child.metaAccountReply.deleted!==true).map(child=>child.externalId).sort());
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
  async function inspectFacebookPostMembership(session,row){
    // Meta can omit Comment.object even when the field is requested (2026-10-15
    // live Page test). Only a complete bounded scan of this owned post can replace
    // that missing relationship; an explicit different object is never replaced.
    const cursors=new Set(),seenIds=new Set();let after,matches=0;
    for(let page=0;page<4;page++){
      const result=await session.api(row.nativePostId+'/comments',{fields:'id,message,parent,is_hidden,is_private',filter:'toplevel',order:'reverse_chronological',limit:50,after});
      if(!Array.isArray(result.data)||result.data.length>50)throw fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글 목록을 확인하지 못했어요. SNS 원문을 확인해 주세요.');
      for(const comment of result.data){
        if(!id(comment?.id)||seenIds.has(comment.id))throw fail('COMMENT_PROOF_INCOMPLETE','게시물 댓글 목록이 겹치거나 식별자가 불분명해요. 다시 확인해 주세요.');seenIds.add(comment.id);
        if(comment.id!==row.externalId)continue;matches++;
        if(comment.parent?.id||comment.is_hidden===true||comment.is_private===true||typeof comment.message!=='string'||comment.message.trim()!==row.text)throw fail('COMMENT_MISMATCH','게시물 목록에서 원댓글의 내용이나 구조가 달라졌어요. 댓글을 다시 수집해 주세요.');
      }
      if(!result.paging?.next){if(matches!==1)throw fail('COMMENT_MISMATCH','선택한 게시물의 원댓글인지 확인하지 못했어요. 댓글을 다시 수집해 주세요.');return;}
      const cursor=result.paging?.cursors?.after;
      if(typeof cursor!=='string'||!cursor||cursor.length>2000||/[\s\u0000-\u001f\u007f]/.test(cursor)||cursors.has(cursor))throw fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글 목록을 끝까지 확인하지 못했어요. SNS 원문을 확인해 주세요.');
      cursors.add(cursor);after=cursor;
    }
    throw fail('COMMENT_PROOF_INCOMPLETE','게시물의 원댓글이 많아 확인 범위를 넘었어요. SNS 원문에서 확인해 주세요.');
  }
  async function inspectComment(session,row,channel,{allowReadOnly=false}={}){
    if(channel.platform==='youtube')return inspectYouTubeComment(session,row,channel,{allowReadOnly});
    if(channel.platform==='threads')return inspectThreadsComment(session,row,channel,{allowReadOnly});
    const ig=channel.platform==='instagram',comment=await session.api(row.externalId,{fields:ig?'id,text,username,media,parent_id,hidden':'id,message,from,parent,object,can_comment,is_hidden,is_private'});
    if(comment.id!==row.externalId||comment.hidden||comment.is_hidden||comment.is_private||!ig&&comment.can_comment!==true)throw fail('COMMENT_UNAVAILABLE','지금은 이 댓글에 답장할 수 없어요. SNS에서 댓글 상태를 확인해 주세요.');
    const missingFacebookObject=!ig&&comment.object==null;
    if(comment.parent_id||comment.parent?.id||!missingFacebookObject&&String(ig?comment.media?.id:comment.object?.id)!==row.nativePostId)throw fail('COMMENT_MISMATCH','원댓글이 달린 게시물이나 댓글 구조가 바뀌었어요. 댓글을 다시 수집해 주세요.');
    const remoteText=ig?comment.text:comment.message;if(typeof remoteText!=='string'||remoteText.trim()!==row.text)throw fail('COMMENT_CHANGED','원댓글 내용이 달라졌어요. 댓글을 다시 수집한 뒤 답장해 주세요.');
    const post=await session.api(row.nativePostId,{fields:ig?'id,owner':'id,from'}),owner=ig?post.owner?.id:post.from?.id;
    const owned=owner===session.account.id||ig&&session.account.appScopedId&&owner===session.account.appScopedId;
    if(post.id!==row.nativePostId||!owned||!ig&&!row.nativePostId.startsWith(channel.externalId+'_'))throw fail('ACCOUNT_MISMATCH','발신 계정의 게시물인지 확인할 수 없어요.');
    if(missingFacebookObject)await inspectFacebookPostMembership(session,row);session.check();return {comment,verifiedPostId:row.nativePostId,verifiedAccountId:session.account.id};
  }
  async function inspectExistingReplies(session,row,channel,attempt=null){
    if(channel.platform==='youtube')return inspectYouTubeReplies(session,row,channel,attempt);
    if(channel.platform==='threads')return inspectThreadsReplies(session,row,channel,attempt);
    const ig=channel.platform==='instagram',owners=new Set([session.account.id,session.account.appScopedId].filter(Boolean)),replies=new Map(),own=[],cursors=new Set();let after;
    for(let page=0;page<4;page++){
      const result=await session.api(row.externalId+(ig?'/replies':'/comments'),{fields:ig?'id,from,user,parent_id,timestamp,hidden':'id,from,parent,created_time,is_hidden,is_private',limit:50,after});
      if(!Array.isArray(result.data)||result.data.length>50)throw fail('REPLY_HISTORY_INVALID','기존 답장 목록을 확인하지 못했어요. 다시 확인해 주세요.');
      for(const reply of result.data){
        if(!id(reply?.id))throw fail('REPLY_HISTORY_INVALID','기존 답장의 식별자를 확인하지 못했어요.');
        const parent=ig?reply.parent_id:reply.parent?.id;if(parent&&parent!==row.externalId)throw fail('REPLY_HISTORY_INVALID','기존 답장이 이 원댓글에 속하는지 확인하지 못했어요.');
        const authors=[reply.from?.id,reply.user?.id].filter(value=>id(value));
        if(!authors.length)throw fail('REPLY_AUTHOR_UNVERIFIED','기존 답장의 발신 계정을 확인하지 못했어요. SNS 원문에서 답장을 확인해 주세요.');
        if(authors.some(value=>owners.has(value))){
          if(authors.some(value=>!owners.has(value)))throw fail('REPLY_AUTHOR_UNVERIFIED','기존 답장의 발신 계정 정보가 서로 달라요. SNS 원문을 확인해 주세요.');
          const at=ig?reply.timestamp:reply.created_time,when=Number.isFinite(Date.parse(at))?new Date(at).toISOString():null;own.push({id:reply.id,at:when,hidden:!!(reply.hidden||reply.is_hidden||reply.is_private)});if(!reply.hidden&&!reply.is_hidden&&!reply.is_private)replies.set(reply.id,{id:reply.id,at:when});
        }
      }
      if(!result.paging?.next){
        const sorted=[...replies.values()].sort((a,b)=>(b.at||'').localeCompare(a.at||'')||b.id.localeCompare(a.id)),ids=sorted.map(value=>value.id);
        return {source:'meta-read',method:'author-id-match',connectionVersion:channel.connectionVersion,sourceAccountId:channel.externalId,latestReplyExternalId:sorted[0]?.id||null,latestReplyAt:sorted[0]?.at||null,observedAt:now(),replyCount:ids.length,replyIds:ids.slice(0,20),replySetHash:replySetHash(ids),complete:true,verifiedReplyIds:ids,ownReplies:own};
      }
      const cursor=result.paging?.cursors?.after;if(typeof cursor!=='string'||!cursor||cursor.length>2000||/[\u0000-\u001f\u007f]/.test(cursor)||cursors.has(cursor))throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장 목록을 끝까지 확인하지 못했어요. SNS 원문을 확인해 주세요.');after=cursor;cursors.add(cursor);
    }
    throw fail('REPLY_HISTORY_INCOMPLETE','기존 답장이 많아 이번 확인 범위를 넘었어요. SNS 원문에서 확인해 주세요.');
  }
  function recordObservation(user,row,channel,evidence,generation,context){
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
      for(const child of store.all('socialInbox'))if(child.channelId===channel.id&&child.sourceAccountId===channel.externalId&&child.nativePostId===row.nativePostId&&child.parentExternalId===row.externalId&&child.metaAccountReply?.connectionVersion===channel.connectionVersion){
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
    const issue=itemIssue(row,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);assertUnblocked(row);const message=text(input.text,2000,'최종 답장',true),sourceHash=hash(fieldsOf(row));if(channel.platform==='threads'&&threadsTextLength(message)>THREADS_MAX_CHARS)throw fail('INVALID_INPUT','Threads 답장은 500자까지 보낼 수 있어요.',400);let generation=binding(channel.id);
    const check=()=>{const live=getItem(user,row.id,context).row;if(live.revision!==row.revision||hash(fieldsOf(live))!==sourceHash||binding(channel.id)!==generation)throw fail('PREVIEW_CHANGED','댓글·담당·계정 중 바뀐 것이 있어요. 미리보기를 다시 확인해 주세요.');};
    // A read-only preview can renew first, then pin the exact token for approval.
    // Sending an existing preview still requires its original full binding.
    generation=await renewBeforeRead(user,channel,context);check();
    const session=await accountSession(user,channel,context,generation,true);await inspectComment(session,row,channel);check();assertUnblocked(row);
    const evidence=await inspectExistingReplies(session,row,channel);check();row=recordObservation(user,row,channel,evidence,generation,context);const observationKey=observedReplyAcknowledgmentKey(row,channel);
    if(observationKey&&input.observedReplyAcknowledgmentKey!==observationKey)throw fail('EXISTING_REPLY_REQUIRES_CONFIRMATION','SNS에서 이미 보낸 답장이 있어요. 기존 답장을 확인하고 추가 답장 여부를 선택해 주세요.');
    for(const old of store.all(K.previews))if(old.expiresAt<new Date(stamp()-86400000).toISOString())store.remove(K.previews,old.id);
    if(store.all(K.previews).filter(p=>p.createdBy===user.id&&p.expiresAt>now()).length>=100)throw fail('PREVIEW_LIMIT','열려 있는 답장 미리보기가 너무 많아요. 잠시 후 다시 시도해 주세요.',429);
    const previewId=randomUUID(),raw=randomBytes(32).toString('base64url'),idempotencyKey=randomUUID(),at=now(),publicPreview={id:previewId,inboxId:row.id,revision:row.revision,account:{channelId:channel.id,name:channel.displayName||channel.name||channel.handle||channel.id,platform:channel.platform,profile:channel.handle||channel.url||''},comment:{id:row.externalId,text:row.text,author:row.author||'',url:row.url||'',postId:row.nativePostId},text:message,expiresAt:new Date(stamp()+2*MINUTE).toISOString()};
    publicPreview.observedReply=inboxReplyState(row,channel).observedReply;
    const saved={...publicPreview,createdBy:user.id,createdAt:at,tokenHash:hash(raw),idempotencyKey,generation,sourceHash,observationKey,priorOwnReplyIds:priorOwnReplyIds(row,channel,evidence),sourceAccountId:row.sourceAccountId,dedupeKey:hash([channel.platform,row.sourceAccountId,row.externalId,message])};
    store.transaction(()=>{check();store.put(K.previews,previewId,saved);});return {preview:publicPreview,confirmationToken:raw,idempotencyKey};
  },context.signal);}
  function finish(attempt,outcome){
    return store.transaction(()=>{const live=store.get(K.attempts,attempt.id);if(!live||!(['preparing','submitting'].includes(live.status)||live.status==='unknown'&&(outcome.status==='sent'||outcome.status==='failed'&&outcome.verifiedAbsent===true)||live.status==='failed'&&live.errorCode==='REPLY_NOT_POSTED'&&outcome.status==='sent'))return live;const next={...live,...outcome,...(outcome.status==='sent'?{verifiedAbsent:false}:{}),leaseUntil:null,updatedAt:now()};store.put(K.attempts,next.id,next);
      if(next.status==='sent'){const row=store.get('socialInbox',next.inboxId);if(row&&hash(fieldsOf(row))===next.sourceHash)store.put('socialInbox',row.id,{...row,outboundSent:true,outboundAttemptId:next.id,outboundSentAt:next.sentAt,revision:row.revision+1,updatedAt:now()});}
      return next;});
  }
  function send(user,input={},context={}){return run(async signal=>{
    context={...context,signal};const saved=store.get(K.previews,text(input.previewId,100,'미리보기 ID',true));if(!saved||saved.createdBy!==user?.id||hash(text(input.confirmationToken,100,'확인 토큰',true))!==saved.tokenHash||input.idempotencyKey!==saved.idempotencyKey)throw fail('CONFIRMATION_REQUIRED','전송할 답장의 최종 미리보기를 다시 확인해 주세요.');
    const {row,channel}=getItem(user,saved.inboxId,context);const prior=store.get(K.attempts,saved.idempotencyKey);if(prior)return {attempt:attemptView(normalizeLease(prior))};
    const check=()=>{const live=getItem(user,saved.inboxId,context).row;if(saved.expiresAt<=now()||live.revision!==saved.revision||hash(fieldsOf(live))!==saved.sourceHash||binding(channel.id)!==saved.generation)throw fail('PREVIEW_CHANGED','미리보기가 만료됐거나 내용·계정이 바뀌었어요. 미리보기를 다시 확인해 주세요.');const issue=itemIssue(live,channel,credentialsFor(channel));if(issue)throw fail(issue[0],issue[1]);};check();
    if(channel.platform==='threads'&&threadsTextLength(saved.text)>THREADS_MAX_CHARS)throw fail('INVALID_INPUT','Threads 답장은 500자까지 보낼 수 있어요.',400);
    let attempt=store.transaction(()=>{check();const duplicateId=store.get(K.dedupe,saved.dedupeKey)?.attemptId,duplicate=duplicateId?normalizeLease(store.get(K.attempts,duplicateId)):null;if(duplicate&&ACTIVE.has(duplicate.status))return duplicate;assertUnblocked(row);
      const value={id:saved.idempotencyKey,inboxId:row.id,channelId:channel.id,platform:channel.platform,sourceAccountId:saved.sourceAccountId,externalId:row.externalId,nativePostId:row.nativePostId,sourceHash:saved.sourceHash,text:saved.text,priorOwnReplyIds:Array.isArray(saved.priorOwnReplyIds)?saved.priorOwnReplyIds:[],status:'preparing',generation:saved.generation,createdBy:user.id,createdAt:now(),updatedAt:now(),leaseUntil:new Date(stamp()+2*MINUTE).toISOString(),retryable:false};store.put(K.attempts,value.id,value);store.put(K.dedupe,saved.dedupeKey,{id:saved.dedupeKey,attemptId:value.id});return value;});
    if(attempt.id!==saved.idempotencyKey)return {attempt:attemptView(attempt)};
    try{
      const session=await accountSession(user,channel,context,saved.generation,true);await inspectComment(session,row,channel);check();
      const evidence=await inspectExistingReplies(session,row,channel);check();const observed=recordObservation(user,row,channel,evidence,saved.generation,context);
      if(observedReplyAcknowledgmentKey(observed,channel)!==(saved.observationKey??null))throw fail('REPLY_HISTORY_CHANGED','미리보기 뒤 SNS의 답장 내역이 달라졌어요. 기존 답장을 확인하고 새로 미리보기를 만들어 주세요.');
      check();
      store.transaction(()=>{check();const live=store.get(K.attempts,attempt.id);if(live.status!=='preparing')throw fail('ALREADY_SUBMITTED','이미 처리 중인 답장이에요.');attempt={...live,status:'submitting',submittedAt:now(),priorOwnReplyIds:[...new Set([...priorOwnReplyIds(observed,channel,evidence),...(live.priorOwnReplyIds||[])])].slice(0,500),leaseUntil:new Date(stamp()+2*MINUTE).toISOString()};store.put(K.attempts,attempt.id,attempt);});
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
      const youtube=channel.platform==='youtube',result=youtube?await session.api('comments',{part:'snippet'},'POST',{snippet:{parentId:row.externalId,textOriginal:saved.text}}):await session.api(row.externalId+(channel.platform==='instagram'?'/replies':'/comments'),{message:saved.text},'POST');if(!(youtube?ids('youtube').comment(result?.id):id(result?.id)))throw fail('REPLY_RESULT_UNKNOWN','답장 접수 ID를 받지 못했어요.',502,{uncertain:true});
      attempt=finish(attempt,{status:'sent',remoteReplyId:result.id,sentAt:now(),observedAt:now(),retryable:false,message:'SNS가 답장을 등록했다고 응답했어요.',errorCode:null});
      }
    }catch(error){const safe=error.replySafe?error:fail('REPLY_FAILED','답장 요청을 처리하지 못했어요. 계정과 권한을 확인해 주세요.',502),uncertain=attempt.status==='submitting'&&(safe.uncertain===true||!error.replySafe);attempt=finish(attempt,{status:uncertain?'unknown':'failed',retryable:!uncertain,errorCode:uncertain?'REPLY_RESULT_UNKNOWN':safe.code,message:uncertain?'전송됐는지 알 수 없어요. SNS에서 답장이 올라갔는지 확인하기 전까지 다시 보내지 않아요.':safe.message});}
    actor(user,channel.id,context);return {attempt:attemptView(attempt)};
  },context.signal);}
  // A hidden or private own reply with the exact text was still posted; it proves the send and is marked as hidden.
  const hiddenOnPlatform=remote=>remote?.hidden===true||remote?.is_hidden===true||remote?.is_private===true;
  function replyProof(remote,replyId,attempt,session,channel,originalProof){
    const ig=channel.platform==='instagram',parent=ig?remote.parent_id:remote.parent?.id,owner=ig?(remote.user?.id||remote.from?.id):remote.from?.id,body=ig?remote.text:remote.message,postId=ig?remote.media?.id:remote.object?.id;
    const owned=owner===session.account.id||ig&&session.account.appScopedId&&owner===session.account.appScopedId;
    const postMatches=postId===attempt.nativePostId||!ig&&remote.object==null&&originalProof?.comment?.id===attempt.externalId&&originalProof.verifiedPostId===attempt.nativePostId&&originalProof.verifiedAccountId===session.account.id;
    if(remote.id!==replyId||parent!==attempt.externalId||!owned||body!==attempt.text||!postMatches)throw fail('REPLY_PROOF_MISMATCH','SNS 답장의 계정·원댓글·게시물·최종 문구가 전송 기록과 맞지 않아요.');
    const timestamp=ig?remote.timestamp:remote.created_time,sentAt=Number.isFinite(Date.parse(timestamp))?new Date(timestamp).toISOString():null;if(sentAt&&Date.parse(sentAt)<Date.parse(attempt.createdAt)-5*MINUTE)throw fail('REPLY_PROOF_MISMATCH','이번 전송 요청보다 먼저 작성된 답장이에요.');
    return sentAt;
  }
  function reconcile(user,input={},context={}){return run(async signal=>{
    context={...context,signal};let attempt=normalizeLease(store.get(K.attempts,text(input.attemptId,100,'답장 기록 ID',true)));if(!attempt)throw fail('REPLY_NOT_FOUND','답장 전송 기록을 찾을 수 없어요.',404);
    const {row,channel}=getItem(user,attempt.inboxId,context),replyId=ids(channel.platform).comment(input.remoteReplyId);if(!replyId)throw fail('INVALID_REPLY_ID','SNS에서 확인한 답장 번호를 넣어 주세요.',400);
    if(attempt.status==='sent'&&attempt.remoteReplyId===replyId)return {attempt:attemptView(attempt)};
    if(store.all(K.attempts).some(other=>other.id!==attempt.id&&other.remoteReplyId===replyId))throw fail('REPLY_ALREADY_RECORDED','이 답장 ID는 다른 전송 기록에 이미 연결돼 있어요.',409);if(attempt.status!=='unknown')throw fail('RECONCILE_NOT_NEEDED','전송 여부를 모르는 답장만 SNS 답장 ID로 확인할 수 있어요.');
    const generation=await renewBeforeRead(user,channel,context),check=()=>{const current=getItem(user,row.id,context).row;if(binding(channel.id)!==generation||channel.platform!==attempt.platform||current.externalId!==attempt.externalId||current.nativePostId!==attempt.nativePostId||current.sourceAccountId!==attempt.sourceAccountId||current.source!=='api:'+channel.platform)throw fail('CONNECTION_CHANGED','원댓글이나 발신 계정이 바뀌었어요.');};check();
    // Threads reconcile only reads (GET), so a write grant revoked since the send never blocks it.
    const session=await accountSession(user,channel,context,generation,channel.platform!=='threads');
    // GB2: a Threads reply id is linked only when this attempt's container was PUBLISHED. Without a container
    // (threads_publish never called) or with an ERROR / EXPIRED one, the attempt was not posted and no id is linked.
    if(session.threads){
      const settled=attempt.creationId?await threadsContainerGate(user,session,attempt,check):(check(),settleThreadsNotPosted(user,attempt,null,NO_CONTAINER_MESSAGE));
      if(settled)throw fail('REPLY_NOT_POSTED','이 Threads 답장은 게시되지 않아 답장 ID를 연결할 수 없어요. 미리보기부터 다시 보낼 수 있어요.',409,{attempt:attemptView(settled)});
    }
    const originalProof=await inspectComment(session,row,channel,{allowReadOnly:true});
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
    const generation=await renewBeforeRead(user,channel,context),check=()=>{const current=getItem(user,row.id,context).row;if(binding(channel.id)!==generation||channel.platform!==attempt.platform||current.externalId!==attempt.externalId||current.nativePostId!==attempt.nativePostId||current.sourceAccountId!==attempt.sourceAccountId||current.source!=='api:'+channel.platform)throw fail('CONNECTION_CHANGED','원댓글이나 발신 계정이 바뀌었어요.');};check();
    const session=await accountSession(user,channel,context,generation,channel.platform!=='threads');
    // GB3 / GB6: a Threads attempt is settled from its container before the comment is read, so a hidden or deleted
    // comment never blocks it. Without a creationId threads_publish was never called: the attempt was not posted.
    if(session.threads){
      if(!attempt.creationId){check();attempt=settleThreadsNotPosted(user,attempt,null,NO_CONTAINER_MESSAGE);return {attempt:attemptView(attempt)};}
      return recheckThreadsContainer(user,session,row,channel,attempt,check);
    }
    const originalProof=await inspectComment(session,row,channel,{allowReadOnly:true});check();
    const evidence=await inspectExistingReplies(session,row,channel,attempt);check();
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
  function health(user){
    const live=store.get('users',user?.id);
    return {provider:'meta',intervalMinutes:60,channels:live?.active?store.all('channels').filter(c=>c.active!==false&&!c.hidden&&canReadChannel(live,c)).map(c=>{
      const local=localIssue(c,credentialsFor(c)),reply=localIssue(c,credentialsFor(c),true),stored=store.get(K.health,c.id),saved=stored?.generation===binding(c.id)?stored:null,youtube=c.platform==='youtube',threads=c.platform==='threads';
      return {channelId:c.id,provider:youtube?'youtube':threads?'threads':'meta',state:local?['AUTH_REQUIRED','SCOPES_REQUIRED'].includes(local[0])?'auth_required':'unconfigured':['AUTH_REQUIRED','SCOPES_REQUIRED'].includes(saved?.errorCode)?'auth_required':saved?.state||'unknown',apiState:saved?.apiState||'unknown',checkedAt:saved?.checkedAt||null,lastAttemptAt:saved?.lastAttemptAt||null,nextCheckAt:saved?.nextCheckAt||null,stale:!saved?.checkedAt||stamp()-Date.parse(saved.checkedAt)>HOUR,message:local?.[1]||saved?.message||(youtube?'아직 YouTube 채널 연결을 점검하지 않았어요.':threads?'아직 Threads 계정 연결을 점검하지 않았어요.':'아직 Meta 계정 연결을 점검하지 않았어요.'),errorCode:local?.[0]||saved?.errorCode||null,canCheck:canWriteChannel(live,c)&&!local,canReply:canWriteChannel(live,c)&&!reply&&!['ACCOUNT_MISMATCH','AUTH_REQUIRED','SCOPES_REQUIRED'].includes(saved?.errorCode),missingScopes:reply?.[2]||[]};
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
  return {workspace,preview,send,reconcile,recheck,health,checkHealth,scanHealthDue,waitForIdle,stop};
}
