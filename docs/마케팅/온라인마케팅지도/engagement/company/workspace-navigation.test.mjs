import {workspaceClientContext} from './workspace-access-test-context.mjs';
import {workspaceAccess,WORKSPACE_COMPANIES,WORKSPACE_DUTIES} from './workspace-access.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';

const source=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
const teamOverviewSource=readFileSync(new URL('./public/team-overview.js',import.meta.url),'utf8');
const demoSource=readFileSync(new URL('./public/demo-ui.js',import.meta.url),'utf8');
const workroomSource=readFileSync(new URL('./public/workroom.js',import.meta.url),'utf8');
const accessSource=readFileSync(new URL('./public/workspace-access.js',import.meta.url),'utf8');
const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');

function accessFormFixture({realApi=false,user=null,globals={}}={}){
  const handlers=new Map(),nodes=new Map(),calls=[],notifications=[],state={user,tab:'lectures',authMode:'login',modalRequest:0};
  let response={},failure=null,implementation=null;
  const context=vm.createContext({state,URL,URLSearchParams,location:new URL('https://workspace.example.test/'),
    document:{addEventListener(type,handler){handlers.set(type,handler);},getElementById:id=>nodes.get(id)||null},
    FormData:class extends URLSearchParams{constructor(form){super(form.fields);}},
    api:async(path,input)=>{calls.push({path,input});if(implementation)return implementation(path,input);if(failure)throw failure;return response;},
    crypto:{randomUUID},queueMicrotask,escape:value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),icon:()=>'',button:()=>'',
    renderAuth(){},closeModal(){},loadState:async()=>{},renderBackground(){},notify:message=>notifications.push(message),
    ...globals,
  });
  if(realApi){
    const transport=context.api;
    Object.assign(context,{demoApiUrl:path=>path,isDemoMode:()=>false,clearCompanySessionView(){},fetch:async(path,options)=>{
      const body=await transport(path,options.body===undefined?undefined:JSON.parse(options.body));
      return {ok:true,status:200,json:async()=>body};
    }});
    const start=appSource.indexOf('async function api('),end=appSource.indexOf('function clearCompanySessionView()',start);
    assert.ok(start>=0&&end>start,'load the actual API and session-generation fence');
    vm.runInContext(appSource.slice(start,end),context);
  }
  vm.runInContext(accessSource,context);
  const dispatch=async(type,target)=>{handlers.get(type)({target,preventDefault(){},stopImmediatePropagation(){}});await new Promise(resolve=>setImmediate(resolve));};
  return {calls,notifications,state,nodes,context,respond:value=>{response=value;},reject:error=>{failure=error;},handle:fn=>{implementation=fn;},
    run:script=>vm.runInContext(script,context),
    async submit(kind,fields,dataset={}){
      const submit={disabled:false},error={textContent:''},form={fields,dataset:{form:kind,...dataset},isConnected:true,querySelector:selector=>selector==='[type="submit"]'?submit:error};
      await dispatch('submit',form);return {form,submit,error};
    },
    resubmit:record=>dispatch('submit',record.form),
    click:action=>{const target={dataset:{action},disabled:false,closest:()=>null};return dispatch('click',{closest:()=>target});},
  };
}

test('invite form parses raw codes and links and enters join only after server inspection succeeds',async()=>{
  const token='synthetic-invitation-token-1234567890';
  for(const code of [token,'https://workspace.example.test/#invite='+token]){
    const f=accessFormFixture();f.respond({memberships:[{company:'SHIFT',role:'instructor'}]});
    const form=await f.submit('wa-code',{code:' '+code+' '});
    assert.equal(f.calls[0].path,'/api/workspace-invite/inspect');assert.equal(f.calls[0].input.token,token);
    assert.equal(f.state.authMode,'join');assert.equal(f.state.authToken,token);assert.equal(form.submit.disabled,false);
  }
  const invalid=accessFormFixture(),bad=await invalid.submit('wa-code',{code:'bad-code'});
  assert.equal(invalid.calls.length,0);assert.match(bad.error.textContent,/다시 확인/);assert.equal(invalid.state.authMode,'login');assert.equal(invalid.state.authToken,undefined);
  const revoked=accessFormFixture();revoked.reject(new Error('취소된 초대예요.'));
  const denied=await revoked.submit('wa-code',{code:token});assert.equal(denied.error.textContent,'취소된 초대예요.');assert.equal(revoked.state.authMode,'login');assert.equal(revoked.state.authToken,undefined);
  const moved=accessFormFixture();let finish;moved.respond(new Promise(resolve=>{finish=resolve;}));
  const pending=moved.submit('wa-code',{code:token});moved.state.authMode='reset';finish({memberships:[]});await pending;
  assert.equal(moved.state.authMode,'reset');assert.equal(moved.state.authToken,undefined,'a late response cannot enter join after the auth view changes');
});

test('a PULSE customer invite pasted into the staff entry goes to the customer room; other refusals keep their message',async()=>{
  const token='synthetic-customer-invite-token-123456',home='https://workspace.example.test/';
  const refused=()=>Object.assign(new Error('초대가 만료됐거나 이미 사용·취소됐어요.'),{status:403});
  const staffRefuses=reply=>path=>{if(path==='/api/workspace-invite/inspect')throw refused();if(reply instanceof Error)throw reply;return reply;};
  for(const code of [token,home+'pulse-app/#invite='+token]){
    const f=accessFormFixture();f.handle(staffRefuses({version:1,kind:'customer',destination:'/pulse-app/'}));
    const sent=await f.submit('wa-code',{code});
    assert.deepEqual(f.calls.map(call=>call.path),['/api/workspace-invite/inspect','/api/invite/inspect']);
    assert.deepEqual({...f.calls[1].input},{token},'the common lookup receives the token and nothing else');
    assert.equal(f.context.location.href,home+'pulse-app/#invite='+token,'the invite travels only in the fragment');
    assert.equal(sent.error.textContent,'');assert.equal(f.state.authMode,'login');assert.equal(f.state.authToken,undefined);
  }
  // Neither kind, a forged destination, another kind or a newer contract: stay here and show the staff refusal.
  for(const reply of [Object.assign(new Error('초대를 확인하지 못했어요.'),{status:403}),{version:1,kind:'customer',destination:'https://elsewhere.example.test/'},{version:1,kind:'customer',destination:'/'},{version:1,kind:'employee',destination:'/'},{version:2,kind:'customer',destination:'/pulse-app/'},null]){
    const f=accessFormFixture();f.handle(staffRefuses(reply));
    const kept=await f.submit('wa-code',{code:token});
    assert.equal(f.calls.length,2);assert.equal(f.context.location.href,home);assert.equal(kept.error.textContent,'초대가 만료됐거나 이미 사용·취소됐어요.');assert.equal(f.state.authMode,'login');
  }
  // Only a refusal asks the common lookup. An outage or a rate limit is reported as it is.
  for(const status of [undefined,429,500,503]){
    const f=accessFormFixture();f.handle(()=>{throw Object.assign(new Error('잠시 후 다시 시도해 주세요.'),{status});});
    const down=await f.submit('wa-code',{code:token});
    assert.equal(f.calls.length,1);assert.equal(f.context.location.href,home);assert.equal(down.error.textContent,'잠시 후 다시 시도해 주세요.');
  }
  // The auth view changed while the lookup was pending: do not navigate.
  const moved=accessFormFixture();let finish;
  moved.handle(path=>{if(path==='/api/workspace-invite/inspect')throw refused();return new Promise(resolve=>{finish=resolve;});});
  const pending=moved.submit('wa-code',{code:token});await new Promise(resolve=>setImmediate(resolve));
  moved.state.authMode='reset';finish({version:1,kind:'customer',destination:'/pulse-app/'});await pending;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(moved.context.location.href,home);
});

// 브라우저처럼 주소를 옮기면 pagehide가 오고, PC의 Workspace 앱 창처럼 막히면 오지 않는다. 기다림은 바로 끝낸다.
function routingGlobals({leaves}){
  const listeners=new Map(),waits=[];
  const location=new URL('https://workspace.example.test/');
  location.assign=target=>{location.href=target;if(leaves)for(const handler of listeners.get('pagehide')||[])handler();};
  return {waits,location,addEventListener(type,handler){listeners.set(type,[...(listeners.get(type)||[]),handler]);},
    removeEventListener(type,handler){listeners.set(type,(listeners.get(type)||[]).filter(item=>item!==handler));},
    setTimeout(callback,ms){waits.push(ms);queueMicrotask(callback);return waits.length;}};
}
const settle=async()=>{for(let i=0;i<6;i++)await new Promise(resolve=>setImmediate(resolve));};

test('the common lookup failing is not reported as an expired invite; a refusal still is',async()=>{
  const token='synthetic-customer-invite-token-123456',staff='초대가 만료됐거나 이미 사용·취소됐어요.';
  for(const [status,expected] of [[429,/초대 종류를 확인하지 못했어요/],[500,/초대 종류를 확인하지 못했어요/],[undefined,/초대 종류를 확인하지 못했어요/],[403,new RegExp(staff)],[400,new RegExp(staff)]]){
    const f=accessFormFixture();
    f.handle(path=>{if(path==='/api/workspace-invite/inspect')throw Object.assign(new Error(staff),{status:403});throw Object.assign(new Error('조회 실패'),{status});});
    const sent=await f.submit('wa-code',{code:token});
    assert.match(sent.error.textContent,expected,'status '+status);assert.equal(f.context.location.href,'https://workspace.example.test/');
  }
});

test('a customer invite opened as a /#invite= link goes to the customer room, and a late answer after the view changes does not',async()=>{
  const token='synthetic-customer-invite-token-123456';
  const refuses=reply=>path=>{if(path==='/api/workspace-invite/inspect')throw Object.assign(new Error('초대가 만료됐거나 이미 사용·취소됐어요.'),{status:403});return reply();};
  const g=routingGlobals({leaves:true}),f=accessFormFixture({globals:g});f.handle(refuses(()=>({version:1,kind:'customer',destination:'/pulse-app/'})));
  f.run("state.authMode='join';state.authToken='"+token+"';waInspectInvite()");await settle();
  assert.deepEqual(f.calls.map(call=>call.path),['/api/workspace-invite/inspect','/api/invite/inspect']);
  assert.equal(g.location.href,'https://workspace.example.test/pulse-app/#invite='+token);assert.equal(f.run('wa.inviteError'),'');
  // 공통 조회를 기다리는 사이 다른 화면으로 가면 옮기지 않고 글도 남기지 않는다.
  for(const change of ["state.authMode='login'","state.authToken='another-synthetic-token-1234567890'"]){
    const h=routingGlobals({leaves:true}),late=accessFormFixture({globals:h});let finish;
    late.handle(refuses(()=>new Promise(resolve=>{finish=resolve;})));
    late.run("state.authMode='join';state.authToken='"+token+"';waInspectInvite()");await settle();
    late.run(change);finish({version:1,kind:'customer',destination:'/pulse-app/'});await settle();
    assert.equal(h.location.href,'https://workspace.example.test/',change);assert.equal(late.run('wa.inviteError'),'',change);
  }
  // 공통 조회가 실패하면 만료가 아니라 다시 해 보라는 글이다.
  const down=accessFormFixture({globals:routingGlobals({leaves:true})});down.handle(refuses(()=>{throw Object.assign(new Error('잠시 후'),{status:503});}));
  down.run("state.authMode='join';state.authToken='"+token+"';waInspectInvite()");await settle();
  assert.match(down.run('wa.inviteError'),/초대 종류를 확인하지 못했어요/);
});

