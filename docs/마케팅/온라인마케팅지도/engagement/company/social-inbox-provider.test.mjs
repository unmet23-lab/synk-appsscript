import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from './store.mjs';
import {createSocialInboxProvider} from './social-inbox-provider.mjs';
import {createYoutubeOwnerCache} from './collectors.mjs';
import {createHash} from 'node:crypto';
import {loadInboxProgress,validInboxCursor,youtubeProgressBinding,loadYouTubeProgress} from './social-inbox-progress.mjs';
import {inboxReplyState} from './social-reply-observations.mjs';
import {createSocialReplies} from './social-replies.mjs';
import {parseMetaUsageHeaders,mergeMetaUsage,evaluateMetaThrottle,metaAppBucketKey,metaAppGroupId,META_USAGE_TTL_MS} from './meta-connection.mjs';

const json=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json',...headers}});
function fixture(t,{platform='instagram',authType=platform==='instagram'?'instagram-login':'facebook-page',scope}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-inbox-provider-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const admin={id:'admin',role:'admin',active:true},member={id:'member',role:'member',active:true,teamId:'a'},viewer={id:'viewer',role:'viewer',active:true,teamId:'a'},other={id:'other',role:'member',active:true,teamId:'b'};
  for(const user of [admin,member,viewer,other])store.put('users',user.id,user);
  const channel={id:'channel',platform,externalId:'100',handle:'synk',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:1};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-meta-user-secret',authType,apiVersion:'v26.0',scope:scope??(platform==='instagram'?'instagram_business_basic instagram_business_manage_comments':'pages_show_list pages_read_engagement pages_read_user_content')};store.setSecret('channel:channel',credentials);
  const calls=[];let custom,at='2026-10-13T00:00:00.000Z';
  const fetchImpl=async(url,init)=>{
    calls.push({url,init});const parsed=new URL(url),path=parsed.pathname.replace(/^\/v[\d.]+\//,'');const special=await custom?.(path,parsed,init);if(special)return special;
    if(path==='me/accounts')return json({data:[{id:'100',access_token:'synthetic-meta-page-secret',tasks:['MODERATE']}]});
    if(path==='me'||path==='100')return json({id:'100',username:'synk',name:'SYNK'});
    if(path==='100/media')return json({data:[{id:'200',permalink:'https://www.instagram.com/p/SYNK1/',timestamp:at}]});
    if(path==='100/posts')return json({data:[{id:'100_200',permalink_url:'https://www.facebook.com/100/posts/200',created_time:at}]});
    if(path==='200/comments')return json({data:[{id:'300',text:'질문입니다',timestamp:'2026-10-13T00:00:00Z',username:'reader',replies:{data:[{id:'301',text:'추가 질문',timestamp:'2026-10-13T00:00:00Z',username:'reader'}]}}]});
    if(path==='100_200/comments')return json({data:[{id:'200_300',message:'페이지 문의',created_time:at,from:{name:'Reader'}},{id:'200_301',message:'덧붙입니다',created_time:at,parent:{id:'200_300'}}]});
    if(/^\d+\/replies$/.test(path))return json({data:[]});
    throw Error('Unexpected synthetic endpoint');
  };
  const create=options=>createSocialInboxProvider({store,fetchImpl,clock:()=>at,...options}),provider=create();
  return {store,admin,member,viewer,other,channel,credentials,calls,provider,create,setHandler:value=>{custom=value;},advance:ms=>{at=new Date(Date.parse(at)+ms).toISOString();},enable:()=>provider.configure(admin,{channelId:channel.id,enabled:true}),sync:(user=member,options={},context={})=>provider.sync(user,{channelId:channel.id,...options},context)};
}

test('comments require explicit opt-in and actual granted comment scopes, never collector config scopes',async t=>{
  const f=fixture(t,{scope:'instagram_business_basic instagram_business_manage_insights'});assert.equal(f.provider.capability(f.channel).available,false);f.enable();assert.equal(f.provider.capability(f.channel).available,false);await assert.rejects(f.sync(),{code:'SCOPES_REQUIRED'});assert.equal(f.calls.length,0);
  f.store.setSecret('channel:channel',{...f.credentials,scope:'',scopes:['instagram_business_basic','instagram_business_manage_comments']});assert.equal(f.provider.capability(f.channel).available,false);
  assert.deepEqual(f.provider.settings(f.other).channels,[]);assert.equal(f.provider.settings(f.viewer).channels[0].canConfigure,false);assert.equal(f.provider.settings(f.viewer).channels[0].canSync,false);assert.deepEqual(f.provider.settings(f.admin).supports,{comments:true,directMessages:false,replies:false});
});

test('IG Login imports by canonical user_id while /me id is app scoped',async t=>{
  const f=fixture(t);f.store.setSecret('channel:channel',{...f.credentials,accountId:'100',appScopedId:'900',metaIdentityVersion:1});f.setHandler(path=>path==='me'?json({id:'900',user_id:'100',username:'synk'}):null);f.enable();const result=await f.sync();assert.equal(result.imported,2);assert.ok(f.store.all('socialInbox').every(row=>row.sourceAccountId==='100'));assert.ok(f.calls.some(call=>new URL(call.url).pathname==='/v26.0/100/media'));
});

test('Instagram import reads comments and replies and links to original posts without sending',async t=>{
  const f=fixture(t);f.enable();f.store.put('posts','collector',{id:'collector',channelId:'channel',externalId:'200',source:'api:instagram'});f.store.put('socialPublishJobs','job',{id:'job',postId:'social-post',channelId:'channel',status:'published',publicationUrl:'https://www.instagram.com/p/SYNK1/'});
  const result=await f.sync();assert.equal(result.imported,2);assert.equal(result.coverage.completeHistory,false);assert.equal(result.coverage.includesMessages,false);assert.equal(result.status,'scanned');const rows=f.store.all('socialInbox');assert.equal(rows[0].postId,'social-post');assert.equal(rows[0].collectorPostId,'collector');assert.equal(rows[0].source,'api:instagram');assert.equal(rows[1].parentExternalId,'300');assert.ok(rows.every(row=>row.outboundSent===false));assert.ok(f.calls.every(call=>call.init.method==='GET'&&call.init.redirect==='error'&&!call.init.body&&new URL(call.url).origin==='https://graph.instagram.com'&&!call.url.includes('secret')));assert.ok(!JSON.stringify(result).includes('secret'));
});

test('reimport is idempotent and preserves local assignee, resolved state, draft and manual post mapping',async t=>{
  const f=fixture(t);f.enable();await f.sync();const old=f.store.all('socialInbox')[0];f.store.put('socialInbox',old.id,{...old,assigneeId:'admin',status:'resolved',replyDraft:'검토 중 답변',postId:'chosen-post',revision:5});f.advance(1000);
  const repeat=await f.sync();assert.equal(repeat.imported,0);assert.equal(repeat.updated,0);assert.equal(f.store.all('socialInbox').length,2);const same=f.store.get('socialInbox',old.id);assert.equal(same.status,'resolved');assert.equal(same.assigneeId,'admin');assert.equal(same.replyDraft,'검토 중 답변');assert.equal(same.postId,'chosen-post');assert.equal(same.revision,5);assert.notEqual(same.lastCollectedAt,same.importedAt);
  f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'수정된 질문',timestamp:'2026-10-13T00:00:00Z',username:'reader'}]}):null);const updated=await f.sync();assert.equal(updated.updated,1);const row=f.store.get('socialInbox',old.id);assert.equal(row.text,'수정된 질문');assert.equal(row.status,'resolved');assert.equal(row.revision,6);assert.equal(f.store.all('socialInbox').length,2);
});

test('Facebook stream collection proves originals and replies, and backfills legacy rows without a revision change',async t=>{
  const ig=fixture(t);ig.enable();await ig.sync();
  assert.ok(ig.store.all('socialInbox').every(row=>!Object.hasOwn(row,'metaPostProof')));
  const f=fixture(t,{platform:'facebook'}),created='2026-10-13T00:00:00.000Z';
  f.setHandler(path=>path==='100_200/comments'?json({data:[
    {id:'200_300',message:'질문',created_time:created,from:{id:'900'}},
    {id:'200_301',message:'답글',created_time:created,parent:{id:'200_300'},from:{id:'901'}}
  ]}):null);
  f.enable();await f.sync();
  const proofFor=(externalId,parentExternalId,observedAt=created)=>({
    source:'meta-post-comments',channelId:'channel',sourceAccountId:'100',nativePostId:'100_200',
    externalId,parentExternalId,connectionVersion:1,observedAt
  });
  const [original,reply]=f.store.all('socialInbox');
  assert.deepEqual(original.metaPostProof,proofFor('200_300',null));
  assert.deepEqual(reply.metaPostProof,proofFor('200_301','200_300'));
  const {metaPostProof,...legacy}=original,autoTriage={status:'needs_human'};
  f.store.put('socialInbox',legacy.id,{...legacy,revision:3,replyDraft:'보관한 초안',autoTriage});
  f.advance(1000);
  assert.equal((await f.sync()).updated,0);
  const current=f.store.get('socialInbox',legacy.id);
  assert.deepEqual(current.metaPostProof,proofFor('200_300',null,'2026-10-13T00:00:01.000Z'));
  assert.equal(current.revision,3);
  assert.equal(current.updatedAt,legacy.updatedAt);
  assert.equal(current.replyDraft,'보관한 초안');
  assert.deepEqual(current.autoTriage,autoTriage);
});

test('legacy Facebook queue items preserve only a matching saved post proof',async t=>{
  const f=fixture(t,{platform:'facebook'}),options={maxComments:1};f.enable();
  await f.sync(f.member,options);
  const initial=f.store.get('socialInboxConnections','channel'),queued=initial.progress.history.find(task=>task.kind==='item');
  assert.equal(queued.fromPostCommentsEdge,true);
  assert.equal(queued.sourcePostId,'100_200');
  await f.sync(f.member,options);
  const row=f.store.all('socialInbox').find(item=>item.externalId===queued.item.externalId);
  const {fromPostCommentsEdge,sourcePostId,...legacy}=queued;
  assert.ok(row.metaPostProof&&row.metaPostProof.source==='meta-post-comments');
  for(const [prior,expected] of [[row.metaPostProof,row.metaPostProof],[{...row.metaPostProof,parentExternalId:'999'},null],[undefined,null]]){
    const settings=f.store.get('socialInboxConnections','channel');
    f.store.put('socialInboxConnections','channel',{...settings,progress:{...initial.progress,revision:settings.progress.revision,history:[legacy]}});
    f.store.put('socialInbox',row.id,{...row,metaPostProof:prior});
    await f.sync(f.member,options);
    assert.deepEqual(f.store.get('socialInbox',row.id).metaPostProof,expected);
  }
});

test('a resumed Facebook comments edge must belong to the connected Page',async t=>{
  const f=fixture(t,{platform:'facebook'});f.enable();await f.sync();
  const settings=f.store.get('socialInboxConnections','channel');
  const task={kind:'comments',post:{id:'999_200',url:''},after:null,cursors:[]};
  f.store.put('socialInboxConnections','channel',{...settings,progress:{...settings.progress,smallTurn:'history',history:[task]}});
  const start=f.calls.length;
  await assert.rejects(f.sync(f.member,{maxPosts:1}),{code:'ACCOUNT_MISMATCH'});
  assert.ok(f.calls.slice(start).every(call=>!new URL(call.url).pathname.endsWith('/comments')));
});

test('reimport preserves a confirmed outbound reply and its original attempt association',async t=>{
  const f=fixture(t);f.enable();await f.sync();const old=f.store.all('socialInbox')[0];f.store.put('socialInbox',old.id,{...old,outboundSent:true,outboundAttemptId:'sent-attempt',outboundSentAt:'2026-10-13T00:01:00Z',replyDraft:'다음 검토 초안',revision:2});
  await f.sync();const same=f.store.get('socialInbox',old.id);assert.equal(same.outboundSent,true);assert.equal(same.outboundAttemptId,'sent-attempt');assert.equal(same.outboundSentAt,'2026-10-13T00:01:00Z');assert.equal(same.replyDraft,'다음 검토 초안');assert.equal(same.revision,2);
});

test('Facebook user credentials resolve a managed Page token and read all-level comments',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.enable();const result=await f.sync();assert.equal(result.imported,2);const calls=f.calls;assert.equal(calls[0].init.headers.Authorization,'Bearer synthetic-meta-user-secret');assert.equal(calls[1].init.headers.Authorization,'Bearer synthetic-meta-page-secret');const comments=calls.find(call=>call.url.includes('/comments?'));assert.equal(new URL(comments.url).searchParams.get('filter'),'stream');assert.equal(f.store.all('socialInbox')[1].parentExternalId,'200_300');assert.ok(!JSON.stringify(f.provider.settings(f.admin)).includes('secret'));
});

test('Facebook collection continues with exempt Page scopes after data access time passes',async t=>{
  for(const authType of ['facebook-page','facebook-user'])await t.test(authType,async t=>{
    const f=fixture(t,{platform:'facebook',authType});f.store.setSecret('channel:channel',{...f.credentials,dataAccessExpiresAt:'2020-01-01T00:00:00Z',scope:f.credentials.scope+' email'});f.enable();
    assert.equal(f.provider.capability(f.channel).canSync,true);assert.equal((await f.sync()).imported,2);assert.ok(f.calls.every(call=>call.init.method==='GET'));
  });
});

test('Page collection still blocks real token expiry, malformed data expiry and Instagram data expiry',async t=>{
  for(const mode of ['expired-token','invalid-data-expiry','instagram'])await t.test(mode,async t=>{
    const f=fixture(t,{platform:mode==='instagram'?'instagram':'facebook'});f.store.setSecret('channel:channel',{...f.credentials,dataAccessExpiresAt:mode==='invalid-data-expiry'?'invalid':'2020-01-01T00:00:00Z',...(mode==='expired-token'?{expiresAt:'2020-01-01T00:00:00Z'}:{})});f.enable();
    assert.equal(f.provider.capability(f.channel).canSync,false);await assert.rejects(f.sync(),{code:'AUTH_REQUIRED'});assert.equal(f.calls.length,0);
  });
});

test('Facebook bounded recent polling explains partial coverage after history finishes with no comments',async t=>{
  const f=fixture(t,{platform:'facebook'});f.enable();
  const posts=Array.from({length:12},(_,i)=>({id:'100_'+(200+i),permalink_url:'https://www.facebook.com/100/posts/'+(200+i)}));
  f.setHandler((path,url)=>{
    if(path==='100/posts'){const offset=Number(url.searchParams.get('after')||0),limit=Number(url.searchParams.get('limit')),data=posts.slice(offset,offset+limit),next=offset+data.length;return json({data,...(next<posts.length?{paging:{next:'https://graph.facebook.com/ignored',cursors:{after:String(next)}}}:{})});}
    if(/^100_\d+\/comments$/.test(path))return json({data:[]});
  });
  const first=await f.sync();assert.equal(first.status,'partial');assert.equal(first.coverage.progress.historyPending,true);assert.ok(first.coverage.partialReasons.includes('recent-post-limit'));assert.ok(first.coverage.partialReasons.includes('history-pending'));
  f.advance(1000);const second=await f.sync();
  assert.equal(second.status,'partial');assert.equal(second.coverage.recentStatus,'limited');assert.deepEqual(second.coverage.partialReasons,['recent-post-limit']);
  assert.equal(second.coverage.progress.recentPostsChecked,5);assert.equal(second.coverage.progress.historyPostsChecked,2);assert.equal(second.coverage.progress.historyPending,false);assert.ok(second.coverage.progress.historyCompletedAt);
  assert.equal(second.coverage.commentsReceived,0);assert.equal(second.coverage.requestsUsed,10);assert.equal(second.coverage.requestsLimit,50);assert.equal(second.coverage.completeHistory,false);assert.equal(f.provider.capability(f.channel).lastError,null);assert.equal(f.store.all('socialInbox').length,0);
});

test('Facebook scheduled history restarts after completion and finds later replies on old posts without starvation',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.enable();let laterReply=false;
  const posts=Array.from({length:12},(_,i)=>({id:'100_'+(200+i),permalink_url:'https://www.facebook.com/100/posts/'+(200+i)}));
  f.setHandler((path,url)=>{
    if(path==='100/posts'){
      const offset=Number(url.searchParams.get('after')||0),limit=Number(url.searchParams.get('limit')),data=posts.slice(offset,offset+limit),next=offset+data.length;
      return json({data,...(next<posts.length?{paging:{next:'https://untrusted.test/do-not-follow',cursors:{after:String(next)}}}:{})});
    }
    if(/^100_\d+\/comments$/.test(path)){
      const post=path.split('/')[0].split('_')[1];
      if(post==='211'&&url.searchParams.get('after'))return json({data:[{id:'211_301',message:'existing page reply',from:{id:'100'},parent:{id:'211_300'}},...(laterReply?[{id:'211_302',message:'later page reply',from:{id:'100'},parent:{id:'211_300'}}]:[])]});
      return json({data:[{id:post+'_300',message:'question on '+post,from:{id:'999'}}],...(post==='211'?{paging:{next:'https://untrusted.test/do-not-follow',cursors:{after:'older-comments'}}}:{})});
    }
  });
  const rounds=[];
  async function scan(service,store){
    const start=f.calls.length,result=await service.scanDue(),coverage=store.get('socialInboxConnections','channel').coverage;
    assert.equal(result.checked,1);assert.equal(result.failed,0);assert.ok(f.calls.length-start<=40);assert.equal(coverage.requestsUsed,f.calls.length-start);
    assert.equal(coverage.completeHistory,false);assert.equal(coverage.recentStatus,'limited');assert.ok(coverage.partialReasons.includes('recent-post-limit'));
    rounds.push({recent:coverage.progress.recentPostsChecked,history:coverage.progress.historyPostsChecked,pending:coverage.progress.historyPending,imported:result.imported,requests:coverage.requestsUsed});
    return coverage.progress;
  }
  const first=await scan(f.provider,f.store);assert.equal(first.historyCompletedAt,null);assert.equal(f.store.all('socialInbox').length,10);
  const before=f.calls.length;assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,before);
  // A new Store/provider must continue the saved post cursor, including the old post's comment cursor.
  const restored=new Store(f.store.directory),close=f.store.close.bind(f.store);f.store.close=()=>{restored.close();close();};const service=f.create({store:restored});
  f.advance(15*60000);const second=await scan(service,restored);assert.equal(second.historyPending,false);assert.ok(second.historyCompletedAt);
  assert.equal(restored.all('socialInbox').length,13);const parent=restored.all('socialInbox').find(row=>row.externalId==='211_300');
  assert.deepEqual(parent.externalReplyEvidence.replyIds,['211_301']);assert.equal(parent.externalReplyEvidence.complete,false);
  restored.put('socialInbox',parent.id,{...parent,status:'resolved',assigneeId:'admin',replyDraft:'local draft'});laterReply=true;
  f.advance(15*60000);const third=await scan(service,restored);
  assert.equal(third.historyPending,true);assert.equal(third.historyCompletedAt,second.historyCompletedAt);assert.equal(restored.all('socialInbox').length,13);
  f.advance(15*60000);const fourth=await scan(service,restored);assert.equal(fourth.historyPending,false);assert.ok(fourth.historyCompletedAt>second.historyCompletedAt);
  assert.deepEqual(rounds,[{recent:10,history:0,pending:true,imported:10,requests:13},{recent:5,history:2,pending:false,imported:3,requests:12},{recent:10,history:0,pending:true,imported:0,requests:13},{recent:5,history:2,pending:false,imported:1,requests:12}]);
  const rows=restored.all('socialInbox'),expected=[...posts.map(post=>post.id.split('_')[1]+'_300'),'211_301','211_302'].sort();
  assert.deepEqual(rows.map(row=>row.externalId).sort(),expected);assert.equal(new Set(rows.map(row=>row.externalId)).size,14);
  const same=restored.get('socialInbox',parent.id);assert.equal(same.status,'resolved');assert.equal(same.assigneeId,'admin');assert.equal(same.replyDraft,'local draft');assert.equal(same.outboundSent,false);assert.deepEqual(same.externalReplyEvidence.replyIds,['211_301','211_302']);
  assert.equal(restored.all('socialReplyAttempts').length,0);assert.equal(restored.all('socialReplyDedupe').length,0);
  assert.equal(restored.get('socialInboxRequests','channel').times.length,50);
  assert.ok(f.calls.every(call=>call.init.method==='GET'&&!call.init.body&&new URL(call.url).origin==='https://graph.facebook.com'));
  assert.ok(f.calls.filter(call=>new URL(call.url).pathname.endsWith('/comments')).every(call=>new URL(call.url).searchParams.get('filter')==='stream'));
  t.diagnostic(JSON.stringify({syntheticScheduledRounds:rounds,uniqueStoredComments:14,realNetworkCalls:0}));
});

test('empty completed scan and an invalid cursor remain distinct from bounded collection',async t=>{
  const empty=fixture(t,{platform:'facebook'});empty.enable();empty.setHandler(path=>path==='100/posts'?json({data:[]}):null);
  const complete=await empty.sync();assert.equal(complete.status,'scanned');assert.equal(complete.coverage.recentStatus,'complete');assert.deepEqual(complete.coverage.partialReasons,[]);assert.equal(complete.coverage.requestsUsed,2);
  const broken=fixture(t,{platform:'facebook'});broken.enable();broken.setHandler(path=>path==='100/posts'?json({data:[],paging:{next:'https://graph.facebook.com/ignored'}}):null);
  const partial=await broken.sync();assert.equal(partial.status,'partial');assert.equal(partial.coverage.recentStatus,'limited');assert.deepEqual(partial.coverage.partialReasons,['cursor-unavailable','history-pending']);assert.equal(partial.coverage.progress.historyPending,true);assert.equal(partial.coverage.progress.historyCompletedAt,null);
});

test('Facebook permalink identity keeps post query IDs and discards tracking parameters',async t=>{
  const f=fixture(t,{platform:'facebook'});f.enable();f.setHandler(path=>path==='100/posts'?json({data:[{id:'100_200',permalink_url:'https://www.facebook.com/story.php?story_fbid=200&id=100&access_token=do-not-store'}]}):null);
  for(const nativeId of ['199','200'])f.store.put('socialPublishJobs','job-'+nativeId,{id:'job-'+nativeId,channelId:'channel',postId:'post-'+nativeId,status:'published',publicationUrl:'https://www.facebook.com/story.php?id=100&story_fbid='+nativeId});
  await f.sync();const rows=f.store.all('socialInbox');assert.equal(rows[0].postId,'post-200');assert.ok(rows.every(row=>!row.url.includes('access_token')));
});

test('pagination rebuilds the fixed Graph endpoint and reports bounded or incomplete coverage',async t=>{
  const f=fixture(t);f.enable();let pages=0;f.setHandler((path,url)=>{if(path==='100/media')return json({data:[{id:'200',permalink:'https://www.instagram.com/p/SYNK1/'}],paging:{next:'https://evil.test/secret',cursors:{after:'older-posts'}}});if(path==='200/comments'){pages++;return url.searchParams.get('after')?json({data:[{id:'302',text:'second',timestamp:'2026-10-13T00:00:00Z'}]}):json({data:[{id:'300',text:'first',timestamp:'2026-10-13T00:00:00Z'}],paging:{next:'https://evil.test/steal?access_token=leaked',cursors:{after:'next-comment'}}});}});
  const result=await f.sync(f.member,{maxPosts:1,maxComments:10});assert.equal(result.imported,2);assert.equal(pages,2);assert.equal(result.status,'partial');assert.ok(f.calls.every(call=>new URL(call.url).origin==='https://graph.instagram.com'));assert.ok(f.calls.some(call=>new URL(call.url).searchParams.get('after')==='next-comment'));
});

test('nested Instagram replies paginate by trusted comment ID and deduplicate overlap',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'parent',replies:{data:[{id:'301',text:'first reply'}],paging:{next:'https://evil.test',cursors:{after:'reply-next'}}}}]}):path==='300/replies'?json({data:[{id:'301',text:'first reply'},{id:'302',text:'second reply'}]}):null);
  const result=await f.sync();assert.equal(result.imported,3);assert.equal(f.store.all('socialInbox').find(row=>row.externalId==='302').parentExternalId,'300');
});

test('account mismatch, missing Page moderation access and malformed IDs cannot import other accounts',async t=>{
  for(const mode of ['account','media']){const f=fixture(t);f.enable();f.setHandler(path=>path==='me'&&mode==='account'?json({id:'999',username:'foreign'}):path==='100/media'&&mode==='media'?json({data:[{id:'../../secrets',permalink:'https://evil.test'}]}):null);await assert.rejects(f.sync(),{code:'ACCOUNT_MISMATCH'});assert.equal(f.store.all('socialInbox').length,0);}
  const page=fixture(t,{platform:'facebook',authType:'facebook-user'});page.enable();page.setHandler(path=>path==='me/accounts'?json({data:[{id:'100',access_token:'secret',tasks:['ANALYZE']}]}):null);await assert.rejects(page.sync(),{code:'PAGE_ACCESS_REQUIRED'});assert.equal(page.store.all('socialInbox').length,0);
});

test('revoked session, reassigned channel and disconnected credential stop import after awaited work',async t=>{
  for(const mode of ['user','channel','token','session']){const f=fixture(t);f.enable();let permitted=true;f.setHandler(path=>{if(path==='200/comments'){if(mode==='user')f.store.put('users',f.member.id,{...f.member,active:false});if(mode==='channel')f.store.put('channels','channel',{...f.channel,connectionVersion:2});if(mode==='token')f.store.deleteSecret('channel:channel');if(mode==='session')permitted=false;}});await assert.rejects(f.sync(f.member,{}, {authorize(){if(!permitted)throw Error('revoked session secret');}}));assert.equal(f.store.all('socialInbox').length,0);}
});

test('provider errors are redacted, rate limits persist and unknown responses never become zero comments',async t=>{
  for(const mode of ['auth','rate','json']){const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?(mode==='json'?new Response('private token exposed',{status:200}):json({error:{message:'synthetic-meta-user-secret',code:mode==='auth'?190:613}},400)):null);let error;try{await f.sync();}catch(e){error=e;}assert.ok(error);assert.ok(!error.message.includes('secret'));assert.equal(f.store.all('socialInbox').length,0);assert.equal(f.provider.settings(f.admin).channels[0].lastStatus,'error');const before=f.calls.length;if(mode==='rate'){await assert.rejects(f.sync(),{code:'RATE_LIMIT'});assert.equal(f.calls.length,before);}if(mode==='auth')assert.equal(f.provider.capability(f.channel).available,false);}
});

test('manual records and inaccessible comment records are never deleted by a later empty scan',async t=>{
  const f=fixture(t);f.enable();f.store.put('socialInbox','manual',{id:'manual',channelId:'channel',source:'manual',text:'직접 남긴 문의'});await f.sync();f.setHandler(path=>path==='200/comments'?json({data:[]}):null);const result=await f.sync();assert.equal(result.imported,0);assert.equal(f.store.all('socialInbox').length,3);assert.equal(f.store.get('socialInbox','manual').text,'직접 남긴 문의');
});

test('shutdown aborts active reads and waits for cleanup before refusing new sync work',async t=>{
  const f=fixture(t);f.enable();let entered;const pending=new Promise(resolve=>{entered=resolve;});f.setHandler((path,_url,init)=>{if(path==='200/comments'){entered();return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(Error('aborted synthetic secret')),{once:true}));}});
  const active=f.sync();await pending;const stopped=f.provider.stop();await assert.rejects(active);await stopped;await f.provider.waitForIdle();assert.equal(f.store.all('socialInbox').length,0);const before=f.calls.length;await assert.rejects(f.sync(),{code:'INBOX_STOPPED'});assert.equal(f.calls.length,before);
});

test('scheduled scans run only opted-in authorized accounts at fifteen-minute intervals',async t=>{
  const f=fixture(t);assert.deepEqual(await f.provider.scanDue(),{checked:0,imported:0,updated:0,failed:0});assert.equal(f.calls.length,0);f.enable();const first=await f.provider.scanDue();assert.equal(first.checked,1);assert.equal(first.imported,2);const count=f.calls.length;assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,count);
  f.advance(15*60000);assert.equal((await f.provider.scanDue()).checked,1);assert.equal(f.store.all('socialInbox').length,2);f.store.put('users','admin',{...f.admin,active:false});f.advance(15*60000);const before=f.calls.length;assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,before);
});

test('one account failure cannot stop another and failure attempts are rate limited',async t=>{
  const f=fixture(t);f.enable();const second={...f.channel,id:'second',externalId:'101',handle:'synk2'};f.store.put('channels',second.id,second);f.store.setSecret('channel:second',{...f.credentials,accessToken:'second-synthetic-token'});f.provider.configure(f.admin,{channelId:'second',enabled:true});
  f.setHandler((path,_url,init)=>{if(init.headers.Authorization.includes('synthetic-meta-user-secret'))throw Error('network');if(path==='me')return json({id:'101',username:'synk2'});if(path==='101/media')return json({data:[{id:'201',permalink:'https://www.instagram.com/p/SYNK2/'}]});if(path==='201/comments')return json({data:[{id:'401',text:'다른 계정 문의'}]});});
  const result=await f.provider.scanDue();assert.deepEqual(result,{checked:2,imported:1,updated:0,failed:1});const count=f.calls.length;assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,count);assert.ok(f.store.get('socialInboxConnections','channel').lastAttemptAt);
});

test('unavailable scopes and expired tokens are skipped without calls and stop waits for scans',async t=>{
  const f=fixture(t,{scope:'instagram_business_basic'});f.enable();assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,0);f.store.setSecret('channel:channel',{...f.credentials,scope:'instagram_business_basic instagram_business_manage_comments',expiresAt:'2026-01-01T00:00:00Z'});assert.equal((await f.provider.scanDue()).checked,0);assert.equal(f.calls.length,0);
  f.store.setSecret('channel:channel',{...f.credentials,scope:'instagram_business_basic instagram_business_manage_comments'});let entered;const pending=new Promise(resolve=>{entered=resolve;});f.setHandler((path,_url,init)=>{if(path==='me'){entered();return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));}});const scanning=f.provider.scanDue();await pending;await f.provider.stop();await f.provider.waitForIdle();assert.equal((await scanning).failed,1);assert.equal((await f.provider.scanDue()).checked,0);
});

