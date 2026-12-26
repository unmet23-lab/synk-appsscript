import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldAccount} from '../world-account.mjs';
import {publicWorldConfig} from '../operating-mode.mjs';
import {WorldClient} from '../world-client.mjs';
import {createTownWorldHost} from '../world-town-client.mjs';
import {emptyPlayState} from '../../play-common/play-data.mjs';
import learningBrowser from '../../../atlas/game-browser.js';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const config={version:1,supabaseUrl:'https://identity.example.test',supabasePublishableKey:'sb_publishable_fixture',accountApiUrl:'https://identity.example.test',portalUrl:'https://identity.example.test/portal/',clients:{world:{clientId:'world-browser',redirectUri:'https://world.example.test/world/'}}};
const storage=()=>{const data=new Map();return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),data};};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
const snapshot=(id=A,revision=1)=>({ok:true,accountId:id,revision,avatar:{slots:{}},inventory:[]});
function fixture(options={}){
 const tab=storage(),cache=storage(),calls=[];tab.setItem('synk.oauth.session.world',JSON.stringify({access_token:'token-a',refresh_token:'refresh-a',expires_at:Date.now()+3600000}));
 let client,invalidations=0;
 const account=createWorldAccount({config,storage:tab,getUrl:()=>options.url||'https://world.example.test/world/',replaceUrl:options.replaceUrl||(()=>{}),navigate:options.navigate||(()=>{}),
  accountFactory:options.accountFactory||(({getAccessToken})=>({load:async()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}]}),revokeSession:async()=>{calls.push({revokeToken:getAccessToken()});return {refreshRevoked:true};}})),
  requestToken:options.requestToken,now:options.now,
  onInvalidate:()=>{invalidations++;client?.invalidate();},fetcher:async(url,init)=>{calls.push({url,init});if(options.fetcher)return options.fetcher(url,init);return reply(snapshot());}});
 client=new WorldClient({account,storage:cache,tabStorage:tab,broadcastAppearance:false});
 return {account,client,tab,cache,calls,invalidations:()=>invalidations};
}
test('account mode validates only public settings and a safe static base path',()=>{
 assert.equal(publicWorldConfig({mode:'account',basePath:'/world/',account:config},'https://world.example.test/world/').account.clients.world.clientId,'world-browser');
 assert.throws(()=>publicWorldConfig({mode:'account',account:{...config,supabasePublishableKey:'sb_secret_wrong'}},'https://world.example.test/'));
 assert.throws(()=>publicWorldConfig({mode:'account',basePath:'/../private/',account:config},'https://world.example.test/'));
 assert.throws(()=>publicWorldConfig({mode:'account',account:{...config,clients:{world:{...config.clients.world,clientSecret:'wrong'}}}},'https://world.example.test/'));
});
// 신판 한 길(유호님 12-04): 새 길은 깃발 없이 늘 쓴다. 공개된 설정 파일에 옛 깃발이 남아 있어도 셸로 넘기지 않는다.
test('Atlas 새 길의 옛 깃발(atlasNext · atlasNextGuest)은 설정에 적혀 있어도 넘기지 않는다(신판 한 길)',()=>{
 for(const [label,input] of [['리허설',{mode:'rehearsal'}],['공개',{mode:'account',basePath:'/world/',account:config}]])
  assert.deepEqual(publicWorldConfig({...input,features:{atlasNext:true,atlasNextGuest:false,worldFeedback:true}},'https://world.example.test/world/').features,{worldFeedback:true},label);
});
test('operating WORLD restores verified SYNK ID and never calls synthetic session or cookie routes',async()=>{
 const f=fixture();assert.equal(await f.client.restore(),true);assert.equal(f.client.snapshot.accountId,A);assert.equal(f.client.accessToken,null);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'https://identity.example.test/functions/v1/synk-world-v1/bootstrap');
 assert.equal(f.calls[0].init.credentials,'omit');assert.equal(f.calls[0].init.headers.Authorization,'Bearer token-a');assert.equal(f.calls[0].init.headers['X-Synk-Rehearsal'],undefined);
 assert.equal([...f.cache.data.values()].some(s=>s.includes('token-a')),false);
});
test('same-tab account replacement immediately masks old state and prevents an old account command',async()=>{
 const f=fixture();await f.client.restore();const n=f.calls.length;
 f.tab.setItem('synk.oauth.session.world',JSON.stringify({access_token:'token-b',expires_at:Date.now()+3600000,refresh_token:null}));
 await assert.rejects(f.client.start(),{code:'STALE_RESPONSE'});assert.equal(f.client.snapshot,null);assert.equal(f.calls.length,n);assert.equal(f.account.identity().accountId,null);
});
test('logout beats delayed decoded WORLD replies and uses only captured credentials for server revocation',async()=>{
 const held=deferred();let hold=false;
 const f=fixture({fetcher:async url=>url.includes('/auth/v1/logout')?reply({}):hold?reply(await held.promise):reply(snapshot())});await f.client.restore();hold=true;
 const pending=f.client.refresh();await new Promise(r=>setTimeout(r,0));await f.client.logout();held.resolve(snapshot(A,9));
 await assert.rejects(pending,{code:'STALE_RESPONSE'});assert.equal(f.client.snapshot,null);assert.equal(f.tab.getItem('synk.oauth.session.world'),null);assert.equal(f.calls.find(c=>c.revokeToken).revokeToken,'token-a');
});
test('an API cannot substitute another account under an existing WORLD session',async()=>{
 const f=fixture({fetcher:async()=>reply(snapshot(B))});await assert.rejects(f.client.restore(),{code:'ACCOUNT_MISMATCH'});assert.equal(f.client.snapshot,null);
});
test('offline retains account-scoped outfit outbox and replays the same request against actual API',async()=>{
 let offline=false,revision=1;const commands=[];
 const f=fixture({fetcher:async(url,init)=>{if(offline)throw new TypeError('offline');if(init.body){commands.push(JSON.parse(init.body));revision++;}return reply(snapshot(A,revision));}});
 await f.client.restore();offline=true;await assert.rejects(f.client.equip({body:'mongle-apron-starter'}),{code:'NETWORK_UNAVAILABLE'});
 const id=f.client.pending.requestId;assert.ok(f.cache.getItem(`synk-world-v1-pending:${A}`));offline=false;await f.client.sendPending();assert.equal(commands[0].requestId,id);assert.equal(f.client.pending,null);
});
test('PKCE sign-in navigates to registered existing world-browser with no access token in URL',async()=>{
 let destination;const f=fixture({navigate:url=>destination=url});await f.client.signIn();
 const url=new URL(destination);assert.equal(url.pathname,'/auth/v1/oauth/authorize');assert.equal(url.searchParams.get('client_id'),'world-browser');assert.equal(url.searchParams.get('redirect_uri'),'https://world.example.test/world/');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.has('access_token'),false);assert.ok(f.tab.getItem('synk.oauth.pending.world'));
});
test('Town commands pin actual academy class and reject sharing/membership metadata moving backward',async()=>{
 let revision=3;const binding=()=>({kind:'academy',classId:A,townId:B,learnerId:B,membershipRevision:2,sharing:{enabled:true,revision}});
 const f=fixture({fetcher:async url=>url.includes('synk-town')?reply({...snapshot(),state:{revision:1},binding:binding()}):reply(snapshot())});await f.client.restore();
 await f.client.request('town/state');await f.client.request('town/command',{method:'POST',body:{id:'fixed-id',type:'DAY_MOVE',payload:{location:'cafe'},expectedRevision:1}});
 const command=f.calls.find(c=>c.url.includes('/synk-town/command'));assert.equal(new URL(command.url).searchParams.get('classId'),A);
 revision=2;await assert.rejects(f.client.request('town/state'),{code:'TOWN_SNAPSHOT_CHANGED'});assert.equal(f.client.snapshot.accountId,A);
});
test('W3 town reads check the account on entry, then at most once a minute while the town reads itself again',async()=>{
 let loads=0,clock=Date.now();
 const f=fixture({now:()=>clock,accountFactory:()=>({load:async()=>{loads++;return {ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}]};}}),
  fetcher:async url=>url.includes('synk-town')?reply({...snapshot(),state:{revision:1}}):reply(snapshot())});
 await f.client.restore();const base=loads;
 await f.client.request('town/state');await f.client.request('town/state');assert.equal(loads-base,1,'two reads within a minute check once');
 clock+=60000;await f.client.request('town/state');assert.equal(loads-base,2,'again after a minute');
 await f.client.request('town/entry');await f.client.request('town/state');assert.equal(loads-base,3,'a new entry checks again');
});
// 응답을 끝내 받지 못하는 요청: 브라우저처럼 signal이 끊기면 AbortError로 진다. bodyHangs면 머리까지 온 뒤 본문에서 멈춘다.
const hang=(init,{bodyHangs=false}={})=>{const aborted=new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('signal is aborted without reason','AbortError')),{once:true}));aborted.catch(()=>{});return bodyHangs?{ok:true,status:200,json:()=>aborted}:aborted;};
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
async function lateFixture(t,answer){let calls=0,ready=false;const f=fixture({fetcher:async(url,init)=>{if(url.includes('/auth/v1/logout'))return reply({});if(!ready)return reply(snapshot());return answer(++calls,url,init);}});await f.client.restore();ready=true;t.mock.timers.enable({apis:['setTimeout']});return {f,calls:()=>calls};}
test('a late read asks once more, and a reply to the second ask is the answer',async t=>{
 const {f,calls}=await lateFixture(t,(n,url,init)=>n===1?hang(init):reply(snapshot(A,7)));
 const pending=f.account.request('bootstrap');await flush();assert.equal(calls(),1);
 t.mock.timers.tick(12000);await flush();assert.equal(calls(),2);
 const response=await pending;assert.equal(response.ok,true);assert.equal((await response.json()).revision,7);
});
test('a read late twice is a plain sentence with a code, never the browser AbortError — also when only the body is late',async t=>{
 for(const bodyHangs of [false,true]){
  const {f,calls}=await lateFixture(t,(n,url,init)=>hang(init,{bodyHangs}));
  const pending=f.account.request('town/state');pending.catch(()=>{});await flush();
  t.mock.timers.tick(12000);await flush();t.mock.timers.tick(12000);await flush();
  await assert.rejects(pending,error=>error.code==='NETWORK_TIMEOUT'&&error.name!=='AbortError'&&/늦어지고/.test(error.message));assert.equal(calls(),2);
  t.mock.timers.reset();
 }
});
test('a late read outside the town does not ask twice: homework shows its retry button at the deadline',async t=>{
 const {f,calls}=await lateFixture(t,(n,url,init)=>hang(init));
 const pending=f.account.request('homework');pending.catch(()=>{});await flush();
 t.mock.timers.tick(12000);await flush();await assert.rejects(pending,{code:'NETWORK_TIMEOUT'});assert.equal(calls(),1);
});
test('a sign-in renewal without an answer for 12 seconds keeps the same rules: the read asks again, homework shows its retry button',async t=>{
 for(const [path,tokens] of [['bootstrap',2],['homework',1]]){
  const start=Date.now();let time=0,asked=0;
  const f=fixture({now:()=>start+time,fetcher:async(url,init)=>String(url).includes('/oauth/token')?++asked===1?hang(init):reply({access_token:'token-new',expires_in:3600}):reply(snapshot(A,7))});
  await f.client.restore();time=3590000;t.mock.timers.enable({apis:['setTimeout']});
  const pending=f.account.request(path);pending.catch(()=>{});await flush();assert.equal(asked,1);
  time+=12000;t.mock.timers.tick(12000);await flush();
  if(tokens===2)assert.equal((await(await pending).json()).revision,7);else await assert.rejects(pending,{code:'NETWORK_TIMEOUT'});
  assert.equal(asked,tokens,path);t.mock.timers.reset();
 }
});
test('speaking and writing wait 95 seconds, photo status waits 30, and none of the requests repeat',async t=>{
 for(const [method,endpoint,deadline] of [
  ['speakingRequest','world-speaking/feedback',95000],
  ['writingRequest','world-writing/feedback',95000],
  ['me2Request','me2-photo/api',30000],
 ]){
  let signal;
  const {f,calls}=await lateFixture(t,(_n,url,init)=>{
   assert.equal(new URL(url).pathname,'/functions/v1/'+endpoint);
   assert.equal(init.method,'POST');signal=init.signal;return hang(init);
  });
  const timeout=assert.rejects(f.account[method]({action:'status'}),{code:'NETWORK_TIMEOUT'});
  await flush();assert.equal(calls(),1);
  t.mock.timers.tick(deadline-1);assert.equal(signal.aborted,false,method);
  t.mock.timers.tick(1);assert.equal(signal.aborted,true,method);
  await timeout;assert.equal(calls(),1);t.mock.timers.reset();
 }
});
test('an answer that came while a scene froze the window still stands, and a frozen dead connection ends 24 seconds after the ask',async t=>{
 // 창이 멈추면 그사이 때가 된 타이머는 풀린 뒤에 한 번씩만 돈다. 진짜로 15초를 멈추지 않고 그 차례를 그대로 흉내 낸다.
 const start=Date.now();let time=0,due=[];
 const freeze=ms=>{time+=ms;const fired=due.filter(x=>x.at<=time);due=due.filter(x=>x.at>time);for(const x of fired)x.run();};
 const enter=async(path,answer)=>{
  time=0;due=[];let ready=false,calls=0;const f=fixture({now:()=>start+time,fetcher:async(url,init)=>ready?answer(++calls,init):reply(snapshot())});await f.client.restore();ready=true;
  t.mock.method(globalThis,'setTimeout',(run,ms)=>{const x={run,at:time+ms};due.push(x);return x;});t.mock.method(globalThis,'clearTimeout',x=>{due=due.filter(y=>y!==x);});
  const pending=f.account.request(path,path==='town/command'?{method:'POST',body:'{}'}:{});let ended=null;pending.then(()=>{ended=time;},()=>{ended=time;});await flush();return {pending,calls:()=>calls,ended:()=>ended};
 };
 const late={code:'NETWORK_TIMEOUT'},answer=deferred(),frozen=await enter('town/command',(n,init)=>Promise.race([hang(init),answer.promise]));
 freeze(15400);await flush();assert.equal(frozen.ended(),null);answer.resolve(reply(snapshot(A,7)));
 assert.equal((await(await frozen.pending).json()).revision,7);assert.equal(due.length,0);t.mock.restoreAll();
 // 멈췄는데 답도 끝내 없으면 처음부터 24초에, 멈추지 않은 창은 12초에, 자다 깬 기기는 깨어난 때에 끝난다
 for(const [steps,end] of [[[15400,8599,1],24000],[[11999,1],12000],[[3600000],3600000]]){
  const dead=await enter('town/command',(n,init)=>hang(init));
  for(const step of steps){assert.equal(dead.ended(),null);freeze(step);await flush();}
  assert.equal(dead.ended(),end);await assert.rejects(dead.pending,late);assert.equal(dead.calls(),1);assert.equal(due.length,0);t.mock.restoreAll();
 }
 // 한 번 더 물을 수 있는 읽기는 깨어나자마자 다시 묻는다
 const read=await enter('town/entry',(n,init)=>n===1?hang(init):reply(snapshot(A,7)));
 freeze(15400);await flush();assert.equal(read.calls(),2);assert.equal((await(await read.pending).json()).revision,7);assert.equal(due.length,0);
});
test('a late write is not sent again: it may have reached the server',async t=>{
 const {f,calls}=await lateFixture(t,(n,url,init)=>hang(init));
 const pending=f.account.request('town/pulse',{method:'POST',body:'{"surfaceId":"w"}'});pending.catch(()=>{});await flush();
 t.mock.timers.tick(12000);await flush();await assert.rejects(pending,{code:'NETWORK_TIMEOUT'});assert.equal(calls(),1);
});
test('a late town read passes through WorldClient with its own code, and the client does not call itself offline',async t=>{
 const {f}=await lateFixture(t,(n,url,init)=>hang(init));
 const pending=f.client.request('town/state',{method:'GET'});pending.catch(()=>{});await flush();
 t.mock.timers.tick(12000);await flush();t.mock.timers.tick(12000);await flush();
 await assert.rejects(pending,{code:'NETWORK_TIMEOUT'});assert.notEqual(f.client.status,'offline');
});
test('logout cutting a request off says the account changed, and does not ask again',async t=>{
 const {f,calls}=await lateFixture(t,(n,url,init)=>hang(init));
 const pending=f.account.request('bootstrap');pending.catch(()=>{});await flush();
 await f.account.logout();await flush();
 await assert.rejects(pending,{code:'ACCOUNT_CHANGED'});assert.equal(calls(),1);
});
test('W3 town host sends pulse·boundary only to an account bundle that routes them — an older cached bundle is an unknown operation, not offline',async()=>{
 const calls=[];const client=account=>({snapshot:{accountId:A},generation:0,account,refresh:async()=>true,request:async path=>{calls.push(path);return {ok:true};}});
 const old=createTownWorldHost(client({}));
 for(const operation of ['pulse','boundary'])await assert.rejects(old.request(operation,{surfaceId:'w'}),{message:'Unknown town operation'});
 await old.request('presence',{surfaceId:'w'});assert.deepEqual(calls,['town/presence'],'the old heartbeat still goes out');
 const current=createTownWorldHost(client({supportsTownPulse:true}));await current.request('pulse',{surfaceId:'w'});assert.deepEqual(calls,['town/presence','town/pulse']);
 const f=fixture();await f.client.restore();assert.equal(f.account.supportsTownPulse,true,'a browser account routes pulse');
});
test('Town iframe host exposes methods, never credentials, and rejects a command after logout',async()=>{
 const f=fixture();await f.client.restore();const host=createTownWorldHost(f.client);
 assert.deepEqual(Object.keys(host),['appearance','subscribe','languageContext','refresh','request','placement','choosePlacement','dispose']);assert.equal(JSON.stringify(host).includes('token-a'),false);assert.deepEqual(host.languageContext(),{summary:null,today:{}});
 await f.client.logout();const sent=f.calls.length;await assert.rejects(host.request('command',{id:'old'}),{code:'ACCOUNT_CHANGED'});assert.throws(()=>host.languageContext(),{code:'ACCOUNT_CHANGED'});assert.equal(f.calls.length,sent);assert.equal(host.appearance().verified,false);host.dispose();
});
test('enrollment only calls fixed preview/claim route and never treats a token as automatic enrollment',async()=>{
 const f=fixture({fetcher:async url=>url.includes('/enrollment/')?reply({ok:true,invite:{className:'fixture'}}):reply(snapshot())});await f.client.restore();
 const before=f.calls.length;assert.equal(f.calls.some(c=>c.url?.includes('/enrollment/')),false);
 await f.account.enrollmentRequest('preview',{token:'synthetic-invite'});assert.equal(f.calls.length,before+1);assert.ok(f.calls.at(-1).url.endsWith('/synk-classroom/api/enrollment/preview'));
 await assert.rejects(f.account.enrollmentRequest('unsafe',{token:'x'}),TypeError);
});
test('account logout and verified re-login clear the old rehearsal marker without replaying synthetic login',async()=>{
 const f=fixture();await f.client.restore();await f.client.logout();assert.equal(f.tab.getItem('synk-world-v1-signed-out'),null);
 // A previous version may have left the rehearsal marker in this same tab.
 f.tab.setItem('synk-world-v1-signed-out','1');f.tab.setItem('synk.oauth.session.world',JSON.stringify({access_token:'fresh-token-a',refresh_token:null,expires_at:Date.now()+3600000}));
 assert.equal(await f.client.restore(),true);assert.equal(f.tab.getItem('synk-world-v1-signed-out'),null);assert.equal(f.client.snapshot.accountId,A);
 assert.equal(f.calls.some(call=>call.url?.includes('/rehearsal/')),false);
});

