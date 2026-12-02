import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/rsi-health.js',import.meta.url),'utf8');
const css=readFileSync(new URL('./public/rsi-health.css',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const proposal=(over={})=>({id:'a1b2c3d4e5f60718',area:'지침',title:'docs/AI_운영원칙.md 분할 및 압축',gain:'핵심 문서가 짧아져 AI가 규칙을 빠뜨리지 않고 따라요.',
  evidence:'41,000자(상한 105%)',question:'운영 원칙을 두 장으로 나눌까요?',source:'계기판',seenAt:'2026-12-02',decision:null,...over});
const view=(over={})=>({ready:true,generatedAt:'2026-12-02T03:40:00.000Z',receivedAt:new Date(Date.now()-2*3600000).toISOString(),status:'정상',pauseReason:'',latestDate:'2026-12-02',
  metrics:{finish:{bloatedDocs:2,staleSpots:1234},quality:{firstPassRate:72,slipAfterBlock:0},picks:{hitRate:null,collectIssues:1},speed:{gateMisses:3,reviewChains:1}},
  trend:[{date:'2026-11-20',staleSpots:150,bloatedDocs:2,firstPassRate:70,hitRate:60},{date:'2026-11-27',staleSpots:140,bloatedDocs:2,firstPassRate:71,hitRate:61},{date:'2026-12-02',staleSpots:120,bloatedDocs:2,firstPassRate:72,hitRate:64}],
  candidates:[{path:'docs/현장노트/AI_CLI.md',expired:1,stale:0,broken:0,duplicate:0},{path:'docs/마케팅/기획장부/제작절차.md',expired:3,stale:2,broken:1,duplicate:1}],
  proposals:[proposal(),proposal({id:'run-1',area:'제안',title:'반복 재검수 사슬 원인 점검',source:'실행',question:'',gain:''})],
  runs:[{id:'202612020340-abcdef',date:'2026-12-02',state:'올림',files:['docs/현장노트/AI_CLI.md'],commit:'0123abcd',summary:'만료된 한시 규칙 두 줄을 정리했어요.',lesson:''},
    {id:'202611250340-123456',date:'2026-11-25',state:'되돌림',files:['docs/마케팅/기획장부/제작절차.md'],commit:'89abcdef',summary:'중복 문단을 합쳤어요.',lesson:'7일 뒤 넘김이 늘었어요.'}],
  lessons:[{date:'2026-12-01',files:['docs/마케팅/기획장부/제작절차.md'],reason:'7일 뒤 넘김이 늘었어요.',commit:'89abcdef'}],
  undecided:2,canDecide:true,decisions:{},...over});

function fixture({api,user={id:'u1',role:'admin'},tab='rsi',demo=false}={}){
  const listeners={},calls=[],notices=[],intervals=[];
  const reply=api||(async()=>view());
  const context=vm.createContext({
    state:{user,tab},escape,icon:name=>`<svg data-icon="${name}"></svg>`,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>demo,
    api:async(...args)=>{calls.push(args);return reply(...args);},
    queueMicrotask,setTimeout,clearTimeout,setInterval:fn=>{intervals.push(fn);return 0;},CSS:{escape:s=>s},Intl,URL,Date,FormData:class{constructor(f){this.f=f;}get(k){return this.f.values[k];}},
    document:{activeElement:null,visibilityState:'visible',addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null,querySelectorAll:()=>[]},
  });
  vm.runInContext(source,context);
  const click=attrs=>{const target={disabled:false,dataset:attrs,closest:()=>target};for(const fn of listeners.click||[])fn({target});};
  const submit=(id,note)=>{const form={dataset:{rhId:id},values:{note},closest:()=>form};for(const fn of listeners.submit||[])fn({target:form,preventDefault(){}});};
  const type=(id,value)=>{for(const fn of listeners.input||[])fn({target:{dataset:{rhDraft:id},value}});};
  return {context,calls,notices,intervals,click,submit,type,run:code=>vm.runInContext(code,context)};
}
const decisionCalls=f=>f.calls.filter(c=>c[0]==='/api/rsi-health/decision').map(c=>JSON.parse(JSON.stringify(c[1])));
// 최소 DOM(카본 D1): [data-rh-root] 안의 머리 · 본문 · 새로고침 단추와 바깥의 배지 둘. innerHTML은 글로 담고, [data-rh-key] 요소는 본문 글에서 찾는다.
// 본문을 바꿔 넣으면 그 안의 요소는 새 요소가 되고 초점을 잃는다(브라우저와 같다). 꺼진(disabled) 단추는 초점을 받지 않는다.
function withDom(f){
  const doc=f.context.document,head={innerHTML:''},badges=[{innerHTML:''},{innerHTML:''}];
  const refresh={dataset:{rhKey:'refresh'},disabled:false,focus(){doc.activeElement=this;}};
  let html='',keyed=new Map();
  const body={get innerHTML(){return html;},set innerHTML(v){html=String(v);if([...keyed.values()].includes(doc.activeElement))doc.activeElement=null;keyed=new Map();}};
  const key=name=>{
    if(name==='refresh')return refresh;
    const tag=new RegExp(`<[a-z]+\\b[^>]*\\bdata-rh-key="${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}"[^>]*>`).exec(html)?.[0];
    if(!tag)return null;
    if(!keyed.has(name))keyed.set(name,{dataset:{rhKey:name},disabled:/\sdisabled[\s>]/.test(tag),focus(){if(!this.disabled)doc.activeElement=this;}});
    return keyed.get(name);
  };
  const root={contains:el=>el===refresh||[...keyed.values()].includes(el),querySelector:sel=>sel==='[data-rh-body]'?body:sel==='[data-rh-head]'?head
    :sel==='.rh-head-actions [data-rh-action="refresh"]'?refresh:key(/^\[data-rh-key="(.+)"\]$/.exec(sel)?.[1]??'')};
  Object.assign(doc,{activeElement:null,querySelector:sel=>(sel==='[data-rh-root]'?root:null),querySelectorAll:sel=>(sel==='[data-rsi-health-badge]'?badges:[])});
  return {body,head,badges,refresh,key};
}

test('only admins outside the demo get the page and the badge, and opening the page reads the board once',async()=>{
  for(const opts of [{user:{id:'m',role:'member'}},{demo:true},{user:null}]){
    const f=fixture(opts);
    assert.equal(f.run('rsiHealthPage()'),'');assert.equal(f.run('rsiHealthBadge()'),'');
    await tick();assert.equal(f.calls.length,0);
  }
  const f=fixture();
  assert.match(f.run('rsiHealthPage()'),/<h1 id="rsi-health-title">시스템 건강<\/h1>/);
  f.run('rsiHealthPage()');await tick();await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/rsi-health']);
});

test('the board reads top down: undecided proposals first, then four health numbers, bars, the 14 day line and the run history',async()=>{
  const f=fixture();await f.run('rsiHealthLoad()');
  const body=f.run('rsiHealthBody()');
  const order=['먼저 고르실 재설계 제안','오늘의 자동화 건강','군살이 쌓인 자동 정리 후보','최근 14일 추이','최근 무인 실행 이력'].map(text=>body.indexOf(text));
  assert.ok(order.every(i=>i>=0),'every section is drawn');
  assert.deepEqual([...order].sort((a,b)=>a-b),order,'sections keep the fast-work order');
  // 머리: 상태와 받은 때
  const head=f.run('rsiHealthHeadSlot()');
  assert.match(head,/<span class="rh-state is-ok"><span class="rh-sr">지금 상태 <\/span>정상<\/span>/);
  assert.match(head,/<span class="rh-fresh">2시간 전 받음<\/span>/);
  // 제안 카드: 이득, 근거, O/X 질문, 세 단추, 메모 칸
  assert.match(body,/<dt>얻는 것<\/dt><dd>핵심 문서가 짧아져 AI가 규칙을 빠뜨리지 않고 따라요.<\/dd>/);
  assert.match(body,/<dt>근거<\/dt><dd>41,000자\(상한 105%\)<\/dd>/);
  assert.match(body,/<span class="rh-ox" aria-hidden="true">O\/X<\/span><span>운영 원칙을 두 장으로 나눌까요\?<\/span>/);
  assert.match(body,/<span>이대로 진행할까요\?<\/span>/,'a proposal without a question still asks one');
  for(const status of ['승인','보류','안 함'])assert.match(body,new RegExp(`data-rh-status="${status}"[^>]*aria-pressed="false"[^>]*>${status}</button>`));
  assert.match(body,/placeholder="한 줄 메모, 비워 둬도 돼요"/);
  assert.match(body,/<span class="rh-count-lead">판단 전 2건<\/span>/);
  assert.match(body,/계기판에서 찾음/);assert.match(body,/무인 실행이 제안함/);
  // 숫자 네 칸: 큰 숫자, 한 줄 뜻, 둘째 숫자, 살펴볼 값만 경고색, 못 잰 값은 그렇다고 쓴다
  assert.equal((body.match(/<article class="rh-tile"/g)||[]).length,4);
  assert.match(body,/<span class="rh-tile-number is-warn">2<span class="rh-tile-unit">개<\/span><\/span><span class="rh-tile-label">비만 문서<\/span>/);
  assert.match(body,/<span>낡은 곳<\/span><b>1,234<span class="rh-tile-unit">곳<\/span><\/b>/);
  assert.match(body,/<span class="rh-tile-number">72<span class="rh-tile-unit">%<\/span><\/span><span class="rh-tile-label">첫 판 통과율<\/span>/);
  assert.match(body,/<span class="rh-tile-number"><span class="rh-tile-none">확인 못 함<\/span><\/span><span class="rh-tile-label">고르심 적중률<\/span>/);
  assert.match(body,/<span>수집 점검 필요<\/span><b class="is-warn">1/);
  assert.match(body,/<span class="rh-tile-number is-warn">3<span class="rh-tile-unit">편<\/span>/);
  for(const title of ['마감','완성도','고르심과 수집','속도'])assert.ok(body.includes(`<p class="rh-tile-title">${title}</p>`),title);
});

test('bars are flat 12px, only the biggest pile is accented, values sit at the bar end, and the line chart answers in words',async()=>{
  const f=fixture();await f.run('rsiHealthLoad()');
  const bars=f.run('rsiHealthBars(rsiHealth.data)');
  const rows=bars.match(/<li class="rh-bar-row">[\s\S]*?<\/li>/g);
  assert.equal(rows.length,2);
  assert.match(rows[0],/제작절차.md/,'the biggest pile is first');
  assert.match(rows[0],/<rect class="rh-bar-fill is-top" x="0" y="2" width="100%" height="12" rx="2"\/><text class="rh-bar-value is-top" x="100%" dx="8" y="13">7곳<\/text>/);
  assert.match(rows[0],/만료 3, 낡은 말 2, 깨진 길 1, 중복 1/);
  assert.match(rows[1],/<rect class="rh-bar-fill" x="0" y="2" width="14.3%" height="12" rx="2"\/><text class="rh-bar-value" x="14.3%" dx="8" y="13">1곳<\/text>/);
  for(const m of bars.matchAll(/rx="(\d+)"/g))assert.ok(Number(m[1])<=2,'square bar ends');
  const trend=f.run('rsiHealthTrend(rsiHealth.data)');
  assert.match(trend,/11월 20일보다 <b class="is-good">30곳 줄었어요<\/b>/);
  assert.equal((trend.match(/<line class="rh-trend-line"/g)||[]).length,2);
  assert.equal((trend.match(/<circle class="rh-trend-dot"/g)||[]).length,1,'only the latest point gets a dot');
  // 마지막 값은 점 오른쪽 비워 둔 자리에, 처음 값은 선이 내려가니 점 위에 쓴다(선과 글이 겹치지 않게)
  assert.match(trend,/<circle class="rh-trend-dot" cx="98.5%" cy="132" r="3.5"\/>\s*<text class="rh-trend-value is-last" x="98.5%" dx="8" y="136.5" text-anchor="start">120곳<\/text>/);
  assert.match(trend,/<text class="rh-trend-value" x="1.5%" y="16" text-anchor="start">150곳<\/text>/);
  assert.match(css,/\.rsi-health \.rh-trend-box \{\s*min-width: 0;\s*padding: 0 52px 0 2px;/);
  assert.match(trend,/aria-label="낡은 곳 추이, 11월 20일 150곳에서 12월 2일 120곳"/);
  // 가로는 퍼센트, 세로는 px이고 viewBox가 없어 폭이 바뀌어도 글자가 줄지 않는다(휴대폰 390px)
  assert.equal(/viewBox/.test(trend+bars),false);
  assert.match(trend,/<svg class="rh-trend-svg" width="100%" height="176"/);
  // 선이 오르는 판에서는 처음 값을 점 아래에 쓴다
  const rising=fixture({api:async()=>view({trend:[{date:'2026-12-01',staleSpots:100,bloatedDocs:2,firstPassRate:72,hitRate:64},{date:'2026-12-02',staleSpots:110,bloatedDocs:2,firstPassRate:72,hitRate:64}]})});await rising.run('rsiHealthLoad()');
  assert.match(rising.run('rsiHealthTrend(rsiHealth.data)'),/<text class="rh-trend-value" x="1.5%" y="150" text-anchor="start">100곳<\/text>/);
  const one=fixture({api:async()=>view({trend:[{date:'2026-12-02',staleSpots:120,bloatedDocs:2,firstPassRate:72,hitRate:64}],candidates:[]})});await one.run('rsiHealthLoad()');
  assert.match(one.run('rsiHealthTrend(rsiHealth.data)'),/이틀 넘게 모이면 추이를 그려요/);
  assert.match(one.run('rsiHealthBars(rsiHealth.data)'),/정리할 군살이 없어요/);
  const up=fixture({api:async()=>view({trend:[{date:'2026-12-01',staleSpots:100,bloatedDocs:2,firstPassRate:72,hitRate:64},{date:'2026-12-02',staleSpots:104,bloatedDocs:2,firstPassRate:72,hitRate:64}]})});await up.run('rsiHealthLoad()');
  assert.match(up.run('rsiHealthTrend(rsiHealth.data)'),/<b class="is-warn">4곳 늘었어요<\/b>/);
});

test('every server string is escaped before it reaches the page',async()=>{
  const evil='<img src=x onerror=alert(1)>';
  const f=fixture({api:async()=>view({status:'멈춤',pauseReason:evil,
    proposals:[proposal({title:evil,area:'<em>',gain:'"><script>x</script>',evidence:evil,question:evil,id:'x"onmouseover="1'})],
    candidates:[{path:'docs/"><svg onload=1>.md',expired:1,stale:0,broken:0,duplicate:0}],
    runs:[{id:'202612020340-a1b2c3',date:'2026-12-02',state:'<i>',files:['docs/<u>.md'],commit:'0123abcd',summary:evil,lesson:evil}],
    lessons:[{date:'2026-12-01',files:['<s>'],reason:evil,commit:''}]})});
  await f.run('rsiHealthLoad()');
  const html=f.run('rsiHealthBody()')+f.run('rsiHealthHeadSlot()');
  for(const bad of ['<img','<script','<em>','<i>','<u>','<s>','<svg onload','"onmouseover="'])assert.equal(html.includes(bad),false,bad);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('pressing 승인 posts it with the memo being typed, keeps the card in view for an undo, and 판단 되돌리기 posts an empty status',async()=>{
  let current=view();
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/rsi-health/decision'){
      current=view({proposals:current.proposals.map(p=>p.id===body.id?{...p,decision:body.status?{status:body.status,note:body.note||'',decidedAt:'2026-12-02T06:00:00.000Z'}:null}:p)});
      current.undecided=current.proposals.filter(p=>!p.decision).length;return current;
    }
    return current;
  }});
  await f.run('rsiHealthLoad()');
  f.type('a1b2c3d4e5f60718','링크가 깨지지 않게 나눠 주세요');
  assert.equal(f.run('rsiHealthNotesOpen()'),true,'a memo being typed holds the minute refresh');
  assert.match(f.run('rsiHealthBody()'),/value="링크가 깨지지 않게 나눠 주세요"/,'the draft survives a repaint');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});await tick();await tick();
  // 판단 전 제안이었으니 화면이 본 판단 시각은 null이다
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',status:'승인',expectedDecidedAt:null,note:'링크가 깨지지 않게 나눠 주세요'});
  let body=f.run('rsiHealthBody()');
  assert.match(body,/data-rh-status="승인"[^>]*aria-pressed="true"/);
  assert.match(body,/<span class="rh-badge">승인<\/span>/);
  assert.match(body,/<p class="rh-saved-note"><span>메모<\/span> 링크가 깨지지 않게 나눠 주세요<\/p>/);
  assert.match(body,/data-rh-action="clear"[^>]*>판단 되돌리기<\/button>/,'the decided card stays under 판단 전 for an undo');
  assert.equal(f.run("rsiHealth.drafts.has('a1b2c3d4e5f60718')"),false);
  assert.match(f.run('rsiHealthBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="rh-sr">판단 전 제안 1개<\/span><\/b>/);
  // 다른 판단으로 바꾸면 남긴 메모를 함께 보낸다
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'보류'});await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',status:'보류',expectedDecidedAt:'2026-12-02T06:00:00.000Z',note:'링크가 깨지지 않게 나눠 주세요'});
  f.click({rhAction:'clear',rhId:'a1b2c3d4e5f60718'});await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',status:'',expectedDecidedAt:'2026-12-02T06:00:00.000Z'});
  body=f.run('rsiHealthBody()');
  assert.equal(/data-rh-action="decide"[^>]*aria-pressed="true"/.test(body),false);
  // 거르기를 바꾸면 방금 고른 카드는 제자리(그 판단 칸)로 간다
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'안 함'});await tick();await tick();
  f.click({rhAction:'filter',rhFilter:'undecided'});
  assert.equal(f.run("rsiHealthFiltered(rsiHealth.data.proposals).map(p=>p.id).join()"),'a1b2c3d4e5f60718');
  f.click({rhAction:'filter',rhFilter:'안 함'});
  body=f.run('rsiHealthBody()');
  assert.match(body,/data-rh-filter="안 함"[^>]*aria-pressed="true">안 함<span class="rh-filter-count">1<\/span>/);
  assert.equal((body.match(/<article class="rh-card/g)||[]).length,1);
});

test('a decided memo edit survives a failed save and closes on success, and the minute refresh waits while it is open',async()=>{
  let fail=true,current=view({proposals:[proposal({decision:{status:'보류',note:'',decidedAt:'2026-12-02T00:00:00.000Z'}})],undecided:0});
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/rsi-health/decision'){if(fail)throw Object.assign(new Error('잠시 뒤 다시 해 주세요'),{status:500});
      current=view({proposals:[proposal({decision:{status:body.status??current.proposals[0].decision.status,note:body.note||'',decidedAt:'2026-12-02T06:00:00.000Z'}})],undecided:0});return current;}
    return current;
  }});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'filter',rhFilter:'all'});
  f.click({rhAction:'note-open',rhId:'a1b2c3d4e5f60718'});
  assert.equal(f.run('rsiHealth.focus'),'note-input:a1b2c3d4e5f60718');
  assert.match(f.run('rsiHealthBody()'),/<form class="rh-note-form" data-rh-note-form data-rh-id="a1b2c3d4e5f60718">/);
  // 메모 칸이 열려 있는 동안 1분 주기 읽기는 쉰다
  const reads=()=>f.calls.filter(c=>c[0]==='/api/rsi-health').length,before=reads();
  f.run('rsiHealth.loadedAt=0;rsiHealth.triedAt=0');
  f.intervals[0]();await tick();
  assert.equal(reads(),before,'no refresh while the memo is open');
  f.type('a1b2c3d4e5f60718','다음 주에 다시 볼게요');
  f.submit('a1b2c3d4e5f60718','다음 주에 다시 볼게요');await tick();await tick();
  assert.equal(f.notices.at(-1),'잠시 뒤 다시 해 주세요');
  let body=f.run('rsiHealthBody()');
  assert.match(body,/<form class="rh-note-form"/);assert.match(body,/value="다음 주에 다시 볼게요"/);
  fail=false;f.submit('a1b2c3d4e5f60718','다음 주에 다시 볼게요');await tick();await tick();
  // 메모 저장은 상태를 보내지 않는다(다른 화면이 그사이 바꾼 상태를 덮지 않게). 본 메모 시각은 보낸다(메모 칸이 없던 옛 판단은 판단한 때)
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',note:'다음 주에 다시 볼게요',expectedNoteAt:'2026-12-02T00:00:00.000Z'});
  assert.equal(f.run('rsiHealth.focus'),'note:a1b2c3d4e5f60718');
  body=f.run('rsiHealthBody()');
  assert.equal(body.includes('<form class="rh-note-form"'),false);
  assert.match(body,/<p class="rh-saved-note"><span>메모<\/span> 다음 주에 다시 볼게요<\/p>/);
  // 닫힌 뒤에는 주기 읽기가 다시 돈다
  f.run('rsiHealth.loadedAt=0;rsiHealth.triedAt=0');
  f.intervals[0]();await tick();
  assert.equal(reads(),before+1);
  f.click({rhAction:'note-open',rhId:'a1b2c3d4e5f60718'});f.click({rhAction:'note-close',rhId:'a1b2c3d4e5f60718'});
  assert.equal(f.run('rsiHealth.focus'),'note:a1b2c3d4e5f60718');
  // 판에서 빠진 제안의 초안은 지운다
  f.type('a1b2c3d4e5f60718','쓰던 글');current=view({proposals:[]});await f.run('rsiHealthLoad({quiet:true})');
  assert.equal(f.run("rsiHealth.drafts.has('a1b2c3d4e5f60718')"),false);
});

