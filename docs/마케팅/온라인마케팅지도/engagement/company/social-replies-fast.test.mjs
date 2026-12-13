import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from './store.mjs';
import {createSocialReplies} from './social-replies.mjs';
import {createSocialRoutes} from './social-routes.mjs';
import {createSocialMarketingService} from './social-marketing.mjs';
import {createSocialInboxProvider} from './social-inbox-provider.mjs';

// quickSend (one-step reply with cached account / post checks) and deleteComment (spam deletion with an audit ledger).
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const empty=(status=204)=>new Response(null,{status});
const pathOf=url=>new URL(url).pathname.replace(/^\/v[\d.]+\//,'');
function fixture(t,{platform='instagram',authType=platform==='instagram'?'instagram-login':'facebook-page',plainIds=false}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-social-fast-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const member={id:'member',role:'member',active:true,teamId:'a'},other={id:'other',role:'member',active:true,teamId:'a'};for(const user of [member,other])store.put('users',user.id,user);
  const channel={id:'channel',platform,externalId:'100',handle:'synk',displayName:'SYNK',ownerIds:[member.id,other.id],teamId:'a',active:true,connectionVersion:1};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-meta-secret',authType,apiVersion:'v26.0',scope:platform==='instagram'?'instagram_business_basic instagram_business_manage_comments':'pages_show_list pages_read_engagement pages_read_user_content pages_manage_engagement'};store.setSecret('channel:channel',credentials);
  const ig=platform==='instagram',comments={};
  const add=(id,fields={})=>{const externalId=ig||plainIds?id:'200_'+id,row={id:'inbox-'+id,channelId:'channel',revision:1,kind:'comment',source:'api:'+platform,sourceAccountId:'100',externalId,nativePostId:ig?'200':'100_200',parentExternalId:null,text:'질문 '+id,author:'reader',url:ig?'https://www.instagram.com/p/ABC/':'https://www.facebook.com/100/posts/200',importedAt:'2026-10-13T00:00:00.000Z',status:'open',outboundSent:false,...fields};store.put('socialInbox',row.id,row);comments[externalId]={author:'900',replies:[],...comments[externalId]};return row;};
  let at='2026-10-13T00:00:00.000Z',handler,posted=0;const calls=[];
  const fetchImpl=async(url,init)=>{calls.push({url,init,path:pathOf(url),method:init.method});const path=pathOf(url),special=await handler?.(path,new URL(url),init);if(special)return special;
    if(path==='me/accounts')return json({data:[{id:'100',access_token:'synthetic-page-secret',tasks:['MODERATE']}]});
    if(path==='me'||path==='100')return json({id:'100',username:'synk',name:'SYNK'});
    if(path==='200')return json({id:'200',owner:{id:'100'}});
    if(path==='100_200')return json({id:'100_200',from:{id:'100'}});
    const row=store.all('socialInbox').find(r=>r.externalId===path),replyPath=path.match(/^(.+)\/(replies|comments)$/);
    if(row&&init.method==='DELETE')return json({success:true});
    if(row&&init.method==='GET'){const remote=comments[path],parent=row.parentExternalId;return json(ig?{id:path,text:row.text,username:'reader',media:{id:'200'},from:{id:remote.author,username:'reader'},...(parent?{parent_id:parent}:{}),...(new URL(url).searchParams.get('fields').includes('replies')?{replies:{data:remote.replies}}:{})}:{id:path,message:row.text,from:{id:remote.author},object:{id:'100_200'},can_comment:true,...(parent?{parent:{id:parent}}:{})});}
    if(replyPath&&init.method==='POST'){posted++;return json({id:String(800+posted)});}
    if(replyPath&&init.method==='GET')return json({data:comments[replyPath[1]]?.replies||[]});
    throw Error('Unexpected fake endpoint '+init.method+' '+path);
  };
  const clock=()=>at,service=createSocialReplies({store,fetchImpl,clock});
  const quick=(id,extra={},user=member)=>service.quickSend(user,{inboxId:'inbox-'+id,revision:store.get('socialInbox','inbox-'+id).revision,text:'고마워요 '+id,...extra});
  const remove=(id,extra={},user=member)=>service.deleteComment(user,{inboxId:'inbox-'+id,revision:store.get('socialInbox','inbox-'+id).revision,reason:'광고 댓글',...extra});
  const since=start=>calls.slice(start);
  return {store,member,other,channel,credentials,comments,add,calls,service,quick,remove,since,fetchImpl,clock,setHandler:value=>handler=value,advance:ms=>at=new Date(Date.parse(at)+ms).toISOString()};
}

test('Facebook quickSend allows omitted authors but protects matching text, Instagram and deletion',async t=>{
  const f=fixture(t,{platform:'facebook'});
  for(const id of ['301','302','303']){
    const row=f.add(id);
    f.comments[row.externalId].replies=[{id:'701',message:id==='302'?' 고마워요 302 ':'다른 의견'}];
  }
  const {attempt}=await f.quick('301');
  assert.equal(attempt.status,'sent');
  assert.deepEqual(f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds,['701']);
  const evidence=f.store.get('socialInbox','inbox-301').externalReplyEvidence;
  assert.equal(evidence.complete,false);
  assert.equal(evidence.unattributedCount,1);
  await assert.rejects(f.quick('302'),{code:'REPLY_AUTHOR_UNVERIFIED'});
  await assert.rejects(f.remove('303',{allowFacebookUnattributed:true}),{code:'REPLY_AUTHOR_UNVERIFIED'});
  assert.deepEqual(f.calls.filter(c=>c.method!=='GET').map(c=>c.path),['200_301/comments']);
  const ig=fixture(t);ig.add('301');ig.comments['301'].replies=[{id:'702'}];
  await assert.rejects(ig.quick('301',{allowFacebookUnattributed:true}),{code:'REPLY_AUTHOR_UNVERIFIED'});
  assert.ok(ig.calls.every(c=>c.method==='GET'));
});

test('Meta reply usage and remote 429 preserve both read histories and each other in either order',async t=>{
  for(const usageFirst of [true,false]){
    const f=fixture(t),now=Date.parse(f.clock()),times=[now-10000],replyTimes=[now-5000];
    f.add('301');f.add('302');
    f.store.put('socialInboxRequests','channel',{times,replyTimes});
    const usage={'x-app-usage':'{"call_count":35}'};
    const limit=()=>json({error:{code:4}},429,{'retry-after':'60',...(usageFirst?usage:{})});
    if(usageFirst){
      // A single 429 with headers saves usage before processing the response body.
      f.setHandler(limit);
      await assert.rejects(f.quick('301'),{code:'META_RATE_LIMIT',status:429});
    }else{
      // Hold a previously reserved read in flight until the other request has saved the cooldown.
      const started=Promise.withResolvers(),late=Promise.withResolvers();
      f.setHandler(()=>{started.resolve();return late.promise;});
      const pending=assert.rejects(f.quick('301'),{code:'META_RATE_LIMIT',localCooldown:true});
      await started.promise;
      f.setHandler(limit);
      await assert.rejects(f.quick('302'),{code:'META_RATE_LIMIT',status:429});
      assert.equal(f.store.get('socialInboxRequests','channel').retryAt,now+60000);
      late.resolve(json({id:'100',username:'synk'},200,usage));
      await pending;
    }
    const saved=f.store.get('socialInboxRequests','channel');
    assert.deepEqual(saved.times,times);
    assert.deepEqual(saved.replyTimes,[...replyTimes,...(usageFirst?[now]:[now,now])]);
    assert.equal(saved.metaUsage.pct,35);
    assert.equal(saved.retryAt,now+60000);
  }
});

test('Instagram quickSend: after the cache warms one reply costs exactly 1 GET and 1 POST, with the same attempt contract as send',async t=>{
  const f=fixture(t);f.add('301');f.add('302');
  const first=await f.quick('301');assert.equal(first.attempt.status,'sent');assert.equal(first.attempt.text,'고마워요 301');
  assert.deepEqual(f.calls.map(c=>c.method+' '+c.path),['GET me','GET 301','GET 200','POST 301/replies'],'a cold call verifies the account and the post once');
  const quickGet=new URL(f.calls[1].url).searchParams.get('fields');assert.equal(quickGet,'id,text,username,media,parent_id,hidden,replies.limit(10){id,from,user,parent_id,timestamp,hidden}');
  const start=f.calls.length,second=await f.quick('302');assert.equal(second.attempt.status,'sent');
  assert.deepEqual(f.since(start).map(c=>c.method+' '+c.path),['GET 302','POST 302/replies']);
  const saved=f.store.get('socialReplyAttempts',second.attempt.id);assert.equal(saved.status,'sent');assert.equal(saved.createdBy,'member');assert.equal(saved.sourceHash.length,64);assert.equal(f.store.get('socialInbox','inbox-302').outboundSent,true);
  assert.deepEqual(Object.keys(second.attempt).sort(),['channelId','createdAt','errorCode','id','inboxId','message','observedAt','remoteReplyId','retryable','sentAt','status','submittedAt','text'].sort());
  // The same idempotency key answers the saved attempt with no remote call; another user cannot reuse it.
  const again=f.calls.length,repeat=await f.quick('302',{idempotencyKey:second.attempt.id,revision:1});assert.equal(repeat.attempt.id,second.attempt.id);assert.equal(f.calls.length,again);
  await assert.rejects(f.quick('302',{idempotencyKey:second.attempt.id},f.other),{code:'CONFIRMATION_REQUIRED'});assert.equal(f.calls.length,again);
});

test('quickSend cache misses when the connection generation changes',async t=>{
  const f=fixture(t);f.add('301');f.add('302');f.add('303');await f.quick('301');
  f.store.setSecret('channel:channel',{...f.credentials,accessToken:'rotated-meta-secret'});
  let start=f.calls.length;await f.quick('302');assert.deepEqual(f.since(start).map(c=>c.method+' '+c.path),['GET me','GET 302','GET 200','POST 302/replies']);assert.equal(f.since(start)[0].init.headers.Authorization,'Bearer rotated-meta-secret');
  f.store.put('channels','channel',{...f.channel,connectionVersion:2});
  start=f.calls.length;await f.quick('303');assert.deepEqual(f.since(start).map(c=>c.method+' '+c.path),['GET me','GET 303','GET 200','POST 303/replies'],'a reconnect (connectionVersion) also verifies again');
});

test('quickSend refuses an existing own reply without POST until it is acknowledged, and follows a reply list with more pages',async t=>{
  const f=fixture(t);f.add('301');f.comments['301'].replies=[{id:'701',from:{id:'100'},parent_id:'301',timestamp:'2026-10-12T00:00:00+0000'}];
  await assert.rejects(f.quick('301'),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').length,0);
  const item=f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-301');assert.ok(item.observedReplyAcknowledgmentKey);
  const sent=await f.quick('301',{observedReplyAcknowledgmentKey:item.observedReplyAcknowledgmentKey});assert.equal(sent.attempt.status,'sent');assert.ok(f.store.get('socialReplyAttempts',sent.attempt.id).priorOwnReplyIds.includes('701'));
  // GA9: the inline replies have a next page, /replies page 1 holds another person's reply and page 2 (after=p2) the
  // account's own reply. quickSend reads to page 2 and refuses with no POST and no attempt saved.
  f.add('302');f.add('303');
  f.setHandler((path,url,init)=>{
    const m=path.match(/^(30[23])(\/replies)?$/);if(!m||init.method!=='GET')return null;const id=m[1];
    if(!m[2])return json({id,text:'질문 '+id,media:{id:'200'},replies:{data:[{id:id+'1',from:{id:'901'}}],paging:{next:'https://graph.instagram.com/more'}}});
    if(url.searchParams.get('after')==='p2')return json({data:[{id:id+'3',from:{id:id==='302'?'100':'902'},parent_id:id,timestamp:'2026-10-12T00:00:00+0000'}]});
    return json({data:[{id:id+'2',from:{id:'901'},parent_id:id,timestamp:'2026-10-12T00:00:00+0000'}],paging:{next:'https://graph.instagram.com/more',cursors:{after:'p2'}}});
  });
  let start=f.calls.length;await assert.rejects(f.quick('302'),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  assert.deepEqual(f.since(start).map(c=>c.method+' '+c.path+(new URL(c.url).searchParams.get('after')?'?after='+new URL(c.url).searchParams.get('after'):'')),['GET 302','GET 302/replies','GET 302/replies?after=p2'],'the own reply on page 2 is read');
  assert.equal(f.since(start).filter(c=>c.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').filter(a=>a.inboxId==='inbox-302').length,0);
  // A comment whose page 2 holds only other people's replies is sent after both pages are read.
  start=f.calls.length;const other=await f.quick('303');assert.equal(other.attempt.status,'sent');
  assert.deepEqual(f.since(start).map(c=>c.method+' '+c.path+(new URL(c.url).searchParams.get('after')?'?after='+new URL(c.url).searchParams.get('after'):'')),['GET 303','GET 303/replies','GET 303/replies?after=p2','POST 303/replies'],'a reply list with another page is read in full first');
});

test('quickSend writes stop at 150 an hour and reads at 450 an hour for IG/FB, while non-Meta platforms keep 60/200',async t=>{
  const f=fixture(t);f.add('301');f.add('302');await f.quick('301');const now=Date.parse('2026-10-13T00:00:00Z');
  f.store.put('socialReplyRequests','channel',{times:Array(150).fill(now-60000),retryAt:null});const start=f.calls.length;
  await assert.rejects(f.quick('302'),{code:'META_RATE_LIMIT',status:429});assert.equal(f.since(start).filter(c=>c.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').length,1);
  f.store.put('socialReplyRequests','channel',{times:Array(149).fill(now-60000),retryAt:null});
  const readLimit={code:'META_RATE_LIMIT',status:429,localBudgetLimit:true,budgetScope:'read'};
  f.store.put('socialInboxRequests','channel',{times:[],replyTimes:Array(450).fill(now-60000)});
  await assert.rejects(f.quick('302'),readLimit);
  f.store.put('socialInboxRequests','channel',{times:[],replyTimes:Array(449).fill(now-60000)});
  assert.equal((await f.quick('302')).attempt.status,'sent');
  assert.equal(f.store.get('socialReplyRequests','channel').times.length,150);
  assert.deepEqual(f.store.get('socialInboxRequests','channel').replyTimes,[...Array(449).fill(now-60000),now]);

  f.store.put('socialReplyRequests','channel',{times:[]});
  const times=Array(300).fill(now-60000);
  f.add('303');f.add('304');
  f.store.put('socialInboxRequests','channel',{times,replyTimes:Array(300).fill(now-60000)});
  await assert.rejects(f.quick('303'),readLimit);
  for(const [id,used] of [['303',299],['304',0]]){
    const replyTimes=Array(used).fill(now-60000);
    f.store.put('socialInboxRequests','channel',{times,replyTimes});
    assert.equal((await f.quick(id)).attempt.status,'sent');
    const saved=f.store.get('socialInboxRequests','channel');
    assert.deepEqual(saved.times,times);assert.deepEqual(saved.replyTimes,[...replyTimes,now]);
  }
  // GA7 · CA3: Threads (no real-time Meta usage throttle) stays capped at 60 writes / 200 reads per hour.
  f.store.put('channels','th',{id:'th',platform:'threads',externalId:'700',handle:'synk_th',canonicalUrl:'https://www.threads.net/@synk_th',displayName:'Threads',ownerIds:[f.member.id],active:true});
  f.store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'700',scope:'threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish',expiresAt:'2099-01-01T00:00:00.000Z',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}}});
  f.store.put('socialInbox','th-1',{id:'th-1',channelId:'th',revision:1,kind:'comment',source:'api:threads',externalId:'701',sourceAccountId:'700',nativePostId:'710',parentExternalId:null,importedAt:'2026-10-13T00:00:00.000Z',text:'질문',author:'u',url:'https://www.threads.net/@u/post/1',status:'open'});
  f.store.put('socialInboxRequests','th',{times:Array(200).fill(now-60000),retryAt:null});
  await assert.rejects(f.service.preview(f.member,{inboxId:'th-1',revision:1,text:'답장'}),{code:'META_RATE_LIMIT',budgetScope:'read'});
  f.setHandler(path=>{
    if(path==='me')return json({id:'700',username:'synk_th'});
    if(path==='710')return json({id:'710',username:'synk_th',is_reply:false,hide_status:'NOT_HUSHED'});
    if(path==='701')return json({id:'701',text:'질문',username:'u',hide_status:'NOT_HUSHED',root_post:{id:'710'},replied_to:{id:'710'}});
    if(path==='701/replies'||path==='700/replies')return json({data:[]});
  });
  f.store.put('socialInboxRequests','th',{times:[],retryAt:null});
  const thPreview=await f.service.preview(f.member,{inboxId:'th-1',revision:1,text:'답장'});
  f.store.put('socialReplyRequests','th',{times:Array(60).fill(now-60000),retryAt:null});
  await assert.rejects(f.service.send(f.member,{previewId:thPreview.preview.id,confirmationToken:thPreview.confirmationToken,idempotencyKey:thPreview.idempotencyKey}),{code:'META_RATE_LIMIT',budgetScope:'write'});
});

test('deleteComment deletes an Instagram spam comment with DELETE, closes the row and keeps the audit ledger',async t=>{
  const f=fixture(t);f.add('301',{autoTriage:{state:'spam_suspect',reasonKo:'',commentKo:'메모',category:'',personaId:'p1',updatedAt:'2026-10-13T00:00:00.000Z'}});
  assert.equal(f.service.workspace(f.member).items[0].canDelete,true);
  const result=await f.remove('301',{idempotencyKey:'del-1'});assert.equal(result.moderation.status,'deleted');assert.equal(result.moderation.id,'del-1');assert.ok(result.moderation.deletedAt);
  const deletes=f.calls.filter(c=>c.method==='DELETE');assert.equal(deletes.length,1);assert.equal(new URL(deletes[0].url).href,'https://graph.instagram.com/v26.0/301');assert.equal(deletes[0].init.redirect,'error');
  const row=f.store.get('socialInbox','inbox-301');assert.equal(row.deleted,true);assert.equal(row.status,'resolved');assert.equal(row.revision,2);assert.deepEqual({...row.autoTriage,updatedAt:null},{state:'spam_deleted',reasonKo:'광고 댓글',commentKo:'메모',category:'spam_ad',personaId:'p1',updatedAt:null});
  const ledger=f.store.get('socialModerationAttempts','del-1');assert.equal(ledger.originalText,'질문 301');assert.equal(ledger.author,'reader');assert.equal(ledger.reason,'광고 댓글');assert.equal(ledger.action,'delete');assert.equal(ledger.createdBy,'member');assert.equal(ledger.status,'deleted');
  const start=f.calls.length;assert.equal((await f.remove('301',{idempotencyKey:'del-1',revision:1})).moderation.status,'deleted');assert.equal(f.calls.length,start,'the same key answers the ledger without a remote call');
  await assert.rejects(f.remove('301',{idempotencyKey:'del-2'}),{code:'ALREADY_DELETED',status:409});
  const item=f.service.workspace(f.member).items[0];assert.equal(item.canDelete,false);assert.equal(item.moderations[0].status,'deleted');assert.equal(item.moderations[0].originalText,'질문 301');
});

test('deleteComment deletes a Facebook comment with the MODERATE Page token',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.add('301');
  const result=await f.remove('301');assert.equal(result.moderation.status,'deleted');
  const del=f.calls.find(c=>c.method==='DELETE');assert.equal(new URL(del.url).href,'https://graph.facebook.com/v26.0/200_301');assert.equal(del.init.headers.Authorization,'Bearer synthetic-page-secret');
  assert.equal(f.store.get('socialInbox','inbox-301').deleted,true);
});

test('deleteComment rejects a YouTube comment with setModerationStatus and accepts the 204 empty body',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-youtube-delete-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const YT='UC'+'q'.repeat(22),VIDEO='dQw4w9WgXcQ',member={id:'member',role:'member',active:true,teamId:'a'};store.put('users',member.id,member);
  store.put('channels','yt',{id:'yt',platform:'youtube',externalId:YT,handle:'@synk',ownerIds:['member'],teamId:'a',active:true,connectionVersion:3});
  store.setSecret('channel:yt',{accessToken:'synthetic-google-secret',refreshToken:'r',authType:'google-oauth',scope:'https://www.googleapis.com/auth/youtube.force-ssl',expiresAt:'2027-01-01T00:00:00.000Z'});
  const row={id:'inbox',channelId:'yt',revision:1,kind:'comment',source:'api:youtube',sourceAccountId:YT,externalId:'UgxSPAMcomment01',nativePostId:VIDEO,parentExternalId:null,text:'무료 코인 받기',author:'Spammer',importedAt:'2026-12-07T00:00:00.000Z',status:'open',outboundSent:false};store.put('socialInbox',row.id,row);
  let author='UC'+'s'.repeat(22);const calls=[];
  const fetchImpl=async(url,init)=>{const parsed=new URL(url);calls.push({method:init.method,path:parsed.pathname,params:Object.fromEntries(parsed.searchParams),init});
    if(parsed.pathname==='/youtube/v3/channels')return json({items:[{id:YT}]});
    if(parsed.pathname==='/youtube/v3/comments'&&init.method==='GET'&&parsed.searchParams.get('parentId'))return json({items:[]});
    if(parsed.pathname==='/youtube/v3/commentThreads'&&init.method==='GET')return json({items:[{id:row.externalId,snippet:{channelId:YT,videoId:VIDEO,totalReplyCount:0,topLevelComment:{id:row.externalId,snippet:{channelId:YT,textOriginal:row.text,textDisplay:row.text,authorChannelId:{value:author}}}}}]});
    if(parsed.pathname==='/youtube/v3/comments/setModerationStatus'&&init.method==='POST')return empty(204);
    throw Error('Unexpected '+parsed.pathname);};
  const service=createSocialReplies({store,fetchImpl,clock:()=>'2026-12-07T01:00:00.000Z'});
  author=YT;await assert.rejects(service.deleteComment(member,{inboxId:'inbox',revision:1}),{code:'OWN_COMMENT_PROTECTED',status:409});assert.equal(calls.filter(c=>c.method==='POST').length,0,'an own YouTube comment is never moderated');
  author='UC'+'s'.repeat(22);const result=await service.deleteComment(member,{inboxId:'inbox',revision:1,reason:'광고'});assert.equal(result.moderation.status,'deleted');
  const post=calls.find(c=>c.method==='POST');assert.equal(post.path,'/youtube/v3/comments/setModerationStatus');assert.deepEqual(post.params,{id:row.externalId,moderationStatus:'rejected'});assert.equal(post.init.body,undefined);
  assert.equal(store.get('socialInbox','inbox').deleted,true);assert.equal(store.get('socialReplyYouTubeWrites','yt').times.length,1,'a YouTube deletion shares the daily write limit');assert.equal(store.get('socialReplyYouTubeWrites','__global__').times.length,1);
});

test('own comments are never deleted, locally or when the remote author is the account',async t=>{
  const f=fixture(t);f.add('301',{isOwnComment:true});f.add('302',{isAccountReply:true,parentExternalId:'301'});f.add('303',{authorExternalId:'100'});f.add('304',{metaAccountReply:{confirmed:true}});f.add('305');
  for(const id of ['301','302','303','304']){await assert.rejects(f.remove(id),{code:'OWN_COMMENT_PROTECTED',status:409});}
  assert.equal(f.calls.length,0,'a local own-comment flag stops before any request');assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-301').canDelete,false);
  f.comments['305'].author='100';await assert.rejects(f.remove('305'),{code:'OWN_COMMENT_PROTECTED',status:409});
  assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(f.store.all('socialModerationAttempts').length,0);assert.equal(f.store.get('socialInbox','inbox-305').deleted,undefined);
});

// GC1: there is no request option that lifts the protection: allowAnswered / allowRisk in the body are ignored.
test('GC1 answered comments are always protected, even with allowAnswered or allowRisk in the body, and another person nested spam reply can be deleted',async t=>{
  const f=fixture(t);f.add('301',{outboundSent:true});f.add('302',{externalReplyEvidence:{replyCount:1}});f.add('303',{parentExternalId:'299'});
  await assert.rejects(f.remove('301'),{code:'ALREADY_ANSWERED_PROTECTED',status:409});await assert.rejects(f.remove('302'),{code:'ALREADY_ANSWERED_PROTECTED',status:409});assert.equal(f.calls.length,0);
  for(const extra of [{allowAnswered:true},{allowAnswered:true,allowRisk:true}])for(const id of ['301','302'])await assert.rejects(f.remove(id,extra),{code:'ALREADY_ANSWERED_PROTECTED',status:409});
  assert.equal(f.calls.length,0,'no remote read and no DELETE');assert.equal(f.store.all('socialModerationAttempts').length,0);assert.equal(f.store.get('socialInbox','inbox-301').deleted,undefined);
  const nested=await f.remove('303');assert.equal(nested.moderation.status,'deleted');assert.equal(nested.moderation.parentExternalId,'299');assert.ok(f.calls.some(c=>c.method==='DELETE'&&c.path==='303'));
});

test('a comment already gone on the platform closes as already_deleted without a delete call',async t=>{
  const f=fixture(t);f.add('301');f.setHandler((path,url,init)=>path==='301'&&init.method==='GET'?json({error:{code:100,message:'Object does not exist'}},404):null);
  const result=await f.remove('301');assert.equal(result.moderation.status,'already_deleted');assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);
  const row=f.store.get('socialInbox','inbox-301');assert.equal(row.deleted,true);assert.ok(row.deletedAt);assert.equal(row.status,'resolved');assert.equal(f.store.get('socialModerationAttempts',result.moderation.id).originalText,'질문 301');
});

