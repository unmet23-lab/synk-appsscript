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
const SIX=[['contest','공모전과 지원사업'],['content','콘텐츠 소재'],['info','정보'],['benchmark','벤치마킹'],['design','디자인 참고'],['opensource','오픈소스와 도구']];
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
  return {context,calls,notices,click,submit,posted,run:code=>vm.runInContext(code,context)};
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
  assert.match(page,/공모전부터 오픈소스까지 바깥에서 모은 자료를 칸마다 나눠 두었어요/);
  f.run('collectedPage()');await tick();await tick();
  // 처음 여는 칸은 공모전과 지원사업
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/collected','/api/collected/contest']);
});

test('the six sections show in order with only their 「판단 전」 counts',async()=>{
  const sections=SIX.map(([section,label],i)=>({section,label,ready:true,count:10,undecided:[2,0,1,0,0,4][i]}));
  const f=fixture({api:async path=>path==='/api/collected'?summary({sections}):contestView([])});
  await f.run('collectedLoad()');
  const tabs=f.run('collectedTabs()');
  assert.deepEqual([...tabs.matchAll(/data-cl-section="([a-z]+)"/g)].map(m=>m[1]),SIX.map(([id])=>id));
  for(const [,label] of SIX)assert.ok(tabs.includes(`>${label}`),label);
  assert.match(tabs,/data-cl-section="contest"[^>]*>공모전과 지원사업<span class="cl-tab-count"><span aria-hidden="true">2<\/span><span class="cl-sr">판단 전 2개<\/span><\/span>/);
  assert.match(tabs,/data-cl-section="content"[^>]*>콘텐츠 소재<\/button>/);
  assert.equal(tabs.includes('>10<'),false,'the whole count is never shown');
  assert.match(f.run('collectedBadge()'),/판단 전 7개/);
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
  assert.match(f.run(`collectedTrail(${JSON.stringify(screen('filtered','상금이 없어요'))})`),/<p class="is-filtered"><span class="cl-trail-label">걸러진 까닭<\/span>상금이 없어요 <span class="cl-trail-by">\(gpt-5.5\)<\/span><\/p>/);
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
  assert.match(body,/걸러진 까닭<\/span>지역 제한/);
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

test('「안 씀」 first opens its reasons; a reason button sends the judgment with that text as the memo, and the card moves to 판단함',async()=>{
  const s=server([contest({id:'c:one'}),contest({id:'c:two',deadline:kstDay(9)})],{section:'contest'});
  const f=fixture({api:s.api});await f.run('collectedLoad()');
  f.click({clAction:'decide',clId:'c:one',clStatus:'안 씀'});
  assert.equal(f.posted().length,0,'nothing is sent before a reason');
  let body=f.run('collectedBody()');
  assert.match(body,/data-cl-id="c:one" data-cl-status="안 씀"[^>]*aria-expanded="true"/);
  assert.match(body,/<span class="cl-reasons-lead" aria-hidden="true">아직 남기지 않았어요. 까닭을 골라 주세요<\/span>/);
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
  assert.match(body,/<span class="cl-reasons-lead" aria-hidden="true">까닭<\/span>/);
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
  assert.match(body,/placeholder="안 쓰는 까닭을 한 줄로"/);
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
  assert.match(body,/걸러진 까닭<\/span>지역 제한이 있어요/);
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
  assert.match(f.run(`collectedRun('gpt',${JSON.stringify([job({result:'skipped',code:'zzz-unknown'})])})`),/10:30 회차를 건너뛰었어요. 까닭은 수집 서버 기록에 있어요/);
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
  assert.match(f.run('collectedBody()'),/<div class="cl-inline-error" role="alert">서버가 답하지 않아요<\/div><div class="cl-state"><p><b>아직 받은 판이 없어요/);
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
  assert.match(body,/아직 남기지 않았어요. 까닭을 골라 주세요/);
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