function gameFixture(options={}){
 let learning={enabled:false,revision:1},revision=0,loads=0;
 const state=emptyPlayState(),commands=[],learningRequests=[];
 const record=()=>({ok:true,account:{synk_user_id:A,status:'active'},learning,capabilities:{learningSync:true},sessions:[]});
 const f=fixture({now:options.now,accountFactory:()=>({
  load:async()=>{loads++;return options.load?options.load(loads,record):record();},
  ...(options.trail?{trail:options.trail}:{}),
  setLearning:async enabled=>{learning={enabled,revision:learning.revision+1};return {ok:true};},
  play:{load:async()=>{if(options.playError)throw options.playError;return {ok:true,scope:'synk-play',accountId:A,revision,state:structuredClone(state),recordKeys:['synk.hangul-stage.v1']};},mutate:async body=>{
   commands.push(structuredClone(body));if(options.beforeMutation)await options.beforeMutation(body,state);
   if(body.action==='import'&&revision>0)throw Object.assign(Error('import conflict'),{code:'IMPORT_CONFLICT'});
   if(body.action==='progress')for(const change of body.changes){if((state.records[change.key]??null)!==change.previous)throw Object.assign(Error('conflict'),{code:'REVISION_CONFLICT'});if(change.value===null)delete state.records[change.key];else state.records[change.key]=change.value;}
   return {ok:true,scope:'synk-play',accountId:A,revision:++revision,state:structuredClone(state),recordKeys:['synk.hangul-stage.v1']};
  }},learning:{get:async()=>{learningRequests.push('learning');throw Error('No learning consent');},post:async()=>{learningRequests.push('learning-write');throw Error('No learning consent');}},
  memory:{get:async()=>{learningRequests.push('memory');throw Error('No learning consent');},post:async()=>{learningRequests.push('memory-write');throw Error('No learning consent');}}
 })});
 return {...f,commands,learningRequests,state,loads:()=>loads,setRevision(value){revision=value;}};
}