test('a failed or lost delete is recorded as failed or unknown and answered with the ledger record',async t=>{
  const f=fixture(t);f.add('301');f.add('302');let mode='reject';f.setHandler((path,url,init)=>init.method!=='DELETE'?null:mode==='reject'?json({error:{code:100,message:'no'}},400):Promise.reject(Error('lost')));
  const failed=await f.remove('301');assert.equal(failed.moderation.status,'failed');assert.equal(failed.moderation.errorCode,'COMMENT_UNAVAILABLE');assert.equal(f.store.get('socialInbox','inbox-301').deleted,undefined);
  // GB3: the ledger itself holds the outcome, not only the answer.
  const failedSaved=f.store.get('socialModerationAttempts',failed.moderation.id);assert.equal(failedSaved.status,'failed');assert.equal(failedSaved.errorCode,'COMMENT_UNAVAILABLE');assert.equal(failedSaved.leaseUntil,null);assert.equal(failedSaved.originalText,'질문 301');
  mode='lost';const unknown=await f.remove('302');assert.equal(unknown.moderation.status,'unknown');assert.equal(unknown.moderation.errorCode,'DELETE_RESULT_UNKNOWN');
  const unknownSaved=f.store.get('socialModerationAttempts',unknown.moderation.id);assert.equal(unknownSaved.status,'unknown');assert.equal(unknownSaved.errorCode,'DELETE_RESULT_UNKNOWN');assert.equal(unknownSaved.leaseUntil,null);assert.ok(unknownSaved.submittedAt);assert.equal(f.store.get('socialInbox','inbox-302').deleted,undefined);
});

test('deletions stop at 30 an hour per channel before any delete call',async t=>{
  const f=fixture(t);f.add('301');f.add('302');const now=Date.parse('2026-10-13T00:00:00Z');
  f.store.put('socialModerationRequests','channel',{id:'channel',times:Array(30).fill(now-60000)});
  await assert.rejects(f.remove('301'),{code:'MODERATION_RATE_LIMIT',status:429});assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(f.store.all('socialModerationAttempts').length,0);
  f.store.put('socialModerationRequests','channel',{id:'channel',times:Array(29).fill(now-60000)});assert.equal((await f.remove('301')).moderation.status,'deleted');
  await assert.rejects(f.remove('302'),{code:'MODERATION_RATE_LIMIT'});f.advance(3600000);assert.equal((await f.remove('302')).moderation.status,'deleted');
});

// GA1: only the comment's own read proving it is gone closes as already_deleted; a post read or permission error fails.
test('GA1 a permission error on the post read or the comment read is never already_deleted',async t=>{
  const f=fixture(t);f.add('301');f.add('302');f.add('303');
  f.setHandler((path,url,init)=>init.method==='GET'&&path==='200'?json({error:{code:10,message:'Application does not have permission'}},400):null);
  await assert.rejects(f.remove('301'),{code:'POST_UNAVAILABLE'});assert.equal(f.store.get('socialInbox','inbox-301').deleted,undefined);assert.equal(f.store.all('socialModerationAttempts').length,0);
  f.setHandler((path,url,init)=>init.method==='GET'&&path==='302'?json({error:{code:10,message:'Permission'}},400):null);
  await assert.rejects(f.remove('302'),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone!==true);assert.equal(f.store.get('socialInbox','inbox-302').deleted,undefined);
  // GB3: Meta 400 code 100 / subcode 33 is also answered without read permission, so it is never already_deleted.
  f.setHandler((path,url,init)=>init.method==='GET'&&path==='303'?json({error:{code:100,error_subcode:33,message:'Object does not exist'}},400):null);
  await assert.rejects(f.remove('303'),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone!==true);
  assert.equal(f.store.get('socialInbox','inbox-303').deleted,undefined);assert.equal(f.store.all('socialModerationAttempts').length,0);assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);
  // Only a real HTTP 404 on the comment's own read closes it as already_deleted.
  f.setHandler((path,url,init)=>init.method==='GET'&&path==='303'?json({error:{code:100,message:'Unsupported get request'}},404):null);
  assert.equal((await f.remove('303')).moderation.status,'already_deleted');assert.equal(f.store.get('socialInbox','inbox-303').deleted,true);assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);
});

// GB3: YouTube comments.list answers an empty list for a comment held for review too: only a 404 commentNotFound is already_deleted.
function youtubeFixture(t,{replies=[]}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-youtube-gb-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const YT='UC'+'q'.repeat(22),VIDEO='dQw4w9WgXcQ',member={id:'member',role:'member',active:true,teamId:'a'},other={id:'other',role:'member',active:true,teamId:'a'};for(const user of [member,other])store.put('users',user.id,user);
  store.put('channels','yt',{id:'yt',platform:'youtube',externalId:YT,handle:'@synk',ownerIds:['member'],teamId:'a',active:true,connectionVersion:3});
  store.setSecret('channel:yt',{accessToken:'synthetic-google-secret',refreshToken:'r',authType:'google-oauth',scope:'https://www.googleapis.com/auth/youtube.force-ssl',expiresAt:'2027-01-01T00:00:00.000Z'});
  const row={id:'inbox',channelId:'yt',revision:1,kind:'comment',source:'api:youtube',sourceAccountId:YT,externalId:'UgxSPAMcomment01',nativePostId:VIDEO,parentExternalId:null,text:'무료 코인 받기',author:'Spammer',importedAt:'2026-12-07T00:00:00.000Z',status:'open',outboundSent:false};store.put('socialInbox',row.id,row);
  const author='UC'+'s'.repeat(22),calls=[];let commentRead=null,onModerate=null;const state={replies,videos:{}};
  // GC5: an original is read through commentThreads (with the thread's videoId), a reply through comments.list (no videoId)
  // and then its parent thread. state.videos overrides the remote videoId of a thread; commentRead overrides any id read.
  const remote=id=>store.all('socialInbox').find(r=>r.channelId==='yt'&&r.externalId===id);
  const fetchImpl=async(url,init)=>{const parsed=new URL(url);calls.push({method:init.method,path:parsed.pathname,params:Object.fromEntries(parsed.searchParams),init});
    if(parsed.pathname==='/youtube/v3/channels')return json({items:[{id:YT}]});
    if(parsed.pathname==='/youtube/v3/comments'&&init.method==='GET'&&parsed.searchParams.get('parentId'))return json({items:state.replies});
    if(parsed.pathname==='/youtube/v3/comments'&&init.method==='GET'){const special=commentRead?.(parsed);if(special)return special;const r=remote(parsed.searchParams.get('id'));if(!r)return json({items:[]});return json({items:[{id:r.externalId,snippet:{channelId:YT,...(r.parentExternalId?{parentId:r.parentExternalId}:{}),textOriginal:r.text,textDisplay:r.text,authorChannelId:{value:author}}}]});}
    if(parsed.pathname==='/youtube/v3/commentThreads'&&init.method==='GET'){const special=commentRead?.(parsed);if(special)return special;const id=parsed.searchParams.get('id'),r=remote(id);if(!r||r.parentExternalId)return json({items:[]});return json({items:[{id,snippet:{channelId:YT,videoId:state.videos[id]??VIDEO,totalReplyCount:state.replies.length,topLevelComment:{id,snippet:{channelId:YT,textOriginal:r.text,textDisplay:r.text,authorChannelId:{value:author}}}},...(state.replies.length?{replies:{comments:state.replies.slice(0,5)}}:{})}]});}
    if(parsed.pathname==='/youtube/v3/comments/setModerationStatus'&&init.method==='POST'){await onModerate?.();return empty(204);}
    throw Error('Unexpected '+parsed.pathname);};
  const service=createSocialReplies({store,fetchImpl,clock:()=>'2026-12-07T01:00:00.000Z'});
  return {store,service,calls,member,other,row,YT,VIDEO,author,state,posts:()=>calls.filter(c=>c.method==='POST').length,setRead:value=>commentRead=value,setModerate:value=>onModerate=value,remove:(extra={},user=member)=>service.deleteComment(user,{inboxId:'inbox',revision:store.get('socialInbox','inbox').revision,reason:'광고',...extra})};
}
test('GB3 YouTube: an empty comments.list (held for review) is never already_deleted, only a 404 commentNotFound is',async t=>{
  const f=youtubeFixture(t);f.setRead(()=>json({items:[]}));
  await assert.rejects(f.remove(),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone!==true&&error.message==='YouTube에서 댓글을 확인하지 못해 삭제하지 않았어요. 검토 대기 상태이거나 이미 삭제됐을 수 있으니 YouTube에서 직접 확인해 주세요.');
  assert.equal(f.posts(),0);assert.equal(f.store.get('socialInbox','inbox').deleted,undefined);assert.equal(f.store.all('socialModerationAttempts').length,0);
  f.setRead(()=>json({error:{code:403,errors:[{reason:'forbidden'}]}},403));
  await assert.rejects(f.remove(),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone!==true);assert.equal(f.posts(),0);assert.equal(f.store.get('socialInbox','inbox').deleted,undefined);
  f.setRead(()=>json({error:{code:404,errors:[{reason:'commentNotFound'}]}},404));
  const gone=await f.remove();assert.equal(gone.moderation.status,'already_deleted');assert.equal(f.posts(),0);assert.equal(f.store.get('socialInbox','inbox').deleted,true);
});

// GA2: an own reply posted on the platform after the last collection protects the original comment.
test('GA2 a remote own reply after collection protects the comment (Instagram inline and Facebook list)',async t=>{
  const f=fixture(t);f.add('301');f.add('302');f.comments['301'].replies=[{id:'701',from:{id:'100'},parent_id:'301',timestamp:'2026-10-13T00:00:00+0000'}];
  await assert.rejects(f.remove('301'),{code:'ALREADY_ANSWERED_PROTECTED',status:409});assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);
  assert.equal(f.store.get('socialInbox','inbox-301').externalReplyEvidence.replyCount,1,'the observation is recorded');assert.equal(f.store.all('socialModerationAttempts').length,0);
  f.comments['302'].replies=[{id:'702',from:{id:'901'},parent_id:'302'}];assert.equal((await f.remove('302')).moderation.status,'deleted','another person reply does not protect');
  const g=fixture(t,{platform:'facebook',authType:'facebook-page'});g.add('301');g.comments['200_301'].replies=[{id:'801',from:{id:'100'},parent:{id:'200_301'},created_time:'2026-10-13T00:00:00+0000'}];
  await assert.rejects(g.remove('301'),{code:'ALREADY_ANSWERED_PROTECTED'});assert.ok(g.calls.some(c=>c.path==='200_301/comments'&&c.method==='GET'));assert.equal(g.calls.filter(c=>c.method==='DELETE').length,0);
});