test('bounded history survives a new Store and always leaves fresh-head work at the default limits',async t=>{
  const f=fixture(t);f.enable();let fresh=false;
  f.setHandler((path,url)=>{
    if(path==='100/media'){const offset=Number(url.searchParams.get('after')||0),limit=Number(url.searchParams.get('limit')),posts=Array.from({length:20},(_,i)=>({id:String(200+i),permalink:`https://www.instagram.com/p/POST${i}/`}));return json({data:posts.slice(offset,offset+limit),...(offset+limit<20?{paging:{next:'https://untrusted.test/?access_token=never-follow',cursors:{after:String(offset+limit)}}}:{})});}
    if(/^2\d\d\/comments$/.test(path)){const post=path.split('/')[0];return json({data:[{id:String(Number(post)+1000),text:post==='200'&&fresh?'새 댓글 내용':'기존 댓글',replies:{data:[]}}]});}
  });
  const first=await f.sync();assert.equal(first.imported,10);assert.equal(first.coverage.postsChecked,10);assert.equal(first.coverage.progress.historyPending,true);assert.ok(f.calls.length<=40);
  const restored=new Store(f.store.directory),close=f.store.close.bind(f.store);f.store.close=()=>{restored.close();close();};const service=f.create({store:restored});fresh=true;
  const start=f.calls.length,result=await service.sync(f.member,{channelId:'channel'});assert.equal(result.imported,5);assert.equal(result.coverage.progress.recentPostsChecked,5);assert.equal(result.coverage.progress.historyPostsChecked,5);assert.equal(restored.all('socialInbox').find(row=>row.externalId==='1200').text,'새 댓글 내용');assert.equal(restored.all('socialInbox').length,15);assert.ok(f.calls.length-start<=40);
  const third=await service.sync(f.member,{channelId:'channel'});assert.equal(third.imported,5);assert.equal(third.coverage.progress.historyPending,false);assert.ok(third.coverage.progress.historyCompletedAt);assert.equal(restored.all('socialInbox').length,20);
  assert.ok(!JSON.stringify(service.settings(f.admin)).includes('cursors'));assert.ok(f.calls.every(call=>new URL(call.url).origin==='https://graph.instagram.com'));
});

test('completed comment pages and the next cursor commit together before a later request fails',async t=>{
  const f=fixture(t);f.enable();let rejectNext=true;
  f.setHandler((path,url)=>path==='200/comments'?(url.searchParams.get('after')?(rejectNext?json({error:{code:2}},503):json({data:[{id:'302',text:'second',replies:{data:[]}}]})):json({data:[{id:'300',text:'first',replies:{data:[]}}],paging:{next:'not-followed',cursors:{after:'page-two'}}})):null);
  await assert.rejects(f.sync(),{code:'PROVIDER_REJECTED'});assert.equal(f.store.all('socialInbox').length,1);const saved=f.store.get('socialInboxConnections','channel').progress;assert.equal(saved.history[0].after,'page-two');assert.ok(saved.lastCheckpointAt);
  rejectNext=false;const next=f.create();await next.sync(f.member,{channelId:'channel'});assert.equal(f.store.all('socialInbox').length,2);assert.equal(f.store.all('socialInbox').filter(row=>row.externalId==='300').length,1);
});

test('atomic checkpoint rolls back imported rows when progress storage fails',async t=>{
  const f=fixture(t);f.enable();const put=f.store.put.bind(f.store);let rejected=false;
  f.store.put=(kind,key,value)=>{if(kind==='socialInboxConnections'&&f.store.all('socialInbox').length&&!rejected){rejected=true;throw Error('synthetic disk failure');}return put(kind,key,value);};
  await assert.rejects(f.sync());assert.equal(f.store.all('socialInbox').length,0);assert.equal(f.store.get('socialInboxConnections','channel').progress.history[0].kind,'comments');
  f.store.put=put;await f.create().sync(f.member,{channelId:'channel'});assert.equal(f.store.all('socialInbox').length,2);
});

test('unfinished buffered replies consume the comment cap and resume without dropping the tail',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'parent',replies:{data:Array.from({length:6},(_,i)=>({id:String(301+i),text:'reply '+i,from:{id:'999'}}))}}]}):null);
  const one=await f.sync(f.member,{maxPosts:2,maxComments:4});assert.equal(one.coverage.commentsReceived,4);assert.equal(f.store.all('socialInbox').length,4);assert.ok(f.store.get('socialInboxConnections','channel').progress.history.some(task=>task.kind==='item'));
  for(let i=0;i<3;i++){const result=await f.create().sync(f.member,{channelId:'channel',maxPosts:2,maxComments:4});assert.ok(result.coverage.commentsReceived<=4);assert.ok(result.coverage.postsChecked<=2);}
  assert.equal(f.store.all('socialInbox').length,7);
});

test('connection, token, owner and setting-authority changes invalidate persisted cursors',async t=>{
  for(const mode of ['connection','token','owners','actor']){
    const f=fixture(t);f.enable();f.setHandler(path=>path==='100/media'?json({data:[{id:'200'}],paging:{next:'unused',cursors:{after:'old-cursor'}}}):null);await f.sync(f.member,{maxPosts:1});
    if(mode==='connection'){f.store.put('channels','channel',{...f.channel,connectionVersion:2});f.provider.configure(f.admin,{channelId:'channel',enabled:true});}
    if(mode==='token')f.store.setSecret('channel:channel',{...f.credentials,accessToken:'rotated-synthetic'});
    if(mode==='owners')f.store.put('channels','channel',{...f.channel,ownerIds:['member','other']});
    if(mode==='actor')f.store.put('users','admin',{...f.admin,teamId:'changed'});
    f.setHandler(path=>path==='100/media'?json({data:[]}):null);const start=f.calls.length;await f.sync();assert.ok(f.calls.slice(start).every(call=>!new URL(call.url).searchParams.has('after')));
  }
});

test('a revoked authority after an await keeps older checkpoints but does not save the new page',async t=>{
  const f=fixture(t);f.enable();f.setHandler((path,url)=>{if(path!=='200/comments')return null;if(!url.searchParams.has('after'))return json({data:[{id:'300',text:'safe first',replies:{data:[]}}],paging:{next:'unused',cursors:{after:'page2'}}});f.store.put('users','member',{...f.member,active:false});return json({data:[{id:'302',text:'must not save',replies:{data:[]}}]});});
  await assert.rejects(f.sync(),{code:'AUTH_REQUIRED'});assert.deepEqual(f.store.all('socialInbox').map(row=>row.externalId),['300']);assert.equal(f.store.get('socialInboxConnections','channel').progress.history[0].after,'page2');
});

test('opaque cursors stay private, malformed progress resets, expired provider cursors restart boundedly',async t=>{
  assert.equal(validInboxCursor('abc\nsecret'),false);assert.equal(validInboxCursor('x'.repeat(2001)),false);assert.equal(loadInboxProgress({schema:1,binding:'x',revision:3,history:[{kind:'fetch',url:'https://evil.test'}]},'x').resetReason,'invalid-progress');
  const f=fixture(t);f.enable();let reject=false;f.setHandler((path,url)=>path==='200/comments'?(url.searchParams.has('after')?(reject?json({error:{code:100}},400):json({data:[{id:'302',text:'second',replies:{data:[]}}]})):json({data:[{id:'300',text:'first',replies:{data:[]}}],paging:{next:'https://evil.test',cursors:{after:'expired-cursor'}}})):null);
  await f.sync(f.member,{maxComments:1});reject=true;const result=await f.sync(f.member,{maxComments:4});assert.equal(result.coverage.progress.resetReason,'expired-cursor');assert.ok(result.coverage.partialReasons.includes('cursor-expired'));assert.ok(!JSON.stringify(result).includes('expired-cursor"],'));assert.ok(f.calls.every(call=>call.init.method==='GET'&&new URL(call.url).origin==='https://graph.instagram.com'));
});

test('Meta scan has a hard fifty-request cap and the hourly budget remains shared',async t=>{
  const f=fixture(t);f.enable();let number=0;f.setHandler(path=>path==='200/comments'?json({data:[{id:String(1000+number++),text:'paged',replies:{data:[]}}],paging:{next:'unused',cursors:{after:'cursor-'+number}}}):null);
  const first=await f.sync();assert.equal(f.calls.length,50);assert.equal(first.status,'partial');assert.ok(first.coverage.partialReasons.includes('recent-request-limit'));assert.equal(first.coverage.requestsUsed,50);assert.ok(first.coverage.progress.historyPending);
  const state=f.store.get('socialInboxRequests','channel');f.store.put('socialInboxRequests','channel',{...state,times:Array(300).fill(Date.parse('2026-10-13T00:00:00Z'))});const before=f.calls.length;await assert.rejects(f.sync(),{code:'RATE_LIMIT'});assert.equal(f.calls.length,before);
});

test('only an observed account author ID becomes external reply proof; no outbound ledger is forged',async t=>{
  const f=fixture(t);f.store.setSecret('channel:channel',{...f.credentials,accountId:'100',appScopedId:'900',metaIdentityVersion:1});f.enable();
  f.setHandler(path=>path==='me'?json({id:'900',user_id:'100',username:'synk'}):path==='200/comments'?json({data:[{id:'300',text:'question',replies:{data:[{id:'301',text:'our native reply',from:{id:'900'},timestamp:'2026-10-13T00:02:00Z'},{id:'302',text:'our automation reply',user:{id:'100'},timestamp:'2026-10-13T00:01:00Z'},{id:'303',text:'impersonation',username:'synk',from:{id:'999'}}]}}]}):null);
  await f.sync();const row=f.store.all('socialInbox').find(item=>item.externalId==='300'),e=row.externalReplyEvidence;assert.deepEqual(e.replyIds,['301','302']);assert.equal(e.replyCount,2);assert.equal(e.latestReplyExternalId,'301');assert.equal(e.complete,true);assert.equal(e.replySetHash,createHash('sha256').update(JSON.stringify(['301','302'])).digest('hex'));assert.equal(e.source,'meta-read');assert.equal(row.outboundSent,false);assert.equal(row.status,'open');assert.equal(row.outboundAttemptId,undefined);assert.equal(f.store.all('socialReplyAttempts').length,0);assert.equal(f.store.all('socialReplyDedupe').length,0);
});

test('bounded external reply display preserves the complete set hash and count',async t=>{
  const f=fixture(t);f.enable();const replies=Array.from({length:25},(_,i)=>({id:String(400+i),from:{id:'100'},text:'own'}));f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'question',replies:{data:replies}}]}):null);
  await f.sync();const evidence=f.store.all('socialInbox').find(row=>row.externalId==='300').externalReplyEvidence;assert.equal(evidence.replyIds.length,20);assert.equal(evidence.replyCount,25);assert.equal(evidence.replySetHash,createHash('sha256').update(JSON.stringify(replies.map(row=>row.id).sort())).digest('hex'));
});

test('partial or missing author proof cannot erase observed replies; a complete empty reply edge can',async t=>{
  const f=fixture(t);f.enable();let phase='own';f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'question',replies:{data:phase==='own'?[{id:'301',from:{id:'100'},text:'ours'}]:phase==='unknown'?[{id:'301',username:'synk',text:'same but author unavailable'}]:[]}}]}):null);
  await f.sync();const parent=f.store.all('socialInbox').find(row=>row.externalId==='300');assert.equal(parent.externalReplyEvidence.replyCount,1);phase='unknown';await f.sync();assert.equal(f.store.get('socialInbox',parent.id).externalReplyEvidence.replyCount,1);
  phase='empty';await f.sync();const empty=f.store.get('socialInbox',parent.id);assert.equal(empty.externalReplyEvidence.complete,true);assert.equal(empty.externalReplyEvidence.replyCount,0);assert.equal(empty.outboundSent,false);
});

test('Facebook account-authored child comments are observed without asserting a full reply scan',async t=>{
  const f=fixture(t,{platform:'facebook'});f.enable();f.setHandler(path=>path==='100_200/comments'?json({data:[{id:'200_300',message:'root',from:{id:'999'}},{id:'200_301',message:'own reply',from:{id:'100'},parent:{id:'200_300'}}]}):null);
  await f.sync();const evidence=f.store.all('socialInbox').find(row=>row.externalId==='200_300').externalReplyEvidence;assert.equal(evidence.replyCount,1);assert.equal(evidence.complete,false);assert.deepEqual(evidence.replyIds,['200_301']);
});

async function facebookProofFixture(t){
  const f=fixture(t,{platform:'facebook'});
  const root={id:'300',message:'질문',from:{id:'900'}};
  const parent={id:'400',message:'첫 답장',from:{id:'100'},parent:{id:root.id}};
  const nested={id:'500',message:'추가 답장',from:{id:'100'},parent:{id:parent.id}};
  const get=id=>f.store.all('socialInbox').find(row=>row.externalId===id);
  const scan=async(...data)=>{
    f.advance(1000);
    f.setHandler(path=>path==='100_200/comments'?json({data}):null);
    await f.sync();
  };
  f.enable();
  await scan(root,parent);
  return {...f,root,parent,nested,get,scan};
}

test('Facebook L2 수집은 옛 L0에서 잘린 20개를 전체 답장 목록으로 저장하지 않는다',async t=>{
  const f=await facebookProofFixture(t);
  const {metaReplyProofIds,...root}=f.get('300');
  const prior={...root.externalReplyEvidence,replyCount:21,replyIds:Array.from({length:20},(_,i)=>String(400+i))};
  f.store.put('socialInbox',root.id,{...root,externalReplyEvidence:prior});
  await f.scan(f.nested,f.parent);
  assert.equal(f.get('500').rootExternalId,'300');
  assert.equal(f.get('500').metaAccountReply.confirmed,true);
  assert.equal(f.get('300').metaReplyProofIds,undefined);
  assert.deepEqual(f.get('300').externalReplyEvidence,prior);
});

test('Facebook L2 수집은 다른 계정이나 이전 연결의 L0 요약에서 ID를 가져오지 않는다',async t=>{
  for(const stale of [{sourceAccountId:'999'},{connectionVersion:0}]){
    const f=await facebookProofFixture(t);
    const {metaReplyProofIds,...root}=f.get('300');
    f.store.put('socialInbox',root.id,{...root,externalReplyEvidence:{...root.externalReplyEvidence,...stale,replyIds:['999']}});
    await f.scan(f.nested);
    assert.deepEqual(f.get('300').metaReplyProofIds,['500']);
  }
});

test('Facebook L2의 숨김과 삭제는 L0의 다른 답장과 직계 답장 수를 보존하면서 해당 ID만 지운다',async t=>{
  const f=await facebookProofFixture(t);
  const retained={...f.nested,id:'501'};
  await f.scan(f.nested,retained);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','500','501']);
  await f.scan({...f.nested,is_hidden:true});
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','501']);
  await f.scan(f.nested);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','500','501']);
  const row=f.get('500');
  f.store.put('socialInbox',row.id,{...row,deleted:true});
  await f.scan(retained);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','501']);
  assert.deepEqual(f.get('300').externalReplyEvidence.replyIds,['400']);
});

test('Facebook L0 갱신은 무효가 된 L2를 직계 답장으로 다시 합산하지 않는다',async t=>{
  for(const change of [{deleted:true},{metaAccountReply:{deleted:true}},{metaAccountReply:{hidden:true}},
    {metaAccountReply:{confirmed:false}},{metaAccountReply:{connectionVersion:0}},{sourceAccountId:'999'}]){
    const f=await facebookProofFixture(t);
    await f.scan(f.nested);
    const row=f.get('500');
    f.store.put('socialInbox',row.id,{...row,...change,metaAccountReply:{...row.metaAccountReply,...change.metaAccountReply}});
    await f.scan(f.parent);
    const root=f.get('300');
    assert.deepEqual(root.metaReplyProofIds,['400'],JSON.stringify(change));
    assert.deepEqual(root.externalReplyEvidence.replyIds,['400']);
    assert.equal(root.externalReplyEvidence.replyCount,1);
  }
});

test('Facebook 재연결 후에는 새 연결에서 다시 확인한 L2만 L0에 남긴다',async t=>{
  const f=await facebookProofFixture(t);
  await f.scan(f.nested);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','500']);
  f.store.put('channels',f.channel.id,{...f.channel,connectionVersion:2});
  f.enable();
  await f.scan(f.root);
  assert.ok(!f.get('300').metaReplyProofIds.includes('500'));
  await f.scan(f.parent);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400']);
  await f.scan(f.nested);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','500']);
  assert.equal(f.get('500').metaAccountReply.connectionVersion,2);
});

async function finishFacebookL1Scan(f,complete){
  const state=f.store.get('socialInboxConnections',f.channel.id);
  const at=state.progress.lastCheckpointAt;
  const end={kind:'reply-end',parentId:'400',postId:'100_200',scanId:'empty',scanLane:'history',observedAt:at,startedAt:at,complete};
  f.store.put('socialInboxConnections',f.channel.id,{...state,progress:{...state.progress,history:[end]}});
  await f.scan();
  assert.deepEqual(f.store.get('socialInboxConnections',f.channel.id).progress.history,[]);
}

for(const complete of [false,true]){
  test(`Facebook L1 ${complete?'전체':'부분'} 수집에서 우리 L2 답글이 없으면 L0에 증명 목록을 만들지 않는다`,async t=>{
    const f=await facebookProofFixture(t);
    const {metaReplyProofIds,...root}=f.get('300');
    for(const original of [root,{...root,externalReplyEvidence:null}]){
      f.store.put('socialInbox',root.id,original);
      await finishFacebookL1Scan(f,complete);
      assert.equal(Object.hasOwn(f.get('300'),'metaReplyProofIds'),false);
      assert.deepEqual(f.get('300'),original);
    }
  });
}

test('Facebook L1 전체 수집에서 빠진 L2는 이후 일부 답글만 수집해도 다시 살아나지 않는다',async t=>{
  const f=await facebookProofFixture(t);
  await f.scan(f.nested);
  await finishFacebookL1Scan(f,true);
  assert.deepEqual(f.get('300').metaReplyProofIds,['400']);
  await f.scan({...f.nested,id:'501'});
  assert.deepEqual(f.get('300').metaReplyProofIds,['400','501']);
});

test('one-item limits alternate head checks and historical work instead of starving either lane',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'parent',replies:{data:[{id:'301',text:'one'},{id:'302',text:'two'}]}}]}):null);
  await f.sync(f.member,{maxComments:1});const next=await f.sync(f.member,{maxComments:1});assert.equal(next.coverage.progress.historyCommentsReceived,1);assert.equal(next.coverage.recentStatus,'not-polled');assert.ok(next.coverage.partialReasons.includes('history-comment-limit'));const third=await f.sync(f.member,{maxComments:1});assert.equal(third.coverage.progress.recentCommentsReceived,1);await f.sync(f.member,{maxComments:1});assert.equal(f.store.all('socialInbox').length,3);
});

test('older buffered content and reply proof cannot supersede a newer complete observation',async t=>{
  const f=fixture(t);f.enable();let phase='old';f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:phase==='old'?'old question':'new question',replies:{data:phase==='old'?[{id:'301',text:'old reply',from:{id:'100'}},{id:'302',text:'deleted reply',from:{id:'100'}}]:[]}}]}):null);
  await f.sync(f.member,{maxComments:2});phase='new';f.advance(60000);await f.sync(f.member,{maxComments:4});const rows=f.store.all('socialInbox'),parent=rows.find(row=>row.externalId==='300');assert.equal(parent.text,'new question');assert.equal(parent.externalReplyEvidence.replyCount,0);assert.equal(parent.externalReplyEvidence.complete,true);assert.equal(rows.find(row=>row.externalId==='302').metaAccountReply,null);
});

test('Facebook child-before-parent order still records account-authored reply evidence',async t=>{
  const f=fixture(t,{platform:'facebook'});f.enable();f.setHandler(path=>path==='100_200/comments'?json({data:[{id:'200_301',message:'reply',from:{id:'100'},parent:{id:'200_300'}},{id:'200_300',message:'root',from:{id:'999'}}]}):null);
  await f.sync();assert.equal(f.store.all('socialInbox').find(row=>row.externalId==='200_300').externalReplyEvidence.replyCount,1);
});

test('two provider instances cannot overwrite a newer committed progress revision',async t=>{
  const f=fixture(t);f.enable();let entered,release,hold=true;const waiting=new Promise(resolve=>entered=resolve),resume=new Promise(resolve=>release=resolve);
  f.setHandler(async path=>{if(path==='200/comments'&&hold){hold=false;entered();await resume;}});
  const first=f.sync();await waiting;await f.create().sync(f.member,{channelId:'channel'});release();await assert.rejects(first,{code:'PROGRESS_CHANGED'});assert.equal(f.store.all('socialInbox').length,2);assert.equal(f.store.get('socialInboxConnections','channel').lastStatus,'scanned');
});

test('an empty full reply observation also blocks old buffered proof that was never imported',async t=>{
  const f=fixture(t);f.enable();let older=true;f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:older?[{id:'301',text:'deleted',from:{id:'100'}}]:[]}}]}):null);
  await f.sync(f.member,{maxComments:1});older=false;f.advance(60000);await f.sync(f.member,{maxComments:4});const parent=f.store.all('socialInbox').find(row=>row.externalId==='300');assert.equal(parent.externalReplyEvidence,undefined);assert.ok(parent.metaReplyCompleteAt);assert.equal(f.store.all('socialInbox').find(row=>row.externalId==='301').metaAccountReply,null);
});

test('a next-page marker without a cursor stays pending and never becomes a successful full scan',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:[]}}],paging:{next:'https://untrusted.test/next'}}):null);
  const result=await f.sync();assert.equal(result.status,'partial');assert.equal(result.coverage.progress.historyPending,true);assert.equal(f.store.all('socialInbox').length,1);assert.ok(f.calls.length<=40);
});

test('corrupt future or missing observation timestamps reset private progress before using buffered content',async t=>{
  for(const mode of ['missing','future','start']){
    const f=fixture(t);f.enable();await f.sync(f.member,{maxComments:1});const settings=f.store.get('socialInboxConnections','channel'),task=settings.progress.history.find(task=>task.kind==='item');
    if(mode==='missing')delete task.observedAt;else if(mode==='future')task.observedAt='2028-01-01T00:00:00.000Z';else task.startedAt='2028-01-01T00:00:00.000Z';
    f.store.put('socialInboxConnections','channel',settings);f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'current',replies:{data:[]}}]}):null);
    const result=await f.sync();assert.equal(result.coverage.progress.resetReason,'invalid-progress');assert.equal(f.store.all('socialInbox').some(row=>row.externalId==='301'),false);
  }
});

test('partial collection unions the complete ID set observed by reply preview even without child rows',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:[]}}]}):null);await f.sync();const parent=f.store.all('socialInbox')[0],ids=Array.from({length:25},(_,i)=>String(400+i)).sort();
  f.store.put('socialInbox',parent.id,{...parent,metaReplyProofIds:ids,externalReplyEvidence:{source:'meta-read',method:'author-id-match',sourceAccountId:'100',connectionVersion:1,replyCount:ids.length,replyIds:ids.slice(0,20),replySetHash:createHash('sha256').update(JSON.stringify(ids)).digest('hex'),latestReplyExternalId:'424',latestReplyAt:'2026-10-13T00:00:00.000Z',observedAt:'2026-10-13T00:00:00.000Z',complete:true}});
  f.advance(60000);f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:[{id:'499',text:'new reply',from:{id:'100'}}],paging:{next:'unused',cursors:{after:'remaining'}}}}]}):null);await f.sync(f.member,{maxComments:2});
  const evidence=f.store.get('socialInbox',parent.id).externalReplyEvidence;assert.equal(evidence.replyCount,26);assert.equal(evidence.replyIds.length,20);assert.equal(evidence.complete,false);assert.equal(evidence.replySetHash,createHash('sha256').update(JSON.stringify([...ids,'499'].sort())).digest('hex'));
});

test('explicitly observed hidden or private own replies stop counting as a public answer',async t=>{
  for(const flag of ['hidden','is_hidden','is_private']){
    const platform=flag==='hidden'?'instagram':'facebook',f=fixture(t,{platform});f.enable();let hidden=false;
    f.setHandler((path,url)=>{
      if(platform==='instagram'&&path==='200/comments'){assert.ok(url.searchParams.get('fields').includes('hidden'));return json({data:[{id:'300',text:'root',replies:{data:[{id:'301',from:{id:'100'},text:'own',hidden}]}}]});}
      if(platform==='facebook'&&path==='100_200/comments'){assert.ok(url.searchParams.get('fields').includes('is_hidden,is_private'));return json({data:[{id:'200_300',message:'root',from:{id:'999'}},{id:'200_301',message:'own',from:{id:'100'},parent:{id:'200_300'},[flag]:hidden}]});}
    });
    await f.sync();const parent=f.store.all('socialInbox').find(row=>!row.parentExternalId);assert.equal(parent.externalReplyEvidence.replyCount,1);hidden=true;f.advance(1000);await f.sync();const after=f.store.get('socialInbox',parent.id);assert.equal(after.externalReplyEvidence.replyCount,0);assert.deepEqual(after.metaReplyProofIds,[]);assert.equal(after.outboundSent,false);assert.equal(after.status,'open');assert.equal(f.store.all('socialReplyAttempts').length,0);
  }
});

test('a newer complete public-reply proof survives an older hidden reply buffer and later partial merges',async t=>{
  const f=fixture(t);f.enable();let hidden=false;
  f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:[{id:'301',text:'reply',from:{id:'100'},hidden}]}}]}):null);
  await f.sync();f.advance(60000);hidden=true;await f.sync(f.member,{maxComments:1});
  const parent=f.store.all('socialInbox').find(row=>row.externalId==='300'),child=f.store.all('socialInbox').find(row=>row.externalId==='301');
  // The explicit reply preview's fresh complete GET updates the parent proof and
  // child visibility, but does not pretend that the child body was reimported.
  f.advance(60000);const verifiedAt='2026-10-13T00:02:00.000Z';
  f.store.put('socialInbox',parent.id,{...parent,metaReplyCompleteAt:verifiedAt,metaReplyProofIds:['301'],externalReplyEvidence:{...parent.externalReplyEvidence,observedAt:verifiedAt,complete:true}});
  f.store.put('socialInbox',child.id,{...child,metaAccountReply:{...child.metaAccountReply,hidden:false,confirmed:true}});
  await f.sync(f.member,{maxComments:1});const after=f.store.get('socialInbox',child.id);assert.equal(after.metaAccountReply.hidden,false);assert.equal(after.metaAccountReply.confirmed,true);assert.equal(f.store.get('socialInbox',parent.id).externalReplyEvidence.replyCount,1);
  f.advance(60000);f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'root',replies:{data:[{id:'302',text:'new reply',from:{id:'100'}}],paging:{next:'unused',cursors:{after:'unfinished'}}}}]}):null);
  await f.sync(f.member,{maxComments:2});assert.deepEqual(f.store.get('socialInbox',parent.id).metaReplyProofIds,['301','302']);
});

test('a missing Instagram replies field is a complete empty list and costs no extra request, as in the 10-14 live scan',async t=>{
  const f=fixture(t);f.enable();f.setHandler(path=>path==='200/comments'?json({data:Array.from({length:6},(_,i)=>({id:String(300+i),text:'question '+i,timestamp:'2026-10-13T00:00:00Z',username:'reader'+i,from:{id:String(900+i)}}))}):null);
  const result=await f.sync();assert.equal(result.status,'scanned');const gets=f.calls.filter(c=>c.init.method==='GET').map(c=>new URL(c.url).pathname.replace(/^\/v[\d.]+\//,''));
  assert.deepEqual(gets.filter(p=>/\/replies$/.test(p)),[],'no per-comment replies lookup');assert.equal(gets.length,3,'me, media and comments only');
  for(const row of f.store.all('socialInbox')){assert.deepEqual(row.metaReplyProofIds,[]);assert.equal(typeof row.metaReplyCompleteAt,'string');assert.equal(row.externalReplyEvidence,undefined);}
});
test('a comment that had replies is still asked on its replies edge when the field disappears',async t=>{
  for(const earlier of [{id:'301',from:{id:'100'},text:'ours'},{id:'302',from:{id:'777'},text:'customer follow-up',username:'reader2'}]){
    const f=fixture(t);f.enable();let phase='with';f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'question',timestamp:'2026-10-13T00:00:00Z',username:'reader',from:{id:'900'},...(phase==='with'?{replies:{data:[earlier]}}:{})}]}):null);
    await f.sync();phase='without';const before=f.calls.length;await f.sync();const asked=f.calls.slice(before).filter(c=>new URL(c.url).pathname.endsWith('/300/replies'));assert.equal(asked.length,1,earlier.id);
  }
});

test('collection leaves replies their share of the hourly budget and scheduled scans start only when a whole scan fits',async t=>{
  const now=Date.parse('2026-10-13T00:00:00Z'),fill=(f,n)=>f.store.put('socialInboxRequests','channel',{times:Array(n).fill(now-60000),retryAt:null});
  {const f=fixture(t);f.enable();fill(f,300);const before=f.calls.length;await assert.rejects(f.sync(),{code:'RATE_LIMIT'});assert.equal(f.calls.length,before,'collection stops at 300 of 450');}
  {const f=fixture(t);f.enable();fill(f,286);const result=await f.provider.scanDue();assert.equal(result.checked,0);assert.equal(f.calls.length,0);assert.equal(f.store.get('socialInboxConnections','channel').lastStatus,undefined,'a skipped scan records no error');}
  {const f=fixture(t);f.enable();fill(f,285);const result=await f.provider.scanDue();assert.equal(result.checked,1);assert.equal(result.failed,0);assert.ok(f.calls.length>0);}
});

test('the recent lane reads the first page of every new post before a busy post goes deeper',async t=>{
  const f=fixture(t);f.enable();
  f.setHandler((path,url)=>{if(path==='100/media')return json({data:Array.from({length:10},(_,i)=>({id:String(200+i),permalink:'https://www.instagram.com/p/P'+i+'/'}))});
    const m=/^(\d+)\/comments$/.exec(path);if(!m)return null;const post=Number(m[1]);
    if(post===200){const page=Number(url.searchParams.get('after')||0);return json({data:Array.from({length:50},(_,i)=>({id:String(20000+page*50+i),text:'댓글 '+(page*50+i),from:{id:'900'}})),...(page<7?{paging:{next:'unused',cursors:{after:String(page+1)}}}:{})});}
    return json({data:[{id:String(900000+post),text:'게시물 '+post+'의 문의',from:{id:'901'}}]});});
  await f.sync();const seen=new Set(f.store.all('socialInbox').map(row=>row.nativePostId));
  for(let post=201;post<=209;post++)assert.ok(seen.has(String(post)),'post '+post+' is read on the first scan');
  assert.ok(f.store.all('socialInbox').filter(row=>row.nativePostId==='200').length>=50,'the busy post still gets its pages');
});

// ───────── 2026-12-07: own-comment author ids (Meta) and YouTube collection ─────────
test('Meta top-level comments keep the author id and mark the account’s own comments without a revision bump for old rows',async t=>{
  const f=fixture(t);f.enable();
  f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'고정 안내',timestamp:'2026-10-13T00:00:00Z',username:'synk',from:{id:'100'}},{id:'302',text:'질문',timestamp:'2026-10-13T00:00:00Z',username:'reader',from:{id:'777'}}]}):null);
  await f.sync();const rows=f.store.all('socialInbox'),own=rows.find(r=>r.externalId==='300'),other=rows.find(r=>r.externalId==='302');
  assert.equal(own.isOwnComment,true);assert.equal(own.authorExternalId,'100');assert.equal(own.parentExternalId,null);
  assert.equal(other.isOwnComment,false);assert.equal(other.authorExternalId,'777');
  // A row saved before these fields existed gains them on the next scan without changing its revision.
  const {authorExternalId,isOwnComment,...legacy}=other;f.store.put('socialInbox',other.id,{...legacy,revision:4});f.advance(1000);
  const again=await f.sync();const upgraded=f.store.get('socialInbox',other.id);assert.equal(upgraded.revision,4);assert.equal(upgraded.authorExternalId,'777');assert.equal(again.updated,0);
  // GA1 (c0f61eb848): if a later rescan omits from.id, keep the already-verified authorExternalId and isOwnComment without bumping revision.
  f.setHandler(path=>path==='200/comments'?json({data:[{id:'300',text:'고정 안내',timestamp:'2026-10-13T00:00:00Z',username:'synk'},{id:'302',text:'질문',timestamp:'2026-10-13T00:00:00Z',username:'reader'}]}):null);
  f.advance(1000);const ownRev=f.store.get('socialInbox',own.id).revision,rescan=await f.sync();
  const keptOwn=f.store.get('socialInbox',own.id),keptOther=f.store.get('socialInbox',other.id);
  assert.equal(keptOwn.isOwnComment,true);assert.equal(keptOwn.authorExternalId,'100');assert.equal(keptOwn.revision,ownRev);
  assert.equal(keptOther.isOwnComment,false);assert.equal(keptOther.authorExternalId,'777');assert.equal(keptOther.revision,4);assert.equal(rescan.updated,0);
});