test('a changed board on decide reloads quietly, and a board the server says cannot be picked shows no buttons',async()=>{
  let reads=0;
  const f=fixture({api:async path=>{if(path==='/api/rsi-health/decision')throw Object.assign(new Error('제안 목록이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.'),{status:409});reads++;return view();}});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'안 함'});await tick();await tick();await tick();
  assert.equal(reads,2);assert.match(f.notices.at(-1),/제안 목록이 바뀌었어요/);
  const locked=fixture({api:async()=>view({canDecide:false})});await locked.run('rsiHealthLoad()');
  const body=locked.run('rsiHealthBody()');
  assert.match(body,/<p class="rh-locked">지금은 고를 수 없어요. 새로고침해 주세요.<\/p>/);assert.equal(body.includes('data-rh-action="decide"'),false);
  assert.equal(/자동화 연결/.test(source),false,'no session kinds are left on the screen');
});

test('stale boards, pauses, an empty board and a failed first read each say what to do',async()=>{
  const stale=fixture({api:async()=>view({receivedAt:new Date(Date.now()-40*3600000).toISOString()})});await stale.run('rsiHealthLoad()');
  assert.match(stale.run('rsiHealthBody()'),/36시간 넘게 새 판이 오지 않았어요. PC의 예약 작업이 도는지 확인해 주세요./);
  assert.match(stale.run('rsiHealthHeadSlot()'),/<span class="rh-fresh is-stale">40시간 전 받음<\/span>/);
  const paused=fixture({api:async()=>view({status:'멈춤',pauseReason:'자동 개선 커밋이 수동으로 되돌려졌다'})});await paused.run('rsiHealthLoad()');
  assert.match(paused.run('rsiHealthBody()'),/<div class="rh-banner is-paused" role="status"><p><b>무인 개선을 잠시 멈췄어요.<\/b>[^<]*<\/p><p class="rh-banner-reason">까닭: 자동 개선 커밋이 수동으로 되돌려졌다<\/p><\/div>/);
  assert.match(paused.run('rsiHealthHeadSlot()'),/rh-state is-paused[^>]*><span class="rh-sr">지금 상태 <\/span>일시 정지/);
  // 멈춤 파일을 손으로 지우라고 하지 않는다(되돌리기 대기가 사라질 수 있다). 솔리오의 「다시 켜기」로 안내한다
  assert.match(paused.run('rsiHealthBody()'),/<b>무인 개선을 잠시 멈췄어요.<\/b> 확인하신 뒤 PC의 솔리오 「시스템 건강」에서 「다시 켜기」를 눌러 주세요.<\/p>/);
  const off=fixture({api:async()=>view({status:'꺼둠'})});await off.run('rsiHealthLoad()');
  assert.match(off.run('rsiHealthBody()'),/<b>무인 개선이 꺼져 있어요.<\/b> 다시 켜려면 PC의 솔리오 「시스템 건강」에서 「다시 켜기」를 눌러 주세요.<\/p>/);
  assert.match(off.run('rsiHealthHeadSlot()'),/꺼짐/);
  for(const text of [paused.run('rsiHealthBody()'),off.run('rsiHealthBody()'),source])assert.equal(/파일을 지우|파일을 지워/.test(text),false,'no advice to delete the pause or off file by hand');
  const warn=fixture({api:async()=>view({status:'주의',pauseReason:'최근 7일 안에 자동 되돌림 기록이 있어요'})});await warn.run('rsiHealthLoad()');
  assert.match(warn.run('rsiHealthBody()'),/<p class="rh-note">살펴볼 것: 최근 7일 안에 자동 되돌림 기록이 있어요<\/p>/);
  const empty=fixture({api:async()=>({ready:false,proposals:[],undecided:0,canDecide:false,decisions:{}})});await empty.run('rsiHealthLoad()');
  assert.match(empty.run('rsiHealthBody()'),/아직 받은 판이 없어요/);
  const failed=fixture({api:async()=>{throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});}});await failed.run('rsiHealthLoad()');
  assert.match(failed.run('rsiHealthBody()'),/role="alert"><p>서버가 답하지 않아요<\/p><button type="button" class="btn small" data-rh-action="refresh"/);
});