// GA3: replies and deletions of one comment exclude each other through the stored records.
test('GA3 a pending deletion blocks preview / send / quickSend and a pending reply blocks deletion',async t=>{
  const f=fixture(t);f.add('301');f.add('302');const lease='2026-10-13T00:02:00.000Z';
  // GB2: a preview made before the deletion started cannot be sent while the deletion is submitting.
  const early=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'먼저 만든 답'});
  f.store.put('socialModerationAttempts','m1',{id:'m1',inboxId:'inbox-301',channelId:'channel',sourceAccountId:'100',externalId:'301',status:'submitting',leaseUntil:lease,createdBy:'member',createdAt:'2026-10-13T00:00:00.000Z'});
  await assert.rejects(f.quick('301'),{code:'DELETE_PENDING'});await assert.rejects(f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'답'}),{code:'DELETE_PENDING'});
  await assert.rejects(f.service.send(f.member,{previewId:early.preview.id,confirmationToken:early.confirmationToken,idempotencyKey:early.idempotencyKey}),{code:'DELETE_PENDING'});
  assert.equal(f.store.all('socialReplyAttempts').filter(a=>a.inboxId==='inbox-301').length,0,'the old preview leaves no attempt');
  assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-301').canReply,false);
  f.store.put('socialModerationAttempts','m1',{...f.store.get('socialModerationAttempts','m1'),status:'unknown',leaseUntil:null});await assert.rejects(f.quick('301'),{code:'DELETE_PENDING'},'an unknown deletion still blocks replies');
  f.store.put('socialReplyAttempts','a1',{id:'a1',inboxId:'inbox-302',channelId:'channel',sourceAccountId:'100',externalId:'302',status:'submitting',leaseUntil:lease,createdBy:'member',createdAt:'2026-10-13T00:00:00.000Z'});
  await assert.rejects(f.remove('302'),{code:'REPLY_PENDING'});assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-302').canDelete,false);
  // Concurrent: a deletion stores preparing before its first remote read, so a quickSend started meanwhile is refused.
  f.add('303');let release;const gate=new Promise(resolve=>release=resolve);f.setHandler(async(path,url,init)=>{if(path==='303'&&init.method==='GET'){await gate;}return null;});
  const deleting=f.remove('303',{idempotencyKey:'del-303'});await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(f.store.get('socialModerationAttempts','del-303').status,'preparing');assert.ok(f.store.get('socialModerationAttempts','del-303').leaseUntil);
  await assert.rejects(f.quick('303'),{code:'DELETE_PENDING'});release();assert.equal((await deleting).moderation.status,'deleted');
  assert.equal(f.store.get('socialInbox','inbox-303').outboundSent,false);assert.equal(f.store.get('socialInbox','inbox-303').deleted,true);
  // A previous unknown deletion is settled by a new deletion's fresh read.
  f.add('304');f.store.put('socialModerationAttempts','old',{id:'old',inboxId:'inbox-304',channelId:'channel',sourceAccountId:'100',externalId:'304',status:'unknown',createdBy:'member',createdAt:'2026-10-12T00:00:00.000Z'});
  assert.equal((await f.remove('304')).moderation.status,'deleted');assert.equal(f.store.get('socialModerationAttempts','old').status,'failed');
});

// GA4: a missing inline replies edge never erases local signs of a reply.
test('GA4 Instagram quickSend reads the full reply list when inline replies are missing but a local reply trace exists',async t=>{
  const f=fixture(t);f.add('301',{metaReplyProofIds:['701'],externalReplyEvidence:{source:'meta-read',sourceAccountId:'100',connectionVersion:1,replyCount:1,replyIds:['701']}});f.comments['301'].replies=[{id:'701',from:{id:'100'},parent_id:'301',timestamp:'2026-10-12T00:00:00+0000'}];
  f.setHandler((path,url,init)=>path==='301'&&init.method==='GET'?json({id:'301',text:'질문 301',media:{id:'200'}}):null);
  await assert.rejects(f.quick('301'),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.ok(f.calls.some(c=>c.path==='301/replies'&&c.method==='GET'));assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
  assert.equal(f.store.get('socialInbox','inbox-301').externalReplyEvidence.replyCount,1,'the stored evidence is not overwritten with zero');
  f.add('302');f.add('303',{parentExternalId:'302',author:'friend'});f.setHandler((path,url,init)=>path==='302'&&init.method==='GET'?json({id:'302',text:'질문 302',media:{id:'200'}}):null);
  const start=f.calls.length;await f.quick('302');assert.ok(f.since(start).some(c=>c.path==='302/replies'&&c.method==='GET'),'a collected child row is a local trace too');
});

// GA5: Meta deletions fail closed without a remote author, and needs_human comments are protected.
test('GA5 Meta deletion needs a remote author id and needs_human comments are RISK_PROTECTED',async t=>{
  const f=fixture(t);f.add('301');f.comments['301'].author=undefined;
  await assert.rejects(f.remove('301'),{code:'COMMENT_AUTHOR_UNVERIFIED',status:409});assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);
  f.add('302',{autoTriage:{state:'needs_human'}});await assert.rejects(f.remove('302'),{code:'RISK_PROTECTED',status:409});assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-302').canDelete,false);
  // GC1: allowRisk (and allowAnswered) in the body no longer lift the protection.
  const before=f.calls.length;await assert.rejects(f.remove('302',{allowRisk:true}),{code:'RISK_PROTECTED',status:409});await assert.rejects(f.remove('302',{allowRisk:true,allowAnswered:true}),{code:'RISK_PROTECTED',status:409});
  assert.equal(f.calls.length,before,'no remote call');assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(f.store.get('socialInbox','inbox-302').deleted,undefined);
  const g=fixture(t,{platform:'facebook',authType:'facebook-user'});g.add('301');g.comments['200_301'].author='100';await assert.rejects(g.remove('301'),{code:'OWN_COMMENT_PROTECTED'},'a Page comment of a facebook-user connection is protected');
});

// GA6: Meta DELETE closes as deleted only on {"success": true}.
test('GA6 a Meta DELETE without success:true is unknown, success:false is rejected',async t=>{
  const f=fixture(t);f.add('301');f.add('302');let body={};f.setHandler((path,url,init)=>init.method==='DELETE'?json(body):null);
  const unknown=await f.remove('301');assert.equal(unknown.moderation.status,'unknown');assert.equal(unknown.moderation.errorCode,'DELETE_RESULT_UNKNOWN');assert.equal(f.store.get('socialInbox','inbox-301').deleted,undefined);
  body={success:false};const rejected=await f.remove('302');assert.equal(rejected.moderation.status,'failed');assert.equal(rejected.moderation.errorCode,'DELETE_REJECTED');assert.equal(f.store.get('socialInbox','inbox-302').deleted,undefined);
});

// GB1: a YouTube reply without a readable author channel id could be the channel's own reply, so the deletion fails closed.
test('GB1 YouTube deletion refuses with REPLY_HISTORY_INCOMPLETE when a reply has no author channel id',async t=>{
  const f=youtubeFixture(t,{replies:[{id:'UgxREPLYnoauthor01',snippet:{parentId:'UgxSPAMcomment01',textOriginal:'답글',publishedAt:'2026-12-07T00:30:00Z'}}]});
  await assert.rejects(f.remove(),{code:'REPLY_HISTORY_INCOMPLETE',status:409,message:'작성 채널을 확인할 수 없는 답글이 있어 이 계정이 이미 답장했는지 확정할 수 없어요. SNS에서 직접 확인해 주세요.'});
  assert.equal(f.posts(),0);assert.equal(f.store.all('socialModerationAttempts').length,0);assert.equal(f.store.get('socialInbox','inbox').deleted,undefined);
  assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence.complete,false);assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence.replyCount,0);
  f.state.replies=[];assert.equal((await f.remove()).moderation.status,'deleted','a complete reply read deletes');assert.equal(f.posts(),1);
});

// GB2: Meta can omit Comment.object, then the post's comment list proves the comment belongs to the collected post.
test('GB2 Facebook deletion without Comment.object proves post membership: another post comment is COMMENT_MISMATCH, A post original and reply pass',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-page'});
  f.add('301');f.add('302',{parentExternalId:'200_301'});f.add('303',{externalId:'300_303'});f.add('304',{externalId:'300_304',parentExternalId:'300_399'});
  f.comments['300_303']={author:'900',replies:[]};f.comments['300_304']={author:'900',replies:[]};
  const lists=[];
  f.setHandler((path,url,init)=>{
    if(init.method!=='GET')return null;
    if(path==='100_200/comments'){const filter=url.searchParams.get('filter');lists.push(filter);return json({data:filter==='stream'?[{id:'200_301',message:'질문 301'},{id:'200_302',message:'질문 302',parent:{id:'200_301'}}]:[{id:'200_301',message:'질문 301',is_hidden:true},{id:'200_305',message:'다른 댓글'}]});}
    const row=f.store.all('socialInbox').find(r=>r.externalId===path);
    if(row)return json({id:path,message:row.text,from:{id:'900'},can_comment:true,...(row.parentExternalId?{parent:{id:row.parentExternalId}}:{})});
    return null;
  });
  await assert.rejects(f.remove('303'),{code:'COMMENT_MISMATCH'});await assert.rejects(f.remove('304'),{code:'COMMENT_MISMATCH'});
  assert.equal(f.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(f.store.all('socialModerationAttempts').length,0);assert.deepEqual(lists,['toplevel','stream']);
  assert.equal((await f.remove('302')).moderation.status,'deleted','a reply under the A post original is proven in the stream list');
  assert.equal((await f.remove('301')).moderation.status,'deleted','a hidden A post original spam comment still counts as a member');
  assert.deepEqual(f.calls.filter(c=>c.method==='DELETE').map(c=>c.path),['200_302','200_301']);
});

test('Facebook deletes the proven original or nested reply and rechecks an unknown delete without listing the post',async t=>{
  const f=fixture(t,{platform:'facebook'}),post='100_200';
  const prove=row=>{
    const proof={source:'meta-post-comments',channelId:row.channelId,sourceAccountId:row.sourceAccountId,nativePostId:row.nativePostId,
      externalId:row.externalId,parentExternalId:row.parentExternalId,connectionVersion:1,observedAt:f.clock()};
    f.store.put('socialInbox',row.id,{...row,metaPostProof:proof});
    return proof;
  };
  const original=f.add('301'),child=f.add('302',{parentExternalId:original.externalId}),lost=f.add('303');
  const originalProof=prove(original);prove(child);prove(lost);
  let invalidObject=false;
  f.setHandler((path,url,init)=>{
    if(path===lost.externalId&&init.method==='DELETE')throw Error('lost');
    const row=[original,child,lost].find(item=>item.externalId===path);
    if(row&&init.method==='GET')return json({id:path,message:row.text,from:{id:'900'},
      ...(row.parentExternalId?{parent:{id:row.parentExternalId}}:{}),...(invalidObject?{object:{id:'100_999'}}:{})});
    if(path===post+'/comments')return json({data:[]});
  });
  invalidObject=true;
  await assert.rejects(f.remove('302'),{code:'COMMENT_MISMATCH'});
  invalidObject=false;
  const trustedChild=f.store.get('socialInbox',child.id);
  f.store.put('socialInbox',child.id,{...trustedChild,metaPostProof:{...originalProof,parentExternalId:child.parentExternalId}});
  await assert.rejects(f.remove('302'),{code:'COMMENT_MISMATCH'});
  assert.deepEqual(f.calls.filter(c=>c.path===post+'/comments').map(c=>new URL(c.url).searchParams.get('filter')),['stream']);
  const start=f.calls.length;
  f.store.put('socialInbox',child.id,trustedChild);
  assert.equal((await f.remove('302')).moderation.status,'deleted');
  assert.equal((await f.remove('301')).moderation.status,'deleted');
  assert.equal((await f.remove('303',{idempotencyKey:'lost-delete'})).moderation.status,'unknown');
  f.advance(11*60000);
  const rechecked=await f.remove('303',{idempotencyKey:'lost-delete',recheckOnly:true});
  assert.equal(rechecked.moderation.errorCode,'DELETE_NOT_APPLIED');
  assert.equal(rechecked.moderation.status,'failed');
  assert.ok(f.since(start).every(c=>c.path!==post+'/comments'));
  assert.deepEqual(f.calls.filter(c=>c.method==='DELETE').map(c=>c.path),[child.externalId,original.externalId,lost.externalId]);
});

test('Facebook collection on a 250-comment post supports quick reply and deletion without a membership scan',async t=>{
  const f=fixture(t,{platform:'facebook'}),post='100_200',admin={id:'admin',active:true,role:'admin'};
  f.store.put('users',admin.id,admin);
  const collector=createSocialInboxProvider({store:f.store,fetchImpl:f.fetchImpl,clock:f.clock});
  collector.configure(admin,{channelId:f.channel.id,enabled:true});
  const comments=Array.from({length:250},(_,index)=>({id:'200_'+(300+index),message:'질문 '+index,from:{id:'900'},created_time:f.clock()}));
  let collecting=true;
  f.setHandler((path,url,init)=>{
    if(path==='100/posts')return json({data:[{id:post,permalink_url:'https://www.facebook.com/100/posts/200'}]});
    if(path===post+'/comments'&&collecting){
      assert.equal(url.searchParams.get('filter'),'stream');
      const start=Number(url.searchParams.get('after')||0),end=start+50;
      return json({data:comments.slice(start,end),...(end<comments.length?{paging:{next:'https://graph.facebook.com/unused',cursors:{after:String(end)}}}:{})});
    }
    if(path===post)return json({id:post,from:{id:'100'},comments:{summary:{total_count:250}}});
    if(init.method==='GET'){
      const comment=comments.find(item=>item.id===path);
      if(comment)return json({...comment,can_comment:true});
    }
  });
  assert.equal((await collector.sync(f.member,{channelId:f.channel.id,maxComments:300})).imported,250);
  const [replyTo,remove]=f.store.all('socialInbox'),start=f.calls.length;
  collecting=false;
  const sent=await f.service.quickSend(f.member,{inboxId:replyTo.id,revision:replyTo.revision,text:'확인했습니다'});
  assert.equal(sent.attempt.status,'sent');
  const deleted=await f.service.deleteComment(f.member,{inboxId:remove.id,revision:remove.revision,reason:'광고 댓글'});
  assert.equal(deleted.moderation.status,'deleted');
  assert.ok(f.since(start).every(c=>c.path!==post+'/comments'));
  assert.equal(f.since(start).filter(c=>c.path===post).length,1);
  const legacy=f.store.all('socialInbox').find(row=>row.id!==replyTo.id&&row.id!==remove.id);
  f.store.put('socialInbox',legacy.id,{...legacy,metaPostProof:null});
  const cached=f.calls.length;
  await assert.rejects(f.service.quickSend(f.member,{inboxId:legacy.id,revision:legacy.revision,text:'확인했습니다'}),
    {status:409,code:'COMMENT_PROOF_INCOMPLETE'});
  assert.ok(f.since(cached).every(c=>c.path!==post&&c.path!==post+'/comments'));
});

// GB4: the channel is rechecked right before the answer, so a caller who lost it meanwhile never sees the original text or author.
test('GB4 a channel handed to someone else during the remote deletion answers 403 without the ledger text',async t=>{
  const f=fixture(t);f.add('301');
  f.setHandler((path,url,init)=>{if(init.method!=='DELETE')return null;f.store.put('channels','channel',{...f.channel,ownerIds:['other']});return json({success:true});});
  await assert.rejects(f.remove('301'),error=>error.status===403&&error.code==='CHANNEL_FORBIDDEN'&&error.originalText===undefined&&error.author===undefined&&!String(error.message).includes('질문 301'));
  assert.equal(f.calls.filter(c=>c.method==='DELETE').length,1);
  const y=youtubeFixture(t);y.setModerate(()=>y.store.put('channels','yt',{...y.store.get('channels','yt'),ownerIds:['other']}));
  await assert.rejects(y.remove(),{status:403,code:'CHANNEL_FORBIDDEN'});assert.equal(y.posts(),1);
});

// GB5: an unknown deletion is never stuck: the same key reads the comment again without a new DELETE.
test('GB5 the same key on an unknown deletion reads the comment again: alive is DELETE_NOT_APPLIED, 404 is already_deleted, no new DELETE',async t=>{
  const f=fixture(t);for(const id of ['301','302','303'])f.add(id);let lost=true,read=null;
  f.setHandler((path,url,init)=>init.method==='DELETE'&&lost?Promise.reject(Error('lost')):init.method==='GET'&&read?.(path)||null);
  for(const id of ['301','302','303'])assert.equal((await f.remove(id,{idempotencyKey:'k'+id})).moderation.status,'unknown');
  const deletes=()=>f.calls.filter(c=>c.method==='DELETE').length;assert.equal(deletes(),3);lost=false;
  // GC3: within 10 minutes a comment still there proves nothing (the platform can apply the deletion late): it stays unknown,
  // replies stay blocked and a new deletion key is refused, with no new DELETE.
  const early=await f.remove('301',{idempotencyKey:'k301'});assert.equal(early.moderation.status,'unknown');assert.equal(early.moderation.message,'삭제 요청 후 10분이 지나기 전에는 반영 여부를 확정할 수 없어요. 잠시 후 다시 확인해 주세요.');
  assert.equal(f.store.get('socialModerationAttempts','k301').status,'unknown');assert.equal(deletes(),3);
  await assert.rejects(f.remove('301',{idempotencyKey:'other-301'}),{code:'DELETE_PENDING'});await assert.rejects(f.quick('301'),{code:'DELETE_PENDING'});
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-301').canDelete,false);assert.equal(deletes(),3);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
  f.advance(9*60000);assert.equal((await f.remove('301',{idempotencyKey:'k301'})).moderation.status,'unknown','9 minutes is still too early');
  f.advance(2*60000);
  const alive=await f.remove('301',{idempotencyKey:'k301'});assert.equal(alive.moderation.status,'failed');assert.equal(alive.moderation.errorCode,'DELETE_NOT_APPLIED');assert.equal(alive.moderation.message,'다시 확인해 보니 이 삭제 요청은 SNS에 반영되지 않았어요.');
  assert.ok(f.calls.some(c=>c.method==='GET'&&c.path==='301'));assert.equal(deletes(),3,'the same key never sends a new DELETE');assert.equal(f.store.get('socialInbox','inbox-301').deleted,undefined);
  read=path=>path==='302'?json({error:{code:100,message:'gone'}},404):null;
  const gone=await f.remove('302',{idempotencyKey:'k302'});assert.equal(gone.moderation.status,'already_deleted');assert.equal(gone.moderation.message,'다시 확인해 보니 SNS에서 삭제된 댓글이에요.');assert.equal(f.store.get('socialInbox','inbox-302').deleted,true);assert.equal(deletes(),3);
  read=path=>path==='303'?json({error:{code:10,message:'Permission'}},400):null;
  assert.equal((await f.remove('303',{idempotencyKey:'k303'})).moderation.status,'unknown','a failed read keeps it unknown');assert.equal(deletes(),3);
  read=null;assert.equal((await f.remove('301',{idempotencyKey:'new-301'})).moderation.status,'deleted','the settled record no longer blocks');
});