test('Meta progress item validation accepts optional numeric authorExternalId and boolean isOwnComment and rejects invalid values',()=>{
  const at='2026-12-07T00:00:00.000Z',base={externalId:'300',nativePostId:'200',parentExternalId:null,text:'hi',accountReply:false,hiddenAccountReply:false,authorKnown:true};
  const wrap=item=>({schema:1,binding:'b',history:[{kind:'item',item,scanId:'s',scanLane:'recent',startedAt:at,observedAt:at}]});
  assert.equal(loadInboxProgress(wrap({...base,authorExternalId:'777',isOwnComment:false}),'b',at).resetReason,undefined);
  assert.equal(loadInboxProgress(wrap({...base,authorExternalId:null,isOwnComment:true}),'b',at).resetReason,undefined);
  assert.equal(loadInboxProgress(wrap({...base,authorExternalId:'not-numeric',isOwnComment:false}),'b',at).resetReason,'invalid-progress');
  assert.equal(loadInboxProgress(wrap({...base,authorExternalId:'777',isOwnComment:'yes'}),'b',at).resetReason,'invalid-progress');
});

test('progress accepts post-edge provenance only on matching Meta items',()=>{
  const at='2026-12-07T00:00:00.000Z';
  const item={externalId:'300',nativePostId:'100_200',text:'hi',accountReply:false,hiddenAccountReply:false,authorKnown:true};
  const task={kind:'item',item,scanId:'s',scanLane:'recent',startedAt:at,observedAt:at,fromPostCommentsEdge:true,sourcePostId:'100_200'};
  const load=entry=>loadInboxProgress({schema:1,binding:'b',history:[entry]},'b',at);
  assert.equal(load(task).resetReason,undefined);
  const youtubeItem={...item,externalId:'Ugz1234567890abc',nativePostId:'dQw4w9WgXcQ'};
  for(const invalid of [
    {...task,sourcePostId:'100_201'},{...task,sourcePostId:undefined},{...task,fromPostCommentsEdge:'true'},
    {...task,fromPostCommentsEdge:false},{...task,fromPostCommentsEdge:undefined},
    {...task,platform:'youtube',item:youtubeItem,sourcePostId:youtubeItem.nativePostId},
    {kind:'posts',after:null,cursors:[],fromPostCommentsEdge:false},
    {kind:'comments',post:{id:'100_200',url:''},after:null,cursors:[],sourcePostId:'100_200'}
  ])assert.equal(load(invalid).resetReason,'invalid-progress');
});

test('Meta progress tasks keep strict numeric ids and YouTube tasks must say they are YouTube',()=>{
  const at='2026-12-07T00:00:00.000Z',item={externalId:'Ugz1234567890abc',nativePostId:'dQw4w9WgXcQ',parentExternalId:null,text:'hi',accountReply:false,hiddenAccountReply:false,authorKnown:true,authorExternalId:'UC'+'a'.repeat(22),isOwnComment:false};
  const task={kind:'item',item,scanId:'s',scanLane:'recent',startedAt:at,observedAt:at};
  assert.equal(loadInboxProgress({schema:1,binding:'b',history:[task]},'b',at).resetReason,'invalid-progress');
  assert.equal(loadInboxProgress({schema:1,binding:'b',history:[{...task,platform:'youtube'}]},'b',at).resetReason,undefined);
  assert.equal(loadInboxProgress({schema:1,binding:'b',history:[{...task,platform:'tiktok'}]},'b',at).resetReason,'invalid-progress');
});

const YT_CHANNEL='UC'+'A1b2C3d4E5f6G7h8I9j0K1'.slice(0,22),YT_VIDEO='dQw4w9WgXcQ',YT_READ='https://www.googleapis.com/auth/youtube.readonly',YT_FORCE='https://www.googleapis.com/auth/youtube.force-ssl';
const YT_UPLOAD='https://www.googleapis.com/auth/youtube.upload';
function youtubeFixture(t,{scope=YT_READ+' '+YT_UPLOAD+' '+YT_FORCE,threads,youtubeOwnerCache=null}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-inbox-youtube-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const admin={id:'admin',role:'admin',active:true},member={id:'member',role:'member',active:true,teamId:'a'};for(const user of [admin,member])store.put('users',user.id,user);
  const channel={id:'yt',platform:'youtube',externalId:YT_CHANNEL,handle:'@synk',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:2};store.put('channels',channel.id,channel);
  let at='2026-12-07T00:00:00.000Z';
  const credentials={accessToken:'synthetic-google-secret',refreshToken:'synthetic-refresh',authType:'google-oauth',scope,expiresAt:'2026-12-07T01:00:00.000Z',accountId:YT_CHANNEL};store.setSecret('channel:yt',credentials);
  const comment=(id,author,text,extra={})=>({id,snippet:{videoId:YT_VIDEO,textDisplay:text,textOriginal:text,authorDisplayName:author===YT_CHANNEL?'SYNK':'Viewer',authorChannelId:{value:author},publishedAt:at,...extra}});
  const viewer='UC'+'v'.repeat(22);
  const defaultThreads=[
    {id:'UgxTHREADid000001',snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:1,topLevelComment:comment('UgxTOPLEVELid0001',viewer,'영상 잘 봤어요')},replies:{comments:[comment('UgxTOPLEVELid0001.AAAAreply01',YT_CHANNEL,'고마워요!',{parentId:'UgxTOPLEVELid0001'})]}},
    {id:'UgxTHREADid000002',snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:comment('UgxTOPLEVELid0002',YT_CHANNEL,'고정 댓글입니다')}},
  ];
  const calls=[];let custom;
  const fetchImpl=async(url,init)=>{calls.push({url,init});const parsed=new URL(url),special=await custom?.(parsed,init);if(special)return special;
    if(parsed.pathname==='/youtube/v3/channels')return json({items:[{id:YT_CHANNEL}]});
    if(parsed.pathname==='/youtube/v3/commentThreads')return json({items:threads??defaultThreads});
    throw Error('Unexpected synthetic endpoint '+parsed.pathname);};
  const provider=createSocialInboxProvider({store,fetchImpl,clock:()=>at,youtubeOwnerCache});
  return {store,admin,member,channel,credentials,calls,provider,viewer,comment,setHandler:value=>{custom=value;},now:()=>at,advance:ms=>{at=new Date(Date.parse(at)+ms).toISOString();},enable:()=>provider.configure(admin,{channelId:channel.id,enabled:true}),sync:(options={})=>provider.sync(member,{channelId:channel.id,...options})};
}

test('YouTube upload-only grants (readonly + upload) are SCOPES_REQUIRED and never call commentThreads',async t=>{
  const f=youtubeFixture(t,{scope:YT_READ+' '+YT_UPLOAD});f.enable();const cap=f.provider.capability(f.channel);
  assert.equal(cap.available,false);assert.equal(cap.canSync,false);assert.equal(cap.canReply,false);assert.equal(cap.replyMode,'unavailable');
  assert.equal(cap.errorCode,'SCOPES_REQUIRED');assert.deepEqual(cap.missingScopes,[YT_FORCE]);assert.deepEqual(cap.requiredScopes,[YT_FORCE]);
  await assert.rejects(f.sync(),{code:'SCOPES_REQUIRED'});assert.equal(f.calls.length,0);
});

test('YouTube collects with force-ssl and stores top-level comment ids, not thread ids',async t=>{
  const f=youtubeFixture(t);const before=f.provider.capability(f.channel);assert.equal(before.provider,'youtube');
  f.enable();const cap=f.provider.capability(f.channel);assert.equal(cap.canSync,true);assert.equal(cap.canReply,true);assert.equal(cap.replyMode,'reply');assert.deepEqual(cap.requiredScopes,[YT_FORCE]);
  assert.equal(f.provider.settings(f.admin).channels[0].canConfigure,true);
  const result=await f.sync();assert.equal(result.imported,3);assert.equal(result.outboundSent,false);assert.equal(result.status,'scanned');
  const rows=f.store.all('socialInbox'),top=rows.find(r=>r.externalId==='UgxTOPLEVELid0001'),reply=rows.find(r=>r.parentExternalId==='UgxTOPLEVELid0001'),pinned=rows.find(r=>r.externalId==='UgxTOPLEVELid0002');
  assert.ok(!rows.some(r=>r.externalId.startsWith('UgxTHREAD')),'thread ids are never stored');
  assert.equal(top.source,'api:youtube');assert.equal(top.nativePostId,YT_VIDEO);assert.equal(top.sourceAccountId,YT_CHANNEL);assert.equal(top.url,'https://www.youtube.com/watch?v='+YT_VIDEO+'&lc=UgxTOPLEVELid0001');
  assert.equal(top.authorExternalId,f.viewer);assert.equal(top.isOwnComment,false);assert.equal(top.author,'Viewer');
  assert.equal(pinned.isOwnComment,true);assert.equal(reply.isOwnComment,true);
  assert.equal(top.externalReplyEvidence.source,'youtube-read');assert.equal(top.externalReplyEvidence.method,'author-id-match');assert.deepEqual(top.externalReplyEvidence.replyIds,['UgxTOPLEVELid0001.AAAAreply01']);assert.equal(top.externalReplyEvidence.complete,true);
  const list=f.calls.find(c=>new URL(c.url).pathname==='/youtube/v3/commentThreads'),params=new URL(list.url).searchParams;
  assert.equal(params.get('allThreadsRelatedToChannelId'),YT_CHANNEL);assert.equal(params.get('order'),'time');assert.equal(params.get('part'),'snippet,replies');
  assert.ok(f.calls.every(c=>c.init.method==='GET'&&c.init.redirect==='error'&&!c.init.body&&new URL(c.url).origin==='https://www.googleapis.com'));
  assert.equal(new URL(f.calls[0].url).searchParams.get('mine'),'true');
  // Rescan is idempotent.
  f.advance(1000);const again=await f.sync();assert.equal(again.imported,0);assert.equal(again.updated,0);
});

test('YouTube 403 insufficientPermissions becomes SCOPES_REQUIRED and keeps the channel unavailable until reconnect',async t=>{
  const f=youtubeFixture(t);f.enable();
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({error:{code:403,errors:[{reason:'insufficientPermissions'}]}},403):null);
  await assert.rejects(f.sync(),{code:'SCOPES_REQUIRED'});assert.equal(f.store.all('socialInbox').length,0);
  const cap=f.provider.capability(f.channel);assert.equal(cap.canSync,false);assert.equal(cap.errorCode,'SCOPES_REQUIRED');
});

test('YouTube reply capability needs force-ssl and the inbox marks a thread with an own reply as answered',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t,{scope:YT_FORCE});f.enable();const cap=f.provider.capability(f.channel);assert.equal(cap.canReply,true);assert.equal(cap.replyMode,'reply');
  await f.sync();const top=f.store.all('socialInbox').find(r=>r.externalId==='UgxTOPLEVELid0001'),reply=f.store.all('socialInbox').find(r=>r.parentExternalId==='UgxTOPLEVELid0001');
  const state=inboxReplyState(top,f.store.get('channels','yt'));assert.equal(state.alreadyAnswered,true);assert.equal(state.observedReply.replyCount,1);
  assert.equal(inboxReplyState(reply,f.store.get('channels','yt')).isAccountReply,true);
  // A Meta channel never accepts YouTube evidence.
  assert.equal(inboxReplyState(top,{...f.store.get('channels','yt'),platform:'instagram'}).observedReply,null);
});

test('YouTube rejects another signed-in channel, treats disabled comments as a warning and backs off on quota',async t=>{
  const f=youtubeFixture(t);f.enable();
  f.setHandler(url=>url.pathname==='/youtube/v3/channels'?json({items:[{id:'UC'+'z'.repeat(22)}]}):null);
  await assert.rejects(f.sync(),{code:'ACCOUNT_MISMATCH'});assert.equal(f.store.all('socialInbox').length,0);
  assert.equal(f.provider.capability(f.channel).canSync,false,'a mismatch stays visible until the channel is set up again');f.enable();
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({error:{code:403,errors:[{reason:'commentsDisabled'}]}},403):null);f.advance(1000);
  const disabled=await f.sync();assert.equal(disabled.imported,0);assert.equal(disabled.coverage.commentsDisabled,true);assert.ok(disabled.warnings.length);
  assert.equal(disabled.status,'partial');assert.equal(disabled.coverage.status,'partial');assert.ok(disabled.coverage.partialReasons.includes('comments-disabled'));
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({error:{code:403,errors:[{reason:'quotaExceeded'}]}},403):null);f.advance(1000);
  await assert.rejects(f.sync(),{code:'RATE_LIMIT'});assert.ok(f.store.get('socialInboxRequests','yt').retryAt>Date.parse('2026-12-07T05:00:00.000Z'));
});

test('YouTube collection waits for a renewed token instead of failing on an hourly expiry, and stops a scan at 20 requests',async t=>{
  const f=youtubeFixture(t);f.enable();f.advance(2*3600000);
  assert.equal(f.provider.capability(f.channel).canSync,true,'a refresh token keeps the channel collectable');
  await assert.rejects(f.sync(),{code:'AUTH_REQUIRED'},'an expired token that was not renewed is never used');
  f.store.setSecret('channel:yt',{...f.credentials,expiresAt:'2026-12-08T00:00:00.000Z'});f.enable();
  let page=0;f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:[{id:'UgxTHREADpage'+String(page).padStart(4,'0'),snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:{id:'UgxTOPpage'+String(page).padStart(5,'0'),snippet:{videoId:YT_VIDEO,textDisplay:'댓글 '+page,authorChannelId:{value:f.viewer},publishedAt:'2026-12-07T00:00:00Z'}}}}],nextPageToken:'token-'+(++page)}):null);
  const result=await f.sync({maxComments:1000});assert.equal(result.status,'partial');assert.equal(result.coverage.requestsUsed,20);assert.ok(result.coverage.partialReasons.includes('recent-request-limit'));
});

// ───────── 2026-12-07 cross review: YouTube limits, history cursor, long threads, races and deletions ─────────
const YT_VIDEO2='abcdefghijk';
// Honours maxResults and returns nextPageToken like the Data API (offset tokens are synthetic).
const pagedItems=(all,url,prefix)=>{const size=Number(url.searchParams.get('maxResults'))||20,token=url.searchParams.get('pageToken'),start=token?Number(token.slice(prefix.length)):0;return {items:all.slice(start,start+size),...(start+size<all.length?{nextPageToken:prefix+(start+size)}:{})};};
const ytThread=(f,topId,{video=YT_VIDEO,total=0,replies=[],author=f.viewer}={})=>({id:'Ugx'+topId,snippet:{channelId:YT_CHANNEL,videoId:video,totalReplyCount:total,topLevelComment:f.comment(topId,author,'댓글 '+topId,{videoId:video})},...(replies.length?{replies:{comments:replies}}:{})});

test('YouTube maxComments keeps the next page as a history cursor and the next run reads page 2 instead of starting over',async t=>{
  const f=youtubeFixture(t);f.enable();const tokens=[];
  f.setHandler(url=>{if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');tokens.push(token);
    return token==='page-2'?json({items:[ytThread(f,'UgxPAGE2top0001')]}):json({items:[ytThread(f,'UgxPAGE1top0001')],nextPageToken:'page-2'});});
  const first=await f.sync({maxComments:1});assert.equal(first.imported,1);assert.equal(first.status,'partial');assert.equal(first.coverage.progress.historyPending,true);
  assert.deepEqual(f.store.all('socialInbox').map(r=>r.externalId),['UgxPAGE1top0001']);
  const saved=f.store.get('socialInboxConnections','yt').progress;assert.equal(saved.historyPageToken,'page-2');assert.equal(saved.platform,'youtube');
  f.advance(1000);const second=await f.sync({maxComments:1});assert.equal(second.imported,1);assert.equal(tokens.at(-1),'page-2');
  assert.deepEqual(f.store.all('socialInbox').map(r=>r.externalId).sort(),['UgxPAGE1top0001','UgxPAGE2top0001']);
  assert.equal(second.coverage.progress.historyPending,false);assert.ok(second.coverage.progress.historyCompletedAt);
  // A new configuration version drops the old cursor but keeps the revision (it never goes back, see Fable P1-2).
  const kept=f.store.get('socialInboxConnections','yt').progress.revision;assert.ok(kept>0);
  f.enable();assert.deepEqual(f.store.get('socialInboxConnections','yt').progress,{revision:kept});
});

test('YouTube maxPosts and maxComments are strict upper bounds and skipped threads are read on the next run',async t=>{
  const f=youtubeFixture(t);f.enable();
  const page=[ytThread(f,'UgxLIMITtop0001'),ytThread(f,'UgxLIMITtop0002',{video:YT_VIDEO2}),ytThread(f,'UgxLIMITtop0003')];const sizes=[];
  // Like YouTube, the synthetic list answers at most maxResults threads and says where the next page starts.
  f.setHandler(url=>{if(url.pathname!=='/youtube/v3/commentThreads')return null;sizes.push(Number(url.searchParams.get('maxResults')));return json(pagedItems(page,url,'tp-'));});
  const result=await f.sync({maxPosts:1,maxComments:2});assert.deepEqual(sizes,[2]);
  // Only 2 threads were asked for; the second belongs to another video and waits for the next run.
  const rows=f.store.all('socialInbox');assert.ok(rows.length<=2);assert.equal(rows.length,1);assert.equal(new Set(rows.map(r=>r.nativePostId)).size,1);
  assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('recent-post-limit'));assert.ok(result.coverage.postsChecked<=1);assert.ok(result.coverage.commentsReceived<=2);
  f.advance(1000);const next=await f.sync({maxPosts:1,maxComments:2});assert.equal(next.imported,1);
  assert.ok(f.store.all('socialInbox').some(r=>r.externalId==='UgxLIMITtop0002'),'the thread over the post limit is not lost');
});

test('YouTube threads with more than 5 replies are read through comments.list and an own 6th reply counts as answered',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxBIGthread0001';
  const reply=(n,author)=>f.comment(top+'.r'+String(n).padStart(8,'0'),author,'답글 '+n,{parentId:top});
  const viewers=[1,2,3,4,5].map(n=>reply(n,f.viewer)),all=[...viewers,reply(6,YT_CHANNEL)];const listed=[];
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:6,replies:viewers})]});
    if(url.pathname==='/youtube/v3/comments'){listed.push(url.searchParams);return json({items:all});}
    return null;});
  const result=await f.sync();assert.equal(result.status,'scanned');
  assert.equal(listed.length,1);assert.equal(listed[0].get('parentId'),top);assert.equal(listed[0].get('maxResults'),'100');assert.equal(listed[0].get('part'),'snippet');
  const row=f.store.all('socialInbox').find(r=>r.externalId===top);assert.equal(row.externalReplyEvidence.complete,true);assert.deepEqual(row.externalReplyEvidence.replyIds,[top+'.r00000006']);
  assert.equal(inboxReplyState(row,f.store.get('channels','yt')).alreadyAnswered,true);
});

test('YouTube long threads that cannot be read to the end inside the request budget stay incomplete and partial',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxBUDGETthr0001';let page=0;
  const viewers=[1,2,3,4,5].map(n=>f.comment(top+'.r'+String(n).padStart(8,'0'),f.viewer,'답글',{parentId:top}));
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:500,replies:viewers})]});
    if(url.pathname==='/youtube/v3/comments')return json({items:[f.comment(top+'.p'+String(++page).padStart(8,'0'),f.viewer,'답글',{parentId:top})],nextPageToken:'reply-page-'+page});
    return null;});
  const result=await f.sync({maxComments:1000});assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('reply-budget-limit'));assert.equal(result.coverage.requestsUsed,20);
  const row=f.store.all('socialInbox').find(r=>r.externalId===top);assert.notEqual(row.externalReplyEvidence?.complete,true);
});

test('a delayed YouTube scan response cannot replace newer reply evidence recorded by a preview meanwhile',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxRACEtop00001',replyId=top+'.PREVIEWreply';
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:[ytThread(f,top)]}):null);
  await f.sync();const key=f.store.all('socialInbox').find(r=>r.externalId===top).id;
  f.advance(60000);
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;
    f.advance(1000);const row=f.store.get('socialInbox',key),observedAt=f.now();
    f.store.put('socialInbox',key,{...row,externalReplyEvidence:{source:'youtube-read',method:'author-id-match',connectionVersion:2,sourceAccountId:YT_CHANNEL,replyIds:[replyId],replyCount:1,replySetHash:createHash('sha256').update(JSON.stringify([replyId])).digest('hex'),latestReplyExternalId:replyId,latestReplyAt:observedAt,observedAt,complete:true},metaReplyProofIds:[replyId],metaReplyCompleteAt:observedAt,revision:row.revision+1});
    return json({items:[ytThread(f,top)]});});
  await f.sync();const row=f.store.get('socialInbox',key);
  assert.equal(row.externalReplyEvidence.replyCount,1);assert.deepEqual(row.externalReplyEvidence.replyIds,[replyId]);
  assert.equal(inboxReplyState(row,f.store.get('channels','yt')).alreadyAnswered,true);
});

test('a YouTube own reply deleted on the platform clears the answer and the reply row after a complete rescan',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();await f.sync();const channel=f.store.get('channels','yt');
  const before=f.store.all('socialInbox').find(r=>r.externalId==='UgxTOPLEVELid0001');assert.equal(inboxReplyState(before,channel).alreadyAnswered,true);
  f.advance(60000);
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:[
    {id:'UgxTHREADid000001',snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:f.comment('UgxTOPLEVELid0001',f.viewer,'영상 잘 봤어요')}},
    {id:'UgxTHREADid000002',snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:f.comment('UgxTOPLEVELid0002',YT_CHANNEL,'고정 댓글입니다')}}]}):null);
  const result=await f.sync();assert.ok(result.updated>0);
  const top=f.store.all('socialInbox').find(r=>r.externalId==='UgxTOPLEVELid0001'),reply=f.store.all('socialInbox').find(r=>r.parentExternalId==='UgxTOPLEVELid0001');
  assert.equal(top.externalReplyEvidence.replyCount,0);assert.equal(inboxReplyState(top,channel).alreadyAnswered,false);assert.equal(inboxReplyState(top,channel).observedReply,null);
  assert.equal(reply.metaAccountReply.confirmed,false);assert.equal(reply.metaAccountReply.deleted,true);assert.equal(inboxReplyState(reply,channel).isAccountReply,false);
});

// ───────── 2026-12-07 second review: long reply tails, ghost replies, history starvation, expired page tokens ─────────
const ytReplies=(f,top,count,{own=[]}={})=>Array.from({length:count},(_,i)=>f.comment(top+'.r'+String(i+1).padStart(8,'0'),own.includes(i+1)?YT_CHANNEL:f.viewer,'답글 '+(i+1),{parentId:top}));
function pendingHistory(f,token){
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{schema:1,platform:'youtube',binding:youtubeProgressBinding(f.store.get('channels','yt'),settings),revision:0,historyPending:true,historyPageToken:token,historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null,smallTurn:null}});
}

test('a YouTube thread with 205 replies over maxComments 200 keeps own-reply proof from the full list and saves the tail next run',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxTAILthread001',all=ytReplies(f,top,205,{own:[205]}),pages=[];
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:205,replies:all.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments'){pages.push([url.searchParams.get('pageToken'),url.searchParams.get('maxResults')]);return json(pagedItems(all,url,'rp-'));}
    return null;});
  const first=await f.sync({maxComments:200});assert.equal(first.status,'partial');assert.ok(first.coverage.partialReasons.includes('recent-comment-limit'));
  assert.deepEqual(pages,[[null,'100'],['rp-100','100'],['rp-200','100']]);
  const replyRows=()=>f.store.all('socialInbox').filter(r=>r.parentExternalId===top);
  assert.equal(replyRows().length,199,'parent + 199 replies stay inside maxComments');
  const parent=f.store.all('socialInbox').find(r=>r.externalId===top);
  assert.deepEqual(parent.externalReplyEvidence.replyIds,[top+'.r00000205'],'the own 205th reply proves the answer although its row was not saved');
  assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,true);
  const cursors=f.store.get('socialInboxConnections','yt').progress.replyCursors;assert.equal(cursors.length,1);const cursor=cursors[0];
  assert.equal(cursor.parentId,top);assert.equal(cursor.videoId,YT_VIDEO);assert.equal(cursor.pageToken,'rp-100');assert.equal(cursor.seenIds.length,99);
  f.advance(60000);pages.length=0;const second=await f.sync({maxComments:200});
  assert.deepEqual(pages.slice(0,2),[['rp-100','100'],['rp-200','100']],'the tail resumes from the saved page');
  assert.equal(replyRows().length,205,'every reply row is saved after the second run');
  assert.ok(replyRows().find(r=>r.externalId===top+'.r00000205').isOwnComment);
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.replyCursors,[],'the tail cursor is finished and not set again for rows that exist');
  assert.ok(second.coverage.commentsReceived<=200);
});

test('a YouTube full reply read uses only comments.list, so a reply deleted after the thread page leaves no ghost proof',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxGHOSTthread01',replies=ytReplies(f,top,7,{own:[3]});
  const embedded=replies.slice(0,5),listed=replies.filter((_,i)=>i!==2);// own reply 3 deleted between the two requests
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:7,replies:embedded})]});
    if(url.pathname==='/youtube/v3/comments')return json({items:listed});
    return null;});
  const result=await f.sync();assert.equal(result.status,'scanned');
  const parent=f.store.all('socialInbox').find(r=>r.externalId===top);
  assert.equal(parent.externalReplyEvidence?.complete??true,true);assert.deepEqual(parent.externalReplyEvidence?.replyIds??[],[]);
  assert.ok(!f.store.all('socialInbox').some(r=>r.externalId===top+'.r00000003'),'the deleted embedded reply is not saved');
  assert.equal(f.store.all('socialInbox').filter(r=>r.parentExternalId===top).length,6);
});

test('pending YouTube history still gets requests when the newest pages never end: the recent pass uses at most half',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');const seen=[];let n=0;
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');seen.push(token);
    if(token==='old-page-0001')return json({items:[ytThread(f,'UgxOLDhistory001')]});
    n++;return json({items:[ytThread(f,'UgxNEWrecent'+String(n).padStart(4,'0'))],nextPageToken:'new-page-'+String(n).padStart(4,'0')});});
  const result=await f.sync({maxComments:1000});
  assert.ok(seen.includes('old-page-0001'),'the history cursor is read in the same run');
  assert.ok(result.coverage.partialReasons.includes('recent-request-limit'));assert.ok(f.store.all('socialInbox').some(r=>r.externalId==='UgxOLDhistory001'));
  assert.equal(seen.filter(token=>token!=='old-page-0001').length,9,'channels.list + 9 recent pages = 10 requests');
  assert.equal(f.store.get('socialInboxConnections','yt').progress.historyPending,false);
});

test('an expired YouTube page token (400 invalidPageToken) resets the saved cursor with a warning and the next run recovers',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'expired-token-01');const seen=[];
  const invalid=()=>json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');seen.push(token);
    return token==='expired-token-01'?invalid():json({items:[ytThread(f,'UgxRECOVERtop001')]});});
  const first=await f.sync();assert.equal(first.status,'partial');assert.ok(first.warnings.some(w=>w.includes('만료')));assert.ok(first.coverage.partialReasons.includes('cursor-unavailable'));
  let progress=f.store.get('socialInboxConnections','yt').progress;assert.equal(progress.historyPageToken,null);assert.equal(progress.historyPending,true);
  f.advance(60000);seen.length=0;const second=await f.sync();assert.ok(!seen.includes('expired-token-01'));
  progress=f.store.get('socialInboxConnections','yt').progress;assert.equal(progress.historyPending,false);assert.ok(progress.historyCompletedAt);assert.equal(second.status,'scanned');
  // comments.list: an expired reply page token ends that thread's read as incomplete instead of failing the scan.
  const top='UgxLONGexpired01',replies=ytReplies(f,top,150);
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:150,replies:replies.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments')return url.searchParams.get('pageToken')?invalid():json(pagedItems(replies,url,'rp-'));
    return null;});
  f.advance(60000);const third=await f.sync();assert.equal(third.status,'partial');assert.ok(third.warnings.some(w=>w.includes('만료')));
  assert.notEqual(f.store.all('socialInbox').find(r=>r.externalId===top).externalReplyEvidence?.complete,true);
});

// ───────── 2026-12-07 third review (GA1~GA3, GA9, GA10): reply cursor queue, deleted parents, proof merge, fair shares ─────────
const replyKey=(f,id)=>f.store.all('socialInbox').find(r=>r.externalId===id);
const replyCount=(f,top)=>f.store.all('socialInbox').filter(r=>r.parentExternalId===top).length;
const cursorsOf=f=>f.store.get('socialInboxConnections','yt').progress.replyCursors;
// First run: one long thread on the newest page, cut by maxComments 200, leaves a reply cursor.
async function longThreadFirstRun(f,top,all,{video=YT_VIDEO}={}){
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{video,total:all.length,replies:all.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments')return json(pagedItems(all,url,'rp-'));
    return null;});
  const first=await f.sync({maxComments:200});assert.equal(first.status,'partial');
  assert.deepEqual(cursorsOf(f).map(c=>c.parentId),[top]);f.advance(60000);return first;
}
function keepHistoryPending(f,token){
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,historyPending:true,historyPageToken:token,historySkipIds:[],historyCompletedAt:null}});
}

test('a YouTube reply cursor whose parent was deleted (404) or whose comments were turned off (403) is dropped and the run goes on',async t=>{
  for(const [status,reason] of [[404,'commentNotFound'],[403,'commentsDisabled']]){
    const f=youtubeFixture(t);f.enable();const top='UgxGONEparent001';await longThreadFirstRun(f,top,ytReplies(f,top,205));
    f.setHandler(url=>{
      if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,'UgxAFTERgone0001',{video:YT_VIDEO2})]});
      if(url.pathname==='/youtube/v3/comments')return json({error:{code:status,errors:[{reason}]}},status);
      return null;});
    const second=await f.sync({maxComments:200});
    assert.ok(second.warnings.some(w=>w.includes('더 읽지 않아요')),reason+' leaves a warning');
    assert.deepEqual(cursorsOf(f),[],reason+' drops only that cursor');
    assert.ok(replyKey(f,'UgxAFTERgone0001'),reason+': the rest of the run still collects');
    assert.equal(second.coverage.recentStatus,'complete');
  }
});

