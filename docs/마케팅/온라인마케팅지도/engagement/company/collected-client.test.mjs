import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/collected.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const settle=async()=>{for(let i=0;i<4;i++)await tick();};
// 화면은 한국 날짜로 오늘과 마감을 센다
const KST=9*3600000;
const kstDay=(days=0)=>new Date(Date.now()+KST+days*86400000).toISOString().slice(0,10);
const kstAt=(hhmm,days=0)=>new Date(`${kstDay(days)}T${hhmm}:00+09:00`).toISOString();
const monthDay=day=>`${Number(day.slice(5,7))}월 ${Number(day.slice(8,10))}일`;
const item=(over={})=>({id:'gh:a/one',title:'one',url:'https://github.com/a/one',source:'GitHub',collectedAt:'2026-12-01',firstSeenAt:'2026-11-27',
  facts:[{label:'라이선스',value:'MIT'},{label:'최근 90일 올림',value:'있음'}],readme:{quote:'pip install one',url:'https://github.com/a/one#readme',matched:true},
  take:{where:'검수 도구',how:'묶음 검수에 붙인다',gain:'',cost:'적음',risk:''},reviewers:['카본','GPT'],localPath:'C:/Users/x/보고.md',decision:null,...over});
// 2판 공모 카드(수집 서버가 올린 줄)
const contest=(over={})=>({id:'c:a',title:'A 공모',url:'https://a.example.test/',source:'K-Startup',collectedAt:kstDay(0),firstSeenAt:kstDay(0),
  facts:[{label:'주최',value:'중소벤처기업부',source:'https://a.example.test/',check:'확인됨'},{label:'지원금',value:'최대 1억 원',source:'https://a.example.test/notice',check:'인용 없음'}],
  readme:null,take:{where:'',how:'',gain:'',cost:'',risk:''},reviewers:[],localPath:'',
  summary:'예비 창업자에게 사업화 자금을 줘요.',foundBy:['gpt','grok'],deadline:kstDay(5),
  screen:{status:'pass',reason:'자격이 맞아요',by:'gpt-5.5',at:'2026-12-02T05:00:00.000Z'},group:{count:3,others:[{url:'https://b.example.test/',source:'기업마당'}]},decision:null,...over});
const screen=(status,reason='',by='gpt-5.5')=>({screen:{status,reason,by,at:'2026-12-02T05:00:00.000Z'}});
const decision=(status,note='')=>({decision:{status,note,decidedAt:'2026-12-02T01:00:00.000Z'}});
const view=(rows=[item()],over={})=>({section:'opensource',label:'오픈소스와 도구',ready:true,generatedAt:'2026-12-01T00:00:00.000Z',receivedAt:new Date().toISOString(),canDecide:true,rows,...over});
const contestView=(rows,over={})=>view(rows,{section:'contest',label:'공모전과 지원사업',...over});
// 칸 일곱(12-18 강사 모집 추가). 이름은 예전 그대로 SIX로 둔다
const SIX=[['contest','공모전과 지원사업'],['content','콘텐츠 소재'],['info','정보'],['benchmark','벤치마킹'],['design','디자인 참고'],['opensource','오픈소스와 도구'],['lecturer','강사 모집']];
const summary=(over={})=>({sections:SIX.map(([section,label])=>({section,label,ready:section==='opensource',count:section==='opensource'?1:0,undecided:section==='opensource'?1:0})),status:null,...over});
const ids=body=>[...body.matchAll(/id="cl-card-([^"]+)"/g)].map(m=>m[1]);

function fixture({api,user={id:'u1',role:'admin'},tab='collected',now=null}={}){
  const listeners={},calls=[],notices=[];
  const Clock=now===null?Date:class extends Date{constructor(...args){if(args.length)super(...args);else super(now);}static now(){return now;}};
  const reply=api||(async path=>path==='/api/collected'?summary():view());
  const context=vm.createContext({
    state:{user,tab},escape,icon:name=>`<svg data-icon="${name}"></svg>`,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>false,
    api:async(...args)=>{calls.push(args);return reply(...args);},
    queueMicrotask,setTimeout,clearTimeout,setInterval:()=>0,CSS:{escape:s=>s},Intl,URL,Date:Clock,FormData:class{constructor(f){this.f=f;}get(k){return this.f.values[k];}},
    document:{activeElement:null,visibilityState:'visible',addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null,querySelectorAll:()=>[]},
  });
  vm.runInContext(source,context);
  const click=attrs=>{const target={disabled:false,dataset:attrs,closest:()=>target};for(const fn of listeners.click||[])fn({target});};
  const submit=(id,note,status)=>{const form={dataset:{clId:id,...(status?{clStatus:status}:{})},values:{note},closest:()=>form};for(const fn of listeners.submit||[])fn({target:form,preventDefault(){}});};
  const posted=()=>calls.filter(c=>c[0].endsWith('/decision')).map(c=>JSON.parse(JSON.stringify(c)));
  const key=event=>{const e={preventDefault(){e.prevented=true;},prevented:false,...event};for(const fn of listeners.keydown||[])fn(e);return e;};
  return {context,calls,notices,click,submit,posted,key,run:code=>vm.runInContext(code,context)};
}
// 판단을 받으면 그 줄의 판단을 바꿔 돌려주는 가짜 서버
function server(rows,{section='opensource',status=null,fail=()=>false}={}){
  let current=rows.map(row=>({...row}));
  const make=()=>section==='contest'?contestView(current):view(current);
  return {rows:()=>current,api:async(path,body)=>{
    if(path==='/api/collected')return summary({status});
    if(path.endsWith('/decision')){
      if(fail(body))throw Object.assign(new Error('잠시 뒤 다시 해 주세요'),{status:500});
      current=current.map(row=>row.id===body.id?{...row,decision:body.status?{status:body.status,note:body.note||'',decidedAt:'2026-12-02T02:00:00.000Z'}:null}:row);
    }
    return make();
  }};
}

test('only admins outside the demo get the page, and one render reads the summary and the open section once',async()=>{
  const member=fixture({user:{id:'m',role:'member'}});
  assert.equal(member.run('collectedPage()'),'');assert.equal(member.run('collectedBadge()'),'');
  await tick();assert.equal(member.calls.length,0);
  const f=fixture();
  const page=f.run('collectedPage()');
  assert.match(page,/<h1 id="collected-title">수집 자료<\/h1>/);
  assert.match(page,/공모전부터 강사 모집까지 바깥에서 모은 자료를 칸마다 나눠 두었어요/);assert.doesNotMatch(page,/공모전부터 오픈소스까지/);
  f.run('collectedPage()');await tick();await tick();
  // 처음 여는 칸은 공모전과 지원사업
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/collected','/api/collected/contest']);
});

test('the seven sections show in order with only their 「판단 전」 counts',async()=>{
  const sections=SIX.map(([section,label],i)=>({section,label,ready:true,count:10,undecided:[2,0,1,0,0,4,3][i]}));
  const f=fixture({api:async path=>path==='/api/collected'?summary({sections}):contestView([])});
  await f.run('collectedLoad()');
  const tabs=f.run('collectedTabs()');
  assert.deepEqual([...tabs.matchAll(/data-cl-section="([a-z]+)"/g)].map(m=>m[1]),SIX.map(([id])=>id));
  for(const [,label] of SIX)assert.ok(tabs.includes(`>${label}`),label);
  assert.match(tabs,/data-cl-section="contest"[^>]*>공모전과 지원사업<span class="cl-tab-count"><span aria-hidden="true">2<\/span><span class="cl-sr">판단 전 2개<\/span><\/span>/);
  assert.match(tabs,/data-cl-section="content"[^>]*>콘텐츠 소재<\/button>/);
  assert.equal(tabs.includes('>10<'),false,'the whole count is never shown');
  assert.match(tabs,/data-cl-section="lecturer"[^>]*>강사 모집<span class="cl-tab-count"><span aria-hidden="true">3<\/span>/);
  assert.match(f.run('collectedBadge()'),/판단 전 10개/);
});

test('a 1판 card shows the three blocks under their own names, and the reviewers who picked it together',async()=>{
  const f=fixture();f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.match(body,/<p class="cl-block-title">직접 읽은 값<\/p><dl class="cl-facts"><div><dt>라이선스<\/dt><dd>MIT<\/dd><\/div>/);
  assert.match(body,/README에 적힌 것 <span class="cl-check is-ok">README에서 확인함<\/span>/);
  assert.match(body,/가져올 것 <span class="cl-who">카본, GPT 함께 고름<\/span>/);
  assert.match(body,/<dt>어디에<\/dt><dd>검수 도구<\/dd>/);
  assert.equal(body.includes('<dt>얻는 것</dt>'),false,'empty take lines are not drawn');
  assert.match(body,/<span>12월 1일 수집<\/span><span>처음 본 날 11월 27일<\/span>/);
  assert.match(body,/<a class="cl-link " href="https:\/\/github.com\/a\/one" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">원본 열기/);
  assert.match(body,/PC 보관함에 캡처와 보고서/);
  // 1판 줄에는 2판 칸이 없다: 마감 · 요약 · 찾은 곳이 그려지지 않는다
  for(const absent of ['cl-due','cl-summary','cl-trail'])assert.equal(body.includes(absent),false,absent);
  for(const status of ['써 볼 것','써 봄','보류'])assert.match(body,new RegExp(`data-cl-status="${status}"[^>]*aria-pressed="false"`));
  assert.match(body,/data-cl-status="안 씀"[^>]*aria-expanded="false"/);
  assert.match(f.run('collectedBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="cl-sr">판단 전 1개<\/span><\/b>/);
});

test('a 2판 card shows the deadline, the summary, checked facts with their sources, where it was found, the judgment and where else it appeared',async()=>{
  const f=fixture({api:async path=>path==='/api/collected'?summary():contestView([contest()])});
  await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.match(body,new RegExp(`<span class="cl-due"><b>D-5</b> ${monthDay(kstDay(5))} 마감</span><span class="cl-source">K-Startup</span><span class="cl-host">주최 중소벤처기업부</span>`));
  assert.match(body,/<p class="cl-summary">예비 창업자에게 사업화 자금을 줘요.<\/p>/);
  assert.match(body,/<p class="cl-block-title">사실과 근거<\/p>/);
  assert.equal(/<dt>주최<\/dt>/.test(body),false,'the organizer is in the card head, not in the facts');
  assert.match(body,/<dt>지원금<\/dt><dd>최대 1억 원 <span class="cl-check is-warn">원문에 없음<\/span> <a class="cl-link cl-fact-link" href="https:\/\/a.example.test\/notice"[^>]*>근거/);
  assert.match(body,/<span class="cl-trail-label">찾은 곳<\/span>GPT, 그록<\/p>/);
  assert.match(f.run(`collectedTrail(${JSON.stringify({foundBy:['gemini','사람 제보']})})`),/찾은 곳<\/span>Gemini, 사람 제보<\/p>/);
  assert.match(body,/<span class="cl-trail-label">판정<\/span>통과했어요. 자격이 맞아요 <span class="cl-trail-by">\(gpt-5.5\)<\/span>/);
  assert.match(body,/<span class="cl-trail-label">함께 나온 곳 3<\/span><a class="cl-link cl-trail-link" href="https:\/\/b.example.test\/"[^>]*>기업마당<svg data-icon="external"><\/svg><\/a><span class="cl-trail-more">외 2곳<\/span>/);
  // 마감 표시: 사흘 안은 강조, 오늘, 지남, 날짜가 없으면 그리지 않는다
  const due=row=>f.run(`collectedDue(${JSON.stringify(row)})`);
  assert.match(due({deadline:kstDay(2)}),/<span class="cl-due is-soon"><b>D-2<\/b>/);
  assert.equal(due({deadline:kstDay(0)}),'<span class="cl-due is-soon"><b>오늘 마감</b></span>');
  assert.equal(due({deadline:kstDay(-1)}),`<span class="cl-due is-past">${monthDay(kstDay(-1))} 마감 지남</span>`);
  assert.equal(due({}),'');
  // 확인 결과 넷이 저마다의 말로 보인다
  const marks=f.run(`collectedFacts(${JSON.stringify({facts:['확인됨','인용 없음','열리지 않음','확인 못 함'].map((check,i)=>({label:'칸'+i,value:'값',check}))})})`);
  for(const [shown,tone] of [['확인됨','is-ok'],['원문에 없음','is-warn'],['열리지 않음','is-warn'],['확인 못 함','is-muted']])assert.ok(marks.includes(`<span class="cl-check ${tone}">${shown}</span>`),shown);
  // 함께 나온 곳이 수만 있으면 링크 없이 수만, 걸러진 카드는 「걸러진 까닭」, 판정 전은 매긴 이 없이
  assert.match(f.run(`collectedTrail(${JSON.stringify({group:{count:2,others:[]}})})`),/함께 나온 곳 2<\/span><\/p>/);
  assert.match(f.run(`collectedTrail(${JSON.stringify(screen('filtered','상금이 없어요'))})`),/<p class="is-filtered"><span class="cl-trail-label">걸러진 이유<\/span>상금이 없어요 <span class="cl-trail-by">\(gpt-5.5\)<\/span><\/p>/);
  assert.equal(f.run(`collectedTrail(${JSON.stringify(screen('pending'))})`),'<div class="cl-trail"><p class=""><span class="cl-trail-label">판정</span>아직 AI가 보지 않았어요.</p></div>');
});

test('the screen text keeps plain words: no middle dots, no long dashes',async()=>{
  const status={version:1,generatedAt:new Date().toISOString(),receivedAt:new Date().toISOString(),lanes:{},quotas:{},screen:{pendingJudge:0,lastRunAt:null},outbox:{},alerts:[],
    jobs:[{id:'j1',section:'contest',who:'gpt',scheduledAt:kstAt('10:30'),deadlineAt:kstAt('11:30'),startedAt:kstAt('10:30'),finishedAt:kstAt('10:50'),result:'ok',newCards:2,code:null}]};
  const rows=[contest(),contest({id:'c:f',...screen('filtered','지역 제한')}),contest({id:'c:d',...decision('안 씀','자격 안 됨')})];
  const f=fixture({api:async path=>path==='/api/collected'?summary({status}):contestView(rows)});
  await f.run('collectedLoad()');
  const pages=[f.run('collectedPage()')];
  for(const id of ['decided','filtered','expired']){f.click({clAction:'view',clView:id});pages.push(f.run('collectedBody()'));}
  for(const html of pages){
    const text=html.replace(/<[^>]+>/g,' ');
    assert.equal(text.includes('·'),false,'no middle dot');assert.equal(/[—–]/.test(text),false,'no long dash');
  }
});

test('four views split the cards: new, decided, filtered and past, each with its count',async()=>{
  const rows=[contest({id:'c:pass'}),contest({id:'c:pending',...screen('pending')}),(({screen,...rest})=>rest)(contest({id:'c:plain'})),
    contest({id:'c:filtered',...screen('filtered','지역 제한')}),contest({id:'c:expired',deadline:kstDay(-2),...screen('expired')}),
    contest({id:'c:decided',...decision('보류')}),contest({id:'c:saved',...screen('filtered','지역 제한'),...decision('써 볼 것')})];
  const f=fixture({api:async path=>path==='/api/collected'?summary():contestView(rows)});
  await f.run('collectedLoad()');
  let body=f.run('collectedBody()');
  for(const [id,label,count] of [['new','새로 들어옴',3],['decided','판단함',2],['filtered','걸러짐',1],['expired','지남',1]])
    assert.match(body,new RegExp(`data-cl-view="${id}"[^>]*aria-pressed="${id==='new'}">${label}<span class="cl-filter-count">${count}</span>`));
  assert.deepEqual(ids(body).sort(),['c:pass','c:pending','c:plain'].sort());
  f.click({clAction:'view',clView:'decided'});body=f.run('collectedBody()');
  assert.deepEqual(ids(body).sort(),['c:decided','c:saved']);
  assert.equal(f.run('collected.focus'),'view:decided');
  f.click({clAction:'view',clView:'filtered'});body=f.run('collectedBody()');
  assert.deepEqual(ids(body),['c:filtered']);
  // 걸러진 카드는 까닭을 보이고 살리기 단추 둘만 둔다
  assert.match(body,/걸러진 이유<\/span>지역 제한/);
  assert.match(body,/<p class="cl-salvage-lead">아깝다면 살려 두세요<\/p>/);
  assert.deepEqual([...body.matchAll(/data-cl-action="decide"[^>]*data-cl-status="([^"]+)"/g)].map(m=>m[1]),['써 볼 것','보류']);
  f.click({clAction:'view',clView:'expired'});body=f.run('collectedBody()');
  assert.deepEqual(ids(body),['c:expired']);assert.match(body,/마감이 지났어요./);
  // 빈 보기는 그 보기에 맞는 말
  const none=fixture({api:async path=>path==='/api/collected'?summary():contestView([contest()])});await none.run('collectedLoad()');
  none.click({clAction:'view',clView:'expired'});assert.match(none.run('collectedBody()'),/<p class="cl-empty">마감이 지난 카드가 없어요.<\/p>/);
  none.click({clAction:'view',clView:'decided'});assert.match(none.run('collectedBody()'),/아직 판단한 카드가 없어요./);
  // 칸을 바꾸면 새로 들어옴부터
  none.click({clAction:'section',clSection:'info'});assert.equal(none.run('collected.view'),'new');
});

test('the contest section sorts by the nearest deadline with past and undated ones last, and other sections put the newest first',async()=>{
  const rows=[contest({id:'c:far',deadline:kstDay(20)}),(({deadline,...rest})=>rest)(contest({id:'c:none'})),contest({id:'c:past5',deadline:kstDay(-5)}),
    contest({id:'c:today',deadline:kstDay(0)}),contest({id:'c:past1',deadline:kstDay(-1)}),contest({id:'c:near',deadline:kstDay(2)})];
  const f=fixture({api:async path=>path==='/api/collected'?summary():contestView(rows)});
  await f.run('collectedLoad()');
  assert.deepEqual(ids(f.run('collectedBody()')),['c:today','c:near','c:far','c:past1','c:past5','c:none']);
  const older=item({id:'gh:old',firstSeenAt:'2026-11-20',collectedAt:'2026-12-01'}),newer=item({id:'gh:new',firstSeenAt:'2026-11-29',collectedAt:'2026-11-29'});
  const sameDayLater=item({id:'gh:later',firstSeenAt:'2026-11-29',collectedAt:'2026-12-01'});
  const o=fixture({api:async path=>path==='/api/collected'?summary():view([older,newer,sameDayLater])});
  o.run("collected.section='opensource'");await o.run('collectedLoad()');
  assert.deepEqual(ids(o.run('collectedBody()')),['gh:later','gh:new','gh:old']);
});

// 강사 모집 칸(12-18): 다가오는 마감, 상시 모집(마감 없음), 지난 마감 순. 상시 모집은 지금도 지원할 수 있어 지난 마감보다 앞에 둔다
test('the lecturer section puts upcoming deadlines first, then open calls marked 「상시 모집」, then deadline-less correction notices marked 「정정 공지」, then past ones, and shows 제출물 as 제출 서류',async()=>{
  const open=(({deadline,...rest})=>rest)(contest({id:'l:open',facts:[{label:'제출물',value:'강의 계획서',source:'https://a.example.test/',check:'확인됨'}]}));
  // 수집 서버 c 검수 GA2: 마감 없이 바뀐 점만 있는 카드(따로 올라온 취소 공지)는 「정정 공지」로 보이고 상시 모집 다음, 지난 마감 앞에 둔다
  const note=(({deadline,...rest})=>rest)(contest({id:'l:note',facts:[{label:'바뀐 점',value:'모집 취소(처음 공고: 합성 강사 모집)',source:'https://a.example.test/'}]}));
  const rows=[contest({id:'l:past',deadline:kstDay(-2)}),note,open,contest({id:'l:far',deadline:kstDay(9)}),contest({id:'l:near',deadline:kstDay(1)})];
  const f=fixture({api:async path=>path==='/api/collected'?summary():view(rows,{section:'lecturer',label:'강사 모집'})});
  f.run("collected.section='lecturer'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.deepEqual(ids(body),['l:near','l:far','l:open','l:note','l:past']);
  assert.match(body,/<span class="cl-due is-open">상시 모집<\/span>/);
  assert.match(body,/<span class="cl-due is-note">정정 공지<\/span>/);
  assert.equal((body.match(/상시 모집<\/span>/g)||[]).length,1,'정정 공지에는 「상시 모집」을 붙이지 않는다');
  assert.match(body,/<dt>제출 서류<\/dt>/);assert.doesNotMatch(body,/<dt>제출물<\/dt>/);
  // 공모전 칸의 마감 없는 카드에는 「상시 모집」을 붙이지 않는다
  const c=fixture({api:async path=>path==='/api/collected'?summary():contestView([(({deadline,...rest})=>rest)(contest({id:'c:none'}))])});
  await c.run('collectedLoad()');
  assert.doesNotMatch(c.run('collectedBody()'),/상시 모집/);
});

// 12-19: 강사 모집 칸은 ACADEMY 강사 화면과 같은 말로 보이고, 보내는 값은 그대로다
test('the lecturer section shows the judgments as 지원할 것, 지원함, 보류, 넘김 while sending the same four stored values, and other sections keep their own words',async()=>{
  const s=server([contest({id:'l:one'}),contest({id:'l:two',deadline:kstDay(9)})],{section:'lecturer'});
  const f=fixture({api:s.api});f.run("collected.section='lecturer'");await f.run('collectedLoad()');
  const words=body=>[...body.matchAll(/data-cl-id="l:one" data-cl-status="([^"]*)"[^>]*>([^<]*)</g)].map(m=>[m[1],m[2]]);
  assert.deepEqual(words(f.run('collectedBody()')),[['써 볼 것','지원할 것'],['써 봄','지원함'],['보류','보류'],['안 씀','넘김']]);
  f.click({clAction:'decide',clId:'l:one',clStatus:'안 씀'});f.click({clAction:'note-open',clId:'l:one'});
  const body=f.run('collectedBody()');
  assert.match(body,/aria-label="넘기는 이유"/);assert.match(body,/placeholder="넘기는 이유를 한 줄로"/);assert.match(body,/>넘김으로 남기기<\/button>/);assert.doesNotMatch(body,/안 쓰는 이유|안 씀으로 남기기/);
  f.click({clAction:'decide',clId:'l:one',clStatus:'써 볼 것'});await settle();
  assert.equal(f.posted().at(-1)[1].status,'써 볼 것');assert.match(f.notices.at(-1),/^「지원할 것」으로 골랐어요/);
  const c=fixture({api:server([contest({id:'c:one'})],{section:'contest'}).api});await c.run('collectedLoad()');
  assert.match(c.run('collectedBody()'),/data-cl-status="써 볼 것"[^>]*>써 볼 것</);
});

test('「안 씀」 first opens its reasons; a reason button sends the judgment with that text as the memo, and the card moves to 판단함',async()=>{
  const s=server([contest({id:'c:one'}),contest({id:'c:two',deadline:kstDay(9)})],{section:'contest'});
  const f=fixture({api:s.api});await f.run('collectedLoad()');
  f.click({clAction:'decide',clId:'c:one',clStatus:'안 씀'});
  assert.equal(f.posted().length,0,'nothing is sent before a reason');
  let body=f.run('collectedBody()');
  assert.match(body,/data-cl-id="c:one" data-cl-status="안 씀"[^>]*aria-expanded="true"/);
  assert.match(body,/<span class="cl-reasons-lead" aria-hidden="true">아직 남기지 않았어요. 이유를 골라 주세요<\/span>/);
  for(const reason of ['자격 안 됨','이 출처 빼기','이 주제 빼기'])assert.match(body,new RegExp(`data-cl-reason="${reason}"[^>]*aria-pressed="false"`));
  assert.equal(f.run('collected.focus'),'reason:c:one:자격 안 됨');
  // 한 번 더 누르면 닫힌다
  f.click({clAction:'decide',clId:'c:one',clStatus:'안 씀'});
  assert.equal(f.run('collectedBody()').includes('cl-reasons'),false);assert.equal(f.run('collected.focus'),'status:c:one:안 씀');
  f.click({clAction:'decide',clId:'c:one',clStatus:'안 씀'});
  f.click({clAction:'reason',clId:'c:one',clReason:'이 출처 빼기'});await settle();
  assert.deepEqual(f.posted().map(c=>c[1]),[{id:'c:one',status:'안 씀',note:'이 출처 빼기'}]);
  assert.deepEqual(f.notices,['「안 씀」으로 골랐어요. 판단함에서 다시 볼 수 있어요.']);
  assert.equal(f.run('collected.focus'),'status:c:two:써 볼 것','the hand moves to the next card');
  assert.deepEqual(ids(f.run('collectedBody()')),['c:two']);
  // 판단함에서는 고른 까닭이 눌려 있고, 까닭 글은 메모로 다시 보이지 않는다
  f.click({clAction:'view',clView:'decided'});body=f.run('collectedBody()');
  assert.match(body,/data-cl-reason="이 출처 빼기"[^>]*aria-pressed="true"/);
  assert.match(body,/<span class="cl-reasons-lead" aria-hidden="true">이유<\/span>/);
  assert.equal(body.includes('class="cl-note"'),false);
  assert.match(body,/data-cl-status="안 씀"[^>]*aria-pressed="true"/);
  // 다른 판단으로 바꾸면 까닭 글은 따라가지 않는다
  f.click({clAction:'decide',clId:'c:one',clStatus:'보류'});await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'c:one',status:'보류'});
});

test('「기타」 opens a line for a reason of one\'s own; it is sent with 「안 씀」, and an empty line sends 「안 씀」 alone',async()=>{
  const s=server([contest({id:'c:one'}),contest({id:'c:two'})],{section:'contest'});
  const f=fixture({api:s.api});await f.run('collectedLoad()');
  f.click({clAction:'decide',clId:'c:one',clStatus:'안 씀'});
  f.click({clAction:'note-open',clId:'c:one'});
  let body=f.run('collectedBody()');
  assert.match(body,/<form class="cl-note-form" data-cl-note-form data-cl-id="c:one" data-cl-status="안 씀">/);
  assert.match(body,/placeholder="안 쓰는 이유를 한 줄로"/);
  assert.match(body,/<button type="submit" class="btn small" >안 씀으로 남기기<\/button>/);
  f.submit('c:one','마감이 너무 빠듯해요','안 씀');await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'c:one',status:'안 씀',note:'마감이 너무 빠듯해요'});
  f.click({clAction:'view',clView:'decided'});body=f.run('collectedBody()');
  assert.match(body,/<p class="cl-note"><span>메모<\/span> 마감이 너무 빠듯해요<\/p>/);
  assert.match(body,/data-cl-action="note-open"[^>]*aria-pressed="true" ?>기타<\/button>/);
  f.click({clAction:'view',clView:'new'});
  f.click({clAction:'decide',clId:'c:two',clStatus:'안 씀'});f.click({clAction:'note-open',clId:'c:two'});
  f.submit('c:two','','안 씀');await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'c:two',status:'안 씀',note:''});
});