test('GB5 a different key settles the unknown deletion before ALREADY_ANSWERED_PROTECTED, so replies are no longer blocked',async t=>{
  const f=fixture(t);f.add('304');let lost=true;f.setHandler((path,url,init)=>init.method==='DELETE'&&lost?Promise.reject(Error('lost')):null);
  assert.equal((await f.remove('304',{idempotencyKey:'k4'})).moderation.status,'unknown');lost=false;
  await assert.rejects(f.quick('304'),{code:'DELETE_PENDING'});
  // GC3: a different key cannot settle the unknown deletion within 10 minutes; after that it can.
  await assert.rejects(f.remove('304',{idempotencyKey:'k5'}),{code:'DELETE_PENDING'});assert.equal(f.store.get('socialModerationAttempts','k4').status,'unknown');assert.ok(!f.store.get('socialModerationAttempts','k5'));
  f.advance(11*60000);
  f.comments['304'].replies=[{id:'704',from:{id:'100'},parent_id:'304',timestamp:'2026-10-13T00:00:00+0000'}];
  await assert.rejects(f.remove('304',{idempotencyKey:'k5'}),{code:'ALREADY_ANSWERED_PROTECTED'});
  const old=f.store.get('socialModerationAttempts','k4');assert.equal(old.status,'failed');assert.equal(old.errorCode,'DELETE_NOT_APPLIED');assert.equal(old.leaseUntil,null);assert.ok(!f.store.get('socialModerationAttempts','k5'));
  assert.equal(f.calls.filter(c=>c.method==='DELETE').length,1);
  const item=f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-304');assert.equal(item.canReply,true);
  assert.equal((await f.quick('304',{observedReplyAcknowledgmentKey:item.observedReplyAcknowledgmentKey})).attempt.status,'sent','the workspace deadlock is gone');
});

// GB6: rejecting a YouTube original hides its replies too, so the collected child replies close with it.
test('GB6 deleting a YouTube original closes its collected replies (deleted, resolved, canDelete false) without spam triage',async t=>{
  const f=youtubeFixture(t);const child={...f.row,id:'child',externalId:'UgxSPAMcomment01.reply01',parentExternalId:f.row.externalId,text:'좋은 답글',author:'Friend'};f.store.put('socialInbox',child.id,child);
  const other={...child,id:'elsewhere',externalId:'UgxOTHERcomment1.reply01',parentExternalId:'UgxOTHERcomment1'};f.store.put('socialInbox',other.id,other);
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='child').canDelete,true);
  assert.equal((await f.remove()).moderation.status,'deleted');
  const closed=f.store.get('socialInbox','child');assert.equal(closed.deleted,true);assert.equal(closed.status,'resolved');assert.equal(closed.revision,2);assert.ok(closed.deletedAt);assert.equal(closed.autoTriage,undefined);
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='child').canDelete,false);assert.equal(f.store.get('socialInbox','elsewhere').deleted,undefined,'another thread stays open');
});

// GB7: a refusal before the attempt is saved says preAttempt; a POST that may have reached the platform stays an unknown attempt.
test('GB7 quickSend: a 503 on the pre-send GET is preAttempt with no POST and no attempt; a 503 on the POST is an unknown attempt recheck can settle',async t=>{
  const f=fixture(t);f.add('301');let mode='get';
  f.setHandler((path,url,init)=>mode==='get'&&init.method==='GET'&&path==='301'?json({error:{message:'down'}},503):mode==='post'&&init.method==='POST'?json({error:{message:'down'}},503):null);
  await assert.rejects(f.quick('301',{idempotencyKey:'q1'}),error=>error.code==='META_UNAVAILABLE'&&error.status===502&&error.preAttempt===true);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').length,0);
  mode='post';const unknown=await f.quick('301',{idempotencyKey:'q2'});assert.equal(unknown.attempt.status,'unknown');assert.equal(unknown.attempt.id,'q2');assert.equal(f.store.get('socialReplyAttempts','q2').status,'unknown');
  mode=null;f.advance(11*60000);const checked=await f.service.recheck(f.member,{attemptId:'q2'});assert.equal(checked.attempt.status,'failed');assert.equal(checked.attempt.errorCode,'REPLY_NOT_POSTED');
});

// GC6: the reply window deadline is checked again after the slow remote verification, before any attempt or POST.
test('GC6 quickSend with deadlineAt refuses with REPLY_WINDOW_EXPIRED when verification passes the deadline, with no POST and no attempt',async t=>{
  const f=fixture(t);f.add('301');f.add('302');
  // A 59m59s old comment under a 1-hour window: 1 second left, and the verification GET takes 2 seconds.
  const deadlineAt=new Date(Date.parse('2026-10-13T00:00:00.000Z')+1000).toISOString();
  f.setHandler((path,url,init)=>{if(init.method==='GET'&&path==='301')f.advance(2000);return null;});
  await assert.rejects(f.quick('301',{deadlineAt}),error=>error.code==='REPLY_WINDOW_EXPIRED'&&error.status===409&&error.preAttempt===true&&error.message==='허용된 답장 시간 창이 지나 답장을 보내지 않았어요.');
  assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').length,0);
  await assert.rejects(f.quick('302',{deadlineAt:'내일 아침'}),{code:'INVALID_DEADLINE',status:400});
  assert.equal((await f.quick('302',{deadlineAt:'2026-10-13T01:00:00Z'})).attempt.status,'sent');
});

// GB1: a needs_human risk note is never overwritten by a lower automatic state, so the deletion protection stays.
test('GB1 a needs_human comment refuses spam_suspect / hold / ignored and a member null with 409 RISK_PROTECTED, keeping canDelete false',async t=>{
  const f=fixture(t);f.add('301',{autoTriage:{state:'needs_human',reasonKo:'환불 문의',commentKo:'환불 되나요?',category:'refund_billing',personaId:'synk-ko',updatedAt:'2026-10-13T00:00:00.000Z'}});
  const admin={id:'admin',role:'admin',active:true};f.store.put('users',admin.id,admin);
  const marketing=createSocialMarketingService({store:f.store,performance:{list:()=>({entries:[],metricDefinitions:[]})},clock:()=>'2026-10-13T00:00:00.000Z'});
  const lower=state=>({state,reasonKo:'스팸 의심',commentKo:'',category:'spam_ad',personaId:'synk-ko'});
  for(const value of [lower('spam_suspect'),lower('hold'),lower('ignored'),lower('dm_owned'),null])
    assert.throws(()=>marketing.saveInbox(f.member,{revision:1,autoTriage:value},'inbox-301'),error=>error.status===409&&error.code==='RISK_PROTECTED'&&error.message==='사람 확인이 필요한 댓글의 위험 분류는 다른 자동 분류로 덮어쓸 수 없어요.');
  const row=f.store.get('socialInbox','inbox-301');assert.equal(row.revision,1);assert.equal(row.autoTriage.state,'needs_human');
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-301').canDelete,false);await assert.rejects(f.remove('301'),{code:'RISK_PROTECTED'});assert.equal(f.calls.length,0);
  // needs_human itself can be saved again, and an admin may clear it on purpose.
  assert.equal(marketing.saveInbox(f.member,{revision:1,autoTriage:{...lower('needs_human'),reasonKo:'다시 확인'}},'inbox-301').item.autoTriage.state,'needs_human');
  assert.equal(marketing.saveInbox(admin,{revision:2,autoTriage:null},'inbox-301').item.autoTriage,null);
});

// GC2: rejecting a YouTube original hides its replies, so a needs_human or own reply under it protects the original.
test('GC2 a YouTube original with a needs_human or own collected reply is never moderated and its replies stay open',async t=>{
  const f=youtubeFixture(t);const child={...f.row,id:'child',externalId:'UgxSPAMcomment01.reply01',parentExternalId:f.row.externalId,text:'환불해 주세요',author:'Friend',autoTriage:{state:'needs_human'}};f.store.put('socialInbox',child.id,child);
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox').canDelete,false);
  await assert.rejects(f.remove(),{code:'RISK_PROTECTED',status:409,message:'사람이 확인해야 하는 답글이 달린 원댓글은 삭제하지 않아요. YouTube에서 직접 확인해 주세요.'});
  assert.equal(f.posts(),0);assert.equal(f.calls.filter(c=>c.path.endsWith('setModerationStatus')).length,0);assert.equal(f.store.all('socialModerationAttempts').length,0);
  assert.equal(f.store.get('socialInbox','child').deleted,undefined);assert.equal(f.store.get('socialInbox','inbox').deleted,undefined);
  for(const own of [{isAccountReply:true},{isOwnComment:true},{authorExternalId:f.YT},{metaAccountReply:{confirmed:false}}]){
    f.store.put('socialInbox','child',{...child,autoTriage:undefined,...own});
    assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox').canDelete,false);
    await assert.rejects(f.remove(),{code:'ALREADY_ANSWERED_PROTECTED',status:409,message:'이 채널이 이미 답장한 답글이 달린 원댓글은 삭제하지 않아요. YouTube에서 직접 확인해 주세요.'});
  }
  assert.equal(f.posts(),0);assert.equal(f.store.get('socialInbox','child').deleted,undefined);
  // The race path: a needs_human reply collected while the original is being read stops the deletion at the last check.
  f.store.put('socialInbox','child',{...child,autoTriage:undefined});let raced=false;
  f.setRead(parsed=>{if(!raced&&parsed.pathname==='/youtube/v3/commentThreads'){raced=true;f.store.put('socialInbox','child',{...child,autoTriage:{state:'needs_human'}});}return null;});
  await assert.rejects(f.remove(),{code:'RISK_PROTECTED'});assert.ok(raced);assert.equal(f.posts(),0);assert.equal(f.store.all('socialModerationAttempts').length,0);
});

// GC4: an own reply held for review / hidden is not in replyCount but still protects the original from deletion.
test('GC4 a held-for-review YouTube own reply or a hidden Instagram own reply (replyCount 0) is ALREADY_ANSWERED_PROTECTED',async t=>{
  const f=youtubeFixture(t,{replies:[{id:'UgxSPAMcomment01.heldOwn01',snippet:{parentId:'UgxSPAMcomment01',authorChannelId:{value:'UC'+'q'.repeat(22)},moderationStatus:'heldForReview',textOriginal:'답장',publishedAt:'2026-12-07T00:30:00Z'}}]});
  await assert.rejects(f.remove(),{code:'ALREADY_ANSWERED_PROTECTED',status:409});assert.equal(f.posts(),0);assert.equal(f.store.all('socialModerationAttempts').length,0);
  assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence.replyCount,0,'the held reply is not public');assert.equal(f.store.get('socialInbox','inbox').deleted,undefined);
  const g=fixture(t);g.add('301');g.comments['301'].replies=[{id:'701',from:{id:'100'},parent_id:'301',hidden:true,timestamp:'2026-10-13T00:00:00+0000'}];
  await assert.rejects(g.remove('301'),{code:'ALREADY_ANSWERED_PROTECTED',status:409});assert.equal(g.calls.filter(c=>c.method==='DELETE').length,0);assert.equal(g.store.get('socialInbox','inbox-301').externalReplyEvidence.replyCount,0);
  g.comments['301'].replies=[{id:'702',from:{id:'901'},parent_id:'301',hidden:true}];assert.equal((await g.remove('301')).moderation.status,'deleted','another person hidden reply does not protect');
});

// GC5: comments.list(id) has no videoId, so the video is proven through commentThreads for an original and for a reply's parent.
test('GC5 YouTube deletion proves the video: another video original or reply in the same channel is COMMENT_MISMATCH, a same-video reply passes',async t=>{
  const f=youtubeFixture(t);const OTHER='otherVideo1';
  const reply={...f.row,id:'reply',externalId:'UgxSPAMcomment01.reply02',parentExternalId:f.row.externalId,text:'스팸 답글',author:'Spammer2'};
  const misplaced={...reply,id:'misplaced',externalId:'UgxSPAMcomment01.reply03',nativePostId:OTHER,text:'다른 영상이라고 기록된 답글'};
  const otherOriginal={...f.row,id:'otherOriginal',externalId:'UgxOTHERcomment1',nativePostId:OTHER,text:'다른 영상 원댓글'};
  for(const row of [reply,misplaced,otherOriginal])f.store.put('socialInbox',row.id,row);
  const remove=id=>f.service.deleteComment(f.member,{inboxId:id,revision:f.store.get('socialInbox',id).revision,reason:'광고'});
  await assert.rejects(remove('otherOriginal'),{code:'COMMENT_MISMATCH'});
  const original=f.calls.find(c=>c.path==='/youtube/v3/commentThreads'&&c.params.id==='UgxOTHERcomment1');assert.ok(original,'an original is read through commentThreads');assert.equal(original.params.part,'snippet,replies');
  assert.ok(!f.calls.some(c=>c.path==='/youtube/v3/comments'&&c.params.id==='UgxOTHERcomment1'),'not through comments.list');
  await assert.rejects(remove('misplaced'),{code:'COMMENT_MISMATCH'});
  assert.ok(f.calls.some(c=>c.path==='/youtube/v3/comments'&&c.params.id===misplaced.externalId));assert.ok(f.calls.some(c=>c.path==='/youtube/v3/commentThreads'&&c.params.id===f.row.externalId),'the parent thread is read');
  assert.equal(f.posts(),0);assert.equal(f.store.all('socialModerationAttempts').length,0);
  // A parent thread that cannot be read is never already_deleted.
  f.setRead(parsed=>parsed.pathname==='/youtube/v3/commentThreads'?json({error:{code:404,errors:[{reason:'commentNotFound'}]}},404):null);
  await assert.rejects(remove('reply'),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone===false);
  f.setRead(parsed=>parsed.pathname==='/youtube/v3/commentThreads'?json({items:[]}):null);
  await assert.rejects(remove('reply'),error=>error.code==='COMMENT_UNAVAILABLE'&&error.commentGone===false);
  assert.equal(f.store.get('socialInbox','reply').deleted,undefined);assert.equal(f.posts(),0);
  // The thread answering another video for the collected original is a mismatch too.
  f.setRead(null);f.state.videos[f.row.externalId]=OTHER;await assert.rejects(f.remove(),{code:'COMMENT_MISMATCH'});assert.equal(f.posts(),0);
  delete f.state.videos[f.row.externalId];assert.equal((await remove('reply')).moderation.status,'deleted','a reply under the collected video passes');assert.equal(f.posts(),1);
});