test('a YouTube reply tail merges own replies with the full proof list: 31 own replies stay 31 and complete',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxPROOF31thread',own=[...Array.from({length:30},(_,i)=>i+1),205],all=ytReplies(f,top,205,{own});
  await longThreadFirstRun(f,top,all);
  let parent=replyKey(f,top);assert.equal(parent.externalReplyEvidence.replyCount,31);assert.equal(parent.externalReplyEvidence.replyIds.length,20);assert.equal(parent.metaReplyProofIds.length,31);assert.equal(parent.externalReplyEvidence.complete,true);
  // The newest page no longer shows the long thread, so only the tail touches its evidence.
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,'UgxNEWERthread01',{video:YT_VIDEO2})]});
    if(url.pathname==='/youtube/v3/comments')return json(pagedItems(all,url,'rp-'));
    return null;});
  await f.sync({maxComments:200});assert.equal(replyCount(f,top),205);assert.deepEqual(cursorsOf(f),[]);
  parent=replyKey(f,top);assert.equal(parent.externalReplyEvidence.replyCount,31,'no proof is lost to the 20-id preview');assert.equal(parent.metaReplyProofIds.length,31);assert.equal(parent.externalReplyEvidence.complete,true,'complete does not regress');
});

test('a YouTube reply tail counts its video toward maxPosts and the history post count',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxPOSTStail0001',all=ytReplies(f,top,205);await longThreadFirstRun(f,top,all);
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,'UgxOTHERvideo001',{video:YT_VIDEO2})]});
    if(url.pathname==='/youtube/v3/comments')return json(pagedItems(all,url,'rp-'));
    return null;});
  const second=await f.sync({maxPosts:1,maxComments:200});
  assert.equal(replyCount(f,top),205,'the tail is saved');assert.equal(second.coverage.postsChecked,1);assert.equal(second.coverage.progress.historyPostsChecked,1);
  assert.ok(!replyKey(f,'UgxOTHERvideo001'),'a second video would break maxPosts 1');assert.ok(second.coverage.partialReasons.includes('recent-post-limit'));
  f.advance(60000);const third=await f.sync({maxPosts:1,maxComments:200});assert.ok(replyKey(f,'UgxOTHERvideo001'),'the other video is read on the next run');assert.equal(third.coverage.postsChecked,1);
});

test('two YouTube threads with 205 replies, one newest and one in history, both keep a reply cursor and are both finished',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');
  const a='UgxNEWlong00001',b='UgxOLDlong00001',repliesA=ytReplies(f,a,205,{own:[205]}),repliesB=ytReplies(f,b,205,{own:[205]});
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return url.searchParams.get('pageToken')==='old-page-0001'?json({items:[ytThread(f,b,{total:205,replies:repliesB.slice(0,5)})]}):json({items:[ytThread(f,a,{total:205,replies:repliesA.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments'){const parent=url.searchParams.get('parentId');return json(pagedItems(parent===a?repliesA:repliesB,url,'rp-'));}
    return null;});
  await f.sync({maxComments:200});
  assert.deepEqual(cursorsOf(f).map(c=>c.parentId),[a,b],'neither long thread overwrites the other');
  for(const top of [a,b])assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,1);
  for(let run=0;run<8&&cursorsOf(f).length;run++){f.advance(60000);const result=await f.sync({maxComments:200});assert.ok(result.coverage.commentsReceived<=200);}
  assert.deepEqual(cursorsOf(f),[]);assert.equal(replyCount(f,a),205);assert.equal(replyCount(f,b),205);
});

test('pending YouTube history is still read when a 650-reply thread tail is waiting: tails and newest pages take at most half',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxHUGEthread001',all=ytReplies(f,top,650);await longThreadFirstRun(f,top,all);
  keepHistoryPending(f,'old-page-0001');const seen=[];
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads'){const token=url.searchParams.get('pageToken');seen.push(token);return token==='old-page-0001'?json({items:[ytThread(f,'UgxOLDhistory650',{video:YT_VIDEO2})]}):json({items:[ytThread(f,'UgxNEWEST650run1')]});}
    if(url.pathname==='/youtube/v3/comments')return json(pagedItems(all,url,'rp-'));
    return null;});
  const before=replyCount(f,top),result=await f.sync({maxComments:200});
  assert.ok(seen.includes('old-page-0001'),'the history cursor gets its share');assert.ok(replyKey(f,'UgxOLDhistory650'),'history is not starved');
  assert.ok(replyKey(f,'UgxNEWEST650run1'),'the newest page is read too');
  const tail=replyCount(f,top)-before;assert.ok(tail>=1&&tail<=50,'the tail uses at most half of the half: '+tail);
  assert.ok(result.coverage.commentsReceived<=200);assert.equal(f.store.get('socialInboxConnections','yt').progress.historyPending,false);
  assert.deepEqual(cursorsOf(f).map(c=>c.parentId),[top],'the long tail keeps its place for the next run');
});

test('YouTube reply cursors load as a bounded FIFO queue and a saved single replyCursor is kept',()=>{
  const cursor=n=>({parentId:'UgxQUEUEparent'+n,videoId:YT_VIDEO,pageToken:null,seenIds:[]}),base={schema:1,platform:'youtube',binding:'b',revision:3,historyPending:false,historyPageToken:null,historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null};
  const legacy=loadYouTubeProgress({...base,replyCursor:cursor(1)},'b');assert.deepEqual(legacy.replyCursors,[cursor(1)]);assert.equal('replyCursor' in legacy,false);
  const many=loadYouTubeProgress({...base,replyCursors:[1,2,3,4,5,6,7].map(cursor)},'b');assert.deepEqual(many.replyCursors.map(c=>c.parentId),[3,4,5,6,7].map(n=>'UgxQUEUEparent'+n));
  const mixed=loadYouTubeProgress({...base,replyCursors:[cursor(1),{parentId:'bad id!',videoId:YT_VIDEO,pageToken:null,seenIds:[]},cursor(1),cursor(2)]},'b');assert.deepEqual(mixed.replyCursors.map(c=>c.parentId),['UgxQUEUEparent1','UgxQUEUEparent2']);
  assert.equal(mixed.resetReason,null,'a bad cursor never resets the history cursor');
});

// ───────── 2026-12-07 v3 review (GA2~GA6): unread reply tails, gaps in the newest pages, deleted parents, distinct videos ─────────
const ytNews=(f,count,{video=YT_VIDEO,prefix='UgxNEWburst'}={})=>Array.from({length:count},(_,i)=>ytThread(f,prefix+String(i+1).padStart(5,'0'),{video}));

test('GA2: replies a run could not read inside its request budget wait as reply cursors and are all saved on the next run',async t=>{
  const f=youtubeFixture(t);f.enable();
  const threads=Array.from({length:20},(_,i)=>{const top='UgxSIXreply'+String(i+1).padStart(5,'0'),replies=ytReplies(f,top,6);return {top,replies,thread:ytThread(f,top,{total:6,replies:replies.slice(0,5)})};});
  const listed=new Set();let paged=false;
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads'){paged=true;return json({items:threads.map(x=>x.thread)});}
    if(url.pathname==='/youtube/v3/comments'){if(paged)listed.add(url.searchParams.get('parentId'));return json({items:threads.find(x=>x.top===url.searchParams.get('parentId')).replies});}
    return null;});
  const first=await f.sync();assert.equal(first.coverage.requestsUsed,20);assert.ok(first.coverage.partialReasons.includes('reply-budget-limit'));
  const unread=threads.filter(x=>replyCount(f,x.top)<6).map(x=>x.top);
  assert.deepEqual(unread,[threads[18].top,threads[19].top],'the last two threads got no comments.list request');
  assert.deepEqual(cursorsOf(f).map(c=>[c.parentId,c.pageToken,c.seenIds.length]),unread.map(top=>[top,null,0]),'their 6th replies wait as cursors from the first page');
  f.advance(60000);listed.clear();paged=false;const second=await f.sync();
  for(const x of threads)assert.equal(replyCount(f,x.top),6,x.top+': every 6th reply is saved');
  // GA6 (v3-r1): a thread this run could not read to the end queues again even when its saved row count equals YouTube's
  // total (one deleted and one new reply keep the total). Only those unread threads queue, inside the 5-cursor cap.
  // listed holds only threads read by the newest pass (tails run first, before commentThreads).
  const unreadNow=threads.filter(x=>!listed.has(x.top)).map(x=>x.top);
  assert.ok(unreadNow.length>0&&unreadNow.length<=5);
  assert.deepEqual(cursorsOf(f).map(c=>[c.parentId,c.pageToken]),unreadNow.map(top=>[top,null]),'only threads left unread in this run wait again');assert.ok(second.coverage.commentsReceived<=200);
});

test('GA4: a parent deleted (404) or with comments turned off (403) during its reply read ends only that thread',async t=>{
  const f=youtubeFixture(t);f.enable();const ok='UgxREPLYokay0001',gone='UgxREPLYgone0001',off='UgxREPLYoff00001';
  const replies=Object.fromEntries([ok,gone,off].map(top=>[top,ytReplies(f,top,7)]));
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[gone,off,ok].map(top=>ytThread(f,top,{total:7,replies:replies[top].slice(0,5)}))});
    if(url.pathname==='/youtube/v3/comments'){const parent=url.searchParams.get('parentId');
      if(parent===gone)return json({error:{code:404,errors:[{reason:'commentNotFound'}]}},404);
      if(parent===off)return json({error:{code:403,errors:[{reason:'commentsDisabled'}]}},403);
      return json({items:replies[parent]});}
    return null;});
  const result=await f.sync();
  assert.equal(replyCount(f,ok),7,'the healthy thread on the same page is read to the end');
  assert.equal(replyCount(f,gone),5);assert.equal(replyCount(f,off),5);assert.ok(replyKey(f,gone)&&replyKey(f,off),'the parents seen on the page are still saved');
  assert.ok(result.warnings.some(w=>w.includes('삭제')));assert.ok(result.warnings.some(w=>w.includes('꺼져')));
  assert.deepEqual(cursorsOf(f),[],'a deleted or closed thread never waits as a reply cursor');
  assert.notEqual(replyKey(f,gone).externalReplyEvidence?.complete,true);
});

test('GA3: a burst of 101 new comments while history is pending leaves a gap cursor and the next run saves the 101st',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');const news=ytNews(f,101);let oldPages=0;
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));oldPages++;return json({items:[ytThread(f,'UgxOLDpage'+String(n).padStart(6,'0'),{video:YT_VIDEO2})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    return json(pagedItems(news,url,'p-'));});
  const first=await f.sync();
  const last=news[100].snippet.topLevelComment.id;
  assert.ok(replyKey(f,news[99].snippet.topLevelComment.id),'the first 100 are saved');assert.ok(!replyKey(f,last),'the 101st did not fit the recent share');
  assert.equal(first.coverage.recentStatus,'limited');assert.ok(first.coverage.partialReasons.includes('recent-catchup-pending'));
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup.map(({token,skip})=>({token,skip})),[{token:'p-100',skip:[]}]);assert.ok(oldPages>0,'history still gets its share');
  f.advance(60000);const second=await f.sync();
  assert.ok(replyKey(f,last),'the 101st comment is saved on the next run');
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);
  assert.equal(second.coverage.recentStatus,'complete');assert.ok(!second.coverage.partialReasons.includes('recent-catchup-pending'));
});

test('GA3: an expired gap cursor is dropped alone with a warning and malformed gaps are dropped on load',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token==='gap-expired')return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    if(token==='gap-later')return json({items:[ytThread(f,'UgxGAPfilled0001')]});
    if(token?.startsWith('old-page-'))return json({items:[ytThread(f,'UgxOLDgapcase01',{video:YT_VIDEO2})],nextPageToken:'old-page-0002'});
    if(token==='head-next')return json({items:[]});
    return json({items:[ytThread(f,'UgxHEADknown0001')],nextPageToken:'head-next'});});
  // The first run saves the head thread, so the next head pass is caught up at once and turns to the saved gaps.
  await f.sync();f.advance(60000);
  const settings=f.store.get('socialInboxConnections','yt');assert.equal(settings.progress.historyPending,true);
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,recentCatchup:[{token:'gap-expired',skip:[],beforeRevision:settings.progress.revision},{token:'gap-later',skip:[],beforeRevision:settings.progress.revision}]}});
  const result=await f.sync();assert.ok(result.warnings.some(w=>w.includes('틈')));
  assert.ok(replyKey(f,'UgxGAPfilled0001'),'the next gap is still filled');assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);
  const base={schema:1,platform:'youtube',binding:'b',revision:1,historyPending:true,historyPageToken:null,historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null};
  const loaded=loadYouTubeProgress({...base,recentCatchup:[{token:'ok-token',skip:[],beforeRevision:1},{token:'bad token',skip:[],beforeRevision:1},{token:null,skip:['bad id!'],beforeRevision:1},{token:null,skip:['UgxSKIPokay0001'],beforeRevision:1},...Array.from({length:6},(_,i)=>({token:'more-'+i,skip:[],beforeRevision:1}))]},'b');
  assert.deepEqual(loaded.recentCatchup.map(g=>g.token),['ok-token',null,'more-0','more-1','more-2']);assert.equal(loaded.resetReason,null);
  assert.deepEqual(loadYouTubeProgress({...base},'b').recentCatchup,[]);
});

test('GA5: a video read by a reply tail and again by the newest pages costs one post, so history still gets the second',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxPOSTonce00001',replies=ytReplies(f,top,7),old='UgxPOSTold000001';
  const list=[ytThread(f,top,{total:7,replies:replies.slice(0,5)}),ytThread(f,old,{video:YT_VIDEO2})];
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json(pagedItems(list,url,'t-'));
    if(url.pathname==='/youtube/v3/comments')return json({items:replies});
    return null;});
  await f.sync({maxPosts:2,maxComments:5});
  assert.ok(!replyKey(f,old),'the older video waits for history');assert.equal(f.store.get('socialInboxConnections','yt').progress.historyPending,true);assert.deepEqual(cursorsOf(f).map(c=>c.parentId),[top]);
  f.advance(60000);const second=await f.sync({maxPosts:2,maxComments:5});
  assert.ok(replyKey(f,old),'history reads the older video in the same run');assert.equal(second.coverage.postsChecked,2,'two distinct videos');
  assert.ok(!second.coverage.partialReasons.includes('recent-post-limit'));
});

test('GA6: a reply tail that finds an older own reply keeps the newer proven reply as the latest',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxLATESTkeep001';
  const base=ytReplies(f,top,205);base[204]=f.comment(top+'.r00000205',YT_CHANNEL,'답글 205',{parentId:top,publishedAt:'2026-12-06T22:00:00.000Z'});
  await longThreadFirstRun(f,top,base);
  let parent=replyKey(f,top);assert.equal(parent.externalReplyEvidence.latestReplyExternalId,top+'.r00000205');
  const older=f.comment(top+'.r00000150x',YT_CHANNEL,'늦게 보인 답글',{parentId:top,publishedAt:'2026-12-06T21:55:00.000Z'}),all=[...base.slice(0,150),older,...base.slice(150)];
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,'UgxLATESTother01',{video:YT_VIDEO2})]});
    if(url.pathname==='/youtube/v3/comments')return json(pagedItems(all,url,'rp-'));
    return null;});
  await f.sync({maxComments:200});
  parent=replyKey(f,top);assert.ok(replyKey(f,older.id),'the older own reply is saved');assert.equal(parent.externalReplyEvidence.replyCount,2);
  assert.equal(parent.externalReplyEvidence.latestReplyExternalId,top+'.r00000205','22:00 stays the latest');assert.equal(parent.externalReplyEvidence.latestReplyAt,'2026-12-06T22:00:00.000Z');
});

// ───────── 2026-12-07 v3-r1 review (GA2, GA6, GA7): a full cursor queue, same-total reply swaps, gaps on visited videos, expired gaps ─────────
test('GA2 (v3-r1): a part-read 320-reply tail keeps its place when request-limited history threads meet a full cursor queue, and is read to the end',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxQUEUEkeep0001',all=ytReplies(f,top,320);
  const history=Array.from({length:25},(_,i)=>{const id='UgxHISTqueue'+String(i+1).padStart(4,'0'),replies=ytReplies(f,id,6);return {id,replies,thread:ytThread(f,id,{total:6,replies:replies.slice(0,5)})};});
  const replyFor=url=>{const parent=url.searchParams.get('parentId');return parent===top?json(pagedItems(all,url,'rp-')):json({items:history.find(x=>x.id===parent).replies});};
  await longThreadFirstRun(f,top,all);assert.equal(replyCount(f,top),199);
  keepHistoryPending(f,'old-page-0001');
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json(url.searchParams.get('pageToken')==='old-page-0001'?{items:history.map(x=>x.thread)}:{items:[]});
    if(url.pathname==='/youtube/v3/comments')return replyFor(url);
    return null;});
  const second=await f.sync({maxComments:200});
  assert.equal(replyCount(f,top),249,'the tail read 50 more inside its share');
  assert.ok(history.some(x=>replyCount(f,x.id)<6),'some history threads hit the request limit');
  const queue=cursorsOf(f);assert.equal(queue.length,5);
  assert.equal(queue[0].parentId,top,'the part-read tail is never pushed out by newer cursors');assert.ok(queue[0].pageToken,'it keeps its page position');
  assert.ok(second.warnings.some(w=>w.includes('남은 답글을 이어 읽을 댓글이 이미 많아')));
  for(let run=0;run<8&&replyCount(f,top)<320;run++){f.advance(60000);await f.sync({maxComments:200});assert.equal(cursorsOf(f)[0]?.parentId===top||replyCount(f,top)===320,true);}
  assert.equal(replyCount(f,top),320,'the remaining 71 replies are all saved');assert.ok(!cursorsOf(f).some(c=>c.parentId===top));
});

test('GA6 (v3-r1): a request-limited thread whose saved row count equals the total still queues, so a reply swapped in (1 deleted, 1 added) is read next run',async t=>{
  const f=youtubeFixture(t);f.enable();
  const threads=Array.from({length:20},(_,i)=>{const top='UgxSWAPreply'+String(i+1).padStart(4,'0'),replies=ytReplies(f,top,6);return {top,replies,thread:ytThread(f,top,{total:6,replies:replies.slice(0,5)})};});
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:threads.map(x=>x.thread)});
    if(url.pathname==='/youtube/v3/comments')return json({items:threads.find(x=>x.top===url.searchParams.get('parentId')).replies});
    return null;});
  await f.sync();
  const swapped=threads[17];assert.equal(replyCount(f,swapped.top),6,'thread 18 was read to the end in the first run');assert.ok(!cursorsOf(f).some(c=>c.parentId===swapped.top));
  // On YouTube reply 1 is deleted and a new reply 7 arrives: the total stays 6 and the channel still holds 6 rows.
  const added=f.comment(swapped.top+'.r00000007',f.viewer,'새 답글',{parentId:swapped.top});
  swapped.replies=[...swapped.replies.slice(1),added];swapped.thread=ytThread(f,swapped.top,{total:6,replies:swapped.replies.slice(0,5)});
  f.advance(60000);await f.sync();
  assert.ok(!replyKey(f,added.id),'the newest pass ran out of requests before thread 18');
  assert.ok(cursorsOf(f).some(c=>c.parentId===swapped.top),'thread 18 waits as a cursor although its row count equals the total');
  f.advance(60000);await f.sync();
  assert.ok(replyKey(f,added.id),'the swapped-in reply is collected on the next run');
});

test('GA7a (v3-r1): with maxPosts 2 the 101st comment of a burst on an already visited video is filled from the gap cursor',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');const news=ytNews(f,101);
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxOLDvisit'+String(n).padStart(5,'0'),{video:YT_VIDEO2})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    return json(pagedItems(news,url,'p-'));});
  await f.sync({maxPosts:2});const last=news[100].snippet.topLevelComment.id;
  assert.ok(!replyKey(f,last));assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup.map(({token,skip})=>({token,skip})),[{token:'p-100',skip:[]}]);
  f.advance(60000);const second=await f.sync({maxPosts:2});
  assert.ok(replyKey(f,last),'the 101st comment on the visited video is saved without a new post slot');
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);assert.equal(second.coverage.recentStatus,'complete');
  assert.ok(second.coverage.postsChecked<=2);
});

test('GA7b (v3-r1) + GPT-GA5/GB8 + GA8 (r2): a gap cursor refused with 400 invalidPageToken restarts history from the newest page, which recovers the gap and stays limited until history reaches the oldest page',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');let hidden=false,historyEnds=false;const missed='UgxGAPmissed0001';
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token==='gap-expired')return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxOLDexpired'+String(n).padStart(4,'0'),{video:YT_VIDEO2})],...(historyEnds?{}:{nextPageToken:'old-page-'+String(n+1).padStart(4,'0')})});}
    if(token==='head-next')return json({items:hidden?[ytThread(f,missed)]:[],nextPageToken:'old-page-0001'});
    return json({items:[ytThread(f,'UgxHEADexpired1')],nextPageToken:'head-next'});});
  await f.sync();f.advance(60000);
  // The gap the expired cursor covered really holds a comment.
  hidden=true;const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,recentCatchup:[{token:'gap-expired',skip:[],beforeRevision:settings.progress.revision}]}});
  const result=await f.sync();let progress=f.store.get('socialInboxConnections','yt').progress;
  assert.ok(result.warnings.some(w=>w.includes('틈')));assert.deepEqual(progress.recentCatchup,[]);
  assert.ok(replyKey(f,missed),'history restarted from the newest page reads the lost gap again');
  assert.equal(progress.historyPending,true);assert.ok(progress.historyPageToken?.startsWith('old-page-'),'history is part-way, past the lost gap');
  assert.equal(result.coverage.recentStatus,'limited','limited until history reaches the oldest page');assert.ok(result.coverage.partialReasons.includes('cursor-unavailable'));
  assert.ok(result.coverage.partialReasons.includes('recent-gap-lost'));assert.equal(progress.recentGapLost,true,'the lost gap is saved');
  assert.equal(result.coverage.progress.recentGapLost,true);
  // GA5: a run that only reaches the first known thread and a history read still part-way stay limited.
  f.advance(60000);const next=await f.sync();
  assert.equal(next.coverage.recentStatus,'limited');assert.ok(next.coverage.partialReasons.includes('recent-gap-lost'));assert.equal(f.store.get('socialInboxConnections','yt').progress.historyPending,true);
  // History reaches the oldest page: everything from the newest page down was read, so the lost gap is cleared in that run.
  historyEnds=true;f.advance(60000);const full=await f.sync();progress=f.store.get('socialInboxConnections','yt').progress;
  assert.equal(progress.historyPending,false);assert.equal(progress.recentGapLost,false);
  assert.equal(full.coverage.recentStatus,'complete');assert.ok(!full.coverage.partialReasons.includes('recent-gap-lost'));
});

// ───────── 2026-12-07 GPT 6.2 cross review (GA2~GA5, GB5, GB8) ─────────
test('GPT-GA2: 24 threads of 6 replies with maxComments 200 and maxPosts 2 never starve the 24th thread behind a full cursor queue',async t=>{
  const f=youtubeFixture(t);f.enable();
  const threads=Array.from({length:24},(_,i)=>{const top='UgxSTARVEthr'+String(i+1).padStart(4,'0'),replies=ytReplies(f,top,6);return {top,replies,thread:ytThread(f,top,{total:6,replies:replies.slice(0,5)})};});
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:threads.map(x=>x.thread)});
    if(url.pathname==='/youtube/v3/comments')return json({items:threads.find(x=>x.top===url.searchParams.get('parentId')).replies});
    return null;});
  await f.sync({maxComments:200,maxPosts:2});
  assert.equal(replyCount(f,threads[23].top),5,'run 1: the 24th thread has only its embedded replies');
  assert.deepEqual(cursorsOf(f).map(c=>c.parentId),threads.slice(18,23).map(x=>x.top),'run 1: threads 19~23 fill the 5-cursor queue and the 24th is skipped');
  for(let run=0;run<2;run++){f.advance(60000);await f.sync({maxComments:200,maxPosts:2});}
  assert.equal(replyCount(f,threads[23].top),6,'the 6th reply of the 24th thread is saved');
  assert.ok(replyKey(f,threads[23].replies[5].id));assert.equal(replyKey(f,threads[23].top).externalReplyEvidence?.complete??true,true);
  for(const x of threads)assert.equal(replyCount(f,x.top),6,x.top+': every reply is kept');
  assert.ok(replyKey(f,threads[23].top).replyScannedAt,'a full reply read is recorded on the parent');
});

test('GPT-GA3: a reply tail read from the first page to the end drops a deleted own reply and its proof',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxTAILdelete001';
  let replies=ytReplies(f,top,6,{own:[1]});const own=replies[0].id;
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:6,replies:replies.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments')return json({items:replies});
    return null;});
  await f.sync({maxComments:6});
  assert.equal(replyKey(f,own).metaAccountReply.confirmed,true);assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,1);
  assert.deepEqual(cursorsOf(f).map(c=>[c.parentId,c.pageToken,c.seenIds.length]),[[top,null,0]],'the unread 6th reply waits from the first page');
  // On YouTube the own reply is deleted and another viewer replies: the total stays 6.
  replies=[...replies.slice(1),f.comment(top+'.r00000007',f.viewer,'새 답글',{parentId:top})];f.advance(60000);
  await f.sync({maxPosts:1});
  assert.ok(replyKey(f,top+'.r00000007'),'the tail saves the new reply');assert.deepEqual(cursorsOf(f),[]);
  const deleted=replyKey(f,own),parent=replyKey(f,top);
  assert.equal(deleted.metaAccountReply.confirmed,false);assert.equal(deleted.metaAccountReply.deleted,true);
  assert.equal(parent.externalReplyEvidence.replyCount,0);assert.equal(parent.externalReplyEvidence.complete,true);assert.deepEqual(parent.metaReplyProofIds,[]);
});

test('GPT-GA4: a 51-comment burst with one reply each fills its gap on the next run instead of re-reading 50 known threads',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');
  const news=Array.from({length:51},(_,i)=>{const top='UgxBURSTone'+String(i+1).padStart(5,'0');return ytThread(f,top,{total:1,replies:ytReplies(f,top,1)});});
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxOLDburst'+String(n).padStart(5,'0'),{video:YT_VIDEO2})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    return json(pagedItems(news,url,'p-'));});
  const first=await f.sync({maxComments:200});const last=news[50].snippet.topLevelComment.id;
  assert.ok(replyKey(f,news[49].snippet.topLevelComment.id));assert.ok(!replyKey(f,last),'the 51st does not fit the 100 recent share');
  assert.equal(first.coverage.recentStatus,'limited');assert.equal(f.store.get('socialInboxConnections','yt').progress.recentCatchup.length,1);
  f.advance(60000);const second=await f.sync({maxComments:200});
  assert.ok(replyKey(f,last),'the 51st comment is saved');assert.equal(replyCount(f,last),1,'with its reply');
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);assert.equal(second.coverage.recentStatus,'complete');
});

test('GPT-GB5: a YouTube daily quota error at 23:30 PST blocks collection only until 00:05 PT',async t=>{
  const f=youtubeFixture(t);f.enable();f.store.setSecret('channel:yt',{...f.credentials,expiresAt:'2027-12-31T00:00:00.000Z'});
  f.advance(Date.parse('2026-12-08T07:30:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({error:{code:403,errors:[{reason:'dailyLimitExceeded'}]}},403):null);
  await assert.rejects(f.sync(),error=>error.code==='RATE_LIMIT'&&error.nextRetryAt==='2026-12-08T08:05:00.000Z');
  assert.equal(f.store.get('socialInboxRequests','yt').retryAt,Date.parse('2026-12-08T08:05:00.000Z'),'not 05:30 PT the next morning');
  f.advance(36*60000);f.setHandler(null);const again=await f.sync();assert.equal(again.status,'scanned','collection runs again right after the Pacific reset');
});

// ───────── 2026-12-07 r2 review (GA1, GA2, GA3, GA7, GA8) ─────────
test('GA1 (r2): a video skipped by maxPosts before a known thread keeps the page as a gap, so the skipped video is read next run',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');let burst=false;
  const known='UgxKNOWNhead0001',a='UgxNEWvideoA0001',b='UgxNEWvideoB0001',VIDEO3='zyxwvutsrqp';
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token==='gap-waiting')return json({items:[]});
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxOLDga1page'+String(n).padStart(4,'0'),{video:VIDEO3})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    return json({items:burst?[ytThread(f,a,{video:YT_VIDEO}),ytThread(f,b,{video:YT_VIDEO2}),ytThread(f,known,{video:YT_VIDEO})]:[ytThread(f,known)]});});
  await f.sync({maxPosts:2,maxComments:200});assert.ok(replyKey(f,known));f.advance(60000);
  const settings=f.store.get('socialInboxConnections','yt');assert.equal(settings.progress.historyPending,true);
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,recentCatchup:[{token:'gap-waiting',skip:[],beforeRevision:settings.progress.revision}]}});
  // Page 1: [video A new, video B new, known]; the recent share has one new video, so B is skipped before the known thread.
  burst=true;const first=await f.sync({maxPosts:2,maxComments:200});
  assert.ok(replyKey(f,a));assert.ok(!replyKey(f,b),'video B is over the recent post share');
  assert.equal(first.coverage.recentStatus,'limited','B is missing, so the newest comments are not complete');
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup.map(({token,skip})=>({token,skip}))[0],{token:null,skip:[a]},'the page where B was skipped waits as a gap');
  f.advance(60000);const second=await f.sync({maxPosts:2,maxComments:200});
  assert.ok(replyKey(f,b),'video B is collected on the next run');
  assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);assert.equal(second.coverage.recentStatus,'complete');
});

function tailThread(f,top,initial){
  const state={replies:initial};
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:6,replies:state.replies.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments')return json({items:state.replies});
    return null;});
  return state;
}
test('GA2 (r2): a reply tail that lists every reply again with the channel reply’s author id missing keeps that reply as proof',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxNOAUTHtail001',state=tailThread(f,top,ytReplies(f,top,6,{own:[1]})),own=state.replies[0].id;
  await f.sync({maxComments:6});
  assert.equal(replyKey(f,own).metaAccountReply.confirmed,true);assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,1);assert.equal(cursorsOf(f).length,1);
  // The channel reply keeps its id, but YouTube now omits its authorChannelId.
  const anonymous=structuredClone(state.replies[0]);delete anonymous.snippet.authorChannelId;state.replies=[anonymous,...state.replies.slice(1)];f.advance(60000);
  await f.sync({maxPosts:1});
  assert.deepEqual(cursorsOf(f),[],'the tail listed the thread to the end');assert.equal(replyCount(f,top),6);
  const child=replyKey(f,own),parent=replyKey(f,top),channel=f.store.get('channels','yt');
  assert.equal(child.metaAccountReply.confirmed,true);assert.notEqual(child.metaAccountReply.deleted,true);
  assert.equal(parent.externalReplyEvidence.replyCount,1);assert.deepEqual(parent.metaReplyProofIds,[own]);
  assert.equal(parent.externalReplyEvidence.complete,false,'an unreadable author id is not complete proof');
  assert.equal(inboxReplyState(parent,channel).alreadyAnswered,true);assert.ok(parent.replyScannedAt);
});