test('when the window refuses to leave (PC Workspace app) the customer is told to open the invite in a browser',async()=>{
  const token='synthetic-customer-invite-token-123456',customer=path=>{if(path==='/api/workspace-invite/inspect')throw Object.assign(new Error('초대가 만료됐거나 이미 사용·취소됐어요.'),{status:403});return {version:1,kind:'customer',destination:'/pulse-app/'};};
  const stuck=routingGlobals({leaves:false}),f=accessFormFixture({globals:stuck});f.handle(customer);
  const sent=await f.submit('wa-code',{code:token});await settle();
  assert.deepEqual(stuck.waits,[2000]);
  assert.match(sent.error.textContent,/^PULSE 고객 초대예요\. 고객 방이 열리지 않았다면 .*workspace\.example\.test\/pulse-app\/ 을 열고 「담당자에게 받은 링크로 열기」에 붙여 넣어 주세요\.$/);
  assert.doesNotMatch(sent.error.textContent,new RegExp(token),'the invite code itself is not repeated on screen');
  const link=accessFormFixture({globals:routingGlobals({leaves:false})});link.handle(customer);
  link.run("state.authMode='join';state.authToken='"+token+"';waInspectInvite()");await settle();
  assert.match(link.run('wa.inviteError'),/고객 방이 열리지 않았다면/);
  // 브라우저처럼 문서가 떠나면 안내를 쓰지 않는다.
  const moved=routingGlobals({leaves:true}),ok=accessFormFixture({globals:moved});ok.handle(customer);
  const left=await ok.submit('wa-code',{code:token});await settle();
  assert.equal(left.error.textContent,'');assert.equal(moved.location.href,'https://workspace.example.test/pulse-app/#invite='+token);
});

test('member form submits concurrent roles with a revision and displays assignment warnings',async()=>{
  const f=accessFormFixture({user:{id:'synthetic-admin',role:'admin'}});f.respond({warnings:['기존 고객 업무의 담당자를 다시 지정해 주세요.']});
  const fields=[['waCompany','SHIFT'],['waRole_SHIFT','instructor'],['waCompany','PULSE'],['waRole_PULSE','producer'],['waDuty','social']];
  await f.submit('wa-member',fields,{id:'synthetic-member',revision:'3'});
  assert.equal(f.calls[0].path,'/api/members/synthetic-member/workspace-profile');
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].input)),{revision:3,workspaceProfile:{memberships:[{company:'SHIFT',role:'instructor'},{company:'PULSE',role:'producer'}],duties:['social']}});
  assert.match(f.notifications[0],/담당자를 다시 지정/);
});

test('lecture form saves company and revision then refreshes its list; failures remain editable',async()=>{
  const f=accessFormFixture({user:{id:'synthetic-staff',role:'member'}});f.respond({items:[]});
  await f.submit('wa-work',{title:'합성 강의',date:'2026-12-01',note:'준비',status:'open'},{id:'synthetic-lecture',company:'SHIFT',revision:'4'});
  assert.equal(f.calls[0].path,'/api/company-work/SHIFT/synthetic-lecture');assert.equal(f.calls[0].input.revision,4);
  assert.equal(f.calls[1].path,'/api/company-work/SHIFT');assert.equal(f.notifications[0],'저장했어요.');
  f.reject(new Error('다른 사람이 수정했어요.'));const failed=await f.submit('wa-work',{title:'합성 강의'},{id:'synthetic-lecture',company:'SHIFT',revision:'4'});
  assert.equal(failed.error.textContent,'다른 사람이 수정했어요.');assert.equal(failed.submit.disabled,false);assert.equal(f.notifications.length,1);
});

function fixture(role='admin'){
  const resizeHandlers=[],messageHandlers=[],windowHandlers=new Map(),documentHandlers=new Map(),state={user:{id:'tester',role},tab:'overview',marketingView:'summary',scope:'mine',teamId:'',reportRequest:0},cp={view:'library'},location=new URL('http://localhost:4191/');
  const context=workspaceClientContext({state,cp,location,URL,URLSearchParams,
    canManageTeam:()=>['admin','manager'].includes(state.user?.role),isAdmin:()=>state.user?.role==='admin',isViewer:()=>state.user?.role==='viewer',
    window:{addEventListener(type,handler){if(type==='resize')resizeHandlers.push(handler);if(type==='message')messageHandlers.push(handler);windowHandlers.set(type,[...(windowHandlers.get(type)||[]),handler]);},scrollTo(){}},document:{hidden:false,addEventListener(type,handler){documentHandlers.set(type,[...(documentHandlers.get(type)||[]),handler]);},getElementById(){return null;},querySelector(){return null;},querySelectorAll(){return [];}},
    MutationObserver:class{observe(){}},history:{replaceState(_a,_b,value){location.href=new URL(value,location).href;}},
    crypto:{randomUUID:()=> 'test-share'},render(){},icon:()=>'',
  });
  vm.runInContext(source+'\n'+demoSource,context);return{state,cp,location,context,run:s=>vm.runInContext(s,context),resize(){for(const handler of resizeHandlers)handler();},message:event=>Promise.all(messageHandlers.map(handler=>handler(event))),windowEvent:(type,event={})=>Promise.all((windowHandlers.get(type)||[]).map(handler=>handler(event))),documentEvent:(type,event={})=>Promise.all((documentHandlers.get(type)||[]).map(handler=>handler(event)))};
}

test('an initial stalled messenger keeps recovering after the first two attempts and clears recovery after ready/logout',async()=>{
  const f=fixture(),timers=new Map(),status={textContent:''},standalone={hidden:true},host={style:{},remove(){this.removed=true;}},posts=[],frame={contentWindow:{postMessage:message=>posts.push(message)}};let sequence=0,navigations=0;
  Object.defineProperty(frame,'src',{get:()=>'/messenger/',set:value=>{assert.equal(value,'/messenger/');navigations++;}});
  const loading={hidden:false,setAttribute(){},querySelector:selector=>selector==='[role="status"]'?status:standalone},slot={setAttribute(){},querySelector:()=>loading};
  const delays=[];
  Object.assign(f.context,{setTimeout(callback,ms){assert.ok([12000,29000,1000].includes(ms));delays.push(ms);timers.set(++sequence,callback);return sequence;},clearTimeout:id=>timers.delete(id),clearInterval(){},host,frame});
  const tick=()=>{const next=timers.keys().next().value,callback=timers.get(next);timers.delete(next);callback();};
  f.context.document.getElementById=id=>id==='messenger-module-slot'?slot:null;
  f.run('workspaceModule.host=host;workspaceModule.frame=frame;startWorkspaceModuleLoading();syncWorkspaceLoading()');
  assert.equal(standalone.hidden,true);assert.equal(host.style.visibility,'hidden');
  tick();assert.equal(posts.at(-1).type,'workspace:ready-check');assert.equal(navigations,0);
  tick();assert.equal(navigations,1);assert.match(status.textContent,/다시 시도/);assert.equal(standalone.hidden,true);
  tick();tick();assert.equal(navigations,2);
  tick();tick();assert.equal(navigations,3);assert.equal(timers.size,1);assert.equal(standalone.hidden,false);assert.match(status.textContent,/늦어지고/);
  for(let attempt=0;attempt<4;attempt++){tick();tick();}
  assert.equal(navigations,7);assert.equal(timers.size,1);assert.deepEqual(delays.slice(0,4),[12000,1000,12000,1000]);assert.ok(delays.slice(4).every(delay=>delay===29000||delay===1000));
  await f.message({origin:f.location.origin,source:frame.contentWindow,data:{type:'messenger:ready'}});
  assert.equal(host.style.visibility,'');assert.equal(loading.hidden,true);assert.equal(standalone.hidden,true);assert.equal(f.run('workspaceModule.frame'),frame);
  f.run('retryWorkspaceModule()');assert.equal(frame.src,'/messenger/');assert.equal(loading.hidden,false);assert.equal(standalone.hidden,true);
  await f.message({origin:f.location.origin,source:frame.contentWindow,data:{type:'messenger:ready'}});assert.equal(timers.has(sequence),false);
  f.run('retryWorkspaceModule()');
  const stale=timers.get(sequence);f.run('resetWorkspaceModule()');assert.equal(host.removed,true);assert.equal(timers.has(sequence),false);
  stale();assert.equal(f.run('workspaceModule.loadDelayed'),false);
});

test('a repeated ready handshake and an active call both prevent initial recovery from navigating the frame',async()=>{
  for(const activeCall of [false,true]){
    const f=fixture(),timers=new Map(),frame={contentWindow:{postMessage(){}}};let sequence=0;
    Object.assign(f.context,{setTimeout:callback=>{timers.set(++sequence,callback);return sequence;},clearTimeout:id=>timers.delete(id),clearInterval(){},frame});
    const tick=()=>{const id=timers.keys().next().value,callback=timers.get(id);timers.delete(id);callback();};
    f.run('workspaceModule.frame=frame;startWorkspaceModuleLoading()');tick();
    if(activeCall){f.run("workspaceModule.voice={call:{phase:'connected'}}");tick();}
    else{await f.message({origin:f.location.origin,source:frame.contentWindow,data:{type:'messenger:ready'}});assert.equal(timers.size,0);}
    assert.equal(frame.src,undefined);assert.equal(f.run('workspaceModule.loadRetries'),0);
  }
});

function initialLoadFixture(){
  const f=fixture(),timers=new Map(),posts=[],frame={contentWindow:{postMessage:message=>posts.push(message)}};let sequence=0,navigations=0;
  Object.defineProperty(frame,'src',{get:()=>'/messenger/',set:value=>{assert.equal(value,'/messenger/');navigations++;}});
  Object.assign(f.context,{setTimeout(callback,ms){timers.set(++sequence,{callback,ms});return sequence;},clearTimeout:id=>timers.delete(id),clearInterval(){},frame});
  f.run('workspaceModule.frame=frame;refreshWorkspaceSummary=async()=>{};renderWorkspaceCall=()=>{}');
  return Object.assign(f,{timers,posts,frame,navigations:()=>navigations,tick(){assert.equal(timers.size,1,'one recovery timer must remain');const id=timers.keys().next().value,item=timers.get(id);timers.delete(id);item.callback();return item.ms;}});
}

test('hidden and offline documents pause initial recovery and resume with a ready handshake without a button',async()=>{
  const f=initialLoadFixture();f.context.navigator={onLine:true};f.context.document.hidden=true;
  f.run('startWorkspaceModuleLoading()');assert.equal(f.timers.size,0);assert.equal(f.navigations(),0);
  f.context.document.hidden=false;await f.documentEvent('visibilitychange');assert.equal(f.tick(),0);assert.equal(f.posts.at(-1).type,'workspace:ready-check');
  const stale=f.timers.values().next().value.callback;
  f.context.document.hidden=true;await f.documentEvent('visibilitychange');assert.equal(f.timers.size,0);stale();assert.equal(f.navigations(),0);
  f.context.navigator.onLine=false;f.context.document.hidden=false;await f.documentEvent('visibilitychange');assert.equal(f.timers.size,0);
  f.context.navigator.onLine=true;await f.windowEvent('online');const resumedTimer=f.run('workspaceModule.loadTimer');stale();assert.equal(f.run('workspaceModule.loadTimer'),resumedTimer);assert.equal(f.navigations(),0);assert.equal(f.tick(),0);assert.equal(f.tick(),1000);assert.equal(f.navigations(),1);
  f.context.navigator.onLine=false;await f.windowEvent('offline');assert.equal(f.timers.size,0);
  f.context.navigator.onLine=true;await f.windowEvent('online');assert.equal(f.tick(),0);
  await f.message({origin:f.location.origin,source:f.frame.contentWindow,data:{type:'messenger:ready'}});assert.equal(f.timers.size,0);
  await f.windowEvent('online');await f.documentEvent('visibilitychange');assert.equal(f.timers.size,0);assert.equal(f.navigations(),1);
});

