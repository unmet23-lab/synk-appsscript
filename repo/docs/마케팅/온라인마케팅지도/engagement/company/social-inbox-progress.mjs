import {createHash} from 'node:crypto';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const graphId=value=>typeof value==='string'&&/^\d{1,50}(?:_\d{1,50})?$/.test(value);
// YouTube Data API v3 ids. Comment and thread ids are opaque; a reply id is "<parent>.<reply>".
export const youtubeCommentId=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{8,120}$/.test(value);
export const youtubeVideoId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{11}$/.test(value);
export const youtubeChannelId=value=>typeof value==='string'&&/^UC[A-Za-z0-9_-]{22}$/.test(value);
// Meta keeps its strict numeric Graph ids; only a task marked youtube may carry YouTube ids.
const remoteIds=platform=>platform==='youtube'?{comment:youtubeCommentId,post:youtubeVideoId,author:youtubeChannelId}:{comment:graphId,post:graphId,author:graphId};
// A reset cursor (another binding, invalid progress) keeps the saved revision, so the revision never goes back.
const baseRevision=saved=>Number.isSafeInteger(saved?.revision)&&saved.revision>=0?saved.revision:0;
export const validInboxCursor=value=>typeof value==='string'&&value.length>0&&value.length<=2000&&!/[\s\x00-\x1f\x7f]/.test(value);

// The cursor is never a URL. Only these server-created tasks may choose an edge.
export function inboxProgressBinding(channel,settings,credentials,actor){
  return hash([channel.id,channel.platform,channel.externalId,channel.handle,channel.connectionVersion||0,channel.ownerIds,channel.teamId,channel.active,channel.hidden,settings.version,settings.updatedBy,actor?.active,actor?.role,actor?.teamId,credentials.authType,credentials.apiVersion,credentials.accountId,credentials.appScopedId,credentials.accessToken]);
}
export function newInboxTraversal(){return [{kind:'posts',after:null,cursors:[]}];}
const validTime=(value,at)=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value&&Date.parse(value)<=Date.parse(at);
function validTask(task,at){
  if(!task||typeof task!=='object')return false;
  if(['item','reply-end','replies'].includes(task.kind)&&(!validTime(task.startedAt,at)||!['recent','history'].includes(task.scanLane)))return false;
  if(['item','reply-end'].includes(task.kind)&&(!validTime(task.observedAt,at)||task.startedAt>task.observedAt))return false;
  const ids=remoteIds(task.platform);if(task.platform!==undefined&&task.platform!=='youtube')return false;
  if(task.kind==='item'){
    if(task.fromPostCommentsEdge!==undefined&&typeof task.fromPostCommentsEdge!=='boolean')return false;
    if(task.fromPostCommentsEdge===true){
      if(task.platform!==undefined||!ids.post(task.sourcePostId)||task.sourcePostId!==task.item?.nativePostId)return false;
    }else if(task.sourcePostId!==undefined)return false;
    return ids.comment(task.item?.externalId)&&ids.post(task.item?.nativePostId)&&(!task.item.parentExternalId||ids.comment(task.item.parentExternalId))&&(task.item.authorExternalId==null||ids.author(task.item.authorExternalId))&&(task.item.isOwnComment===undefined||typeof task.item.isOwnComment==='boolean')&&typeof task.item.text==='string'&&task.item.text.length<=10000&&typeof task.item.accountReply==='boolean'&&typeof task.item.hiddenAccountReply==='boolean'&&typeof task.item.authorKnown==='boolean'&&typeof task.scanId==='string'&&task.scanId.length<=80;
  }
  if(task.fromPostCommentsEdge!==undefined||task.sourcePostId!==undefined)return false;
  if(task.kind==='reply-end')return ids.comment(task.parentId)&&ids.post(task.postId)&&typeof task.scanId==='string'&&task.scanId.length<=80&&typeof task.complete==='boolean';
  if(!['posts','comments','replies'].includes(task.kind)||task.after!==null&&!validInboxCursor(task.after)||!Array.isArray(task.cursors)||task.cursors.length>100||task.cursors.some(x=>typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x)))return false;
  if(task.kind!=='posts'&&(!ids.post(task.post?.id)||typeof task.post?.url!=='string'||task.post.url.length>4096))return false;
  return task.kind!=='replies'||ids.comment(task.parentId)&&typeof task.scanId==='string'&&task.scanId.length<=80;
}
export function loadInboxProgress(saved,binding,at=new Date().toISOString()){
  const base={schema:1,binding,revision:baseRevision(saved),history:null,historyCompletedAt:null,lastCheckpointAt:null};
  if(!saved)return {...base,resetReason:null};
  if(saved.binding!==binding)return {...base,resetReason:'connection-changed'};
  if(saved.schema!==1||saved.history!==null&&(!Array.isArray(saved.history)||saved.history.length>4000||!saved.history.every(task=>validTask(task,at)))||JSON.stringify(saved).length>3*1024*1024)return {...base,resetReason:'invalid-progress'};
  return structuredClone(saved);
}
export function nextInboxPage(result,current){
  if(!result.paging?.next)return {after:null,cursors:current.cursors,complete:true};
  const after=result.paging?.cursors?.after;
  if(!validInboxCursor(after))return {after:null,cursors:[],complete:false};
  const digest=hash(after);
  if(after===current.after||current.cursors.includes(digest))return {after:null,cursors:[],complete:false};
  return {after,cursors:[...current.cursors.slice(-99),digest],complete:false};
}
export function inboxProgressView(progress,counts={}){
  return {mode:'recent-and-history',historyPending:Boolean(progress?.history?.length),historyCompletedAt:progress?.historyCompletedAt||null,lastCheckpointAt:progress?.lastCheckpointAt||null,recentPostsChecked:counts.recentPosts||0,historyPostsChecked:counts.historyPosts||0,recentCommentsReceived:counts.recentComments||0,historyCommentsReceived:counts.historyComments||0,resetReason:progress?.resetReason||null};
}

