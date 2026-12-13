import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from './store.mjs';
import {createSocialReplies} from './social-replies.mjs';
import {inboxReplyState} from './social-reply-observations.mjs';

const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
function fixture(t,{platform='instagram',authType=platform==='instagram'?'instagram-login':'facebook-page',scope}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-social-replies-')),store=new Store(directory);
  t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const admin={id:'admin',role:'admin',active:true},member={id:'member',role:'member',active:true,teamId:'a'},viewer={id:'viewer',role:'viewer',active:true,teamId:'a'},other={id:'other',role:'member',active:true,teamId:'b'};for(const user of [admin,member,viewer,other])store.put('users',user.id,user);
  const channel={id:'channel',platform,externalId:'100',handle:'synk',displayName:'SYNK',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:1};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-meta-secret',authType,apiVersion:'v26.0',scope:scope??(platform==='instagram'?'instagram_business_basic instagram_business_manage_comments':'pages_show_list pages_read_engagement pages_read_user_content pages_manage_engagement')};store.setSecret('channel:channel',credentials);
  const row={id:'inbox',channelId:'channel',revision:1,kind:'comment',source:'api:'+platform,sourceAccountId:'100',externalId:platform==='instagram'?'300':'200_300',nativePostId:platform==='instagram'?'200':'100_200',parentExternalId:null,text:'질문입니다',author:'reader',url:platform==='instagram'?'https://www.instagram.com/p/ABC/':'https://www.facebook.com/100/posts/200',importedAt:'2026-10-13T00:00:00.000Z',replyDraft:'저장된 초안',status:'open',assigneeId:member.id,outboundSent:false};store.put('socialInbox',row.id,row);
  let at='2026-10-13T00:00:00.000Z',handler;const calls=[];
  const fetchImpl=async(url,init)=>{calls.push({url,init});const parsed=new URL(url),path=parsed.pathname.replace(/^\/v[\d.]+\//,'');const special=await handler?.(path,parsed,init);if(special)return special;
    if(path==='me/accounts')return json({data:[{id:'100',access_token:'synthetic-page-secret',tasks:['MODERATE']}]});
    if(path==='me'||path==='100')return json({id:'100',username:'synk',name:'SYNK'});
    if(path==='300')return json({id:'300',text:row.text,username:'reader',media:{id:'200'}});
    if(path==='200_300')return json({id:'200_300',message:row.text,from:{id:'900'},object:{id:'100_200'},can_comment:true});
    if(path==='200')return json({id:'200',owner:{id:'100'}});
    if(path==='100_200')return json({id:'100_200',from:{id:'100'}});
    if(init.method==='POST'&&(path==='300/replies'||path==='200_300/comments'))return json({id:'400'});
    if(init.method==='GET'&&(path==='300/replies'||path==='200_300/comments'))return json({data:[]});
    if(path==='400')return json(platform==='instagram'?{id:'400',text:'최종 답장',parent_id:'300',media:{id:'200'},user:{id:'100'},timestamp:at}:{id:'400',message:'최종 답장',parent:{id:'200_300'},object:{id:'100_200'},from:{id:'100'},created_time:at});
    throw Error('Unexpected fake endpoint '+path);
  };
  const create=extra=>createSocialReplies({store,fetchImpl,clock:()=>at,...extra}),service=create();
  const preview=(message='최종 답장',user=member,context={})=>service.preview(user,{inboxId:'inbox',revision:store.get('socialInbox','inbox').revision,text:message},context);
  const send=(p,user=member,context={})=>service.send(user,{previewId:p.preview.id,confirmationToken:p.confirmationToken,idempotencyKey:p.idempotencyKey},context);
  return {store,admin,member,viewer,other,channel,credentials,row,calls,service,create,preview,send,setHandler:value=>handler=value,advance:ms=>at=new Date(Date.parse(at)+ms).toISOString(),enable:()=>store.put('socialInboxConnections','channel',{id:'channel',enabled:true,version:'config-1',updatedBy:'member'})};
}

test('Facebook preview and send list every reply before allowing omitted authors',async t=>{
  const f=fixture(t,{platform:'facebook'});
  f.setHandler((path,url,init)=>{
    if(path!=='200_300/comments'||init.method!=='GET')return;
    assert.equal(url.searchParams.get('fields'),'id,from,parent,created_time,is_hidden,is_private,message');
    return json(url.searchParams.has('after')?{data:[{id:'502',from:{id:'900'}},{id:'503'}]}:
      {data:[{id:'501',message:'저도 궁금해요'}],paging:{next:'next',cursors:{after:'second'}}});
  });
  const p=await f.preview(),evidence=f.store.get('socialInbox','inbox').externalReplyEvidence;
  assert.equal(evidence.unattributedCount,2);
  assert.equal(evidence.complete,false);
  assert.equal(evidence.replyCount,0);
  assert.equal('listedReplyIds' in evidence,false);
  assert.equal('listedComplete' in evidence,false);
  assert.deepEqual(f.store.get('socialReplyPreviews',p.preview.id).priorOwnReplyIds,['501','502','503']);
  const {attempt}=await f.send(p);
  assert.equal(attempt.status,'sent');
  assert.deepEqual(f.store.get('socialReplyAttempts',attempt.id).priorOwnReplyIds,['501','502','503']);
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('Facebook rejects malformed authors and duplicate wording even when it appears only after preview',async t=>{
  const f=fixture(t,{platform:'facebook'}),p=await f.preview();
  for(const reply of [{from:{name:'SYNK'}},{user:{id:'bad'}},{message:'  최종 답장\r\n'}]){
    f.setHandler(path=>path==='200_300/comments'?json({data:[{id:'501',...reply}]}):null);
    await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED'});
  }
  const {attempt}=await f.send(p);
  assert.equal(attempt.status,'failed');
  assert.equal(attempt.errorCode,'REPLY_AUTHOR_UNVERIFIED');
  assert.ok(f.calls.every(c=>c.init.method==='GET'));
});

test('Facebook rejects any known own id missing its author and keeps alreadyAnswered until deletion',async t=>{
  const f=fixture(t,{platform:'facebook'});
  let data=[{id:'501',from:{id:'100'},created_time:f.row.importedAt},{id:'502'}];
  f.setHandler(path=>path==='200_300/comments'?json({data}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const prior=f.store.get('socialInbox','inbox');
  assert.equal(prior.externalReplyEvidence.complete,false);
  assert.equal(inboxReplyState(prior,f.channel).alreadyAnswered,true);
  data=[{id:'501'},{id:'502'}];
  await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED'});
  assert.deepEqual(f.store.get('socialInbox','inbox'),prior);
  assert.equal(f.service.workspace(f.member).items[0].alreadyAnswered,true);
  data=[{id:'502'}];
  await f.preview();
  const after=f.store.get('socialInbox','inbox');
  assert.deepEqual(after.metaReplyProofIds,[]);
  assert.equal(inboxReplyState(after,f.channel).alreadyAnswered,false);
});

test('Facebook checks each local source of own ids independently and scopes prior evidence to the connection',async t=>{
  const f=fixture(t,{platform:'facebook'}),{row,store}=f;
  const evidence={sourceAccountId:'100',connectionVersion:1};
  f.setHandler(path=>path==='200_300/comments'?json({data:[{id:'501'}]}):null);
  for(const fields of [
    {externalReplyEvidence:{...evidence,replyIds:['501']}},
    {externalReplyEvidence:{...evidence,latestReplyExternalId:'501'}},
    {metaReplyProofIds:['501']},
  ]){
    store.put('socialInbox',row.id,{...row,...fields});
    await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED'});
  }
  for(const stale of [{connectionVersion:2},{sourceAccountId:'999'}]){
    store.put('socialInbox',row.id,{...row,externalReplyEvidence:{...evidence,...stale,replyIds:['501']}});
    await f.preview();
  }
  const sent={id:'old',channelId:row.channelId,externalId:row.externalId,status:'sent',remoteReplyId:'501'};
  store.put('socialReplyAttempts',sent.id,sent);
  await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED'});
  store.put('socialReplyAttempts',sent.id,{...sent,channelId:'other'});
  for(const fields of [{isOwnComment:true},{metaAccountReply:{confirmed:true}}]){
    store.put('socialInbox','child',{id:'child',channelId:row.channelId,parentExternalId:row.externalId,externalId:'501',...fields});
    await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED'});
  }
  store.put('socialInbox','child',{id:'child',channelId:row.channelId,parentExternalId:'other',externalId:'501',isOwnComment:true});
  await f.preview();
});

test('Facebook never saves incomplete pagination as an observation, even for omitted authors',async t=>{
  for(const validCursor of [false,true]){
    const f=fixture(t,{platform:'facebook'});let n=0;
    f.setHandler(path=>{
      if(path==='200_300/comments')return json({data:[{id:String(++n)}],paging:{next:'next',cursors:validCursor?{after:'page'+n}:{}}});
    });
    await assert.rejects(f.preview(),{code:'REPLY_HISTORY_INCOMPLETE'});
    assert.equal(n,validCursor?4:1);
    assert.deepEqual(f.store.get('socialInbox','inbox'),f.row);
  }
});

test('Facebook recheck excludes only authorless replies strictly before the five-minute floor',async t=>{
  for(const [offset,own,code] of [[0,true,'RECHECK_AMBIGUOUS'],[1,true,'RECHECK_AMBIGUOUS'],[null,true,'RECHECK_AMBIGUOUS'],[0,false,'RECHECK_INCOMPLETE'],[-1,true,null]]){
    const f=fixture(t,{platform:'facebook'});
    let data=[];
    f.setHandler((path,url,init)=>{
      if(path!=='200_300/comments')return;
      if(init.method==='POST')throw Error('lost');
      return json({data});
    });
    const {attempt}=await f.send(await f.preview());
    assert.equal(attempt.status,'unknown');
    f.advance(11*60000);
    const floor=Date.parse(attempt.createdAt)-5*60000;
    data=[{id:'501',...(offset===null?{}:{created_time:new Date(floor+offset).toISOString()})}];
    if(own)data.push({id:'400',from:{id:'100'},created_time:attempt.createdAt});
    const check=f.service.recheck(f.member,{attemptId:attempt.id});
    if(code){
      await assert.rejects(check,{code});
      assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');
    }else{
      const result=await check;
      assert.equal(result.attempt.status,'sent');
      assert.equal(result.attempt.remoteReplyId,'400');
    }
  }
});

test('Instagram and Threads keep refusing omitted authors even if the client requests Facebook handling',async t=>{
  const ig=fixture(t),threads=threadsReplies(t);
  ig.setHandler(path=>path==='300/replies'?json({data:[{id:'501'}]}):null);
  threads.setCommentReplies([{id:'971',replied_to:{id:'501'},root_post:{id:'401'}}]);
  for(const f of [ig,threads]){
    await assert.rejects(f.service.preview(f.member,{inboxId:'inbox',revision:1,text:'답장',allowFacebookUnattributed:true}),{code:'REPLY_AUTHOR_UNVERIFIED'});
  }
});

test('Facebook object omission proves the original on every page of its owned post before preview and send',async t=>{
  const f=fixture(t,{platform:'facebook'});let lists=0;
  f.setHandler((path,url)=>{
    if(path==='200_300')return json({id:'200_300',message:f.row.text,from:{id:'900'},can_comment:true});
    if(path==='100_200/comments'){lists++;assert.equal(url.searchParams.get('filter'),'toplevel');return url.searchParams.get('after')?json({data:[{id:'200_300',message:f.row.text}]}):json({data:[{id:'200_299',message:'다른 댓글'}],paging:{next:'https://graph.facebook.com/unused',cursors:{after:'next-page'}}});}
  });
  const preview=await f.preview();assert.equal(lists,2);assert.ok(f.calls.every(c=>c.init.method==='GET'));assert.equal((await f.send(preview)).attempt.status,'sent');assert.equal(lists,4);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

const facebookPostProof=row=>({
  source:'meta-post-comments',channelId:row.channelId,sourceAccountId:row.sourceAccountId,
  nativePostId:row.nativePostId,externalId:row.externalId,parentExternalId:row.parentExternalId,
  connectionVersion:1,observedAt:row.importedAt
});
const facebookComment=(row,extra={})=>({id:row.externalId,message:row.text,from:{id:'900'},can_comment:true,...extra});
const postCommentReads=(f,post=f.row.nativePostId)=>f.calls.filter(call=>call.init.method==='GET'&&new URL(call.url).pathname.endsWith('/'+post+'/comments')).length;

test('Facebook collected post proof replaces missing object for preview, send, reconcile and recheck',async t=>{
  for(const action of ['send','reconcile','recheck'])await t.test(action,async t=>{
    const f=fixture(t,{platform:'facebook'}),{row}=f;
    f.store.put('socialInbox',row.id,{...row,metaPostProof:facebookPostProof(row)});
    const reply={id:'400',message:'최종 답장',parent:{id:row.externalId},from:{id:'100'},created_time:row.importedAt};
    let listed=false;
    f.setHandler((path,url,init)=>{
      if(path===row.externalId)return json(facebookComment(row));
      if(path===row.nativePostId){
        assert.equal(url.searchParams.get('fields'),'id,from,comments.limit(0).summary(true)');
        return json({id:path,from:{id:'100'},comments:{summary:{total_count:250}}});
      }
      if(path===row.externalId+'/comments'){
        if(init.method==='POST'&&action!=='send')throw Error('lost');
        if(init.method==='GET'&&listed)return json({data:[reply]});
      }
      if(path===reply.id)return json(reply);
    });
    const result=await f.send(await f.preview());
    if(action==='send')assert.equal(result.attempt.status,'sent');
    else{
      assert.equal(result.attempt.status,'unknown');
      f.advance(11*60000);listed=true;
      const input={attemptId:result.attempt.id,remoteReplyId:reply.id};
      const checked=await f.service[action](f.member,input);
      assert.equal(checked.attempt.status,'sent');
      assert.equal(checked.attempt.remoteReplyId,reply.id);
    }
    assert.equal(postCommentReads(f),0);
  });
});

test('Facebook post proof still requires live comment and post checks',async t=>{
  const f=fixture(t,{platform:'facebook'}),{row}=f;
  f.store.put('socialInbox',row.id,{...row,metaPostProof:facebookPostProof(row)});
  for(const [change,code] of [
    [{object:{id:'100_999'}},'COMMENT_MISMATCH'],[{message:'수정'},'COMMENT_CHANGED'],
    [{is_hidden:true},'COMMENT_UNAVAILABLE'],[{is_private:true},'COMMENT_UNAVAILABLE'],
    [{can_comment:false},'COMMENT_UNAVAILABLE'],[{parent:{id:'200_999'}},'COMMENT_MISMATCH']
  ]){
    f.setHandler(path=>path===row.externalId?json(facebookComment(row,change)):null);
    await assert.rejects(f.preview(),{code});
  }
  f.setHandler(path=>path===row.externalId?json(facebookComment(row)):path===row.nativePostId?json({id:path,from:{id:'101'}}):null);
  await assert.rejects(f.preview(),{code:'ACCOUNT_MISMATCH'});
  assert.equal(postCommentReads(f),0);
});

test('Facebook post proof survives same-Page reconnection and falls back after a Page change',async t=>{
  const f=fixture(t,{platform:'facebook'}),row={...f.row,metaPostProof:facebookPostProof(f.row)};
  f.store.put('socialInbox',row.id,row);
  f.store.put('channels','channel',{...f.channel,connectionVersion:2});
  f.setHandler(path=>path===row.externalId?json(facebookComment(row)):null);
  assert.ok((await f.preview()).preview);
  assert.equal(postCommentReads(f),0);
  const moved={...row,sourceAccountId:'101',nativePostId:'101_200'};
  f.store.put('channels','channel',{...f.channel,externalId:'101',connectionVersion:3});
  f.store.put('socialInbox',row.id,moved);
  f.setHandler(path=>{
    if(path==='me'||path==='101')return json({id:'101',username:'synk'});
    if(path===moved.externalId)return json(facebookComment(moved));
    if(path===moved.nativePostId)return json({id:path,from:{id:'101'}});
    if(path===moved.nativePostId+'/comments')return json({data:[facebookComment(moved)]});
  });
  assert.ok((await f.preview()).preview);
  assert.equal(postCommentReads(f,moved.nativePostId),1);
});

test('each malformed Facebook post proof falls back to a complete membership scan',async t=>{
  const f=fixture(t,{platform:'facebook'}),{row}=f,proof=facebookPostProof(row);
  f.setHandler(path=>path===row.externalId?json(facebookComment(row)):path===row.nativePostId+'/comments'?json({data:[facebookComment(row)]}):null);
  const malformed={
    source:'manual',channelId:'different',sourceAccountId:'101',nativePostId:'100_201',
    externalId:'200_301',parentExternalId:'200_301',connectionVersion:-1,observedAt:'bad-date'
  };
  const badProofs=[...Object.entries(malformed).map(([key,value])=>({...proof,[key]:value})),true,[],null];
  for(const bad of badProofs){
    const before=postCommentReads(f);
    f.store.put('socialInbox',row.id,{...row,metaPostProof:bad});
    assert.ok((await f.preview()).preview);
    assert.equal(postCommentReads(f),before+1);
  }
  f.store.put('socialInbox',row.id,{...row,metaPostProof:{...proof,connectionVersion:undefined}});
  assert.ok((await f.preview()).preview);
  assert.equal(postCommentReads(f),badProofs.length);
});

test('a large Facebook post summary blocks the fallback before reading any comment pages',async t=>{
  const f=fixture(t,{platform:'facebook'}),{row}=f;
  f.setHandler(path=>path===row.externalId?json(facebookComment(row)):path===row.nativePostId?
    json({id:path,from:{id:'100'},comments:{summary:{total_count:1910}}}):null);
  await assert.rejects(f.preview(),{status:409,code:'COMMENT_PROOF_INCOMPLETE'});
  assert.equal(postCommentReads(f),0);
});

test('Facebook membership overflow blocks only fallback reads and expires in five minutes',async t=>{
  const f=fixture(t,{platform:'facebook'}),{row}=f;
  const second={...row,id:'second',externalId:'200_301'},proven={...row,id:'proven',externalId:'200_302'};
  f.store.put('socialInbox',second.id,second);
  f.store.put('socialInbox',proven.id,{...proven,metaPostProof:facebookPostProof(proven)});
  f.setHandler((path,url)=>{
    const found=[row,second,proven].find(item=>item.externalId===path);
    if(found)return json(facebookComment(found));
    if(path===row.nativePostId+'/comments'){
      const page=Number(url.searchParams.get('after')||0)+1;
      return json({data:[],paging:{next:'https://graph.facebook.com/unused',cursors:{after:String(page)}}});
    }
    if(path===second.externalId+'/comments'||path===proven.externalId+'/comments')return json({data:[]});
  });
  const preview=item=>f.service.preview(f.member,{inboxId:item.id,revision:item.revision,text:'최종 답장'});
  const incomplete={status:409,code:'COMMENT_PROOF_INCOMPLETE'};
  await assert.rejects(preview(row),incomplete);
  assert.equal(postCommentReads(f),4);
  f.advance(5*60000-1);
  await assert.rejects(preview(second),incomplete);
  assert.ok((await preview(proven)).preview);
  assert.equal(postCommentReads(f),4);
  f.advance(1);
  await assert.rejects(preview(second),incomplete);
  assert.equal(postCommentReads(f),8);
});

test('Facebook reply preview and send use exempt Page scopes after data access time passes',async t=>{
  for(const authType of ['facebook-page','facebook-user'])await t.test(authType,async t=>{
    const f=fixture(t,{platform:'facebook',authType});f.store.setSecret('channel:channel',{...f.credentials,dataAccessExpiresAt:'2020-01-01T00:00:00Z',scope:f.credentials.scope+' email'});
    assert.equal(f.service.workspace(f.member).items[0].canReply,true);const preview=await f.preview();assert.equal((await f.send(preview)).attempt.status,'sent');assert.equal(f.calls.filter(call=>call.init.method==='POST').length,1);
  });
});

test('Page replies still reject real token expiry, malformed data expiry, Instagram expiry and revoked API access',async t=>{
  for(const mode of ['expired-token','invalid-data-expiry','instagram','403'])await t.test(mode,async t=>{
    const f=fixture(t,{platform:mode==='instagram'?'instagram':'facebook'});f.store.setSecret('channel:channel',{...f.credentials,dataAccessExpiresAt:mode==='invalid-data-expiry'?'invalid':'2020-01-01T00:00:00Z',...(mode==='expired-token'?{expiresAt:'2020-01-01T00:00:00Z'}:{})});if(mode==='403')f.setHandler(path=>path==='me'?json({error:{code:190}},403):null);
    await assert.rejects(f.preview());assert.equal(f.calls.filter(call=>call.init.method==='POST').length,0);assert.equal(f.store.all('socialReplyAttempts').length,0);assert.equal(f.calls.length,mode==='403'?1:0);
  });
});

test('Facebook object omission rejects incomplete or conflicting parent-post membership and never sends',async t=>{
  for(const mode of ['missing','wrong-text','nested','hidden','duplicate','missing-cursor','repeated-cursor','late-error','limit','account','explicit-object']){
    await t.test(mode,async t=>{const f=fixture(t,{platform:'facebook'});let lists=0;
      f.setHandler((path,url)=>{
        if(path==='200_300')return json({id:'200_300',message:f.row.text,from:{id:'900'},can_comment:true,...(mode==='explicit-object'?{object:{id:'999'}}:{})});
        if(path==='100_200'&&mode==='account')return json({id:'100_200',from:{id:'999'}});
        if(path!=='100_200/comments')return;
        lists++;const item={id:'200_300',message:mode==='wrong-text'?'바뀐 댓글':f.row.text,...(mode==='nested'?{parent:{id:'999'}}:{}),...(mode==='hidden'?{is_hidden:true}:{})};
        if(mode==='late-error'&&url.searchParams.has('after'))return json({error:{code:2}},503);
        const unfinished=['missing-cursor','repeated-cursor','late-error','limit'].includes(mode);
        return json({data:mode==='missing'?[]:mode==='duplicate'?[item,item]:lists===1||!unfinished?[item]:[],...(unfinished?{paging:{next:'https://graph.facebook.com/unused',...(mode==='missing-cursor'?{}:{cursors:{after:mode==='limit'?'page-'+lists:'same-cursor'}})}}:{})});
      });
      await assert.rejects(f.preview());assert.equal(f.store.all('socialReplyPreviews').length,0);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);assert.ok(lists<=4);if(['account','explicit-object'].includes(mode))assert.equal(lists,0);
    });
  }
});

test('Facebook object omission rechecks completed membership at send time',async t=>{
  const f=fixture(t,{platform:'facebook'});let exists=true;
  f.setHandler(path=>path==='200_300'?json({id:'200_300',message:f.row.text,can_comment:true}):path==='100_200/comments'?json({data:exists?[{id:'200_300',message:f.row.text}]:[]}):null);
  const preview=await f.preview();exists=false;const result=await f.send(preview);assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'COMMENT_MISMATCH');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
});

test('Facebook object omission on reply proof uses its exact parent after current parent-post verification',async t=>{
  const f=fixture(t,{platform:'facebook'});let lost=false,wrongObject=true;
  f.setHandler((path,_url,init)=>{
    if(path==='200_300')return json({id:'200_300',message:f.row.text,can_comment:true});
    if(path==='100_200/comments')return json({data:[{id:'200_300',message:f.row.text}]});
    if(init.method==='POST'&&lost)throw Error('network lost');
    if(path==='400')return json({id:'400',message:'최종 답장',parent:{id:'200_300'},from:{id:'100'},created_time:'2026-10-13T00:00:00Z',...(wrongObject?{object:{id:'999'}}:{})});
  });
  const preview=await f.preview();lost=true;const {attempt}=await f.send(preview);assert.equal(attempt.status,'unknown');const before=f.calls.length;
  await assert.rejects(f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'}),{code:'REPLY_PROOF_MISMATCH'});assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');
  wrongObject=false;const proved=await f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'});assert.equal(proved.attempt.status,'sent');assert.ok(f.calls.slice(before).every(c=>c.init.method==='GET'));assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('Instagram read-only preview and health pin the renewed token before checking their connection binding',async t=>{
  for(const mode of ['preview','health'])await t.test(mode,async t=>{
    const f=fixture(t);f.enable();let renewed=false;
    const service=f.create({getCredentials:async()=>{if(!renewed){renewed=true;f.store.setSecret('channel:channel',{...f.credentials,accessToken:'renewed-synthetic',expiresAt:'2026-12-12T00:00:00.000Z'});}return f.store.secret('channel:channel');}});
    if(mode==='preview'){const result=await service.preview(f.member,{inboxId:'inbox',revision:1,text:'최종 답장'});assert.ok(result.preview.id);}
    else{const result=await service.checkHealth(f.member,{channelId:'channel'});assert.equal(result.channels[0].state,'connected');assert.equal(result.channels[0].errorCode,null);}
    assert.ok(f.calls.length>0);assert.ok(f.calls.every(call=>call.init.method==='GET'&&call.init.headers.Authorization==='Bearer renewed-synthetic'));
    assert.equal(f.store.all('socialReplyAttempts').length,0);
  });
});

test('renewal before a preview still rejects account changes and never creates a preview',async t=>{
  const f=fixture(t);const service=f.create({getCredentials:async()=>{f.store.put('channels','channel',{...f.channel,connectionVersion:2});return f.credentials;}});
  await assert.rejects(service.preview(f.member,{inboxId:'inbox',revision:1,text:'최종 답장'}),{code:'CONNECTION_CHANGED'});assert.equal(f.calls.length,0);assert.equal(f.store.all('socialReplyPreviews').length,0);
});

test('read-only reply recovery can renew credentials without retrying the write',async t=>{
  for(const mode of ['reconcile','recheck'])await t.test(mode,async t=>{
    const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('synthetic lost response');});
    const {attempt}=await f.send(p);assert.equal(attempt.status,'unknown');f.advance(11*60000);f.setHandler(null);const before=f.calls.length;let renewed=false;
    const service=f.create({getCredentials:async()=>{if(!renewed){renewed=true;f.store.setSecret('channel:channel',{...f.credentials,accessToken:'renewed-synthetic',expiresAt:'2026-12-12T00:00:00.000Z'});}return f.store.secret('channel:channel');}});
    const result=await service[mode](f.member,{attemptId:attempt.id,...(mode==='reconcile'?{remoteReplyId:'400'}:{})});
    assert.equal(result.attempt.status,mode==='reconcile'?'sent':'failed');assert.equal(f.store.all('socialReplyAttempts').length,1);assert.equal(f.calls.filter(call=>call.init.method==='POST').length,1);
    assert.ok(f.calls.slice(before).every(call=>call.init.method==='GET'&&call.init.headers.Authorization==='Bearer renewed-synthetic'));
  });
});

test('explicit Instagram preview is read only, stores only token hash and sends final text once',async t=>{
  const f=fixture(t),p=await f.preview();assert.equal(p.preview.account.channelId,'channel');assert.equal(p.preview.comment.text,'질문입니다');assert.equal(p.preview.text,'최종 답장');assert.equal(f.calls.length,4);assert.ok(f.calls.every(c=>c.init.method==='GET'));
  const stored=f.store.get('socialReplyPreviews',p.preview.id);assert.notEqual(stored.tokenHash,p.confirmationToken);assert.ok(!JSON.stringify(stored).includes(p.confirmationToken));
  const {attempt}=await f.send(p);assert.equal(attempt.status,'sent');assert.equal(attempt.remoteReplyId,'400');const writes=f.calls.filter(c=>c.init.method==='POST');assert.equal(writes.length,1);assert.equal(new URL(writes[0].url).pathname,'/v26.0/300/replies');assert.equal(new URLSearchParams(writes[0].init.body).get('message'),'최종 답장');
  assert.ok(f.calls.every(c=>new URL(c.url).origin==='https://graph.instagram.com'&&c.init.redirect==='error'&&!c.url.includes('secret')));assert.ok(!JSON.stringify(attempt).includes('secret'));
  const row=f.store.get('socialInbox','inbox');assert.equal(row.replyDraft,'저장된 초안');assert.equal(row.status,'open');assert.equal(row.outboundSent,true);assert.equal(row.revision,2);assert.equal((await f.send(p)).attempt.id,attempt.id);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('IG Login uses canonical user_id for binding and live app-scoped id for media ownership',async t=>{
  const f=fixture(t);f.store.setSecret('channel:channel',{...f.credentials,accountId:'100',appScopedId:'900',metaIdentityVersion:1});f.setHandler(path=>path==='me'?json({id:'900',user_id:'100',username:'synk'}):path==='200'?json({id:'200',owner:{id:'900'}}):null);const preview=await f.preview();assert.equal((await f.send(preview)).attempt.status,'sent');
  const g=fixture(t);g.store.setSecret('channel:channel',{...g.credentials,accountId:'100',appScopedId:'999',metaIdentityVersion:1});g.setHandler(path=>path==='me'?json({id:'900',user_id:'100',username:'synk'}):path==='200'?json({id:'200',owner:{id:'999'}}):null);await assert.rejects(g.preview(),{code:'ACCOUNT_MISMATCH'});assert.equal(g.calls.filter(call=>call.init.method==='POST').length,0);
});

test('Facebook user connection resolves Page MODERATE token and uses comment comments endpoint',async t=>{
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'}),p=await f.preview();const result=await f.send(p);assert.equal(result.attempt.status,'sent');const post=f.calls.find(c=>c.init.method==='POST');assert.equal(new URL(post.url).pathname,'/v26.0/200_300/comments');assert.equal(post.init.headers.Authorization,'Bearer synthetic-page-secret');assert.ok(f.calls.every(c=>new URL(c.url).origin==='https://graph.facebook.com'));
});

test('manual records, messages, invalid nested replies, missing write scopes and nonowners never call Meta',async t=>{
  for(const update of [{source:'manual'},{kind:'dm'},{parentExternalId:'invalid'},{parentExternalId:'300'},{parentExternalId:'299',isAccountReply:true},{deleted:true},{contentTruncated:true},{sourceAccountId:'999'}]){const f=fixture(t);f.store.put('socialInbox','inbox',{...f.row,...update});await assert.rejects(f.preview());assert.equal(f.calls.length,0);assert.equal(f.service.workspace(f.member).items[0].canReply,false);}
  const f=fixture(t,{platform:'facebook',scope:'pages_read_engagement pages_read_user_content'});await assert.rejects(f.preview(),{code:'SCOPES_REQUIRED'});assert.equal(f.calls.length,0);assert.deepEqual(f.service.workspace(f.member).items[0].missingScopes,['pages_manage_engagement']);
  await assert.rejects(f.preview('문구',f.viewer),{code:'CHANNEL_FORBIDDEN'});await assert.rejects(f.preview('문구',f.other),{code:'CHANNEL_FORBIDDEN'});assert.deepEqual(f.service.workspace(f.other),{items:[],attempts:[]});
});

test('remote original comment, post owner and Page moderation capability are verified',async t=>{
  for(const mode of ['account','post','comment','parent']){const f=fixture(t);f.setHandler(path=>mode==='account'&&path==='me'?json({id:'999',username:'other'}):mode==='post'&&path==='200'?json({id:'200',owner:{id:'999'}}):mode==='comment'&&path==='300'?json({id:'300',text:'수정됨',media:{id:'200'}}):mode==='parent'&&path==='300'?json({id:'300',text:f.row.text,media:{id:'999'}}):null);await assert.rejects(f.preview());assert.equal(f.store.all('socialReplyPreviews').length,0);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);}
  const f=fixture(t,{platform:'facebook',authType:'facebook-user'});f.setHandler(path=>path==='me/accounts'?json({data:[{id:'100',access_token:'secret',tasks:['ANALYZE']}]}):null);await assert.rejects(f.preview(),{code:'PAGE_ACCESS_REQUIRED'});
});

test('preview expires and draft or target changes require a fresh explicit confirmation',async t=>{
  for(const mode of ['expired','revision','credential','channel','token']){const f=fixture(t),p=await f.preview();if(mode==='expired')f.advance(120000);if(mode==='revision')f.store.put('socialInbox','inbox',{...f.row,revision:2,replyDraft:'새 초안'});if(mode==='credential')f.store.setSecret('channel:channel',{...f.credentials,accessToken:'new'});if(mode==='channel')f.store.put('channels','channel',{...f.channel,connectionVersion:2});if(mode==='token')p.confirmationToken='invalid';await assert.rejects(f.send(p));assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);}
});

test('revoked session and connection generation changes during preparation prevent submission',async t=>{
  for(const mode of ['session','user','config','credentials']){const f=fixture(t),p=await f.preview();let allowed=true;f.setHandler(path=>{if(path==='200'){if(mode==='session')allowed=false;if(mode==='user')f.store.put('users','member',{...f.member,active:false});if(mode==='config')f.store.put('socialInboxConnections','channel',{id:'channel',version:'new'});if(mode==='credentials')f.store.setSecret('channel:channel',{...f.credentials,accessToken:'changed'});}});const context={authorize(){if(!allowed)throw Object.assign(Error('revoked'),{status:401});}};try{await f.send(p,f.member,context);}catch{}assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);const ledger=f.store.all('socialReplyAttempts');assert.equal(ledger[0].status,'failed');assert.equal(ledger[0].retryable,true);}
});

test('same key and separate confirmed previews cannot duplicate a concurrent submission',async t=>{
  const f=fixture(t),first=await f.preview(),second=await f.preview();let release,entered;const reached=new Promise(r=>entered=r);f.setHandler((path,_url,init)=>{if(init.method==='POST'){entered();return new Promise(r=>release=()=>r(json({id:'400'})));}});
  const sending=f.send(first);await reached;const same=await f.send(first),other=await f.send(second);assert.equal(same.attempt.status,'submitting');assert.equal(other.attempt.id,same.attempt.id);await assert.rejects(f.preview('다른 문구'),{code:'REPLY_PENDING'});release();assert.equal((await sending).attempt.status,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('ambiguous outcomes persist across restart and block even different text or keys',async t=>{
  for(const mode of ['network','500','malformed','no-id']){const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST'){if(mode==='network')throw Error('private-secret');if(mode==='500')return json({error:{message:'private-secret'}},500);if(mode==='malformed')return new Response('private-secret');return json({ok:true});}});const result=await f.send(p);assert.equal(result.attempt.status,'unknown');assert.equal(result.attempt.retryable,false);assert.ok(!JSON.stringify(result).includes('secret'));const restarted=f.create();assert.equal((await restarted.send(f.member,{previewId:p.preview.id,confirmationToken:p.confirmationToken,idempotencyKey:p.idempotencyKey})).attempt.status,'unknown');await assert.rejects(restarted.preview(f.member,{inboxId:'inbox',revision:1,text:'다르게 쓴 문구'}),{code:'REPLY_PENDING'});assert.equal(restarted.workspace(f.member).items[0].canReply,false);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);}
});

test('unknown result reconciles only by read proof of exact account, parent, post and text',async t=>{
  for(const platform of ['instagram','facebook']){const f=fixture(t,{platform}),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('lost');});const {attempt}=await f.send(p);f.setHandler(null);const before=f.calls.length,result=await f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'});assert.equal(result.attempt.status,'sent');assert.equal(result.attempt.remoteReplyId,'400');assert.ok(f.calls.slice(before).every(c=>c.init.method==='GET'));assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);assert.equal(f.service.workspace(f.member).items[0].canReply,true);}
});

test('reconciliation cannot attach another reply, old reply, arbitrary URL, or write after revocation',async t=>{
  for(const update of [{user:{id:'999'}},{parent_id:'999'},{text:'다른 문구'},{media:{id:'999'}},{timestamp:'2026-10-12T00:00:00Z'}]){const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('lost');});const {attempt}=await f.send(p);f.setHandler(path=>path==='400'?json({id:'400',text:'최종 답장',parent_id:'300',media:{id:'200'},user:{id:'100'},...update}):null);await assert.rejects(f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'}),{code:'REPLY_PROOF_MISMATCH'});assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');}
  const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('lost');});const {attempt}=await f.send(p);const before=f.calls.length;await assert.rejects(f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'https://evil.test/400'}),{code:'INVALID_REPLY_ID'});assert.equal(f.calls.length,before);f.setHandler(path=>{if(path==='400')f.store.put('users','member',{...f.member,active:false});});await assert.rejects(f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'}));assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');
});