test('방금 읽은 계정(12-05) — fresh를 준 진도 통로 · 게임 · 새 기록 길은 1분 안에 읽은 계정을 다시 읽지 않고, 1분 뒤 · fresh 없음 · 다시 로그인 뒤에는 읽는다',async()=>{
 let clock=Date.now();
 const f=gameFixture({now:()=>clock,trail:{get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0})}}),target={};
 await f.client.restore();const base=f.loads();
 const port=await f.account.prepareLifeProgress({storage:f.cache,target:{},fresh:true});assert.equal(typeof port.storage.getItem,'function');
 const handle=await f.account.prepareGame({target,storage:f.cache,fresh:true});assert.equal(handle.status().accountId,A);
 const line=await f.account.prepareAtlasTrail({fresh:true});assert.equal(line.account,A);assert.deepEqual(line.learning,{enabled:false,revision:1});
 assert.equal(f.loads()-base,0,'복원 때 읽은 계정을 진도 통로 · 게임 · 새 기록 길이 같이 쓴다');
 await f.account.prepareAtlasTrail();assert.equal(f.loads()-base,1,'fresh를 주지 않으면 전처럼 읽는다');
 await f.account.prepareGame({target,storage:f.cache});assert.equal(f.loads()-base,2,'fresh 없는 게임 열기도 전처럼 읽는다');
 clock+=59999;await f.account.prepareGame({target,storage:f.cache,fresh:true});
 assert.equal(f.loads()-base,2,'1분이 되기 전에는 다시 읽지 않는다');
 clock+=1;await f.account.prepareLifeProgress({storage:f.cache,target:{},fresh:true});
 assert.equal(f.loads()-base,3,'1분이 지나면 다시 읽는다');
 await f.account.prepareGame({target,storage:f.cache,fresh:true});await f.account.prepareAtlasTrail({fresh:true});
 assert.equal(f.loads()-base,3,'방금 다시 읽은 값을 이어 쓴다 — 다시 세우기 한 번에 계정 읽기는 한 번');
 await f.account.setLearning(true,1);const after=f.loads();
 assert.deepEqual((await f.account.prepareAtlasTrail({fresh:true})).learning,{enabled:true,revision:2},'학습 기록을 바꾼 뒤에는 그 뒤에 읽은 값을 쓴다');assert.equal(f.loads(),after);
 clock-=120000;await f.account.prepareGame({target,storage:f.cache,fresh:true});
 assert.equal(f.loads(),after+1,'시계가 거꾸로 가면 방금 읽음으로 치지 않는다');
 await f.client.logout();
 await assert.rejects(f.account.prepareGame({target,storage:f.cache,fresh:true}),{code:'AUTH_REQUIRED'},'로그아웃 뒤에는 방금 읽음이 남지 않는다');
});

