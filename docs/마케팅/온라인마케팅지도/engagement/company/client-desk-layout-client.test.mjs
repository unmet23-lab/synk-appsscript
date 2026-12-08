import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';

// 고객 관리 10판(2026-10-13): 「지금」 기본 탭, 탭으로만 섹션을 고르고 원본 DOM은 그대로, 목록 묶음과 머리 숫자 필터.
const id='11111111-1111-4111-8111-111111111111';
const project={id,revision:1,title:'단계별 합성 프로젝트',customerName:'합성 고객',ownerName:'담당자',ownerId:'owner',teamId:'team',stage:'planning',dueDate:'2026-10-20',messages:[],versions:[],kickoff:{enabled:true,status:'waiting',missingCount:2}};
const panels='[["kickoff","<p>k</p>"],["materials","<p>m</p>"],["messages","<p>c</p>"],["record","<form></form>"],["versions","<p>v</p>"],["schedule","<p>s</p>"]]';
function fixture(){const events={},frames=[],nodes=new Map(),sections=[];const context=vm.createContext({console,Date,Intl,URL,URLSearchParams,Map,Set,structuredClone,escape:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),state:{user:{id:'owner',role:'member',teamId:'team'},tab:'workroom'},wr:{view:'clients'},location:new URL('http://localhost:64046/?tab=workroom&section=clients'),history:{replaceState(){}},document:{activeElement:null,body:{},documentElement:{},addEventListener(type,fn,options){(events[type]||=[]).push({fn,options});},getElementById:key=>nodes.get(key),querySelector:()=>null,querySelectorAll:selector=>selector==='[data-project-section]'?sections:[]},window:{scrollX:0,scrollY:0,scrollTo(){}},requestAnimationFrame(fn){frames.push(fn);},queueMicrotask(){},render(){},notify(){},api(){return new Promise(()=>{});}});for(const name of ['client-project-screen-plan.js','client-project-screen.js','client-projects.js'])vm.runInContext(readFileSync(new URL('public/'+name,import.meta.url),'utf8'),context);Object.assign(context,{id,project:structuredClone(project)});const run=code=>vm.runInContext(code,context);run('clientDesk.userId="owner";clientDesk.id=id;clientDesk.data={projects:[project],canWrite:true,members:[{id:"owner",name:"담당자"}],reviewers:[],stages:{received:"접수",planning:"기획",review:"고객 확인",archived:"보관"}};clientDesk.workflowLoaded=true');function section(key){const node={tagName:'DETAILS',dataset:{projectId:id,projectSection:key},open:false,parentElement:null};sections.push(node);return node;}function body(tab='now'){const node={dataset:{cpsTab:tab},querySelectorAll:()=>[],querySelector:()=>null};nodes.set('cps-body-'+id,node);return node;}return {context,run,events,frames,nodes,section,body};}
const tag=(html,key)=>html.match(new RegExp(`<details[^>]*data-project-section="${key}"[^>]*>`))?.[0]||'';