test('active calls and logout cancel initial recovery even when a timeout callback was already queued',async()=>{
  const f=initialLoadFixture();f.run('startWorkspaceModuleLoading()');f.tick();const stale=f.timers.values().next().value.callback;
  await f.message({origin:f.location.origin,source:f.frame.contentWindow,data:{type:'messenger:voice',voice:{call:{phase:'connected'}}}});
  assert.equal(f.timers.size,0);stale();assert.equal(f.navigations(),0);
  await f.windowEvent('online');await f.documentEvent('visibilitychange');assert.equal(f.timers.size,0);
  await f.message({origin:f.location.origin,source:f.frame.contentWindow,data:{type:'messenger:voice',voice:null}});
  assert.equal(f.tick(),0);assert.equal(f.tick(),1000);assert.equal(f.navigations(),1);
  const loggedOut=f.timers.values().next().value.callback;f.state.user=null;f.run('resetWorkspaceModule()');assert.equal(f.timers.size,0);
  loggedOut();await f.windowEvent('online');await f.documentEvent('visibilitychange');assert.equal(f.navigations(),1);assert.equal(f.timers.size,0);
});

test('page lifecycle clears recovery work and resumes only an unfinished initial document',async()=>{
  const f=initialLoadFixture();f.run('startWorkspaceModuleLoading()');await f.windowEvent('pagehide');assert.equal(f.timers.size,0);
  await f.windowEvent('pageshow',{persisted:true});assert.equal(f.tick(),0);assert.equal(f.tick(),1000);assert.equal(f.navigations(),1);
  await f.message({origin:f.location.origin,source:f.frame.contentWindow,data:{type:'messenger:ready'}});
  await f.windowEvent('pagehide');await f.windowEvent('pageshow',{persisted:true});assert.equal(f.timers.size,0);assert.equal(f.navigations(),1);
});

function withWorkroom(f){
  const storage=new Map();
  Object.assign(f.context,{sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},makerTools:{view:'publish'},makerToolsReset(){f.context.makerTools.view='publish';},setTimeout(){return 1;},clearTimeout(){}});
  vm.runInContext(workroomSource,f.context,{filename:'workroom.js'});return f;
}

test('workroom sections use canonical URLs and survive a fresh identity after reload',()=>{
  for(const section of ['desk','trends','tools','pages']){
    const f=withWorkroom(fixture());f.run('wrIdentity()');f.context.section=section;f.run("selectWorkspaceView('workroom',section);syncWorkspaceLocation()");
    assert.equal(f.state.tab,'workroom');assert.equal(f.run('wr.view'),section);assert.equal(f.location.searchParams.get('tab'),'workroom');assert.equal(f.location.searchParams.get('section'),section);
    const restored=withWorkroom(fixture());restored.location.href=f.location.href;restored.context.requested={tab:restored.location.searchParams.get('tab'),section:restored.location.searchParams.get('section')};
    restored.run('selectWorkspaceView(requested.tab,requested.section);wrIdentity();syncWorkspaceLocation()');
    assert.equal(restored.state.tab,'workroom');assert.equal(restored.run('wr.view'),section);assert.equal(restored.location.searchParams.get('section'),section);
  }
});

test('all production tools reload to their own view and returning from another workspace retains the choice',()=>{
  for(const tool of ['publish','subtitles','sources']){
    const f=withWorkroom(fixture());f.location.search=new URLSearchParams({tab:'workroom',section:'tools',tool,teamId:'old-team',draftId:'old-draft'}).toString();
    f.run("selectWorkspaceView('workroom','tools');wrIdentity();syncWorkspaceLocation()");
    assert.equal(f.run('wr.view'),'tools');assert.equal(f.context.makerTools.view,tool);assert.equal(f.location.searchParams.get('tool'),tool);assert.equal(f.location.searchParams.has('teamId'),false);assert.equal(f.location.searchParams.has('draftId'),false);
    f.run("selectWorkspaceView('home');syncWorkspaceLocation()");assert.equal(f.location.searchParams.has('section'),false);assert.equal(f.location.searchParams.has('tool'),false);
    f.run("selectWorkspaceView('workroom');wrIdentity();syncWorkspaceLocation()");assert.equal(f.run('wr.view'),'tools');assert.equal(f.context.makerTools.view,tool);assert.equal(f.location.searchParams.get('section'),'tools');assert.equal(f.location.searchParams.get('tool'),tool);
  }
});

test('leaving tools removes a stale tool parameter while invalid workroom sections do not select another screen',()=>{
  const f=withWorkroom(fixture());f.location.search='?tab=workroom&section=tools&tool=subtitles';f.run("selectWorkspaceView('workroom','tools');wrIdentity();syncWorkspaceLocation()");
  f.run("selectWorkspaceView('workroom','trends');syncWorkspaceLocation()");assert.equal(f.location.searchParams.get('section'),'trends');assert.equal(f.location.searchParams.has('tool'),false);
  f.run("selectWorkspaceView('workroom','unknown');syncWorkspaceLocation()");assert.equal(f.run('wr.view'),'trends');assert.equal(f.location.searchParams.get('section'),'trends');assert.equal(f.state.tab,'workroom');
});

test('resize before the app state script loads does not break workspace initialization',()=>{
  const f=fixture();delete f.context.state;
  assert.doesNotThrow(()=>f.resize());
  f.context.state=f.state;f.state.tab='home';assert.doesNotThrow(()=>f.resize());
});

test('people remains available within the server member scope for every signed-in role',()=>{
  // 오프라인 한국어 교육 보관(12-12): 「아카데미 한국어 수업」과 「회사 안내」는 메뉴에서 빠진다(workspace-access.js WA_ARCHIVED_ENTRIES).
  for(const [role,count] of [['admin',3],['manager',0],['member',0],['viewer',0]]){
    const f=fixture(role);assert.deepEqual(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','social','members','research','students']);
    assert.equal(f.run('workspaceUtilityTabs().length'),count);
    f.run("selectWorkspaceView('members');syncWorkspaceLocation()");
    assert.equal(f.state.tab,'members');assert.equal(f.location.searchParams.get('tab'),'members');
  }
});

test('the shared posts screen opens only for admins and keeps its address',()=>{
  const admin=fixture('admin');
  admin.run("selectWorkspaceView('tips');syncWorkspaceLocation()");
  assert.equal(admin.state.tab,'tips');assert.equal(admin.location.searchParams.get('tab'),'tips');assert.equal(admin.location.searchParams.has('section'),false);
  assert.equal(admin.run("waViewAllowed('tips')"),true);
  for(const role of ['manager','member','viewer']){
    const f=fixture(role);f.run("selectWorkspaceView('tips')");
    assert.notEqual(f.state.tab,'tips');assert.equal(f.run("waViewAllowed('tips')"),false);
    assert.equal(Array.from(f.run('workspaceUtilityTabs().map(row=>row[0])')).includes('tips'),false);
  }
});

test('server computed admin access includes all company tabs',()=>{
  const f=fixture('admin');f.state.user.workspaceAccess=workspaceAccess({...f.state.user,active:true});
  assert.deepEqual(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','social','members','research','path','students','lectures']);
  assert.deepEqual(Array.from(f.run('workspaceUtilityTabs().map(row=>row[0])')),['admin','ops-health','settings']);
  // 보관한 탭도 열 수 있는 목록(이동 허용과 제목 찾기)에는 그대로 남는다.
  assert.deepEqual(Array.from(f.run('workspaceOpenableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','social','members','research','teaching','path','students','lectures']);
  assert.deepEqual(Array.from(f.run('workspaceUtilityTabsAll().map(row=>row[0])')),['handbook','admin','ops-health','settings']);
});

test('archived offline classroom leaves the menus but still opens from student care for staff who use classes',()=>{
  for(const role of ['admin','member']){
    const f=fixture(role);
    assert.equal(f.run("waEntryArchived('teaching')"),true);
    assert.equal(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')).includes('teaching'),false);
    assert.equal(f.run("waViewAllowed('teaching')"),true);
    f.run("selectWorkspaceView('students');selectWorkspaceView('teaching');syncWorkspaceLocation()");
    assert.equal(f.state.tab,'teaching');assert.equal(f.location.searchParams.get('tab'),'teaching');
  }
});

test('teaching has a canonical direct entry without leaking marketing filters into classroom links',()=>{
  const f=fixture('member');f.location.search='?tab=workroom&section=tools&tool=subtitles&draftId=old';
  f.run("selectWorkspaceView('teaching');syncWorkspaceLocation()");
  assert.equal(f.state.tab,'teaching');assert.equal(f.location.searchParams.get('tab'),'teaching');
  for(const key of ['section','tool','draftId'])assert.equal(f.location.searchParams.has(key),false);
  f.run("selectWorkspaceView('messenger');selectWorkspaceView('teaching');syncWorkspaceLocation()");
  assert.equal(f.location.searchParams.get('tab'),'teaching');
});

test('archived company guidance leaves the menus for every role but keeps its direct URL without a sidebar',()=>{
  const f=fixture('viewer');f.state.workspaceSidebarOpen=true;f.run("selectWorkspaceView('handbook');syncWorkspaceLocation()");
  assert.equal(f.state.tab,'handbook');assert.equal(f.state.workspaceSidebarOpen,false);assert.equal(f.location.searchParams.get('tab'),'handbook');assert.equal(f.location.searchParams.has('section'),false);
  assert.equal(f.run('workspacePrimaryView()'),'handbook');
  assert.equal(f.run('workspaceHasContextMenu()'),false);
  for(const role of ['admin','manager','member','viewer']){
    const crew=fixture(role);assert.equal(crew.run("workspaceUtilityTabs().some(row=>row[0]==='handbook')"),false);
    assert.ok(crew.run("workspaceUtilityTabsAll().some(row=>row[0]==='handbook')"));
    crew.run("selectWorkspaceView('handbook')");assert.equal(crew.state.tab,'handbook');
  }
});

test('navigation does not consume authentication links or share as viewer',()=>{
  const f=fixture('viewer');f.location.hash='launch=one-time-token';const before=f.location.href;
  f.run('syncWorkspaceLocation();shareWorkspaceView()');assert.equal(f.location.href,before);assert.equal(f.run('workspaceModule.share'),null);
  f.location.hash='view=studio';f.run("selectWorkspaceView('studio');syncWorkspaceLocation()");assert.equal(f.location.hash,'');assert.equal(f.location.searchParams.get('tab'),'content');
});

test('OAuth result cleanup preserves the channel-management destination for reload',async()=>{
  const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
  const initialize=appSource.slice(appSource.indexOf('async function initialize()'),appSource.indexOf('async function loadState()'));
  for(const outcome of ['connected=youtube','connectionError=temporary']){
    const f=fixture();f.location.search='?'+outcome;let section='';
    Object.assign(f.context,{socialWorkspaceSetView:value=>{section=value;},socialWorkspaceSection:()=>section,api:async()=>({user:f.state.user,csrfToken:'test-csrf'}),loadState:async()=>f.run('syncWorkspaceLocation()'),loadReport:async()=>{},reportTabs:()=>true,startPolling(){},notify(){},render(){if(['channels','collection','studio'].includes(f.state.tab))f.run('selectWorkspaceView(state.tab)');f.run('syncWorkspaceLocation()');}});
    f.run(initialize);await f.run('initialize()');
    assert.equal(f.state.tab,'social');assert.equal(f.run('socialWorkspaceSection()'),'accounts','수집 연결 뒤에는 SNS 계정 화면(옛 채널·수집)');
    assert.equal(f.location.searchParams.get('tab'),'social');assert.equal(f.location.searchParams.get('section'),'accounts');
    assert.equal(f.location.searchParams.has('connected'),false);assert.equal(f.location.searchParams.has('connectionError'),false);
  }
});

test('team normalization preserves a valid choice and falls back only to allowed active teams',()=>{
  const f=fixture();f.location.search='?demo=1';f.state.scope='team';f.state.teamId='from-link';
  f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'from-link','wait for state before rejecting a shared team');
  f.state.user.teamId='own';f.state.data={teams:[{id:'first'},{id:'own'},{id:'stopped',active:false}]};
  f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'own');
  f.state.teamId='first';f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'first');
  f.state.user.teamId=null;f.state.teamId='stopped';f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'first');
  f.state.user.role='member';f.state.user.teamId='own';f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'own');
  f.state.user.teamId=null;f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'');assert.equal(f.state.scope,'team');
  f.state.user.role='admin';f.state.data.teams=[];f.run('normalizeMarketingScope()');assert.equal(f.state.teamId,'');
  f.state.scope='all';f.state.teamId='legacy';assert.equal(f.run('marketingScope()'),'team');
  f.run("selectWorkspaceView('overview','summary')");assert.equal(f.state.scope,'all');assert.equal(f.state.teamId,'');
  f.run('selectWorkspaceView(null)');assert.equal(f.state.tab,'home');assert.equal(f.state.scope,'all','the home preserves the previous marketing scope for a return visit');
});

