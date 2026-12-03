'use strict';
// The Atlas record path from WORLD's PC app (SYNK-appsscript 단계4_계획 §27): the same seven requests as the web client, bounded
// values, a longer wait for a clear, and the event ids a 409 names.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {requestSpec}=require('../src/account-requests.cjs');
const {accountResponseContract}=require('../src/account-response-contract.cjs');
const {createAuthService}=require('../src/auth-service.cjs');
const {TRAIL_OPERATIONS,TRAIL_CLEAR_WAIT_MS,SIGN_IN_LOST,trailSignInLost}=require('../src/trail-requests.cjs');
const {createAccountClient}=require('../../experiences/synk-account/src/generated/account-client.cjs');
const spec=(operation,params,product='world',clientKey='world')=>requestSpec(operation,params,'1.0.0',product,clientKey);
const since={edition:'0.1.0+index-5 · record-5 \u{1f331}',seq:41,gen:'g-1764.a&b'};
const event={id:'a.1764000000000.0001.abcdefgh',type:'practice.presented',schema:2,nested:{list:[1,null,'ㄱ']}};
const CASES=[
  ['trailGet','get',{revision:3}],
  ['trailGet','get',{revision:3,since}],
  ['trailGet','get',{revision:0,since:{edition:since.edition,seq:0}}],
  ['trailPost','post',{revision:3,events:[event]}],
  ['trailPost','post',{revision:3,events:[event,event],since}],
  ['trailPost','post',{revision:3,events:[]}],
  ['trailClear','clear',{revision:3}],
  ['trailLookback','lookback',{revision:3,offset:-720}],
  ['trailLookback','lookback',{revision:3,offset:840}],
  ['trailFirstAnswers','firstAnswers',{revision:3,game:'world-practice',days:90}],
  ['trailLastClear','lastClear',{}],
  ['trailResponses','responses',{revision:3}],
];

test('each native trail operation asks for what the web account client asks for',async()=>{
  for(const [operation,method,params] of CASES){
    const sent=[];
    const web=createAccountClient({url:'https://identity.example.test',anonKey:'public',product:'world',getAccessToken:()=>'token',guard(){},
      fetch:async(url,init)=>{sent.push({path:url.replace('https://identity.example.test/functions/v1/',''),method:init.method,body:init.body===undefined?undefined:JSON.parse(init.body)});return {ok:true,status:200,json:async()=>({ok:true})};}});
    await web.trail[method](params);
    const native=spec(operation,params);
    assert.deepEqual([native.path,native.method||(native.body===undefined?'GET':'POST'),native.body],[sent[0].path,sent[0].method,sent[0].body],`${operation} ${JSON.stringify(params).slice(0,80)}`);
    assert.deepEqual(Object.keys(native).filter(key=>!['path','body','timeoutMs'].includes(key)),[],operation);
    assert.equal(native.timeoutMs,operation==='trailClear'?TRAIL_CLEAR_WAIT_MS:undefined,operation);
  }
  assert.deepEqual([...new Set(CASES.map(row=>row[0]))].sort(),[...TRAIL_OPERATIONS].sort());
  // A null since is no since, and a since without a generation mark carries none.
  assert.equal(spec('trailGet',{revision:1,since:null}).path,'synk-learning?view=trail&revision=1');
  assert.deepEqual(spec('trailPost',{revision:1,events:[],since:{...since,gen:null}}).body,{revision:1,events:[],since:{edition:since.edition,seq:41}});
});