test('the run history is a table on wide screens and two-line cards at 390px',async()=>{
  const f=fixture();await f.run('rsiHealthLoad()');
  const runs=f.run('rsiHealthRuns(rsiHealth.data)');
  assert.match(runs,/<th scope="col">날짜<\/th><th scope="col">대상 파일<\/th><th scope="col">결과<\/th><th scope="col">커밋<\/th><th scope="col">요약과 교훈<\/th>/);
  assert.match(runs,/<span class="rh-run-state is-ok">반영함<\/span>/);
  assert.match(runs,/<span class="rh-run-state is-warn">자동으로 되돌림<\/span>/);
  assert.match(runs,/<td class="rh-run-commit"><code>0123abcd<\/code><\/td>/);
  assert.match(runs,/<span class="rh-run-lesson">교훈: 7일 뒤 넘김이 늘었어요.<\/span>/);
  // 휴대폰 줄의 날짜와 커밋은 화면 읽기에도 열려 있다. 넓은 화면에서는 CSS가 이 줄을, 좁은 화면에서는 날짜 칸과 커밋 칸을 감춰 어느 폭에서나 한 번씩 읽힌다
  assert.match(runs,/<span class="rh-run-mobile-meta">12월 2일 <code>0123abcd<\/code><\/span>/);
  assert.equal(runs.includes('aria-hidden="true">12월'),false);
  assert.match(runs,/<h3>되돌림에서 배운 것<\/h3>/);
  const mobile=/@media \(max-width: 560px\) \{([\s\S]*)\}\s*$/.exec(css)?.[1]||'';
  const wide=css.slice(0,css.indexOf('@media (max-width: 560px)'));
  assert.match(wide,/\.rsi-health \.rh-run-mobile-meta \{\s*display: none;/);
  assert.match(mobile,/\.rsi-health \.rh-run-date,\s*\.rsi-health \.rh-run-commit \{\s*display: none;/);
  assert.match(mobile,/\.rsi-health \.rh-runs thead \{\s*display: none;/);
  assert.match(mobile,/grid-template-areas: "files state" "body body";/);
  assert.match(mobile,/\.rsi-health \.rh-run-mobile-meta \{\s*display: inline;/);
});

test('decisions go out one at a time: a slow answer for A never undoes B, and a waiting proposal cannot be pressed twice',async()=>{
  let current=view(),stamp=0;
  const held=[];
  const f=fixture({api:async(path,body)=>{
    if(path!=='/api/rsi-health/decision')return current;
    // 서버는 받은 순서대로 판단을 적고 그때의 판 전체를 돌려준다. A의 답만 늦게 온다
    current=view({proposals:current.proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:body.note||'',decidedAt:`2026-12-02T06:00:0${++stamp}.000Z`}}:p)});
    current.undecided=current.proposals.filter(p=>!p.decision).length;
    const answer=current;
    if(body.id==='a1b2c3d4e5f60718')return new Promise(resolve=>held.push(()=>resolve(answer)));
    return answer;
  }});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'보류'});
  await tick();await tick();
  // B는 A의 답을 화면에 반영하기 전까지 나가지 않고, 기다리는 동안 두 제안 모두 눌리지 않는다
  assert.deepEqual(decisionCalls(f).map(c=>c.id),['a1b2c3d4e5f60718']);
  assert.equal(f.run("rsiHealth.busy.has('a1b2c3d4e5f60718')&&rsiHealth.busy.has('run-1')"),true);
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'안 함'});
  await tick();
  assert.deepEqual(decisionCalls(f).map(c=>c.id),['a1b2c3d4e5f60718'],'a second press on a waiting proposal is ignored');
  assert.match(f.run('rsiHealthBody()'),/data-rh-id="run-1" data-rh-status="보류"[^>]*disabled/);
  held.shift()();await tick();await tick();await tick();
  assert.deepEqual(decisionCalls(f).map(c=>[c.id,c.status]),[['a1b2c3d4e5f60718','승인'],['run-1','보류']]);
  const shown=Object.fromEntries(f.run('rsiHealth.data.proposals').map(p=>[p.id,p.decision?.status||null]));
  assert.deepEqual(shown,{a1b2c3d4e5f60718:'승인','run-1':'보류'},'both decisions stay on the page');
  assert.equal(f.run('rsiHealth.busy.size'),0);
  assert.equal(f.run('rsiHealthUndecided()'),0);
});

