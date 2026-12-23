import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {today} from './store.mjs';
import {recentNextCheckAt,shouldCollectRecent,planFailure,recentPolicyChannel} from './collection-policy.mjs';

const advance=(at,n)=>new Date(Date.parse(at)+n*60000).toISOString();
const failure=(code,retryable=true)=>Object.assign(new Error('fixture failure'),{code,retryable});
async function fixture(t,collector){
  const dir=await mkdtemp(join(tmpdir(),'synk-hype-'));let at=today()+'T00:00:00.000Z';
  const app=createCompanyApp({dataDir:dir,port:0,allowTestHost:true,schedule:false,clock:()=>at,collector});
  const address=await app.start(),base=`http://127.0.0.1:${address.port}`;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(dir.includes('synk-hype-'));await rm(dir,{recursive:true,force:true});});
  const admin=app.store.createUser({name:'Admin',email:'admin@example.test',role:'admin'});
  const member=app.store.createUser({name:'Member',email:'member@example.test',role:'member',teamId:'team-a'});
  const other=app.store.createUser({name:'Other',email:'other@example.test',role:'member',teamId:'team-b'});
  app.store.put('settings','company',{companyName:'Test',enabled:true,hourKst:9});
  const sessions=new Map([admin,member,other].map(u=>[u.id,app.store.mint('session',u.id,{csrfToken:'csrf-test'},10)]));
  const call=async(path,body,user=admin)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(user?{Cookie:`synk_company_session=${sessions.get(user.id)}`} : {}),...(body!==undefined?{'Content-Type':'application/json',Origin:app.origin,'X-CSRF-Token':'csrf-test'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};};
  const add=(id,owner=admin,connected=true)=>{const c={id,platform:'youtube',canonicalUrl:`https://www.youtube.com/@${id}`,handle:id,displayName:id,active:true,ownerIds:[owner.id],teamId:owner.teamId||null,status:'ready',connectionVersion:0,createdAt:at};app.store.put('channels',id,c);if(connected)app.store.setSecret('channel:'+id,{apiKey:'fixture-key',connectedBy:owner.id});return c;};
  return{app,dir,admin,member,other,add,call,getAt:()=>at,setAt:x=>{at=x;},tick:async x=>{at=x;await app.scheduledTick(x);await app.waitForIdle();}};
}
function result(channel,at,views=9500){return{channel:{externalId:channel.id,displayName:channel.id,followers:100},posts:[{externalId:'recent',url:'https://www.youtube.com/watch?v=abcdefghijk',title:'recent '+channel.id,publishedAt:advance(at,-60),metrics:{views,likes:0,comments:2,shares:null,saves:null,reach:null}},{externalId:'old',url:'https://www.youtube.com/watch?v=oldoldoldol',title:'old',publishedAt:advance(at,-8*1440),metrics:{views:100}}],warnings:[],coverage:{status:'complete',ownerAuthorized:false}};}

test('full daily scan and 30-minute bounded recent scan preserve separate status and same-day observations',async t=>{
  const calls=[];let f;f=await fixture(t,async(c,credentials,options)=>{assert.equal(credentials.apiKey,'fixture-key');calls.push(options);return result(c,f.getAt(),calls.length===1?9500:11000);});
  f.add('first');const start=f.getAt();await f.tick(start);
  assert.equal(calls.length,1);assert.equal(calls[0],undefined);
  await f.tick(advance(start,29));assert.equal(calls.length,1);
  await f.tick(advance(start,30));assert.equal(calls.length,2);
  assert.equal(calls[1].recentSince,advance(start,30-7*1440));assert.equal(calls[1].now,advance(start,30));
  const channel=f.app.store.get('channels','first');assert.equal(channel.lastCollectedAt,start);assert.equal(channel.recentLastCollectedAt,advance(start,30));assert.equal(channel.status,'success');
  assert.equal(f.app.store.all('snapshots').length,2,'one daily snapshot per post');
  assert.equal(f.app.store.get('snapshots','first:recent:'+today()).views,9500,'30-minute observations must not rewrite the full daily snapshot');
  assert.equal(f.app.store.all('channelSnapshots')[0].checkedAt,start);
  const obs=f.app.store.all('hypeObservations');assert.equal(obs.length,2);assert.ok(obs.every(o=>o.postId==='first:recent'));assert.equal(obs[1].likes,0);assert.equal(obs[1].shares,null);assert.equal(obs[1].expiresAt,advance(start,30+8*1440));
  const feed=await f.call('/api/hype');assert.equal(feed.status,200);assert.equal(feed.data.collection.nextCheckAt,advance(start,60));assert.equal(feed.data.collection.connectedChannels,1);assert.equal(feed.data.items[0].kind,'milestone');
});