// YouTube keeps one history page cursor instead of Meta's task list. It is bound only to the channel's connection
// generation and the inbox setting version: Google access tokens renew hourly, so a token-bound cursor would restart
// every hour. A page cut by a limit stays as the cursor together with the top-level comment ids already handled on it.
export function youtubeProgressBinding(channel,settings){
  return hash(['youtube',channel.id,channel.platform,channel.externalId,channel.connectionVersion||0,settings?.version||null]);
}
export function loadYouTubeProgress(saved,binding){
  const base={schema:1,platform:'youtube',binding,revision:baseRevision(saved),historyPending:false,historyPageToken:null,historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null,smallTurn:null,replyCursors:[],recentCatchup:[],recentGapLost:false,historyFullSweep:false,gapResweepNeeded:false};
  if(!saved)return {...base,resetReason:null};
  if(saved.binding!==binding)return {...base,resetReason:'connection-changed'};
  const valid=saved.schema===1&&saved.platform==='youtube'&&typeof saved.historyPending==='boolean'&&
    (saved.historyPageToken===null||validInboxCursor(saved.historyPageToken))&&
    Array.isArray(saved.historySkipIds)&&saved.historySkipIds.length<=50&&saved.historySkipIds.every(youtubeCommentId)&&
    (saved.historyPending||saved.historyPageToken===null&&!saved.historySkipIds.length)&&
    (saved.historyCompletedAt===null||typeof saved.historyCompletedAt==='string'&&Number.isFinite(Date.parse(saved.historyCompletedAt)));
  if(!valid)return {...base,resetReason:'invalid-progress'};
  // Long threads' remaining replies (see social-inbox-provider resumeReplies), oldest first. A malformed cursor is dropped
  // alone; a saved single replyCursor (before replyCursors) is read as a one-item queue. A cursor is only a place to resume
  // saving rows: { parentId, videoId, pageToken, seenIds }. Fields an older release kept for a listing carried over several
  // runs (fromStart, fullOwnIds, fullListedIds, fullUnverified, fullOverflow, fullStartedAt) are dropped on load: reply
  // evidence now comes only from what one run read (see social-inbox-provider resumeReplyCursor).
  const queue=Array.isArray(saved.replyCursors)?saved.replyCursors:saved.replyCursor?[saved.replyCursor]:[],replyCursors=[];
  for(const reply of queue)if(validReplyCursor(reply)&&!replyCursors.some(other=>other.parentId===reply.parentId))replyCursors.push({parentId:reply.parentId,videoId:reply.videoId,pageToken:reply.pageToken,seenIds:[...reply.seenIds]});
  // Gaps the newest pass left while history was pending (see social-inbox-provider recentCatchup), newest first.
  // A malformed gap is dropped alone, like a reply cursor. beforeRevision is the progress revision before the newest pass
  // that opened the gap: only a comment first saved before it can close the gap. A gap saved without a valid one (by an
  // older release) has no safe lower edge: it is dropped as lost, so history restarts from the newest page (recentGapLost
  // with historyFullSweep false, see social-inbox-provider loseGap) instead of letting a newer comment close it.
  const gaps=(Array.isArray(saved.recentCatchup)?saved.recentCatchup:[]).filter(validCatchup),bounded=gap=>Number.isSafeInteger(gap.beforeRevision)&&gap.beforeRevision>=0;
  const legacyGap=gaps.some(gap=>!bounded(gap));
  const recentCatchup=gaps.filter(bounded).slice(0,YOUTUBE_RECENT_CATCHUP).map(gap=>({token:gap.token,skip:[...gap.skip],beforeRevision:gap.beforeRevision}));
  const {replyCursor:_legacy,...clone}=structuredClone(saved);
  // recentGapLost: an expired gap cursor was dropped unfilled; it clears only when a newest pass reads to the oldest page
  // or history read from the newest page (historyFullSweep) reaches the oldest page. Progress saved before historyFullSweep
  // loads it as false, so a lost gap carried over restarts history from the newest page (see social-inbox-provider).
  // gapResweepNeeded: a gap was lost while such a sweep was already part-way; that sweep goes on and another one follows.
  return {...clone,replyCursors:replyCursors.slice(-YOUTUBE_REPLY_CURSORS),recentCatchup,recentGapLost:Boolean(saved.recentGapLost)||legacyGap,historyFullSweep:legacyGap?false:Boolean(saved.historyFullSweep),gapResweepNeeded:legacyGap?false:Boolean(saved.gapResweepNeeded),resetReason:null};
}
// At most this many gaps in the newest pages wait to be filled; a newer gap pushes out the oldest.
export const YOUTUBE_RECENT_CATCHUP=5;
function validCatchup(gap){
  return Boolean(gap&&typeof gap==='object'&&(gap.token===null||validInboxCursor(gap.token))&&Array.isArray(gap.skip)&&gap.skip.length<=50&&gap.skip.every(youtubeCommentId));
}
// At most this many long threads wait for their remaining replies; a new one beyond it pushes out the oldest (FIFO).
export const YOUTUBE_REPLY_CURSORS=5;
function validReplyCursor(reply){
  return Boolean(reply&&typeof reply==='object'&&youtubeCommentId(reply.parentId)&&youtubeVideoId(reply.videoId)&&
    (reply.pageToken===null||validInboxCursor(reply.pageToken))&&Array.isArray(reply.seenIds)&&reply.seenIds.length<=100&&reply.seenIds.every(youtubeCommentId));
}
export function youtubeProgressView(progress,counts={}){
  return {mode:'recent-and-history',historyPending:progress?.historyPending===true,historyCompletedAt:progress?.historyCompletedAt||null,lastCheckpointAt:progress?.lastCheckpointAt||null,recentPostsChecked:counts.recentPosts||0,historyPostsChecked:counts.historyPosts||0,recentCommentsReceived:counts.recentComments||0,historyCommentsReceived:counts.historyComments||0,recentGapLost:Boolean(progress?.recentGapLost),resetReason:progress?.resetReason||null};
}
