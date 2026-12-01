import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/collected.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const item=(over={})=>({id:'gh:a/one',title:'one',url:'https://github.com/a/one',source:'GitHub',collectedAt:'2026-12-01',firstSeenAt:'2026-11-27',
  facts:[{label:'라이선스',value:'MIT'},{label:'최근 90일 올림',value:'있음'}],readme:{quote:'pip install one',url:'https://github.com/a/one#readme',matched:true},
  take:{where:'검수 도구',how:'묶음 검수에 붙인다',gain:'',cost:'적음',risk:''},reviewers:['카본','GPT'],localPath:'C:/Users/x/보고.md',decision:null,...over});
const view=(rows=[item()],over={})=>({section:'opensource',label:'오픈소스',ready:true,generatedAt:'2026-12-01T00:00:00.000Z',receivedAt:new Date().toISOString(),canDecide:true,rows,...over});
const summary=(over={})=>({sections:[{section:'design',label:'디자인 참고',ready:false,count:0,undecided:0},{section:'opensource',label:'오픈소스',ready:true,count:1,undecided:1},{section:'contest',label:'공모전',ready:false,count:0,undecided:0}],...over});

function fixture({api,user={id:'u1',role:'admin'},tab='collected'}={}){
  const listeners={},calls=[],notices=[];
  const reply=api||(async path=>path==='/api/collected'?summary():view());
  const context=vm.createContext({
    state:{user,tab},escape,icon:name=>`<svg data-icon="${name}"></svg>`,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>false,
    api:async(...args)=>{calls.push(args);return reply(...args);},
    queueMicrotask,setTimeout,clearTimeout,setInterval:()=>0,CSS:{escape:s=>s},Intl,URL,Date,FormData:class{constructor(f){this.f=f;}get(k){return this.f.values[k];}},
    document:{activeElement:null,visibilityState:'visible',addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null,querySelectorAll:()=>[]},
  });
  vm.runInContext(source,context);
  const click=attrs=>{const target={disabled:false,dataset:attrs,closest:()=>target};for(const fn of listeners.click||[])fn({target});};
  const submit=(id,note)=>{const form={dataset:{clId:id},values:{note},closest:()=>form};for(const fn of listeners.submit||[])fn({target:form,preventDefault(){}});};
  return {context,calls,notices,click,submit,run:code=>vm.runInContext(code,context)};
}

test('only admins outside the demo get the page, and one render reads the summary and the open section once',async()=>{
  const member=fixture({user:{id:'m',role:'member'}});
  assert.equal(member.run('collectedPage()'),'');assert.equal(member.run('collectedBadge()'),'');
  await tick();assert.equal(member.calls.length,0);
  const f=fixture();
  assert.match(f.run('collectedPage()'),/<h1 id="collected-title">수집 자료<\/h1>/);
  f.run('collectedPage()');await tick();await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/collected','/api/collected/design']);
});

test('a card shows the three blocks under their own names, and the reviewers who picked it together',async()=>{
  const f=fixture();f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  assert.match(body,/<p class="cl-block-title">직접 읽은 값<\/p><dl class="cl-facts"><div><dt>라이선스<\/dt><dd>MIT<\/dd><\/div>/);
  assert.match(body,/README에 적힌 것 <span class="cl-check is-ok">README에서 확인함<\/span>/);
  assert.match(body,/가져올 것 <span class="cl-who">카본 · GPT 함께 고름<\/span>/);
  assert.match(body,/<dt>어디에<\/dt><dd>검수 도구<\/dd>/);
  assert.equal(body.includes('<dt>얻는 것</dt>'),false,'empty take lines are not drawn');
  assert.match(body,/12월 1일 수집 · 처음 본 날 11월 27일/);
  assert.match(body,/<a class="cl-link " href="https:\/\/github.com\/a\/one" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">원본 열기/);
  for(const status of ['써 볼 것','써 봄','보류','안 씀'])assert.match(body,new RegExp(`data-cl-status="${status}"[^>]*aria-pressed="false"`));
  assert.match(f.run('collectedBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="cl-sr">판단 전 1개<\/span><\/b>/);
});

test('text is escaped and non-http links are never drawn',async()=>{
  const evil=item({title:'<img src=x onerror=alert(1)>',url:'javascript:alert(1)',facts:[{label:'<b>',value:'"><script>x</script>'}],readme:{quote:'<i>',url:'javascript:2',matched:false}});
  const f=fixture({api:async path=>path==='/api/collected'?summary():view([evil])});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  const body=f.run('collectedBody()');
  for(const bad of ['<img src=x','<script>','<b>','<i>','javascript:'])assert.equal(body.includes(bad),false,bad);
  assert.match(body,/README에서 찾지 못함/);
});

test('pressing a status posts it, shows it as pressed, and clearing posts an empty status',async()=>{
  let current=view();
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/collected')return summary();
    if(path.endsWith('/decision')){current=view([item({decision:body.status?{status:body.status,note:body.note||'',decidedAt:'2026-12-01T01:00:00.000Z'}:null})]);return current;}
    return current;
  }});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'decide',clId:'gh:a/one',clStatus:'안 씀'});await tick();await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(c=>c[0].endsWith('/decision')))),['/api/collected/opensource/decision',{id:'gh:a/one',status:'안 씀'}]);
  let body=f.run('collectedBody()');
  assert.match(body,/data-cl-status="안 씀"[^>]*aria-pressed="true"/);
  assert.match(body,/<span class="cl-badge">안 씀<\/span>/);
  // 메모를 남기면 같은 판단에 메모를 실어 보낸다
  f.click({clAction:'note-open',clId:'gh:a/one'});
  assert.match(f.run('collectedBody()'),/<form class="cl-note-form"/);
  f.submit('gh:a/one','라이선스가 맞지 않음');await tick();await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.filter(c=>c[0].endsWith('/decision')).at(-1))),['/api/collected/opensource/decision',{id:'gh:a/one',status:'안 씀',note:'라이선스가 맞지 않음'}]);
  assert.match(f.run('collectedBody()'),/<p class="cl-note"><span>메모<\/span> 라이선스가 맞지 않음<\/p>/);
  f.click({clAction:'clear',clId:'gh:a/one'});await tick();await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.filter(c=>c[0].endsWith('/decision')).at(-1)))[1],{id:'gh:a/one',status:''});
  body=f.run('collectedBody()');
  assert.equal(/data-cl-action="decide"[^>]*aria-pressed="true"/.test(body),false);
});