test('definitive rejection may be tried only through a fresh preview, and remote rate limit persists',async t=>{
  const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>init.method==='POST'?json({error:{code:100,message:'private-secret'}},400):null);assert.equal((await f.send(p)).attempt.status,'failed');f.setHandler(null);assert.equal((await f.send(await f.preview())).attempt.status,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,2);
  const limited=fixture(t);limited.setHandler(path=>path==='me'?json({error:{code:613,message:'private-secret'}},429,{'retry-after':'600'}):null);await assert.rejects(limited.preview(),{code:'META_RATE_LIMIT'});const count=limited.calls.length;await assert.rejects(limited.create().preview(limited.member,{inboxId:'inbox',revision:1,text:'최종 답장'}),{code:'META_RATE_LIMIT'});assert.equal(limited.calls.length,count);assert.ok(limited.store.get('socialInboxRequests','channel').retryAt);assert.ok(limited.store.get('socialReplyRequests','channel').retryAt);
});

test('restart lease recovery distinguishes unsubmitted preparation from possible external submission',async t=>{
  for(const status of ['preparing','submitting']){const f=fixture(t);f.store.put('socialReplyAttempts','crashed',{id:'crashed',inboxId:'inbox',channelId:'channel',sourceAccountId:'100',externalId:'300',status,leaseUntil:'2026-10-12T00:00:00Z',text:'최종 답장'});const latest=f.service.workspace(f.member).items[0].latestAttempt;assert.equal(latest.status,status==='preparing'?'failed':'unknown');assert.equal(latest.retryable,status==='preparing');if(status==='submitting')await assert.rejects(f.preview('새 문구'),{code:'REPLY_PENDING'});else assert.ok((await f.preview()).confirmationToken);}
});

test('successful external acceptance is durable even if local access is revoked during POST',async t=>{
  const f=fixture(t),p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST'){f.store.put('users','member',{...f.member,active:false});return json({id:'400'});}});await assert.rejects(f.send(p),{code:'AUTH_REQUIRED'});assert.equal(f.store.get('socialReplyAttempts',p.idempotencyKey).status,'sent');assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);
});

test('shutdown aborts active POST, waits for durable unknown state and refuses new work',async t=>{
  const f=fixture(t),p=await f.preview();let entered;const started=new Promise(r=>entered=r);f.setHandler((_path,_url,init)=>{if(init.method==='POST'){entered();return new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));}});const sending=f.send(p);const rejected=assert.rejects(sending);await started;await f.service.stop();await rejected;await f.service.waitForIdle();assert.equal(f.store.get('socialReplyAttempts',p.idempotencyKey).status,'unknown');await assert.rejects(f.preview(),{code:'REPLY_STOPPED'});
});

test('native health separates local scope readiness, actual account match and cached API status',async t=>{
  const f=fixture(t);assert.equal(f.service.health(f.member).channels[0].stale,true);assert.equal(f.calls.length,0);const initial=await f.service.checkHealth(f.member,{channelId:'channel'});assert.equal(initial.channels[0].state,'connected');assert.equal(initial.channels[0].apiState,'connected');assert.equal(initial.channels[0].stale,false);const count=f.calls.length;assert.equal((await f.service.checkHealth(f.member,{channelId:'channel'})).cached,true);assert.equal(f.calls.length,count);
  f.advance(3600001);assert.equal(f.service.health(f.member).channels[0].stale,true);f.setHandler(path=>path==='me'?json({id:'999',username:'different'}):null);const mismatch=await f.service.checkHealth(f.member,{channelId:'channel'});assert.equal(mismatch.channels[0].apiState,'connected');assert.equal(mismatch.channels[0].state,'mismatch');assert.equal(mismatch.channels[0].stale,true);
  f.store.setSecret('channel:channel',{...f.credentials,accessToken:'new-generation'});assert.equal(f.service.health(f.member).channels[0].state,'unknown');assert.equal(f.service.health(f.member).channels[0].checkedAt,null);
});

test('native health generation/session races discard old results and joined callers reauthorize',async t=>{
  for(const mode of ['credentials','user','session']){const f=fixture(t);let allowed=true;f.setHandler(path=>{if(path==='me'){if(mode==='credentials')f.store.setSecret('channel:channel',{...f.credentials,accessToken:'new'});if(mode==='user')f.store.put('users','member',{...f.member,active:false});if(mode==='session')allowed=false;}});await assert.rejects(f.service.checkHealth(f.member,{channelId:'channel'},{authorize(){if(!allowed)throw Error('revoked');}}));assert.ok(!f.store.get('socialNativeHealth','channel').checkedAt);}
  const f=fixture(t);let release,entered,allowed=true;const started=new Promise(r=>entered=r);f.setHandler(path=>path==='me'?(entered(),new Promise(r=>release=()=>r(json({id:'100',username:'synk'})))):null);const first=f.service.checkHealth(f.member,{channelId:'channel'});await started;const second=f.service.checkHealth(f.member,{channelId:'channel'},{authorize(){if(!allowed)throw Error('revoked');}});const rejected=assert.rejects(second);allowed=false;release();await first;await rejected;assert.equal(f.calls.length,1);
});

test('native scans are opt in, bounded, fair, failure aware and skip unavailable credentials',async t=>{
  const f=fixture(t);assert.deepEqual(await f.service.scanHealthDue(),{checked:0,failed:0});assert.equal(f.calls.length,0);f.enable();f.setHandler(path=>path==='me'?json({error:{code:190}},400):null);assert.deepEqual(await f.service.scanHealthDue(),{checked:1,failed:1});assert.equal((await f.service.scanHealthDue()).checked,0);
  for(let i=1;i<=11;i++){const c={...f.channel,id:'channel-'+i};f.store.put('channels',c.id,c);f.store.setSecret('channel:'+c.id,f.credentials);f.store.put('socialInboxConnections',c.id,{id:c.id,enabled:true,version:'v',updatedBy:'member'});}f.setHandler(null);assert.equal((await f.service.scanHealthDue()).checked,10);f.advance(3600000);await f.service.scanHealthDue();assert.ok(f.store.get('socialNativeHealth','channel-11')?.checkedAt);
  f.store.setSecret('channel:channel',{...f.credentials,expiresAt:'2026-01-01T00:00:00Z'});f.advance(3600000);const before=f.calls.length;const result=await f.service.checkHealth(f.member,{channelId:'channel'});assert.equal(result.channels.find(c=>c.channelId==='channel').canCheck,false);assert.equal(f.calls.length,before);assert.ok(f.calls.every(c=>c.init.method==='GET'));
});

test('an observed native reply marks answered without forging a send and needs explicit acknowledgment',async t=>{
  const f=fixture(t);f.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[{id:'501',from:{id:'100'},parent_id:'300',timestamp:'2026-10-13T00:00:00Z'}]}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const item=f.service.workspace(f.member).items[0],row=f.store.get('socialInbox','inbox');
  assert.equal(item.alreadyAnswered,true);assert.equal(item.effectiveStatus,'answered');assert.equal(item.observedReply.knownLocal,false);
  assert.equal(row.status,'open');assert.equal(row.outboundSent,false);assert.equal(f.store.all('socialReplyAttempts').length,0);
  const p=await f.service.preview(f.member,{inboxId:'inbox',revision:row.revision,text:'추가 답변',observedReplyAcknowledgmentKey:item.observedReplyAcknowledgmentKey});
  assert.equal(p.preview.observedReply.replyCount,1);assert.equal((await f.send(p)).attempt.status,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('a reply created on Instagram after preview prevents POST and preserves the observation',async t=>{
  const f=fixture(t),p=await f.preview();f.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[{id:'502',user:{id:'100'},parent_id:'300'}]}):null);
  const result=await f.send(p);assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'REPLY_HISTORY_CHANGED');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);assert.equal(f.service.workspace(f.member).items[0].effectiveStatus,'answered');
});

test('matching names cannot prove reply ownership and missing or conflicting author IDs fail closed',async t=>{
  const f=fixture(t);f.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[{id:'503',from:{id:'900'},username:'synk'}]}):null);
  const p=await f.preview();assert.equal(p.preview.observedReply,null);assert.equal(f.service.workspace(f.member).items[0].alreadyAnswered,false);
  for(const reply of [{id:'504',username:'synk'},{id:'505',from:{id:'100'},user:{id:'900'}},{id:'506',from:{id:'100'},parent_id:'999'}]){
    const g=fixture(t);g.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[reply]}):null);await assert.rejects(g.preview());assert.equal(g.calls.filter(c=>c.init.method==='POST').length,0);assert.equal(g.store.all('socialReplyPreviews').length,0);
  }
});