test('pressing another status sends it at once, the memo can be added in 판단함, and clearing sends an empty status back to 새로 들어옴',async()=>{
  const s=server([item(),item({id:'gh:a/two',title:'two',firstSeenAt:'2026-11-01'})]);
  const f=fixture({api:s.api});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'써 볼 것'});await settle();
  assert.deepEqual(f.posted().map(c=>c.slice(0,2)),[['/api/collected/opensource/decision',{id:'gh:a/one',status:'써 볼 것'}]]);
  assert.deepEqual(f.notices,['「써 볼 것」으로 골랐어요. 판단함에서 다시 볼 수 있어요.']);
  f.click({clAction:'view',clView:'decided'});
  let body=f.run('collectedBody()');
  assert.match(body,/data-cl-status="써 볼 것"[^>]*aria-pressed="true"/);
  assert.match(body,/<span class="cl-badge">써 볼 것<\/span>/);
  f.click({clAction:'note-open',clId:'gh:a/one'});
  assert.match(f.run('collectedBody()'),/<form class="cl-note-form" data-cl-note-form data-cl-id="gh:a\/one">/);
  f.submit('gh:a/one','홈 화면에 써 보기');await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'gh:a/one',status:'써 볼 것',note:'홈 화면에 써 보기'});
  assert.match(f.run('collectedBody()'),/<p class="cl-note"><span>메모<\/span> 홈 화면에 써 보기<\/p>/);
  // 지우면 빈 판단을 보내고 카드가 새로 들어옴으로 돌아간다(판단함이 비면 보기 단추로 손이 간다)
  f.click({clAction:'clear',clId:'gh:a/one'});await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'gh:a/one',status:''});
  assert.equal(f.notices.at(-1),'판단을 지웠어요. 새로 들어옴에서 다시 볼 수 있어요.');
  assert.equal(f.run('collected.focus'),'view:decided');
  body=f.run('collectedBody()');
  assert.match(body,/<p class="cl-empty">아직 판단한 카드가 없어요.<\/p>/);
});

test('in 판단함, opening 「안 씀」 reasons and then pressing the status already chosen closes the reasons without sending (카본 collected-v2-screen A1)',async()=>{
  const s=server([item({decision:{status:'보류',note:'',decidedAt:'2026-12-02T01:00:00.000Z'}})]);
  const f=fixture({api:s.api});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'view',clView:'decided'});
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  assert.equal(f.run('collectedBody()').includes('cl-reasons'),true);
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'보류'});await settle();
  assert.equal(f.run('collectedBody()').includes('cl-reasons'),false,'the reasons close');
  assert.equal(f.run('collected.focus'),'status:gh:a/one:보류');
  assert.deepEqual(f.posted(),[],'nothing is sent for the status already chosen');
});

test('an organizer that the server could not confirm stays out of the card head and shows its mark in the facts (카본 collected-v2-screen A3)',async()=>{
  const unsure=contest({facts:[{label:'주최',value:'어딘가 재단',source:'https://a.example.test/',check:'인용 없음'},{label:'지원금',value:'최대 1억 원',source:'https://a.example.test/notice',check:'확인됨'}]});
  const f=fixture({api:async path=>path==='/api/collected'?summary():contestView([unsure])});
  await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.equal(body.includes('cl-host'),false,'no unconfirmed organizer in the head');
  assert.match(body,/<dt>주최<\/dt><dd>어딘가 재단 <span class="cl-check is-warn">원문에 없음<\/span>/);
  const plain=contest({facts:[{label:'주최',value:'중소벤처기업부'}]});
  const g=fixture({api:async path=>path==='/api/collected'?summary():contestView([plain])});
  await g.run('collectedLoad()');
  assert.match(g.run('collectedBody()'),/<span class="cl-host">주최 중소벤처기업부<\/span>/,'a value read directly (no check) still sits in the head');
});