test('the project view starts on its stage-matched compressed tab and groups all sections into 3 core tabs plus all',()=>{const f=fixture(),html=f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`);assert.match(html,/class="cps-body"[^>]*data-cps-tab="prep"/);assert.match(html,/aria-selected="true"[^>]*data-tab="prep"/);assert.match(tag(html,'messages'),/data-cps-tab="talk"/);assert.match(tag(html,'kickoff'),/data-cps-tab="prep"/);assert.match(tag(html,'materials'),/data-cps-tab="prep"/);assert.match(tag(html,'versions'),/data-cps-tab="ship"/);assert.match(tag(html,'record'),/data-cps-tab="prep"/);assert.equal((html.match(/data-client-form="project"/g)||[]).length,0);});
test('tabs without any rendered section are left out and attention is counted where it is shown',()=>{const f=fixture(),html=f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`),bare=f.run('clientProjectScreenDetail(project,clientDesk.data,[["kickoff","<p>k</p>"],["record","<form></form>"]])');assert.match(html,/data-tab="prep"/);assert.doesNotMatch(bare,/data-tab="(talk|ship)"/);assert.match(bare,/data-tab="prep"[\s\S]*data-tab="all"/);const tabs=html.slice(html.indexOf('role="tablist"'));assert.match(tabs,/data-tab="prep"><span>자료 및 계약 준비<\/span><b class="cps-tab-count"><span class="cps-sr">확인할 일 <\/span>1/);assert.doesNotMatch(tabs,/data-tab="ship"><span>시안, 납품, 성과<\/span><b/);});
test('a pending link to a section outside the current tab opens on its own tab',()=>{const f=fixture();f.run('clientDesk.target={projectId:id,versionId:"33333333-3333-4333-8333-333333333333",messageId:null,seconds:null};clientDesk.targetApplied=""');const html=f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`);assert.match(html,/class="cps-body"[^>]*data-cps-tab="ship"/);assert.equal(f.run('cpsRecord(id).tab'),'ship');});
test('reveal moves to the hidden section tab, a quiet draft restore only opens the section',()=>{const f=fixture(),bodyNode=f.body('prep'),versions=f.section('versions');f.context.field={parentElement:versions};f.run('cpsRecord(id).tab="prep";cpsRecord(id).now={stage:"planning",keys:new Set(["kickoff","messages"])}');f.run('clientProjectReveal(field,{quiet:true})');assert.equal(versions.open,true);assert.equal(bodyNode.dataset.cpsTab,'prep');assert.equal(f.run('cpsRecord(id).tab'),'prep');f.run('clientProjectReveal(field)');assert.equal(bodyNode.dataset.cpsTab,'ship');assert.equal(f.run('cpsRecord(id).tab'),'ship');assert.equal(f.run('cpsRecord(id).open.versions'),true);});
test('selecting a new project resets custom tab choice and restores stage default tab',()=>{const f=fixture();f.run('project.schedule={enabled:true,status:"attention",pendingCount:1}');assert.match(tag(f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`),'schedule'),/data-cps-now="true"/);f.run('project.schedule={enabled:true,status:"complete",pendingCount:0}');assert.match(tag(f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`),'schedule'),/data-cps-now="true"/);f.run('cpsRecord(id).tab="ship";clientProjectListSelected()');assert.equal(f.run('cpsRecord(id).tab'),null);assert.match(tag(f.run(`clientProjectScreenDetail(project,clientDesk.data,${panels})`),'schedule'),/data-cps-now="false"/);assert.equal(f.run('cpsRecord(id).tab'),'prep');});
test('a tab click only changes which sections are shown and keyboard arrows move between tabs',()=>{const f=fixture(),bodyNode=f.body('prep'),tabs=['talk','ship','prep','all'].map(tab=>({dataset:{projectScreen:'tab',projectId:id,tab},setAttribute(name,value){this[name]=value;},focus(){this.focused=true;}}));bodyNode.querySelectorAll=()=>tabs;for(const node of tabs){node.closest=selector=>selector==='[data-project-screen]'||selector==='[data-project-screen="tab"]'?node:null;node.parentElement={querySelectorAll:()=>tabs};}for(const event of f.events.click)event.fn({target:tabs[1]});assert.equal(bodyNode.dataset.cpsTab,'ship');assert.equal(tabs[1]['aria-selected'],'true');assert.equal(tabs[0]['aria-selected'],'false');let prevented=false;for(const event of f.events.keydown)event.fn({target:tabs[1],key:'ArrowRight',preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(bodyNode.dataset.cpsTab,'prep');assert.equal(tabs[2].focused,true);assert.equal(f.run('cpsRecord(id).tab'),'prep');});
test('the list puts my turn first in workflow order, then the rest, then archived',()=>{const f=fixture();f.context.rows=[{id:'a',stage:'planning',title:'에이',customerName:'고객',ownerName:'갑',messages:[]},{id:'b',stage:'review',title:'비',customerName:'고객',ownerName:'을',messages:[{author:'customer',resolved:false}]},{id:'c',stage:'received',title:'씨',customerName:'고객',ownerName:'병',messages:[]},{id:'z',stage:'archived',title:'제트',customerName:'고객',ownerName:'정',messages:[]}];f.run('clientDesk.projectGroups=[{projectId:"c",counts:{actionable:2}},{projectId:"b",counts:{actionable:1}},{projectId:"a",counts:{actionable:0,waiting:1}}]');const html=f.run('cdProjectRows(rows,null,clientDesk.data)'),at=key=>html.indexOf(`data-id="${key}"`);assert.ok(at('c')<at('b')&&at('b')<at('a')&&at('a')<at('z'));assert.match(html,/내 차례<b>2<\/b>/);assert.match(html,/진행 중<b>1<\/b>/);assert.match(html,/보관<b>1<\/b>/);assert.match(html,/data-id="b"[^>]*data-turn="mine"/);assert.doesNotMatch(html,/data-id="a"[^>]*data-turn/);assert.match(html,/요청 1/);assert.match(html,/data-client-project-contact="a"/);});
test('head numbers filter the list and search also matches the owner',()=>{const f=fixture();f.run('clientDesk.data.projects=[{id:"a",stage:"planning",title:"에이",customerName:"고객",ownerName:"김담당",receiptId:"",messages:[{author:"customer",resolved:false}]},{id:"b",stage:"review",title:"비",customerName:"고객",ownerName:"이담당",receiptId:"",nextContactDate:"2000-01-01",messages:[]},{id:"c",stage:"review",title:"씨",customerName:"고객",ownerName:"박담당",receiptId:"",nextContactDate:"2999-01-01",messages:[{author:"customer",resolved:true}]}]');const ids=()=>f.run('cdVisibleRows(clientDesk.data).map(row=>row.id).join()');assert.equal(ids(),'a,b,c');f.run('clientDesk.quick="requests"');assert.equal(ids(),'a');f.run('clientDesk.quick="contact"');assert.equal(ids(),'b');f.run('clientDesk.quick=null;clientDesk.search="박담"');assert.equal(ids(),'c');});
test('the head keeps the follow-up count hook and offers the numbers as list filters',()=>{const f=fixture(),html=f.run('clientDeskPanel()');assert.match(html,/class="client-desk cdx"/);assert.match(html,/data-client-quick="requests"/);assert.match(html,/data-client-quick="contact"[^>]*><strong data-client-followup-due-count>/);assert.match(html,/data-client-search-action="open"/);assert.match(html,/data-client-filter-value="all"/);assert.match(html,/data-client-search /);assert.match(html,/data-client-project-results/);});
test('the next-action card preserves actions and calm or stale states while the separate stage track remains current',()=>{
  const f=fixture(),stages=['received','planning','producing','review','delivered','archived'];
  const plan={primary:{title:'시안을 고객에게 보내기',href:'?tab=workroom&section=clients&project='+id,actionLabel:'시안 열기'},counts:{actionable:1,waiting:0},reason:'',workflowStale:false,attentionSections:[]};
  stages.forEach(stage=>{
    f.run(`project.stage=${JSON.stringify(stage)}`);
    const html=f.run(`cpsNext(project,${JSON.stringify(plan)})`);
    assert.match(html,/data-state="act"/);
    assert.match(html,/시안을 고객에게 보내기/);
    assert.match(html,/data-project-screen="primary"/);
    assert.ok(html.includes(`data-project-id="${id}"`));
    assert.match(html,/시안 열기/);
    assert.doesNotMatch(html,/<img|cps-next-art/);
    assert.equal((f.run('cpsTrack(project,clientDesk.data)').match(/aria-current="step"/g)||[]).length,1);
  });
  f.run('project.stage="archived"');
  const calm=f.run('cpsNext(project,{primary:null,counts:{actionable:0,waiting:0},reason:"",workflowStale:false,attentionSections:[]})');
  assert.match(calm,/data-state="calm"/);assert.match(calm,/보관한 프로젝트예요/);
  assert.doesNotMatch(calm,/cps-next-word|data-project-screen="primary"|<img/);
  const stale=f.run('cpsNext(project,{primary:null,counts:null,reason:"",workflowStale:true,attentionSections:[]})');
  assert.match(stale,/data-state="stale"/);assert.match(stale,/data-client="refresh"/);
  assert.doesNotMatch(stale,/data-project-screen="primary"|<img/);
  f.run('project.stage="<b>"');
  assert.doesNotMatch(f.run(`cpsNext(project,${JSON.stringify(plan)})`),/<b>|<img/);
});
test('legacy stage artwork remains available through all six existing static routes',()=>{
  const stages=['received','planning','producing','review','delivered','archived'],server=readFileSync(new URL('server.mjs',import.meta.url),'utf8');
  assert.ok(server.includes("for(const stage of ['received','planning','producing','review','delivered','archived'])files['/client-desk-stage-'+stage+'.webp']=['public/client-desk-stage-'+stage+'.webp','image/webp'];"));
  for(const stage of stages)assert.ok(existsSync(new URL(`public/client-desk-stage-${stage}.webp`,import.meta.url)),stage);
});

// ── 판 129 최종 검수(ws-overhaul-rel129) GB1~GB6 회귀 시험 ──
const otherId='22222222-2222-4222-8222-222222222222';
function perfForm(values){
  const fieldset={disabled:false,isConnected:true},submit={disabled:false,isConnected:true};
  const form={dataset:{clientForm:'perf-share',projectId:id},_values:values,isConnected:true,closest:()=>form,querySelector:selector=>selector==='fieldset'?fieldset:selector==='[type="submit"]'?submit:null,querySelectorAll:()=>[],elements:{}};
  return form;
}
function withFormData(f){f.context.FormData=class{constructor(form){this.rows=Object.entries(form._values||{});}[Symbol.iterator](){return this.rows[Symbol.iterator]();}};}
async function submitForm(f,form){for(const event of f.events.submit||[])await event.fn({target:form,preventDefault(){}});}
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));

test('GB1: an invite link is bound to its project and is dropped when another project is opened',()=>{
  const f=fixture();
  f.context.selectWorkspaceView=()=>{};
  f.run(`clientDesk.invite={url:'http://localhost/pulse-app/#invite=token-a',projectId:${JSON.stringify(otherId)}}`);
  const foreign=f.run('cdDetail(project,clientDesk.data)');
  assert.doesNotMatch(foreign,/invite=token-a/,'another project invite must never render here');
  f.run(`clientDesk.invite={url:'http://localhost/pulse-app/#invite=token-b',projectId:id}`);
  assert.match(f.run('cdDetail(project,clientDesk.data)'),/invite=token-b/);
  f.run(`openClientWorkflowLink('/?tab=workroom&section=clients&project=${otherId}')`);
  assert.equal(f.run('clientDesk.invite'),null,'opening another project from the timeline clears the invite');
});

test('GB3·GB5·GB6: share stores the server-saved values, reports a hidden lounge and keeps other projects locked',async()=>{
  const f=fixture();withFormData(f);
  const calls=[];
  f.context.api=async(path,body)=>{calls.push({path,body});return {ok:true,report:{title:'서버 제목',body:['수치 요약','하나(서버)','둘','셋','넷'],nextActions:['가(서버)','나','다']},share:{title:'서버 제목',periodDays:30,views:120,reactions:7,inquiries:2,orders:1,sharedAt:'2026-12-07T01:00:00.000Z'},visibleInLounge:false};};
  f.run(`clientDesk.perfBusy[${JSON.stringify(otherId)}]=true`);
  await submitForm(f,perfForm({title:'제출 제목',periodDays:'30',views:'120',reactions:'7',inquiries:'2',orders:'1',highlights:'하나\n둘\n셋\n넷',nextActions:'가\n나\n다'}));
  await settle();
  assert.equal(calls.length,1,'project A is not blocked by project B being busy');
  const cache=f.run('clientDesk.perfCache[id]');
  assert.equal(cache.title,'서버 제목');
  assert.equal(cache.highlights,'하나(서버)\n둘\n셋\n넷','highlights come from the saved report body (after the metric line)');
  assert.equal(cache.nextActions,'가(서버)\n나\n다','next actions come from the saved report');
  assert.equal(cache.lastSharedAt,'2026-12-07T01:00:00.000Z');
  assert.match(f.run('clientDesk.perfStatus[id]'),/공개 스위치가 꺼져 있어 고객 화면에는 아직 보이지 않아요/);
  assert.equal(f.run(`clientDesk.perfBusy[${JSON.stringify(otherId)}]`),true,'B lock survives A finishing');
  assert.equal(f.run('Boolean(clientDesk.perfBusy[id])'),false);
  const html=f.run('cdPerformanceSharePanel(project,false)');
  assert.match(html,/name="title" value="[^"]*" maxlength="80"/);
  assert.match(html,/최대 4줄/);assert.match(html,/최대 3줄/);
});

test('GB4: a preview without matched posts asks for manual numbers instead of trusting zeros',async()=>{
  const f=fixture();
  f.context.api=async()=>({observed:{matchedPosts:0,views:0,reactions:0},suggested:{title:'요약',periodDays:14,views:0,reactions:0,inquiries:0,orders:0,nextActions:[]}});
  const button={dataset:{client:'perf-preview',id},disabled:false,textContent:'',closest:()=>button};
  for(const event of f.events.click||[])await event.fn({target:button});
  await settle();
  assert.equal(f.run('clientDesk.perfStatus[id]'),'연결된 게시 성과가 아직 없어 직접 입력하거나 이전 공유 값을 수정해 주세요.');
});

test('GB2: every client sub module follows cdViewActive so CRM projects behaves like the workroom',()=>{
  const dir=new URL('public/',import.meta.url);
  const files=['client-changes.js','client-closeout.js','client-completion-records.js','client-delivery-archive.js','client-delivery.js','client-drafts.js','client-kickoff.js','client-materials.js','client-progress-update.js','client-project-news.js','client-project-screen.js','client-reply-templates.js','client-rights.js','client-scene-requests.js','client-schedule.js','client-startup.js'];
  for(const name of files){
    const source=readFileSync(new URL(name,dir),'utf8');
    const bare=source.replaceAll("(typeof cdViewActive==='function'?cdViewActive():state.tab==='workroom'&&typeof wr!=='undefined'&&wr.view==='clients')",'');
    assert.doesNotMatch(bare,/state\.tab===?'workroom'&&wr\.view===?'clients'/,name);
    assert.match(source,/typeof cdViewActive==='function'\?cdViewActive\(\)/,name);
  }
  const f=fixture();
  f.run('state.tab="crm";globalThis.crmHubState={section:"projects"}');
  assert.equal(f.run('cdViewActive()'),true);
  assert.equal(f.run('cpsVisible(id)'),true,'the project screen module is live inside CRM projects');
});

// ── 판 129 2차 검수(ws-overhaul-rel129-r2) GA5 · GA7 · GA8 회귀 시험 ──
test('GA8: over-limit highlights, next actions or title are refused with a specific error instead of being cut and sent',async()=>{
  const cases=[
    [{title:'제목',highlights:'1\n2\n3\n4\n5',nextActions:'가'},/핵심 성과 요약은 최대 4줄까지 공유할 수 있어요\. 지금 5줄이에요\./],
    [{title:'제목',highlights:'1',nextActions:'가\n나\n다\n라'},/다음 추천 액션은 최대 3줄까지 공유할 수 있어요\. 지금 4줄이에요\./],
    [{title:'가'.repeat(81),highlights:'1',nextActions:'가'},/요약 제목은 80자 이내로 줄여 주세요\. 지금 81자예요\./],
  ];
  for(const [values,message] of cases){
    const f=fixture();withFormData(f);const calls=[];f.context.api=async(path,body)=>{calls.push({path,body});return {ok:true,share:{}};};
    await submitForm(f,perfForm({periodDays:'14',views:'',reactions:'',inquiries:'',orders:'',...values}));
    await settle();
    assert.equal(calls.length,0,'nothing is posted while a limit is exceeded');
    assert.match(f.run('clientDesk.perfStatus[id]'),message);
    assert.equal(f.run('Boolean(clientDesk.perfBusy[id])'),false);
  }
  // 빈 줄은 세지 않는다: 4줄 + 빈 줄은 통과
  const f=fixture();withFormData(f);const calls=[];f.context.api=async(path,body)=>{calls.push({path,body});return {ok:true,report:{},share:{title:'t',periodDays:14,sharedAt:'2026-12-07T01:00:00.000Z'}};};
  await submitForm(f,perfForm({title:'가'.repeat(80),periodDays:'14',views:'',reactions:'',inquiries:'',orders:'',highlights:'1\n\n2\n3\n4\n',nextActions:'가\n\n나\n다'}));
  await settle();
  assert.equal(calls.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].body.highlights)),['1','2','3','4']);
  assert.equal(f.run('clientDesk.perfCache[id].highlights'),'1\n2\n3\n4','without a saved body the validated submitted lines are what the server stored');
});

test('GA7: a share whose answer is lost asks to check the latest share before it can be sent again',async()=>{
  const f=fixture();withFormData(f);
  const calls=[];let mode='network';
  f.context.api=async(path,body)=>{calls.push({path,body});if(mode==='network')throw new TypeError('Failed to fetch');if(mode==='timeout')throw Object.assign(new Error('Gateway Timeout'),{status:504});if(path.endsWith('/performance-preview'))return {suggested:{title:'요약',periodDays:14,views:1,reactions:0,inquiries:0,orders:0,nextActions:[]},lastShared:{sharedAt:'2026-12-07T01:00:00.000Z'}};return {ok:true,report:{},share:{title:'요약',periodDays:14,sharedAt:'2026-12-07T02:00:00.000Z'}};};
  const confirms=[];let answer=false;f.context.confirm=message=>{confirms.push(message);return answer;};
  const values={title:'요약',periodDays:'14',views:'1',reactions:'',inquiries:'',orders:'',highlights:'좋았어요',nextActions:''};
  const note='응답이 끊겨 저장 여부를 확인할 수 없어요. 먼저 성과 초안 불러오기로 최근 공유 기록을 확인한 뒤 다시 시도해 주세요.';
  await submitForm(f,perfForm(values));await settle();
  assert.equal(calls.length,1);
  assert.equal(f.run('clientDesk.perfStatus[id]'),note);
  assert.equal(f.run('clientDesk.perfUncertain[id]'),true);
  // 다시 누르면 먼저 확인을 묻고, 취소하면 보내지 않는다
  await submitForm(f,perfForm(values));await settle();
  assert.equal(confirms.length,1);assert.equal(calls.length,1,'a cancelled confirmation does not post a duplicate');
  assert.equal(f.run('clientDesk.perfStatus[id]'),note);
  // 시간 초과(504)도 같은 안내 · 확인을 거쳐 다시 보낼 수 있다
  answer=true;mode='timeout';
  await submitForm(f,perfForm(values));await settle();
  assert.equal(confirms.length,2);assert.equal(calls.length,2);
  assert.equal(f.run('clientDesk.perfStatus[id]'),note);
  // 초안 불러오기로 최근 공유를 확인하면 확인 플래그가 풀린다
  mode='ok';
  const button={dataset:{client:'perf-preview',id},disabled:false,textContent:'',closest:()=>button};
  for(const event of f.events.click||[])await event.fn({target:button});
  await settle();
  assert.equal(f.run('Boolean(clientDesk.perfUncertain[id])'),false);
  await submitForm(f,perfForm(values));await settle();
  assert.equal(confirms.length,2,'no extra confirmation after the latest share was checked');
  assert.equal(f.run('clientDesk.perfStatus[id]'),'고객 화면에 성과 한 장 요약을 게시했어요.');
  // 서버가 거절한 오류(400)는 저장되지 않은 것이 확실하므로 확인 플래그를 세우지 않는다
  f.context.api=async()=>{throw Object.assign(new Error('제목과 핵심 한 줄을 입력해 주세요.'),{status:400});};
  await submitForm(f,perfForm(values));await settle();
  assert.equal(f.run('Boolean(clientDesk.perfUncertain[id])'),false);
  assert.equal(f.run('clientDesk.perfStatus[id]'),'제목과 핵심 한 줄을 입력해 주세요.');
});

test('GA5: the real delivery and schedule modules work inside CRM projects (not only the workroom)',async()=>{
  const f=fixture();
  for(const name of ['client-delivery.js','client-schedule.js'])vm.runInContext(readFileSync(new URL('public/'+name,import.meta.url),'utf8'),f.context);
  f.run('state.tab="crm";globalThis.crmHubState={section:"projects"};wr.view="home"');
  assert.equal(f.run('cdViewActive()'),true);
  assert.equal(f.run('cdelVisible(id)'),true,'delivery panel is live in CRM projects');
  assert.equal(f.run('csVisible(id)'),true,'schedule panel is live in CRM projects');
  const calls=[];
  f.context.api=async path=>{calls.push(path);return new Promise(()=>{});};
  const clickWith=async dataset=>{const button={dataset,disabled:false,closest:selector=>Object.keys(dataset).some(key=>selector.includes('data-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())))?button:null};for(const event of f.events.click||[])await event.fn({target:button,preventDefault(){}});};
  await clickWith({deliveryAction:'refresh',projectId:id});
  await settle();
  assert.ok(calls.includes('/api/client-projects/'+id+'/delivery'),'「새로 불러오기」 fires the real delivery request in CRM mode: '+calls.join());
  calls.length=0;
  await clickWith({scheduleAction:'refresh',projectId:id});
  await settle();
  assert.ok(calls.length>=1,'the schedule refresh handler runs and asks the server again in CRM mode');
  assert.ok(calls.every(path=>path.startsWith('/api/client-projects')||path.startsWith('/api/client-workflow')),calls.join());
  // 같은 클릭을 CRM의 다른 섹션에서 하면 아무 요청도 보내지 않는다(대조군)
  calls.length=0;
  f.run('crmHubState.section="customers"');
  assert.equal(f.run('cdelVisible(id)'),false);
  await clickWith({deliveryAction:'refresh',projectId:id});
  await clickWith({scheduleAction:'refresh',projectId:id});
  await settle();
  assert.equal(calls.length,0);
});

// ── 판 129 3차 검수(ws-overhaul-rel129-20261207-r3) GA7 회귀 시험 ──
test('R3 GA7: after a lost share answer, loading the draft keeps the typed share draft and reports the last share',async()=>{
  const key=id+':perf-share:';
  const typed={title:'직접 쓴 제목',highlights:'직접 쓴 한 줄',views:'42'};
  const preview=async(f,response)=>{
    f.context.api=async()=>response;
    const button={dataset:{client:'perf-preview',id},disabled:false,textContent:'',closest:()=>button};
    for(const event of f.events.click||[])await event.fn({target:button});
    await settle();
  };
  const suggested={title:'서버 요약',periodDays:14,views:1,reactions:0,inquiries:0,orders:0,nextActions:[]};
  // 1) 끊김 뒤(perfUncertain) + 작성 중 초안: 초안 유지, 최근 공유 시각 안내, 재시도 가능 상태로 푼다
  {
    const f=fixture();
    f.run(`clientDesk.perfUncertain[id]=true;clientDesk.drafts[${JSON.stringify(key)}]=${JSON.stringify(typed)};clientDesk.draftRevisions[${JSON.stringify(key)}]=3`);
    await preview(f,{suggested,lastShared:{sharedAt:'2026-12-07T01:00:00.000Z'}});
    assert.deepEqual(JSON.parse(f.run(`JSON.stringify(clientDesk.drafts[${JSON.stringify(key)}])`)),typed,'the typed share draft survives the preview');
    assert.equal(f.run(`clientDesk.draftRevisions[${JSON.stringify(key)}]`),3);
    assert.match(f.run('clientDesk.perfStatus[id]'),/^최근 공유 기록\(.+\)을 확인했어요\. 작성 중이던 입력 내용은 그대로 두었어요\.$/);
    assert.equal(f.run('Boolean(clientDesk.perfUncertain[id])'),false,'the check unlocks retrying');
    assert.equal(f.run('clientDesk.perfCache[id].lastSharedAt'),'2026-12-07T01:00:00.000Z');
  }
  // 2) 끊김 뒤인데 공유 기록이 없으면 다시 공유하라고 안내하고, 초안이 비어 있어도 지우지 않는다
  {
    const f=fixture();
    f.run(`clientDesk.perfUncertain[id]=true;clientDesk.drafts[${JSON.stringify(key)}]=${JSON.stringify(typed)}`);
    await preview(f,{suggested});
    assert.deepEqual(JSON.parse(f.run(`JSON.stringify(clientDesk.drafts[${JSON.stringify(key)}])`)),typed);
    assert.equal(f.run('clientDesk.perfStatus[id]'),'아직 공유된 기록이 없어요. 작성 중이던 입력 내용은 그대로 두었으니 다시 공유해 주세요.');
    assert.equal(f.run('Boolean(clientDesk.perfUncertain[id])'),false);
  }
  // 3) 끊김이 없어도 이미 입력해 둔 공유 초안은 지우지 않는다
  {
    const f=fixture();
    f.run(`clientDesk.drafts[${JSON.stringify(key)}]=${JSON.stringify(typed)}`);
    await preview(f,{suggested,lastShared:{sharedAt:'2026-12-06T01:00:00.000Z'}});
    assert.deepEqual(JSON.parse(f.run(`JSON.stringify(clientDesk.drafts[${JSON.stringify(key)}])`)),typed);
    assert.match(f.run('clientDesk.perfStatus[id]'),/작성 중이던 입력 내용은 그대로 두었어요/);
  }
  // 4) 대조군: 초안도 끊김도 없으면 예전처럼 서버 초안을 채우는 안내를 준다
  {
    const f=fixture();
    await preview(f,{suggested});
    assert.equal(f.run(`clientDesk.drafts[${JSON.stringify(key)}]===undefined`),true);
    assert.equal(f.run('clientDesk.perfStatus[id]'),'성과 초안을 불러왔어요. 숫자와 제안을 확인한 뒤 공유해 주세요.');
  }
});