test('a status change from a stale view gets 409, says so and reloads the latest board',async()=>{
  let reads=0;
  const decided={status:'보류',note:'',decidedAt:'2026-12-02T01:00:00.000Z'};
  const f=fixture({api:async(path)=>{
    if(path==='/api/rsi-health/decision')throw Object.assign(new Error('다른 화면에서 판단이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.'),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
    reads++;return view({proposals:[proposal({decision:reads>1?{status:'안 함',note:'',decidedAt:'2026-12-02T02:00:00.000Z'}:decided})],undecided:0});
  }});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});await tick();await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',status:'승인',expectedDecidedAt:'2026-12-02T01:00:00.000Z'});
  assert.match(f.notices.at(-1),/다른 화면에서 판단이 바뀌었어요/);
  assert.equal(reads,2);
  assert.equal(f.run('rsiHealth.data.proposals[0].decision.status'),'안 함','the latest board is on the page');
  assert.equal(f.run('rsiHealth.busy.size'),0);
});

test('clearing an old memo and pressing a status sends an empty memo and closes the editor, and a memo with a trailing space closes too',async()=>{
  let current=view({proposals:[proposal({decision:{status:'보류',note:'예전 메모',decidedAt:'2026-12-02T01:00:00.000Z'}}),proposal({id:'run-1',title:'반복 재검수 사슬 원인 점검',source:'실행'})],undecided:1});
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/rsi-health/decision'){
      current=view({proposals:current.proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status??p.decision.status,note:body.note??'',decidedAt:'2026-12-02T06:00:00.000Z'}}:p)});
      current.undecided=current.proposals.filter(p=>!p.decision).length;return current;
    }
    return current;
  }});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'filter',rhFilter:'all'});
  // 고른 카드의 메모 칸을 열고 예전 메모를 모두 지운 뒤 다른 상태를 누른다
  f.click({rhAction:'note-open',rhId:'a1b2c3d4e5f60718'});
  assert.match(f.run('rsiHealthBody()'),/value="예전 메모"/);
  f.type('a1b2c3d4e5f60718','');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',status:'승인',expectedDecidedAt:'2026-12-02T01:00:00.000Z',note:''},'an emptied memo goes out empty, not as the old memo');
  assert.equal(f.run('rsiHealth.data.proposals[0].decision.note'),'');
  assert.equal(f.run("rsiHealth.notes.has('a1b2c3d4e5f60718')||rsiHealth.drafts.has('a1b2c3d4e5f60718')"),false,'the editor closes');
  assert.equal(f.run('rsiHealthBody()').includes('<form class="rh-note-form"'),false);
  // 판단 전 카드에 끝 공백이 있는 메모를 쓰고 「승인」: 다듬은 메모가 가고, 초안이 정리되어 주기 읽기가 다시 돈다
  f.type('run-1','메모 ');
  assert.equal(f.run('rsiHealthNotesOpen()'),true);
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'승인'});await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'run-1',status:'승인',expectedDecidedAt:null,note:'메모'});
  assert.equal(f.run("rsiHealth.drafts.has('run-1')"),false);
  assert.equal(f.run('rsiHealthNotesOpen()'),false);
  const reads=()=>f.calls.filter(c=>c[0]==='/api/rsi-health').length,before=reads();
  f.run('rsiHealth.loadedAt=0;rsiHealth.triedAt=0');
  f.intervals[0]();await tick();
  assert.equal(reads(),before+1,'the minute refresh runs again');
  // 저장하는 동안 더 쓴 글은 남긴다
  let release;
  const slow=fixture({api:async(path,body)=>{if(path!=='/api/rsi-health/decision')return view();return new Promise(resolve=>{release=()=>resolve(view({proposals:[proposal({decision:{status:body.status,note:body.note,decidedAt:'2026-12-02T06:00:00.000Z'}})]}));});}});
  await slow.run('rsiHealthLoad()');
  slow.type('a1b2c3d4e5f60718','첫 줄');
  slow.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'보류'});await tick();
  slow.type('a1b2c3d4e5f60718','첫 줄 그리고 더');
  release();await tick();await tick();
  assert.equal(slow.run("rsiHealth.drafts.get('a1b2c3d4e5f60718')"),'첫 줄 그리고 더');
});

test('the 14 day line counts calendar days back from the board day, so a missing day never pulls in a 15th older day',async()=>{
  const days=[];
  for(let d=Date.parse('2026-11-18T00:00:00Z');d<=Date.parse('2026-12-02T00:00:00Z');d+=86400000){
    const date=new Date(d).toISOString().slice(0,10);
    if(date!=='2026-11-25')days.push({date,staleSpots:200-days.length*5,bloatedDocs:2,firstPassRate:70,hitRate:60});
  }
  assert.equal(days.length,14,'fourteen measurements over fifteen calendar days');
  const f=fixture({api:async()=>view({trend:days})});await f.run('rsiHealthLoad()');
  assert.deepEqual(f.run('rsiHealthTrendPoints(rsiHealth.data).map(p=>p.date)').slice(0,2),['2026-11-19','2026-11-20']);
  assert.equal(f.run('rsiHealthTrendPoints(rsiHealth.data).length'),13);
  const trend=f.run('rsiHealthTrend(rsiHealth.data)');
  assert.match(trend,/11월 19일보다 <b class="is-good">60곳 줄었어요<\/b>/);
  assert.equal(trend.includes('11월 18일'),false);
  assert.equal((trend.match(/<line class="rh-trend-line"/g)||[]).length,12);
  // 기준날이 없으면 마지막 측정일이 기준이다
  const noDay=fixture({api:async()=>view({trend:days,latestDate:null})});await noDay.run('rsiHealthLoad()');
  assert.equal(noDay.run('rsiHealthTrendPoints(rsiHealth.data)[0].date'),'2026-11-19');
  // 기준날보다 14일 넘게 묵은 값만 있으면 그리지 않는다
  const old=fixture({api:async()=>view({trend:days.slice(0,3),latestDate:'2026-12-20'})});await old.run('rsiHealthLoad()');
  assert.match(old.run('rsiHealthTrend(rsiHealth.data)'),/이틀 넘게 모이면 추이를 그려요/);
});

