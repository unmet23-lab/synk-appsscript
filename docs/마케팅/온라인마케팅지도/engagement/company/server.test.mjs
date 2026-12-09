import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { today } from './store.mjs';
import { shiftDate } from '../analytics.mjs';
import { request as httpRequest } from 'node:http';

async function fixture(t,collector,extra={}){
 const dir=await mkdtemp(join(tmpdir(),'synk-company-test-'));
 const app=createCompanyApp({dataDir:dir,port:0,allowTestHost:true,schedule:false,collector,...extra});
 const address=await app.start(),base=`http://127.0.0.1:${address.port}`;
 t.after(async()=>{await app.stop();await rm(dir,{recursive:true,force:true});});
 const admin=app.store.createUser({name:'Test Admin',email:'admin@example.test',password:'a-valid-test-password',role:'admin'});
 async function client(email='admin@example.test',password='a-valid-test-password'){
   let cookie='',csrf='';
   const request=async(path,body,overrides={})=>{const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json',Origin:app.origin,'X-CSRF-Token':csrf}),Cookie:cookie,...overrides},...(body===undefined?{}:{body:JSON.stringify(body)})});const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];let data;try{data=await res.json();}catch{}if(data?.csrfToken)csrf=data.csrfToken;return{status:res.status,data,res};};
   if(email)assert.equal((await request('/api/login',{email,password})).status,200);
   return request;
 }
 return{app,base,dir,admin,client};
}
test('invite only signup, one use tokens, staff isolation and forged requests',async t=>{
 const {app,client}=await fixture(t);const a=await client();
 const invite=await a('/api/members/invite',{name:'Employee',email:'staff@example.test',workspaceProfile:{memberships:[{company:'PULSE',role:'producer'}],duties:['social']}});assert.equal(invite.status,201);
 const joinToken=new URL(invite.data.inviteUrl).hash.slice('#invite='.length);
 const m=await client(null);assert.equal((await m('/api/join',{token:joinToken,name:'Employee',password:'staff-valid-password'})).status,201);
 assert.equal((await m('/api/join',{token:joinToken,name:'x',password:'staff-valid-password'})).status,403);
 const ca=(await a('/api/channels',{urls:'https://www.youtube.com/@company'})).data.added[0];
 assert.equal((await m('/api/channels/'+ca.id+'/collect',{})).status,404);
 assert.equal((await m('/api/state')).data.channels.length,0);
 assert.equal((await m('/api/channels',{urls:'https://www.youtube.com/@company'})).data.errors.length,1);
 const mine=await m('/api/channels',{urls:'https://www.instagram.com/staffpage/',ownerId:app.store.all('users')[0].id});assert.equal(mine.data.added[0].owners[0].name,'Employee');
 assert.equal((await m('/api/settings',{hourKst:1,enabled:true})).status,403);
 assert.equal((await a('/api/channels',{urls:'https://youtube.com/@evil'},{Origin:'https://evil.example'})).status,403);
 assert.equal((await a('/api/channels',{urls:'https://youtube.com/@evil'},{'X-CSRF-Token':'wrong'})).status,403);
});
test('bulk URL validation, duplicates, shared ownership and deactivation',async t=>{
 const {app,client}=await fixture(t);const a=await client();const u=app.store.createUser({email:'staff2@example.test',name:'Employee 2',password:'staff-valid-password'});
 const r=await a('/api/channels',{urls:'https://youtube.com/@hello\nhttps://www.youtube.com/@hello/\nhttp://127.0.0.1/private\nhttps://youtube.com.evil.test/@x'});
 assert.equal(r.data.added.length,1);assert.equal(r.data.existing.length,1);assert.equal(r.data.errors.length,2);
 const c=r.data.added[0];assert.equal((await a(`/api/channels/${c.id}/owners`,{userIds:[app.store.all('users')[0].id,u.id]})).status,200);
 const m=await client('staff2@example.test','staff-valid-password');assert.equal((await m('/api/state')).data.channels.length,1);
 assert.equal((await a('/api/analytics')).data.channels.length,1);
 await a(`/api/members/${u.id}/status`,{active:false});assert.equal((await m('/api/state')).status,401);
});

test('admin can bind existing public statistics reader without creating owner or publishing credentials',async t=>{
 const {app,client}=await fixture(t,async c=>({channel:{externalId:c.externalId},posts:[],coverage:{status:'complete',ownerAuthorized:false}}));const a=await client();
 const staff=app.store.createUser({name:'Staff',email:'public-reader-staff@example.test',password:'staff-valid-password',role:'member'});
 const c=(await a('/api/channels',{urls:'https://www.youtube.com/@synkshift',ownerId:staff.id})).data.added[0];
 const m=await client(staff.email,'staff-valid-password');
 assert.equal((await m(`/api/channels/${c.id}/public-collection`,{})).status,403);
 assert.equal((await a(`/api/channels/${c.id}/public-collection`,{})).status,409,'missing shared reader is not silently provisioned');
 app.store.setSecret('collection:youtube-public',{accessToken:'private-public-reader',refreshToken:'private-refresh',clientId:'client',clientSecret:'private-client',connectedBy:app.store.all('users').find(u=>u.role==='admin').id,channelIds:['existing'],expiresAt:new Date(Date.now()+3600000).toISOString()});
 app.store.put('channels','existing',{id:'existing',platform:'youtube',active:true,status:'collecting',ownerIds:[staff.id]});
 assert.equal((await a(`/api/channels/${c.id}/public-collection`,{})).status,409,'do not invalidate a reader while another channel collects');
 app.store.put('channels','existing',{...app.store.get('channels','existing'),status:'success'});
 const targetBefore=app.store.get('channels',c.id),readerBefore=app.store.secret('collection:youtube-public'),auditBefore=app.store.all('audit');
 app.store.put('channels',c.id,{...targetBefore,status:'collecting',connectionVersion:9});
 const collectingTarget=app.store.get('channels',c.id);
 assert.equal((await a(`/api/channels/${c.id}/public-collection`,{})).status,409,'a collecting target outside the current reader allowlist cannot be rebound');
 assert.deepEqual(app.store.get('channels',c.id),collectingTarget);
 assert.deepEqual(app.store.secret('collection:youtube-public'),readerBefore);
 assert.deepEqual(app.store.all('audit'),auditBefore);
 app.store.put('channels',c.id,targetBefore);
 const r=await a(`/api/channels/${c.id}/public-collection`,{});
 assert.equal(r.status,200);assert.equal(r.data.scope,'public-statistics-only');assert.equal(r.data.channel.connected,true);
 assert.doesNotMatch(JSON.stringify(r.data),/private-public-reader|private-refresh|private-client/);
 assert.equal(app.store.secret('channel:'+c.id),null);
 assert.deepEqual(app.store.secret('collection:youtube-public').channelIds,['existing',c.id]);
 const version=app.store.get('channels',c.id).connectionVersion;
 assert.equal((await a(`/api/channels/${c.id}/public-collection`,{})).status,200);
 assert.equal(app.store.get('channels',c.id).connectionVersion,version);
 assert.deepEqual(app.store.secret('collection:youtube-public').channelIds,['existing',c.id],'binding is idempotent');
 const other=(await a('/api/channels',{urls:'https://www.instagram.com/synkshift_ai/'})).data.added[0];
 assert.equal((await a(`/api/channels/${other.id}/public-collection`,{})).status,400);
 const report=await a('/api/analytics?business=SHIFT');assert.equal(report.data.scope.business,'SHIFT');assert.equal(report.data.channels.length,2);
 assert.equal((await a('/api/analytics?business=LAB')).data.channels.length,0);
 assert.equal((await a('/api/settings',{enabled:true,hoursKst:[9,21]})).status,200);
 assert.deepEqual((await a('/api/state')).data.schedule.hoursKst,[9,21]);
 assert.equal((await a('/api/settings',{hourKst:10})).status,200);assert.deepEqual((await a('/api/state')).data.schedule.hoursKst,[10,21]);
 assert.equal((await a('/api/analytics?business=SHIFT')).data.unassignedChannelCount,1);
 assert.equal((await a('/api/settings',{enabled:true,hoursKst:[9,24]})).status,400);
});
test('public reader binding preserves a running recent collection on the target or another reader channel',async t=>{
 const results=[];
 for(const scope of ['target','reader']){
  let release,started;const began=new Promise(resolve=>{started=resolve;}),hold=new Promise(resolve=>{release=resolve;});
  const {app,client,admin}=await fixture(t,async(c,credentials,options)=>{started(options);await hold;return {channel:{externalId:c.id},posts:[],coverage:{status:'complete'},warnings:[]};});
  const a=await client(),target=(await a('/api/channels',{urls:'https://youtube.com/@recent-target-'+scope})).data.added[0];
  const collecting=scope==='target'?target:(await a('/api/channels',{urls:'https://youtube.com/@recent-reader'})).data.added[0];
  await a(`/api/channels/${collecting.id}/connection`,{apiKey:'synthetic-recent-key'});
  app.store.setSecret('collection:youtube-public',{accessToken:'synthetic-reader',refreshToken:'synthetic-refresh',clientId:'synthetic-client',clientSecret:'synthetic-secret',connectedBy:admin.id,channelIds:scope==='reader'?[collecting.id]:[],expiresAt:new Date(Date.now()+3600000).toISOString()});
  app.enqueueCollection(admin,app.store.get('channels',collecting.id),{mode:'recent'});
  try{
   assert.ok((await began).recentSince);
   const channelBefore=app.store.get('channels',collecting.id),targetBefore=app.store.get('channels',target.id),readerBefore=app.store.secret('collection:youtube-public'),auditBefore=app.store.all('audit');
   assert.equal(channelBefore.recentStatus,'collecting');assert.notEqual(channelBefore.status,'collecting');
   const response=await a(`/api/channels/${target.id}/public-collection`,{});
   results.push({scope,status:response.status,recentStatus:app.store.get('channels',collecting.id).recentStatus});
   if(response.status===409){
    assert.deepEqual(app.store.get('channels',collecting.id),channelBefore);assert.deepEqual(app.store.get('channels',target.id),targetBefore);
    assert.deepEqual(app.store.secret('collection:youtube-public'),readerBefore);assert.deepEqual(app.store.all('audit'),auditBefore);
   }
  }finally{release();await app.waitForIdle();}
 }
 assert.deepEqual(results,[{scope:'target',status:409,recentStatus:'collecting'},{scope:'reader',status:409,recentStatus:'collecting'}]);
});

test('collector stores real zero/null, no first-observation growth, day drilldown and idempotency',async t=>{
 let views=100;const collect=async()=>({channel:{externalId:'channel1',displayName:'Channel One',followers:0,views:views},posts:[{externalId:'video1',url:'https://www.youtube.com/watch?v=video1',title:'One',publishedAt:'2026-01-01T00:00:00Z',metrics:{views,likes:0,comments:3,shares:null,saves:null,reach:null}}],coverage:{status:'complete',ownerAuthorized:false},warnings:[]});
 const {app,client}=await fixture(t,collect);const a=await client();const c=(await a('/api/channels',{urls:'https://youtube.com/@hello'})).data.added[0];
 await a(`/api/channels/${c.id}/connection`,{apiKey:'test-private-key'});
 await a(`/api/channels/${c.id}/collect`,{});await app.waitForIdle();
 let r=(await a('/api/day?date='+today())).data;assert.equal(r.byPost.length,1);assert.equal(r.metrics.views.latest,100);assert.equal(r.metrics.views.day.delta,null);assert.equal(r.metrics.likes.latest,0);assert.equal(r.metrics.shares.latest,null);
 const post=app.store.all('posts')[0],previous=shiftDate(today(),-1);app.store.put('snapshots','previous',{id:'previous',postId:post.id,date:previous,views:120,likes:0,comments:1,shares:null});
 views=110;await a(`/api/channels/${c.id}/collect`,{});await app.waitForIdle();
 r=(await a('/api/day?date='+today())).data;assert.equal(r.metrics.views.day.delta,-10);assert.equal(r.byPost[0].metrics.views.day.delta,-10);assert.equal(app.store.all('posts').length,1);assert.equal(app.store.all('snapshots').length,2);
 assert.equal((await a('/api/state')).data.channels[0].status,'success');
});
test('no secrets in state/database text; failed collection preserves last observation and reveals failure',async t=>{
 const {app,client,dir}=await fixture(t,async()=>{throw new Error('연결 권한이 만료됐습니다.');},{metaConnectionFetch:async raw=>{const path=new URL(raw).pathname;return new Response(JSON.stringify(path.endsWith('/me')?{id:'456',user_id:'123',username:'company'}:path.endsWith('/123/media')?{data:[{id:'789'}]}:path.endsWith('/789')?{id:'789',owner:{id:'456'}}:{data:[]}));}});const a=await client();const c=(await a('/api/channels',{urls:'https://instagram.com/company/'})).data.added[0];
 assert.equal((await a(`/api/channels/${c.id}/connection`,{accessToken:'super-secret-access-token',authType:'instagram-login',accountId:'123'})).status,200);
 const state=await a('/api/state');assert.ok(!JSON.stringify(state.data).includes('super-secret'));assert.ok(!JSON.stringify(app.store.all('users').map(u=>u.name)).includes('password'));
 const cipher=app.store.db.prepare('SELECT ciphertext FROM credentials').get().ciphertext;assert.ok(!cipher.includes('super-secret'));assert.equal(app.store.secret('channel:'+c.id).accessToken,'super-secret-access-token');
 await a(`/api/channels/${c.id}/collect`,{});await app.waitForIdle();assert.equal((await a('/api/state')).data.channels[0].status,'error');assert.equal(app.store.all('snapshots').length,0);
});
test('unauthenticated reads and unsafe hosts fail; empty ranges stay unknown',async t=>{
 const {app,base,client}=await fixture(t);assert.equal((await fetch(base+'/api/state')).status,401);
 const status=await new Promise((resolve,reject)=>{const req=httpRequest(base+'/api/state',{headers:{Host:'attacker.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});assert.equal(status,403);
 const a=await client();const report=await a('/api/analytics');assert.equal(report.data.metrics.views.latest,null);assert.equal(report.data.overview.channelCount,0);assert.equal((await a('/api/analytics?start=2026-02-30&end=2026-03-01')).status,400);
});
test('disconnect during collection cannot restore deleted API data',async t=>{
 let release,started;const began=new Promise(r=>{started=r;});const hold=new Promise(r=>{release=r;});
 const {app,client}=await fixture(t,async()=>{started();await hold;return {channel:{externalId:'x'},posts:[],coverage:{status:'complete'},warnings:[]};});
 const a=await client();const c=(await a('/api/channels',{urls:'https://youtube.com/@example'})).data.added[0];await a(`/api/channels/${c.id}/connection`,{apiKey:'test-key'});
 await a(`/api/channels/${c.id}/collect`,{});await began;await a(`/api/channels/${c.id}/disconnect`,{});release();await app.waitForIdle();
 assert.equal(app.store.all('channelSnapshots').length,0);assert.equal(app.store.secret('channel:'+c.id),null);
});