test('GA2 (r2): the newest pass reading a full reply list with a missing author id keeps the still-listed proof and drops a deleted one',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxNOAUTHpass001';
  let replies=ytReplies(f,top,7,{own:[1,2]});const [kept,gone]=replies.map(r=>r.id);
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:replies.length,replies:replies.slice(0,5)})]});
    if(url.pathname==='/youtube/v3/comments')return json({items:replies});
    return null;});
  await f.sync();assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,2);assert.equal(replyKey(f,top).externalReplyEvidence.complete,true);
  // Own reply 2 is deleted; own reply 1 is still listed without its author id.
  const anonymous=structuredClone(replies[0]);delete anonymous.snippet.authorChannelId;replies=[anonymous,...replies.slice(2)];f.advance(60000);
  await f.sync();
  const parent=replyKey(f,top);assert.deepEqual(parent.metaReplyProofIds,[kept]);assert.equal(parent.externalReplyEvidence.replyCount,1);assert.equal(parent.externalReplyEvidence.complete,false);
  assert.equal(replyKey(f,kept).metaAccountReply.confirmed,true);
  assert.equal(replyKey(f,gone).metaAccountReply.confirmed,false);assert.equal(replyKey(f,gone).metaAccountReply.deleted,true);
  assert.deepEqual(cursorsOf(f),[],'a fully listed thread does not wait as a reply cursor');
});

test('GA7 (r2): with maxComments 6 kept, a reply tail listed over several runs from the first page drops a deleted own reply',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxMULTIrun00001',state=tailThread(f,top,ytReplies(f,top,6,{own:[1]})),own=state.replies[0].id;
  await f.sync({maxComments:6});
  assert.equal(replyKey(f,own).metaAccountReply.confirmed,true);assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,1);
  // On YouTube the own reply is deleted and another viewer replies: the total stays 6.
  const added=f.comment(top+'.r00000007',f.viewer,'새 답글',{parentId:top});state.replies=[...state.replies.slice(1),added];
  f.advance(60000);await f.sync({maxComments:6});
  const part=cursorsOf(f).find(c=>c.parentId===top);assert.ok(part&&part.seenIds.length>0,'run 2 stops part-way through the first page');
  assert.deepEqual(Object.keys(part).sort(),['pageToken','parentId','seenIds','videoId'],'a cursor only keeps where to resume');
  for(let run=0;run<2;run++){f.advance(60000);await f.sync({maxComments:6});}
  assert.ok(replyKey(f,added.id),'the new reply is saved');
  const deleted=replyKey(f,own),parent=replyKey(f,top),channel=f.store.get('channels','yt');
  assert.equal(deleted.metaAccountReply.confirmed,false);assert.equal(deleted.metaAccountReply.deleted,true);
  assert.equal(parent.externalReplyEvidence.replyCount,0);assert.deepEqual(parent.metaReplyProofIds,[]);
  assert.equal(inboxReplyState(parent,channel).alreadyAnswered,false);
});

test('GA2/GA7 (r2) + GA4/GA6 (r4): a reply cursor loads as a plain resume place, dropping any full listing an older release kept',()=>{
  const base={schema:1,platform:'youtube',binding:'b',revision:3,historyPending:false,historyPageToken:null,historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null};
  const plain={parentId:'UgxCYCLEparent01',videoId:YT_VIDEO,pageToken:'rp-100',seenIds:[]};
  const cursor={...plain,fromStart:true,fullOwnIds:['UgxCYCLEparent01.r1'],fullListedIds:['UgxCYCLEparent01.r1','UgxCYCLEparent01.r2'],fullUnverified:true,fullOverflow:false,fullStartedAt:'2026-12-07T00:00:00.000Z'};
  assert.deepEqual(loadYouTubeProgress({...base,replyCursors:[cursor]},'b').replyCursors,[plain]);
  assert.deepEqual(loadYouTubeProgress({...base,replyCursors:[{...cursor,fullListedIds:['bad id!']}]},'b').replyCursors,[plain],'a malformed listing is dropped with the rest and the cursor itself is kept');
});

test('GA8 + GA3 (r2): an expired gap cursor over 402 saved and 101 new comments restarts history, which saves all 503 and clears the lost gap',async t=>{
  const f=youtubeFixture(t);f.enable();
  const olds=ytNews(f,402,{prefix:'UgxOLDcmt'}),news=ytNews(f,101,{prefix:'UgxNEWcmt'});
  let list=olds,prefix='a';const expired=new Set();
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token&&expired.has(token))return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    const size=Number(url.searchParams.get('maxResults'))||20,start=token?Number(token.slice(2)):0;
    return json({items:list.slice(start,start+size),...(start+size<list.length?{nextPageToken:prefix+'-'+(start+size)}:{})});});
  const progressOf=()=>f.store.get('socialInboxConnections','yt').progress,tops=()=>f.store.all('socialInbox').filter(r=>!r.parentExternalId).length;
  await f.sync({maxComments:200});assert.equal(progressOf().historyPending,true);
  // 101 new comments arrive while history is pending: the newest pass fills its 100 share and leaves a gap.
  list=[...news,...olds];f.advance(60000);
  const burst=await f.sync({maxComments:200});const last=news[100].snippet.topLevelComment.id;
  assert.ok(!replyKey(f,last));assert.deepEqual(progressOf().recentCatchup.map(({token,skip})=>({token,skip})),[{token:'a-100',skip:[]}]);assert.equal(burst.coverage.recentStatus,'limited');
  // The gap cursor expires (400 invalidPageToken) before it is read.
  expired.add('a-100');prefix='b';f.advance(60000);
  const lost=await f.sync({maxComments:200});
  assert.ok(lost.warnings.some(w=>w.includes('틈')));assert.equal(progressOf().recentGapLost,true);assert.deepEqual(progressOf().recentCatchup,[]);
  assert.ok(replyKey(f,last),'history restarted from the newest page saves the comment in the lost gap');
  assert.equal(lost.coverage.recentStatus,'limited');assert.ok(lost.coverage.partialReasons.includes('recent-gap-lost'));
  let final=lost;
  for(let run=0;run<8&&progressOf().historyPending;run++){
    f.advance(60000);final=await f.sync({maxComments:200});assert.ok(final.coverage.commentsReceived<=200);
    if(progressOf().historyPending)assert.equal(final.coverage.recentStatus,'limited','limited while history is still part-way');
  }
  assert.equal(progressOf().historyPending,false);assert.equal(tops(),503,'all 503 comments are saved');
  assert.equal(progressOf().recentGapLost,false);assert.equal(final.coverage.recentStatus,'complete');assert.ok(!final.coverage.partialReasons.includes('recent-gap-lost'));
});

// ───────── 2026-12-08 r3 review (GA1~GA7): hidden capped replies, part-read pages, latest proof, gap anchors, full sweeps ─────────
const ytLongThread=(f,top,state)=>f.setHandler(url=>{
  if(url.pathname==='/youtube/v3/commentThreads')return json({items:[ytThread(f,top,{total:state.replies.length,replies:state.replies.slice(0,5)})]});
  if(url.pathname==='/youtube/v3/comments')return json({items:state.replies});
  return null;});
const gapsOf=f=>f.store.get('socialInboxConnections','yt').progress.recentCatchup;


test('GA1 (r3): an own reply cut by maxComments but listed as heldForReview stops proving the answer',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxHELDreview001',state={replies:ytReplies(f,top,7,{own:[7]})},own=state.replies[6].id;ytLongThread(f,top,state);
  await f.sync();const channel=f.store.get('channels','yt');
  assert.equal(replyKey(f,own).metaAccountReply.confirmed,true);assert.equal(inboxReplyState(replyKey(f,top),channel).alreadyAnswered,true);
  // The first reply loses its author id and the public 7th channel reply is now held for review.
  const anonymous=structuredClone(state.replies[0]);delete anonymous.snippet.authorChannelId;
  const held=structuredClone(state.replies[6]);held.snippet.moderationStatus='heldForReview';
  state.replies=[anonymous,...state.replies.slice(1,6),held];f.advance(60000);
  await f.sync({maxComments:7});
  const child=replyKey(f,own),parent=replyKey(f,top);
  assert.equal(child.metaAccountReply.confirmed,false);assert.equal(child.metaAccountReply.hidden,true,'the held reply row is marked hidden although maxComments cut it');
  assert.ok(!(parent.metaReplyProofIds||[]).includes(own));
  assert.equal(inboxReplyState(parent,channel).alreadyAnswered,false);
});

test('GA2 (r3): an own reply seen only on a page a tail cut part-way is never kept as proof after it is deleted',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxCUTpage000001',state=tailThread(f,top,ytReplies(f,top,6,{own:[6]})),own=state.replies[5].id;
  await f.sync({maxComments:6});
  assert.ok(!replyKey(f,own),'run 1 saves only the 5 embedded replies');assert.deepEqual(cursorsOf(f).map(c=>[c.parentId,c.pageToken]),[[top,null]]);
  f.advance(60000);await f.sync({maxComments:6});
  const part=cursorsOf(f).find(c=>c.parentId===top);assert.ok(part.seenIds.length>0&&part.seenIds.length<6,'run 2 stops part-way through the first page');
  assert.ok(!replyKey(f,own),'the own 6th reply is still unsaved');
  // Before the next run the unsaved own reply is deleted and a viewer replies.
  const added=f.comment(top+'.r00000007',f.viewer,'새 답글',{parentId:top});state.replies=[...state.replies.slice(0,5),added];
  f.advance(60000);await f.sync({maxComments:6});
  assert.ok(replyKey(f,added.id));assert.ok(!replyKey(f,own));
  const parent=replyKey(f,top);
  assert.ok(!(parent.externalReplyEvidence?.replyIds||[]).includes(own));assert.ok(!(parent.metaReplyProofIds||[]).includes(own));
  assert.equal(parent.externalReplyEvidence?.replyCount??0,0);
  assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,false);
});

test('GA3 (r3): a lost gap carried over without a full-sweep mark restarts history from the newest page instead of ending on an older cursor',async t=>{
  const f=youtubeFixture(t);f.enable();let stage='first';const head='UgxGA3head000001',missed='UgxGA3missed0001',old='UgxGA3oldest0001',VIDEO3='zyxwvutsrqp',tokens=[];
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');if(stage!=='first')tokens.push(token);
    if(stage==='first')return json({items:[ytThread(f,head)]});
    if(token==='gap-empty')return json({items:[]});
    if(token==='mid-1')return json({items:[ytThread(f,missed,{video:YT_VIDEO2})],nextPageToken:'older-token'});
    if(token==='older-token')return json({items:[ytThread(f,old,{video:VIDEO3})]});
    return json({items:[ytThread(f,head)],nextPageToken:'mid-1'});});
  await f.sync();assert.ok(replyKey(f,head));
  // Progress saved by the previous release: a lost gap and a history cursor older than the lost gap, no full-sweep mark.
  const settings=f.store.get('socialInboxConnections','yt'),{historyFullSweep:_mark,...older}=settings.progress;
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...older,recentGapLost:true,historyPending:true,historyPageToken:'older-token',historySkipIds:[],historyCompletedAt:null,recentCatchup:[{token:'gap-empty',skip:[]}]}});
  stage='lost';let result,progress;
  for(let run=0;run<6;run++){
    f.advance(60000);result=await f.sync({maxPosts:2});progress=f.store.get('socialInboxConnections','yt').progress;
    if(!replyKey(f,missed)||progress.historyPending)assert.equal(result.coverage.recentStatus,'limited','limited until the lost gap is read again and history reaches the oldest page');
    if(result.coverage.recentStatus==='complete')break;
  }
  assert.ok(tokens.includes('mid-1'),'history restarted from the newest page');assert.ok(replyKey(f,missed),'the comment in the lost gap is collected');assert.ok(replyKey(f,old));
  assert.equal(progress.recentGapLost,false);assert.equal(progress.historyPending,false);assert.equal(result.coverage.recentStatus,'complete');
});

test('GA4 (r3): a comment newer than a waiting gap, saved by the newest pass, does not close that gap before the skipped video is read',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');let page='known';
  const known='UgxGA4known00001',a='UgxGA4videoA0001',b='UgxGA4videoB0001',c='UgxGA4videoC0001',VIDEO3='zyxwvutsrqp',VIDEO4='Cvideo12345';
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token==='gap-waiting')return json({items:[]});
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxOLDga4page'+String(n).padStart(4,'0'),{video:VIDEO3})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    const threads={known:[ytThread(f,known)],burst:[ytThread(f,a),ytThread(f,b,{video:YT_VIDEO2}),ytThread(f,known)],newer:[ytThread(f,c,{video:VIDEO4}),ytThread(f,a),ytThread(f,b,{video:YT_VIDEO2}),ytThread(f,known)]};
    return json({items:threads[page]});});
  await f.sync({maxPosts:2,maxComments:200});assert.ok(replyKey(f,known));f.advance(60000);
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,recentCatchup:[{token:'gap-waiting',skip:[],beforeRevision:settings.progress.revision}]}});
  page='burst';const burst=await f.sync({maxPosts:2,maxComments:200});
  assert.ok(replyKey(f,a));assert.ok(!replyKey(f,b));assert.equal(burst.coverage.recentStatus,'limited');
  const gap=gapsOf(f)[0];assert.deepEqual([gap.token,gap.skip],[null,[a]]);
  // C, newer than A, arrives: the newest pass saves C and stops at A; C must not count as the known thread that closes the gap.
  page='newer';let result;
  for(let run=0;run<4;run++){
    f.advance(60000);result=await f.sync({maxPosts:2,maxComments:200});
    if(!replyKey(f,b))assert.equal(result.coverage.recentStatus,'limited','limited while video B is still missing');
    if(result.coverage.recentStatus==='complete')break;
  }
  assert.ok(replyKey(f,c));assert.ok(replyKey(f,b),'video B is collected before the gap closes');
  assert.deepEqual(gapsOf(f),[]);assert.equal(result.coverage.recentStatus,'complete');
  assert.ok(Number.isSafeInteger(gap.beforeRevision),'the gap kept the progress revision from before it opened');
});

test('GA5 (r3): with the newest own reply deleted and the older one listed without an author id, the older one stays the latest proof',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxLATESTkeep001',state={replies:ytReplies(f,top,7,{own:[1,2]})};ytLongThread(f,top,state);
  state.replies[0].snippet.publishedAt='2026-12-06T10:00:00.000Z';state.replies[1].snippet.publishedAt='2026-12-06T11:00:00.000Z';
  const [older,newer]=state.replies.map(r=>r.id);
  await f.sync();assert.equal(replyKey(f,top).externalReplyEvidence.latestReplyExternalId,newer);
  const anonymous=structuredClone(state.replies[0]);delete anonymous.snippet.authorChannelId;state.replies=[anonymous,...state.replies.slice(2)];f.advance(60000);
  await f.sync();
  const parent=replyKey(f,top),channel=f.store.get('channels','yt');
  assert.equal(parent.externalReplyEvidence.replyCount,1);assert.equal(parent.externalReplyEvidence.latestReplyExternalId,older);
  assert.equal(parent.externalReplyEvidence.latestReplyAt,'2026-12-06T10:00:00.000Z');
  assert.equal(inboxReplyState(parent,channel).alreadyAnswered,true);
});

test('GA6 (r3): a history sweep from the newest to the oldest page clears a lost gap while another gap waits, so filling that gap completes at once',async t=>{
  const f=youtubeFixture(t);f.enable();const all=ytNews(f,505,{prefix:'UgxGA6cmt'}),w1='UgxGA6wait00001',w2='UgxGA6wait00002',VIDEO3='zyxwvutsrqp';
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token==='gap-expired')return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    if(token==='gap-wait')return json({items:[ytThread(f,w1,{video:YT_VIDEO2}),ytThread(f,w2,{video:VIDEO3})]});
    return json(pagedItems(all,url,'p-'));});
  const progressOf=()=>f.store.get('socialInboxConnections','yt').progress;
  await f.sync({maxComments:200});assert.equal(progressOf().historyPending,true);
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,recentCatchup:[{token:'gap-expired',skip:[],beforeRevision:settings.progress.revision},{token:'gap-wait',skip:[],beforeRevision:settings.progress.revision}]}});
  // One gap expires (history restarts from the newest page) and the other waits on the post limit.
  f.advance(60000);const swept=await f.sync({maxComments:1000,maxPosts:2});
  assert.ok(swept.warnings.some(w=>w.includes('틈')));assert.ok(replyKey(f,w1));assert.ok(!replyKey(f,w2),'w2 waits on the post limit');
  assert.ok(all.every(x=>replyKey(f,x.snippet.topLevelComment.id)),'history saved all 505');
  assert.equal(progressOf().historyPending,false);assert.equal(progressOf().recentGapLost,false,'the full sweep covered the lost gap');
  assert.equal(gapsOf(f).length,1);assert.equal(swept.coverage.recentStatus,'limited','the waiting gap still keeps the newest comments limited');
  let final;
  for(let run=0;run<4&&gapsOf(f).length;run++){f.advance(60000);final=await f.sync({maxComments:200,maxPosts:2});}
  assert.ok(replyKey(f,w2));assert.deepEqual(gapsOf(f),[]);
  assert.equal(final.coverage.recentStatus,'complete','complete as soon as the waiting gap is filled');
  assert.ok(!final.coverage.partialReasons.includes('recent-gap-lost'));assert.equal(progressOf().historyPending,true,'no second full history sweep was needed');
});

test('GA7 (r3): newest passes that only see a known embedded own reply do not block a multi-run tail from dropping a deleted one',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxTENreplies001',initial=ytReplies(f,top,10,{own:[1,2]}),[gone,kept]=initial.map(r=>r.id),state={replies:initial};ytLongThread(f,top,state);
  await f.sync({maxComments:6});
  assert.equal(replyKey(f,top).externalReplyEvidence.replyCount,2);assert.equal(replyKey(f,gone).metaAccountReply.confirmed,true);
  // One own reply is deleted and a viewer replies: the total stays 10.
  const added=f.comment(top+'.r00000011',f.viewer,'새 답글',{parentId:top});state.replies=[...initial.slice(1),added];
  for(let run=0;run<8;run++){f.advance(60000);await f.sync({maxComments:6});}
  assert.ok(replyKey(f,added.id));
  const deleted=replyKey(f,gone),parent=replyKey(f,top);
  assert.equal(deleted.metaAccountReply.confirmed,false);assert.equal(deleted.metaAccountReply.deleted,true);
  assert.equal(parent.externalReplyEvidence.replyCount,1);assert.deepEqual(parent.metaReplyProofIds,[kept]);
});

// ───────── 2026-12-08 Fable 5.2 design review (P1-1, P1-2, P1-3) ─────────
test('Fable P1-1 (r4): a reply tail read in one run over 3 pages whose middle page adds a new own reply finishes as complete and drops the deleted own reply',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxFABLEp11tail1',old=f.comment(top+'.OWNold00001',YT_CHANNEL,'예전 답글',{parentId:top});
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:[ytThread(f,top,{total:1,replies:[old]})]}):null);
  await f.sync();const proven=replyKey(f,top).externalReplyEvidence;assert.equal(proven.complete,true);assert.deepEqual(replyKey(f,top).metaReplyProofIds,[old.id]);
  // On YouTube the old own reply is deleted and the thread grows to 300 replies; a new own reply sits on page 2 of 3.
  f.advance(60000);const all=ytReplies(f,top,300,{own:[151]}),fresh=all[150].id;
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:[]});
    // Every page read takes a second, so each page starts later than the one before.
    if(url.pathname==='/youtube/v3/comments'){f.advance(1000);return json(pagedItems(all,url,'rp-'));}
    return null;});
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,replyCursors:[{parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:[]}]}});
  const listingStart=f.now();await f.sync({maxComments:1000});assert.deepEqual(cursorsOf(f),[]);
  const parent=replyKey(f,top),deleted=replyKey(f,old.id);
  assert.equal(parent.externalReplyEvidence.complete,true,'page 2 writes nothing on its own, so it cannot turn away its own read');
  assert.equal(parent.externalReplyEvidence.observedAt,listingStart);assert.equal(parent.metaReplyCompleteAt,listingStart);
  assert.deepEqual(parent.metaReplyProofIds,[fresh]);assert.ok(parent.replyScannedAt);
  assert.equal(deleted.metaAccountReply.confirmed,false);assert.equal(deleted.metaAccountReply.deleted,true);
  assert.equal(replyKey(f,fresh).metaAccountReply.confirmed,true);
});

test('Fable P1-2: configure() again keeps the progress revision, so a later gap still closes on a comment saved before it',async t=>{
  const f=youtubeFixture(t);f.enable();const olds=['UgxREVold000001','UgxREVold000002','UgxREVold000003'],beyond='UgxREVbeyond001';let list=[];
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxREVhist'+String(n).padStart(6,'0'),{video:YT_VIDEO2})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    return json(pagedItems(list,url,'p-'));});
  for(const id of olds){list=[ytThread(f,id),...list];await f.sync();f.advance(60000);}
  const revision=f.store.get('socialInboxConnections','yt').progress.revision;assert.ok(revision>0);
  f.enable();assert.deepEqual(f.store.get('socialInboxConnections','yt').progress,{revision},'only the revision survives a new configuration');
  // History is pending again under the new setting version; the saved progress revision carries over.
  const settings=f.store.get('socialInboxConnections','yt');
  f.store.put('socialInboxConnections','yt',{...settings,progress:{schema:1,platform:'youtube',binding:youtubeProgressBinding(f.store.get('channels','yt'),settings),revision:settings.progress?.revision??0,historyPending:true,historyPageToken:'old-page-0001',historySkipIds:[],historyCompletedAt:null,lastCheckpointAt:null,smallTurn:null}});
  const news=ytNews(f,101,{prefix:'UgxREVburst'});list=[...news,...list,ytThread(f,beyond)];
  await f.sync();const gap=f.store.get('socialInboxConnections','yt').progress.recentCatchup;
  assert.equal(gap.length,1);assert.ok(gap[0].beforeRevision>=revision,'the gap opens above the revision kept across configure()');
  const before=Math.max(...olds.map(id=>replyKey(f,id).firstSyncRevision));assert.ok(gap[0].beforeRevision>before,'rows saved before configure() lie below the gap');
  f.advance(60000);await f.sync();
  assert.ok(replyKey(f,news[100].snippet.topLevelComment.id),'the 101st comment fills the gap');assert.deepEqual(f.store.get('socialInboxConnections','yt').progress.recentCatchup,[]);
  assert.ok(!replyKey(f,beyond),'the gap closes on the first comment saved before configure() and reads nothing below it');
});

test('Fable P1-3: a sixth gap pushing out the oldest one marks it lost and a history sweep from the newest page recovers it',async t=>{
  const f=youtubeFixture(t);f.enable();const idOf=thread=>thread.snippet.topLevelComment.id;
  const olds=Array.from({length:30},(_,i)=>ytThread(f,'UgxP13old'+String(i+1).padStart(6,'0'))),heads=[];
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const all=[...heads,...olds];
    const size=Number(url.searchParams.get('maxResults'))||20,token=url.searchParams.get('pageToken'),start=token?all.findIndex(x=>idOf(x)===token.slice(3)):0;
    if(start<0)return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    return json({items:all.slice(start,start+size),...(all[start+size]?{nextPageToken:'at-'+idOf(all[start+size])}:{})});});
  pendingHistory(f,'at-'+idOf(olds[0]));const progressOf=()=>f.store.get('socialInboxConnections','yt').progress;
  // Every run 3 new comments arrive over a recent share of 2: each run leaves one more gap (its 3rd comment).
  let result;
  for(let run=1;run<=6;run++){
    heads.unshift(...[1,2,3].map(k=>ytThread(f,'UgxP13r'+run+'n'+k+'0000')));
    if(run===6)f.calls.length=0;result=await f.sync({maxComments:4});f.advance(60000);
    if(run<6){assert.equal(progressOf().recentCatchup.length,run);assert.equal(progressOf().recentGapLost,false);}
  }
  const lost='UgxP13r1n30000',progress=progressOf();assert.ok(!replyKey(f,lost),'the oldest gap was never filled');
  assert.equal(progress.recentCatchup.length,5);assert.ok(!progress.recentCatchup.some(gap=>gap.token==='at-'+lost),'the oldest gap was pushed out');
  assert.equal(progress.recentGapLost,true);assert.equal(progress.historyFullSweep,true);assert.equal(progress.historyPending,true);
  // loseGap() set historyPageToken to null, so this run's history read started again from the newest page (after the
  // newest pass's own request there). It passes over the 2 comments that pass saved and saves the 3rd (GA3 r4).
  const threadCalls=f.calls.map(c=>new URL(c.url)).filter(u=>u.pathname==='/youtube/v3/commentThreads');
  assert.equal(threadCalls.filter(u=>u.searchParams.get('pageToken')===null).length,2,'history restarted from the newest page');
  assert.ok(replyKey(f,'UgxP13r6n30000'),'history saved the 3rd comment the newest pass left');
  assert.ok(progress.historyPageToken!==null,'history moved on past the newest page');
  assert.equal(result.coverage.recentStatus,'limited');assert.ok(result.coverage.partialReasons.includes('recent-gap-lost'));assert.equal(result.coverage.progress.recentGapLost,true);
  assert.ok(result.warnings.some(w=>w.includes('가장 오래된 틈')));
  // The next run fills the 5 waiting gaps and the history sweep from the newest page reaches the oldest page.
  const full=await f.sync({maxComments:1000});
  assert.ok(replyKey(f,lost),'the pushed-out gap is recovered by the history sweep');
  assert.ok([...heads,...olds].every(thread=>replyKey(f,idOf(thread))),'every comment is saved');
  assert.deepEqual(progressOf().recentCatchup,[]);assert.equal(progressOf().recentGapLost,false);assert.equal(progressOf().historyFullSweep,false);
  assert.equal(full.coverage.recentStatus,'complete');assert.ok(!full.coverage.partialReasons.includes('recent-gap-lost'));
});
// ───────── 2026-12-08 GPT r4 review (GA1~GA6): one-run reply evidence, gaps without a lower edge, history starvation ─────────
const legacyListing=at=>({fromStart:true,fullOwnIds:[],fullListedIds:[],fullUnverified:false,fullOverflow:false,fullStartedAt:at});
// GA1: with history pending and only 15 requests, the reply tails used to take the whole newest share (channels 1 + tails 6 = 7)
// and the newest comments were never read. The tails now stop short of it, so the newest page is read and saved.
test('GA1: maxRequests 15 with history pending and a long reply tail still reads the newest comments at least once',async t=>{
  const f=youtubeFixture(t);f.enable();const top='UgxGA1tail15thr',all=ytReplies(f,top,650);await longThreadFirstRun(f,top,all);
  keepHistoryPending(f,'old-page-ga1');const seen=[];let replyReads=0;
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads'){const token=url.searchParams.get('pageToken');seen.push(token);return token==='old-page-ga1'?json({items:[ytThread(f,'UgxGA1history001',{video:YT_VIDEO2})]}):json({items:[ytThread(f,'UgxGA1newest0001')]});}
    // Reply pages of one reply each, so the tail could use every request it is allowed.
    if(url.pathname==='/youtube/v3/comments'){replyReads++;const token=url.searchParams.get('pageToken'),start=token?Number(token.slice(3)):0;return json({items:all.slice(start,start+1),...(start+1<all.length?{nextPageToken:'rp-'+(start+1)}:{})});}
    return null;});
  const before=f.calls.length,result=await f.sync({maxComments:200,maxRequests:15});
  assert.ok(seen.includes(null),'the newest page is read: '+JSON.stringify(seen));assert.ok(replyKey(f,'UgxGA1newest0001'),'the new comment is saved');
  assert.ok(replyReads>=1,'the reply tail still moves');assert.ok(replyReads<=5,'the tail leaves requests for the newest page: '+replyReads);
  assert.ok(f.calls.length-before<=15);assert.equal(result.status,'partial');
  assert.deepEqual(cursorsOf(f).map(c=>c.parentId),[top],'the long tail keeps its place for the next run');
});

const putReplyCursors=(f,replyCursors)=>{const settings=f.store.get('socialInboxConnections','yt');f.store.put('socialInboxConnections','yt',{...settings,progress:{...settings.progress,replyCursors}});};

test('GA1 (r4): an own reply a newest pass saves while a long tail is part-way records a new observedAt and is never removed by that tail',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxGA1r4tail0001',old=f.comment(top+'.OWNold00001',YT_CHANNEL,'예전 답글',{parentId:top});
  let threads=[ytThread(f,top,{total:1,replies:[old]})];
  const all=Array.from({length:300},(_,i)=>f.comment(top+'.r'+String(i+1).padStart(8,'0'),f.viewer,'답글 '+(i+1),{parentId:top}));
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:threads}):url.pathname==='/youtube/v3/comments'?json(pagedItems(all,url,'rp-')):null);
  await f.sync();const first=replyKey(f,top).externalReplyEvidence;assert.equal(first.complete,true);
  // Run A: the tail reads page 1 of 3 and stops on the comment limit; the newest pages show nothing new.
  threads=[];putReplyCursors(f,[{parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:[]}]);
  f.advance(60000);await f.sync({maxComments:200});assert.equal(cursorsOf(f)[0].pageToken,'rp-100');
  // Run B: the tail reads page 2 while a newest pass saves the channel's new public reply R (no total: a partial read).
  const reply=f.comment(top+'.OWNnewR0001',YT_CHANNEL,'새 답글',{parentId:top});threads=[ytThread(f,top,{total:null,replies:[reply]})];
  f.advance(60000);const runB=f.now();await f.sync({maxComments:200});
  const middle=replyKey(f,top);assert.deepEqual(middle.metaReplyProofIds,[old.id,reply.id].sort());
  assert.equal(middle.externalReplyEvidence.observedAt,runB,'the adding write records its own read time, not the earlier proof time');
  // Run C: the tail reads the last page. Begun two runs earlier, it never claims a full listing over R.
  threads=[];f.advance(60000);await f.sync({maxComments:200});assert.deepEqual(cursorsOf(f),[]);
  const parent=replyKey(f,top),saved=replyKey(f,reply.id);
  assert.equal(saved.metaAccountReply.confirmed,true);assert.notEqual(saved.metaAccountReply.deleted,true);
  assert.ok(parent.metaReplyProofIds.includes(reply.id));assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,true);
});

test('GA2 (r4): one tail read of 3 pages drops a deleted own reply even when page 2 finds another own reply held for review',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxGA2r4three001',a=f.comment(top+'.OWNaaaa0001',YT_CHANNEL,'A',{parentId:top}),b=f.comment(top+'.OWNbbbb0001',YT_CHANNEL,'B',{parentId:top});
  let threads=[ytThread(f,top,{total:2,replies:[a,b]})];
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:threads}):null);
  await f.sync();assert.deepEqual(replyKey(f,top).metaReplyProofIds,[a.id,b.id].sort());assert.equal(replyKey(f,b.id).metaAccountReply.confirmed,true);
  // On YouTube A is deleted, B is now held for review on page 2 of 3, and every page read takes a second.
  const held=structuredClone(b);held.snippet.moderationStatus='heldForReview';
  const all=Array.from({length:299},(_,i)=>f.comment(top+'.r'+String(i+1).padStart(8,'0'),f.viewer,'답글 '+(i+1),{parentId:top}));all.splice(150,0,held);
  threads=[];f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/commentThreads')return json({items:threads});
    if(url.pathname==='/youtube/v3/comments'){f.advance(1000);return json(pagedItems(all,url,'rp-'));}
    return null;});
  putReplyCursors(f,[{parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:[]}]);
  f.advance(60000);const start=f.now();await f.sync({maxComments:1000});assert.deepEqual(cursorsOf(f),[]);
  const parent=replyKey(f,top),gone=replyKey(f,a.id),hidden=replyKey(f,b.id);
  assert.equal(hidden.metaAccountReply.confirmed,false);assert.equal(hidden.metaAccountReply.hidden,true);
  assert.equal(gone.metaAccountReply.confirmed,false);assert.equal(gone.metaAccountReply.deleted,true,'page 2 never turned away the read it belongs to');
  assert.deepEqual(parent.metaReplyProofIds,[]);assert.equal(parent.externalReplyEvidence.complete,true);assert.equal(parent.externalReplyEvidence.observedAt,start);
  assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,false);
});