test('only the WORLD client reaches the record path and no value leaves its shape',()=>{
  for(const operation of TRAIL_OPERATIONS){
    const params=CASES.find(row=>row[0]===operation)[2];
    for(const [product,clientKey] of [['platform','platform'],['platform','world'],['world','platform'],['messenger','messenger'],['world',null],['platform','care']])
      assert.throws(()=>spec(operation,params,product,clientKey),{code:'INVALID_REQUEST'},`${operation} ${product}/${clientKey}`);
    for(const extra of ['url','accountId','path','view'])assert.throws(()=>spec(operation,{...params,[extra]:'x'}),{code:'INVALID_REQUEST'},`${operation} ${extra}`);
    for(const shape of [null,[],'x',7])assert.throws(()=>spec(operation,shape),{code:'INVALID_REQUEST'},`${operation} ${JSON.stringify(shape)}`);
    if(operation!=='trailLastClear')for(const revision of [-1,1.5,'3',null,undefined,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>spec(operation,{...params,revision}),{code:'INVALID_REQUEST'},`${operation} ${revision}`);
  }
  const bad=[{edition:'',seq:1},{edition:'e',seq:-1},{edition:'e',seq:'1'},{edition:'e'},{seq:1},{edition:['e'],seq:1},{edition:'e\n',seq:1},{edition:'\ud800',seq:1},{edition:'e',seq:1,gen:'a\udc00b'},{edition:'x'.repeat(201),seq:1},{edition:'e',seq:1,gen:''},{edition:'e',seq:1,gen:7},{edition:'e',seq:1,other:1},[],'e'];
  for(const value of bad)for(const [operation,params] of [['trailGet',{revision:1}],['trailPost',{revision:1,events:[]}]])
    assert.throws(()=>spec(operation,{...params,since:value}),{code:'INVALID_REQUEST'},`${operation} ${JSON.stringify(value).slice(0,60)}`);
  for(const events of [undefined,null,{},'x',Array(257).fill(event),[{content:'x'.repeat(1048576)}],[{big:1n}]])assert.throws(()=>spec('trailPost',{revision:1,events}),{code:'INVALID_REQUEST'});
  assert.equal(spec('trailPost',{revision:1,events:Array(256).fill({id:'e'})}).body.events.length,256);
  // Between the server's 256KB and this bound the server answers 413 and the device halves its batch.
  assert.equal(spec('trailPost',{revision:1,events:[{content:'x'.repeat(300000)}]}).body.events.length,1);
  for(const offset of [-721,841,1.5,'0',undefined])assert.throws(()=>spec('trailLookback',{revision:1,offset}),{code:'INVALID_REQUEST'},String(offset));
  for(const [game,days] of [['',90],['g\n',90],['\udbff',90],[7,90],['g',0],['g',366],['g',1.5],['g','90']])assert.throws(()=>spec('trailFirstAnswers',{revision:1,game,days}),{code:'INVALID_REQUEST'},`${game} ${days}`);
  // What was sent is a copy: the page cannot change it afterwards.
  const events=[{id:'e',nested:{a:1}}],copy=spec('trailPost',{revision:1,events});events[0].nested.a=2;assert.equal(copy.body.events[0].nested.a,1);
});

test('a refused batch keeps its status, code and revision, and the ids the server named — only on a 409 of this path',()=>{
  const fault=code=>Object.assign(new Error(code),{code}),config={product:'world',clientKey:'world'};
  const refuse=(operation,status,data)=>accountResponseContract(operation,{},config,fault).decode({response:{ok:false,status},data},'owner').data;
  const ids=['a.1764000000000.0001.abcdefgh','l-old:7'];
  assert.deepEqual(refuse('trailPost',409,{ok:false,error:{code:'EVENT_REVISION'},ids}),{ok:false,error:{code:'EVENT_REVISION',message:'계정 요청을 완료하지 못했어요.',retryable:false,status:409},ids});
  assert.deepEqual(refuse('trailGet',409,{ok:false,error:{code:'REVISION_CONFLICT'},revision:4}),{ok:false,error:{code:'REVISION_CONFLICT',message:'계정 요청을 완료하지 못했어요.',retryable:false,status:409},revision:4});
  for(const [status,code,retryable] of [[403,'FEATURE_DISABLED',false],[403,'WRITES_DISABLED',false],[403,'LEARNING_DISABLED',false],[413,'PAYLOAD_TOO_LARGE',false],[400,'INVALID_SINCE',false],[409,'CLASSROOM_SHARING_ON',false],[503,'SERVER_UNAVAILABLE',true],[429,'RATE_LIMITED',true]])
    assert.deepEqual([refuse('trailPost',status,{ok:false,error:{code}}).error.status,refuse('trailPost',status,{ok:false,error:{code}}).error.code,refuse('trailPost',status,{ok:false,error:{code}}).error.retryable],[status,code,retryable],code);
  assert.deepEqual(refuse('trailPost',409,{ok:false,error:{code:'EVENT_CONFLICT'},ids:['ok-1',7,null,'bad id','x'.repeat(121),'<b>']}).ids,['ok-1']);
  assert.equal(refuse('trailPost',409,{ok:false,error:{code:'EVENT_CONFLICT'},ids:Array.from({length:300},(_,i)=>`e${i}`)}).ids.length,256);
  for(const [operation,status,value] of [['trailPost',400,ids],['trailPost',409,[]],['trailPost',409,['bad id']],['trailPost',409,'a.1'],['learningPost',409,ids]])
    assert.equal(Object.hasOwn(refuse(operation,status,{ok:false,error:{code:'EVENT_CONFLICT'},ids:value}),'ids'),false,`${operation} ${status}`);
  // A lost sign-in on this path ends the session like every other learning request.
  for(const code of ['AUTH_REQUIRED','SESSION_REVOKED','AUTH_SESSION_MISSING'])assert.equal(accountResponseContract('trailGet',{},config,fault).decode({response:{ok:false,status:401},data:{ok:false,error:{code}}},'owner').discard,true);
});

// A restored WORLD sign-in on a controlled clock. Tokens last a minute; `answers` decides what each Atlas request hears.
async function signedIn(t,answers){
  const asked=[];let clock=1_000_000,issued=0,account={synk_user_id:'owner-1',status:'active'},checking=null,offline=false,rejecting=false;
  const answer=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  const fetcher=async(url,init={})=>{
    const path=new URL(url).pathname+new URL(url).search,token=init.headers?.Authorization;
    if(path.startsWith('/auth/v1/oauth/token')){if(offline)throw new TypeError('fetch failed');if(rejecting)return answer({error:'invalid_grant'},401);issued++;return answer({token_type:'bearer',access_token:`access-${issued}`,refresh_token:`refresh-${issued}`,expires_in:60});}
    if(path.startsWith('/auth/v1/user')){await checking;return answer({id:'auth-user'});}
    if(path==='/functions/v1/synk-account')return answer({ok:true,account});
    asked.push([path.replace('/functions/v1/',''),token]);
    return answers({path,token,signal:init.signal,answer});
  };
  let vault={version:1,refreshToken:'refresh-0',synkUserId:'owner-1'};
  const service=createAuthService({config:{product:'world',clientKey:'world',clientId:'c',supabaseUrl:'https://identity.example.test',accountApiUrl:'https://api.example.test',publishableKey:'p',fingerprint:'f',redirectUri:'http://127.0.0.1:1/callback'},
    store:{available:()=>true,load:async()=>vault,save:async value=>{vault=value;},clear:async()=>{vault=null;}},openExternal:async()=>assert.fail('no login window'),fetcher,now:()=>clock});
  t.after(()=>service.dispose());
  await service.initialize();
  assert.equal(service.status().signedIn,true,JSON.stringify(service.status()));
  // Another request finds the token near its end and renews it.
  const renew=async()=>{const before=issued;clock+=45_000;assert.equal((await service.accountRequest('load',{})).ok,true);assert.equal(issued,before+1,'the token was renewed');};
  // Holds the check of the next renewed token until the returned call.
  const holdCheck=()=>{let release;checking=new Promise(resolve=>{release=resolve;});return ()=>{checking=null;release();};};
  return {service,asked,renew,holdCheck,become:id=>{account={synk_user_id:id,status:'active'};},cutOff:value=>{offline=value;},reject:()=>{rejecting=true;}};
}
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
// Each Atlas request waits at its own gate until the test opens it with an answer (or lets it fail on the way).
function gated(){
  const gates=[];
  const answers=({path,answer})=>path.startsWith('/functions/v1/synk-learning')?new Promise((resolve,reject)=>gates.push({reply:(data,status=200)=>resolve(answer(data,status)),html:status=>resolve(new Response('<html>sign in</html>',{status})),lose:()=>reject(new TypeError('fetch failed'))})):answer({ok:true});
  return {gates,answers};
}
const refused=result=>[result.ok,result.error?.code,result.error?.retryable,result.error?.status];
const LOST=[false,'NETWORK',true,undefined];

test('a clear waits 160 seconds and the other requests keep the ordinary 12',async t=>{
  assert.equal(TRAIL_CLEAR_WAIT_MS,160_000);
  const signals=[];
  const f=await signedIn(t,({signal})=>{signals.push(signal);return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}))));});
  t.mock.timers.enable({apis:['setTimeout']});
  for(const [operation,params,limit] of [['trailClear',{revision:3},160_000],['trailGet',{revision:3},12_000],['trailLastClear',{},12_000],['trailPost',{revision:3,events:[]},12_000]]){
    signals.length=0;const going=f.service.accountRequest(operation,params);await settle();
    assert.equal(signals.length,1,operation);
    t.mock.timers.tick(limit-1);assert.equal(signals[0].aborted,false,`${operation} still waits`);
    t.mock.timers.tick(1);assert.equal(signals[0].aborted,true,`${operation} stops`);
    assert.deepEqual(refused(await going),LOST,operation);
  }
});