test('filters count by decision, the pushing connection cannot pick, and an empty or stale board says why',async()=>{
  const decided=item({id:'gh:a/two',title:'two',decision:{status:'써 봄',note:'',decidedAt:'2026-12-01T00:00:00.000Z'}});
  const f=fixture({api:async path=>path==='/api/collected'?summary():view([item(),decided])});f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'filter',clFilter:'써 봄'});
  const body=f.run('collectedBody()');
  assert.match(body,/data-cl-filter="undecided"[^>]*>판단 전<span class="cl-filter-count">1<\/span>/);
  assert.match(body,/data-cl-filter="써 봄"[^>]*aria-pressed="true">써 봄<span class="cl-filter-count">1<\/span>/);
  assert.equal(body.includes('data-cl-filter="보류"'),false,'empty decision filters stay hidden');
  assert.equal((body.match(/<article class="cl-card/g)||[]).length,1);
  const locked=fixture({api:async path=>path==='/api/collected'?summary():view([item()],{canDecide:false})});locked.run("collected.section='opensource'");await locked.run('collectedLoad()');
  assert.match(locked.run('collectedBody()'),/자동화 연결이라 고를 수 없어요/);
  const empty=fixture({api:async path=>path==='/api/collected'?summary():view([],{ready:false})});await empty.run('collectedLoad()');
  assert.match(empty.run('collectedBody()'),/아직 받은 판이 없어요/);
  const old=fixture({api:async path=>path==='/api/collected'?summary():view([item()],{receivedAt:new Date(Date.now()-5*86400000).toISOString()})});old.run("collected.section='opensource'");await old.run('collectedLoad()');
  assert.match(old.run('collectedBody()'),/나흘 넘게 새 판이 오지 않았어요/);
});

test('switching sections reads that section, and a failed first read offers a retry',async()=>{
  const f=fixture();await f.run('collectedLoad()');
  f.click({clAction:'section',clSection:'opensource'});await tick();await tick();
  assert.equal(f.calls.at(-1)[0],'/api/collected/opensource');
  assert.equal(f.run('collected.section'),'opensource');
  const failed=fixture({api:async()=>{throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});}});
  await failed.run('collectedLoad()');
  assert.match(failed.run('collectedBody()'),/role="alert"><p>서버가 답하지 않아요<\/p><button type="button" class="btn small" data-cl-action="refresh"/);
});

test('section tabs only ever count rows waiting for a decision, and say nothing once a section is all decided (카본 collected-screen A1)',async()=>{
  const f=fixture({api:async path=>path==='/api/collected'?summary({sections:[{section:'design',label:'디자인 참고',ready:true,count:10,undecided:0},{section:'opensource',label:'오픈소스',ready:true,count:10,undecided:1},{section:'contest',label:'공모전',ready:false,count:0,undecided:0}]}):view()});
  await f.run('collectedLoad()');
  const tabs=f.run('collectedTabs()');
  assert.match(tabs,/data-cl-section="opensource"[^>]*>오픈소스<span class="cl-tab-count"><span aria-hidden="true">1<\/span><span class="cl-sr">판단 전 1개<\/span><\/span>/);
  assert.match(tabs,/data-cl-section="design"[^>]*>디자인 참고<\/button>/);
  assert.equal(tabs.includes('>10<'),false);
});