test('current canonical and live app-scoped IDs recognize owned replies, including Facebook',async t=>{
  const f=fixture(t);f.store.setSecret('channel:channel',{...f.credentials,accountId:'100',appScopedId:'901',metaIdentityVersion:1});
  f.setHandler((path,_url,init)=>path==='me'?json({id:'901',user_id:'100',username:'synk'}):path==='300/replies'&&init.method==='GET'?json({data:[{id:'507',from:{id:'901'}}]}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const g=fixture(t,{platform:'facebook'});g.setHandler((path,_url,init)=>path==='200_300/comments'&&init.method==='GET'?json({data:[{id:'200_507',from:{id:'100'},parent:{id:'200_300'}}]}):null);
  await assert.rejects(g.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.equal(g.service.workspace(g.member).items[0].effectiveStatus,'answered');
});

test('reply history follows bounded cursors on the fixed origin and rejects incomplete histories',async t=>{
  const f=fixture(t);f.setHandler((path,url,init)=>path==='300/replies'&&init.method==='GET'?json(url.searchParams.get('after')?{data:[{id:'508',from:{id:'100'}}]}:{data:[{id:'509',from:{id:'900'}}],paging:{next:'https://untrusted.invalid/steal',cursors:{after:'page-2'}}}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.ok(f.calls.every(c=>new URL(c.url).origin==='https://graph.instagram.com'));
  for(const paging of [{next:'https://untrusted.invalid/'},{next:'https://untrusted.invalid/',cursors:{after:'same'}}]){
    const g=fixture(t);g.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[],paging}):null);await assert.rejects(g.preview(),{code:'REPLY_HISTORY_INCOMPLETE'});assert.equal(g.calls.filter(c=>c.init.method==='POST').length,0);
  }
});

test('authority or credentials revoked during history GET cannot save an observation or send',async t=>{
  for(const mode of ['credentials','role']){
    const f=fixture(t);f.setHandler((path,_url,init)=>{
      if(path!=='300/replies'||init.method!=='GET')return null;
      if(mode==='credentials')f.store.setSecret('channel:channel',{...f.credentials,accessToken:'changed'});
      else f.store.put('users','member',{...f.member,active:false});
      return json({data:[{id:'510',from:{id:'100'}}]});
    });
    await assert.rejects(f.preview());assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence,undefined);assert.equal(f.store.all('socialReplyPreviews').length,0);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
  }
});

test('removed remote replies reset observed state only after a complete read and invalidate the old preview',async t=>{
  const f=fixture(t);f.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[{id:'511',from:{id:'100'}}]}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});const item=f.service.workspace(f.member).items[0];
  assert.deepEqual(f.store.get('socialInbox','inbox').metaReplyProofIds,['511']);
  const parent=f.store.get('socialInbox','inbox');f.store.put('socialInbox','child',{...parent,id:'child',externalId:'511',parentExternalId:parent.externalId,metaAccountReply:{connectionVersion:f.channel.connectionVersion,confirmed:true,hidden:true}});
  const p=await f.service.preview(f.member,{inboxId:'inbox',revision:f.store.get('socialInbox','inbox').revision,text:'추가 답변',observedReplyAcknowledgmentKey:item.observedReplyAcknowledgmentKey});
  assert.equal(f.store.get('socialInbox','child').metaAccountReply.hidden,false);
  f.setHandler(null);const result=await f.send(p);assert.equal(result.attempt.errorCode,'REPLY_HISTORY_CHANGED');assert.equal(f.service.workspace(f.member).items[0].alreadyAnswered,false);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
  assert.deepEqual(f.store.get('socialInbox','inbox').metaReplyProofIds,[]);assert.equal(f.store.get('socialInbox','child').metaAccountReply.confirmed,false);assert.ok(f.store.get('socialInbox','inbox').metaReplyCompleteAt);
});

test('observations from a previous connection or manual item do not mark the current inbox answered',async t=>{
  const f=fixture(t);f.setHandler((path,_url,init)=>path==='300/replies'&&init.method==='GET'?json({data:[{id:'512',from:{id:'100'}}]}):null);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.equal(f.service.workspace(f.member).items[0].alreadyAnswered,true);
  f.store.put('channels','channel',{...f.channel,connectionVersion:2});assert.equal(f.service.workspace(f.member).items[0].alreadyAnswered,false);assert.equal(f.service.workspace(f.member).items[0].observedReplyAcknowledgmentKey,null);
  f.store.put('channels','channel',f.channel);const row=f.store.get('socialInbox','inbox');f.store.put('socialInbox','inbox',{...row,source:'manual'});assert.equal(f.service.workspace(f.member).items[0].effectiveStatus,'open');
  assert.equal(f.store.all('socialReplyAttempts').length,0);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
});

test('confirmed current public own replies are not unanswered incoming work and never become local sends',async t=>{
  const f=fixture(t),parent=f.store.get('socialInbox','inbox'),child={...parent,id:'own-child',externalId:'513',parentExternalId:parent.externalId,metaAccountReply:{connectionVersion:f.channel.connectionVersion,confirmed:true,hidden:false}};
  f.store.put('socialInbox',child.id,child);const get=()=>f.service.workspace(f.member).items.find(row=>row.inboxId===child.id);
  assert.equal(get().isAccountReply,true);assert.equal(get().effectiveStatus,'answered');assert.notEqual(f.store.get('socialInbox',child.id).outboundSent,true);assert.equal(f.store.get('socialInbox',child.id).status,'open');
  for(const proof of [{...child.metaAccountReply,hidden:true},{...child.metaAccountReply,confirmed:false},{...child.metaAccountReply,connectionVersion:99}]){f.store.put('socialInbox',child.id,{...child,metaAccountReply:proof});assert.equal(get().isAccountReply,false);assert.equal(get().effectiveStatus,'open');}
  assert.equal(f.store.all('socialReplyAttempts').length,0);assert.equal(f.calls.length,0);
});

test('an unknown reply is rechecked on the platform: an exact own reply confirms it, no own reply clears it, anything else keeps it unknown',async t=>{
  const lost=async f=>{const p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('lost');});const {attempt}=await f.send(p);f.setHandler(null);assert.equal(attempt.status,'unknown');return attempt;};
  const listing=(f,data)=>f.setHandler((path,_url,init)=>init.method==='GET'&&path==='300/replies'?json({data}):path==='401'||path==='403'?json({id:path,text:'다른 문구',parent_id:'300',media:{id:'200'},user:{id:'100'},...(path==='401'?{timestamp:'2026-10-13T00:01:00Z'}:{})}):null);
  {const f=fixture(t),attempt=await lost(f),before=f.calls.length;await assert.rejects(f.service.recheck(f.member,{attemptId:attempt.id}),{code:'RECHECK_TOO_EARLY'});assert.equal(f.calls.length,before,'no Meta request before the settle window');assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');
    f.advance(11*60000);await assert.rejects(f.service.recheck(f.viewer,{attemptId:attempt.id}),{code:'CHANNEL_FORBIDDEN'});assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');}
  for(const platform of ['instagram','facebook']){const f=fixture(t,{platform}),attempt=await lost(f);f.advance(11*60000);const before=f.calls.length,{attempt:after}=await f.service.recheck(f.member,{attemptId:attempt.id});
    assert.equal(after.status,'failed');assert.equal(after.errorCode,'REPLY_NOT_POSTED');assert.ok(f.calls.slice(before).every(c=>c.init.method==='GET'),'rechecking never writes');assert.equal(f.service.workspace(f.member).items[0].canReply,true);
    await assert.rejects(f.service.recheck(f.member,{attemptId:attempt.id}),{code:'RECHECK_NOT_NEEDED'});const {attempt:second}=await f.send(await f.preview());assert.equal(second.status,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,2);}
  {const f=fixture(t),attempt=await lost(f);f.advance(11*60000);listing(f,[{id:'400',from:{id:'100'},parent_id:'300',timestamp:'2026-10-13T00:01:00Z'}]);const {attempt:after}=await f.service.recheck(f.member,{attemptId:attempt.id});
    assert.equal(after.status,'sent');assert.equal(after.remoteReplyId,'400');assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);}
  for(const reply of [{id:'401',from:{id:'100'},parent_id:'300',timestamp:'2026-10-13T00:01:00Z'},{id:'403',from:{id:'100'},parent_id:'300'}]){
    const f=fixture(t),attempt=await lost(f);f.advance(11*60000);listing(f,[reply]);await assert.rejects(f.service.recheck(f.member,{attemptId:attempt.id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.store.get('socialReplyAttempts',attempt.id).status,'unknown');assert.equal(f.service.workspace(f.member).items[0].canReply,false);}
  for(const reply of [{id:'402',from:{id:'777'},parent_id:'300',timestamp:'2026-10-13T00:01:00Z'},{id:'404',from:{id:'100'},parent_id:'300',timestamp:'2026-10-12T23:00:00Z'}]){
    const f=fixture(t),attempt=await lost(f);f.advance(11*60000);listing(f,[reply]);const {attempt:after}=await f.service.recheck(f.member,{attemptId:attempt.id});assert.equal(after.status,'failed',reply.id);assert.equal(f.service.workspace(f.member).items[0].canReply,true);}
});

test('a reply proven by its ID is recorded as sent even when a list check closed it first, and a hidden own reply counts as sent',async t=>{
  const lost=async f=>{const p=await f.preview();f.setHandler((_path,_url,init)=>{if(init.method==='POST')throw Error('lost');});const {attempt}=await f.send(p);f.setHandler(null);assert.equal(attempt.status,'unknown');return attempt;};
  {const f=fixture(t),attempt=await lost(f);f.advance(11*60000);let release,entered;const gate=new Promise(r=>release=r),reached=new Promise(r=>entered=r);
    f.setHandler(async(path,_url,init)=>{if(init.method==='GET'&&path==='400'){entered();await gate;}return null;});
    const proving=f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'});await reached;
    const {attempt:listed}=await f.service.recheck(f.member,{attemptId:attempt.id});assert.equal(listed.status,'failed');assert.equal(listed.errorCode,'REPLY_NOT_POSTED','the late reply list closes it first');
    release();const {attempt:proved}=await proving;assert.equal(proved.status,'sent');assert.equal(proved.remoteReplyId,'400');
    assert.equal(f.store.get('socialReplyAttempts',attempt.id).verifiedAbsent,false);assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);}
  const hidden={id:'400',text:'최종 답장',parent_id:'300',media:{id:'200'},user:{id:'100'},timestamp:'2026-10-13T00:00:00.000Z',hidden:true};
  {const f=fixture(t),attempt=await lost(f);f.advance(11*60000);
    f.setHandler((path,_url,init)=>init.method==='GET'&&path==='300/replies'?json({data:[{id:'400',from:{id:'100'},parent_id:'300',timestamp:'2026-10-13T00:00:00.000Z',hidden:true}]}):init.method==='GET'&&path==='400'?json(hidden):null);
    const {attempt:after}=await f.service.recheck(f.member,{attemptId:attempt.id});assert.equal(after.status,'sent');assert.match(after.message,/숨김/);assert.equal(f.store.get('socialReplyAttempts',attempt.id).hiddenOnPlatform,true);assert.equal(f.service.workspace(f.member).items[0].canReply,true);}
  {const f=fixture(t),attempt=await lost(f);f.setHandler((path,_url,init)=>init.method==='GET'&&path==='400'?json(hidden):null);
    const {attempt:after}=await f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:'400'});assert.equal(after.status,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);}
});

// ───────── 2026-12-07: YouTube replies (force-ssl only, same preview → send → recheck state machine) ─────────
const YT_CHANNEL='UC'+'q'.repeat(22),YT_VIDEO='dQw4w9WgXcQ',YT_TOP='UgxTOPLEVELid0001',YT_FORCE='https://www.googleapis.com/auth/youtube.force-ssl',YT_READ='https://www.googleapis.com/auth/youtube.readonly';
function youtubeReplies(t,{scope=YT_READ+' '+YT_FORCE}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-youtube-replies-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const member={id:'member',role:'member',active:true,teamId:'a'};store.put('users',member.id,member);
  const channel={id:'yt',platform:'youtube',externalId:YT_CHANNEL,handle:'@synk',displayName:'SYNK',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:3};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-google-secret',refreshToken:'synthetic-refresh',authType:'google-oauth',scope,expiresAt:'2026-12-07T01:00:00.000Z'};store.setSecret('channel:yt',credentials);
  const row={id:'inbox',channelId:'yt',revision:1,kind:'comment',source:'api:youtube',sourceAccountId:YT_CHANNEL,externalId:YT_TOP,nativePostId:YT_VIDEO,parentExternalId:null,text:'영상 잘 봤어요',author:'Viewer',url:'https://www.youtube.com/watch?v='+YT_VIDEO+'&lc='+YT_TOP,importedAt:'2026-12-07T00:00:00.000Z',replyDraft:'',status:'open',assigneeId:member.id,outboundSent:false};store.put('socialInbox',row.id,row);
  let at='2026-12-07T00:00:00.000Z',handler,replies=[],threadVideo=YT_VIDEO;const calls=[],violations=[];t.after(()=>assert.deepEqual(violations,[],'every YouTube call uses the Google API host and the channel Bearer token'));
  const comment=(id,author,text,extra={})=>({id,snippet:{videoId:YT_VIDEO,channelId:YT_CHANNEL,textDisplay:text,textOriginal:text,authorChannelId:{value:author},publishedAt:at,...extra}});
  const fetchImpl=async(url,init)=>{calls.push({url,init});const parsed=new URL(url);
    // Every YouTube call goes to Google's API host with the stored channel token as a Bearer header.
    // A failed assertion inside fetch could surface as a network error, so violations are also checked after the test.
    if(parsed.origin!=='https://www.googleapis.com'||init?.headers?.Authorization!=='Bearer synthetic-google-secret')violations.push(url);
    assert.equal(parsed.origin,'https://www.googleapis.com');assert.equal(init?.headers?.Authorization,'Bearer synthetic-google-secret');
    const special=await handler?.(parsed,init);if(special)return special;
    if(parsed.pathname==='/youtube/v3/channels')return json({items:[{id:YT_CHANNEL}]});
    // commentThreads.list(id) is how the original comment and its video are proved (comments.list omits videoId).
    if(parsed.pathname==='/youtube/v3/commentThreads'&&init.method==='GET'&&parsed.searchParams.get('id')===YT_TOP){const top=comment(YT_TOP,'UC'+'v'.repeat(22),row.text);delete top.snippet.videoId;return json({items:[{id:YT_TOP,snippet:{channelId:YT_CHANNEL,videoId:threadVideo,topLevelComment:top}}]});}
    if(parsed.pathname==='/youtube/v3/comments'&&init.method==='GET'&&parsed.searchParams.get('parentId')===YT_TOP)return json({items:replies});
    if(parsed.pathname==='/youtube/v3/comments'&&init.method==='POST'){const body=JSON.parse(init.body);const created=comment(YT_TOP+'.NEWreply0001',YT_CHANNEL,body.snippet.textOriginal,{parentId:body.snippet.parentId});replies=[...replies,created];return json(created);}
    throw Error('Unexpected fake endpoint '+parsed.pathname);};
  const service=createSocialReplies({store,fetchImpl,clock:()=>at});
  const preview=(message='고마워요!',extra={})=>service.preview(member,{inboxId:'inbox',revision:store.get('socialInbox','inbox').revision,text:message,...extra});
  const send=p=>service.send(member,{previewId:p.preview.id,confirmationToken:p.confirmationToken,idempotencyKey:p.idempotencyKey});
  return {store,member,channel,row,calls,service,preview,send,comment,setReplies:value=>{replies=value;},setThreadVideo:value=>{threadVideo=value;},setHandler:value=>{handler=value;},advance:ms=>{at=new Date(Date.parse(at)+ms).toISOString();}};
}

test('YouTube without force-ssl can neither read nor reply: no preview, no request, the missing scope is shown',async t=>{
  const f=youtubeReplies(t,{scope:YT_READ+' https://www.googleapis.com/auth/youtube.upload'});
  const item=f.service.workspace(f.member).items[0];assert.equal(item.canReply,false);assert.deepEqual(item.missingScopes,[YT_FORCE]);
  await assert.rejects(f.preview(),{code:'SCOPES_REQUIRED'});assert.equal(f.calls.length,0);
});

test('YouTube preview proves channel, comment and replies, then send posts one JSON reply with the exact parent',async t=>{
  const f=youtubeReplies(t);assert.equal(f.service.workspace(f.member).items[0].canReply,true);
  const p=await f.preview();assert.equal(p.preview.account.platform,'youtube');
  const reads=f.calls.map(c=>new URL(c.url));assert.equal(reads[0].pathname,'/youtube/v3/channels');assert.equal(reads[0].searchParams.get('mine'),'true');
  assert.ok(reads.some(u=>u.pathname==='/youtube/v3/commentThreads'&&u.searchParams.get('id')===YT_TOP&&u.searchParams.get('part')==='snippet'));assert.ok(reads.some(u=>u.searchParams.get('parentId')===YT_TOP));
  const result=await f.send(p);assert.equal(result.attempt.status,'sent');assert.equal(result.attempt.remoteReplyId,YT_TOP+'.NEWreply0001');
  const posts=f.calls.filter(c=>c.init.method==='POST');assert.equal(posts.length,1);const post=posts[0];
  assert.equal(new URL(post.url).pathname,'/youtube/v3/comments');assert.equal(new URL(post.url).searchParams.get('part'),'snippet');assert.equal(post.init.headers['Content-Type'],'application/json');assert.equal(post.init.redirect,'error');
  assert.deepEqual(JSON.parse(post.init.body),{snippet:{parentId:YT_TOP,textOriginal:'고마워요!'}});
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);
  // The same text cannot be sent twice; the next preview sees the own reply and asks for confirmation first.
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
});

test('YouTube own replies found before preview require explicit acknowledgment, like Meta',async t=>{
  const f=youtubeReplies(t);f.setReplies([f.comment(YT_TOP+'.OLDreply0001',YT_CHANNEL,'예전 답장',{parentId:YT_TOP})]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const row=f.store.get('socialInbox','inbox');assert.equal(row.externalReplyEvidence.source,'youtube-read');assert.deepEqual(row.externalReplyEvidence.replyIds,[YT_TOP+'.OLDreply0001']);
  const item=f.service.workspace(f.member).items[0];assert.equal(item.alreadyAnswered,true);
  const p=await f.preview('추가 답장',{observedReplyAcknowledgmentKey:item.observedReplyAcknowledgmentKey});assert.ok(p.confirmationToken);
});

test('YouTube unknown sends are settled by recheck after 10 minutes: own reply with the same text is sent, none is not posted',async t=>{
  const f=youtubeReplies(t);let fail=true;
  f.setHandler((url,init)=>init.method==='POST'&&fail?json({error:{code:503}},503):null);
  const first=await f.send(await f.preview());assert.equal(first.attempt.status,'unknown');
  await assert.rejects(f.service.recheck(f.member,{attemptId:first.attempt.id}),{code:'RECHECK_TOO_EARLY'});
  f.advance(11*60000);f.setReplies([f.comment(YT_TOP+'.LATEreply001',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'})]);
  const settled=await f.service.recheck(f.member,{attemptId:first.attempt.id});assert.equal(settled.attempt.status,'sent');assert.equal(settled.attempt.remoteReplyId,YT_TOP+'.LATEreply001');
  // A second unknown with no own reply on the platform becomes REPLY_NOT_POSTED.
  const g=youtubeReplies(t);g.setHandler((url,init)=>init.method==='POST'?json({error:{code:503}},503):null);
  const unknown=await g.send(await g.preview());g.advance(11*60000);
  const absent=await g.service.recheck(g.member,{attemptId:unknown.attempt.id});assert.equal(absent.attempt.status,'failed');assert.equal(absent.attempt.errorCode,'REPLY_NOT_POSTED');
});

test('YouTube writes stop at 30 a day per channel to protect upload quota',async t=>{
  const f=youtubeReplies(t);const now=Date.parse('2026-12-07T00:00:00.000Z');
  f.store.put('socialReplyYouTubeWrites','yt',{id:'yt',times:Array.from({length:30},(_,i)=>now-(i+1)*60*60000/2)});
  const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'YOUTUBE_DAILY_LIMIT');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
});

test('YouTube recheck never takes an own reply that existed before the send as proof of a failed attempt',async t=>{
  const f=youtubeReplies(t);const before=YT_TOP+'.EARLYreply01';
  f.setReplies([f.comment(before,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-06T23:58:00.000Z'})]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const key=f.service.workspace(f.member).items[0].observedReplyAcknowledgmentKey;
  f.setHandler((url,init)=>init.method==='POST'?json({error:{code:503}},503):null);
  const unknown=await f.send(await f.preview('고마워요!',{observedReplyAcknowledgmentKey:key}));assert.equal(unknown.attempt.status,'unknown');
  assert.deepEqual(f.store.get('socialReplyAttempts',unknown.attempt.id).priorOwnReplyIds,[before]);
  f.advance(11*60000);const checked=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});
  assert.equal(checked.attempt.status,'failed');assert.equal(checked.attempt.errorCode,'REPLY_NOT_POSTED');assert.notEqual(checked.attempt.remoteReplyId,before);
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

test('YouTube writes also stop at the shared project-wide 80 a day even when this channel has sent none',async t=>{
  const f=youtubeReplies(t);const now=Date.parse('2026-12-07T00:00:00.000Z'),times=Array.from({length:80},(_,i)=>now-(i+1)*60000);
  f.store.put('socialReplyYouTubeWrites','other-a',{id:'other-a',times:times.slice(0,30)});f.store.put('socialReplyYouTubeWrites','other-b',{id:'other-b',times:times.slice(30)});
  f.store.put('socialReplyYouTubeWrites','__global__',{id:'__global__',times});
  const blocked=await f.send(await f.preview());assert.equal(blocked.attempt.status,'failed');assert.equal(blocked.attempt.errorCode,'YOUTUBE_PROJECT_DAILY_LIMIT');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);assert.equal(f.store.get('socialReplyYouTubeWrites','yt'),null);
  // With one shared write left, a send succeeds and counts for both the channel and the project.
  f.store.put('socialReplyYouTubeWrites','__global__',{id:'__global__',times:times.slice(1)});
  const sent=await f.send(await f.preview('다시 고마워요!'));assert.equal(sent.attempt.status,'sent');
  assert.equal(f.store.get('socialReplyYouTubeWrites','yt').times.length,1);assert.equal(f.store.get('socialReplyYouTubeWrites','__global__').times.length,80);
});

// ───────── 2026-12-07 second review: YouTube reply proof, incomplete author lists, video proof and health ─────────
async function unknownYouTubeSend(f,message='고마워요!',extra={}){
  f.setHandler((url,init)=>init.method==='POST'?json({error:{code:503}},503):null);
  const unknown=await f.send(await f.preview(message,extra));assert.equal(unknown.attempt.status,'unknown');f.setHandler(null);return unknown;
}

test('YouTube reply-ID reconcile refuses an own reply that already existed before this send',async t=>{
  const f=youtubeReplies(t);const before=YT_TOP+'.EARLYreply02';
  f.setReplies([f.comment(before,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const key=f.service.workspace(f.member).items[0].observedReplyAcknowledgmentKey;
  const unknown=await unknownYouTubeSend(f,'고마워요!',{observedReplyAcknowledgmentKey:key});
  assert.deepEqual(f.store.get('socialReplyAttempts',unknown.attempt.id).priorOwnReplyIds,[before]);
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===before?json({items:[f.comment(before,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]}):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:before}),{code:'REPLY_PROOF_MISMATCH'});
  assert.equal(f.store.get('socialReplyAttempts',unknown.attempt.id).status,'unknown');assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

test('YouTube recheck stays unknown when a listed reply has no author channel id instead of declaring it not posted',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);
  const anonymous=f.comment(YT_TOP+'.NOAUTHOR0001',YT_CHANNEL,'고마워요!',{parentId:YT_TOP});delete anonymous.snippet.authorChannelId;
  const blank=f.comment(YT_TOP+'.BLANKauth001','','다른 답글',{parentId:YT_TOP});
  for(const reply of [anonymous,blank]){
    f.setReplies([reply]);
    await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_INCOMPLETE'});
    const attempt=f.store.get('socialReplyAttempts',unknown.attempt.id);assert.equal(attempt.status,'unknown');assert.notEqual(attempt.verifiedAbsent,true);
  }
  f.setReplies([]);const absent=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});assert.equal(absent.attempt.errorCode,'REPLY_NOT_POSTED');
});

test('YouTube reply proof compares only textOriginal, never falling back to textDisplay',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);const replyId=YT_TOP+'.DISPLAYonly1';
  f.setReplies([f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,textOriginal:'다른 원문',textDisplay:'고마워요!'})]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_AMBIGUOUS'});
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,textOriginal:'다른 원문',textDisplay:'고마워요!'})]}):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:replyId}),{code:'REPLY_PROOF_MISMATCH'});
  // textOriginal absent: the wording cannot be proven (textDisplay may show a video link as its title), so it is refused.
  const display=f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP});delete display.snippet.textOriginal;
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[display]}):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:replyId}),{code:'REPLY_PROOF_MISMATCH'});
  f.setHandler(null);f.setReplies([display]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_AMBIGUOUS'},'recheck never takes textDisplay as proof either');
  const attempt=f.store.get('socialReplyAttempts',unknown.attempt.id);assert.equal(attempt.status,'unknown');assert.equal(attempt.remoteReplyId??null,null);
  // The same reply with textOriginal proves it.
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]}):null);
  const sent=await f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:replyId});assert.equal(sent.attempt.status,'sent');
});

