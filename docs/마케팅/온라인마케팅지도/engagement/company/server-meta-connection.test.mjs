import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {accountCatalog} from './account-catalog.mjs';
const canonicalUrlOf=c=>String(c.canonicalUrl||'').replace(/\/?$/,'/');
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
async function fixture(t,options={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-meta-http-'));let hook,statistics=0,permissions=['instagram_business_basic','instagram_business_manage_comments'],identity={id:'900',user_id:'100',username:'synk'},commentRows=[];const calls=[],oauthCalls=[];
  const metaConnectionFetch=async(raw,init)=>{const url=new URL(raw),path=url.pathname.replace(/^\/v[\d.]+\//,'');calls.push({path,init});const hooked=await hook?.(path,url);if(hooked instanceof Response)return hooked;if(path==='me')return json(identity);if(path==='100/media')return json({data:[{id:'600',permalink:'https://www.instagram.com/p/SYNK/'}]});if(path==='600')return json({id:'600',owner:{id:'900'}});if(path==='600/comments')return json({data:commentRows});if(path==='700/replies')return json({data:[]});throw Error('unexpected fake read');};
  const oauthFetch=async(raw,init)=>{oauthCalls.push(String(raw));if(options.oauthFetch)return options.oauthFetch(raw,init);return String(raw).includes('api.instagram.com')?json({access_token:'short-synthetic',user_id:'100',permissions}):json({access_token:'long-synthetic',expires_in:5184000});};
  const app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,origin:'https://workspace.example.test',schedule:false,metaConnectionFetch,oauthFetch,socialInboxOptions:{fetchImpl:metaConnectionFetch},collector:async(...args)=>{statistics++;if(options.collector)return options.collector(...args);throw Error('statistics must not be required for comments or publishing');},synkIdentityConfig:null,teachingConfig:null,synkCustomerIdentityConfig:null,workNotificationsEnabled:false,webPushEnabled:false,messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})},...(options.youtubeConnectionFetch?{youtubeConnectionFetch:options.youtubeConnectionFetch}:{}),...(options.threadsConnectionFetch?{threadsConnectionFetch:options.threadsConnectionFetch}:{}),...(options.clock?{clock:options.clock}:{}),...(options.legacyMapPath!==undefined?{legacyMapPath:options.legacyMapPath}:{}),...(options.legacyRecordsPath!==undefined?{legacyRecordsPath:options.legacyRecordsPath}:{})});
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const admin=app.store.createUser({email:'admin@meta.test',name:'합성 관리자',role:'admin'}),member=app.store.createUser({email:'member@meta.test',name:'합성 담당자',role:'member'});
  app.store.put('channels','ig',{id:'ig',platform:'instagram',handle:'synk',canonicalUrl:'https://www.instagram.com/synk/',ownerIds:[member.id],active:true,connectionVersion:2});
  const tokens=new Map([admin,member].map(user=>[user.id,app.store.mint('session',user.id,{csrfToken:'csrf-synthetic'},60)]));await app.start();const base='http://127.0.0.1:'+app.server.address().port;
  const request=async(user,path,input)=>{const res=await fetch(base+path,{method:input===undefined?'GET':'POST',redirect:'manual',headers:{Cookie:'synk_company_session='+tokens.get(user.id),Origin:app.origin,'X-CSRF-Token':'csrf-synthetic',...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});return {status:res.status,location:res.headers.get('location'),data:res.headers.get('content-type')?.includes('json')?await res.json():null};};
  return {app,admin,member,calls,oauthCalls,request,setHook:value=>hook=value,setPermissions:value=>permissions=value,setIdentity:value=>identity=value,setComments:value=>commentRows=value,get statistics(){return statistics;}};
}
// Synthetic legacy map and records in a temp directory removed by t.after, so importLegacy never reads files outside the repository test.
function withLegacyFiles(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-meta-legacy-'));t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const legacyMapPath=join(directory,'legacy-map.json'),legacyRecordsPath=join(directory,'legacy-records.json');
  writeFileSync(legacyMapPath,JSON.stringify({queries:{channels:{rows:[{id:'lab-instagram',brand:'SYNK LAB',country:'MN',handle:'@synk.mn',publicUrl:'https://www.instagram.com/synk.mn/',channelScope:'기존 운영',publishable:true}]}}}));
  writeFileSync(legacyRecordsPath,JSON.stringify({posts:[{id:'p-core2',channelId:'lab-instagram',title:'합성 예전 게시물'}],snapshots:[],channelSnapshots:[]}));
  return {legacyMapPath,legacyRecordsPath};
}
const input={accessToken:'manual-synthetic',authType:'instagram-login',accountId:'100',scope:'forged',expiresAt:'2099-01-01'};
test('HTTP direct Meta connection verifies the account and capability without trusting client scope or running statistics',async t=>{
  const f=await fixture(t);assert.equal((await f.request(f.member,'/api/channels/ig/connection',input)).status,403);assert.equal(f.calls.length,0);
  const result=await f.request(f.admin,'/api/channels/ig/connection',input);assert.equal(result.status,200);const credential=f.app.store.secret('channel:ig');assert.equal(credential.scope,'');assert.equal(credential.expiresAt,null);assert.equal(credential.appScopedId,'900');assert.equal(credential.capabilityVerification.commentsRead,true);assert.equal(f.app.store.get('channels','ig').externalId,'100');assert.equal(f.statistics,0);assert.equal(f.app.store.get('socialInboxConnections','ig'),null);
  assert.equal(f.app.socialInboxProvider.configure(f.admin,{channelId:'ig',enabled:true}).canSync,true);assert.ok(!JSON.stringify((await f.request(f.admin,'/api/state')).data).includes('manual-synthetic'));
});
test('HTTP Meta verification cannot save after the requesting session is revoked or channel is reconnected',async t=>{
  for(const change of ['session','version']){const f=await fixture(t);f.setHook(path=>{if(path!=='600/comments')return;if(change==='session')f.app.store.revokeUser(f.admin.id);else f.app.store.put('channels','ig',{...f.app.store.get('channels','ig'),connectionVersion:3});});const r=await f.request(f.admin,'/api/channels/ig/connection',input);assert.equal(r.status,change==='session'?401:409);assert.equal(f.app.store.secret('channel:ig'),null);}
});
test('comment OAuth intention is state-bound and saves exact grant/identity without requiring insights',async t=>{
  const f=await fixture(t);f.app.store.setSecret('provider:instagram',{clientId:'synthetic-app',clientSecret:'synthetic-secret'});
  const started=await f.request(f.admin,'/api/oauth/instagram/start?channelId=ig&comments=1');assert.equal(started.status,302);const authUrl=new URL(started.location);assert.ok(authUrl.searchParams.get('scope').includes('instagram_business_manage_comments'));
  const done=await f.request(f.admin,'/api/oauth/instagram/callback?state='+encodeURIComponent(authUrl.searchParams.get('state'))+'&code=synthetic-code');assert.equal(done.status,302);assert.match(done.location,/connectionPurpose=comments/);assert.equal(f.statistics,0);assert.equal(f.app.store.all('runs').length,0);assert.equal(f.app.store.secret('channel:ig').accountId,'100');assert.equal(f.app.store.secret('channel:ig').scope,'instagram_business_basic instagram_business_manage_comments');assert.equal(f.app.store.get('channels','ig').connectionVersion,3);
});

const setupInstagram=f=>f.app.store.setSecret('provider:instagram',{clientId:'synthetic-app',clientSecret:'synthetic-secret'});
async function oauthStart(f,platform='instagram',channelId='ig',purpose='publishing'){
  const result=await f.request(f.admin,`/api/oauth/${platform}/start?channelId=${channelId}&${purpose}=1`);assert.equal(result.status,302);return new URL(result.location);
}
const oauthFinish=(f,url,platform='instagram',extra='')=>f.request(f.admin,`/api/oauth/${platform}/callback?state=${encodeURIComponent(url.searchParams.get('state'))}&code=synthetic-code${extra}`);

test('publishing OAuth verifies only granted publishing capability without a statistics request or automatic enablement',async t=>{
  const f=await fixture(t);setupInstagram(f);f.setPermissions(['instagram_business_basic','instagram_business_content_publish']);
  const url=await oauthStart(f);assert.deepEqual(url.searchParams.get('scope').split(','),['instagram_business_basic','instagram_business_content_publish']);
  const result=await oauthFinish(f,url);assert.match(result.location,/connectionPurpose=publishing/);assert.equal(f.statistics,0);assert.equal(f.app.store.all('runs').length,0);assert.deepEqual(f.calls.map(call=>call.path),['me']);
  const credential=f.app.store.secret('channel:ig');assert.equal(credential.accountId,'100');assert.equal(credential.appScopedId,'900');assert.equal(credential.scope,'instagram_business_basic instagram_business_content_publish');assert.ok(credential.permissionsVerifiedAt);assert.equal(credential.metaIdentityVersion,1);
  assert.equal(f.app.store.get('socialDirectConnections','ig'),null);assert.equal(f.app.store.get('socialInboxConnections','ig'),null);assert.equal(f.app.store.get('channels','ig').connectionVersion,3);
  const publicState=JSON.stringify((await f.request(f.admin,'/api/state')).data);assert.ok(!publicState.includes('short-synthetic'));assert.ok(!publicState.includes('long-synthetic'));
});

test('publishing OAuth preserves server-verified existing scopes while ignoring browser scope claims',async t=>{
  const f=await fixture(t);setupInstagram(f);
  f.app.store.setSecret('channel:ig',{scope:'instagram_business_manage_comments instagram_business_manage_insights forged',permissionsVerifiedAt:'2026-10-13T00:00:00.000Z'});
  const url=await oauthStart(f),scopes=url.searchParams.get('scope').split(',');assert.ok(scopes.includes('instagram_business_manage_comments'));assert.ok(scopes.includes('instagram_business_manage_insights'));assert.ok(!scopes.includes('forged'));
  const result=await oauthFinish(f,url,'instagram','&scope=instagram_business_content_publish&permissionsVerifiedAt=2099-01-01&publishing=1');
  assert.match(result.location,/connectionError=/);assert.ok(!result.location.includes('long-synthetic'));assert.equal(f.app.store.secret('channel:ig').permissionsVerifiedAt,'2026-10-13T00:00:00.000Z');assert.equal(f.app.store.get('channels','ig').connectionVersion,2);assert.equal(f.statistics,0);
});

async function connectedManualComments(f,{enabled=true}={}){
  setupInstagram(f);assert.equal((await f.request(f.admin,'/api/channels/ig/connection',input)).status,200);
  if(enabled)assert.equal(f.app.socialInboxProvider.configure(f.admin,{channelId:'ig',enabled:true}).canSync,true);
  return {credentials:structuredClone(f.app.store.secret('channel:ig')),credentialCiphertext:f.app.store.db.prepare('SELECT ciphertext FROM credentials WHERE id=?').get('channel:ig').ciphertext,channel:structuredClone(f.app.store.get('channels','ig')),inbox:structuredClone(f.app.store.get('socialInboxConnections','ig'))};
}
const combinedInstagramScopes=['instagram_business_basic','instagram_business_content_publish','instagram_business_manage_comments'];

test('publishing OAuth preserves proven manual comment permissions and keeps the same account inbox running',async t=>{
  const f=await fixture(t),before=await connectedManualComments(f);assert.equal(before.credentials.permissionsVerifiedAt,null);assert.equal(before.credentials.scope,'');
  f.setPermissions(combinedInstagramScopes);const url=await oauthStart(f);assert.ok(url.searchParams.get('scope').split(',').includes('instagram_business_manage_comments'));
  const done=await oauthFinish(f,url);assert.match(done.location,/connectionPurpose=publishing/);
  const channel=f.app.store.get('channels','ig'),credentials=f.app.store.secret('channel:ig'),inbox=f.app.store.get('socialInboxConnections','ig');
  assert.ok(credentials.scope.includes('instagram_business_manage_comments'));assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,channel.connectionVersion);assert.notEqual(inbox.version,before.inbox.version);assert.equal(inbox.progress,null);assert.equal(f.app.socialInboxProvider.capability(channel).canSync,true);assert.equal(f.app.store.get('socialDirectConnections','ig'),null);assert.equal(f.statistics,0);
});

test('missing retained comment grant refuses publishing OAuth without replacing existing credentials or inbox settings',async t=>{
  const f=await fixture(t),before=await connectedManualComments(f);f.setPermissions(['instagram_business_basic','instagram_business_content_publish']);
  const done=await oauthFinish(f,await oauthStart(f));assert.match(done.location,/connectionError=/);
  assert.deepEqual(f.app.store.secret('channel:ig'),before.credentials);assert.equal(f.app.store.db.prepare('SELECT ciphertext FROM credentials WHERE id=?').get('channel:ig').ciphertext,before.credentialCiphertext);assert.deepEqual(f.app.store.get('channels','ig'),before.channel);assert.deepEqual(f.app.store.get('socialInboxConnections','ig'),before.inbox);assert.equal(f.app.socialInboxProvider.capability(before.channel).canSync,true);
});

test('publishing OAuth retains verified comments even when automatic comment collection is off',async t=>{
  for(const explicitlyDisabled of [false,true]){const f=await fixture(t);await connectedManualComments(f,{enabled:false});if(explicitlyDisabled)f.app.socialInboxProvider.configure(f.admin,{channelId:'ig',enabled:false});const inbox=structuredClone(f.app.store.get('socialInboxConnections','ig'));f.setPermissions(combinedInstagramScopes);const url=await oauthStart(f);
    assert.ok(url.searchParams.get('scope').split(',').includes('instagram_business_manage_comments'));assert.match((await oauthFinish(f,url)).location,/connectionPurpose=publishing/);assert.deepEqual(f.app.store.get('socialInboxConnections','ig'),inbox);assert.ok(f.app.store.secret('channel:ig').scope.includes('instagram_business_manage_comments'));
  }
});