test('a filtered card can be saved with 「써 볼 것」 or 「보류」, which moves it to 판단함',async()=>{
  const s=server([contest({id:'c:f',...screen('filtered','지역 제한이 있어요')})],{section:'contest'});
  const f=fixture({api:s.api});await f.run('collectedLoad()');
  f.click({clAction:'view',clView:'filtered'});
  f.click({clAction:'decide',clId:'c:f',clStatus:'써 볼 것'});await settle();
  assert.deepEqual(f.posted().at(-1)[1],{id:'c:f',status:'써 볼 것'});
  assert.deepEqual(f.notices,['「써 볼 것」으로 골랐어요. 판단함에서 다시 볼 수 있어요.']);
  assert.equal(f.run('collected.focus'),'view:filtered');
  f.click({clAction:'view',clView:'decided'});
  const body=f.run('collectedBody()');
  assert.deepEqual(ids(body),['c:f']);
  // 살린 뒤에는 판단 단추 넷이 다 보이고, 걸러진 까닭은 그대로 남는다
  assert.deepEqual([...body.matchAll(/data-cl-action="decide"[^>]*data-cl-status="([^"]+)"/g)].map(m=>m[1]),['써 볼 것','써 봄','보류','안 씀']);
  assert.match(body,/걸러진 이유<\/span>지역 제한이 있어요/);
});

test('the 「수집 상태」 line tells today\'s runs per tool in plain words, and says so when the collect server has gone quiet for 30 minutes',async()=>{
  const NOW=Date.parse(kstAt('12:00'));
  const job=(over)=>({id:'j-'+Math.random(),section:'contest',who:'gpt',scheduledAt:kstAt('10:30'),deadlineAt:kstAt('11:30'),startedAt:null,finishedAt:null,result:'pending',newCards:0,code:null,...over});
  const status=(over={})=>({version:1,generatedAt:new Date(NOW).toISOString(),receivedAt:new Date(NOW).toISOString(),lanes:{},quotas:{},screen:{pendingJudge:0,lastRunAt:null},outbox:{contest:{pendingSince:null,lastOkAt:null,failures:0}},alerts:[],
    jobs:[job({result:'ok',startedAt:kstAt('10:30'),finishedAt:kstAt('10:52'),newCards:3}),job({scheduledAt:kstAt('19:30'),deadlineAt:kstAt('20:30')}),
      job({who:'grok',scheduledAt:kstAt('11:00'),deadlineAt:kstAt('12:00'),startedAt:kstAt('11:00'),finishedAt:kstAt('11:20'),result:'failed',code:'login-expired'}),
      job({who:'gemini',scheduledAt:kstAt('09:00'),result:'ok',newCards:0,startedAt:kstAt('09:00'),finishedAt:kstAt('09:10')}),
      job({section:'info',who:'gpt',result:'failed',code:'quota'}),job({who:'gpt',scheduledAt:kstAt('10:30',-1),result:'failed',code:'timeout'})],...over});
  let current=status();
  const f=fixture({now:NOW,api:async path=>path==='/api/collected'?summary({status:current}):contestView([contest()])});
  await f.run('collectedLoad()');
  let runs=f.run("collectedRuns('contest')");
  assert.match(runs,/<p class="cl-runs"><span class="cl-runs-label">수집 상태<\/span>/);
  assert.ok(runs.includes('<span class="cl-run"><b>GPT</b> 10:30에 돌았어요, 새 카드 3장. 다음은 19:30</span>'),runs);
  assert.ok(runs.includes('<span class="cl-run is-bad"><b>그록</b> 11:00 회차를 못 마쳤어요. 로그인이 풀렸어요</span>'),runs);
  assert.ok(runs.includes('<span class="cl-run"><b>Gemini</b> 09:00에 돌았어요, 새 카드는 없어요</span>'),runs);
  assert.equal(runs.includes('사용량'),false,'another section\'s run is not shown');assert.equal(runs.includes('시간 안에'),false,'yesterday\'s run is not shown');
  assert.match(f.run('collectedBody()'),/class="cl-runs"/);
  // 돌고 있는 회차, 모르는 까닭 코드, 예정만 있는 칸
  assert.match(f.run(`collectedRun('gpt',${JSON.stringify([job({startedAt:kstAt('10:30')})])})`),/10:30 회차를 모으는 중이에요/);
  assert.match(f.run(`collectedRun('gpt',${JSON.stringify([job({result:'skipped',code:'zzz-unknown'})])})`),/10:30 회차를 건너뛰었어요. 이유는 수집 서버 기록에 있어요/);
  // muse 줄(12-04): 이름은 Muse, 새 까닭 코드 셋(모델 막힘 · 설정 틀림 · 단계 한도)도 쉬운 말로
  assert.equal(f.run(`collectedRun('muse',${JSON.stringify([job({who:'muse',result:'failed',startedAt:kstAt('10:30'),finishedAt:kstAt('10:40'),code:'model-unavailable'})])})`),'<span class="cl-run is-bad"><b>Muse</b> 10:30 회차를 못 마쳤어요. 이 계정으로 쓸 수 없는 모델이에요</span>');
  assert.match(f.run(`collectedRun('muse',${JSON.stringify([job({who:'muse',result:'failed',code:'config-invalid'})])})`),/수집 서버 설정을 고쳐야 해요/);
  assert.match(f.run(`collectedRun('muse',${JSON.stringify([job({who:'muse',result:'failed',code:'step-limit'})])})`),/정해 둔 단계 안에 끝내지 못했어요/);
  assert.equal(f.run("collectedWhoName('MUSE')"),'Muse');
  // 상태 문서에서 화면 목록을 만드는 길로도 본다: 이 칸의 오늘 Muse 회차가 다른 도구 회차와 함께 본문에 이름과 까닭으로 나온다(GPT collect-server-backend 4회차 GA2)
  current=status({jobs:[...status().jobs,job({who:'muse',startedAt:kstAt('10:30'),finishedAt:kstAt('10:40'),result:'failed',code:'model-unavailable'})]});await f.run('collectedLoad()');
  const withMuse=f.run('collectedBody()');
  assert.ok(withMuse.includes('<span class="cl-run is-bad"><b>Muse</b> 10:30 회차를 못 마쳤어요. 이 계정으로 쓸 수 없는 모델이에요</span>'),withMuse);
  for(const who of ['GPT','그록','Gemini'])assert.ok(withMuse.includes(`<b>${who}</b>`),who);
  assert.equal(f.run(`collectedRun('grok',${JSON.stringify([job({who:'grok',scheduledAt:kstAt('10:30',1)})])})`),'<span class="cl-run is-wait"><b>그록</b> 10:30 예정</span>');
  // 예약 시각이 지났는데 아직 시작하지 않은 회차는 「예정」으로 두지 않는다(Fable collected-v2-screen F4)
  assert.equal(f.run(`collectedRun('grok',${JSON.stringify([job({who:'grok',scheduledAt:kstAt('10:30',-1)})])})`),'<span class="cl-run is-wait"><b>그록</b> 10:30 회차가 아직 시작하지 않았어요</span>');
  // 앞 회차가 돈 도구도, 뒤에 붙는 회차가 시각이 지나도록 시작하지 않았으면 「다음은」 대신 그렇게 말한다(Fable collected-v2-screen FA3)
  assert.equal(f.run(`collectedRun('gpt',${JSON.stringify([job({result:'ok',startedAt:kstAt('10:30'),finishedAt:kstAt('10:52'),newCards:3}),job({scheduledAt:kstAt('11:00')}),job({scheduledAt:kstAt('19:30')})])})`),
    '<span class="cl-run"><b>GPT</b> 10:30에 돌았어요, 새 카드 3장. 11:00 회차는 아직 시작하지 않았어요</span>');
  // 늦음은 수집 서버가 그 소식을 만든 때를 기준으로 10분 여유를 두고 잰다. 그 안에 시각이 지난 회차는 「곧 시작해요」다(Fable collected-v2-screen-3 FA1)
  current=status({generatedAt:new Date(NOW-2*60000).toISOString(),receivedAt:new Date(NOW-2*60000).toISOString(),jobs:[job({scheduledAt:kstAt('11:55')})]});await f.run('collectedLoad()');
  runs=f.run("collectedRuns('contest')");
  assert.ok(runs.includes('<span class="cl-run is-wait"><b>GPT</b> 11:55 회차를 곧 시작해요</span>'),runs);
  current=status({generatedAt:new Date(NOW-60000).toISOString(),receivedAt:new Date(NOW-60000).toISOString(),jobs:[job({scheduledAt:kstAt('11:40')})]});await f.run('collectedLoad()');
  runs=f.run("collectedRuns('contest')");
  assert.ok(runs.includes('<span class="cl-run is-wait"><b>GPT</b> 11:40 회차가 아직 시작하지 않았어요</span>'),runs);
  // 서버가 그 회차를 보기 전에 만든 소식이면 늦었다고 하지 않고, 여유를 넘겼으면 곧 시작한다고 단정하지도 않는다(Fable collected-v2-screen-4 FA2)
  current=status({generatedAt:new Date(NOW-30*60000).toISOString(),receivedAt:new Date(NOW-25*60000).toISOString(),jobs:[job({scheduledAt:kstAt('11:40')})]});await f.run('collectedLoad()');
  runs=f.run("collectedRuns('contest')");
  assert.ok(runs.includes('<span class="cl-run is-wait"><b>GPT</b> 11:40 회차 소식을 기다리고 있어요</span>'),runs);
  // 앞 회차가 돈 도구의 꼬리도 같은 넷으로 말한다(Fable collected-v2-screen-4 FA1)
  const ok1030=job({result:'ok',startedAt:kstAt('10:30'),finishedAt:kstAt('10:52'),newCards:3});
  assert.equal(f.run(`collectedRun('gpt',${JSON.stringify([ok1030,job({scheduledAt:kstAt('11:55')})])})`),
    '<span class="cl-run"><b>GPT</b> 10:30에 돌았어요, 새 카드 3장. 11:55 회차를 곧 시작해요</span>');
  assert.equal(f.run(`collectedRun('gpt',${JSON.stringify([ok1030,job({scheduledAt:kstAt('11:40')})])},${NOW-15*60000})`),
    '<span class="cl-run"><b>GPT</b> 10:30에 돌았어요, 새 카드 3장. 11:40 회차 소식을 기다리고 있어요</span>');
  assert.equal(f.run(`collectedRun('gpt',${JSON.stringify([job({scheduledAt:kstAt('19:30')}),ok1030])})`),
    '<span class="cl-run"><b>GPT</b> 10:30에 돌았어요, 새 카드 3장. 다음은 19:30</span>');
  // 오늘 이 칸에 잡힌 회차가 없으면 그렇게 말한다
  current=status({jobs:[job({section:'info'})]});await f.run('collectedLoad()');
  assert.match(f.run("collectedRuns('contest')"),/오늘은 이 칸에 잡힌 수집이 없어요./);
  // 30분 넘게 소식이 없으면 끊겼다고 말한다(회차 줄 대신)
  current=status({receivedAt:new Date(NOW-40*60000).toISOString()});await f.run('collectedLoad()');
  runs=f.run("collectedRuns('contest')");
  assert.equal(runs,'<p class="cl-runs is-stale"><span class="cl-runs-label">수집 상태</span><span class="cl-run is-bad">수집 서버 소식이 끊겼어요. 마지막 소식은 40분 전에 왔어요.</span></p>');
  current=status({receivedAt:new Date(NOW-29*60000).toISOString()});await f.run('collectedLoad()');
  assert.equal(f.run("collectedRuns('contest')").includes('끊겼어요'),false,'29 minutes is still fresh');
  // 방금 받은 판은 「0분 전에」가 아니라 「방금」이다
  assert.equal(f.run(`collectedAgoAt(${JSON.stringify(new Date(NOW).toISOString())})`),'방금');
  assert.equal(f.run(`collectedAgoAt(${JSON.stringify(new Date(NOW-3*60000).toISOString())})`),'3분 전에');
  assert.equal(f.run(`collectedAgoAt('')`),'');
  // 수집 서버가 맡지 않은 칸(PC가 올리는 디자인)에는 수집 상태 줄이 없다
  assert.equal(f.run("collectedRuns('design')"),'');
  current=null;await f.run('collectedLoad()');
  assert.equal(f.run("collectedRuns('contest')"),'');
});

test('the pushing connection cannot pick, an empty board says who fills it, and a stale PC board says so',async()=>{
  const locked=fixture({api:async path=>path==='/api/collected'?summary():view([item()],{canDecide:false})});locked.run("collected.section='opensource'");await locked.run('collectedLoad()');
  assert.match(locked.run('collectedBody()'),/자동화 연결이라 고를 수 없어요/);
  const empty=fixture({api:async path=>path==='/api/collected'?summary():contestView([],{ready:false})});await empty.run('collectedLoad()');
  assert.match(empty.run('collectedBody()'),/아직 받은 판이 없어요.*수집 서버가 정해진 때에 모아 이 칸에 올려요/s);
  const pcEmpty=fixture({api:async path=>path==='/api/collected'?summary():view([],{ready:false,section:'design'})});pcEmpty.run("collected.section='design'");await pcEmpty.run('collectedLoad()');
  assert.match(pcEmpty.run('collectedBody()'),/PC가 사흘마다 모아 이 칸에 올려요/);
  const nothing=fixture({api:async path=>path==='/api/collected'?summary():contestView([])});await nothing.run('collectedLoad()');
  assert.match(nothing.run('collectedBody()'),/이번 판에 들어온 카드가 없어요./);
  const old=fixture({api:async path=>path==='/api/collected'?summary():view([item()],{receivedAt:new Date(Date.now()-5*86400000).toISOString()})});old.run("collected.section='opensource'");await old.run('collectedLoad()');
  assert.match(old.run('collectedBody()'),/나흘 넘게 새 판이 오지 않았어요/);
});

test('switching sections reads that section, and a failed first read offers a retry',async()=>{
  const f=fixture();await f.run('collectedLoad()');
  f.click({clAction:'section',clSection:'opensource'});await tick();await tick();
  assert.equal(f.calls.at(-1)[0],'/api/collected/opensource');
  assert.equal(f.run('collected.section'),'opensource');
  f.click({clAction:'section',clSection:'nope'});assert.equal(f.run('collected.section'),'contest','an unknown section falls back to the first');
  const failed=fixture({api:async()=>{throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});}});
  await failed.run('collectedLoad()');
  assert.match(failed.run('collectedBody()'),/role="alert"><p>서버가 답하지 않아요<\/p><button type="button" class="btn small" data-cl-action="refresh"/);
});

test('text is escaped and non-http links are never drawn',async()=>{
  const evil=item({title:'<img src=x onerror=alert(1)>',url:'javascript:alert(1)',facts:[{label:'<b>',value:'"><script>x</script>',source:'javascript:3',check:'확인됨'}],readme:{quote:'<i>',url:'javascript:2',matched:false},
    summary:'<u>요약</u>',foundBy:['<s>'],screen:{status:'pass',reason:'<em>',by:'<q>',at:'2026-12-02T05:00:00.000Z'},group:{count:2,others:[{url:'javascript:4',source:'<big>'}]}});
  const f=fixture({api:async path=>path==='/api/collected'?summary():view([evil])});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  for(const bad of ['<img src=x','<script>','<b>','<i>','<u>','<s>','<em>','<q>','<big>','javascript:'])assert.equal(body.includes(bad),false,bad);
  assert.match(body,/README에서 찾지 못함/);
});

test('opening a note focuses its input, closing returns to the open button, and the note being typed survives a save that repaints or fails (카본 collected-screen A2 · A4)',async()=>{
  let fail=true;
  const s=server([item(decision('보류'))],{fail:()=>fail});
  const f=fixture({api:s.api});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');f.run("collected.view='decided'");
  f.click({clAction:'note-open',clId:'gh:a/one'});
  assert.equal(f.run('collected.focus'),'note-input:gh:a/one');
  let body=f.run('collectedBody()');
  assert.match(body,/<input id="cl-note-gh:a\/one" name="note" maxlength="300" data-cl-key="note-input:gh:a\/one"/);
  assert.match(body,/data-cl-action="note-close"[^>]*data-cl-key="note-close:gh:a\/one"/);
  // 입력한 글은 다시 그려도 남는다
  f.run(`collected.drafts.set('opensource:gh:a/one','라이선스 확인 필요')`);
  assert.match(f.run('collectedBody()'),/value="라이선스 확인 필요"/);
  // 저장이 실패해도 쓴 글과 편집이 남는다
  f.submit('gh:a/one','라이선스 확인 필요 ');await settle();
  assert.equal(f.notices.at(-1),'잠시 뒤 다시 해 주세요');
  body=f.run('collectedBody()');
  assert.match(body,/<form class="cl-note-form"/);assert.match(body,/value="라이선스 확인 필요"/);
  // 저장되면 편집을 닫고 메모를 보인다
  fail=false;f.submit('gh:a/one','라이선스 확인 필요');await settle();
  body=f.run('collectedBody()');
  assert.equal(body.includes('<form class="cl-note-form"'),false);assert.match(body,/<p class="cl-note"><span>메모<\/span> 라이선스 확인 필요<\/p>/);
  assert.equal(f.run("collected.drafts.has('opensource:gh:a/one')"),false);
  f.click({clAction:'note-open',clId:'gh:a/one'});f.click({clAction:'note-close',clId:'gh:a/one'});
  assert.equal(f.run('collected.focus'),'note:gh:a/one');
});

test('a failed refresh on a section without a board shows the error there, and switching sections drops the old error (카본 collected-screen A3)',async()=>{
  let fail=false;
  const f=fixture({api:async path=>{if(fail)throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});return path==='/api/collected'?summary():contestView([],{ready:false});}});
  await f.run('collectedLoad()');
  fail=true;await f.run('collectedLoad()');
  assert.match(f.run('collectedBody()'),/<div class="cl-inline-error" role="alert">서버가 답하지 않아요<\/div><div class="cl-toolbar">[\s\S]*<div class="cl-state"><p><b>아직 받은 판이 없어요/);
  fail=false;f.click({clAction:'section',clSection:'opensource'});
  assert.equal(f.run('collected.error'),'');
});

test('one reviewer still reads as a sentence, and the cost shows only its value (Fable collected-screen F3 · F4)',async()=>{
  const f=fixture({api:async path=>path==='/api/collected'?summary():view([item({reviewers:['SOL']})])});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.ok(body.includes('가져올 것 <span class="cl-who">SOL 혼자 고름</span>'));
  assert.ok(body.includes('<dt>드는 일</dt><dd>적음</dd>'));
});

test('opening the page while the menu count reads only the summary still loads the section once that read ends (Fable collected-screen F1)',async()=>{
  let release;const held=new Promise(done=>{release=done;});
  const f=fixture({tab:'home',api:async path=>{if(path==='/api/collected'){await held;return summary();}return contestView([],{ready:false});}});
  f.run('collectedBadge()');await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/collected']);
  f.run("state.tab='collected'");f.run('collectedPage()');await tick();
  release();await tick();await tick();await tick();await tick();
  assert.equal(f.calls.some(c=>c[0]==='/api/collected/contest'),true);
  assert.match(f.run('collectedBody()'),/아직 받은 판이 없어요/);
});

test('only a note editor visible in this section and view holds the minute refresh, and rows gone from the board drop their editors and open reasons (Fable collected-screen F5)',async()=>{
  let rows=[item(),item({id:'gh:a/two',title:'two'})];
  const f=fixture({api:async path=>path==='/api/collected'?summary():view(rows)});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'note-open',clId:'gh:a/two'});
  assert.equal(f.run('collectedNotesOpen()'),true);
  // 다른 칸으로 옮기면 그 메모 칸은 주기 읽기를 붙잡지 않는다
  f.run("collected.section='design'");assert.equal(f.run('collectedNotesOpen()'),false);
  f.run("collected.section='opensource'");
  // 보기를 바꿔 그 줄이 가려져도 붙잡지 않는다
  f.run("collected.view='decided'");assert.equal(f.run('collectedNotesOpen()'),false);
  f.run("collected.view='new'");
  // 다음 판에서 그 줄이 빠지면 메모 칸 · 초안 · 열어 둔 까닭 줄을 지운다
  f.run("collected.drafts.set('opensource:gh:a/two','쓰던 글')");f.run("collected.skipping.add('opensource:gh:a/two')");
  f.run("collected.stash.set('opensource:gh:a/two',{open:true,draft:'맡긴 글'})");
  rows=[item()];await f.run('collectedLoad({quiet:true})');
  assert.equal(f.run("collected.notes.has('opensource:gh:a/two')"),false);
  assert.equal(f.run("collected.drafts.has('opensource:gh:a/two')"),false);
  assert.equal(f.run("collected.skipping.has('opensource:gh:a/two')"),false);
  assert.equal(f.run("collected.stash.has('opensource:gh:a/two')"),false);
});

test('a memo being written survives opening and closing the 「안 씀」 reasons, and only a saved 「안 씀」 lets it go (Fable collected-v2-screen F2)',async()=>{
  const s=server([item({decision:{status:'보류',note:'먼저 남긴 메모',decidedAt:'2026-12-02T01:00:00.000Z'}})]);
  const f=fixture({api:s.api});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'view',clView:'decided'});
  f.click({clAction:'note-open',clId:'gh:a/one'});
  f.run("collected.drafts.set('opensource:gh:a/one','쓰던 글')");
  // 안 씀을 열면 메모 칸은 잠시 비켜 있고, 한 번 더 눌러 닫으면 쓰던 글이 그대로 돌아온다
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  let body=f.run('collectedBody()');
  assert.equal(body.includes('<form class="cl-note-form"'),false);
  assert.match(body,/아직 남기지 않았어요. 이유를 골라 주세요/);
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  body=f.run('collectedBody()');
  assert.match(body,/<form class="cl-note-form"/);assert.match(body,/value="쓰던 글"/);
  // 이미 고른 「보류」를 눌러 닫아도 돌아온다
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'보류'});
  assert.match(f.run('collectedBody()'),/value="쓰던 글"/);
  assert.deepEqual(f.posted(),[],'nothing is sent while only opening and closing');
  // 까닭을 골라 「안 씀」이 남으면 맡겨 둔 글은 버린다
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  f.click({clAction:'reason',clId:'gh:a/one',clReason:'이 주제 빼기'});await settle();
  assert.deepEqual(f.posted().map(c=>c[1]),[{id:'gh:a/one',status:'안 씀',note:'이 주제 빼기'}]);
  assert.equal(f.run("collected.stash.has('opensource:gh:a/one')"),false);
  assert.equal(f.run("collected.drafts.has('opensource:gh:a/one')"),false);
});

test('clearing the judgment while the 「안 씀」 reasons are open lets the stashed memo go, and a new admin never gets the old one (Fable collected-v2-screen FA1 · FA2)',async()=>{
  const s=server([item({decision:{status:'보류',note:'',decidedAt:'2026-12-02T01:00:00.000Z'}})]);
  const f=fixture({api:s.api});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'view',clView:'decided'});
  f.click({clAction:'note-open',clId:'gh:a/one'});f.run("collected.drafts.set('opensource:gh:a/one','쓰던 글')");
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  assert.equal(f.run("collected.stash.has('opensource:gh:a/one')"),true);
  f.click({clAction:'clear',clId:'gh:a/one'});await settle();
  assert.equal(f.posted().length,1);
  assert.equal(f.run("collected.stash.has('opensource:gh:a/one')"),false,'clearing lets the stashed memo go');
  // 판단이 없는 카드에서 안 씀을 열었다 닫아도 옛 메모 칸이 되살아나지 않는다
  f.click({clAction:'view',clView:'new'});
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});
  assert.equal(f.run('collectedBody()').includes('<form class="cl-note-form"'),false);
  assert.equal(f.run('collectedNotesOpen()'),false);
  // 같은 창에서 사용자가 바뀌면 맡긴 메모도 비운다
  f.run("collected.stash.set('opensource:gh:a/one',{open:true,draft:'앞 사람 글'})");
  f.run("state.user={id:'u2',role:'admin'}");f.run('collectedIdentity()');
  assert.equal(f.run('collected.stash.size'),0);
});