test('embedded games require verified ID and keep official progress/outbox and consent isolation',async()=>{
 const f=gameFixture(),target={};
 await assert.rejects(f.account.prepareGame({target,storage:f.cache}),{code:'AUTH_REQUIRED'});assert.equal(target.SYNKPlayHost,undefined);
 f.cache.setItem('synk.windrun.best','900');await f.client.restore();
 const handle=await f.account.prepareGame({target,storage:f.cache});
 assert.deepEqual(Object.keys(handle),['status','flush','resolve','closeGame','dispose']);assert.equal(handle.status().accountId,A);
 assert.equal(target.SYNKPlayHost.storage().getItem('synk.windrun.best'),null,'guest progress must not be imported');
 const play=target.SYNKPlayHost,coach=target.SYNKLearningHost.createGame({gameId:'korean-runner'},learningBrowser.engine.createGame,learningBrowser.engine.createLearningSync);
 play.storage().setItem('synk.windrun.best','42');await handle.flush();
 assert.equal(f.commands[0].action,'progress');assert.equal(f.commands[0].changes[0].value,'42');assert.ok(f.commands[0].id);
 assert.equal(f.cache.getItem('synk.windrun.best'),'900');assert.deepEqual(f.learningRequests,[]);
 assert.equal(JSON.stringify(handle).includes('token-a'),false);assert.equal(JSON.stringify(play).includes('token-a'),false);
 handle.closeGame();assert.throws(()=>coach.assignment(),{code:'RUN_ENDED'});
 await f.client.logout();assert.equal(target.SYNKPlayHost,undefined);assert.equal(target.SYNKLearningHost,undefined);
 assert.throws(()=>play.storage(),{code:'ACCOUNT_CHANGED'});assert.equal(handle.status().disposed,true);
});