test('comment settings changed during publishing OAuth invalidate the callback before credentials can be replaced',async t=>{
  for(const phase of ['before-exchange','during-identity']){const f=await fixture(t),before=await connectedManualComments(f);f.setPermissions(combinedInstagramScopes);const url=await oauthStart(f);
    let changedInbox;const disable=()=>{f.app.socialInboxProvider.configure(f.admin,{channelId:'ig',enabled:false});changedInbox=structuredClone(f.app.store.get('socialInboxConnections','ig'));};if(phase==='before-exchange')disable();else f.setHook(path=>{if(path==='me')disable();});
    const done=await oauthFinish(f,url);assert.match(done.location,/connectionError=/);assert.deepEqual(f.app.store.secret('channel:ig'),before.credentials);assert.equal(f.app.store.db.prepare('SELECT ciphertext FROM credentials WHERE id=?').get('channel:ig').ciphertext,before.credentialCiphertext);assert.deepEqual(f.app.store.get('channels','ig'),before.channel);assert.equal(f.app.store.get('socialInboxConnections','ig').enabled,false);assert.deepEqual(f.app.store.get('socialInboxConnections','ig'),changedInbox);if(phase==='before-exchange')assert.equal(f.oauthCalls.length,0);
  }
});

test('retained comment OAuth rejects a different account and preserves the existing encrypted connection and inbox',async t=>{
  const f=await fixture(t),before=await connectedManualComments(f);f.setPermissions(combinedInstagramScopes);const url=await oauthStart(f);f.setIdentity({id:'901',user_id:'101',username:'other-account'});
  assert.match((await oauthFinish(f,url)).location,/connectionError=/);assert.equal(f.app.store.db.prepare('SELECT ciphertext FROM credentials WHERE id=?').get('channel:ig').ciphertext,before.credentialCiphertext);assert.deepEqual(f.app.store.get('channels','ig'),before.channel);assert.deepEqual(f.app.store.get('socialInboxConnections','ig'),before.inbox);
});

test('publishing permission upgrade retains collected comments and sent ledger while the restarted scan deduplicates them',async t=>{
  const f=await fixture(t);await connectedManualComments(f);f.setComments([{id:'700',text:'합성 문의',from:{id:'800',username:'synthetic-reader'},replies:{data:[]}}]);
  const collected=await f.request(f.admin,'/api/social/inbox/provider/sync',{channelId:'ig'});assert.equal(collected.status,200);const rows=f.app.store.all('socialInbox');assert.equal(rows.length,1);const row=rows[0];
  f.app.store.put('socialReplyAttempts','synthetic-sent',{id:'synthetic-sent',inboxId:row.id,status:'sent',providerReplyId:'701'});f.app.store.put('socialReplyDedupe','synthetic-dedupe',{id:'synthetic-dedupe',attemptId:'synthetic-sent',status:'sent'});
  const before={rows:structuredClone(f.app.store.all('socialInbox')),attempts:structuredClone(f.app.store.all('socialReplyAttempts')),dedupe:structuredClone(f.app.store.all('socialReplyDedupe'))};assert.ok(f.app.store.get('socialInboxConnections','ig').progress);
  f.setPermissions(combinedInstagramScopes);assert.match((await oauthFinish(f,await oauthStart(f))).location,/connectionPurpose=publishing/);
  assert.deepEqual(f.app.store.all('socialInbox'),before.rows);assert.deepEqual(f.app.store.all('socialReplyAttempts'),before.attempts);assert.deepEqual(f.app.store.all('socialReplyDedupe'),before.dedupe);assert.equal(f.app.store.get('socialInboxConnections','ig').progress,null);
  const repeated=await f.request(f.admin,'/api/social/inbox/provider/sync',{channelId:'ig'});assert.equal(repeated.status,200);assert.equal(f.app.store.all('socialInbox').length,1);assert.equal(f.app.store.all('socialInbox')[0].id,row.id);assert.deepEqual(f.app.store.all('socialReplyAttempts'),before.attempts);assert.deepEqual(f.app.store.all('socialReplyDedupe'),before.dedupe);assert.ok(f.calls.every(call=>call.init.method==='GET'));
});

test('callback query cannot change a comment flow into a publishing flow and state cannot be reused',async t=>{
  const f=await fixture(t);setupInstagram(f);const url=await oauthStart(f,'instagram','ig','comments');
  const result=await oauthFinish(f,url,'instagram','&publishing=1');assert.match(result.location,/connectionPurpose=comments/);assert.doesNotMatch(result.location,/connectionPurpose=publishing/);assert.ok(!f.app.store.secret('channel:ig').scope.includes('content_publish'));
  const before=f.oauthCalls.length,repeated=await oauthFinish(f,url);assert.equal(repeated.status,403);assert.equal(f.oauthCalls.length,before);
});

test('manual token submission cannot forge a publishing grant or permission verification',async t=>{
  const f=await fixture(t);const result=await f.request(f.admin,'/api/channels/ig/connection',{...input,publishing:true,scope:'instagram_business_basic instagram_business_content_publish',permissionsVerifiedAt:'2099-01-01T00:00:00Z',metaIdentityVersion:1});assert.equal(result.status,200);
  const credential=f.app.store.secret('channel:ig');assert.equal(credential.scope,'');assert.equal(credential.permissionsVerifiedAt,null);assert.equal(f.app.socialProvider.capability(f.app.store.get('channels','ig')).canPublish,false);assert.equal(f.statistics,0);
});

test('OAuth state binds the channel generation before exchange and again during identity verification',async t=>{
  for(const phase of ['before-exchange','during-identity']){
    const f=await fixture(t);setupInstagram(f);f.setPermissions(['instagram_business_basic','instagram_business_content_publish']);const url=await oauthStart(f);
    const change=()=>f.app.store.put('channels','ig',{...f.app.store.get('channels','ig'),connectionVersion:3});
    if(phase==='before-exchange')change();else f.setHook(path=>{if(path==='me')change();});
    const result=await oauthFinish(f,url);assert.match(result.location,/connectionError=/);assert.equal(f.app.store.secret('channel:ig'),null);assert.equal(f.statistics,0);if(phase==='before-exchange')assert.equal(f.oauthCalls.length,0);
  }
});

test('publishing OAuth refuses a different Meta identity or a revoked employee session',async t=>{
  for(const change of ['identity','session']){
    const f=await fixture(t);setupInstagram(f);f.setPermissions(['instagram_business_basic','instagram_business_content_publish']);const url=await oauthStart(f);
    if(change==='identity')f.setIdentity({id:'901',user_id:'101',username:'someone_else'});else f.setHook(path=>{if(path==='me')f.app.store.revokeUser(f.admin.id);});
    const result=await oauthFinish(f,url);assert.match(result.location,/connectionError=/);assert.equal(f.app.store.secret('channel:ig'),null);assert.equal(f.app.store.get('channels','ig').connectionVersion,2);assert.equal(f.statistics,0);
  }
});

const youtubeId='UC'+'A'.repeat(22),youtubeOther='UC'+'B'.repeat(22),youtubeScopes='https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload';
function setupYouTube(f){f.app.store.put('channels','yt',{id:'yt',platform:'youtube',handle:'@synk',canonicalUrl:'https://www.youtube.com/@synk',externalId:youtubeId,ownerIds:[f.admin.id],active:true,connectionVersion:2});f.app.store.setSecret('provider:youtube',{clientId:'synthetic-google-app',clientSecret:'synthetic-google-secret'});}

test('YouTube publishing OAuth stores only server-observed channel ownership and skips analytics',async t=>{
  const reads=[],f=await fixture(t,{oauthFetch:async()=>json({access_token:'synthetic-google-token',refresh_token:'synthetic-google-refresh',expires_in:3600,scope:youtubeScopes}),youtubeConnectionFetch:async(raw,init)=>{reads.push({url:new URL(raw),init});return json({items:[{id:youtubeId}]});}});setupYouTube(f);
  const url=await oauthStart(f,'youtube','yt');assert.ok(url.searchParams.get('scope').includes('youtube.upload'));
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionPurpose=publishing/);assert.equal(reads.length,2);assert.equal(reads[0].url.searchParams.get('id'),youtubeId);assert.equal(reads[1].url.searchParams.get('mine'),'true');assert.equal(f.statistics,0);assert.equal(f.app.store.all('runs').length,0);
  const credential=f.app.store.secret('channel:yt');assert.equal(credential.accountId,youtubeId);assert.equal(credential.scope,youtubeScopes);assert.equal(credential.authType,'google-oauth');assert.ok(credential.permissionsVerifiedAt);assert.equal(credential.refreshToken,'synthetic-google-refresh');assert.equal(f.app.store.get('channels','yt').connectionVersion,3);
  for(const call of reads){assert.equal(call.init.headers.Authorization,'Bearer synthetic-google-token');assert.ok(!call.url.href.includes('synthetic-google-token'));}
  assert.equal(f.app.store.get('socialDirectConnections','yt'),null);
});

test('YouTube callback cannot accept forged upload scope or an unrelated owned channel',async t=>{
  for(const kind of ['scope','identity']){
    let reads=0;const f=await fixture(t,{oauthFetch:async()=>json({access_token:'synthetic-google-token',expires_in:3600,scope:kind==='scope'?'https://www.googleapis.com/auth/youtube.readonly':youtubeScopes}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:reads===1?youtubeId:youtubeOther}]});}});setupYouTube(f);
    const result=await oauthFinish(f,await oauthStart(f,'youtube','yt'),'youtube','&scope='+encodeURIComponent(youtubeScopes)+'&accountId='+youtubeId+'&permissionsVerifiedAt=2099-01-01');assert.match(result.location,/connectionError=/);assert.equal(f.app.store.secret('channel:yt'),null);assert.equal(f.app.store.get('channels','yt').connectionVersion,2);assert.equal(f.statistics,0);assert.equal(reads,kind==='scope'?0:2);
  }
});