test('social sections use one canonical workspace entry and preserve legacy analytics routes',()=>{
  const f=fixture();let section='overview';
  f.context.socialWorkspaceSection=()=>section;f.context.socialWorkspaceSetView=value=>{if(['today','results','accounts','inbox','fix'].includes(value))section=value;};
  for(const view of ['today','results','accounts','inbox','fix']){f.context.socialSection=view;f.run("selectWorkspaceView('social',socialSection);syncWorkspaceLocation()");assert.equal(f.state.tab,'social');assert.equal(f.location.searchParams.get('tab'),'social');assert.equal(f.location.searchParams.get('section'),view);assert.equal(f.run('workspacePrimaryView()'),'social');}
  f.run("selectWorkspaceView('analysis')");assert.equal(f.state.tab,'social');assert.equal(section,'results','옛 성과 분석 주소는 SNS 성과로');
});


function pendingDocumentFixture(readyState='interactive',url='http://localhost:4191/messenger/'){
  const f=initialLoadFixture();let now=1000;
  f.context.Date={now:()=>now};f.frame.contentDocument={readyState,location:new URL(url)};
  return Object.assign(f,{advance(ms){now+=ms;},clock(){return now;},next(){const delay=f.timers.values().next().value.ms;now+=delay;f.tick();return delay;}});
}
test('a slow same-origin messenger module keeps its document while ready checks continue',async()=>{
  for(const state of ['loading','interactive']){
    const f=pendingDocumentFixture(state);f.run('startWorkspaceModuleLoading()');
    f.next();f.next();assert.equal(f.navigations(),0);assert.equal(f.posts.at(-1).type,'workspace:ready-check');assert.equal(f.run('workspaceModule.loadDelayed'),true);
    assert.equal(f.run('workspaceModule.loadStartedAt'),1000);
    await f.message({origin:f.location.origin,source:f.frame.contentWindow,data:{type:'messenger:ready'}});
    assert.equal(f.timers.size,0);assert.equal(f.navigations(),0);
  }
});
test('an unfinished messenger document cannot extend its loading grace beyond sixty seconds',()=>{
  const f=pendingDocumentFixture();f.run('startWorkspaceModuleLoading()');
  for(let check=0;check<4;check++){f.next();f.next();assert.equal(f.navigations(),0);}
  assert.equal(f.clock(),53000);assert.equal(f.next(),7000);assert.equal(f.navigations(),0);assert.equal(f.next(),1000);
  assert.equal(f.clock(),61000);assert.equal(f.navigations(),1);assert.equal(f.run('workspaceModule.loadStartedAt'),61000);
});
test('completed failures, about blank, foreign pages and inaccessible frames retain initial recovery',()=>{
  for(const [state,url,throws] of [['complete','http://localhost:4191/messenger/',false],['loading','about:blank',false],['loading','https://elsewhere.example/messenger/',false],['loading','http://localhost:4191/other',false],['loading','http://localhost:4191/messenger/',true]]){
    const f=pendingDocumentFixture(state,url);if(throws)Object.defineProperty(f.frame,'contentDocument',{get(){throw new Error('inaccessible document');}});
    f.run('startWorkspaceModuleLoading()');f.next();f.next();assert.equal(f.navigations(),1);
  }
});
test('hidden and online recovery do not restart the current document grace and stale callbacks stay cancelled',async()=>{
  const f=pendingDocumentFixture();f.context.navigator={onLine:true};f.run('startWorkspaceModuleLoading()');f.next();f.next();
  const stale=f.timers.values().next().value.callback;f.context.document.hidden=true;await f.documentEvent('visibilitychange');assert.equal(f.timers.size,0);
  f.advance(50000);f.context.document.hidden=false;await f.documentEvent('visibilitychange');stale();assert.equal(f.run('workspaceModule.loadStartedAt'),1000);
  f.next();f.next();assert.equal(f.navigations(),1);
});
test('logout during document grace cancels the delayed retry and clears its attempt time',async()=>{
  const f=pendingDocumentFixture();f.run('startWorkspaceModuleLoading()');f.next();f.next();const stale=f.timers.values().next().value.callback;
  f.state.user=null;f.run('resetWorkspaceModule()');stale();assert.equal(f.navigations(),0);assert.equal(f.timers.size,0);assert.equal(f.run('workspaceModule.loadStartedAt'),null);
});

test('old marketing entries open the SNS three screens; the demo address keeps the old graphs',()=>{
  const moved=[['marketing','','results'],['mine','','results'],['team','','results'],['all','','results'],['overview','','results'],['overview','channels','accounts'],['analysis','','results'],['history','','results'],['summary','','results'],['channels','','accounts'],['collection','','accounts']];
  for(const [view,section,expected] of moved){
    const f=fixture();let opened='';f.context.socialWorkspaceSetView=value=>{opened=value;};f.context.socialWorkspaceSection=()=>opened;
    f.context.view=view;f.context.section=section;f.run('selectWorkspaceView(view,section)');
    assert.equal(f.state.tab,'social',view);assert.equal(opened,expected,view+' '+section);
  }
  const plan=fixture();plan.run("selectWorkspaceView('content','examples');syncWorkspaceLocation()");assert.equal(plan.state.tab,'content');assert.equal(plan.location.searchParams.get('section'),'examples','기획 화면은 메뉴에서만 빠지고 바로 여는 길은 남는다');
  const demo=fixture();demo.location.search='?demo=1';demo.run("selectWorkspaceView('team')");assert.equal(demo.state.tab,'overview');assert.equal(demo.run('marketingScope()'),'team');
  const menu=fixture();menu.state.tab='social';menu.context.socialWorkspaceSection=()=>'today';const html=menu.run('workspaceInlineSubnav()');
  assert.match(html,/data-view="today"/);assert.match(html,/data-view="results"/);assert.match(html,/data-view="accounts"/);
  assert.doesNotMatch(html,/data-view="(compose|calendar|queue|bulk|inbox|settings|overview)"|내 현황|팀 현황|전체 현황|콘텐츠 기획|채널·수집/);
  menu.state.tab='workroom';assert.match(menu.run('workspaceToolsDrawer()'),/data-action="tab" data-tab="social"/,'the SNS workspace remains reachable from Tools after the persistent side menu is removed');
});


test('assigned company features filter navigation and reject deep links; concurrent work can be narrowed',()=>{
  const f=fixture('member');
  f.state.user.workspaceAccess=workspaceAccess({role:'member',active:true,workspaceProfile:{memberships:[{company:'SHIFT',role:'instructor'},{company:'PULSE',role:'producer'}],duties:[],revision:1}});
  f.state.data={workspaceCatalog:{companies:WORKSPACE_COMPANIES,duties:WORKSPACE_DUTIES}};
  assert.deepEqual(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','members','research','lectures']);
  f.run("selectWorkspaceView('teaching')");assert.equal(f.state.tab,'home');
  f.run("selectWorkspaceView('social')");assert.equal(f.state.tab,'home');
  f.run("selectWorkspaceView('lectures')");assert.equal(f.state.tab,'lectures');
  f.run("wa.company='SHIFT'");assert.deepEqual(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','members','lectures']);
  f.run("wa.company='PULSE'");assert.deepEqual(Array.from(f.run('workspaceAvailableTabs().map(row=>row[0])')),['home','crm','messenger','workroom','members','research']);
  f.run("selectWorkspaceView('lectures')");assert.equal(f.state.tab,'lectures');assert.equal(f.run('wa.company'),'all');
});

test('a concurrent company source link opens its requested workroom section even when another section is already allowed',()=>{
  const f=withWorkroom(fixture('member'));
  f.state.user.workspaceAccess=workspaceAccess({role:'member',active:true,workspaceProfile:{memberships:[{company:'SHIFT',role:'instructor'},{company:'PULSE',role:'producer'}],duties:['pages'],revision:1}});
  f.state.data={workspaceCatalog:{companies:WORKSPACE_COMPANIES,duties:WORKSPACE_DUTIES}};
  f.run("wa.userId=state.user.id;wa.company='SHIFT';wrIdentity();selectWorkspaceView('workroom','clients');waNormalizeView();syncWorkspaceLocation()");
  assert.equal(f.state.tab,'workroom');assert.equal(f.run('wa.company'),'all');assert.equal(f.run('wr.view'),'clients');
  assert.equal(f.location.searchParams.get('section'),'clients');
  f.state.user.workspaceAccess=workspaceAccess({role:'member',active:true,workspaceProfile:{memberships:[{company:'SHIFT',role:'instructor'}],duties:['pages'],revision:2}});
  f.run("wa.company='SHIFT';selectWorkspaceView('workroom','clients');waNormalizeView()");
  assert.notEqual(f.run('wr.view'),'clients');assert.equal(f.run("waFeature('clients')"),false);
});

test('skipping production in one company does not suppress its first load after switching to PULSE',async()=>{
  const f=withWorkroom(fixture('member')),calls=[];
  f.state.user.workspaceAccess=workspaceAccess({role:'member',active:true,workspaceProfile:{memberships:[{company:'SHIFT',role:'instructor'},{company:'PULSE',role:'producer'}],duties:['pages'],revision:1}});
  f.state.data={workspaceCatalog:{companies:WORKSPACE_COMPANIES,duties:WORKSPACE_DUTIES}};f.state.tab='workroom';
  Object.assign(f.context,{api:async path=>{calls.push(path);return path==='/api/workroom-guide'?{series:[]}:{drafts:[]};},renderBackground(){}});
  f.run("wa.userId=state.user.id;wa.company='SHIFT';wrEnsureDaily=()=>{};ensureWorkroom()");
  assert.deepEqual(calls,[]);assert.equal(f.run('wr.attempted'),false);
  f.run("wa.company='PULSE';ensureWorkroom()");await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['/api/workroom-guide','/api/content-workspace']);
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(wr.content)')),{drafts:[]});assert.equal(f.run('wr.loading'),false);
});

test('a successful lecture save supersedes a still pending initial list without accepting its stale response',async()=>{
  const f=accessFormFixture(),pending=[];
  f.state.user={id:'tester',role:'member'};
  f.handle((path,input)=>input?Promise.resolve({id:'created',revision:1}):new Promise(resolve=>pending.push(resolve)));
  f.run("wa.userId='tester';wa.workKey='tester:SHIFT'");const first=f.run('waLoadWork()');
  await f.submit('wa-work',{title:'새 강의',date:'2026-12-01',note:'준비',status:'open'},{company:'SHIFT',id:'',revision:'0'});
  const row={id:'created',title:'새 강의',revision:1};
  if(pending[1])pending[1]({items:[row]});
  pending[0]({items:[]});await first;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.length,2,'saving must request a fresh list even while the previous GET is pending');
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(wa.work.items)')),[row]);assert.equal(f.run('wa.workLoading'),false);
});