test('GA3 (r4): with 3 new comments every run over maxComments 4, history passes over what the newest pass saved and keeps moving past the 6th lost gap',async t=>{
  const f=youtubeFixture(t);f.enable();const idOf=thread=>thread.snippet.topLevelComment.id;
  const olds=Array.from({length:30},(_,i)=>ytThread(f,'UgxGA3r4old'+String(i+1).padStart(5,'0'))),heads=[];
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const all=[...heads,...olds];
    const size=Number(url.searchParams.get('maxResults'))||20,token=url.searchParams.get('pageToken'),start=token?all.findIndex(x=>idOf(x)===token.slice(3)):0;
    if(start<0)return json({error:{code:400,errors:[{reason:'invalidPageToken'}]}},400);
    return json({items:all.slice(start,start+size),...(all[start+size]?{nextPageToken:'at-'+idOf(all[start+size])}:{})});});
  pendingHistory(f,'at-'+idOf(olds[0]));const progressOf=()=>f.store.get('socialInboxConnections','yt').progress;
  const third=run=>'UgxGA3r4r'+String(run).padStart(2,'0')+'n3000';let before;
  for(let run=1;run<=10;run++){
    heads.unshift(...[1,2,3].map(k=>ytThread(f,'UgxGA3r4r'+String(run).padStart(2,'0')+'n'+k+'000')));
    await f.sync({maxComments:4});f.advance(60000);const progress=progressOf();
    if(run===6){
      assert.equal(progress.recentGapLost,true);assert.equal(progress.historyFullSweep,true);
      assert.ok(replyKey(f,third(6)),'history passed over the 2 comments the newest pass saved and saved the 3rd');
    }
    if(run>6){
      assert.equal(progress.recentGapLost,true);assert.equal(progress.gapResweepNeeded,true,'a sweep is already part-way: one more follows it');
      assert.ok(progress.historyPageToken!==null||progress.historySkipIds.length>0,'run '+run+': history is not sent back to the newest page');
      assert.notDeepEqual([progress.historyPageToken,progress.historySkipIds],before,'run '+run+': history moves on');
    }
    before=[progress.historyPageToken,progress.historySkipIds];
  }
  // The burst ends: the gaps fill, the sweep reaches the oldest page and the follow-up sweep covers the lost gaps.
  let result;
  // Many small runs: a long-lived token and a fresh hourly request budget each run keep the scan itself the only limit.
  f.store.setSecret('channel:yt',{...f.credentials,expiresAt:'2027-01-01T00:00:00.000Z'});
  for(let run=0;run<80;run++){f.store.put('socialInboxRequests','yt',{});result=await f.sync({maxComments:4});f.advance(60000);if(result.coverage.recentStatus==='complete'&&!progressOf().historyPending)break;}
  assert.ok([...heads,...olds].every(thread=>replyKey(f,idOf(thread))),'every comment is saved');
  assert.equal(result.coverage.recentStatus,'complete');const progress=progressOf();
  assert.equal(progress.recentGapLost,false);assert.equal(progress.gapResweepNeeded,false);assert.deepEqual(progress.recentCatchup,[]);
});

test('GA4 (r4): a reply cursor saved with an older full listing loads as a plain place, so an own reply deleted before it was saved never becomes proof',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxGA4r4ghost001',replies=ytReplies(f,top,6,{own:[6]}),own=replies[5].id;let threads=[ytThread(f,top,{total:6,replies:replies.slice(0,5)})],listed=replies;
  f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:threads}):url.pathname==='/youtube/v3/comments'?json({items:listed}):null);
  await f.sync({maxComments:6});assert.ok(!replyKey(f,own),'run 1 saves only the 5 embedded replies');
  // An older release saved this cursor with the unsaved own 6th reply in its listing; then that reply is deleted.
  f.advance(60000);const legacy={parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:replies.slice(0,3).map(r=>r.id),...legacyListing(f.now()),fullOwnIds:[own],fullListedIds:replies.map(r=>r.id)};
  putReplyCursors(f,[legacy]);
  const settings=f.store.get('socialInboxConnections','yt');
  assert.deepEqual(loadYouTubeProgress(settings.progress,settings.progress.binding).replyCursors,[{parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:legacy.seenIds}]);
  threads=[];listed=replies.slice(0,5);await f.sync({maxComments:6});
  assert.deepEqual(cursorsOf(f),[]);assert.ok(!replyKey(f,own));
  const parent=replyKey(f,top);
  assert.ok(!(parent.metaReplyProofIds||[]).includes(own));assert.ok(!(parent.externalReplyEvidence?.replyIds||[]).includes(own));
  assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,false);
});

test('GA5 (r4): a gap saved without beforeRevision is dropped as lost, so a newer comment never closes it and history recovers the skipped one',async t=>{
  const f=youtubeFixture(t);f.enable();pendingHistory(f,'old-page-0001');let page='known';
  const known='UgxGA5r4known001',a='UgxGA5r4videoA01',b='UgxGA5r4videoB01',c='UgxGA5r4videoC01',VIDEO3='zyxwvutsrqp',VIDEO4='Cvideo12345';
  f.setHandler(url=>{
    if(url.pathname!=='/youtube/v3/commentThreads')return null;const token=url.searchParams.get('pageToken');
    // Older history never ends inside this test, so history stays pending and the gap rules decide.
    if(token?.startsWith('old-page-')){const n=Number(token.slice(9));return json({items:[ytThread(f,'UgxGA5r4old'+String(n).padStart(5,'0'),{video:VIDEO3})],nextPageToken:'old-page-'+String(n+1).padStart(4,'0')});}
    const threads={known:[ytThread(f,known)],burst:[ytThread(f,a),ytThread(f,b,{video:YT_VIDEO2}),ytThread(f,known)],newer:[ytThread(f,c,{video:VIDEO4}),ytThread(f,a),ytThread(f,b,{video:YT_VIDEO2}),ytThread(f,known)]};
    return json({items:threads[page]});});
  await f.sync({maxPosts:2,maxComments:200});f.advance(60000);
  page='burst';await f.sync({maxPosts:2,maxComments:200});assert.ok(replyKey(f,a));assert.ok(!replyKey(f,b));
  // The previous release saved this gap without its lower edge.
  const settings=f.store.get('socialInboxConnections','yt'),[gap]=settings.progress.recentCatchup;assert.equal(gap.token,null);assert.ok(gap.skip.includes(a));
  const legacy={...settings.progress,recentCatchup:[{token:gap.token,skip:gap.skip}]};f.store.put('socialInboxConnections','yt',{...settings,progress:legacy});
  const loaded=loadYouTubeProgress(legacy,legacy.binding);
  assert.deepEqual(loaded.recentCatchup,[]);assert.equal(loaded.recentGapLost,true);assert.equal(loaded.historyFullSweep,false);
  // C, newer than A, arrives: it must not close the gap while B is still missing.
  page='newer';let result;
  for(let run=0;run<6;run++){
    f.advance(60000);result=await f.sync({maxPosts:2,maxComments:200});
    if(!replyKey(f,b))assert.equal(result.coverage.recentStatus,'limited','limited while video B is still missing');
    if(result.coverage.recentStatus==='complete')break;
  }
  assert.ok(replyKey(f,c));assert.ok(replyKey(f,b),'B is recovered by history read from the newest page');
  assert.equal(result.coverage.recentStatus,'complete');assert.equal(f.store.get('socialInboxConnections','yt').progress.recentGapLost,false);
});

test('GA6 (r4): a reply cursor carrying an older listing start time loads without it, so the tail read drops a deleted own reply',async t=>{
  const {inboxReplyState}=await import('./social-reply-observations.mjs');
  const f=youtubeFixture(t);f.enable();const top='UgxGA6r4stale001',state={replies:ytReplies(f,top,7,{own:[1]})},own=state.replies[0].id;ytLongThread(f,top,state);
  await f.sync();assert.equal(replyKey(f,own).metaAccountReply.confirmed,true);assert.deepEqual(replyKey(f,top).metaReplyProofIds,[own]);
  // The own reply is deleted. A cursor an older release saved says its listing began a day before that proof.
  const rest=state.replies.slice(1);f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({items:[]}):url.pathname==='/youtube/v3/comments'?json({items:rest}):null);
  putReplyCursors(f,[{parentId:top,videoId:YT_VIDEO,pageToken:null,seenIds:[],...legacyListing('2026-12-06T00:00:00.000Z')}]);
  f.advance(60000);await f.sync();assert.deepEqual(cursorsOf(f),[]);
  const deleted=replyKey(f,own),parent=replyKey(f,top);
  assert.equal(deleted.metaAccountReply.confirmed,false);assert.equal(deleted.metaAccountReply.deleted,true);
  assert.deepEqual(parent.metaReplyProofIds,[]);assert.equal(parent.externalReplyEvidence.complete,true);
  assert.equal(inboxReplyState(parent,f.store.get('channels','yt')).alreadyAnswered,false);
});

for(const platform of ['instagram','facebook']){
  test(platform+' collects manually and on schedule with all 450 reply reads used',async t=>{
    const now=Date.parse('2026-10-13T00:00:00Z'),replyTimes=Array(450).fill(now-60000);
    for(const scheduled of [false,true]){
      const f=fixture(t,{platform});f.enable();
      f.store.put('socialInboxRequests','channel',{times:[],replyTimes});
      const result=scheduled?await f.provider.scanDue():await f.sync();
      if(scheduled){assert.equal(result.checked,1);assert.equal(result.failed,0);}
      assert.ok(result.imported>0);
      const saved=f.store.get('socialInboxRequests','channel');
      assert.deepEqual(saved.replyTimes,replyTimes);assert.equal(saved.times.length,f.calls.length);
      assert.equal(f.store.get('socialInboxConnections','channel').coverage.requestsLimit,50);
    }
  });

  test(platform+' skips scheduled collection at 600 reads and retries at the oldest combined expiry',async t=>{
    const f=fixture(t,{platform}),now=Date.parse('2026-10-13T00:00:00Z');f.enable();
    const times=Array(150).fill(now-60000),replyTimes=Array(450).fill(now-60000);
    replyTimes[100]=now-120000;
    f.store.put('socialInboxRequests','channel',{times,replyTimes});
    assert.equal((await f.provider.scanDue()).checked,0);
    await assert.rejects(f.sync(),{code:'RATE_LIMIT',status:429,localCollectionLimit:true,nextRetryAt:new Date(now-120000+3600000).toISOString()});
    assert.equal(f.calls.length,0);
  });
}

test('nextRetryAt is the first millisecond a collection request can be reserved',async t=>{
  // Expiry offsets in ms. Several requests can expire together, and stored reads can be out of order.
  const full=cap=>Array(cap).fill(4000);
  const over=cap=>[3000,...full(cap),1000,2000];
  const cases=[
    ['instagram',full(300),[],0,4000],
    ['facebook',over(300),[],0,4000],
    ['threads',full(160),[],0,4000],
    ['threads',over(160),[],0,4000],
    ['youtube',over(160),[],0,4000],
    ['youtube',[...Array(40).fill(1000),...full(160)],[],0,4000],
    ['instagram',full(300),Array(300).fill(2000),0,4000],
    ['facebook',[4000,1000,3000,2000,...Array(299).fill(10000)],Array(305).fill(6000),5000,6000],
    ['instagram',over(300),Array(301).fill(6000),8000,8000],
  ];
  for(const [platform,reads,replies,cooldown,expected] of cases){
    const f=platform==='threads'?threadsFixture(t):platform==='youtube'?youtubeFixture(t):fixture(t,{platform});
    f.enable();
    const now=Date.parse(f.now?.()??'2026-10-13T00:00:00Z'),at=offset=>now-3600000+offset;
    f.store.put('socialInboxRequests',f.channel.id,{times:[at(0),...reads.map(at)],replyTimes:replies.map(at),retryAt:cooldown?now+cooldown:null});
    const blocked={code:'RATE_LIMIT',status:429,nextRetryAt:new Date(now+expected).toISOString()};
    await assert.rejects(f.sync(),blocked,platform);
    f.advance(expected-1);
    await assert.rejects(f.sync(),blocked,platform);
    assert.equal(f.calls.length,0,platform);
    f.advance(1);
    await f.sync();
    assert.ok(f.calls.length>0,platform);
    assert.ok(f.store.get('socialInboxRequests',f.channel.id).times.includes(now+expected),platform);
  }
});

test('Meta collection preserves both read histories when usage headers and a remote 429 arrive together',async t=>{
  const f=fixture(t),now=Date.parse('2026-10-13T00:00:00Z');f.enable();
  const times=Array(100).fill(now-60000),replyTimes=Array(450).fill(now-60000);
  f.store.put('socialInboxRequests','channel',{times,replyTimes});
  f.setHandler(()=>json({error:{code:4}},429,{'x-app-usage':'{"call_count":35}'}));
  await assert.rejects(f.sync(),{code:'RATE_LIMIT',status:429});
  const saved=f.store.get('socialInboxRequests','channel');
  assert.equal(saved.metaUsage.pct,35);assert.equal(saved.retryAt,now+3600000);
  assert.deepEqual(saved.times,[...times,now]);assert.deepEqual(saved.replyTimes,replyTimes);
});

// GA8: a scheduled scan plans only the requests still left this hour and stops there as a saved partial result.
test('GA8 scanDue scans within the remaining hourly budget and saves a partial result instead of failing with RATE_LIMIT',async t=>{
  for(const [used,replies,limit] of [[275,0,25],[285,0,15],[135,450,15]]){
    const f=fixture(t),now=Date.parse('2026-10-13T00:00:00Z');f.enable();
    const replyTimes=Array(replies).fill(now-60000);
    f.store.put('socialInboxRequests','channel',{times:Array(used).fill(now-60000),...(replies?{replyTimes}:{}),retryAt:null});let serial=0;
    f.setHandler((path,url)=>{if(path==='100/media')return json({data:Array.from({length:10},(_,i)=>({id:String(200+i),permalink:'https://www.instagram.com/p/P'+i+'/',timestamp:'2026-10-13T00:00:00Z'}))});
      const match=path.match(/^(2\d\d)\/comments$/);if(match){serial++;return json({data:[{id:String(5000+serial),text:'댓글 '+serial,timestamp:'2026-10-13T00:00:00Z',username:'reader',from:{id:'900'}}],paging:{next:'https://graph.instagram.com/next',cursors:{after:'cursor-'+serial}}});}return null;});
    const result=await f.provider.scanDue();assert.equal(result.checked,1,String(used));assert.equal(result.failed,0,'no RATE_LIMIT failure in the middle of a scan');assert.ok(result.imported>0);
    const saved=f.store.get('socialInboxConnections','channel');
    const budget=f.store.get('socialInboxRequests','channel');
    assert.deepEqual(budget.replyTimes||[],replyTimes);
    assert.equal(budget.times.length,used+f.calls.length);
    assert.ok(budget.times.length+replies<=600);
    assert.equal(saved.lastStatus,'partial');assert.ok(saved.coverage.partialReasons.includes('budget-headroom'),JSON.stringify(saved.coverage.partialReasons));assert.equal(saved.coverage.requestsLimit,limit);assert.ok(saved.coverage.requestsUsed<=limit);
    assert.ok(f.store.get('socialInboxRequests','channel').times.length<=300);assert.equal(f.calls.length,saved.coverage.requestsUsed);assert.ok(saved.progress?.revision>0,'the cursor is saved');
  }
});

// GA1: a facebook-user Page list cut by the request headroom never stores PAGE_ACCESS_REQUIRED; the channel stays collectable.
test('GA1: a Facebook page list cut at the 14th of 15 requests is retried after the hourly budget recovers, not stopped for good',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'}),now=Date.parse('2026-10-13T00:00:00Z');f.enable();
  f.store.put('socialInboxRequests','channel',{times:Array(285).fill(now-60000),retryAt:null});
  f.setHandler((path,url)=>{if(path!=='me/accounts')return null;const n=url.searchParams.get('after')?Number(url.searchParams.get('after').slice(5)):1;
    return json({data:[n===15?{id:'100',access_token:'synthetic-meta-page-secret',tasks:['MODERATE']}:{id:String(900+n),access_token:'synthetic-other-secret',tasks:['MODERATE']}],paging:{next:'https://graph.facebook.com/next',cursors:{after:'page-'+(n+1)}}});});
  const first=await f.provider.scanDue();assert.equal(first.checked,1);assert.equal(first.failed,1);
  assert.equal(f.calls.length,14,'the list stops at the 14th response, one before the managed Page');
  const saved=f.store.get('socialInboxConnections','channel');assert.notEqual(saved.lastErrorCode,'PAGE_ACCESS_REQUIRED');assert.equal(saved.lastErrorCode,'BUDGET_HEADROOM');
  assert.equal(saved.lastError,'요청 여유가 부족해 Facebook 페이지 목록을 끝까지 확인하지 못했어요. 잠시 후 다시 확인해 주세요.');
  assert.equal(f.provider.capability(f.channel).canSync,true);
  f.advance(3600000+60000);const second=await f.provider.scanDue();assert.equal(second.checked,1);assert.equal(second.failed,0);assert.equal(second.imported,2);
  assert.equal(f.provider.capability(f.channel).canSync,true);assert.equal(f.store.get('socialInboxConnections','channel').lastErrorCode,null);
});

test('GA1: a Page list cut by an unusable cursor fails as PAGE_LIST_INCOMPLETE and keeps the channel collectable',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.enable();
  f.setHandler(path=>path==='me/accounts'?json({data:[{id:'901',access_token:'synthetic-other-secret',tasks:['MODERATE']}],paging:{next:'https://graph.facebook.com/next'}}):null);
  await assert.rejects(f.sync(),{code:'PAGE_LIST_INCOMPLETE',status:502,retryable:true,message:'Facebook 페이지 목록을 끝까지 확인하지 못했어요. 잠시 후 다시 확인해 주세요.'});
  assert.equal(f.provider.capability(f.channel).canSync,true);
  f.setHandler(path=>path==='me/accounts'?json({data:[{id:'901',access_token:'synthetic-other-secret',tasks:['MODERATE']}]}):null);
  await assert.rejects(f.sync(),{code:'PAGE_ACCESS_REQUIRED'},'a list read to its end without the Page still needs access');
  assert.equal(f.provider.capability(f.channel).canSync,false);
});

// GA2: a reply lookup taking the last request of collection's share mid-scan ends the scan as a saved partial result.
test('GA2: scanDue at 285 used keeps 12 saved comments as partial when another reader takes one request mid-scan',async t=>{
  const f=fixture(t),now=Date.parse('2026-10-13T00:00:00Z');f.enable();f.store.put('socialInboxRequests','channel',{times:Array(285).fill(now-60000),retryAt:null});let serial=0;
  f.setHandler(path=>{
    if(path==='me'){const row=f.store.get('socialInboxRequests','channel');f.store.put('socialInboxRequests','channel',{...row,times:[...row.times,now]});return null;}
    if(path==='100/media')return json({data:Array.from({length:10},(_,i)=>({id:String(200+i),permalink:'https://www.instagram.com/p/P'+i+'/',timestamp:'2026-10-13T00:00:00Z'}))});
    if(/^2\d\d\/comments$/.test(path)){serial++;return json({data:[{id:String(5000+serial),text:'댓글 '+serial,timestamp:'2026-10-13T00:00:00Z',username:'reader',from:{id:'900'}}],paging:{next:'https://graph.instagram.com/next',cursors:{after:'cursor-'+serial}}});}
    return null;});
  const result=await f.provider.scanDue();
  assert.deepEqual(result,{checked:1,imported:12,updated:0,failed:0});assert.equal(f.calls.length,14);
  const saved=f.store.get('socialInboxConnections','channel');assert.equal(saved.lastStatus,'partial');assert.equal(saved.lastError,null);assert.equal(saved.lastErrorCode,null);
  assert.ok(saved.coverage.partialReasons.includes('budget-headroom'),JSON.stringify(saved.coverage.partialReasons));assert.equal(f.store.all('socialInbox').length,12);
  assert.equal(f.store.get('socialInboxRequests','channel').times.length,300);
});

test('GA2: a YouTube scan whose reply share is taken mid-scan saves what it read as partial instead of RATE_LIMIT',async t=>{
  const f=youtubeFixture(t),now=Date.parse(f.now());f.enable();f.store.put('socialInboxRequests','yt',{times:Array(145).fill(now-60000),retryAt:null});let page=0;
  f.setHandler(url=>{if(url.pathname!=='/youtube/v3/commentThreads')return null;
    if(page===2){const row=f.store.get('socialInboxRequests','yt');f.store.put('socialInboxRequests','yt',{...row,times:[...row.times,...Array(160-row.times.length).fill(now)]});}
    const n=page++;return json({items:[{id:'UgxTHREADpage'+String(n).padStart(4,'0'),snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:f.comment('UgxTOPpage'+String(n).padStart(5,'0'),f.viewer,'댓글 '+n)}}],nextPageToken:'token-'+page});});
  const result=await f.provider.scanDue();assert.equal(result.failed,0);assert.equal(result.imported,3);
  const saved=f.store.get('socialInboxConnections','yt');assert.equal(saved.lastStatus,'partial');assert.equal(saved.lastErrorCode,null);assert.ok(saved.coverage.partialReasons.includes('budget-headroom'));
});

// GA3: with history pending and 16 requests left, the newest pages take half and history still moves on.
test('GA3: with 16 requests left and history pending, both the newest pages and the history cursor move forward',async t=>{
  const f=fixture(t);f.enable();let number=0;f.setHandler(path=>path==='200/comments'?json({data:[{id:String(1000+number++),text:'paged'}],paging:{next:'unused',cursors:{after:'cursor-'+number}}}):null);
  const first=await f.sync();assert.ok(first.coverage.progress.historyPending);f.advance(1000);
  // GB4: the history cursor actually saved by the first run (not just any after value) is the one the second run reads.
  const savedCursor=f.store.get('socialInboxConnections','channel').progress.history?.[0]?.after;assert.equal(typeof savedCursor,'string');assert.ok(savedCursor);
  const before=f.calls.length,second=await f.sync(undefined,{maxRequests:16});
  assert.equal(f.calls.length-before,16);assert.ok(second.coverage.progress.recentCommentsReceived>0);assert.ok(second.coverage.progress.historyCommentsReceived>0,JSON.stringify(second.coverage.progress));
  assert.ok(f.calls.slice(before).some(call=>new URL(call.url).pathname.endsWith('/200/comments')&&new URL(call.url).searchParams.get('after')===savedCursor),'the saved history cursor '+savedCursor+' is read');
});

// GA4: YouTube plans at most 20 requests, so maxRequests 30 that reads everything in 20 is a full scan.
test('GA4: YouTube with maxRequests 30 that reads to the end in 20 requests is scanned, and cut at 15 is budget-headroom',async t=>{
  for(const [maxRequests,status,reasons] of [[30,'scanned',[]],[15,'partial',['budget-headroom']]])await t.test(String(maxRequests),async t=>{
    const f=youtubeFixture(t);f.enable();let page=0;
    f.setHandler(url=>{if(url.pathname!=='/youtube/v3/commentThreads')return null;const n=page++;
      return json({items:[{id:'UgxTHREADpage'+String(n).padStart(4,'0'),snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,totalReplyCount:0,topLevelComment:f.comment('UgxTOPpage'+String(n).padStart(5,'0'),f.viewer,'댓글 '+n)}}],...(n<18?{nextPageToken:'token-'+page}:{})});});
    const result=await f.sync({maxRequests});const saved=f.store.get('socialInboxConnections','yt');
    assert.equal(result.status,status);assert.equal(saved.lastStatus,status);
    if(status==='scanned'){assert.equal(result.coverage.requestsUsed,20);assert.deepEqual(saved.coverage.partialReasons,[]);}
    else{assert.equal(result.coverage.requestsUsed,15);for(const reason of reasons)assert.ok(saved.coverage.partialReasons.includes(reason),JSON.stringify(saved.coverage.partialReasons));}
  });
});

// ───────── Threads (graph.threads.net v1.0, read only) ─────────
const TID='17841400000000001',THREADS_ALL='threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish';
const threadsKey=externalId=>'threads:'+createHash('sha256').update('threads:'+TID+':'+externalId).digest('hex');
function threadsFixture(t,{credentials:extra={},channel:channelExtra={}}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-inbox-threads-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const admin={id:'admin',role:'admin',active:true},member={id:'member',role:'member',active:true,teamId:'a'};for(const user of [admin,member])store.put('users',user.id,user);
  const channel={id:'th',platform:'threads',externalId:TID,handle:'synk',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:1,...channelExtra};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-threads-secret',authType:'threads-login',graphHost:'graph.threads.net',apiVersion:'v1.0',expiresAt:'2026-12-01T00:00:00.000Z',scope:THREADS_ALL,capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}},...extra};store.setSecret('channel:th',credentials);
  const calls=[],ownStatus=new Map();let custom,at='2026-10-13T00:00:00.000Z';
  const fetchImpl=async(url,init)=>{
    const parsed=new URL(url),path=parsed.pathname.replace(/^\/v1\.0\//,'');calls.push({url:parsed,init,path});
    // GA1 (R2): like Meta, GET /{user-id}/replies refuses hide_status with 400 / code 100.
    if(path===TID+'/replies'&&(parsed.searchParams.get('fields')||'').split(',').includes('hide_status'))return json({error:{code:100,message:'Tried accessing nonexisting field (hide_status)'}},400);
    const answer=await route(path,parsed,init);
    // GA3 (R3): the synthetic index rows may carry the reply's true hide_status, which only GET /{reply-id}?fields=id,hide_status returns.
    if(path===TID+'/replies'&&answer?.ok){const body=await answer.clone().json().catch(()=>null);for(const reply of body?.data||[])if(reply?.id)ownStatus.set(reply.id,reply.hide_status||'NOT_HUSHED');}
    return answer;
  };
  const route=async(path,parsed,init)=>{
    const special=await custom?.(path,parsed,init);if(special)return special;
    if(/^\d+$/.test(path)&&parsed.searchParams.get('fields')==='id,hide_status')return json({id:path,hide_status:ownStatus.get(path)||'NOT_HUSHED'});
    if(path==='me')return json({id:TID,username:'synk'});
    if(path===TID+'/replies')return json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000',hide_status:'NOT_HUSHED'},{id:'802',replied_to:{id:'502'},root_post:{id:'401'},timestamp:'2026-10-12T02:00:00+0000',hide_status:'HIDDEN'}]});
    if(path===TID+'/threads')return json({data:[{id:'400',media_type:'REPOST_FACADE',permalink:'https://www.threads.com/@other/post/ZZZ'},{id:'401',media_type:'TEXT_POST',username:'synk',permalink:'https://www.threads.com/@synk/post/AAA?utm_source=x#frag'}]});
    if(path==='401/replies')return json({data:[
      {id:'501',text:'질문입니다',username:'reader',timestamp:'2026-10-12T00:00:00+0000',permalink:'https://www.threads.net/@reader/post/BBB?igshid=1',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'NOT_HUSHED',is_reply_owned_by_me:false,has_replies:true},
      {id:'502',text:'가려진 댓글',username:'r2',timestamp:'2026-10-12T00:00:00+0000',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'COVERED'},
      {id:'503',username:'r3',timestamp:'2026-10-12T00:00:00+0000',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'SOMETHING_NEW'},
      {id:'504',text:'계정 답',username:'SYNK',timestamp:'2026-10-12T00:00:00+0000',replied_to:{id:'401'},root_post:{id:'401'}},
      {id:'505',text:'다시 보임',username:'r5',timestamp:'2026-10-12T00:00:00+0000',permalink:'https://evil.example/@r5/post/C',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'UNHUSHED',is_reply_owned_by_me:false},
      // GA6 (R2): a post's /replies lists direct comments only; this one is the account's own comment on its post.
      {id:'506',text:'내 댓글',username:'brand_alias',replied_to:{id:'401'},root_post:{id:'401'},is_reply_owned_by_me:true},
    ]});
    throw Error('Unexpected synthetic Threads endpoint '+path);
  };
  const create=options=>createSocialInboxProvider({store,fetchImpl,clock:()=>at,...options}),provider=create();
  return {store,admin,member,channel,credentials,calls,provider,advance:ms=>{at=new Date(Date.parse(at)+ms).toISOString();},now:()=>at,setHandler:value=>{custom=value;},enable:()=>provider.configure(admin,{channelId:channel.id,enabled:true}),sync:(options={})=>provider.sync(member,{channelId:channel.id,...options}),row:externalId=>store.get('socialInbox',threadsKey(externalId))};
}

test('Threads capability: read needs a proven threads-login token; replies need threads_manage_replies + threads_content_publish and no revoked write',async t=>{
  const f=threadsFixture(t);assert.equal(f.provider.capability(f.channel).available,false);assert.equal(f.enable().canSync,true);
  const ready=f.provider.capability(f.channel);assert.equal(ready.provider,'threads');assert.equal(ready.canReply,true);assert.equal(ready.replyMode,'reply');
  assert.deepEqual(ready.requiredScopes,['threads_basic','threads_read_replies','threads_manage_replies','threads_content_publish']);assert.equal(f.provider.settings(f.admin).channels[0].canConfigure,true);
  for(const [change,canSync,canReply,code] of [
    [{scope:'threads_basic,threads_read_replies'},true,false,null],
    [{scope:'threads_basic,threads_read_replies,threads_manage_replies'},true,false,null],
    [{capabilityVerification:{comments:{verifiedRead:true,writeStatus:'revoked'}}},true,false,null],
    // GA1: an older connection saved the asked-for write scopes with writeStatus 'requested' only: it reads but never replies.
    [{capabilityVerification:{comments:{verifiedRead:true,writeStatus:'requested'}}},true,false,null],
    [{capabilityVerification:{comments:{verifiedRead:true}}},true,false,null],
    [{scope:'threads_basic',capabilityVerification:{}},false,false,'SCOPES_REQUIRED'],
    [{scope:'threads_basic,threads_read_replies',capabilityVerification:{}},true,false,null],
    [{expiresAt:'2026-10-01T00:00:00.000Z'},false,false,'AUTH_REQUIRED'],
    [{expiresAt:null},false,false,'AUTH_REQUIRED'],
    [{authType:'instagram-login'},false,false,'AUTH_TYPE_REQUIRED'],
  ]){f.store.setSecret('channel:th',{...f.credentials,...change});const cap=f.provider.capability(f.channel);assert.equal(cap.canSync,canSync,JSON.stringify(change));assert.equal(cap.canReply,canReply,JSON.stringify(change));assert.equal(cap.replyMode,canReply?'reply':'unavailable');assert.equal(cap.errorCode,code,JSON.stringify(change));}
  f.store.setSecret('channel:th',f.credentials);f.store.put('channels','th',{...f.channel,externalId:null});assert.equal(f.provider.capability(f.store.get('channels','th')).errorCode,'ACCOUNT_ID_REQUIRED');
});

test('Threads sync: one /me/replies read, REPOST_FACADE skipped, hide_status allowlist, text-less replies, own detection, sanitized URLs and partial own-reply evidence',async t=>{
  const f=threadsFixture(t);f.enable();const result=await f.sync();
  assert.equal(result.status,'scanned');assert.equal(result.imported,6);assert.equal(result.outboundSent,false);
  for(const call of f.calls){assert.equal(call.url.origin,'https://graph.threads.net');assert.equal(call.init.headers.Authorization,'Bearer synthetic-threads-secret');assert.equal(call.init.redirect,'error');assert.equal(call.url.searchParams.get('access_token'),null);assert.equal(call.init.method,'GET');}
  // Budget: the own replies index is read exactly once and no comment gets its own /replies read (has_replies is ignored).
  // GA3 (R3): only the indexed own replies to this page's comments (801 → 501, 802 → 502) get one hide_status read each.
  assert.deepEqual(f.calls.map(call=>call.path),['me',TID+'/replies',TID+'/threads','401/replies','801','802']);
  for(const call of f.calls.slice(4))assert.equal(call.url.searchParams.get('fields'),'id,hide_status');
  assert.equal(f.calls[1].url.searchParams.get('fields'),'id,replied_to,root_post,timestamp');assert.equal(f.calls[1].url.searchParams.get('limit'),'100');
  assert.equal(f.calls[2].url.searchParams.get('fields'),'id,text,timestamp,permalink,username,media_type,is_quote_post');
  assert.equal(f.calls[3].url.searchParams.get('fields'),'id,text,username,timestamp,permalink,is_reply,is_reply_owned_by_me,hide_status,replied_to,root_post,has_replies');
  const question=f.row('501');
  assert.deepEqual({source:question.source,sourceAccountId:question.sourceAccountId,nativePostId:question.nativePostId,parentExternalId:question.parentExternalId,isOwnComment:question.isOwnComment,hidden:question.hidden,text:question.text,author:question.author,url:question.url},
    {source:'api:threads',sourceAccountId:TID,nativePostId:'401',parentExternalId:null,isOwnComment:false,hidden:false,text:'질문입니다',author:'reader',url:'https://www.threads.net/@reader/post/BBB'});
  assert.equal(f.row('502').hidden,true);assert.equal(f.row('503').hidden,true);assert.equal(f.row('503').text,'');assert.equal(f.row('505').hidden,false);assert.equal(f.row('505').url,'');
  assert.equal(f.row('504').isOwnComment,true);assert.equal(f.row('504').authorExternalId,TID);assert.equal(f.row('504').url,'https://www.threads.com/@synk/post/AAA');
  assert.equal(f.row('506').isOwnComment,true);assert.equal(f.row('506').parentExternalId,null);assert.equal(f.row('506').authorExternalId,TID);assert.equal(f.row('506').externalReplyEvidence,null);
  // The own reply 801 to comment 501 is proven from /{user-id}/replies only, never from the post's list.
  assert.ok(!f.store.all('socialInbox').some(row=>row.parentExternalId==='501'));
  assert.ok(!f.store.all('socialInbox').some(row=>row.nativePostId==='400'));
  const evidence=question.externalReplyEvidence;
  assert.deepEqual({source:evidence.source,method:evidence.method,connectionVersion:evidence.connectionVersion,sourceAccountId:evidence.sourceAccountId,replyIds:evidence.replyIds,replyCount:evidence.replyCount,latestReplyExternalId:evidence.latestReplyExternalId,complete:evidence.complete},
    {source:'threads-read',method:'threads-own-replies',connectionVersion:1,sourceAccountId:TID,replyIds:['801'],replyCount:1,latestReplyExternalId:'801',complete:false});
  assert.equal(evidence.latestReplyAt,'2026-10-12T01:00:00.000Z');assert.match(evidence.replySetHash,/^[a-f0-9]{64}$/);
  const state=inboxReplyState(question,f.channel);assert.equal(state.alreadyAnswered,true);assert.deepEqual(state.observedReply.replyIds,['801']);
  // A hidden own reply (802) never proves an answer.
  assert.equal(f.row('502').externalReplyEvidence,null);assert.equal(inboxReplyState(f.row('502'),f.channel).alreadyAnswered,false);
  const again=await f.sync();assert.equal(again.imported,0);assert.equal(again.unchanged,6);assert.equal(f.row('501').revision,question.revision);
});

test('Threads paging never follows paging.next: only cursors.after on graph.threads.net, and a repeated cursor stops at once',async t=>{
  const f=threadsFixture(t);f.enable();let postPages=0;
  f.setHandler((path,url)=>{
    if(path===TID+'/threads'){postPages++;assert.equal(url.origin,'https://graph.threads.net');
      if(!url.searchParams.get('after'))return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'}],paging:{next:'https://evil.example/steal?after=c2',cursors:{after:'c2'}}});
      assert.equal(url.searchParams.get('after'),'c2');return json({data:[{id:'402',permalink:'https://www.threads.net/@synk/post/BBB'}],paging:{next:'https://graph.threads.net/v1.0/x?after=c2',cursors:{after:'c2'}}});}
    if(path==='401/replies'||path==='402/replies')return json({data:[]});
  });
  const result=await f.sync();assert.equal(postPages,2);assert.ok(f.calls.every(call=>call.url.origin==='https://graph.threads.net'));assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('cursor-unavailable'));assert.equal(result.coverage.postsChecked,2);
});