test('겹친 확인 — 뒤에 시작한 확인이 있으면 앞의 확인은 던지지 않고 그 답을 기다린다: 학습 기록 토글 · 겹친 계정 줄 읽기(Fable 5.2 끝 판 둘째 F3)',async()=>{
 const held=deferred();let learning={enabled:true,revision:2},loads=0;
 const record=()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}],learning,capabilities:{learningSync:true}});
 const f=fixture({accountFactory:()=>({
  load:async()=>{loads++;return loads===2?held.promise.then(record):record();},
  setLearning:async enabled=>{learning={enabled,revision:learning.revision+1};return {ok:true};},
  revokeSession:async()=>({refreshRevoked:true}),
  trail:{get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0})}})});
 assert.equal(await f.client.restore(),true);
 const toggled=f.account.setLearning(false,2); // 서버를 바꾼 뒤의 확인(2번째 읽기)이 붙들린다
 while(loads<2)await new Promise(resolve=>setTimeout(resolve,0));
 const line=await f.account.prepareAtlasTrail(); // 그사이 뒤에서 계정 줄을 읽는다(3번째 읽기)
 assert.deepEqual(line.learning,{enabled:false,revision:3});
 held.resolve();
 assert.deepEqual(await toggled,{enabled:false,revision:3},'앞의 토글은 지지 않고 새 값을 돌려준다(서버와 화면이 갈리지 않는다)');
 const [a,b]=await Promise.all([f.account.prepareAtlasTrail(),f.account.prepareAtlasTrail()]);
 assert.equal(a.learning.revision,3,'겹친 계정 줄 읽기도 앞의 것이 지지 않는다');assert.equal(b.learning.revision,3);
 assert.equal(f.invalidations(),0);
});

// 가짜 load가 붙들리기 전의 값을 쥐고(낡은 읽기) 서버를 바꾼 뒤 풀어야 「값은 뒤 확인이 적는다」를 잰다 — 풀릴 때 지금 값을 다시 읽는 가짜로는
// 앞의 확인이 제 읽기를 그대로 적어도 같은 답이 나왔다(Fable 5.2 합친 끝 판 넘친 #3).
test('겹친 확인 — 낡은 앞 읽기는 계정에 서지 않는다: 값은 뒤 확인이 적고, 앞의 약속은 뒤 읽기가 끝나기 전에 풀리지 않는다(Fable 5.2 합친 끝 판 넘친 #3)',async()=>{
 const gates=new Map();let learning={enabled:true,revision:2},loads=0;
 const record=()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}],learning:{...learning},capabilities:{learningSync:true}});
 const f=fixture({accountFactory:()=>({
  load:async()=>{const n=++loads,taken=record();if(gates.has(n))await gates.get(n).promise;return taken;}, // 읽은 값을 쥐고 붙들린다
  setLearning:async enabled=>{learning={enabled,revision:learning.revision+1};return {ok:true};},
  revokeSession:async()=>({refreshRevoked:true}),
  trail:{get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0})}})});
 assert.equal(await f.client.restore(),true); // 읽기 1
 const settle=promise=>{const out={done:false};promise.then(value=>{out.done=true;out.value=value;},error=>{out.done=true;out.error=error;});return out;};
 // ① 앞 읽기(켬 · 판 2)가 붙들린 사이 토글이 서버를 바꾸고 뒤 읽기(끔 · 판 3)가 먼저 끝난다 — 낡은 앞 읽기가 돌아와도 계정 값은 판 3
 gates.set(2,deferred());
 const front=settle(f.account.prepareAtlasTrail()); // 읽기 2 — 바뀌기 전 값을 쥐고 붙들린다
 while(loads<2)await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(await f.account.setLearning(false,2),{enabled:false,revision:3}); // 읽기 3
 gates.get(2).resolve();
 while(!front.done)await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(front.error,undefined,'앞의 줄 읽기는 지지 않는다');
 assert.deepEqual(front.value.learning,{enabled:false,revision:3},'앞의 줄도 뒤 확인의 값');
 assert.deepEqual(f.account.preferences(),{enabled:false,revision:3},'낡은 앞 읽기가 계정 값을 되돌리지 않는다');
 // ② 앞 · 뒤 읽기가 모두 붙들린 채 앞이 먼저 돌아온다 — 앞의 약속은 뒤 읽기가 끝날 때까지 풀리지 않는다
 gates.set(4,deferred());gates.set(5,deferred());
 const older=settle(f.account.prepareAtlasTrail()); // 읽기 4(끔 · 판 3)
 while(loads<4)await new Promise(resolve=>setTimeout(resolve,0));
 const toggled=settle(f.account.setLearning(true,3)); // 서버를 바꾸고 읽기 5(켬 · 판 4)
 while(loads<5)await new Promise(resolve=>setTimeout(resolve,0));
 gates.get(4).resolve();
 for(let i=0;i<5;i+=1)await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(older.done,false,'뒤 읽기가 끝나기 전에는 앞의 약속이 풀리지 않는다');
 assert.deepEqual(f.account.preferences(),{enabled:false,revision:3},'아직 뒤 확인 앞 — 앞의 낡은 읽기를 적지 않는다');
 gates.get(5).resolve();
 while(!older.done||!toggled.done)await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(toggled.value,{enabled:true,revision:4});
 assert.deepEqual(older.value?.learning,{enabled:true,revision:4},'앞의 줄은 뒤 확인의 값');
 assert.deepEqual(f.account.preferences(),{enabled:true,revision:4});
 assert.equal(f.invalidations(),0);
});