test('YouTube recheck skips an author-less reply published clearly before the attempt, but not one near or after it',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);
  const createdAt=Date.parse(f.store.get('socialReplyAttempts',unknown.attempt.id).createdAt);
  const anonymous=(id,publishedAt)=>{const reply=f.comment(YT_TOP+'.'+id,YT_CHANNEL,'예전 답글',{parentId:YT_TOP,publishedAt});delete reply.snippet.authorChannelId;return reply;};
  // Written just inside the 5-minute allowance: it could still be this attempt's reply, so the check stays incomplete.
  f.setReplies([anonymous('NEARauthor01',new Date(createdAt-4*60000).toISOString())]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_INCOMPLETE'});
  // An unknown publish time is not proof either.
  f.setReplies([anonymous('NOTIMEauth01','not a date')]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_INCOMPLETE'});
  // A day-old author-less reply cannot be this attempt's: the absence is proven.
  f.setReplies([anonymous('OLDauthor001',new Date(createdAt-86400000).toISOString())]);
  const absent=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});assert.equal(absent.attempt.status,'failed');assert.equal(absent.attempt.errorCode,'REPLY_NOT_POSTED');
});

test('YouTube preview proves the original comment video with commentThreads.list and refuses another or missing video',async t=>{
  for(const video of ['abcdefghijk',undefined]){
    const f=youtubeReplies(t);f.setThreadVideo(video);
    await assert.rejects(f.preview(),{code:'COMMENT_MISMATCH'});assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
  }
});

test('YouTube health is saved and shown as a YouTube check with the channel ID message',async t=>{
  const f=youtubeReplies(t);const before=f.service.health(f.member).channels.find(c=>c.channelId==='yt');assert.equal(before.provider,'youtube');
  const result=await f.service.checkHealth(f.member,{channelId:'yt'}),row=result.channels.find(c=>c.channelId==='yt');
  assert.equal(row.provider,'youtube');assert.equal(row.state,'connected');assert.equal(row.message,'YouTube API 응답과 채널 ID를 확인했어요.');
  const stored=f.store.get('socialNativeHealth','yt');assert.equal(stored.provider,'youtube');assert.equal(stored.message,'YouTube API 응답과 채널 ID를 확인했어요.');
});

// ───────── 2026-12-07 v3 review (GB1~GB5): incomplete reads keep proof, old author-less replies, twin replies, PT quota day ─────────
test('GB1: an incomplete reply read (a reply without author id) keeps the proven own reply, its child and the confirmation step',async t=>{
  const f=youtubeReplies(t);const own=YT_TOP+'.OWNproven001';
  f.setReplies([f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'})]);
  f.store.put('socialInbox','child',{id:'child',channelId:'yt',kind:'comment',source:'api:youtube',sourceAccountId:YT_CHANNEL,externalId:own,nativePostId:YT_VIDEO,parentExternalId:YT_TOP,text:'예전 답장',revision:1,metaAccountReply:{source:'youtube-read',connectionVersion:3,confirmed:true,hidden:false,deleted:false}});
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const proven=f.store.get('socialInbox','inbox'),completeAt=proven.metaReplyCompleteAt;assert.equal(proven.externalReplyEvidence.replyCount,1);assert.ok(completeAt);
  const key=f.service.workspace(f.member).items[0].observedReplyAcknowledgmentKey;assert.ok(key);
  f.advance(60000);const anonymous=f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'});delete anonymous.snippet.authorChannelId;f.setReplies([anonymous]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'},'the additional-reply confirmation still applies');
  const row=f.store.get('socialInbox','inbox');
  assert.equal(row.externalReplyEvidence.replyCount,1,'the proven reply is not erased');assert.deepEqual(row.externalReplyEvidence.replyIds,[own]);assert.deepEqual(row.metaReplyProofIds,[own]);
  assert.equal(row.externalReplyEvidence.complete,false);assert.equal(row.metaReplyCompleteAt,completeAt,'the last complete time stays');
  assert.equal(row.externalReplyEvidence.latestReplyExternalId,own);assert.equal(row.externalReplyEvidence.latestReplyAt,'2026-12-06T22:00:00.000Z');
  assert.equal(f.store.get('socialInbox','child').metaAccountReply.confirmed,true,'the child reply stays confirmed');
  const childState=inboxReplyState(f.store.get('socialInbox','child'),f.store.get('channels','yt'));assert.equal(childState.isAccountReply,true,'the child is still shown as the channel reply');assert.equal(childState.effectiveStatus,'answered');
  const views=new Map(f.service.workspace(f.member).items.map(item=>[item.inboxId,item]));assert.equal(views.get('child').isAccountReply,true);assert.equal(views.get('child').effectiveStatus,'answered');assert.equal(views.get('inbox').effectiveStatus,'answered','the original stays answered in the inbox view');
  assert.equal(views.get('inbox').observedReplyAcknowledgmentKey,key,'the same acknowledgment still opens the preview');
  assert.ok((await f.preview('추가 답장',{observedReplyAcknowledgmentKey:key})).confirmationToken);
});

test('GB2: a reply listed without an author id before the send is never taken as this attempt when its author id appears later',async t=>{
  const f=youtubeReplies(t);const old=YT_TOP+'.ANONold00001';
  const anonymous=f.comment(old,YT_CHANNEL,'고마워요!',{parentId:YT_TOP});delete anonymous.snippet.authorChannelId;f.setReplies([anonymous]);
  const unknown=await unknownYouTubeSend(f);
  assert.ok(f.store.get('socialReplyAttempts',unknown.attempt.id).priorOwnReplyIds.includes(old),'every listed reply id is recorded before the send');
  f.advance(11*60000);f.setReplies([f.comment(old,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]);
  const checked=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});
  assert.equal(checked.attempt.status,'failed');assert.equal(checked.attempt.errorCode,'REPLY_NOT_POSTED');assert.notEqual(checked.attempt.remoteReplyId,old);
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

test('GB3: two own replies with the same wording after the send stop the recheck instead of taking the first one',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);
  f.setReplies([f.comment(YT_TOP+'.TWINreply001',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'}),f.comment(YT_TOP+'.TWINreply002',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:03:00.000Z'})]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),error=>error.code==='RECHECK_AMBIGUOUS'&&error.message.includes('같은 문구의 답장이 여럿'));
  const attempt=f.store.get('socialReplyAttempts',unknown.attempt.id);assert.equal(attempt.status,'unknown');assert.equal(attempt.remoteReplyId??null,null);
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
  // The reply ID check still settles it.
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===YT_TOP+'.TWINreply002'?json({items:[f.comment(YT_TOP+'.TWINreply002',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:03:00.000Z'})]}):null);
  const sent=await f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:YT_TOP+'.TWINreply002'});assert.equal(sent.attempt.status,'sent');
});

test('GB4: YouTube daily reply limits follow the Pacific calendar day, across midnight and the 25-hour daylight-saving day',async t=>{
  const project=(f,times)=>f.store.put('socialReplyYouTubeWrites','__global__',{id:'__global__',times});
  const longToken=f=>f.store.setSecret('channel:yt',{...f.store.secret('channel:yt'),expiresAt:'2027-12-31T00:00:00.000Z'});
  // 80 writes at 23:59 PST; at 00:01 PST the next day the quota has reset.
  const midnight=youtubeReplies(t);longToken(midnight);midnight.advance(Date.parse('2026-12-07T08:01:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));
  project(midnight,Array.from({length:80},()=>Date.parse('2026-12-07T07:59:00.000Z')));
  const fresh=await midnight.send(await midnight.preview());assert.equal(fresh.attempt.status,'sent','a new Pacific day allows the send');
  assert.equal(midnight.store.get('socialReplyYouTubeWrites','__global__').times.length,1,'only the new day is kept');
  // 2026-11-01 is 25 hours long in Los Angeles: 80 writes at 00:30 PDT still count at 23:40 PST, 24h10m later.
  const dst=youtubeReplies(t);dst.advance(Date.parse('2026-11-02T07:40:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));
  project(dst,Array.from({length:80},()=>Date.parse('2026-11-01T07:30:00.000Z')));
  const blocked=await dst.send(await dst.preview());assert.equal(blocked.attempt.status,'failed');assert.equal(blocked.attempt.errorCode,'YOUTUBE_PROJECT_DAILY_LIMIT','the 81st write of the same Pacific day is refused');
  assert.equal(dst.calls.filter(c=>c.init.method==='POST').length,0);
  // The per-channel 30 follows the same day boundary.
  const channel=youtubeReplies(t);longToken(channel);channel.advance(Date.parse('2026-12-07T08:01:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));
  channel.store.put('socialReplyYouTubeWrites','yt',{id:'yt',times:Array.from({length:30},()=>Date.parse('2026-12-07T07:59:00.000Z'))});
  assert.equal((await channel.send(await channel.preview())).attempt.status,'sent');
});

test('GB5: a YouTube thread that takes no reply (canReply false) is refused at preview and never posted',async t=>{
  const f=youtubeReplies(t);
  f.setHandler((url,init)=>{
    if(url.pathname!=='/youtube/v3/commentThreads'||init.method!=='GET')return null;
    const top=f.comment(YT_TOP,'UC'+'v'.repeat(22),'영상 잘 봤어요');delete top.snippet.videoId;
    return json({items:[{id:YT_TOP,snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,canReply:false,topLevelComment:top}}]});});
  await assert.rejects(f.preview(),error=>error.code==='COMMENT_UNAVAILABLE'&&error.message==='이 YouTube 댓글에는 답장할 수 없어요.');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
});

// ───────── 2026-12-07 v3-r1 review (GA1, GA3~GA5, GA8, GA9): closed threads, reconnects, held replies, page overlap, prior ids, author-less twins ─────────
const closedThread=f=>(url,init)=>{
  if(url.pathname!=='/youtube/v3/commentThreads'||init.method!=='GET')return null;
  const top=f.comment(YT_TOP,'UC'+'v'.repeat(22),'영상 잘 봤어요');delete top.snippet.videoId;
  return json({items:[{id:YT_TOP,snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,canReply:false,topLevelComment:top}}]});
};
const anonymousReply=(f,id,text,extra={})=>{const reply=f.comment(id,YT_CHANNEL,text,{parentId:YT_TOP,...extra});delete reply.snippet.authorChannelId;return reply;};

test('GA1 (v3-r1): a thread closed to replies (canReply false) after an unknown send still lets recheck and reconcile settle it, while preview stays blocked',async t=>{
  const replyId=YT_TOP+'.CLOSEDreply1';
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);
  f.setReplies([f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'})]);f.setHandler(closedThread(f));
  const settled=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});
  assert.equal(settled.attempt.status,'sent');assert.equal(settled.attempt.remoteReplyId,replyId);assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);
  await assert.rejects(f.preview('새 답장'),error=>error.code==='COMMENT_UNAVAILABLE'&&error.message==='이 YouTube 댓글에는 답장할 수 없어요.','a new preview is still refused');
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1,'only the original unknown POST');
  const g=youtubeReplies(t);const pending=await unknownYouTubeSend(g),close=closedThread(g);
  g.setHandler((url,init)=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[g.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]}):close(url,init));
  const reconciled=await g.service.reconcile(g.member,{attemptId:pending.attempt.id,remoteReplyId:replyId});
  assert.equal(reconciled.attempt.status,'sent');assert.equal(reconciled.attempt.remoteReplyId,replyId);
  await assert.rejects(g.preview('새 답장'),{code:'COMMENT_UNAVAILABLE'});assert.equal(g.calls.filter(c=>c.init.method==='POST').length,1);
});