test('hype endpoint requires a login and applies channel ownership, team and scope filters',async t=>{
  let f;f=await fixture(t,async c=>result(c,f.getAt()));f.add('mine',f.member);f.add('hidden',f.other);const start=f.getAt();await f.tick(start);await f.tick(advance(start,30));
  assert.equal((await f.call('/api/hype',undefined,null)).status,401);
  const member=await f.call('/api/hype',undefined,f.member);assert.equal(member.status,200);assert.equal(member.data.collection.activeChannels,1);assert.equal(member.data.eligiblePostCount,1);assert.ok(!JSON.stringify(member.data).includes('hidden'));
  const inaccessible=await f.call('/api/hype?teamId=team-b',undefined,f.member);assert.equal(inaccessible.data.collection.activeChannels,0);assert.deepEqual(inaccessible.data.items,[]);
  assert.equal((await f.call('/api/hype?scope=mine',undefined,f.admin)).data.collection.activeChannels,0);
  assert.equal((await f.call('/api/hype?teamId=team-b')).data.collection.activeChannels,1);
});

test('recent retry respects backoff without overwriting full success and reconnect clears the incident',async t=>{
  let calls=0,f;f=await fixture(t,async(c,_,options)=>{calls++;if(options&&calls===2)throw failure('TIMEOUT');return result(c,f.getAt());});
  f.add('retry');const start=f.getAt();await f.tick(start);await f.tick(advance(start,30));
  const saved=f.app.store.get('channels','retry');assert.equal(saved.status,'success');assert.equal(saved.lastCollectedAt,start);assert.equal(saved.recentStatus,'error');assert.equal(saved.recentNextRetryAt,advance(start,35));
  await f.tick(advance(start,34));assert.equal(calls,2);
  const waiting=(await f.call('/api/hype')).data.collection;assert.equal(waiting.backoffChannels,1);assert.equal(waiting.nextCheckAt,advance(start,35));
  await f.tick(advance(start,35));assert.equal(calls,3);assert.equal(f.app.store.get('channels','retry').recentFailureKind,null);
  f.app.store.put('channels','retry',{...f.app.store.get('channels','retry'),recentFailureKind:'auth',recentRequiresReconnect:true,recentStatus:'error'});
  await f.tick(advance(start,100));assert.equal(calls,3);
  assert.equal((await f.call('/api/channels/retry/connection',{apiKey:'fixture-key'})).status,200);assert.equal(f.app.store.get('channels','retry').recentRequiresReconnect,false);
});

test('rate limiting, no connection, archive and pause never create 30-minute retry storms',()=>{
  const at='2026-09-27T00:00:00.000Z',failureState=planFailure(failure('RATE_LIMITED'),{},at);
  const c={id:'x',platform:'youtube',active:true,connected:true,status:'success',lastCollectedAt:at,recentStatus:'error',...Object.fromEntries(Object.entries(failureState).map(([k,v])=>['recent'+k[0].toUpperCase()+k.slice(1),v]))};
  assert.equal(recentNextCheckAt(c,{at:advance(at,30)}),advance(at,1440));assert.equal(shouldCollectRecent(c,{at:advance(at,30)}),false);
  for(const override of [{active:false},{connected:false},{collectionDisabled:true},{recentStatus:'collecting'}])assert.equal(shouldCollectRecent({...c,...override},{at:advance(at,1440)}),false);
  assert.equal(shouldCollectRecent(c,{at:advance(at,1440),enabled:false}),false);assert.equal(shouldCollectRecent(c,{at:advance(at,1440)}),true);
  assert.equal(recentPolicyChannel(c).failureKind,'rate-limit');
  const evening='2026-09-27T12:00:00.000Z';
  const exhausted={...c,recentLastFailureAt:evening,recentLastAttemptAt:evening,recentNextRetryAt:null,recentRetryCount:3};
  assert.equal(recentNextCheckAt(exhausted,{at:advance(evening,1)}),advance(evening,1440),'midnight cannot shorten quota cooldown after retry exhaustion');
});