// 학습 기록 토글이 실패한 뒤 셸은 계정을 한 번 다시 읽어 시트를 서버 값으로 다시 그린다(app-shell change 듣개 — Fable 5.2 합친 끝 판 넘친 #12) — 그 다시 읽기.
test('학습 기록 토글 실패 뒤 다시 읽기 — POST는 됐는데 뒤 확인이 실패했거나 다른 기기가 먼저 바꿨으면 refreshLearning이 서버 값을 돌려주고, 인증 오류면 세션을 닫는다(Fable 5.2 합친 끝 판 넘친 #12)',async()=>{
 let learning={enabled:true,revision:2},failLoad=null;
 const record=()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}],learning:{...learning},capabilities:{learningSync:true}});
 const f=fixture({accountFactory:()=>({
  load:async()=>{if(failLoad){const error=failLoad;failLoad=null;throw error;}return record();},
  setLearning:async enabled=>{learning={enabled,revision:learning.revision+1};return {ok:true};},
  revokeSession:async()=>({refreshRevoked:true}),
  trail:{get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0})}})});
 assert.equal(await f.client.restore(),true);
 // ① POST는 됐는데 뒤 확인이 네트워크로 실패 — 계정 값은 앞 값(판 2), 서버는 판 3
 failLoad=Object.assign(Error('network'),{code:'NETWORK_UNAVAILABLE'});
 await assert.rejects(f.account.setLearning(false,2),{code:'NETWORK_UNAVAILABLE'});
 assert.deepEqual(f.account.preferences(),{enabled:true,revision:2},'확인이 실패해 계정 값은 앞 값 — 시트가 이 값으로 남으면 다시 눌러도 판이 어긋난다');
 assert.deepEqual(await f.account.refreshLearning(),{enabled:false,revision:3},'다시 읽으면 서버 값');
 assert.deepEqual(f.account.preferences(),{enabled:false,revision:3});
 // ② 다른 기기가 먼저 바꿈 — 다시 읽으면 그 값
 learning={enabled:true,revision:4};
 assert.deepEqual(await f.account.refreshLearning(),{enabled:true,revision:4});
 assert.equal(f.invalidations(),0,'일시 실패 · 다른 기기의 바꿈은 세션을 닫지 않는다');
 // ③ 다시 읽기도 실패하면 던진다(셸은 되돌린 값 그대로 둔다) — 인증 오류면 세션을 닫는다
 failLoad=Object.assign(Error('auth'),{code:'AUTH_REQUIRED'});
 await assert.rejects(f.account.refreshLearning(),{code:'AUTH_REQUIRED'});
 assert.ok(f.invalidations()>=1,'인증 오류면 세션을 닫는다');
 await assert.rejects(f.account.refreshLearning(),'닫힌 뒤에는 읽지 않는다');
});

test('a slower old game launch cannot install or dispose its newer replacement',async()=>{
 const held=deferred(),f=gameFixture({load:async(n,record)=>n===2?held.promise:record()}),target={};await f.client.restore();
 const old=f.account.prepareGame({target,storage:f.cache});
 const newer=await f.account.prepareGame({target,storage:f.cache});const newPort=target.SYNKPlayHost;
 held.resolve({ok:true,account:{synk_user_id:A,status:'active'},learning:{enabled:false,revision:1},capabilities:{learningSync:true},sessions:[]});
 await assert.rejects(old,{code:'ACCOUNT_CHANGED'});assert.equal(target.SYNKPlayHost,newPort);
 const latest=await f.account.prepareGame({target,storage:f.cache});const latestPort=target.SYNKPlayHost;
 newer.dispose();newer.closeGame();assert.equal(target.SYNKPlayHost,latestPort);assert.equal(latest.status().disposed,false);latest.dispose();
});

test('learning consent changes revoke old game ports before any further game writes',async()=>{
 const f=gameFixture(),target={};await f.client.restore();const h=await f.account.prepareGame({target,storage:f.cache}),port=target.SYNKPlayHost;
 await f.account.setLearning(true,1);assert.equal(target.SYNKPlayHost,undefined);assert.equal(h.status().disposed,true);
 assert.throws(()=>port.storage().setItem('synk.windrun.best','88'),{code:'ACCOUNT_CHANGED'});assert.equal(f.commands.length,0);
});

test('revoked game transport invalidates the account instead of falling back to a guest wallet',async()=>{
 const f=gameFixture({playError:Object.assign(Error('revoked'),{code:'SESSION_REVOKED'})}),target={};await f.client.restore();
 await assert.rejects(f.account.prepareGame({target,storage:f.cache}),{code:'SESSION_REVOKED'});
 assert.equal(f.client.snapshot,null);assert.equal(f.account.identity().accountId,null);assert.equal(f.tab.getItem('synk.oauth.session.world'),null);assert.equal(target.SYNKPlayHost,undefined);
});

test('Hangul migration verifies its owner, keeps sharing disabled, and loses write authority at logout',async()=>{
 const {emptyProgress,meet}=await import('../../hangul-stage/core.mjs'),f=gameFixture();
 await assert.rejects(f.account.prepareHangulProgress({storage:f.cache,target:{}}),{code:'AUTH_REQUIRED'});
 await f.client.restore();const port=await f.account.prepareHangulProgress({storage:f.cache,target:{}});
 const raw=JSON.stringify(meet(emptyProgress(),['v-a'],'2026-10-20T00:00:00Z'));
 assert.equal(port.read(),null);assert.equal(await port.importSnapshot(raw),'moved');assert.equal(f.state.records['synk.hangul-stage.v1'],raw);
 assert.deepEqual(f.learningRequests,[]);await f.client.logout();
 assert.throws(()=>port.read(),{code:'ACCOUNT_CHANGED'});await assert.rejects(port.importSnapshot(raw),{code:'ACCOUNT_CHANGED'});
});