test('an invitation can be inspected again after a transient failure without accepting a revoked code',async()=>{
  const f=accessFormFixture(),submit={disabled:true},name={value:''},host={innerHTML:'',textContent:'',setAttribute(key,value){this[key]=value;}};
  f.nodes.set('wa-invite-summary',host);f.nodes.set('auth-form',{querySelector:selector=>selector==='[type="submit"]'?submit:selector==='[name="name"]'?name:null});
  Object.assign(f.state,{authMode:'join',authToken:'synthetic-invitation-token-1234567890'});let attempts=0;
  f.handle(()=>{if(++attempts===1)throw Object.assign(new Error('일시적인 연결 오류'),{status:503});return {name:'검증 직원',memberships:[{company:'SHIFT',role:'instructor'}]};});
  await f.run('waInspectInvite()');assert.equal(submit.disabled,true);assert.match(host.innerHTML,/data-action="wa-invite-retry"/);
  await f.click('wa-invite-retry');assert.equal(attempts,2);assert.equal(submit.disabled,false);assert.equal(name.value,'검증 직원');assert.equal(f.run('wa.inviteError'),'');
  f.handle(()=>{throw Object.assign(new Error('취소된 초대'),{status:403});});
  await f.click('wa-invite-retry');assert.equal(submit.disabled,true);assert.equal(f.run('wa.invite'),null);assert.match(host.innerHTML,/취소된 초대/);
});

test('a new work form retains its request identity across an ambiguous save retry',async()=>{
  const f=accessFormFixture();let html='',posts=0;
  f.context.modal=(_title,_description,body)=>{html=body;};f.run('waWorkModal()');
  const requestId=html.match(/data-request-id="([^"]+)"/)?.[1];assert.match(requestId||'',/^[0-9a-f-]{36}$/i);
  f.handle((_path,input)=>{if(!input)return {items:[]};if(++posts===1)throw new Error('응답 연결 끊김');return {item:{id:'created',revision:1}};});
  const form=await f.submit('wa-work',{title:'검증 강의',note:'준비',date:'2026-12-01',status:'open'},{company:'SHIFT',id:'',revision:'0',requestId});
  assert.equal(form.submit.disabled,false);assert.match(form.error.textContent,/연결 끊김/);
  await f.resubmit(form);
  const submissions=f.calls.filter(row=>row.input);assert.equal(submissions.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(submissions[0].input)),JSON.parse(JSON.stringify(submissions[1].input)));
  assert.equal(submissions[1].input.requestId,requestId);assert.equal(submissions[1].input.revision,0);
  f.run('waWorkModal()');assert.notEqual(html.match(/data-request-id="([^"]+)"/)?.[1],requestId);
});