test('the reviewers beside 「가져올 것」 use the same tool names as the rest of the page (Fable collected-v2-screen F3)',async()=>{
  const f=fixture({api:async path=>path==='/api/collected'?summary():view([item({reviewers:['gpt','claude']}),item({id:'gh:a/two',title:'two',reviewers:['grok']})])});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.ok(body.includes('가져올 것 <span class="cl-who">GPT, Claude 함께 고름</span>'),body);
  assert.ok(body.includes('가져올 것 <span class="cl-who">그록 혼자 고름</span>'),body);
});

// 공모 지도(2026-12-07)
const mapPick=(over={})=>({id:'pick:a',name:'AI 영상 공모',fullName:'2027 AI 영상 공모전',track:'AI 영상',deadline:kstDay(3),deadlineText:'12월 20일 마감',url:'https://pick.example.test/a',
  score:91,reasons:['무료 도구로 가능'],summary:'1분 AI 영상을 받아요.',prizeManwon:1000,awardCount:12,participationReward:false,eligibility:'됨',urgent:true,...over});
const mapOpen=(over={})=>({id:'open:a',name:'열린 AI 영상',fullName:'열린 AI 영상 공모',track:'AI 영상',deadline:'',deadlineText:'상시',url:'https://open.example.test/a',unverified:false,
  eligibility:'됨',foundBy:['gpt'],score:80,recommended:true,urgent:false,reasons:['상금이 큼'],basis:'',paidToolRequired:false,onsiteRequired:false,prizeManwon:null,awardCount:null,
  participationReward:false,entryLimit:null,...over});
const mapBoard=(over={})=>({id:'b:a',name:'준비하는 공모',fullName:'준비하는 공모',stage:'준비 중',kind:'영상',aiVideo:true,deadline:'2026-12-20 18:00',owner:'유호',result:null,next:{date:'2026-12-10',text:'편집본 확인'},...over});
const contestMapReply=(over={})=>({ready:true,generatedAt:'2026-12-02T05:00:00.000Z',receivedAt:new Date().toISOString(),map:{version:1,generatedAt:'2026-12-02T05:00:00.000Z',asOf:'12월 2일 14시 기준',today:'2026-12-02',
  summary:{prep:1,wait:1,win:1,end:2,overdue:1,open:4,aiVideo:2,shift:1,recommended:2},topPicks:[mapPick()],
  board:[mapBoard(),mapBoard({id:'b:w',name:'기다리는 공모',stage:'결과 기다림',next:null,result:{date:'2027-01-05',text:'1월 발표'}}),mapBoard({id:'b:s',name:'뽑힌 공모',stage:'선정'}),mapBoard({id:'b:x',name:'떨어진 공모',stage:'안 됨'})],
  open:[mapOpen(),mapOpen({id:'open:s',name:'SHIFT 기획',track:'SHIFT · AI',recommended:true,awardCount:5,participationReward:true}),
    mapOpen({id:'open:u',name:'마감 임박 영상',track:'AI 영상',recommended:false,urgent:true}),
    mapOpen({id:'open:p',name:'유료 도구 공모',track:'영상',recommended:false,paidToolRequired:true,paidToolQuote:'유료 요금제 필수',onsiteRequired:true,eligibility:'확인 필요',unverified:true,prizeManwon:300}),
    mapOpen({id:'open:o',name:'기타 공모전',track:'기타 공모',recommended:false})],...over}});
const mapApi=(reply=contestMapReply)=>async path=>path==='/api/collected'?summary():path==='/api/collected/contest-map'?reply():contestView([contest()]);
const mapNames=body=>[...body.matchAll(/<li class="cl-map-row">[\s\S]*?<span class="cl-map-name"[^>]*>([^<]+)<\/span>/g)].map(m=>m[1]);

test('the 「공모 지도」 view shows only in the contest section, and the default view stays 「새로 들어옴」',async()=>{
  const f=fixture({api:mapApi()});
  await f.run('collectedLoad()');
  assert.equal(f.run('collected.view'),'new');
  let body=f.run('collectedBody()');
  assert.match(body,/data-cl-action="view" data-cl-view="map" data-cl-key="view:map" aria-pressed="false">공모 지도<\/button>/);
  assert.equal(f.calls.some(c=>c[0]==='/api/collected/contest-map'),false,'the map is not read before it is opened');
  for(const section of ['content','info','opensource']){
    const other=fixture({api:async path=>path==='/api/collected'?summary():view([item()],{section})});
    other.run(`collected.section='${section}'`);await other.run('collectedLoad()');
    assert.equal(other.run('collectedBody()').includes('공모 지도'),false,section);
    other.click({clAction:'view',clView:'map'});assert.equal(other.run('collected.view'),'new','the map view cannot be opened outside the contest section');
  }
  // 칸 판이 아직 없어도 지도 단추는 있고, 판이 있을 때와 같은 자리(안내 위)에 선다
  const empty=fixture({api:async path=>path==='/api/collected'?summary():contestView([],{ready:false})});await empty.run('collectedLoad()');
  assert.match(empty.run('collectedBody()'),/data-cl-view="map"[\s\S]*아직 받은 판이 없어요/);
});

