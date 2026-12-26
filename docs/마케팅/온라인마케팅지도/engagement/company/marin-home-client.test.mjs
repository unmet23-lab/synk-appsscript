import {workspaceClientContext} from './workspace-access-test-context.mjs';
import {workspaceAccess,WORKSPACE_COMPANIES,WORKSPACE_DUTIES} from './workspace-access.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
const workspaceSource=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
const homeSource=readFileSync(new URL('./public/marin-home.js',import.meta.url),'utf8');
const demoSource=readFileSync(new URL('./public/demo-ui.js',import.meta.url),'utf8');
const helpers=['const escape =','const number =','const validNumber ='].map(prefix=>appSource.split('\n').find(line=>line.startsWith(prefix))).join('\n');
const tick=()=>new Promise(setImmediate);

function fixture({url='http://localhost:4191/',storage=new Map(),withAccessEvents=false}={}){
  const location=new URL(url),nodes=new Map(),handlers=[],windowHandlers=[],requests=[],renders=[],notifications=[],posted=[],created=[];
  const timers=new Map();let nextTimer=1;
  const state={user:{id:'crew-a',name:'크루 가',role:'member',teamId:'team-a'},data:{channels:[],teams:[{id:'team-a',active:true}]},tab:'home',marketingView:'summary',scope:'mine',teamId:'',report:null,reportRequest:0,modalRequest:0,authMode:'login',csrf:'test-csrf',error:''};
  const lookup=id=>id==='messenger-module-slot'&&state.tab!=='messenger'?null:nodes.get(id)||null;
  const document={activeElement:null,hidden:false,addEventListener:(type,handler)=>handlers.push({type,handler}),getElementById:lookup,querySelector:selector=>selector.startsWith('#')?lookup(selector.slice(1)):null,querySelectorAll:()=>[]};
  function element(tag='div'){
    const attributes={},classes=new Set(),row={tagName:tag.toUpperCase(),attributes,style:{},dataset:{},children:[],value:'',innerHTML:'',textContent:'',hidden:false,inert:false,disabled:false,isConnected:true,selectionStart:0,selectionEnd:0,scrollTop:0,scrollHeight:100,clientHeight:100,
      setAttribute(name,value){attributes[name]=String(value);},getAttribute:name=>attributes[name]??null,removeAttribute:name=>delete attributes[name],append(...children){row.children.push(...children);for(const child of children){child.parentElement=row;if(child.id)nodes.set(child.id,child);}},remove(){row.isConnected=false;if(row.id)nodes.delete(row.id);},addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],contains:target=>row===target||row.children.includes(target),closest:()=>null,focus(){document.activeElement=row;},setSelectionRange(start,end){row.selectionStart=start;row.selectionEnd=end;},getBoundingClientRect:()=>({left:20,top:50,width:900,height:700}),classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),toggle(name,value){if(value??!classes.has(name))classes.add(name);else classes.delete(name);}},contentWindow:tag==='iframe'?{postMessage:(message,origin)=>posted.push({message,origin}),draft:'unfinished messenger draft'}:undefined};return row;
  }
  document.createElement=tag=>{const row=element(tag);created.push(row);return row;};document.body=element('body');
  for(const id of ['marin-input','marin-form','marin-conversation','messenger-module-slot']){const row=element(id==='marin-input'?'textarea':'section');row.id=id;nodes.set(id,row);}
  const sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
  let historyIndex=0;
  const entries=[location.href];
  function traverseHistory(offset){
    const index=historyIndex+offset;
    if(index<0||index>=entries.length)return;
    historyIndex=index;
    location.href=entries[index];
    for(const {handler} of windowHandlers.filter(row=>row.type==='popstate'))handler({type:'popstate'});
  }
  const history={
    replaceState(_data,_title,url){location.href=new URL(url,location).href;entries[historyIndex]=location.href;},
    pushState(_data,_title,url){location.href=new URL(url,location).href;entries.splice(++historyIndex,entries.length,location.href);},
    back:()=>traverseHistory(-1),
    forward:()=>traverseHistory(1),
  };
  const context=workspaceClientContext({state,document,location,URL,URLSearchParams,Intl,Date,queueMicrotask,sessionStorage,localStorage:sessionStorage,cp:{view:'library'},
    window:{addEventListener:(type,handler)=>windowHandlers.push({type,handler}),scrollTo(){},matchMedia:()=>({matches:false})},history,MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:callback=>callback(),clearInterval(){},clearTimeout:id=>timers.delete(id),setTimeout:(callback,delay=0)=>{const id=nextTimer++;timers.set(id,{callback,delay});return id;},crypto:{randomUUID:()=> 'test-id'},
    isAdmin:()=>state.user?.role==='admin',isViewer:()=>state.user?.role==='viewer',canManageTeam:()=>['admin','manager'].includes(state.user?.role),icon:()=>'',button:()=>'',dateToday:()=> '2026-09-30',shiftDate:(date,days)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10),
    render:()=>renders.push({tab:state.tab,userId:state.user?.id}),notify:message=>notifications.push(message),api(path,body,method){return new Promise((resolve,reject)=>requests.push({path,body,method,resolve,reject}));},
  },{withEvents:withAccessEvents});
  const run=source=>vm.runInContext(source,context);run(helpers+'\n'+workspaceSource+'\n'+demoSource+'\n'+homeSource);
  run(appSource.slice(appSource.indexOf('let companyAuthGeneration='),appSource.indexOf('function inviteResultMarkup(')));
  const dispatch=(type,target,props={})=>{
    const event={target,prevented:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...props};
    for(const row of handlers.filter(row=>row.type===type)){row.handler(event);if(event.stopped)break;}
    return event;
  };
  return{state,context,location,document,nodes,handlers,windowHandlers,requests,renders,notifications,posted,created,storage,timers,run,dispatch,element,home:run('marinHome')};
}

test('default entry is the Marine home; messenger and saved-plan routes keep their destinations and old marketing routes open the SNS screens',()=>{
  const f=fixture();
  for(const input of [undefined,'home']){f.context.destination=input;f.run('selectWorkspaceView(destination)');assert.equal(f.state.tab,'home');}
  for(const [view,section,expected] of [['workroom','','workroom'],['overview','mine','social'],['analysis','team','social'],['history','all','social'],['messenger','','messenger'],['channels','','social'],['studio','','content']]){
    f.context.destination={view,section};f.run('selectWorkspaceView(destination.view,destination.section)');assert.equal(f.state.tab,expected);
  }
  f.run("selectWorkspaceView('content','plan',undefined,'saved-plan');syncWorkspaceLocation()");assert.equal(f.location.searchParams.get('draftId'),'saved-plan');
  f.run("selectWorkspaceView('home');syncWorkspaceLocation()");assert.equal(f.state.tab,'home');assert.equal(f.location.searchParams.get('tab'),'home');assert.equal(f.location.searchParams.has('draftId'),false);
});

test('initial bare, query and hash routes load only the selected workspace after authentication',async()=>{
  const initialize=appSource.slice(appSource.indexOf('async function initialize()'),appSource.indexOf('async function loadState()'));
  for(const [suffix,tab,reports,content] of [['','home',0,0],['?tab=home','home',0,0],['?tab=workroom','workroom',0,0],['?tab=handbook','home',0,0],['?tab=teaching','home',0,0],['?tab=students','home',0,0],['?tab=messenger','messenger',0,0],['#view=messenger','messenger',0,0],['?tab=history&section=team&teamId=team-a','social',0,0],['#view=content&section=plan&draftId=saved-plan','content',0,1]]){
    const f=fixture({url:'http://localhost:4191/'+suffix});let reportCount=0,contentCount=0;
    Object.assign(f.context,{loadState:async()=>{},loadReport:async()=>reportCount++,loadContentWorkspace:async()=>contentCount++,startPolling(){},app:{innerHTML:''}});
    f.run(appSource.split('\n').find(line=>line.startsWith('function reportTabs('))+'\n'+initialize);
    const opening=f.run('initialize()');assert.equal(f.requests[0].path,'/api/me');f.requests[0].resolve({user:f.state.user,csrfToken:'test-csrf'});await opening;
    assert.equal(f.state.initialized,true,suffix);assert.equal(f.state.tab,tab,suffix);assert.equal(reportCount,reports,suffix);assert.equal(contentCount,content,suffix);assert.equal(f.requests.length,1,'opening home must not send an assistant prompt');
  }
});

test('home navigation hides the persistent messenger frame and restores the same frame and draft when returning',()=>{
  const f=fixture();f.run("selectWorkspaceView('messenger');mountWorkspaceModule()");
  const frame=f.run('workspaceModule.frame'),host=f.run('workspaceModule.host');assert.equal(frame.src,'/messenger/');
  assert.equal(f.run('workspaceModule.loadRetries'),0,'a scheduled recovery does not run synchronously');assert.deepEqual([...f.timers.values()].map(timer=>timer.delay),[12000],'the real recovery delay remains scheduled');
  f.run("selectWorkspaceView('home');mountWorkspaceModule()");assert.equal(f.run('workspaceModule.frame'),frame);assert.equal(host.hidden,true);assert.equal(host.inert,true);assert.equal(frame.contentWindow.draft,'unfinished messenger draft');
  f.run("selectWorkspaceView('marketing');mountWorkspaceModule();selectWorkspaceView('home');mountWorkspaceModule();selectWorkspaceView('messenger');mountWorkspaceModule()");
  assert.equal(f.run('workspaceModule.frame'),frame);assert.equal(host.hidden,false);assert.equal(host.inert,false);assert.equal(frame.contentWindow.draft,'unfinished messenger draft');assert.equal(f.created.filter(row=>row.tagName==='IFRAME').length,1);
});

test('submitting a prompt sends only the assistant request, prevents duplicate/IME sends, and renders response text safely',async()=>{
  const f=fixture();f.run('ensureMarinSession()');const input=f.nodes.get('marin-input');input.value='  이번 주 내 성과  ';f.dispatch('input',input);
  f.dispatch('compositionstart',input);assert.equal(f.dispatch('keydown',input,{key:'Enter'}).prevented,false);assert.equal(f.requests.length,0);
  f.dispatch('compositionend',input);assert.equal(f.dispatch('keydown',input,{key:'Enter',isComposing:true}).prevented,false);assert.equal(f.requests.length,0);
  assert.equal(f.dispatch('keydown',input,{key:'Enter',shiftKey:true}).prevented,false);assert.equal(f.requests.length,0);
  assert.equal(f.dispatch('keydown',input,{key:'Enter'}).prevented,true);f.dispatch('submit',f.nodes.get('marin-form'));
  assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/assistant');assert.deepEqual(JSON.parse(JSON.stringify(f.requests[0].body)),{message:'이번 주 내 성과'});assert.equal(f.home.pending,true);assert.equal(f.home.entries.length,1);
  f.requests[0].resolve({text:'<img src=x onerror=alert(1)> 현재 조회수 0회, 비교 수치는 미확인입니다.',actions:[{type:'marketing',label:'<script>내 현황</script>',view:'overview',section:'mine'},{type:'external',url:'https://example.com',label:'외부 실행'}]});await tick();
  assert.equal(f.home.pending,false);assert.equal(f.home.entries.length,2);assert.equal(f.home.entries[1].actions.length,1);assert.equal(f.renders.length,0,'answers update the home without replacing the persistent workspace');assert.equal(f.state.tab,'home','a suggested action never runs itself');
  const html=f.run('marinConversationHtml()');assert.match(html,/&lt;img/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img|<script/);assert.equal(f.requests.length,1);
});

test('failed requests retain the original prompt and retry once without duplicating the conversation',async()=>{
  const f=fixture();f.run("ensureMarinSession();marinHome.draft='디자인팀 대화방 찾아줘'");const first=f.run('submitMarinMessage()');f.requests[0].reject(new Error('잠시 연결할 수 없어요'));await first;
  assert.equal(f.home.error,'잠시 연결할 수 없어요');assert.equal(f.home.pending,false);assert.equal(f.home.entries.length,1);
  const retry=f.run('submitMarinMessage(true)');assert.equal(f.home.entries.length,1);assert.equal(f.requests[1].body.message,'디자인팀 대화방 찾아줘');assert.equal(f.home.error,'');
  f.requests[1].resolve({text:'열람 가능한 대화방을 찾았어요.',actions:[]});await retry;assert.equal(f.home.entries.length,2);assert.equal(f.home.error,'');
  await f.run('submitMarinMessage(true)');assert.equal(f.requests.length,2,'retry cannot replay an already answered prompt');
});

test('session storage restores only the signed-in crew history and logout clears it while invalidating late answers',async()=>{
  const storage=new Map(),f=fixture({storage});f.run("ensureMarinSession();marinHome.draft='내 비공개 대화방 찾아줘'");const pending=f.run('submitMarinMessage()');
  assert.ok(storage.has('synk-marin:session:crew-a'));f.state.user={id:'crew-b',name:'크루 나',role:'viewer'};f.run('ensureMarinSession()');assert.equal(f.home.entries.length,0);assert.equal(f.home.draft,'');
  f.requests[0].resolve({text:'크루 가의 늦은 응답',actions:[]});await pending;assert.equal(f.home.userId,'crew-b');assert.equal(f.home.entries.length,0);assert.equal(f.home.pending,false);
  f.state.user={id:'crew-a',name:'크루 가',role:'member'};f.run('ensureMarinSession()');assert.equal(f.home.entries[0].text,'내 비공개 대화방 찾아줘');
  f.run("marinHome.draft='계속 입력하던 말';saveMarinSession()");const reloaded=fixture({storage});reloaded.run('ensureMarinSession()');assert.equal(reloaded.home.draft,'계속 입력하던 말');assert.equal(reloaded.home.entries.length,1);
  const oldRequest=f.run('submitMarinMessage()');f.state.user=null;f.context.app={innerHTML:''};f.run(appSource.slice(appSource.indexOf('function renderAuth()'),appSource.indexOf('function shell(')));f.run('renderAuth()');
  assert.equal(storage.has('synk-marin:session:crew-a'),false);assert.equal(f.home.userId,null);assert.equal(f.home.entries.length,0);
  f.state.user={id:'crew-a',name:'크루 가',role:'member'};f.run('ensureMarinSession()');f.requests[1].resolve({text:'로그아웃 전 응답',actions:[]});await oldRequest;assert.equal(f.home.entries.length,0,'even logging in as the same crew cannot revive an old request');
});

test('stored history is bounded and safely validates actions before display or explicit dispatch',async()=>{
  const storage=new Map([['synk-marin:session:crew-a',JSON.stringify({draft:'x'.repeat(1200),entries:Array.from({length:25},(_,i)=>({role:'assistant',text:'답변 '+i,actions:[{type:'marketing',view:'settings',label:'관리자'},{type:'messenger',channelId:'room-a',label:'대화방',url:'javascript:alert(1)'}]}))})]]),f=fixture({storage});f.run('ensureMarinSession()');
  assert.equal(f.home.entries.length,20);assert.equal(f.home.entries[0].text,'답변 5');assert.equal(f.home.draft.length,1000);assert.equal(f.home.entries[0].actions.length,1);assert.equal(f.home.entries[0].actions[0].url,undefined);
  for(const action of [null,{type:'external',label:'외부',url:'https://example.com'},{type:'marketing',view:'content',section:'settings',label:'기획'},{type:'marketing',view:'overview',section:'mine',teamId:'other',label:'권한우회'},{type:'messenger',channelId:'one',userId:'two',label:'둘 다'},{type:'messenger',panel:'admin',label:'관리'},{type:'messenger',channelId:'../../admin',label:'경로'}]){f.context.candidate=action;assert.equal(f.run('safeMarinAction(candidate)'),null);}
  const opened=[];f.context.openWorkspaceDestination=async action=>{opened.push(action);return true;};assert.equal(await f.run('dispatchMarinAction(0,0)'),true);assert.equal(opened[0].channelId,'room-a');assert.equal(opened[0].url,undefined);
  assert.equal(await f.run('dispatchMarinAction(100,0)'),false);f.state.user={id:'crew-b'};assert.equal(await f.run('dispatchMarinAction(0,0)'),false);assert.equal(opened.length,1);assert.equal(f.requests.length,0,'stored buttons must not post messages or silently open a DM');
});

test('old marketing actions from the assistant open SNS results without loading the old reports, while a plan action still opens the plan',async()=>{
  const f=fixture();let reports=0,plans=0;f.context.loadReport=async()=>reports++;f.context.loadContentWorkspace=async()=>plans++;f.run(appSource.split('\n').find(line=>line.startsWith('function reportTabs(')));f.run("ensureMarinSession();marinHome.entries=[{role:'assistant',text:'업무 찾기',actions:[{type:'marketing',label:'팀 현황',view:'history',section:'team',teamId:'team-a'},{type:'marketing',label:'새 기획',view:'content',section:'plan'}]}]");
  assert.equal(await f.run('dispatchMarinAction(0,0)'),true);assert.equal(f.state.tab,'social');assert.equal(reports,0);assert.equal(plans,0);
  assert.equal(await f.run('dispatchMarinAction(0,1)'),true);assert.equal(f.state.tab,'content');assert.equal(f.run('cp.view'),'plan');assert.equal(reports,0);assert.equal(plans,1);assert.equal(f.requests.length,0);
});

test('an explicit messenger suggestion queues until the current frame is ready and a later home visit cancels it',()=>{
  const f=fixture(),deliver=(data,source,origin=f.location.origin)=>{for(const listener of f.windowHandlers.filter(row=>row.type==='message'))listener.handler({data,source,origin});};
  assert.equal(f.run("openWorkspaceDestination({type:'messenger',label:'자료의 원문',channelId:'room-a',messageId:'27',fileId:'file-a',panel:'files'})"),true);assert.equal(f.state.tab,'messenger');assert.equal(f.requests.length,0);assert.equal(f.posted.length,0);
  f.run('mountWorkspaceModule()');const frame=f.run('workspaceModule.frame'),pending=f.run('workspaceModule.open');
  deliver({type:'messenger:ready'},{});deliver({type:'messenger:ready'},frame.contentWindow,'https://other.example');assert.equal(f.run('workspaceModule.ready'),false);assert.equal(f.posted.filter(row=>row.message.type==='workspace:open').length,0);
  deliver({type:'messenger:ready'},frame.contentWindow);const sent=f.posted.find(row=>row.message.type==='workspace:open');assert.ok(sent);assert.equal(sent.message.channelId,'room-a');assert.equal(sent.message.panel,'files');assert.equal(sent.message.messageId,'27');assert.equal(sent.message.fileId,'file-a');assert.equal(sent.origin,f.location.origin);
  deliver({type:'messenger:open-received',requestId:'wrong'},frame.contentWindow);assert.equal(f.run('workspaceModule.open'),pending);deliver({type:'messenger:open-received',requestId:pending.requestId},frame.contentWindow);assert.equal(f.run('workspaceModule.open'),null);
  f.run("workspaceModule.ready=false;openWorkspaceDestination({type:'messenger',label:'다른 대화',channelId:'room-b'});selectWorkspaceView('home');mountWorkspaceModule()");assert.equal(f.run('workspaceModule.open'),null);const count=f.posted.filter(row=>row.message.type==='workspace:open').length;deliver({type:'messenger:ready'},frame.contentWindow);assert.equal(f.posted.filter(row=>row.message.type==='workspace:open').length,count);assert.equal(f.run('workspaceModule.host.hidden'),true);assert.equal(f.requests.length,0);
});

test('notification click destination passes the company allowlist and queues a fixed inbox without writes',()=>{
  const f=fixture();
  assert.equal(f.run("openWorkspaceDestination({type:'messenger',label:'알림',panel:'notifications'})"),true);
  assert.equal(f.state.tab,'messenger');assert.equal(f.run('workspaceModule.open.panel'),'notifications');
  assert.equal(f.requests.length,0);assert.equal(f.run("safeMarinAction({type:'messenger',label:'관리',panel:'admin'})"),null);
});