test('Threads errors read error.code before the HTTP status: rate limits never become AUTH_REQUIRED and object errors never drop the connection',async t=>{
  for(const [status,code,expected] of [[400,80001,'RATE_LIMIT'],[403,80001,'RATE_LIMIT'],[403,4,'RATE_LIMIT'],[400,17,'RATE_LIMIT'],[400,32,'RATE_LIMIT'],[400,613,'RATE_LIMIT'],[429,undefined,'RATE_LIMIT'],[400,190,'AUTH_REQUIRED'],[403,10,'AUTH_REQUIRED'],[400,200,'AUTH_REQUIRED'],[400,102,'AUTH_REQUIRED'],[401,undefined,'AUTH_REQUIRED'],[403,undefined,'PROVIDER_REJECTED'],[404,100,'PROVIDER_REJECTED']])await t.test(status+'/'+code,async t=>{
    const f=threadsFixture(t);f.enable();f.setHandler(path=>path===TID+'/threads'?json(code===undefined?{error:{message:'x'}}:{error:{code,message:'x'}},status):null);
    const error=await f.sync().catch(e=>e);assert.equal(error.code,expected);
    const budget=f.store.get('socialInboxRequests','th');
    if(expected==='RATE_LIMIT')assert.equal(budget.retryAt,Date.parse('2026-10-13T01:00:00.000Z'));else assert.ok(!budget.retryAt);
    assert.equal(f.store.get('socialInboxConnections','th').lastErrorCode,expected);
    assert.equal(f.provider.capability(f.channel).available,expected!=='AUTH_REQUIRED');
  });
});

test('Threads per-post rejection skips that post, an expired reply cursor only resets, and a different /me account is refused',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler((path,url)=>{
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'},{id:'402',permalink:'https://www.threads.net/@synk/post/BBB'}]});
    if(path==='401/replies')return json({error:{code:100,message:'Unsupported get request'}},404);
    if(path==='402/replies')return url.searchParams.get('after')?json({error:{code:100}},400):json({data:[{id:'601',text:'안녕',username:'a',replied_to:{id:'402'},root_post:{id:'402'}}],paging:{next:'x',cursors:{after:'r2'}}});
  });
  const result=await f.sync();assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('post-unavailable'));assert.ok(result.coverage.partialReasons.includes('cursor-expired'));assert.ok(f.row('601'));
  assert.equal(f.provider.capability(f.channel).available,true);
  f.setHandler(path=>path==='me'?json({id:'17841400000000002',username:'synk'}):null);await assert.rejects(f.sync(),{code:'ACCOUNT_MISMATCH'});
});

test('GA2: a run stopped by maxComments resumes at the next recent post, so the second post is never starved by the first',async t=>{
  const f=threadsFixture(t);f.enable();const reads=[];let second=[{id:'611',text:'두 번째 글 첫 댓글',username:'b',replied_to:{id:'402'},root_post:{id:'402'}}];
  const first=[1,2,3].map(n=>({id:'60'+n,text:'첫 글 댓글 '+n,username:'a',replied_to:{id:'401'},root_post:{id:'401'}}));
  f.setHandler((path,url)=>{
    if(path===TID+'/replies')return json({data:[]});
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'},{id:'402',permalink:'https://www.threads.net/@synk/post/BBB'}]});
    if(path==='401/replies'||path==='402/replies'){reads.push(path);return json({data:path==='401/replies'?first:second});}
  });
  const one=await f.sync({maxComments:3});
  assert.deepEqual(reads,['401/replies']);assert.equal(one.status,'partial');assert.ok(one.coverage.partialReasons.includes('recent-comment-limit'));assert.equal(one.coverage.resumePending,true);
  let saved=f.store.get('socialInboxConnections','th').progress.threads;
  assert.deepEqual({accountId:saved.accountId,connectionVersion:saved.connectionVersion,skipPostIds:saved.skipPostIds,resumePostId:saved.resumePostId,nextPostCursor:saved.nextPostCursor},{accountId:TID,connectionVersion:1,skipPostIds:['401'],resumePostId:null,nextPostCursor:null});
  assert.equal(saved.settingsVersion,f.store.get('socialInboxConnections','th').version);
  // Run 2: the second post (and a new comment on it) is read; the first post is not read again.
  second=[...second,{id:'612',text:'새 댓글',username:'c',replied_to:{id:'402'},root_post:{id:'402'}}];reads.length=0;
  const two=await f.sync({maxComments:3});
  assert.deepEqual(reads,['402/replies']);assert.ok(f.row('611'));assert.ok(f.row('612'));assert.equal(two.coverage.resumePending,false);
  // The cycle ended (end of the list): the resume point is cleared and run 3 reads from the newest post again.
  assert.equal(f.store.get('socialInboxConnections','th').progress.threads,null);
  reads.length=0;await f.sync({maxComments:3});assert.equal(reads[0],'401/replies');
});

test('GA2: a post cut inside its replies resumes from the saved replies cursor; another connection version starts over',async t=>{
  const f=threadsFixture(t);f.enable();const afters=[];
  f.setHandler((path,url)=>{
    if(path===TID+'/replies')return json({data:[]});
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'}]});
    if(path==='401/replies'){const after=url.searchParams.get('after');afters.push(after);
      if(!after)return json({data:[{id:'701',text:'a',username:'a',replied_to:{id:'401'},root_post:{id:'401'}},{id:'702',text:'b',username:'b',replied_to:{id:'401'},root_post:{id:'401'}}],paging:{next:'n',cursors:{after:'page-2'}}});
      return json({data:[{id:'703',text:'c',username:'c',replied_to:{id:'401'},root_post:{id:'401'}}]});}
  });
  await f.sync({maxComments:2});assert.deepEqual(afters,[null]);
  const saved=f.store.get('socialInboxConnections','th').progress.threads;assert.equal(saved.resumePostId,'401');assert.equal(saved.resumeReplyCursor,'page-2');assert.equal(saved.resumePostPermalink,'https://www.threads.net/@synk/post/AAA');
  afters.length=0;await f.sync({maxComments:2});assert.deepEqual(afters,['page-2']);assert.ok(f.row('703'));
  assert.equal(f.store.get('socialInboxConnections','th').progress.threads,null);
  // A cursor bound to another connection version is never used.
  await f.sync({maxComments:2});const settings=f.store.get('socialInboxConnections','th');
  f.store.put('socialInboxConnections','th',{...settings,progress:{...settings.progress,threads:{...settings.progress.threads,connectionVersion:0}}});
  afters.length=0;await f.sync({maxComments:2});assert.deepEqual(afters,[null]);
  // An expired cursor clears the resume point.
  f.setHandler((path,url)=>{if(path===TID+'/replies')return json({data:[]});if(path===TID+'/threads')return json({data:[{id:'401'}]});if(path==='401/replies')return url.searchParams.get('after')?json({error:{code:100}},400):json({data:[{id:'701',text:'a',username:'a',replied_to:{id:'401'},root_post:{id:'401'}}],paging:{next:'n',cursors:{after:'page-2'}}});});
  const expired=await f.sync({maxComments:2});assert.ok(expired.coverage.partialReasons.includes('cursor-expired'));assert.equal(f.store.get('socialInboxConnections','th').progress.threads,null);
});

test('GA3: an own reply that becomes HIDDEN on a later scan clears the comment\'s answered state',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();
  assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  // GA5 / GA8 (R4): proof observed in the same millisecond a read starts counts as newer, so the later scan starts later.
  const before=f.row('501').revision;f.advance(1000);
  f.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000',hide_status:'HIDDEN'}]}):null);
  await f.sync();const row=f.row('501');
  assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,false);assert.equal(row.externalReplyEvidence,null);assert.deepEqual(row.metaReplyProofIds,[]);assert.ok(row.revision>before);
  // A reply only missing from the bounded read (not explicitly hidden) never clears earlier proof.
  f.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000',hide_status:'NOT_HUSHED'}]}):null);await f.sync();
  assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):null);await f.sync();assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);
  // One of two own replies hidden: the other one stays the proof.
  f.advance(1000);f.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000',hide_status:'HIDDEN'},{id:'803',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T03:00:00+0000'}]}):null);await f.sync();
  const kept=f.row('501');assert.deepEqual(kept.metaReplyProofIds,['803']);assert.equal(kept.externalReplyEvidence.replyCount,1);assert.equal(kept.externalReplyEvidence.latestReplyExternalId,'803');assert.equal(inboxReplyState(kept,f.channel).alreadyAnswered,true);
});

test('GA5: a registered handle must match /me.username during collection even when the numeric id matches',async t=>{
  for(const channel of [{handle:'@synk'},{handle:null,url:'https://www.threads.com/@synk'}]){
    const f=threadsFixture(t,{channel});f.enable();f.setHandler(path=>path==='me'?json({id:TID,username:'synk_new'}):null);
    await assert.rejects(f.sync(),{code:'ACCOUNT_MISMATCH'});assert.equal(f.store.all('socialInbox').length,0);
  }
  const f=threadsFixture(t,{channel:{handle:'@SYNK'}});f.enable();assert.equal((await f.sync()).status,'scanned');
});

test('GA6: an oversized streamed Threads answer without Content-Length is cancelled mid-stream and refused',async t=>{
  const f=threadsFixture(t);f.enable();let pulled=0,cancelled=false;const chunk=new Uint8Array(512*1024).fill(32);
  f.setHandler(path=>path===TID+'/threads'?new Response(new ReadableStream({pull(controller){pulled++;controller.enqueue(chunk);},cancel(){cancelled=true;}}),{status:200}):null);
  await assert.rejects(f.sync(),{code:'INVALID_RESPONSE'});assert.equal(cancelled,true);assert.ok(pulled<=7,String(pulled));
});

// ───────── 2026-12-08 GPT R2 cross review (GA1, GA4, GA5) ─────────
test('GA1 (R2): the own replies index never asks hide_status, which GET /{user-id}/replies refuses with 400 / code 100',async t=>{
  const f=threadsFixture(t);f.enable();const result=await f.sync();assert.equal(result.status,'scanned');
  const index=f.calls.find(call=>call.path===TID+'/replies');assert.ok(!index.url.searchParams.get('fields').split(',').includes('hide_status'));
  assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  // The synthetic Graph API refuses the field like Meta (400 / code 100), so a scan that still asked it would fail here.
});

test('GA4 (R2): a comment Threads reports with has_replies false is no longer answered and its stored own reply rows are no longer confirmed',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();
  assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  // A stored own reply row under 501 (from an earlier build or reply flow).
  f.store.put('socialInbox',threadsKey('801'),{id:threadsKey('801'),channelId:'th',kind:'comment',source:'api:threads',sourceAccountId:TID,externalId:'801',nativePostId:'401',parentExternalId:'501',text:'답',revision:1,metaAccountReply:{source:'threads-read',connectionVersion:1,confirmed:true,hidden:false,deleted:false}});
  const before=f.row('501').revision;f.advance(1000);
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[{id:'501',text:'질문입니다',username:'reader',timestamp:'2026-10-12T00:00:00+0000',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'NOT_HUSHED',is_reply_owned_by_me:false,has_replies:false}]}):null);
  await f.sync();const row=f.row('501');
  assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,false);assert.equal(row.externalReplyEvidence,null);assert.deepEqual(row.metaReplyProofIds,[]);assert.ok(row.revision>before);
  // GA7 (R4): missing from the index, the row is no longer confirmed but is never marked deleted without its own check.
  assert.deepEqual({deleted:f.row('801').metaAccountReply.deleted,confirmed:f.row('801').metaAccountReply.confirmed},{deleted:false,confirmed:false});
  // has_replies true (or missing) with an empty bounded index still keeps nothing new and clears nothing.
  f.setHandler(path=>path===TID+'/replies'?json({data:[{id:'805',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-13T00:00:00+0000'}]}):null);await f.sync();
  assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):null);await f.sync();assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);
});

test('GA5 (R2): a 503 on the next replies page keeps the saved cursor, and the following run continues from it',async t=>{
  const f=threadsFixture(t);f.enable();const afters=[];let outage=false;
  f.setHandler((path,url)=>{
    if(path===TID+'/replies')return json({data:[]});
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'},{id:'402',permalink:'https://www.threads.net/@synk/post/BBB'}]});
    if(path==='402/replies')return json({data:[]});
    if(path==='401/replies'){const after=url.searchParams.get('after');afters.push(after);
      if(!after)return json({data:[{id:'701',text:'a',username:'a',replied_to:{id:'401'},root_post:{id:'401'}},{id:'702',text:'b',username:'b',replied_to:{id:'401'},root_post:{id:'401'}}],paging:{next:'n',cursors:{after:'p2'}}});
      if(outage)return json({error:{code:2,message:'Service temporarily unavailable'}},503);
      return json({data:[{id:'703',text:'c',username:'c',replied_to:{id:'401'},root_post:{id:'401'}}]});}
  });
  await f.sync({maxComments:2});assert.equal(f.store.get('socialInboxConnections','th').progress.threads.resumeReplyCursor,'p2');
  outage=true;afters.length=0;const second=await f.sync({maxComments:2});
  assert.deepEqual(afters,['p2']);assert.equal(second.status,'partial');assert.ok(second.coverage.partialReasons.includes('provider-unavailable'));assert.ok(!second.coverage.partialReasons.includes('post-unavailable'));
  const kept=f.store.get('socialInboxConnections','th').progress.threads;assert.equal(kept.resumePostId,'401');assert.equal(kept.resumeReplyCursor,'p2');assert.ok(!kept.skipPostIds.includes('401'));assert.equal(f.row('703'),null);
  outage=false;afters.length=0;await f.sync({maxComments:2});assert.deepEqual(afters,['p2']);assert.ok(f.row('703'));
});

// ───────── 2026-12-08 GPT R3 cross review (GA2, GA3, GA4, GA6) ─────────
const r3Comment=(extra={})=>({id:'501',text:'질문입니다',username:'reader',timestamp:'2026-10-12T00:00:00+0000',replied_to:{id:'401'},root_post:{id:'401'},hide_status:'NOT_HUSHED',is_reply_owned_by_me:false,...extra});
const r3Child=()=>({id:threadsKey('801'),channelId:'th',kind:'comment',source:'api:threads',sourceAccountId:TID,externalId:'801',nativePostId:'401',parentExternalId:'501',text:'답',revision:1,metaAccountReply:{source:'threads-read',connectionVersion:1,confirmed:true,hidden:false,deleted:false}});

test('GA2 (R3): a late has_replies false never erases newer proof a preview saved while the comment list was being read',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  assert.equal(f.row('501').externalReplyEvidence,null);f.store.put('socialInbox',threadsKey('801'),r3Child());
  // While GET /401/replies is in flight, a preview reads the new own reply 801 and stores it with a later observedAt.
  const newer={source:'threads-read',method:'threads-own-replies',connectionVersion:1,sourceAccountId:TID,replyIds:['801'],replyCount:1,replySetHash:'x'.repeat(64),latestReplyExternalId:'801',latestReplyAt:'2026-10-13T00:00:04.000Z',observedAt:'2026-10-13T00:00:05.000Z',complete:true};
  f.setHandler(path=>{if(path===TID+'/replies')return json({data:[]});if(path==='401/replies'){const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:newer,metaReplyProofIds:['801'],revision:live.revision+1});return json({data:[r3Comment({has_replies:false})]});}});
  await f.sync();const row=f.row('501');
  assert.deepEqual(row.metaReplyProofIds,['801']);assert.deepEqual(row.externalReplyEvidence,newer);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,true);
  assert.deepEqual(f.row('801').metaAccountReply,r3Child().metaAccountReply);
  // Evidence observed before the read started is still cleared by has_replies false.
  f.advance(60000);f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  assert.deepEqual(f.row('501').metaReplyProofIds,[]);assert.equal(f.row('501').externalReplyEvidence,null);
});

test('GA6 (R3): has_replies false over an empty observation keeps the revision, so a preview made before the scan still sends',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  const replyFetch=async(url,init)=>{const parsed=new URL(url),path=parsed.pathname.replace(/^\/v1\.0\//,'');
    if(path==='me')return json({id:TID,username:'synk'});
    if(path==='501')return json({id:'501',text:'질문입니다',username:'reader',hide_status:'NOT_HUSHED',is_reply:true,replied_to:{id:'401'},root_post:{id:'401'}});
    if(path==='401')return json({id:'401',username:'synk',is_reply:false});
    if(path==='501/replies'||path===TID+'/replies')return json({data:[]});
    if(init.method==='POST'&&path===TID+'/threads')return json({id:'901'});
    if(path==='901')return json({id:'901',status:'FINISHED'});
    if(init.method==='POST'&&path===TID+'/threads_publish')return json({id:'951'});
    throw Error('Unexpected Threads endpoint '+path);};
  const replies=createSocialReplies({store:f.store,fetchImpl:replyFetch,clock:f.now,waitImpl:async()=>{}});
  const row=f.row('501'),preview=await replies.preview(f.member,{inboxId:row.id,revision:row.revision,text:'답변드려요'});
  const observed=f.row('501');assert.equal(observed.externalReplyEvidence.replyCount,0);
  f.advance(60000);await f.sync();assert.equal(f.row('501').revision,observed.revision);assert.deepEqual(f.row('501').externalReplyEvidence,observed.externalReplyEvidence);
  const sent=await replies.send(f.member,{previewId:preview.preview.id,confirmationToken:preview.confirmationToken,idempotencyKey:preview.idempotencyKey});
  assert.equal(sent.attempt.status,'sent');assert.equal(sent.attempt.remoteReplyId,'951');
});

test('GA3 (R3): an indexed own reply is public proof only after GET /{reply-id} reads it visible; hidden or unreadable never answers',async t=>{
  // 801 is hidden; another author's public reply makes has_replies true.
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000',hide_status:'HIDDEN'}]}):path==='401/replies'?json({data:[r3Comment({has_replies:true})]}):null);
  await f.sync();assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,false);assert.equal(f.row('501').externalReplyEvidence,null);
  const detail=f.calls.filter(call=>call.path==='801');assert.equal(detail.length,1);assert.equal(detail[0].url.searchParams.get('fields'),'id,hide_status');
  // A refused status read is not taken as public: the comment is not answered and the run is partial.
  const g=threadsFixture(t);g.enable();
  g.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}]}):path==='401/replies'?json({data:[r3Comment({has_replies:true})]}):path==='801'?json({error:{code:100,message:'x'}},403):null);
  const result=await g.sync();assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('own-reply-status-limit'));assert.equal(inboxReplyState(g.row('501'),g.channel).alreadyAnswered,false);
  // Read visible, it proves the answer.
  g.setHandler(path=>path===TID+'/replies'?json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}]}):path==='401/replies'?json({data:[r3Comment({has_replies:true})]}):null);
  await g.sync();assert.equal(inboxReplyState(g.row('501'),g.channel).alreadyAnswered,true);assert.deepEqual(g.row('501').metaReplyProofIds,['801']);
});

test('GA4 (R3): with has_replies false an own reply still in the account replies index is hidden, not deleted',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();f.advance(1000);f.store.put('socialInbox',threadsKey('801'),r3Child());
  const index=(data,extra={})=>json({data,...extra}),own=[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}];
  f.setHandler(path=>path===TID+'/replies'?index(own):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  assert.deepEqual(f.row('801').metaAccountReply,{source:'threads-read',connectionVersion:1,confirmed:false,hidden:true,deleted:false});assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,false);
  // A truncated index (paging.next) cannot prove the reply is gone: it is not marked deleted.
  f.setHandler(path=>path===TID+'/replies'?index([],{paging:{next:'n',cursors:{after:'c'}}}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  assert.equal(f.row('801').metaAccountReply.deleted,false);
  // GA7 (R4): missing from a complete index is still not a delete check: confirmed false, deleted unchanged.
  f.setHandler(path=>path===TID+'/replies'?index([]):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  assert.deepEqual({deleted:f.row('801').metaAccountReply.deleted,confirmed:f.row('801').metaAccountReply.confirmed},{deleted:false,confirmed:false});
});

// ───────── 2026-12-08 GPT R4 cross review (GA1, GA2, GA3, GA5, GA6, GA7, GA8) ─────────
const r4Newer=observedAt=>({source:'threads-read',method:'threads-own-replies',connectionVersion:1,sourceAccountId:TID,replyIds:['801'],replyCount:1,replySetHash:'y'.repeat(64),latestReplyExternalId:'801',latestReplyAt:'2026-10-13T00:00:00.000Z',observedAt,complete:true});

test('GA1 (R4): 37 comments with a public own reply each: the request limit holds the page, and the next run reads only the 37th status and finishes',async t=>{
  const f=threadsFixture(t);f.enable();const ids=Array.from({length:37},(_,i)=>String(501+i));
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:ids.map((value,i)=>({id:String(801+i),replied_to:{id:value},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}))});
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'}]});
    if(path==='401/replies')return json({data:ids.map(value=>r3Comment({id:value,has_replies:true}))});
  });
  const first=await f.sync();assert.equal(first.status,'partial');assert.ok(first.coverage.partialReasons.includes('own-reply-status-limit'));
  assert.equal(f.calls.filter(call=>/^8\d\d$/.test(call.path)).length,36);assert.equal(inboxReplyState(f.row('537'),f.channel).alreadyAnswered,false);
  const kept=f.store.get('socialInboxConnections','th').progress.threads;assert.equal(kept.resumePostId,'401');assert.equal(kept.resumeReplyCursor,null);assert.ok(!kept.skipPostIds.includes('401'));
  assert.equal(kept.checkedReplyStatusIds.length,36);assert.ok(!kept.checkedReplyStatusIds.includes('837'));
  f.advance(1000);f.calls.length=0;const second=await f.sync();
  assert.equal(second.status,'scanned');assert.deepEqual(f.calls.filter(call=>/^8\d\d$/.test(call.path)).map(call=>call.path),['837']);
  for(const value of ids)assert.equal(inboxReplyState(f.row(value),f.channel).alreadyAnswered,true,value);
  assert.deepEqual(f.row('537').metaReplyProofIds,['837']);assert.equal(f.store.get('socialInboxConnections','th').progress.threads,null);
});

test('GA5 / GA8 (R4): proof a preview stored in the same millisecond the replies read started survives a late has_replies false',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  f.advance(1000);f.store.put('socialInbox',threadsKey('801'),r3Child());const newer=r4Newer(f.now());
  f.setHandler(path=>{if(path===TID+'/replies')return json({data:[]});if(path==='401/replies'){const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:newer,metaReplyProofIds:['801'],revision:live.revision+1});return json({data:[r3Comment({has_replies:false})]});}});
  await f.sync();const row=f.row('501');
  assert.deepEqual(row.externalReplyEvidence,newer);assert.deepEqual(row.metaReplyProofIds,['801']);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,true);
  assert.deepEqual(f.row('801').metaAccountReply,r3Child().metaAccountReply);
});

test('GA2 (R4): a HIDDEN status read before a preview stores 801 as public never erases that newer proof',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  f.advance(1000);let newer;
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'},{id:'802',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T02:00:00+0000'}]});
    if(path==='401/replies')return json({data:[r3Comment({has_replies:true})]});
    if(path==='801')return json({id:'801',hide_status:'HIDDEN'});
    // While GET /802 is in flight, a preview reads 801 as public and stores it.
    if(path==='802'){f.advance(5);newer=r4Newer(f.now());const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:newer,metaReplyProofIds:['801'],revision:live.revision+1});return json({id:'802',hide_status:'NOT_HUSHED'});}
  });
  await f.sync();const row=f.row('501');
  assert.deepEqual(row.externalReplyEvidence,newer);assert.deepEqual(row.metaReplyProofIds,['801']);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,true);
});

test('GA3 / GA7 (R4): has_replies false always unconfirms a stored own reply row; missing from the index is never a delete',async t=>{
  for(const [indexed,paging] of [[false,true],[false,false]]){
    const f=threadsFixture(t);f.enable();await f.sync();f.advance(1000);f.store.put('socialInbox',threadsKey('801'),r3Child());
    assert.equal(inboxReplyState(f.row('801'),f.channel).isAccountReply,true);
    f.setHandler(path=>path===TID+'/replies'?json({data:indexed?[{id:'801',replied_to:{id:'501'},root_post:{id:'401'}}]:[{id:'899',replied_to:{id:'599'},root_post:{id:'401'}}],...(paging?{paging:{next:'n',cursors:{after:'c'}}}:{})}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);
    await f.sync();const child=f.row('801');
    assert.deepEqual(child.metaAccountReply,{source:'threads-read',connectionVersion:1,confirmed:false,hidden:false,deleted:false},'paging '+paging);
    assert.equal(inboxReplyState(child,f.channel).isAccountReply,false);assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,false);
    // A row already marked deleted keeps it.
    f.advance(1000);f.store.put('socialInbox',threadsKey('801'),{...r3Child(),metaAccountReply:{...r3Child().metaAccountReply,deleted:true}});await f.sync();
    assert.deepEqual({confirmed:f.row('801').metaAccountReply.confirmed,deleted:f.row('801').metaAccountReply.deleted},{confirmed:false,deleted:true});
  }
});

test('GA6 (R4): GET /{reply-id} without hide_status is unknown: never public proof, and earlier proof is left as it is',async t=>{
  const f=threadsFixture(t);f.enable();f.setHandler(path=>path==='801'?json({id:'801'}):null);
  const result=await f.sync();assert.equal(result.status,'partial');assert.ok(result.coverage.partialReasons.includes('own-reply-status-unknown'));
  assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,false);assert.equal(f.row('501').externalReplyEvidence,null);
  f.setHandler(null);f.advance(1000);await f.sync();assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  f.setHandler(path=>path==='801'?json({id:'801'}):null);f.advance(1000);await f.sync();
  assert.deepEqual(f.row('501').metaReplyProofIds,['801']);assert.equal(inboxReplyState(f.row('501'),f.channel).alreadyAnswered,true);
});