test('R4 GB1/GC1/GC2/GC3/GC4/GC5/GE1 regressions',async t=>{
  await t.test('GB1 needs_human refuses auto_replied when outboundSent is false',async t=>{
    const f=fixture(t);f.add('301',{outboundSent:false,autoTriage:{state:'needs_human',reasonKo:'환불',category:'refund_billing',updatedAt:'2026-10-13T00:00:00.000Z'}});
    const {createSocialMarketingService}=await import('./social-marketing.mjs');
    const marketing=createSocialMarketingService({store:f.store,clock:()=>'2026-10-13T00:01:00.000Z'});
    assert.throws(()=>marketing.saveInbox(f.member,{revision:1,autoTriage:{state:'auto_replied'}},'inbox-301'),{code:'RISK_PROTECTED',status:409});
  });
  await t.test('GC1/GC3 YouTube thread id mismatch, 404 commentThreads+alive comments, and edit during reply read',async t=>{
    const f=youtubeFixture(t);
    f.setRead(p=>p.pathname==='/youtube/v3/commentThreads'?json({items:[{id:'UgxTHREADdiff001',snippet:{channelId:f.YT,videoId:f.VIDEO,totalReplyCount:0,topLevelComment:{id:f.row.externalId,snippet:{channelId:f.YT,textOriginal:f.row.text,textDisplay:f.row.text,authorChannelId:{value:f.author}}}}}]}):null);
    assert.equal((await f.remove()).moderation.status,'deleted');
    // GA5/GA7: stored threadExternalId resolves directly in 1 call even when thread id differs from topLevelComment.id
    const g=youtubeFixture(t);g.store.put('socialInbox','inbox',{...g.row,threadExternalId:'UgxTHREADstored9'});
    g.setRead(p=>p.pathname==='/youtube/v3/commentThreads'&&p.searchParams.get('id')==='UgxTHREADstored9'?json({items:[{id:'UgxTHREADstored9',snippet:{channelId:g.YT,videoId:g.VIDEO,totalReplyCount:0,topLevelComment:{id:g.row.externalId,snippet:{channelId:g.YT,textOriginal:g.row.text,textDisplay:g.row.text,authorChannelId:{value:g.author}}}}}]}):null);
    assert.equal((await g.remove()).moderation.status,'deleted');
    const g2=youtubeFixture(t);
    g2.setRead(p=>p.pathname==='/youtube/v3/commentThreads'&&p.searchParams.get('id')?json({error:{code:404}},404):p.pathname==='/youtube/v3/commentThreads'&&p.searchParams.get('videoId')?json({items:[]}):null);
    await assert.rejects(g2.remove(),{code:'COMMENT_MISMATCH'});assert.equal(g2.store.get('socialInbox','inbox').deleted,undefined);
    // R7-GA5: legacy row without threadExternalId past 4 pages fails closed with COMMENT_PROOF_INCOMPLETE (not COMMENT_MISMATCH)
    const g3=youtubeFixture(t);let pg=0;
    g3.setRead(p=>p.pathname==='/youtube/v3/commentThreads'&&p.searchParams.get('id')?json({error:{code:404}},404):p.pathname==='/youtube/v3/commentThreads'&&p.searchParams.get('videoId')?json({items:[],nextPageToken:'p'+(++pg)}):null);
    await assert.rejects(g3.remove(),{code:'COMMENT_PROOF_INCOMPLETE',status:409});assert.equal(g3.posts(),0);
    // R7-GA2: >5 replies (truncated embedded replies) refuses fail-closed without reopening an edit gap before POST
    const sixReplies=Array.from({length:6},(_,i)=>({id:`UgxSPAMcomment01.r${i}`,snippet:{parentId:'UgxSPAMcomment01',authorChannelId:{value:'UC'+'x'.repeat(22)},textOriginal:`답글${i}`,publishedAt:'2026-12-07T00:10:00Z'}}));
    const g4=youtubeFixture(t,{replies:sixReplies});
    await assert.rejects(g4.remove(),{code:'REPLY_HISTORY_INCOMPLETE',status:409});assert.equal(g4.posts(),0);
    // GA1/GA5: 1->1 reply swap (other reply gone, own reply posted) during second read aborts deletion
    const h2=youtubeFixture(t,{replies:[{id:'UgxSPAMcomment01.other01',snippet:{parentId:'UgxSPAMcomment01',authorChannelId:{value:'UC'+'x'.repeat(22)},textOriginal:'남의 답글',publishedAt:'2026-12-07T00:10:00Z'}}]});let n2=0;
    h2.setRead(p=>{if(p.pathname==='/youtube/v3/commentThreads'&&++n2>=2)return json({items:[{id:h2.row.externalId,snippet:{channelId:h2.YT,videoId:h2.VIDEO,totalReplyCount:1,topLevelComment:{id:h2.row.externalId,snippet:{channelId:h2.YT,textOriginal:h2.row.text,textDisplay:h2.row.text,authorChannelId:{value:h2.author}}}},replies:{comments:[{id:'UgxSPAMcomment01.ownNEW',snippet:{parentId:h2.row.externalId,authorChannelId:{value:h2.YT},textOriginal:'새 내 답글'}}]}}]});return null;});
    await assert.rejects(h2.remove(),{code:'ALREADY_ANSWERED_PROTECTED'});assert.equal(h2.posts(),0);
    const h=youtubeFixture(t);let reads=0;
    h.setRead(p=>{if(p.pathname==='/youtube/v3/commentThreads'&&++reads>=2)return json({items:[{id:h.row.externalId,snippet:{channelId:h.YT,videoId:h.VIDEO,totalReplyCount:0,topLevelComment:{id:h.row.externalId,snippet:{channelId:h.YT,textOriginal:'일반 문의로 수정',textDisplay:'일반 문의로 수정',authorChannelId:{value:h.author}}}}}]});return null;});
    await assert.rejects(h.remove(),{code:'COMMENT_CHANGED'});assert.equal(h.posts(),0);
  });
  await t.test('GC2/GC4/GE1 markDeleted preserves needs_human, foreign id mismatch stays unknown, recheckOnly never deletes',async t=>{
    const f=fixture(t);f.add('301');f.add('302');f.add('303');
    f.setHandler((p,u,init)=>{if(p==='301'&&init.method==='DELETE'){const r=f.store.get('socialInbox','inbox-301');f.store.put('socialInbox','inbox-301',{...r,autoTriage:{state:'needs_human',reasonKo:'안전',category:'self_harm',updatedAt:'2026-10-13T00:00:00Z'}});}return null;});
    await f.remove('301');const r1=f.store.get('socialInbox','inbox-301');assert.equal(r1.autoTriage.state,'needs_human');assert.equal(r1.status,'open');
    f.setHandler((p,u,init)=>p==='302'&&init.method==='DELETE'?Promise.reject(Error('lost')):null);
    const unk=await f.remove('302',{idempotencyKey:'k-unk'});assert.equal(unk.moderation.status,'unknown');
    f.advance(11*60000);f.setHandler((p,u,init)=>p==='302'&&init.method==='GET'?json({id:'99999',text:'other',media:{id:'200'},from:{id:'900'}}):null);
    assert.equal((await f.remove('302',{idempotencyKey:'k-unk'})).moderation.status,'unknown');
    f.setHandler(null);const start=f.calls.length;
    const ro=await f.remove('303',{idempotencyKey:'missing-key',recheckOnly:true});
    assert.equal(ro.moderation.status,'failed');assert.equal(ro.moderation.errorCode,'DELETE_NOT_FOUND');assert.equal(f.calls.length,start);
  });
  await t.test('GC5 concurrent quickSend with same idempotencyKey returns saved sent attempt',async t=>{
    const f=fixture(t);f.add('301');let release,n=0;const gate=new Promise(r=>release=r);
    f.setHandler(async(p,u,init)=>{if(p==='301'&&init.method==='GET'&&++n===2){await gate;}return null;});
    const p1=f.quick('301',{idempotencyKey:'same-k'});const p2=f.quick('301',{idempotencyKey:'same-k'});
    const r1=await p1;release();const r2=await p2;
    assert.equal(r1.attempt.status,'sent');assert.equal(r2.attempt.status,'sent');assert.equal(r2.attempt.id,'same-k');assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  });
});

test('quickSend and deleteComment persist Meta usage headers into socialInboxRequests, expose throttleLevel via health() and preserve metaUsage across reserve()',async t=>{
  const f=fixture(t);f.add('301');f.add('302');f.add('303');
  let usage={'x-app-usage':'{"call_count":66,"total_cputime":20,"total_time":25}'};
  f.setHandler((path,url,init)=>{
    if(path==='301/replies'&&init.method==='POST')return json({id:'901'},200,usage);
    if(path==='302'&&init.method==='DELETE')return json({success:true},200,{'x-business-use-case-usage':'{"100":[{"type":"instagram","call_count":84,"total_cputime":40,"total_time":55}]}'});
    return null;
  });
  await f.quick('301');
  let health=f.service.health(f.member).channels.find(c=>c.channelId==='channel');
  assert.equal(health.throttleLevel,'slow');assert.equal(health.metaUsage.pct,66);
  // A subsequent call without usage headers preserves metaUsage inside reserve()
  await f.quick('303');
  assert.equal(f.store.get('socialInboxRequests','channel').metaUsage.pct,66,'reserve preserves stored metaUsage');
  // deleteComment also captures X-Business-Use-Case-Usage into the shared budget row while preserving X-App-Usage scope
  f.advance(60000);
  const delRes=await f.remove('302');
  assert.equal(delRes.metaThrottle.level,'pause');assert.equal(delRes.metaThrottle.usage.pct,84);
  health=f.service.health(f.member).channels.find(c=>c.channelId==='channel');
  assert.equal(health.throttleLevel,'pause');assert.equal(health.metaUsage.pct,84);assert.equal(health.metaUsage.source,'app+buc');
  // Expires back to normal after 15m TTL
  f.advance(16*60000);
  health=f.service.health(f.member).channels.find(c=>c.channelId==='channel');
  assert.equal(health.throttleLevel,'normal');assert.equal(health.metaUsage,null);
});

test('GB1 / GA1 / B1 / B2 / B3 / CB4: quickSend, send and deleteComment enforce pre-POST throttle and localCooldown/localBudgetLimit, share only verified appId, and forward 429 metadata via social-routes',async t=>{
  const f=fixture(t);f.add('301');f.add('302');f.add('303');f.add('304');
  f.store.setSecret('channel:channel',{...f.credentials,appId:'app-shared-1'});
  const ch2={id:'channel-2',platform:'instagram',externalId:'202',handle:'synk2',displayName:'SYNK 2',ownerIds:[f.member.id],teamId:'a',active:true,connectionVersion:1};
  const ch3={id:'channel-3',platform:'instagram',externalId:'303',handle:'synk3',displayName:'SYNK 3',ownerIds:[f.member.id],teamId:'a',active:true,connectionVersion:1};
  f.store.put('channels',ch2.id,ch2);f.store.setSecret('channel:'+ch2.id,{...f.credentials,appId:'app-shared-1',accessToken:'synthetic-meta-secret-2'});
  f.store.put('channels',ch3.id,ch3);f.store.setSecret('channel:'+ch3.id,{...f.credentials,accessToken:'synthetic-meta-secret-3'});
  f.store.put('socialInbox','inbox-401',{id:'inbox-401',channelId:ch2.id,revision:1,kind:'comment',source:'api:instagram',sourceAccountId:'202',externalId:'401',nativePostId:'200',parentExternalId:null,text:'질문 401',author:'reader',url:'https://www.instagram.com/p/ABC/',importedAt:'2026-10-13T00:00:00.000Z',status:'open',outboundSent:false});
  f.store.put('socialInbox','inbox-501',{id:'inbox-501',channelId:ch3.id,revision:1,kind:'comment',source:'api:instagram',sourceAccountId:'303',externalId:'501',nativePostId:'200',parentExternalId:null,text:'질문 501',author:'reader',url:'https://www.instagram.com/p/ABC/',importedAt:'2026-10-13T00:00:00.000Z',status:'open',outboundSent:false});
  f.setHandler((path,url,init)=>{
    if(path==='301/replies'&&init.method==='POST')return json({id:'901'},200,{'x-app-usage':'{"call_count":88,"total_cputime":25,"total_time":35}'});
    return null;
  });
  const first=await f.quick('301');
  assert.equal(first.attempt.status,'sent');
  assert.equal(first.metaThrottle.level,'pause');assert.equal(first.metaThrottle.usage.pct,88);assert.equal(first.metaThrottle.appLevel,'pause');assert.ok(first.metaThrottle.appGroup);
  const afterFirst=f.calls.length;
  // Next quickSend & deleteComment on channel 1 and quickSend on same-app channel 2 reject preAttempt with 0 Meta calls
  await assert.rejects(f.quick('302'),err=>err.code==='META_USAGE_THROTTLED'&&err.status===429&&err.preAttempt===true&&err.metaThrottle?.level==='pause');
  await assert.rejects(f.remove('303'),err=>err.code==='META_USAGE_THROTTLED'&&err.status===429&&err.preAttempt===true&&err.metaThrottle?.level==='pause');
  await assert.rejects(f.service.quickSend(f.member,{inboxId:'inbox-401',revision:1,text:'답글'}),err=>err.code==='META_USAGE_THROTTLED'&&err.status===429&&err.preAttempt===true,'GA3: sibling channel with same appId blocked');
  assert.equal(f.calls.length,afterFirst,'0 extra Meta network calls while paused');
  // GA1: unverified channel-3 (no appId) has no metaAppGroup and stays normal
  assert.equal(f.service.health(f.member).channels.find(c=>c.channelId==='channel-3').throttleLevel,'normal');
  assert.equal(f.service.health(f.member).channels.find(c=>c.channelId==='channel-3').metaAppGroup,null);
  // HTTP routes forward 429 code, preAttempt, localCooldown, nextRetryAt and metaThrottle in JSON body (including /inbox/provider/sync CB4)
  const sent=[];let currentBody={};
  const stubInboxProvider={sync:async()=>{throw Object.assign(new Error('Meta API 사용량이 높아 댓글 수집을 잠시 쉬고 있어요.'),{code:'RATE_LIMIT',status:429,inboxSafe:true,metaUsageThrottled:true,nextRetryAt:'2026-10-13T00:15:00.000Z',metaThrottle:{level:'pause',usage:{pct:88}}});}};
  const routeHandle=createSocialRoutes({replies:f.service,inboxProvider:stubInboxProvider,origin:'https://workspace.test',session:()=>({hash:'h',user:f.member,body:{csrfToken:'csrf'}}),body:async()=>currentBody,send:(res,status,data)=>{sent.push({status,body:data});}});
  const handle=async(p,payload)=>{currentBody=payload;const before=sent.length;const ok=await routeHandle({method:'POST',headers:{origin:'https://workspace.test','x-csrf-token':'csrf'}},{},{url:new URL('https://workspace.test'+p)});assert.equal(ok,true);return sent[before];};
  const rQuick=await handle('/api/social/inbox/reply/quick',{inboxId:'inbox-302',revision:1,text:'고마워요'});
  assert.equal(rQuick.status,429);assert.equal(rQuick.body.code,'META_USAGE_THROTTLED');assert.equal(rQuick.body.preAttempt,true);assert.equal(rQuick.body.metaThrottle.level,'pause');
  const rDel=await handle('/api/social/inbox/moderation/delete',{inboxId:'inbox-303',revision:1,reason:'광고'});
  assert.equal(rDel.status,429);assert.equal(rDel.body.code,'META_USAGE_THROTTLED');assert.equal(rDel.body.preAttempt,true);
  const rSync=await handle('/api/social/inbox/provider/sync',{channelId:'channel'});
  assert.equal(rSync.status,429);assert.equal(rSync.body.code,'RATE_LIMIT');assert.equal(rSync.body.metaUsageThrottled,true);assert.equal(rSync.body.nextRetryAt,'2026-10-13T00:15:00.000Z');assert.equal(rSync.body.metaThrottle.level,'pause');
  // B1 / GB1 / CB1: after TTL clears, send() blocks POST when GET /me inside send() returns 88% usage and cleans up preparing attempt
  f.advance(16*60000);f.setHandler(null);
  const pv=await f.service.preview(f.member,{inboxId:'inbox-302',revision:1,text:'미리보기 답장'});
  const postsBeforeSend=f.calls.filter(c=>c.method==='POST').length;
  f.setHandler(path=>path==='me'?json({id:'100',username:'synk',name:'SYNK'},200,{'x-app-usage':'{"call_count":88,"total_cputime":20,"total_time":30}'}):null);
  const rSendPause=await handle('/api/social/inbox/reply/send',{previewId:pv.preview.id,confirmationToken:pv.confirmationToken,idempotencyKey:pv.idempotencyKey});
  assert.equal(rSendPause.status,429);assert.equal(rSendPause.body.code,'META_USAGE_THROTTLED');assert.equal(rSendPause.body.preAttempt,true);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,postsBeforeSend,'B1/GB1: send() never POSTs after GET reports 88% pause');
  assert.equal(f.store.get('socialReplyAttempts',pv.idempotencyKey),null,'B1/GB1: preparing attempt cleaned up on pre-POST pause');
  // B2 / GB2 / GB5 / B3: after TTL clears, setting ONLY socialReplyRequests (K.writes) cooldown blocks quickSend, send and deleteComment with preAttempt: true and localCooldown: true
  f.advance(16*60000);f.setHandler(null);
  const pv2=await f.service.preview(f.member,{inboxId:'inbox-304',revision:1,text:'쿨다운 검증'});
  f.store.put('socialReplyRequests','channel',{times:[],retryAt:Date.parse('2026-10-13T01:00:00.000Z')});
  const rSendCool=await handle('/api/social/inbox/reply/send',{previewId:pv2.preview.id,confirmationToken:pv2.confirmationToken,idempotencyKey:pv2.idempotencyKey});
  assert.equal(rSendCool.status,429);assert.equal(rSendCool.body.code,'META_RATE_LIMIT');assert.equal(rSendCool.body.localCooldown,true);assert.equal(rSendCool.body.preAttempt,true);
  assert.equal(f.store.get('socialReplyAttempts',pv2.idempotencyKey),null,'GB2: no failed attempt created on send() localCooldown');
  await assert.rejects(f.quick('302'),err=>err.code==='META_RATE_LIMIT'&&err.status===429&&err.localCooldown===true&&err.preAttempt===true);
  await assert.rejects(f.remove('303'),err=>err.code==='META_RATE_LIMIT'&&err.status===429&&err.localCooldown===true&&err.preAttempt===true,'B3: deleteComment pre-DELETE cooldown sets preAttempt: true');
  const rCool=await handle('/api/social/inbox/reply/quick',{inboxId:'inbox-302',revision:1,text:'고마워요'});
  assert.equal(rCool.status,429);assert.equal(rCool.body.code,'META_RATE_LIMIT');assert.equal(rCool.body.localCooldown,true);assert.equal(rCool.body.preAttempt,true);
});

function fastChild(t,platform='instagram',options){
  const f=fixture(t,{platform,...options}),ig=platform==='instagram';
  const parent=f.add('300'),target=parent.externalId,edge=target+(ig?'/replies':'/comments');
  const comment=f.add('301',{parentExternalId:target,remoteCreatedAt:f.clock()});
  const child=ig?{id:comment.externalId,text:comment.text,parent_id:target,timestamp:f.clock(),from:{id:'900'}}:
    {id:comment.externalId,message:comment.text,parent:{id:target},created_time:f.clock(),can_comment:true,comment_count:0};
  const prior=ig?{id:'400',from:{id:'100'},text:'@reader 첫 답장',timestamp:'2026-10-12T23:50:00Z',parent_id:target}:
    {id:'400',from:{id:'100'},message:'@reader 첫 답장',created_time:'2026-10-12T23:50:00Z',parent:{id:target},comment_count:0};
  const viewer={id:'200_302',message:'다른 시청자 답글',parent:{id:target},created_time:f.clock(),comment_count:0};
  const data=ig?[prior]:[child,viewer,prior],remote={ [comment.externalId]:child },opts={};
  f.setHandler((path,url,init)=>{
    if(init.method==='GET'&&typeof remote[path]==='function')return remote[path](url,init);
    if(init.method==='GET'&&remote[path])return json(remote[path]);
    if(path===edge&&init.method==='GET')return json(opts.page?.(url)||{data});
    if(path===edge&&init.method==='POST')return opts.post?.();
  });
  const ledger=(id,record)=>f.store.put('socialReplyAttempts',id,{id,channelId:'channel',sourceAccountId:'100',externalId:target,status:'sent',...record});
  return {...f,parent,target,child,edge,prior,remote,data,opts,ledger};
}