test('a refusal that comes back after this account renewed its token is still the server\'s refusal',async t=>{
  const {gates,answers}=gated(),f=await signedIn(t,answers);
  const posting=f.service.accountRequest('trailPost',{revision:3,events:[{id:'a.1'}]});await settle();
  await f.renew();
  gates[0].reply({ok:false,error:{code:'EVENT_REVISION'},revision:4,ids:['a.1','a.2']},409);
  assert.deepEqual(await posting,{ok:false,error:{code:'EVENT_REVISION',message:'계정 요청을 완료하지 못했어요.',retryable:false,status:409},revision:4,ids:['a.1','a.2']});
  assert.equal(f.service.status().signedIn,true);
  assert.deepEqual(f.asked.map(row=>row[1]),['Bearer access-1']);
  // While the renewal is still being checked the account is not shown, and the refusal is the same.
  // A platform exit and return (the same account, another generation) came before it.
  const held=gated(),g=await signedIn(t,held.answers);
  g.service.bindPlatform({status:'signed-in',accountId:'owner-1',generation:'platform-2'});
  const clearing=g.service.accountRequest('trailClear',{revision:3}),reading=g.service.accountRequest('trailGet',{revision:3});await settle();
  const checked=g.holdCheck(),renewing=g.renew();await settle();
  assert.deepEqual([g.service.status().status,g.service.status().account],['restoring',null]);
  held.gates[0].reply({ok:false,error:{code:'REVISION_CONFLICT'},revision:5},409);held.gates[1].lose();
  assert.deepEqual([refused(await clearing),(await clearing).revision],[[false,'REVISION_CONFLICT',false,409],5]);
  assert.deepEqual(refused(await reading),LOST);
  checked();await renewing;assert.equal(g.service.status().signedIn,true);
  // A renewal that failed on the way leaves the account blank until the next one. It is still this account's request.
  const cut=gated(),h=await signedIn(t,cut.answers);
  const first=h.service.accountRequest('trailGet',{revision:3});await settle();
  h.cutOff(true);cut.gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);
  assert.deepEqual(refused(await first),LOST);
  assert.deepEqual([h.service.status().status,h.service.status().account],['error',null]);
  const later=h.service.accountRequest('trailPost',{revision:3,events:[{id:'a.1'}]});await settle();
  h.cutOff(false);await h.renew();
  cut.gates[1].reply({ok:false,error:{code:'EVENT_CONFLICT'},ids:['a.1']},409);
  assert.deepEqual([refused(await later),(await later).ids],[[false,'EVENT_CONFLICT',false,409],['a.1']]);
});