const youtubeForce='https://www.googleapis.com/auth/youtube.force-ssl';
function existingYouTubeUpload(f,{inbox=false}={}){
  setupYouTube(f);
  f.app.store.setSecret('channel:yt',{accessToken:'existing-upload-token',refreshToken:'existing-upload-refresh',authType:'google-oauth',accountId:youtubeId,scope:youtubeScopes,expiresAt:'2099-01-01T00:00:00.000Z',permissionsVerifiedAt:'2026-12-01T00:00:00.000Z'});
  if(inbox)f.app.store.put('socialInboxConnections','yt',{id:'yt',enabled:true,version:'inbox-v1',connectionVersion:2,updatedBy:f.admin.id,progress:null});
}
test('YouTube comment reconnect refuses a partial Google consent and keeps the existing upload token',async t=>{
  let reads=0;const f=await fixture(t,{oauthFetch:async()=>json({access_token:'partial-google-token',refresh_token:'partial-refresh',expires_in:3600,scope:'https://www.googleapis.com/auth/youtube.readonly '+youtubeForce}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  existingYouTubeUpload(f,{inbox:true});
  const url=await oauthStart(f,'youtube','yt','comments'),scope=url.searchParams.get('scope').split(' ');assert.ok(scope.includes(youtubeForce));assert.ok(scope.includes('https://www.googleapis.com/auth/youtube.upload'),'the existing upload grant is asked again');
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/);assert.equal(reads,0);
  const credential=f.app.store.secret('channel:yt');assert.equal(credential.accessToken,'existing-upload-token');assert.equal(credential.scope,youtubeScopes);assert.equal(credential.refreshToken,'existing-upload-refresh');
  assert.equal(f.app.store.get('channels','yt').connectionVersion,2);assert.equal(f.app.store.get('socialInboxConnections','yt').version,'inbox-v1');
});
test('YouTube comment reconnect with full consent stores upload and force-ssl and keeps the enabled inbox bound',async t=>{
  const full=youtubeScopes+' '+youtubeForce;const f=await fixture(t,{oauthFetch:async()=>json({access_token:'full-google-token',refresh_token:'full-refresh',expires_in:3600,scope:full}),youtubeConnectionFetch:async()=>json({items:[{id:youtubeId}]})});
  existingYouTubeUpload(f,{inbox:true});
  const result=await oauthFinish(f,await oauthStart(f,'youtube','yt','comments'),'youtube');assert.match(result.location,/connectionPurpose=comments/);
  const credential=f.app.store.secret('channel:yt');assert.equal(credential.accessToken,'full-google-token');assert.ok(credential.scope.split(' ').includes('https://www.googleapis.com/auth/youtube.upload'));assert.ok(credential.scope.split(' ').includes(youtubeForce));
  assert.equal(f.app.store.get('channels','yt').connectionVersion,3);
  const inbox=f.app.store.get('socialInboxConnections','yt');assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,3);assert.notEqual(inbox.version,'inbox-v1');
  assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','yt')).canSync,true);
});

const youtubeAnalytics='https://www.googleapis.com/auth/yt-analytics.readonly',youtubeStats='https://www.googleapis.com/auth/youtube.readonly '+youtubeAnalytics;
const youtubeStatistics=async()=>({channel:{externalId:youtubeId,displayName:'SYNK'},posts:[],snapshots:[],coverage:{status:'complete'},warnings:[]});
function existingYouTubeComments(f,scope){
  setupYouTube(f);
  f.app.store.setSecret('channel:yt',{accessToken:'existing-comment-token',refreshToken:'existing-comment-refresh',authType:'google-oauth',accountId:youtubeId,scope,expiresAt:'2099-01-01T00:00:00.000Z',permissionsVerifiedAt:'2026-12-01T00:00:00.000Z'});
  f.app.store.put('socialInboxConnections','yt',{id:'yt',enabled:true,version:'inbox-v1',connectionVersion:2,updatedBy:f.admin.id,progress:null});
}
test('a YouTube statistics reconnect keeps comment collection bound when Google returns force-ssl again',async t=>{
  let reads=0;const scope=youtubeStats+' '+youtubeForce;
  const f=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'stats-google-token',refresh_token:'stats-refresh',expires_in:3600,scope}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  existingYouTubeComments(f,scope);
  const url=await oauthStart(f,'youtube','yt','statistics'),requested=url.searchParams.get('scope').split(' ');assert.ok(requested.includes(youtubeForce),'the verified comment grant is asked again');assert.ok(requested.includes(youtubeAnalytics));
  const result=await oauthFinish(f,url,'youtube');assert.doesNotMatch(result.location,/connectionError=/);assert.equal(f.statistics,1);assert.equal(reads,2,'the kept comment grant proves channel ownership again');
  const credential=f.app.store.secret('channel:yt');assert.equal(credential.accessToken,'stats-google-token');assert.ok(credential.permissionsVerifiedAt);
  assert.equal(f.app.store.get('channels','yt').connectionVersion,3);
  const inbox=f.app.store.get('socialInboxConnections','yt');assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,3);assert.notEqual(inbox.version,'inbox-v1');
  assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','yt')).canSync,true,'collection continues after the statistics reconnect');
});
// GA1: a statistics reconnect asks again for every grant the stored token holds and refuses a consent that drops one.
function assertYouTubeKept(f,token,scope,{inbox=true}={}){
  const credential=f.app.store.secret('channel:yt');assert.equal(credential.accessToken,token,'the existing token is kept');assert.equal(credential.scope,scope);
  assert.equal(f.app.store.get('channels','yt').connectionVersion,2,'the channel generation is untouched');
  if(inbox){const binding=f.app.store.get('socialInboxConnections','yt');assert.equal(binding.version,'inbox-v1');assert.equal(binding.connectionVersion,2);assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','yt')).canSync,true,'collection keeps running on the old token');}
}
test('a YouTube statistics reconnect of a force-ssl channel refuses a consent without force-ssl and keeps the token and inbox binding',async t=>{
  let reads=0;const existing=youtubeStats+' '+youtubeForce;
  const f=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'stats-google-token',refresh_token:'stats-refresh',expires_in:3600,scope:youtubeStats}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  existingYouTubeComments(f,existing);
  const url=await oauthStart(f,'youtube','yt','statistics');assert.ok(url.searchParams.get('scope').split(' ').includes(youtubeForce),'force-ssl is asked again');
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/,'the partial consent is refused');assert.equal(reads,0);assert.equal(f.statistics,0);
  assertYouTubeKept(f,'existing-comment-token',existing);
});
test('a YouTube statistics reconnect of an upload channel refuses a consent without youtube.upload',async t=>{
  let reads=0;const existing=youtubeScopes+' '+youtubeAnalytics;
  const f=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'stats-google-token',refresh_token:'stats-refresh',expires_in:3600,scope:youtubeStats}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  setupYouTube(f);f.app.store.setSecret('channel:yt',{accessToken:'existing-upload-token',refreshToken:'existing-upload-refresh',authType:'google-oauth',accountId:youtubeId,scope:existing,expiresAt:'2099-01-01T00:00:00.000Z',permissionsVerifiedAt:'2026-12-01T00:00:00.000Z'});
  const url=await oauthStart(f,'youtube','yt','statistics');assert.ok(url.searchParams.get('scope').split(' ').includes('https://www.googleapis.com/auth/youtube.upload'),'upload is asked again');
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/);assert.equal(reads,0);assert.equal(f.statistics,0);
  assertYouTubeKept(f,'existing-upload-token',existing,{inbox:false});
  // Without permissionsVerifiedAt the stored scope still counts as an existing upload grant.
  f.app.store.setSecret('channel:yt',{accessToken:'existing-upload-token',refreshToken:'existing-upload-refresh',authType:'google-oauth',accountId:youtubeId,scope:existing,expiresAt:'2099-01-01T00:00:00.000Z'});
  const again=await oauthFinish(f,await oauthStart(f,'youtube','yt','statistics'),'youtube');assert.match(again.location,/connectionError=/);assertYouTubeKept(f,'existing-upload-token',existing,{inbox:false});
});
test('a YouTube statistics reconnect of a channel that never had force-ssl or upload works as before',async t=>{
  let reads=0;
  const f=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'stats-google-token',refresh_token:'stats-refresh',expires_in:3600,scope:youtubeStats}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  setupYouTube(f);f.app.store.setSecret('channel:yt',{accessToken:'existing-stats-token',refreshToken:'existing-stats-refresh',authType:'google-oauth',accountId:youtubeId,scope:youtubeStats,expiresAt:'2099-01-01T00:00:00.000Z'});
  const url=await oauthStart(f,'youtube','yt','statistics'),requested=url.searchParams.get('scope').split(' ');assert.ok(!requested.includes(youtubeForce));assert.ok(!requested.includes('https://www.googleapis.com/auth/youtube.upload'));
  const result=await oauthFinish(f,url,'youtube');assert.doesNotMatch(result.location,/connectionError=/);assert.equal(f.statistics,1);
  assert.equal(f.app.store.secret('channel:yt').accessToken,'stats-google-token');assert.equal(f.app.store.get('channels','yt').connectionVersion,3);
  assert.equal(f.app.store.get('socialInboxConnections','yt'),null,'no comment binding is claimed');
  // A channel that had no Google token at all is not verified again either.
  const fresh=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'first-google-token',refresh_token:'first-refresh',expires_in:3600,scope:youtubeStats}),youtubeConnectionFetch:async()=>{throw Error('no verification for a first statistics connection');}});
  setupYouTube(fresh);const first=await oauthFinish(fresh,await oauthStart(fresh,'youtube','yt','statistics'),'youtube');assert.doesNotMatch(first.location,/connectionError=/);assert.equal(fresh.app.store.secret('channel:yt').accessToken,'first-google-token');
  assert.equal(reads,2,'the kept Analytics grant is proven again with channels.list');
});
test('a YouTube comment reconnect of a channel that reads Analytics refuses a consent that drops yt-analytics',async t=>{
  let reads=0;const f=await fixture(t,{oauthFetch:async()=>json({access_token:'partial-google-token',refresh_token:'partial-refresh',expires_in:3600,scope:'https://www.googleapis.com/auth/youtube.readonly '+youtubeForce}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  setupYouTube(f);f.app.store.setSecret('channel:yt',{accessToken:'existing-stats-token',refreshToken:'existing-stats-refresh',authType:'google-oauth',scope:youtubeStats,expiresAt:'2099-01-01T00:00:00.000Z'});
  const url=await oauthStart(f,'youtube','yt','comments');assert.ok(url.searchParams.get('scope').split(' ').includes(youtubeAnalytics));
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/);assert.equal(reads,0);
  assert.equal(f.app.store.secret('channel:yt').accessToken,'existing-stats-token');assert.equal(f.app.store.get('channels','yt').connectionVersion,2);
  const upload=await oauthStart(f,'youtube','yt','publishing');assert.ok(upload.searchParams.get('scope').split(' ').includes(youtubeAnalytics),'an upload reconnect asks for the kept Analytics grant too');
});

function existingYouTubeWithoutVerifiedAt(f,scope){
  setupYouTube(f);
  f.app.store.setSecret('channel:yt',{accessToken:'existing-unverified-token',refreshToken:'existing-unverified-refresh',authType:'google-oauth',accountId:youtubeId,scope,expiresAt:'2099-01-01T00:00:00.000Z'});
  f.app.store.put('socialInboxConnections','yt',{id:'yt',enabled:true,version:'inbox-v1',connectionVersion:2,updatedBy:f.admin.id,progress:null});
}
test('a YouTube statistics or upload reconnect keeps comment collection for a force-ssl token saved without permissionsVerifiedAt',async t=>{
  for(const purpose of ['statistics','publishing']){
    const granted=purpose==='statistics'?youtubeStats+' '+youtubeForce:youtubeScopes+' '+youtubeForce;let reads=0;
    const f=await fixture(t,{collector:youtubeStatistics,oauthFetch:async()=>json({access_token:'reconnect-google-token',refresh_token:'reconnect-refresh',expires_in:3600,scope:granted}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
    existingYouTubeWithoutVerifiedAt(f,purpose==='statistics'?youtubeStats+' '+youtubeForce:youtubeScopes+' '+youtubeForce);
    assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','yt')).canSync,true,'the old token was collecting');
    const url=await oauthStart(f,'youtube','yt',purpose);assert.ok(url.searchParams.get('scope').split(' ').includes(youtubeForce),purpose+': force-ssl is asked again');
    const result=await oauthFinish(f,url,'youtube');assert.doesNotMatch(result.location,/connectionError=/);assert.equal(reads,2,purpose+': the kept grant proves ownership again');
    assert.equal(f.app.store.get('channels','yt').connectionVersion,3);
    const inbox=f.app.store.get('socialInboxConnections','yt');assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,3,purpose+': the inbox moves to the new connection');assert.notEqual(inbox.version,'inbox-v1');
    assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','yt')).canSync,true,purpose+': collection continues');
  }
});
test('a YouTube comment reconnect of a channel that reads Analytics refuses a consent that drops youtube.readonly',async t=>{
  let reads=0;const f=await fixture(t,{oauthFetch:async()=>json({access_token:'partial-google-token',refresh_token:'partial-refresh',expires_in:3600,scope:youtubeAnalytics+' '+youtubeForce}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  setupYouTube(f);f.app.store.setSecret('channel:yt',{accessToken:'existing-stats-token',refreshToken:'existing-stats-refresh',authType:'google-oauth',scope:youtubeStats,expiresAt:'2099-01-01T00:00:00.000Z'});
  const url=await oauthStart(f,'youtube','yt','comments'),requested=url.searchParams.get('scope').split(' ');assert.ok(requested.includes(youtubeAnalytics));assert.ok(requested.includes('https://www.googleapis.com/auth/youtube.readonly'));
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/);assert.equal(reads,0);
  assert.equal(f.app.store.secret('channel:yt').accessToken,'existing-stats-token');assert.equal(f.app.store.get('channels','yt').connectionVersion,2);
});
test('GPT-GA1: a comment reconnect of a readonly + force-ssl channel refuses a consent that returns only force-ssl and keeps the token',async t=>{
  let reads=0;const existing='https://www.googleapis.com/auth/youtube.readonly '+youtubeForce;
  const f=await fixture(t,{oauthFetch:async()=>json({access_token:'partial-google-token',refresh_token:'partial-refresh',expires_in:3600,scope:youtubeForce}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  existingYouTubeComments(f,existing);
  const url=await oauthStart(f,'youtube','yt','comments');assert.ok(url.searchParams.get('scope').split(' ').includes('https://www.googleapis.com/auth/youtube.readonly'),'readonly is asked again');
  const result=await oauthFinish(f,url,'youtube');assert.match(result.location,/connectionError=/,'the partial consent is refused');assert.equal(reads,0);
  assertYouTubeKept(f,'existing-comment-token',existing);
  // Saved without permissionsVerifiedAt the stored readonly grant is kept all the same.
  f.app.store.setSecret('channel:yt',{accessToken:'existing-comment-token',refreshToken:'existing-comment-refresh',authType:'google-oauth',accountId:youtubeId,scope:existing,expiresAt:'2099-01-01T00:00:00.000Z'});
  const again=await oauthFinish(f,await oauthStart(f,'youtube','yt','comments'),'youtube');assert.match(again.location,/connectionError=/);assertYouTubeKept(f,'existing-comment-token',existing);
});

// ───────── Threads OAuth (start/callback, server-side state, /me id pinning, inbox binding) ─────────
const threadsId='17841400000000001';
async function threadsFixture(t,{me={id:threadsId,username:'synk'},repliesStatus=200,limitStatus=200,limitBody=null}={}){
  const reads=[],exchanges=[];
  const f=await fixture(t,{
    oauthFetch:async(raw,init)=>{const url=new URL(raw);exchanges.push({url,init});
      // The short-lived answer carries a 64-bit user_id as a JSON number: it must never become the account id.
      if(url.pathname==='/oauth/access_token')return new Response('{"access_token":"short-threads-synthetic","user_id":17841400000000001}',{status:200,headers:{'content-type':'application/json'}});
      return json({access_token:'long-threads-synthetic',token_type:'bearer',expires_in:5184000});},
    threadsConnectionFetch:async(raw,init)=>{const url=new URL(raw);reads.push({url,init});const path=url.pathname.replace(/^\/v1\.0\//,'');
      if(path==='me')return json(me);if(path.endsWith('/threads'))return json({data:[]});
      if(path.endsWith('/replies'))return new Response(JSON.stringify(repliesStatus===200?{data:[]}:{error:{code:10}}),{status:repliesStatus,headers:{'content-type':'application/json'}});
      // Meta answers quota_usage/config only with threads_content_publish and reply_quota_usage/reply_config only with
      // threads_manage_replies too: this non-destructive read is the write-grant proof.
      if(path.endsWith('/threads_publishing_limit'))return new Response(JSON.stringify(limitBody||(limitStatus===200?{data:[{quota_usage:0,config:{quota_total:250,quota_duration:86400},reply_quota_usage:0,reply_config:{quota_total:1000,quota_duration:86400}}]}:{error:{code:10}})),{status:limitStatus,headers:{'content-type':'application/json'}});
      throw Error('unexpected threads read '+path);}});
  f.app.store.put('channels','th',{id:'th',platform:'threads',handle:'synk',canonicalUrl:'https://www.threads.com/@synk',ownerIds:[f.member.id],active:true,connectionVersion:2});
  f.app.store.setSecret('provider:threads',{clientId:'synthetic-threads-app',clientSecret:'synthetic-threads-secret'});
  return Object.assign(f,{reads,exchanges});
}

test('Threads provider settings and state list Threads; the OAuth start asks for every comment scope with server-bound state',async t=>{
  const f=await threadsFixture(t);
  assert.equal((await f.request(f.admin,'/api/settings/provider',{platform:'threads',clientId:'synthetic-threads-app',clientSecret:'synthetic-threads-secret'})).status,200);
  const state=(await f.request(f.admin,'/api/state')).data;const provider=state.oauthProviders.find(item=>item.id==='threads');
  assert.equal(provider.configured,true);assert.equal(provider.redirectUri,'https://workspace.example.test/api/oauth/threads/callback');assert.ok(!JSON.stringify(state).includes('synthetic-threads-secret'));
  const url=await oauthStart(f,'threads','th','comments');assert.equal(url.origin+url.pathname,'https://threads.net/oauth/authorize');
  assert.deepEqual(url.searchParams.get('scope').split(','),['threads_basic','threads_read_replies','threads_manage_replies','threads_content_publish']);
});

test('Threads comment OAuth saves the /me string id and only proven read and write scopes; callback query cannot change the purpose',async t=>{
  const f=await threadsFixture(t),url=await oauthStart(f,'threads','th','comments');
  const done=await oauthFinish(f,url,'threads','%23_&publishing=1&comments=0&scope=threads_delete');assert.equal(done.status,302);assert.match(done.location,/connected=th/);assert.match(done.location,/connectionPurpose=comments/);
  assert.equal(new URLSearchParams(f.exchanges[0].init.body).get('code'),'synthetic-code');
  assert.deepEqual(f.reads.map(read=>read.url.pathname),['/v1.0/me','/v1.0/'+threadsId+'/threads','/v1.0/'+threadsId+'/replies','/v1.0/'+threadsId+'/threads_publishing_limit']);
  assert.equal(f.reads[3].url.searchParams.get('fields'),'quota_usage,config,reply_quota_usage,reply_config');assert.ok(f.reads.every(read=>read.init.headers.Authorization==='Bearer long-threads-synthetic'&&read.init.redirect==='error'));
  const channel=f.app.store.get('channels','th'),credential=f.app.store.secret('channel:th');
  assert.equal(channel.externalId,threadsId);assert.equal(typeof channel.externalId,'string');assert.equal(channel.connectionVersion,3);
  assert.equal(credential.accountId,threadsId);assert.equal(credential.authType,'threads-login');assert.equal(credential.accessToken,'long-threads-synthetic');
  assert.deepEqual(credential.scope.split(',').sort(),['threads_basic','threads_content_publish','threads_manage_replies','threads_read_replies']);
  assert.deepEqual(credential.capabilityVerification.comments,{verifiedAt:credential.permissionsVerifiedAt,method:'threads-replies-probe',verifiedRead:true,writeStatus:'verified',writeMethod:'threads-publishing-limit',writeStatusAt:credential.permissionsVerifiedAt});
  assert.equal(f.statistics,0);assert.equal(f.app.store.all('runs').length,0);
  // The one-time state cannot be replayed.
  const replay=await oauthFinish(f,url,'threads');assert.ok(!String(replay.location||'').includes('connected='));assert.equal(f.app.store.get('channels','th').connectionVersion,3);
  const publicState=JSON.stringify((await f.request(f.admin,'/api/state')).data);assert.ok(!publicState.includes('long-threads-synthetic'));assert.ok(!publicState.includes('short-threads-synthetic'));
});

test('Threads reconnect keeps comment collection: verified read is asked again, inbox moves to the new version and keeps its revision',async t=>{
  const f=await threadsFixture(t);
  f.app.store.put('channels','th',{...f.app.store.get('channels','th'),externalId:threadsId});
  f.app.store.setSecret('channel:th',{accessToken:'old-threads-synthetic',authType:'threads-login',expiresAt:'2099-01-01T00:00:00.000Z',scope:'threads_basic,threads_read_replies',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'requested'}}});
  f.app.store.put('socialInboxConnections','th',{id:'th',enabled:true,version:'inbox-v1',connectionVersion:2,progress:{revision:4},updatedBy:f.member.id});
  const url=await oauthStart(f,'threads','th','publishing');const scopes=url.searchParams.get('scope').split(',');
  for(const scope of ['threads_basic','threads_read_replies','threads_manage_replies','threads_content_publish'])assert.ok(scopes.includes(scope),scope);
  const done=await oauthFinish(f,url,'threads');assert.match(done.location,/connectionPurpose=publishing/);
  const inbox=f.app.store.get('socialInboxConnections','th');assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,3);assert.notEqual(inbox.version,'inbox-v1');assert.deepEqual(inbox.progress,{revision:4});
  assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','th')).canSync,true);assert.equal(f.app.socialInboxProvider.capability(f.app.store.get('channels','th')).provider,'threads');
});

test('Threads callback refuses a token without threads_read_replies, without proven write grants and a different account, replacing nothing',async t=>{
  // GA1: a read-only token (publishing limit refused, or answered without the reply fields) never replaces a write connection.
  // GA5: the same numeric id answering with another @username is refused too.
  const modes={scope:{repliesStatus:403},account:{me:{id:'17841400000000002',username:'synk'}},'write-refused':{limitStatus:403},'reply-write-missing':{limitBody:{data:[{quota_usage:0,config:{quota_total:250}}]}},handle:{me:{id:threadsId,username:'synk_new'}}};
  for(const [mode,options] of Object.entries(modes)){
    const f=await threadsFixture(t,options);
    f.app.store.put('channels','th',{...f.app.store.get('channels','th'),externalId:threadsId});
    const previous={accessToken:'old-threads-synthetic',authType:'threads-login',expiresAt:'2099-01-01T00:00:00.000Z',scope:'threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}}};f.app.store.setSecret('channel:th',previous);
    f.app.store.put('socialInboxConnections','th',{id:'th',enabled:true,version:'inbox-v1',connectionVersion:2,progress:null,updatedBy:f.member.id});
    const before={channel:structuredClone(f.app.store.get('channels','th')),inbox:structuredClone(f.app.store.get('socialInboxConnections','th'))};
    const done=await oauthFinish(f,await oauthStart(f,'threads','th','comments'),'threads');assert.match(done.location,/connectionError=/,mode);assert.ok(!done.location.includes('threads-synthetic'));
    assert.deepEqual(f.app.store.secret('channel:th'),previous);assert.deepEqual(f.app.store.get('channels','th'),before.channel);assert.deepEqual(f.app.store.get('socialInboxConnections','th'),before.inbox);
  }
});

test('Threads OAuth without comments=1 is refused at the start and at the callback, saving no credentials',async t=>{
  // GA4: there is no Threads statistics collector, so a statistics or publishing-only connection is never started.
  const f=await threadsFixture(t);
  for(const query of ['','&publishing=1']){
    const result=await f.request(f.admin,'/api/oauth/threads/start?channelId=th'+query);
    assert.equal(result.status,400,query);assert.match(JSON.stringify(result.data),/댓글 수집\(comments=1\) 연결만 지원/);
  }
  // A one-time state that lost the comment purpose (an older server's statistics start) is refused at the callback
  // before any token exchange.
  const url=await oauthStart(f,'threads','th','comments'),consume=f.app.store.consume.bind(f.app.store);
  f.app.store.consume=(...args)=>{const value=consume(...args);return value&&args[1]==='oauth'?{...value,body:{...value.body,comments:false,publishing:true,preserveComments:false}}:value;};
  const done=await oauthFinish(f,url,'threads');assert.match(done.location,/connectionError=/);assert.match(decodeURIComponent(done.location),/댓글 수집\(comments=1\) 연결만 지원/);
  assert.equal(f.exchanges.length,0);assert.equal(f.reads.length,0);
  assert.equal(f.app.store.secret('channel:th')??null,null);assert.equal(f.app.store.get('channels','th').connectionVersion,2);
});

// ───────── 2026-12-08 GPT R2 cross review (GA2, GA3) ─────────
test('GA2 (R2): a Threads reconnect that completes a handoff to another team hands the inbox schedule to the new owner',async t=>{
  const f=await threadsFixture(t);const {app}=f;
  for(const id of ['a','b'])app.store.put('teams',id,{id,name:'팀 '+id,active:true});
  const next=app.store.createUser({email:'next@meta.test',name:'합성 새 담당자',role:'member',teamId:'b'});
  app.store.put('channels','th',{...app.store.get('channels','th'),externalId:threadsId,teamId:'a'});
  app.store.setSecret('channel:th',{accessToken:'old-threads-synthetic',authType:'threads-login',expiresAt:'2099-01-01T00:00:00.000Z',scope:'threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}},connectedBy:f.member.id});
  app.store.put('socialInboxConnections','th',{id:'th',enabled:true,version:'inbox-v1',connectionVersion:2,progress:null,updatedBy:f.member.id});
  assert.equal((await f.request(f.admin,'/api/channels/th/owners',{userIds:[next.id],teamId:'b',reason:'팀 이동'})).status,200);
  const token=app.store.mint('session',next.id,{csrfToken:'csrf-synthetic'},60),base='http://127.0.0.1:'+app.server.address().port;
  const asNext=async path=>{const res=await fetch(base+path,{redirect:'manual',headers:{Cookie:'synk_company_session='+token,Origin:app.origin,'X-CSRF-Token':'csrf-synthetic'}});return {status:res.status,location:res.headers.get('location')};};
  const started=await asNext('/api/oauth/threads/start?channelId=th&comments=1');assert.equal(started.status,302);
  const done=await asNext('/api/oauth/threads/callback?state='+encodeURIComponent(new URL(started.location).searchParams.get('state'))+'&code=synthetic-code');assert.match(done.location,/connected=th/);
  const channel=app.store.get('channels','th'),inbox=app.store.get('socialInboxConnections','th');
  assert.deepEqual(channel.ownerIds,[next.id]);assert.equal(channel.teamId,'b');
  assert.equal(inbox.updatedBy,next.id);assert.equal(inbox.enabled,true);assert.equal(inbox.connectionVersion,channel.connectionVersion);
  // The scheduled scan runs as the new owner instead of skipping the channel (checked 0) for the previous one.
  const scan=await app.socialInboxProvider.scanDue();assert.equal(scan.checked,1);
});

test('GA3 (R2): the manual token API refuses a Threads channel and keeps the verified OAuth connection intact',async t=>{
  const f=await threadsFixture(t);const {app}=f;
  app.store.put('channels','th',{...app.store.get('channels','th'),externalId:threadsId});
  const verified={accessToken:'old-threads-synthetic',authType:'threads-login',expiresAt:'2099-01-01T00:00:00.000Z',scope:'threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}}};
  app.store.setSecret('channel:th',verified);app.store.put('socialInboxConnections','th',{id:'th',enabled:true,version:'inbox-v1',connectionVersion:2,progress:null,updatedBy:f.member.id});const before=structuredClone(app.store.get('channels','th'));
  assert.equal(app.socialInboxProvider.capability(before).canSync,true);
  const result=await f.request(f.admin,'/api/channels/th/connection',{accessToken:'manual-threads-synthetic',authType:'threads-login'});
  assert.equal(result.status,400);assert.match(JSON.stringify(result.data),/Threads OAuth/);
  assert.deepEqual(app.store.secret('channel:th'),verified);assert.deepEqual(app.store.get('channels','th'),before);assert.equal(app.store.get('channels','th').connectionVersion,2);
  assert.equal(app.socialInboxProvider.capability(app.store.get('channels','th')).canSync,true);
});

test('admin renames a channel public URL safely and clears only stale ACCOUNT_MISMATCH errors',async t=>{
  const f=await fixture(t),store=f.app.store,ig=()=>store.get('channels','ig');
  store.put('channels','ig',{...ig(),displayName:'합성 인스타',label:'synk',status:'error',failureCode:'ACCOUNT_MISMATCH',lastError:'다른 계정이에요.',requiresReconnect:true,recentStatus:'error',recentFailureCode:'ACCOUNT_MISMATCH',recentLastError:'최근 계정 불일치',recentRequiresReconnect:true});
  store.put('socialInboxConnections','ig',{channelId:'ig',enabled:true,version:4,connectionVersion:2,progress:{history:['p1']},lastError:'계정 불일치',lastErrorCode:'ACCOUNT_MISMATCH',lastStatus:'error'});
  store.put('socialNativeHealth','ig',{channelId:'ig',errorCode:'ACCOUNT_MISMATCH'});
  store.put('channels','other',{id:'other',platform:'instagram',handle:'taken',canonicalUrl:'https://www.instagram.com/taken/',displayName:'다른 채널',ownerIds:[f.admin.id],active:true});
  const before=store.all('audit').length;
  const denied=await f.request(f.member,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synk_kr/'});assert.equal(denied.status,403);assert.equal(ig().canonicalUrl,'https://www.instagram.com/synk/');
  for(const bad of ['   ',42])assert.equal((await f.request(f.admin,'/api/channels/ig/details',{publicUrl:bad})).status,400);
  const notUrl=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'ftp://nope'});assert.equal(notUrl.status,400);
  const cross=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.youtube.com/channel/UCbbbbbbbbbbbbbbbbbbbbbb'});assert.equal(cross.status,400);assert.match(JSON.stringify(cross.data),/같은 플랫폼의 주소만/);
  const dup=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/taken/'});assert.equal(dup.status,409);assert.match(JSON.stringify(dup.data),/이미 등록된 채널 주소/);
  assert.equal(ig().canonicalUrl,'https://www.instagram.com/synk/');assert.equal(store.get('socialInboxConnections','ig').lastErrorCode,'ACCOUNT_MISMATCH');
  const ok=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synk_kr/',brand:'SYNK'});assert.equal(ok.status,200);assert.equal(ok.data.ok,true);
  const after=ig();assert.equal(after.canonicalUrl,'https://www.instagram.com/synk_kr/');assert.equal(after.handle,'synk_kr');assert.equal(after.label,'synk_kr');assert.equal(after.brand,'SYNK');assert.equal(after.displayName,'합성 인스타');
  assert.equal(after.connectionVersion,3);assert.equal(after.failureCode,null);assert.equal(after.lastError,null);assert.equal(after.requiresReconnect,false);assert.equal(after.status,'not-connected');assert.equal(after.recentFailureCode,null);assert.equal(after.recentLastError,null);assert.equal(after.recentRequiresReconnect,false);assert.equal(after.recentStatus,'not-connected');assert.equal(after.externalId,null);
  const inbox=store.get('socialInboxConnections','ig');assert.equal(inbox.lastError,null);assert.equal(inbox.lastErrorCode,null);assert.equal(inbox.lastStatus,null);assert.equal(inbox.enabled,true);assert.notEqual(inbox.version,4);assert.equal(inbox.connectionVersion,3);assert.deepEqual(inbox.progress,{history:['p1']});
  assert.equal(store.get('socialNativeHealth','ig'),null);
  const renamed=store.all('audit').filter(row=>row.action==='channel-url-renamed');assert.equal(renamed.length,1);assert.equal(renamed[0].from,'https://www.instagram.com/synk/');assert.equal(renamed[0].to,'https://www.instagram.com/synk_kr/');assert.ok(store.all('audit').length>before);
  store.put('socialInboxConnections','ig',{...store.get('socialInboxConnections','ig'),lastError:'토큰 만료',lastErrorCode:'TOKEN_EXPIRED'});store.put('socialNativeHealth','ig',{channelId:'ig',errorCode:'TOKEN_EXPIRED'});
  assert.equal((await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synk_new/'})).status,200);
  assert.equal(store.get('socialInboxConnections','ig').lastErrorCode,'TOKEN_EXPIRED');assert.equal(store.get('socialNativeHealth','ig').errorCode,'TOKEN_EXPIRED');
  store.put('channels','ig',{...ig(),status:'collecting'});const busy=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synk_kr/'});assert.equal(busy.status,409);assert.equal(ig().canonicalUrl,'https://www.instagram.com/synk_new/');
  store.put('channels','ig',{...ig(),status:'ready',recentStatus:'collecting'});const recentBusy=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synk_kr/'});assert.equal(recentBusy.status,409);assert.equal(ig().canonicalUrl,'https://www.instagram.com/synk_new/');
  store.put('channels','ig',{...ig(),recentStatus:'ready'});
  const plain=await f.request(f.admin,'/api/channels/ig/details',{displayName:'이름만 바꿈'});assert.equal(plain.status,200);assert.equal(ig().displayName,'이름만 바꿈');assert.equal(ig().canonicalUrl,'https://www.instagram.com/synk_new/');
});

// Release 160 (Yuhokorean) and origin/master (synkshift) ship different catalog handles, so read them from the live catalog.
const catalogRow=id=>{const row=accountCatalog.accounts.find(a=>a.id===id);assert.ok(row,id);return row;};
const yuhokoreanRow=catalogRow('yuhokorean-facebook'),yuhokoreanHandle=String(yuhokoreanRow.handle).replace(/^@/,'').toLowerCase();
const politicsHandle=String(catalogRow('politics-facebook').handle||'').replace(/^@/,'').toLowerCase();

test('unconnected legacy Facebook public profile channel promotes only to its own catalog Graph ID or handle',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180',handleUrl='https://www.facebook.com/'+yuhokoreanHandle;
  const seed=(extra={})=>store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId:'61596244437180',canonicalUrl:legacyUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected',...extra});
  const fb=()=>store.get('channels','yuhokorean-facebook');
  const rejected=async(publicUrl,label)=>{const before=JSON.stringify(fb()),auditBefore=JSON.stringify(store.all('audit'));const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl});assert.equal(r.status,409,label);assert.equal(JSON.stringify(fb()),before,label);assert.equal(JSON.stringify(store.all('audit')),auditBefore,label);};
  // Other catalog rows, arbitrary handles and arbitrary IDs stay locked.
  seed();
  const otherUrls=['https://www.facebook.com/otherpage','https://www.facebook.com/1488754250980734','https://www.facebook.com/123456789'];
  if(/^[\x21-\x7e]+$/.test(politicsHandle))otherUrls.push('https://www.facebook.com/'+politicsHandle);
  for(const url of otherUrls)await rejected(url,url);
  // Handle promotion succeeds and stores the catalog Graph ID.
  for(const [url,handle] of [[handleUrl,yuhokoreanHandle],['https://www.facebook.com/1439595579236894',null]]){
    seed();
    const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:url});assert.equal(r.status,200,url);
    const after=fb();assert.equal(after.externalId,'1439595579236894');assert.equal(after.handle,handle);assert.equal(after.canonicalUrl,url);assert.equal(after.connectionVersion,2);
    assert.ok(store.all('audit').some(row=>row.action==='channel-url-renamed'&&row.from===legacyUrl&&row.to===url));
  }
  // A channel holding a token (even with collection disabled) is not an unconnected legacy channel.
  seed();store.setSecret('channel:yuhokorean-facebook',{accessToken:'synthetic-token'});
  await rejected(handleUrl,'token');
  seed({collectionDisabled:true});
  await rejected(handleUrl,'collectionDisabled with token');
  store.setSecret('channel:yuhokorean-facebook',{});
  // Another channel already owning the Graph ID blocks the promotion as a duplicate.
  seed();store.put('channels','fb-dup',{id:'fb-dup',platform:'facebook',externalId:'1439595579236894',canonicalUrl:'https://www.facebook.com/1439595579236894',displayName:'중복',ownerIds:[f.admin.id],active:true});
  const dupBefore=JSON.stringify(fb()),dupAuditBefore=JSON.stringify(store.all('audit'));
  const dup=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:handleUrl});assert.equal(dup.status,409);assert.match(JSON.stringify(dup.data),/이미 등록된 공식 계정 ID/);assert.equal(fb().externalId,'61596244437180');assert.equal(fb().canonicalUrl,legacyUrl);
  assert.equal(JSON.stringify(fb()),dupBefore);assert.equal(JSON.stringify(store.all('audit')),dupAuditBefore);
});

test('GA2: an unconnected Facebook channel with externalId null is never promoted to the catalog Graph ID (null === null)',async t=>{
  const f=await fixture(t),store=f.app.store;
  store.put('channels','lab-np-fb',{id:'lab-np-fb',legacyId:'lab-np-facebook',platform:'facebook',externalId:null,handle:'temp_other',canonicalUrl:'https://www.facebook.com/temp_other',displayName:'구장부 임시',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  const ch=()=>store.get('channels','lab-np-fb');
  const toCatalog=await f.request(f.admin,'/api/channels/lab-np-fb/details',{publicUrl:'https://www.facebook.com/synklab.np'});
  assert.equal(toCatalog.status,200,JSON.stringify(toCatalog.data));
  assert.equal(ch().externalId,null);assert.notEqual(ch().externalId,'1311065102093068');assert.equal(ch().canonicalUrl,'https://www.facebook.com/synklab.np');
  // Not locked to a Graph ID, so another handle is still allowed.
  const again=await f.request(f.admin,'/api/channels/lab-np-fb/details',{publicUrl:'https://www.facebook.com/temp_again'});
  assert.equal(again.status,200,JSON.stringify(again.data));
  assert.equal(ch().externalId,null);assert.equal(ch().canonicalUrl,'https://www.facebook.com/temp_again');
  // GA1 · A1: an ID address (another row's Graph ID, its own row's Graph ID, or a legacy profile number) never assigns an official ID.
  for(const url of ['https://www.facebook.com/1439595579236894','https://www.facebook.com/1311065102093068','https://www.facebook.com/profile.php?id=61596244437180']){
    const before=JSON.stringify(ch()),auditBefore=JSON.stringify(store.all('audit'));
    const r=await f.request(f.admin,'/api/channels/lab-np-fb/details',{publicUrl:url});assert.equal(r.status,409,url);
    assert.equal(JSON.stringify(ch()),before,url);assert.equal(JSON.stringify(store.all('audit')),auditBefore,url);
  }
  // A1: a channel tied to another catalog row cannot take yuhokorean-facebook's handle even when that row has no channel yet.
  {const before=JSON.stringify(ch()),auditBefore=JSON.stringify(store.all('audit'));
  const r=await f.request(f.admin,'/api/channels/lab-np-fb/details',{publicUrl:'https://www.facebook.com/'+yuhokoreanHandle});assert.equal(r.status,409);
  assert.equal(JSON.stringify(ch()),before);assert.equal(JSON.stringify(store.all('audit')),auditBefore);}
  // GA1: an unconnected YouTube channel without externalId cannot claim an unregistered channel ID either.
  store.put('channels','yt-unlinked',{id:'yt-unlinked',platform:'youtube',externalId:null,handle:'other',canonicalUrl:'https://www.youtube.com/@other',displayName:'미연결 유튜브',ownerIds:[f.admin.id],active:true});
  const yt=()=>store.get('channels','yt-unlinked'),ytBefore=JSON.stringify(yt()),ytAuditBefore=JSON.stringify(store.all('audit'));
  const ytr=await f.request(f.admin,'/api/channels/yt-unlinked/details',{publicUrl:'https://www.youtube.com/channel/UCbbbbbbbbbbbbbbbbbbbbbb'});assert.equal(ytr.status,409);
  assert.equal(JSON.stringify(yt()),ytBefore);assert.equal(JSON.stringify(store.all('audit')),ytAuditBefore);
});

test('A1: another unconnected Facebook channel cannot take a catalog handle already held by a legacy or promoted channel',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180';
  for(const [externalId,canonicalUrl] of [['61596244437180',legacyUrl],['1439595579236894','https://www.facebook.com/1439595579236894']]){
    store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId,canonicalUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
    store.put('channels','other-fb',{id:'other-fb',platform:'facebook',externalId:null,handle:'temp_other',canonicalUrl:'https://www.facebook.com/temp_other',displayName:'다른 페이지',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
    const snapshot=()=>JSON.stringify([store.get('channels','yuhokorean-facebook'),store.get('channels','other-fb')]);
    const before=snapshot(),auditBefore=JSON.stringify(store.all('audit'));
    const r=await f.request(f.admin,'/api/channels/other-fb/details',{publicUrl:'https://www.facebook.com/'+yuhokoreanHandle});
    assert.equal(r.status,409,canonicalUrl);assert.match(JSON.stringify(r.data),/이미 등록된 공식 계정 ID/,canonicalUrl);
    assert.equal(snapshot(),before,canonicalUrl);assert.equal(JSON.stringify(store.all('audit')),auditBefore,canonicalUrl);
  }
});

test('GA2: a legacy public profile channel already tied to another catalog row is not promoted, a non-catalog legacyId does not block',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180',handleUrl='https://www.facebook.com/'+yuhokoreanHandle;
  const seed=(extra={})=>store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId:'61596244437180',canonicalUrl:legacyUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected',...extra});
  const fb=()=>store.get('channels','yuhokorean-facebook');
  for(const extra of [{legacyId:'lab-np-facebook'},{catalogAccountId:'lab-np-facebook'}])for(const url of ['https://www.facebook.com/1439595579236894',handleUrl]){
    const label=JSON.stringify(extra)+' '+url;
    seed(extra);const before=JSON.stringify(fb()),auditBefore=JSON.stringify(store.all('audit'));
    const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:url});assert.equal(r.status,409,label);
    assert.equal(JSON.stringify(fb()),before,label);assert.equal(JSON.stringify(store.all('audit')),auditBefore,label);
  }
  for(const url of ['https://www.facebook.com/1439595579236894',handleUrl]){
    seed({legacyId:'legacy-non-catalog-row'});
    const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:url});assert.equal(r.status,200,url+' '+JSON.stringify(r.data));
    assert.equal(fb().externalId,'1439595579236894');assert.equal(fb().canonicalUrl,url);
  }
});

test('GA3: a legacy public profile channel cannot promote while another channel already matches the same catalog row by handle',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180';
  store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId:'61596244437180',canonicalUrl:legacyUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  store.put('channels','yuhokorean-handle',{id:'yuhokorean-handle',platform:'facebook',externalId:null,handle:yuhokoreanHandle,canonicalUrl:'https://www.facebook.com/'+yuhokoreanHandle,displayName:'핸들 등록',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  const snapshot=()=>JSON.stringify([store.get('channels','yuhokorean-facebook'),store.get('channels','yuhokorean-handle')]);
  const before=snapshot(),auditBefore=JSON.stringify(store.all('audit'));
  const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:'https://www.facebook.com/1439595579236894'});
  assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/이미 등록된 공식 계정 ID/);
  assert.equal(snapshot(),before);assert.equal(JSON.stringify(store.all('audit')),auditBefore);
  assert.equal(store.get('channels','yuhokorean-facebook').externalId,'61596244437180');
});

test('GA1 (ship): a legacyId restored by this rename counts as the catalog link before the conflict check',async t=>{
  // Synthetic ledger: row lab-np-facebook (기존 운영, publishable) with one post already imported onto np-unlinked, so legacyRowIdForChannel returns lab-np-facebook.
  const directory=mkdtempSync(join(tmpdir(),'synk-meta-legacy-np-'));t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const legacyMapPath=join(directory,'legacy-map.json'),legacyRecordsPath=join(directory,'legacy-records.json');
  writeFileSync(legacyMapPath,JSON.stringify({queries:{channels:{rows:[{id:'lab-np-facebook',brand:'SYNK LAB',country:'NP',handle:'@temp_np',publicUrl:'https://www.facebook.com/temp_np',channelScope:'기존 운영',publishable:true}]}}}));
  writeFileSync(legacyRecordsPath,JSON.stringify({posts:[{id:'p-np-ga1',channelId:'lab-np-facebook',title:'합성 네팔 게시물'}],snapshots:[],channelSnapshots:[]}));
  const f=await fixture(t,{legacyMapPath,legacyRecordsPath}),store=f.app.store;
  store.put('channels','np-unlinked',{id:'np-unlinked',platform:'facebook',externalId:null,legacyId:null,handle:'temp_np',canonicalUrl:'https://www.facebook.com/temp_np',displayName:'네팔 미연결',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  store.put('posts','legacy:p-np-ga1',{id:'legacy:p-np-ga1',channelId:'np-unlinked',source:'manual-import',title:'합성 네팔 게시물'});
  const ch=()=>store.get('channels','np-unlinked'),before=JSON.stringify(ch()),auditBefore=JSON.stringify(store.all('audit'));
  const r=await f.request(f.admin,'/api/channels/np-unlinked/details',{publicUrl:'https://www.facebook.com/'+yuhokoreanHandle});
  assert.equal(r.status,409,JSON.stringify(r.data));
  assert.equal(ch().legacyId,null);assert.equal(ch().canonicalUrl,'https://www.facebook.com/temp_np');
  assert.equal(JSON.stringify(ch()),before);assert.equal(JSON.stringify(store.all('audit')),auditBefore);
  // Control: a non-catalog address still renames and restores the legacyId.
  const ok=await f.request(f.admin,'/api/channels/np-unlinked/details',{publicUrl:'https://www.facebook.com/temp_np_renamed'});
  assert.equal(ok.status,200,JSON.stringify(ok.data));assert.equal(ch().legacyId,'lab-np-facebook');
});

test('GA2 (ship): another channel whose legacyId shadows its handle still blocks the same catalog row',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180';
  store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId:'61596244437180',canonicalUrl:legacyUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  store.put('channels','other-shadow',{id:'other-shadow',platform:'facebook',legacyId:'lab-np-facebook',externalId:null,handle:yuhokoreanHandle,canonicalUrl:'https://www.facebook.com/'+yuhokoreanHandle,displayName:'가려진 핸들',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  const snapshot=()=>JSON.stringify([store.get('channels','yuhokorean-facebook'),store.get('channels','other-shadow')]);
  const before=snapshot(),auditBefore=JSON.stringify(store.all('audit'));
  const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:'https://www.facebook.com/1439595579236894'});
  assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/이미 등록된 공식 계정 ID/);
  assert.equal(snapshot(),before);assert.equal(JSON.stringify(store.all('audit')),auditBefore);
});

test('GA3 (ship): a legacy profile.php channel cannot drop to the bare number address, then still promotes to the Graph ID',async t=>{
  const f=await fixture(t),store=f.app.store,legacyUrl='https://www.facebook.com/profile.php?id=61596244437180';
  store.put('channels','yuhokorean-facebook',{id:'yuhokorean-facebook',platform:'facebook',externalId:'61596244437180',canonicalUrl:legacyUrl,displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'not-connected'});
  const fb=()=>store.get('channels','yuhokorean-facebook'),before=JSON.stringify(fb()),auditBefore=JSON.stringify(store.all('audit'));
  const r=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:'https://www.facebook.com/61596244437180'});
  assert.equal(r.status,409,JSON.stringify(r.data));
  assert.equal(fb().canonicalUrl,legacyUrl);assert.equal(fb().externalId,'61596244437180');
  assert.equal(JSON.stringify(fb()),before);assert.equal(JSON.stringify(store.all('audit')),auditBefore);
  const ok=await f.request(f.admin,'/api/channels/yuhokorean-facebook/details',{publicUrl:'https://www.facebook.com/1439595579236894'});
  assert.equal(ok.status,200,JSON.stringify(ok.data));
  assert.equal(fb().externalId,'1439595579236894');assert.equal(fb().canonicalUrl,'https://www.facebook.com/1439595579236894');
});