for(const platform of ['instagram','facebook']){
  test(platform+' 대댓글은 끝 페이지의 답장도 확인하고 원격과 장부의 같은 ID를 한 번만 센다',async t=>{
    const f=fastChild(t,platform);
    f.ledger('first',{remoteReplyId:f.prior.id});
    const firstPage=platform==='facebook'?f.data.slice(0,-1):[f.child];
    f.opts.page=url=>url.searchParams.has('after')?{data:[f.prior]}:{data:firstPage,paging:{next:'next',cursors:{after:'cursor'}}};
    const {attempt}=await f.quick('301');
    assert.equal(attempt.status,'sent');
    assert.equal(f.calls.filter(c=>c.path===f.edge&&c.method==='GET').length,2);
    assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>c.path),[f.edge]);
    const saved=f.store.get('socialReplyAttempts',attempt.id);
    assert.equal(saved.threadTargetId,f.target);
    assert.deepEqual(saved.priorOwnReplyIds,[...firstPage.map(r=>r.id),'400']);
    await assert.rejects(f.quick('301',{text:'다른 답장'}),{code:'CHILD_ALREADY_ANSWERED'});
    f.advance(60000);
    const sibling=f.add('303',{parentExternalId:f.target});
    f.remote[sibling.externalId]={...f.child,id:sibling.externalId,text:sibling.text,message:sibling.text,timestamp:f.clock(),created_time:f.clock()};
    await assert.rejects(f.quick('303'),{code:'THREAD_REPLY_LIMIT'});
  });
  test(platform+' 부모 삭제가 진행 중이거나 결과가 불명확하면 대댓글에 답장할 수 없다',async t=>{
    const f=fastChild(t,platform),input={inboxId:'inbox-301',revision:1,text:'추가 답장'};
    const early=await f.service.preview(f.member,input);
    for(const status of ['preparing','submitting','unknown']){
      f.store.put('socialModerationAttempts','m',{id:'m',inboxId:f.parent.id,channelId:'channel',sourceAccountId:'100',
        externalId:f.target,status,createdAt:'2026-10-12T23:00:00Z',leaseUntil:'2026-10-13T00:02:00Z'});
      const view=f.service.workspace(f.member).items.find(r=>r.inboxId===input.inboxId);
      assert.equal(view.canReply,false);
      await assert.rejects(f.service.preview(f.member,input),{code:'DELETE_PENDING'});
      await assert.rejects(f.service.send(f.member,{...early,previewId:early.preview.id}),{code:'DELETE_PENDING'});
      await assert.rejects(f.quick('301'),{code:'DELETE_PENDING'});
    }
    assert.equal(f.calls.some(c=>c.method==='POST'),false);
  });

  test(platform+' 대댓글 전송 직전 원격 목록을 읽는 동안 시작된 부모 삭제도 차단한다',async t=>{
    const f=fastChild(t,platform);
    const preview=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'추가 답장'});
    f.opts.page=()=>{
      f.store.put('socialModerationAttempts','m',{id:'m',inboxId:f.parent.id,channelId:'channel',sourceAccountId:'100',
        externalId:f.target,status:'submitting',createdAt:f.clock(),leaseUntil:'2026-10-13T00:02:00Z'});
      return {data:f.data};
    };
    const {attempt}=await f.service.send(f.member,{...preview,previewId:preview.preview.id});
    assert.equal(attempt.errorCode,'DELETE_PENDING');
    assert.equal(f.calls.some(c=>c.method==='POST'),false);
  });

  test(platform+' 원댓글에서 관찰한 대댓글 답장은 같은 채널의 전송 기록과 대조한다',async t=>{
    const f=fastChild(t,platform);
    f.comments[f.target].replies=f.data;
    await assert.rejects(f.quick('300'),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
    const parent=()=>f.service.workspace(f.member).items.find(r=>r.inboxId===f.parent.id);
    const record={inboxId:'inbox-301',externalId:f.child.id,threadTargetId:f.target,remoteReplyId:f.prior.id};
    f.ledger('other',{...record,channelId:'other'});
    assert.equal(parent().observedReply.knownLocal,false);
    f.ledger('old-account',{...record,inboxId:'old-child',sourceAccountId:'999'});
    assert.equal(parent().observedReply.knownLocal,false);
    f.ledger('sent',record);
    assert.equal(parent().observedReply.knownLocal,true);
    assert.equal(parent().latestAttempt,null);
  });

  test(platform+' 원격 목록에 늦게 반영되는 전송도 대댓글 중복을 막는다',async t=>{
    for(const [code,record] of [
      ['CHILD_ALREADY_ANSWERED',{inboxId:'inbox-301'}],
      ['CHILD_ALREADY_ANSWERED',{externalId:platform==='instagram'?'301':'200_301'}],
      ['CHILD_ALREADY_ANSWERED',{sentAt:'2026-10-13T00:00:00Z'}],
      ['CHILD_ALREADY_ANSWERED',{createdAt:'2026-10-13T00:00:01Z'}],
      ['DUPLICATE_THREAD_REPLY',{text:'@other 장부 답장'}],
    ]){
      const f=fastChild(t,platform);
      f.comments[f.target].author='100';
      f.data.length=0;
      f.ledger('sent',{inboxId:'inbox-302',threadTargetId:f.target,externalId:'302',remoteReplyId:'999',
        createdAt:'2026-10-12T23:50:00Z',...record});
      await assert.rejects(f.quick('301',{text:'@reader 장부  답장'}),{code});
      assert.equal(f.calls.some(c=>c.method==='POST'),false);
    }
  });

  test(platform+' 대댓글은 작성자, 시각, 참여 이력, 문구와 장부를 확인한다',async t=>{
    const ig=platform==='instagram';
    const cases=[
      ['CHILD_TIMESTAMP_UNAVAILABLE',f=>{f.child[ig?'timestamp':'created_time']=null;}],
      ['COMMENT_CHANGED',f=>{f.child[ig?'text':'message']='수정';}],
      ['COMMENT_MISMATCH',f=>{f.child[ig?'parent_id':'parent']=ig?'999':{id:'999'};}],
      ['COMMENT_UNAVAILABLE',f=>{f.child.is_hidden=true;}],
      ['COMMENT_UNAVAILABLE',f=>{f.remote[f.target]={id:f.target,is_private:true};}],
      ['COMMENT_MISMATCH',f=>{f.remote[f.target]={id:f.target,media:{id:'999'},object:{id:'999'}};}],
      ['COMMENT_MISMATCH',f=>{f.remote[f.target]={id:f.target,parent_id:'777',media:{id:'200'},object:{id:'100_200'}};}],
      ['OWN_COMMENT_PROTECTED',f=>{f.child.from={id:'100'};}],
      ['CHILD_PARENT_UNANSWERED',f=>{f.data.length=0;}],
      ['CHILD_ALREADY_ANSWERED',f=>{f.prior[ig?'timestamp':'created_time']=f.clock();}],
      ...(ig?[['REPLY_AUTHOR_UNVERIFIED',f=>{f.data.push({id:'999'});}]]:[]),
      ['REPLY_HISTORY_INCOMPLETE',f=>{f.opts.page=()=>({data:[],paging:{next:'next',cursors:{after:'same'}}});}],
      ['THREAD_REPLY_LIMIT',f=>{f.ledger('gone',{remoteReplyId:'999'});}],
      ['THREAD_REPLY_LIMIT',f=>{f.ledger('a',{});f.ledger('b',{});}],
      ['DUPLICATE_THREAD_REPLY',()=>{}],
    ];
    for(const [code,change] of cases){
      const f=fastChild(t,platform);change(f);
      await assert.rejects(f.quick('301',{text:'@other 첫   답장'}),{code,status:409});
      assert.ok(f.calls.every(c=>c.method==='GET'),code);
    }
  });
}

test('Instagram은 사용자 ID와 계정 이름으로도 본인 답글을 보호한다',async t=>{
  for(const change of [{username:'SYNK'},{user:{id:'100'}},{from:{username:'synk'}}]){
    const f=fastChild(t);Object.assign(f.child,change);
    await assert.rejects(f.quick('301'),{code:'OWN_COMMENT_PROTECTED'});
  }
});

test('Instagram 즉시 전송은 작성자 없는 답글을 수집한 타인과 네 가지 본인 기록으로 구분한다',async t=>{
  for(const prove of [
    f=>f.add('301',{parentExternalId:f.target,externalReplyEvidence:{sourceAccountId:'100',connectionVersion:1,replyIds:[f.prior.id]}}),
    f=>f.add('300',{metaReplyProofIds:[f.prior.id]}),
    f=>f.ledger('first',{remoteReplyId:f.prior.id}),
    f=>f.add('400',{parentExternalId:f.target,isOwnComment:true}),
  ]){
    const f=fastChild(t);
    prove(f);
    f.add('302',{parentExternalId:f.target,isOwnComment:false,authorExternalId:'900'});
    delete f.prior.from;
    f.data.push({id:f.child.id},{id:'302'});
    const {attempt}=await f.quick('301');
    assert.equal(attempt.status,'sent');
    assert.deepEqual(f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds,['400','301','302']);
    assert.equal(f.calls.filter(c=>c.path===f.child.id).length,1);
    assert.ok(f.calls.every(c=>!['400','302'].includes(c.path)));
  }
});

test('Instagram은 작성자 없는 본인 답글도 숨김 여부, 횟수, 시각, 중복 문구를 검사한다',async t=>{
  const f=fastChild(t);
  f.add('300',{metaReplyProofIds:['400','401']});
  delete f.prior.from;
  f.data.push({...f.prior,id:'401',hidden:true});
  await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT',status:409});
  f.data.pop();
  f.prior.hidden=true;
  await assert.rejects(f.quick('301'),{code:'CHILD_PARENT_UNANSWERED',status:409});
  f.prior.hidden=false;
  await assert.rejects(f.quick('301',{text:'@viewer 첫 답장'}),{code:'DUPLICATE_THREAD_REPLY',status:409});
  f.prior.timestamp=f.child.timestamp;
  await assert.rejects(f.quick('301'),{code:'CHILD_ALREADY_ANSWERED',status:409});
  assert.ok(f.calls.every(c=>c.method==='GET'&&!['400','401'].includes(c.path)));
});

test('Instagram 대댓글은 비어 있지 않고 끝까지 받은 부모 답글 목록만 바로 사용한다',async t=>{
  const f=fastChild(t);
  delete f.prior.from;
  f.prior.user={username:'@SynK'};
  f.prior.username=' synk ';
  const parent={id:f.target,media:{id:'200'},replies:{data:[f.prior,{id:'302',from:{username:'viewer'}}]}};
  f.remote[f.target]=parent;
  assert.equal((await f.quick('301')).attempt.status,'sent');
  assert.ok(!f.calls.some(c=>c.path===f.edge&&c.method==='GET'));
  const fields=new URL(f.calls.find(c=>c.path===f.target).url).searchParams.get('fields');
  assert.ok(fields.includes('replies.limit(50){id,from,user,username,parent_id,timestamp,hidden,text}'));
  for(const replies of [undefined,{data:[]},{data:[f.prior],paging:{next:'next'}}]){
    const g=fastChild(t);
    g.remote[g.target]={...parent,replies};
    g.opts.page=url=>url.searchParams.has('after')?{data:[{...g.prior,id:'401'}]}:
      {data:[g.prior],paging:{next:'next',cursors:{after:'second'}}};
    await assert.rejects(g.quick('301'),{code:'THREAD_REPLY_LIMIT',status:409});
    assert.equal(g.calls.filter(c=>c.path===g.edge&&c.method==='GET').length,2);
    assert.ok(g.calls.every(c=>c.method==='GET'));
  }
});

test('Instagram 대댓글에서 작성자 ID나 이름이 충돌하거나 작성자 객체가 깨지면 기록으로 덮지 않는다',async t=>{
  const f=fastChild(t);
  f.add('300',{metaReplyProofIds:['400']});
  for(const fields of [
    {from:{id:'100'},user:{id:'900'}},{username:'synk',from:{username:'viewer'}},
    {username:'viewer'},{user:{}},{from:{id:'bad'}},{username:['synk']},
  ]){
    f.data[0]={...f.prior,from:undefined,...fields};
    await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  }
  assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!=='400'));
});

test('Instagram 대댓글은 작성자 ID가 있어도 계정 이름이나 본인 답장 기록이 모순되면 차단한다',async t=>{
  const f=fastChild(t);
  f.add('300',{metaReplyProofIds:['503']});
  for(const reply of [
    {id:'502',from:{id:'901'},username:'@SynK'},
    {id:'503',from:{id:'901'}},
    {id:'502',user:{id:'100'},from:{username:'viewer'}},
    {id:'502',from:{id:'901',username:'viewer'},username:'other'},
    {id:'502',from:{id:'901'},user:{username:['viewer']}},
    {id:'502',from:{id:'100'},user:{id:'bad'}},
    {id:'502',from:{id:'901'},user:{id:'bad'}},
    {id:'502',from:{id:'901'},user:{}},
    {id:'502',from:{id:'bad'},username:'viewer'},
    {id:'502',from:{id:'901'},username:'   '},
    {id:'502',from:{id:'901'},username:'@@@'},
    {id:'502',from:{id:'901',username:'@@@'}},
    {id:'502',user:{id:'901',username:'   '}},
  ]){
    f.data[1]=reply;
    await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409},JSON.stringify(reply));
  }
  assert.ok(f.calls.every(c=>c.method==='GET'&&!['502','503'].includes(c.path)));
});

test('Instagram 대댓글은 같은 채널과 부모에 속하고 타인 ID가 검증된 행만 신뢰한다',async t=>{
  const f=fastChild(t);
  f.data.push({id:'302'});
  f.remote['302']={id:'302'};
  for(const changes of [
    {channelId:'other'},{parentExternalId:'999'},{isOwnComment:undefined},{authorExternalId:'bad'},
  ]){
    f.add('302',{parentExternalId:f.target,isOwnComment:false,authorExternalId:'901',...changes});
    const start=f.calls.length;
    await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
    assert.equal(f.since(start).filter(c=>c.path==='302').length,1);
  }
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Instagram 대댓글 단건 조회는 답글 ID와 부모를 대조하고 본인으로 확인되면 횟수에 포함한다',async t=>{
  const f=fastChild(t);
  f.data.push({id:'502',parent_id:f.target});
  for(const reply of [{id:'503',username:'viewer'},{id:'502',parent_id:'999',from:{id:'900'}},{id:'502',username:'synk',user:{username:'viewer'}}]){
    f.remote['502']=reply;
    await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  }
  f.remote['502']={...f.prior,id:'502'};
  await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT',status:409});
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Instagram 대댓글 단건 조회 한도는 페이지를 넘겨도 총 다섯 건이다',async t=>{
  const f=fastChild(t),extra=Array.from({length:6},(_,i)=>({id:String(501+i)}));
  for(const reply of extra)f.remote[reply.id]={...reply,parent_id:f.target,from:{id:'901'}};
  f.opts.page=url=>url.searchParams.has('after')?{data:extra.slice(3)}:
    {data:[f.prior,...extra.slice(0,3)],paging:{next:'next',cursors:{after:'second'}}};
  await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  assert.deepEqual(f.calls.filter(c=>/^50\d$/.test(c.path)).map(c=>c.path),['501','502','503','504','505']);
  assert.ok(f.calls.every(c=>c.method==='GET'));
  extra.pop();
  assert.equal((await f.quick('301')).attempt.status,'sent');
});

test('Instagram 원댓글 삭제와 즉시 전송은 이름만 보이는 답글을 본인 기록으로 판정하지 않는다',async t=>{
  const f=fixture(t);
  f.add('300');
  f.comments['300'].replies=[{id:'400',username:'viewer'}];
  await assert.rejects(f.quick('300'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  await assert.rejects(f.remove('300'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!=='400'));
});

test('Facebook 대댓글 목록에서 작성자가 빠진 답글은 장부와 대조하고 시청자 답글은 통과시킨다',async t=>{
  for(const prove of [
    f=>f.ledger('a',{externalId:'200_303',threadTargetId:f.target,remoteReplyId:f.prior.id}),
    f=>f.add('300',{metaReplyProofIds:[f.prior.id]}),
    f=>f.add('301',{parentExternalId:f.target,metaReplyProofIds:[f.prior.id]}),
    f=>f.add('400',{externalId:f.prior.id,parentExternalId:f.target,metaAccountReply:{confirmed:true}}),
  ]){
    const f=fastChild(t,'facebook');
    f.prior.from={};
    prove(f);
    assert.equal((await f.quick('301')).attempt.status,'sent');
  }
  const f=fastChild(t,'facebook');
  delete f.prior.from;
  await assert.rejects(f.quick('301'),{code:'CHILD_PARENT_UNANSWERED'});
  f.prior.from={id:'100'};
  f.add('300',{metaReplyProofIds:[f.data[1].id]});
  await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT'});
  f.opts.page=()=>({data:f.data,paging:{next:'next'}});
  await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INCOMPLETE'});
  assert.equal(f.calls.some(c=>c.method==='POST'),false);
});

for(const platform of ['instagram','facebook']){
  test(platform+' 대댓글 대상에 작성자 정보가 없고 본인 답장 기록이 있으면 원댓글 조회 전에 보호한다',async t=>{
    for(const change of [
      f=>f.ledger('prior',{remoteReplyId:f.child.id}),
      f=>f.add('300',{metaReplyProofIds:[f.child.id]}),
      f=>f.store.put('socialInbox','other',{id:'other',channelId:'channel',externalId:f.child.id,isAccountReply:true}),
    ]){
      const f=fastChild(t,platform);delete f.child.from;change(f);
      await assert.rejects(f.quick('301'),{code:'OWN_COMMENT_PROTECTED',status:409});
      assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!==f.target));
    }
  });
  test(platform+' 대댓글 즉시 전송은 본인 답장 기록과 충돌하는 작성자 정보를 원댓글 조회 전에 차단한다',async t=>{
    const f=fastChild(t,platform);
    f.ledger('prior',{remoteReplyId:f.child.id});
    delete f.child.from;
    for(const fields of [{from:{id:'901'}},{from:{id:'bad'}},{username:'viewer'},{user:{}}]){
      f.remote[f.child.id]={...f.child,...fields};
      await assert.rejects(f.quick('301'),{code:'REPLY_AUTHOR_UNVERIFIED',status:409},JSON.stringify(fields));
    }
    assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!==f.target));
  });
}