test('GA3 (v3-r1): proof ids from connection version 3 never come back as version 4 evidence on an incomplete read',async t=>{
  const f=youtubeReplies(t);const old=YT_TOP+'.V3reply00001';
  f.setReplies([f.comment(old,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'})]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  assert.deepEqual(f.store.get('socialInbox','inbox').metaReplyProofIds,[old]);
  // The proven reply is deleted on YouTube and the channel is reconnected (version 4); the next read has an author-less reply.
  f.store.put('channels','yt',{...f.store.get('channels','yt'),connectionVersion:4});f.advance(60000);
  f.setReplies([anonymousReply(f,YT_TOP+'.ANONv4000001','다른 답글')]);
  await f.preview().catch(()=>{});
  const row=f.store.get('socialInbox','inbox');
  assert.equal(row.externalReplyEvidence.connectionVersion,4);assert.equal(row.externalReplyEvidence.complete,false);
  assert.deepEqual(row.metaReplyProofIds,[],'the version 3 id is not merged into version 4 proof');
  assert.equal(row.externalReplyEvidence.replyCount,0);assert.deepEqual(row.externalReplyEvidence.replyIds,[]);assert.equal(row.externalReplyEvidence.latestReplyExternalId,null);
});

test('GA4 (v3-r1): a proven own reply now held for review is dropped from proof and its child is hidden even on an incomplete read',async t=>{
  const f=youtubeReplies(t);const own=YT_TOP+'.OWNheld00001';
  f.setReplies([f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'})]);
  f.store.put('socialInbox','child',{id:'child',channelId:'yt',kind:'comment',source:'api:youtube',sourceAccountId:YT_CHANNEL,externalId:own,nativePostId:YT_VIDEO,parentExternalId:YT_TOP,text:'예전 답장',revision:1,metaAccountReply:{source:'youtube-read',connectionVersion:3,confirmed:true,hidden:false,deleted:false}});
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence.replyCount,1);
  f.advance(60000);
  f.setReplies([f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z',moderationStatus:'heldForReview'}),anonymousReply(f,YT_TOP+'.ANONheld0001','다른 답글')]);
  await f.preview().catch(()=>{});
  const row=f.store.get('socialInbox','inbox'),child=f.store.get('socialInbox','child');
  assert.equal(row.externalReplyEvidence.complete,false);assert.equal(row.externalReplyEvidence.replyCount,0,'the held reply is not a public answer');
  assert.deepEqual(row.metaReplyProofIds,[]);assert.equal(row.externalReplyEvidence.latestReplyExternalId,null);
  assert.equal(child.metaAccountReply.confirmed,false);assert.equal(child.metaAccountReply.hidden,true);
});

test('GA5 (v3-r1): the same matching reply id returned on two overlapping pages counts once and settles the recheck as sent',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);const replyId=YT_TOP+'.OVERLAP00001';
  const match=f.comment(replyId,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'});
  // GA6 (r2): the matching reply is listed on page 1 and again on page 2, so the read must cross the page boundary (nextPageToken)
  // and count the same id once across the two pages.
  const viewer=f.comment(YT_TOP+'.VIEWERreply1','UC'+'v'.repeat(22),'좋아요',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:10.000Z'}),pages=[];
  f.setHandler((url,init)=>{if(url.pathname!=='/youtube/v3/comments'||init.method!=='GET'||url.searchParams.get('parentId')!==YT_TOP)return null;pages.push(url.searchParams.get('pageToken'));return json(url.searchParams.get('pageToken')==='page-2'?{items:[match]}:{items:[viewer,match],nextPageToken:'page-2'});});
  const settled=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});assert.deepEqual(pages,[null,'page-2'],'the second page is read');
  assert.equal(f.calls.filter(c=>c.url.includes('/comments')&&c.url.includes('pageToken=page-2')).length,1,'page 2 is requested exactly once');
  assert.equal(settled.attempt.status,'sent');assert.equal(settled.attempt.remoteReplyId,replyId);
});

test('GA8 (v3-r1): 500 deleted own-reply rows sorting first never push a just-listed author-less reply out of priorOwnReplyIds',async t=>{
  const f=youtubeReplies(t);const listed=YT_TOP+'.ZZanon000001';
  for(let n=0;n<500;n++){const id=YT_TOP+'.AAdel'+String(n).padStart(6,'0');f.store.put('socialInbox','deleted-'+n,{id:'deleted-'+n,channelId:'yt',kind:'comment',source:'api:youtube',sourceAccountId:YT_CHANNEL,externalId:id,nativePostId:YT_VIDEO,parentExternalId:YT_TOP,text:'지운 답장',revision:2,metaAccountReply:{source:'youtube-read',connectionVersion:3,confirmed:false,hidden:false,deleted:true}});}
  f.setReplies([anonymousReply(f,listed,'고마워요!')]);
  const unknown=await unknownYouTubeSend(f),prior=f.store.get('socialReplyAttempts',unknown.attempt.id).priorOwnReplyIds;
  assert.ok(prior.includes(listed),'the reply listed right before the send keeps its place');assert.ok(prior.length<=500);
  assert.ok(!prior.some(id=>id.includes('.AAdel')),'deleted own-reply rows take no slot');
  f.advance(11*60000);f.setReplies([f.comment(listed,YT_CHANNEL,'고마워요!',{parentId:YT_TOP})]);
  const checked=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});
  assert.equal(checked.attempt.status,'failed');assert.equal(checked.attempt.errorCode,'REPLY_NOT_POSTED');assert.notEqual(checked.attempt.remoteReplyId,listed);
});

test('GA9 (v3-r1): one readable same-text reply next to an author-less reply after the send stops the recheck as ambiguous',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f);f.advance(11*60000);
  f.setReplies([f.comment(YT_TOP+'.MANUALreply1',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:02:00.000Z'}),anonymousReply(f,YT_TOP+'.ANONauto0001','고마워요!',{publishedAt:'2026-12-07T00:00:30.000Z'})]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),error=>error.code==='RECHECK_AMBIGUOUS'&&error.message.includes('작성 채널을 확인할 수 없는 답글이 함께 있어'));
  const attempt=f.store.get('socialReplyAttempts',unknown.attempt.id);assert.equal(attempt.status,'unknown');assert.equal(attempt.remoteReplyId??null,null);
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

// ───────── 2026-12-07 GPT 6.2 cross review (GB1~GB7) ─────────
const longYouTubeToken=f=>f.store.setSecret('channel:yt',{...f.store.secret('channel:yt'),expiresAt:'2027-12-31T00:00:00.000Z'});
const ownChild=(f,own)=>f.store.put('socialInbox','child',{id:'child',channelId:'yt',kind:'comment',source:'api:youtube',sourceAccountId:YT_CHANNEL,externalId:own,nativePostId:YT_VIDEO,parentExternalId:YT_TOP,text:'예전 답장',revision:1,metaAccountReply:{source:'youtube-read',connectionVersion:3,confirmed:true,hidden:false,deleted:false}});
test('GPT-GB1: an own reply after the send without textOriginal next to a readable same-text reply stops the recheck as ambiguous',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f,'고마워요!');f.advance(11*60000);
  const unreadable=f.comment(YT_TOP+'.AUTOnoText01',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'});delete unreadable.snippet.textOriginal;
  f.setReplies([unreadable,f.comment(YT_TOP+'.MANUALtext01',YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:02:00.000Z'})]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_AMBIGUOUS'});
  const attempt=f.store.get('socialReplyAttempts',unknown.attempt.id);assert.equal(attempt.status,'unknown');assert.equal(attempt.remoteReplyId??null,null);assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});
test('GPT-GB2: a YouTube reply whose textOriginal differs only by trailing whitespace is not this attempt on reconcile or recheck',async t=>{
  const f=youtubeReplies(t);const unknown=await unknownYouTubeSend(f,'확인했어요.');f.advance(11*60000);const replyId=YT_TOP+'.SPACEreply01';
  assert.equal(f.store.get('socialReplyAttempts',unknown.attempt.id).text,'확인했어요.');
  const spaced=()=>f.comment(replyId,YT_CHANNEL,'확인했어요. ',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'});
  f.setReplies([spaced()]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:unknown.attempt.id}),{code:'RECHECK_AMBIGUOUS'});
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[spaced()]}):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:replyId}),{code:'REPLY_PROOF_MISMATCH'});
  assert.equal(f.store.get('socialReplyAttempts',unknown.attempt.id).status,'unknown');
  // The exact text still proves it.
  f.setHandler(url=>url.pathname==='/youtube/v3/comments'&&url.searchParams.get('id')===replyId?json({items:[f.comment(replyId,YT_CHANNEL,'확인했어요.',{parentId:YT_TOP})]}):null);
  assert.equal((await f.service.reconcile(f.member,{attemptId:unknown.attempt.id,remoteReplyId:replyId})).attempt.status,'sent');
});
test('GPT-GB3: a prior own reply that loses its author id on recheck does not block an exactly matched new reply',async t=>{
  const f=youtubeReplies(t);const before=YT_TOP+'.PRIORreply01',fresh=YT_TOP+'.FRESHreply01';
  f.setReplies([f.comment(before,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T23:58:00.000Z'})]);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  const key=f.service.workspace(f.member).items[0].observedReplyAcknowledgmentKey;
  const unknown=await unknownYouTubeSend(f,'고마워요!',{observedReplyAcknowledgmentKey:key});
  assert.ok(f.store.get('socialReplyAttempts',unknown.attempt.id).priorOwnReplyIds.includes(before));
  f.advance(11*60000);
  f.setReplies([anonymousReply(f,before,'예전 답장',{publishedAt:'2026-12-06T23:58:00.000Z'}),f.comment(fresh,YT_CHANNEL,'고마워요!',{parentId:YT_TOP,publishedAt:'2026-12-07T00:00:30.000Z'})]);
  const settled=await f.service.recheck(f.member,{attemptId:unknown.attempt.id});
  assert.equal(settled.attempt.status,'sent');assert.equal(settled.attempt.remoteReplyId,fresh);
});
test('GPT-GB4: a fully listed reply page with only an author-less reply drops a deleted own reply, but keeps one still listed',async t=>{
  const f=youtubeReplies(t);const own=YT_TOP+'.OWNgone00001',other=YT_TOP+'.ANONother001';
  f.setReplies([f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'})]);ownChild(f,own);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});assert.deepEqual(f.store.get('socialInbox','inbox').metaReplyProofIds,[own]);
  // The own reply is deleted on YouTube; only another (author-less) reply is left on the one full page.
  f.advance(60000);f.setReplies([anonymousReply(f,other,'다른 답글')]);
  await f.preview().catch(()=>{});
  const row=f.store.get('socialInbox','inbox'),child=f.store.get('socialInbox','child');
  assert.equal(row.externalReplyEvidence.complete,false);assert.equal(row.externalReplyEvidence.replyCount,0,'the deleted reply is no longer proof');
  assert.deepEqual(row.metaReplyProofIds,[]);assert.equal(row.externalReplyEvidence.latestReplyExternalId,null);
  assert.equal(child.metaAccountReply.confirmed,false);assert.equal(child.metaAccountReply.deleted,true);
  assert.equal(inboxReplyState(child,f.store.get('channels','yt')).isAccountReply,false);
  // Converse: the author-less reply is the own reply itself, still listed, so its proof stays.
  const g=youtubeReplies(t);g.setReplies([g.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'})]);ownChild(g,own);
  await assert.rejects(g.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});g.advance(60000);
  g.setReplies([anonymousReply(g,own,'예전 답장',{publishedAt:'2026-12-06T22:00:00.000Z'})]);await g.preview().catch(()=>{});
  assert.deepEqual(g.store.get('socialInbox','inbox').metaReplyProofIds,[own]);assert.equal(g.store.get('socialInbox','child').metaAccountReply.confirmed,true);assert.notEqual(g.store.get('socialInbox','child').metaAccountReply.deleted,true);
});
test('GA4 (r2): an own reply marked deleted after a full listing comes back as public and its child is restored (deleted false)',async t=>{
  const f=youtubeReplies(t);const own=YT_TOP+'.OWNback00001',other=YT_TOP+'.ANONback0001',reply=()=>f.comment(own,YT_CHANNEL,'예전 답장',{parentId:YT_TOP,publishedAt:'2026-12-06T22:00:00.000Z'});
  f.setReplies([reply()]);ownChild(f,own);
  await assert.rejects(f.preview(),{code:'EXISTING_REPLY_REQUIRES_CONFIRMATION'});
  f.advance(60000);f.setReplies([anonymousReply(f,other,'다른 답글')]);await f.preview().catch(()=>{});
  assert.equal(f.store.get('socialInbox','child').metaAccountReply.deleted,true,'missing from the full list: marked deleted');
  // The same reply id is listed again as a public channel reply.
  f.advance(60000);f.setReplies([reply()]);await f.preview().catch(()=>{});
  const child=f.store.get('socialInbox','child');
  assert.equal(child.metaAccountReply.confirmed,true);assert.equal(child.metaAccountReply.deleted,false);
  assert.equal(inboxReplyState(child,f.store.get('channels','yt')).isAccountReply,true);
});
test('GPT-GB5: a YouTube daily quota error at 23:30 PST waits only until 00:05 PT, not 05:30',async t=>{
  const quota=(f,reason)=>f.setHandler(url=>url.pathname==='/youtube/v3/commentThreads'?json({error:{code:403,errors:[{reason}]}},403):null);
  const f=youtubeReplies(t);longYouTubeToken(f);f.advance(Date.parse('2026-12-08T07:30:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));quota(f,'dailyLimitExceeded');
  await assert.rejects(f.preview(),{code:'META_RATE_LIMIT'});
  const target=Date.parse('2026-12-08T08:05:00.000Z');
  assert.equal(f.store.get('socialInboxRequests','yt').retryAt,target,'reads wait for the Pacific midnight reset plus 5 minutes');
  assert.equal(f.store.get('socialReplyRequests','yt').retryAt,target,'writes wait for the same reset');
  // Daylight time (PDT, UTC-7) resets at 07:00Z: 22:00 PDT waits until 00:05 PDT.
  const g=youtubeReplies(t);longYouTubeToken(g);g.advance(Date.parse('2026-07-08T05:00:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));quota(g,'quotaExceeded');
  await assert.rejects(g.preview(),{code:'META_RATE_LIMIT'});assert.equal(g.store.get('socialInboxRequests','yt').retryAt,Date.parse('2026-07-08T07:05:00.000Z'));
  // Right after the reset (01:00 PST) the wait never exceeds 6 hours.
  const h=youtubeReplies(t);longYouTubeToken(h);h.advance(Date.parse('2026-12-08T09:00:00.000Z')-Date.parse('2026-12-07T00:00:00.000Z'));quota(h,'dailyLimitExceeded');
  await assert.rejects(h.preview(),{code:'META_RATE_LIMIT'});assert.equal(h.store.get('socialInboxRequests','yt').retryAt,Date.parse('2026-12-08T15:00:00.000Z'));
});
test('GPT-GB6: a top-level comment with 205 replies (100 + 100 + 5) is read to the end at preview',async t=>{
  const f=youtubeReplies(t);const all=Array.from({length:205},(_,n)=>f.comment(YT_TOP+'.VIEW'+String(n).padStart(8,'0'),'UC'+'v'.repeat(22),'답글 '+n,{parentId:YT_TOP})),sizes=[];
  f.setHandler((url,init)=>{if(url.pathname!=='/youtube/v3/comments'||init.method!=='GET'||url.searchParams.get('parentId')!==YT_TOP)return null;sizes.push(url.searchParams.get('maxResults'));const page=Number(url.searchParams.get('pageToken')?.slice(5)||0),items=all.slice(page*100,page*100+100);return json(page<2?{items,nextPageToken:'page-'+(page+1)}:{items});});
  const p=await f.preview();assert.ok(p.confirmationToken);assert.deepEqual(sizes,['100','100','100']);
  const row=f.store.get('socialInbox','inbox');assert.equal(row.externalReplyEvidence.complete,true);assert.equal(row.externalReplyEvidence.replyCount,0);
});
test('GPT-GB7: a collected row whose thread id differs from its top-level comment id still passes preview',async t=>{
  const f=youtubeReplies(t);
  f.setHandler((url,init)=>{if(url.pathname!=='/youtube/v3/commentThreads'||init.method!=='GET')return null;assert.equal(url.searchParams.get('id'),YT_TOP);const top=f.comment(YT_TOP,'UC'+'v'.repeat(22),'영상 잘 봤어요');delete top.snippet.videoId;return json({items:[{id:'UgzTHREADother01',snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,topLevelComment:top}}]});});
  const p=await f.preview();assert.ok(p.confirmationToken);assert.equal(p.preview.comment.id,YT_TOP);
  // The top-level comment itself must still be the collected one.
  f.setHandler((url,init)=>{if(url.pathname!=='/youtube/v3/commentThreads'||init.method!=='GET')return null;const top=f.comment('UgzOTHERcomment1','UC'+'v'.repeat(22),'영상 잘 봤어요');delete top.snippet.videoId;return json({items:[{id:YT_TOP,snippet:{channelId:YT_CHANNEL,videoId:YT_VIDEO,topLevelComment:top}}]});});
  await assert.rejects(f.preview(),{code:'COMMENT_UNAVAILABLE'});
});

// HTTP contract of reply/quick and moderation/delete (self-contained in the company release candidate, with optional tools/ client check in the monorepo).
// 포트를 열 수 없는 워커에서도 같은 HTTP 서버의 요청 파싱, 라우팅, 직렬화까지 확인한다.
async function inMemoryHttp(server){
  const {duplexPair}=await import('node:stream'),{request}=await import('node:http');
  return (url,{method,headers,body,signal})=>new Promise((resolve,reject)=>{
    const [client,peer]=duplexPair();
    server.emit('connection',peer);
    const req=request(url,{method,headers:{...headers,connection:'close'},signal,createConnection:()=>client},res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk)).on('error',reject);
      res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
    });
    req.on('error',reject).end(body);
  });
}
async function httpFixture(t,handler,inMemory=false){
  const {createCompanyApp}=await import('./server.mjs'),{createRequire}=await import('node:module');
  let workspace=null;try{workspace=createRequire(import.meta.url)('../../../../../tools/sns댓글소통/lib/워크스페이스.js');}catch{}
  const directory=mkdtempSync(join(tmpdir(),'synk-social-replies-http-')),calls=[];let at='2026-10-13T00:00:00.000Z';
  const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
  const metaFetch=async(url,init)=>{const parsed=new URL(url),path=parsed.pathname.split('/').slice(2).join('/');calls.push(init.method+' '+path);const special=await handler(path,init,parsed,{advance:ms=>at=new Date(Date.parse(at)+ms).toISOString()});if(special)return special;
    if(path==='me')return response({id:'100',username:'fixture'});if(path==='200')return response({id:'200',owner:{id:'100'}});
    if(/^30\d$/.test(path)&&init.method==='GET')return response({id:path,text:'원댓글 '+path,media:{id:'200'},from:{id:'900'},username:'reader'});
    if(/^30\d\/replies$/.test(path)&&init.method==='GET')return response({data:[]});
    if(/^30\d\/replies$/.test(path)&&init.method==='POST')return response({id:'401'});
    throw Error('Unexpected fake Meta endpoint '+init.method+' '+path);};
  const app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,origin:'http://127.0.0.1:4191',schedule:false,metaConnectionFetch:metaFetch,socialInboxOptions:{fetchImpl:metaFetch},socialReplyOptions:{fetchImpl:metaFetch},clock:()=>at,synkIdentityConfig:null,teachingConfig:null,synkCustomerIdentityConfig:null,workNotificationsEnabled:false,webPushEnabled:false,messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})}});
  t.after(async()=>{await app.stop();rmSync(directory,{recursive:true,force:true});});
  const writer=app.store.createUser({email:'writer@replies.test',name:'합성 작성자',role:'member',teamId:'a'});
  app.store.put('channels','ig',{id:'ig',displayName:'합성 계정',platform:'instagram',handle:'fixture',externalId:'100',connectionVersion:1,ownerIds:[writer.id],teamId:'a',active:true});
  app.store.setSecret('channel:ig',{accessToken:'synthetic-http-meta-token',expiresAt:'2099-01-01T00:00:00.000Z',authType:'instagram-login',apiVersion:'v26.0',scope:'instagram_business_basic instagram_business_manage_comments'});
  for(const id of ['301','302','303','304'])app.store.put('socialInbox','inbox-'+id,{id:'inbox-'+id,channelId:'ig',revision:1,kind:'comment',source:'api:instagram',sourceAccountId:'100',externalId:id,nativePostId:'200',text:'원댓글 '+id,author:'reader',url:'https://www.instagram.com/p/HTTP/',importedAt:'2026-10-13T00:00:00Z',updatedAt:'2026-10-13T00:00:00Z',outboundSent:false});
  const token=app.store.mint('session',writer.id,{csrfToken:'http-csrf'},60);
  if(!inMemory){
    try{await app.start();}
    catch(error){
      if(error.code!=='EPERM'||error.syscall!=='listen')throw error;
      return httpFixture(t,handler,true);
    }
  }
  const base=inMemory?app.origin:'http://127.0.0.1:'+app.server.address().port;
  const fetchImpl=inMemory?await inMemoryHttp(app.server):globalThis.fetch;
  const headers=(extra={})=>({cookie:'synk_company_session='+token,'x-csrf-token':'http-csrf',origin:app.origin,...extra});
  const post=(path,body)=>fetchImpl(base+path,{method:'POST',headers:headers({'content-type':'application/json'}),body:JSON.stringify(body)});
  const postJson=async(path,body)=>{const res=await post(path,body);return {status:res.status,body:await res.json()};};
  const client=workspace?Object.assign(new workspace.WorkspaceClient({origin:app.origin,base,fetchImpl}),{cookie:'synk_company_session='+token,csrf:'http-csrf'}):{base,headers};
  return {app,calls,client,workspace,base,headers,fetchImpl,postJson,row:id=>({id:'inbox-'+id,revision:app.store.get('socialInbox','inbox-'+id).revision}),posts:()=>calls.filter(c=>c.startsWith('POST')).length,advance:ms=>at=new Date(Date.parse(at)+ms).toISOString()};
}

test('GB7 HTTP reply/quick: a pre-send SNS 503 answers 502 with code and preAttempt, and the client records failed instead of unknown',async t=>{
  let mode='get';const f=await httpFixture(t,(path,init)=>mode==='get'&&path==='301'&&init.method==='GET'||mode==='post'&&init.method==='POST'?new Response('{"error":{"message":"down"}}',{status:503,headers:{'Content-Type':'application/json'}}):null);
  const raw=await f.postJson('/api/social/inbox/reply/quick',{inboxId:'inbox-301',revision:1,text:'답장',idempotencyKey:'raw-1'});
  assert.equal(raw.status,502);assert.equal(raw.body.code,'META_UNAVAILABLE');assert.equal(raw.body.preAttempt,true);assert.ok(raw.body.error);
  if(f.workspace){
    const result=await f.workspace.sendReplySafely(f.client,f.row('301'),'답장');
    assert.equal(result.outcome,'failed');assert.equal(result.preAttempt,true);assert.equal(result.errorCode,'META_UNAVAILABLE');assert.equal(result.httpStatus,502);
  }
  assert.equal(f.posts(),0);assert.equal(f.app.store.all('socialReplyAttempts').length,0,'no attempt exists, so there is nothing for recheck to miss');
  // A POST that answered 503 may have reached the platform: 200 unknown attempt, and recheck finds it.
  mode='post';
  let attemptId;
  if(f.workspace){
    const unknown=await f.workspace.sendReplySafely(f.client,f.row('302'),'답장');assert.equal(unknown.outcome,'unknown');attemptId=unknown.attemptId;
  }else{
    const res=await f.postJson('/api/social/inbox/reply/quick',{inboxId:'inbox-302',revision:1,text:'답장',idempotencyKey:'post-503-1'});
    assert.equal(res.status,200);assert.equal(res.body.attempt.status,'unknown');attemptId=res.body.attempt.id;
  }
  assert.ok(attemptId);assert.equal(f.app.store.get('socialReplyAttempts',attemptId).status,'unknown');assert.equal(f.posts(),1);
  mode=null;f.advance(11*60000);
  const checked=await f.postJson('/api/social/inbox/reply/recheck',{attemptId});
  assert.equal(checked.status,200);assert.equal(checked.body.attempt.id,attemptId);assert.equal(checked.body.attempt.status,'failed');assert.equal(checked.body.attempt.errorCode,'REPLY_NOT_POSTED');
});

test('GC6 HTTP reply/quick: a deadline passed during verification answers 409 REPLY_WINDOW_EXPIRED and the client holds it as older_than_window',async t=>{
  const f=await httpFixture(t,(path,init,url,{advance})=>{if(path==='301'&&init.method==='GET')advance(2000);return null;});
  const deadlineAt=new Date(Date.parse('2026-10-13T00:00:00.000Z')+1000).toISOString();
  if(f.workspace){
    let before=0;
    const result=await f.workspace.sendReplySafely(f.client,f.row('301'),'답장',{deadlineAt,onBeforeSend:async()=>{before++;return null;}});
    assert.deepEqual(result,{outcome:'not_sent',reason:'older_than_window'});assert.equal(before,1);assert.equal(f.posts(),0);assert.equal(f.app.store.all('socialReplyAttempts').length,0);
  }
  const raw=await f.postJson('/api/social/inbox/reply/quick',{inboxId:'inbox-301',revision:1,text:'답장',deadlineAt});
  assert.equal(raw.status,409);assert.equal(raw.body.code,'REPLY_WINDOW_EXPIRED');assert.equal(raw.body.error,'허용된 답장 시간 창이 지나 답장을 보내지 않았어요.');assert.equal(raw.body.preAttempt,true);assert.equal(f.posts(),0);assert.equal(f.app.store.all('socialReplyAttempts').length,0);
});

test('GB1 HTTP moderation/delete keeps the REPLY_HISTORY_INCOMPLETE code in the 409 body',async t=>{
  const f=await httpFixture(t,(path,init)=>{
    if(path==='303'&&init.method==='GET')return new Response(JSON.stringify({id:'303',text:'원댓글 303',media:{id:'200'},from:{id:'900'},username:'reader',replies:{data:[],paging:{next:'https://graph.instagram.com/more'}}}),{status:200,headers:{'Content-Type':'application/json'}});
    if(path==='303/replies'&&init.method==='GET')return new Response(JSON.stringify({data:[],paging:{next:'https://graph.instagram.com/more'}}),{status:200,headers:{'Content-Type':'application/json'}});
    return null;});
  const res=await f.postJson('/api/social/inbox/moderation/delete',{inboxId:'inbox-303',revision:1,reason:'광고'});
  assert.equal(res.status,409);assert.equal(res.body.code,'REPLY_HISTORY_INCOMPLETE');assert.equal(f.calls.filter(c=>c.startsWith('DELETE')).length,0);
});

// ───────── Threads (graph.threads.net v1.0): two-step container publish, write-ahead creationId, container recheck ─────────
const TH_ID='17841400000000001',TH_SCOPES='threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish';
function threadsReplies(t,{credentials:extra={}}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-threads-replies-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
  const admin={id:'admin',role:'admin',active:true},member={id:'member',role:'member',active:true,teamId:'a'};for(const user of [admin,member])store.put('users',user.id,user);
  const channel={id:'th',platform:'threads',externalId:TH_ID,handle:'synk',displayName:'SYNK',ownerIds:[member.id],teamId:'a',active:true,connectionVersion:1};store.put('channels',channel.id,channel);
  const credentials={accessToken:'synthetic-threads-secret',authType:'threads-login',apiVersion:'v1.0',expiresAt:'2026-12-31T00:00:00.000Z',scope:TH_SCOPES,capabilityVerification:{comments:{verifiedAt:'2026-12-01T00:00:00.000Z',method:'threads-replies-probe',verifiedRead:true,writeStatus:'verified'}},...extra};store.setSecret('channel:th',credentials);
  const row={id:'inbox',channelId:'th',revision:1,kind:'comment',source:'api:threads',sourceAccountId:TH_ID,externalId:'501',nativePostId:'401',parentExternalId:null,text:'질문입니다',author:'reader',url:'https://www.threads.net/@reader/post/BBB',importedAt:'2026-12-07T00:00:00.000Z',replyDraft:'',status:'open',assigneeId:member.id,outboundSent:false,hidden:false};store.put('socialInbox',row.id,row);
  let at='2026-12-07T00:00:00.000Z',handler,commentReplies=[],accountReplies=[],containerStatus='FINISHED';const calls=[];
  const fetchImpl=async(url,init)=>{
    const parsed=new URL(url),path=parsed.pathname.replace(/^\/v1\.0\//,'');calls.push({url:parsed,init,path,body:init.body?new URLSearchParams(init.body):null});
    // GA1 (R2): like Meta, GET /{user-id}/replies refuses hide_status with 400 / code 100.
    if(path===TH_ID+'/replies'&&(parsed.searchParams.get('fields')||'').split(',').includes('hide_status'))return json({error:{code:100,message:'Tried accessing nonexisting field (hide_status)'}},400);
    const special=await handler?.(path,parsed,init);if(special)return special;
    if(path==='me')return json({id:TH_ID,username:'synk'});
    if(path==='501')return json({id:'501',text:'질문입니다',username:'reader',hide_status:'NOT_HUSHED',is_reply:true,replied_to:{id:'401'},root_post:{id:'401'}});
    if(path==='401')return json({id:'401',username:'Synk',is_reply:false});
    if(path==='501/replies')return json({data:commentReplies});
    if(path===TH_ID+'/replies')return json({data:accountReplies});
    if(init.method==='POST'&&path===TH_ID+'/threads')return json({id:'901'});
    if(init.method==='POST'&&path===TH_ID+'/threads_publish')return json({id:'951'});
    if(path==='901')return json({id:'901',status:containerStatus});
    if(path==='951')return json(reply('951','최종 답장'));
    throw Error('Unexpected Threads endpoint '+path);
  };
  const reply=(id,text,extra={})=>({id,text,username:'synk',timestamp:at,is_reply_owned_by_me:true,hide_status:'NOT_HUSHED',replied_to:{id:'501'},root_post:{id:'401'},...extra});
  const waits=[],service=createSocialReplies({store,fetchImpl,clock:()=>at,waitImpl:async ms=>{waits.push(ms);}});
  const preview=(message='최종 답장')=>service.preview(member,{inboxId:'inbox',revision:store.get('socialInbox','inbox').revision,text:message});
  const send=p=>service.send(member,{previewId:p.preview.id,confirmationToken:p.confirmationToken,idempotencyKey:p.idempotencyKey});
  const posts=()=>calls.filter(call=>call.init.method==='POST');
  return {store,member,channel,credentials,row,calls,posts,service,waits,preview,send,reply,setHandler:value=>handler=value,setCommentReplies:value=>commentReplies=value,setAccountReplies:value=>accountReplies=value,setContainer:value=>containerStatus=value,advance:ms=>at=new Date(Date.parse(at)+ms).toISOString(),attempt:id=>store.get('socialReplyAttempts',id),writeStatus:()=>store.secret('channel:th').capabilityVerification?.comments?.writeStatus};
}

test('Threads preview proves account, original comment and root post; send creates a TEXT container then publishes it and verifies the write grant',async t=>{
  const f=threadsReplies(t);const item=f.service.workspace(f.member).items[0];assert.equal(item.canReply,true);assert.deepEqual(item.requiredScopes,['threads_basic','threads_read_replies','threads_manage_replies','threads_content_publish']);
  const preview=await f.preview();assert.equal(f.posts().length,0);
  // GA8 (R3): the root post is read before the original comment.
  assert.deepEqual(f.calls.map(call=>call.path),['me','401','501','501/replies',TH_ID+'/replies']);
  for(const call of f.calls){assert.equal(call.url.origin,'https://graph.threads.net');assert.equal(call.init.headers.Authorization,'Bearer synthetic-threads-secret');assert.equal(call.init.redirect,'error');assert.equal(call.url.searchParams.get('access_token'),null);}
  assert.equal(f.calls[2].url.searchParams.get('fields'),'id,text,username,timestamp,permalink,is_reply,is_reply_owned_by_me,hide_status,replied_to,root_post');
  const result=await f.send(preview);assert.equal(result.attempt.status,'sent');assert.equal(result.attempt.remoteReplyId,'951');
  const [container,publish]=f.posts();assert.equal(container.path,TH_ID+'/threads');assert.deepEqual(Object.fromEntries(container.body),{media_type:'TEXT',text:'최종 답장',reply_to_id:'501'});
  assert.equal(publish.path,TH_ID+'/threads_publish');assert.deepEqual(Object.fromEntries(publish.body),{creation_id:'901'});assert.equal(f.posts().length,2);
  const saved=f.attempt(result.attempt.id);assert.equal(saved.creationId,'901');assert.equal(saved.phase,'published');assert.equal(f.writeStatus(),'verified');
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,true);assert.equal(f.store.get('socialReplyThreadsWrites','th').times.length,1);
  const health=f.service.health(f.member).channels[0];assert.equal(health.provider,'threads');assert.equal(health.canReply,true);
});

test('Threads replies are limited to 500 characters at preview and send',async t=>{
  const f=threadsReplies(t);
  await assert.rejects(f.preview('가'.repeat(501)),error=>error.code==='INVALID_INPUT'&&error.status===400);assert.equal(f.calls.length,0);
  const ok=await f.preview('가'.repeat(500));assert.equal(ok.preview.text.length,500);
  // A preview saved with a longer text (an older build) is refused before any write.
  f.store.put('socialReplyPreviews',ok.preview.id,{...f.store.get('socialReplyPreviews',ok.preview.id),text:'가'.repeat(501)});
  await assert.rejects(f.send(ok),error=>error.code==='INVALID_INPUT'&&error.status===400);assert.equal(f.posts().length,0);assert.equal(f.store.all('socialReplyAttempts').length,0);
});

test('Threads step 1 (container) failures are safe retryable failures with no creationId and no publish call',async t=>{
  for(const mode of ['500','network','no-id'])await t.test(mode,async t=>{
    const f=threadsReplies(t);f.setHandler((path,url,init)=>{if(init.method==='POST'&&path===TH_ID+'/threads'){if(mode==='network')throw new TypeError('socket hang up');return mode==='500'?json({error:{code:2}},500):json({});}});
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.retryable,true);
    assert.equal(f.attempt(result.attempt.id).creationId,undefined);assert.equal(f.posts().length,1);assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));
    assert.equal(f.writeStatus(),'verified');assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
  });
});