test('a late save from a previous account cannot close or reset the current account work form',async()=>{
  const f=accessFormFixture({realApi:true});let resolveSave,closed=0;
  f.state.user={id:'first',role:'member'};f.context.closeModal=()=>closed++;
  f.handle((_path,input)=>input?new Promise(resolve=>{resolveSave=resolve;}):{items:[]});
  await f.submit('wa-work',{title:'이전 계정 강의',status:'open'},{company:'SHIFT',id:'',revision:'0'});
  f.state.user={id:'second',role:'member'};f.run("wa.userId='second';wa.workKey='second:SHIFT';wa.request=20;wa.workLoading=true");
  resolveSave({item:{id:'first-record'}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(closed,0,'the previous account response must not close a current modal');
  assert.equal(f.run('wa.request'),20);assert.equal(f.run('wa.workLoading'),true);assert.deepEqual(f.notifications,[]);
  assert.equal(f.calls.length,1);
});

test('a save finishing after its form was dismissed does not close a later dialog',async()=>{
  const f=accessFormFixture({realApi:true});let resolveSave,closed=0;
  f.state.user={id:'tester',role:'member'};f.context.closeModal=()=>closed++;
  f.handle((_path,input)=>input?new Promise(resolve=>{resolveSave=resolve;}):{items:[]});
  const first=await f.submit('wa-work',{title:'첫 강의',status:'open'},{company:'SHIFT',id:'',revision:'0'});
  first.form.isConnected=false;resolveSave({item:{id:'created'}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(closed,0,'a detached form must not close a replacement dialog');
});

// ── 판 129 최종 검수(ws-overhaul-rel129) 화면 회귀 시험: GC2 · GC3 · GC4 · GC7 · GC8 · GC9 · GD1 · GC11~GC16 · GB8 ──
const rel129Source=name=>readFileSync(new URL('./public/'+name,import.meta.url),'utf8');
// 함수 하나를 원문에서 잘라 낸다(중괄호 짝 세기, 문자열 안 중괄호는 이 시험의 대상 함수에 없다).
function rel129Fn(src,name){
  const start=src.search(new RegExp('(?:async )?function '+name+'\\('));
  assert.ok(start>=0,name+' 함수가 있어야 한다');
  const open=src.slice(start).search(/\)\s*\{/);let depth=0,i=src.indexOf('{',start+open);
  for(;i<src.length;i++){if(src[i]==='{')depth++;else if(src[i]==='}'&&--depth===0)break;}
  return src.slice(start,i+1);
}
test('GC2: 사무실 깊은 링크로 다른 상담을 열면 쓰던 답과 옮긴 초안을 비운다',()=>{
  const src=rel129Source('path-cases.js');
  // 초안을 버릴지 묻는 확인(검수 GA2·GA9)에 「이동」으로 답한 경우다.
  const ctx=vm.createContext({location:{search:'?caseId=22222222-2222-4222-8222-222222222222'},URLSearchParams,PATH_CASE_UUID:/^[0-9a-f-]{36}$/,confirm:()=>true});
  vm.runInContext(`var pathCaseState={selected:'11111111-1111-4111-8111-111111111111',detail:{id:'a'},reply:'A 학생에게 쓰던 답',replyStudent:'A translation',notes:{x:'메모'},newTask:'할 일',erasure:{id:'a'},folds:{a:true},picking:true,lastTarget:'',scope:'open',kind:'urgent',data:{items:[{id:'22222222-2222-4222-8222-222222222222',status:'new'}]}};${rel129Fn(src,'pathCaseHasDraft')}${rel129Fn(src,'pathCaseSelect')}${rel129Fn(src,'pathCaseTarget')}`,ctx);
  assert.equal(vm.runInContext('pathCaseTarget()',ctx),true);
  const s=vm.runInContext('pathCaseState',ctx);
  assert.equal(s.selected,'22222222-2222-4222-8222-222222222222');
  assert.equal(s.reply,'');assert.equal(s.replyStudent,'');assert.equal(s.detail,null);assert.equal(s.newTask,'');
  assert.match(src,/pathCaseSelect\(id\);await pathCaseOpen\(id\)/,'목록에서 고를 때도 같은 선택 함수를 거친다');
});
test('GC3: 작업실 「내 글감」도 홈과 같은 지연 로더로 스크립트와 CSS를 불러온다',()=>{
  const home=rel129Source('marin-home.js'),room=rel129Source('workroom.js');
  assert.match(room,/wr\.view==='stories'\?\(typeof staffStoriesHomeHtml==='function'\?staffStoriesHomeHtml\(\)/);
  const ctx=vm.createContext({state:{user:{id:'u'},tab:'workroom'},wr:{view:'stories'}});
  vm.runInContext(rel129Fn(home,'staffStoriesScreenActive'),ctx);
  assert.equal(vm.runInContext('staffStoriesScreenActive()',ctx),true);
  ctx.wr.view='desk';assert.equal(vm.runInContext('staffStoriesScreenActive()',ctx),false);
  assert.match(rel129Fn(home,'getStaffStoriesPlaceholder'),/staffStoriesScreenActive\(\)/);
  assert.match(rel129Fn(home,'retryStaffStoriesAssets'),/staffStoriesScreenActive\(\)/);
});
test('GC4: CRM 수강생 섹션에서 다른 섹션 · 바로가기 · 상위 탭으로 떠날 때도 미저장 확인을 건다',()=>{
  const src=rel129Source('students.js');
  const ctx=vm.createContext({state:{tab:'crm'},crmHubState:{section:'students'}});
  vm.runInContext(rel129Fn(src,'studentsInCrmSection')+rel129Fn(src,'studentsLeaveTarget'),ctx);
  const ev=attrs=>({target:{closest:sel=>{for(const [key,node] of Object.entries(attrs))if(sel.includes(key))return node;return null;}}});
  const leave=attrs=>vm.runInContext('studentsLeaveTarget',ctx)(ev(attrs));
  assert.ok(leave({'data-crm-section':{dataset:{crmSection:'customers'}}}),'다른 CRM 섹션');
  assert.equal(leave({'data-crm-section':{dataset:{crmSection:'students'}}}),null,'같은 섹션은 떠나는 게 아니다');
  assert.ok(leave({'data-crm-jump':{dataset:{}}}),'CRM 안 바로가기');
  assert.ok(leave({'data-action="tab"':{dataset:{tab:'home'}}}),'다른 상위 탭');
  assert.equal(leave({'data-action="tab"':{dataset:{tab:'crm'}}}),null,'CRM 탭을 다시 누르면 섹션은 그대로다');
  ctx.state.tab='home';
  assert.equal(leave({'data-crm-section':{dataset:{crmSection:'customers'}}}),null);
  assert.match(src,/state\.tab==='students'\|\|studentsInCrmSection\(\)\)\|\|!students\.card/);
});
test('GC7: 다른 문의를 고르거나 문의 화면을 떠나면 마지막 깊은 링크 기억을 지운다',()=>{
  const src=rel129Source('website-inquiries.js');
  const url={value:'https://w.example/?tab=crm&section=inquiries&inquiryId=A'};
  const ctx=vm.createContext({URL,history:{state:null,replaceState(_s,_t,next){url.value='https://w.example'+next;}},location:{get href(){return url.value;}}});
  vm.runInContext(`var websiteInquiryState={lastTarget:'A',selected:'A',data:{items:[{id:'A'},{id:'B'}]},erasure:null,eraseError:null};${rel129Fn(src,'wiForgetTargetUrl')}${rel129Fn(src,'wiSelect')}`,ctx);
  vm.runInContext('wiSelect("A")',ctx);
  assert.equal(vm.runInContext('websiteInquiryState.lastTarget',ctx),'A','같은 문의는 기억을 지킨다');
  vm.runInContext('wiSelect("B")',ctx);
  assert.equal(vm.runInContext('websiteInquiryState.lastTarget',ctx),'');
  assert.ok(!url.value.includes('inquiryId'),'주소의 inquiryId도 지운다');
  assert.match(rel129Fn(src,'websiteInquiriesEnsure'),/!wiActive\(\)\)\{s\.lastTarget='';return;\}/);
});
test('GC8: CRM 긴급 대기는 서버 우선순위(0 · 1 · 2)를 그대로 써서 신규 문의가 검토 중 문의보다 앞선다',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(rel129Fn(rel129Source('marin-home.js'),'wsRankOf'),ctx);
  const rank=vm.runInContext('wsRankOf',ctx);
  assert.equal(rank({kind:'crm',crm:{priority:0}},'2026-12-07'),0);
  assert.equal(rank({kind:'crm',crm:{priority:1}},'2026-12-07'),1);
  assert.equal(rank({kind:'crm',crm:{priority:2}},'2026-12-07'),2);
  assert.equal(rank({kind:'crm',crm:{}},'2026-12-07'),1);
});
test('GC9: 「3일 뒤 알림」 뒤에는 진행 중 조회가 있어도 강제로 다시 읽고 늦게 온 옛 응답은 버린다',async()=>{
  const home=rel129Source('marin-home.js');
  assert.match(home,/workspaceTurn\.crm\.at=0;return wsLoadCrmUrgent\(\{force:true\}\);/);
  const pending=[];
  const ctx=vm.createContext({state:{user:{id:'u'}},workspaceTurn:{crm:{loading:false,request:0,data:null,status:'',at:0}},wsTurnIdentity(){},wsCan:()=>true,workspaceTurnPaint(){},
    api:()=>new Promise(resolve=>pending.push(resolve)),Date});
  vm.runInContext(rel129Fn(home,'wsLoadCrmUrgent'),ctx);
  const first=vm.runInContext('wsLoadCrmUrgent()',ctx);
  await vm.runInContext('wsLoadCrmUrgent()',ctx);
  assert.equal(pending.length,1,'force가 없으면 진행 중 조회에 겹치지 않는다');
  const second=vm.runInContext('wsLoadCrmUrgent({force:true})',ctx);
  assert.equal(pending.length,2,'force면 새 조회를 바로 보낸다');
  pending[1]({items:[{id:'new'}]});await second;
  pending[0]({items:[{id:'old-1'},{id:'old-2'}]});await first;
  assert.deepEqual(ctx.workspaceTurn.crm.data.items.map(row=>row.id),['new']);
  assert.equal(ctx.workspaceTurn.crm.loading,false);
});
test('GD1 · GD2: 검색 결과를 다시 그려도 초점을 같은 결과에 돌려주고 키보드 초점은 마우스 올림과 다르게 보인다',()=>{
  const src=rel129Source('workspace-command.js'),css=rel129Source('workspace-command.css');
  const body=rel129Fn(src,'wscmdRenderResults');
  assert.ok(body.indexOf('focusKey')<body.indexOf('host.innerHTML'),'그리기 전에 초점 칸을 기억한다');
  assert.match(body,/items\.find\(node => wscmdItemKey\(node\) === focusKey\)/);
  assert.match(body,/again\.focus\(\{ preventScroll: true \}\)/);
  const ctx=vm.createContext({});vm.runInContext(rel129Fn(src,'wscmdItemKey'),ctx);
  assert.equal(vm.runInContext('wscmdItemKey',ctx)({dataset:{wscmdHref:'/?tab=crm'}}),'href:/?tab=crm');
  assert.match(css,/\.wscmd-item:focus-visible\{[^}]*outline:2px solid/);
  assert.doesNotMatch(css,/\.wscmd-item:hover,\.wscmd-item:focus-visible/);
});
test('GB8 · GC11~GC16: 새 통합 탭에서도 자동 갱신과 새로고침이 돌고 숨긴 가이드 탭은 키보드 목록에서 빠진다',()=>{
  assert.match(rel129Source('collected.js'),/visibilityState==='visible'&&collectedViewActive\(\)&&collectedAllowed\(\)/);
  assert.match(rel129Source('rsi-health.js'),/visibilityState==='visible'&&rsiHealthViewActive\(\)&&rsiHealthAllowed\(\)/);
  assert.match(rel129Source('tip-shares.js'),/visibilityState==='visible'&&tipSharesViewActive\(\)&&tipSharesAllowed\(\)/);
  const ops=rel129Source('ops-research.js');
  assert.match(ops,/sec === 'automation' && typeof ahLoad === 'function'\) void ahLoad\(\{ force: true \}\)/);
  assert.match(ops,/Date\.now\(\) - \(opsResearchState\.summaryAt \|\| 0\) >= OPSR_SUMMARY_STALE_MS/);
  assert.match(ops,/card\?\.status === 'off'/);
  const wfb=rel129Source('workflow-board.js');
  const ctx=vm.createContext({state:{tab:'ops-health'}});
  vm.runInContext(wfb.match(/const WORKFLOW_BOARD_TABS=.*;/)[0]+rel129Fn(wfb,'wfbHostHidesGuide')+rel129Fn(wfb,'wfbVisibleTabs'),ctx);
  assert.ok(!vm.runInContext('wfbVisibleTabs().map(([id])=>id)',ctx).includes('guide'));
  ctx.state.tab='workflow-board';
  assert.ok(vm.runInContext('wfbVisibleTabs().map(([id])=>id)',ctx).includes('guide'));
  assert.match(wfb,/const ids=wfbVisibleTabs\(\)\.map/);
});

test('오프라인 한국어 교육 보관(12-12): 명령창은 회사 안내 갈래와 결과를 빼고, 보관을 풀면 돌아온다',()=>{
  const src=rel129Source('workspace-command.js');
  for(const archived of [true,false]){
    const shown=[],host={innerHTML:'',contains:()=>false,querySelectorAll:()=>[]};
    const ctx=vm.createContext({
      waEntryArchived:id=>archived&&id==='handbook',modal:(title,sub,html)=>shown.push({title,sub,html}),escape:value=>String(value),
      document:{activeElement:null,addEventListener(){},querySelector:sel=>sel.includes('data-wscmd-results')?host:null},clearTimeout(){},setTimeout(){},
    });
    vm.runInContext(src,ctx);vm.runInContext('openWorkspaceCommand()',ctx);
    assert.equal(/data-wscmd-kind="guide"/.test(shown[0].html),!archived,'회사 안내 갈래 단추');
    assert.equal(shown[0].sub.includes('회사 안내'),!archived,'창 머리 안내 글');
    vm.runInContext("wscmdState.query='안내';wscmdState.serverItems=[{kind:'guide',title:'크루 핸드북',href:'/?tab=handbook'},{kind:'member',title:'검증 동료',href:'/?tab=members'}];wscmdRenderResults()",ctx);
    assert.equal(host.innerHTML.includes('크루 핸드북'),!archived,'서버가 돌려준 회사 안내 결과');assert.ok(host.innerHTML.includes('검증 동료'));
    vm.runInContext("wscmdState.serverItems=[{kind:'guide',title:'크루 핸드북',href:'/?tab=handbook'}];wscmdRenderResults()",ctx);
    assert.equal(/일치하는 고객, 프로젝트, 문의, 동료 기록이 없어요/.test(host.innerHTML),archived,'회사 안내뿐이면 결과 없음으로 보인다');
  }
});

// ── 판 129 최종 검수(ws-overhaul-rel129) GB7·GA1·GA2 / GC1·GC5·GC6·GC10 회귀 시험 ──
function legacyLoaderSandbox(){
  const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
  const start=appSource.indexOf("let legacyReportAssetsPromise=null");
  const end=appSource.indexOf('function selectRequestedView()');
  assert.ok(start>0&&end>start);
  const nodes=[];
  const element=tag=>{const node={tag,dataset:{},listeners:{},addEventListener(type,fn){(this.listeners[type]||=[]).push(fn);},remove(){const at=nodes.indexOf(node);if(at>=0)nodes.splice(at,1);node.removed=true;}};return node;};
  const template={content:{querySelectorAll:selector=>selector.startsWith('link')?[{getAttribute:()=>'/growth-home.css'}]:[{getAttribute:()=>'/growth-home.js'}]}};
  const document={
    getElementById:key=>key==='legacy-report-assets'?template:null,
    createElement:element,
    querySelector:selector=>nodes.find(node=>(node.tag==='link'&&selector.startsWith('link')&&selector.includes(`"${node.href}"`))||(node.tag==='script'&&selector.startsWith('script')&&selector.includes(`"${node.src}"`)))||null,
    head:{appendChild:node=>nodes.push(node)},
    body:{appendChild:node=>nodes.push(node)},
  };
  const context=vm.createContext({document,CSS:{escape:value=>value},setTimeout:()=>0,clearTimeout(){},Promise,globalThis:null});
  context.globalThis=context;
  vm.runInContext(appSource.slice(start,end)+';globalThis.__state=()=>legacyReportAssetsState;',context);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  return {context,nodes,tick,link:()=>nodes.find(node=>node.tag==='link'),script:()=>nodes.find(node=>node.tag==='script')};
}

test('GA2·GB7: lazy report CSS failures are tracked and retried, and readiness needs every lazy screen function',async()=>{
  const s=legacyLoaderSandbox();
  const first=s.context.ensureLegacyReportAssets();
  await s.tick();
  s.script().onload();
  await s.tick();
  s.link().onerror();
  assert.equal(await first,false,'a failed stylesheet fails the bundle');
  assert.equal(s.context.__state(),'failed');
  assert.equal(s.link(),undefined,'the failed <link> is removed so a retry fetches it again');
  // 성장 홈 하나만 있고 다른 지연 화면 함수가 없으면 아직 준비되지 않았다
  s.context.growthHomeSection=()=>'';
  const retry=s.context.ensureLegacyReportAssets({force:true});
  await s.tick();
  assert.ok(s.link(),'retry re-creates the stylesheet link');
  s.link().onload();
  assert.equal(await retry,false,'growthHomeSection alone is not enough');
  for(const name of ['growthHistoryPage','teamTrendsSection','comparisonChartsSection','weeklySummaryPanel','publicationFlowPanel'])s.context[name]=()=>'';
  assert.equal(await s.context.ensureLegacyReportAssets({force:true}),true);
  assert.equal(s.context.legacyReportAssetsLoaded(),true);
  const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
  assert.match(appSource,/isMarketingWorkspace\(\)&&!legacyReportAssetsLoaded\(\)/,'render waits for the loader state, not just growthHomeSection');
});

function organizationSandbox({user,members,onApi}){
  const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const listeners={},modals=[],notices=[],apiCalls=[];
  const context=vm.createContext({
    console,Date,Intl,URL,URLSearchParams,Map,Set,Promise,JSON,structuredClone,
    setTimeout:()=>1,clearTimeout(){},requestAnimationFrame(fn){fn();},queueMicrotask(fn){Promise.resolve().then(fn);},
    escape:esc,icon:name=>`<svg data-icon="${name}"></svg>`,
    button:(label,action,_icon='',cls='',attrs='')=>`<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${esc(label)}</button>`,
    roleLabel:role=>role,isAdmin:()=>context.state.user?.role==='admin',isViewer:()=>false,canManageTeam:()=>['admin','manager'].includes(context.state.user?.role),
    companyAuthSnapshot:()=>({userId:context.state.user?.id||null}),companyAuthCurrent:snap=>snap?.userId===context.state.user?.id,companyAuthChanged:()=>Object.assign(new Error('changed'),{code:'SESSION_CHANGED'}),
    waFeature:()=>true,waViewAllowed:()=>true,waMembershipText:()=>'',waFields:()=>'',waMemberModal:()=>{},
    selectWorkspaceView(){},render(){},notify:msg=>notices.push(msg),
    modal:(title,subtitle,body)=>{context.state.modalRequest++;modals.push({title,subtitle,body});},closeModal(){},loadState:async()=>{},
    api:async(path,body)=>{apiCalls.push({path,body});return onApi?onApi(path,body):{};},
    location:new URL('http://localhost/?tab=members'),history:{replaceState(){}},window:{scrollX:0,scrollY:0,scrollTo(){},addEventListener(){}},
    overlay:{querySelector:()=>null,children:[]},
    document:{activeElement:null,visibilityState:'visible',body:{classList:{toggle(){}}},documentElement:{style:{setProperty(){},removeProperty(){}},dataset:{}},addEventListener(type,fn){(listeners[type]||=[]).push(fn);},getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]},
    state:{user,tab:'members',modalRequest:0,data:{members,teams:[{id:'t1',name:'운영팀',active:true}]}},
  });
  vm.runInContext(readFileSync(new URL('./public/member-organization.js',import.meta.url),'utf8'),context);
  return {context,listeners,modals,notices,apiCalls};
}
const orgMembers=()=>[
  {id:'mgr-1',name:'팀장',role:'manager',active:true,teamId:'t1',organization:{brands:['PULSE']}},
  {id:'staff-2',name:'김민수',role:'member',active:true,teamId:'t1',organization:{brands:['PULSE']},absence:{active:true,backupUserId:'staff-3',backupName:'박대리',handoffId:'h-visible',counts:{projects:1}}},
  {id:'staff-3',name:'박대리',role:'member',active:true,teamId:'t1',organization:{brands:['PULSE']}},
];