// 회사 앱의 로그인 세대(app.js companyAuthSnapshot · companyAuthCurrent와 같은 꼴). 로그아웃과 로그인마다 세대가 늘어난다.
function withAuth(f){
  let generation=1;
  f.context.companyAuthSnapshot=()=>({generation,userId:f.context.state.user?.id||null});
  f.context.companyAuthCurrent=stamp=>Boolean(stamp)&&stamp.generation===generation&&stamp.userId===(f.context.state.user?.id||null);
  return {relogin(){f.context.state.user=null;generation++;f.context.state.user={id:'u1',role:'admin'};generation++;}};
}

test('saves queued before a logout are dropped: after the same admin logs back in, B never goes out and A is not shown',async()=>{
  const held=[];
  const f=fixture({api:async(path,body)=>{
    if(path!=='/api/rsi-health/decision')return view();
    const answer=view({proposals:view().proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:'',decidedAt:'2026-12-02T06:00:00.000Z',noteUpdatedAt:'2026-12-02T06:00:00.000Z'}}:p)});
    return new Promise(resolve=>held.push(()=>resolve(answer)));
  }});
  const auth=withAuth(f);
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'보류'});
  await tick();await tick();
  assert.deepEqual(decisionCalls(f).map(c=>c.id),['a1b2c3d4e5f60718']);
  // A의 답이 오기 전에 로그아웃했다가 같은 관리자(같은 id)로 다시 들어온다. 화면은 아직 다시 그리지 않았다
  auth.relogin();
  assert.equal(f.run('rsiHealth.userId'),'u1','the same admin id, so only the login stamp can tell');
  held.shift()();await tick();await tick();await tick();await tick();
  assert.deepEqual(decisionCalls(f).map(c=>c.id),['a1b2c3d4e5f60718'],'B, queued by the old login, never goes out with the new login');
  assert.equal(f.run('rsiHealth.data.proposals.every(p=>!p.decision)'),true,'the old login\'s answer for A is not put on the page');
  assert.equal(f.run('rsiHealth.busy.size'),0,'the dropped requests let go of their buttons');
  // 새 로그인에서 다시 누르면 새 로그인으로 나간다
  f.click({rhAction:'decide',rhId:'run-1',rhStatus:'보류'});await tick();await tick();
  assert.deepEqual(decisionCalls(f).map(c=>c.id),['a1b2c3d4e5f60718','run-1']);
  held.shift()();await tick();await tick();
  assert.equal(f.run("rsiHealth.data.proposals.find(p=>p.id==='run-1').decision.status"),'보류');
  // 보내기 직전에도 본다: 누른 뒤 줄에서 기다리는 사이 로그인이 바뀌면 보내지 않는다
  const before=decisionCalls(f).length;
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'안 함'});auth.relogin();await tick();await tick();await tick();
  assert.equal(decisionCalls(f).length,before);
  assert.equal(f.run('rsiHealth.busy.size'),0);
});

test('a refresh pressed while a save is on its way waits for the save, so the late save answer never rolls back the fresh board',async()=>{
  let board=view();const held=[];
  const f=fixture({api:async(path,body)=>{
    if(path!=='/api/rsi-health/decision')return board;
    const answer=view({proposals:board.proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:'',decidedAt:'2026-12-02T06:00:00.000Z',noteUpdatedAt:'2026-12-02T06:00:00.000Z'}}:p)});
    return new Promise(resolve=>held.push(()=>resolve(answer)));
  }});
  const reads=()=>f.calls.filter(c=>c[0]==='/api/rsi-health').length;
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});await tick();
  // 저장이 가는 동안 다른 화면이 같은 제안을 「안 함」으로 바꿨고, 이 화면에서 새로고침을 두 번 누른다
  board=view({proposals:[proposal({decision:{status:'안 함',note:'',decidedAt:'2026-12-02T06:00:05.000Z',noteUpdatedAt:'2026-12-02T06:00:05.000Z'}}),view().proposals[1]],undecided:1});
  f.click({rhAction:'refresh',rhKey:'refresh'});f.click({rhAction:'refresh',rhKey:'refresh'});
  const quiet=f.run('rsiHealthLoad({quiet:true})');
  await tick();await tick();
  assert.equal(reads(),1,'the refresh waits for the save line to finish');
  held.shift()();await quiet;await tick();await tick();
  assert.equal(reads(),2,'then it reads the latest board once');
  assert.equal(f.run('rsiHealth.data.proposals[0].decision.status'),'안 함','the fresh board stays on the page');
  assert.equal(f.run('rsiHealth.loading||Boolean(rsiHealth.waiting)'),false);
  // 저장 줄이 비어 있으면 새로고침은 바로 읽는다
  f.click({rhAction:'refresh',rhKey:'refresh'});await tick();await tick();
  assert.equal(reads(),3);
  // 409 뒤의 최신 판 읽기는 저장 줄 안에서 바로 읽어, 뒤에 줄 선 저장이 있어도 멈추지 않는다
  let refuse=true;
  const g=fixture({api:async(path,body)=>{
    if(path!=='/api/rsi-health/decision')return view();
    if(refuse&&body.id==='a1b2c3d4e5f60718'){refuse=false;throw Object.assign(new Error('다른 화면에서 판단이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.'),{status:409});}
    return view({proposals:view().proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:'',decidedAt:'2026-12-02T06:00:00.000Z'}}:p)});
  }});
  await g.run('rsiHealthLoad()');
  g.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});g.click({rhAction:'decide',rhId:'run-1',rhStatus:'보류'});
  for(let i=0;i<8;i++)await tick();
  assert.deepEqual(g.calls.map(c=>c[0]),['/api/rsi-health','/api/rsi-health/decision','/api/rsi-health','/api/rsi-health/decision']);
  assert.equal(g.run('rsiHealth.busy.size'),0);
});

test('a memo editor on a card whose decision was cleared in another window closes, keeps the typed text, and stops holding the minute refresh',async()=>{
  const decided={status:'보류',note:'예전 메모',decidedAt:'2026-12-02T01:00:00.000Z',noteUpdatedAt:'2026-12-02T01:00:00.000Z'};
  let board=view({proposals:[proposal({decision:decided}),proposal({id:'run-1',title:'반복 재검수 사슬 원인 점검',source:'실행',decision:{...decided,note:''}})],undecided:0});
  const f=fixture({api:async()=>board});
  const reads=()=>f.calls.filter(c=>c[0]==='/api/rsi-health').length;
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'filter',rhFilter:'all'});
  // run-1은 메모 칸만 열고, a1은 메모를 고쳐 쓰던 중이다
  f.click({rhAction:'note-open',rhId:'run-1'});
  f.click({rhAction:'note-open',rhId:'a1b2c3d4e5f60718'});f.type('a1b2c3d4e5f60718','고쳐 쓰던 메모');
  // 다른 창에서 두 판단을 모두 지웠다. 판에는 두 제안이 판단 전으로 남아 있다
  board=view({proposals:[proposal(),proposal({id:'run-1',title:'반복 재검수 사슬 원인 점검',source:'실행'})],undecided:2});
  await f.run('rsiHealthLoad({quiet:true})');
  assert.equal(f.run('rsiHealth.notes.size'),0,'both memo editors close');
  assert.equal(f.run("rsiHealth.drafts.get('a1b2c3d4e5f60718')"),'고쳐 쓰던 메모','the typed text is kept');
  const body=f.run('rsiHealthBody()');
  assert.equal(body.includes('<form class="rh-note-form"'),false);
  assert.match(body,/data-rh-draft="a1b2c3d4e5f60718" value="고쳐 쓰던 메모"/,'the text sits in the memo box of the undecided card');
  // 칸만 열어 둔 run-1은 더 이상 주기 읽기를 붙잡지 않는다. 쓰던 글은 쓰는 중인 메모처럼 비울 때까지만 쉰다
  assert.equal(f.run('rsiHealthNotesOpen()'),true);
  f.type('a1b2c3d4e5f60718','');
  assert.equal(f.run('rsiHealthNotesOpen()'),false);
  const before=reads();
  f.run('rsiHealth.loadedAt=0;rsiHealth.triedAt=0');
  f.intervals[0]();await tick();
  assert.equal(reads(),before+1,'the minute refresh runs again');
});