test('disconnect deletes API hype observations and retention cleanup removes expired or orphaned rows',async t=>{
  let f;f=await fixture(t,async c=>result(c,f.getAt()));f.add('cleanup');const start=f.getAt();await f.tick(start);
  assert.equal(f.app.store.all('hypeObservations').length,1);
  const sample=f.app.store.all('hypeObservations')[0];
  // 확인한 지는 얼마 안 됐지만 보관 기한만 지난 관측이다. 실제와 같은 열쇠 모양이고, 이 글의 관측은 이것뿐이다.
  const post=f.app.store.get('posts','cleanup:recent'),late='cleanup:late:'+advance(start,-5);f.app.store.put('posts','cleanup:late',{...post,id:'cleanup:late',externalId:'late'});
  f.app.store.put('hypeObservations',late,{...sample,id:late,postId:'cleanup:late',checkedAt:advance(start,-5),expiresAt:advance(start,-1)});
  f.app.store.put('hypeObservations','too-old',{...sample,id:'too-old',checkedAt:advance(start,-9*1440),expiresAt:advance(start,1440)});
  f.app.store.put('hypeObservations','orphan',{...sample,id:'orphan',postId:'missing'});
  const hidden=await f.call('/api/hype');assert.equal(hidden.status,200);assert.equal(hidden.data.eligiblePostCount,2);assert.equal(hidden.data.observedPostCount,1,'지우기 전에도 만료된 관측은 보이지 않는다');
  await f.app.waitForIdle();assert.deepEqual(f.app.store.all('hypeObservations').map(row=>row.id),[sample.id]);
  await f.call('/api/channels/cleanup/disconnect',{});assert.equal(f.app.store.all('hypeObservations').length,0);assert.equal((await f.call('/api/hype')).data.collection.connectedChannels,0);
});

test('화제 화면은 쌓인 만료 기록을 읽거나 기다리지 않고, 응답 뒤에 조금씩 나눠 지운다',async t=>{
  let f;f=await fixture(t,async c=>result(c,f.getAt()));f.add('sweep');const start=f.getAt();await f.tick(start);const store=f.app.store,[sample]=store.all('hypeObservations'),post=store.get('posts','sweep:recent');
  store.transaction(()=>{
    for(let n=0;n<450;n++){const checkedAt=advance(start,-9*1440-n*30);store.put('hypeObservations','sweep:recent:'+checkedAt,{...sample,id:'sweep:recent:'+checkedAt,checkedAt,expiresAt:advance(checkedAt,8*1440)});}
    store.put('posts','sweep:gone',{...post,id:'sweep:gone',externalId:'gone',expiresAt:start});store.put('hypeObservations','sweep:gone:'+start,{...sample,id:'sweep:gone:'+start,postId:'sweep:gone'});
    const old=n=>({id:'sweep:recent:old-'+n,postId:'sweep:recent',date:'2026-01-01',checkedAt:start,views:1,source:'api:youtube',expiresAt:advance(start,-1)});for(let n=0;n<450;n++)store.put('snapshots',old(n).id,old(n));
    // 앞 번호가 같은 다른 글의 관측은 이 글의 것으로 세지 않는다.
    store.put('hypeObservations','sweep:recent:x:'+start,{...sample,id:'sweep:recent:x:'+start,postId:'sweep:recent:x',views:99999999});
  });
  const sweeps=[],order=[],once=[];const sweep=store.sweepWhere.bind(store),transaction=store.transaction.bind(store),under=store.under.bind(store),removeViewed=store.removeViewed.bind(store);
  store.under=(...args)=>{order.push('읽기');return under(...args);};store.removeViewed=(kind,...rest)=>{const count=removeViewed(kind,...rest);once.push([kind,count]);return count;};
  store.sweepWhere=(kind,after,rows,...rest)=>{const step=sweep(kind,after,rows,...rest);sweeps.push([kind,rows,step.removed]);return step;};store.transaction=work=>{order.push('지우기');return transaction(work);};
  const feed=await f.call('/api/hype');assert.equal(feed.status,200);
  assert.equal(feed.data.eligiblePostCount,1,'만료된 글은 지우기 전에도 보이지 않는다');assert.equal(feed.data.observedPostCount,1);assert.ok(feed.data.items.every(item=>item.value<99999999));
  await f.app.waitForIdle();assert.deepEqual(store.all('hypeObservations').map(row=>row.id),[sample.id]);assert.equal(store.get('posts','sweep:gone'),null);assert.ok(store.get('posts','sweep:recent'));
  assert.deepEqual(order,['읽기','지우기'],'응답에 쓸 것을 다 읽은 뒤에 지운다');
  assert.ok(sweeps.every(([kind,rows,removed])=>kind==='hypeObservations'&&rows===200&&removed<=200));assert.equal(sweeps.length,3,'453줄을 세 번에 나눠 훑는다');
  assert.deepEqual(once,[['snapshots',450],['channelSnapshots',0]],'날마다의 숫자는 보관 연장과 엇갈리지 않게 한꺼번에 지운다');
  const before=sweeps.length;assert.deepEqual((await f.call('/api/hype')).data.items,feed.data.items);await f.app.waitForIdle();assert.equal(sweeps.length,before,'한 시간 안에는 다시 훑지 않는다');
  f.setAt(advance(start,61));await f.call('/api/hype');await f.app.waitForIdle();assert.ok(sweeps.length>before);
});