test('Facebook은 다른 사람 태그를 차단하고 본인 태그는 답장 권한을 확인한다',async t=>{
  const f=fastChild(t,'facebook');
  f.child.message_tags=[{id:'100'},{id:999}];
  await assert.rejects(f.quick('301'),{code:'CHILD_MENTIONS_OTHER'});
  assert.match(new URL(f.calls.find(c=>c.path===f.child.id).url).searchParams.get('fields'),/message_tags/);
  f.child.message_tags=[{id:100}];delete f.child.from;
  f.child.can_comment=false;
  await assert.rejects(f.quick('301'),{code:'COMMENT_UNAVAILABLE'});
  f.child.can_comment=true;
  assert.equal((await f.quick('301')).attempt.status,'sent');
});

test('Facebook 대댓글은 등록된 페이지 ID와 레거시 ID는 바로 허용하고 다른 별칭만 확인한다',async t=>{
  const f=fastChild(t,'facebook');
  f.store.put('channels','channel',{...f.channel,name:'채널 이름',legacyId:'600'});
  f.child.message_tags=[{id:100},{id:600},{id:'700',name:' 채널 이름 ',type:'page'}];
  f.remote['700']={id:'700',username:'@SynK'};
  assert.equal((await f.quick('301')).attempt.status,'sent');
  assert.deepEqual(f.calls.filter(c=>['100','600','700'].includes(c.path)).map(c=>c.path),['700']);
});

test('Facebook 대댓글은 사칭 페이지, 사용자 태그, 다른 이름과 조회 실패를 모두 차단한다',async t=>{
  const f=fastChild(t,'facebook');
  const tag={id:'700',name:'SYNK',type:'page'};
  let status=200;
  f.setHandler(path=>{
    if(path===f.child.id)return json(f.child);
    if(path==='700')return json({id:'700',name:'SYNK',username:'someone_else'},status);
  });
  for(const [changes,http,reads] of [
    [{type:'user'},200,0],[{name:'다른 페이지'},200,0],[{name:' '},200,0],
    [{},200,1],[{},403,1],[{},503,1],
  ]){
    const start=f.calls.length;
    status=http;
    f.child.message_tags=[{id:'100'},{...tag,...changes}];
    await assert.rejects(f.quick('301'),{code:'CHILD_MENTIONS_OTHER',status:409});
    assert.equal(f.since(start).filter(c=>c.path==='700').length,reads);
  }
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Facebook 페이지 별칭은 로컬 이름과 같아도 /me에서 확인한 사용자 이름이 없거나 다르면 거절한다',async t=>{
  const f=fastChild(t,'facebook');
  const preview=()=>f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'추가 답장'});
  assert.equal(f.channel.handle,'synk');
  f.child.message_tags=[{id:'700',name:'SYNK',type:'page'}];
  f.remote['700']={id:'700',name:'SYNK',username:'synk'};
  f.remote.me={id:'100',name:'SYNK',username:'synk'};
  await preview();
  for(const username of ['new_name',undefined]){
    f.remote.me={id:'100',name:'SYNK',username};
    await assert.rejects(preview(),{code:'CHILD_MENTIONS_OTHER',status:409});
  }
  f.remote['700']={id:'100'};
  await preview();
  const me=f.calls.filter(c=>c.path==='me');
  assert.equal(me.length,4);
  assert.ok(me.every(c=>new URL(c.url).searchParams.get('fields')==='id,name,username'));
  assert.equal(f.calls.filter(c=>c.path==='700').length,4);
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Facebook 페이지 별칭 조회를 취소해도 동시에 들어온 답장은 독립 조회하고 성공한 결과만 재사용한다',async t=>{
  const f=fastChild(t,'facebook'),controller=new AbortController(),started=Promise.withResolvers();
  const tag={id:'700',name:'SYNK',type:'page'};
  f.child.message_tags=[tag,tag];
  let reads=0;
  f.remote['700']=(_url,{signal})=>{
    if(++reads===1){
      started.resolve();
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    }
    return json({id:'700',username:'synk'});
  };
  const cancelled=assert.rejects(f.service.quickSend(f.member,{inboxId:'inbox-301',revision:1,text:'첫 요청'},
    {signal:controller.signal}),{code:'REPLY_CANCELLED',status:409});
  await started.promise;
  const sending=f.quick('301');
  setImmediate(()=>controller.abort());
  const [,result]=await Promise.all([cancelled,sending]);
  assert.equal(result.attempt.status,'sent');
  assert.equal(reads,2);
  assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>c.path),[f.edge]);
});

test('Facebook 페이지 별칭은 태그마다 이름과 종류를 확인하고 30분 경과 또는 재연결 시 다시 검증한다',async t=>{
  const f=fastChild(t,'facebook'),tag={id:'700',name:'SYNK'};
  const preview=()=>f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'추가 답장'});
  const reads=()=>f.calls.filter(c=>c.path==='700').length;
  f.child.message_tags=[tag];
  f.remote['700']={id:'100'};
  await preview();
  f.advance(29*60000);
  await preview();
  for(const change of [{type:'user'},{name:'다른 페이지'}]){
    f.child.message_tags=[{...tag,...change}];
    await assert.rejects(preview(),{code:'CHILD_MENTIONS_OTHER',status:409});
  }
  assert.equal(reads(),1);
  f.child.message_tags=[tag];
  f.advance(60000);
  await preview();
  assert.equal(reads(),2);
  f.store.put('channels','channel',{...f.channel,connectionVersion:2});
  f.remote['700']={id:'700',name:'SYNK'};
  await assert.rejects(preview(),{code:'CHILD_MENTIONS_OTHER',status:409});
  assert.equal(reads(),3);
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('원댓글과 형제 답글은 한 번에 한 건만 보내며 별개 스팸 삭제는 가능하다',async t=>{
  const f=fastChild(t),start=Promise.withResolvers(),finish=Promise.withResolvers();
  f.comments[f.target].author='100';f.data.length=0;
  f.add('302',{parentExternalId:f.target});
  f.opts.post=()=>{start.resolve();return finish.promise;};
  const sending=f.quick('301');
  await start.promise;
  try{
    for(const id of ['300','302'])await assert.rejects(f.quick(id),{code:'REPLY_PENDING'});
    const sibling=f.service.workspace(f.member).items.find(r=>r.inboxId==='inbox-302');
    assert.equal(sibling.canReply,false);
    assert.equal(sibling.canDelete,true);
    assert.equal((await f.remove('302')).moderation.status,'deleted');
  }finally{finish.resolve(json({id:'800'}));}
  assert.equal((await sending).attempt.status,'sent');
});

function fastFacebookL2(t,options){
  const f=fastChild(t,'facebook',options),direct=f.prior.id,directEdge=direct+'/comments';
  const parent=f.add('400',{externalId:direct,parentExternalId:f.target,isOwnComment:true,text:f.prior.message});
  const child=f.add('301',{parentExternalId:direct,rootExternalId:f.target});
  f.child.parent={id:direct};
  f.child.object=f.prior.object={id:child.nativePostId};
  f.remote[direct]=f.prior;
  f.remote['801']={...f.prior,id:'801',message:'고마워요 301',created_time:f.clock()};
  f.data.shift();
  const nested=[f.child];
  f.remote[directEdge]={data:nested};
  return {...f,direct,directEdge,parentRow:parent,childRow:child,nested};
}

const autoReplyTag={id:'28987437544184255',type:'user',offset:0,length:4,name:'SYNK'};
function tagFacebookReply(f,message,tags=[autoReplyTag]){
  const row=f.store.get('socialInbox','inbox-301');
  f.store.put('socialInbox',row.id,{...row,text:message});
  Object.assign(f.child,{message,message_tags:tags});
  f.remote[autoReplyTag.id]=()=>json({error:{code:100,error_subcode:33}},400);
}

test('Facebook L2 미리보기와 즉시 전송은 우리 답글 앞의 자동 페이지 언급 ID를 조회하지 않는다',async t=>{
  const f=fastFacebookL2(t);
  f.prior.from={id:'100',name:'SYNK'};
  tagFacebookReply(f,'SYNK баярлалаа');
  const {preview}=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'추가 답장'});
  assert.equal(preview.comment.text,'SYNK баярлалаа');
  assert.equal((await f.quick('301')).attempt.status,'sent');
  assert.ok(f.calls.every(c=>c.path!==autoReplyTag.id));
  assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>c.path),[f.edge]);
});

test('Facebook 자동 언급은 직계 부모나 /me에서 확인한 이름과 본문 경계가 맞으면 종류가 없어도 허용한다',async t=>{
  for(const [parentName,accountName,message] of [
    ['SYNK','새 이름','SYNK'],
    ['이전 이름','synk','SYNK, баярлалаа'],
    ['SYNK','새 이름','SYNK👏'],
  ]){
    const f=fastFacebookL2(t);
    f.prior.from.name=parentName;
    f.remote.me={id:'100',name:accountName,username:'synk'};
    tagFacebookReply(f,message,[{...autoReplyTag,type:undefined}]);
    assert.equal((await f.quick('301')).attempt.status,'sent');
    assert.ok(f.calls.every(c=>c.path!==autoReplyTag.id));
  }
});

test('Facebook L2 자동 언급의 위치, 개수, 이름이나 본문이 다르면 원댓글 조회 전에 차단한다',async t=>{
  const tag=autoReplyTag;
  for(const [message,tags] of [
    ['SYNK SYNK',[{...tag,offset:5}]],
    ['SYNK test Other',[tag,{id:'900',type:'user',offset:10,length:5,name:'Other'}]],
    ['SYNK test SYNK',[tag,{...tag,offset:10}]],
    ['SYNK',[tag,tag]],
    ['OtherUser баярлалаа',[{...tag,name:'OtherUser',length:9}]],
    ['SYNKfan баярлалаа',[tag]],
    ['SYNK2',[tag]],
    ['Other баярлалаа',[tag]],
    ['SYNK',[{...tag,id:'bad'}]],
    ['SYNK',[{...tag,length:'4'}]],
    ['SYNK',[{...tag,length:5}]],
  ]){
    const f=fastFacebookL2(t);
    f.prior.from.name='SYNK';
    tagFacebookReply(f,message,tags);
    await assert.rejects(f.quick('301'),{code:'CHILD_MENTIONS_OTHER',status:409},JSON.stringify({message,tags}));
    assert.deepEqual(f.calls.map(c=>c.path),['me',f.child.id,f.direct]);
  }
});

test('Facebook 자동 언급은 시청자 원댓글 아래이거나 로컬 채널 이름만 일치하면 차단한다',async t=>{
  for(const f of [fastChild(t,'facebook'),fastFacebookL2(t)]){
    if(f.direct){
      f.store.put('channels','channel',{...f.channel,name:'SYNK'});
      f.prior.from.name='이전 이름';
      f.remote.me={id:'100',name:'새 이름',username:'synk'};
    }
    tagFacebookReply(f,'SYNK баярлалаа');
    await assert.rejects(f.quick('301'),{code:'CHILD_MENTIONS_OTHER',status:409});
    assert.deepEqual(f.calls.map(c=>c.path),['me',f.child.id,f.direct||f.target]);
  }
});

test('Facebook L2 맨 앞의 page 태그는 기존 별칭 조회가 실패하면 차단한다',async t=>{
  const f=fastFacebookL2(t);
  f.prior.from.name='SYNK';
  tagFacebookReply(f,'SYNK баярлалаа',[{...autoReplyTag,type:'page'}]);
  await assert.rejects(f.quick('301'),{code:'CHILD_MENTIONS_OTHER',status:409});
  assert.deepEqual(f.calls.map(c=>c.path),['me',f.child.id,f.direct,autoReplyTag.id]);
});

test('Facebook 평탄화 L2는 L1 목록이 비어 있어도 미리보고 L0에만 전송한다',async t=>{
  const f=fastFacebookL2(t,{plainIds:true});
  f.data.splice(0,f.data.length,f.prior,f.child);
  f.nested.length=0;
  const {preview}=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'추가 답장'});
  assert.equal(preview.comment.id,'301');
  assert.equal((await f.quick('301')).attempt.status,'sent');
  assert.deepEqual(f.calls.filter(c=>c.path.endsWith('/comments')).map(c=>c.method+' '+c.path),[
    'GET 300/comments','GET 400/comments','GET 300/comments','GET 400/comments','POST 300/comments',
  ]);
});

test('Facebook 평탄화 L2는 목록에서 빠진 L1도 단건 조회로 확인했으면 허용한다',async t=>{
  const f=fastFacebookL2(t);
  f.data.splice(0,f.data.length,f.child);
  f.nested.length=0;
  assert.equal((await f.quick('301')).attempt.status,'sent');
});

test('Facebook 평탄화 페이지 답글은 같은 가지에도 보이는지와 관계없이 L1과 L2의 상한에 포함한다',async t=>{
  for(const f of [fastChild(t,'facebook'),fastFacebookL2(t)]){
    f.prior.comment_count=1;
    const own={id:'401',parent:{id:'400'},from:{id:'100'},message:'추가 답장',created_time:f.prior.created_time};
    f.data.push(own);
    f.remote['400/comments']={data:[]};
    await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT'});
    f.remote['400/comments'].data.push(own);
    await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT'});
    assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!=='401/comments'));
  }
});

test('Facebook 평탄화 페이지 답글 한 건은 문구와 시각을 확인하고 같은 가지의 복사본은 건너뛴다',async t=>{
  // L2의 직계 부모는 항상 우리 답글이므로, 한 건일 때의 문구와 시각은 L1에서 확인한다.
  for(const repeated of [false,true]){
    const f=fastChild(t,'facebook');
    f.prior.from={id:'900'};
    f.prior.comment_count=repeated?1:0;
    const own={id:'401',parent:{id:'400'},from:{id:'100'},message:'추가 답장',created_time:f.prior.created_time};
    f.data.push(own);
    f.remote['400/comments']={data:repeated?[own]:[]};
    await assert.rejects(f.quick('301',{text:'@reader 추가 답장'}),{code:'DUPLICATE_THREAD_REPLY'});
    own.created_time=f.clock();
    await assert.rejects(f.quick('301'),{code:'CHILD_ALREADY_ANSWERED'});
    own.created_time=f.prior.created_time;
    const {preview}=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'새 답장'});
    assert.deepEqual(f.store.get('socialReplyPreviews',preview.id).priorOwnReplyIds,f.data.map(r=>r.id));
    assert.equal(f.calls.some(c=>c.path==='400/comments'),repeated);
    assert.ok(f.calls.every(c=>c.method==='GET'&&c.path!=='401/comments'));
  }
});

test('Facebook 평탄화 L2의 부모, 작성자, 문구, 공개 상태가 다르거나 다른 가지에 겹치면 차단한다',async t=>{
  const f=fastFacebookL2(t);
  const own={id:'401',parent:{id:'400'},from:{id:'100'},message:'답장',created_time:f.prior.created_time,is_hidden:false,is_private:false};
  f.data.push(own);
  for(const change of [{parent:{id:'402'}},{parent:null},{from:{id:'900'}},{message:'수정'},{is_hidden:true},{is_private:true}]){
    f.remote[f.directEdge]={data:[{...own,...change}]};
    await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INCOMPLETE'});
  }
  f.remote[f.directEdge]={data:[own]};
  f.data.push({...f.prior,id:'402',comment_count:1});
  f.remote['402/comments']={data:[{...own,parent:{id:'402'}}]};
  await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INCOMPLETE'});
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Facebook 평탄화 L2가 같은 목록의 다음 페이지에 또 나오면 원댓글과 가지 모두 차단한다',async t=>{
  for(const edge of ['root','branch']){
    const f=fastFacebookL2(t);
    f.data.push(f.child);
    const repeat=url=>({data:[f.child],...(!url.searchParams.has('after')?{paging:{next:'next',cursors:{after:'next'}}}:{})});
    if(edge==='root')f.opts.page=repeat;
    else f.remote[f.directEdge]=url=>json(repeat(url));
    await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INCOMPLETE'});
    assert.ok(f.calls.every(c=>c.method==='GET'));
  }
});

test('Facebook 평탄화 목록에 다른 원댓글의 답글이나 L3가 섞이면 차단한다',async t=>{
  const f=fastFacebookL2(t,{plainIds:true});
  f.data.push(f.child);
  for(const parent of ['999','301']){
    f.data.push({id:'600',parent:{id:parent}});
    await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INVALID',status:409});
    f.data.pop();
  }
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Facebook 평탄화 L2의 부모가 다음 페이지에 있어도 L0 미리보기와 전송 재확인이 된다',async t=>{
  const f=fastChild(t,'facebook',{plainIds:true});
  const viewer={...f.child,parent:{id:'400'},from:{id:'900'}};
  const last=[{...f.prior,from:{id:'900'}}];
  f.opts.page=url=>url.searchParams.has('after')?{data:last}:{data:[viewer],paging:{next:'more',cursors:{after:'second'}}};
  const result=await f.service.preview(f.member,{inboxId:f.parent.id,revision:1,text:'새 답장'});
  assert.equal(result.preview.comment.id,'300');
  f.opts.post=()=>json({error:{message:'down'}},503);
  const {attempt}=await f.service.send(f.member,{...result,previewId:result.preview.id});
  assert.equal(attempt.status,'unknown');
  f.remote['801']={...f.prior,id:'801',message:'새 답장',created_time:f.clock()};
  last.push(f.remote['801']);
  f.advance(11*60000);
  const checked=await f.service.recheck(f.member,{attemptId:attempt.id});
  assert.equal(checked.attempt.status,'sent');
  assert.equal(checked.attempt.remoteReplyId,'801');
  assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>c.path),['300/comments']);
});