test('a memo save sends the memo time it saw, and a memo changed in another window gets 409, keeps the draft and reloads',async()=>{
  let reads=0,refuse=true;
  const decided={status:'안 함',note:'예전 메모',decidedAt:'2026-12-02T03:00:00.000Z',noteUpdatedAt:'2026-12-02T01:00:00.000Z'};
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/rsi-health/decision'){
      if(refuse){refuse=false;throw Object.assign(new Error('다른 화면에서 메모가 바뀌었어요. 새로 고침한 뒤 다시 저장해 주세요.'),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});}
      return view({proposals:[proposal({decision:{...decided,note:body.note,decidedAt:'2026-12-02T06:00:00.000Z',noteUpdatedAt:'2026-12-02T06:00:00.000Z'}})],undecided:0});
    }
    reads++;
    return view({proposals:[proposal({decision:reads>1?{...decided,note:'다른 창 메모',noteUpdatedAt:'2026-12-02T05:00:00.000Z'}:decided})],undecided:0});
  }});
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'filter',rhFilter:'all'});
  f.click({rhAction:'note-open',rhId:'a1b2c3d4e5f60718'});
  f.type('a1b2c3d4e5f60718','이 창 메모');
  f.submit('a1b2c3d4e5f60718','이 창 메모');await tick();await tick();await tick();
  // 상태를 바꾼 때(decidedAt)가 아니라 메모를 고친 때(noteUpdatedAt)를 보낸다
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',note:'이 창 메모',expectedNoteAt:'2026-12-02T01:00:00.000Z'});
  assert.match(f.notices.at(-1),/다른 화면에서 메모가 바뀌었어요/);
  assert.equal(reads,2,'the latest board is read again');
  assert.equal(f.run("rsiHealth.drafts.get('a1b2c3d4e5f60718')"),'이 창 메모','the draft survives the refusal');
  assert.match(f.run('rsiHealthBody()'),/<p class="rh-saved-note"><span>메모<\/span> 다른 창 메모<\/p>/,'the memo saved elsewhere is shown');
  // 다시 저장하면 새로 읽은 메모 시각을 보낸다
  f.submit('a1b2c3d4e5f60718','이 창 메모');await tick();await tick();
  assert.deepEqual(decisionCalls(f).at(-1),{id:'a1b2c3d4e5f60718',note:'이 창 메모',expectedNoteAt:'2026-12-02T05:00:00.000Z'});
  assert.equal(f.run('rsiHealth.data.proposals[0].decision.note'),'이 창 메모');
});

test('the 14 day line places each day by its real date, so a gap of days stays a gap',async()=>{
  const trend=[{date:'2026-11-19',staleSpots:150,bloatedDocs:2,firstPassRate:70,hitRate:60},{date:'2026-11-20',staleSpots:140,bloatedDocs:2,firstPassRate:71,hitRate:61},{date:'2026-12-02',staleSpots:120,bloatedDocs:2,firstPassRate:72,hitRate:64}];
  const f=fixture({api:async()=>view({trend})});await f.run('rsiHealthLoad()');
  const svg=f.run('rsiHealthTrend(rsiHealth.data)');
  const lines=[...svg.matchAll(/<line class="rh-trend-line" x1="([\d.]+)%" y1="[\d.]+" x2="([\d.]+)%"/g)].map(m=>[Number(m[1]),Number(m[2])]);
  // 11월 19일에서 12월 2일까지 13일: 11월 20일은 1/13 자리(1.5 + 97/13 = 8.96%)이지 가운데(50%)가 아니다
  assert.deepEqual(lines,[[1.5,8.96],[8.96,98.5]]);
  assert.equal(svg.includes('50%'),false);
  assert.match(svg,/<circle class="rh-trend-dot" cx="98.5%"/);
  assert.match(svg,/<text class="rh-trend-value" x="1.5%"/);
  // 하루씩 이어진 날은 고르게 놓인다
  const even=fixture({api:async()=>view({trend:[trend[1],{...trend[1],date:'2026-11-21'},{...trend[1],date:'2026-11-22'}],latestDate:'2026-11-22'})});await even.run('rsiHealthLoad()');
  assert.deepEqual([...even.run('rsiHealthTrend(rsiHealth.data)').matchAll(/x2="([\d.]+)%"/g)].map(m=>Number(m[1])),[50,98.5]);
});

test('copy and styles follow the house rules: no middle dots or em dashes, only --ws tokens, flat square bars, and everything scoped',()=>{
  for(const [name,text] of [['rsi-health.js',source],['rsi-health.css',css]]){
    assert.equal(text.includes('·'),false,name+' has a middle dot');
    assert.equal(text.includes('—'),false,name+' has an em dash');
  }
  for(const m of css.matchAll(/var\((--[a-z0-9-]+)/g))assert.match(m[1],/^--ws-/,m[1]);
  assert.equal(/gradient|box-shadow|text-shadow|filter:|drop-shadow/.test(css),false,'no gradients, shadows or glow');
  assert.equal(/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css),false,'colors come from tokens only');
  for(const m of css.matchAll(/border-radius:\s*([^;]+);/g))assert.match(m[1],/^var\(--ws-radius-(?:xs|sm|lg)\)$/);
  // 모든 규칙은 .rsi-health 아래에 있다. 서랍의 수에 쓰는 .rh-sr과 .rh-drawer-badge만 밖에 있다.
  const selectors=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@media[^{]+\{/g,'').match(/[^{}]+(?=\{)/g).map(s=>s.trim()).filter(Boolean);
  for(const group of selectors)for(const one of group.split(',').map(s=>s.trim()))
    assert.ok(one.startsWith('.rsi-health')||one==='.rh-sr'||one==='.rh-drawer-badge',one);
  assert.match(css,/\.rsi-health \.rh-bar-fill\.is-top \{\s*fill: var\(--ws-accent\);/);
  assert.match(css,/\.rsi-health \.rh-bar-fill \{\s*fill: var\(--ws-ink-faint\);/);
});

test('the shell links the screen for admins only, after 수집 자료 and 워크플로우 계기판 in the tools drawer',()=>{
  const shell=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
  const access=readFileSync(new URL('./public/workspace-access.js',import.meta.url),'utf8');
  const app=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
  const drawer=/data-tools-group="admin"[\s\S]*?<\/section>/.exec(shell)[0];
  assert.ok(drawer.indexOf("'수집 자료'")<drawer.indexOf("'워크플로우 계기판'")&&drawer.indexOf("'워크플로우 계기판'")<drawer.indexOf("'시스템 건강'"),'시스템 건강 sits under 수집 자료 and 워크플로우 계기판');
  assert.match(drawer,/drawerButton\('시스템 건강','chart','tab','data-tab="rsi"',view==='rsi',typeof rsiHealthBadge==='function'\?rsiHealthBadge\(\):''\)/);
  assert.match(shell,/\['rsi','시스템 건강','chart'\]/);
  assert.match(shell,/id!=='collected'&&id!=='workflow-board'&&id!=='rsi'/);
  assert.match(access,/view==='rsi'\|\|view==='collected'\|\|view==='workflow-board'\)return isAdmin\(\)&&!\(typeof isDemoMode==='function'&&isDemoMode\(\)\)/);
  assert.match(app,/function selectRequestedView\(\) \{[^\n]*\|\|requested\?\.\[0\]==='rsi'\) && state\.tab !== requested\[0\]\)/);
  assert.match(app,/if \(!isAdmin\(\) && state\.tab === 'rsi'\) state\.tab = 'home';/);
  assert.match(app,/rsi: typeof rsiHealthPage==='function'\?rsiHealthPage:\(\)=>''/);
  // 로그인 세대가 바뀔 때마다(로그아웃, 로그인, 계정 바꾸기) 한 번만 보이는 업로드 토큰을 지운다
  assert.match(app,/companyAuthGeneration\+\+;[^\n]*if\(typeof rsiHealthAuthChanged==='function'\)rsiHealthAuthChanged\(\);/);
  assert.ok(html.indexOf('/collected.css')<html.indexOf('/rsi-health.css')&&html.indexOf('/collected.js')<html.indexOf('/rsi-health.js')&&html.indexOf('/rsi-health.js')<html.indexOf('/app.js'));
});

// PC 연결 토큰 카드(업로드 전용 토큰). 평문은 발급 답에서 한 번만 받아 rsiHealth.issuedToken에만 둔다.
const TOKEN='AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
const ON={configured:true,issuedAt:'2026-12-02T06:00:00.000Z',expiresAt:'2027-12-02T06:00:00.000Z'};
const OFF={configured:false,issuedAt:null,expiresAt:null};
const tokenCalls=f=>f.calls.filter(c=>c[0]==='/api/rsi-health/upload-token').map(c=>[c[1]===undefined?undefined:JSON.parse(JSON.stringify(c[1])),c[2]]);
// 서버처럼 답한다: 발급은 새 토큰과 그때의 판, 폐기는 발급 전 판. held가 있으면 그 답을 붙잡는다.
function tokenServer(start=OFF,{token=TOKEN}={}){
  const server={info:start,held:null};
  server.api=async(path,body,method)=>{
    if(path==='/api/rsi-health/upload-token'){
      if(method==='DELETE'){server.info=OFF;return {revoked:true,view:view({uploadToken:OFF})};}
      server.info={...ON};
      const answer={token,issuedAt:ON.issuedAt,expiresAt:ON.expiresAt,view:view({uploadToken:server.info})};
      return server.held?new Promise(resolve=>server.held.push(()=>resolve(answer))):answer;
    }
    if(path==='/api/rsi-health/decision'){
      const answer=view({uploadToken:server.info,proposals:view().proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:'',decidedAt:'2026-12-02T06:00:00.000Z',noteUpdatedAt:'2026-12-02T06:00:00.000Z'}}:p)});
      return server.held?new Promise(resolve=>server.held.push(()=>resolve(answer))):answer;
    }
    return view({uploadToken:server.info});
  };
  return server;
}