test('Threads step 2 (publish) interrupted stays unknown with the write-ahead creationId and is never sent again',async t=>{
  for(const mode of ['503','network','no-id','bad-json'])await t.test(mode,async t=>{
    const f=threadsReplies(t);let attemptDuringPublish;
    f.setHandler((path,url,init)=>{if(init.method==='POST'&&path===TH_ID+'/threads_publish'){attemptDuringPublish=f.store.all('socialReplyAttempts')[0];if(mode==='network')throw new TypeError('reset');if(mode==='bad-json')return new Response('<html>',{status:200});return mode==='503'?json({error:{code:2}},503):json({id:'not-a-number'});}});
    const preview=await f.preview(),result=await f.send(preview);assert.equal(result.attempt.status,'unknown');assert.equal(result.attempt.errorCode,'REPLY_RESULT_UNKNOWN');assert.equal(result.attempt.retryable,false);
    // P0-3: the container id was saved before publishing.
    assert.equal(attemptDuringPublish.creationId,'901');assert.equal(attemptDuringPublish.phase,'publishing');assert.equal(attemptDuringPublish.status,'submitting');
    assert.equal(f.attempt(result.attempt.id).creationId,'901');
    assert.equal((await f.send(preview)).attempt.status,'unknown');assert.equal(f.posts().length,2);
    await assert.rejects(f.preview(),{code:'REPLY_PENDING'});
  });
});

test('Threads recheck reads the container status first: ERROR/EXPIRED not posted, IN_PROGRESS/FINISHED pending, PUBLISHED needs the real reply',async t=>{
  const unknown=async(t,status)=>{const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads_publish'?json({error:{code:2}},502):null);const result=await f.send(await f.preview());assert.equal(result.attempt.status,'unknown');f.setContainer(status);return {f,id:result.attempt.id};};
  for(const status of ['ERROR','EXPIRED'])await t.test(status,async t=>{
    const {f,id}=await unknown(t,status);await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_TOO_EARLY'});f.advance(11*60000);
    const done=await f.service.recheck(f.member,{attemptId:id});assert.equal(done.attempt.status,'failed');assert.equal(done.attempt.errorCode,'REPLY_NOT_POSTED');assert.equal(done.attempt.retryable,true);
    assert.equal(f.attempt(id).verifiedAbsent,true);assert.equal(f.attempt(id).containerStatus,status);assert.equal(f.posts().length,2);
    const container=f.calls.find(call=>call.path==='901');assert.equal(container.url.searchParams.get('fields'),'id,status,error_message');
    // The comment can be answered again from a new preview (a new container that is ready).
    f.setContainer('FINISHED');assert.equal((await f.send(await f.preview())).attempt.status,'unknown');
  });
  for(const status of ['IN_PROGRESS','FINISHED'])await t.test(status,async t=>{
    const {f,id}=await unknown(t,status);f.advance(11*60000);
    await assert.rejects(f.service.recheck(f.member,{attemptId:id}),error=>error.code==='RECHECK_PENDING'&&error.status===409);assert.equal(f.attempt(id).status,'unknown');assert.equal(f.posts().length,2);
  });
  await t.test('PUBLISHED found in the comment replies (NFC/whitespace normalized)',async t=>{
    const {f,id}=await unknown(t,'PUBLISHED');f.advance(11*60000);f.setCommentReplies([f.reply('960','다른 사람',{is_reply_owned_by_me:false,username:'x'}),f.reply('961','최종   답장'.normalize('NFD'))]);
    const done=await f.service.recheck(f.member,{attemptId:id});assert.equal(done.attempt.status,'sent');assert.equal(done.attempt.remoteReplyId,'961');assert.equal(f.writeStatus(),'verified');assert.equal(f.posts().length,2);
  });
  await t.test('PUBLISHED found only through the account replies supplement',async t=>{
    const {f,id}=await unknown(t,'PUBLISHED');f.advance(11*60000);f.setAccountReplies([f.reply('962','최종 답장'),f.reply('963','최종 답장',{replied_to:{id:'777'}})]);
    const done=await f.service.recheck(f.member,{attemptId:id});assert.equal(done.attempt.status,'sent');assert.equal(done.attempt.remoteReplyId,'962');
  });
  await t.test('PUBLISHED without a matching reply stays unknown (never failed)',async t=>{
    const {f,id}=await unknown(t,'PUBLISHED');f.advance(11*60000);f.setCommentReplies([f.reply('964','다른 문구')]);
    await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');
    f.setCommentReplies([f.reply('965','최종 답장'),f.reply('966','최종 답장')]);await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');
  });
});

test('Threads permission errors (code 10/200) on a write revoke the write grant; rate-limit codes never read as lost auth',async t=>{
  for(const [step,status,code] of [['/threads',403,10],['/threads_publish',400,200]])await t.test(step+' '+code,async t=>{
    const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+step?json({error:{code}},status):null);
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'SCOPES_REQUIRED');assert.equal(f.writeStatus(),'revoked');
    const item=f.service.workspace(f.member).items[0];assert.equal(item.canReply,false);assert.ok(item.missingScopes.includes('threads_content_publish'));
    await assert.rejects(f.preview(),{code:'SCOPES_REQUIRED'});
  });
  for(const [status,code,expected] of [[403,4,'META_RATE_LIMIT'],[400,613,'META_RATE_LIMIT'],[400,190,'AUTH_REQUIRED'],[401,undefined,'AUTH_REQUIRED'],[400,102,'AUTH_REQUIRED']])await t.test('me '+status+'/'+code,async t=>{
    const f=threadsReplies(t);f.setHandler(path=>path==='me'?json(code?{error:{code}}:{error:{}},status):null);
    await assert.rejects(f.preview(),{code:expected});if(expected==='META_RATE_LIMIT')assert.ok(f.store.get('socialInboxRequests','th').retryAt>Date.parse('2026-12-07T00:00:00.000Z'));
  });
  const f=threadsReplies(t);f.setHandler(path=>path==='me'?json({id:'17841400000000002',username:'synk'}):null);await assert.rejects(f.preview(),{code:'ACCOUNT_MISMATCH'});
});

test('Threads original comment checks: hide_status allowlist, direct reply to the owned root post, unchanged text',async t=>{
  for(const [name,comment,root,code] of [
    ['COVERED',{hide_status:'COVERED'},null,'COMMENT_UNAVAILABLE'],['HIDDEN',{hide_status:'HIDDEN'},null,'COMMENT_UNAVAILABLE'],['RESTRICTED',{hide_status:'RESTRICTED'},null,'COMMENT_UNAVAILABLE'],['unknown status',{hide_status:'SOMETHING_NEW'},null,'COMMENT_UNAVAILABLE'],
    ['nested',{replied_to:{id:'499'}},null,'COMMENT_MISMATCH'],['other root',{root_post:{id:'402'}},null,'COMMENT_MISMATCH'],['changed text',{text:'다른 질문'},null,'COMMENT_CHANGED'],
    ['foreign root post',{},{id:'401',username:'someone'},'ACCOUNT_MISMATCH'],['root is a reply',{},{id:'401',username:'synk',is_reply:true},'ACCOUNT_MISMATCH'],
  ])await t.test(name,async t=>{
    const f=threadsReplies(t);f.setHandler(path=>path==='501'?json({id:'501',text:'질문입니다',username:'reader',hide_status:'NOT_HUSHED',replied_to:{id:'401'},root_post:{id:'401'},...comment}):path==='401'&&root?json(root):null);
    await assert.rejects(f.preview(),{code});assert.equal(f.posts().length,0);
  });
  for(const status of ['UNHUSHED',undefined])await t.test('visible '+status,async t=>{
    const f=threadsReplies(t);f.setHandler(path=>path==='501'?json({id:'501',text:' 질문입니다 '.normalize('NFD'),username:'reader',...(status?{hide_status:status}:{}),replied_to:{id:'401'},root_post:{id:'401'}}):null);
    assert.ok((await f.preview()).preview.id);
  });
  const hidden=threadsReplies(t);hidden.store.put('socialInbox','inbox',{...hidden.row,hidden:true});assert.equal(hidden.service.workspace(hidden.member).items[0].canReply,false);
});

test('Threads existing own replies require acknowledgment; unreadable ownership blocks a preview (GB2)',async t=>{
  const f=threadsReplies(t);f.setCommentReplies([f.reply('970','먼저 단 답',{timestamp:'2026-12-06T00:00:00+0000'})]);
  const error=await f.preview().catch(e=>e);assert.equal(error.code,'EXISTING_REPLY_REQUIRES_CONFIRMATION');
  const row=f.store.get('socialInbox','inbox');assert.equal(row.externalReplyEvidence.source,'threads-read');assert.equal(row.externalReplyEvidence.method,'threads-own-replies');assert.deepEqual(row.externalReplyEvidence.replyIds,['970']);assert.equal(row.externalReplyEvidence.complete,true);
  const key=inboxReplyState(row,f.channel).observedReplyAcknowledgmentKey;assert.ok(key);
  const acknowledged=await f.service.preview(f.member,{inboxId:'inbox',revision:row.revision,text:'추가 답장',observedReplyAcknowledgmentKey:key});assert.ok(acknowledged.preview.observedReply);
  // GB2: a reply without is_reply_owned_by_me that the account's reply list does not name either may be an own reply:
  // preview and send stop instead of posting a possible duplicate.
  const g=threadsReplies(t);g.setCommentReplies([{id:'971',text:'누구?',timestamp:'2026-12-07T00:00:00+0000',replied_to:{id:'501'},root_post:{id:'401'}}]);
  await assert.rejects(g.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',message:'기존 Threads 답장의 발신 계정을 확인하지 못했어요. Threads 원문에서 기존 답장을 확인해 주세요.'});assert.equal(g.posts().length,0);
  // Named by the account's own replies, it is an own reply (acknowledgment needed), not unverified.
  const h=threadsReplies(t);h.setCommentReplies([{id:'972',text:'내 답',timestamp:'2026-12-06T00:00:00+0000',replied_to:{id:'501'},root_post:{id:'401'}}]);h.setAccountReplies([h.reply('972','내 답',{timestamp:'2026-12-06T00:00:00+0000'})]);
  assert.equal((await h.preview().catch(e=>e)).code,'EXISTING_REPLY_REQUIRES_CONFIRMATION');
});

test('Threads reconcile accepts only the exact own reply to this comment and root post, and a revoked write grant blocks new replies',async t=>{
  const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads_publish'?json({error:{code:2}},500):null);
  const result=await f.send(await f.preview());assert.equal(result.attempt.status,'unknown');f.setContainer('PUBLISHED');
  for(const [id,body] of [['952',{text:'다른 문구'}],['953',{root_post:{id:'402'}}],['954',{is_reply_owned_by_me:false}],['955',{replied_to:{id:'777'}}]]){
    f.setHandler(path=>path===id?json(f.reply(id,'최종 답장',body)):null);await assert.rejects(f.service.reconcile(f.member,{attemptId:result.attempt.id,remoteReplyId:id}),{code:'REPLY_PROOF_MISMATCH'});
  }
  f.setHandler(null);const done=await f.service.reconcile(f.member,{attemptId:result.attempt.id,remoteReplyId:'951'});assert.equal(done.attempt.status,'sent');assert.equal(done.attempt.remoteReplyId,'951');assert.equal(f.writeStatus(),'verified');
  const g=threadsReplies(t,{credentials:{capabilityVerification:{comments:{verifiedRead:true,writeStatus:'revoked'}}}});assert.equal(g.service.workspace(g.member).items[0].canReply,false);await assert.rejects(g.preview(),{code:'SCOPES_REQUIRED'});assert.equal(g.calls.length,0);
  const h=threadsReplies(t,{credentials:{scope:'threads_basic,threads_read_replies,threads_manage_replies'}});await assert.rejects(h.preview(),{code:'SCOPES_REQUIRED'});
});

test('Threads replies stop at 100 per account in a rolling 24 hours, before any write',async t=>{
  const f=threadsReplies(t),now=Date.parse('2026-12-07T00:00:00.000Z');
  f.store.put('socialReplyThreadsWrites','th',{id:'th',times:Array.from({length:100},(_,i)=>now-(i+1)*10*60000)});
  const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'THREADS_DAILY_LIMIT');assert.equal(result.attempt.retryable,true);assert.equal(f.posts().length,0);
  f.store.put('socialReplyThreadsWrites','th',{id:'th',times:Array.from({length:100},(_,i)=>now-25*3600000-i)});
  assert.equal((await f.send(await f.preview())).attempt.status,'sent');
});

// ───────── 2026-12-08 GPT cross review (GA1, GA5, GA6, GA7, GB1~GB8, GB10) ─────────
const unknownPublish=async t=>{const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads_publish'?json({error:{code:2}},502):null);const result=await f.send(await f.preview());assert.equal(result.attempt.status,'unknown');f.setHandler(null);return {f,id:result.attempt.id};};

test('GA1: a connection whose write grants were only requested (writeStatus requested) never replies',async t=>{
  for(const comments of [{verifiedRead:true,writeStatus:'requested'},{verifiedRead:true}]){
    const f=threadsReplies(t,{credentials:{capabilityVerification:{comments}}});
    const item=f.service.workspace(f.member).items[0];assert.equal(item.canReply,false);assert.deepEqual(item.missingScopes,['threads_manage_replies','threads_content_publish']);
    assert.equal(f.service.health(f.member).channels[0].canReply,false);
    await assert.rejects(f.preview(),{code:'SCOPES_REQUIRED'});assert.equal(f.calls.length,0);
  }
});

test('GA5: the reply session refuses /me with the same id but another username than the registered handle',async t=>{
  for(const channel of [{handle:'synk'},{handle:null,url:'https://www.threads.com/@synk'}])await t.test(JSON.stringify(channel),async t=>{
    const f=threadsReplies(t);f.store.put('channels','th',{...f.store.get('channels','th'),...channel});f.setHandler(path=>path==='me'?json({id:TH_ID,username:'synk_new'}):null);
    await assert.rejects(f.preview(),{code:'ACCOUNT_MISMATCH'});assert.equal(f.posts().length,0);
  });
});

test('GA6/GB9: a streamed Threads answer over 2 MiB without Content-Length is cancelled mid-stream',async t=>{
  const f=threadsReplies(t);let pulled=0,cancelled=false;const chunk=new Uint8Array(512*1024).fill(32);
  f.setHandler(path=>path==='me'?new Response(new ReadableStream({pull(controller){pulled++;controller.enqueue(chunk);},cancel(){cancelled=true;}}),{status:200}):null);
  await assert.rejects(f.preview(),{code:'THREADS_INVALID_RESPONSE'});assert.equal(cancelled,true);assert.ok(pulled<=7,String(pulled));
});

test('GA7/GB10: Threads code 80001 with HTTP 400 or 403 is a rate limit with a saved cooldown, for reads and for the container write',async t=>{
  for(const status of [400,403])await t.test(String(status),async t=>{
    const f=threadsReplies(t);f.setHandler(path=>path==='me'?json({error:{code:80001}},status):null);
    await assert.rejects(f.preview(),{code:'META_RATE_LIMIT'});assert.ok(f.store.get('socialInboxRequests','th').retryAt>Date.parse('2026-12-07T00:00:00.000Z'));
    const g=threadsReplies(t);g.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads'?json({error:{code:80001}},status):null);
    const result=await g.send(await g.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'META_RATE_LIMIT');assert.equal(result.attempt.retryable,true);
    assert.ok(g.store.get('socialReplyRequests','th').retryAt>Date.parse('2026-12-07T00:00:00.000Z'));assert.ok(!g.posts().some(call=>call.path.endsWith('/threads_publish')));
  });
});

test('GB1: a PUBLISHED container never settles on a same-wording reply while an unreadable or unattributed own reply is there',async t=>{
  await t.test('unreadable wording',async t=>{
    const {f,id}=await unknownPublish(t);f.setContainer('PUBLISHED');f.advance(11*60000);
    const unreadable=f.reply('980','');delete unreadable.text;f.setCommentReplies([f.reply('981','최종 답장'),unreadable]);
    await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');
  });
  await t.test('author not readable (evidence incomplete)',async t=>{
    const {f,id}=await unknownPublish(t);f.setContainer('PUBLISHED');f.advance(11*60000);
    const unknownAuthor=f.reply('982','최종 답장');delete unknownAuthor.is_reply_owned_by_me;f.setCommentReplies([f.reply('983','최종 답장'),unknownAuthor]);
    await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');assert.equal(f.posts().length,2);
  });
});

test('GB2: send stops with REPLY_AUTHOR_UNVERIFIED when an unattributed reply appeared after the preview, posting nothing',async t=>{
  const f=threadsReplies(t);const preview=await f.preview();
  f.setCommentReplies([{id:'971',text:'누구?',timestamp:'2026-12-07T00:00:00+0000',replied_to:{id:'501'},root_post:{id:'401'}}]);
  const result=await f.send(preview);assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'REPLY_AUTHOR_UNVERIFIED');assert.equal(f.posts().length,0);
});

test('GB3: an original comment changed while the container was created is never published',async t=>{
  const f=threadsReplies(t);
  f.setHandler((path,url,init)=>{if(init.method==='POST'&&path===TH_ID+'/threads'){const live=f.store.get('socialInbox','inbox');f.store.put('socialInbox','inbox',{...live,text:'수정된 질문',revision:live.revision+1});return json({id:'901'});}});
  const result=await f.send(await f.preview());
  assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'PREVIEW_CHANGED');assert.equal(f.attempt(result.attempt.id).creationId,undefined);
  assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

test('GB4: threads_publish answering 503 with a rate-limit code stays unknown with the cooldown recorded and is never sent again',async t=>{
  for(const code of [4,80001])await t.test(String(code),async t=>{
    const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads_publish'?json({error:{code}},503):null);
    const preview=await f.preview(),result=await f.send(preview);assert.equal(result.attempt.status,'unknown');assert.equal(result.attempt.errorCode,'REPLY_RESULT_UNKNOWN');assert.equal(result.attempt.retryable,false);
    assert.ok(f.store.get('socialReplyRequests','th').retryAt>Date.parse('2026-12-07T00:00:00.000Z'));assert.equal(f.attempt(result.attempt.id).creationId,'901');
    assert.equal((await f.send(preview)).attempt.status,'unknown');assert.equal(f.posts().length,2);
  });
});

test('GB5: with the write grant revoked, an unknown Threads send can still be rechecked and reconciled (reads only)',async t=>{
  const revoke=f=>{const live=f.store.secret('channel:th');f.store.setSecret('channel:th',{...live,capabilityVerification:{comments:{...live.capabilityVerification.comments,writeStatus:'revoked'}}});};
  await t.test('recheck',async t=>{
    const {f,id}=await unknownPublish(t);revoke(f);f.setContainer('PUBLISHED');f.advance(11*60000);f.setCommentReplies([f.reply('961','최종 답장')]);
    assert.equal(f.service.workspace(f.member).items[0].canReconcile,true);
    const done=await f.service.recheck(f.member,{attemptId:id});assert.equal(done.attempt.status,'sent');assert.equal(f.writeStatus(),'revoked');assert.equal(f.posts().length,2);
  });
  await t.test('reconcile',async t=>{
    const {f,id}=await unknownPublish(t);revoke(f);f.setContainer('PUBLISHED');
    const done=await f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'951'});assert.equal(done.attempt.status,'sent');assert.equal(f.writeStatus(),'revoked');
    await assert.rejects(f.preview(),{code:'SCOPES_REQUIRED'});
  });
});

test('GB7: a health check whose /me answers 403 / code 10 leaves the channel unable to reply',async t=>{
  const f=threadsReplies(t);f.setHandler(path=>path==='me'?json({error:{code:10}},403):null);
  const result=await f.service.checkHealth(f.member,{channelId:'th'}),channel=result.channels.find(row=>row.channelId==='th');
  assert.equal(channel.errorCode,'SCOPES_REQUIRED');assert.equal(channel.canReply,false);assert.equal(channel.state,'auth_required');assert.equal(channel.apiState,'auth_required');
});

test('GB8: a Threads reply without a readable timestamp is never proof of the send',async t=>{
  const {f,id}=await unknownPublish(t);const undated=f.reply('951','최종 답장');delete undated.timestamp;
  f.setContainer('PUBLISHED');f.setHandler(path=>path==='951'?json(undated):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'951'}),{code:'REPLY_PROOF_MISMATCH',message:'Threads 답장의 작성 시각을 확인할 수 없어요.'});assert.equal(f.attempt(id).status,'unknown');
  // A container PUBLISHED recheck skips the undated twin too, never 'sent'.
  f.advance(11*60000);f.setHandler(null);f.setCommentReplies([undated]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');
});