test('weekly summary action is fixed and exact task deep links survive a fresh workspace mount',async()=>{
  const f=fixture({url:'http://localhost:4191/?tab=messenger&panel=tasks&channelId=room-a&messageId=27'});
  f.state.tab='messenger';f.run('mountWorkspaceModule()');
  assert.equal(f.run('workspaceModule.open.channelId'),'room-a');assert.equal(f.run('workspaceModule.open.messageId'),'27');assert.equal(f.run('workspaceModule.open.panel'),'tasks');
  assert.equal(f.location.searchParams.has('messageId'),false);
  const invalid=fixture({url:'http://localhost:4191/?tab=messenger&panel=tasks&channelId=..%2Fadmin&messageId=27'});invalid.state.tab='messenger';invalid.run('mountWorkspaceModule()');assert.equal(invalid.run('workspaceModule.open'),null);
  const home=fixture();home.run("ensureMarinSession();marinHome.entries=[{role:'assistant',text:'주간 정리',actions:[{type:'weekly-summary',label:'주간 정리 열기',url:'https://evil.example'}]}]");
  assert.equal(await home.run('dispatchMarinAction(0,0)'),true);assert.equal(home.location.href,'http://localhost:4191/?tab=social&section=results','주간 정리는 SNS 성과로(10-24)');assert.equal(home.requests.length,0);
});

test('a home refresh preserves the focused prompt and caret, and Tools holds no tab of the removed offline academy',()=>{
  const f=fixture();f.run("ensureMarinSession();marinHome.draft='성과를 확인하고 싶어요'");const input=f.nodes.get('marin-input');input.value=f.home.draft;input.selectionStart=3;input.selectionEnd=5;input.focus();
  let markup='';const app={get innerHTML(){return markup;},set innerHTML(value){markup=value;const replacement=f.element('textarea');replacement.id='marin-input';f.nodes.set('marin-input',replacement);f.document.activeElement=null;},querySelectorAll:()=>[],contains:()=>true,querySelector:()=>null};
  Object.assign(f.context,{app,renderedTab:'home'});f.run(appSource.slice(appSource.indexOf('function shell('),appSource.indexOf('function render()')));f.run('shell(marinHomePage())');
  assert.equal(f.document.activeElement,f.nodes.get('marin-input'));assert.equal(f.nodes.get('marin-input').value,f.home.draft);assert.equal(f.nodes.get('marin-input').selectionStart,3);assert.equal(f.nodes.get('marin-input').selectionEnd,5);
  const tools=markup.match(/<aside class="ws-tools-drawer"[\s\S]*?<\/aside>/)?.[0]||'';
  // The same permitted destinations live in Tools; refresh still preserves IME and selection.
  assert.equal((tools.match(/<button[^>]*data-action="tab"/g)||[]).length,7);assert.match(tools,/data-tab="home"[\s\S]*data-tab="crm"[\s\S]*data-tab="messenger"[\s\S]*data-tab="workroom"[\s\S]*data-tab="social"[\s\S]*data-tab="members"[\s\S]*data-tab="research"/);assert.doesNotMatch(tools,/data-tab="(?:teaching|students|handbook)"/,'오프라인 학원 걷기(2026-12-16): 수업, 학생 관리, 회사 안내 탭이 Tools에 없다');assert.match(tools,/data-action="command"/);assert.doesNotMatch(markup,/id="workspace-sidebar(?:-toggle)?"|class="workspace-rail"|class="home-workspaces"|class="home-resume"|class="rail-account"|class="workspace-appbar"/);assert.equal((markup.match(/data-action="marin-account"/g)||[]).length,1);assert.doesNotMatch(markup,/data-tab="settings"/);assert.equal(f.requests.length,0);
  const composing=f.nodes.get('marin-input');f.dispatch('compositionstart',composing);f.run('shell(marinHomePage())');assert.equal(f.nodes.get('marin-input'),composing,'an ongoing IME composition cannot be replaced by a background refresh');assert.equal(f.document.activeElement,composing);
});

const plain=value=>JSON.parse(JSON.stringify(value));
const nextDateConstructor=instant=>class extends Date{constructor(...args){super(...(args.length?args:[instant]));}static now(){return Date.parse(instant);}};
const nextCandidate=(overrides={})=>({key:'messenger:task-1:revision-1',source:'messenger',title:'합성 원본 제목',context:'합성 프로젝트',reasons:[{text:'내가 답할 차례예요.'}],checks:['요청한 결과물을 확인하세요.'],action:{type:'messenger',label:'업무 원본 열기',panel:'tasks',channelId:'room-a',messageId:'27'},...overrides});
const nextResponse=(overrides={})=>({intent:'next-action',data:{status:'ready',generatedAt:'2026-11-09T03:00:00.000Z',coverage:{messenger:{status:'ok'},client:{status:'ok'},publication:{status:'ok'}},totalCount:1,excludedCount:0,unavailableCount:0,next:nextCandidate(),alternatives:[],...overrides}});
function nextFixture(options={}){
  const f=fixture(options),root=f.element('section'),opened=[],navigated=[];root.id='next-action';f.nodes.set(root.id,root);
  f.context.Date=nextDateConstructor(options.now||'2026-11-09T03:00:00.000Z');
  f.context.openWorkspaceDestination=action=>{opened.push(plain(action));f.state.tab='messenger';return true;};
  f.location.assign=href=>{navigated.push(href);f.location.href=new URL(href,f.location).href;};
  f.run('ensureMarinSession();ensureMarinNextSession()');
  const click=(action,key)=>{const button=f.element('button');button.dataset={action,...(key?{key}:{})};button.closest=selector=>selector==='[data-action]'||selector==='[data-action^="next-"]'&&action.startsWith('next-')?button:null;f.dispatch('click',button);return button;};
  return {...f,root,opened,navigated,click,next:f.run('marinNext')};
}

test('next-action lookup sends exclusions without a chat prompt, coalesces clicks, and persists no task content',async()=>{
  const f=nextFixture();assert.match(f.run('marinNextHtml()'),/다음 할 일 추천/);assert.equal(f.requests.length,0);
  f.next.excluded=['client:old:version-1'];const pending=f.run('requestMarinNext()');await f.run('requestMarinNext()');
  assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/assistant');assert.deepEqual(plain(f.requests[0].body),{intent:'next-action',exclusions:['client:old:version-1']});
  assert.equal(f.root.getAttribute('aria-busy'),'true');assert.match(f.root.innerHTML,/role="status"/);
  f.requests[0].resolve(nextResponse({next:nextCandidate({title:'<img src=x onerror=alert(1)>',reasons:[{text:'<script>원문</script>'}],checks:['<b>확인</b>']})}));await pending;
  assert.equal(f.root.getAttribute('aria-busy'),'false');assert.match(f.root.innerHTML,/&lt;img/);assert.match(f.root.innerHTML,/&lt;script&gt;/);assert.match(f.root.innerHTML,/&lt;b&gt;/);assert.doesNotMatch(f.root.innerHTML,/<img|<script|<b>/);
  const saved=JSON.parse(f.storage.get('synk-next-action:session:crew-a'));assert.deepEqual(saved,{date:'2026-11-09',started:true,excluded:['client:old:version-1']});
  assert.doesNotMatch(JSON.stringify(saved),/title|action|href|channelId|messageId|원문|onerror/);assert.equal(f.home.entries.length,0);assert.deepEqual(f.opened,[]);assert.deepEqual(f.navigated,[]);
});

test('skipping and restoring recommendations only change this session exclusion payload, not source work',async()=>{
  const f=nextFixture();const initial=f.run('requestMarinNext()');f.requests[0].resolve(nextResponse());await initial;
  f.click('next-skip');assert.equal(f.requests.length,2);assert.deepEqual(plain(f.requests[1].body.exclusions),['messenger:task-1:revision-1']);
  f.requests[1].resolve(nextResponse({status:'empty',next:null,totalCount:1,excludedCount:1}));await tick();
  assert.match(f.root.innerHTML,/추천을 모두 확인했어요/);assert.match(f.root.innerHTML,/넘긴 업무는 원본에 그대로/);assert.doesNotMatch(f.root.innerHTML,/지금 내 차례인 일이 없어요/);
  const restored=nextFixture({storage:f.storage});assert.deepEqual(plain(restored.next.excluded),['messenger:task-1:revision-1']);assert.equal(restored.next.started,true);assert.equal(restored.next.data,null,'a restored session must re-read task contents');
  f.click('next-restore');assert.equal(f.requests.length,3);assert.deepEqual(plain(f.requests[2].body),{intent:'next-action',exclusions:[]});
  f.requests[2].resolve(nextResponse());await tick();assert.deepEqual(plain(f.next.excluded),[]);assert.deepEqual(JSON.parse(f.storage.get('synk-next-action:session:crew-a')).excluded,[]);
  assert.ok(f.requests.every(row=>row.path==='/api/assistant'));assert.deepEqual(f.opened,[]);assert.deepEqual(f.navigated,[]);
});

test('KST day rollover clears excluded recommendations and stale content while keeping opt-in',()=>{
  const f=nextFixture({now:'2026-11-09T14:59:59.000Z'});f.next.started=true;f.next.excluded=['messenger:task-1:revision-1'];f.next.data=nextResponse().data;f.run('saveMarinNext()');
  f.context.Date=nextDateConstructor('2026-11-09T15:00:00.000Z');f.run('ensureMarinNextSession()');
  assert.equal(f.next.date,'2026-11-10');assert.equal(f.next.started,true);assert.deepEqual(plain(f.next.excluded),[]);assert.equal(f.next.data,null);assert.equal(f.next.needsRefresh,true);
  assert.deepEqual(JSON.parse(f.storage.get('synk-next-action:session:crew-a')),{date:'2026-11-10',started:true,excluded:[]});assert.equal(f.requests.length,0);
});

test('changed, missing and unverified candidates never navigate after a fresh source check',async()=>{
  for(const status of ['changed','missing','unverified']){
    const f=nextFixture(),key=nextCandidate().key;f.context.key=key;const pending=f.run('openMarinNext(key)');
    assert.deepEqual(plain(f.requests[0].body),{intent:'next-action',exclusions:[],candidateKey:key});
    f.requests[0].resolve(nextResponse({candidateCheck:{status,candidate:nextCandidate()}}));await pending;
    assert.deepEqual(f.opened,[],status);assert.deepEqual(f.navigated,[],status);assert.match(f.next.note,status==='unverified'?/최신 상태를 확인하지 못했어요/:/담당이나 단계가 바뀌었어요/);
  }
});

test('only the matching freshly confirmed candidate can open its current original destination',async()=>{
  for(const source of ['messenger','workspace']){
    const f=nextFixture(),key=nextCandidate().key,action=source==='messenger'?nextCandidate().action:{type:'workspace',label:'고객 요청 열기',href:'/?tab=workroom&section=clients&project=project-1&message=request-1'};
    f.context.key=key;const pending=f.run('openMarinNext(key)');assert.deepEqual(f.opened,[]);assert.deepEqual(f.navigated,[]);
    f.requests[0].resolve(nextResponse({candidateCheck:{status:'confirmed',candidate:nextCandidate({action})}}));await pending;
    assert.equal(f.requests.length,1);assert.equal(f.next.needsRefresh,true);
    if(source==='messenger'){assert.deepEqual(f.opened,[action]);assert.deepEqual(f.navigated,[]);}else{assert.deepEqual(f.navigated,[action.href]);assert.deepEqual(f.opened,[]);}
  }
  const mismatch=nextFixture();mismatch.context.key=nextCandidate().key;const pending=mismatch.run('openMarinNext(key)');mismatch.requests[0].resolve(nextResponse({candidateCheck:{status:'confirmed',candidate:nextCandidate({key:'messenger:another:revision-2'})}}));await pending;assert.deepEqual(mismatch.opened,[]);assert.deepEqual(mismatch.navigated,[]);
});

test('a source check cannot navigate after home exit, account replacement, or logout and login to the same account',async()=>{
  for(const change of ['leave-home','other-account','logout-same-account']){
    const f=nextFixture();f.context.key=nextCandidate().key;const pending=f.run('openMarinNext(key)');
    if(change==='leave-home')f.state.tab='workroom';
    if(change==='other-account'){f.state.user={id:'crew-b',role:'member'};f.run('ensureMarinSession();ensureMarinNextSession()');}
    if(change==='logout-same-account'){f.run('resetMarinHome()');f.state.user=null;assert.equal(f.storage.has('synk-next-action:session:crew-a'),false);f.state.user={id:'crew-a',role:'member'};f.run('ensureMarinSession();ensureMarinNextSession()');}
    f.requests[0].resolve(nextResponse({candidateCheck:{status:'confirmed',candidate:nextCandidate()}}));await pending;
    assert.deepEqual(f.opened,[],change);assert.deepEqual(f.navigated,[],change);
    if(change!=='leave-home'){assert.equal(f.next.data,null,change);assert.equal(f.next.started,false,change);assert.deepEqual(plain(f.next.excluded),[],change);}
  }
});

test('an old account response cannot overwrite or unlock a newer recommendation request',async()=>{
  const f=nextFixture(),old=f.run('requestMarinNext()');f.state.user={id:'crew-b',role:'member'};f.run('ensureMarinSession();ensureMarinNextSession()');const fresh=f.run('requestMarinNext()');
  f.requests[0].resolve(nextResponse({next:nextCandidate({title:'이전 계정 비공개 업무'})}));await old;assert.equal(f.next.pending,true);assert.equal(f.next.data,null);assert.doesNotMatch(f.root.innerHTML,/이전 계정 비공개 업무/);
  f.requests[1].resolve(nextResponse({status:'empty',next:null,totalCount:0}));await fresh;assert.equal(f.next.pending,false);assert.equal(f.next.userId,'crew-b');assert.equal(f.next.data.next,null);
});

test('partial, unknown, unavailable, empty and skipped results keep their distinct meaning',async()=>{
  const cases=[
    {data:nextResponse({status:'partial',coverage:{messenger:{status:'ok'},client:{status:'error'},publication:{status:'ok'}}}).data,matches:[/일부 업무를 확인하지 못했어요/,/확인된 범위에서 먼저 추천해요/,/미확인: 고객 업무/,/합성 원본 제목/],absent:/지금 내 차례인 일이 없어요/},
    {data:nextResponse({status:'unknown',next:null,totalCount:0,coverage:{messenger:{status:'error'},client:{status:'error'},publication:{status:'error'}}}).data,matches:[/업무를 불러오지 못했어요/,/새로 확인/],absent:/지금 내 차례인 일이 없어요|추천을 모두 확인했어요/},
    {data:nextResponse({status:'empty',next:null,totalCount:0}).data,matches:[/확인한 업무 중 지금 내 차례인 일이 없어요/],absent:/업무를 불러오지 못했어요|추천을 모두 확인했어요/},
    {data:nextResponse({status:'empty',next:null,totalCount:0,unavailableCount:2}).data,matches:[/읽기 전용이거나 담당·검토자를 확인해야 하는 업무 2건/,/대화 업무 보기에서 확인/],absent:/추천을 모두 확인했어요|전체 업무에서 확인/},
    {data:nextResponse({status:'empty',next:null,totalCount:2,excludedCount:2}).data,matches:[/추천을 모두 확인했어요/,/넘긴 업무는 원본에 그대로/],absent:/지금 내 차례인 일이 없어요/},
  ];
  for(const {data,matches,absent}of cases){const f=nextFixture(),pending=f.run('requestMarinNext()');f.requests[0].resolve({data});await pending;for(const pattern of matches)assert.match(f.root.innerHTML,pattern);assert.doesNotMatch(f.root.innerHTML,absent);}
});

test('unsafe workspace destinations are rejected even when source revalidation says confirmed',async()=>{
  const unsafe=['https://evil.example/?tab=workroom&section=clients&project=p','//evil.example/?tab=workroom&section=clients&project=p','javascript:alert(1)','/?tab=settings','/?tab=workroom&section=clients','/?tab=workroom&section=tools&tool=automation','/?tab=social&section=accounts','/?tab=social&section=today#outside','/?tab=social&section=today\\outside','/?tab=social&section= today'];
  for(const href of unsafe){const f=nextFixture(),action={type:'workspace',label:'원본 열기',href};f.context.candidate=action;assert.equal(f.run('safeNextAction(candidate)'),null,href);f.context.key=nextCandidate().key;const pending=f.run('openMarinNext(key)');f.requests[0].resolve(nextResponse({candidateCheck:{status:'confirmed',candidate:nextCandidate({action})}}));await pending;assert.deepEqual(f.opened,[],href);assert.deepEqual(f.navigated,[],href);}
  for(const href of ['/?tab=workroom&section=clients&project=p&message=m','/?tab=workroom&section=tools&tool=publication&publicationAction=review&packageId=p','/?tab=social&section=today','/?tab=social&section=fix']){const f=nextFixture();f.context.candidate={type:'workspace',label:'원본',href};assert.equal(f.run('safeNextAction(candidate).href'),href);}
});

test('a failed or malformed recommendation response keeps exclusions and offers retry without declaring no work',async()=>{
  for(const malformed of [false,true]){const f=nextFixture();f.next.excluded=['client:one:version-1'];const pending=f.run('requestMarinNext()');if(malformed)f.requests[0].resolve({data:{status:'ready'}});else f.requests[0].reject(new Error('일시 연결 오류'));await pending;
    assert.equal(f.next.pending,false);assert.equal(f.next.data,null);assert.deepEqual(plain(f.next.excluded),['client:one:version-1']);assert.match(f.root.innerHTML,/role="alert"/);assert.match(f.root.innerHTML,/새로 확인/);assert.doesNotMatch(f.root.innerHTML,/지금 내 차례인 일이 없어요/);
    const retry=f.run('requestMarinNext()');assert.deepEqual(plain(f.requests[1].body.exclusions),['client:one:version-1']);f.requests[1].resolve(nextResponse());await retry;assert.equal(f.next.error,'');assert.equal(f.next.data.status,'ready');assert.equal(f.requests.length,2);
  }
});

test('a background home repaint preserves the focused recommendation and expanded alternatives',()=>{
  const f=nextFixture();f.next.started=true;f.next.data=nextResponse({alternatives:[nextCandidate({key:'messenger:task-2:revision-1',title:'두 번째 후보'})]}).data;f.next.checkedAt=f.context.Date.now();
  const alternatives=f.element('details'),focused=f.element('button');alternatives.className='next-alternatives';alternatives.open=true;focused.dataset={action:'next-open',key:'messenger:task-2:revision-1'};focused.closest=selector=>selector==='[data-action]'?focused:null;f.root.append(focused);f.root.querySelector=selector=>selector==='.next-alternatives'?alternatives:null;focused.focus();
  let newRoot,newAlternative,newButton,markup='';
  const app={get innerHTML(){return markup;},set innerHTML(value){markup=value;newRoot=f.element('section');newRoot.id='next-action';newAlternative=f.element('details');newAlternative.className='next-alternatives';newAlternative.open=false;newButton=f.element('button');newButton.dataset={...focused.dataset};newButton.closest=selector=>selector==='[data-action]'?newButton:null;newRoot.append(newButton);newRoot.querySelector=selector=>selector==='.next-alternatives'?newAlternative:selector.includes('next-open')?newButton:null;newRoot.querySelectorAll=selector=>selector==='[data-action]'?[newButton]:[];f.nodes.set('next-action',newRoot);f.document.activeElement=f.document.body;},querySelectorAll:()=>[],contains:()=>true,querySelector:()=>newButton};
  Object.assign(f.context,{app,renderedTab:'home'});f.run(appSource.slice(appSource.indexOf('function shell('),appSource.indexOf('function render()')));f.run('workspaceRepaint.background=true;shell(marinHomePage())');
  assert.equal(f.document.activeElement,newButton,'polling must not drop keyboard focus from a recommendation to the page body');assert.equal(newAlternative.open,true,'polling must not collapse the candidate list the employee is reading');assert.equal(f.requests.length,0);
});

test('a background home repaint preserves focus on the direct Marin conversation summary',()=>{
  const f=nextFixture(),summary=f.element('summary');summary.matches=selector=>selector==='.next-assistant>summary';summary.focus();
  let replacement,markup='';
  f.document.querySelector=selector=>selector==='.next-assistant>summary'?replacement:null;
  const app={get innerHTML(){return markup;},set innerHTML(value){markup=value;replacement=f.element('summary');replacement.matches=summary.matches;f.document.activeElement=f.document.body;},querySelectorAll:()=>[],contains:()=>true,querySelector:()=>replacement};
  Object.assign(f.context,{app,renderedTab:'home'});f.run(appSource.slice(appSource.indexOf('function shell('),appSource.indexOf('function render()')));f.run('workspaceRepaint.background=true;shell(marinHomePage())');
  assert.equal(f.document.activeElement,replacement,'polling must keep the keyboard user at the direct conversation entry');assert.equal(f.requests.length,0);
});