test('the PC token card sits under the run history, says whether a token is out, and shows on an empty board too',async()=>{
  const off=fixture({api:tokenServer().api});await off.run('rsiHealthLoad()');
  let body=off.run('rsiHealthBody()');
  assert.ok(body.indexOf('최근 무인 실행 이력')>=0&&body.indexOf('최근 무인 실행 이력')<body.indexOf('PC 연결 토큰'),'the token card is the last section');
  assert.match(body,/<h2 id="rh-token-title">PC 연결 토큰<\/h2><span class="rh-token-status">아직 발급되지 않았어요<\/span><\/div><p class="rh-token-desc">PC가 시스템 건강을 올릴 때만 쓰는 열쇠예요. 보기와 판단은 이 화면의 로그인으로만 할 수 있어요.<\/p>/);
  assert.match(body,/<button type="button" class="btn small" data-rh-action="token-issue" data-rh-key="token-issue">업로드 토큰 발급<\/button>/);
  assert.equal(/새 토큰으로 교체|토큰 폐기/.test(body),false);
  const on=fixture({api:tokenServer(ON).api});await on.run('rsiHealthLoad()');
  body=on.run('rsiHealthBody()');
  assert.match(body,/<span class="rh-token-status is-on">발급됨 \(만료 2027년 12월 2일\)<\/span>/);
  assert.match(body,/data-rh-action="token-ask" data-rh-key="token-rotate" data-rh-confirm="rotate">새 토큰으로 교체<\/button>/);
  assert.match(body,/class="btn small quiet" data-rh-action="token-ask" data-rh-key="token-revoke" data-rh-confirm="revoke">토큰 폐기<\/button>/);
  assert.equal(body.includes('업로드 토큰 발급'),false);
  // 만료 날짜는 한국 시각이다(UTC 15시 30분은 다음 날)
  const kst=fixture({api:async()=>view({uploadToken:{...ON,expiresAt:'2027-12-01T15:30:00.000Z'}})});await kst.run('rsiHealthLoad()');
  assert.match(kst.run('rsiHealthBody()'),/발급됨 \(만료 2027년 12월 2일\)/);
  // 첫 판은 토큰이 있어야 올라오므로 판이 없어도 카드가 보인다. uploadToken이 없는 답은 발급 전으로 본다
  const empty=fixture({api:async()=>({ready:false,proposals:[],undecided:0,canDecide:false,decisions:{},uploadToken:OFF})});await empty.run('rsiHealthLoad()');
  body=empty.run('rsiHealthBody()');
  assert.match(body,/아직 받은 판이 없어요/);assert.match(body,/아래에서 PC 연결 토큰을 먼저 발급해 주세요/);assert.match(body,/업로드 토큰 발급/);
  const old=fixture({api:async()=>view({uploadToken:undefined})});await old.run('rsiHealthLoad()');
  assert.match(old.run('rsiHealthBody()'),/아직 발급되지 않았어요/);
});

test('issuing shows the token once with copy and close, keeps it out of the board data, and closing forgets it',async()=>{
  const server=tokenServer();
  const f=fixture({api:server.api});
  const copied=[];f.context.navigator={clipboard:{writeText:async value=>{copied.push(value);}}};
  await f.run('rsiHealthLoad()');
  f.click({rhAction:'token-issue',rhKey:'token-issue'});await tick();await tick();
  assert.deepEqual(tokenCalls(f),[[{},undefined]],'POST with an empty object');
  let body=f.run('rsiHealthBody()');
  assert.match(body,new RegExp(`<p class="rh-token-issued-title">새 업로드 토큰</p><code class="rh-token-value" tabindex="0" data-rh-key="token-value" aria-label="새 업로드 토큰">${TOKEN}</code>`));
  assert.match(body,/<p class="rh-token-guide">PC에서 <code>node tools\/크레딧작업\/자기개선동기.js 토큰저장<\/code>을 실행하고 붙여 넣어 주세요. 닫으면 다시 볼 수 없어요.<\/p>/);
  assert.match(body,/data-rh-action="token-copy" data-rh-key="token-copy">토큰 복사<\/button><button type="button" class="btn small quiet" data-rh-action="token-close" data-rh-key="token-close">닫기<\/button>/);
  assert.match(body,/발급됨 \(만료 2027년 12월 2일\)/);
  assert.equal(/새 토큰으로 교체|토큰 폐기/.test(body),false,'no rotate or revoke while the new token is on screen');
  assert.equal(f.run('rsiHealth.focus'),'token-copy');
  assert.match(f.notices.at(-1),/닫기 전에 PC에 저장해 주세요/);
  assert.equal(JSON.stringify(f.run('rsiHealth.data')).includes(TOKEN),false,'the board data never holds the token');
  // 복사. 복사가 안 되면 손으로 고르는 법을 알린다
  f.click({rhAction:'token-copy',rhKey:'token-copy'});await tick();
  assert.deepEqual(copied,[TOKEN]);assert.match(f.notices.at(-1),/토큰을 복사했어요/);
  f.context.navigator={};f.click({rhAction:'token-copy',rhKey:'token-copy'});await tick();
  assert.match(f.notices.at(-1),/자동 복사가 안 됐어요. 토큰 글자를 눌러 고른 뒤 직접 복사해 주세요./);
  // 조용한 다시 읽기는 같은 토큰이 서버에 살아 있으니 상자를 그대로 둔다
  await f.run('rsiHealthLoad({quiet:true})');
  assert.match(f.run('rsiHealthBody()'),/class="rh-token-value"/);
  // 닫으면 메모리에서 지우고 다시 볼 수 없다
  f.click({rhAction:'token-close',rhKey:'token-close'});
  assert.equal(f.run('rsiHealth.issuedToken'),null);
  body=f.run('rsiHealthBody()');
  assert.equal(body.includes(TOKEN),false);assert.match(body,/새 토큰으로 교체/);
  assert.equal(f.run('rsiHealth.focus'),'token-rotate');
  // 다른 창에서 교체하거나 폐기해 서버의 활성 토큰이 바뀌면 보이던 토큰을 지운다
  f.click({rhAction:'token-ask',rhConfirm:'rotate',rhKey:'token-rotate'});f.click({rhAction:'token-issue',rhKey:'token-confirm'});await tick();await tick();
  assert.equal(f.run('rsiHealth.issuedToken.token'),TOKEN);
  server.info={...ON,issuedAt:'2026-12-03T00:00:00.000Z'};
  await f.run('rsiHealthLoad({quiet:true})');
  assert.equal(f.run('rsiHealthBody()').includes(TOKEN),false);assert.equal(f.run('rsiHealth.issuedToken'),null);
  // 토큰 글도 화면에 넣기 전에 가린다
  f.run(`rsiHealth.issuedToken={token:'<img src=x onerror=1>',issuedAt:rsiHealth.data.uploadToken.issuedAt,userId:rsiHealth.userId,stamp:null}`);
  body=f.run('rsiHealthBody()');
  assert.equal(body.includes('<img src=x'),false);assert.match(body,/&lt;img src=x onerror=1&gt;/);
});