test('큰 응답을 만들라는 요청이 끊임없이 이어져도 만료된 기록을 지운다',async t=>{
  let f;f=await fixture(t,async c=>result(c,f.getAt()));f.add('busy');const start=f.getAt();await f.tick(start);const store=f.app.store,[sample]=store.all('hypeObservations');
  store.transaction(()=>{for(let n=0;n<450;n++){const checkedAt=advance(start,-9*1440-n*30);store.put('hypeObservations','busy:recent:'+checkedAt,{...sample,id:'busy:recent:'+checkedAt,checkedAt,expiresAt:advance(checkedAt,8*1440)});}});
  // 네 줄이 저마다 답을 받자마자 또 묻는다. 글 여덟을 읽을 때마다 한 번씩 쉴 만큼 걸리게 해서, 하나를 짓는 동안 나머지가 줄에 선다. 줄이 빌 때만 지우면 끝까지 지우지 못한다.
  const post=store.get('posts','busy:recent');for(let n=0;n<7;n++)store.put('posts','busy:more-'+n,{...post,id:'busy:more-'+n,externalId:'more-'+n});
  const under=store.under.bind(store);store.under=(...args)=>{const until=performance.now()+16;while(performance.now()<until);return under(...args);};
  let asked=0;const busy=()=>store.all('hypeObservations').length>1&&asked<60;
  await Promise.all([1,2,3,4].map(async()=>{while(busy()){asked++;assert.equal((await f.call('/api/hype')).status,200);}}));
  assert.deepEqual(store.all('hypeObservations').map(row=>row.id),[sample.id],'요청이 이어지는 동안에도 지워진다');
});