test('public URL rename keeps a connected official account ID',async t=>{
  const f=await fixture(t),store=f.app.store,id='UCaaaaaaaaaaaaaaaaaaaaaa';
  store.put('channels','yt',{id:'yt',platform:'youtube',externalId:id,canonicalUrl:'https://www.youtube.com/channel/'+id,displayName:'합성 유튜브',ownerIds:[f.admin.id],active:true});
  const mismatch=await f.request(f.admin,'/api/channels/yt/details',{publicUrl:'https://www.youtube.com/channel/UCbbbbbbbbbbbbbbbbbbbbbb'});assert.equal(mismatch.status,409);assert.match(JSON.stringify(mismatch.data),/공식 계정 ID/);
  assert.equal(store.get('channels','yt').canonicalUrl,'https://www.youtube.com/channel/'+id);
  // GA4: connected Facebook/YouTube channels cannot replace their URL with a vanity/handle URL that lacks the matching externalId.
  store.put('channels','fb',{id:'fb',platform:'facebook',externalId:'100',canonicalUrl:'https://www.facebook.com/profile.php?id=100',displayName:'합성 페북',ownerIds:[f.admin.id],active:true});
  const fbVanity=await f.request(f.admin,'/api/channels/fb/details',{publicUrl:'https://www.facebook.com/otherpage/'});assert.equal(fbVanity.status,409);assert.equal(store.get('channels','fb').canonicalUrl,'https://www.facebook.com/profile.php?id=100');
  const ytHandle=await f.request(f.admin,'/api/channels/yt/details',{publicUrl:'https://www.youtube.com/@otherhandle'});assert.equal(ytHandle.status,409);assert.equal(store.get('channels','yt').canonicalUrl,'https://www.youtube.com/channel/'+id);
  // GA6: duplicate externalId across two channels of the same platform is rejected even when canonicalUrl differs.
  const id2='UCcccccccccccccccccccccc';
  store.put('channels','yt-handle',{id:'yt-handle',platform:'youtube',externalId:id2,handle:'existing',canonicalUrl:'https://www.youtube.com/@existing',displayName:'핸들유튜브',ownerIds:[f.admin.id],active:true});
  store.put('channels','yt-unlinked',{id:'yt-unlinked',platform:'youtube',externalId:null,handle:'other',canonicalUrl:'https://www.youtube.com/@other',displayName:'미연결 유튜브',ownerIds:[f.admin.id],active:true});
  const dupId=await f.request(f.admin,'/api/channels/yt-unlinked/details',{publicUrl:'https://www.youtube.com/channel/'+id2});assert.equal(dupId.status,409);assert.match(JSON.stringify(dupId.data),/공식 계정 ID/);
  assert.equal(store.get('channels','yt-unlinked').externalId,null);
});