test('a lost connection or a lost sign-in of the old token never ends the renewed session, and the device asks again',async t=>{
  const {gates,answers}=gated(),f=await signedIn(t,answers);
  const lost=f.service.accountRequest('trailGet',{revision:3});await settle();
  await f.renew();gates[0].lose();
  assert.deepEqual(refused(await lost),LOST);
  // A 401 is tried once more with a renewed token. That try is refused too while yet another renewal is done. The code the server
  // gives does not matter: the page ends its sign-in for any 401 and for these codes.
  for(const code of [...SIGN_IN_LOST,'SOMETHING_ELSE',undefined]){
    const from=gates.length,twice=f.service.accountRequest('trailGet',{revision:3});await settle();
    gates[from].reply({ok:false,error:{code}},401);await settle();
    await f.renew();gates[from+1].reply({ok:false,error:{code}},401);
    assert.deepEqual(refused(await twice),LOST,String(code));
  }
  // A refusal that names a lost sign-in without a 401 belongs to the old token as well.
  for(const code of SIGN_IN_LOST){
    const from=gates.length,named=f.service.accountRequest('trailPost',{revision:3,events:[]});await settle();
    await f.renew();gates[from].reply({ok:false,error:{code}},403);
    assert.deepEqual(refused(await named),LOST,code);
  }
  // A 401 that is not the server's answer (a page in between) decides nothing, with the renewed token or with this one.
  for(const renewed of [true,false]){
    const from=gates.length,page=f.service.accountRequest('trailClear',{revision:3});await settle();
    if(renewed)await f.renew();
    gates[from].html(401);
    assert.deepEqual(refused(await page),LOST,String(renewed));
  }
  assert.equal(f.service.status().signedIn,true);
  // With the current token it is this sign-in's own end, as before.
  const from=gates.length,ended=f.service.accountRequest('trailGet',{revision:3});await settle();
  gates[from].reply({ok:false,error:{code:'SESSION_REVOKED'}},403);
  assert.equal((await ended).error.code,'SESSION_REVOKED');
  assert.equal(f.service.status().signedIn,false);
});