const WORK_UUID_1='11111111-1111-4111-8111-111111111111';
const WORK_UUID_2='22222222-2222-4222-8222-222222222222';
const WORK_UUID_3='33333333-3333-4333-8333-333333333333';
const companyWorkCatalog={companies:[{id:'SHIFT',name:'SYNK SHIFT',features:['lectures'],roles:[['instructor','강사'],['lead','책임자'],['automation','자동화']]},{id:'PATH',name:'SYNK PATH',features:['path'],roles:[['counselor','상담 담당'],['lead','책임자']]},{id:'PULSE',name:'SYNK PULSE',features:['clients','production'],roles:[['pm','PM']]}],duties:[],classification:[]};

test('SHIFT and PATH staff load personal open schedules immediately on home without hiding today items behind 5 overdue items or unsafe hrefs',async()=>{
  const f=nextFixture({now:'2026-11-20T01:00:00.000Z'});
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.state.user={id:'staff-dual',name:'겸임 담당',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures','path'],companies:['SHIFT','PATH'],memberships:[{company:'SHIFT',role:'instructor'},{company:'PATH',role:'counselor'}],duties:[]}};
  const slot=f.element('section');slot.id='wa-mine-work';f.nodes.set('wa-mine-work',slot);
  const initialHtml=f.run('marinHomePage()');
  // 12-13 클라이언트 사무실: 받기 전에는 방 고르기와 목록 갈래 수가 「확인 중」이고, 0이라거나 일이 없다고 말하지 않는다. 3D 그림은 그리지 않는다.
  assert.match(initialHtml,/<option value="shift">ACADEMY \(확인 중\)<\/option>/);
  assert.match(initialHtml,/<option value="path">LIFE 유학 \(확인 중\)<\/option>/);
  assert.match(initialHtml,/data-view="turn" aria-pressed="true">내 차례 <span class="ws-n">확인 중<\/span>/);
  assert.doesNotMatch(initialHtml,/data-play=|\/ws-jelly\//);
  assert.match(initialHtml,/내 차례를 확인하는 중입니다/);
  assert.doesNotMatch(initialHtml,/내 차례인 일이 없습니다|<span class="ws-n">0<\/span>/);
  await tick();
  assert.equal(f.requests.length,1);
  assert.equal(f.requests[0].path,'/api/company-work/mine');
  assert.equal(f.requests[0].body,undefined);
  f.run('waSyncMine();void waLoadMine()');
  assert.equal(f.requests.length,1,'in-flight personal schedule lookup is deduplicated');
  const overdue=Array.from({length:6},(_,i)=>({id:`00000000-0000-4000-8000-00000000000${i+1}`,company:'SHIFT',title:`지난 강의 ${i+1}`,date:`2026-11-1${i}`,revision:1,href:`/?tab=lectures&workId=00000000-0000-4000-8000-00000000000${i+1}`}));
  f.requests[0].resolve({
    companies:['SHIFT','PATH'],
    date:'2026-11-20',
    canAct:false,
    items:[
      ...overdue,
      {id:WORK_UUID_1,company:'SHIFT',title:'오늘 자동화 실습 강의',date:'2026-11-20',revision:2,href:`/?tab=lectures&workId=${WORK_UUID_1}`},
      {id:WORK_UUID_2,company:'PATH',title:'다음 주 정착 상담',date:'2026-11-25',revision:1,href:`/?tab=path&workId=${WORK_UUID_2}`},
      {id:WORK_UUID_3,company:'PATH',title:'날짜 미정 상담',date:'',revision:1,href:'javascript:alert(1)'},
    ],
  });
  await tick();
  assert.equal(slot.getAttribute('aria-busy'),'false');
  assert.match(slot.innerHTML,/미완료 9건 · 오늘 1 · 지난 일정 6 · 예정 1 · 일정 미정 1/);
  assert.match(slot.innerHTML,/보기 전용 권한이에요/);
  const [beforeMore,moreMarkup='']=slot.innerHTML.split('<details');
  assert.match(beforeMore,/오늘 자동화 실습 강의/,'today schedule is never hidden behind 6 overdue items');
  assert.match(moreMarkup,/이후·미정 일정 2건 더 보기/);
  assert.match(moreMarkup,/다음 주 정착 상담/);
  assert.match(moreMarkup,/날짜 미정 상담/);
  assert.doesNotMatch(slot.innerHTML,/javascript:alert/);
  assert.doesNotMatch(slot.innerHTML,new RegExp(`data-work-id="${WORK_UUID_3}"`));
  // 11-24 사무실: 범위를 고르면 방 수도 그 회사 일정만 센다(지난 6 + 오늘 1 = SHIFT 7, PATH는 다음 주 · 날짜 미정뿐이라 0).
  // 12-13: 일정 묶음은 받았으니 SHIFT 방은 수를 말하고, 메신저는 아직 읽는 중이라 목록은 일이 없다고 하지 않는다. 다가오는 일정은 알아 둘 것에 고른 회사 것만 선다.
  f.run("wa.company='SHIFT'");assert.equal(f.run("wsRoomCount(workspaceTurnModel(),'shift')"),7);
  let page=f.run('marinHomePage()');assert.match(page,/<option value="shift">ACADEMY \(7\)<\/option>/);assert.match(page,/data-key="work:00000000-0000-4000-8000-000000000001"/);assert.doesNotMatch(page,/다음 주 정착 상담/);
  f.run("workspaceInbox.view='notes'");assert.doesNotMatch(f.run('marinHomePage()'),/다음 주 정착 상담/,'SHIFT를 고르면 PATH 일정은 알아 둘 것에도 없다');f.run("workspaceInbox.view='turn'");
  f.run("wa.company='PATH'");assert.equal(f.run("wsRoomCount(workspaceTurnModel(),'path')"),0);
  page=f.run('marinHomePage()');assert.match(page,/내 차례를 확인하는 중입니다/,'메신저를 아직 읽는 중이라 일이 없다고 하지 않는다');assert.doesNotMatch(page,/오늘 자동화 실습 강의/);
  f.run("workspaceInbox.view='notes'");assert.match(f.run('marinHomePage()'),/다음 주 정착 상담/,'PATH를 고르면 그 회사의 다가오는 일정이 알아 둘 것에 선다');f.run("workspaceInbox.view='turn'");
  assert.match(f.run("wsPropRows({kind:'schedule',row:{company:'PATH',date:''}},workspaceTurnModel()).find(([name])=>name==='부서')[1]"),/<span>LIFE<\/span>/,'일정 자세히는 회사 코드 대신 부서 이름을 적는다(2026-12-15)');
  assert.equal(f.requests.length,1,'switching scope reuses stamped personal schedule without extra GETs');
});

test('admin home, unassigned roles and public demo send 0 company-work requests, while errors stay distinct from empty lists and stale responses are dropped',async()=>{
  const admin=nextFixture();
  admin.state.data.workspaceCatalog=companyWorkCatalog;
  admin.state.user={id:'admin-1',name:'관리자',role:'admin',workspaceAccess:{configured:true,legacy:false,admin:true,features:['lectures','path','clients'],companies:['SHIFT','PATH','PULSE'],memberships:[],duties:[]}};
  const adminHtml=admin.run('marinHomePage()');await tick();
  assert.equal(admin.requests.length,0);
  assert.doesNotMatch(adminHtml,/wa-mine-work/);
  // 11-24 사무실: 관리자 입구는 사무실 「바로 가기」가 아니라 왼쪽 메뉴 「관리」 묶음에 있다(workspace-shell-client 시험이 소속별 메뉴 표로 본다).
  assert.match(adminHtml,/id="ws-inbox"/);assert.doesNotMatch(adminHtml,/wa-primary-entry/);

  const demo=nextFixture();
  demo.state.data.workspaceCatalog=companyWorkCatalog;
  demo.state.user={id:'demo-instructor',name:'데모 강사',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  demo.context.isDemoMode=()=>true;demo.next.started=true;
  const demoHtml=demo.run('marinHomePage()');demo.run('syncMarinNext()');await tick();
  assert.equal(demo.requests.length,0,'public demo sends 0 authenticated requests');
  assert.doesNotMatch(demoHtml,/wa-mine-work/);

  const f=nextFixture();
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.state.user={id:'inst-a',name:'강사 가',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  const slot=f.element('section');slot.id='wa-mine-work';f.nodes.set('wa-mine-work',slot);
  const stale=f.run('waLoadMine()');
  f.state.user={id:'inst-b',name:'강사 나',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  f.run('waNormalizeView()');
  const failed=f.run('waLoadMine()');
  f.requests[0].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[{id:WORK_UUID_1,company:'SHIFT',title:'이전 계정 강의',date:'2026-11-20',revision:1,href:`/?tab=lectures&workId=${WORK_UUID_1}`}]});
  await stale;
  assert.doesNotMatch(slot.innerHTML,/이전 계정 강의/);
  f.requests[1].reject(new Error('일시 조회 실패'));
  await failed;
  assert.match(slot.innerHTML,/role="alert"/);
  assert.match(slot.innerHTML,/일시 조회 실패/);
  assert.doesNotMatch(slot.innerHTML,/남은 미완료 강의 일정이 없어요/);
  const recovered=f.run('waLoadMine({force:true})');
  f.requests[2].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[]});
  await recovered;
  assert.doesNotMatch(slot.innerHTML,/일시 조회 실패/);
  assert.match(slot.innerHTML,/남은 미완료 강의 일정이 없어요/);
});

test('personal schedule refresh keeps keyboard focus during and after delayed responses, ignores duplicate activation, supports repeat and error retry, and never steals external focus',async()=>{
  const f=fixture({withAccessEvents:true});
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.state.user={id:'inst-focus',name:'강사 포커스',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  const slot=f.element('section');slot.id='wa-mine-work';
  let html='',buttons=[];
  Object.defineProperty(slot,'innerHTML',{
    get:()=>html,
    set(value){
      html=String(value);
      if(buttons.includes(f.document.activeElement))f.document.activeElement=f.document.body;
      for(const prev of buttons)prev.isConnected=false;
      buttons=[...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([,attrs,label])=>{
        const btn=f.element('button');
        btn.parentElement=slot;
        btn.textContent=label.replace(/<[^>]+>/g,'');
        const action=attrs.match(/data-action="([^"]+)"/)?.[1];
        const company=attrs.match(/data-company="([^"]+)"/)?.[1];
        const workId=attrs.match(/data-work-id="([^"]+)"/)?.[1];
        const cls=attrs.match(/class="([^"]+)"/)?.[1]||'';
        const ariaDisabled=attrs.match(/aria-disabled="([^"]+)"/)?.[1];
        for(const c of cls.split(/\s+/).filter(Boolean))btn.classList.add(c);
        if(action)btn.dataset.action=action;
        if(company)btn.dataset.company=company;
        if(workId)btn.dataset.workId=workId;
        if(ariaDisabled)btn.setAttribute('aria-disabled',ariaDisabled);
        btn.disabled=/\sdisabled(?=[>\s]|$)/.test(attrs);
        const inError=btn.classList.contains('next-button')&&html.includes('class="wa-mine-error"');
        btn.focus=()=>{if(!btn.disabled&&btn.isConnected)f.document.activeElement=btn;};
        btn.closest=sel=>sel==='[data-action]'&&action?btn:sel==='.wa-mine-error'&&inError?slot:null;
        return btn;
      });
      slot.children=buttons;
    },
  });
  slot.contains=target=>target===slot||buttons.includes(target);
  slot.querySelectorAll=sel=>sel==='[data-action]'?buttons.filter(b=>b.dataset.action):[];
  slot.querySelector=sel=>{
    if(sel==='[data-action="wa-mine-refresh"]:not(:disabled)')return buttons.find(b=>b.dataset.action==='wa-mine-refresh'&&!b.disabled)||null;
    if(sel==='[data-action="wa-mine-refresh"]')return buttons.find(b=>b.dataset.action==='wa-mine-refresh')||null;
    return null;
  };
  f.nodes.set('wa-mine-work',slot);
  const click=target=>f.dispatch('click',target,{button:0,defaultPrevented:false,stopImmediatePropagation(){},stopPropagation(){}});
  const input=f.nodes.get('marin-input');
  input.focus();

  slot.innerHTML=f.run('waMineInnerHtml()');
  f.run('waQueueMineLoad()');
  await tick();
  assert.equal(f.requests.length,1);
  assert.equal(f.document.activeElement,input,'initial load does not steal external focus');
  f.requests[0].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[{id:WORK_UUID_1,company:'SHIFT',title:'오전 강의',date:'2026-11-20',revision:1,href:`/?tab=lectures&workId=${WORK_UUID_1}`}]});
  await tick();
  assert.equal(f.document.activeElement,input,'resolving initial load keeps external focus');

  f.run('wa.mineCheckedAt=1;waSyncMine()');
  assert.equal(f.requests.length,2);
  assert.equal(f.document.activeElement,input,'stale auto-refresh does not steal external focus');
  f.requests[1].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[{id:WORK_UUID_1,company:'SHIFT',title:'오전 강의',date:'2026-11-20',revision:1,href:`/?tab=lectures&workId=${WORK_UUID_1}`}]});
  await tick();
  assert.equal(f.document.activeElement,input);

  const refreshBtn=buttons.find(b=>b.dataset.action==='wa-mine-refresh');
  refreshBtn.focus();
  click(f.document.activeElement);
  assert.equal(f.requests.length,3);
  assert.notEqual(f.document.activeElement,f.document.body,'focus stays off document.body during pending refresh');
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),'true');

  click(f.document.activeElement);
  assert.equal(f.requests.length,3,'duplicate activation while aria-disabled is ignored');

  await tick();
  f.requests[2].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[{id:WORK_UUID_1,company:'SHIFT',title:'오전 강의 갱신',date:'2026-11-20',revision:2,href:`/?tab=lectures&workId=${WORK_UUID_1}`}]});
  await tick();
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh','focus remains on refresh button after delayed response');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),null);

  click(f.document.activeElement);
  assert.equal(f.requests.length,4,'repeated activation in place triggers another refresh');
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),'true');
  f.requests[3].reject(new Error('일시 네트워크 오류'));
  await tick();
  assert.match(slot.innerHTML,/일시 네트워크 오류/);
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh','focus stays on refresh button when refresh fails');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),null);

  const retryBtn=buttons.find(b=>b.classList.contains('next-button'));
  assert.ok(retryBtn);
  retryBtn.focus();
  click(f.document.activeElement);
  assert.equal(f.requests.length,5);
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh','focus stays on refresh control during error retry');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),'true');
  f.requests[4].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[]});
  await tick();
  assert.match(slot.innerHTML,/남은 미완료 강의 일정이 없어요/);
  assert.equal(f.document.activeElement.dataset.action,'wa-mine-refresh','focus stays on refresh button after error recovery');
  assert.equal(f.document.activeElement.getAttribute('aria-disabled'),null);

  click(f.document.activeElement);
  assert.equal(f.requests.length,6);
  input.focus();
  f.requests[5].resolve({companies:['SHIFT'],date:'2026-11-20',canAct:true,items:[]});
  await tick();
  assert.equal(f.document.activeElement,input,'moving focus outside while pending is respected on completion');
});

test('recommendations accept only strict workId links, match actual coverage in partial and empty states, and rename messenger-only all-work link',async()=>{
  const f=nextFixture();
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.state.user={id:'inst-a',name:'강사',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  for(const valid of [`/?tab=lectures&workId=${WORK_UUID_1}`,`/?tab=path&workId=${WORK_UUID_2}`]){
    f.context.candidate={type:'workspace',label:'일정 열기',href:valid};
    assert.equal(f.run('safeNextAction(candidate)?.href'),valid);
  }
  for(const rejected of [
    '/?tab=lectures',
    `/?tab=lectures&item=${WORK_UUID_1}`,
    '/?tab=lectures&workId=not-a-uuid',
    `/?tab=lectures&workId=${WORK_UUID_1}&workId=${WORK_UUID_2}`,
    `/?tab=lectures&workId=${WORK_UUID_1}&extra=1`,
    `/?tab=lectures&workId=${WORK_UUID_1}#card`,
    `/?workId=${WORK_UUID_1}&tab=lectures`,
    '/?tab=lectures&workId=%311111111-1111-4111-8111-111111111111',
  ]){
    f.context.candidate={type:'workspace',label:'일정 열기',href:rejected};
    assert.equal(f.run('safeNextAction(candidate)'),null,rejected);
  }
  const emptyPending=f.run('requestMarinNext()');
  f.requests[0].resolve({data:{status:'empty',generatedAt:'2026-11-20T03:00:00.000Z',coverage:{messenger:{status:'ok'},lectures:{status:'ok'}},totalCount:0,excludedCount:0,unavailableCount:0,next:null,alternatives:[]}});
  await emptyPending;
  assert.match(f.root.innerHTML,/대화 업무, 강의 일정에서 확인했어요/);
  assert.doesNotMatch(f.root.innerHTML,/고객 프로젝트|게시·SNS|전체 업무 보기/);
  assert.match(f.root.innerHTML,/대화 업무 보기/);
  assert.match(f.root.innerHTML,/강의 일정 보기/);

  const partialPending=f.run('requestMarinNext()');
  f.requests[1].resolve({data:{
    status:'partial',
    generatedAt:'2026-11-20T03:05:00.000Z',
    coverage:{messenger:{status:'ok'},lectures:{status:'error'}},
    totalCount:1,
    excludedCount:0,
    unavailableCount:0,
    next:nextCandidate(),
    today:[{key:`lectures:${WORK_UUID_1}:rev-1`,source:'lectures',title:'오늘 필수 강의',context:'SHIFT 강의',due:{label:'강의 일정',precision:'date',value:'2026-11-20'},action:{type:'workspace',label:'강의 열기',href:`/?tab=lectures&workId=${WORK_UUID_1}`}}],
    alternatives:[],
  }});
  await partialPending;
  assert.match(f.root.innerHTML,/확인: 대화 업무 · 미확인: 강의 일정/);
  assert.match(f.root.innerHTML,/오늘 내 일정[\s\S]*오늘 필수 강의/);
  assert.match(f.root.innerHTML,/강의 일정 · 2026-11-20/);
  assert.doesNotMatch(f.root.innerHTML,/강의 일정 · 강의 일정/);

  f.click('next-open',`lectures:${WORK_UUID_1}:rev-1`);
  f.requests[2].resolve(nextResponse({candidateCheck:{status:'confirmed',candidate:{key:`lectures:${WORK_UUID_1}:rev-1`,source:'lectures',title:'오늘 필수 강의',action:{type:'workspace',label:'강의 열기',href:`/?tab=lectures&workId=${WORK_UUID_1}`}}}}));
  await tick();
  assert.deepEqual(f.navigated,[`/?tab=lectures&workId=${WORK_UUID_1}`]);
});

test('direct workId routes, home clicks and popstate verify fresh company records, focus the card heading once, and explain done, missing or unauthorized targets',async()=>{
  const setupWorkEnv=url=>{
    const f=nextFixture({url,withAccessEvents:true});
    let markup='';
    f.state.data.workspaceCatalog=companyWorkCatalog;
    f.context.pageHeading=(eyebrow,title,_s,action='')=>`<header data-eyebrow="${eyebrow}"><h1>${title}</h1>${action}</header>`;
    f.context.empty=(title,copy,action='')=>`<div class="empty"><h2>${title}</h2><p>${copy}</p>${action}</div>`;
    f.context.render=()=>{if(['lectures','path'].includes(f.state.tab))markup=f.run('waWorkPage()');else if(f.state.tab==='home')markup=f.run('marinHomePage()');f.renders.push({tab:f.state.tab});};
    f.context.renderBackground=()=>f.context.render();
    return{f,getMarkup:()=>markup,setMarkup:v=>{markup=v;}};
  };

  // 1. Direct open -> fresh GET, focus once, no re-scroll on background repaint, no auto-save
  const openCase=setupWorkEnv(`http://localhost:4191/?tab=lectures&workId=${WORK_UUID_1}`);
  openCase.f.state.user={id:'inst-1',name:'강사',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]}};
  const heading=openCase.f.element('h2');heading.id=`wa-work-heading-${WORK_UUID_1}`;openCase.f.nodes.set(heading.id,heading);
  let focusCount=0;const origFocus=heading.focus;heading.focus=opts=>{focusCount++;origFocus(opts);};
  openCase.f.run('waNormalizeView()');assert.equal(openCase.f.state.tab,'lectures');
  openCase.f.context.render();await tick();
  assert.equal(openCase.f.requests.length,1);assert.equal(openCase.f.requests[0].path,'/api/company-work/SHIFT');
  openCase.f.requests[0].resolve({company:'SHIFT',canWrite:true,items:[{id:WORK_UUID_1,title:'직무 자동화 실습',date:'2026-11-20',status:'open',ownerName:'강사',note:'자료 점검',revision:3}]});
  await tick();
  assert.match(openCase.getMarkup(),/wa-work-item is-target/);
  assert.match(openCase.getMarkup(),/data-eyebrow="ACADEMY"[\s\S]*내 기록과 ACADEMY 책임자·관리자만[\s\S]*<span>ACADEMY 강의<\/span>/);
  assert.match(openCase.getMarkup(),/선택한 일정/);
  assert.equal(focusCount,1);assert.equal(openCase.f.document.activeElement,heading);
  const otherControl=openCase.f.element('button');otherControl.focus();
  openCase.f.context.renderBackground();await tick();
  assert.equal(focusCount,1,'background repaint must not steal focus or scroll again');
  assert.equal(openCase.f.document.activeElement,otherControl);
  assert.equal(openCase.f.requests.length,1,'opening a card never auto-edits or saves');

  // 2. Completed item & popstate navigation on PATH
  const pathCase=setupWorkEnv('http://localhost:4191/?tab=home');
  pathCase.f.state.user={id:'path-1',name:'상담사',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['path'],companies:['PATH'],memberships:[{company:'PATH',role:'counselor'}],duties:[]}};
  const pathHeading=pathCase.f.element('h2');pathHeading.id=`wa-work-heading-${WORK_UUID_2}`;pathCase.f.nodes.set(pathHeading.id,pathHeading);
  pathCase.f.run('waNormalizeView()');
  pathCase.f.location.href=`http://localhost:4191/?tab=path&workId=${WORK_UUID_2}`;
  for(const row of pathCase.f.windowHandlers.filter(r=>r.type==='popstate'))row.handler({});
  assert.equal(pathCase.f.state.tab,'path');
  assert.equal(pathCase.f.renders.at(-1)?.tab,'path','popstate itself renders the destination');
  await tick();
  const pathReq=pathCase.f.requests.find(r=>r.path==='/api/company-work/PATH');
  assert.ok(pathReq);
  pathReq.resolve({company:'PATH',canWrite:true,items:[{id:WORK_UUID_2,title:'완료된 체류 상담',date:'2026-11-18',status:'done',ownerName:'상담사',note:'',revision:4}]});
  await tick();
  assert.match(pathCase.getMarkup(),/이미 완료된 기록이에요/);
  assert.match(pathCase.getMarkup(),/data-eyebrow="LIFE"[\s\S]*내 기록과 LIFE 책임자·관리자만[\s\S]*<span>LIFE 상담·정착 지원<\/span>/);
  assert.match(pathCase.getMarkup(),/status-badge good[\s\S]*완료/);
  assert.equal(pathCase.f.document.activeElement,pathHeading);

  // 3. Missing item & invalid query
  const missingCase=setupWorkEnv(`http://localhost:4191/?tab=lectures&workId=${WORK_UUID_3}`);
  missingCase.f.state.user=openCase.f.state.user;
  missingCase.f.run('waNormalizeView()');missingCase.f.context.render();await tick();
  missingCase.f.requests[0].resolve({company:'SHIFT',canWrite:true,items:[{id:WORK_UUID_1,title:'남아 있는 강의',date:'2026-11-22',status:'open',ownerName:'강사',note:'',revision:1}]});
  await tick();
  assert.match(missingCase.getMarkup(),/찾으시는 일정이 없거나 삭제·권한 변경으로 열람할 수 없어요/);
  assert.match(missingCase.getMarkup(),/남아 있는 강의/);

  const invalidCase=setupWorkEnv('http://localhost:4191/?tab=lectures&workId=invalid');
  invalidCase.f.state.user=openCase.f.state.user;
  invalidCase.f.run('waNormalizeView()');invalidCase.f.context.render();
  assert.match(invalidCase.getMarkup(),/유효하지 않은 업무 연결이에요/);
  assert.equal(invalidCase.f.location.search,'?tab=lectures');

  // 4. Unauthorized / other company deep link redirects to home with clear notice
  const denied=setupWorkEnv(`http://localhost:4191/?tab=lectures&workId=${WORK_UUID_1}`);
  denied.f.state.user=pathCase.f.state.user;
  denied.f.run('waNormalizeView()');
  assert.equal(denied.f.state.tab,'home');
  denied.f.context.render();
  assert.match(denied.getMarkup(),/ACADEMY AI 강의 일정 열람 권한이 없거나 다른 회사의 업무예요/);
});