test('revoked Hangul preparation invalidates account credentials and never returns an editable local fallback',async()=>{
 const f=gameFixture({playError:Object.assign(Error('revoked'),{code:'SESSION_REVOKED'})});await f.client.restore();
 await assert.rejects(f.account.prepareHangulProgress({storage:f.cache,target:{}}),{code:'SESSION_REVOKED'});
 assert.equal(f.client.snapshot,null);assert.equal(f.account.identity().accountId,null);assert.equal(f.tab.getItem('synk.oauth.session.world'),null);
});

test('initial progress conflict returns a recovery handle without installing a game or learning host',async()=>{
 const f=gameFixture(),target={};await f.client.restore();f.state.records['synk.windrun.best']='77';f.setRevision(1);
 const id='initial-conflict';f.cache.setItem(`synk.play.account.v1:${A}:pending:${id}`,JSON.stringify({accountId:A,at:Date.now(),body:{id,action:'progress',changes:[{key:'synk.windrun.best',previous:null,value:'42'}]}}));
 const h=await f.account.prepareGame({target,storage:f.cache});assert.equal(h.status().play.phase,'conflict');assert.equal(target.SYNKPlayHost,undefined);assert.equal(target.SYNKLearningHost,undefined);
 assert.deepEqual(f.learningRequests,[]);const before=f.commands.length;h.closeGame();await assert.rejects(h.flush(),{code:'REVISION_CONFLICT'});assert.equal(f.commands.length,before,'closing recovery does not replay the conflicting draft');
 assert.equal((await h.resolve('remote')).play.phase,'synced');assert.equal(f.state.records['synk.windrun.best'],'77');assert.equal(f.cache.getItem(`synk.play.account.v1:${A}:pending:${id}`),null);
 assert.ok([...f.cache.data.keys()].some(key=>key.startsWith(`synk.play.account.v1:${A}:recovery:`)));
 const reopened=await f.account.prepareGame({target,storage:f.cache});assert.equal(target.SYNKPlayHost.storage().getItem('synk.windrun.best'),'77');reopened.dispose();
});

test('a running game can explicitly keep local progress after CAS conflict without changing wallet',async()=>{
 let inject=true;const f=gameFixture({beforeMutation(body,state){if(inject&&body.action==='progress'){inject=false;state.records['synk.windrun.best']='77';}}}),target={};await f.client.restore();
 const h=await f.account.prepareGame({target,storage:f.cache}),wallet=structuredClone(f.state.wallet);target.SYNKPlayHost.storage().setItem('synk.windrun.best','42');
 await assert.rejects(h.flush(),{code:'REVISION_CONFLICT'});assert.equal(h.status().play.phase,'conflict');h.closeGame();
 assert.equal((await h.resolve('local')).play.phase,'synced');assert.equal(f.state.records['synk.windrun.best'],'42');assert.deepEqual(f.state.wallet,wallet);
 const reopened=await f.account.prepareGame({target,storage:f.cache});assert.equal(target.SYNKPlayHost.storage().getItem('synk.windrun.best'),'42');reopened.dispose();
});

test('import conflict permits the account state only and an ended recovery handle cannot resolve',async()=>{
 const f=gameFixture(),target={};await f.client.restore();f.setRevision(1);const id='initial-import';f.cache.setItem(`synk.play.account.v1:${A}:pending:${id}`,JSON.stringify({accountId:A,at:Date.now(),body:{id,action:'import',expected_revision:0,state:{wallet:emptyPlayState().wallet,records:{}}}}));
 const h=await f.account.prepareGame({target,storage:f.cache});assert.equal(h.status().play.code,'IMPORT_CONFLICT');await assert.rejects(h.resolve('local'),{code:'IMPORT_CONFLICT'});
 assert.equal((await h.resolve('remote')).play.phase,'synced');await f.client.logout();await assert.rejects(h.resolve('remote'),{code:'ACCOUNT_CHANGED'});
});
test('Atlas 나르개(trail GET · POST)는 진짜 인증 실패(401)에서만 세션을 닫는다 — 413 · PRODUCT_FORBIDDEN · 코드 없는 4xx는 엔진 갈래에 맡긴다(Fable 5.2 끝 판 넘친 #6)',async()=>{
 const fault=(status,code)=>Object.assign(Error(code),{status,code});
 let next=null;
 const f=fixture({accountFactory:()=>({
  load:async()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}],learning:{enabled:true,revision:2},capabilities:{learningSync:true}}),
  revokeSession:async()=>({refreshRevoked:true}),
  trail:{get:async()=>{throw next;},post:async()=>{throw next;}}})});
 assert.equal(await f.client.restore(),true);
 const line=await f.account.prepareAtlasTrail();
 assert.deepEqual(line.learning,{enabled:true,revision:2});
 assert.equal(line.account,A,'줄에 주인을 싣는다 — 입구가 제 주인과 견준다(카본 끝 판 둘째 C)');
 for(const error of [fault(413,'ACCOUNT_UNAVAILABLE'),fault(403,'PRODUCT_FORBIDDEN'),fault(404,'ACCOUNT_UNAVAILABLE'),fault(426,'CONTRACT_UNSUPPORTED')]){
  next=error;
  await assert.rejects(line.transport(2).post([],null),{code:error.code});
  assert.equal(f.invalidations(),0,`${error.status} ${error.code}: 세션을 닫지 않는다`);
 }
 next=fault(401,'AUTH_REQUIRED');
 await assert.rejects(line.transport(2).get(null),{code:'AUTH_REQUIRED'});
 assert.equal(f.invalidations(),1,'401은 세션을 닫는다');
});
test('Atlas 나르개의 비우기만 긴 기다림(160초)의 클라이언트로 보낸다 — 읽기 · 올리기는 기본 기다림 그대로, 같은 세션 토큰이고 그 클라이언트는 한 번만 만든다(설계 주인 11-20 밤 · 계획 §24-8)',async()=>{
 const sent=[];let factories=0;
 const f=fixture({accountFactory:options=>{factories++;return {
  load:async()=>({ok:true,account:{synk_user_id:A,status:'active'},sessions:[{id:'session-a',current:true,revoked:false}],learning:{enabled:true,revision:2},capabilities:{learningSync:true}}),
  revokeSession:async()=>({refreshRevoked:true}),
  trail:{get:async()=>{sent.push(['get',options.timeoutMs]);return {ok:true};},post:async()=>{sent.push(['post',options.timeoutMs]);return {ok:true};},
   clear:async input=>{sent.push(['clear',options.timeoutMs,input.revision,options.getAccessToken()]);return {ok:true,revision:3};}}};}});
 assert.equal(await f.client.restore(),true);
 const line=await f.account.prepareAtlasTrail();
 const carrier=line.transport(2),before=factories;
 await carrier.get(null);await carrier.post([],null);
 assert.equal(factories,before,'읽기 · 올리기는 새 클라이언트를 만들지 않는다');
 await carrier.clear();await carrier.clear();
 assert.equal(factories,before+1,'비우기 클라이언트는 처음 비울 때 한 번 만든다');
 assert.deepEqual(sent,[['get',undefined],['post',undefined],['clear',160000,2,'token-a'],['clear',160000,2,'token-a']]);
});