test('rotating and revoking ask once more, cancel sends nothing, rotating issues a new token and revoking sends DELETE',async()=>{
  const server=tokenServer(ON);
  const f=fixture({api:server.api});await f.run('rsiHealthLoad()');
  f.click({rhAction:'token-ask',rhConfirm:'revoke',rhKey:'token-revoke'});
  let body=f.run('rsiHealthBody()');
  assert.match(body,/<p class="rh-token-warn">폐기하면 PC가 시스템 건강을 더 올리지 못해요.<\/p><div class="rh-token-actions"><button type="button" class="btn small" data-rh-action="token-revoke" data-rh-key="token-confirm">토큰 폐기<\/button><button type="button" class="btn small quiet" data-rh-action="token-cancel" data-rh-key="token-cancel">취소<\/button><\/div>/);
  assert.equal(f.run('rsiHealth.focus'),'token-confirm');
  f.click({rhAction:'token-cancel',rhKey:'token-cancel'});
  assert.deepEqual([f.run('rsiHealth.tokenConfirm'),f.run('rsiHealth.focus'),tokenCalls(f).length],['','token-revoke',0]);
  f.click({rhAction:'token-ask',rhConfirm:'rotate',rhKey:'token-rotate'});
  assert.match(f.run('rsiHealthBody()'),/<p class="rh-token-warn">교체하면 지금 PC에 저장한 토큰은 바로 못 써요. 새 토큰을 PC에 다시 저장해 주세요.<\/p><div class="rh-token-actions"><button type="button" class="btn small" data-rh-action="token-issue" data-rh-key="token-confirm">새 토큰으로 교체<\/button>/);
  f.click({rhAction:'token-cancel',rhKey:'token-cancel'});
  assert.equal(f.run('rsiHealth.focus'),'token-rotate');
  f.click({rhAction:'token-ask',rhConfirm:'rotate',rhKey:'token-rotate'});f.click({rhAction:'token-issue',rhKey:'token-confirm'});await tick();await tick();
  assert.deepEqual(tokenCalls(f),[[{},undefined]]);
  assert.match(f.run('rsiHealthBody()'),/class="rh-token-value"/);
  f.click({rhAction:'token-close',rhKey:'token-close'});
  f.click({rhAction:'token-ask',rhConfirm:'revoke',rhKey:'token-revoke'});f.click({rhAction:'token-revoke',rhKey:'token-confirm'});await tick();await tick();
  assert.deepEqual(tokenCalls(f),[[{},undefined],[undefined,'DELETE']],'revoke is a DELETE without a body');
  body=f.run('rsiHealthBody()');
  assert.match(body,/아직 발급되지 않았어요/);assert.match(body,/업로드 토큰 발급/);
  assert.match(f.notices.at(-1),/업로드 토큰을 폐기했어요/);
  assert.equal(f.run('rsiHealth.focus'),'token-issue');
  // 실패하면 알리고 아무것도 보이지 않는다
  const failing=fixture({api:async(path)=>{if(path==='/api/rsi-health/upload-token')throw Object.assign(new Error('회사 프로그램 화면에서 요청해 주세요.'),{status:403});return view({uploadToken:OFF});}});
  await failing.run('rsiHealthLoad()');
  failing.click({rhAction:'token-issue',rhKey:'token-issue'});await tick();await tick();
  assert.match(failing.notices.at(-1),/회사 프로그램 화면에서 요청해 주세요/);
  assert.deepEqual([failing.run('rsiHealth.issuedToken'),failing.run('rsiHealth.busy.size')],[null,0]);
});

test('a shown token is forgotten on logout, a new login or another account, and a token request queued before the change never goes out',async()=>{
  const server=tokenServer();
  const f=fixture({api:server.api});
  const auth=withAuth(f);
  await f.run('rsiHealthLoad()');
  // 매번 발급 전 판에서 발급한다
  const issue=async()=>{f.run('rsiHealth.data.uploadToken={configured:false,issuedAt:null,expiresAt:null}');f.click({rhAction:'token-issue',rhKey:'token-issue'});await tick();await tick();};
  await issue();
  assert.equal(f.run('rsiHealth.issuedToken.token'),TOKEN);
  // app.js가 로그인 세대가 바뀔 때 부른다
  f.run('rsiHealthAuthChanged()');
  assert.equal(f.run('rsiHealth.issuedToken'),null);
  // 그 부름이 없어도 옛 로그인에서 받은 토큰은 그리지 않고 지운다(같은 관리자로 다시 들어온 때도)
  await issue();
  assert.equal(f.run('rsiHealth.issuedToken.token'),TOKEN);
  auth.relogin();
  assert.equal(f.run('rsiHealthBody()').includes(TOKEN),false);
  assert.equal(f.run('rsiHealth.issuedToken'),null);
  // 다른 계정으로 바뀌면 화면 상태와 함께 지운다
  await issue();
  assert.equal(f.run('rsiHealth.issuedToken.token'),TOKEN);
  f.context.state.user={id:'u2',role:'admin'};
  f.run('rsiHealthIdentity()');
  assert.deepEqual([f.run('rsiHealth.issuedToken'),f.run('rsiHealth.data')],[null,null]);
  // 판단 저장 뒤에 줄 선 토큰 요청: 기다리는 동안 단추가 잠기고, 그사이 로그인이 바뀌면 보내지 않는다
  server.info=OFF;
  const g=fixture({api:server.api});
  const gAuth=withAuth(g);
  await g.run('rsiHealthLoad()');
  server.held=[];
  g.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});
  g.click({rhAction:'token-issue',rhKey:'token-issue'});
  await tick();await tick();
  assert.deepEqual(g.calls.map(c=>c[0]),['/api/rsi-health','/api/rsi-health/decision'],'the token request waits behind the save');
  assert.match(g.run('rsiHealthBody()'),/data-rh-action="token-issue" data-rh-key="token-issue" disabled>업로드 토큰 발급/);
  g.click({rhAction:'token-issue',rhKey:'token-issue'});await tick();
  gAuth.relogin();
  server.held.shift()();for(let i=0;i<6;i++)await tick();
  assert.deepEqual(tokenCalls(g),[],'the queued token request of the old login never goes out');
  assert.deepEqual([g.run('rsiHealth.issuedToken'),g.run('rsiHealth.busy.size')],[null,0]);
  // 새 로그인에서 누르면 나간다. 답이 오기 전에 로그인이 바뀌면 받은 토큰을 보이지 않는다
  g.click({rhAction:'token-issue',rhKey:'token-issue'});await tick();await tick();
  assert.equal(tokenCalls(g).length,1);
  gAuth.relogin();
  server.held.shift()();for(let i=0;i<4;i++)await tick();
  assert.deepEqual([g.run('rsiHealth.issuedToken'),g.run('rsiHealth.busy.size')],[null,0]);
  assert.equal(g.run('rsiHealthBody()').includes(TOKEN),false);
});

test('rsiHealthPaint fills the body, head and badges on the page, moves the focus to the redrawn button by key, and holds it while that button is off (D1)',async()=>{
  let current=view(),release=null;
  const f=fixture({api:async(path,body)=>{
    if(path!=='/api/rsi-health/decision')return current;
    await new Promise(resolve=>{release=resolve;});
    current=view({proposals:current.proposals.map(p=>p.id===body.id?{...p,decision:{status:body.status,note:'',decidedAt:'2026-12-02T06:00:00.000Z'}}:p),undecided:1});
    return current;
  }});
  const dom=withDom(f),doc=f.context.document;
  const loading=f.run('rsiHealthLoad()');
  assert.equal(dom.refresh.disabled,true,'새로고침 is off while the board loads');
  await loading;
  assert.equal(dom.refresh.disabled,false);
  assert.equal(dom.body.innerHTML,f.run('rsiHealthBody()'));
  assert.equal(dom.head.innerHTML,f.run('rsiHealthHeadSlot()'));
  assert.match(dom.head.innerHTML,/정상<\/span>/);
  for(const badge of dom.badges)assert.match(badge.innerHTML,/판단 전 제안 2개/);
  // 거르기를 바꾸면 본문을 새로 그리고, 초점은 같은 열쇠의 새 단추로 간다
  const before=dom.key('filter:all');
  f.click({rhAction:'filter',rhFilter:'all'});
  assert.notEqual(dom.key('filter:all'),before,'the body was drawn anew');
  assert.equal(doc.activeElement,dom.key('filter:all'));
  // 저장하는 동안 그 제안의 단추는 꺼진다. 꺼진 단추에는 초점을 주지 않고 열쇠를 잡아 두었다가, 다시 켜지면 그 새 단추로 옮긴다
  const KEY='status:a1b2c3d4e5f60718:승인';
  dom.key(KEY).focus();
  f.click({rhAction:'decide',rhId:'a1b2c3d4e5f60718',rhStatus:'승인'});
  assert.deepEqual([dom.key(KEY).disabled,doc.activeElement,f.run('rsiHealth.focus')],[true,null,KEY]);
  await tick();
  release();await tick();await tick();
  assert.equal(dom.key(KEY).disabled,false);
  assert.equal(doc.activeElement,dom.key(KEY),'the focus lands on the redrawn 승인 button');
  assert.equal(f.run('rsiHealth.focus'),'');
  for(const badge of dom.badges)assert.match(badge.innerHTML,/판단 전 제안 1개/);
  // 다른 탭이면 본문을 건드리지 않는다
  f.run("state.tab='home'");
  const kept=dom.body.innerHTML;
  f.run('rsiHealthPaint()');
  assert.equal(dom.body.innerHTML,kept);
});