test('an owned schedule opens from home, header exits it, and browser history restores the displayed tab',()=>{
  const f=fixture({url:'http://localhost:4191/?tab=home',withAccessEvents:true});
  f.state.user.workspaceAccess={configured:true,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]};
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.context.reportTabs=()=>false;
  f.context.render=()=>{
    f.run('waNormalizeView();syncWorkspaceLocation()');
    f.renders.push({tab:f.state.tab,workId:f.run('wa.workTarget?.workId')});
  };
  const clickListener=appSource.indexOf("document.addEventListener('click', async event =>");
  const changeListener=appSource.indexOf("document.addEventListener('change', async event =>",clickListener);
  f.run(appSource.slice(clickListener,changeListener));
  function clickControl(dataset){
    const control=f.element('button');
    control.dataset=dataset;
    control.closest=selector=>selector==='[data-action]'?control:null;
    f.dispatch('click',control);
  }
  f.context.render();
  clickControl({action:'wa-mine-open',company:'SHIFT',workId:WORK_UUID_1});
  assert.deepEqual(f.renders.at(-1),{tab:'lectures',workId:WORK_UUID_1});
  assert.equal(f.location.searchParams.get('workId'),WORK_UUID_1);
  f.context.history.back();
  assert.deepEqual(f.renders.at(-1),{tab:'home',workId:undefined});
  f.context.history.forward();
  assert.deepEqual(f.renders.at(-1),{tab:'lectures',workId:WORK_UUID_1});
  clickControl({action:'tab',tab:'home'});
  assert.deepEqual(f.renders.at(-1),{tab:'home',workId:undefined});
  assert.equal(f.location.search,'?tab=home');

  const project=fixture({url:'http://localhost:4191/?tab=lectures&project=qa-project',withAccessEvents:true});
  project.state.user.workspaceAccess=f.state.user.workspaceAccess;
  project.state.data.workspaceCatalog=companyWorkCatalog;
  project.run("selectWorkspaceView('lectures');waNormalizeView();syncWorkspaceLocation()");
  assert.equal(project.state.tab,'lectures');
  assert.equal(project.run('wa.workTarget'),null);
  assert.equal(project.run('wa.workTargetNotice'),'');
  assert.equal(project.location.searchParams.get('project'),'qa-project');
});

test('11-24 메뉴 「내 차례」 수는 사무실 밖 화면에서도 SHIFT · PATH 일정을 읽어 사무실과 같은 수를 보인다',async()=>{
  const f=nextFixture({now:'2026-11-20T01:00:00.000Z'});
  f.state.data.workspaceCatalog=companyWorkCatalog;
  f.state.user={id:'staff-dual',name:'겸임 담당',role:'member',workspaceAccess:{configured:true,legacy:false,admin:false,features:['lectures','path'],companies:['SHIFT','PATH'],memberships:[{company:'SHIFT',role:'instructor'},{company:'PATH',role:'counselor'}],duties:[]}};
  f.state.tab='settings';
  f.run('workspaceTurnEnsure()');await tick();
  const mine=()=>f.requests.filter(request=>request.path==='/api/company-work/mine');
  assert.equal(mine().length,1,'사무실이 아니어도 일정을 읽는다');
  mine()[0].resolve({companies:['SHIFT','PATH'],canAct:true,date:'2026-11-20',items:[{id:WORK_UUID_1,company:'SHIFT',title:'오늘 강의',date:'2026-11-20',revision:1,href:''},{id:WORK_UUID_2,company:'PATH',title:'지난 상담',date:'2026-11-18',revision:1,href:''}]});
  await tick();await tick();
  assert.equal(f.run('workspaceTurnTotal()'),2,'메뉴 수에 오늘 · 지난 일정이 든다');
  f.run('workspaceTurnEnsure()');await tick();
  assert.equal(mine().length,1,'60초 안에는 다시 읽지 않는다');
});

test('a session refresh for the same employee starts a fresh schedule lookup after the stale response',async()=>{
  const f=fixture({url:'http://localhost:4191/?tab=home'});
  f.state.user.workspaceAccess={configured:true,features:['lectures'],companies:['SHIFT'],memberships:[{company:'SHIFT',role:'instructor'}],duties:[]};
  f.state.data.workspaceCatalog=companyWorkCatalog;
  const slot=f.element('section');slot.id='wa-mine-work';f.nodes.set(slot.id,slot);
  f.context.companyAuthSnapshot=()=>({userId:f.state.user.id,csrf:f.state.csrf});
  f.context.companyAuthCurrent=snapshot=>snapshot.userId===f.state.user.id&&snapshot.csrf===f.state.csrf;
  f.run('waNormalizeView()');
  const first=f.run('waLoadMine()');
  f.state.csrf='updated-test-csrf';
  f.requests[0].resolve({companies:['SHIFT'],canAct:true,date:'2026-11-20',items:[]});
  await first;
  assert.deepEqual(f.requests.map(request=>request.path),['/api/company-work/mine','/api/company-work/mine']);
  f.requests[1].resolve({companies:['SHIFT'],canAct:true,date:'2026-11-20',items:[]});
  await tick();
  assert.equal(f.run('wa.mineLoading'),false);
  assert.match(slot.innerHTML,/남은 미완료 강의 일정이 없어요/);
});

// ── 11-24 다시 짓기(시안 F · 설계 12절): 왼쪽 메뉴 · 아래 탭 · 「더보기」 시트 · 받은편지함 ──
const shellRows=[
  ['관리자',{role:'admin'}],
  ['미지정',{role:'member'}],
  // 오프라인 학원(LAB) 소속은 2026-12-16에 걷어 내 읽을 때 빠진다. 그것만 남은 직원은 어느 회사 도구도 열지 않는다.
  ['예전 LAB 소속',{memberships:[['LAB','teacher']]}],
  ['PATH 상담',{memberships:[['PATH','counselor']]}],
  ['SHIFT 강사',{memberships:[['SHIFT','instructor']]}],
  ['SHIFT 자동화',{memberships:[['SHIFT','automation']]}],
  ['PULSE 제작',{memberships:[['PULSE','producer']]}],
  ['SNS 담당',{memberships:[['SHIFT','automation']],duties:['social']}],
  ['겸임 · 모두',{memberships:[['SHIFT','instructor'],['PULSE','producer']],scope:'all'}],
  ['겸임 · SHIFT',{memberships:[['SHIFT','instructor'],['PULSE','producer']],scope:'SHIFT'}],
  ['겸임 · PULSE',{memberships:[['SHIFT','instructor'],['PULSE','producer']],scope:'PULSE'}],
  ['보기 전용',{role:'viewer'}],
];
function shellFixture({role='member',memberships,duties=[],scope='all'}={}){
  const f=fixture(),opened=[];let dialog='';
  const raw={id:'crew-'+role,name:'크루',role,active:true,...(memberships?{workspaceProfile:{version:1,revision:1,memberships:memberships.map(([company,r])=>({company,role:r})),duties}}:{})};
  f.state.user={id:raw.id,name:'크루',role,workspaceAccess:workspaceAccess(raw)};
  f.state.data.workspaceCatalog={companies:WORKSPACE_COMPANIES,duties:WORKSPACE_DUTIES,classification:[]};
  Object.assign(f.context,{workspaceTurnEnsure(){},modal:(_title,_sub,html)=>{dialog=html;},closeModal(){f.context.closed=(f.context.closed||0)+1;},button:(label,action)=>`<button type="button" data-action="${action}">${label}</button>`});
  f.run(`wa.userId=state.user.id;wa.company=${JSON.stringify(scope)}`);
  return {...f,opened,dialog:()=>{dialog='';f.run('marinAccountDialog()');return dialog;}};
}
// 단추 · 링크 하나를 「어디로 가는가」 한 낱말로 줄인다: tab:X · workroom:X · social:X · panel:X · 그 밖의 동작 이름.
function shellDestinations(html){
  const out=new Set();
  for(const [tag] of html.matchAll(/<(?:a|button)\b[^>]*>/g)){
    const attr=name=>tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]??null;
    const action=attr('data-action'),tab=attr('data-tab'),href=attr('href');
    if(action==='tab'||action==='command-tab')out.add('tab:'+tab);
    else if(action==='wa-open')out.add(tab+':'+attr('data-section'));
    else if(action==='workroom-view')out.add('workroom:'+tab);
    else if(action==='social-view')out.add('social:'+attr('data-view'));
    else if(action==='marin-workroom-panel')out.add('panel:'+attr('data-panel'));
    else if(action)out.add(action);
    else if(href)out.add('href:'+href);
  }
  for(const local of ['workspace-tools-close','workspace-tools-toggle'])out.delete(local);
  return out;
}
const shellTabs=set=>[...set].filter(key=>key.startsWith('tab:')).sort();
// 2026-12-07 통합 개편: 고객(crm), 수집함(research), 운영 현황(ops-health) 허브와 로그인 전원 내 글감(workroom/stories)이 서랍과 사이드바에 동일하게 반영된다.
const FROZEN_DRAWER={
  "관리자":["account-login-info","command","device-notifications-open","href:/trial-feedback/","invite","logout","panel:saved","panel:tasks","social:map","social:today","synk-id-account","tab:admin","tab:crm","tab:home","tab:lectures","tab:members","tab:messenger","tab:ops-health","tab:path","tab:research","tab:settings","tab:social","tab:trainers","tab:workroom","wa-invites","workroom:desk","workroom:pages","workroom:tools","workroom:trends"],
  "미지정":["account-login-info","command","device-notifications-open","href:/trial-feedback/","logout","panel:saved","panel:tasks","social:map","social:today","synk-id-account","tab:crm","tab:home","tab:members","tab:messenger","tab:research","tab:social","tab:workroom","workroom:desk","workroom:pages","workroom:tools","workroom:trends"],
  "예전 LAB 소속":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:home","tab:members","tab:messenger","tab:workroom"],
  "PATH 상담":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:members","tab:messenger","tab:path","tab:workroom"],
  "SHIFT 강사":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:lectures","tab:members","tab:messenger","tab:workroom"],
  "SHIFT 자동화":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:home","tab:members","tab:messenger","tab:workroom"],
  "PULSE 제작":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:members","tab:messenger","tab:research","tab:workroom","workroom:desk","workroom:tools","workroom:trends"],
  "SNS 담당":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","social:map","social:today","synk-id-account","tab:home","tab:members","tab:messenger","tab:research","tab:social","tab:workroom","workroom:desk","workroom:pages","workroom:tools","workroom:trends"],
  "겸임 · 모두":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:lectures","tab:members","tab:messenger","tab:research","tab:workroom","workroom:desk","workroom:tools","workroom:trends"],
  "겸임 · SHIFT":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:lectures","tab:members","tab:messenger","tab:workroom"],
  "겸임 · PULSE":["account-login-info","command","device-notifications-open","logout","panel:saved","panel:tasks","synk-id-account","tab:crm","tab:home","tab:members","tab:messenger","tab:research","tab:workroom","workroom:desk","workroom:tools","workroom:trends"],
  "보기 전용":["account-login-info","command","device-notifications-open","href:/trial-feedback/","logout","panel:saved","panel:tasks","social:map","social:today","synk-id-account","tab:crm","tab:home","tab:members","tab:messenger","tab:research","tab:social","tab:workroom","workroom:desk","workroom:pages","workroom:tools","workroom:trends"],
};