// 2단 알림(11-20 Fable 설계 검토 P2-1): world-push는 요약 · 설정을 keepalive로 보낸다 — keepalive 요청에는 끊는 신호를 달지 않으므로 페이지를 떠날 때의
// 계정 정리(stop)가 그 요청을 끊지 않는다. 보통 요청은 지금처럼 끊는다.
test('2단 알림 요청: keepalive 요청은 계정 정리가 끊지 않고, 보통 요청은 끊는다',async()=>{
 const inits=[],held=[];
 const f=fixture({fetcher:async(url,init)=>{if(String(url).includes('/world-push/')){inits.push(init);const d=deferred();held.push(d);return d.promise;}return reply(snapshot());}});
 await f.client.restore();
 const sent=[f.account.pushRequest('sync',{digest:{}},{keepalive:true}),f.account.pushRequest('status',{})].map(p=>p.catch(()=>{}));
 await flush();assert.equal(inits.length,2);
 f.account.stop();
 assert.equal(inits[0].keepalive,true);assert.equal(inits[0].signal,undefined,'keepalive 요청에는 끊는 신호가 없다');
 assert.equal(inits[1].keepalive,false);assert.equal(inits[1].signal.aborted,true,'보통 요청은 계정 정리가 끊는다');
 // 붙잡아 둔 응답을 풀어 요청과 12초 타이머를 끝낸다(시험 러너가 기다리지 않게 — 다시 검수 GA2).
 for(const d of held)d.resolve(reply({ok:true,accountId:A}));await Promise.all(sent);
});

// 2단 알림 기기 판 설계 관문(11-21 GA1): keepalive 요청은 토큰이 5초 넘게 남았으면 갱신을 기다리지 않고 바로 fetch한다. 갱신을 기다리기 시작하면
// onWait, fetch 직전에 onSent를 알린다 — world-push가 떠날 때 기다리던 요청을 다시 보낸다.
test('2단 알림 요청: keepalive 요청은 토큰이 5초 넘게 남았으면 바로 나가고, 갱신을 기다리기 시작하면 알린다',async()=>{
 const start=Date.now();let clock=start;const inits=[],marks=[];
 const f=fixture({now:()=>clock,requestToken:async()=>{throw Object.assign(Error('offline'),{code:'NETWORK'});},
  fetcher:async(url,init)=>{if(String(url).includes('/world-push/')){inits.push(init);return reply({ok:true,accountId:A});}return reply(snapshot());}});
 await f.client.restore();
 const expires=JSON.parse(f.tab.getItem('synk.oauth.session.world')).expires_at;
 clock=expires-20000;
 await f.account.pushRequest('sync',{digest:{}},{keepalive:true,onWait:()=>marks.push('wait'),onSent:()=>marks.push('sent')});
 assert.equal(inits.length,1,'20초 남은 토큰으로 바로 나갔다');assert.deepEqual(marks,[]);
 clock=expires-3000;
 await f.account.pushRequest('sync',{digest:{}},{keepalive:true,onWait:()=>marks.push('wait'),onSent:()=>marks.push('sent')}).catch(()=>{});
 assert.deepEqual(marks,['wait'],'갱신을 기다리기 시작했다고 알렸다(갱신이 실패해 나가지 않았다)');
 assert.equal(inits.length,1);
});
test('게임 열기(12-05) — 놀이 기록과 학습을 나란히 읽고 놀이 기록은 한 번만 읽는다. 놀이 기록이 막히면 그 오류가 그대로 나오고 떠도는 거절이 없다',async t=>{
 const {createWorldGameHost}=await import('../world-game-host.mjs');
 const stray=[],onStray=reason=>stray.push(reason);process.on('unhandledRejection',onStray);t.after(()=>process.off('unhandledRejection',onStray));
 const make=play=>{const order=[],down=name=>async()=>{order.push(name);throw Error('offline');},target={};
  const host=createWorldGameHost({accountId:A,revision:1,connected:true,guard(){},target,storage:storage(),engine:learningBrowser.engine,
   play:{load:async()=>{order.push('play');return play();},mutate:async()=>{throw Error('unused');}},
   learning:{get:down('learning'),post:down('learning-write')},memory:{get:down('memory'),post:down('memory-write')}});
  return {host,order,target};};
 const held=deferred(),a=make(()=>held.promise),ready=a.host.ready();
 await new Promise(resolve=>setTimeout(resolve,30));
 assert.deepEqual([...new Set(a.order)].sort(),['learning','memory','play'],'놀이 기록을 기다리는 동안 학습 읽기가 이미 나갔다');
 held.resolve({ok:true,scope:'synk-play',accountId:A,revision:0,state:emptyPlayState(),recordKeys:['synk.hangul-stage.v1']});await ready;
 assert.equal(a.order.filter(name=>name==='play').length,1,'놀이 기록은 한 번만 읽는다');
 a.host.install();assert.equal(typeof a.target.SYNKPlayHost?.storage,'function');assert.equal(typeof a.target.SYNKLearningHost?.createGame,'function');a.host.dispose();
 // 놀이 기록이 로그인 끝남으로 막히면 그 오류가 나오고, 나란히 시작한 학습 쪽은 조용히 끝난다.
 const b=make(async()=>{throw Object.assign(Error('revoked'),{code:'SESSION_REVOKED'});});
 await assert.rejects(b.host.ready(),{code:'SESSION_REVOKED'});b.host.dispose();
 await new Promise(resolve=>setTimeout(resolve,30));assert.deepEqual(stray,[],'떠도는 거절이 없다');
});