// ───────── 2026-12-08 GPT R5 cross review (GA1, GA3, GA4, GA6, GA7, GA8, GA9) ─────────
test('GA1 / GA6 (R5): 37 own reply statuses without hide_status never starve the 38th reply or the next post',async t=>{
  const f=threadsFixture(t);f.enable();const ids=Array.from({length:38},(_,i)=>String(501+i));
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:ids.map((value,i)=>({id:String(801+i),replied_to:{id:value},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}))});
    if(path===TID+'/threads')return json({data:[{id:'401',permalink:'https://www.threads.net/@synk/post/AAA'},{id:'402',permalink:'https://www.threads.net/@synk/post/BBB'}]});
    if(path==='401/replies')return json({data:ids.map(value=>r3Comment({id:value,has_replies:true}))});
    if(path==='402/replies')return json({data:[r3Comment({id:'601',root_post:{id:'402'},replied_to:{id:'402'}})]});
    if(path==='838')return json({id:'838',hide_status:'NOT_HUSHED'});
    if(/^8\d\d$/.test(path))return json({id:path});
  });
  const first=await f.sync();assert.equal(first.status,'partial');assert.equal(f.row('601'),null);
  const kept=f.store.get('socialInboxConnections','th').progress.threads;assert.equal(kept.resumePostId,'401');assert.equal(kept.checkedReplyStatusIds.length,36);
  f.calls.length=0;await f.sync();
  assert.deepEqual(f.calls.filter(call=>/^8\d\d$/.test(call.path)).map(call=>call.path),['837','838']);
  assert.equal(inboxReplyState(f.row('538'),f.channel).alreadyAnswered,true);assert.deepEqual(f.row('538').metaReplyProofIds,['838']);
  for(const value of ids.slice(0,37))assert.equal(inboxReplyState(f.row(value),f.channel).alreadyAnswered,false,value);
  assert.ok(f.row('601'));assert.equal(f.row('601').nativePostId,'402');
});

test('GA4 / GA8 / GA9 (R5): proof a preview stored in the same millisecond just before the replies read is cleared by has_replies false',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  // No clock advance: the preview's observedAt equals the time the next read starts.
  f.store.put('socialInbox',threadsKey('801'),r3Child());const live=f.row('501');
  f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:r4Newer(f.now()),metaReplyProofIds:['801'],revision:live.revision+1});
  await f.sync();const row=f.row('501');
  assert.equal(row.externalReplyEvidence,null);assert.deepEqual(row.metaReplyProofIds,[]);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,false);
  assert.equal(f.row('801').metaAccountReply.confirmed,false);
});

test('GA5 (R4, R5): proof a preview stored in the same millisecond after the replies read started survives has_replies false without a clock advance',async t=>{
  const f=threadsFixture(t);f.enable();
  f.setHandler(path=>path===TID+'/replies'?json({data:[]}):path==='401/replies'?json({data:[r3Comment({has_replies:false})]}):null);await f.sync();
  f.store.put('socialInbox',threadsKey('801'),r3Child());const newer=r4Newer(f.now());
  f.setHandler(path=>{if(path===TID+'/replies')return json({data:[]});if(path==='401/replies'){const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:newer,metaReplyProofIds:['801'],revision:live.revision+1});return json({data:[r3Comment({has_replies:false})]});}});
  await f.sync();const row=f.row('501');
  assert.deepEqual(row.externalReplyEvidence,newer);assert.deepEqual(row.metaReplyProofIds,['801']);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,true);
  assert.deepEqual(f.row('801').metaAccountReply,r3Child().metaAccountReply);
});

test('GA3 / GA7 (R5): a HIDDEN status whose GET /{reply-id} started after a preview stored 801 as public clears that proof',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();assert.deepEqual(f.row('501').metaReplyProofIds,['801']);
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'}]});
    // After the comment list request started (same millisecond), a preview stores 801 as public.
    if(path==='401/replies'){const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:r4Newer(f.now()),metaReplyProofIds:['801'],revision:live.revision+1});return json({data:[r3Comment({has_replies:true})]});}
    // GET /801 starts after that preview, so its HIDDEN answer is the newest observation.
    if(path==='801')return json({id:'801',hide_status:'HIDDEN'});
  });
  await f.sync();const row=f.row('501');
  assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,false);assert.equal(row.externalReplyEvidence,null);assert.deepEqual(row.metaReplyProofIds,[]);
});

test('GA2 (R4, R5): a HIDDEN status read before a preview stores 801 as public keeps that proof without any clock advance',async t=>{
  const f=threadsFixture(t);f.enable();await f.sync();assert.deepEqual(f.row('501').metaReplyProofIds,['801']);let newer;
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:[{id:'801',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T01:00:00+0000'},{id:'802',replied_to:{id:'501'},root_post:{id:'401'},timestamp:'2026-10-12T02:00:00+0000'}]});
    if(path==='401/replies')return json({data:[r3Comment({has_replies:true})]});
    if(path==='801')return json({id:'801',hide_status:'HIDDEN'});
    if(path==='802'){newer=r4Newer(f.now());const live=f.row('501');f.store.put('socialInbox',live.id,{...live,externalReplyEvidence:newer,metaReplyProofIds:['801'],revision:live.revision+1});return json({id:'802',hide_status:'NOT_HUSHED'});}
  });
  await f.sync();const row=f.row('501');
  assert.deepEqual(row.externalReplyEvidence,newer);assert.deepEqual(row.metaReplyProofIds,['801']);assert.equal(inboxReplyState(row,f.channel).alreadyAnswered,true);
});

test('Threads scanDue stops cleanly with budget-headroom and saves resume progress when hourly budget is low',async t=>{
  const f=threadsFixture(t),now=Date.parse(f.now());f.enable();let serial=0;
  f.store.put('socialInboxRequests','th',{times:Array(145).fill(now-60000),retryAt:null});
  f.setHandler(path=>{
    if(path===TID+'/replies')return json({data:[]});
    if(path===TID+'/threads')return json({data:Array.from({length:10},(_,i)=>({id:String(401+i),permalink:'https://www.threads.net/@synk/post/P'+i}))});
    const m=path.match(/^(4\d\d)\/replies$/);if(m){serial++;return json({data:[r3Comment({id:String(5000+serial),root_post:{id:m[1]},replied_to:{id:m[1]},has_replies:false})],paging:{next:'https://graph.threads.net/next',cursors:{after:'c-'+serial}}});}
    return null;
  });
  const result=await f.provider.scanDue();assert.equal(result.checked,1);assert.equal(result.failed,0);assert.ok(result.imported>0);
  const saved=f.store.get('socialInboxConnections','th');
  assert.equal(saved.lastStatus,'partial');assert.equal(saved.lastErrorCode,null);assert.equal(saved.coverage.requestsLimit,15);assert.equal(saved.coverage.requestsUsed,15);
  assert.ok(saved.coverage.partialReasons.includes('budget-headroom'),JSON.stringify(saved.coverage.partialReasons));assert.equal(saved.coverage.resumePending,true);
  assert.equal(f.provider.capability(f.channel).intervalMinutes,5);
  // GB5: the resume place itself is saved, and the next scan an hour later reads on from exactly that cursor.
  const resume=saved.progress.threads;assert.notEqual(resume,null);assert.ok(resume.resumePostId,'resumePostId is saved');assert.ok(resume.resumeReplyCursor,'resumeReplyCursor is saved');
  const firstRows=f.store.all('socialInbox').length;f.advance(3600000);const start=f.calls.length;
  const next=await f.provider.scanDue();assert.equal(next.checked,1);assert.equal(next.failed,0);assert.ok(next.imported>0,'the rest of the comments are collected');
  const resumed=f.calls.slice(start).find(call=>call.path===resume.resumePostId+'/replies'&&call.url.searchParams.get('after')===resume.resumeReplyCursor);
  assert.ok(resumed,'the saved reply cursor '+resume.resumeReplyCursor+' of post '+resume.resumePostId+' is read');
  assert.ok(f.store.all('socialInbox').length>firstRows);
});

test('R4-GA1 YouTube pass stopped by local budget before reading commentThreads keeps existing recentCatchup and historyPageToken',async t=>{
  const f=youtubeFixture(t);f.enable();await f.sync();f.advance(30*60000);const now=Date.parse(f.now());
  const cur=f.store.get('socialInboxConnections','yt');
  const gaps=Array.from({length:5},(_,i)=>({token:'gap-'+i,skip:[],beforeRevision:cur.progress.revision}));
  f.store.put('socialInboxConnections','yt',{...cur,progress:{...cur.progress,historyPending:true,historyPageToken:'hist-tok',historySkipIds:[],historyFullSweep:false,gapResweepNeeded:false,recentGapLost:false,recentCatchup:gaps,replyCursors:[]}});
  f.store.put('socialInboxRequests','yt',{times:Array(145).fill(now-60000),retryAt:null});
  f.setHandler(url=>{
    if(url.pathname==='/youtube/v3/channels'){const row=f.store.get('socialInboxRequests','yt');f.store.put('socialInboxRequests','yt',{...row,times:[...row.times,...Array(160-row.times.length).fill(now)]});return json({items:[{id:YT_CHANNEL}]});}
    return null;
  });
  const result=await f.provider.scanDue();assert.equal(result.checked,1,'the scheduled scan really starts 30 minutes after the last attempt');assert.equal(result.failed,0);
  const prog=f.store.get('socialInboxConnections','yt').progress;
  assert.equal(prog.historyPageToken,'hist-tok','history cursor is not reset');assert.equal(prog.recentCatchup.length,5);assert.equal(prog.recentCatchup[0].token,'gap-0');
});

test('YouTube scheduled scans wait 30 minutes between runs (one shared daily project quota); a manual sync is not held',async t=>{
  const f=youtubeFixture(t);f.enable();
  const first=await f.provider.scanDue();assert.equal(first.checked,1);assert.equal(first.failed,0);
  const afterFirst=f.calls.length;assert.ok(afterFirst>0);
  f.advance(6*60000);assert.equal((await f.provider.scanDue()).checked,0,'not due 6 minutes later');assert.equal(f.calls.length,afterFirst,'no YouTube read');
  f.advance(23*60000);assert.equal((await f.provider.scanDue()).checked,0,'not due 29 minutes later');assert.equal(f.calls.length,afterFirst,'no YouTube read');
  f.advance(60000-1);assert.equal((await f.provider.scanDue()).checked,0,'not due 1 ms before 30 minutes');assert.equal(f.calls.length,afterFirst,'no YouTube read');
  f.advance(1);const due=await f.provider.scanDue();assert.equal(due.checked,1,'due exactly 30 minutes later');assert.equal(due.failed,0);
  const afterDue=f.calls.length;assert.ok(afterDue>afterFirst);
  f.advance(60000);await f.sync();assert.ok(f.calls.length>afterDue,'a manual sync reads right away');
});

test('Meta real-time usage parser and throttle evaluator handle X-App-Usage, X-Business-Use-Case-Usage, malformed headers, regain cooldown, independent scope merge and 15m TTL',()=>{
  const at='2026-10-13T00:00:00.000Z',nowMs=Date.parse(at);
  assert.equal(parseMetaUsageHeaders(null,at),null);
  assert.equal(parseMetaUsageHeaders(new Headers({'x-app-usage':'{broken','x-business-use-case-usage':'x'.repeat(20000)}),at),null);
  assert.equal(parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":-5,"total_time":"bad"}'}),at),null);
  const appOnly=parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":65,"total_cputime":22,"total_time":30}'}),at);
  assert.deepEqual({pct:appOnly.pct,callCount:appOnly.callCount,cpuTime:appOnly.cpuTime,totalTime:appOnly.totalTime,regainMinutes:appOnly.regainMinutes,regainUntil:appOnly.regainUntil,source:appOnly.source,observedAt:appOnly.observedAt},{pct:65,callCount:65,cpuTime:22,totalTime:30,regainMinutes:0,regainUntil:null,source:'app',observedAt:at});
  assert.equal(evaluateMetaThrottle(appOnly,nowMs).level,'slow');
  assert.equal(evaluateMetaThrottle(appOnly,nowMs+META_USAGE_TTL_MS+1).level,'normal');
  assert.equal(evaluateMetaThrottle(appOnly,nowMs+META_USAGE_TTL_MS+1).usage,null);
  const both=parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":45,"total_cputime":10,"total_time":10}','x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":30,"total_cputime":82,"total_time":50,"estimated_time_to_regain_access":20}]}'}),at);
  assert.deepEqual({pct:both.pct,callCount:both.callCount,cpuTime:both.cpuTime,totalTime:both.totalTime,regainMinutes:both.regainMinutes,source:both.source,observedAt:both.observedAt},{pct:82,callCount:45,cpuTime:82,totalTime:50,regainMinutes:20,source:'app+buc',observedAt:at});
  assert.equal(evaluateMetaThrottle(both,nowMs+META_USAGE_TTL_MS+60000).level,'pause','active regain cooldown keeps pause past 15m TTL');
  assert.equal(evaluateMetaThrottle(both,nowMs+21*60000).level,'normal','expires after regainMinutes passes');
  // GA4 / A3 / CA5: multi-hour regain cooldown (120m) is honored past 61m, and absurd values cap at 24h (1440m)
  const longBuc=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":10,"estimated_time_to_regain_access":120}]}'}),at);
  assert.equal(evaluateMetaThrottle(longBuc,nowMs+61*60000).level,'pause','120m regain cooldown stays paused at 61m');
  assert.equal(evaluateMetaThrottle(longBuc,nowMs+119*60000).level,'pause','120m regain cooldown stays paused at 119m');
  assert.equal(evaluateMetaThrottle(longBuc,nowMs+121*60000).level,'normal','120m regain cooldown expires at 121m');
  const capped=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":10,"estimated_time_to_regain_access":9999}]}'}),at);
  assert.equal(capped.regainMinutes,1440,'absurd regainMinutes is capped at 24h (1440m)');
  assert.equal(evaluateMetaThrottle(capped,nowMs+1441*60000).level,'normal');
  // GA4: a newer X-App-Usage-only response never wipes an active BUC regain cooldown
  const newerApp=parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":20,"total_cputime":10,"total_time":10}'}),'2026-10-13T00:05:00.000Z');
  const mergedWithBuc=mergeMetaUsage(longBuc,newerApp);
  assert.equal(mergedWithBuc.source,'app+buc');
  assert.equal(evaluateMetaThrottle(mergedWithBuc,Date.parse('2026-10-13T00:30:00.000Z')).level,'pause','active BUC regain survives a later X-App-Usage-only response');
  const older={...appOnly,pct:95,observedAt:'2026-10-12T23:55:00.000Z',app:{...appOnly.app,pct:95,callCount:95,observedAt:'2026-10-12T23:55:00.000Z'}};
  assert.equal(mergeMetaUsage(appOnly,older).pct,65,'older observation never overwrites newer usage');
  assert.equal(mergeMetaUsage(older,appOnly).pct,65,'newer observation replaces older usage');
  // GA1: app bucket is shared ONLY for credentials carrying a verified appId
  assert.equal(metaAppBucketKey({platform:'instagram'},{authType:'instagram-login'}),null);
  assert.equal(metaAppGroupId({platform:'instagram'},{authType:'instagram-login'}),null);
  assert.equal(metaAppBucketKey({platform:'instagram'},{authType:'instagram-login',appId:'991122'}),'__meta_app__:991122');
  const g1=metaAppGroupId({platform:'instagram'},{authType:'instagram-login',appId:'991122'});
  assert.ok(g1&&g1.startsWith('app:')&&!g1.includes('991122'));
  // GA2: BUC ignores unrelated ads_management/ads_insights types and unrelated business account IDs
  const mixedBuc=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':JSON.stringify({'100':[{type:'pages',call_count:24,total_cputime:10,total_time:12},{type:'ads_management',call_count:96,total_cputime:92,total_time:90,estimated_time_to_regain_access:10}],'999':[{type:'pages',call_count:95,estimated_time_to_regain_access:30}]})}),at,{platform:'facebook',accountId:'100'});
  assert.equal(mixedBuc.pct,24,'GA2: ignores ads_management and unrelated account 999');
  assert.equal(mixedBuc.regainMinutes,0);
  assert.equal(evaluateMetaThrottle(mixedBuc,nowMs).level,'normal');
  // Instagram BUC rows typed instagram_basic / instagram_manage_comments count toward comment throttling (both explicit platform and default fallback, A3); ads_management stays ignored.
  for(const type of ['instagram_basic','instagram_manage_comments','instagram_graph_api']){
    const row=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':JSON.stringify({'100':[{type,call_count:91,estimated_time_to_regain_access:12},{type:'ads_management',call_count:99,estimated_time_to_regain_access:60}]})}),at,{platform:'instagram',accountId:'100'});
    assert.equal(row.pct,91,type);assert.equal(row.regainMinutes,12,type);
    const fallback=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':JSON.stringify({'100':[{type,call_count:88,estimated_time_to_regain_access:9}]})}),at,{accountId:'100'});
    assert.equal(fallback.pct,88,'A3 default BUC fallback '+type);
  }
  assert.equal(parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':JSON.stringify({'100':[{type:'ads_management',call_count:99,estimated_time_to_regain_access:60}]})}),at,{platform:'instagram',accountId:'100'}),null,'ads_management alone is not comment usage');
  // GA6: multi-business BUC with no key matching known accountId/businessId does NOT aggregate unrelated businesses; matching businessId works; single-key business header works
  const multiBizHeaders=new Headers({'x-business-use-case-usage':JSON.stringify({'900':[{type:'pages',call_count:24}],'999':[{type:'pages',call_count:95,estimated_time_to_regain_access:10}]})});
  assert.equal(parseMetaUsageHeaders(multiBizHeaders,at,{platform:'facebook',accountId:'100'}),null,'GA6: ambiguous multi-business BUC never sums unrelated business 999');
  assert.equal(parseMetaUsageHeaders(multiBizHeaders,at,{platform:'facebook',accountId:'100',businessId:'900'}).pct,24,'GA6: explicit businessId selects business 900 only');
  assert.equal(parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':JSON.stringify({'900':[{type:'pages',call_count:65}]})}),at,{platform:'facebook',accountId:'100'}).pct,65,'single business key on channel response is parsed');
  // GA3: combined app pause (15m) + shorter BUC regain (5m) reports pauseUntil as the later unblock instant (00:15:00), and is unblocked right at pauseUntil
  const appAndShortBuc=parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":88}','x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":40,"estimated_time_to_regain_access":5}]}'}),'2026-10-13T00:00:00.000Z',{platform:'instagram',accountId:'100'});
  const evBoth=evaluateMetaThrottle(appAndShortBuc,Date.parse('2026-10-13T00:00:00.000Z'));
  assert.equal(evBoth.level,'pause');assert.equal(evBoth.pauseUntil,'2026-10-13T00:15:00.000Z','GA3: pauseUntil is max(app TTL 00:15, BUC regain 00:05)');
  assert.equal(evaluateMetaThrottle(appAndShortBuc,Date.parse('2026-10-13T00:05:00.000Z')).level,'pause');
  assert.equal(evaluateMetaThrottle(appAndShortBuc,Date.parse('2026-10-13T00:15:00.000Z')).level,'normal','GA3: unblocked right at pauseUntil');
  // GA3 / A1 / CA1: merging newer BUC observations never drifts regainUntil past the original exact deadline
  const r0=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":90,"estimated_time_to_regain_access":20}]}'}),'2026-10-13T00:00:00.000Z',{platform:'instagram',accountId:'100'});
  const r1=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":85,"estimated_time_to_regain_access":19}]}'}),'2026-10-13T00:00:15.000Z',{platform:'instagram',accountId:'100'});
  const r2=parseMetaUsageHeaders(new Headers({'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":30,"estimated_time_to_regain_access":0}]}'}),'2026-10-13T00:00:30.000Z',{platform:'instagram',accountId:'100'});
  const m1=mergeMetaUsage(r0,r1),m2=mergeMetaUsage(m1,r2);
  assert.equal(m1.regainUntil,'2026-10-13T00:20:00.000Z','GA3: exact regainUntil preserved across 15s merge');
  assert.equal(m2.regainUntil,'2026-10-13T00:20:00.000Z','CA1: exact regainUntil preserved across 30s merge');
  assert.equal(evaluateMetaThrottle(m2,Date.parse('2026-10-13T00:19:59.000Z')).level,'pause');
  assert.equal(evaluateMetaThrottle(m2,Date.parse('2026-10-13T00:20:00.000Z')).level,'normal','GA3: resumes exactly at 00:20:00 with zero rounding drift');
});

test('Meta sync persists X-App-Usage headers, preserves metaUsage across headerless reserveRequest, halts mid-scan & manual sync on pause, and shares app-level throttling only across same verified appId',async t=>{
  const f=fixture(t);f.enable();let serial=0,usageHeader='{"call_count":68,"total_cputime":12,"total_time":18}',emitHeader=true;
  f.store.setSecret('channel:channel',{...f.credentials,appId:'app-shared-1'});
  const secondChannel={id:'channel-2',platform:'instagram',externalId:'202',handle:'synk2',ownerIds:[f.member.id],teamId:'a',active:true,connectionVersion:1};
  const unverifiedChannel={id:'channel-3',platform:'instagram',externalId:'303',handle:'synk3',ownerIds:[f.member.id],teamId:'a',active:true,connectionVersion:1};
  const otherAppChannel={id:'channel-4',platform:'instagram',externalId:'404',handle:'synk4',ownerIds:[f.member.id],teamId:'a',active:true,connectionVersion:1};
  for(const ch of [secondChannel,unverifiedChannel,otherAppChannel])f.store.put('channels',ch.id,ch);
  f.store.setSecret('channel:'+secondChannel.id,{...f.credentials,appId:'app-shared-1',accessToken:'synthetic-meta-user-secret-2'});
  f.store.setSecret('channel:'+unverifiedChannel.id,{...f.credentials,accessToken:'synthetic-meta-user-secret-3'});
  f.store.setSecret('channel:'+otherAppChannel.id,{...f.credentials,appId:'app-other-2',accessToken:'synthetic-meta-user-secret-4'});
  f.provider.configure(f.admin,{channelId:secondChannel.id,enabled:true});
  f.setHandler((path,url,init)=>{
    const headers=emitHeader&&usageHeader?{'x-app-usage':usageHeader}:{};
    const isSecond=init?.headers?.Authorization==='Bearer synthetic-meta-user-secret-2';
    if(path==='me')return json(isSecond?{id:'202',username:'synk2',name:'SYNK 2'}:{id:'100',username:'synk',name:'SYNK'},200,headers);
    if(path==='202/media')return json({data:[]},200,headers);
    if(path==='100/media')return json({data:Array.from({length:10},(_,i)=>({id:String(200+i),permalink:'https://www.instagram.com/p/M'+i+'/',timestamp:'2026-10-13T00:00:00Z'}))},200,headers);
    if(/^2\d\d\/comments$/.test(path)){serial++;return json({data:[{id:String(6000+serial),text:'댓글 '+serial,timestamp:'2026-10-13T00:00:00Z',username:'reader',from:{id:'900'}}],paging:{next:'https://graph.instagram.com/next',cursors:{after:'c-'+serial}}},200,headers);}
    return null;
  });
  await f.sync(undefined,{maxRequests:3});
  const capSlow=f.provider.capability(f.channel);
  assert.equal(capSlow.throttleLevel,'slow');assert.equal(capSlow.metaUsage.pct,68);assert.ok(capSlow.metaAppGroup);
  assert.equal(f.provider.capability(secondChannel).throttleLevel,'slow','GA3: sibling channel with same verified appId inherits slow state');
  assert.equal(f.provider.capability(unverifiedChannel).throttleLevel,'normal','GA1: unverified token without appId stays isolated');
  assert.equal(f.provider.capability(otherAppChannel).throttleLevel,'normal','GA1: channel with different appId stays isolated');
  // CA2: a subsequent sync with NO usage headers preserves stored metaUsage through reserveRequest()
  emitHeader=false;
  f.advance(6*60000);
  const slowScan=await f.provider.scanDue();
  assert.ok(slowScan.checked>=1);
  assert.equal(f.store.get('socialInboxConnections','channel').coverage.requestsLimit,25,'slow halves SCAN_REQUESTS from 50 to 25');
  assert.equal(f.store.get('socialInboxRequests','channel').metaUsage.pct,68,'CA2: headerless sync reserveRequest preserves metaUsage');
  // GA2: mid-scan 88% on /me stops before 100/media with 0 extra GETs, and blocks manual sync() + same-app sibling channel
  emitHeader=true;usageHeader='{"call_count":88,"total_cputime":20,"total_time":40}';
  f.advance(6*60000);
  const midStart=f.calls.length;
  const midRes=await f.sync(undefined,{maxRequests:10});
  assert.equal(f.calls.length-midStart,1,'GA2: stops immediately after /me returns 88% with 0 extra GETs');
  assert.equal(midRes.status,'partial');assert.ok(midRes.coverage.partialReasons.includes('budget-headroom'));
  assert.equal(f.provider.capability(f.channel).throttleLevel,'pause');
  assert.equal(f.provider.capability(secondChannel).throttleLevel,'pause','GA3: sibling channel sees app-wide pause');
  assert.equal(f.provider.capability(unverifiedChannel).throttleLevel,'normal','GA1: unverified sibling not paused');
  assert.equal(f.provider.capability(otherAppChannel).throttleLevel,'normal','GA1: other appId sibling not paused');
  const beforePauseCalls=f.calls.length;
  await assert.rejects(f.sync(),err=>err.code==='RATE_LIMIT'&&err.status===429&&err.metaUsageThrottled===true&&typeof err.nextRetryAt==='string'&&err.metaThrottle?.level==='pause','CB4: manual sync pause includes nextRetryAt and metaThrottle');
  await assert.rejects(f.provider.sync(f.member,{channelId:secondChannel.id}),{code:'RATE_LIMIT',status:429,metaUsageThrottled:true},'GA3: manual sync on sibling channel refuses while app is paused');
  f.advance(6*60000);
  const pausedScan=await f.provider.scanDue();
  assert.equal(pausedScan.checked,0,'scanDue skips both paused Meta channels');assert.equal(f.calls.length,beforePauseCalls);
  // After 15m TTL passes, throttle recovers to normal; BUC-only pause on channel 1 does NOT throttle channel 2 (GA3)
  f.advance(10*60000);
  assert.equal(f.provider.capability(f.channel).throttleLevel,'normal');
  assert.equal(f.provider.capability(secondChannel).throttleLevel,'normal');
  f.setHandler(path=>{
    if(path==='me')return json({id:'100',username:'synk',name:'SYNK'},200,{'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":90,"estimated_time_to_regain_access":20}]}'});
    return null;
  });
  await f.sync(undefined,{maxRequests:3});
  assert.equal(f.provider.capability(f.channel).throttleLevel,'pause');
  assert.equal(f.provider.capability(secondChannel).throttleLevel,'normal','GA3: BUC-only pause stays isolated to channel 1');
});

test('GB3: facebook-user scan paused by me/accounts 88% usage saves clean partial result before /me instead of lastStatus error',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.enable();
  f.setHandler(path=>{
    if(path==='me/accounts')return json({data:[{id:'100',access_token:'synthetic-meta-page-secret',tasks:['MODERATE']}]},200,{'x-app-usage':'{"call_count":88,"total_cputime":15,"total_time":20}'});
    return null;
  });
  const scan=await f.provider.scanDue();
  assert.equal(scan.checked,1);assert.equal(scan.failed,0,'GB3: paused after me/accounts is not counted as failed');
  const saved=f.store.get('socialInboxConnections','channel');
  assert.equal(saved.lastStatus,'partial');assert.equal(saved.lastErrorCode,null);assert.ok(saved.coverage.partialReasons.includes('budget-headroom'));
  assert.equal(f.calls.filter(c=>new URL(c.url).pathname.endsWith('/me')).length,0,'GB3: /me was not called after 88% pause');
  // GA3: manual sync paused by both app 88% (15m) and BUC regain 5m returns nextRetryAt = 15m and succeeds right at nextRetryAt
  const f2=fixture(t);f2.enable();
  f2.store.put('socialInboxRequests','channel',{times:[],retryAt:null,metaUsage:parseMetaUsageHeaders(new Headers({'x-app-usage':'{"call_count":88}','x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":40,"estimated_time_to_regain_access":5}]}'}),'2026-10-13T00:00:00.000Z',{platform:'instagram',accountId:'100'})});
  let retryAt=null;
  await assert.rejects(f2.sync(),err=>{retryAt=err.nextRetryAt;return err.code==='RATE_LIMIT'&&err.status===429&&err.metaUsageThrottled===true;});
  assert.equal(retryAt,'2026-10-13T00:15:00.000Z','GA3: nextRetryAt waits for both app TTL and BUC regain');
  f2.advance(15*60000);
  const okAfterRetry=await f2.sync();
  assert.equal(okAfterRetry.status,'scanned','GA3: retrying exactly at nextRetryAt succeeds');
});

test('with the shared owner cache a YouTube scan checks channel ownership once per connection, never caches a mismatch and still reads comments',async t=>{
  let at=Date.parse('2026-12-07T00:00:00.000Z');const cache=createYoutubeOwnerCache({now:()=>at});
  const f=youtubeFixture(t,{youtubeOwnerCache:cache});f.enable();
  const ownerReads=()=>f.calls.filter(call=>new URL(call.url).pathname==='/youtube/v3/channels').length,threadReads=()=>f.calls.filter(call=>new URL(call.url).pathname==='/youtube/v3/commentThreads').length;
  f.setHandler(url=>url.pathname==='/youtube/v3/channels'?json({items:[{id:'UC'+'z'.repeat(22)}]}):null);
  await assert.rejects(f.sync(),{code:'ACCOUNT_MISMATCH'});assert.equal(ownerReads(),1);
  f.setHandler(null);f.enable();f.advance(30*60000);at+=30*60000;
  const first=await f.provider.scanDue();assert.equal(first.checked,1);assert.equal(first.failed,0);assert.equal(ownerReads(),2,'a rejected check is asked again');const threads=threadReads();assert.ok(threads>0);
  f.advance(30*60000);at+=30*60000;
  f.store.setSecret('channel:yt',{...f.credentials,accessToken:'synthetic-google-secret-renewed',expiresAt:'2026-12-07T09:00:00.000Z'});
  const due=await f.provider.scanDue();assert.equal(due.checked,1);assert.equal(due.failed,0);
  assert.equal(ownerReads(),2,'the passed owner check is reused 30 minutes later, after the access token was renewed');assert.ok(threadReads()>threads,'comments are still read');
  f.advance(30*60000);at+=6*60*60000;
  assert.equal((await f.provider.scanDue()).checked,1);assert.equal(ownerReads(),3,'an expired owner check is asked again');
  const sharedPass=()=>cache.start(f.store.get('channels','yt'),f.store.secret('channel:yt')).verified(f.channel.externalId);
  assert.equal(sharedPass(),true,'the scan stored its pass under the identity every reader of the cache uses');
  // Another reader stores a fresh pass while this scan's check is in flight; the scan's failed check must drop it.
  f.setHandler(url=>{if(url.pathname!=='/youtube/v3/channels')return null;cache.start(f.store.get('channels','yt'),f.store.secret('channel:yt')).passed(f.channel.externalId);return json({items:[{id:'UC'+'z'.repeat(22)}]});});
  f.advance(30*60000);at+=6*60*60000;
  assert.equal((await f.provider.scanDue()).failed,1);assert.equal(ownerReads(),4,'once the pass expired the scan asks again and sees another channel');
  assert.equal(sharedPass(),false,'a failed scan check drops the pass another reader just stored');
});