test('GC6·GC5·GC10: a same-team manager gets the handoff tab, both restore and release, and the detailed absence reason',async()=>{
  const o=organizationSandbox({user:{id:'mgr-1',name:'팀장',role:'manager',teamId:'t1'},members:orgMembers(),onApi:path=>path.endsWith('/workload')?{canHandoff:true,absence:{active:true,handoffId:'h-visible',reason:'연차 휴가',backupUserName:'박대리',counts:{projects:1}}}:{}});
  vm.runInContext('organizationDetail("staff-2",{tab:"handoff"})',o.context);
  const body=o.modals.at(-1).body;
  assert.match(body,/data-tab="handoff"/,'same-team manager sees the handoff tab');
  assert.match(body,/복귀 완료 및 담당 일괄 원복/);
  assert.match(body,/부재 상태만 해제 \(담당 유지\)/,'release-only is offered for active accounts too');
  assert.ok(o.apiCalls.some(call=>call.path==='/api/members/staff-2/workload'),'opening the handoff tab loads the detailed workload');
  await new Promise(resolve=>setImmediate(resolve));
  const member=vm.runInContext('state.data.members.find(row=>row.id==="staff-2")',o.context);
  o.context.__member=member;
  assert.match(vm.runInContext('organizationHandoffHtml(__member)',o.context),/<dd>연차 휴가<\/dd>/);
  // 다른 팀 매니저에게는 인계 탭이 없다
  const other=organizationSandbox({user:{id:'mgr-x',name:'다른 팀장',role:'manager',teamId:'t2'},members:orgMembers()});
  vm.runInContext('organizationDetail("staff-2",{tab:"handoff"})',other.context);
  assert.doesNotMatch(other.modals.at(-1).body,/data-tab="handoff"/);
});

test('GC1: restore and release send the handoff id that is on screen',async()=>{
  const o=organizationSandbox({user:{id:'admin-1',name:'대표',role:'admin',teamId:'t1'},members:orgMembers(),onApi:()=>({ok:true,restoredTotal:1})});
  for(const action of ['handoff-restore','handoff-release-only']){
    const target={dataset:{orgAction:action,id:'staff-2',handoffId:'h-visible'},disabled:false,isConnected:true,closest:selector=>selector.includes('data-org-action')?target:null,getBoundingClientRect:()=>({})};
    for(const fn of o.listeners.click||[])await fn({target,preventDefault(){},detail:0});
  }
  const restores=o.apiCalls.filter(call=>call.path==='/api/members/staff-2/handoff/restore');
  assert.equal(restores.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(restores[0].body)),{handoffId:'h-visible'});
  assert.deepEqual(JSON.parse(JSON.stringify(restores[1].body)),{handoffId:'h-visible',releaseAbsenceOnly:true});
});

// ── 판 129 2차 검수(ws-overhaul-rel129-r2) GA2·GA9 · GA3 · GA10 회귀 시험 ──
test('GA2·GA9: 바깥 링크로 다른 상담을 열 때 쓰던 답 · 번역 초안이 있으면 먼저 묻고, 취소하면 그대로 둔다',()=>{
  const src=rel129Source('path-cases.js');
  const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
  const make=({reply='',replyStudent='',answer})=>{
    const asked=[];
    const location={href:'http://localhost/?tab=crm&section=path&caseId='+B,get search(){return new URL(this.href).search;}};
    const history={state:null,replaceState(_state,_title,url){location.href=new URL(url,location.href).href;}};
    const ctx=vm.createContext({location,history,URL,URLSearchParams,PATH_CASE_UUID:/^[0-9a-f-]{36}$/,confirm:message=>{asked.push(message);return answer;}});
    vm.runInContext(`var pathCaseState={selected:'${A}',detail:{id:'${A}'},reply:${JSON.stringify(reply)},replyStudent:${JSON.stringify(replyStudent)},notes:{},newTask:'',erasure:null,folds:{},picking:false,lastTarget:'',scope:'open',kind:'urgent',data:{items:[{id:'${B}',status:'closed'}]}};${rel129Fn(src,'pathCaseHasDraft')}${rel129Fn(src,'pathCaseForgetTargetUrl')}${rel129Fn(src,'pathCaseSelect')}${rel129Fn(src,'pathCaseTarget')}`,ctx);
    return {ctx,asked,location,run:code=>vm.runInContext(code,ctx)};
  };
  // 취소: 이동을 멈추고 지금 상담 · 초안 · 거르기를 그대로 둔다
  const keep=make({reply:'A 학생에게 쓰던 답',answer:false});
  assert.equal(keep.run('pathCaseTarget()'),false);
  assert.deepEqual(keep.asked,['작성 중인 답변이나 번역 초안이 있어요. 저장하지 않고 다른 상담으로 이동할까요?']);
  assert.equal(keep.run('pathCaseState.selected'),A);
  assert.equal(keep.run('pathCaseState.reply'),'A 학생에게 쓰던 답');
  assert.equal(keep.run('pathCaseState.scope'),'open');assert.equal(keep.run('pathCaseState.kind'),'urgent');
  assert.equal(keep.run('pathCaseTarget()'),false,'같은 링크로 되풀이해 묻지 않는다');
  assert.equal(keep.asked.length,1);
  // 번역 초안만 있어도 묻고, 확인하면 깨끗이 비우고 옮긴다
  const go=make({replyStudent:'translated draft',answer:true});
  assert.equal(go.run('pathCaseTarget()'),true);
  assert.equal(go.asked.length,1);
  assert.equal(go.run('pathCaseState.selected'),B);
  assert.equal(go.run('pathCaseState.reply'),'');assert.equal(go.run('pathCaseState.replyStudent'),'');
  assert.equal(go.run('pathCaseState.scope'),'all');
  // 초안이 없으면 묻지 않는다
  const quiet=make({reply:'   ',answer:false});
  assert.equal(quiet.run('pathCaseTarget()'),true);
  assert.equal(quiet.asked.length,0);
  // 목록에서 고를 때도 번역 초안까지 같은 기준으로 본다
  assert.match(src,/if\(pathCaseHasDraft\(\)&&!confirm\('쓰던 답을 버릴까요\?'\)\)return;pathCaseSelect\(id\)/);
});

test('GA3: 복귀 요청 중 상세 응답이 와서 다시 그려도 버튼 잠금과 초점이 유지되고, 실패하면 새 버튼이 풀린다',async()=>{
  let resolveRestore,rejectRestore;
  const o=organizationSandbox({user:{id:'admin-1',name:'대표',role:'admin',teamId:'t1'},members:orgMembers(),onApi:path=>path.endsWith('/handoff/restore')?new Promise((resolve,reject)=>{resolveRestore=resolve;rejectRestore=reject;}):{canHandoff:true,absence:{active:true,handoffId:'h-visible',reason:'연차',counts:{projects:1}}}});
  // 다시 그려지는 칸(slot)을 흉내 낸다: innerHTML을 받을 때마다 새 버튼 노드를 만든다.
  const makeButtons=html=>[...html.matchAll(/<button[^>]*data-org-action="([^"]+)"[^>]*>/g)].map(([tag,action])=>({tag,dataset:{orgAction:action,id:tag.match(/data-id="([^"]*)"/)?.[1]||'',handoffId:tag.match(/data-handoff-id="([^"]*)"/)?.[1]||''},disabled:/\sdisabled[\s>=]/.test(tag),isConnected:true,focused:false,focus(){this.focused=true;o.context.document.activeElement=this;}}));
  const errorNode={hidden:true,textContent:'',isConnected:true};
  let buttons=[];
  const slot={dataset:{id:'staff-2'},_html:'',
    set innerHTML(html){for(const b of buttons)b.isConnected=false;this._html=html;buttons=makeButtons(html);errorNode.hidden=true;errorNode.textContent='';},
    get innerHTML(){return this._html;},
    contains:node=>buttons.includes(node),
    querySelector:selector=>{if(selector==='[data-org-handoff-form]')return null;if(selector==='[data-org-handoff-error]')return errorNode;const m=selector.match(/data-org-action="([^"]+)"/);return m?buttons.find(b=>b.dataset.orgAction===m[1])||null:null;},
    querySelectorAll:selector=>selector.includes('button')?buttons:[]};
  o.context.overlay={querySelector:selector=>selector==='[data-org-handoff-slot]'?slot:null,children:[1]};
  o.context.__member=vm.runInContext('state.data.members.find(row=>row.id==="staff-2")',o.context);
  slot.innerHTML=vm.runInContext('organizationHandoffHtml(__member)',o.context);
  assert.ok(buttons.length===2&&buttons.every(b=>!b.disabled));
  const restoreBtn=buttons.find(b=>b.dataset.orgAction==='handoff-restore');
  restoreBtn.focus();
  const target={...restoreBtn,closest:selector=>selector.includes('data-org-action')?target:selector==='.org-inline-actions'?{querySelectorAll:()=>buttons}:selector==='.org-handoff-active'?{querySelector:()=>errorNode}:null};
  Object.defineProperty(target,'isConnected',{get:()=>false});
  const clickRuns=[];
  for(const fn of o.listeners.click||[])clickRuns.push(Promise.resolve(fn({target,preventDefault(){},detail:0})).catch(()=>{}));
  assert.equal(vm.runInContext('organizationView.handoffActionBusyIds.has("staff-2")',o.context),true);
  // 요청 중 상세 응답 → 칸을 새로 그린다: 새 버튼도 잠겨 있고 초점은 같은 동작 버튼으로 돌아온다
  vm.runInContext('organizationPaintHandoffSlot("staff-2")',o.context);
  assert.ok(buttons.length===2&&buttons.every(b=>b.disabled),'re-rendered buttons stay locked while the request runs');
  assert.ok(buttons.find(b=>b.dataset.orgAction==='handoff-restore').focused,'focus returns to the same action after re-render');
  assert.match(vm.runInContext('organizationHandoffHtml(__member)',o.context),/data-org-action="handoff-restore"[^>]*disabled aria-busy="true"/);
  // 같은 직원에 대해 두 번째 요청은 보내지 않는다
  const before=o.apiCalls.filter(c=>c.path.endsWith('/handoff/restore')).length;
  for(const fn of o.listeners.click||[])void fn({target:{...target,disabled:false,closest:target.closest},preventDefault(){},detail:0});
  assert.equal(o.apiCalls.filter(c=>c.path.endsWith('/handoff/restore')).length,before);
  // 실패하면 지금 화면의 새 버튼을 풀고 오류를 지금 칸에 보인다
  rejectRestore(Object.assign(new Error('권한이 없는 업무 범위가 포함된 인계는 복귀 처리할 수 없어요.'),{status:403}));
  await Promise.all(clickRuns);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInContext('organizationView.handoffActionBusyIds.size',o.context),0);
  assert.ok(buttons.every(b=>!b.disabled),'live buttons are unlocked after failure');
  assert.equal(errorNode.hidden,false);assert.match(errorNode.textContent,/복귀 처리할 수 없어요/);
  assert.doesNotMatch(vm.runInContext('organizationHandoffHtml(__member)',o.context),/disabled/);
  void resolveRestore;
});