test('화제를 읽는 사이 관측이 한꺼번에 지워지면 일부만 남은 채 세지 않고 다시 읽는다',async t=>{
  let f;f=await fixture(t,async c=>result(c,f.getAt()));f.add('mixed');const start=f.getAt();await f.tick(start);const store=f.app.store,[sample]=store.all('hypeObservations'),post=store.get('posts','mixed:recent');
  store.put('posts','mixed:second',{...post,id:'mixed:second',externalId:'second'});store.put('hypeObservations','mixed:second:'+start,{...sample,id:'mixed:second:'+start,postId:'mixed:second'});
  assert.equal((await f.call('/api/hype')).data.observedPostCount,2);await f.app.waitForIdle();
  const under=store.under.bind(store);let reads=0;store.under=(...args)=>{const rows=under(...args);if(!reads++)store.removeWhere('hypeObservations','1=1');return rows;};
  const feed=await f.call('/api/hype');assert.equal(feed.status,200);assert.equal(feed.data.observedPostCount,0);assert.equal(feed.data.eligiblePostCount,2);assert.equal(reads,4,'두 글을 처음부터 다시 읽는다');
  // 읽는 사이 새 수집이 들어오면 그 시각을 기준으로 새 관측까지 센다.
  const later=advance(start,1);reads=0;store.put('hypeObservations',sample.id,sample);store.under=(...args)=>{const rows=under(...args);if(!reads++){f.setAt(later);store.put('hypeObservations','mixed:recent:'+later,{...sample,id:'mixed:recent:'+later,checkedAt:later});}return rows;};
  const fresh=await f.call('/api/hype');assert.equal(fresh.data.generatedAt,later);assert.equal(fresh.data.latestObservationAt,later);
  // 다른 연결이 지운 것도 알아차린다.
  const outside=new DatabaseSync(join(f.dir,'company.sqlite'));
  try{
    reads=0;store.under=(...args)=>{const rows=under(...args);if(!reads++)outside.exec("DELETE FROM documents WHERE kind='hypeObservations'");return rows;};
    const wiped=await f.call('/api/hype');assert.equal(wiped.data.observedPostCount,0);assert.equal(reads,4);
    // 읽을 때마다 바뀌어도 세 번째에는 쉬지 않고 읽어 끝낸다.
    reads=0;store.under=(...args)=>{reads++;store.put('hypeObservations','mixed:other:'+reads,{...sample,id:'mixed:other:'+reads,postId:'mixed:other'});return under(...args);};
    assert.equal((await f.call('/api/hype')).status,200);assert.equal(reads,6);
  }finally{outside.close();}
});

test('partial recent collection retains measurements but applies collectionError cooldown',async t=>{
  let calls=0,f;f=await fixture(t,async(c,_,options)=>{calls++;const data=result(c,f.getAt());if(options)data.coverage={status:'partial',scope:'recent',collectionError:{code:'RATE_LIMITED',retryable:true}};return data;});
  f.add('partial');const start=f.getAt();await f.tick(start);await f.tick(advance(start,30));assert.equal(calls,2);
  assert.equal(f.app.store.all('hypeObservations').length,2);const c=f.app.store.get('channels','partial');assert.equal(c.status,'success');assert.equal(c.recentFailureKind,'rate-limit');
  await f.tick(advance(start,60));assert.equal(calls,2);assert.equal((await f.call('/api/hype')).data.collection.backoffs[0].nextRetryAt,advance(start,1470));
});

test('recent null metrics cannot erase full daily measurements and queued work stays sequential',async t=>{
  let active=0,maxActive=0,f;f=await fixture(t,async(c,_,options)=>{active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,5));active--;const data=result(c,f.getAt());if(options){data.posts[0].metrics.views=null;data.coverage.status='partial';}return data;});
  f.add('one');f.add('two');const start=f.getAt();await f.tick(start);await f.tick(advance(start,30));
  assert.equal(maxActive,1);
  assert.ok(f.app.store.all('snapshots').filter(x=>x.postId.endsWith(':recent')).every(x=>x.views===9500&&x.checkedAt===start));
  assert.ok(f.app.store.all('hypeObservations').filter(x=>x.checkedAt===advance(start,30)).every(x=>x.views===null));
  const c=f.app.store.get('channels','one');assert.equal(c.coverage.status,'complete');assert.equal(c.recentCoverage.status,'partial');
});

test('a connection version change while recent collection runs rejects stale observations and releases busy status',async t=>{
  let release,entered;const pending=new Promise(resolve=>{entered=resolve;});let f;
  f=await fixture(t,async(c,_,options)=>{if(options){entered();await new Promise(resolve=>{release=resolve;});}return result(c,f.getAt());});
  f.add('versioned');const start=f.getAt();await f.tick(start);f.setAt(advance(start,30));
  await f.app.scheduledTick(f.getAt());await pending;
  const c=f.app.store.get('channels','versioned');f.app.store.put('channels',c.id,{...c,connectionVersion:c.connectionVersion+1});release();await f.app.waitForIdle();
  assert.equal(f.app.store.all('hypeObservations').length,1);assert.equal(f.app.store.get('channels',c.id).recentStatus,'ready');
});