test('every membership reaches exactly the frozen drawer destinations: 1440 through the side menu and account menu, 390 through the bottom tabs and the more sheet',()=>{
  const drawers={};
  for(const [name,row] of shellRows){
    const f=shellFixture(row);f.state.tab='home';
    const drawer=shellDestinations(f.run('workspaceToolsDrawer(false)'));drawers[name]=[...drawer].sort();
    assert.deepEqual(drawers[name],FROZEN_DRAWER[name],name+': the more sheet keeps the frozen drawer');
    const utilityGroup=/<section class="ws-tools-group" data-tools-group="utility"[\s\S]*?<\/section>/.exec(f.run('workspaceToolsDrawer(false)'))?.[0]||'';
    assert.ok(!utilityGroup||/data-tab="/.test(utilityGroup),name+': 회사와 관리 묶음은 단추가 있을 때만 그린다');
    // 1440: 메뉴(사무실 · 만들기 · SNS를 골랐을 때의 하위 줄까지) ∪ 계정 메뉴
    const side=new Set();
    for(const view of ['home','workroom','social']){f.state.tab=view;for(const key of shellDestinations(f.run('workspaceSideNav(false)')))side.add(key);}
    f.state.tab='home';for(const key of shellDestinations(f.dialog()))side.add(key);
    // 12-13 클라이언트 틀: 찾기와 명령(Ctrl K)은 제목줄 가운데에 있다
    const title=shellDestinations(f.run('workspaceTitleBar(false)'));for(const key of title)side.add(key);
    const missing=[...drawer].filter(key=>!side.has(key));
    assert.deepEqual(missing,[],name+': 1440 side menu plus account menu reach every drawer destination');
    assert.deepEqual(shellTabs(side),shellTabs(drawer),name+': the side menu shows no tab the drawer does not allow');
    assert.ok(title.has('command'),name+': 찾기와 명령 is on the title bar');assert.ok(side.has('tab:home'),name+': 사무실, which is 내 차례 (12-13 one office), is in the side menu');
    // 390: 아래 탭 ∪ 시트. 아래 탭은 허용된 탭만, SNS는 허용될 때만, 「더보기」는 늘 있다.
    const barHtml=f.run('workspaceTabBar(false)'),bar=shellDestinations(barHtml);
    assert.match(barHtml,/id="ws-tools-toggle"[^>]*aria-controls="ws-tools-drawer"/,name+': 더보기 opens the sheet');
    assert.deepEqual(shellTabs(bar).filter(key=>!drawer.has(key)),[],name+': bottom tabs only show allowed tabs');
    assert.equal(bar.has('tab:crm'),drawer.has('tab:crm'),name+': 고객 tab follows the CRM permission');
    assert.ok(bar.has('tab:home'),name+': 사무실 is a bottom tab');assert.match(barHtml,/data-tab="home"[^>]*>[\s\S]*?data-ws-turn-count/,name+': the 사무실 tab carries the 내 차례 count');
  }
  // 관리 묶음 · 초대 둘은 관리자에게만.
  const admin=shellFixture({role:'admin'}),member=shellFixture({memberships:[['SHIFT','instructor']]});
  // 12-14 여섯째 판: 「관리」 묶음은 접는 단추다(펼침은 이 기기에 기억)
  assert.match(admin.run('workspaceSideNav(false)'),/<button type="button" class="ws-side-head v5-fold" data-action="ws-side-fold" aria-expanded="(?:true|false)" aria-controls="ws-side-admin"><span>관리<\/span>[\s\S]*<ul class="ws-side-list" id="ws-side-admin"[^>]*>[\s\S]*data-tab="admin"[\s\S]*data-tab="ops-health"[\s\S]*data-tab="settings"/);
  assert.doesNotMatch(member.run('workspaceSideNav(false)'),/data-tab="admin"|data-tab="ops-health"/);
  assert.match(admin.dialog(),/data-action="invite"[\s\S]*data-action="wa-invites"/);assert.doesNotMatch(member.dialog(),/data-action="invite"|data-action="wa-invites"/);
  // 오프라인 학원의 수업, 학생 관리, 회사 안내는 2026-12-16에 걷어 내 사이드바 어디에도 없다.
  for(const crew of [member,admin])assert.doesNotMatch(crew.run('workspaceSideNav(false)'),/data-tab="(?:handbook|teaching|students)"/);
  // 콘텐츠 기획은 SNS 안에서 열리지만 하위 네 보기 어느 것도 아니다. 휴대폰 위쪽 줄처럼 왼쪽 메뉴도 아무 보기나 고른 것으로 그리지 않는다
  admin.context.socialWorkspaceSection=()=>'map';
  const subCurrent=tab=>{admin.state.tab=tab;return [...admin.run('workspaceSideNav(false)').matchAll(/<button type="button" class="ws-side-sublink"[^>]*data-view="([a-z]+)"[^>]*aria-current="page"/g)].map(m=>m[1]);};
  assert.deepEqual(subCurrent('social'),['map']);assert.deepEqual(subCurrent('content'),[]);admin.state.tab='home';
});

test('account menu 내 할 일 and 저장한 메시지 close the dialog and operate the messenger',()=>{
  for(const panel of ['tasks','saved']){
    const f=shellFixture({memberships:[['SHIFT','instructor']]});
    assert.match(f.dialog(),new RegExp(`data-action="marin-workroom-panel"\\s+data-panel="${panel}"`));
    const overlay=f.element('div'),button=f.element('button');button.dataset={action:'marin-workroom-panel',panel};
    button.closest=selector=>selector==='[data-action]'?button:selector==='#overlay'?overlay:null;
    f.dispatch('click',button);
    assert.equal(f.context.closed,1,panel+': the account dialog closes first');
    assert.equal(f.state.tab,'messenger',panel+': the messenger opens');
    assert.equal(f.run('workspaceModule.open.panel'),panel,panel+': the messenger receives the panel to show');
  }
});

// 12-13 「내 차례」는 사무실 하나다: 옛 받은편지함 주소(section=inbox&room=)와 openWorkspaceInbox()는 같은 사무실을 열고 방만 고른다.
// 결재판이 모달로 읽는 workspaceInbox.open은 켜지 않고, 주소와 기록도 늘리지 않는다(휴대폰 자세히 칸의 기록은 wsDetailHistory 하나가 맡는다).
test('the old inbox address and openWorkspaceInbox open the same office, pick only the known rooms, and add no history step',()=>{
  const f=fixture({withAccessEvents:true});f.state.tab='home';f.run('syncWorkspaceLocation()');
  const office=f.location.href;
  assert.equal(f.run("openWorkspaceInbox('path')"),true);
  assert.equal(f.location.href,office,'the office keeps its own address');
  assert.equal(f.run('workspaceInbox.open'),false,'the approvals board does not read the office as a modal');
  assert.equal(f.run('wsOffice.room'),'path');
  f.run("openWorkspaceInbox('evil')");assert.equal(f.run('wsOffice.room'),'','an unknown room means every room');
  f.run('closeWorkspaceInbox()');
  assert.equal(f.location.href,office,'still the office address');assert.equal(f.state.tab,'home');
  for(const [search,room] of [['?tab=home&section=inbox&room=path','path'],['?tab=home&section=inbox&room=evil',''],['?tab=home&section=inbox','']]){
    const g=fixture({url:'http://localhost:4191/'+search});g.state.tab='home';g.run('workspaceInboxFromLocation()');
    assert.equal(g.run('workspaceInbox.open'),false,search);assert.equal(g.run('wsOffice.room'),room,search);
  }
  const plain=fixture({url:'http://localhost:4191/?tab=home&room=path'});plain.state.tab='home';plain.run('workspaceInboxFromLocation()');
  assert.equal(plain.run('wsOffice.room'),'','room without section=inbox is ignored');
  // 첫 진입은 로그인 전에 주소를 읽는다: 로그인 뒤 첫 자료 모형이 계정을 맞춘 다음에도 고른 방과 새로 고치기 전 휴대폰에서 보던 일이 남는다
  const boot=fixture({url:'http://localhost:4191/?tab=home&section=inbox&room=path'}),user=boot.state.user;
  boot.state.user=null;boot.state.tab='home';boot.context.history.state={wsDetail:'chat:t9'};
  boot.run('workspaceInboxFromLocation()');
  boot.state.user=user;boot.run('workspaceTurnModel()');
  assert.equal(boot.run('wsOffice.room'),'path','the room from the old address survives the first account check');
  assert.equal(boot.run('workspaceInbox.sel'),'chat:t9','the item seen before the refresh is picked again');assert.equal(boot.run('workspaceInbox.detail'),true);
  // 다른 사람으로 다시 로그인하면 앞 주소의 고름을 다시 놓지 않는다
  boot.state.user={...user,id:'crew-b'};boot.run('workspaceTurnModel()');
  assert.equal(boot.run('wsOffice.room'),'');assert.equal(boot.run('workspaceInbox.sel'),'');
  // 오프라인 학원과 함께 걷어 낸 「한국어 교육」 방(lab)은 옛 주소로 와도 고르지 않는다(2026-12-16)
  const lab=fixture({url:'http://localhost:4191/?tab=home&section=inbox&room=lab'});lab.state.tab='home';
  assert.equal(lab.run("WORKSPACE_ROOM_IDS.includes('lab')||WS_ROOMS.some(room=>room.id==='lab')"),false,'the academy room is gone');
  lab.run('workspaceInboxFromLocation()');assert.equal(lab.run('wsOffice.room'),'');
  lab.run("openWorkspaceInbox('lab')");assert.equal(lab.run('wsOffice.room'),'');
});

// 카본 D: 기한과 받은 때의 「내일」 「어제」도 넘겨받은 기준일로 판정한다(기계 시계와 다른 날을 넘겨도 한 기준).
// 계정이 바뀌면 앞 사람의 되돌리기 알림과 열린 메뉴를 닫아, 다음 사람이 앞 사람의 되돌리기를 누르지 않게 한다.
test('due and received labels judge tomorrow and yesterday from the given day, and an account switch closes the last person\'s undo toast and menu',()=>{
  const f=fixture();
  assert.equal(f.run("wsDueText('2026-05-11','2026-05-10')"),'내일까지');
  assert.equal(f.run("wsDueText('2026-12-15','2026-05-10')"),'12월 15일까지','seven months later is not tomorrow');
  assert.equal(f.run("wsDueText('2026-05-09','2026-05-10')"),'5월 9일 지남');
  assert.equal(f.run("wsAtText('2026-05-09T10:00:00+09:00','2026-05-10')"),'어제');
  assert.equal(f.run("wsAtText('2026-05-08T10:00:00+09:00','2026-05-10')"),'5월 8일');
  assert.match(f.run("wsDueLong('2026-05-11','2026-05-10')"),/내일, 5월 11일 월요일/);
  assert.equal(f.run("wsDayShift('2026-12-31',1)"),'2027-01-01');
  assert.equal(f.run("wsDayShift('2026-03-01',-1)"),'2026-02-28');
  f.run("globalThis.undoRan=false;wsOfficeToast('나중에 볼 일로 옮겼습니다',{label:'되돌리기',run:()=>{globalThis.undoRan=true;}})");
  f.run("wsO.menu={hidden:false};wsO.menuFor='crm:1';wsO.focus='row';wsO.listY=320");
  assert.equal(f.run('wsO.toast.hidden'),false);
  f.state.user={...f.state.user,id:'crew-b'};f.run('wsTurnIdentity()');
  assert.equal(f.run('wsO.toast.hidden'),true,'the last person\'s undo toast closes');
  assert.equal(f.run('wsO.toastRun'),null,'its undo can no longer run');
  assert.equal(f.run('wsO.menu.hidden'),true,'the open row menu closes');
  assert.equal(f.run('wsO.menuFor'),'');assert.equal(f.run('wsO.focus'),'');assert.equal(f.run('wsO.listY'),null);
  assert.equal(f.run('globalThis.undoRan'),false);
});

// 카본 E: 고친 답장은 replies에 남아 그린 뒤 다시 채워지므로, 초점이 없으면 바깥 그리기를 막지 않는다(그만두기 단추가 없는 고객 문의가 옛 내용에 묶이지 않게).
// 다음 일 단추, 글쇠 밝힘, 커서 되살림, 글자 단위 자르기는 원문으로 확인한다.
test('an edited reply without focus no longer freezes the detail, and the chat and tip buttons declare the keys they really answer',()=>{
  const f=fixture();
  const field=(id,value,defaultValue='')=>({id,value,defaultValue});
  f.context.detailStub={contains:()=>false,querySelectorAll:()=>[field('ws-reply','고친 답장','AI 초안')]};
  assert.equal(f.run("wsOfficeEditing(detailStub,'crm:1')"),false,'an edited reply away from focus lets the new content in');
  f.context.detailStub={contains:()=>false,querySelectorAll:()=>[field('ws-client-note','고칠 점을 적는 중')]};
  assert.equal(f.run("wsOfficeEditing(detailStub,'tip:1')"),true,'a half-written change note still holds the detail');
  const home=readFileSync(new URL('./public/marin-home.js',import.meta.url),'utf8');
  assert.match(home,/const next=wsOfficeNextKey\(wsOfficeRows\(model\),item\.key\)\?/,'the tip footer shows the next button only when a next row exists');
  assert.doesNotMatch(home,/wsOfficeRows\(model\)\.some\(entry=>entry!==item\.key\)/);
  assert.match(home,/aria-keyshortcuts="\$\{acts\.length\?'R':'Control\+Enter R'\}"/,'a primary open-chat button names both keys');
  assert.match(home,/data-action="ws-chat-changes-confirm"[^>]*aria-keyshortcuts="Control\+Enter"/);
  assert.match(home,/snap\.id==='ws-client-note'\|\|snap\.id==='ws-reply'/,'the reply caret comes back after a full repaint');
  assert.match(home,/const chars=Array\.from\(String\(message\.body\|\|''\)\),said=chars\.slice\(0,4000\)\.join\(''\)\+\(chars\.length>4000\?'…':''\);/,'chat bodies are cut by characters, not code units, and say when they are cut');
  // 아스트라 GA2 GA3 GA4 GA5 GA9: 쓰던 답글을 지우지 않고, 0건이면 기억을 비우고, 파일만 단 답글도 보이고, 안내는 원래 글쓴이, 머리 수는 전체와 보이는 수를 가른다
  assert.match(home,/rest=String\(input\.value\|\|''\)\.trim\(\)\.replace\(/);
  assert.match(home,/if\(!\(count>0\)\)\{if\(hit\?\.list\?\.length&&!hit\.busy\)wsV6\.replies\.set\(id,\{busy:false,at:Date\.now\(\),count:0,list:\[\]\}\);return;\}/);
  assert.match(home,/function wsV6ReplyFiles\(files\)/);
  assert.match(home,/const to=String\(task\.message\?\.user\?\.name\|\|''\)\.trim\(\),hintText=to\?`\$\{to\} 님에게 답글`:'원문에 답글';/);
  assert.match(home,/`답글 \$\{all\}개 가운데 최근 \$\{shown\}개`/);
  assert.match(home,/if\(said\.trim\(\)\|\|files\.length\)out\.push\(wsV6Msg\(\{name:who\.name,at:message\.createdAt\|\|task\.createdAt,body:said,/,'an empty original message draws no empty card');
  // 답글 칸과 「…답글 쓰기」는 원래 글 번호가 숫자일 때만, 보내기도 번호 없이 대화방 새 글로 떨어지지 않는다
  assert.match(home,/function wsV6CanReply\(task\)\{return Boolean\(task\?\.channelId\)&&\/\^\[1-9\]\\d\*\$\/\.test\(String\(task\?\.messageId\|\|''\)\);\}/);
  assert.match(home,/const quick=wsV6CanReply\(task\)&&!ask\?/);
  assert.match(home,/if\(!wsV6CanReply\(task\)\)return;/);
  assert.doesNotMatch(home,/replyToId:[^,}]*:null/,'no fallback to a top-level message');
});

// 답장 칸에 미리 들어 있는 글의 이름(2026-12-25): 운영 승인함에 올라온 초안만 AI 초안이라 부른다. 값 이름이 없는 옛 서버의 글은 기본 답장이다
test('답장 칸은 운영 승인함에 올라온 글만 AI 초안이라 부르고, 정해 둔 글은 기본 답장, 저장해 둔 글은 저장한 답장이라 부른다',()=>{
  const f=fixture();f.state.user={...f.state.user,role:'admin'};
  const crm={id:'crm-inq:1',kind:'inquiry',customerName:'합성 고객',email:'made-up@example.test',message:'비용이 궁금합니다.',waitingSince:'2026-09-29T01:00:00.000Z',waitingHours:20,
    inquiryType:'아카데미',classifiedAt:'2026-09-29T01:01:00.000Z',draftReply:'미리 들어 있는 글'};
  const names=patch=>{
    f.context.picked={kind:'crm',key:'crm:crm-inq:1',title:'교육 문의',crm:{...crm,...patch}};f.run('wsFindItem=()=>picked');
    const html=f.run('wsDetailBodyHtml(picked,null)'),text=pattern=>[...html.matchAll(pattern)].map(hit=>hit[1].replace(/<[^>]+>/g,''));
    // 그린 뒤 글을 고치면 같은 자리의 이름이 바뀐다
    const drawn=html.match(/<textarea id="ws-reply"[^>]*>/)?.[0]||'',field={value:'미리 들어 있는 글',defaultValue:'미리 들어 있는 글',dataset:{draft:drawn.match(/ data-draft="([^"]*)"/)?.[1]}},marks=[{textContent:''},{textContent:''}],dock={dataset:{},querySelector:()=>({dataset:{v6Reset:'crm:crm-inq:1'}}),querySelectorAll:()=>marks};
    field.closest=()=>dock;f.nodes.set('ws-reply',field);
    f.run('wsV6DraftState()');const untouched=marks.map(mark=>mark.textContent);
    // 답장 칸에 커서가 있으면 새 초안이 와도 다시 그리지 않는다. 이름은 새로 온 글이 아니라 칸에 그려 둔 글을 따른다
    const {draftReply,draftSource}=f.context.picked.crm;Object.assign(f.context.picked.crm,{draftReply:'나중에 온 글',draftSource:draftSource==='approval'?'basic':'approval'});
    f.run('wsV6DraftState()');assert.deepEqual([...marks.map(mark=>mark.textContent),dock.dataset.v6Edit],[...untouched,'0'],'손대지 않은 글은 고친 글이 아니다');
    Object.assign(f.context.picked.crm,{draftReply,draftSource});
    field.value='손으로 고친 글';f.run('wsV6DraftState()');
    return {title:text(/<label class="ws-reply-h"[^>]*>(?:(?!<\/label>).)*?<span>(.*?)<\/span>/g),marks:text(/<span class="v6-(?:to-ai|draft-k)">(.*?)<\/span>/g),untouched,edited:marks.map(mark=>mark.textContent),
      reset:text(/data-v6-reset="[^"]*">(.*?)<\/button>/g),note:text(/<span class="v6-sys-x">(.*?)<\/span>/g)[0],at:html.match(/<time class="v6-sys-t" datetime="([^"]*)"/)?.[1]||'',subject:text(/<span class="v6-to-s">(.*?)<\/span>/g)[0]};
  };
  const twice=value=>[value,value],usual='[SYNK] 아카데미 답변드립니다',draftAt='2026-09-29T09:00:00.000Z';
  const basic={title:['기본 답장'],marks:twice('기본 답장'),untouched:twice('기본 답장'),edited:twice('고친 답장'),reset:twice('기본 답장으로 되돌리기'),note:'아카데미 문의로 나누고 기본 답장을 넣어 두었습니다.',at:crm.classifiedAt,subject:usual};
  assert.deepEqual(names({draftSource:'basic'}),basic);
  assert.deepEqual(names({}),basic,'이름을 주지 않는 옛 서버');
  assert.deepEqual(names({draftSource:'saved'}),{title:['저장해 둔 답장'],marks:twice('저장한 답장'),untouched:twice('저장한 답장'),edited:twice('고친 답장'),reset:twice('저장한 답장으로 되돌리기'),
    note:'고쳐 쓴 답장이 저장되어 있습니다.',at:'',subject:usual});
  const approval={title:['AI가 준비한 답장 초안'],marks:twice('AI 초안'),untouched:twice('AI 초안'),edited:twice('고친 초안'),reset:twice('초안으로 되돌리기'),
    note:'AI가 문의를 읽고 답장 초안을 써 운영 승인함에 올려 두었습니다.',at:draftAt,subject:'[SYNK] 교육 비용과 일정 답변드립니다'};
  const card={draftSource:'approval',draftSubject:'[SYNK] 교육 비용과 일정 답변드립니다',draftAt};
  assert.deepEqual(names(card),approval);
  const both={...card,draftRows:[{id:'2',revision:1}]},sending='승인하신 답장이 곧 나갑니다. 여기서 고쳐 보내면 이 글만 나가고 승인하신 초안은 나가지 않습니다.';
  assert.deepEqual(names(both),{...approval,note:'AI가 이 고객의 문의 2건에 함께 답하는 초안을 써 운영 승인함에 올려 두었습니다.'});
  // 이미 승인해 곧 나갈 답장이면 그것을 알린다
  assert.deepEqual(names({...card,draftSending:true}),{...approval,note:sending});
  // 견적 답장은 금액과 PDF를 운영 승인함에서 확인해야 나간다. 여기에는 기본 답장이 들어 있다는 것과 견적이 있는 자리를 알린다
  const quote={...basic,title:['기본 답장(견적 답장은 운영 승인함에 있습니다)'],marks:twice('견적은 운영 승인함에 있습니다'),untouched:twice('견적은 운영 승인함에 있습니다'),
    note:'견적 답장은 운영 승인함에서 금액을 확인하고 보내 주세요.',at:draftAt};
  assert.deepEqual(names({draftSource:'quote',draftAt}),quote);
  assert.match(names({draftSource:'quote',draftAt,draftReply:''}).note,/^견적 답장은 운영 승인함에/,'기본 답장이 비어도 견적이 있는 자리는 알린다');
  assert.equal(names({draftSource:'saved',draftSending:true,draftAt}).note,sending,'저장한 글이 있어도 알린다');
  // 휴대폰은 가운데 흐름의 기록 줄을 숨긴다. 보내기 전에 꼭 알아야 하는 셋(곧 나갈 답장, 여러 건에 함께 답하는 초안, 견적 자리)은 남긴다
  const kept=patch=>/<p class="v6-sys is-keep">/.test(f.run(`wsDraftNote(${JSON.stringify({...crm,...patch})})`));
  assert.deepEqual([{...card,draftSending:true},both,{draftSource:'quote',draftAt},card,{draftSource:'saved'},{draftSource:'basic'}].map(kept),[true,true,true,false,false,false]);
  assert.match(readFileSync(new URL('./public/workspace-client.css',import.meta.url),'utf8').replace(/\r\n/g,'\n'),/@media \(max-width:760px\)\{(?:(?!\n\}).)*\.v6-flow>\.v6-sys:not\(\.is-keep\)\{display:none\}/s);
  // 되돌리기는 단추 이름대로 칸에 그려 둔 글로 돌린다
  assert.match(homeSource,/field\.value=field\.defaultValue;wsOfficeSaveReply\(field\)/);
});

test('답장을 고쳐 쓰는 동안 새 초안이 와도 고친 글은 시작한 초안의 제목과 문의로 나가고, 칸에는 새 초안이 있다고 적으며, 되돌리면 새 초안을 쓴다',()=>{
  const f=fixture();f.state.user={...f.state.user,role:'admin'};
  const crm={id:'crm-inq:1',kind:'inquiry',customerName:'합성 고객',email:'made-up@example.test',message:'비용이 궁금합니다.',waitingSince:'2026-09-29T01:00:00.000Z',waitingHours:20,inquiryType:'아카데미',draftSource:'approval',draftAt:'2026-09-29T09:00:00.000Z'};
  const plain=text=>text.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
  // 화면을 그리고, 기억한 글이 있으면 앱처럼 다시 채운다
  const draw=patch=>{
    f.context.picked={kind:'crm',key:'crm:crm-inq:1',title:'교육 문의',crm:{...crm,...patch}};f.run('wsFindItem=()=>picked');
    const html=f.run('wsDetailBodyHtml(picked,null)'),[,attrs,text]=/<textarea id="ws-reply"([^>]*)>([^<]*)<\/textarea>/.exec(html),data=name=>plain(new RegExp(` data-${name}="([^"]*)"`).exec(attrs)[1]);
    const mark={textContent:''},head={textContent:plain(/<span class="v6-to-s">(.*?)<\/span>/.exec(html)[1])},dock={dataset:{},querySelector:selector=>selector==='.v6-to-s'?head:{},querySelectorAll:()=>[mark]};
    const field={value:plain(text),defaultValue:plain(text),dataset:{key:'crm:crm-inq:1',draft:data('draft'),subject:data('subject'),given:data('given')},closest:()=>dock};
    f.nodes.set('ws-reply',field);f.run("{const saved=workspaceInbox.replies?.['crm:crm-inq:1'];if(typeof saved==='string')document.getElementById('ws-reply').value=saved;}wsV6DraftState()");
    return {field,mark,head,write(value){field.value=value;f.run("wsOfficeSaveReply(document.getElementById('ws-reply'));wsV6DraftState()");},from:()=>JSON.parse(f.run("JSON.stringify(wsReplyFrom(document.getElementById('ws-reply')))"))};
  };
  const one={draftReply:'첫 초안 <글>',draftSubject:'[SYNK] 첫 제목',draftCard:{id:'act:1',fingerprint:'fp-1'},draftChecks:['인원을 확인해 주세요.']},two={draftReply:'새 초안',draftSubject:'[SYNK] 새 제목',draftCard:{id:'act:2',fingerprint:'fp-2'},draftRows:[{id:'9',revision:1}]};
  const first=draw(one);
  assert.deepEqual([first.mark.textContent,first.head.textContent],['AI 초안','[SYNK] 첫 제목']);
  first.write('고친 글');
  assert.equal(first.mark.textContent,'고친 초안');
  const again=draw(two);
  assert.deepEqual([again.field.value,again.mark.textContent,again.head.textContent],['고친 글','고친 초안, 새 초안 있음','[SYNK] 첫 제목'],'쓰던 글과 그 글에 맞는 제목이 남는다');
  assert.deepEqual([again.from().subject,JSON.parse(again.from().given)],['[SYNK] 첫 제목',{checks:['인원을 확인해 주세요.'],card:one.draftCard}],'새 초안이 함께 답하는 문의는 이 글로 답한 것이 아니다');
  again.write('조금 더 고친 글');assert.equal(again.from().subject,'[SYNK] 첫 제목');
  // 되돌리기는 지금 칸에 그려 둔 새 초안으로 돌리고, 그 뒤에 고치면 새 초안에서 시작한 글이다
  again.write('새 초안');
  const fresh=draw(two);
  assert.deepEqual([fresh.field.value,fresh.mark.textContent,fresh.head.textContent],['새 초안','AI 초안','[SYNK] 새 제목']);
  fresh.write('새 초안을 고친 글');
  assert.deepEqual([fresh.mark.textContent,JSON.parse(fresh.from().given)],['고친 초안',{checks:[],card:two.draftCard,together:two.draftRows}]);
});

test('승인함 초안에 딸린 확인할 것은 첫 화면의 흐름에 한 줄로 서고, 휴대폰에서도 남으며, 곧 나갈 답장과 기본 답장에는 보이지 않는다',()=>{
  const f=fixture();f.state.user={...f.state.user,role:'admin'};
  const crm={id:'crm-inq:1',kind:'inquiry',customerName:'합성 고객',email:'made-up@example.test',message:'비용이 궁금합니다.',waitingSince:'2026-09-29T01:00:00.000Z',waitingHours:20,inquiryType:'아카데미',
    draftReply:'AI가 쓴 글',draftSource:'approval',draftSubject:'[SYNK] 답변드립니다',draftAt:'2026-09-29T09:00:00.000Z',draftChecks:['초안에 적힌 <80만원>은 정해 둔 값에 없어요.','교육 인원을 확인해 주세요.',' ']};
  const line=patch=>{f.context.picked={kind:'crm',key:'crm:crm-inq:1',title:'교육 문의',crm:{...crm,...patch}};f.run('wsFindItem=()=>picked');return /<p class="([^"]*)">(?:(?!<\/p>).)*<b>보내기 전에 확인할 것<\/b>((?:(?!<\/span>).)*)<\/span><\/p>/s.exec(f.run('wsDetailBodyHtml(picked,null)'))?.slice(1);};
  assert.deepEqual(line({}),['v6-sys is-keep','<br>초안에 적힌 &lt;80만원&gt;은 정해 둔 값에 없어요.<br>교육 인원을 확인해 주세요.']);
  for(const patch of [{draftSending:true},{draftSource:'saved'},{draftSource:'basic'},{draftChecks:undefined},{draftChecks:[]},{draftChecks:'글'}])assert.equal(line(patch),undefined,JSON.stringify(patch));
});

test('the change-request box ignores a held Ctrl Enter and covered layers like the reply box, long notices wrap on a phone, and the row focus ring stands out',()=>{
  // 수정 요청 칸과 답장 칸은 같은 가드를 쓴다(카본 F3)
  assert.match(homeSource,/active\?\.id==='ws-client-note'\)\{if\(event\.shiftKey\|\|event\.altKey\|\|event\.metaKey\|\|event\.repeat\|\|wsLayerOpen\(\)\)return;/);
  assert.match(homeSource,/active\?\.id==='ws-reply'\)\{if\(event\.shiftKey\|\|event\.altKey\|\|event\.metaKey\|\|event\.repeat\|\|wsLayerOpen\(\)\)return;/);
  const css=readFileSync(new URL('./public/workspace-client.css',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const toast=/body:has\(\.synk-workspace\) #toast\{([^}]*)\}/.exec(css)?.[1]||'';
  // 긴 알림은 줄을 바꾼다: 높이를 묶지 않고 한 줄 고정도 없다(카본 F1)
  assert.match(toast,/(^|[;\s])min-height:40px;/);
  assert.doesNotMatch(toast,/(^|[;\s])height:40px/);
  assert.match(toast,/white-space:normal;/);
  assert.doesNotMatch(toast,/nowrap/);
  // 목록 줄과 관련 고리의 초점은 --cl-ring(카본 F2)
  assert.ok(css.includes('.synk-workspace .ws-row:focus-visible{outline:1px solid var(--cl-ring);outline-offset:-1px}'));
  assert.ok(css.includes('.synk-workspace .ws-rl :is(a,.ws-rl-a):focus-visible{outline:2px solid var(--cl-ring);'));
});

function turnFixture(){
  const f=shellFixture({memberships:[['SHIFT','instructor'],['PATH','counselor'],['PULSE','producer']],duties:['social']});
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const day=offset=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+offset*86400000));
  Object.assign(f.context,{
    tipSharesAllowed:()=>true,tipShares:{loading:false,loadedAt:Date.now(),triedAt:Date.now(),data:{rows:[{row:1,summary:'시안 하나',decidable:true,pending:null},{row:2,summary:'시안 둘',decidable:true,pending:null},{row:3,summary:'고른 시안',decidable:true,pending:{to:'버림',claimed:false}}]}},
    snsSimple:{data:{accounts:[{platform:'instagram',handle:'lab_korean',business:'LAB'}],tonight:[],health:{},problems:[]},error:'',loading:false},
    ssReviewSplit:()=>({waiting:[{postId:'p1',at:today+'T13:00',title:'LAB 게시물',plates:[{platform:'instagram',handle:'lab_korean'}]}],late:[{postId:'p2',at:today+'T09:00',title:'지난 게시물',plates:[{platform:'tiktok',handle:'synk'}]}]}),
  });
  f.run(`wa.mine={companies:['SHIFT','PATH'],items:[{id:'w1',company:'SHIFT',date:'${today}',title:'오늘 강의'},{id:'w2',company:'PATH',date:'${day(-2)}',title:'지난 상담'},{id:'w3',company:'PATH',date:'${day(30)}',title:'다음 달 상담'}]}`);
  return {f,today,day};
}
const workdayReply=(today,day)=>({today:{groups:{reply:[{id:'t1',title:'답할 일',dueDate:today}],review:[{id:'t2',title:'검토할 일',dueDate:day(-1)},{id:'t1',title:'답할 일',dueDate:today}]}},remaining:{groups:{upcoming:[{id:'t3',title:'이번 주 일',dueDate:day(3)},{id:'t4',title:'다음 달 일',dueDate:day(40)}]}}});

test('room counts add up to the inbox total; SNS reviews stay in 알아 둘 것 and out of every count',async()=>{
  const {f,today,day}=turnFixture();
  f.context.fetch=async()=>({ok:true,status:200,json:async()=>workdayReply(today,day)});
  const messenger=f.run('wsLoadMessenger()'),clients=f.run('wsLoadClients()');
  const request=f.requests.find(row=>row.path==='/api/client-workflow');
  request.resolve({items:[{id:'c1',group:'review',reviewerId:f.state.user.id,title:'편집본 확인',dueDate:day(-1)},{id:'c2',group:'reply',ownerId:'someone-else',title:'남의 일'},{id:'c3',group:'next',ownerId:f.state.user.id,title:'내 다음 일',dueDate:today}]});
  await messenger;await clients;
  const model=plain(f.run('workspaceTurnModel()'));
  const rooms=plain(f.run('WS_ROOMS.map(room=>room.id)'));
  const sum=rooms.reduce((total,room)=>total+f.run(`wsRoomCount(workspaceTurnModel(),${JSON.stringify(room)})`),0);
  assert.equal(model.total,2+2+3+2,'tips 2 + clients 2 + messenger 3 (week included) + schedule 2');
  assert.equal(sum,model.total,'the sum of room counts equals the inbox count');
  f.run("wsOffice.room=''");assert.equal(f.run('wsOfficeLists(workspaceTurnModel()).turn.length'),model.total);
  // 사무실의 방마다 목록 줄 수가 그 방 수와 같다
  for(const room of plain(f.run('wsOfficeRooms().map(room=>room.id)'))){f.context.room=room;f.run('wsOffice.room=room');assert.equal(f.run('wsOfficeLists(workspaceTurnModel()).turn.length'),f.run('wsRoomCount(workspaceTurnModel(),room)'),room);}
  f.run("wsOffice.room=''");
  assert.equal(model.items.some(item=>item.group==='sns'),false,'SNS reviews are never counted as my turn');
  const snsNotes=model.notes.filter(note=>note.group==='sns');
  assert.deepEqual(snsNotes.map(note=>note.room),['desk','desk'],'every SNS note sits on the production desk now that the academy room is gone (2026-12-16)');
  assert.deepEqual(snsNotes.map(note=>[note.title,note.studios]).sort(),[['LAB 게시물',true],['지난 게시물',false]],'only posts of the Korean short-form channel carry its mark');
  // 12-13 클라이언트 사무실: 목록 갈래 「내 차례」 수, 방 고르기의 방마다 수를 더한 값, 메뉴 수, 상태줄 수가 모두 같은 수를 말한다.
  const head=f.run('wsOfficeListParts(workspaceTurnModel()).head');
  assert.match(head,new RegExp(`data-view="turn" aria-pressed="true">${model.total>0?'<i class="ws-sq is-y" aria-hidden="true"></i>':''}내 차례 <span class="ws-n">${model.total}</span>`),'the list count shows the same total');
  assert.equal([...head.matchAll(/<option value="[a-z]+"[^>]*>[^<(]+\((\d+)\)<\/option>/g)].reduce((total,match)=>total+Number(match[1]),0),model.total,'the room counts add up to the same total');
  assert.doesNotMatch(head,/ws-pill|장이에요/,'no old pills or card words');
  assert.equal(f.run('workspaceTurnTotal()'),model.total,'the menu badge shows the same total');
  assert.equal(f.run('workspaceStatusTurn().total'),model.total,'the status bar shows the same total');
});

// 12-14 카본 B: 마감 창의 「지금 남은 내 차례」는 상태줄과 같은 세 상태를 따른다. 읽는 중이거나 못 읽은 묶음을 0건으로 말하지 않는다.
test('the daily wrap-up names my turn as checking or unread instead of 0 while a room is loading or failed',()=>{
  const {f}=turnFixture();
  f.run('workspaceTurnModel()');
  assert.equal(f.run('workspaceStatusTurn().state'),'loading');
  assert.equal(f.run('workspaceTurnCountText()'),'확인 중','loading: no number yet');
  assert.equal(f.run("workspaceTurnCountText({state:'partial',total:0})"),'못 읽음','nothing read: not 0');
  assert.equal(f.run("workspaceTurnCountText({state:'partial',total:3})"),'3건, 일부 못 읽음','some read: the number says it is partial');
  assert.equal(f.run("workspaceTurnCountText({state:'ready',total:0})"),'0건','all read and empty: 0 is true');
  const hub=readFileSync(new URL('./public/crm-hub.js',import.meta.url),'utf8');
  assert.match(hub,/<small>지금 남은 내 차례<\/small><strong data-ws-wrap-turn>\$\{escape\(turnText\)\}<\/strong>/,'the wrap-up uses the same words and a cell the status paint can fix');
  assert.doesNotMatch(hub,/workspaceTurnTotal\(\) : 0/,'no bare total that turns loading into 0');
  const shell=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
  assert.match(shell,/querySelectorAll\('\[data-ws-wrap-turn\]'\)/,'the status paint fixes the wrap-up cell in place when the rooms arrive');
});

// 12-05 카본 A2 · A3를 12-13 클라이언트 사무실로 옮겼다: 받는 중이거나 못 받은 묶음이 있으면 목록 갈래 수와 방 고르기가 수를 먼저 말하지 않고(목록 글과 같은 말),
// 못 불러온 SNS 읽기는 SNS를 보는 방(아카데미, 제작 책상)이나 방을 고르지 않았을 때만 알아 둘 것 위 줄에 이름이 선다.
test('while a room is still loading or failed, the counts do not claim a number, and a failed SNS read is named only where SNS is shown',async()=>{
  const {f}=turnFixture();
  // 처음 모형을 만들 때 계정이 바뀐 것으로 보고 고른 방을 비우므로, 한 번 만든 뒤에 방을 고른다
  f.run('workspaceTurnModel()');f.run("wsOffice.room='lounge'");
  assert.equal(plain(f.run('workspaceTurnModel()')).groups.messenger,'loading');
  let parts=f.run('wsOfficeListParts(workspaceTurnModel())');
  assert.match(parts.head,/data-view="turn" aria-pressed="true">내 차례 <span class="ws-n">확인 중<\/span>/,'loading: the count waits');
  assert.match(parts.head,/<option value="lounge" selected>메신저 라운지 \(확인 중\)<\/option>/,'loading: the room says it is checking');
  assert.match(parts.body,/내 차례를 (확인하는 중입니다|아직 불러오지 않았습니다)/,'loading: the list says what is happening');
  assert.doesNotMatch(parts.body,/일이 없습니다/,'loading: the list does not say the room is empty');
  f.context.fetch=async()=>({ok:true,status:200,json:async()=>({today:{groups:{}},remaining:{groups:{}}})});
  await f.run('wsLoadMessenger()');
  assert.equal(plain(f.run('workspaceTurnModel()')).groups.messenger,'ready');
  parts=f.run('wsOfficeListParts(workspaceTurnModel())');
  assert.match(parts.head,/data-view="turn" aria-pressed="true">내 차례 <span class="ws-n">0<\/span>/,'ready and empty: now it is 0');
  assert.match(parts.body,/이 업무에는 지금 내 차례인 일이 없습니다/);
  const failed=turnFixture().f;
  failed.context.fetch=async()=>({ok:false,status:502,json:async()=>({})});
  await failed.run('wsLoadMessenger()');failed.run('workspaceTurnModel()');failed.run("wsOffice.room='lounge'");
  parts=failed.run('wsOfficeListParts(workspaceTurnModel())');
  assert.match(parts.notes,/일부를 불러오지 못했습니다: 메신저 내 할 일/,'failed: the line above the list says what failed');
  assert.match(parts.notes,/data-action="ws-turn-retry" data-group="messenger"/);
  assert.match(parts.head,/내 차례 <span class="ws-n">못 읽음<\/span>/,'failed: the count does not say 0');
  assert.match(parts.body,/일부를 불러오지 못했습니다/);assert.doesNotMatch(parts.body,/일이 없습니다/);
  f.context.snsSimple={data:null,error:'x',errorStatus:500,loading:false};
  assert.equal(plain(f.run('workspaceTurnModel()')).groups.sns,'failed');
  f.run("workspaceInbox.view='notes'");
  for(const [room,shown] of [['',true],['desk',true],['shift',false],['pulse',false],['path',false],['lounge',false]]){
    f.context.pick=room;f.run('wsOffice.room=pick');
    const line=f.run('wsOfficeListParts(workspaceTurnModel()).notes');
    assert.equal(/data-action="ws-turn-retry" data-group="[^"]*\bsns\b/.test(line),shown,(room||'every room')+': the failed SNS read');
  }
  f.run("wsOffice.room='';workspaceInbox.view='turn'");
});

test('a 403 hides that group, while 5xx, network failures and messenger 401 show 못 불러왔어요 without logging out',async()=>{
  for(const [kind,reply,expected] of [['messenger-403',{ok:false,status:403},'hidden'],['messenger-502',{ok:false,status:502},'failed'],['messenger-401',{ok:false,status:401},'failed'],['messenger-network',null,'failed']]){
    const {f}=turnFixture();
    f.context.fetch=async()=>{if(!reply)throw new TypeError('network');return {...reply,json:async()=>({})};};
    await f.run('wsLoadMessenger()');
    const model=plain(f.run('workspaceTurnModel()'));
    assert.equal(model.groups.messenger,expected,kind);
    const office=f.run('wsOfficeListParts(workspaceTurnModel())');
    assert.equal(/data-action="ws-turn-retry" data-group="messenger"/.test(office.notes+office.body),expected==='failed',kind+': retry only for failures');
    assert.ok(f.state.user,kind+': the company session stays');assert.equal(f.notifications.length,0,kind);
  }
  for(const [status,expected] of [[403,'hidden'],[500,'failed']]){
    const {f}=turnFixture();const pending=f.run('wsLoadClients()');
    f.requests.find(row=>row.path==='/api/client-workflow').reject(Object.assign(new Error('x'),{status}));await pending;
    assert.equal(plain(f.run('workspaceTurnModel()')).groups.clients,expected,'clients '+status);
  }
  // 권한 없는 무리는 API를 부르지 않는다.
  const shift=shellFixture({memberships:[['SHIFT','instructor']]});
  await shift.run('wsLoadClients()');assert.equal(shift.requests.filter(row=>row.path==='/api/client-workflow').length,0);
  assert.equal(plain(shift.run('workspaceTurnModel()')).groups.clients,'hidden');
});

// 11-30: PC 앱 창을 떠나 있으면 SYNK ID 다시 확인이 미뤄져 api() 읽기가 서버에 묻기 전에 막힌다. 그동안은 읽지 않고 돌아오면 읽는다.
// 판정은 synk-id.js의 synkCompanyReadsWaitForFocus 하나다(그 판정 자체는 synk-native-generation-client 시험이 본다). 여기서는 그 값을 바꿔 가며 본다.
// desktop:false는 판정 함수가 없는 브라우저, held:false는 PC 앱이지만 다시 확인이 꺼져 초점 없이도 읽히는 때다.
function awayFixture({desktop=true}={}){
  const {f,today,day}=turnFixture();
  // shellFixture는 workspaceTurnEnsure를 비워 둔다 — 이 시험은 진짜 함수(창 밖 확인 포함)를 다시 올린다.
  f.run(homeSource.slice(homeSource.indexOf('function wsTurnAway('),homeSource.indexOf('function wsKstDate(')));
  let held=true;const reads=[];
  if(desktop)f.context.synkCompanyReadsWaitForFocus=()=>held;
  f.context.setInterval=()=>'turn-timer';
  f.context.tipSharesLoad=async()=>{reads.push('tips');};
  f.context.fetch=async url=>{reads.push(url);return {ok:true,status:200,json:async()=>workdayReply(today,day)};};
  f.run('tipShares.loadedAt=0;tipShares.triedAt=0');
  const clientReads=()=>f.requests.filter(row=>row.path==='/api/client-workflow');
  // 창에 초점이 오면 synk-id가 다시 확인을 풀 수 있으니 판정이 거짓이 된다.
  const focus=()=>{held=false;for(const {handler} of f.windowHandlers.filter(row=>row.type==='focus'))handler({type:'focus'});};
  return {f,today,day,reads,clientReads,focus,leave:()=>{held=true;},setHeld:value=>{held=value;}};
}
test('11-30 PC 앱 창에 초점이 없으면 내 차례를 읽지 않아 「못 불러왔어요」가 생기지 않고, 창에 돌아오면 바로 읽는다',async()=>{
  const {f,today,reads,clientReads,focus}=awayFixture();
  f.run('workspaceTurnEnsure()');await tick();await tick();
  assert.equal(clientReads().length,0,'창 밖에서는 PULSE 고객 일을 읽지 않는다');
  assert.deepEqual(reads,['/messenger/api/workday'],'공유하신 게시물도 읽지 않는다 — 메신저 할 일은 api()를 거치지 않아 막히지 않으니 그대로 읽는다(검수 -2 F2)');
  const away=plain(f.run('workspaceTurnModel()'));
  assert.notEqual(away.groups.clients,'failed','읽지 않은 무리를 못 불러옴으로 보이지 않는다');
  assert.notEqual(away.groups.messenger,'failed');
  assert.equal(f.run('workspaceTurn.timer'),'turn-timer','주기 읽기는 걸어 둔다(돌아온 뒤 이어 간다)');
  // 아직 받은 것이 없는 무리는 기다려도 읽지 않으니 「잠시만 기다려 주세요」가 아니라 창을 누르라고 알린다(검수 F2).
  // 1순위 카드의 이 말은 일이 하나도 없을 때만 나오므로, 받아 둔 일정 · 공유 게시물도 비운 채로 본다.
  const saved=f.run('[wa.mine,tipShares.data,workspaceTurn.messenger.data]');f.run('wa.mine=null;tipShares.data=null;workspaceTurn.messenger.data=null');
  f.run("wsOffice.room=''");
  const list=f.run('wsOfficeListParts(workspaceTurnModel()).body');
  assert.match(list,/이 창을 한 번 누르면 불러옵니다\./);
  assert.doesNotMatch(list,/잠시만 기다려 주세요|확인하는 중/);
  assert.match(list,/내 차례를 아직 불러오지 않았습니다/,'제목도 확인 중이라 하지 않는다(검수 -2 A1)');
  // 자세히 칸도 목록과 같은 말이다(처음 고름을 기다릴 때도, 아닐 때도)
  for(const first of [true,false]){
    f.context.first=first;f.run('workspaceInbox.firstPick=first');
    assert.match(f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])'),/<h2[^>]*>내 차례를 아직 불러오지 않았습니다<\/h2><span>이 창을 한 번 누르면 불러옵니다\.<\/span>/,'firstPick '+first);
  }
  f.context.saved=saved;f.run('wa.mine=saved[0];tipShares.data=saved[1];workspaceTurn.messenger.data=saved[2];tipShares.loadedAt=0;tipShares.triedAt=0;workspaceTurn.messenger.at=1');
  // 창에 돌아오면 읽기를 시작하고 바로 한 번 다시 그린다 — 「이 창을 한 번 누르면 불러와요」가 첫 응답까지 남지 않는다(검수 -2 F3).
  // 사무실 밖 화면에서 본다 — 사무실에서는 일정의 focus 처리(waSyncMine)도 그려서 이 고침과 가를 수 없다. 메뉴 수가 같은 그리기로 바뀐다.
  const paint=f.context.workspaceTurnPaint;let paints=0;f.context.workspaceTurnPaint=()=>{paints++;};f.state.tab='settings';
  focus();
  assert.equal(paints,1,'창에 돌아오면 응답을 기다리지 않고 한 번 그린다');assert.equal(f.run("wsWaitText(['clients'])"),'잠시만 기다려 주세요.');
  // 숨김에서 다시 보일 때도 같다 — 초점이 먼저 와 focus 처리기가 건너뛰었거나 초점을 지닌 채 숨김만 풀린 때(검수 follow A1).
  for(const {handler} of f.handlers.filter(row=>row.type==='visibilitychange'))handler({type:'visibilitychange'});
  assert.equal(paints,2,'다시 보이면 응답을 기다리지 않고 한 번 그린다');
  f.context.workspaceTurnPaint=paint;await tick();
  assert.equal(clientReads().length,1,'창에 돌아오면 고객 일을 읽는다');
  assert.ok(reads.includes('/messenger/api/workday'),'메신저 할 일을 읽는다');
  assert.ok(reads.includes('tips'),'공유하신 게시물을 읽는다');
  clientReads()[0].resolve({items:[{id:'c1',group:'review',reviewerId:f.state.user.id,title:'편집본 확인',dueDate:today}]});await tick();await tick();
  assert.equal(plain(f.run('workspaceTurnModel()')).groups.clients,'ready');
});
test('11-30 창 밖에서는 받은 목록을 그대로 두고, 브라우저(PC 앱 아님)는 초점과 상관없이 전처럼 읽는다',async()=>{
  const {f,today,clientReads,focus,leave}=awayFixture();
  focus();await tick();
  clientReads()[0].resolve({items:[{id:'c1',group:'review',reviewerId:f.state.user.id,title:'편집본 확인',dueDate:today}]});await tick();await tick();
  leave();f.run('workspaceTurn.clients.at=1;workspaceTurn.messenger.at=1');
  f.run('workspaceTurnEnsure()');await tick();
  assert.equal(clientReads().length,1,'60초가 지나도 창 밖에서는 다시 읽지 않는다');
  const kept=plain(f.run('workspaceTurnModel()'));
  assert.equal(kept.groups.clients,'ready');assert.ok(kept.items.some(item=>item.key==='client:c1'),'받은 고객 일이 그대로 보인다');
  const web=awayFixture({desktop:false});
  web.f.run('workspaceTurnEnsure()');await tick();
  assert.equal(web.clientReads().length,1,'브라우저는 초점이 없어도 읽는다');
  assert.ok(web.reads.includes('/messenger/api/workday'));
  // PC 앱이 뷰를 보일 때 초점을 옮기지 않아도, 다시 확인이 꺼져 있으면 읽힌다 — 그때는 쉬지 않는다(검수 F2).
  const shown=awayFixture();shown.setHeld(false);
  shown.f.run('workspaceTurnEnsure()');await tick();
  assert.equal(shown.clientReads().length,1,'다시 확인을 기다리지 않으면 초점 없이도 읽는다');
  shown.f.run("wsOffice.room=''");
  assert.match(shown.f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])'),/<h2[^>]*>내 차례를 확인하는 중입니다<\/h2><span>잠시만 기다려 주세요\.<\/span>/,'읽는 중에는 원래 말 그대로');
});
test('11-30 쉬는 동안에도 확인 중인 무리가 메신저뿐이면 기다리면 오니 「잠시만 기다려 주세요」를 보인다(검수 follow F1)',()=>{
  const {f}=awayFixture();
  // 메신저만 첫 읽기 중이고 나머지 무리는 받아 두었다. 메신저는 쉬지 않고 읽으니 창을 누르지 않아도 온다.
  f.run("wsTurnIdentity();workspaceTurn.clients.data={items:[]};workspaceTurn.clients.status='ready';workspaceTurn.messenger.data=null;workspaceTurn.messenger.status='loading';wa.mine={companies:[],items:[]};wsOffice.room=''");
  assert.deepEqual(plain(f.run('wsTurnState(workspaceTurnModel()).loading')),['messenger']);
  assert.match(f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])'),/<h2[^>]*>내 차례를 확인하는 중입니다<\/h2><span>잠시만 기다려 주세요\.<\/span>/);
  // 쉬는 무리가 하나라도 확인 중이면 창을 누르라고 한다.
  f.run("workspaceTurn.clients.data=null;workspaceTurn.clients.status='idle'");
  assert.match(f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])'),/<h2[^>]*>내 차례를 아직 불러오지 않았습니다<\/h2><span>이 창을 한 번 누르면 불러옵니다\.<\/span>/);
});
test('11-30 일정도 다시 확인을 기다리는 동안 저절로 읽지 않아 받은 일정을 비우지 않고, 사람이 누른 읽기와 기다림이 풀린 뒤에는 읽는다(검수 -2 F1)',async()=>{
  const {f,setHeld}=awayFixture();
  const mineReads=()=>f.requests.filter(row=>row.path==='/api/company-work/mine');
  const reply={companies:['SHIFT','PATH'],canAct:true,date:'2026-11-30',items:[]};
  f.run("wa.mineCheckedAt=1;wa.mineLoading=false;state.tab='home'");
  const before=plain(f.run('wa.mine'));
  f.run('waSyncMine()');await f.run('waLoadMine({anyTab:true})');await tick();
  assert.equal(mineReads().length,0,'그리기 · 60초 · 창이 다시 보일 때의 읽기는 묻지 않는다');
  assert.deepEqual(plain(f.run('wa.mine')),before,'받은 일정을 비우지 않는다');
  assert.equal(f.run('wa.mineCheckedAt'),1,'확인 시각을 올리지 않아 돌아오면 바로 읽는다');
  assert.equal(plain(f.run('workspaceTurnModel()')).groups.schedule,'ready','일정 무리가 못 불러옴이 되지 않는다');
  const pressed=f.run('waLoadMine({force:true,anyTab:true})');
  assert.equal(mineReads().length,1,'사람이 누른 「다시」는 묻는다');mineReads()[0].resolve(reply);await pressed;await tick();
  setHeld(false);f.run('wa.mineCheckedAt=1');
  const after=f.run('waLoadMine({anyTab:true})');
  assert.equal(mineReads().length,2,'기다림이 풀리면 저절로 읽는다');mineReads()[1].resolve(reply);await after;
});

async function rankedFixture(){
  const {f,today,day}=turnFixture();
  f.context.fetch=async()=>({ok:true,status:200,json:async()=>workdayReply(today,day)});
  const messenger=f.run('wsLoadMessenger()'),clients=f.run('wsLoadClients()');
  f.requests.find(row=>row.path==='/api/client-workflow').resolve({items:[{id:'c1',kind:'feedback',group:'review',reviewerId:f.state.user.id,title:'편집본 확인',projectTitle:'학원 광고',dueDate:day(-1)},{id:'c3',kind:'support',group:'reply',ownerId:f.state.user.id,title:'내 다음 일',dueDate:today}]});
  await messenger;await clients;
  return {f,today,day};
}

test('11-25 한 번에 처리: 모든 내 차례를 한 줄로 세운다 — 고객 → 내 답을 기다리는 사람 → 오늘 · 지난 기한 → 그 밖, 같은 칸은 기한 순',async()=>{
  const {f,day}=await rankedFixture();
  const model=plain(f.run('workspaceTurnModel()'));
  assert.deepEqual(model.items.map(item=>item.key),['client:c1','client:c3','chat:t2','chat:t1','work:w2','work:w1','chat:t3','tip:1','tip:2']);
  assert.deepEqual(model.items.map(item=>item.rank),[0,0,1,1,2,2,3,3,3]);
  const why=Object.fromEntries(model.items.map(item=>[item.key,item.why]));
  assert.match(why['client:c1'],/학원 광고 · 고객이 기다려요 · \d+월 \d+일 지남/);
  assert.match(why['work:w2'],/^\d+월 \d+일 지남$/,'지난 일정은 오늘 일정으로 세지 않는다(카본 H1)');
  assert.equal(why['work:w1'],'오늘 일정');
  const short=day(3).slice(5).split('-').map(Number).map((n,i)=>`${n}${i?'일':'월'}`).join(' ');
  assert.equal(why['chat:t3'],`${short}까지`,'이번 주 기한은 「오늘 안에」로 부르지 않는다(카본 H2)');
  // 12-13 클라이언트 사무실: 목록이 같은 차례로 서고, 순위가 바뀌는 자리에만 얇은 띠(급한 일, 답을 기다리는 사람, 오늘 챙길 일, 나머지)가 선다.
  const list=f.run('wsOfficeListParts(workspaceTurnModel())');
  assert.deepEqual([...list.body.matchAll(/class="ws-row[^"]*" data-action="ws-inbox-select" data-key="([^"]+)"/g)].map(match=>match[1]),model.items.map(item=>item.key));
  assert.deepEqual([...list.body.matchAll(/<div class="ws-grp"><span>([^<]+)<\/span><span class="ws-n">(\d+)<\/span><\/div>/g)].map(match=>`${match[1]} ${match[2]}`),['급한 일 2','답을 기다리는 사람 2','오늘 챙길 일 2','나머지 3']);
  // 줄의 둘째 줄은 누가와 왜를 평범한 말로 쓰고, 날짜는 오른쪽 위 한 곳에만 둔다
  assert.match(list.body,/data-key="client:c1"[^>]*>[\s\S]*?<span class="ws-rt">편집본 확인<\/span>[\s\S]*?<span class="ws-rp"><b>학원 광고<\/b>고객이 기다립니다<\/span><span class="ws-rtime[^"]*">[^<]+<\/span>/);
  assert.match(list.head,/data-view="turn" aria-pressed="true"><i class="ws-sq is-y" aria-hidden="true"><\/i>내 차례 <span class="ws-n">9<\/span>/);
});

// 11-25 「1순위부터 처리」를 12-13 클라이언트 사무실로 옮겼다: 넓은 화면은 처음 그릴 때 내 차례의 첫 줄을 한 번 고르고, 「나중에」(H)는 그 일을 목록 끝 「나중에 볼 일」로 보내고,
// 고른 시안 뒤에는 되돌리기와 「다음 일」 하나가 남는다.
test('11-25 → 12-13 the office picks the first of my turn once, 나중에 sends an item to the end, and a decided draft leaves one 다음 일',async()=>{
  const {f}=await rankedFixture();
  f.run("wsQueueOpen('')");f.run('marinHomePage()');
  assert.equal(f.run('workspaceInbox.open'),false,'the approvals board does not read the office as a modal');
  assert.equal(f.run('workspaceInbox.sel'),'client:c1','the first of my turn is picked once');
  const bar=f.run('wsOfficeDetailParts(workspaceTurnModel()).bar');
  assert.match(bar,/<span class="ws-pos">1 \/ 9<\/span>/);
  assert.match(bar,/data-action="ws-queue-skip" data-key="client:c1" aria-keyshortcuts="H">/);
  assert.match(bar,/data-action="ws-queue-next" aria-keyshortcuts="J">다음 일/);
  f.run("wsQueueSkip('client:c1')");
  assert.equal(f.run('workspaceInbox.sel'),'client:c3','the row that took its place is picked');
  assert.equal(f.run('workspaceTurnModel().items.at(-1).key'),'client:c1','the item sent for later goes to the end');
  assert.match(f.run('wsOfficeListParts(workspaceTurnModel()).body'),/<div class="ws-grp is-later"><span>나중에 볼 일<\/span><span class="ws-n">1<\/span><\/div><div class="ws-rw"><button type="button" class="ws-row is-quiet" data-action="ws-inbox-select" data-key="client:c1"/);
  // 줄에 든 일을 열면 그 일로
  f.run("wsQueueOpen('work:w1')");assert.equal(f.run('workspaceInbox.sel'),'work:w1');
  // 시안을 고른 뒤: 되돌리기는 그 자리에, 목록에 다른 일이 있으면 「다음 일」 하나
  f.run("tipShares.data.rows[0].pending={to:'적용 중',claimed:false};tipShares.data.canDecide=true;wsOfficeSelect('tip:1',{paint:false})");
  const tip=f.run('wsOfficeDetailParts(workspaceTurnModel())');
  assert.match(tip.body,/data-tip-action="undo"[\s\S]*data-action="ws-queue-next"/);
  assert.doesNotMatch(tip.bar,/ws-pos|ws-queue-skip/,'a decided draft is out of my turn, so it has no n / all and no 나중에');
  f.run('wsQueueNext()');assert.equal(f.run('workspaceInbox.sel'),'client:c3');
});

test('11-25 못 불러온 무리가 있으면 목록 머리 · 방 고르기 · 목록 위 줄 · 목록 · 자세히 어디에서도 「없습니다」나 0이라 하지 않는다',async()=>{
  const {f}=turnFixture();
  f.run("tipShares.data.rows=[];wa.mine.items=[]");
  f.context.fetch=async()=>({ok:false,status:502,json:async()=>({})});
  const clients=f.run('wsLoadClients()');f.requests.find(row=>row.path==='/api/client-workflow').resolve({items:[]});
  await f.run('wsLoadMessenger()');await clients;
  f.run("wsOffice.room='';workspaceInbox.sel='';workspaceInbox.view='turn'");
  const list=f.run('wsOfficeListParts(workspaceTurnModel())');
  const views={head:list.head,line:list.notes,body:list.body,detail:f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])')};
  for(const [name,html] of Object.entries(views)){
    assert.doesNotMatch(html,/일이 없습니다|<span class="ws-n">0<\/span>/,name);
    assert.match(html,/불러오지 못했습니다|못 읽음/,name);
  }
  assert.match(list.head,/data-view="turn" aria-pressed="true">내 차례 <span class="ws-n">못 읽음<\/span>/);
  assert.match(list.head,/<option value="lounge">메신저 라운지 \(일부 못 읽음\)<\/option>/);
  // 내 차례가 비면 처음 고름이 알아 둘 것(SNS)으로 넘어가지 않는다
  f.run('marinHomePage()');assert.equal(f.run('workspaceInbox.sel'),'');assert.equal(f.run('wsOfficeView()'),'turn');
  // 다 불러왔고 비었으면 그때 「지금 내 차례인 일이 없습니다」
  f.context.fetch=async()=>({ok:true,status:200,json:async()=>({today:{groups:{}},remaining:{groups:{}}})});
  f.run('workspaceTurn.messenger.at=0');await f.run('wsLoadMessenger()');
  const done=f.run('wsOfficeListParts(workspaceTurnModel())');
  assert.match(done.body,/지금 내 차례인 일이 없습니다/);
  assert.match(done.head,/data-view="turn" aria-pressed="true">내 차례 <span class="ws-n">0<\/span>/);
  assert.match(f.run('wsDetailEmptyHtml(workspaceTurnModel(),wsQdInfo(),[])'),/<div class="ws-dempty is-quiet"><h2[^>]*>고른 일이 없습니다<\/h2><\/div>/,'12-15 일곱째 다듬기: 목록 칸이 그 말을 하므로 자세히 칸은 가운데 조용한 한 줄만 둔다');
});

test('11-25 계정이 바뀌면 첫 그리기부터 앞 사람의 메신저 할 일 · 건너뛴 일을 보이지 않는다(Fable F1)',async()=>{
  const {f}=await rankedFixture();
  f.run("wsQueueSkip('client:c1')");
  assert.match(f.run('marinHomePage()'),/답할 일/);
  f.run("state.user={...state.user,id:'crew-b',name:'다른 직원'}");
  const html=f.run('marinHomePage()');
  for(const title of ['답할 일','검토할 일','이번 주 일','편집본 확인','내 다음 일'])assert.doesNotMatch(html,new RegExp(title),title);
  const model=plain(f.run('workspaceTurnModel()'));
  assert.equal(model.groups.messenger,'loading');assert.equal(model.groups.clients,'loading');
  assert.equal(model.items.some(item=>item.group==='messenger'||item.group==='clients'),false);
  assert.deepEqual(plain(f.run('workspaceInbox.skipped')),[]);
  // 로그아웃 화면(renderAuth → resetMarinHome)에서도 비운다.
  f.run("state.user=null;resetMarinHome()");assert.equal(f.run('workspaceTurn.messenger.data'),null);
});

test('11-25 고객 글에서 나온 일만 「고객이 기다려요」로 앞에 서고, 내부 점검 고객 일은 상태 글과 기한으로 선다(Fable F6)',async()=>{
  const {f,today,day}=await rankedFixture();
  const rank=(data,due)=>f.run(`wsRankOf({kind:'client',group:'clients',data:${JSON.stringify(data)},due:'${due}'},'${today}')`);
  const why=(data,due)=>f.run(`wsWhy({kind:'client',group:'clients',data:${JSON.stringify(data)},due:'${due}'},'${today}')`);
  assert.equal(rank({kind:'feedback',group:'reply'},day(-1)),0);
  assert.equal(rank({kind:'scene_request',group:'reply'},day(3)),1);
  assert.equal(rank({kind:'client_delivery_check',group:'next',statusLabel:'납품 준비'},day(-1)),2);
  assert.equal(rank({kind:'client_rights_expiry',group:'next',statusLabel:'자료 챙기기'},day(5)),3);
  assert.equal(rank({kind:'customer_review',group:'review'},day(5)),1,'검토 무리는 동료가 기다린다');
  assert.match(why({kind:'client_delivery_check',group:'next',statusLabel:'납품 준비',projectTitle:'학원 광고'},day(-1)),/^학원 광고 · 납품 준비 · \d+월 \d+일 지남$/);
  assert.doesNotMatch(why({kind:'client_schedule',group:'next',statusLabel:'일정 늦음'},today),/고객이 기다려요/);
  assert.match(why({kind:'customer_review',group:'review'},today),/검토할 차례/);
  for(const room of plain(f.run('WS_ROOMS.map(room=>room.id)'))){f.context.room=room;f.run('wsOffice.room=room');assert.doesNotMatch(f.run('wsOfficeListParts(workspaceTurnModel()).head'),/수업 일/,room);}f.run("wsOffice.room=''");
});

const chatTask=(id,stage,allowed,extra={})=>({id,messageId:'m-'+id,channelId:'ch1',title:'할 일 '+id,stage,revision:3,allowedStages:allowed,canManage:true,assignee:{id:'me-m',name:'유호'},createdBy:{name:'김하린'},...extra});
async function chatFixture(groups){
  const {f}=turnFixture();
  f.run("tipShares.data.rows=[];wa.mine.items=[]");
  f.state.csrf='csrf-test-1';
  const calls=[],box={reply:{today:{groups},remaining:{groups:{}}},patch:200};
  f.context.fetch=async(url,options={})=>{
    calls.push({url,method:options.method||'GET',headers:options.headers||{},body:options.body});
    if(options.method==='PATCH')return {ok:box.patch<400,status:box.patch,json:async()=>box.patch<400?{task:{}}:{error:'서버 글'}};
    return {ok:true,status:200,json:async()=>box.reply};
  };
  await f.run('wsLoadMessenger()');
  return {f,calls,box};
}

test('11-25 메신저 할 일은 서버가 준 단계만 처리 화면 안의 단추로 둔다 — 수락하기 · 시작하기 · 완료 · 수정 요청, 고를 것이 있는 동작은 대화로',async()=>{
  const {f}=await chatFixture({reply:[chatTask('t1','requested',['accepted'])],review:[chatTask('t2','review',['changes','done'],{reviewerId:'me'})]});
  const acts=(task,reasons=[])=>plain(f.run(`wsChatActions(${JSON.stringify(task)},${JSON.stringify(reasons)})`));
  assert.deepEqual(acts(chatTask('a','requested',['accepted'])).acts.map(act=>act.label),['수락하기']);
  assert.deepEqual(acts(chatTask('a','accepted',['doing','done'])).acts.map(act=>act.label),['시작하기','완료']);
  assert.deepEqual(acts(chatTask('a','doing',['done'])).acts.map(act=>act.label),['완료']);
  assert.deepEqual(acts(chatTask('a','review',['changes','done'],{reviewerId:'me'})).acts.map(act=>act.label),['완료','수정 요청']);
  const submit=acts(chatTask('a','doing',['review'],{reviewerId:'r'}));assert.equal(submit.acts.length,0);assert.match(submit.hint,/검토 맡기기는 .*대화에서/);
  assert.equal(acts(chatTask('a','review',[],{canReassignReviewer:true}),['recovery']).acts.length,0,'검토자 다시 정하기는 대화에서');
  assert.equal(acts(chatTask('a','requested',['accepted'],{canManage:false})).acts.length,0,'보기 전용은 단추가 없다');
  assert.equal(acts(chatTask('a','requested',[])).acts.length,0,'서버가 허락하지 않은 단계는 보이지 않는다');
  assert.deepEqual(acts(chatTask('a','review',['changes'],{reviewerId:'me'})).acts.map(act=>act.label),['수정 요청'],'완료가 막혀도 수정 요청은 둔다(카본 A2)');
  assert.equal(acts(chatTask('a','requested',['accepted'],{assigneeUnavailable:true})).acts.length,0,'담당을 쓸 수 없으면 단추가 없다(카본 A4)');
  assert.equal(acts(chatTask('a','review',['done'],{reviewerId:'r',reviewerUnavailable:true})).acts.length,0);
  // 자세히(12-13): 서버가 준 단계는 그 자리 단추이고 Ctrl Enter는 주 단추 하나를 누른다. 위 막대에는 「나중에」와 「다음 일」이 선다.
  f.run("wsOffice.room='';wsOfficeSelect('chat:t1',{paint:false})");
  const detail=f.run('wsOfficeDetailParts(workspaceTurnModel())');
  assert.match(detail.body,/data-action="ws-chat-stage" data-key="chat:t1" data-stage="accepted" aria-keyshortcuts="Control\+Enter" data-kbd="Ctrl Enter" data-v6k1="Ctrl" data-v6k2="Enter">수락하기/,'고정 칸 주 단추는 글쇠 표(Ctrl Enter)를 단다');
  assert.match(detail.bar,/data-action="ws-queue-skip" data-key="chat:t1" aria-keyshortcuts="H">/);
  assert.match(detail.bar,/data-action="ws-queue-next" aria-keyshortcuts="J">다음 일/);
  assert.doesNotMatch(detail.body,/받기 · 끝내기는 대화방/);
  f.run("wsOfficeSelect('chat:t2',{paint:false});workspaceInbox.chatConfirm='chat:t2'");
  const ask=f.run('wsOfficeDetailParts(workspaceTurnModel()).body');
  assert.match(ask,/수정 요청하고 대화 열기/);assert.match(ask,/data-action="ws-chat-changes-cancel"/);
  // 확인 창은 지금도 수정 요청이 허락될 때만 그린다(카본 A1).
  f.run("workspaceTurn.messenger.data.today.groups.review[0].allowedStages=['done']");assert.doesNotMatch(f.run('wsOfficeDetailParts(workspaceTurnModel()).body'),/수정 요청하고 대화 열기/);
});

test('11-25 메신저 할 일 단계 바꾸기는 회사 CSRF로 메신저 PATCH 한 번을 보내고, 새로 읽어 끝난 일이면 다음 일로 넘어간다',async()=>{
  const {f,calls,box}=await chatFixture({reply:[chatTask('t1','requested',['accepted'])]});
  const before=calls.length;f.run("workspaceInbox.sel='chat:t1'");
  await f.run("wsChatPatch(wsFindItem('chat:t1'),'done')");assert.equal(calls.length,before,'허락되지 않은 단계는 보내지 않는다');
  box.reply={today:{groups:{}},remaining:{groups:{}}};
  await f.run("wsChatPatch(wsFindItem('chat:t1'),'accepted')");
  const patch=calls.find(call=>call.method==='PATCH');
  assert.equal(patch.url,'/messenger/api/messages/m-t1/task');
  assert.equal(patch.headers['X-CSRF-Token'],'csrf-test-1');
  assert.deepEqual(JSON.parse(patch.body),{revision:3,stage:'accepted'});
  assert.equal(calls.slice(calls.indexOf(patch)+1).filter(call=>call.url==='/messenger/api/workday').length,1,'끝나면 할 일을 한 번 새로 읽는다');
  assert.match(String(f.notifications.at(-1)),/수락했습니다\. 남은 일이 없습니다/,'마지막 일이면 다음 일로 간다고 하지 않는다(Fable F2)');
  assert.equal(f.run('workspaceTurn.busy.size'),0);
  assert.equal(f.run('workspaceInbox.sel'),'','남은 일이 없으면 고른 일을 비운다');
  // 남은 일이 있으면 다음 일, 다시 읽기가 실패하면 그 사실을 알린다.
  const two=await chatFixture({reply:[chatTask('t1','requested',['accepted']),chatTask('t3','requested',['accepted'])]});
  two.box.reply={today:{groups:{reply:[chatTask('t3','requested',['accepted'])]}},remaining:{groups:{}}};
  two.f.run("workspaceInbox.sel='chat:t1'");await two.f.run("wsChatPatch(wsFindItem('chat:t1'),'accepted')");assert.match(String(two.f.notifications.at(-1)),/수락했습니다\. 다음 일로 넘어갑니다/);assert.equal(two.f.run('workspaceInbox.sel'),'chat:t3');
  const lost=await chatFixture({reply:[chatTask('t1','requested',['accepted'])]});
  const plainFetch=lost.f.context.fetch;lost.f.context.fetch=async(url,options={})=>options.method==='PATCH'?plainFetch(url,options):{ok:false,status:502,json:async()=>({})};
  await lost.f.run("wsChatPatch(wsFindItem('chat:t1'),'accepted')");assert.match(String(lost.f.notifications.at(-1)),/수락했습니다\. 할 일 목록을 다시 불러오지 못했습니다/);
  // 같은 계정의 로그인 세대가 바뀌어도 단추가 꺼진 채 남지 않는다(Fable F1).
  const gen=await chatFixture({reply:[chatTask('t1','requested',['accepted'])]});gen.f.context.companyAuthCurrent=()=>false;
  await gen.f.run("wsChatPatch(wsFindItem('chat:t1'),'accepted')");assert.equal(gen.f.run('workspaceTurn.busy.size'),0);assert.equal(gen.f.notifications.length,0,'다른 세대의 결과는 알리지 않는다');
  assert.equal(gen.calls.slice(gen.calls.findIndex(call=>call.method==='PATCH')+1).filter(call=>call.url==='/messenger/api/workday').length,1,'같은 계정이면 세대가 바뀌어도 새로 읽어 다시 그린다(검수 FA1)');
});

test('11-26 PATCH 도중 계정이 바뀌면 옛 응답이 새 계정의 busy · 수정 요청 확인 창을 건드리지 않는다(검수 FA2)',async()=>{
  const {f,calls}=await chatFixture({review:[chatTask('t2','review',['changes','done'],{reviewerId:'me'})]});
  let release;const gate=new Promise(resolve=>{release=resolve;});
  const plainFetch=f.context.fetch;f.context.fetch=async(url,options={})=>{if(options.method==='PATCH')await gate;return plainFetch(url,options);};
  f.run("workspaceInbox.chatConfirm='chat:t2'");
  const pending=f.run("wsChatPatch(wsFindItem('chat:t2'),'done')");
  f.run("state.user={...state.user,id:'crew-b',name:'다른 직원'};wsTurnIdentity();workspaceTurn.busy.add('chat:t2');workspaceInbox.chatConfirm='chat:t2'");
  const reads=calls.filter(call=>call.url==='/messenger/api/workday').length;
  release();await pending;
  assert.equal(f.run("workspaceTurn.busy.has('chat:t2')"),true,'새 계정의 busy는 그대로');
  assert.equal(f.run('workspaceInbox.chatConfirm'),'chat:t2','새 계정이 연 확인 창은 그대로');
  assert.equal(calls.filter(call=>call.url==='/messenger/api/workday').length,reads,'다른 계정의 할 일을 옛 응답으로 읽지 않는다');
  assert.equal(f.notifications.length,0);
});

test('11-25 메신저 할 일 단계 바꾸기가 409 · 401이면 알리고 새로 읽되 회사 로그인은 그대로이고, 수정 요청은 바꾼 뒤 그 대화를 연다',async()=>{
  for(const [status,text] of [[409,/그사이 다른 사람이 이 일을 바꿨습니다/],[401,/메신저 로그인이 끝났습니다/],[500,/서버 글/]]){
    const {f,calls,box}=await chatFixture({reply:[chatTask('t1','requested',['accepted'])]});box.patch=status;
    f.run("workspaceInbox.sel='chat:t1';workspaceInbox.chatConfirm='chat:t1'");
    await f.run("wsChatPatch(wsFindItem('chat:t1'),'accepted')");
    assert.equal(f.run('workspaceTurn.busy.size'),0,String(status)+': 바꾸지 못한 일의 단추는 다시 켜진다');
    assert.match(String(f.notifications.at(-1)),text,String(status));
    assert.ok(f.state.user,'회사 로그인은 그대로');assert.ok(calls.some(call=>call.method==='GET'&&call.url==='/messenger/api/workday'&&calls.indexOf(call)>calls.findIndex(c=>c.method==='PATCH')),'새로 읽는다');
    assert.ok(f.run("Boolean(wsFindItem('chat:t1'))"),'일은 순서에 남는다');assert.equal(f.run('workspaceInbox.chatConfirm'),'','실패해도 확인 창은 닫힌다');
  }
  const {f,calls}=await chatFixture({review:[chatTask('t2','review',['changes','done'],{reviewerId:'me'})]});
  const opened=[];f.context.openWorkspaceDestination=destination=>{opened.push(destination);};
  await f.run("wsChatPatch(wsFindItem('chat:t2'),'changes')");
  assert.deepEqual(JSON.parse(calls.find(call=>call.method==='PATCH').body),{revision:3,stage:'changes'});
  assert.deepEqual(plain(opened),[{type:'messenger',label:'대화',channelId:'ch1',messageId:'m-t2'}]);
  assert.match(String(f.notifications.at(-1)),/수정 요청으로 바꿨습니다\. 대화에서 고칠 점을 남겨 주세요/);
});

// 12-05 Fable F1을 12-13 클라이언트 사무실로 옮겼다(젤리 겉의 「끝낸 카드」 기록은 사무실과 함께 걷었다): PULSE 고객 일 처리가 실패하면 까닭을 알리고 단추를 다시 켜며,
// 처리되면 다음 일로 넘어가고, 고칠 점을 적지 않은 「더 고치기」는 보내지 않는다.
test('a failed client action says why and frees its button, a taken one moves on, and 더 고치기 without a note sends nothing',async()=>{
  assert.doesNotMatch(homeSource,/wjActForget/,'the jelly press memory is gone with the old office');
  for(const fail of [true,false]){
    const {f}=turnFixture();
    const read=f.run('wsLoadClients()');
    f.requests.find(row=>row.path==='/api/client-workflow').resolve({items:[{id:'c1',group:'review',reviewerId:f.state.user.id,title:'편집본 확인',projectId:'p1',messageId:'m1',revision:1}]});
    await read;
    f.run("workspaceInbox.sel='client:c1'");
    const acting=f.run("wsClientAct({dataset:{key:'client:c1',workflow:'accept'}})");
    assert.equal(f.run("workspaceTurn.busy.has('client:c1')"),true,'the button is off while sending');
    const post=f.requests.find(row=>row.path==='/api/client-workflow'&&row.body);
    assert.equal(post.body.action,'accept');
    if(fail)post.reject(Object.assign(new Error('그사이 다른 사람이 처리했어요.'),{status:409}));else post.resolve({ok:true});
    await tick();await tick();
    f.requests.filter(row=>row.path==='/api/client-workflow'&&!row.body).at(-1).resolve({items:[]});
    await acting;
    assert.equal(f.run('workspaceTurn.busy.size'),0,'the button is on again');
    assert.match(String(f.notifications.at(-1)),fail?/그사이 다른 사람이 처리했어요/:/처리했습니다\. 다음 일로 넘어갑니다/,fail?'409: the reason is shown':'taken: moves to the next row');
    if(fail){assert.equal(f.run('workspaceInbox.sel'),'client:c1','409: the pick stays where it was');continue;}
    assert.notEqual(f.run('workspaceInbox.sel'),'client:c1');
  }
  // 고칠 점을 적지 않은 「더 고치기」는 보내지 않는다
  const {f}=turnFixture();
  const read=f.run('wsLoadClients()');
  f.requests.find(row=>row.path==='/api/client-workflow').resolve({items:[{id:'c2',group:'review',reviewerId:f.state.user.id,title:'다시 볼 일',projectId:'p2',messageId:'m2',revision:1}]});
  await read;
  assert.ok(f.run("wsFindItem('client:c2')"),'the item is in my turn');
  const sent=f.requests.length;
  await f.run("wsClientAct({dataset:{key:'client:c2',workflow:'request_changes'}})");
  assert.equal(f.requests.length,sent,'nothing is sent without a note');
  assert.match(String(f.notifications.at(-1)),/무엇을 더 고칠지 적어 주세요/);
});

test('12-26 결재 줄은 답을 기다리는 손님 바로 뒤, 오늘 챙길 일 앞에 선다. 기다리는 분이 없으면 맨 위이고, 그린 차례와 J K 차례와 처음 고름이 같다',async()=>{
  const {f}=await rankedFixture();
  f.context.qdAllowed=()=>true;f.context.qdRemaining=()=>2;f.run('globalThis.qdState={data:{items:[1,2]},error:""}');
  const rows=()=>plain(f.run('wsOfficeRows(workspaceTurnModel())')),body=()=>f.run('wsOfficeListParts(workspaceTurnModel()).body'),
    drawn=html=>[...html.matchAll(/class="ws-row[^"]*" data-action="ws-inbox-select" data-key="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(rows(),['client:c1','client:c3','chat:t2','chat:t1','qd','work:w2','work:w1','chat:t3','tip:1','tip:2']);
  const html=body();
  assert.deepEqual(drawn(html),rows());
  assert.match(html,/data-key="chat:t1"[\s\S]*<div class="ws-qd-pin">[\s\S]*<span>오늘 챙길 일<\/span>/,'결재 줄은 다음 띠의 이름 앞에 선다');
  assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.match(html,/data-key="client:c1" tabindex="0"/,'탭은 첫 손님 줄에서 시작한다');
  // 처음 고름도 손님이다
  f.run("workspaceInbox.sel='';workspaceInbox.firstPick=true;wsO.armed=true;wsOfficeFirstPick(workspaceTurnModel())");
  assert.equal(f.run('workspaceInbox.sel'),'client:c1');
  // 기다리는 분을 모두 나중으로 미루면 결재 줄이 맨 위다
  f.run("workspaceInbox.sel='';workspaceInbox.skipped=['client:c1','client:c3','chat:t2','chat:t1']");
  assert.equal(rows()[0],'qd');assert.deepEqual(drawn(body()),rows());
  // 남은 결재가 없으면 줄도 없다
  f.context.qdRemaining=()=>0;assert.equal(rows().includes('qd'),false);
});

test('12-26 검토 중으로 바꾼 문의도 답장이 나가기 전에는 답을 기다리는 손님이다. 신규 뒤, 결재 줄 앞에 선다',async()=>{
  const {f}=await rankedFixture();
  f.context.qdAllowed=()=>true;f.context.qdRemaining=()=>2;f.run('globalThis.qdState={data:{items:[1,2]},error:""}');
  const row=(id,priority,hours)=>({id,kind:'inquiry',room:'desk',priority,title:'문의',customerName:id,summary:'',waitingSince:new Date(Date.now()-hours*3600000).toISOString(),waitingHours:hours,dueDate:'',href:'/'});
  f.context.__crm=[row('late',0,30),row('fresh',1,2),row('old',2,70),row('mid',2,20)];
  f.context.crmCanAccess=()=>true;f.run('workspaceTurn.crm.data={items:globalThis.__crm};workspaceTurn.crm.status="ready"');
  const model=plain(f.run('workspaceTurnModel()')),mine=model.items.filter(item=>item.kind==='crm');
  assert.deepEqual(mine.map(item=>[item.crm.customerName,item.rank]),[['late',0],['fresh',1],['old',2],['mid',2]]);
  const keys=plain(f.run('wsOfficeRows(workspaceTurnModel())')),qd=keys.indexOf('qd');
  assert.ok(mine.every(item=>keys.indexOf(item.key)<qd)&&keys.indexOf('work:w2')>qd,JSON.stringify(keys));
  assert.match(f.run('wsOfficeListParts(workspaceTurnModel()).body'),/<span>답을 기다리는 사람<\/span><span class="ws-n">5<\/span>/);
  // 우리가 손님의 답을 기다리는 알림(시안 확인 안내)은 오늘 챙길 일이라 결재 뒤에 선다. 닷새가 지나 급해지면 맨 위다
  const nudge=(id,priority,hours)=>({...row(id,priority,hours),id:`crm-rem:pulse-preview:${id}:latest`,kind:'reminder',room:'pulse',title:'시안 확인 안내'});
  // 답변을 마친 유학 상담의 마감 알림도 같다. 오늘 연락하기로 약속한 고객만 답을 기다리는 사람에 선다
  const due=(id,kind)=>({...nudge(id,1,5),id:`crm-rem:${kind}:${id}:2027-01-04`,room:'path'});
  f.context.__crm=[nudge('soon',1,80),nudge('urgent',0,130),due('answered','path-reminder'),due('promised','pulse-followup'),row('fresh',1,2)];
  f.run('workspaceTurn.crm.data={items:globalThis.__crm}');
  const after=plain(f.run('wsOfficeRows(workspaceTurnModel())')),at=key=>after.findIndex(name=>name.includes(key));
  assert.ok(at('pulse-preview:urgent')<at('fresh')&&at('fresh')<after.indexOf('qd')&&after.indexOf('qd')<at('pulse-preview:soon'),JSON.stringify(after));
  assert.ok(at('pulse-followup:promised')<after.indexOf('qd')&&after.indexOf('qd')<at('path-reminder:answered'),JSON.stringify(after));
});