test('a renewal the identity server refused ends the sign-in and is not offered again',async t=>{
  const {gates,answers}=gated(),f=await signedIn(t,answers);
  const asking=f.service.accountRequest('trailGet',{revision:3});await settle();
  f.reject();gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);
  assert.deepEqual(refused(await asking),[false,'AUTH_REQUIRED',false,401]);
  assert.equal(f.service.status().signedIn,false);
});

test('a lost sign-in is one of four codes or any 401 (the WORLD page is compared in town-entry-account.test.mjs)',()=>{
  assert.deepEqual([...SIGN_IN_LOST],['AUTH_REQUIRED','AUTH_SESSION_MISSING','SESSION_REVOKED','UNAUTHORIZED']);
  for(const code of SIGN_IN_LOST)assert.equal(trailSignInLost({code,status:403}),true,code);
  assert.equal(trailSignInLost({code:'EVENT_REVISION',status:401}),true);
  for(const [code,status] of [['EVENT_REVISION',409],['FEATURE_DISABLED',403],['PRODUCT_FORBIDDEN',403],['ACCOUNT_UNAVAILABLE',404],['SERVICE_UNAVAILABLE',503],['NETWORK',undefined]])
    assert.equal(trailSignInLost({code,status}),false,code);
});

test('only the record path keeps its answer, and only for the account that asked',async t=>{
  // The other learning requests say AUTH_CHANGED as before, refused or lost.
  const {gates,answers}=gated(),f=await signedIn(t,answers);
  const refusedLegacy=f.service.accountRequest('learningPost',{revision:3,events:[]});await settle();
  await f.renew();gates[0].reply({ok:false,error:{code:'EVENT_CONFLICT'}},409);
  assert.equal((await refusedLegacy).error.code,'AUTH_CHANGED');
  const lostLegacy=f.service.accountRequest('learningPost',{revision:3,events:[]});await settle();
  await f.renew();gates[1].lose();
  assert.equal((await lostLegacy).error.code,'AUTH_CHANGED');
  // Another SYNK ID under the same provider sign-in: neither its answer nor its failure is this account's.
  const asker=f.service.accountRequest('trailPost',{revision:3,events:[{id:'a.1'}]});await settle();
  const losing=f.service.accountRequest('trailGet',{revision:3});await settle();
  f.become('owner-2');await f.renew();
  gates[2].reply({ok:false,error:{code:'EVENT_REVISION'},ids:['a.1']},409);gates[3].lose();
  assert.deepEqual([refused(await asker),(await asker).ids],[[false,'AUTH_CHANGED',false,undefined],undefined]);
  assert.equal((await losing).error.code,'AUTH_CHANGED');
  // A sign-out while the request is away changes the sign-in itself.
  const left=f.service.accountRequest('trailGet',{revision:3});await settle();
  const out=f.service.signOut();gates[4].reply({ok:true,scope:'synk-atlas-trail'});
  assert.equal((await left).error.code,'AUTH_CHANGED');
  await out;
});