test('GA5 · GA7: publicUrl rename bumps connectionVersion and rotates inbox version so in-flight OAuth and inbox scans abort cleanly',async t=>{
  // GA5: in-flight YouTube OAuth started before publicUrl rename is rejected at callback
  let reads=0;
  const f=await fixture(t,{oauthFetch:async()=>json({access_token:'yt-tok',refresh_token:'yt-ref',expires_in:3600,scope:youtubeForce}),youtubeConnectionFetch:async()=>{reads++;return json({items:[{id:youtubeId}]});}});
  f.app.store.put('channels','yt-race',{id:'yt-race',platform:'youtube',handle:'oldhandle',canonicalUrl:'https://www.youtube.com/@oldhandle',externalId:null,displayName:'합성 경합',ownerIds:[f.admin.id],active:true,connectionVersion:2});
  f.app.store.setSecret('provider:youtube',{clientId:'synthetic-google-app',clientSecret:'synthetic-google-secret'});
  const startUrl=await oauthStart(f,'youtube','yt-race','comments');
  assert.equal((await f.request(f.admin,'/api/channels/yt-race/details',{publicUrl:'https://www.youtube.com/@newhandle'})).status,200);
  assert.equal(f.app.store.get('channels','yt-race').connectionVersion,3);
  const done=await oauthFinish(f,startUrl,'youtube');assert.match(done.location,/connectionError=/);
  assert.equal(reads,0);assert.equal(f.app.store.secret('channel:yt-race')??null,null);
  assert.equal(f.app.store.get('channels','yt-race').handle,'newhandle');assert.equal(f.app.store.get('channels','yt-race').externalId,null);
  // GA7: an in-flight Instagram inbox scan started under the old handle aborts with CONNECTION_CHANGED and does not re-write stale ACCOUNT_MISMATCH
  let releaseMe,meArrived;const meReady=new Promise(r=>{meArrived=r;});
  const f2=await fixture(t);const store=f2.app.store;
  f2.setIdentity({id:'100',user_id:'100',username:'new_handle'});
  store.put('channels','ig',{...store.get('channels','ig'),externalId:'100',handle:'old_handle',canonicalUrl:'https://www.instagram.com/old_handle/',displayName:'인스타 경합',connectionVersion:2});
  store.setSecret('channel:ig',{accessToken:'ig-tok',authType:'instagram-login',accountId:'100',scope:'instagram_business_basic instagram_business_manage_comments',expiresAt:'2099-01-01T00:00:00.000Z'});
  store.put('socialInboxConnections','ig',{id:'ig',enabled:true,version:'scan-v1',connectionVersion:2,updatedBy:f2.admin.id,progress:null,lastError:null,lastErrorCode:null,lastStatus:null});
  // Use app.socialInboxProvider directly via a custom provider on the same store to deterministically pause /me mid-flight
  const {createSocialInboxProvider}=await import('./social-inbox-provider.mjs');
  const provider=createSocialInboxProvider({store,fetchImpl:async()=>{meArrived();await new Promise(r=>{releaseMe=r;});return json({id:'100',user_id:'100',username:'new_handle'});}});
  const scanPromise=provider.sync(f2.admin,{channelId:'ig'});
  await meReady;
  assert.equal((await f2.request(f2.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/new_handle/'})).status,200);
  releaseMe();
  await assert.rejects(scanPromise,{code:'CONNECTION_CHANGED'});
  const inboxAfter=store.get('socialInboxConnections','ig');
  assert.equal(inboxAfter.lastErrorCode,null);assert.equal(inboxAfter.lastStatus,null);assert.equal(inboxAfter.connectionVersion,3);assert.notEqual(inboxAfter.version,'scan-v1');
  assert.equal(provider.capability(store.get('channels','ig')).canSync,true);
});

test('Core review GA1·GA2·GA3·GA5·GA6·CA1: live IG/Threads rename verify, teamId separation, yt-public lock, health preservation, same-URL idempotency',async t=>{
  let thLiveUser='synkshift';
  const f=await fixture(t,{
    threadsConnectionFetch:async()=>json({id:'200',username:thLiveUser}),
  });
  const store=f.app.store;
  f.setIdentity({id:'100',user_id:'100',username:'synkshift_ai'});
  // GA1: connected Instagram typo handle is rejected with 409 and preserves ACCOUNT_MISMATCH + old canonicalUrl; verified live handle succeeds.
  store.put('channels','ig',{...store.get('channels','ig'),displayName:'합성 인스타',externalId:'100',handle:'yuhokorean',canonicalUrl:'https://www.instagram.com/yuhokorean/',connectionVersion:2,status:'error',failureCode:'ACCOUNT_MISMATCH'});
  store.setSecret('channel:ig',{accessToken:'ig-tok',authType:'instagram-login',accountId:'100',scope:'instagram_business_basic instagram_business_manage_comments',expiresAt:'2099-01-01T00:00:00.000Z'});
  store.put('socialInboxConnections','ig',{id:'ig',enabled:true,version:'v1',connectionVersion:2,updatedBy:f.admin.id,lastErrorCode:'ACCOUNT_MISMATCH',lastError:'불일치',lastStatus:'error'});
  const typoIg=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synkshift_typo/'});
  assert.equal(typoIg.status,409);
  assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/yuhokorean/');
  assert.equal(store.get('socialInboxConnections','ig').lastErrorCode,'ACCOUNT_MISMATCH');
  const okIg=await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synkshift_ai/'});
  assert.equal(okIg.status,200);
  assert.equal(store.get('channels','ig').handle,'synkshift_ai');
  assert.equal(store.get('socialInboxConnections','ig').lastErrorCode,null);

  // GA1 (Threads): connected Threads typo handle is rejected; verified live handle succeeds.
  store.put('channels','th',{id:'th',platform:'threads',externalId:'200',handle:'yuhokorean',canonicalUrl:'https://www.threads.com/@yuhokorean',displayName:'SYNK SHIFT',ownerIds:[f.admin.id],active:true,connectionVersion:1});
  store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'200',scope:'threads_basic,threads_read_replies,threads_manage_replies,threads_content_publish',expiresAt:'2099-01-01T00:00:00.000Z',capabilityVerification:{comments:{verifiedRead:true,writeStatus:'verified'}}});
  assert.equal((await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@wrong_th'})).status,409);
  assert.equal(store.get('channels','th').handle,'yuhokorean');
  assert.equal((await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@synkshift'})).status,200);
  assert.equal(store.get('channels','th').handle,'synkshift');

  // GA5: non-ACCOUNT_MISMATCH native health error (AUTH_REQUIRED) stays visible (canReply=false, errorCode='AUTH_REQUIRED') after rename!
  f.setIdentity({id:'100',user_id:'100',username:'synkshift_v2'});
  const genBefore=f.app.socialReplies.binding('ig');
  store.put('socialNativeHealth','ig',{id:'ig',generation:genBefore,state:'auth_required',apiState:'auth_required',errorCode:'AUTH_REQUIRED',message:'Meta 거부',checkedAt:'2026-10-13T00:00:00.000Z'});
  assert.equal((await f.request(f.admin,'/api/channels/ig/details',{publicUrl:'https://www.instagram.com/synkshift_v2/'})).status,200);
  const igHealth=f.app.socialReplies.health(f.admin).channels.find(r=>r.channelId==='ig');
  assert.equal(igHealth.errorCode,'AUTH_REQUIRED','GA5: AUTH_REQUIRED stays visible after rename');
  assert.equal(igHealth.canReply,false,'GA5: canReply remains false');

  // GA2 · A1: changing teamId and publicUrl in the same request does NOT carry old team's inbox connectionVersion forward.
  store.put('teams','team-b',{id:'team-b',name:'팀B',active:true});
  f.setIdentity({id:'100',user_id:'100',username:'synkshift_team_b'});
  const verBeforeTeam=store.get('channels','ig').connectionVersion;
  assert.equal((await f.request(f.admin,'/api/channels/ig/details',{teamId:'team-b',publicUrl:'https://www.instagram.com/synkshift_team_b/'})).status,200);
  assert.equal(store.get('channels','ig').teamId,'team-b');
  assert.equal(store.get('channels','ig').connectionVersion,verBeforeTeam+1);
  assert.equal(store.get('socialInboxConnections','ig').connectionVersion,verBeforeTeam,'GA2: inbox connectionVersion stays pinned to old team version');
  assert.equal(f.app.socialInboxProvider.capability(store.get('channels','ig')).canSync,false);

  // GA3: YouTube public-statistics-only channel whose externalId is not yet known rejects handle rename with 409.
  store.put('channels','yt-pub',{id:'yt-pub',platform:'youtube',externalId:null,handle:'oldpub',canonicalUrl:'https://www.youtube.com/@oldpub',displayName:'공개유튜브',ownerIds:[f.admin.id],active:true});
  store.setSecret('collection:youtube-public',{accessToken:'pub-tok',refreshToken:'pub-ref',clientId:'cid',clientSecret:'csec',connectedBy:f.admin.id,channelIds:['yt-pub']});
  const pubRename=await f.request(f.admin,'/api/channels/yt-pub/details',{publicUrl:'https://www.youtube.com/@otherpub'});
  assert.equal(pubRename.status,409);
  assert.equal(store.get('channels','yt-pub').canonicalUrl,'https://www.youtube.com/@oldpub');

  // GA6 · A2 · CA1: saving details with the exact same canonicalUrl (e.g. handle-based connected YT channel) is idempotent (200, no 409, no version bump, label preserved).
  store.put('channels','yt-same',{id:'yt-same',platform:'youtube',externalId:'UCdddddddddddddddddddddd',handle:'existing_same',label:'커스텀라벨',canonicalUrl:'https://www.youtube.com/@existing_same',displayName:'예전이름',ownerIds:[f.admin.id],active:true,connectionVersion:4});
  const sameRes=await f.request(f.admin,'/api/channels/yt-same/details',{displayName:'새이름',publicUrl:'https://www.youtube.com/@existing_same'});
  assert.equal(sameRes.status,200);
  assert.equal(store.get('channels','yt-same').displayName,'새이름');
  assert.equal(store.get('channels','yt-same').label,'커스텀라벨');
  assert.equal(store.get('channels','yt-same').connectionVersion,4);
});

// Second core cross-review (core2): rename races, permission split, expiry parity and status mapping.
const igComments='instagram_business_basic instagram_business_manage_comments';
const connectIg=(f,extra={})=>f.app.store.setSecret('channel:ig',{accessToken:'ig-tok',authType:'instagram-login',accountId:'100',scope:igComments,expiresAt:'2099-01-01T00:00:00.000Z',connectedBy:f.admin.id,...extra});
const igRename=(f,handle,user=f.admin,extra={})=>f.request(user,'/api/channels/ig/details',{displayName:'합성 인스타',publicUrl:`https://www.instagram.com/${handle}/`,...extra});

test('core2 GA1: re-running the legacy import after a rename keeps the legacyId channel and its legacy posts',async t=>{
  const f=await fixture(t,withLegacyFiles(t)),store=f.app.store;
  const first=await f.request(f.admin,'/api/import-legacy',{});assert.equal(first.status,200);assert.ok(first.data.added>0);
  const legacy=store.all('channels').find(c=>c.legacyId==='lab-instagram');assert.ok(legacy);
  // The synthetic legacy-records.json post p-core2 is imported by the first run onto the legacyId channel.
  assert.equal(store.get('posts','legacy:p-core2').channelId,legacy.id);assert.equal(store.get('posts','legacy:p-core2').source,'manual-import');
  const count=store.all('channels').length;
  assert.equal((await f.request(f.admin,`/api/channels/${legacy.id}/details`,{publicUrl:'https://www.instagram.com/synk_mn_renamed/'})).status,200);
  assert.equal(store.get('channels',legacy.id).canonicalUrl,'https://www.instagram.com/synk_mn_renamed/');
  const again=await f.request(f.admin,'/api/import-legacy',{});assert.equal(again.status,200);assert.equal(again.data.added,0);
  assert.equal(store.all('channels').length,count);assert.equal(store.all('channels').filter(c=>c.legacyId==='lab-instagram').length,1);
  assert.equal(store.get('posts','legacy:p-core2').channelId,legacy.id);
});

test('core2-r2 GA1 · GA6 · GA7: the first import pins legacyId on a manual channel found by address, so a rename and re-import create no duplicate',async t=>{
  const f=await fixture(t,withLegacyFiles(t)),store=f.app.store;
  // A manually registered channel already owns the legacy row's address (lab-instagram -> https://www.instagram.com/synk.mn/) and has no legacyId.
  store.put('channels','manual-mn',{id:'manual-mn',platform:'instagram',handle:'synk.mn',canonicalUrl:'https://www.instagram.com/synk.mn/',displayName:'수동 등록 몽골',ownerIds:[f.admin.id],active:true,connectionVersion:1});
  const first=await f.request(f.admin,'/api/import-legacy',{});assert.equal(first.status,200);
  assert.equal(store.get('channels','manual-mn').legacyId,'lab-instagram','the address match is pinned to the legacy row');
  assert.equal(store.all('channels').filter(c=>c.legacyId==='lab-instagram').length,1);
  assert.equal(store.get('posts','legacy:p-core2').channelId,'manual-mn');
  const count=store.all('channels').length;
  assert.equal((await f.request(f.admin,'/api/channels/manual-mn/details',{publicUrl:'https://www.instagram.com/synk_mn_renamed/'})).status,200);
  const again=await f.request(f.admin,'/api/import-legacy',{});assert.equal(again.status,200);assert.equal(again.data.added,0,'the renamed channel is still found by legacyId');
  assert.equal(store.all('channels').length,count);
  assert.deepEqual(store.all('channels').filter(c=>c.legacyId==='lab-instagram').map(c=>c.id),['manual-mn']);
  assert.equal(store.all('channels').filter(c=>canonicalUrlOf(c)==='https://www.instagram.com/synk.mn/').length,0,'no duplicate channel at the old address');
  assert.equal(store.get('posts','legacy:p-core2').channelId,'manual-mn');
});

test('core2-r2 GA8: a YouTube public-statistics channel keeps ACCOUNT_MISMATCH on rename even when its reader owner is inactive',async t=>{
  const f=await fixture(t),store=f.app.store;
  const gone=store.createUser({email:'gone@meta.test',name:'합성 퇴사자',role:'admin'});store.put('users',gone.id,{...store.get('users',gone.id),active:false});
  const ucid='UCeeeeeeeeeeeeeeeeeeeeee';
  store.put('channels','yt-pub2',{id:'yt-pub2',platform:'youtube',externalId:ucid,handle:'oldpub2',canonicalUrl:'https://www.youtube.com/@oldpub2',displayName:'공개유튜브2',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'error',failureCode:'ACCOUNT_MISMATCH',lastError:'다른 계정',requiresReconnect:true});
  store.setSecret('collection:youtube-public',{accessToken:'pub-tok',refreshToken:'pub-ref',clientId:'cid',clientSecret:'csec',connectedBy:gone.id,channelIds:['yt-pub2']});
  const r=await f.request(f.admin,'/api/channels/yt-pub2/details',{publicUrl:`https://www.youtube.com/channel/${ucid}`});assert.equal(r.status,200,JSON.stringify(r.data));
  const after=store.get('channels','yt-pub2');assert.equal(after.canonicalUrl,`https://www.youtube.com/channel/${ucid}`);
  assert.equal(after.failureCode,'ACCOUNT_MISMATCH');assert.equal(after.requiresReconnect,true);
});

test('core2-r2 GA9: a token that expires while the live identity request is in flight refuses the rename',async t=>{
  {const base=Date.now();let offset=0;const clock=()=>new Date(base+offset).toISOString();
    const f=await fixture(t,{clock,threadsConnectionFetch:async()=>{offset=2000;return json({id:'200',username:'th_new'});}}),store=f.app.store;
    store.put('channels','th',{id:'th',platform:'threads',externalId:'200',handle:'th_old',canonicalUrl:'https://www.threads.com/@th_old',displayName:'스레드',ownerIds:[f.admin.id],active:true,connectionVersion:1});
    store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'200',expiresAt:new Date(base+1000).toISOString(),connectedBy:f.admin.id});
    const r=await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@th_new'});assert.equal(r.status,409,JSON.stringify(r.data));assert.match(JSON.stringify(r.data),/만료/);
    assert.equal(store.get('channels','th').handle,'th_old');assert.equal(store.get('channels','th').connectionVersion,1);}
  {const base=Date.now();let offset=0;const clock=()=>new Date(base+offset).toISOString();
    const f=await fixture(t,{clock}),store=f.app.store;connectIg(f,{expiresAt:new Date(base+1000).toISOString()});f.setIdentity({id:'900',user_id:'100',username:'synk_new'});
    f.setHook(path=>{if(path==='me')offset=2000;});
    const r=await igRename(f,'synk_new');assert.equal(r.status,409,JSON.stringify(r.data));assert.match(JSON.stringify(r.data),/만료/);assert.equal(store.get('channels','ig').handle,'synk');}
});

test('core2 GA2 · GA3 · GA9 · A2: a disconnect, archive or team deactivation during live verification refuses the rename',async t=>{
  // GA2: disconnect while /me is in flight.
  {const f=await fixture(t),store=f.app.store;connectIg(f);f.setIdentity({id:'900',user_id:'100',username:'new_u'});store.put('channels','ig',{...store.get('channels','ig'),externalId:'100'});
    f.setHook(async path=>{if(path!=='me')return;f.setHook(null);assert.equal((await f.request(f.admin,'/api/channels/ig/disconnect',{})).status,200);});
    const r=await igRename(f,'new_u');assert.equal(r.status,409);assert.equal(store.secret('channel:ig'),null);
    assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/synk/');assert.equal(store.get('channels','ig').handle,'synk');}
  // GA2 (store-level): token removed and connectionVersion bumped.
  {const f=await fixture(t),store=f.app.store;connectIg(f);f.setIdentity({id:'900',user_id:'100',username:'new_u'});
    f.setHook(path=>{if(path!=='me')return;store.deleteSecret('channel:ig');store.put('channels','ig',{...store.get('channels','ig'),connectionVersion:3});});
    assert.equal((await igRename(f,'new_u')).status,409);assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/synk/');}
  // GA3: archived while verifying.
  {const f=await fixture(t),store=f.app.store;connectIg(f);f.setIdentity({id:'900',user_id:'100',username:'new_u'});
    store.put('channels','ig',{...store.get('channels','ig'),status:'error',failureCode:'ACCOUNT_MISMATCH'});
    f.setHook(path=>{if(path==='me')store.put('channels','ig',{...store.get('channels','ig'),active:false});});
    const r=await igRename(f,'new_u');assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/비활성/);
    assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/synk/');assert.equal(store.get('channels','ig').failureCode,'ACCOUNT_MISMATCH');}
  // GA3 (before the await): an archived channel is refused without calling Meta.
  {const f=await fixture(t),store=f.app.store;connectIg(f);store.put('channels','ig',{...store.get('channels','ig'),active:false});
    assert.equal((await igRename(f,'new_u')).status,409);assert.equal(f.calls.length,0);}
  // GA9 · A2: the target team is deactivated during verification.
  {const f=await fixture(t),store=f.app.store;connectIg(f);f.setIdentity({id:'900',user_id:'100',username:'new_u'});store.put('teams','team-b',{id:'team-b',name:'팀B',active:true});
    f.setHook(path=>{if(path==='me')store.put('teams','team-b',{...store.get('teams','team-b'),active:false});});
    const r=await igRename(f,'new_u',f.admin,{teamId:'team-b'});assert.ok([400,409].includes(r.status),String(r.status));
    const after=store.get('channels','ig');assert.equal(after.teamId??null,null);assert.equal(after.canonicalUrl,'https://www.instagram.com/synk/');}
});

test('core2 GA4 · A3: a channel writer may resend the current address with other details but cannot change it',async t=>{
  const f=await fixture(t),store=f.app.store;
  const same=await f.request(f.member,'/api/channels/ig/details',{displayName:'담당자 수정',publicUrl:'https://www.instagram.com/synk/'});assert.equal(same.status,200);
  assert.equal(store.get('channels','ig').displayName,'담당자 수정');assert.equal(store.get('channels','ig').connectionVersion,2);
  const changed=await f.request(f.member,'/api/channels/ig/details',{displayName:'바꿔치기',publicUrl:'https://www.instagram.com/other_u/'});assert.equal(changed.status,403);
  assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/synk/');assert.equal(store.get('channels','ig').displayName,'담당자 수정');
  assert.equal((await f.request(f.member,'/api/channels/ig/details',{publicUrl:'ftp://nope'})).status,403);
});

test('core2 GA5: threads.net and threads.com addresses compare as the same address',async t=>{
  let reads=0;const f=await fixture(t,{threadsConnectionFetch:async()=>{reads++;return json({id:'200',username:'synk_th'});}}),store=f.app.store;
  store.put('channels','th',{id:'th',platform:'threads',externalId:'200',handle:'synk_th',canonicalUrl:'https://www.threads.net/@synk_th',displayName:'스레드',ownerIds:[f.admin.id],active:true,connectionVersion:1});
  store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'200',expiresAt:'2020-01-01T00:00:00.000Z',connectedBy:f.admin.id});
  const same=await f.request(f.admin,'/api/channels/th/details',{displayName:'스레드 새이름',publicUrl:'https://www.threads.net/@synk_th'});assert.equal(same.status,200);
  assert.equal(reads,0);assert.equal(store.get('channels','th').displayName,'스레드 새이름');assert.equal(store.get('channels','th').connectionVersion,1);
  assert.equal((await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@synk_th'})).status,200);assert.equal(reads,0);
  store.put('channels','th2',{id:'th2',platform:'threads',handle:'other_th',canonicalUrl:'https://www.threads.com/@other_th',displayName:'스레드2',ownerIds:[f.admin.id],active:true});
  const dup=await f.request(f.admin,'/api/channels/th2/details',{publicUrl:'https://www.threads.com/@synk_th'});assert.equal(dup.status,409);assert.match(JSON.stringify(dup.data),/이미 등록된 채널 주소/);
  assert.equal(store.get('channels','th2').canonicalUrl,'https://www.threads.com/@other_th');
});

test('core2 GA6 · CA1: a connected Facebook rename keeps ACCOUNT_MISMATCH',async t=>{
  const f=await fixture(t),store=f.app.store;
  store.put('channels','fb',{id:'fb',platform:'facebook',externalId:'100',canonicalUrl:'https://www.facebook.com/profile.php?id=100',displayName:'합성 페북',ownerIds:[f.admin.id],active:true,connectionVersion:1,status:'error',failureCode:'ACCOUNT_MISMATCH',lastError:'다른 계정',requiresReconnect:true,recentFailureCode:'ACCOUNT_MISMATCH'});
  store.setSecret('channel:fb',{accessToken:'fb-tok',authType:'facebook-page',accountId:'100',connectedBy:f.admin.id});
  store.put('socialInboxConnections','fb',{id:'fb',enabled:true,version:'v1',connectionVersion:1,lastErrorCode:'ACCOUNT_MISMATCH',lastError:'불일치',lastStatus:'error'});
  store.put('socialNativeHealth','fb',{id:'fb',generation:f.app.socialReplies.binding('fb'),errorCode:'ACCOUNT_MISMATCH'});
  const r=await f.request(f.admin,'/api/channels/fb/details',{publicUrl:'https://www.facebook.com/100'});assert.equal(r.status,200);
  const after=store.get('channels','fb');assert.equal(after.canonicalUrl,'https://www.facebook.com/100');assert.equal(after.failureCode,'ACCOUNT_MISMATCH');assert.equal(after.recentFailureCode,'ACCOUNT_MISMATCH');assert.equal(after.requiresReconnect,true);
  assert.equal(store.get('socialInboxConnections','fb').lastErrorCode,'ACCOUNT_MISMATCH');assert.equal(store.get('socialNativeHealth','fb').errorCode,'ACCOUNT_MISMATCH');
});

test('core2 GA7: a verified rename promotes an app-scoped externalId to the canonical user_id',async t=>{
  const f=await fixture(t),store=f.app.store;store.put('channels','ig',{...store.get('channels','ig'),externalId:'900'});connectIg(f,{accountId:'900'});
  f.setIdentity({id:'900',user_id:'100',username:'new_u'});
  const ok7=await igRename(f,'new_u');assert.equal(ok7.status,200,JSON.stringify(ok7.data));const after=store.get('channels','ig');assert.equal(after.externalId,'100');assert.equal(after.handle,'new_u');
});

test('core2 GA8 · CA2: expired data access, a missing Threads expiry, an expired token and a different account refuse the rename',async t=>{
  {const f=await fixture(t);connectIg(f,{dataAccessExpiresAt:'2020-01-01T00:00:00.000Z'});const r=await igRename(f,'synk_new');assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/데이터 접근 권한이 만료/);assert.equal(f.calls.length,0);assert.equal(f.app.store.get('channels','ig').handle,'synk');}
  {let reads=0;const f=await fixture(t,{threadsConnectionFetch:async()=>{reads++;return json({id:'200',username:'th_new'});}}),store=f.app.store;
    store.put('channels','th',{id:'th',platform:'threads',externalId:'200',handle:'th_old',canonicalUrl:'https://www.threads.com/@th_old',displayName:'스레드',ownerIds:[f.admin.id],active:true});
    store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'200',connectedBy:f.admin.id});
    const r=await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@th_new'});assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/Threads 연결이 만료/);assert.equal(reads,0);assert.equal(store.get('channels','th').handle,'th_old');}
  {const f=await fixture(t);connectIg(f,{expiresAt:'2020-01-01T00:00:00.000Z'});assert.equal((await igRename(f,'synk_new')).status,409);assert.equal(f.calls.length,0);}
  {const f=await fixture(t);connectIg(f,{accountId:'555'});f.setIdentity({id:'900',user_id:'100',username:'synk_new'});const r=await igRename(f,'synk_new');assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/기존 계정 ID와 달라요/);assert.equal(f.app.store.get('channels','ig').handle,'synk');}
  // instagram-facebook reads the pinned professional account id, not /me.
  {const f=await fixture(t),store=f.app.store;connectIg(f,{authType:'instagram-facebook',accountId:'100',scope:'instagram_basic instagram_manage_comments pages_read_engagement'});store.put('channels','ig',{...store.get('channels','ig'),externalId:'100'});
    f.setHook((path,url)=>path==='100'&&url.searchParams.get('fields')==='id,username'?json({id:'100',username:'synk_fb_new'}):undefined);
    assert.equal((await igRename(f,'synk_fb_typo')).status,409);
    assert.equal((await igRename(f,'synk_fb_new')).status,200);assert.ok(f.calls.some(c=>c.path==='100'));assert.ok(!f.calls.some(c=>c.path==='me'));assert.equal(store.get('channels','ig').handle,'synk_fb_new');assert.equal(store.get('channels','ig').externalId,'100');}
});

test('core2 GA10: empty-body 429 and 401 responses map to the rate limit and reconnect answers',async t=>{
  for(const [status,expected] of [[429,429],[401,409],[503,502]]){
    const f=await fixture(t);connectIg(f);f.setHook(path=>path==='me'?new Response('',{status}):undefined);
    const r=await igRename(f,'synk_new');assert.equal(r.status,expected,`HTTP ${status}`);assert.equal(f.app.store.get('channels','ig').handle,'synk');
  }
  // GA5: an HTTP 200 carrying an HTML body is a transient upstream fault (502), not a rejected account (409).
  {const f=await fixture(t);connectIg(f);f.setHook(path=>path==='me'?new Response('<html>oops</html>',{status:200}):undefined);const r=await igRename(f,'synk_new');assert.equal(r.status,502,JSON.stringify(r.data));assert.equal(f.app.store.get('channels','ig').handle,'synk');}
  {const f=await fixture(t);connectIg(f);f.setHook(path=>path==='me'?new Response('<html>denied</html>',{status:403}):undefined);assert.equal((await igRename(f,'synk_new')).status,409,'a 4xx non-JSON body is still a rejection');}
  {const f=await fixture(t,{threadsConnectionFetch:async()=>new Response('',{status:429})}),store=f.app.store;
    store.put('channels','th',{id:'th',platform:'threads',externalId:'200',handle:'th_old',canonicalUrl:'https://www.threads.com/@th_old',displayName:'스레드',ownerIds:[f.admin.id],active:true});
    store.setSecret('channel:th',{accessToken:'th-tok',authType:'threads-login',accountId:'200',expiresAt:'2099-01-01T00:00:00.000Z',connectedBy:f.admin.id});
    assert.equal((await f.request(f.admin,'/api/channels/th/details',{publicUrl:'https://www.threads.com/@th_new'})).status,429);}
});

test('core2 A1: an unconnected Instagram channel with a pinned official ID cannot be renamed',async t=>{
  const f=await fixture(t),store=f.app.store;store.put('channels','ig',{...store.get('channels','ig'),externalId:'100'});
  const r=await igRename(f,'someone_else');assert.equal(r.status,409);assert.match(JSON.stringify(r.data),/계정이 연결된 상태에서만/);assert.equal(f.calls.length,0);
  assert.equal(store.get('channels','ig').canonicalUrl,'https://www.instagram.com/synk/');
});

// Fable 5.2 independent design review follow-ups (P1 #1 · P3 #3 · P3 #4).
test('Fable P1 #1: importLegacy matches a renamed legacyId channel before a newer channel that took its old address',async t=>{
  const f=await fixture(t,withLegacyFiles(t)),store=f.app.store;
  // A (stored first) now owns the old address U1; B carries legacyId L1 and was renamed U1 -> U2.
  store.put('channels','a-new',{id:'a-new',platform:'instagram',handle:'synk.mn',canonicalUrl:'https://www.instagram.com/synk.mn/',displayName:'새 채널 A',ownerIds:[f.admin.id],active:true,connectionVersion:1});
  store.put('channels','b-legacy',{id:'b-legacy',platform:'instagram',handle:'synk_mn_renamed',canonicalUrl:'https://www.instagram.com/synk_mn_renamed/',displayName:'예전 채널 B',legacyId:'lab-instagram',ownerIds:[f.admin.id],active:true,connectionVersion:1});
  assert.equal(store.all('channels').findIndex(c=>c.id==='a-new')<store.all('channels').findIndex(c=>c.id==='b-legacy'),true);
  // Observe which existing channel each importLegacy lookup resolves to (the L1 mapping decides where legacy posts land).
  const matched=[],all=store.all.bind(store);
  store.all=kind=>{const rows=all(kind);if(kind!=='channels')return rows;const find=rows.find.bind(rows);rows.find=fn=>{const hit=find(fn);if(hit&&['a-new','b-legacy'].includes(hit.id))matched.push(hit.id);return hit;};return rows;};
  let r;try{r=await f.request(f.admin,'/api/import-legacy',{});}finally{store.all=all;}
  assert.equal(r.status,200,JSON.stringify(r.data));
  assert.deepEqual(matched,['b-legacy'],'legacyId L1 must win over the address match on A');
  assert.equal(store.all('channels').filter(c=>c.legacyId==='lab-instagram').length,1);
  assert.equal(store.get('channels','a-new').legacyId,undefined);
  assert.equal(store.get('posts','legacy:p-core2').channelId,'b-legacy');
});

test('Fable P3 #4: an admin demoted to member during live rename verification is refused with 403',async t=>{
  const f=await fixture(t),store=f.app.store;connectIg(f);f.setIdentity({id:'900',user_id:'100',username:'new_u'});store.put('channels','ig',{...store.get('channels','ig'),externalId:'100'});
  f.setHook(path=>{if(path==='me')store.put('users',f.admin.id,{...store.get('users',f.admin.id),role:'member'});});
  const r=await igRename(f,'new_u');assert.equal(r.status,403,JSON.stringify(r.data));
  const after=store.get('channels','ig');assert.equal(after.canonicalUrl,'https://www.instagram.com/synk/');assert.equal(after.handle,'synk');assert.equal(after.connectionVersion,2);
});

test('Fable P3 #3: promoting an app-scoped externalId also moves credentials.accountId so collectors do not hit ACCOUNT_MISMATCH',async t=>{
  const f=await fixture(t),store=f.app.store;store.put('channels','ig',{...store.get('channels','ig'),externalId:'900'});connectIg(f,{accountId:'900'});
  f.setIdentity({id:'900',user_id:'100',username:'new_u'});
  const r=await igRename(f,'new_u');assert.equal(r.status,200,JSON.stringify(r.data));
  const after=store.get('channels','ig'),secret=store.secret('channel:ig');
  assert.equal(after.externalId,'100');assert.equal(secret.accountId,'100');assert.equal(secret.appScopedId,'900');
  assert.equal(secret.accessToken,'ig-tok');assert.equal(secret.connectedBy,f.admin.id);
});