// ───────── 2026-12-08 GPT R2 cross review (GA1, GB1~GB9) ─────────
const commentBody=(extra={})=>({id:'501',text:'질문입니다',username:'reader',hide_status:'NOT_HUSHED',is_reply:true,replied_to:{id:'401'},root_post:{id:'401'},...extra});

test('GA1 (R2): the account replies supplement never asks hide_status; the comment replies list still does',async t=>{
  const f=threadsReplies(t);await f.preview();
  const mine=f.calls.find(call=>call.path===TH_ID+'/replies'),list=f.calls.find(call=>call.path==='501/replies');
  assert.equal(mine.url.searchParams.get('fields'),'id,text,username,timestamp,is_reply_owned_by_me,replied_to,root_post,media_type');
  assert.equal(list.url.searchParams.get('fields'),'id,text,username,timestamp,is_reply_owned_by_me,hide_status,replied_to,root_post,media_type');
  // Recheck reads the supplement too and settles from it.
  const {f:g,id}=await unknownPublish(t);g.setContainer('PUBLISHED');g.advance(11*60000);g.setAccountReplies([g.reply('962','최종 답장')]);
  assert.equal((await g.service.recheck(g.member,{attemptId:id})).attempt.status,'sent');
});

test('GB1 (R2): a late success of an earlier concurrent send never lifts a revoked write grant of the same token',async t=>{
  const f=threadsReplies(t);f.store.put('socialInbox','inbox2',{...f.row,id:'inbox2',externalId:'502',text:'두 번째 질문'});
  let release,reached;const held=new Promise(resolve=>release=resolve),atPublish=new Promise(resolve=>reached=resolve);
  f.setHandler(async(path,url,init)=>{
    if(path==='502')return json(commentBody({id:'502',text:'두 번째 질문'}));if(path==='502/replies')return json({data:[]});
    if(init.method==='POST'&&path===TH_ID+'/threads'&&new URLSearchParams(init.body).get('reply_to_id')==='502')return json({error:{code:10,message:'permission'}},403);
    if(init.method==='POST'&&path===TH_ID+'/threads_publish'){reached();await held;return json({id:'951'});}
  });
  const first=await f.preview(),second=await f.service.preview(f.member,{inboxId:'inbox2',revision:1,text:'두 번째 답'});
  const pending=f.send(first);await atPublish;
  const refused=await f.service.send(f.member,{previewId:second.preview.id,confirmationToken:second.confirmationToken,idempotencyKey:second.idempotencyKey});
  assert.equal(refused.attempt.errorCode,'SCOPES_REQUIRED');assert.equal(f.writeStatus(),'revoked');
  release();const late=await pending;assert.equal(late.attempt.status,'sent');
  assert.equal(f.writeStatus(),'revoked');assert.equal(f.service.workspace(f.member).items.find(item=>item.inboxId==='inbox').canReply,false);
});

test('GB2 (R2): reconcile links a reply id only to a PUBLISHED container; EXPIRED / ERROR or no container is settled as not posted',async t=>{
  for(const status of ['EXPIRED','ERROR'])await t.test(status,async t=>{
    const {f,id}=await unknownPublish(t);f.setContainer(status);
    await assert.rejects(f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'951'}),{code:'REPLY_NOT_POSTED'});
    const saved=f.attempt(id);assert.equal(saved.status,'failed');assert.equal(saved.errorCode,'REPLY_NOT_POSTED');assert.equal(saved.verifiedAbsent,true);assert.equal(saved.remoteReplyId,undefined);
    assert.ok(!f.calls.some(call=>call.path==='951'));assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
  });
  for(const status of ['IN_PROGRESS','FINISHED'])await t.test(status,async t=>{
    const {f,id}=await unknownPublish(t);f.setContainer(status);
    await assert.rejects(f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'951'}),error=>error.code==='RECHECK_PENDING'&&error.status===409);assert.equal(f.attempt(id).status,'unknown');
  });
  await t.test('no creationId',async t=>{
    const {f,id}=await unknownPublish(t);f.store.put('socialReplyAttempts',id,{...f.attempt(id),creationId:undefined});
    await assert.rejects(f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'951'}),{code:'REPLY_NOT_POSTED'});assert.equal(f.attempt(id).status,'failed');assert.ok(!f.calls.some(call=>call.path==='951'));
  });
});

test('GB3 (R2): an unknown Threads attempt without a creationId is settled as not posted, even next to a same-wording manual reply',async t=>{
  const {f,id}=await unknownPublish(t);f.store.put('socialReplyAttempts',id,{...f.attempt(id),creationId:undefined,phase:undefined});
  f.setContainer('PUBLISHED');f.setCommentReplies([f.reply('961','최종 답장')]);f.advance(11*60000);const before=f.calls.length;
  const done=await f.service.recheck(f.member,{attemptId:id});
  assert.equal(done.attempt.status,'failed');assert.equal(done.attempt.errorCode,'REPLY_NOT_POSTED');assert.equal(f.attempt(id).verifiedAbsent,true);assert.equal(f.attempt(id).remoteReplyId,undefined);
  assert.deepEqual(f.calls.slice(before).map(call=>call.path),['me']);
});

test('GB4 (R2): the container is published only once FINISHED; ERROR, a container still IN_PROGRESS and a publish refusal fail without COMMENT_UNAVAILABLE',async t=>{
  await t.test('IN_PROGRESS then FINISHED',async t=>{
    const f=threadsReplies(t);const states=['IN_PROGRESS','FINISHED'];f.setHandler(path=>path==='901'?json({id:'901',status:states.shift()}):null);
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'sent');assert.equal(f.calls.filter(call=>call.path==='901').length,2);assert.equal(f.waits.length,1);
    const order=f.calls.map(call=>call.path);assert.ok(order.lastIndexOf('901')<order.indexOf(TH_ID+'/threads_publish'));
  });
  for(const [status,code] of [['ERROR','REPLY_CONTAINER_FAILED'],['EXPIRED','REPLY_CONTAINER_FAILED'],['IN_PROGRESS','REPLY_CONTAINER_PENDING']])await t.test(status,async t=>{
    const f=threadsReplies(t);f.setContainer(status);
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,code);assert.equal(result.attempt.retryable,true);
    assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));assert.equal(f.calls.filter(call=>call.path==='901').length,status==='IN_PROGRESS'?7:1);
    assert.equal(f.attempt(result.attempt.id).creationId,undefined);
  });
  await t.test('publish refused with 400',async t=>{
    const f=threadsReplies(t);f.setHandler((path,url,init)=>init.method==='POST'&&path===TH_ID+'/threads_publish'?json({error:{code:24,message:'The media is not ready to be published'}},400):null);
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'REPLY_PUBLISH_FAILED');assert.notEqual(result.attempt.errorCode,'COMMENT_UNAVAILABLE');
  });
});

test('GB5 (R2): a comment edited or hidden on Threads during step 1 is read again and the container is never published',async t=>{
  for(const [name,change,code] of [['edited',{text:'수정된 질문'},'COMMENT_CHANGED'],['hidden',{hide_status:'HIDDEN'},'COMMENT_UNAVAILABLE']])await t.test(name,async t=>{
    const f=threadsReplies(t);let created=false;
    f.setHandler((path,url,init)=>{if(init.method==='POST'&&path===TH_ID+'/threads'){created=true;return json({id:'901'});}if(path==='501'&&created)return json(commentBody(change));});
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,code);
    assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
  });
});

test('GB6 (R2): an unknown send whose comment was hidden or deleted stays checkable and an EXPIRED container is settled',async t=>{
  for(const mode of ['hidden','deleted'])await t.test(mode,async t=>{
    const {f,id}=await unknownPublish(t);const live=f.store.get('socialInbox','inbox');f.store.put('socialInbox','inbox',{...live,...(mode==='hidden'?{hidden:true}:{deleted:true})});
    f.setHandler(path=>path==='501'?(mode==='hidden'?json(commentBody({hide_status:'HIDDEN'})):json({error:{code:100,message:'deleted'}},404)):null);
    const item=f.service.workspace(f.member).items[0];assert.equal(item.canReconcile,true);assert.equal(item.canReply,false);
    await assert.rejects(f.preview(),{code:'COMMENT_UNAVAILABLE'});
    f.setContainer('EXPIRED');f.advance(11*60000);const done=await f.service.recheck(f.member,{attemptId:id});
    assert.equal(done.attempt.status,'failed');assert.equal(done.attempt.errorCode,'REPLY_NOT_POSTED');assert.equal(f.attempt(id).containerStatus,'EXPIRED');
  });
});

test('GB7 (R2): the Threads 500 limit counts an emoji by its UTF-8 bytes',async t=>{
  const f=threadsReplies(t);
  await assert.rejects(f.preview('a'.repeat(499)+'🙂'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  assert.ok((await f.preview('a'.repeat(496)+'🙂')).preview.id);assert.ok((await f.preview('가'.repeat(500))).preview.id);
  const ok=await f.preview('짧은 답');f.store.put('socialReplyPreviews',ok.preview.id,{...f.store.get('socialReplyPreviews',ok.preview.id),text:'a'.repeat(499)+'🙂'});
  await assert.rejects(f.send(ok),{code:'INVALID_INPUT'});assert.equal(f.posts().length,0);
});

test('GB8 (R2): an HTTP 429 with an empty body still records the Retry-After cooldown',async t=>{
  const f=threadsReplies(t);f.setHandler(path=>path==='me'?new Response('',{status:429,headers:{'retry-after':'60'}}):null);
  await assert.rejects(f.preview(),{code:'META_RATE_LIMIT'});
  const cooldown=Date.parse('2026-12-07T00:00:00.000Z')+60000;assert.equal(f.store.get('socialInboxRequests','th').retryAt,cooldown);assert.equal(f.store.get('socialReplyRequests','th').retryAt,cooldown);
});

test('GB9 (R2): an own image reply or an own reply from before the attempt never blocks a PUBLISHED container from settling',async t=>{
  const {f,id}=await unknownPublish(t);f.setContainer('PUBLISHED');f.advance(11*60000);
  const image=f.reply('990','',{media_type:'IMAGE',timestamp:'2026-12-07T00:05:00+0000'});delete image.text;
  const old=f.reply('991','',{timestamp:'2026-12-01T00:00:00+0000'});delete old.text;
  f.setCommentReplies([image,old,f.reply('992','최종 답장',{media_type:'TEXT_POST'})]);
  const done=await f.service.recheck(f.member,{attemptId:id});assert.equal(done.attempt.status,'sent');assert.equal(done.attempt.remoteReplyId,'992');
  // A text-less own reply near the attempt without a known media type still stops it.
  const {f:g,id:other}=await unknownPublish(t);g.setContainer('PUBLISHED');g.advance(11*60000);const unknown=g.reply('993','');delete unknown.text;
  g.setCommentReplies([unknown,g.reply('994','최종 답장')]);await assert.rejects(g.service.recheck(g.member,{attemptId:other}),{code:'RECHECK_AMBIGUOUS'});
});

// ───────── 2026-12-08 GPT R3 cross review (GA1, GA5, GA7, GA8, GA9) ─────────
test('GA1 (R3): a PUBLISHED container never settles on an own IMAGE reply whose caption has the same wording',async t=>{
  const {f,id}=await unknownPublish(t);f.setContainer('PUBLISHED');f.advance(11*60000);
  const bare=f.reply('995','',{media_type:'IMAGE'});delete bare.text;
  f.setCommentReplies([bare,f.reply('996','최종 답장',{media_type:'IMAGE'})]);
  await assert.rejects(f.service.recheck(f.member,{attemptId:id}),{code:'RECHECK_AMBIGUOUS'});assert.equal(f.attempt(id).status,'unknown');assert.equal(f.attempt(id).remoteReplyId,undefined);
  // The reply-ID check refuses the same IMAGE reply and asks media_type on its read.
  f.setHandler(path=>path==='996'?json(f.reply('996','최종 답장',{media_type:'IMAGE'})):null);
  await assert.rejects(f.service.reconcile(f.member,{attemptId:id,remoteReplyId:'996'}),{code:'REPLY_PROOF_MISMATCH'});assert.equal(f.attempt(id).status,'unknown');
  assert.ok(f.calls.filter(call=>call.path==='996').every(call=>call.url.searchParams.get('fields').split(',').includes('media_type')));
});

test('GA5 / GA9 (R3): the 500 limit counts by grapheme: 𠮷 is 1, a keycap emoji is its 7 UTF-8 bytes',async t=>{
  const f=threadsReplies(t);
  assert.ok((await f.preview('a'.repeat(497)+'𠮷')).preview.id);
  await assert.rejects(f.preview('a'.repeat(495)+'1️⃣'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  assert.ok((await f.preview('a'.repeat(493)+'1️⃣')).preview.id);
  await assert.rejects(f.preview('a'.repeat(499)+'🙂'),error=>error.code==='INVALID_INPUT'&&error.status===400);
});

test('GA7 (R3): the container is read for 30 seconds: FINISHED after 20 seconds publishes, IN_PROGRESS for all 30 seconds stays unpublished',async t=>{
  await t.test('FINISHED after 21 seconds',async t=>{
    const f=threadsReplies(t);const states=['IN_PROGRESS','IN_PROGRESS','IN_PROGRESS','IN_PROGRESS','IN_PROGRESS','FINISHED'];f.setHandler(path=>path==='901'?json({id:'901',status:states.shift()}):null);
    const result=await f.send(await f.preview());assert.equal(result.attempt.status,'sent');assert.notEqual(result.attempt.errorCode,'REPLY_CONTAINER_PENDING');
    assert.deepEqual(f.waits,[1000,2000,4000,6000,8000]);assert.ok(f.waits.reduce((a,b)=>a+b,0)>=20000);assert.equal(f.calls.filter(call=>call.path==='901').length,6);
  });
  await t.test('IN_PROGRESS for 30 seconds',async t=>{
    const f=threadsReplies(t);f.setContainer('IN_PROGRESS');
    const result=await f.send(await f.preview());assert.equal(result.attempt.errorCode,'REPLY_CONTAINER_PENDING');
    assert.deepEqual(f.waits,[1000,2000,4000,6000,8000,9000]);assert.equal(f.waits.reduce((a,b)=>a+b,0),30000);assert.equal(f.calls.filter(call=>call.path==='901').length,7);
    assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));
  });
  await t.test('aborted wait',async t=>{
    const f=threadsReplies(t);f.setContainer('IN_PROGRESS');const preview=await f.preview(),controller=new AbortController();
    f.setHandler(path=>{if(path==='901')controller.abort();return null;});
    const outcome=await f.service.send(f.member,{previewId:preview.preview.id,confirmationToken:preview.confirmationToken,idempotencyKey:preview.idempotencyKey},{signal:controller.signal}).catch(error=>error);
    assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));assert.ok(f.calls.filter(call=>call.path==='901').length<7,String(outcome?.code||outcome?.attempt?.errorCode));
  });
});

test('GA8 (R3): the original comment is read after the root post, so an edit made while the post was read stops the publish',async t=>{
  const f=threadsReplies(t);let created=false,edited=false;
  f.setHandler((path,url,init)=>{
    if(init.method==='POST'&&path===TH_ID+'/threads'){created=true;return json({id:'901'});}
    if(path==='401'&&created){edited=true;return json({id:'401',username:'Synk',is_reply:false});}
    if(path==='501'&&edited)return json(commentBody({text:'수정된 질문'}));
  });
  const result=await f.send(await f.preview());assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'COMMENT_CHANGED');
  const order=f.calls.map(call=>call.path),container=order.indexOf('901');assert.ok(order.lastIndexOf('401')>container&&order.lastIndexOf('501')>order.lastIndexOf('401'));
  assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')));assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
});