test('opening 「공모 지도」 reads the map and draws picks, progress and open contests; refresh reads the map again',async()=>{
  const f=fixture({api:mapApi()});
  await f.run('collectedLoad()');
  f.click({clAction:'view',clView:'map'});await settle();
  assert.ok(f.calls.some(c=>c[0]==='/api/collected/contest-map'));
  assert.equal(f.run('collected.view'),'map');
  const body=f.run('collectedBody()');
  assert.match(body,/data-cl-view="map"[^>]*aria-pressed="true">공모 지도/);
  assert.match(body,/<h2 id="cl-map-picks">지금 할 만한 공모 추천<\/h2><span class="cl-map-asof">12월 2일 14시 기준<\/span>/);
  assert.match(body,/무료 또는 보유 도구로 바로 도전할 수 있는 공고 중 점수가 높은 순으로 추렸습니다./);
  assert.match(body,/<h2 id="cl-map-progress">진행 현황<\/h2>/);
  assert.match(body,/<h2 id="cl-map-open">낼 수 있는 공모<\/h2>/);
  for(const label of ['준비 중','결과 기다림','선정','끝남','결과 확인 필요'])assert.match(body,new RegExp(`<dt>${label}</dt><dd>\\d+</dd>`),label);
  assert.match(body,/<span class="cl-map-badge is-strong">추천 91<\/span><span class="cl-map-badge is-warn">마감 임박<\/span><span class="cl-map-badge is-accent">AI 영상<\/span>/);
  assert.match(body,/총상금 1,000만 원/);assert.match(body,/수상 12편/);
  assert.match(body,/<a class="cl-link " href="https:\/\/pick.example.test\/a" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">원문 열기/);
  assert.match(body,/<span class="cl-map-name" title="2027 AI 영상 공모전">AI 영상 공모<\/span>/);
  // 준비 중 · 선정은 바로, 결과 기다림은 접어 둔다. 안 됨은 그리지 않는다
  assert.match(body,/<h3>준비 중 <span class="cl-filter-count">1<\/span><\/h3>[\s\S]*준비하는 공모[\s\S]*편집본 확인/);
  assert.match(body,/<h3>선정 <span class="cl-filter-count">1<\/span><\/h3>[\s\S]*뽑힌 공모/);
  assert.match(body,/<details class="cl-map-group cl-map-fold"><summary><h3>결과 기다림 <span class="cl-filter-count">1<\/span><\/h3><\/summary>[\s\S]*기다리는 공모[\s\S]*1월 발표/);
  assert.equal(body.includes('떨어진 공모'),false);
  assert.match(f.run('collectedFresh()'),/받은 지도/);
  const before=f.calls.filter(c=>c[0]==='/api/collected/contest-map').length;
  f.click({clAction:'refresh'});await settle();
  assert.equal(f.calls.filter(c=>c[0]==='/api/collected/contest-map').length,before+1,'refresh reads the map too');
  // 다른 칸으로 가면 새로 들어옴으로 돌아가고 지도는 읽지 않는다
  f.click({clAction:'section',clSection:'info'});await settle();
  assert.equal(f.run('collected.view'),'new');
  assert.equal(f.calls.filter(c=>c[0]==='/api/collected/contest-map').length,before+1);
});

test('the map says when nothing has been uploaded yet, when there is nothing to pick, and when the read fails',async()=>{
  const none=fixture({api:mapApi(()=>({ready:false,generatedAt:null,receivedAt:null,map:null}))});
  await none.run('collectedLoad()');none.click({clAction:'view',clView:'map'});await settle();
  const empty=none.run('collectedBody()');
  assert.match(empty,/아직 올라온 공모 지도가 없습니다./);assert.match(empty,/자동화 서버가 하루 세 번 공모 지도를 올리면 여기에 바로 표시됩니다./);
  const quiet=fixture({api:mapApi(()=>{const reply=contestMapReply();reply.map.topPicks=[];reply.map.open=[];return reply;})});
  await quiet.run('collectedLoad()');quiet.click({clAction:'view',clView:'map'});await settle();
  const body=quiet.run('collectedBody()');
  assert.match(body,/지금 바로 추천할 만한 공고가 없습니다./);assert.match(body,/조건에 맞는 열린 공모가 없습니다./);
  const failed=fixture({api:mapApi(()=>{throw Object.assign(new Error('지도를 읽지 못했어요'),{status:500});})});
  await failed.run('collectedLoad()');failed.click({clAction:'view',clView:'map'});await settle();
  assert.match(failed.run('collectedBody()'),/class="cl-state is-error" role="alert"><p>지도를 읽지 못했어요<\/p>/);
  assert.equal(failed.run('collected.error'),'','a failed map read does not break the section');
});

test('the open list filters by 추천과 임박, AI 영상, SYNK SHIFT and 전체, and shows paid, onsite, eligibility, award and reward badges',async()=>{
  const f=fixture({api:mapApi()});
  await f.run('collectedLoad()');f.click({clAction:'view',clView:'map'});await settle();
  assert.equal(f.run('collected.mapFilter'),'rec');
  let body=f.run('collectedBody()');
  for(const [id,label,count] of [['rec','추천과 임박',3],['ai','AI 영상',2],['shift','SYNK SHIFT',1],['all','전체',5]])
    assert.match(body,new RegExp(`data-cl-action="map-filter" data-cl-filter="${id}"[^>]*aria-pressed="${id==='rec'}">${label}<span class="cl-filter-count">${count}</span>`),id);
  assert.deepEqual(mapNames(body),['열린 AI 영상','SHIFT 기획','마감 임박 영상']);
  assert.match(body,/수상 5편/);assert.match(body,/참가 전원 보상/);
  f.click({clAction:'map-filter',clFilter:'ai'});body=f.run('collectedBody()');
  assert.deepEqual(mapNames(body),['열린 AI 영상','마감 임박 영상']);assert.equal(f.run('collected.focus'),'map-filter:ai');
  f.click({clAction:'map-filter',clFilter:'shift'});body=f.run('collectedBody()');
  assert.deepEqual(mapNames(body),['SHIFT 기획']);
  assert.match(body,/<span class="cl-map-badge is-accent">SYNK SHIFT<\/span>/);
  f.click({clAction:'map-filter',clFilter:'all'});body=f.run('collectedBody()');
  assert.deepEqual(mapNames(body),['열린 AI 영상','SHIFT 기획','마감 임박 영상','유료 도구 공모','기타 공모전']);
  assert.match(body,/<span class="cl-map-badge is-danger" title="유료 요금제 필수">유료 결제 필수<\/span>/);
  for(const badge of ['현장 참석','자격 확인 필요','AI 확인 필요','원문 확인 전','총상금 300만 원','기타 공모'])assert.ok(body.includes(`>${badge}</span>`),badge);
  f.click({clAction:'map-filter',clFilter:'nope'});assert.equal(f.run('collected.mapFilter'),'rec');
});

test('contest cards do not repeat the track in the summary and show SYNK SHIFT in score reasons (2026-12-15)',async()=>{
  const shift=mapPick({id:'pick:s',name:'SHIFT 기획 공모',track:'SHIFT · AI',summary:'SHIFT · AI · 총상금 300만 원 · 수상 5편 · D-9',reasons:['SHIFT 커리어 +20','자격 됨 +15']});
  const video=mapPick({summary:'AI 영상 · 총상금 750만 원 · D-5'}),bare=mapPick({id:'pick:b',name:'트랙만 있는 요약',summary:'AI 영상'}),other=mapPick({id:'pick:o',name:'다른 요약',summary:'AI 영상 공모 안내'});
  const f=fixture({api:mapApi(()=>contestMapReply({topPicks:[shift,video,bare,other]}))});
  await f.run('collectedLoad()');f.click({clAction:'view',clView:'map'});await settle();
  const body=f.run('collectedBody()');
  assert.ok(body.includes('<p class="cl-map-summary">총상금 300만 원 · 수상 5편 · D-9</p>'),'the SHIFT summary drops the track that the badge already shows');
  assert.ok(body.includes('<p class="cl-map-summary">총상금 750만 원 · D-5</p>'),'the AI video summary drops it the same way');
  assert.ok(body.includes('<p class="cl-map-summary">AI 영상 공모 안내</p>'),'a summary that only starts with the same letters is kept whole');
  assert.equal((body.match(/<p class="cl-map-summary">/g)||[]).length,3,'a summary that is only the track is not drawn');
  assert.ok(body.includes('<li>SYNK SHIFT 커리어 +20</li>')&&body.includes('<li>자격 됨 +15</li>'));
  assert.ok(!body.includes('SHIFT · AI')&&!body.includes('<li>SHIFT 커리어'),'the old track name is not shown on the map');
});

test('map text is escaped and unsafe links are not drawn',async()=>{
  const evil='<img src=x onerror=alert(1)>';
  const reply=()=>contestMapReply({asOf:'<b>기준</b>',topPicks:[mapPick({name:evil,fullName:'"><script>x</script>',summary:'<u>요약</u>',reasons:['<i>까닭</i>'],deadlineText:'<s>마감</s>',url:'javascript:alert(1)'})],
    board:[mapBoard({name:'<em>판</em>',owner:'<q>사람</q>',next:{date:'',text:'<big>다음</big>'}}),mapBoard({id:'b:w',stage:'결과 기다림',kind:'<small>종류</small>',next:null,result:{date:'',text:'<mark>결과</mark>'}})],
    open:[mapOpen({name:'<code>열린</code>',deadlineChanged:'<del>바뀜</del>',paidToolQuote:'"><a>',paidToolRequired:true,url:'data:text/html,x'})]});
  const f=fixture({api:mapApi(reply)});
  await f.run('collectedLoad()');f.click({clAction:'view',clView:'map'});await settle();
  const body=f.run('collectedBody()');
  for(const bad of ['<img src=x','<script>','<b>기준','<u>','<i>까닭','<s>','<em>','<q>','<big>','<small>','<mark>','<code>','<del>','"><a>','javascript:','data:text'])assert.equal(body.includes(bad),false,bad);
  assert.ok(body.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(body.includes('원문 열기'),false,'unsafe links get no button');
});

test('contest map sorts topPicks by score, hides past deadlines, keeps board note/date paired, and survives tab switch or section error (GPT GA2·GA3·GA5·GA6·GA8 · 카본 A1·A2)',async()=>{
  // 1) 점수 내림차순 상위 5건 + 마감 지난 공고 제외 + board next/result 날짜·글 혼합 방지
  const reply=()=>contestMapReply({
    topPicks:[
      mapPick({id:'p1',name:'70점 공모',score:70,deadline:kstDay(3)}),
      mapPick({id:'p2',name:'72점 공모',score:72,deadline:kstDay(3)}),
      mapPick({id:'p3',name:'74점 공모',score:74,deadline:kstDay(3)}),
      mapPick({id:'p4',name:'76점 공모',score:76,deadline:kstDay(3)}),
      mapPick({id:'p5',name:'78점 공모',score:78,deadline:kstDay(3)}),
      mapPick({id:'p6',name:'95점 공모',score:95,deadline:kstDay(3),eligibility:'제한 없음'}),
      mapPick({id:'p-old',name:'어제 마감 추천',score:99,deadline:kstDay(-1)}),
    ],
    board:[mapBoard({id:'b:pair',name:'짝 맞춤 공모',next:{date:'',text:'편집본 확인'},result:{date:'2026-12-21',text:'12월 발표'}})],
    open:[mapOpen({id:'o:ok',name:'오늘 마감',deadline:kstDay(0)}),mapOpen({id:'o:past',name:'어제 마감',deadline:kstDay(-1)})],
  });
  const f=fixture({api:mapApi(reply)});
  await f.run('collectedLoad()');f.click({clAction:'view',clView:'map'});await settle();
  const body=f.run('collectedBody()');
  assert.ok(body.includes('95점 공모')&&!body.includes('70점 공모'),'topPicks are sorted by descending score before slicing 5');
  assert.match(body,/<span class="cl-map-badge is-muted">제한 없음<\/span>/,'free-form eligibility text on topPicks is shown verbatim instead of turning into 자격 확인 필요');
  assert.ok(!body.includes('어제 마감 추천')&&!body.includes('어제 마감')&&body.includes('오늘 마감'),'past-deadline items are hidden');
  assert.match(body,/짝 맞춤 공모[\s\S]*<p class="cl-map-note">편집본 확인<\/p>/,'board note does not borrow result.date when next.date is empty');
  assert.equal(body.includes('12월 21일'),false);

  // 2) 첫 지도 로딩 중 같은 칸 안 왕복은 중복 요청하지 않고, 다른 칸 갔다 돌아오면 새 지도 요청을 보낸다(GA2 · r2 GA3)
  let resolveSlowMap,mapCalls=0;
  const slow=fixture({api:async path=>{
    if(path==='/api/collected')return summary();
    if(path==='/api/collected/contest-map'){
      mapCalls++;
      if(mapCalls===1)return new Promise(r=>{resolveSlowMap=r;});
      return contestMapReply();
    }
    return contestView([contest()]);
  }});
  await slow.run('collectedLoad()');
  slow.click({clAction:'view',clView:'map'});
  slow.click({clAction:'view',clView:'new'});
  slow.click({clAction:'view',clView:'map'});
  assert.equal(mapCalls,1,'toggling views inside the same contest section reuses the in-flight map fetch');
  slow.click({clAction:'section',clSection:'info'});
  slow.click({clAction:'section',clSection:'contest'});
  slow.click({clAction:'view',clView:'map'});
  await settle();
  assert.equal(mapCalls,2,'returning to map after switching sections issues a fresh map fetch');
  assert.match(slow.run('collectedBody()'),/지금 할 만한 공모 추천/);
  resolveSlowMap?.(contestMapReply());await settle();

  // 3) 칸 API가 먼저 실패해도 지도 응답을 기다리지 않고 오류를 바로 보이고, 뒤늦게 성공한 지도 응답도 살려 그린다(GA8 · r2 GA2)
  let failSection=false,resolveDelayedMap;
  const partial=fixture({api:async path=>{
    if(path==='/api/collected')return summary();
    if(path==='/api/collected/contest-map')return new Promise(r=>{resolveDelayedMap=r;});
    if(failSection)throw Object.assign(new Error('칸 오류'),{status:500});
    return contestView([contest()]);
  }});
  await partial.run('collectedLoad()');
  failSection=true;
  partial.click({clAction:'view',clView:'map'});await settle();
  assert.equal(partial.run('collected.error'),'칸 오류','section error is recorded immediately without waiting for slow map fetch');
  resolveDelayedMap(contestMapReply());await settle();
  assert.match(partial.run('collectedBody()'),/지금 할 만한 공모 추천/);
});

// ───── 솔리오 디자인부 공동 템플릿(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md 6절 · 8.1절 · 12.1절 2항) ─────
const DESIGN_COPY={summary:(p,n)=>`솔리오 디자인부에 ${p}개 제공 중, 상단 고정 ${n}개`,views:['공동 제공 중','고정됨','초안','삭제됨'],add:'템플릿 직접 추가',
  publishOff:'공동 제공 켜기',publishOn:'제공 중',pinOff:'상단 고정',pinOn:'고정 해제',edit:'설계도 다듬기',remove:'삭제',
  removeConfirm:'솔리오 디자인부 제공에서 빼고 다음 수집에도 올리지 않습니다.',restore:'초안으로 되살리기',purge:'완전 비우기',unblock:'차단 목록에서 비우기',
  missing:'공동 제공을 켜려면 템플릿 이름, 한 줄 설명, 사이트 성격, 레이아웃 유형, 섹션 흐름 3개 이상, 제목 글자 위계, 가져올 점과 피할 점을 먼저 채워 주세요.',
  conflict:'다른 화면에서 먼저 바뀌었습니다. 최신 내용을 다시 불러온 뒤 저장해 주세요.',
  tooBig:'제공 중인 템플릿 전체 용량이 한도를 넘었습니다. 쓰지 않는 템플릿을 내리거나 설명을 줄여 주세요.'};
const designRow=(id,over={})=>({id,title:'Garcy Studio',url:`https://www.awwwards.com/sites/${id.split(':')[1]}`,source:'Awwwards 오늘의 사이트',collectedAt:'2026-12-05',firstSeenAt:'2026-12-05',
  facts:[{label:'제목 글꼴',value:'Inter 72px'},{label:'본문 글꼴',value:'Inter 16px'},{label:'가운데 바탕',value:'rgb(250, 249, 246)'},{label:'단추 모서리',value:'0px'},{label:'태그',value:'Dark, Minimal'}],
  readme:null,take:{where:'랜딩 첫 화면',how:'큰 제목 하나만 세운다',gain:'시선이 모인다',cost:'적음',risk:'긴 등장 애니메이션'},reviewers:['SOL'],localPath:'',decision:null,curation:null,deleted:false,...over});
const fullBlueprint=()=>({layoutArchetype:'editorial-showcase',sectionFlow:['큰 제목','대표 작업','문의'],visualSystem:{surfaceTone:'light',density:'airy',radiusStyle:'sharp'},
  typography:{heroScale:'큰 제목 강조',bodyReadability:'',hierarchyNote:''},designRules:{adopt:['제목 하나'],avoid:['긴 애니메이션']}});
const tpl=(id,over={})=>({version:1,id,sourceId:null,status:'draft',pinned:false,pinOrder:null,targets:['homepage'],title:'템플릿 '+id,summary:'한 줄 설명',siteTypes:['brand'],moodTags:[],
  blueprint:fullBlueprint(),provenance:{origin:'SYNK 큐레이션',collectedAt:'2026-12-08'},adminNote:'',revision:5,createdAt:'2026-12-08T05:00:00.000Z',updatedAt:'2026-12-08T05:00:00.000Z',
  publishedAt:null,deletedAt:null,deletedReason:'',...over});
const dsrc=(sourceId,over={})=>({sourceId,templateId:null,active:true,revision:21,deletedAt:'2026-12-07T05:00:00.000Z',reason:'',preview:{title:'차단 '+sourceId,source:'Awwwards',url:'https://www.awwwards.com/sites/x',collectedAt:'2026-12-01'},...over});
const ledger=(items=[],deletedSources=[],meta={})=>({items,deletedSources,canManage:true,
  meta:{nextSeq:40,exclusionsSeq:7,catalogRevision:3,publishedCount:items.filter(i=>i.status==='published').length,pinnedCount:items.filter(i=>i.status==='published'&&i.pinned).length,...meta}});
// 디자인 참고 칸 가짜 서버: 큐레이션 POST를 적어 두고, fail(action, body)이 오류를 주면 던진다
function designServer({rows=[designRow('awwwards:a')],curation=ledger(),fail=()=>null}={}){
  const posts=[];let cur=curation,boardRows=rows;
  return {posts,setCuration:c=>{cur=c;},setRows:r=>{boardRows=r;},api:async(path,body)=>{
    if(path==='/api/collected')return summary();
    if(path==='/api/collected/design')return view(boardRows,{section:'design',label:'디자인 참고'});
    if(path==='/api/collected/design/curation')return cur;
    if(path.startsWith('/api/collected/design/curation/')){
      const action=path.slice('/api/collected/design/curation/'.length);
      posts.push([action,JSON.parse(JSON.stringify(body))]);
      const error=fail(action,body);if(error)throw error;
      return {item:null,meta:cur.meta};
    }
    return view();
  }};
}
async function designPage(s){
  const f=fixture({api:s.api});
  f.run("collected.section='design'");await f.run('collectedLoad()');
  return f;
}
const tplIds=body=>[...body.matchAll(/data-cl-tpl="([^"]+)"/g)].map(m=>m[1]);
const deletedKeys=body=>[...body.matchAll(/data-cl-deleted="([^"]+)"/g)].map(m=>m[1]);
const apiError=(status,code,message='x')=>Object.assign(new Error(message),{status,code});

test('design: eight views, deleted rows hidden from the four collected views, summary line and add button, and the curation read only in design',async()=>{
  const rows=[designRow('awwwards:a'),designRow('awwwards:gone',{deleted:true,curation:{id:'tpl_gone000000000000',status:'deleted',pinned:false,pinOrder:null,revision:9,publishedAt:null}}),designRow('awwwards:dropped',{deleted:true})];
  const items=[tpl('tpl_live1',{status:'published',pinned:true,pinOrder:1,publishedAt:'2026-12-08T05:00:00.000Z'}),tpl('tpl_live2',{status:'published',publishedAt:'2026-12-07T05:00:00.000Z'})];
  const s=designServer({rows,curation:ledger(items)});
  const f=await designPage(s);
  assert.ok(f.calls.some(c=>c[0]==='/api/collected/design/curation'),'design reads its curation ledger');
  const body=f.run('collectedBody()');
  assert.deepEqual(ids(body),['awwwards:a'],'deleted rows are not drawn in the collected views');
  assert.match(body,/data-cl-view="new"[^>]*>새로 들어옴<span class="cl-filter-count">1<\/span>/,'deleted rows are not counted either');
  assert.deepEqual([...body.matchAll(/data-cl-action="view" data-cl-view="[a-z]+"[^>]*>([^<]+)/g)].map(m=>m[1]),['새로 들어옴','판단함','걸러짐','지남',...DESIGN_COPY.views]);
  assert.ok(body.includes(`<p class="cl-tpl-summary-line">${DESIGN_COPY.summary(2,1)}</p>`));
  assert.match(body,new RegExp(`data-cl-action="tpl-new"[^>]*>${DESIGN_COPY.add}</button>`));
  // 미등록 카드에는 제공 조작 줄이 판단 줄 아래에 붙는다
  assert.match(body,/솔리오 디자인부 제공<\/p>/);
  assert.match(body,new RegExp(`data-cl-action="tpl-publish"[^>]*>${DESIGN_COPY.publishOff}</button>`));
  assert.equal(/data-cl-action="tpl-publish"[^>]*aria-pressed/.test(body),false,'a button whose label changes carries no aria-pressed (Fable CA2 · CC2)');
  assert.equal(body.includes('data-cl-action="tpl-pin"'),false,'pinning is for published templates only');
  // 나머지 다섯 칸은 화면 · 요청 모두 그대로다
  for(const section of ['contest','content','info','benchmark','opensource']){
    const other=fixture();other.run(`collected.section='${section}'`);await other.run('collectedLoad()');
    assert.equal(other.calls.some(c=>c[0].includes('/design/')),false,section);
    const html=other.run('collectedBody()');
    for(const word of [...DESIGN_COPY.views,DESIGN_COPY.add,'솔리오 디자인부','cl-tpl'])assert.equal(html.includes(word),false,`${section}: ${word}`);
  }
});

test('design: 공동 제공 중 · 고정됨 · 초안 come straight from the ledger, so manual drafts, unpublished and restored templates are never orphaned',async()=>{
  const items=[tpl('tpl_cur_manual00001',{title:'수동 초안'}),tpl('tpl_unpub000000000',{sourceId:'awwwards:old',title:'내린 템플릿'}),
    tpl('tpl_restored0000000',{sourceId:'awwwards:month-old',title:'30일 지난 복원'}),
    tpl('tpl_live1',{status:'published',pinned:true,pinOrder:2,publishedAt:'2026-12-01T00:00:00.000Z'}),tpl('tpl_live2',{status:'published',pinned:true,pinOrder:1,publishedAt:'2026-12-02T00:00:00.000Z'}),
    tpl('tpl_live3',{status:'published',publishedAt:'2026-12-08T00:00:00.000Z'}),tpl('tpl_dead',{status:'deleted'})];
  const s=designServer({rows:[],curation:ledger(items)});
  const f=await designPage(s);
  f.click({clAction:'view',clView:'draft'});
  assert.deepEqual(tplIds(f.run('collectedBody()')).sort(),['tpl_cur_manual00001','tpl_restored0000000','tpl_unpub000000000']);
  f.click({clAction:'view',clView:'published'});
  assert.deepEqual(tplIds(f.run('collectedBody()')),['tpl_live2','tpl_live1','tpl_live3'],'pinned first by order, then the newest');
  f.click({clAction:'view',clView:'pinned'});
  const pinned=f.run('collectedBody()');
  assert.deepEqual(tplIds(pinned),['tpl_live2','tpl_live1']);
  assert.match(pinned,new RegExp(`data-cl-action="tpl-pin"[^>]*>${DESIGN_COPY.pinOn}</button>`));
  assert.match(pinned,new RegExp(`data-cl-action="tpl-publish"[^>]*>${DESIGN_COPY.publishOn}</button>`));
  assert.equal(/data-cl-action="tpl-(?:publish|pin)"[^>]*aria-pressed/.test(pinned),false,'no aria-pressed beside a changing label (Fable CA2 · CC2)');
  // 수집 판이 아직 없어도(30일이 지나 판에서 빠져도) 큐레이션 보기 단추는 있다
  f.click({clAction:'view',clView:'new'});
  assert.match(f.run('collectedBody()'),/data-cl-view="draft"[^>]*>초안<span class="cl-filter-count">3<\/span>/);
});

test('design: 삭제됨 merges deleted templates and active deleted sources by source key, keeps every manual delete, and uses one revision rule',async()=>{
  const items=[tpl('tpl_cur_manual00001',{status:'deleted',title:'수동 삭제 하나',revision:31}),tpl('tpl_cur_manual00002',{status:'deleted',title:'수동 삭제 둘',revision:32}),
    tpl('tpl_promoted000000',{status:'deleted',sourceId:'awwwards:p',title:'승격 삭제',revision:33}),tpl('tpl_draft',{title:'살아 있는 초안'})];
  const sources=[dsrc('awwwards:p',{templateId:'tpl_promoted000000',revision:34}),dsrc('awwwards:row',{revision:21}),dsrc('awwwards:purged',{revision:22}),dsrc('awwwards:off',{active:false})];
  const s=designServer({rows:[],curation:ledger(items,sources)});
  const f=await designPage(s);
  f.click({clAction:'view',clView:'deleted'});
  const body=f.run('collectedBody()');
  assert.deepEqual(deletedKeys(body).sort(),['src:awwwards:p','src:awwwards:purged','src:awwwards:row','tpl:tpl_cur_manual00001','tpl:tpl_cur_manual00002']);
  assert.match(body,/data-cl-view="deleted"[^>]*>삭제됨<span class="cl-filter-count">5<\/span>/);
  const card=key=>body.slice(body.indexOf(`data-cl-deleted="${key}"`)).split('</article>')[0];
  assert.ok(card('src:awwwards:p').includes('승격 삭제'),'the merged card shows the template');
  for(const key of ['tpl:tpl_cur_manual00001','src:awwwards:p'])assert.ok(card(key).includes(DESIGN_COPY.purge)&&!card(key).includes(DESIGN_COPY.unblock),key);
  for(const key of ['src:awwwards:row','src:awwwards:purged'])assert.ok(card(key).includes(DESIGN_COPY.unblock)&&!card(key).includes(DESIGN_COPY.purge),key);
  for(const key of deletedKeys(body))assert.ok(card(key).includes(DESIGN_COPY.restore),key);
  // 되살리기: 템플릿이 있으면 템플릿 번호(33, 차단 출처 34가 아님), 없으면 차단 출처 번호
  f.click({clAction:'tpl-restore',clTarget:'src:awwwards:p'});await settle();
  f.click({clAction:'tpl-restore',clTarget:'src:awwwards:row'});await settle();
  f.click({clAction:'tpl-purge',clTarget:'tpl:tpl_cur_manual00002'});f.click({clAction:'tpl-purge-yes',clTarget:'tpl:tpl_cur_manual00002'});await settle();
  f.click({clAction:'tpl-unblock',clTarget:'src:awwwards:purged'});f.click({clAction:'tpl-unblock-yes',clTarget:'src:awwwards:purged'});await settle();
  assert.deepEqual(s.posts,[['restore',{id:'tpl_promoted000000',expectedRevision:33}],['restore',{sourceId:'awwwards:row',expectedRevision:21}],
    ['purge',{id:'tpl_cur_manual00002',expectedRevision:32}],['purge-exclusions',{items:[{sourceId:'awwwards:purged',expectedRevision:22}]}]]);
  // 여러 건 골라 한 번에 차단 목록에서 비우기
  s.posts.length=0;
  assert.match(f.run('collectedBody()'),/data-cl-action="tpl-unblock-picked"[^>]*disabled>차단 목록에서 비우기<span class="cl-filter-count">0<\/span>/);
  f.click({clAction:'tpl-pick',clTarget:'src:awwwards:row'});f.click({clAction:'tpl-pick',clTarget:'src:awwwards:purged'});
  f.click({clAction:'tpl-pick',clTarget:'tpl:tpl_cur_manual00001'});
  assert.match(f.run('collectedBody()'),/data-cl-action="tpl-unblock-picked"[^>]*>차단 목록에서 비우기<span class="cl-filter-count">2<\/span>/);
  f.click({clAction:'tpl-unblock-picked'});f.click({clAction:'tpl-unblock-picked-yes'});await settle();
  assert.equal(s.posts.length,1);assert.equal(s.posts[0][0],'purge-exclusions');
  assert.deepEqual(s.posts[0][1].items.sort((a,b)=>a.sourceId.localeCompare(b.sourceId)),[{sourceId:'awwwards:purged',expectedRevision:22},{sourceId:'awwwards:row',expectedRevision:21}],'only unlinked picks go, each with its own revision');
  assert.equal(f.run('collected.design.picked.size'),0);
});

test('design: 공동 제공 켜기 on a row not yet registered opens the editor filled from what was collected, then saves with publish:true and never toggles',async()=>{
  const s=designServer();
  const f=await designPage(s);
  f.click({clAction:'tpl-publish',clTarget:'src:awwwards:a'});
  assert.equal(s.posts.length,0,'nothing is sent before the editor is confirmed');
  const editor=f.run('collected.design.editor');
  assert.deepEqual(JSON.parse(JSON.stringify({mode:editor.mode,sourceId:editor.sourceId,f:editor.fields})),{mode:'row',sourceId:'awwwards:a',f:{title:'Garcy Studio',summary:'랜딩 첫 화면',siteTypes:[],moodTags:'Dark, Minimal',
    layoutArchetype:'',sectionFlow:'',heroScale:'Inter 72px',bodyReadability:'Inter 16px',hierarchyNote:'',adopt:'큰 제목 하나만 세운다\n시선이 모인다',avoid:'긴 등장 애니메이션',
    surfaceTone:'light',density:'balanced',radiusStyle:'sharp',paletteSurface:'#FAF9F6',paletteInk:'',paletteAccent:'',adminNote:''}});
  assert.equal(f.run('collectedRefreshHeld()'),true,'an open editor holds the minute refresh');
  let modal=f.run('collectedDesignModal()');
  assert.match(modal,/role="dialog" aria-modal="true"/);assert.match(modal,/<h2 id="cl-tpl-editor-title">설계도 다듬기<\/h2>/);
  for(const label of ['템플릿 이름','한 줄 설명','사이트 성격','레이아웃 유형','섹션 흐름 3~8개','제목 글자 위계','가져올 점 1~4개','피할 점 1~4개',
    '분위기 태그','바탕 성향','밀도','모서리 스타일','참고 색 힌트','본문 가독성','위계 메모','관리자 메모'])assert.ok(modal.includes(`>${label}</`),label);
  // 7대 칸이 비면 보내지 않고 빠진 칸을 표시한다
  f.click({clAction:'tpl-editor-publish'});await settle();
  assert.equal(s.posts.length,0);
  modal=f.run('collectedDesignModal()');
  assert.ok(modal.includes(DESIGN_COPY.missing));
  assert.deepEqual([...modal.matchAll(/class="cl-tpl-field(?: cl-tpl-sites)? is-missing"[^>]*>(?:<span>|<legend>)([^<]+)/g)].map(m=>m[1]),['사이트 성격','레이아웃 유형','섹션 흐름 3~8개']);
  // 채워 다시 누르면 save(publish:true)
  f.run("collectedEditorInput({dataset:{clField:'siteTypes'},value:'portfolio',checked:true})");
  f.run("collectedEditorInput({dataset:{clField:'siteTypes'},value:'brand',checked:true})");
  f.run("collectedEditorInput({dataset:{clField:'layoutArchetype'},value:'editorial-showcase'})");
  f.run("collectedEditorInput({dataset:{clField:'sectionFlow'},value:'큰 제목\\n\\n대표 작업\\n문의 '})");
  f.click({clAction:'tpl-editor-publish'});await settle();
  assert.equal(s.posts.length,1);
  const [action,body]=s.posts[0];
  assert.equal(action,'save');
  assert.deepEqual(body,{title:'Garcy Studio',summary:'랜딩 첫 화면',siteTypes:['brand','portfolio'],moodTags:['Dark','Minimal'],
    blueprint:{layoutArchetype:'editorial-showcase',sectionFlow:['큰 제목','대표 작업','문의'],visualSystem:{surfaceTone:'light',density:'balanced',radiusStyle:'sharp',paletteHint:{surface:'#FAF9F6'}},
      typography:{heroScale:'Inter 72px',bodyReadability:'Inter 16px',hierarchyNote:''},designRules:{adopt:['큰 제목 하나만 세운다','시선이 모인다'],avoid:['긴 등장 애니메이션']}},
    adminNote:'',sourceId:'awwwards:a',publish:true});
  assert.equal(f.run('collected.design.editor'),null,'a saved editor closes');
  assert.equal(f.run('collected.focus'),'tpl-publish:src:awwwards:a');
});

test('design: a complete draft publishes in one click, an incomplete one opens the editor with the gaps marked; published unpublishes, pins and reorders',async()=>{
  const rows=[designRow('awwwards:a',{curation:{id:'tpl_fromrow00000000',status:'draft',pinned:false,pinOrder:null,revision:11,publishedAt:null}})];
  const items=[tpl('tpl_fromrow00000000',{sourceId:'awwwards:a',revision:11}),tpl('tpl_thin',{summary:'',blueprint:{...fullBlueprint(),sectionFlow:['하나']},revision:12}),
    tpl('tpl_p1',{status:'published',pinned:true,pinOrder:1,revision:13}),tpl('tpl_p2',{status:'published',pinned:true,pinOrder:2,revision:14}),tpl('tpl_p3',{status:'published',revision:15})];
  const s=designServer({rows,curation:ledger(items,[],{catalogRevision:9})});
  const f=await designPage(s);
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_fromrow00000000'});await settle();
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_thin'});await settle();
  assert.deepEqual(s.posts,[['toggle',{id:'tpl_fromrow00000000',expectedRevision:11,action:'publish'}]]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('collected.design.editor.missing'))),['summary','sectionFlow']);
  const modal=f.run('collectedDesignModal()');
  assert.ok(modal.includes(DESIGN_COPY.missing));
  assert.match(modal,/class="cl-tpl-field is-missing"><span>한 줄 설명<\/span><input [^>]*aria-invalid="true"/);
  assert.equal(f.run('collected.focus'),'tpl-field:summary');
  f.click({clAction:'tpl-editor-close'});
  assert.equal(f.run('collected.design.editor'),null);
  s.posts.length=0;
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_p3'});await settle();
  f.click({clAction:'tpl-pin',clTarget:'tpl:tpl_p3'});await settle();
  f.click({clAction:'tpl-pin',clTarget:'tpl:tpl_p1'});await settle();
  f.click({clAction:'view',clView:'pinned'});
  const pinned=f.run('collectedBody()');
  assert.match(pinned,/data-cl-dir="up"[^>]*data-cl-target="tpl:tpl_p1"[^>]*disabled>위로/,'the first cannot move up');
  f.click({clAction:'tpl-move',clTarget:'tpl:tpl_p2',clDir:'up'});await settle();
  assert.deepEqual(s.posts,[['toggle',{id:'tpl_p3',expectedRevision:15,action:'unpublish'}],['toggle',{id:'tpl_p3',expectedRevision:15,action:'pin'}],
    ['toggle',{id:'tpl_p1',expectedRevision:13,action:'unpin'}],['reorder',{expectedCatalogRevision:9,pinnedIds:['tpl_p2','tpl_p1']}]]);
  // 초안에는 고정 단추가 없고, 고정 단추를 보내도 초안이면 보내지 않는다
  s.posts.length=0;f.click({clAction:'tpl-pin',clTarget:'tpl:tpl_thin'});await settle();
  assert.equal(s.posts.length,0);
});