test('opening a note focuses its input, closing returns to the open button, and the note being typed survives a save that repaints or fails (카본 collected-screen A2 · A4)',async()=>{
  const decided=item({decision:{status:'보류',note:'',decidedAt:'2026-12-01T00:00:00.000Z'}});
  let fail=true,current=view([decided]);
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/collected')return summary();
    if(path.endsWith('/decision')){if(fail)throw Object.assign(new Error('잠시 뒤 다시 해 주세요'),{status:500});current=view([item({decision:{status:body.status,note:body.note||'',decidedAt:'2026-12-01T01:00:00.000Z'}})]);return current;}
    return current;
  }});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'note-open',clId:'gh:a/one'});
  assert.equal(f.run('collected.focus'),'note-input:gh:a/one');
  let body=f.run('collectedBody()');
  assert.match(body,/<input id="cl-note-gh:a\/one" name="note" maxlength="300" data-cl-key="note-input:gh:a\/one"/);
  assert.match(body,/data-cl-action="note-close"[^>]*data-cl-key="note-close:gh:a\/one"/);
  // 입력한 글은 다시 그려도 남는다
  f.run(`collected.drafts.set('opensource:gh:a/one','라이선스 확인 필요')`);
  assert.match(f.run('collectedBody()'),/value="라이선스 확인 필요"/);
  // 저장이 실패해도 쓴 글과 편집이 남는다
  f.submit('gh:a/one','라이선스 확인 필요 ');await tick();await tick();
  assert.equal(f.notices.at(-1),'잠시 뒤 다시 해 주세요');
  body=f.run('collectedBody()');
  assert.match(body,/<form class="cl-note-form"/);assert.match(body,/value="라이선스 확인 필요"/);
  // 저장되면 편집을 닫고 메모를 보인다
  fail=false;f.submit('gh:a/one','라이선스 확인 필요');await tick();await tick();
  body=f.run('collectedBody()');
  assert.equal(body.includes('<form class="cl-note-form"'),false);assert.match(body,/<p class="cl-note"><span>메모<\/span> 라이선스 확인 필요<\/p>/);
  assert.equal(f.run("collected.drafts.has('opensource:gh:a/one')"),false);
  f.click({clAction:'note-open',clId:'gh:a/one'});f.click({clAction:'note-close',clId:'gh:a/one'});
  assert.equal(f.run('collected.focus'),'note:gh:a/one');
});

test('a failed refresh on a section without a board shows the error there, and switching sections drops the old error (카본 collected-screen A3)',async()=>{
  let fail=false;
  const f=fixture({api:async path=>{if(fail)throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});return path==='/api/collected'?summary():view([],{ready:false});}});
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
  const f=fixture({tab:'home',api:async path=>{if(path==='/api/collected'){await held;return summary();}return view([],{ready:false});}});
  f.run('collectedBadge()');await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/collected']);
  f.run("state.tab='collected'");f.run('collectedPage()');await tick();
  release();await tick();await tick();await tick();await tick();
  assert.equal(f.calls.some(c=>c[0]==='/api/collected/design'),true);
  assert.match(f.run('collectedBody()'),/아직 받은 판이 없어요/);
});

test('only a note editor visible in this section and filter holds the minute refresh, and rows gone from the board drop their editors (Fable collected-screen F5)',async()=>{
  let rows=[item(),item({id:'gh:a/two',title:'two'})];
  const f=fixture({api:async path=>path==='/api/collected'?summary():view(rows)});
  f.run("collected.section='opensource'");await f.run('collectedLoad()');
  f.click({clAction:'note-open',clId:'gh:a/two'});
  assert.equal(f.run('collectedNotesOpen()'),true);
  // 다른 칸으로 옮기면 그 메모 칸은 주기 읽기를 붙잡지 않는다
  f.run("collected.section='design'");assert.equal(f.run('collectedNotesOpen()'),false);
  f.run("collected.section='opensource'");
  // 거름으로 그 줄이 가려져도 붙잡지 않는다
  f.run("collected.filter='써 봄'");assert.equal(f.run('collectedNotesOpen()'),false);
  f.run("collected.filter='all'");
  // 다음 판에서 그 줄이 빠지면 메모 칸과 초안을 지운다
  f.run("collected.drafts.set('opensource:gh:a/two','쓰던 글')");
  rows=[item()];await f.run('collectedLoad({quiet:true})');
  assert.equal(f.run("collected.notes.has('opensource:gh:a/two')"),false);
  assert.equal(f.run("collected.drafts.has('opensource:gh:a/two')"),false);
});