test('GA4 (R4): a standalone skin tone modifier 🏻 counts its 4 UTF-8 bytes toward the 500 limit',async t=>{
  const f=threadsReplies(t);
  await assert.rejects(f.preview('a'.repeat(498)+' 🏻'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  assert.ok((await f.preview('a'.repeat(495)+' 🏻')).preview.id);
});

// ───────── 2026-12-08 GPT R5 cross review (GA5) ─────────
test('GA5 (R5): a modifier after ordinary text counts by code point: 가🏻 is 1 + 4, while emoji graphemes keep their UTF-8 bytes',async t=>{
  const f=threadsReplies(t);
  assert.ok((await f.preview('a'.repeat(495)+'가🏻')).preview.id);
  await assert.rejects(f.preview('a'.repeat(496)+'가🏻'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  await assert.rejects(f.preview('a'.repeat(498)+' 🏻'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  await assert.rejects(f.preview('a'.repeat(495)+'1️⃣'),error=>error.code==='INVALID_INPUT'&&error.status===400);
  assert.ok((await f.preview('a'.repeat(497)+'𠮷')).preview.id);
});

test('Threads refuses quickSend (QUICK_REPLY_UNSUPPORTED) and deleteComment (UNSUPPORTED_PLATFORM) without remote calls',async t=>{
  const f=threadsReplies(t);
  const item=f.service.workspace(f.member).items[0];
  assert.equal(item.canReply,true);assert.equal(item.canDelete,false);assert.match(item.deleteReason,/Threads/);
  await assert.rejects(f.service.quickSend(f.member,{inboxId:'inbox',revision:1,text:'빠른 답장'}),error=>error.code==='QUICK_REPLY_UNSUPPORTED'&&error.status===409&&error.preAttempt===true);
  await assert.rejects(f.service.deleteComment(f.member,{inboxId:'inbox',revision:1,reason:'스팸'}),error=>error.code==='UNSUPPORTED_PLATFORM'&&error.status===409);
  assert.equal(f.calls.length,0);
});

// GE8: preview saves the caller's reply window (deadlineAt) and send checks it in every check(), so a Threads container that
// finishes after the window closed is never published.
test('GE8 Threads preview → send: a deadline that passes while the container is processed stops before threads_publish with REPLY_WINDOW_EXPIRED',async t=>{
  const f=threadsReplies(t);const deadlineAt=new Date(Date.parse('2026-12-07T00:00:00.000Z')+30000).toISOString();
  const preview=await f.service.preview(f.member,{inboxId:'inbox',revision:1,text:'최종 답장',deadlineAt});
  assert.equal(f.store.get('socialReplyPreviews',preview.preview.id).deadlineAt,deadlineAt,'the preview keeps the window');
  const states=['IN_PROGRESS','FINISHED'];f.setHandler(path=>{if(path!=='901')return null;const status=states.shift();if(status==='IN_PROGRESS')f.advance(40000);return json({id:'901',status});});
  const result=await f.send(preview);
  assert.equal(result.attempt.status,'failed');assert.equal(result.attempt.errorCode,'REPLY_WINDOW_EXPIRED');assert.equal(result.attempt.message,'허용된 답장 시간 창이 지나 답장을 보내지 않았어요.');
  assert.ok(!f.posts().some(call=>call.path.endsWith('/threads_publish')),'threads_publish is never called');assert.equal(f.posts().length,1,'only the container was created');
  assert.equal(f.store.get('socialInbox','inbox').outboundSent,false);
  // A preview asked after the window closed is refused before any read, with preAttempt.
  await assert.rejects(f.service.preview(f.member,{inboxId:'inbox',revision:f.store.get('socialInbox','inbox').revision,text:'늦은 답장',deadlineAt}),error=>error.code==='REPLY_WINDOW_EXPIRED'&&error.status===409&&error.preAttempt===true);
  // A send whose preview window already closed is refused before an attempt is saved.
  const g=threadsReplies(t);const late=await g.service.preview(g.member,{inboxId:'inbox',revision:1,text:'최종 답장',deadlineAt});g.advance(31000);
  await assert.rejects(g.send(late),{code:'REPLY_WINDOW_EXPIRED',status:409});assert.equal(g.posts().length,0);assert.equal(g.store.all('socialReplyAttempts').length,0);
  // Without a deadline the same flow publishes as before.
  const h=threadsReplies(t);assert.equal((await h.send(await h.preview())).attempt.status,'sent');
});

test('GE8 HTTP reply/preview and reply/send answer 409 REPLY_WINDOW_EXPIRED with code and preAttempt',async t=>{
  const f=await httpFixture(t,()=>null);
  const post=(path,body)=>f.fetchImpl(f.client.base+path,{method:'POST',headers:f.client.headers({'content-type':'application/json'}),body:JSON.stringify(body)});
  const past=new Date(Date.parse('2026-10-13T00:00:00.000Z')-1000).toISOString();
  let raw=await post('/api/social/inbox/reply/preview',{inboxId:'inbox-301',revision:1,text:'답장',deadlineAt:past});
  assert.equal(raw.status,409);assert.deepEqual(await raw.json(),{error:'허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',code:'REPLY_WINDOW_EXPIRED',preAttempt:true});
  const deadlineAt=new Date(Date.parse('2026-10-13T00:00:00.000Z')+30000).toISOString();
  raw=await post('/api/social/inbox/reply/preview',{inboxId:'inbox-302',revision:1,text:'답장',deadlineAt});assert.equal(raw.status,200);const preview=await raw.json();
  f.advance(31000);
  raw=await post('/api/social/inbox/reply/send',{previewId:preview.preview.id,confirmationToken:preview.confirmationToken,idempotencyKey:preview.idempotencyKey});
  assert.equal(raw.status,409);assert.deepEqual(await raw.json(),{error:'허용된 답장 시간 창이 지나 답장을 보내지 않았어요.',code:'REPLY_WINDOW_EXPIRED',preAttempt:true});
  assert.equal(f.posts(),0);assert.equal(f.app.store.all('socialReplyAttempts').length,0);
});

test('GC6 HTTP moderation/delete keeps the REPLY_AUTHOR_UNVERIFIED code in the 409 body',async t=>{
  const f=await httpFixture(t,(path,init)=>path==='304'&&init.method==='GET'?new Response(JSON.stringify({id:'304',text:'원댓글 304',media:{id:'200'},from:{id:'900'},username:'reader',replies:{data:[{id:'801',parent_id:'304'}]}}),{status:200,headers:{'Content-Type':'application/json'}}):null);
  const res=await f.postJson('/api/social/inbox/moderation/delete',{inboxId:'inbox-304',revision:1,reason:'광고'});
  assert.equal(res.status,409);assert.equal(res.body.code,'REPLY_AUTHOR_UNVERIFIED');assert.equal(f.calls.filter(c=>c.startsWith('DELETE')).length,0);
});

function childFixture(t, platform='instagram'){
  const f=fixture(t,{platform}),ig=platform==='instagram',target=f.row.externalId;
  const childId=ig?'301':'200_301',edge=target+(ig?'/replies':'/comments');
  f.store.put('socialInbox',f.row.id,{...f.row,externalId:childId,parentExternalId:target,remoteCreatedAt:'2026-10-12T23:58:00Z'});
  const reply=(id,text,at,owner='100')=>ig
    ?{id,text,from:{id:owner},parent_id:target,media:{id:'200'},timestamp:at}
    :{id,message:text,from:{id:owner},parent:{id:target},object:{id:'100_200'},created_time:at,can_comment:true,comment_count:0};
  const child=reply(childId,f.row.text,'2026-10-12T23:58:00Z','900');
  const prior=reply('500','@reader 첫 답장','2026-10-12T23:55:00Z');
  const result=reply('501','최종 답장','2026-10-13T00:00:00Z');
  const data=[child,prior];
  const remote={ [childId]:child,500:prior,501:result };
  const settings={};
  f.setHandler((path,url,init)=>{
    if(path===edge&&init.method==='POST')return settings.unknown?json({},502):json({id:'501'});
    if(path===edge)return json({data});
    if(typeof remote[path]==='function')return remote[path](url,init);
    if(remote[path])return json(remote[path]);
  });
  return {...f,child,prior,result,remote,settings,data,edge,target,childId,reply};
}

for(const platform of ['instagram','facebook']){
  test(platform+' 대댓글 미리보기와 전송은 원댓글에 쓰고 직전 목록을 보존한다',async t=>{
    const f=childFixture(t,platform);
    assert.equal(f.service.workspace(f.member).items[0].canReply,true);
    const preview=await f.preview();
    f.data.push(f.reply('502','다른 시청자','2026-10-12T23:59:00Z','901'));
    const {attempt}=await f.send(preview);
    assert.equal(attempt.status,'sent');
    const saved=f.store.get('socialReplyAttempts',attempt.id);
    assert.equal(saved.externalId,f.childId);
    assert.equal(saved.threadTargetId,f.target);
    assert.equal(saved.parentExternalId,f.target);
    assert.deepEqual(saved.priorOwnReplyIds,[f.childId,'500','502']);
    assert.equal(f.store.get('socialInbox','inbox').externalReplyEvidence,undefined);
    assert.deepEqual(f.calls.filter(c=>c.init.method==='POST').map(c=>new URL(c.url).pathname.split('/').slice(-2).join('/')),[f.edge]);
    for(const key of [f.childId,f.target])assert.equal(f.calls.filter(c=>new URL(c.url).pathname.endsWith('/'+key)).length,2);
  });
  test(platform+' 대댓글 미리보기는 본인 답장 기록과 충돌하는 작성자 정보를 원댓글 조회 전에 차단한다',async t=>{
    const f=childFixture(t,platform);
    f.store.put('socialInbox','parent',{...f.row,id:'parent',metaReplyProofIds:[f.childId]});
    delete f.child.from;
    await assert.rejects(f.preview(),{code:'OWN_COMMENT_PROTECTED',status:409});
    for(const fields of [{from:{id:'901'}},{from:{id:'bad'}},{username:'viewer'},{user:{}}]){
      f.remote[f.childId]={...f.child,...fields};
      await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409},JSON.stringify(fields));
    }
    assert.ok(f.calls.every(c=>c.init.method==='GET'&&!new URL(c.url).pathname.endsWith('/'+f.target)));
  });
  test(platform+' 전송 직전 원격 변경은 미리보기 뒤에도 차단한다',async t=>{
    const f=childFixture(t,platform),preview=await f.preview();
    f.data.push(f.result);
    const {attempt}=await f.send(preview);
    assert.equal(attempt.errorCode,'THREAD_REPLY_LIMIT');
    assert.equal(f.calls.some(c=>c.init.method==='POST'),false);
  });
  test(platform+' 대댓글 수동 확인은 새 ID, 부모, 작성자, 본문, 원격 작성 시각을 모두 검증한다',async t=>{
    const f=childFixture(t,platform);
    f.settings.unknown=true;
    const {attempt}=await f.send(await f.preview());
    assert.equal(attempt.status,'unknown');
    const confirm=id=>f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:id});
    const body=platform==='instagram'?'text':'message',time=platform==='instagram'?'timestamp':'created_time';
    f.prior[body]=attempt.text;
    await assert.rejects(confirm('500'),{code:'REPLY_PROOF_MISMATCH'});
    for(const changes of [{[body]:'사람이 따로 쓴 답장'},{from:{id:'901'}},{[time]:null},{[time]:'2026-10-12T23:54:59Z'},
      ...(platform==='instagram'?[{user:{id:'100'},from:{id:'901'}}]:[]),
      platform==='instagram'?{parent_id:f.childId}:{parent:{id:f.childId}}]){
      f.remote['501']={...f.result,...changes};
      await assert.rejects(confirm('501'),{code:'REPLY_PROOF_MISMATCH'});
    }
    f.remote['501']={...f.result,[body]:'  최종 답장  '};
    assert.equal((await confirm('501')).attempt.status,'sent');
  });
  test(platform+' 재확인은 부모 목록에서 직접 쓴 다른 답장을 제외한다',async t=>{
    const f=childFixture(t,platform);
    f.settings.unknown=true;
    const {attempt}=await f.send(await f.preview());
    f.advance(11*60000);
    const manual=f.reply('700','수동 답장','2026-10-13T00:01:00Z');
    f.remote['700']=manual;
    f.data.push(manual);
    const check=()=>f.service.recheck(f.member,{attemptId:attempt.id});
    await assert.rejects(check(),{code:'RECHECK_AMBIGUOUS'});
    f.data.push(f.result);
    assert.equal((await check()).attempt.remoteReplyId,'501');
    assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
  });
}

test('Instagram 대댓글 목록에 작성자 필드가 없어도 수집한 본인 답장과 시청자 답글을 구분해 미리보기와 전송을 마친다',async t=>{
  const f=childFixture(t);
  f.store.put('socialInbox','parent',{...f.row,id:'parent',metaReplyProofIds:[f.prior.id]});
  f.store.put('socialInbox','viewer',{...f.row,id:'viewer',externalId:'502',parentExternalId:f.target,isOwnComment:false,authorExternalId:'901'});
  f.data.push(f.reply('502','다른 시청자','2026-10-12T23:59:00Z','901'));
  for(const reply of f.data)delete reply.from;
  const preview=await f.preview();
  assert.deepEqual(f.store.get('socialReplyPreviews',preview.preview.id).priorOwnReplyIds,['301','500','502']);
  const {attempt}=await f.send(preview);
  assert.equal(attempt.status,'sent');
  const reads=f.calls.filter(c=>c.init.method==='GET').map(c=>new URL(c.url));
  assert.deepEqual(reads.filter(u=>u.pathname.endsWith('/'+f.edge)).map(u=>u.searchParams.get('fields')),
    Array(2).fill('id,from,user,username,parent_id,timestamp,hidden,text'));
  assert.equal(reads.filter(u=>u.pathname.endsWith('/301')).length,2);
  assert.ok(!reads.some(u=>/\/(500|502)$/.test(u.pathname)));
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('Instagram 대댓글의 새 작성자는 단건으로 확인하고 전송 직전에도 확인에 실패하면 보내지 않는다',async t=>{
  const f=childFixture(t);
  f.data.push({id:'502',parent_id:f.target,text:'새 답글'});
  f.remote['502']={id:'502',parent_id:f.target,user:{username:'viewer'}};
  const preview=await f.preview();
  delete f.remote['502'].user;
  await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  const {attempt}=await f.send(preview);
  assert.equal(attempt.errorCode,'REPLY_AUTHOR_UNVERIFIED');
  const reads=f.calls.filter(c=>new URL(c.url).pathname.endsWith('/502'));
  assert.equal(reads.length,3);
  assert.ok(reads.every(c=>new URL(c.url).searchParams.get('fields')==='id,from,user,username,parent_id,timestamp,hidden,text'));
  assert.ok(f.calls.every(c=>c.init.method==='GET'));
});

test('Instagram 대댓글 미리보기는 정상 작성자 정보와 함께 온 잘못된 필드도 즉시 차단한다',async t=>{
  const f=childFixture(t);
  for(const fields of [
    {from:{id:'100'},user:{id:'bad'}},{from:{id:'901'},user:{id:'bad'}},
    {from:{id:'901'},user:{}},{from:{id:'bad'},username:'viewer'},
    {from:{id:'901'},username:'   '},{from:{id:'901'},username:'@@@'},
    {from:{id:'901',username:'   '}},{user:{id:'901',username:'@@@'}},
    {from:'901',username:'viewer'},{from:{id:'901'},user:[]},
  ]){
    f.data[2]={id:'502',...fields};
    await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409},JSON.stringify(fields));
  }
  assert.ok(f.calls.every(c=>c.init.method==='GET'&&!new URL(c.url).pathname.endsWith('/502')));
});

test('Instagram 대댓글에서 보낼 문구와 같은 미확인 답글은 수집된 타인 ID여도 즉시 막는다',async t=>{
  const f=childFixture(t);
  f.store.put('socialInbox','viewer',{...f.row,id:'viewer',externalId:'502',parentExternalId:f.target,isOwnComment:false,authorExternalId:'901'});
  f.data.push({id:'502',text:'  최종 답장\r\n'});
  for(const username of [undefined,'viewer']){
    f.data.at(-1).username=username;
    await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  }
  assert.ok(f.calls.every(c=>c.init.method==='GET'&&!new URL(c.url).pathname.endsWith('/502')));
});

async function unknownInstagramChild(t){
  const f=childFixture(t);
  f.settings.unknown=true;
  const {attempt}=await f.send(await f.preview());
  assert.equal(attempt.status,'unknown');
  f.advance(11*60000);
  return {...f,attempt,recheck:()=>f.service.recheck(f.member,{attemptId:attempt.id})};
}

test('Instagram 대댓글 재확인은 같은 문구의 작성자가 목록에 없으면 단건으로 본인을 확인한 뒤 발송을 확정한다',async t=>{
  for(const owner of [{from:{id:'100'}},{username:'@SynK'}]){
    const f=await unknownInstagramChild(t);
    f.data.push({...f.result,from:undefined});
    f.remote['501']=url=>json(url.searchParams.get('fields').includes('username')?{id:'501',...owner}:f.result);
    const {attempt}=await f.recheck();
    assert.equal(attempt.status,'sent');
    assert.equal(attempt.remoteReplyId,'501');
    const reads=f.calls.filter(c=>c.init.method==='GET'&&new URL(c.url).pathname.endsWith('/501'));
    assert.equal(reads.length,2);
    assert.equal(new URL(reads[0].url).searchParams.get('fields'),'id,from,user,username,parent_id,timestamp,hidden,text');
    assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
  }
});

test('Instagram 대댓글 재확인은 단건 조회 실패나 작성자 누락 시 보류하고 타인으로 확인된 뒤에만 미발송으로 확정한다',async t=>{
  const f=await unknownInstagramChild(t);
  f.data.push({id:'502',parent_id:f.target,text:'확인 전',timestamp:f.result.timestamp});
  for(const detail of [()=>json({},503),f.data.at(-1)]){
    f.remote['502']=detail;
    await assert.rejects(f.recheck(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
    assert.equal(f.store.get('socialReplyAttempts',f.attempt.id).status,'unknown');
  }
  f.remote['502']={id:'502',user:{id:'901'}};
  const {attempt}=await f.recheck();
  assert.equal(attempt.status,'failed');
  assert.equal(attempt.errorCode,'REPLY_NOT_POSTED');
  assert.equal(f.calls.filter(c=>new URL(c.url).pathname.endsWith('/502')).length,3);
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('Instagram 대댓글 재확인에서 단건 조회 한도를 넘으면 여섯 번째 답글을 미발송 근거로 삼지 않는다',async t=>{
  const f=await unknownInstagramChild(t);
  for(const id of ['502','503','504','505','506']){
    f.data.push({id});
    f.remote[id]={id,from:{id:'901'}};
  }
  f.data.push({...f.result,from:undefined});
  await assert.rejects(f.recheck(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  assert.equal(f.store.get('socialReplyAttempts',f.attempt.id).status,'unknown');
  const paths=f.calls.map(c=>new URL(c.url).pathname.split('/').at(-1));
  assert.deepEqual(paths.filter(path=>/^50[1-6]$/.test(path)),['502','503','504','505','506']);
});

test('Instagram 원댓글은 답글에 계정 이름이나 수집 기록만 있는 경우에도 작성자 ID를 요구한다',async t=>{
  const f=fixture(t);
  f.store.put('socialInbox','inbox',{...f.row,metaReplyProofIds:['500']});
  f.setHandler(path=>path==='300/replies'?json({data:[{id:'500',username:'synk'}]}):null);
  await assert.rejects(f.preview(),{code:'REPLY_AUTHOR_UNVERIFIED',status:409});
  assert.ok(f.calls.every(c=>c.init.method==='GET'&&!new URL(c.url).pathname.endsWith('/500')));
});

test('Facebook 대댓글의 페이지 별칭은 원격 ID나 계정 이름으로 확인하고 미리보기와 전송 사이에 한 번만 조회한다',async t=>{
  for(const page of [{id:'100'},{id:'700',username:'@SYNK'}]){
    const f=childFixture(t,'facebook');
    f.remote.me={id:'100',name:'SYNK',username:'synk'};
    f.child.message_tags=[{id:'700',type:'page',name:'  synk '},{id:700,name:'SYNK'}];
    f.remote['700']=page;
    const {attempt}=await f.send(await f.preview());
    assert.equal(attempt.status,'sent');
    const me=f.calls.filter(c=>new URL(c.url).pathname.endsWith('/me'));
    assert.ok(me.length>0&&me.every(c=>new URL(c.url).searchParams.get('fields')==='id,name,username'));
    const reads=f.calls.filter(c=>new URL(c.url).pathname.endsWith('/700'));
    assert.equal(reads.length,1);
    assert.equal(new URL(reads[0].url).searchParams.get('fields'),'id,name,username');
  }
});

function nestedFacebook(t,{legacy=false}={}){
  const f=childFixture(t,'facebook'),direct=f.prior.id,directEdge=direct+'/comments';
  const root=facebookComment(f.row,{object:{id:f.row.nativePostId}});
  const rootRow={...f.row,id:'root',metaReplyProofIds:[direct]};
  const parentRow={...f.row,id:'parent',externalId:direct,parentExternalId:f.target,text:f.prior.message,isOwnComment:true};
  const childRow={...f.store.get('socialInbox','inbox'),parentExternalId:direct,...(legacy?{}:{rootExternalId:f.target})};
  for(const row of [rootRow,parentRow,childRow])f.store.put('socialInbox',row.id,row);
  f.child.parent={id:direct};
  delete f.child.from;
  f.data.splice(0,1);
  const nested=[f.child];
  f.remote[f.target]=root;
  f.remote[directEdge]={data:nested};
  const requests=()=>f.calls.map(c=>c.init.method+' '+new URL(c.url).pathname.split('/').slice(2).join('/'));
  const view=()=>f.service.workspace(f.member).items.find(item=>item.inboxId==='inbox');
  return {...f,root,rootRow,parentRow,childRow,direct,directEdge,nested,requests,view};
}

test('Facebook L2 미리보기와 전송은 L0와 L1을 고정하고 두 목록을 다시 확인한 뒤 L0에만 쓴다',async t=>{
  for(const legacy of [false,true]){
    const f=nestedFacebook(t,{legacy});
    f.child.message_tags=[{id:'100'}];
    assert.equal(f.view().canReply,true);
    const preview=await f.preview();
    if(legacy)f.store.remove('socialInbox','parent');
    f.nested.push({id:'502',parent:{id:f.direct},message:'다른 질문'});
    const {attempt}=await f.send(preview);
    assert.equal(attempt.status,'sent');
    for(const record of [f.store.get('socialReplyPreviews',preview.preview.id),f.store.get('socialReplyAttempts',attempt.id),attempt]){
      assert.equal(record.threadTargetId,f.target);
      assert.equal(record.directParentId,f.direct);
    }
    const saved=f.store.get('socialReplyAttempts',attempt.id);
    assert.equal(saved.externalId,f.childId);
    assert.equal(saved.parentExternalId,f.direct);
    assert.deepEqual(saved.priorOwnReplyIds,[f.direct,f.childId,'502']);
    assert.deepEqual(f.requests().filter(r=>r.endsWith('/comments')),[
      'GET '+f.edge,'GET '+f.directEdge,'GET '+f.edge,'GET '+f.directEdge,'POST '+f.edge,
    ]);
  }
});

test('Facebook L2는 장부와 무관하게 원격 L1 작성자, 루트 깊이, 게시물과 태그를 확인한다',async t=>{
  for(const [code,change] of [
    ['COMMENT_MISMATCH',f=>{f.prior.from={id:'999'};}],
    ['COMMENT_MISMATCH',f=>{delete f.prior.from;}],
    ['COMMENT_MISMATCH',f=>{f.root.parent={id:'777'};}],
    ['COMMENT_MISMATCH',f=>{f.root.object={id:'100_999'};}],
    ['COMMENT_MISMATCH',f=>{f.store.put('socialInbox','inbox',{...f.childRow,rootExternalId:'777'});}],
    ['COMMENT_UNAVAILABLE',f=>{f.root.is_hidden=true;}],
    ['CHILD_MENTIONS_OTHER',f=>{f.child.message_tags=[{id:'999'}];}],
    ['CHILD_ALREADY_ANSWERED',f=>{f.prior.created_time=f.child.created_time;}],
    ['OWN_COMMENT_PROTECTED',f=>{f.nested[0]={...f.child,from:{id:'100'}};}],
    ['DUPLICATE_THREAD_REPLY',f=>{f.prior.message='최종 답장';}],
    ['THREAD_REPLY_LIMIT',f=>{f.nested.push({...f.reply('600','이전 답장',f.prior.created_time),parent:{id:f.direct}});}],
    ['REPLY_HISTORY_INCOMPLETE',f=>{f.nested.push({...f.prior,parent:{id:f.direct}});}],
    ['REPLY_HISTORY_INCOMPLETE',f=>{f.nested.push(f.child);}],
    ['REPLY_HISTORY_INVALID',f=>{f.nested.push({...f.prior,id:'602'});}],
  ]){
    const f=nestedFacebook(t);
    change(f);
    await assert.rejects(f.preview(),{code,status:409});
    assert.ok(f.calls.every(c=>c.init.method==='GET'),code);
  }
});

test('Facebook L2는 L1이 타인이거나 L0가 최상위가 아니면 수신함에서 답장을 허용하지 않는다',t=>{
  const f=nestedFacebook(t);
  for(const row of [{...f.parentRow,isOwnComment:false,isAccountReply:true},{...f.rootRow,parentExternalId:'123'}]){
    f.store.put('socialInbox',row.id,row);
    assert.equal(f.view().canReply,false);
    assert.equal(f.view().reason,'Facebook에서 우리 답글 아래 달린 대댓글만 답장할 수 있어요.');
    f.store.put('socialInbox',row.id,row.id==='parent'?f.parentRow:f.rootRow);
  }
});

test('Facebook L2는 object가 빠지면 L0의 toplevel과 L1, L2의 stream 소속 또는 부모까지 일치하는 수집 증명을 요구한다',async t=>{
  const f=nestedFacebook(t),filters=[];
  for(const comment of [f.root,f.prior,f.child])delete comment.object;
  const prove=row=>f.store.put('socialInbox',row.id,{...row,metaPostProof:facebookPostProof(row)});
  for(const row of [f.rootRow,f.parentRow,f.childRow])prove(row);
  f.remote[f.row.nativePostId+'/comments']=url=>{
    const filter=url.searchParams.get('filter');
    filters.push(filter);
    return json({data:filter==='toplevel'?[f.root]:[f.prior,f.child]});
  };
  await f.preview();
  assert.deepEqual(filters,[]);
  f.store.put('socialInbox','root',f.rootRow);
  for(const row of [f.parentRow,f.childRow])f.store.put('socialInbox',row.id,{...row,metaPostProof:{...facebookPostProof(row),parentExternalId:'999'}});
  await f.preview();
  assert.deepEqual(filters,['toplevel','stream','stream']);
  prove(f.rootRow);
  for(const wrong of [f.prior,f.child]){
    f.remote[f.row.nativePostId+'/comments']={data:[f.prior,f.child].map(c=>c===wrong?{...c,parent:{id:'999'}}:c)};
    await assert.rejects(f.preview(),{code:'COMMENT_MISMATCH',status:409});
  }
});

test('Facebook L2 unknown은 L1 수집 행이 바뀌어도 고정된 두 목록을 재조회하고 L0에 착지한 답장만 인정한다',async t=>{
  const f=nestedFacebook(t,{legacy:true});
  f.settings.unknown=true;
  const {attempt}=await f.send(await f.preview());
  assert.equal(attempt.status,'unknown');
  assert.equal(f.service.workspace(f.member).items.find(r=>r.inboxId==='root').canReply,false);
  f.advance(11*60000);
  f.store.put('socialInbox','parent',{...f.parentRow,parentExternalId:'777',isOwnComment:false});
  const recheck=()=>f.service.recheck(f.member,{attemptId:attempt.id});
  const reconcile=()=>f.service.reconcile(f.member,{attemptId:attempt.id,remoteReplyId:f.result.id});
  f.store.put('socialInbox','inbox',{...f.childRow,parentExternalId:'444'});
  await assert.rejects(recheck(),{code:'CONNECTION_CHANGED'});
  await assert.rejects(reconcile(),{code:'CONNECTION_CHANGED'});
  f.store.put('socialInbox','inbox',f.childRow);
  f.result.parent={id:f.direct};
  f.nested.push(f.result);
  await assert.rejects(reconcile(),{code:'REPLY_PROOF_MISMATCH'});
  await assert.rejects(recheck(),{code:'RECHECK_AMBIGUOUS'});
  f.nested.pop();
  f.result.parent={id:f.target};
  f.data.push(f.result);
  const start=f.calls.length;
  const checked=await recheck();
  assert.deepEqual(f.requests().slice(start).filter(r=>r.endsWith('/comments')),['GET '+f.edge,'GET '+f.directEdge]);
  assert.equal(checked.attempt.status,'sent');
  assert.equal(checked.attempt.remoteReplyId,f.result.id);
  assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
});

test('Instagram L2는 부모가 우리 계정이어도 미리보기와 즉시 전송에서 차단한다',async t=>{
  const f=childFixture(t);
  f.remote[f.target]={id:f.target,parent_id:'299',media:{id:'200'},from:{id:'100'}};
  await assert.rejects(f.preview(),{code:'COMMENT_MISMATCH',status:409});
  await assert.rejects(f.service.quickSend(f.member,{inboxId:'inbox',revision:1,text:'답장'}),{code:'COMMENT_MISMATCH',status:409});
  assert.ok(f.calls.every(c=>c.init.method==='GET'));
});

test('Threads와 YouTube 대댓글은 미리보기와 즉시 전송 모두 원격 호출 전에 막는다',async t=>{
  for(const f of [threadsReplies(t),youtubeReplies(t)]){
    f.store.put('socialInbox','inbox',{...f.row,parentExternalId:'300'});
    await assert.rejects(f.preview(),{code:'NESTED_REPLY_UNSUPPORTED'});
    await assert.rejects(f.service.quickSend(f.member,{inboxId:'inbox',revision:1,text:'답장'}),{code:'NESTED_REPLY_UNSUPPORTED'});
    assert.equal(f.calls.length,0);
  }
});