test('design: 템플릿 직접 추가 makes one requestId when opened and sends it again on retry; reopening makes a new one',async()=>{
  let failOnce=true;
  const s=designServer({fail:(action)=>action==='save'&&failOnce?(failOnce=false,apiError(503,'SYNK_COLLECTED_STOPPING','서버가 잠시 멈추는 중이에요.')):null});
  const f=await designPage(s);
  f.click({clAction:'tpl-new'});
  const first=f.run('collected.design.editor.requestId');
  assert.match(first,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(f.run('collectedDesignModal()'),/<h2 id="cl-tpl-editor-title">템플릿 직접 추가<\/h2>/);
  f.run("collectedEditorInput({dataset:{clField:'title'},value:'수동 템플릿'})");
  await f.run('collectedEditorSave(false)');
  assert.equal(f.run('collected.design.editor.error'),'서버가 잠시 멈추는 중이에요.','the editor stays open with the error');
  assert.equal(f.run('collected.design.editor.fields.title'),'수동 템플릿','what was typed survives');
  await f.run('collectedEditorSave(false)');
  assert.deepEqual(s.posts.map(([action,body])=>[action,body.sourceId,body.requestId,body.title,body.publish]),[['save',null,first,'수동 템플릿',undefined],['save',null,first,'수동 템플릿',undefined]]);
  assert.equal(f.run('collected.design.editor'),null);
  f.click({clAction:'tpl-new'});
  assert.notEqual(f.run('collected.design.editor.requestId'),first);
});

test('design: 삭제 asks first with the fixed sentence, then sends { id, expectedRevision } for a template and { sourceId, baseSeq } for a row not yet registered',async()=>{
  const rows=[designRow('awwwards:a'),designRow('awwwards:b',{curation:{id:'tpl_bbbbbbbbbbbbbbbb',status:'draft',pinned:false,pinOrder:null,revision:17,publishedAt:null}})];
  const s=designServer({rows,curation:ledger([tpl('tpl_bbbbbbbbbbbbbbbb',{sourceId:'awwwards:b',revision:17})],[],{nextSeq:57})});
  const f=await designPage(s);
  f.click({clAction:'tpl-remove',clTarget:'src:awwwards:a'});
  let body=f.run('collectedBody()');
  assert.ok(body.includes(`<p>${DESIGN_COPY.removeConfirm}</p>`));
  assert.equal(s.posts.length,0,'the first press only asks');
  assert.equal(f.run('collectedRefreshHeld()'),true,'an open confirm holds the minute refresh');
  f.click({clAction:'tpl-remove-no',clTarget:'src:awwwards:a'});
  assert.equal(f.run('collectedBody()').includes(DESIGN_COPY.removeConfirm),false);
  f.click({clAction:'tpl-remove',clTarget:'src:awwwards:a'});f.click({clAction:'tpl-remove-yes',clTarget:'src:awwwards:a'});await settle();
  f.click({clAction:'tpl-remove',clTarget:'src:awwwards:b'});f.click({clAction:'tpl-remove-yes',clTarget:'src:awwwards:b'});await settle();
  assert.deepEqual(s.posts,[['delete',{sourceId:'awwwards:a',baseSeq:57}],['delete',{id:'tpl_bbbbbbbbbbbbbbbb',expectedRevision:17}]]);
});

test('design: a conflict shows the fixed sentence and reads the ledger again; a catalog over its size shows the size sentence in the editor',async()=>{
  const items=[tpl('tpl_d',{revision:3})];
  const s=designServer({curation:ledger(items),fail:(action,body)=>action==='toggle'?apiError(409,'SYNK_DESIGN_TPL_CONFLICT'):action==='save'?apiError(409,'SYNK_DESIGN_TPL_CATALOG_TOO_BIG'):null});
  const f=await designPage(s);
  const reads=()=>f.calls.filter(c=>c[0]==='/api/collected/design/curation').length;
  const before=reads();
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_d'});await settle();
  assert.deepEqual(f.notices,[DESIGN_COPY.conflict]);
  assert.equal(reads(),before+1,'a conflict reads the latest ledger');
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_d'});
  f.click({clAction:'tpl-editor-publish'});await settle();
  assert.equal(f.run('collected.design.editor.error'),DESIGN_COPY.tooBig);
  assert.ok(f.run('collectedDesignModal()').includes(DESIGN_COPY.tooBig));
  assert.deepEqual(s.posts.at(-1),['save',{...s.posts.at(-1)[1],id:'tpl_d',expectedRevision:3,publish:true}]);
});

test('design: the fixed copy is used letter for letter, text stays plain (no middle dots or long dashes) and template text is escaped',async()=>{
  const evil='<img src=x onerror=alert(1)>';
  const rows=[designRow('awwwards:a',{title:evil})];
  const items=[tpl('tpl_x',{title:evil,summary:evil,status:'published',pinned:true,pinOrder:1,adminNote:evil,blueprint:{...fullBlueprint(),sectionFlow:[evil,'b','c']}}),tpl('tpl_y',{title:evil,status:'deleted'})];
  const s=designServer({rows,curation:ledger(items,[dsrc('awwwards:z',{preview:{title:evil,source:evil,url:'javascript:alert(1)',collectedAt:'2026-12-01'},reason:evil})])});
  const f=await designPage(s);
  const pages=[f.run('collectedPage()')];
  for(const id of ['published','pinned','draft','deleted']){f.click({clAction:'view',clView:id});pages.push(f.run('collectedBody()'));}
  f.click({clAction:'view',clView:'published'});
  f.click({clAction:'tpl-remove',clTarget:'tpl:tpl_x'});pages.push(f.run('collectedBody()'));
  f.click({clAction:'tpl-remove-no',clTarget:'tpl:tpl_x'});
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_x'});pages.push(f.run('collectedDesignModal()'));
  const all=pages.join('\n');
  for(const html of pages){
    assert.equal(html.includes('<img'),false,'escaped');assert.equal(html.includes('javascript:'),false,'unsafe links are not drawn');
    const text=html.replace(/<[^>]+>/g,' ');
    assert.equal(text.includes('·'),false,'no middle dot');assert.equal(/[—–]/.test(text),false,'no long dash');
  }
  for(const copy of [DESIGN_COPY.summary(1,1),...DESIGN_COPY.views,DESIGN_COPY.add,DESIGN_COPY.publishOn,DESIGN_COPY.pinOn,DESIGN_COPY.edit,DESIGN_COPY.remove,DESIGN_COPY.removeConfirm,DESIGN_COPY.restore,DESIGN_COPY.purge,DESIGN_COPY.unblock])
    assert.ok(all.includes(copy),copy);
  // 확정 문구표와 화면 상수가 한 글자도 다르지 않다
  const T=JSON.parse(f.run('JSON.stringify(COLLECTED_DESIGN_TEXT)'));
  assert.deepEqual([T.add,T.publishOff,T.publishOn,T.pinOff,T.pinOn,T.edit,T.remove,T.removeConfirm,T.restore,T.purge,T.unblock,T.missing,T.conflict,T.tooBig],
    [DESIGN_COPY.add,DESIGN_COPY.publishOff,DESIGN_COPY.publishOn,DESIGN_COPY.pinOff,DESIGN_COPY.pinOn,DESIGN_COPY.edit,DESIGN_COPY.remove,DESIGN_COPY.removeConfirm,DESIGN_COPY.restore,DESIGN_COPY.purge,DESIGN_COPY.unblock,DESIGN_COPY.missing,DESIGN_COPY.conflict,DESIGN_COPY.tooBig]);
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(COLLECTED_DESIGN_VIEWS.map(v=>v[1]))')),DESIGN_COPY.views);
});

test('design: an open editor keeps what was typed through a refresh, and a curation read that fails leaves the collected cards usable',async()=>{
  const s=designServer();
  const f=fixture({api:s.api});
  f.run("collected.section='design'");await f.run('collectedLoad()');
  f.click({clAction:'tpl-edit',clTarget:'src:awwwards:a'});
  f.run("collectedEditorInput({dataset:{clField:'title'},value:'쓰는 중'})");
  const key=f.run('collectedDesignModalKey()');
  await f.run('collectedLoad({quiet:true})');
  assert.equal(f.run('collected.design.editor.fields.title'),'쓰는 중');
  assert.equal(f.run('collectedDesignModalKey()'),key,'typing never changes the modal frame, so it is not repainted');
  f.click({clAction:'tpl-editor-close'});
  // 처음부터 원장을 못 읽으면 수집 카드만 보이고 오류는 그 자리에
  const g=fixture({api:async(path,body)=>{if(path==='/api/collected/design/curation')throw apiError(403,'SYNK_COLLECTED_PUSHER','자동화 연결로는 공동 템플릿을 다룰 수 없어요.');return s.api(path,body);}});
  g.run("collected.section='design'");await g.run('collectedLoad()');
  const body=g.run('collectedBody()');
  assert.deepEqual(ids(body),['awwwards:a']);
  assert.match(body,/class="cl-inline-error" role="alert">자동화 연결로는 공동 템플릿을 다룰 수 없어요./);
  assert.equal(body.includes('솔리오 디자인부 제공'),false,'no curation controls without the ledger');
});

test('design: after one good read, a quiet refresh whose curation read fails keeps the ledger and the card controls working (Fable CA4)',async()=>{
  let broken=false;
  const s=designServer({rows:[designRow('awwwards:a')],curation:ledger([tpl('tpl_live',{status:'published',publishedAt:'2026-12-08T00:00:00.000Z'})],[],{nextSeq:61})});
  const f=fixture({api:async(path,body)=>{if(broken&&path==='/api/collected/design/curation')throw apiError(500,'X','원장 오류');return s.api(path,body);}});
  f.run("collected.section='design'");await f.run('collectedLoad()');
  const before=f.run('collected.design.curation');
  broken=true;
  const reads=()=>f.calls.filter(c=>c[0]==='/api/collected/design/curation').length,count=reads();
  await f.run('collectedLoad({quiet:true})');
  assert.equal(reads(),count+1,'the curation read was really tried and failed');
  assert.equal(f.run('collected.design.curation'),before,'the ledger read before is kept');
  assert.equal(f.run('collected.design.error'),'','a quiet failure with a ledger in hand stays quiet');
  assert.equal(f.run('collected.design.loading'),false);
  const body=f.run('collectedBody()');
  assert.match(body,/솔리오 디자인부 제공<\/p>/);
  assert.equal(body.includes('cl-inline-error'),false);
  f.click({clAction:'tpl-remove',clTarget:'src:awwwards:a'});f.click({clAction:'tpl-remove-yes',clTarget:'src:awwwards:a'});await settle();
  assert.deepEqual(s.posts,[['delete',{sourceId:'awwwards:a',baseSeq:61}]],'the card still works off the kept ledger');
  f.click({clAction:'view',clView:'published'});
  assert.deepEqual(tplIds(f.run('collectedBody()')),['tpl_live']);
});

test('design: 공동 제공 중 sorts unpinned templates by publishedAt, newest first, then by id (Fable CA3)',async()=>{
  const items=[tpl('tpl_b',{status:'published',publishedAt:'2026-12-05T00:00:00.000Z'}),tpl('tpl_old',{status:'published',publishedAt:'2026-12-01T00:00:00.000Z'}),
    tpl('tpl_a',{status:'published',publishedAt:'2026-12-05T00:00:00.000Z'}),tpl('tpl_new',{status:'published',publishedAt:'2026-12-08T00:00:00.000Z'}),
    tpl('tpl_pin',{status:'published',pinned:true,pinOrder:1,publishedAt:'2026-11-01T00:00:00.000Z'})];
  const f=await designPage(designServer({rows:[],curation:ledger(items)}));
  f.click({clAction:'view',clView:'published'});
  assert.deepEqual(tplIds(f.run('collectedBody()')),['tpl_pin','tpl_new','tpl_a','tpl_b','tpl_old']);
});

test('design: each button carries its fixed label exactly, 상단 고정 included (Fable CA1)',async()=>{
  const items=[tpl('tpl_on',{status:'published',publishedAt:'2026-12-08T00:00:00.000Z'}),tpl('tpl_pin',{status:'published',pinned:true,pinOrder:1}),tpl('tpl_draft'),tpl('tpl_del',{status:'deleted'})];
  const f=await designPage(designServer({rows:[],curation:ledger(items,[dsrc('awwwards:z')])}));
  const label=(html,action,target)=>{const m=new RegExp(`<button [^>]*data-cl-action="${action}"[^>]*data-cl-target="${target}"[^>]*>([^<]*)</button>`).exec(html);return m?.[1];};
  f.click({clAction:'view',clView:'published'});
  let html=f.run('collectedBody()');
  assert.equal(label(html,'tpl-publish','tpl:tpl_on'),DESIGN_COPY.publishOn);
  assert.equal(label(html,'tpl-pin','tpl:tpl_on'),DESIGN_COPY.pinOff);
  assert.equal(label(html,'tpl-pin','tpl:tpl_pin'),DESIGN_COPY.pinOn);
  assert.equal(label(html,'tpl-edit','tpl:tpl_on'),DESIGN_COPY.edit);
  assert.equal(label(html,'tpl-remove','tpl:tpl_on'),DESIGN_COPY.remove);
  f.click({clAction:'view',clView:'draft'});
  html=f.run('collectedBody()');
  assert.equal(label(html,'tpl-publish','tpl:tpl_draft'),DESIGN_COPY.publishOff);
  f.click({clAction:'view',clView:'deleted'});
  html=f.run('collectedBody()');
  assert.equal(label(html,'tpl-restore','tpl:tpl_del'),DESIGN_COPY.restore);
  assert.equal(label(html,'tpl-purge','tpl:tpl_del'),DESIGN_COPY.purge);
  assert.equal(label(html,'tpl-restore','src:awwwards:z'),DESIGN_COPY.restore);
  assert.equal(label(html,'tpl-unblock','src:awwwards:z'),DESIGN_COPY.unblock);
});

// ───── 교차 검수 반영(카본 B1~D3 · Fable CA1~CD3) ─────
const DESIGN_FIX={loading:'공동 템플릿 목록을 불러오고 있습니다.',empty:'아직 여기에 놓인 템플릿이 없습니다.',readFailed:'공동 템플릿 목록을 불러오지 못했습니다.',
  writeFailed:'요청을 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.',purgeConfirm:'템플릿 기록을 완전히 지웁니다. 지운 뒤에는 원래 내용으로 되돌릴 수 없습니다.',
  unblockConfirm:'이 출처를 차단 목록에서 비웁니다. 다음 수집에 다시 올라올 수 있습니다.',
  unblockPicked:count=>`고른 출처 ${count}개를 차단 목록에서 비웁니다. 다음 수집에 다시 올라올 수 있습니다.`};
// 포커스를 받는 가짜 화면: 보내는 동안(busy)에는 모든 단추가 잠긴다
function focusRoot(f){
  const focused=[];
  const root={contains:()=>false,querySelector(sel){
    const m=/^\[data-cl-key="(.*)"\]$/.exec(sel);
    if(!m)return null;
    return {get disabled(){return f.run('collected.busy.size>0');},focus(){focused.push(m[1]);}};
  }};
  f.context.document.querySelector=sel=>sel==='[data-cl-root]'?root:null;
  return focused;
}

// 휴대폰에서는 칸 줄이 가로로 밀린다. 이 화면은 화면 틀을 거치지 않고 제 칸만 다시 그려서, 오른쪽 끝의 칸을 고르면 줄이 처음 자리로 돌아가 고른 칸이 화면 밖에 남았다(2026-12-15)
test('the section row keeps its sideways place over this page\'s own repaint, like every row the frame draws',()=>{
  const f=fixture({}),calls=[];let drawn='';
  const slot={get innerHTML(){return drawn;},set innerHTML(value){drawn=value;calls.push('draw');}},root={contains:()=>false,querySelector:sel=>sel==='[data-cl-tabs]'?slot:null};
  f.context.document.querySelector=sel=>sel==='[data-cl-root]'?root:null;
  f.context.workspaceTabRowsKeep=at=>{assert.equal(at,root);calls.push('keep');return 'place';};
  f.context.workspaceTabRowsShow=(at,place)=>{assert.equal(at,root);assert.equal(place,'place');calls.push('show');};
  f.click({clAction:'section',clSection:'opensource'});
  assert.deepEqual(calls.slice(0,3),['keep','draw','show']);assert.match(drawn,/data-cl-section="opensource"[^>]*aria-pressed="true"/);
});

test('design: a design read pushed aside by a newer non-design read never leaves the loading flag on (카본 B1 · Fable CB1)',async()=>{
  const s=designServer();let release;
  const f=fixture({api:async(path,body)=>path==='/api/collected/design/curation'?new Promise(r=>{release=()=>r(ledger());}):s.api(path,body)});
  f.run("collected.section='design'");
  const first=f.run('collectedLoad()');await tick();
  assert.equal(f.run('collected.design.loading'),true);
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  assert.equal(f.run('collected.design.loading'),false,'the newest read ends and clears the design flag');
  release();await first;await settle();
  assert.equal(f.run('collected.design.loading'),false);
});

test('design: a curation read that fails without a message shows the fixed sentence; loading, empty and write-failure fallbacks use the fixed polite copy (카본 B2 · C3 · D3 · Fable CD3)',async()=>{
  const s=designServer();
  const f=fixture({api:async(path,body)=>{if(path==='/api/collected/design/curation')throw Object.assign(new Error(''),{status:500});return s.api(path,body);}});
  f.run("collected.section='design'");await f.run('collectedLoad()');
  assert.equal(f.run('collected.design.error'),DESIGN_FIX.readFailed);
  f.click({clAction:'view',clView:'published'});
  assert.ok(f.run('collectedBody()').includes(`<p>${DESIGN_FIX.readFailed}</p>`));
  f.run("collected.design.error=''");
  assert.ok(f.run('collectedBody()').includes(`<div class="cl-state" role="status"><p>${DESIGN_FIX.loading}</p></div>`));
  const g=await designPage(designServer({rows:[],curation:ledger([])}));
  for(const id of ['published','pinned','draft','deleted']){g.click({clAction:'view',clView:id});assert.ok(g.run('collectedBody()').includes(`<p class="cl-empty">${DESIGN_FIX.empty}</p>`),id);}
  assert.equal(g.run('collectedDesignErrorText({})'),DESIGN_FIX.writeFailed);
  assert.equal(g.run("collectedDesignErrorText({message:'서버 말'})"),'서버 말');
  const w=designServer({curation:ledger([tpl('tpl_d')]),fail:()=>Object.assign(new Error(''),{status:500})});
  const h=await designPage(w);
  h.click({clAction:'tpl-publish',clTarget:'tpl:tpl_d'});await settle();
  assert.deepEqual(h.notices,[DESIGN_FIX.writeFailed]);
});

test('design: the missing highlight only styles text inputs, so the site checkboxes keep their own look (카본 B3)',()=>{
  const css=readFileSync(new URL('./public/collected.css',import.meta.url),'utf8');
  assert.ok(css.includes('.collected .cl-tpl-field.is-missing input[type="text"],'));
  assert.equal(/\.cl-tpl-field\.is-missing input\s*[,{]/.test(css),false,'no bare input selector under is-missing');
});

test('design: when 사이트 성격 is the first gap, focus goes to its first checkbox (카본 C1 · Fable CC1)',async()=>{
  const f=await designPage(designServer({curation:ledger([tpl('tpl_nosite',{siteTypes:[]})])}));
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_nosite'});
  assert.equal(f.run('collected.focus'),'tpl-field:siteTypes:brand');
  assert.ok(f.run('collectedDesignModal()').includes('data-cl-key="tpl-field:siteTypes:brand"'),'the key points at a real checkbox');
  f.click({clAction:'tpl-editor-close'});
  // 편집 창에서 공동 제공 켜기를 눌러 빠진 칸이 사이트 성격부터일 때도
  f.click({clAction:'tpl-publish',clTarget:'src:awwwards:a'});
  f.run("collected.focus=''");
  f.click({clAction:'tpl-editor-publish'});await settle();
  assert.equal(f.run('collected.focus'),'tpl-field:siteTypes:brand');
});

test('design: without canManage the curation views draw no manage buttons, checkboxes or bulk tools (카본 C2)',async()=>{
  const items=[tpl('tpl_on',{status:'published',pinned:true,pinOrder:1}),tpl('tpl_draft'),tpl('tpl_del',{status:'deleted'})];
  const f=await designPage(designServer({curation:{...ledger(items,[dsrc('awwwards:z')]),canManage:false}}));
  for(const id of ['new','published','pinned','draft','deleted']){
    f.click({clAction:'view',clView:id});
    const html=f.run('collectedBody()');
    assert.equal(/data-cl-action="tpl-/.test(html),false,id);
    assert.equal(html.includes('cl-tpl-pick'),false,id);
  }
  f.click({clAction:'view',clView:'deleted'});
  assert.deepEqual(deletedKeys(f.run('collectedBody()')).sort(),['src:awwwards:z','tpl:tpl_del'],'the cards themselves still show');
  f.click({clAction:'view',clView:'published'});
  assert.deepEqual(tplIds(f.run('collectedBody()')),['tpl_on']);
});

test('design: focus after a write is set once the buttons unlock, so it is not used up while they are disabled (카본 D1)',async()=>{
  const items=[tpl('tpl_p1',{status:'published',pinned:true,pinOrder:1}),tpl('tpl_p2',{status:'published',pinned:true,pinOrder:2}),tpl('tpl_p3',{status:'published'})];
  const s=designServer({rows:[],curation:ledger(items)});
  const f=await designPage(s);
  const focused=focusRoot(f);
  f.click({clAction:'view',clView:'published'});focused.length=0;
  f.click({clAction:'tpl-pin',clTarget:'tpl:tpl_p3'});
  assert.equal(f.run('collected.focus'),'','nothing is queued before the write starts');
  await settle();
  assert.ok(focused.includes('tpl-pin:tpl:tpl_p3'),'focus returns to the pressed button');
  focused.length=0;
  f.click({clAction:'tpl-publish',clTarget:'tpl:tpl_p3'});await settle();
  assert.ok(focused.includes('tpl-publish:tpl:tpl_p3'));
  focused.length=0;
  f.click({clAction:'view',clView:'pinned'});focused.length=0;
  f.click({clAction:'tpl-move',clTarget:'tpl:tpl_p2',clDir:'up'});
  assert.equal(f.run('collected.focus'),'');
  await settle();
  assert.ok(focused.includes('tpl-move-up:tpl:tpl_p2'));
  assert.equal(f.run('collected.focus'),'','the queued focus was used');
});

test('design: switching sections or views closes an open confirm, and only a confirm drawn in the current view holds the minute refresh (카본 D2 · Fable CD1)',async()=>{
  const s=designServer({rows:[designRow('awwwards:a')],curation:ledger([tpl('tpl_del',{status:'deleted'})])});
  const f=await designPage(s);
  f.click({clAction:'tpl-remove',clTarget:'src:awwwards:a'});
  assert.equal(f.run('collectedRefreshHeld()'),true);
  f.click({clAction:'view',clView:'published'});
  assert.equal(f.run('collected.design.confirm'),null);
  assert.equal(f.run('collectedRefreshHeld()'),false);
  f.click({clAction:'view',clView:'deleted'});
  f.click({clAction:'tpl-purge',clTarget:'tpl:tpl_del'});
  assert.equal(f.run('collectedRefreshHeld()'),true);
  f.click({clAction:'section',clSection:'opensource'});await settle();
  assert.equal(f.run('collected.design.confirm'),null);
  assert.equal(f.run('collectedRefreshHeld()'),false);
  // 확인이 남아 있어도 지금 보기에 그려지지 않으면(판단함으로 간 줄 · 다른 칸) 붙잡지 않는다
  f.click({clAction:'section',clSection:'design'});await settle();
  f.run("collected.design.confirm='remove:src:awwwards:a'");
  assert.equal(f.run('collectedRefreshHeld()'),true,'drawn in 새로 들어옴');
  f.run("collected.view='decided'");
  assert.equal(f.run('collectedRefreshHeld()'),false,'not drawn in 판단함');
  f.run("collected.view='new';collected.section='opensource'");
  assert.equal(f.run('collectedRefreshHeld()'),false,'not in the design section');
});

test('design: buttons whose label changes carry no aria-pressed, so a row not yet registered does not read as a toggle (Fable CA2 · CC2)',async()=>{
  const rows=[designRow('awwwards:a'),designRow('awwwards:b',{curation:{id:'tpl_on',status:'published',pinned:false,pinOrder:null,revision:1,publishedAt:null}})];
  const f=await designPage(designServer({rows,curation:ledger([tpl('tpl_on',{sourceId:'awwwards:b',status:'published'})])}));
  const html=f.run('collectedBody()');
  assert.match(html,/data-cl-action="tpl-publish"[^>]*data-cl-target="src:awwwards:a"[^>]*>공동 제공 켜기</);
  assert.match(html,/data-cl-action="tpl-pin"[^>]*data-cl-target="tpl:tpl_on"[^>]*>상단 고정</);
  assert.equal(/<button [^>]*data-cl-action="tpl-(?:publish|pin)"[^>]*aria-pressed/.test(html),false);
});

test('design: a see-through rgba background is not taken as a colour, so it never reads as black and dark (Fable CC3)',async()=>{
  const f=fixture();
  for(const value of ['rgba(0, 0, 0, 0)','rgba(0,0,0,0.05)','rgba(12, 34, 56, 0%)','rgba(0, 0, 0, 0.0)'])assert.equal(f.run(`collectedDesignHex(${JSON.stringify(value)})`),'',value);
  assert.equal(f.run("collectedDesignHex('rgba(10, 20, 30, 0.5)')"),'#0A141E');
  assert.equal(f.run("collectedDesignHex('rgba(10, 20, 30, 1)')"),'#0A141E');
  assert.equal(f.run("collectedDesignHex('rgb(250, 249, 246)')"),'#FAF9F6');
  const fields=f.run(`collectedDesignFieldsFromRow(${JSON.stringify(designRow('awwwards:t',{facts:[{label:'가운데 바탕',value:'rgba(0, 0, 0, 0)'}]}))})`);
  assert.equal(fields.paletteSurface,'');assert.equal(fields.surfaceTone,'light');
});

test('design: cutting at the limit never leaves half of a surrogate pair (Fable CC4)',async()=>{
  const f=fixture();
  const cut=(value,max)=>f.run(`collectedDesignCut(${JSON.stringify(value)},${max})`);
  assert.equal(cut('a😀b',2),'a');
  assert.equal(cut('a😀b',3),'a😀');
  const long='가'.repeat(59)+'😀끝';
  const title=f.run(`collectedDesignFieldsFromRow(${JSON.stringify(designRow('awwwards:e',{title:long}))}).title`);
  assert.equal(title,'가'.repeat(59));
  for(const max of [1,2,3,4,5])assert.ok(cut('😀😀x',max).isWellFormed(),String(max));
});

test('design: 완전 비우기 and 차단 목록에서 비우기, one or many, ask first with the fixed sentences (Fable CD2)',async()=>{
  const items=[tpl('tpl_del',{status:'deleted',revision:8})];
  const s=designServer({rows:[],curation:ledger(items,[dsrc('awwwards:x',{revision:21}),dsrc('awwwards:y',{revision:22}),dsrc('awwwards:z',{revision:23})])});
  const f=await designPage(s);
  f.click({clAction:'view',clView:'deleted'});
  // 완전 비우기
  f.click({clAction:'tpl-purge',clTarget:'tpl:tpl_del'});
  let body=f.run('collectedBody()');
  assert.ok(body.includes(`<p>${DESIGN_FIX.purgeConfirm}</p>`));
  assert.match(body,/data-cl-action="tpl-purge"[^>]*aria-expanded="true"/);
  assert.equal(f.run('collected.focus'),'tpl-purge-yes:tpl:tpl_del');
  assert.equal(s.posts.length,0,'the first press only asks');
  assert.equal(f.run('collectedRefreshHeld()'),true);
  f.click({clAction:'tpl-purge-no',clTarget:'tpl:tpl_del'});
  assert.equal(f.run('collectedBody()').includes(DESIGN_FIX.purgeConfirm),false);
  assert.equal(f.run('collected.focus'),'tpl-purge:tpl:tpl_del');
  f.click({clAction:'tpl-purge-yes',clTarget:'tpl:tpl_del'});await settle();
  assert.equal(s.posts.length,0,'yes without an open confirm sends nothing');
  f.click({clAction:'tpl-purge',clTarget:'tpl:tpl_del'});f.click({clAction:'tpl-purge-yes',clTarget:'tpl:tpl_del'});await settle();
  assert.deepEqual(s.posts,[['purge',{id:'tpl_del',expectedRevision:8}]]);
  // 차단 목록에서 비우기 한 건
  s.posts.length=0;
  f.click({clAction:'tpl-unblock',clTarget:'src:awwwards:x'});
  body=f.run('collectedBody()');
  assert.ok(body.includes(`<p>${DESIGN_FIX.unblockConfirm}</p>`));
  assert.equal(s.posts.length,0);
  f.click({clAction:'tpl-unblock-no',clTarget:'src:awwwards:x'});
  assert.equal(f.run('collectedBody()').includes(DESIGN_FIX.unblockConfirm),false);
  f.click({clAction:'tpl-unblock',clTarget:'src:awwwards:x'});f.click({clAction:'tpl-unblock-yes',clTarget:'src:awwwards:x'});await settle();
  assert.deepEqual(s.posts,[['purge-exclusions',{items:[{sourceId:'awwwards:x',expectedRevision:21}]}]]);
  // 여러 건
  s.posts.length=0;
  f.click({clAction:'tpl-pick',clTarget:'src:awwwards:y'});f.click({clAction:'tpl-pick',clTarget:'src:awwwards:z'});
  f.click({clAction:'tpl-unblock-picked'});
  body=f.run('collectedBody()');
  assert.ok(body.includes(`<p>${DESIGN_FIX.unblockPicked(2)}</p>`));
  assert.match(body,/data-cl-action="tpl-unblock-picked"[^>]*aria-expanded="true"/);
  assert.equal(s.posts.length,0);
  assert.equal(f.run('collectedRefreshHeld()'),true);
  f.click({clAction:'tpl-unblock-picked-no'});
  assert.equal(f.run('collected.design.confirm'),null);
  f.click({clAction:'tpl-unblock-picked'});f.click({clAction:'tpl-unblock-picked-yes'});await settle();
  assert.equal(s.posts.length,1);
  assert.deepEqual(s.posts[0][1].items.sort((a,b)=>a.sourceId.localeCompare(b.sourceId)),[{sourceId:'awwwards:y',expectedRevision:22},{sourceId:'awwwards:z',expectedRevision:23}]);
  // 확정 문구 셋이 화면 상수와 한 글자도 다르지 않다
  const T=JSON.parse(f.run('JSON.stringify(COLLECTED_DESIGN_TEXT)'));
  assert.deepEqual([T.purgeConfirm,T.unblockConfirm,T.unblockPickedConfirm.replace('{count}','3')],[DESIGN_FIX.purgeConfirm,DESIGN_FIX.unblockConfirm,DESIGN_FIX.unblockPicked(3)]);
});

// ───── Fable 5.2 최종 검수(F1~F6) ─────
const fillEditor=(f,fields)=>{for(const [name,value] of Object.entries(fields))f.run(`collectedEditorInput({dataset:{clField:${JSON.stringify(name)}},value:${JSON.stringify(value)}})`);};

test('design: 관리자 메모 is one line, and line breaks, tabs and control characters fold into one space before sending (Fable F1)',async()=>{
  const s=designServer({curation:ledger([tpl('tpl_n',{revision:4})])});
  const f=await designPage(s);
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_n'});
  const modal=f.run('collectedDesignModal()');
  assert.match(modal,/<input type="text" name="adminNote" data-cl-field="adminNote"[^>]*maxlength="300"/);
  assert.equal(/<textarea[^>]*name="adminNote"/.test(modal),false,'no multi-line box for the admin note');
  fillEditor(f,{adminNote:'  첫 줄\r\n둘째 줄\n\n\t셋째\u0007끝  ',title:'이름\t하나'});
  await f.run('collectedEditorSave(false)');await settle();
  const [action,body]=s.posts.at(-1);
  assert.equal(action,'save');
  assert.equal(body.adminNote,'첫 줄 둘째 줄 셋째 끝');
  assert.equal(/[\u0000-\u001f\u007f]/.test(body.adminNote),false);
  assert.equal(body.title,'이름 하나','single-line fields fold their control characters too');
  assert.equal(f.run('collected.design.editor'),null,'the save went through and the editor closed');
});

test('design: the editor shows how to type each list, and catches an empty name and a bad colour in Korean before sending (Fable F3)',async()=>{
  const s=designServer({curation:ledger([tpl('tpl_c',{revision:2})]),fail:action=>action==='save'?Object.assign(apiError(400,'SYNK_DESIGN_TPL_INVALID','공동 템플릿의 blueprint.sectionFlow[0] 값을 확인해 주세요.'),{details:{field:'blueprint.sectionFlow[0]'}}):null});
  const f=await designPage(s);
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_c'});
  const modal=f.run('collectedDesignModal()');
  for(const name of ['sectionFlow','adopt','avoid'])assert.match(modal,new RegExp(`<textarea name="${name}"[^>]*placeholder="한 줄에 하나씩 적어 주세요\\."`),name);
  assert.match(modal,/<input type="text" name="moodTags"[^>]*placeholder="쉼표로 나누어 적어 주세요\."/);
  assert.match(modal,/name="paletteSurface"[^>]*placeholder="#FAF9F6"/);
  // 이름 빈 값
  fillEditor(f,{title:'   '});
  await f.run('collectedEditorSave(false)');
  assert.equal(s.posts.length,0,'nothing is sent');
  assert.equal(f.run('collected.design.editor.error'),'템플릿 이름을 적어 주세요.');
  assert.equal(f.run('collected.focus'),'tpl-field:title');
  assert.match(f.run('collectedDesignModal()'),/name="title"[^>]*aria-invalid="true"/);
  // 색 꼴
  fillEditor(f,{title:'이름',paletteAccent:'#12'});
  await f.run('collectedEditorSave(false)');
  assert.equal(s.posts.length,0);
  assert.equal(f.run('collected.design.editor.error'),'참고 색 힌트의 강조 색은 #FAF9F6처럼 # 뒤에 여섯 자리로 적어 주세요.');
  assert.equal(f.run('collected.focus'),'tpl-field:paletteAccent');
  assert.match(f.run('collectedDesignModal()'),/<label class="is-invalid"><span>강조<\/span><input type="text" name="paletteAccent"[^>]*aria-invalid="true"/);
  // 줄 수 한도
  fillEditor(f,{paletteAccent:'#2f6feb',sectionFlow:Array.from({length:9},(_,i)=>'섹션 '+i).join('\n')});
  await f.run('collectedEditorSave(false)');
  assert.equal(s.posts.length,0);
  assert.equal(f.run('collected.design.editor.error'),'섹션 흐름은 한 줄에 하나씩 8개까지 적어 주세요.');
  // 서버가 거절한 칸 이름도 한글로
  fillEditor(f,{sectionFlow:'큰 제목\n대표 작업\n문의'});
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(s.posts.length,1);
  assert.equal(s.posts[0][1].blueprint.visualSystem.paletteHint.accent,'#2F6FEB');
  const error=f.run('collected.design.editor.error');
  assert.equal(error,'섹션 흐름 값을 확인해 주세요.');
  assert.equal(/[a-z]{4,}/i.test(error),false,'no English field name on screen');
  assert.equal(f.run('collected.design.editor.invalid'),'sectionFlow');
  const text=f.run('collectedDesignModal()').replace(/<[^>]+>/g,' ');
  assert.equal(text.includes('·'),false);assert.equal(/[—–]/.test(text),false);
});

test('design: the editor reads the field names from the real server error shape, details.field and details.missingFields (Fable r2 FA2)',async()=>{
  let answer=null;
  const s=designServer({curation:ledger([tpl('tpl_d',{revision:3})]),fail:action=>action==='save'?answer:null});
  const f=await designPage(s);
  // app.js api()는 서버 답의 details만 넘긴다: 맨 위 field 없이 details.field만 있는 꼴
  answer=Object.assign(apiError(400,'SYNK_DESIGN_TPL_INVALID','공동 템플릿의 title 값을 확인해 주세요.'),{details:{field:'title'}});
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_d'});
  fillEditor(f,{summary:'고친 설명'});
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(s.posts.length,1);
  assert.equal(f.run('collected.design.editor.invalid'),'title');
  assert.match(f.run('collectedDesignModal()'),/name="title"[^>]*aria-invalid="true"/);
  // 422는 details.missingFields의 칸을 그대로 표시한다
  answer=Object.assign(apiError(422,'SYNK_DESIGN_TPL_INCOMPLETE','x'),{details:{missingFields:['blueprint.typography.heroScale']}});
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(s.posts.length,2);
  assert.deepEqual([...f.run('collected.design.editor.missing')],['heroScale']);
  assert.equal(f.run('collected.design.editor.error'),'');
});

test('design: the editor does not close while saving or from the layout list, and asks once before dropping changes (Fable F4)',async()=>{
  let release=null;
  const s=designServer({curation:ledger([tpl('tpl_e',{revision:6})])});
  const f=fixture({api:async(path,body)=>path==='/api/collected/design/curation/save'&&!release?new Promise((_,reject)=>{release=()=>reject(apiError(503,'SYNK_COLLECTED_STOPPING','잠시 뒤에 다시 해 주세요.'));}):s.api(path,body)});
  f.run("collected.section='design'");await f.run('collectedLoad()');
  // 바뀐 것이 없으면 바로 닫힌다
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_e'});
  f.key({key:'Escape',target:{dataset:{clField:'title'}}});
  assert.equal(f.run('collected.design.editor'),null);
  assert.equal(f.run('collected.focus'),'tpl-edit:tpl:tpl_e');
  // 레이아웃 유형 추천 목록 칸의 Escape는 창을 닫지 않는다
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_e'});
  const kept=f.key({key:'Escape',target:{dataset:{clField:'layoutArchetype'}}});
  assert.ok(f.run('collected.design.editor'),'still open');
  assert.equal(kept.prevented,false,'the browser can close its suggestion list');
  // 한글 조합 중 Escape도 닫지 않는다
  f.key({key:'Escape',isComposing:true,target:{dataset:{clField:'title'}}});
  assert.ok(f.run('collected.design.editor'));
  // 바뀐 내용이 있으면 한 번 묻는다
  fillEditor(f,{summary:'고친 설명'});
  f.click({clAction:'tpl-editor-close'});
  assert.ok(f.run('collected.design.editor'),'asks instead of closing');
  let modal=f.run('collectedDesignModal()');
  assert.ok(modal.includes('바뀐 내용이 있습니다. 저장하지 않고 닫으시겠습니까?'));
  assert.ok(modal.includes('>닫기 확인</button>')&&modal.includes('>계속 쓰기</button>'));
  assert.equal(f.run('collected.focus'),'tpl-editor-close-no','an accidental Enter or Space keeps writing (Fable r2 FA1)');
  assert.match(modal,/<h2 id="cl-tpl-editor-title">[^<]*<\/h2>\s*<div class="cl-tpl-confirm"/,'the question sits at the top under the title, where the scroll lands (Fable r2 FA1)');
  assert.ok(modal.indexOf('cl-tpl-confirm')<modal.indexOf('name="title"'),'above the first field');
  f.click({clAction:'tpl-editor-close-no'});
  assert.equal(f.run('collected.design.editor.closing'),false);
  assert.equal(f.run('collected.design.editor.fields.summary'),'고친 설명','what was typed stays');
  assert.equal(f.run('collected.focus'),'tpl-editor-close');
  f.key({key:'Escape',target:{dataset:{clField:'summary'}}});
  assert.equal(f.run('collected.design.editor.closing'),true,'Escape asks too');
  f.key({key:'Escape',target:{dataset:{}}});
  assert.equal(f.run('collected.design.editor.closing'),false,'a second Escape means keep writing');
  // 저장 중에는 닫기 단추도 Escape도 닫지 않는다
  const saving=f.run('collectedEditorSave(false)');await tick();
  assert.equal(f.run('collected.design.editor.busy'),true);
  assert.match(f.run('collectedDesignModal()'),/data-cl-action="tpl-editor-close" data-cl-key="tpl-editor-close" disabled/);
  f.run("collectedEditorRequestClose()");
  f.click({clAction:'tpl-editor-close'});
  const blocked=f.key({key:'Escape',target:{dataset:{clField:'title'}}});
  assert.equal(blocked.prevented,true);
  f.click({clAction:'tpl-editor-close-yes'});
  assert.ok(f.run('collected.design.editor'),'stays open while saving');
  assert.equal(f.run('collected.design.editor.closing'),false);
  release();await saving;await settle();
  assert.equal(f.run('collected.design.editor.error'),'잠시 뒤에 다시 해 주세요.');
  // 확인을 누르면 닫히고 연 단추로 돌아간다
  f.click({clAction:'tpl-editor-close'});
  f.click({clAction:'tpl-editor-close-yes'});
  assert.equal(f.run('collected.design.editor'),null);
  assert.equal(f.run('collected.focus'),'tpl-edit:tpl:tpl_e');
});

test('design: Tab and Shift+Tab go round inside the open editor (Fable F5)',async()=>{
  const f=await designPage(designServer({curation:ledger([tpl('tpl_t')])}));
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_t'});
  const moved=[];
  const el=(name,extra={})=>({name,disabled:false,hidden:false,type:'text',getAttribute:()=>null,focus(){moved.push(name);},...extra});
  const items=[el('title'),el('summary'),el('off',{disabled:true}),el('save'),el('skip',{getAttribute:k=>k==='tabindex'?'-1':null})];
  const modal={querySelectorAll:()=>items,contains:node=>node===modal||items.includes(node),focus(){moved.push('modal');}};
  const outside=el('outside');
  f.context.document.querySelector=sel=>sel==='[data-cl-root] [data-cl-modal] .cl-modal'?modal:null;
  const press=(active,shiftKey=false)=>{f.context.document.activeElement=active;moved.length=0;return f.key({key:'Tab',shiftKey});};
  let e=press(items[3]);assert.equal(e.prevented,true);assert.deepEqual(moved,['title'],'Tab on the last goes to the first');
  e=press(items[0],true);assert.equal(e.prevented,true);assert.deepEqual(moved,['save'],'Shift+Tab on the first goes to the last usable one');
  e=press(items[0]);assert.equal(e.prevented,false);assert.deepEqual(moved,[],'Tab in the middle is left to the browser');
  e=press(outside);assert.equal(e.prevented,true);assert.deepEqual(moved,['title'],'focus outside comes back in');
  e=press(modal,true);assert.deepEqual(moved,['save'],'Shift+Tab on the frame goes to the last');
  // 저장 실패로 오류 줄(tabindex=-1)에 포커스가 놓인 뒤에도 창 밖으로 새지 않는다(Fable r2 FA3)
  const errorLine=el('error',{getAttribute:k=>k==='tabindex'?'-1':null});
  modal.contains=node=>node===modal||node===errorLine||items.includes(node);
  e=press(errorLine,true);assert.equal(e.prevented,true);assert.deepEqual(moved,['save'],'Shift+Tab on the error line goes to the last');
  e=press(errorLine);assert.equal(e.prevented,true);assert.deepEqual(moved,['title'],'Tab on the error line goes to the first');
  e=press(items[4],true);assert.equal(e.prevented,true);assert.deepEqual(moved,['save'],'Shift+Tab on a tabindex=-1 field goes to the last');
  for(const item of items)item.disabled=true;
  e=press(outside);assert.equal(e.prevented,true);assert.deepEqual(moved,['modal'],'while all is locked the frame keeps focus');
  f.click({clAction:'tpl-editor-close'});
  moved.length=0;e=f.key({key:'Tab'});assert.equal(e.prevented,false,'no trap once closed');
});

test('design: after a move that locks the pressed button, focus goes to the other direction; a button locked for good never keeps focus waiting (Fable F5)',async()=>{
  const items=()=>[tpl('tpl_p1',{status:'published',pinned:true,pinOrder:1}),tpl('tpl_p2',{status:'published',pinned:true,pinOrder:2})];
  let s;
  s=designServer({rows:[],curation:ledger(items()),fail:action=>{
    if(action==='reorder')s.setCuration(ledger([tpl('tpl_p1',{status:'published',pinned:true,pinOrder:2}),tpl('tpl_p2',{status:'published',pinned:true,pinOrder:1})]));
    return null;
  }});
  const f=await designPage(s);
  const focused=focusRoot(f);
  f.click({clAction:'view',clView:'pinned'});
  f.click({clAction:'tpl-move',clTarget:'tpl:tpl_p2',clDir:'up'});await settle();
  assert.deepEqual(JSON.parse(f.run("JSON.stringify(collectedDesignList('pinned').map(i=>i.id))")),['tpl_p2','tpl_p1']);
  assert.equal(focused.at(-1),'tpl-move-down:tpl:tpl_p2','now first, so focus moves to 아래로');
  // 영영 잠긴 단추: 아무것도 돌지 않으면 맡아 두지 않는다. 위로 · 아래로는 반대 방향으로 간다.
  const moved=[];
  const locked=new Set(['tpl-move-up:tpl:tpl_p2','tpl-remove:tpl:gone']);
  f.context.document.querySelector=sel=>sel==='[data-cl-root]'?{contains:()=>false,querySelector(q){
    const m=/^\[data-cl-key="(.*)"\]$/.exec(q);
    return m?{disabled:locked.has(m[1]),focus(){moved.push(m[1]);}}:null;
  }}:null;
  f.run("collected.focus='tpl-remove:tpl:gone'");f.run('collectedPaint()');
  assert.equal(f.run('collected.focus'),'','a lock with nothing running is dropped');
  assert.deepEqual(moved,[]);
  f.run("collected.focus='tpl-move-up:tpl:tpl_p2'");f.run('collectedPaint()');
  assert.deepEqual(moved,['tpl-move-down:tpl:tpl_p2']);
  assert.equal(f.run('collected.focus'),'');
  // 보내는 중이면 풀릴 때까지 맡아 둔다
  f.run("collected.busy.add('x');collected.focus='tpl-remove:tpl:gone'");f.run('collectedPaint()');
  assert.equal(f.run('collected.focus'),'tpl-remove:tpl:gone');
  f.run("collected.busy.delete('x')");
});

test('design: the first save of a row not yet registered returns focus to the new template button, and a failed save keeps focus in the editor (Fable F5)',async()=>{
  let s,failNext=true;
  s=designServer({curation:ledger([]),fail:action=>{
    if(action!=='save')return null;
    if(failNext){failNext=false;return apiError(503,'SYNK_COLLECTED_STOPPING','잠시 뒤에 다시 해 주세요.');}
    s.setCuration(ledger([tpl('tpl_cur_new1',{sourceId:'awwwards:a',revision:12})]));
    return null;
  }});
  const f=await designPage(s);
  const focused=focusRoot(f);
  f.click({clAction:'tpl-edit',clTarget:'src:awwwards:a'});
  assert.equal(f.run('collected.design.editor.opener'),'tpl-edit:src:awwwards:a');
  await f.run('collectedEditorSave(false)');await settle();
  assert.ok(f.run('collected.design.editor'),'open after the failure');
  assert.equal(focused.at(-1),'tpl-editor-error','focus stays on the error line in the editor');
  assert.match(f.run('collectedDesignModal()'),/<p class="cl-tpl-alert" role="alert" tabindex="-1" data-cl-key="tpl-editor-error">/);
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(f.run('collected.design.editor'),null);
  assert.equal(focused.at(-1),'tpl-edit:tpl:tpl_cur_new1','focus goes to the button of the template just made');
});

test('design: after a 409 conflict the open editor takes the latest revision, and a row that became a template saves by its new id (Fable F6)',async()=>{
  // 템플릿: 판 번호를 맞춘 뒤 다시 저장하면 지나간다
  let s,conflictOnce=true;
  s=designServer({curation:ledger([tpl('tpl_d',{revision:3})]),fail:action=>{
    if(action!=='save'||!conflictOnce)return null;
    conflictOnce=false;s.setCuration(ledger([tpl('tpl_d',{revision:9,status:'draft'})]));
    return apiError(409,'SYNK_DESIGN_TPL_CONFLICT');
  }});
  let f=await designPage(s);
  f.click({clAction:'tpl-edit',clTarget:'tpl:tpl_d'});
  fillEditor(f,{summary:'내 설명'});
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(f.run('collected.design.editor.error'),DESIGN_COPY.conflict);
  assert.equal(f.run('collected.design.editor.revision'),9,'the latest revision is taken');
  assert.equal(f.run('collected.design.editor.fields.summary'),'내 설명','what was typed stays');
  await f.run('collectedEditorSave(false)');await settle();
  assert.deepEqual(s.posts.map(([,body])=>[body.id,body.expectedRevision]),[['tpl_d',3],['tpl_d',9]]);
  assert.equal(f.run('collected.design.editor'),null,'the second save goes through');
  // 미등록 줄: 다른 화면에서 먼저 템플릿이 생겼으면 그 id와 판 번호로 바뀐다
  conflictOnce=true;
  let rowConflict=true;
  s=designServer({curation:ledger([]),fail:action=>{
    if(action!=='save'||!rowConflict)return null;
    rowConflict=false;s.setCuration(ledger([tpl('tpl_cur_other',{sourceId:'awwwards:a',revision:4})]));
    return apiError(409,'SYNK_DESIGN_TPL_CONFLICT');
  }});
  f=await designPage(s);
  const focused=focusRoot(f);
  f.click({clAction:'tpl-publish',clTarget:'src:awwwards:a'});
  await f.run('collectedEditorSave(false)');await settle();
  assert.deepEqual(JSON.parse(f.run('JSON.stringify([collected.design.editor.mode,collected.design.editor.id,collected.design.editor.revision,collected.design.editor.opener])')),
    ['tpl','tpl_cur_other',4,'tpl-publish:tpl:tpl_cur_other']);
  await f.run('collectedEditorSave(false)');await settle();
  assert.equal(s.posts[0][1].sourceId,'awwwards:a');
  assert.deepEqual([s.posts[1][1].id,s.posts[1][1].expectedRevision,'sourceId' in s.posts[1][1]],['tpl_cur_other',4,false]);
  assert.equal(f.run('collected.design.editor'),null);
  assert.equal(focused.at(-1),'tpl-publish:tpl:tpl_cur_other');
});