// The WORLD page keeps the record path only when the app names all seven requests (atlas-next-pc-bridge.test.mjs builds that answer
// itself), so main's own answer is read here: the names come from the one list and only the WORLD client hears them.
test('main tells only the WORLD page the seven record-path names',()=>{
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  // Spacing and quotes may change; the shape may not (GPT 다시 검수 GA2).
  assert.equal(main.match(/const\s*\{\s*TRAIL_OPERATIONS\s*\}\s*=\s*require\(\s*(['"])\.\/trail-requests\.cjs\1\s*\)/g)?.length,1,'main reads the names from the one list');
  const environment=main.split(/\r?\n/).filter(line=>/^\s*(['"])synk:environment\1\s*:/.test(line));
  assert.equal(environment.length,1,'one environment answer');
  assert.equal(environment[0].match(/\.\.\.\(\s*runtime\.clientId\s*===\s*(['"])world\1\s*\?\s*\{\s*worldRoutes\s*:\s*WORLD_ROUTE_NAMES\s*,\s*worldTrail\s*:\s*TRAIL_OPERATIONS\s*,?\s*\}\s*:\s*\{\s*\}\s*\)/g)?.length,1,'only the WORLD client hears the names');
  assert.equal(environment[0].match(/worldTrail/g)?.length,1,'and nowhere else in the answer');
  assert.deepEqual([...TRAIL_OPERATIONS].sort(),['trailClear','trailFirstAnswers','trailGet','trailLastClear','trailLookback','trailPost','trailResponses']);
});

test('a 401 is tried again only with a token verified for the SYNK ID that asked, so a clear or a batch never reaches another account',async t=>{
  // Another SYNK ID was verified in this same sign-in while the request was away: the request ends there, sent once.
  for(const [operation,params] of [['trailClear',{revision:3}],['trailPost',{revision:3,events:[{id:'a.1'}]}],['trailGet',{revision:3}]]){
    const {gates,answers}=gated(),f=await signedIn(t,answers);
    const asking=f.service.accountRequest(operation,params);await settle();
    f.become('owner-2');await f.renew();
    gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);await settle();
    assert.equal(gates.length,1,`${operation} is not sent again`);
    assert.deepEqual(refused(await asking),[false,'AUTH_CHANGED',false,undefined],operation);
    assert.deepEqual(f.asked.filter(([path])=>path.startsWith('synk-learning')).map(row=>row[1]),['Bearer access-1'],operation);
    assert.equal(f.service.status().signedIn,true,operation);
  }
  // The same SYNK ID renewed: the 401 goes once more with its renewed token, as before.
  const {gates,answers}=gated(),f=await signedIn(t,answers);
  const again=f.service.accountRequest('trailClear',{revision:3});await settle();
  await f.renew();gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);await settle();
  assert.equal(gates.length,2,'the same account asks again');
  gates[1].reply({ok:true,scope:'synk-atlas-trail'});
  assert.equal((await again).ok,true);
  assert.deepEqual(f.asked.filter(([path])=>path.startsWith('synk-learning')).map(row=>row[1]),['Bearer access-1','Bearer access-2']);
  // A renewal of the same SYNK ID still being checked: the 401 waits for that check and then goes again, never with a token not yet checked.
  const held=gated(),g=await signedIn(t,held.answers);
  const waiting=g.service.accountRequest('trailClear',{revision:3});await settle();
  const checked=g.holdCheck(),renewing=g.renew();await settle();
  held.gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);await settle();
  assert.equal(held.gates.length,1,'it does not send a token not yet checked');
  checked();await renewing;await settle();
  assert.equal(held.gates.length,2,'it goes again once the renewal is checked');
  held.gates[1].reply({ok:true,scope:'synk-atlas-trail'});
  assert.equal((await waiting).ok,true);
  assert.deepEqual(g.asked.filter(([path])=>path.startsWith('synk-learning')).map(row=>row[1]),['Bearer access-1','Bearer access-2']);
});
// GPT 다시 검수 GA1: 갱신이 끝나고 다시 보내기 직전, 다른 약속 콜백이 로그아웃할 수 있다. 다시 보내기는 그 뒤에 나가면 안 된다.
// 갱신의 마지막 확인을 붙잡았다가 풀고, 풀린 뒤 여러 때(매크로 j번(0 · 1) · 마이크로 k번(0~59) 뒤)에 로그아웃해 본다. 어느 때든 로그아웃 뒤에 기록 길 요청이 나가지 않는다.
test('a record-path retry never leaves after a sign-out that lands between its renewal and the send',async t=>{
  const hop=()=>new Promise(resolve=>setImmediate(resolve));
  const micro=k=>new Promise(resolve=>{const step=n=>n<=0?resolve():queueMicrotask(()=>step(n-1));step(k);});
  let landed=0,retried=0;
  for(let j=0;j<2;j++)for(let k=0;k<60;k++){
    const {gates,answers}=gated(),f=await signedIn(t,answers);
    const release=f.holdCheck(),clearing=f.service.accountRequest('trailClear',{revision:3});await settle();
    gates[0].reply({ok:false,error:{code:'AUTH_REQUIRED'}},401);await settle();
    assert.equal(gates.length,1,'the retry waits for the renewal check');
    release();for(let i=0;i<j;i++)await hop();await micro(k);
    const before=f.asked.filter(([path])=>path.startsWith('synk-learning')).length;
    void f.service.signOut();await settle();
    // A request already on its way hears a lost connection, as an aborted fetch does (these gates do not watch the abort).
    for(const gate of gates.slice(1))gate.lose();
    const result=await clearing;
    const sent=f.asked.filter(([path])=>path.startsWith('synk-learning'));
    assert.equal(sent.length,before,`j=${j} k=${k}: nothing on the record path leaves after the sign-out`);
    if(before===1){landed++;assert.equal(result.ok,false,`j=${j} k=${k}`);}else retried++;
  }
  assert.ok(landed>0&&retried>0,`the sign-out landed before the retry ${landed} times and after it ${retried} times`);
});