test('GA10: 「3일 뒤 알림」이 성공하면 다시 읽기 전에 그 카드를 대기열에서 바로 뺀다',async()=>{
  const home=rel129Source('marin-home.js');
  const snooze=home.slice(home.indexOf("if(action==='ws-crm-snooze')"));
  assert.ok(snooze.indexOf('wsCrmDropCard(item)')>0&&snooze.indexOf('wsCrmDropCard(item)')<snooze.indexOf('wsLoadCrmUrgent({force:true})'),'drop happens right before the forced reload');
  const paints=[];
  const ctx=vm.createContext({workspaceTurn:{crm:{data:{items:[{id:'r1',title:'처리한 카드'},{id:'r2',title:'남은 카드'}]}}},crmHubState:{urgentLoaded:true,urgentCount:2},wsTurnRepaint(){paints.push(ctx.workspaceTurn.crm.data.items.map(row=>row.id).join());}});
  vm.runInContext(rel129Fn(home,'wsCrmDropCard'),ctx);
  vm.runInContext('wsCrmDropCard({key:"crm:r1",crm:{id:"r1",reminderId:"rem-1"}})',ctx);
  assert.deepEqual(ctx.workspaceTurn.crm.data.items.map(row=>row.id),['r2']);
  assert.deepEqual(paints,['r2'],'the screen is repainted without the handled card before the reload answers');
  assert.equal(ctx.crmHubState.urgentCount,1);
  // 끝까지 따라가 본다: 다시 읽기가 늦어도 처리한 카드는 화면에 남지 않는다
  // 12-13 사무실: 처리 갈래가 여러 줄이 되어 중괄호 짝까지 잘라 쓴다
  const start=home.indexOf("if(action==='ws-crm-snooze')");
  const line=(()=>{let depth=0;for(let at=home.indexOf('{',start);at<home.length;at++){if(home[at]==='{')depth++;else if(home[at]==='}'&&!--depth)return home.slice(start,at+1);}throw Error('unclosed snooze block');})();
  const reloads=[];
  const run=vm.createContext({workspaceTurn:{busy:new Set(),crm:{at:5,data:{items:[{id:'r1'},{id:'r2'}]}}},crmHubState:{reminders:[{id:'rem-1'}],remindersLoaded:true,urgentLoaded:true,urgentCount:2},
    notify(){},wsTurnRepaint(){},api:async()=>({ok:true}),wsOfficePosOf:()=>0,wsOfficeAfterDone:()=>'stay',
    wsFindItem:()=>({key:'crm:r1',crm:{id:'r1',reminderId:'rem-1'}}),
    wsLoadCrmUrgent:opts=>{reloads.push({opts,items:run.workspaceTurn.crm.data.items.map(row=>row.id)});return new Promise(()=>{});}});
  vm.runInContext(rel129Fn(home,'wsCrmDropCard')+`function act(target,action){${line}}`,run);
  vm.runInContext('act({dataset:{key:"crm:r1"}},"ws-crm-snooze")',run);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reloads.length,1);
  assert.deepEqual(reloads[0].items,['r2'],'the card is already gone when the forced reload starts');
  assert.equal(reloads[0].opts.force,true);
});

// ── 판 129 3차 검수(ws-overhaul-rel129-20261207-r3) GA5+GA9 · GA6+GA8+GA10 회귀 시험 ──
test('R3 GA5+GA9: 다른 상담 링크에서 취소하면 lastTarget을 남기지 않고, 초안을 정리한 뒤 같은 링크를 다시 열면 이동한다',()=>{
  const src=rel129Source('path-cases.js');
  const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
  // 확인 창보다 lastTarget 기록이 늦어야 한다
  const body=rel129Fn(src,'pathCaseTarget');
  const confirmAt=body.indexOf('confirm(');
  assert.ok(confirmAt>0&&body.lastIndexOf('s.lastTarget=target;')>confirmAt,'lastTarget is recorded only after the confirm');
  assert.equal(body.slice(0,confirmAt).replace('if(!row){s.lastTarget=target;return false;}','').includes('s.lastTarget=target'),false,'only the missing-row path remembers the link before asking');
  const asked=[];let answer=false;
  const linkB='http://localhost/?tab=crm&section=path&caseId='+B;
  const location={href:linkB,get search(){return new URL(this.href).search;}};
  const history={state:null,replaceState(_state,_title,url){location.href=new URL(url,location.href).href;}};
  const ctx=vm.createContext({location,history,URL,URLSearchParams,PATH_CASE_UUID:/^[0-9a-f-]{36}$/,confirm:message=>{asked.push(message);return answer;}});
  vm.runInContext(`var pathCaseState={selected:'${A}',detail:{id:'${A}'},reply:'A 학생에게 쓰던 답',replyStudent:'',notes:{},newTask:'',erasure:null,folds:{},picking:false,lastTarget:'',scope:'open',kind:'',data:{items:[{id:'${A}',status:'new'},{id:'${B}',status:'new'}]}};${rel129Fn(src,'pathCaseHasDraft')}${rel129Fn(src,'pathCaseForgetTargetUrl')}${rel129Fn(src,'pathCaseSelect')}${body}`,ctx);
  const run=code=>vm.runInContext(code,ctx);
  // 1) B 링크 → 취소: A와 초안을 지키고 lastTarget은 B가 아니다
  assert.equal(run('pathCaseTarget()'),false);
  assert.equal(asked.length,1);
  assert.equal(run('pathCaseState.selected'),A);
  assert.equal(run('pathCaseState.reply'),'A 학생에게 쓰던 답');
  assert.notEqual(run('pathCaseState.lastTarget'),B,'cancel must not remember B');
  assert.ok(!new URL(location.href).searchParams.has('caseId'),'the canceled link is dropped from the address');
  // 화면이 다시 그려져도 같은 확인 창이 되풀이되지 않는다
  assert.equal(run('pathCaseTarget()'),false);
  assert.equal(asked.length,1);
  // 2) A의 초안을 정리하고 같은 B 링크를 다시 열면 묻지 않고 B로 간다
  run("pathCaseState.reply=''");
  location.href=linkB;
  assert.equal(run('pathCaseTarget()'),true);
  assert.equal(asked.length,1);
  assert.equal(run('pathCaseState.selected'),B);
  assert.equal(run('pathCaseState.lastTarget'),B);
  // 3) 초안이 남아 있어도 같은 링크를 다시 눌러 「이동」을 고르면 옮긴다
  run(`pathCaseState.selected='${A}';pathCaseState.reply='또 쓰던 답';pathCaseState.lastTarget=''`);
  location.href=linkB;answer=true;
  assert.equal(run('pathCaseTarget()'),true);
  assert.equal(asked.length,2);
  assert.equal(run('pathCaseState.selected'),B);
  assert.equal(run('pathCaseState.reply'),'');
});

test('R3 GA6+GA8+GA10: 복귀 잠금은 직원별로 따로 두고, 실패하면 그 직원 버튼의 aria-busy까지 지운다',async()=>{
  const members=orgMembers();
  members.find(m=>m.id==='staff-3').absence={active:true,backupUserId:'mgr-1',backupName:'팀장',handoffId:'h-three',counts:{projects:1}};
  const pending={};
  const o=organizationSandbox({user:{id:'admin-1',name:'대표',role:'admin',teamId:'t1'},members,onApi:path=>{
    const m=path.match(/\/api\/members\/([^/]+)\/handoff\/restore$/);
    return m?new Promise((resolve,reject)=>{pending[m[1]]={resolve,reject};}):{};
  }});
  const makeButton=(id,action)=>{
    const attrs={};
    const button={dataset:{orgAction:action,id,handoffId:id==='staff-2'?'h-visible':'h-three'},disabled:false,isConnected:true,attrs,
      setAttribute(name,value){attrs[name]=String(value);},removeAttribute(name){delete attrs[name];},getAttribute:name=>attrs[name]??null};
    return button;
  };
  const group=id=>{
    const buttons=[makeButton(id,'handoff-restore'),makeButton(id,'handoff-release-only')];
    const errorNode={hidden:true,textContent:'',isConnected:true};
    for(const button of buttons)button.closest=selector=>selector.includes('data-org-action')?button:selector==='.org-inline-actions'?{querySelectorAll:()=>buttons}:selector==='.org-handoff-active'?{querySelector:()=>errorNode}:null;
    return {buttons,errorNode};
  };
  const two=group('staff-2'),three=group('staff-3');
  const click=button=>Promise.all((o.listeners.click||[]).map(fn=>Promise.resolve(fn({target:button,preventDefault(){},detail:0})).catch(()=>{})));
  const runTwo=click(two.buttons[0]);
  const runThree=click(three.buttons[0]);
  const busy=id=>vm.runInContext(`organizationView.handoffActionBusyIds.has(${JSON.stringify(id)})`,o.context);
  assert.ok(pending['staff-2']&&pending['staff-3'],'both restores are in flight');
  assert.equal(busy('staff-2'),true,'B의 요청이 A의 잠금을 덮지 않는다');
  assert.equal(busy('staff-3'),true);
  for(const b of [...two.buttons,...three.buttons]){assert.equal(b.disabled,true);assert.equal(b.attrs['aria-busy'],'true');}
  // 새로 그린 HTML도 각 직원별로 잠긴다
  o.context.__two=members.find(m=>m.id==='staff-2');o.context.__three=members.find(m=>m.id==='staff-3');
  assert.match(vm.runInContext('organizationHandoffHtml(__two)',o.context),/disabled aria-busy="true"/);
  assert.match(vm.runInContext('organizationHandoffHtml(__three)',o.context),/disabled aria-busy="true"/);
  // A(staff-2) 실패: A만 풀리고 B(staff-3)의 잠금은 그대로
  pending['staff-2'].reject(Object.assign(new Error('권한이 없는 업무 범위가 포함된 인계는 복귀 처리할 수 없어요.'),{status:403}));
  await runTwo;
  assert.equal(busy('staff-2'),false);
  assert.equal(busy('staff-3'),true,'A의 실패가 B의 잠금을 지우지 않는다');
  for(const b of two.buttons){assert.equal(b.disabled,false);assert.equal(b.getAttribute('aria-busy'),null,'aria-busy is cleared on failure');}
  for(const b of three.buttons){assert.equal(b.disabled,true);assert.equal(b.attrs['aria-busy'],'true');}
  assert.doesNotMatch(vm.runInContext('organizationHandoffHtml(__two)',o.context),/aria-busy/);
  assert.match(vm.runInContext('organizationHandoffHtml(__three)',o.context),/disabled aria-busy="true"/);
  // 같은 직원 A를 다시 눌러도 B 요청과 별개로 새 요청이 나간다
  const before=o.apiCalls.length;
  const again=click(two.buttons[0]);
  assert.equal(o.apiCalls.length,before+1);
  pending['staff-2'].reject(Object.assign(new Error('실패'),{status:409}));
  await again;
  pending['staff-3'].reject(Object.assign(new Error('실패'),{status:409}));
  await runThree;
  assert.equal(vm.runInContext('organizationView.handoffActionBusyIds.size',o.context),0);
  for(const b of three.buttons){assert.equal(b.disabled,false);assert.equal(b.getAttribute('aria-busy'),null);}
});