test('Facebook L1 답장 전에는 다른 가지의 마지막 페이지까지 읽어 횟수와 문구, 답장 시각을 확인한다',async t=>{
  for(const count of [1,undefined,null]){
    const f=fastChild(t,'facebook');
    f.prior.comment_count=count;
    const nested={id:'501',from:{id:'100'},parent:{id:f.prior.id},message:'추가 답장',created_time:f.prior.created_time};
    const page=(url,first,last)=>url.searchParams.has('after')?{data:last}:{data:first,paging:{next:'more',cursors:{after:'page2'}}};
    f.opts.page=url=>page(url,[f.child],[f.prior]);
    f.remote['400/comments']=url=>json(page(url,[],[nested]));
    await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT'});
    const reads=f.calls.filter(c=>c.path.endsWith('/comments'));
    assert.deepEqual(reads.map(c=>c.path),[f.edge,f.edge,'400/comments','400/comments']);
    for(const c of reads)assert.equal(new URL(c.url).searchParams.get('fields'),'id,from,parent,created_time,is_hidden,is_private,message,comment_count');
    // 두 번 상한에 가리지 않도록 이번에는 시청자 L1 아래의 L2만 페이지 답글로 둔다.
    f.prior.from={id:'900'};
    await assert.rejects(f.quick('301',{text:'@reader 추가 답장'}),{code:'DUPLICATE_THREAD_REPLY'});
    nested.created_time=f.clock();
    await assert.rejects(f.quick('301'),{code:'CHILD_ALREADY_ANSWERED'});
    assert.ok(f.calls.every(c=>c.method==='GET'));
  }
});

test('Facebook L2는 다른 L1 가지의 답장도 합산하고, 댓글 수가 0이어도 수집 행과 전송 기록을 확인한다',async t=>{
  for(const source of ['remote','root','legacy','proof','nestedProof','attempt']){
    const f=fastFacebookL2(t);
    const branch={...f.prior,id:'410',from:{id:'900'},comment_count:source==='remote'?1:0};
    const reply={id:'510',parent:{id:branch.id},message:'이미 보낸 답장',created_time:f.prior.created_time};
    if(source!=='root')f.data.push(branch);
    f.remote['410/comments']={data:[reply]};
    if(source==='remote')reply.from={id:'100'};
    if(source==='root'||source==='legacy')f.add('510',{externalId:reply.id,parentExternalId:branch.id,isOwnComment:true,
      ...(source==='root'?{rootExternalId:f.target}:{})});
    if(source==='proof'){
      f.add('410',{externalId:branch.id,parentExternalId:f.target,metaReplyProofIds:[reply.id]});
      f.add('511',{parentExternalId:branch.id});
    }
    if(source==='nestedProof')f.add('511',{parentExternalId:branch.id,rootExternalId:f.target,metaReplyProofIds:[reply.id]});
    if(source==='attempt')f.ledger('other',{status:'failed',externalId:'511',threadTargetId:f.target,directParentId:branch.id,remoteReplyId:reply.id});
    await assert.rejects(f.quick('301'),{code:'THREAD_REPLY_LIMIT'},source);
    assert.equal(f.calls.filter(c=>c.path==='410/comments').length,1);
    assert.equal(f.calls.filter(c=>c.path===f.directEdge).length,1);
    assert.ok(f.calls.every(c=>c.method==='GET'));
  }
});

test('Facebook L1 미리보기와 전송은 다른 가지에서 읽은 500번째 ID까지 재확인용으로 남긴다',async t=>{
  const f=fastChild(t,'facebook');
  f.prior.comment_count=500;
  f.remote['400/comments']=url=>{
    const page=Number(url.searchParams.get('after')||1);
    const data=Array.from({length:50},(_,i)=>({id:String(1000+(page-1)*50+i),parent:{id:'400'}}));
    return json({data,...(page<10?{paging:{next:'more',cursors:{after:String(page+1)}}}:{})});
  };
  const preview=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'답장'});
  const before=f.store.get('socialReplyPreviews',preview.preview.id).priorOwnReplyIds;
  assert.equal(before.length,503);
  assert.equal(before.at(-1),'1499');
  const {attempt}=await f.service.send(f.member,{...preview,previewId:preview.preview.id});
  assert.equal(attempt.status,'sent');
  assert.deepEqual(f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds,before);
});

test('Facebook 전송 직전 다른 L1 가지끼리 ID가 겹치면 전체 이력을 확인할 수 없어 멈춘다',async t=>{
  const f=fastChild(t,'facebook');
  const preview=await f.service.preview(f.member,{inboxId:'inbox-301',revision:1,text:'답장'});
  for(const branch of f.data.slice(1)){
    branch.comment_count=1;
    f.remote[branch.id+'/comments']={data:[{id:'555',parent:{id:branch.id}}]};
  }
  const {attempt}=await f.service.send(f.member,{...preview,previewId:preview.preview.id});
  assert.equal(attempt.errorCode,'REPLY_HISTORY_INCOMPLETE');
  assert.ok(f.calls.every(c=>c.method==='GET'));
});

test('Facebook L1의 잘못된 댓글 수와 16개를 넘는 가지는 전송 전에 차단한다',async t=>{
  const f=fastChild(t,'facebook');
  for(const count of [-1,0.5,'0']){
    f.prior.comment_count=count;
    await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INVALID'});
  }
  f.prior.comment_count=0;
  const branches=Array.from({length:17},(_,i)=>({id:String(600+i),parent:{id:f.target},comment_count:1}));
  f.data.push(...branches);
  await assert.rejects(f.quick('301'),{code:'REPLY_HISTORY_INCOMPLETE',message:'기존 답글 가지가 많아 전체 대화를 확인하지 못했어요. SNS 원문에서 확인해 주세요.'});
  assert.ok(f.calls.every(c=>c.method==='GET'&&(!c.path.endsWith('/comments')||c.path===f.edge)));
  f.data.pop();
  f.ledger('same',{status:'failed',threadTargetId:f.target,directParentId:'600'});
  f.ledger('other',{channelId:'elsewhere',threadTargetId:f.target,directParentId:'616'});
  assert.equal((await f.quick('301')).attempt.status,'sent');
  assert.equal(f.calls.filter(c=>c.method==='GET'&&c.path.endsWith('/comments')&&c.path!==f.edge).length,16);
});

test('Facebook L2 수신함은 같은 계정의 부모 답장과 삭제만 차단하고 계정 없는 예전 삭제 기록도 확인한다',t=>{
  const f=fastFacebookL2(t);
  const canReply=()=>f.service.workspace(f.member).items.find(row=>row.inboxId===f.childRow.id).canReply;
  const pending={inboxId:'other-child',externalId:'511',threadTargetId:'600',directParentId:f.direct,status:'unknown'};
  f.ledger('pending',{...pending,sourceAccountId:'999'});
  assert.equal(canReply(),true);
  f.ledger('pending',pending);
  assert.equal(canReply(),false);
  f.store.remove('socialReplyAttempts','pending');
  const deletion={id:'m',inboxId:f.parentRow.id,channelId:'channel',externalId:f.direct,status:'unknown',createdAt:f.clock()};
  for(const [sourceAccountId,allowed] of [['999',true],['100',false],[undefined,false]]){
    f.store.put('socialModerationAttempts','m',{...deletion,sourceAccountId});
    assert.equal(canReply(),allowed);
  }
});

test('Facebook L2 수신함은 타인 답글 아래의 제한을 설명하고 숨김과 권한 오류를 먼저 알린다',t=>{
  const f=fastFacebookL2(t);
  f.store.put('socialInbox',f.parentRow.id,{...f.parentRow,isOwnComment:false});
  const item=()=>f.service.workspace(f.member).items.find(r=>r.inboxId===f.childRow.id);
  assert.equal(item().canReply,false);
  assert.equal(item().reason,'Facebook에서 우리 답글 아래 달린 대댓글만 답장할 수 있어요.');
  f.store.put('socialInbox',f.childRow.id,{...f.childRow,hidden:true});
  assert.equal(item().reason,'삭제됐거나 숨겨진 댓글에는 답장할 수 없어요.');
  f.store.setSecret('channel:channel',{...f.credentials,scope:'pages_read_engagement pages_read_user_content'});
  assert.equal(item().reason,'지금 연결에는 댓글 답장 권한이 없어요. 답장 권한을 허용해 다시 연결해 주세요.');
});

test('Facebook L0 미리보기는 같은 원댓글의 L1과 L2 전송 ID에 작성자가 빠지면 차단한다',async t=>{
  for(const directParentId of [undefined,'400']){
    const f=fastChild(t,'facebook');
    f.data.splice(0,f.data.length,{id:'510',message:'앞서 보낸 답장',parent:{id:f.target}});
    f.ledger('sent',{externalId:'511',threadTargetId:f.target,directParentId,remoteReplyId:'510'});
    await assert.rejects(f.service.preview(f.member,{inboxId:f.parent.id,revision:1,text:'새 답장'}),{code:'REPLY_AUTHOR_UNVERIFIED'});
    assert.equal(new URL(f.calls.at(-1).url).searchParams.get('fields'),'id,from,parent,created_time,is_hidden,is_private,message');
    assert.ok(f.calls.every(c=>c.method==='GET'));
  }
});

test('Facebook L2 즉시 전송은 두 목록에 독립적인 커서를 쓰고 마지막 페이지까지 합쳐 L0 한 곳에 보낸다',async t=>{
  const f=fastFacebookL2(t);
  const page=(url,first,last)=>url.searchParams.has('after')?{data:last}:{data:first,paging:{next:'next',cursors:{after:'same'}}};
  f.opts.page=url=>page(url,[f.data[0]],[f.prior]);
  f.remote[f.directEdge]=url=>json(page(url,[f.child],[{id:'600',parent:{id:f.direct},message:'다른 시청자'}]));
  f.ledger('first',{remoteReplyId:f.direct,createdAt:f.prior.created_time});
  const {attempt}=await f.quick('301');
  assert.equal(attempt.status,'sent');
  const saved=f.store.get('socialReplyAttempts',attempt.id);
  assert.equal(saved.threadTargetId,f.target);
  assert.equal(saved.directParentId,f.direct);
  assert.deepEqual(saved.priorOwnReplyIds,[f.data[0].id,f.direct,f.child.id,'600']);
  assert.equal(f.calls.at(-1).path,attempt.remoteReplyId);
  assert.deepEqual(f.calls.filter(c=>c.path.endsWith('/comments')).map(c=>c.method+' '+c.path),
    ['GET '+f.edge,'GET '+f.edge,'GET '+f.directEdge,'GET '+f.directEdge,'POST '+f.edge]);
});

test('Facebook L2 접수 ID가 L1 아래에 보이면 다시 보내지 않고 같은 ID의 L0 착지를 확인할 때까지 보류한다',async t=>{
  const f=fastFacebookL2(t);
  f.remote['801'].parent={id:f.direct};
  const {attempt}=await f.quick('301');
  assert.equal(attempt.status,'unknown');
  assert.equal(attempt.remoteReplyId,'801');
  await assert.rejects(f.quick('300'),{code:'REPLY_PENDING'});
  f.advance(11*60000);
  const recheck=()=>f.service.recheck(f.member,{attemptId:attempt.id});
  await assert.rejects(recheck(),{code:'RECHECK_AMBIGUOUS'});
  f.remote['801'].parent={id:f.target};
  f.data.push(f.remote['801']);
  assert.equal((await recheck()).attempt.status,'sent');
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});

test('Facebook L2의 각 목록은 최대 열 페이지이며 합쳐 500건이 넘어도 전송 전 ID를 잃지 않는다',async t=>{
  const f=fastFacebookL2(t);
  const page=(url,base,edge)=>{
    const n=Number(url.searchParams.get('after')||1);
    const data=Array.from({length:50},(_,i)=>({id:String(base+n*50+i),parent:{id:edge},comment_count:0}));
    if(n===1)data[0]=edge===f.target?f.prior:f.child;
    return {data,...(n<10?{paging:{next:'next',cursors:{after:String(n+1)}}}:{})};
  };
  f.opts.page=url=>page(url,1000,f.target);
  f.remote[f.directEdge]=url=>json(page(url,2000,f.direct));
  const {attempt}=await f.quick('301');
  assert.equal(attempt.status,'sent');
  const ids=f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds;
  assert.equal(ids.length,1000);
  assert.equal(ids.at(-1),'2549');
  for(const edge of [f.edge,f.directEdge])assert.equal(f.calls.filter(c=>c.path===edge&&c.method==='GET').length,10);
});

test('Facebook L2 즉시 전송은 L1 소유권 충돌, 깊이 초과, 두 목록의 한도와 불완전한 이력을 차단한다',async t=>{
  for(const [code,change] of [
    ['COMMENT_MISMATCH',f=>{f.ledger('first',{remoteReplyId:f.direct});f.prior.from={id:'999'};}],
    ['COMMENT_MISMATCH',f=>{f.remote[f.target]={id:f.target,parent:{id:'111'}};}],
    ['THREAD_REPLY_LIMIT',f=>{f.data.push({...f.prior,id:'900'});}],
    ['THREAD_REPLY_LIMIT',f=>{f.nested.push({id:'900',parent:{id:f.direct},created_time:f.prior.created_time});
      f.store.put('socialInbox',f.parentRow.id,{...f.parentRow,metaReplyProofIds:['900']});}],
    ['THREAD_REPLY_LIMIT',f=>{f.data.length=0;f.ledger('old',{externalId:f.direct,remoteReplyId:'900',createdAt:f.prior.created_time});}],
    ['REPLY_HISTORY_INCOMPLETE',f=>{f.remote[f.directEdge]=url=>json({data:[],paging:{next:'next',cursors:{after:String(1+Number(url.searchParams.get('after')))}}});}],
    ['DELETE_PENDING',f=>{f.store.put('socialModerationAttempts','m',{id:'m',channelId:'channel',externalId:f.direct,status:'unknown'});}],
  ]){
    const f=fastFacebookL2(t);change(f);
    await assert.rejects(f.quick('301'),{code,status:409});
    assert.ok(f.calls.every(c=>c.method==='GET'),code);
  }
});

test('Facebook L2 전송 전에는 L0와 L1 양쪽의 수집 행, 증명과 해당 대화 전송 기록을 보존한다',async t=>{
  const f=fastFacebookL2(t);
  f.store.put('socialInbox',f.parent.id,{...f.parent,metaReplyProofIds:['901']});
  f.store.put('socialInbox',f.parentRow.id,{...f.parentRow,metaReplyProofIds:['902']});
  f.add('701',{parentExternalId:f.target,isOwnComment:true});
  f.add('702',{parentExternalId:f.direct,isOwnComment:true});
  for(const [key,externalId,threadTargetId] of [['903',f.target,'777'],['904',f.direct,'777'],['905',f.child.id,'777'],['906','888',f.target],['907','888','777']])
    f.ledger(key,{status:'failed',remoteReplyId:key,externalId,threadTargetId});
  const {attempt}=await f.quick('301');
  const ids=f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds;
  for(const value of ['901','902','200_701','200_702','903','904','905','906'])assert.ok(ids.includes(value),value);
  assert.ok(!ids.includes('907'));
});

test('Facebook 최신순 수집은 뒤늦게 만난 L0를 L2에 연결하고 페이지 답글의 증명을 원댓글에 누적한다',async t=>{
  const f=fixture(t,{platform:'facebook'}),admin={id:'admin',active:true,role:'admin'};
  f.store.put('users',admin.id,admin);
  const collector=createSocialInboxProvider({store:f.store,fetchImpl:f.fetchImpl,clock:f.clock});
  collector.configure(admin,{channelId:f.channel.id,enabled:true});
  const comments=[
    {id:'505',message:'세 번째 단계',parent:{id:'503'}},
    {id:'504',message:'추가 답장',from:{id:'100'},parent:{id:'502'}},
    {id:'503',message:'감사합니다',parent:{id:'502'}},
    {id:'502',message:'첫 답장',from:{id:'100'},parent:{id:'501'}},
    {id:'501',message:'첫 질문'},
  ];
  f.setHandler((path,url)=>{
    if(path==='100/posts')return json({data:[{id:'100_200'}]});
    if(path==='100_200/comments')return json(url.searchParams.has('after')?{data:comments.slice(3)}
      :{data:comments.slice(0,3),paging:{next:'more',cursors:{after:'last'}}});
  });
  const sync=()=>collector.sync(f.member,{channelId:f.channel.id});
  assert.equal((await sync()).imported,5);
  const get=id=>f.store.all('socialInbox').find(r=>r.externalId===id);
  for(const id of ['501','502','505'])assert.equal(get(id).rootExternalId,null);
  for(const id of ['503','504'])assert.equal(get(id).rootExternalId,'501');
  assert.deepEqual(get('501').metaReplyProofIds,['502','504']);
  const marketing=createSocialMarketingService({store:f.store,clock:f.clock});
  const item=marketing.inbox(f.member).find(r=>r.externalId==='503');
  assert.equal(item.rootExternalId,'501');
  assert.equal(item.metaPostProof,undefined);
  const {rootExternalId,...legacy}=get('503');
  f.store.put('socialInbox',legacy.id,legacy);
  f.advance(1000);
  assert.equal((await sync()).updated,0);
  assert.equal(get('503').revision,legacy.revision);
  assert.equal(get('503').rootExternalId,rootExternalId);
  assert.deepEqual(get('501').metaReplyProofIds,['502','504']);
  assert.deepEqual(get('501').externalReplyEvidence.replyIds,['502']);
  f.setHandler(path=>{
    if(path==='501')return json({...comments[4],can_comment:true});
    if(path==='501/comments')return json({data:[comments[3]]});
  });
  const root=get('501');
  await assert.rejects(f.service.preview(f.member,{inboxId:root.id,revision:root.revision,text:'답장'}),
    {code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  assert.deepEqual(get('501').metaReplyProofIds,['502','504']);
  assert.deepEqual(get('501').externalReplyEvidence.replyIds,['502']);
});

test('Meta 정책 368은 채널 중지에 쓰는 코드로 돌려준다',async t=>{
  const f=fastChild(t);
  f.opts.post=()=>json({error:{code:368}},403);
  assert.equal((await f.quick('301')).attempt.errorCode,'ACTION_BLOCKED');
});
