// ACADEMY 강사 화면(public/shift-trainers.js) 시험. 견주기 규칙은 설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 4절 표를 따른다.
// 강사와 공고는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/shift-trainers.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TODAY='2026-12-18';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function element(id){
  return {id,dataset:{},innerHTML:'',scrollTop:0,hidden:false,value:'',children:[],focus(){},blur(){},select(){},scrollIntoView(){},contains:()=>false,querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null,classList:{contains:()=>false},getBoundingClientRect:()=>({left:0,top:0,bottom:0,width:0,height:0}),addEventListener(){},setAttribute(){},append(){}};
}
function fixture({user={id:'u1',role:'admin'},demo=false,allowed=true,api}={}){
  const listeners={},calls=[],notices=[],elements={};
  const context=vm.createContext({
    state:{user,tab:'trainers'},escape,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>demo,waViewAllowed:view=>view!=='trainers'||allowed,
    api:async(...args)=>{calls.push(args);return api?api(...args):args[0]==='/api/collected/lecturer'?{section:'lecturer',ready:true,canDecide:true,rows:[]}:{items:[],archivedCount:0,total:0,limit:300};},
    render:()=>{},selectWorkspaceView:()=>{},Intl,URL,Date,Promise,queueMicrotask,setTimeout,clearTimeout,requestAnimationFrame:fn=>fn(),
    crypto:{randomUUID:()=>'00000000-0000-4000-8000-000000000001'},
    window:{innerWidth:1440,innerHeight:900,addEventListener(){},open(){}},
    document:{body:element('body'),activeElement:null,addEventListener(type,fn){(listeners[type]||=[]).push(fn);},getElementById:id=>elements[id]||=element(id),querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>element('')},
  });
  vm.runInContext(source,context);
  const run=code=>vm.runInContext(code,context);
  const key=(code,target=context.document.body,extra={})=>{const event={code,key:extra.key||'',target,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,isComposing:false,defaultPrevented:false,prevented:false,preventDefault(){this.prevented=true;},...extra};for(const fn of listeners.keydown||[])fn(event);return event;};
  return {context,run,calls,notices,elements,key,listeners};
}
const trainer=(over={})=>({id:'tr_'+(over.id||'a').padEnd(16,'0'),revision:1,archived:false,name:'합성 강사',stage:'active',kind:'freelance',cohort:'',phone:'',email:'',homeRegion:'',regions:['seoul'],
  subjects:[{key:'docs',level:'can',certifiedAt:'',expiresAt:''}],audiences:[],feeWish:null,feeNote:'',availability:'',career:'',credentials:'',links:[],history:[],evaluations:[],nextAction:null,consent:'unknown',consentAt:'',note:'',
  createdAt:'2026-12-18T00:00:00.000Z',updatedAt:'2026-12-18T00:00:00.000Z',createdBy:'u1',updatedBy:'u1',...over,...(over.id?{id:'tr_'+over.id.padEnd(16,'0')}:{})});
const posting=(over={})=>({id:'lec:'+(over.id||'1'),title:over.title||'AI 문서 작성 강사 모집',url:'https://example.test/notice',source:'합성 공고 게시판',collectedAt:'2026-12-17',firstSeenAt:'2026-12-17',
  facts:Object.entries({'기관':'합성 구청','모집 분야':'AI 문서',...(over.facts||{})}).filter(([,value])=>value!==null).map(([label,value])=>({label,value})),
  summary:over.summary||'',take:{where:'',how:'',gain:'',cost:'',risk:''},reviewers:['gpt'],foundBy:['gpt'],deadline:over.deadline===undefined?'2026-12-24':over.deadline,
  screen:over.screen||{status:'pass',reason:'',by:'gpt',at:'2026-12-17T00:00:00.000Z'},decision:over.decision||null});
const place=(f,region,mode)=>JSON.parse(f.run(`JSON.stringify(trPostingPlace(${JSON.stringify(posting({facts:{'지역':region,'강의 방식':mode??null}}))}))`));
const match=(f,row,items)=>JSON.parse(f.run(`(()=>{const m=trMatchPosting(${JSON.stringify(row)},${JSON.stringify(items)},'${TODAY}');return JSON.stringify({keys:m.keys,counted:m.counted.map(t=>t.name),growing:m.growing.map(t=>t.name),expired:m.expired.map(t=>t.name)});})()`));

test('지역 글은 조각마다 읽고, 시도 별칭과 「광주」 규칙을 따른다',()=>{
  const f=fixture();
  const sidos=(region,mode)=>place(f,region,mode).sidos;
  assert.deepEqual(sidos('서울특별시 강남구'),['seoul']);
  assert.deepEqual(sidos('서울시'),['seoul']);
  assert.deepEqual(sidos('전북특별자치도 전주시'),['jeonbuk']);
  assert.deepEqual(sidos('전라북도'),['jeonbuk']);
  assert.deepEqual(sidos('강원특별자치도'),['gangwon']);
  assert.deepEqual(sidos('제주도'),['jeju']);
  assert.deepEqual(sidos('세종시'),['sejong']);
  assert.deepEqual(sidos('충청남도 천안시'),['chungnam']);
  assert.deepEqual(sidos('경상북도'),['gyeongbuk']);
  // 「광주」는 그 조각에 「경기」가 있으면 경기, 없으면 광주광역시
  assert.deepEqual(sidos('경기 광주시'),['gyeonggi']);
  assert.deepEqual(sidos('광주광역시 북구'),['gwangju']);
  assert.deepEqual(sidos('경기 수원시, 광주 북구'),['gwangju','gyeonggi']);
  assert.deepEqual(sidos('서울·경기'),['seoul','gyeonggi']);
  assert.deepEqual(sidos('서울/부산'),['seoul','busan']);
  assert.deepEqual(sidos('서울 및 인천'),['seoul','incheon']);
  // 지역이 없거나 「전국」이면 지역 조건이 없다. 알아보지 못한 글도 조건 없이 보고 그 사실을 표시한다
  assert.deepEqual(place(f,null),{any:true,unknown:false,sidos:[],online:false,mode:''});
  assert.equal(place(f,'전국').any,true);assert.equal(place(f,'전국(온라인 포함)').any,true);
  assert.deepEqual([place(f,'본사 회의실').any,place(f,'본사 회의실').unknown],[true,true]);
  // 온라인: 지역 글이 「온라인」이거나 강의 방식에 온라인, 비대면, 화상, 혼합이 있으면
  assert.deepEqual([place(f,'온라인').any,place(f,'온라인').online],[false,true]);
  assert.equal(place(f,'비대면').online,true);
  assert.equal(place(f,'서울','화상(줌)').online,true);
  assert.equal(place(f,'서울','온라인 실시간').online,true);
  assert.equal(place(f,'서울','혼합').online,true);
  assert.equal(place(f,'서울','대면').online,false);
});

test('과목은 제목, 모집 분야, 요약의 낱말로 알아본다',()=>{
  const f=fixture();
  const keys=row=>Array.from(f.run(`trPostingSubjects(${JSON.stringify(row)})`));
  assert.deepEqual(keys(posting({title:'ChatGPT 활용 특강',facts:{'모집 분야':null}})),['ai-basics']);
  assert.deepEqual(keys(posting({title:'생성형 AI로 업무 효율 높이기',facts:{'모집 분야':null}})),['ai-basics','docs']);
  assert.deepEqual(keys(posting({title:'강사 모집',facts:{'모집 분야':'유튜브 숏폼 제작'}})),['video']);
  assert.deepEqual(keys(posting({title:'강사 모집',facts:{'모집 분야':null},summary:'소상공인 대상 SNS 홍보 교육'})),['marketing','startup']);
  assert.deepEqual(keys(posting({title:'어르신 스마트폰 키오스크 교육',facts:{'모집 분야':null}})),['digital']);
  assert.deepEqual(keys(posting({title:'2027년 상반기 외부 강사 인력풀 모집',facts:{'모집 분야':null}})),[]);
});

test('견주기: 세는 강사는 대표, 활동, 배정 후보뿐. 양성과 후보는 「양성 중」, 쉬는 중과 끝남, 보관은 빼고, 인정이 끝난 과목으로만 맞으면 「인정 만료」',()=>{
  const f=fixture();
  const expired={key:'docs',level:'certified',certifiedAt:'2026-01-01',expiresAt:'2026-07-01'};
  const items=[
    trainer({id:'a',name:'서울 활동'}),
    trainer({id:'b',name:'부산 대표',stage:'lead',regions:['busan']}),
    trainer({id:'c',name:'서울 쉬는 중',stage:'resting'}),
    trainer({id:'d',name:'서울 끝남',stage:'ended'}),
    trainer({id:'e',name:'서울 양성',stage:'training'}),
    trainer({id:'f',name:'서울 인정 만료',stage:'assignable',subjects:[expired]}),
    trainer({id:'g',name:'서울 만료와 특강',subjects:[{key:'ai-basics',level:'can',certifiedAt:'',expiresAt:''},expired]}),
    trainer({id:'h',name:'온라인만',regions:['online']}),
    trainer({id:'i',name:'서울 보관',archived:true}),
    trainer({id:'j',name:'온라인 후보',stage:'candidate',regions:['online']}),
    trainer({id:'k',name:'서울 영상',subjects:[{key:'video',level:'can',certifiedAt:'',expiresAt:''}]}),
    trainer({id:'l',name:'서울 인정 유효',subjects:[{key:'docs',level:'certified',certifiedAt:'2026-12-01',expiresAt:'2027-06-01'}]}),
  ];
  const seoulDocs=match(f,posting({facts:{'지역':'서울 마포구','강의 방식':'대면'}}),items);
  assert.deepEqual(seoulDocs.keys,['docs']);
  assert.deepEqual(seoulDocs.counted,['서울 활동','서울 인정 유효']);
  assert.deepEqual(seoulDocs.growing,['서울 양성']);
  assert.deepEqual(seoulDocs.expired,['서울 인정 만료','서울 만료와 특강']);
  // 다른 과목이 맞으면 인정 만료가 아니다
  const both=match(f,posting({title:'AI 특강과 보고서 작성',facts:{'지역':'서울','모집 분야':'AI 특강, 문서'}}),items);
  assert.ok(both.counted.includes('서울 만료와 특강'));assert.ok(!both.expired.includes('서울 만료와 특강'));
  // 온라인 공고는 online 강사도 센다
  const online=match(f,posting({facts:{'지역':'온라인','강의 방식':'온라인'}}),items);
  assert.deepEqual(online.counted,['온라인만']);assert.deepEqual(online.growing,['온라인 후보']);
  // 혼합 공고는 지역이 맞는 강사와 online 강사를 모두 센다(셋째 회차 검수)
  const mixed=match(f,posting({facts:{'지역':'서울','강의 방식':'혼합'}}),items);
  assert.deepEqual(mixed.counted,['서울 활동','온라인만','서울 인정 유효']);
  assert.deepEqual(mixed.growing,['서울 양성','온라인 후보']);
  // 대면 서울 공고에는 online만 있는 강사가 맞지 않는다
  assert.equal(seoulDocs.counted.includes('온라인만'),false);
  // 지역이 없거나 전국이면 과목만 본다
  const anywhere=match(f,posting({facts:{'지역':'전국'}}),items);
  assert.deepEqual(anywhere.counted,['서울 활동','부산 대표','온라인만','서울 인정 유효']);
  assert.deepEqual(match(f,posting({facts:{'지역':null}}),items).counted,anywhere.counted);
  // 과목을 알아보지 못하면 지역만 본다
  const unknown=match(f,posting({title:'외부 강사 인력풀 모집',facts:{'모집 분야':null,'지역':'서울'}}),items);
  assert.deepEqual(unknown.keys,[]);assert.deepEqual(unknown.counted,['서울 활동','서울 인정 만료','서울 만료와 특강','서울 영상','서울 인정 유효']);
});

test('강사 한 사람에게 어울리는 공고: 걸러진 공고, 지난 공고, 「안 씀」, 과목을 모르는 공고는 빼고 마감이 가까운 순, 상시 모집은 뒤',()=>{
  const f=fixture();
  const rows=[
    posting({id:'late',deadline:'2026-12-30'}),
    posting({id:'open',deadline:''}),
    posting({id:'soon',deadline:'2026-12-19'}),
    posting({id:'past',deadline:'2026-12-10'}),
    posting({id:'filtered',screen:{status:'filtered',reason:'자격이 맞지 않아요'}}),
    posting({id:'expired',screen:{status:'expired',reason:'지난 공고'}}),
    posting({id:'no',decision:{status:'안 씀',note:'',decidedAt:'2026-12-17T00:00:00.000Z'}}),
    posting({id:'try',decision:{status:'써 볼 것',note:'',decidedAt:'2026-12-17T00:00:00.000Z'}}),
    posting({id:'pool',title:'외부 강사 인력풀',facts:{'모집 분야':null}}),
    posting({id:'busan',facts:{'지역':'부산'}}),
    posting({id:'cancel',deadline:'',facts:{'바뀐 점':'모집 취소'}}),
  ];
  const ids=Array.from(f.run(`trTrainerPostings(${JSON.stringify(trainer())},${JSON.stringify(rows)},'${TODAY}').map(row=>row.id)`));
  assert.deepEqual(ids,['lec:soon','lec:try','lec:late','lec:open']);
  assert.deepEqual(Array.from(f.run(`trTrainerPostings(${JSON.stringify(trainer({archived:true}))},${JSON.stringify(rows)},'${TODAY}')`)),[]);
});

test('마감 표시와 인정 날짜 계산',()=>{
  const f=fixture();
  const due=day=>JSON.parse(f.run(`JSON.stringify(trDue(${JSON.stringify(day)},'${TODAY}'))`));
  assert.deepEqual(due(''),{text:'상시 모집',kind:'open'});
  assert.deepEqual(due(null),{text:'상시 모집',kind:'open'});
  // 마감 없는 정정 공지(수집 서버 c 검수 GA2): 마감이 있으면 바뀐 점이 있어도 마감대로 보인다
  const note=day=>JSON.parse(f.run(`JSON.stringify(trDue(${JSON.stringify(day)},'${TODAY}',true))`));
  assert.deepEqual(note(''),{text:'정정 공지',kind:'note'});
  assert.deepEqual(note('2026-12-20'),{text:'D-2',kind:'soon'});
  const notice=row=>f.run(`trIsNotice(${JSON.stringify(row)})`);
  assert.equal(notice(posting({deadline:'',facts:{'바뀐 점':'모집 취소'}})),true);
  assert.equal(notice(posting({deadline:'2026-12-24',facts:{'바뀐 점':'마감 연장'}})),false);
  assert.equal(notice(posting({deadline:'',facts:{'바뀐 점':' '}})),false);
  assert.equal(notice(posting({deadline:''})),false);
  assert.deepEqual(due('2026-12-18'),{text:'오늘 마감',kind:'soon'});
  assert.deepEqual(due('2026-12-20'),{text:'D-2',kind:'soon'});
  assert.deepEqual(due('2026-12-31'),{text:'D-13',kind:'later'});
  assert.deepEqual(due('2026-12-01'),{text:'마감 지남',kind:'past'});
  assert.equal(f.run("trAddMonths('2026-08-31',6)"),'2027-02-28');
  assert.equal(f.run("trAddMonths('2026-12-18',6)"),'2027-06-18');
  assert.equal(f.run(`trDayText('2026-12-19','${TODAY}')`),'내일');
  assert.equal(f.run(`trDayText('2027-01-05','${TODAY}')`),'2027년 1월 5일');
  assert.equal(f.run(`trCertExpired({level:'certified',expiresAt:'2026-12-17'},'${TODAY}')`),true);
  assert.equal(f.run(`trCertExpired({level:'certified',expiresAt:'2026-12-18'},'${TODAY}')`),false,'끝나는 날까지는 유효');
  assert.equal(f.run(`trCertExpired({level:'can',expiresAt:'2026-01-01'},'${TODAY}')`),false);
});

test('관리자만, 체험 화면 밖에서만 화면을 그린다',()=>{
  assert.equal(fixture({user:{id:'u2',role:'member'}}).run('trainersPage()'),'');
  assert.equal(fixture({demo:true}).run('trainersPage()'),'');
  assert.equal(fixture({allowed:false}).run('trainersPage()'),'');
  assert.equal(fixture({user:null}).run('trainersPage()'),'');
  const page=fixture().run('trainersPage()');
  assert.match(page,/id="tr-app"/);assert.match(page,/role="tablist"/);assert.match(page,/class="ws-inbox tr-inbox"/);assert.match(page,/id="tr-props"/);
  assert.equal(/style=/.test(page),false,'CSP가 막는 인라인 style을 쓰지 않는다');
});

test('편집 글은 숫자를 글로 두었다가 보낼 때 바꾸고, 빈 줄은 버린다',()=>{
  const f=fixture();
  const item=trainer({feeWish:150000,history:[{date:'2026-11-20',org:'합성 구청',subject:'',hours:2.5,learners:20,note:''}],evaluations:[{date:'',kind:'demo',score:8,note:''}],nextAction:{date:'2026-12-20',text:'묻기'}});
  const back=JSON.parse(f.run(`JSON.stringify(trDraftToTrainer(trDraftFrom(${JSON.stringify(item)})))`));
  for(const field of ['name','stage','kind','regions','subjects','feeWish','history','evaluations','nextAction','consent'])assert.deepEqual(back[field],item[field],field);
  const draft=JSON.parse(f.run(`JSON.stringify(trDraftFrom(${JSON.stringify(item)}))`));
  assert.equal(draft.feeWish,'150000');assert.equal(draft.history[0].hours,'2.5');
  const cleaned=JSON.parse(f.run(`(()=>{const d=trBlankDraft();d.name=' 합성 ';d.feeWish='150,000원';d.links=[{label:'',url:''}];d.history=[{date:'',org:'',subject:'',hours:'',learners:'',note:''}];return JSON.stringify(trDraftToTrainer(d));})()`));
  assert.equal(cleaned.name,'합성');assert.equal(cleaned.feeWish,150000);assert.deepEqual(cleaned.links,[]);assert.deepEqual(cleaned.history,[]);assert.equal(cleaned.nextAction,null);
  assert.throws(()=>f.run("(()=>{const d=trBlankDraft();d.name='x';d.feeWish='십오만';return trDraftToTrainer(d);})()"),/숫자로 적어/);
  // 강의 시간 · 점수는 소수 한 자리까지(서버와 같은 규칙 — 더 긴 소수를 반올림해 몰래 바꾸지 않는다)
  assert.throws(()=>f.run("(()=>{const d=trBlankDraft();d.name='x';d.history=[{date:'',org:'합성 학교',subject:'',hours:'1.25',learners:'',note:''}];return trDraftToTrainer(d);})()"),/소수 한 자리/);
  assert.throws(()=>f.run("(()=>{const d=trBlankDraft();d.name='x';d.evaluations=[{date:'',kind:'demo',score:'9.75',note:''}];return trDraftToTrainer(d);})()"),/소수 한 자리/);
  assert.equal(JSON.parse(f.run("JSON.stringify((()=>{const d=trBlankDraft();d.name='x';d.evaluations=[{date:'',kind:'demo',score:'9.5',note:''}];return trDraftToTrainer(d);})())")).evaluations[0].score,9.5);
  // 인정 강사로 바꾸면 받은 날은 오늘, 끝나는 날은 여섯 달 뒤
  const filled=JSON.parse(f.run(`(()=>{const d=trBlankDraft();d.subjects=[{key:'docs',level:'can',certifiedAt:'',expiresAt:''}];trSetPath(d,'subject.level','certified',{dataset:{trKey:'docs'}});return JSON.stringify(d.subjects[0]);})()`));
  assert.equal(filled.level,'certified');assert.equal(filled.certifiedAt,f.run('trToday()'));assert.equal(filled.expiresAt,f.run(`trAddMonths(trToday(),6)`));
});

test('글쇠: 메모 칸에서 친 J, K, N, E, /는 아무 일도 하지 않고, 목록에서는 다음 줄로 간다',async()=>{
  const items=[trainer({id:'a',name:'가 강사'}),trainer({id:'b',name:'나 강사'}),trainer({id:'c',name:'다 강사'})];
  const f=fixture({api:async path=>path==='/api/collected/lecturer'?{section:'lecturer',ready:true,canDecide:true,rows:[]}:{items,archivedCount:0,total:3,limit:300}});
  f.elements['tr-app']={...f.context.document.getElementById('tr-app'),dataset:{trTab:'roster'}};
  f.run('trainersPage()');await tick();await tick();
  assert.equal(f.run('trainers.roster.items.length'),3);assert.equal(f.run('trainers.sel'),items[0].id);
  f.run(`trainers.sel='${items[0].id}';trStartEditState('${items[0].id}')`);
  const memo={tagName:'TEXTAREA',id:'tr-f-note',closest:()=>null,classList:{contains:()=>false}};
  for(const code of ['KeyJ','KeyK','KeyN','KeyE','Slash'])assert.equal(f.key(code,memo).prevented,false,code);
  assert.equal(f.run('trainers.sel'),items[0].id);assert.equal(f.run('trainers.edit.id'),items[0].id);
  // 고치던 글이 없으면 J는 다음 줄로
  f.run('trainers.edit=null');
  assert.equal(f.key('KeyJ').prevented,true);assert.equal(f.run('trainers.sel'),items[1].id);
  assert.equal(f.key('KeyK').prevented,true);assert.equal(f.run('trainers.sel'),items[0].id);
  // 고치던 글이 있으면 다른 줄로 가기 전에 묻는다(창은 화면 틀의 modal)
  let asked='';f.context.modal=title=>{asked=title;};
  f.run(`trStartEditState('${items[0].id}');trainers.edit.draft.note='쓰던 메모'`);
  f.key('KeyJ');
  assert.equal(asked,'고치던 글이 있어요');assert.equal(f.run('trainers.sel'),items[0].id,'답하기 전에는 그대로');
  assert.equal(typeof f.run('trainers.pending'),'function');
  // 버리기를 고르면 다음 줄로 간다
  f.context.closeModal=()=>{};
  const drop={disabled:false,dataset:{trAction:'leave-drop'},closest:()=>drop};
  f.elements.overlay={...f.context.document.getElementById('overlay'),contains:node=>node===drop};
  for(const fn of f.listeners.click||[])fn({target:drop});
  assert.equal(f.run('trainers.edit'),null);assert.equal(f.run('trainers.sel'),items[1].id);
});

test('모집 공고 목록은 마감 묶음으로 나누고, 상시 모집 공고에 「상시 모집」을 보이며 줄마다 맞는 강사 수를 적는다',async()=>{
  const rows=[posting({id:'soon',deadline:'2099-01-02'}),posting({id:'open',deadline:''}),posting({id:'old',deadline:'2020-01-01'})];
  const items=[trainer({id:'a',name:'가 강사'})];
  const f=fixture({api:async path=>path==='/api/collected/lecturer'?{section:'lecturer',ready:true,canDecide:true,rows}:{items,archivedCount:0,total:1,limit:300}});
  f.run("trainers.tab='postings'");f.run('trainersPage()');await tick();await tick();
  const body=f.run('trListBodyHtml()');
  assert.ok(body.indexOf('다가오는 마감')<body.indexOf('상시 모집')&&body.indexOf('상시 모집')<body.indexOf('지난 마감'));
  assert.match(body,/id="tr-prow-lec:open"[\s\S]*?<span class="ws-rtime">상시 모집<\/span>/);
  assert.match(body,/<span class="tr-rn">맞는 강사 1명<\/span>/);
  f.run("trainers.psel='lec:open'");
  const detail=f.run('trPostingDetailHtml()');
  assert.match(detail,/상시 모집이에요/);assert.match(detail,/rel="noopener noreferrer"/);assert.match(detail,/어울리는 강사/);
  assert.equal(/style=/.test(body+detail),false);
});

test('마감 없는 정정 공지는 「상시 모집」이 아니라 「정정 공지」 묶음에 두고, 강사 수를 세지 않으며 자세히에서 바뀐 점을 보라고 알린다(수집 서버 c 검수 GA2)',async()=>{
  const rows=[posting({id:'soon',deadline:'2099-01-02'}),posting({id:'open',deadline:''}),posting({id:'cancel',title:'AI 문서 작성 강사 모집 취소 공고',deadline:'',facts:{'바뀐 점':'모집 취소(처음 공고: AI 문서 작성 강사 모집)'}}),posting({id:'old',deadline:'2020-01-01'})];
  const items=[trainer({id:'a',name:'가 강사'})];
  const f=fixture({api:async path=>path==='/api/collected/lecturer'?{section:'lecturer',ready:true,canDecide:true,rows}:{items,archivedCount:0,total:1,limit:300}});
  f.run("trainers.tab='postings'");f.run('trainersPage()');await tick();await tick();
  const body=f.run('trListBodyHtml()');
  const at=label=>body.indexOf(`<h3 class="ws-grp">${label}<`);
  assert.ok(at('다가오는 마감')>=0&&at('다가오는 마감')<at('상시 모집')&&at('상시 모집')<at('정정 공지')&&at('정정 공지')<at('지난 마감'));
  const row=id=>{const rest=body.slice(body.indexOf(`id="tr-prow-${id}"`));return rest.slice(0,rest.indexOf('</button>'));};
  assert.match(row('lec:cancel'),/<span class="ws-rtime">정정 공지<\/span>/);
  assert.doesNotMatch(row('lec:cancel'),/tr-rn/,'정정 공지 줄에는 강사 수를 적지 않는다');
  assert.match(row('lec:open'),/<span class="ws-rtime">상시 모집<\/span>[\s\S]*<span class="tr-rn">맞는 강사 1명<\/span>/);
  f.run("trainers.psel='lec:cancel'");
  const detail=f.run('trPostingDetailHtml()');
  assert.match(detail,/마감 날짜가 없는 정정 공지예요\. 무엇이 바뀌었는지는 바뀐 점에 있어요\./);
  assert.match(detail,/<dt>바뀐 점<\/dt>/);
  const ctx=f.run('trPropsHtml()');
  assert.match(ctx,/정정 공지라 강사를 견주지 않아요/);assert.doesNotMatch(ctx,/가 강사/);
  assert.equal(/style=/.test(body+detail+ctx),false);
});

// 브라우저 확인에서 「보관 되돌리기」 직후 60초마다 도는 새로 받기가 옛 목록으로 되살린 강사를 지운 일(12-18)의 재발 막기
test('받는 사이 화면에서 바꾼 것은 늦게 온 옛 목록이 덮지 않고, 곧바로 다시 받는다',async()=>{
  const a=trainer({id:'a',name:'합성 가 강사'}),b=trainer({id:'b',name:'합성 나 강사'}),queues={};
  const api=(path,body)=>{
    if(path==='/api/collected/lecturer/decision')return Promise.resolve({section:'lecturer',ready:true,canDecide:true,rows:[posting({id:'1',decision:{status:body.status,note:'',decidedAt:'2026-12-18T01:00:00.000Z'}})]});
    return new Promise(resolve=>(queues[path]||=[]).push(resolve));
  };
  const answer=(path,data)=>queues[path].shift()(data);
  const f=fixture({api});
  const names=()=>JSON.parse(f.run('JSON.stringify(trainers.roster.items.map(t=>t.name))'));
  f.run('trainersSync()');
  const first=f.run('trLoadRoster()');answer('/api/shift-trainers',{items:[a],archivedCount:1,total:2,limit:300});await first;
  assert.deepEqual(names(),['합성 가 강사']);
  // 옛 목록을 받는 사이에 화면에서 b를 되살린다. 늦게 온 옛 목록(b 없음)은 버린다
  const stale=f.run('trLoadRoster()');
  f.run(`trUpsert(trainers.roster.items,${JSON.stringify(b)})`);
  answer('/api/shift-trainers',{items:[a],archivedCount:1,total:2,limit:300});await stale;
  assert.deepEqual(names(),['합성 가 강사','합성 나 강사']);
  await tick();
  assert.equal(queues['/api/shift-trainers'].length,1,'the roster is read again at once');
  answer('/api/shift-trainers',{items:[a,b],archivedCount:0,total:2,limit:300});await tick();
  assert.deepEqual(names(),['합성 가 강사','합성 나 강사']);
  // 받는 중에 다시 받기를 부탁받으면 지금 받기가 끝난 뒤 한 번 더 받는다
  const busy=f.run('trLoadRoster()');f.run('trLoadRoster()');
  answer('/api/shift-trainers',{items:[a,b],archivedCount:0,total:2,limit:300});await busy;await tick();
  assert.equal(queues['/api/shift-trainers'].length,1,'a read asked for during a read runs after it');
  answer('/api/shift-trainers',{items:[a,b],archivedCount:0,total:2,limit:300});await tick();
  // 공고 판도 같다: 판단으로 받은 새 판을 그 전에 떠난 옛 판이 덮지 않는다
  const board=f.run('trLoadBoard()');answer('/api/collected/lecturer',{section:'lecturer',ready:true,canDecide:true,rows:[posting({id:'1'})]});await board;
  const staleBoard=f.run('trLoadBoard()');
  await f.run("trDecide(trainers.board.data.rows[0],'써 볼 것')");
  answer('/api/collected/lecturer',{section:'lecturer',ready:true,canDecide:true,rows:[posting({id:'1'})]});await staleBoard;
  assert.equal(f.run('trainers.board.data.rows[0].decision?.status'),'써 볼 것');
  await tick();
  assert.equal(queues['/api/collected/lecturer'].length,1,'the board is read again at once');
});

// ── 화면 사슬(강사관리-워크스페이스화면-20261218) 카본 지적 고침 ──
const dayShift=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const press=(f,action,extra={})=>{const node={disabled:false,dataset:{trAction:action,...extra},closest:()=>node};f.elements.overlay={...f.context.document.getElementById('overlay'),contains:n=>n===node};for(const fn of f.listeners.click||[])fn({target:node});};
const onRoster=f=>{f.elements['tr-app']={...f.context.document.getElementById('tr-app'),dataset:{trTab:'roster'}};};

test('화면 검수 B13 · B7 · B9 · B12 · B10 · B8: 글 만들기는 전역 escape에 기대지 않고, 없는 시각을 짓지 않으며, 있는 날만으로 인정 기간을 쓰고, http(s) 주소만 링크로 그리며, 받침에 맞는 조사를 쓴다',()=>{
  const f=fixture();
  f.context.escape=()=>'BROKEN';
  assert.equal(f.run(`trEsc('<b>"x"&\\'y\\'')`),'&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;','B13');
  assert.equal(f.run("trWhen('2026-12-18')"),'2026년 12월 18일','B7 날짜만');
  assert.equal(f.run("trWhen('2026-12-18T01:00:00.000Z')"),'2026년 12월 18일 10:00','B7 시각');
  assert.equal(f.run("trCertSpan({certifiedAt:'2026-12-18',expiresAt:''})"),'2026년 12월 18일부터');
  assert.equal(f.run("trCertSpan({certifiedAt:'',expiresAt:'2027-06-18'})"),'2027년 6월 18일까지');
  assert.equal(f.run("trCertSpan({certifiedAt:'2026-12-18',expiresAt:'2027-06-18'})"),'2026년 12월 18일부터 2027년 6월 18일까지');
  const t=trainer({id:'cert',subjects:[{key:'docs',level:'certified',certifiedAt:'2026-12-18',expiresAt:''},{key:'automation',level:'certified',certifiedAt:'',expiresAt:'2027-06-18'}],
    links:[{label:'몰래',url:'javascript:alert(1)'},{label:'포트폴리오',url:'https://example.test/p'}]});
  f.run(`trainers.roster.items=[${JSON.stringify(t)}];trainers.roster.loaded=true;trainers.sel='${t.id}';trainers.board.loaded=true;trainers.board.data={ready:true,rows:[]}`);
  const html=f.run('trTrainerDetailHtml()');
  assert.match(html,/2026년 12월 18일부터</,'B9 받은 날만');assert.match(html,/2027년 6월 18일까지</,'B9 끝나는 날만');assert.doesNotMatch(html,/부터 까지/,'B9');
  assert.doesNotMatch(html,/href="javascript:/i,'B12');assert.match(html,/몰래 javascript:alert\(1\)/,'B12 글로 보인다');assert.match(html,/href="https:\/\/example\.test\/p"/,'B12 https는 링크');
  const row=posting({id:'d',decision:{status:'써 볼 것',note:'',decidedAt:'2026-12-18T01:00:00.000Z'}});
  f.run(`trainers.tab='postings';trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:[${JSON.stringify(row)}]};trainers.psel='${row.id}'`);
  const detail=f.run('trPostingDetailHtml()');
  assert.match(detail,/「지원할 것」으로 골랐어요/,'B10');assert.doesNotMatch(detail,/」로 골랐어요/,'B10');
  const why=region=>f.run(`trPostingContextHtml(${JSON.stringify(posting({facts:{'지역':region}}))})`);
  assert.match(why('온라인'),/지역: 온라인<\/span>/,'B8 온라인만');assert.doesNotMatch(why('온라인'),/온라인 강사도 함께/,'B8');
  assert.match(why('서울, 온라인'),/지역: 서울, 온라인 강사도 함께 셌어요/,'B8 시도와 온라인');
});

test('화면 검수 B2: 인정 받은 날을 고르면 그 줄의 끝나는 날 칸과 「인정 만료」 표시를 그 자리에서 맞추고, 날짜 칸은 다시 그리지 않는다',()=>{
  const f=fixture(),today=f.run('trToday()'),past=dayShift(today,-20);
  const t=trainer({id:'cert',subjects:[{key:'docs',level:'certified',certifiedAt:dayShift(today,-200),expiresAt:past}]});
  f.run(`trainers.roster.items=[${JSON.stringify(t)}];trainers.roster.loaded=true;trainers.sel='${t.id}';trStartEditState('${t.id}')`);
  let tag={remove(){removed++;tag=null;}},removed=0;const added=[];
  const row={querySelector:selector=>selector==='.tr-expired'?tag:null,insertAdjacentHTML:(where,html)=>{added.push(html);tag={remove(){removed++;tag=null;}};}};
  const end=f.context.document.getElementById('tr-f-subject-expiresAt-docs');end.closest=()=>row;end.value=past;
  let painted=0;Object.defineProperty(f.context.document.getElementById('tr-detail'),'innerHTML',{set(){painted++;},get(){return '';}});
  f.context.__start={dataset:{trF:'subject.certifiedAt',trKey:'docs'},value:today,id:'tr-f-subject-certifiedAt-docs'};
  f.run('trFieldEvent(__start)');f.run('trFieldEvent(__start,{structural:true})');
  const want=f.run(`trAddMonths('${today}',6)`);
  assert.equal(f.run('trainers.edit.draft.subjects[0].expiresAt'),want);
  assert.equal(end.value,want,'끝나는 날 칸이 저장될 값과 같다');
  assert.equal(removed,1,'끝나는 날이 뒤로 가 「인정 만료」를 걷는다');
  assert.equal(painted,0,'날짜 칸은 다시 그리지 않는다');
  f.context.__end={dataset:{trF:'subject.expiresAt',trKey:'docs'},value:past,id:'tr-f-subject-expiresAt-docs'};
  f.run('trFieldEvent(__end)');
  assert.equal(added.length,1);assert.match(added[0],/tr-expired[^>]*>인정 만료/,'끝나는 날을 지난 날로 고치면 표시가 다시 붙는다');
});

test('화면 검수 B3: 고치는 동안 뒤에서 받기가 끝나도 편집 칸은 다시 그리지 않고, 고치지 않을 때는 그린다',async()=>{
  const t=trainer({id:'bg'});
  const f=fixture({api:async path=>path==='/api/collected/lecturer'?{section:'lecturer',ready:true,canDecide:true,rows:[]}:{items:[t],archivedCount:0,total:1,limit:300}});
  onRoster(f);f.run("trainers.userId='u1'");
  await f.run('trLoadRoster()');
  f.run(`trainers.sel='${t.id}';trStartEditState('${t.id}')`);
  let painted=0;Object.defineProperty(f.context.document.getElementById('tr-detail'),'innerHTML',{set(){painted++;},get(){return '';}});
  await f.run('trLoadRoster()');await f.run('trLoadBoard()');
  assert.equal(painted,0);
  f.run('trainers.edit=null');
  await f.run('trLoadRoster()');
  assert.equal(painted,1);
});

test('화면 검수 B4: 저장이 막히면 걸린 칸이나 폼 꼭대기 알림으로 옮긴다(빈 줄을 건너뛰어도 원래 줄의 칸)',async()=>{
  const f=fixture({api:async()=>{const error=new Error('서버가 받지 않았어요.');error.status=500;throw error;}});
  onRoster(f);
  const t=trainer({id:'num'});
  f.run(`trainers.userId='u1';trainers.roster.items=[${JSON.stringify(t)}];trainers.roster.loaded=true;trainers.sel='${t.id}';trStartEditState('${t.id}');
    trainers.edit.draft.history=[{date:'',org:'',subject:'',hours:'',learners:'',note:''},{date:'2026-12-01',org:'합성 학교',subject:'',hours:'두 시간',learners:'',note:''}]`);
  const focused=[];
  f.context.document.getElementById('tr-f-history-1-hours').focus=()=>focused.push('history-1');
  assert.equal(await f.run('trSave()'),false);
  assert.deepEqual(focused,['history-1']);assert.match(f.run('trainers.edit.error'),/강의 시간/);
  f.run('trainers.edit.draft.history=[]');
  const get=f.context.document.getElementById;f.context.document.getElementById=id=>id==='tr-conflict'?null:get(id);
  const box=get('tr-form-error');let scrolled=0;box.focus=()=>focused.push('error');box.scrollIntoView=()=>scrolled++;
  assert.equal(await f.run('trSave()'),false);
  assert.deepEqual(focused,['history-1','error']);assert.equal(scrolled,1);
});

test('화면 검수 B1: 명령창이나 어울리는 강사 누르기로 탭을 바꿔도 고치던 글을 먼저 묻고, 계속 쓰기는 명부의 편집 칸으로 돌아온다',()=>{
  const a=trainer({id:'a',name:'가 강사'}),b=trainer({id:'b',name:'나 강사'});
  const f=fixture();let asked=0;
  f.context.modal=()=>{asked++;};f.context.closeModal=()=>{};
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  f.run(`trStartEditState('${a.id}');trainersSelectTab('postings')`);
  assert.equal(f.run('trainers.tab'),'postings');assert.equal(f.run('trainers.edit'),null);assert.equal(asked,0,'고친 것이 없으면 묻지 않고 편집을 닫는다');
  f.run("trainersSelectTab('roster');trStartEditState('new');trainers.edit.draft.name='쓰던 이름'");
  f.run("trainersSelectTab('postings')");
  assert.equal(asked,1);assert.equal(f.run('trainers.tab'),'roster','답할 때까지 명부에 머문다');assert.equal(f.run('trainers.edit.draft.name'),'쓰던 이름');
  press(f,'leave-keep');
  assert.equal(f.run('trainers.tab'),'roster');assert.equal(f.run('trainers.edit.id'),'new');
  f.run("trainers.tab='postings'");press(f,'leave-keep');
  assert.equal(f.run('trainers.tab'),'roster','가려 있던 편집 칸으로 돌아온다');assert.equal(f.run('trainers.detail'),true);
  f.run(`trGoTrainer('${b.id}')`);
  assert.equal(asked,2);assert.equal(f.run('trainers.sel'),a.id);
  press(f,'leave-drop');
  assert.equal(f.run('trainers.sel'),b.id);assert.equal(f.run('trainers.edit'),null,'버리면 고른 강사로 간다');
});

test('화면 검수 B5: 저장한 강사가 거르기나 찾기에서 빠지면 거르기를 풀고 찾기 칸도 비우며, 메뉴로 단계를 옮겨 빠지면 고른 줄이 이웃으로 간다',async()=>{
  const a=trainer({id:'a',name:'가 강사'}),b=trainer({id:'b',name:'나 강사'}),c=trainer({id:'c',name:'다 강사'}),byId=Object.fromEntries([a,b,c].map(t=>[t.id,t]));
  const f=fixture({api:async(path,body,method)=>{
    if(method==='PUT'){const id=decodeURIComponent(path.split('/').pop());return {item:{...byId[id],...body.trainer,id,revision:body.revision+1,archived:false}};}
    return {items:[a,b,c],archivedCount:0,total:3,limit:300};
  }});
  onRoster(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b,c])};trainers.roster.loaded=true;trainers.filter='active';trainers.query='가 강사';trainers.sel='${a.id}'`);
  const q=f.context.document.getElementById('tr-q');q.value='가 강사';
  f.run(`trStartEditState('${a.id}');trainers.edit.draft.stage='training';trainers.edit.draft.name='라 강사'`);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(f.run('trainers.filter'),'all');assert.equal(f.run('trainers.query'),'');assert.equal(q.value,'','찾기 칸의 글도 비운다');
  assert.equal(f.run(`trRosterShown().some(t=>t.id==='${a.id}')`),true,'저장한 강사가 목록에 보인다');
  f.run(`trainers.filter='active';trainers.sel='${b.id}'`);
  await f.run(`trChangeStage('${b.id}','resting')`);
  assert.equal(f.run('trainers.sel'),c.id);
});

test('화면 검수 B6: 다른 곳에서 먼저 보관한 강사의 판 충돌은 명부에서 빼고, 최신 판 불러오기는 편집이 아니라 보관함을 연다',async()=>{
  const a=trainer({id:'a',name:'가 강사'}),b=trainer({id:'b',name:'나 강사'}),c=trainer({id:'c',name:'다 강사'});
  const archived={[a.id]:{...a,archived:true,revision:2},[b.id]:{...b,archived:true,revision:2},[c.id]:{...c,archived:true,revision:2}};
  const conflict=id=>{const error=new Error('먼저 바뀌었어요.');error.status=409;error.code='SYNK_TRAINERS_CONFLICT';error.details={current:archived[id]};return error;};
  const f=fixture({api:async(path,body,method)=>{
    if(method==='PUT')throw conflict(decodeURIComponent(path.split('/').pop()));
    if(path==='/api/shift-trainers?archived=1')return {items:Object.values(archived)};
    return {items:[a,b,c],archivedCount:0,total:3,limit:300};
  }});
  onRoster(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b,c])};trainers.roster.loaded=true;trainers.sel='${a.id}';trStartEditState('${a.id}');trainers.edit.draft.note='쓰던 메모'`);
  assert.equal(await f.run('trSave()'),false);
  assert.equal(f.run(`trainers.roster.items.some(t=>t.id==='${a.id}')`),false,'보관된 강사는 명부에 섞이지 않는다');
  assert.equal(f.run('trainers.roster.archivedCount'),1);assert.equal(f.run('trainers.edit.conflict.archived'),true);assert.equal(f.run('trainers.edit.draft.note'),'쓰던 메모');
  f.run('trConflictTheirs()');
  assert.equal(f.run('trainers.edit'),null,'보관된 강사는 편집으로 열지 않는다');
  assert.equal(f.run('trainers.filter'),'archived');assert.equal(f.run('trainers.sel'),a.id);
  await tick();await tick();
  assert.equal(f.run(`trainers.archived.items.some(t=>t.id==='${a.id}')`),true,'되살리기와 아주 지우기가 찾는 보관함에 있다');
  // 보관함을 이미 불러온 뒤라 보관된 강사를 찾을 수 있어도 편집으로 열지 않는다
  f.run(`trainers.filter='all';trainers.sel='${c.id}';trStartEditState('${c.id}');trainers.edit.draft.note='쓰던 메모'`);
  assert.equal(await f.run('trSave()'),false);
  f.run('trConflictTheirs()');
  assert.equal(f.run('trainers.edit'),null,'불러온 보관함에 있는 강사도 편집으로 열지 않는다');assert.equal(f.run('trainers.sel'),c.id);
  f.run(`trainers.filter='all';trainers.sel='${b.id}'`);
  await f.run(`trChangeStage('${b.id}','resting')`);
  assert.equal(f.run(`trainers.roster.items.some(t=>t.id==='${b.id}')`),false,'단계 바꾸기의 충돌도 같다');
  assert.equal(f.run(`trainers.archived.items.some(t=>t.id==='${b.id}')`),true);
});

test('화면 검수 A4 · C1: 보관한 강사를 아주 지우거나 되살리면 그 강사를 가리키는 「되돌리기」 알림을 닫고, 다른 알림은 건드리지 않는다',async()=>{
  const a=trainer({id:'a',name:'가 강사'}),b=trainer({id:'b',name:'나 강사'});
  const f=fixture({api:async(path,body,method)=>{
    const id=decodeURIComponent(path.split('/')[3]||'').split('?')[0];
    if(path.endsWith('/archive'))return {item:{...(id===a.id?a:b),archived:true,revision:2}};
    if(path.endsWith('/restore'))return {item:{...(id===a.id?a:b),archived:false,revision:3}};
    if(method==='DELETE')return {ok:true};
    return {items:[a,b],archivedCount:0,total:2,limit:300};
  }});
  let hidden=0;
  f.context.wsO={toastRun:null};
  f.context.wsOfficeToast=(text,{run}={})=>{f.context.wsO.toastRun=run;};
  f.context.wsOfficeToastHide=()=>{hidden++;f.context.wsO.toastRun=null;};
  onRoster(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b])};trainers.roster.loaded=true;trainers.archived.loaded=true;trainers.sel='${a.id}'`);
  await f.run(`trArchiveNow('${a.id}')`);
  assert.equal(typeof f.context.wsO.toastRun,'function');
  await f.run(`trDelete('${a.id}')`);
  assert.equal(hidden,1,'아주 지운 강사의 되돌리기 알림을 닫는다');assert.equal(f.run('trainers.undo'),null);
  await f.run(`trArchiveNow('${b.id}')`);
  await f.run(`trRestore('${b.id}')`);
  assert.equal(hidden,2,'되살린 강사의 되돌리기 알림도 닫는다');
  await f.run(`trArchiveNow('${b.id}')`);
  f.context.wsO.toastRun=()=>{};
  await f.run(`trRestore('${b.id}')`);
  assert.equal(hidden,2,'다른 알림으로 바뀌었으면 닫지 않는다');
});

// 화면 Fable 최종 검수(12-18)의 재발 막기
test('화면 Fable P1: 모집 공고에서 판단을 바꿔도 수집 자료 화면에서 적은 메모는 옮겨 보내고, 「안 씀」 까닭은 옮기지 않으며, 되돌리기는 메모까지 되돌리고 같은 판단은 보내지 않는다',async()=>{
  const sent=[];let current={status:'보류',note:'담당자와 통화 뒤 결정',decidedAt:'2026-12-18T01:00:00.000Z'},n=1;
  const board=()=>({section:'lecturer',ready:true,canDecide:true,rows:[posting({id:'1',decision:current})]});
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/collected/lecturer/decision'){sent.push(body);n++;current=body.status?{status:body.status,note:body.note||'',decidedAt:`2026-12-18T0${n}:00:00.000Z`}:null;return board();}
    if(path==='/api/collected/lecturer')return board();
    return {items:[],archivedCount:0,total:0,limit:300};
  }});
  f.context.wsO={toastRun:null};f.context.wsOfficeToast=(text,{run}={})=>{f.context.wsO.toastRun=run;};
  f.run("trainers.userId='u1'");await f.run('trLoadBoard()');
  const row='trainers.board.data.rows[0]';
  await f.run(`trDecide(${row},'보류')`);
  assert.equal(sent.length,0,'이미 고른 판단을 다시 누르면 보내지 않는다');
  await f.run(`trDecide(${row},'써 볼 것')`);
  assert.equal(sent.at(-1).note,'담당자와 통화 뒤 결정','판단을 바꿔도 메모는 옮겨 보낸다');
  assert.equal(f.run(`${row}.decision.note`),'담당자와 통화 뒤 결정');
  f.context.wsO.toastRun();await tick();
  assert.deepEqual([sent.at(-1).status,sent.at(-1).note],['보류','담당자와 통화 뒤 결정'],'되돌리기는 앞 판단과 메모를 함께 되돌린다');
  // 「안 씀」의 까닭 단추 글은 다른 판단으로 옮기지 않지만, 되돌리면 까닭까지 돌아온다
  current={status:'안 씀',note:'자격 안 됨',decidedAt:'2026-12-18T05:00:00.000Z'};n=5;
  f.run('trainers.board.loadedAt=0');await f.run('trLoadBoard()');
  await f.run(`trDecide(${row},'보류')`);
  assert.equal(Object.hasOwn(sent.at(-1),'note'),false,'까닭 글은 옮기지 않는다');
  f.context.wsO.toastRun();await tick();
  assert.deepEqual([sent.at(-1).status,sent.at(-1).note],['안 씀','자격 안 됨']);
  // 판단 지우기도 메모를 보내지 않고, 되돌리면 메모까지 돌아온다
  current={status:'써 봄',note:'수업 뒤 평이 좋았음',decidedAt:'2026-12-18T07:00:00.000Z'};n=7;
  f.run('trainers.board.loadedAt=0');await f.run('trLoadBoard()');
  await f.run(`trDecide(${row},'')`);
  assert.deepEqual([sent.at(-1).status,Object.hasOwn(sent.at(-1),'note')],['',false]);
  f.context.wsO.toastRun();await tick();
  assert.deepEqual([sent.at(-1).status,sent.at(-1).note,sent.at(-1).expectedDecidedAt],['써 봄','수업 뒤 평이 좋았음',null],'지운 판단은 비어 있는 판으로 되돌린다');
});

test('화면 Fable P2: 휴대폰에서는 창이 스크롤하므로 자세히를 열 때 창 자리를 적어 두고 맨 위에서 열며, 목록으로 돌아오면 그 자리를 되살린다',()=>{
  const a=trainer({id:'a',name:'가 강사'});
  const f=fixture();const moves=[];
  Object.assign(f.context.window,{innerWidth:390,scrollY:640,scrollTo:(x,y)=>{moves.push(y);f.context.window.scrollY=y;}});
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  f.run('trBackSaveMain(true)');
  assert.deepEqual(moves,[0],'자세히는 맨 위에서 연다');assert.equal(f.run('trainers.mainTop.win'),640);
  f.run('trBackSaveMain(true)');
  assert.equal(f.run('trainers.mainTop.win'),640,'이미 열린 자세히에서 다시 열어도 목록 자리를 덮지 않는다');
  f.run('trBack()');
  assert.equal(moves.at(-1),640,'돌아오면 읽던 자리로 간다');assert.equal(f.run('trainers.detail'),false);assert.equal(f.run('trainers.mainTop'),null);
});

test('화면 Fable P2: 편집 중에 보관 「되돌리기」를 눌러도 고른 강사와 편집 칸을 그대로 두고, 계속 쓰기는 편집 중인 강사로 돌아온다',async()=>{
  const a=trainer({id:'a',name:'가 강사'}),b=trainer({id:'b',name:'나 강사'});
  const f=fixture({api:async path=>{
    if(path.endsWith('/archive'))return {item:{...b,archived:true,revision:2}};
    if(path.endsWith('/restore'))return {item:{...b,archived:false,revision:3}};
    return {items:[a,b],archivedCount:0,total:2,limit:300};
  }});
  f.context.modal=()=>{};f.context.closeModal=()=>{};
  onRoster(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b])};trainers.roster.loaded=true;trainers.archived.loaded=true;trainers.sel='${b.id}'`);
  await f.run(`trArchiveNow('${b.id}')`);
  f.run(`trainers.sel='${a.id}';trStartEditState('${a.id}');trainers.edit.draft.note='쓰던 메모'`);
  await f.run(`trRestore('${b.id}',{undo:true})`);
  assert.equal(f.run('trainers.sel'),a.id,'편집 중이면 고른 강사를 바꾸지 않는다');
  assert.equal(f.run('trDetailKey()'),`e:${a.id}`,'편집 칸이 그대로 보인다');
  assert.equal(f.run('trainers.roster.items.some(t=>t.name===\'나 강사\')'),true,'되살린 강사는 명부에 돌아온다');
  f.run(`trainers.sel='${b.id}'`);press(f,'leave-keep');
  assert.equal(f.run('trainers.sel'),a.id,'계속 쓰기는 편집 중인 강사로 맞춘다');assert.equal(f.run('trDetailKey()'),`e:${a.id}`);
  assert.equal(f.run('trainers.edit.draft.note'),'쓰던 메모');
});

test('화면 Fable P2: 편집 알림 글은 낱말 받침에 맞춘 토씨를 쓰고, 너무 큰 값은 얼마까지인지 알린다',()=>{
  const f=fixture();
  const fail=code=>{try{f.run(code);}catch(error){return error.message;}return '';};
  assert.equal(fail("trParseNumber('삼만','희망 강사료')"),'희망 강사료는 숫자로 적어 주세요.');
  assert.equal(fail("trParseNumber('1.25','강의 시간',{integer:false,max:1000,unit:'시간'})"),'강의 시간은 소수 한 자리까지 적어 주세요.');
  assert.equal(fail("trParseNumber('11','점수',{integer:false,max:10,unit:'점'})"),'점수는 10점까지 적을 수 있어요.');
  assert.equal(fail("trParseNumber('20000000','희망 강사료',{max:10000000,unit:'원'})"),'희망 강사료는 10,000,000원까지 적을 수 있어요.');
  assert.equal(fail("trDraftToTrainer({...trBlankDraft(),name:'가',evaluations:[{date:'2026-12-01',kind:'demo',score:'12',note:''}]})"),'점수는 10점까지 적을 수 있어요.');
  assert.equal(f.run("['링크','강의 이력','평가','수강 인원','희망 강사료'].map(trTopic).join(' / ')"),'링크는 / 강의 이력은 / 평가는 / 수강 인원은 / 희망 강사료는');
  f.run("trainers.userId='u1';trStartEditState('new');for(let i=0;i<6;i++)trainers.edit.draft.links.push({label:'',url:''})");
  f.run("trRowsAdd('links')");
  assert.equal(f.notices.at(-1),'링크는 6개까지 적을 수 있어요.');
  assert.equal(/\((?:은|는|이|가)\)/.test(f.notices.join(' ')),false);
});

test('화면 Fable r2 FA1: 휴대폰에서 다른 탭으로 건너가거나 탭을 바꾸면 앞 탭 목록의 자리를 버리고 새 화면을 맨 위에서 연다',()=>{
  const a=trainer({id:'a',name:'가 강사'});
  const f=fixture();const moves=[];
  Object.assign(f.context.window,{innerWidth:390,scrollY:0,scrollTo:(x,y)=>{moves.push(y);f.context.window.scrollY=y;}});
  const scroll=y=>{f.context.window.scrollY=y;};
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.board.data=${JSON.stringify({section:'lecturer',ready:true,canDecide:true,rows:[posting({id:'1'})]})};trainers.board.loaded=true;trainers.tab='postings';trainers.psel='lec:1'`);
  // 공고 목록을 640 민 뒤 공고를 열고, 자세히 아래 맥락까지 내려가 어울리는 강사로 건너간다
  scroll(640);f.run('trBackSaveMain(true)');assert.equal(f.run('trainers.mainTop.win'),640);
  scroll(900);let n=moves.length;
  f.run(`trGoTrainer('${a.id}')`);
  assert.equal(f.run('trainers.tab'),'roster');assert.equal(f.run('trainers.mainTop'),null,'앞 탭 목록의 자리는 버린다');
  assert.deepEqual(moves.slice(n),[0],'건너간 자세히는 맨 위에서 연다');
  scroll(300);f.run('trBack()');
  assert.equal(moves.at(-1),0,'목록으로 돌아오면 한 번도 밀지 않은 새 탭 목록의 맨 위');
  // 강사 자세히에서 어울리는 공고로 건너가도 같다
  scroll(380);f.run('trBackSaveMain(true)');scroll(1200);n=moves.length;
  f.run("trGoPosting('lec:1')");
  assert.equal(f.run('trainers.tab'),'postings');assert.equal(f.run('trainers.mainTop'),null);assert.deepEqual(moves.slice(n),[0]);
  f.run('trBack()');assert.equal(moves.at(-1),0);
  // 같은 탭 안에서 부르면 목록 자리를 적어 두었다가 돌아오면 되살린다
  scroll(420);f.run("trGoPosting('lec:1')");assert.equal(f.run('trainers.mainTop.win'),420);
  f.run('trBack()');assert.equal(moves.at(-1),420);
  // 탭 단추와 주소로 탭을 바꿔도 앞 탭 목록의 자리를 버리고 맨 위에서 연다
  scroll(500);f.run('trBackSaveMain(true)');scroll(700);n=moves.length;
  f.run("trSwitchTab('roster')");
  assert.equal(f.run('trainers.tab'),'roster');assert.equal(f.run('trainers.mainTop'),null);assert.deepEqual(moves.slice(n),[0]);
  scroll(260);f.run('trBackSaveMain(true)');scroll(800);n=moves.length;
  f.run("trainersSelectTab('postings')");
  assert.equal(f.run('trainers.tab'),'postings');assert.equal(f.run('trainers.mainTop'),null);assert.deepEqual(moves.slice(n),[0]);
});

// 12-19 쓰는 사람 쪽 다듬기: 그 자리에서 한 칸 고치기, 바로 바꾸기와 되돌리기, 할 일 보기, 여러 낱말 찾기, 공고를 할 일로 잡기, 붙여 넣어 채우기, 소개 글
// 서버 흉내: 판 번호가 다르면 409와 지금 판을 돌려준다. 보낸 몸은 이 시험 쪽 객체로 베껴 적는다
const putServer=(items,log=[])=>async(path,body,method)=>{
  if(method==='PUT'){
    const id=decodeURIComponent(path.split('/').pop()),at=items.findIndex(t=>t.id===id),sent=JSON.parse(JSON.stringify(body));
    log.push(sent);
    if(sent.revision!==items[at].revision){const error=new Error('먼저 바뀌었어요.');error.status=409;error.code='SYNK_TRAINERS_CONFLICT';error.details={current:items[at]};throw error;}
    items[at]={...items[at],...sent.trainer,id,revision:items[at].revision+1,updatedAt:'2026-12-19T00:00:00.000Z'};
    return {item:items[at]};
  }
  if(path==='/api/collected/lecturer')return {section:'lecturer',ready:true,canDecide:true,rows:[]};
  return {items,archivedCount:0,total:items.length,limit:300};
};
const toasts=f=>{const seen=[];f.context.wsO={toastRun:null};f.context.wsOfficeToast=(text,{run}={})=>{seen.push(text);f.context.wsO.toastRun=run;};f.context.wsOfficeToastHide=()=>{f.context.wsO.toastRun=null;};return seen;};
const json=(f,code)=>JSON.parse(f.run(`JSON.stringify(${code})`));

test('12-19 찾기: 띄어 쓴 낱말이 모두 맞는 강사만 남기고, 과목, 출강 지역, 대상 낱말은 그 칸으로 알아본다',()=>{
  const f=fixture();
  const items=[
    trainer({id:'a',name:'가 강사',regions:['seoul'],subjects:[{key:'video',level:'can',certifiedAt:'',expiresAt:''}],audiences:['youth']}),
    trainer({id:'b',name:'나 강사',regions:['gyeonggi'],subjects:[{key:'video',level:'can',certifiedAt:'',expiresAt:''}],audiences:['office']}),
    trainer({id:'c',name:'다 강사',regions:['gyeonggi','gwangju'],subjects:[{key:'docs',level:'can',certifiedAt:'',expiresAt:''}],audiences:['youth'],career:'구청 엑셀 강의'}),
  ];
  f.run(`trainers.roster.items=${JSON.stringify(items)};trainers.roster.loaded=true;trainers.filter='all'`);
  const names=query=>json(f,`(trainers.query=${JSON.stringify(query)},trRosterShown().map(t=>t.name))`);
  assert.deepEqual(names('영상 경기'),['나 강사']);
  assert.deepEqual(names('경기 청소년'),['다 강사']);
  assert.deepEqual(names('영상'),['가 강사','나 강사']);
  assert.deepEqual(names('광주'),['다 강사'],'「광주」는 광주광역시로 읽는다');
  assert.deepEqual(names('엑셀'),['다 강사'],'과목 낱말과 경력 글로 찾는다');
  assert.deepEqual(names('영상 부산'),[]);
  assert.equal(f.run(`trQueryHintText('영상 경기 청소년')`),'「AI 영상」 과목, 「경기」 출강, 「청소년」 대상으로 찾았어요.');
  assert.equal(f.run(`trQueryHintText('가 강사')`),'','이름만 쳤으면 알릴 조건이 없다');
  // 낱말이 통째로 지역 이름일 때만 지역으로 읽는다(12-19 검수 B4)
  const region=word=>f.run(`trRegionOf(trNorm(${JSON.stringify(word)}))`);
  for(const [word,key] of [['서울','seoul'],['서울시','seoul'],['서울특별시','seoul'],['경기도','gyeonggi'],['경기권','gyeonggi'],['충청북도','chungbuk'],['충북','chungbuk'],['전라남도','jeonnam'],['전북특별자치도','jeonbuk'],['제주도','jeju'],['세종특별자치시','sejong'],['강원지역','gangwon'],['광주','gwangju'],['광주시','gwangju'],['광주광역시','gwangju'],['온라인','online'],['비대면','online']])assert.equal(region(word),key,word);
  for(const word of ['서울대','서울디지털재단','세종대','광주여대','강원우','부산항만공사','제주항공','김대구','온라인마케팅'])assert.equal(region(word),'',word);
  f.run(`trainers.roster.items=${JSON.stringify([trainer({id:'d',name:'라 강사',regions:['seoul'],career:'세종대 겸임교수'}),trainer({id:'e',name:'마 강사',regions:['sejong']}),trainer({id:'g',name:'강원우',regions:['busan']})])}`);
  assert.deepEqual(names('세종대'),['라 강사'],'「세종대」는 세종 출강이 아니라 글자 그대로 찾는다');
  assert.equal(f.run(`trQueryHintText('세종대')`),'');
  assert.deepEqual(names('세종'),['마 강사','라 강사'],'「세종」은 세종 출강 강사를 먼저, 다른 칸에 글자가 있는 강사를 뒤에 찾는다');
  assert.deepEqual(names('강원우'),['강원우']);
  assert.deepEqual(names('서울, 세종대'),['라 강사'],'쉼표로 나눠 쳐도 두 조건이 모두 맞는 강사');
});

test('12-19 할 일 보기: 다음 할 일이 있는 강사만 날짜 순으로 늦음, 오늘, 앞으로, 날짜 없음으로 묶고, 머리 줄은 늦은 수만 알린다',()=>{
  const f=fixture();onRoster(f);
  const today=f.run('trToday()');
  const items=[
    trainer({id:'a',name:'가 강사',nextAction:{date:dayShift(today,3),text:'계약서 보내기'}}),
    trainer({id:'b',name:'나 강사',nextAction:{date:dayShift(today,-2),text:'출강 일정 묻기'}}),
    trainer({id:'c',name:'다 강사',nextAction:{date:'',text:'자료 받기'}}),
    trainer({id:'d',name:'라 강사'}),
    trainer({id:'e',name:'마 강사',stage:'resting',nextAction:{date:today,text:'다시 연락'}}),
  ];
  f.run(`trainers.roster.items=${JSON.stringify(items)};trainers.roster.loaded=true;trainers.roster.total=5;trainers.roster.limit=300;trainers.filter='todo'`);
  assert.deepEqual(json(f,'trRosterShown().map(t=>t.name)'),['나 강사','마 강사','가 강사','다 강사']);
  const html=f.run('trRosterListHtml()');
  assert.match(html,/class="ws-grp is-late">늦음/);
  for(const label of ['오늘','앞으로','날짜 없음'])assert.ok(html.includes(`>${label}<span`),label);
  assert.ok(html.includes('출강 일정 묻기'),'줄에 할 일 글을 보인다');
  assert.equal(f.run('trLateCount()'),1);
  assert.equal(f.run('trRosterStateText()'),'다음 할 일이 늦은 강사 1명');
  assert.equal(f.run(`trInFilter(${JSON.stringify(items[3])},'todo')`),false);
});

test('12-19 한 칸 고치기: 바뀐 칸만 지금 판 위에 얹어 보내 다른 곳에서 고친 칸을 덮지 않고, 같은 칸이 바뀌었으면 충돌로 보이며, 되돌리기는 그 칸만 돌린다',async()=>{
  const a=trainer({id:'a',name:'가 강사',regions:['seoul'],note:''});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  press(f,'sec',{trSec:'regions'});
  assert.equal(f.run('trainers.edit.section'),'regions');
  const html=f.run('trTrainerDetailHtml()');
  assert.ok(html.includes('id="tr-f-regions-gyeonggi"'),'그 칸의 입력 상자가 자세히 안에서 열린다');
  assert.ok(!html.includes('id="tr-f-name"'),'전체 편집 폼은 열지 않는다');
  // 고치는 사이 다른 창에서 메모를 고쳤다
  server[0]={...server[0],revision:2,note:'다른 창 메모'};f.run(`trPlace(${JSON.stringify(server[0])})`);
  f.run(`trainers.edit.draft.regions=['seoul','gyeonggi']`);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(log.length,1);assert.equal(log[0].revision,2);
  assert.deepEqual(log[0].trainer.regions,['seoul','gyeonggi']);assert.equal(log[0].trainer.note,'다른 창 메모','다른 창에서 고친 칸을 덮지 않는다');
  assert.equal(Object.keys(log[0].trainer).length,22,'서버가 받는 편집 칸 스물둘만 보낸다');
  assert.equal(f.run('trainers.edit'),null);
  assert.equal(said.at(-1),'「가 강사」 강사의 출강 지역을 저장했어요.');
  // 되돌리기는 출강 지역만 앞 값으로
  f.context.wsO.toastRun();await tick();await tick();
  assert.equal(log.length,2);assert.deepEqual(log[1].trainer.regions,['seoul']);assert.equal(log[1].trainer.note,'다른 창 메모');
  // 같은 칸을 다른 곳에서 먼저 고쳤으면 보내지 않고 충돌로 보인다
  f.run(`trStartSection('${a.id}','note')`);
  server[0]={...server[0],revision:server[0].revision+1,note:'먼저 쓴 메모'};f.run(`trPlace(${JSON.stringify(server[0])})`);
  f.run(`trainers.edit.draft.note='내 메모'`);
  assert.equal(await f.run('trSave()'),false);
  assert.equal(log.length,2,'충돌이면 보내지 않는다');
  assert.equal(f.run('trainers.edit.conflict.note'),'먼저 쓴 메모');assert.equal(f.run('trainers.edit.draft.note'),'내 메모','쓰던 글은 그대로');
  assert.ok(f.run('trTrainerDetailHtml()').includes('다른 곳에서 이 칸을 먼저 고쳤어요.'));
  press(f,'conflict-mine');await tick();await tick();
  assert.equal(log.length,3);assert.equal(log[2].trainer.note,'내 메모');assert.equal(log[2].revision,server[0].revision-1);
  assert.equal(f.run('trainers.edit'),null);
  // 이 화면이 모르는 사이 서버에서 다른 칸만 바뀌어 409가 오면 받은 판 위에 한 번 더 얹는다
  f.run(`trStartSection('${a.id}','regions')`);
  server[0]={...server[0],revision:server[0].revision+1,cohort:'2기'};
  f.run(`trainers.edit.draft.regions=['busan']`);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(log.length,5,'처음 보낸 것은 409, 다시 보낸 것이 저장된다');
  assert.deepEqual(log[4].trainer.regions,['busan']);assert.equal(log[4].trainer.cohort,'2기');assert.equal(server[0].note,'내 메모');
});

test('12-19 바로 바꾸기: 소속, 정보 동의, 다음 할 일 마침은 그 칸만 보내고, 되돌리기는 그 칸이 그대로일 때만 앞 값으로 돌리며, 같은 칸을 쓰는 중이면 막는다',async()=>{
  const a=trainer({id:'a',name:'가 강사',kind:'freelance',nextAction:{date:'2026-12-20',text:'자료 받기'},note:'원래 메모'});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  await f.run(`trSetKind('${a.id}','staff')`);
  assert.equal(log.at(-1).trainer.kind,'staff');assert.equal(log.at(-1).trainer.note,'원래 메모');
  assert.equal(said.at(-1),'「가 강사」 강사의 소속을 「SYNK 소속」으로 바꿨어요.');
  f.context.wsO.toastRun();await tick();
  assert.equal(log.at(-1).trainer.kind,'freelance');assert.equal(said.at(-1),'소속을 되돌렸어요.');
  await f.run(`trSetConsent('${a.id}','agreed')`);
  assert.equal(log.at(-1).trainer.consent,'agreed');assert.equal(log.at(-1).trainer.consentAt,f.run('trToday()'));
  assert.equal(said.at(-1),'「가 강사」 강사의 정보 동의를 「받음」으로 바꿨어요.');
  await f.run(`trFinishNext('${a.id}')`);
  assert.equal(log.at(-1).trainer.nextAction,null);
  const undo=f.context.wsO.toastRun;
  // 그사이 다른 곳에서 다음 할 일을 새로 잡았으면 되돌리지 않는다
  const now=json(f,`trFind('${a.id}')`);
  f.run(`trPlace(${JSON.stringify({...now,revision:now.revision+1,nextAction:{date:'2026-12-22',text:'새 할 일'}})})`);
  const sent=log.length;
  undo();await tick();
  assert.equal(log.length,sent,'바뀐 칸은 되돌리지 않는다');
  assert.equal(said.at(-1),'그사이 이 칸을 다시 바꿔서 되돌리지 않았어요.');
  // 같은 칸을 고치는 중이면 바로 바꾸지 않는다(쓴 글을 말없이 덮지 않게)
  f.run(`trStartSection('${a.id}','next');trainers.edit.draft.nextAction.text='쓰던 할 일'`);
  assert.equal(await f.run(`trFinishNext('${a.id}')`),null);
  assert.equal(said.at(-1),'이 칸을 고치는 중이에요. 저장하거나 취소한 뒤 다시 해 주세요.');
  assert.equal(log.length,sent);
  assert.deepEqual(f.notices,[],'알림은 한 자리에만 띄운다(앱 알림과 위아래로 겹치지 않게)');
});

test('12-19 공고를 할 일로 잡기: 마감 이틀 전(그보다 가까우면 오늘)에 날짜로 쓴 마감을 적고, 잡은 공고는 단추 대신 표시만 둔다',async()=>{
  const a=trainer({id:'a',name:'가 강사'});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  const today=f.run('trToday()');
  const far=posting({id:'far',title:'구청 AI 문서 강사 모집',deadline:dayShift(today,10)}),near=posting({id:'near',title:'도서관 AI 특강',deadline:dayShift(today,1)});
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}';trainers.board.loaded=true;trainers.board.data={ready:true,canDecide:true,rows:${JSON.stringify([far,near])}}`);
  await f.run(`trPrep('${a.id}','${far.id}')`);
  const [y,m,d]=dayShift(today,10).split('-').map(Number),md=y===Number(today.slice(0,4))?`${m}월 ${d}일`:`${y}년 ${m}월 ${d}일`;
  assert.deepEqual(log.at(-1).trainer.nextAction,{date:dayShift(today,8),text:`구청 AI 문서 강사 모집 지원 준비, ${md} 마감`});
  assert.ok(f.run(`trPrepHtml(trFind('${a.id}'),trPostFind('${far.id}'))`).includes('할 일로 잡음'));
  // 이미 적은 할 일이 있으면 묻고, 무엇이 무엇으로 바뀌는지 보인다(12-19 검수 F1)
  const asked=[];f.context.modal=(title,sub,body)=>asked.push([title,body]);f.context.closeModal=()=>{};
  const sent=log.length;
  await f.run(`trPrep('${a.id}','${near.id}')`);
  assert.equal(log.length,sent,'묻기 전에는 바꾸지 않는다');
  assert.equal(asked.length,1);assert.equal(asked[0][0],'다음 할 일을 바꿀까요?');
  assert.ok(asked[0][1].includes('구청 AI 문서 강사 모집 지원 준비')&&asked[0][1].includes('도서관 AI 특강 지원 준비'),'지금 할 일과 바꿀 할 일을 함께 보인다');
  // 물어보는 사이 할 일이 바뀌었으면 바뀐 할 일로 다시 묻는다
  server[0]={...server[0],revision:server[0].revision+1,nextAction:{date:today,text:'계약서 회신 받기'}};f.run(`trPlace(${JSON.stringify(server[0])})`);
  press(f,'prep-go');await tick();await tick();
  assert.equal(log.length,sent);assert.equal(asked.length,2);assert.ok(asked[1][1].includes('계약서 회신 받기'));
  press(f,'prep-go');await tick();await tick();
  assert.equal(log.length,sent+1);assert.equal(log.at(-1).trainer.nextAction.date,today,'마감이 이틀 안이면 오늘');
  assert.equal(said.at(-1),'「가 강사」 강사의 다음 할 일을 이 공고 지원 준비로 바꿨어요.');
  f.context.wsO.toastRun();await tick();await tick();
  assert.deepEqual(log.at(-1).trainer.nextAction,{date:today,text:'계약서 회신 받기'},'되돌리면 앞 할 일로 돌아간다');
  press(f,'prep-go');await tick();
  assert.equal(log.length,sent+2,'묻지 않은 확인은 아무것도 바꾸지 않는다');
});

test('12-19 찾기: 알아본 조건에 맞는 강사와 다른 칸에 그 낱말이 있는 강사를 나눠 보이고, 안내도 그렇게 적는다',()=>{
  const f=fixture();onRoster(f);
  const items=[
    trainer({id:'a',name:'가 강사',regions:['busan'],homeRegion:'서울 마포구'}),
    trainer({id:'b',name:'나 강사',regions:['seoul']}),
    trainer({id:'c',name:'다 강사',regions:['daegu'],history:[{date:'2026-11-01',org:'서울대학교',subject:'AI 특강',hours:2,learners:null,note:''}]}),
  ];
  f.run(`trainers.roster.items=${JSON.stringify(items)};trainers.roster.loaded=true;trainers.filter='all';trainers.query='서울'`);
  assert.deepEqual(json(f,'trRosterShown().map(t=>t.name)'),['나 강사','가 강사','다 강사'],'서울 출강 강사가 먼저');
  const html=f.run('trRosterListHtml()');
  assert.ok(html.includes('「서울」 출강으로 찾았어요. 다른 칸에 그 낱말이 있는 강사도 아래에 따로 모았어요.'));
  assert.ok(html.indexOf('찾은 조건에 맞는 강사')<html.indexOf('나 강사')&&html.indexOf('나 강사')<html.indexOf('다른 칸에 적힌 강사')&&html.indexOf('다른 칸에 적힌 강사')<html.indexOf('가 강사'));
  f.run(`trainers.query='서울 문서'`);
  assert.ok(f.run('trRosterListHtml()').includes('따로 모았어요.'));
  f.run(`trainers.roster.items=${JSON.stringify([items[0],items[2]])};trainers.query='서울'`);
  const only=f.run('trRosterListHtml()');
  assert.ok(only.includes('「서울」 출강으로 적힌 강사는 없어요.')&&!only.includes('찾은 조건에 맞는 강사'));
  f.run(`trainers.roster.items=${JSON.stringify([items[1]])}`);
  const plain=f.run('trRosterListHtml()');
  assert.ok(plain.includes('「서울」 출강으로 찾았어요.</p>')&&plain.includes('>활동<'),'모두 조건에 맞으면 평소처럼 단계로 묶는다');
});

test('12-19 강의 이력 충돌: 내가 연 줄만 얹어 다른 창에서 더한 줄을 지우지 않고, 같은 줄이 바뀌었을 때만 묻는다',async()=>{
  const hist=(date,org,note='')=>({date,org,subject:'AI 특강',hours:2,learners:20,note});
  const a=trainer({id:'a',name:'가 강사',history:[hist('2026-11-01','가 구청'),hist('2026-11-10','나 도서관')]});
  const server=[JSON.parse(JSON.stringify(a))],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  const orgs=()=>server[0].history.map(row=>`${row.org}:${row.note}`);
  // 이 화면이 모르는 사이 다른 창에서 줄을 더했다: 409 뒤 묻지 않고 내 줄만 얹는다
  f.run(`trStartSection('${a.id}','history',{index:0});trainers.edit.draft.history[0].note='내 메모'`);
  server[0]={...server[0],revision:2,history:[hist('2026-12-01','다 학교'),...server[0].history]};
  assert.equal(await f.run('trSave()'),true);
  assert.deepEqual(orgs(),['다 학교:','가 구청:내 메모','나 도서관:']);
  // 같은 줄을 다른 창에서 먼저 고쳤고 새 줄도 더했다: 묻고, 「내 글로 저장」은 그 줄만 바꾼다
  f.run(`trStartSection('${a.id}','history',{index:1});trainers.edit.draft.history[1].note='다시 쓴 메모'`);
  const now=server[0].history;
  server[0]={...server[0],revision:server[0].revision+1,history:[now[0],{...now[1],note:'남의 메모'},now[2],hist('2026-12-05','라 센터')]};f.run(`trPlace(${JSON.stringify(server[0])})`);
  assert.equal(await f.run('trSave()'),false);
  const box=f.run('trTrainerDetailHtml()');
  assert.ok(box.includes('다른 곳에서 이 칸을 먼저 고쳤어요.')&&box.includes('남의 메모')&&box.includes('라 센터'),'수가 아니라 무엇이 적혀 있는지 보인다');
  press(f,'conflict-mine');await tick();await tick();
  assert.deepEqual(orgs(),['다 학교:','가 구청:다시 쓴 메모','나 도서관:','라 센터:']);
  // 내가 고치던 줄이 지워졌고 그 자리에 다른 줄이 들어왔다: 내 글로 저장하면 남의 줄을 덮지 않고 끝에 더한다
  f.run(`trStartSection('${a.id}','history',{index:2});trainers.edit.draft.history[2].note='도서관 메모'`);
  server[0]={...server[0],revision:server[0].revision+1,history:[server[0].history[0],server[0].history[1],{date:'2026-12-09',org:'마 회사',subject:'보고서',hours:1,learners:null,note:''},server[0].history[3]]};f.run(`trPlace(${JSON.stringify(server[0])})`);
  assert.equal(await f.run('trSave()'),false);
  press(f,'conflict-mine');await tick();await tick();
  assert.deepEqual(orgs(),['다 학교:','가 구청:다시 쓴 메모','마 회사:','라 센터:','나 도서관:도서관 메모']);
  // 새 줄을 쓰는 사이 다른 창에서 줄을 더했어도 묻지 않는다
  f.run(`trStartSection('${a.id}','history',{add:true});Object.assign(trainers.edit.draft.history.at(-1),{date:'2026-12-12',org:'바 기관'})`);
  server[0]={...server[0],revision:server[0].revision+1,history:[...server[0].history,hist('2026-12-11','사 기관')]};f.run(`trPlace(${JSON.stringify(server[0])})`);
  assert.equal(await f.run('trSave()'),true);
  assert.deepEqual(orgs().slice(-2),['사 기관:','바 기관:']);
  // 전체 편집으로 넓혀도 다른 창에서 더한 줄을 들고 간다
  f.run(`trStartSection('${a.id}','history',{index:0});trainers.edit.draft.history[0].note='넓힌 메모'`);
  server[0]={...server[0],revision:server[0].revision+1,history:[...server[0].history,hist('2026-12-15','아 기관')]};f.run(`trPlace(${JSON.stringify(server[0])})`);
  f.run(`trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.conflict'),null);assert.equal(f.run('trDirty()'),true);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(orgs()[0],'다 학교:넓힌 메모');assert.equal(orgs().at(-1),'아 기관:');
});

test('12-19 강의 이력 충돌: 같은 주제의 다른 줄이 함께 바뀌어도 내 줄의 짝만 바꾸고, 짝을 가릴 수 없으면 끝에 더해 남의 줄을 지우지 않는다',async()=>{
  const row=(date,org,learners,note='',hours=2)=>({date,org,subject:'AI 특강',hours,learners,note});
  const old=[row('2026-11-01','가 구청',20),row('2026-11-10','나 도서관',20)];
  const start=(history,list='history')=>{
    const a=trainer({id:'a',name:'가 강사',[list]:history}),server=[JSON.parse(JSON.stringify(a))],log=[];
    const f=fixture({api:putServer(server,log)});onRoster(f);toasts(f);
    f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
    const elsewhere=(next,seen=true)=>{server[0]={...server[0],revision:server[0].revision+1,[list]:next};if(seen)f.run(`trPlace(${JSON.stringify(server[0])})`);};
    return {f,a,server,elsewhere};
  };
  const show=server=>server[0].history.map(item=>`${item.org} ${item.learners} ${item.note}`.trim());
  // 다른 창이 두 줄의 수강 인원을 함께 고쳤다: 이 화면이 아는 길과 409로 아는 길, 전체 편집으로 넓힌 길 모두 「가 구청」 줄이 남는다
  for(const way of ['seen','409','wide']){
    const {f,a,server,elsewhere}=start(old);
    f.run(`trStartSection('${a.id}','history',{index:1});trainers.edit.draft.history[1].note='내 메모'`);
    elsewhere([row('2026-11-01','가 구청',35),row('2026-11-10','나 도서관',50)],way!=='409');
    if(way==='wide')f.run(`trStartEdit('${a.id}')`);else assert.equal(await f.run('trSave()'),false,way);
    press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(show(server),['가 구청 35','나 도서관 20 내 메모'],way);
  }
  // 내 줄은 지워지고 같은 기관의 다른 줄만 바뀌었다: 그 줄을 덮지 않고 끝에 더한다
  {
    const {f,a,server,elsewhere}=start([row('2026-11-01','가 구청',20),row('2026-11-10','가 구청',30)]);
    f.run(`trStartSection('${a.id}','history',{index:1});trainers.edit.draft.history[1].note='내 메모'`);
    elsewhere([row('2026-11-01','가 구청',44)]);
    assert.equal(await f.run('trSave()'),false);press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(show(server),['가 구청 44','가 구청 30 내 메모']);
  }
  // 같은 날 같은 기관의 오전과 오후 줄이 함께 바뀌어 짝을 가릴 수 없다: 둘 다 두고 내 줄을 더한다
  {
    const {f,a,server,elsewhere}=start([row('2026-11-01','가 구청',20),row('2026-11-01','가 구청',30)]);
    f.run(`trStartSection('${a.id}','history',{index:1});trainers.edit.draft.history[1].note='오후'`);
    elsewhere([row('2026-11-01','가 구청',21),row('2026-11-01','가 구청',31)]);
    assert.equal(await f.run('trSave()'),false);press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(show(server),['가 구청 21','가 구청 31','가 구청 30 오후']);
  }
  // 평가도 같다: 같은 종류의 다른 평가가 함께 바뀌어도 지우지 않는다
  {
    const mark=(date,score,note)=>({date,kind:'demo',score,note});
    const {f,a,server,elsewhere}=start([mark('2026-11-01',3,'첫 시범'),mark('2026-11-10',4,'둘째 시범')],'evaluations');
    f.run(`trStartSection('${a.id}','evaluations',{index:1});trainers.edit.draft.evaluations[1].score='5'`);
    elsewhere([mark('2026-11-01',2,'첫 시범'),mark('2026-11-10',1,'둘째 시범')]);
    assert.equal(await f.run('trSave()'),false);press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(server[0].evaluations.map(item=>`${item.note} ${item.score}`),['첫 시범 2','둘째 시범 5']);
  }
  // 충돌 상자는 이력이 길어도 바뀐 줄과 새 줄을 먼저 보이고, 지워진 줄과 그대로인 줄 수를 덧붙인다
  {
    const many=Array.from({length:12},(_,i)=>row(`2026-10-${String(i+1).padStart(2,'0')}`,`${i+1}번 기관`,10));
    const {f,a,elsewhere}=start(many);
    f.run(`trStartSection('${a.id}','history',{index:9});trainers.edit.draft.history[9].note='내 메모'`);
    elsewhere([...many.slice(0,9).filter((_,i)=>i!==3),{...many[9],note:'남의 메모'},...many.slice(10),row('2026-12-01','새 기관',15)]);
    assert.equal(await f.run('trSave()'),false);
    const text=f.run("trConflictText(trainers.edit,'history')").split('\n');
    assert.deepEqual(text,['2026년 10월 10일, 10번 기관, AI 특강, 2시간, 10명, 남의 메모','2026년 12월 1일, 새 기관, AI 특강, 2시간, 15명','지워짐: 2026년 10월 4일, 4번 기관, AI 특강, 2시간, 10명','그대로인 줄 10건']);
    assert.ok(f.run('trTrainerDetailHtml()').includes('새 기관'));
  }
});

test('12-19 소개 글 복사: 빼고 남은 글에 연락처나 금액 흔적이 있으면 복사하기 전에 보이고, 흔적이 없으면 바로 복사한다',async()=>{
  const f=fixture();onRoster(f);const said=toasts(f),asked=[],copied=[];
  f.context.modal=(title,sub,body)=>asked.push([title,body]);f.context.closeModal=()=>{};f.context.navigator={clipboard:{writeText:async text=>{copied.push(text);}}};
  const doubt=(line,over={})=>{const t=trainer({name:'가 강사',career:line,...over});return json(f,`(()=>{const t=${JSON.stringify(t)},p=trIntroParts(t,'${TODAY}');return {left:p.free.join('|'),doubt:trIntroDoubt(t,p.free).length};})()`);};
  // 거르기를 빠져나간 실제 꼴: 모두 빠지거나, 남으면 의심한다
  for(const line of ['연락은 공일공 1234 오육칠팔','인스타 @minji_ai 로 DM 주세요','인스타그램 minji.ai','텔레그램 minji_ai','010-1234-567 8','0 1 0 - 1 2 3 4 - 5 6 7 8','1234-5678 로 전화 주세요','minji 골뱅이 naver.com','minji(at)naver.com','네이버 메일 minji_ai','라인 ID minji77','카톡 플러스친구 합성AI','연락은 카톡 민지강사로','연락처: 영일영-1234-5678','계좌 합성은행 110-123-456789','2025 010 1234 567 8',
    '강의 1회 30만','보통 2시간에 40 받습니다','기업 특강은 50부터 협의','시간당 15','수당 15만 원','원고료 10만 원','일당 30만 원','강사료 이십만 원','페이는 협의 가능, 지난번 구청은 20만원']){
    const r=doubt(line);assert.ok(!r.left||r.doubt===1,line+' → '+r.left);
  }
  // 흔한 강의 이름, 기간, 자격 번호, 사람 수에는 창을 띄우지 않고 글도 그대로 둔다
  for(const line of ['2019.03~2022.02 합성대학교 겸임교수','2019.03 - 2022.02 합성대학교 겸임교수','2023년 3월 15일 합성구청 특강','카카오톡 채널 운영 강의 30회','이메일 마케팅 실무 강의 (합성구청, 2025)','전화 응대 교육 12회','고객 문의 응대 자동화 과정','공공기관 강의 1,200시간, 교육생 3,500명','합성자격 제2024-0312-0001호','아이디어 발상 워크숍','수강생 1만 명 유튜브 채널 운영','지역 협의회 2곳 자문','천안시 2회 출강','ChatGPT와 Gemini로 보고서 쓰기','이메일 자동화 Gmail 실습','인스타그램 릴스 제작 과정 8회','2일 과정 이틀 실습 1:1 코칭'])assert.deepEqual(doubt(line),{left:line,doubt:0},line);
  // 명부에 적힌 그 강사의 값은 꼴과 상관없이 본다
  assert.equal(doubt('담당 일이삼사 오육칠팔',{phone:'02-1234-5678'}).doubt,1);
  assert.equal(doubt('구청 건은 150000',{feeWish:150000}).doubt,1);
  const own={phone:'010-2024-0000',email:'minji.kim@hapseong.test',feeWish:150000};
  for(const line of ['minji.kim at hapseong.test','minji.kim＠hapseong.test','1시간 15','십오만','150 000','010 2024 00 00','공일공 2024 0000','2024 0000 로 주세요','네이버 메일 minji.kim 입니다','Minji.Kim 으로 보내 주세요','minji.kim_at_hapseong.test','minji.kim.at.hapseong.test','minji.kim-at-hapseong.test 로 보내 주세요','minji.kim-hapseong.test']){const r=doubt(line,own);assert.ok(!r.left||r.doubt===1,line+' → '+r.left);}
  for(const line of ['1시간 15분 강의 30회','15회 특강, 하루 2시간','2019.03~2022.02 합성대학교 겸임교수'])assert.deepEqual(doubt(line,own),{left:line,doubt:0},line);
  // SNS 이름을 영문으로 적어도 알아본다. 강의 이름에 든 서비스 이름은 놔둔다
  for(const line of ['Instagram: minji_ai','Instagram minji.ai','IG minji_ai','Telegram minji_ai','KakaoTalk: minji_ai','트위터 minji_ai','SNS minji_ai','인스타 minjiai','인스타 minjiai입니다','인스타그램 계정 minjiai','메일은 네이버 minjikim입니다','지메일 minjikim 입니다','유튜브 채널 minjistudio','라인 minjiai입니다','공식라인 minjiai','톡 minjiai 주세요','인스타 MinjiAI 입니다']){const r=doubt(line);assert.ok(!r.left||r.doubt===1,line+' → '+r.left);}
  for(const line of ['YouTube Shorts 편집 8회','Instagram 광고 만들기 2시간','온라인 교육생 12,345명','가이드라인 작성 실습 v1.2','타임라인 편집 4.0','유튜브 shorts 편집 8회','페이스북 Korea with Zeo','유튜브 채널 SYNK','이메일 자동화 Gmail 실습','네이버 스마트스토어 운영 실습','인스타그램, 유튜브 SNS 마케팅'])assert.deepEqual(doubt(line),{left:line,doubt:0},line);
  // 연락 길 이름과 소문자 아이디가 한 줄에 있으면, 사이에 낀 말과 뒤에 붙은 말이 무엇이든 창 없이 지나가지 않는다(12-19 재검수의 회귀)
  const mixes=[];for(const way of ['인스타','인스타그램','Instagram','텔레그램','라인','카톡','유튜브','페북','이메일','네이버 메일','지메일','SNS'])for(const mid of [' ',': ','는 ',' 계정 ',' 채널 ',' 아이디는 ','('])for(const id of ['minjiai','minji_ai','minji.ai','minji77'])for(const tail of ['','입니다',' 입니다','로 연락',' 주세요',', 강의 30회',' 운영'])mixes.push([way+mid+id+tail,id]);
  const passed=json(f,`${JSON.stringify(mixes)}.filter(([line,id])=>{const t={...${JSON.stringify(trainer({}))},career:line},p=trIntroParts(t,'${TODAY}');return p.free.join(' ').includes(id)&&!trIntroDoubt(t,p.free).length;}).map(item=>item[0])`);
  assert.deepEqual(passed,[],`창 없이 지나간 글 ${passed.length}/${mixes.length}`);
  // 링크 주소에 이미 있는 계정 이름은 의심하지 않고, 주소에 없는 아이디는 의심한다
  const label=(text,url)=>json(f,`(()=>{const t=${JSON.stringify(trainer({career:'',links:[{label:text,url}]}))};return trIntroDoubt(t,trIntroParts(t,'${TODAY}').free).length;})()`);
  assert.equal(label('인스타그램 @hapseong.ai','https://www.instagram.com/hapseong.ai/'),0);
  assert.equal(label('페이스북 Korea with Zeo','https://www.facebook.com/profile.php?id=1'),0);
  assert.equal(label('인스타그램 other_id','https://www.instagram.com/hapseong.ai/'),1);
  // 이력의 기관과 주제, 링크 이름도 거르고 본다. 링크 주소의 @와 긴 숫자는 의심하지 않는다
  const t=trainer({id:'a',name:'가 강사',career:'기업 강의 3년',history:[{date:'2026-11-20',org:'합성 구청 (강사료 30만 원)',subject:'AI 기초 수당 5만',hours:2,learners:20,note:''}],links:[{label:'문의 010 9999 8888',url:'https://youtube.com/@minji'},{label:'영상 1234567890',url:'https://example.test/12345678901'}]});
  const parts=json(f,`(()=>{const t=${JSON.stringify(t)},p=trIntroParts(t,'${TODAY}');return {text:p.text,doubt:trIntroDoubt(t,p.free)};})()`);
  assert.ok(!/30만|9999|8888/.test(parts.text),parts.text);assert.deepEqual(parts.doubt,['합성 구청, AI 기초 수당 5만','영상 1234567890']);
  // 흔적이 없으면 한 번에 복사하고, 알림은 명부의 칸에 대해서만 말한다
  f.run(`trainers.roster.items=${JSON.stringify([trainer({id:'a',name:'가 강사',career:'기업 강의 3년'})])};trainers.roster.loaded=true;trainers.sel='tr_a000000000000000'`);
  press(f,'intro');await tick();
  assert.equal(asked.length,0);assert.equal(copied.length,1);assert.equal(said.at(-1),'소개 글을 복사했어요. 명부의 전화, 이메일, 강사료 칸과 메모, 평가는 넣지 않았어요.');
  // 흔적이 있으면 클립보드에 쓰기 전에 보이고, 창에서 고친 글만 복사한다. 명부는 바꾸지 않는다
  f.run(`trainers.roster.items=${JSON.stringify([trainer({id:'a',name:'가 강사',career:'기업 강의 3년\n<b>시간당 15</b>'})])}`);
  const calls=f.calls.length;press(f,'intro');await tick();
  assert.equal(copied.length,1,'보이기 전에는 복사하지 않는다');assert.equal(asked.length,1);
  assert.equal(asked[0][0],'복사하기 전에 확인해 주세요');assert.ok(asked[0][1].includes('1줄 있어요')&&asked[0][1].includes('&lt;b&gt;시간당 15')&&!asked[0][1].includes('<b>시간당'));
  f.elements['tr-intro-text'].value='가 강사\n\n경력\n기업 강의 3년';press(f,'intro-go');await tick();await tick();
  assert.deepEqual(copied.at(-1),'가 강사\n\n경력\n기업 강의 3년');assert.equal(said.at(-1),'확인한 소개 글을 복사했어요.');assert.equal(f.calls.length,calls,'명부를 바꾸지 않는다');
  // 복사가 막히면 알리고 창을 닫지 않는다
  let closed=0;f.context.closeModal=()=>{closed++;};f.context.navigator.clipboard.writeText=async()=>{throw Error('막힘');};
  press(f,'intro-go');await tick();await tick();assert.equal(closed,0);assert.equal(said.at(-1),'복사하지 못했어요. 골라 둔 글을 직접 복사해 주세요.');
});

test('12-19 내 글로 저장은 내가 고친 것만 바꾼다: 전체 편집에서 손대지 않은 칸과 줄, 한 칸 안의 손대지 않은 값은 최신 값이 남는다',async()=>{
  const row=(date,org,note='')=>({date,org,subject:'AI 특강',hours:2,learners:20,note});
  const base=trainer({id:'a',name:'가 강사',phone:'02-111-2222',email:'old@example.test',regions:['seoul','busan'],note:'옛 메모',subjects:[{key:'docs',level:'can',certifiedAt:'',expiresAt:''}],links:[{label:'블로그',url:'https://example.test/blog'}],history:[row('2026-11-01','가 구청'),row('2026-11-10','나 도서관')]});
  const start=()=>{const server=[JSON.parse(JSON.stringify(base))],log=[],f=fixture({api:putServer(server,log)});onRoster(f);toasts(f);f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([base])};trainers.roster.loaded=true;trainers.sel='${base.id}'`);return {f,server,log};};
  const theirs=over=>({...JSON.parse(JSON.stringify(base)),revision:2,...over});
  // 메모와 이력 한 줄, 출강 지역, 과목, 링크를 고치는 사이 다른 창이 단계, 메모, 이력, 지역, 과목, 링크를 고쳤다
  {
    const {f,server}=start();f.run(`trStartEdit('${base.id}')`);
    f.run(`(()=>{const d=trainers.edit.draft;d.note='내 메모';d.regions=['seoul','jeju'];d.subjects.push({key:'video',level:'can',certifiedAt:'',expiresAt:''});d.links.push({label:'유튜브',url:'https://example.test/yt'});d.history[1].note='내 줄 메모';d.history.push({date:'2026-12-02',org:'내 기관',subject:'보고서',hours:'1',learners:'',note:''});})()`);
    server[0]=theirs({stage:'resting',note:'남의 메모',cohort:'3기',regions:['seoul','busan','daegu'],subjects:[{key:'docs',level:'certified',certifiedAt:'2026-12-01',expiresAt:''}],links:[{label:'블로그',url:'https://example.test/blog2'}],history:[row('2026-11-01','가 구청','남의 줄 메모'),row('2026-11-10','나 도서관'),row('2026-12-05','남의 기관')]});
    assert.equal(await f.run('trSave()'),false);
    const note=f.run('trMineNote(trainers.edit)');
    assert.equal(note,'「내 글로 저장」을 누르면 메모를 내 글로 바꿔요. 출강 지역, 과목, 링크, 강의 이력에는 내가 고친 것만 얹어요. 나머지는 위에 보이는 값 그대로 남아요.');
    assert.ok(f.run('trTrainerDetailHtml()').includes(note));
    press(f,'conflict-mine');await tick();await tick();
    const now=server[0];
    assert.deepEqual([now.stage,now.cohort,now.note],['resting','3기','내 메모'],'손대지 않은 단계와 기수는 최신 값');
    assert.deepEqual([...now.regions].sort(),['daegu','jeju','seoul'],'내가 뺀 부산은 빠지고 남이 더한 대구는 남는다');
    assert.deepEqual(now.subjects.map(item=>`${item.key}:${item.level}`).sort(),['docs:certified','video:can']);
    assert.deepEqual(now.links.map(item=>item.url),['https://example.test/blog2','https://example.test/yt']);
    assert.deepEqual(now.history.map(item=>`${item.org}:${item.note}`),['가 구청:남의 줄 메모','나 도서관:내 줄 메모','남의 기관:','내 기관:']);
    assert.equal(f.run('trainers.edit'),null);
  }
  // 한 줄 고치기를 전체 편집으로 넓힌 뒤에도 같다. 같은 기관, 같은 주제 두 줄을 남이 함께 고쳐도 내 줄만 내 글이 된다(12-19 재검수)
  for(const known of [true,false]){
    const pair=[row('2026-11-01','가 구청'),row('2026-11-10','가 구청')],own={...JSON.parse(JSON.stringify(base)),history:pair};
    const server=[JSON.parse(JSON.stringify(own))],f=fixture({api:putServer(server,[])});onRoster(f);toasts(f);
    f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([own])};trainers.roster.loaded=true;trainers.sel='${own.id}';trStartSection('${own.id}','history',{index:1});trainers.edit.draft.history[1].note='내 메모'`);
    server[0]={...own,revision:2,history:[{...pair[0],learners:35},{...pair[1],learners:50}]};
    if(known)f.run(`trPlace(${JSON.stringify(server[0])})`);
    f.run(`trStartEdit('${own.id}')`);assert.equal(f.run('trainers.edit.section'),'all');
    if(!known)assert.equal(await f.run('trSave()'),false);
    assert.equal(f.run('Boolean(trainers.edit.conflict)'),true);
    press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(server[0].history.map(item=>`${item.date.slice(5)} ${item.learners} ${item.note}`),['11-01 35 ','11-10 20 내 메모'],known?'화면이 먼저 안 길':'저장하다 안 길');
  }
  // 내가 메모만 고쳤으면 바뀐 칸은 모두 그대로 남는다고 알린다
  {
    const {f,server}=start();f.run(`trStartEdit('${base.id}');trainers.edit.draft.note='내 메모'`);
    server[0]=theirs({stage:'resting',history:[...base.history,row('2026-12-05','남의 기관')]});
    assert.equal(await f.run('trSave()'),false);
    assert.equal(f.run('trMineNote(trainers.edit)'),'「내 글로 저장」을 누르면 내가 고친 칸만 바뀌고, 위에 보이는 값은 그대로 남아요.');
    press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual([server[0].stage,server[0].note,server[0].history.length],['resting','내 메모',3]);
  }
  // 전체 편집에서 내가 지운 줄은 지우고, 남이 고친 줄은 남긴다
  {
    const {f,server}=start();f.run(`trStartEdit('${base.id}');trainers.edit.draft.history.splice(0,2)`);
    server[0]=theirs({history:[row('2026-11-01','가 구청'),row('2026-11-10','나 도서관','남의 고침')]});
    assert.equal(await f.run('trSave()'),false);press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual(server[0].history.map(item=>`${item.org}:${item.note}`),['나 도서관:남의 고침']);
  }
  // 연락처 칸에서 전화만 고쳤으면 다른 창에서 고친 이메일과 겹치지 않는다: 묻지 않고 둘 다 남는다
  {
    const {f,server}=start();f.run(`trStartSection('${base.id}','contact');trainers.edit.draft.phone='02-333-4444'`);
    server[0]=theirs({email:'new@example.test'});
    assert.equal(await f.run('trSave()'),true);
    assert.deepEqual([server[0].phone,server[0].email],['02-333-4444','new@example.test']);
  }
  // 출강 지역 칸: 묻고, 내 글로 저장하면 내가 더하고 뺀 것만 얹는다
  {
    const {f,server}=start();f.run(`trStartSection('${base.id}','regions');trainers.edit.draft.regions=['seoul','jeju']`);
    server[0]=theirs({regions:['seoul','busan','daegu']});
    assert.equal(await f.run('trSave()'),false);
    assert.equal(f.run('trMineNote(trainers.edit)'),'「내 글로 저장」을 누르면 출강 지역에는 내가 고친 것만 얹어요.');
    press(f,'conflict-mine');await tick();await tick();
    assert.deepEqual([...server[0].regions].sort(),['daegu','jeju','seoul']);
  }
  // 이력 한 줄: 어느 줄이 바뀌는지 적고, 짝을 못 가리면 더해진다고 적는다
  {
    const {f,server}=start();f.run(`trStartSection('${base.id}','history',{index:1});trainers.edit.draft.history[1].note='내 줄 메모'`);
    server[0]=theirs({history:[base.history[0],row('2026-11-10','나 도서관','남의 고침')]});
    assert.equal(await f.run('trSave()'),false);
    assert.equal(f.run('trMineNote(trainers.edit)'),'「내 글로 저장」을 누르면 「2026년 11월 10일, 나 도서관」 줄이 내 글로 바뀌어요. 다른 줄은 그대로 남아요.');
    f.run(`trainers.edit.conflict=${JSON.stringify(theirs({history:[base.history[0]]}))}`);
    assert.equal(f.run('trMineNote(trainers.edit)'),'「내 글로 저장」을 누르면 내 줄이 새 줄로 더해져요. 다른 줄은 그대로 남아요.');
  }
});

test('12-19 한 칸 고치기를 닫을 때: 길게 쓴 글은 묻고, 짧은 글은 알림의 되돌리기로 남긴다',()=>{
  const f=fixture();onRoster(f);const said=toasts(f),asked=[];f.context.modal=title=>asked.push(title);f.context.closeModal=()=>{};
  const old='공공기관과 도서관에서 생성형 AI 강의를 다섯 해 동안 맡아 왔어요.';
  const a=trainer({id:'a',name:'가 강사',career:old});
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}';trStartSection('${a.id}','career')`);
  f.run(`trainers.edit.draft.career=${JSON.stringify(old+' 올해도.')}`);press(f,'cancel');
  assert.equal(f.run('trainers.edit'),null);assert.equal(asked.length,0);assert.equal(said.at(-1),'쓰던 글을 닫았어요.');
  f.run(`trStartSection('${a.id}','career');trainers.edit.draft.career=${JSON.stringify(old+' 올해는 소상공인 홍보물 과정과 어르신 스마트폰 기초 과정을 새로 열어 맡고 있어요.')}`);press(f,'cancel');
  assert.deepEqual(asked,['고치던 글이 있어요']);assert.ok(f.run('trainers.edit.draft.career').includes('소상공인'),'묻는 동안 쓰던 글은 그대로');
  press(f,'leave-keep');assert.ok(f.run('trainers.edit.draft.career').includes('소상공인'));
  press(f,'cancel');press(f,'leave-drop');assert.equal(f.run('trainers.edit'),null);
  // 출강 지역처럼 고르는 칸은 바로 다시 고를 수 있어 묻지 않는다
  f.run(`trStartSection('${a.id}','regions');trainers.edit.draft.regions=['seoul','busan']`);press(f,'cancel');
  assert.equal(asked.length,2);assert.equal(f.run('trainers.edit'),null);
});

test('12-19 소개 글과 경력에 연락처와 강사료가 새지 않는다: 문장 속 전화, 이메일, 카카오톡 아이디, 강사료를 빼고 다른 경력은 남긴다',()=>{
  const f=fixture(),drop=(text,known)=>f.run(`trDropContact(${JSON.stringify(text)}${known?`,{known:new Set(${JSON.stringify(known)})}`:''})`);
  assert.equal(drop('문의는 010-1234-5678 또는 minji@example.test 로 주세요'),'');
  assert.equal(drop('공공기관 강의 5년, 문의 010 1234 5678, 도서관 특강 다수'),'공공기관 강의 5년, 도서관 특강 다수');
  assert.equal(drop('기업 강의를 맡아 왔습니다. 연락은 +82 10-1234-5678 로 부탁드립니다.'),'기업 강의를 맡아 왔습니다.');
  assert.equal(drop('AI 강사 김민지 (010.1234.5678) 생성형 AI 전문'),'AI 강사 김민지 생성형 AI 전문');
  assert.equal(drop('카카오톡 아이디: minji_ai\n카카오톡 챗봇 만들기 강의'),'카카오톡 챗봇 만들기 강의');
  for(const keep of ['2019.03 ~ 2024.02 합성 구청 강의 1,200시간','2020-2024 교육생 3,500명, 만족도 4.9','합성자격 제2024-0312-0001호','02학번 동문 특강'])assert.equal(drop(keep),keep,'연락처가 아닌 숫자는 그대로: '+keep);
  assert.equal(drop('대표 010-1111-2222, 사무실 02-333-4444',['01011112222']),'사무실 02-333-4444','제 칸에 옮긴 연락처만 뺀다');
  // 연락처를 뺀 자리에 부스러기를 남기지 않고, 연락처가 아닌 글은 지우지 않는다(12-19 재검수)
  for(const [from,to] of [
    ['기업 강의 다수 (H.P 010-1234-5678)','기업 강의 다수'],['기업 강의 다수 (H.P. 010-1234-5678)','기업 강의 다수'],
    ['minji@example.test로 연락 주시면 강의 계획서를 보내 드립니다',''],['010-1234-5678(김민지)',''],
    ['기업 강의를 맡아 왔고 연락은 010-1234-5678 로 부탁드립니다','기업 강의를 맡아 왔고'],['010-1234-5678이고 공공기관 강의를 5년 했습니다','공공기관 강의를 5년 했습니다'],
    ['010-1234-5678 전화영어 강의 3년','전화영어 강의 3년'],['기업 강의 (연락처: 010-1234-5678, 서울 거주) 다수','기업 강의, 서울 거주 다수'],
    ['제 02-1234-5678호 자격','제 02-1234-5678호 자격'],
    ['카카오톡: minji_ai',''],['카톡 minji_ai 로 연락주세요',''],['오픈채팅 https://open.kakao.com/o/abc123',''],
    ['카카오톡 API 연동 강의','카카오톡 API 연동 강의'],['카카오톡: ChatGPT 활용 강의','카카오톡: ChatGPT 활용 강의'],['카카오톡 chatbot 만들기','카카오톡 chatbot 만들기'],
  ])assert.equal(drop(from),to,from);
  // 「강사비」, 「출강비」도 강사료로 읽는다
  const money=line=>json(f,`(()=>{const p=trParseProfile(${JSON.stringify('김민지 강사\n'+line+'\n공공기관 생성형 AI 강의 5년')});return {wish:p.feeWish,note:p.feeNote,career:p.career};})()`);
  assert.deepEqual(money('강사비 20만 원'),{wish:200000,note:'',career:'공공기관 생성형 AI 강의 5년'});
  assert.deepEqual(money('강사비: 2시간 30만 원'),{wish:null,note:'강사비: 2시간 30만 원',career:'공공기관 생성형 AI 강의 5년'});
  assert.deepEqual(money('출강비 30만 원 (교통비 별도)'),{wish:null,note:'출강비 30만 원 (교통비 별도)',career:'공공기관 생성형 AI 강의 5년'});
  for(const line of ['강사비 20만 원','희망 강사비는 20만원입니다','출강비 30만 원 (교통비 별도)','강의비 20만 원','사례비 10만 원'])assert.ok(!/만/.test(f.run(`trIntroText(${JSON.stringify(trainer({career:line+'\n기업 강의 3년'}))},'${TODAY}')`)),line);
  // 붙여 넣기: 문장 속 연락처는 경력에 남지 않는다
  const p=json(f,`trParseProfile(${JSON.stringify(['이름: 김민지','공공기관 생성형 AI 강의 5년','문의는 010-1234-5678 또는 minji@example.test 로 주세요'].join('\n'))})`);
  assert.equal(p.phone,'010-1234-5678');assert.equal(p.email,'minji@example.test');assert.equal(p.career,'공공기관 생성형 AI 강의 5년');
  // 소개 글: 손으로 적은 경력과 자격에 있어도 뺀다
  const t=trainer({name:'가 강사',career:'기업 강의 7년, 회당 강사료 50만 원, 도서관 특강 30번\n문의 010-2222-3333',credentials:'합성 자격 1급 (메일 ga@example.test)',history:[{date:'2026-11-20',org:'합성 구청 02-123-4567',subject:'보고서 쓰기',hours:2,learners:20,note:''}]});
  const text=f.run(`trIntroText(${JSON.stringify(t)},'${TODAY}')`);
  for(const part of ['기업 강의 7년','도서관 특강 30번','합성 자격 1급','합성 구청, 보고서 쓰기'])assert.ok(text.includes(part),part+'\n'+text);
  for(const secret of ['010-2222','example.test','50만','02-123','강사료'])assert.ok(!text.includes(secret),secret+'\n'+text);
  assert.ok(!f.run(`trIntroText(${JSON.stringify(trainer({career:'문의 010-2222-3333'}))},'${TODAY}')`).includes('경력'),'뺀 뒤 남은 글이 없으면 경력 머리도 쓰지 않는다');
});

test('12-19 붙여 넣어 채우기: 소개 글을 이 브라우저 안에서만 읽어 빈칸만 채우고, 회당 강사료는 메모로 둔다',()=>{
  const f=fixture();
  const text=['김민지 강사','연락처: 010 1234 5678 / minji@example.test','인스타그램 instagram.com/minji_ai','거주지: 경기 성남시 분당구','출강 가능 지역: 서울, 경기, 온라인','강의 대상: 직장인, 소상공인, 중학교 진로 특강','희망 강사료: 시간당 15만 원','생성형 AI 업무 활용과 유튜브 쇼츠 영상 편집 강의 5년'].join('\n');
  const before=f.calls.length;
  const p=json(f,`trParseProfile(${JSON.stringify(text)})`);
  assert.equal(f.calls.length,before,'밖으로 보내지 않는다');
  assert.equal(p.name,'김민지');assert.equal(p.phone,'010-1234-5678');assert.equal(p.email,'minji@example.test');
  assert.deepEqual(p.links,[{label:'인스타그램',url:'https://instagram.com/minji_ai'}]);
  assert.equal(p.homeRegion,'경기 성남시');
  assert.deepEqual(p.regions,['seoul','gyeonggi','online']);
  assert.deepEqual(p.audiences,['office','owner','youth']);
  assert.equal(p.feeWish,150000);assert.equal(p.feeNote,'');
  assert.ok(p.subjects.includes('ai-basics')&&p.subjects.includes('video'));
  assert.ok(!p.subjects.includes('marketing'),'인스타그램 링크 줄을 홍보 과목으로 읽지 않는다');
  assert.equal(p.career,'생성형 AI 업무 활용과 유튜브 쇼츠 영상 편집 강의 5년','연락처, 지역, 대상, 강사료 줄은 경력에 다시 넣지 않는다');
  // 빈칸만 채운다: 이미 적은 이름과 지역은 두고 목록은 더한다
  const filled=json(f,`(()=>{const d=trBlankDraft();d.name='김민지';d.regions=['busan'];const done=trFillDraft(d,trParseProfile(${JSON.stringify(text)}));return {d,done};})()`);
  assert.equal(filled.d.name,'김민지');assert.deepEqual(filled.d.regions,['busan','seoul','gyeonggi','online']);
  assert.equal(filled.d.feeWish,'150000');
  assert.ok(filled.done.includes('전화')&&filled.done.includes('링크 1개')&&!filled.done.includes('이름'));
  const session=json(f,`trParseProfile('강사료: 회당 30만 원')`);
  assert.equal(session.feeWish,null);assert.equal(session.feeNote,'강사료: 회당 30만 원');
  assert.equal(json(f,`trParseProfile('프로필\\n홍길동 강사입니다')`).name,'','첫 줄의 「프로필」은 이름이 아니다');
});

test('12-19 붙여 넣어 채우기: 연도와 사람 수를 강사료로, 이메일 주소를 사는 곳으로, 「프로필」을 이름으로 읽지 않는다',()=>{
  const f=fixture(),read=(...lines)=>json(f,`trParseProfile(${JSON.stringify(lines.join('\n'))})`);
  // 강사료: 경력 줄의 연도가 먼저 나와도 아래의 진짜 강사료를 읽고, 경력 줄은 경력에 남긴다
  let p=read('2025년 공공기관 AI 교육 (1시간 특강)','희망 강사료: 시간당 15만 원');
  assert.equal(p.feeWish,150000);assert.equal(p.feeNote,'');assert.equal(p.career,'2025년 공공기관 AI 교육 (1시간 특강)');
  p=read('2026년 기준 강사료: 150,000원');assert.equal(p.feeWish,150000);
  p=read('2026년 1월 1일 기준 강사료 120000');assert.equal(p.feeWish,120000,'날짜의 「1월 1일」을 월 단위 값으로 보지 않는다');
  p=read('강의료는 협의, 2025년 1만 명 앞 강연');assert.equal(p.feeWish,null);assert.equal(p.feeNote,'');
  p=read('강사료 문의 010-1234-5678');assert.equal(p.feeWish,null);assert.equal(p.phone,'010-1234-5678');
  p=read('1시간 12만 원');assert.equal(p.feeWish,120000);
  p=read('강사료: 시간당 10~15만 원');assert.equal(p.feeWish,null,'폭이 있는 값은 한 값으로 줄이지 않는다');assert.equal(p.feeNote,'강사료: 시간당 10~15만 원');
  p=read('강사료 20만 원 (2시간 기준)');assert.equal(p.feeWish,null,'두 시간 값을 시간당으로 읽지 않는다');assert.equal(p.feeNote,'강사료 20만 원 (2시간 기준)');
  p=read('강사료: 반일 40만 원');assert.equal(p.feeWish,null);
  p=read('시간당 15만 원 (2시간 이상)');assert.equal(p.feeWish,150000);
  p=read('희망 강사료: 시간당 15만 원','특강 강의료: 회당 40만 원','강의 5년');assert.equal(p.feeWish,150000);assert.equal(p.feeNote,'특강 강의료: 회당 40만 원');assert.equal(p.career,'강의 5년');
  p=read('강사료: 월 4회 80만 원');assert.equal(p.feeWish,null);assert.equal(p.feeNote,'강사료: 월 4회 80만 원');
  // 사는 지역
  p=read('이메일 주소: minji@example.test','블로그 주소: https://blog.naver.com/minji','거주지: 경기 성남시 분당구');
  assert.equal(p.homeRegion,'경기 성남시');assert.equal(p.email,'minji@example.test');assert.equal(p.career,'');
  assert.equal(read('주소: minji@example.test').homeRegion,'');
  assert.equal(read('현재 서울 마포구 거주').homeRegion,'서울 마포구');
  assert.equal(read('- 거주지: 부산 해운대구').homeRegion,'부산 해운대구');
  // 이름
  assert.equal(read('안녕하세요, 강사 프로필입니다.','이름: 김민지').name,'김민지');
  assert.equal(read('강사 소개입니다.','• 성명: 김민지').name,'김민지');
  assert.equal(read('저는 프리랜서입니다.','AI 강사 김민지입니다.').name,'김민지');
  assert.equal(read('강사 김민지입니다.').name,'김민지');
});

test('12-19 소개 글 복사: 과목, 대상, 지역, 경력, 강의 이력, 링크만 담고 연락처, 강사료, 메모, 평가, 다음 할 일, 끝난 인정 과목은 넣지 않는다',()=>{
  const f=fixture();
  const t=trainer({name:'가 강사',phone:'010-0000-0000',email:'ga@example.test',feeWish:150000,feeNote:'교통비 별도',note:'비밀 메모',consent:'agreed',
    regions:['seoul','online'],audiences:['office'],subjects:[{key:'docs',level:'can',certifiedAt:'',expiresAt:''},{key:'video',level:'certified',certifiedAt:'2025-01-01',expiresAt:'2025-07-01'}],
    career:'공공기관 AI 문서 강의 3년',credentials:'합성 자격 1급',
    history:[{date:'2026-11-20',org:'합성 구청',subject:'보고서 쓰기',hours:2,learners:20,note:'기관 담당자 평 좋음'}],
    evaluations:[{date:'2026-11-21',kind:'class',score:9,note:'평가 메모'}],nextAction:{date:'2026-12-20',text:'계약서 보내기'},
    links:[{label:'포트폴리오',url:'https://example.test/ga'},{label:'',url:'javascript:alert(1)'}]});
  const text=f.run(`trIntroText(${JSON.stringify(t)},'${TODAY}')`);
  for(const part of ['가 강사','강의 과목: AI 문서와 보고서','가르쳐 본 대상: 직장인','출강 지역: 서울, 온라인','공공기관 AI 문서 강의 3년','합성 자격 1급','2026년 11월 20일, 합성 구청, 보고서 쓰기, 2시간, 20명','포트폴리오 https://example.test/ga'])assert.ok(text.includes(part),part);
  for(const secret of ['010-0000-0000','ga@example.test','150,000','교통비','비밀 메모','기관 담당자','평가 메모','계약서 보내기','javascript:','AI 영상'])assert.ok(!text.includes(secret),secret);
  assert.equal(text.split('\n')[0],'가 강사','이름이 이미 「강사」로 끝나면 호칭을 거듭 붙이지 않는다');
  assert.equal(f.run(`trIntroText(${JSON.stringify(trainer({name:'김민지'}))},'${TODAY}')`).split('\n')[0],'김민지 강사');
});

test('12-19 강사료 「15만 원」은 150000으로 읽고, 알림의 토씨는 받침에 맞춘다',()=>{
  const f=fixture();
  for(const [raw,value] of [['15만 원','150000'],['15만5천원','155000'],['5천','5000'],['150,000원','150,000원']])assert.equal(f.run(`trMoneyNorm(${JSON.stringify(raw)})`),value,raw);
  const fee=raw=>json(f,`(()=>{const d=trBlankDraft();d.name='x';d.feeWish=${JSON.stringify(raw)};return trDraftToTrainer(d).feeWish;})()`);
  assert.equal(fee('15만 원'),150000);assert.equal(fee('150,000원'),150000);
  assert.deepEqual(['연락처','메모','출강 지역','링크','SYNK 소속','받음','서울','프리랜서'].map(word=>f.run(`trObj(${JSON.stringify(word)})+trTo(${JSON.stringify(word)})`)),['를로','를로','을으로','를로','을으로','을으로','을로','를로']);
});

test('12-19 자세히: 빈 칸은 줄 대신 적는 단추로 모으고, 빈 덩이는 머리 줄만 두며, 없는 연락처 단추는 세우지 않고, 메뉴에 「전체 편집」과 「소개 글 복사」가 있다',()=>{
  const f=fixture();onRoster(f);
  const a=trainer({id:'a',name:'가 강사',regions:[],stage:'active'});
  f.run(`trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  const html=f.run('trTrainerDetailHtml()');
  assert.ok(html.includes('id="tr-em-regions"')&&!html.includes('id="tr-pr-regions"'),'빈 출강 지역은 줄이 아니라 적는 단추로 둔다');
  assert.ok(!html.includes('비어 있음'),'「비어 있음」을 줄마다 되풀이하지 않는다');
  assert.ok(!/아직 (없어요|적은)/.test(html),'빈 덩이에 같은 글을 되풀이하지 않는다');
  assert.match(html,/class="tr-blk is-empty" id="tr-blk-history"/);
  assert.ok(html.includes('id="tr-qa-intro"')&&!html.includes('id="tr-qa-call"')&&!html.includes('id="tr-qa-copy"'),'전화와 이메일이 없으면 걸기와 복사 단추를 두지 않는다');
  const items=json(f,'trMenuItems().filter(Boolean).map(i=>i[1])');
  assert.ok(items.includes('전체 편집')&&items.includes('소개 글 복사'));
});

test('12-19 한 칸 고치기를 Esc로 닫으면 묻지 않고 쓰던 글은 되돌리기로 다시 열며, E를 누르면 쓰던 글을 들고 전체 편집으로 넓힌다',()=>{
  const a=trainer({id:'a',name:'가 강사'});
  const f=fixture();onRoster(f);toasts(f);let asked=0;f.context.modal=()=>{asked++;};
  f.run(`trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  f.run(`trStartSection('${a.id}','note');trainers.edit.draft.note='쓰던 메모'`);
  f.run('trCancelEdit()');
  assert.equal(asked,0);assert.equal(f.run('trainers.edit'),null);
  f.context.wsO.toastRun();
  assert.equal(f.run('trainers.edit.section'),'note');assert.equal(f.run('trainers.edit.draft.note'),'쓰던 메모');
  f.run(`trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.section'),'all');assert.equal(f.run('trainers.edit.draft.note'),'쓰던 메모');
  assert.ok(f.run('trTrainerDetailHtml()').includes('id="tr-f-name"'));
});

test('12-19 한 칸을 고치다 전체 편집으로 넓히면 나머지 칸은 지금 판으로 채우고, 고치던 칸이 다른 곳에서 바뀌었으면 쓴 글을 들고 충돌로 보인다',async()=>{
  const a=trainer({id:'a',name:'가 강사',stage:'active',note:'처음 메모',nextAction:{date:'2026-12-20',text:'자료 받기'}});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  // 메모를 쓰는 사이 단계를 바로 바꾸고 다음 할 일을 마쳤다
  f.run(`trStartSection('${a.id}','note');trainers.edit.draft.note='쓰던 메모'`);
  await f.run(`trChangeStage('${a.id}','resting',{reveal:true})`);
  await f.run(`trFinishNext('${a.id}')`);
  assert.equal(log.length,2);
  f.run(`trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.section'),'all');assert.equal(f.run('trainers.edit.conflict'),null);
  assert.equal(f.run('trainers.edit.draft.stage'),'resting','바로 바꾼 단계가 옛 값으로 돌아가지 않는다');
  assert.equal(f.run('trainers.edit.draft.nextAction.text'),'','마친 다음 할 일이 되살아나지 않는다');
  assert.equal(f.run('trainers.edit.draft.note'),'쓰던 메모');assert.equal(f.run('trDirty()'),true);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(log.length,3,'충돌 없이 한 번에 저장한다');
  assert.deepEqual([log[2].trainer.stage,log[2].trainer.nextAction,log[2].trainer.note],['resting',null,'쓰던 메모']);
  // 다른 창에서 같은 칸을 먼저 고쳤으면 넓힌 편집에서 그 칸만 충돌로 보인다
  f.run(`trStartSection('${a.id}','note');trainers.edit.draft.note='내 메모'`);
  server[0]={...server[0],revision:server[0].revision+1,note:'다른 창 메모',cohort:'2기'};f.run(`trPlace(${JSON.stringify(server[0])})`);
  f.run(`trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.draft.note'),'내 메모');assert.equal(f.run('trainers.edit.draft.cohort'),'2기');
  assert.deepEqual(json(f,'trConflictChanged(trainers.edit)'),['note'],'다른 칸은 바뀐 것으로 세지 않는다');
  const html=f.run('trTrainerDetailHtml()');
  assert.ok(html.includes('다른 곳에서 먼저 고쳤어요.')&&html.includes('다른 창 메모'));
  press(f,'conflict-mine');await tick();await tick();
  assert.deepEqual([log.at(-1).trainer.note,log.at(-1).trainer.cohort],['내 메모','2기']);assert.equal(f.run('trainers.edit'),null);
  // 열기만 하고 쓰지 않았으면 다른 창의 값을 그대로 받고 충돌로 보이지 않는다
  f.run(`trStartSection('${a.id}','note')`);
  server[0]={...server[0],revision:server[0].revision+1,note:'또 고친 메모'};f.run(`trPlace(${JSON.stringify(server[0])})`);
  f.run(`trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.draft.note'),'또 고친 메모');assert.equal(f.run('trainers.edit.conflict'),null);assert.equal(f.run('trDirty()'),false);
  assert.equal(f.run('trainers.edit.revision'),server[0].revision);
  // 저장하는 중에는 넓히지 않는다
  f.run(`trainers.edit=null;trStartSection('${a.id}','note');trainers.edit.saving=true;trStartEdit('${a.id}')`);
  assert.equal(f.run('trainers.edit.section'),'note');
});

test('12-19 한 칸을 쓰는 중에 완료나 소속을 바로 바꿔도 쓰던 상자가 화면에 남고, 저장하는 사이 닫아도 저장된 값과 알림이 남는다',async()=>{
  const today=fixture().run('trToday()');
  const a=trainer({id:'a',name:'가 강사',kind:'trainee',cohort:'1기',nextAction:{date:today,text:'자료 받기'}}),b=trainer({id:'b',name:'나 강사',nextAction:{date:today,text:'계약서'}});
  const server=[{...a},{...b}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a,b])};trainers.roster.loaded=true;trainers.filter='todo';trainers.sel='${a.id}'`);
  // 「할 일」 보기에서 메모를 쓰다 완료를 누르면 그 강사는 목록에서 빠지지만 쓰던 상자는 그대로 보인다
  f.run(`trStartSection('${a.id}','note');trainers.edit.draft.note='쓰던 메모'`);
  await f.run(`trFinishNext('${a.id}')`);
  assert.equal(f.run('trainers.sel'),a.id,'고른 강사를 옮기지 않는다');
  assert.ok(json(f,'trRosterShown().map(t=>t.name)').includes('가 강사'),'거르기를 풀어 목록에도 남긴다');
  assert.ok(f.run('trTrainerDetailHtml()').includes('id="tr-f-note"'));
  assert.equal(await f.run('trSave()'),true);assert.equal(log.at(-1).trainer.note,'쓰던 메모');
  // 쓰던 상자가 없으면 「할 일」 보기에서는 이웃으로 넘어간다
  f.run(`trainers.filter='todo';trainers.sel='${b.id}'`);
  await f.run(`trFinishNext('${b.id}')`);
  assert.notEqual(f.run('trainers.sel'),b.id);
  // 양성 기수를 고치는 중에 기수가 빈 강사의 소속을 바꿔도 기수 상자는 남는다
  server[0]={...server[0],revision:server[0].revision+1,cohort:''};f.run(`trPlace(${JSON.stringify(server[0])});trainers.filter='all';trainers.sel='${a.id}';trStartSection('${a.id}','cohort');trainers.edit.draft.cohort='3기'`);
  await f.run(`trSetKind('${a.id}','freelance')`);
  assert.ok(f.run('trTrainerDetailHtml()').includes('id="tr-f-cohort"'),'쓰던 기수 칸이 사라지지 않는다');
  // 저장을 누르고 답이 오기 전에 닫았다: 저장된 값은 명부에 반영하고 알림도 띄운다
  const saving=f.run('trSave()');f.run('trainers.edit=null');
  assert.equal(await saving,true);
  assert.equal(f.run(`trFind('${a.id}').cohort`),'3기');assert.equal(said.at(-1),'「가 강사」 강사의 양성 기수를 저장했어요.');
});

test('12-19 강의 이력 더하기는 빈 줄 하나만 열고, 쓰지 않고 저장하면 보내지 않으며, 줄을 누르면 그 줄만 고친다',async()=>{
  const a=trainer({id:'a',name:'가 강사',history:[{date:'2026-11-20',org:'합성 구청',subject:'보고서',hours:2,learners:20,note:''},{date:'2026-10-01',org:'합성 도서관',subject:'AI 특강',hours:1.5,learners:null,note:''}]});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  press(f,'add',{trSec:'history'});
  assert.deepEqual(json(f,'trainers.edit.only'),[2]);
  const html=f.run('trTrainerDetailHtml()');
  assert.ok(html.includes('tr-f-history-2-date')&&!html.includes('tr-f-history-0-date'),'새 줄만 입력 상자로 연다');
  assert.ok(html.includes('합성 구청'),'나머지 줄은 그대로 보인다');
  assert.equal(await f.run('trSave()'),true);assert.equal(log.length,0,'빈 줄만 있으면 보내지 않는다');
  press(f,'row',{trSec:'history',trIndex:'1'});
  assert.deepEqual(json(f,'trainers.edit.only'),[1]);
  f.run(`trainers.edit.draft.history[1].learners='12'`);
  assert.equal(await f.run('trSave()'),true);
  assert.equal(log.length,1);assert.equal(log[0].trainer.history[1].learners,12);assert.equal(log[0].trainer.history[0].org,'합성 구청');
  assert.equal(said.at(-1),'「가 강사」 강사의 강의 이력을 저장했어요.');
});

test('12-19 저장된 강의 이력 줄 하나를 열면 「이 줄 지우기」로 바로 지우고 되돌리기로 되살리며, 새로 더한 줄에는 지우기 단추를 두지 않는다',async()=>{
  const a=trainer({id:'a',name:'가 강사',history:[{date:'2026-11-20',org:'합성 구청',subject:'보고서',hours:2,learners:20,note:''},{date:'2026-10-01',org:'합성 도서관',subject:'AI 특강',hours:1.5,learners:null,note:''}]});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify([a])};trainers.roster.loaded=true;trainers.sel='${a.id}'`);
  press(f,'add',{trSec:'history'});
  let html=f.run('trTrainerDetailHtml()');
  assert.ok(!html.includes('data-tr-action="del-row"')&&!html.includes('id="tr-row-delete"'),'새 줄 하나는 취소로 닫으니 지우기를 두지 않는다');
  press(f,'add',{trSec:'history'});
  html=f.run('trTrainerDetailHtml()');
  assert.equal((html.match(/data-tr-action="del-row"/g)||[]).length,2,'새 줄을 둘 이상 열면 줄마다 빼기');
  press(f,'cancel');
  press(f,'row',{trSec:'history',trIndex:'1'});
  html=f.run('trTrainerDetailHtml()');
  assert.ok(html.includes('id="tr-row-delete"')&&!html.includes('data-tr-action="del-row"'),'저장된 줄 하나를 열면 아래 줄에 「이 줄 지우기」만');
  f.run(`trainers.edit.draft.history[1].org='고치다 만 글'`);
  press(f,'row-delete',{trSec:'history',trIndex:'1'});await tick();await tick();
  assert.equal(log.length,1);
  assert.deepEqual(log[0].trainer.history.map(row=>row.org),['합성 구청'],'열어 둔 그 줄만 지운다');
  assert.equal(f.run('trainers.edit'),null,'고치기 상자는 닫힌다');
  assert.equal(said.at(-1),'「가 강사」 강사의 강의 이력 한 줄을 지웠어요.');
  f.context.wsO.toastRun();await tick();await tick();
  assert.equal(log.length,2);assert.deepEqual(log[1].trainer.history.map(row=>row.org),['합성 구청','합성 도서관'],'되돌리기로 되살린다');
  // 그사이 다른 곳에서 그 줄을 고쳤으면 지우지 않는다
  press(f,'row',{trSec:'history',trIndex:'0'});
  server[0]={...server[0],revision:server[0].revision+1,history:[{...server[0].history[0],note:'다른 창'},server[0].history[1]]};f.run(`trPlace(${JSON.stringify(server[0])})`);
  press(f,'row-delete',{trSec:'history',trIndex:'0'});await tick();
  assert.equal(log.length,2,'바뀐 줄은 보내지 않는다');
  assert.equal(said.at(-1),'그사이 이 줄이 바뀌어서 지우지 않았어요. 다시 열어 확인해 주세요.');
  assert.equal(f.run('trainers.edit.section'),'history','지우지 않았으면 고치기 상자는 그대로');
});

// 12-19 유호님 「기능적이나 직관적이게 고객입장에서 더 편리해야해」: 빈칸 많은 강사와 모집 공고를 다시 다듬은 것
const rosterOf=(f,items,sel)=>f.run(`trainers.userId='u1';trainers.roster.items=${JSON.stringify(items)};trainers.roster.loaded=true;trainers.sel='${sel}'`);
const emptyIds=html=>[...html.matchAll(/id="(tr-em-[a-z]+)"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]*)</g)].map(m=>[m[1],m[2]]);

test('12-19 빈 칸 단추: 비어 있는 칸만 차례대로 두고, 전화와 이메일은 하나만 비면 그 이름으로, 양성 기수는 수강생 출신에게만, 다 찼거나 보관한 강사에게는 두지 않는다',()=>{
  const f=fixture();onRoster(f);
  const bare=trainer({id:'a',name:'가 강사',regions:[]});
  rosterOf(f,[bare],bare.id);
  assert.deepEqual(emptyIds(f.run('trTrainerDetailHtml()')),[['tr-em-contact','연락처'],['tr-em-regions','출강 지역'],['tr-em-audiences','가르쳐 본 대상'],['tr-em-fee','강사료'],['tr-em-availability','가능한 시간'],['tr-em-home','사는 지역']]);
  for(const id of ['phone','email','regions','audiences','fee','availability','homeRegion','cohort'])assert.ok(!f.run('trTrainerDetailHtml()').includes(`id="tr-pr-${id}"`),id);
  for(const id of ['stage','kind','consent'])assert.ok(f.run('trTrainerDetailHtml()').includes(`id="tr-pr-${id}"`),id);
  const cells=over=>json(f,`trEmptyCells(${JSON.stringify(trainer({regions:[],...over}))}).map(c=>[c.section,c.label,c.focus])`);
  assert.deepEqual(cells({phone:'010-0000-0000'})[0],['contact','이메일','email']);
  assert.deepEqual(cells({email:'ga@example.test'})[0],['contact','전화','phone']);
  assert.deepEqual(cells({phone:'010-0000-0000',email:'ga@example.test'})[0],['regions','출강 지역','']);
  assert.deepEqual(cells({kind:'trainee'}).at(-1),['cohort','양성 기수','']);assert.ok(!cells({kind:'trainee',cohort:'1기'}).some(([section])=>section==='cohort'));
  assert.ok(!cells({feeNote:'교통비 따로'}).some(([section])=>section==='fee'),'강사료 메모만 있어도 적힌 칸이다');
  const full=trainer({id:'b',name:'나 강사',phone:'010-0000-0000',email:'na@example.test',audiences:['workers'],feeWish:100000,availability:'평일 오전',homeRegion:'서울 마포구'});
  rosterOf(f,[full],full.id);assert.ok(!f.run('trTrainerDetailHtml()').includes('class="tr-em"'));
  const kept=trainer({id:'c',name:'다 강사',regions:[],archived:true});
  f.run(`trainers.filter='archived';trainers.archived.items=${JSON.stringify([kept])};trainers.archived.loaded=true;trainers.sel='${kept.id}'`);
  const html=f.run('trTrainerDetailHtml()');assert.ok(html.includes('다 강사')&&!html.includes('class="tr-em"'));
});

test('12-19 빈 칸 단추로 열면 입력 상자가 단추 바로 아래에 열리고, 저장하면 그다음 빈 칸 단추로 초점이 가며, 채운 칸은 줄로 올라온다',async()=>{
  const a=trainer({id:'a',name:'가 강사',regions:[],email:'ga@example.test'});
  const server=[{...a}],log=[];
  const f=fixture({api:putServer(server,log)});onRoster(f);const said=toasts(f);
  rosterOf(f,[a],a.id);
  const focused=[];const get=f.context.document.getElementById;
  f.context.document.getElementById=id=>{if(/^tr-(em|pr)-/.test(id)){const html=f.run('trTrainerDetailHtml()');return html.includes(`id="${id}"`)?{...get(id),focus:()=>focused.push(id)}:null;}return get(id);};
  // 줄이 없는 칸: 단추 줄 아래
  f.run(`trStartSection('${a.id}','regions',{back:'tr-em-regions'})`);
  let html=f.run('trTrainerDetailHtml()');
  assert.ok(html.indexOf('class="tr-em"')<html.indexOf('class="tr-pg-edit"'));
  assert.match(html,/id="tr-em-regions"[^>]*aria-expanded="true"/);assert.match(html,/id="tr-em-fee"[^>]*aria-expanded="false"/);
  f.run("trainers.edit.draft.regions=['seoul']");
  assert.equal(await f.run('trSectionSave()'),true);
  assert.deepEqual(log.at(-1).trainer.regions,['seoul']);
  assert.equal(focused.at(-1),'tr-em-audiences','다음 빈 칸 단추로 간다');
  html=f.run('trTrainerDetailHtml()');assert.ok(html.includes('id="tr-pr-regions"')&&!html.includes('id="tr-em-regions"'));
  assert.match(said.at(-1),/출강 지역을 저장했어요/);
  // 이메일 줄이 있는 연락처: 그 줄 바로 아래에 연다
  f.run(`trStartSection('${a.id}','contact',{back:'tr-em-contact'})`);
  html=f.run('trTrainerDetailHtml()');
  assert.ok(html.indexOf('id="tr-pr-email"')<html.indexOf('class="tr-pg-edit"')&&html.indexOf('class="tr-pg-edit"')<html.indexOf('class="tr-em"'));
  // 쓰지 않고 닫으면 연 단추로 돌아온다
  f.run('trCancelEdit()');assert.equal(focused.at(-1),'tr-em-contact');
  // 마지막 빈 칸을 채우면 방금 채운 줄로 간다
  f.run(`trStartSection('${a.id}','home',{back:'tr-em-home'});trainers.edit.draft.homeRegion='서울 마포구'`);
  assert.equal(await f.run('trSectionSave()'),true);assert.equal(focused.at(-1),'tr-pr-homeRegion');
  // 적힌 줄에서 연 칸은 그 줄로 돌아온다(다음 빈 칸으로 건너뛰지 않는다)
  f.run(`trStartSection('${a.id}','home',{back:'tr-pr-homeRegion'});trainers.edit.draft.homeRegion='서울 은평구'`);
  assert.equal(await f.run('trSectionSave()'),true);assert.equal(focused.at(-1),'tr-pr-homeRegion');
  // 수강생 출신의 양성 기수를 쓰는 중에 소속을 바꿔 단추가 사라져도 쓰던 상자는 남는다
  f.run("trPlace({...trainers.roster.items[0],kind:'trainee'})");
  f.run(`trStartSection('${a.id}','cohort',{back:'tr-em-cohort'});trainers.edit.draft.cohort='2기'`);
  f.run("trPlace({...trainers.roster.items[0],kind:'freelance'})");
  html=f.run('trTrainerDetailHtml()');assert.ok(!html.includes('id="tr-em-cohort"')&&html.includes('class="tr-pg-edit"')&&html.includes('value="2기"'));
});

test('12-19 출강 지역을 안 적은 강사는 공고에서 따로 보이고, 「지역 적기」를 누르면 그 강사의 출강 지역 칸이 열리며, 강사 쪽에는 지역을 적으면 더 볼 공고 수를 알린다',()=>{
  const f=fixture();
  const items=[trainer({id:'a',name:'서울 강사'}),trainer({id:'b',name:'지역 빈 강사',regions:[],homeRegion:'경기 김포'}),trainer({id:'c',name:'지역 빈 영상',regions:[],subjects:[{key:'video',level:'can',certifiedAt:'',expiresAt:''}]}),trainer({id:'d',name:'지역 빈 양성',regions:[],stage:'training'}),trainer({id:'e',name:'부산 강사',regions:['busan']})];
  const day=f.run('trToday()'),soon=dayShift(day,6);
  const seoul=posting({id:'seoul',deadline:soon,facts:{'지역':'서울'}}),jeju=posting({id:'jeju',deadline:soon,facts:{'지역':'제주'}}),any=posting({id:'any',deadline:soon}),gone=posting({id:'gone',deadline:dayShift(day,-2),facts:{'지역':'서울'}});
  const unplaced=row=>json(f,`trMatchPosting(${JSON.stringify(row)},${JSON.stringify(items)}).unplaced.map(t=>t.name)`);
  assert.deepEqual(unplaced(seoul),['지역 빈 강사'],'과목이 맞고 세는 단계인 강사만');assert.deepEqual(unplaced(any),[],'지역 조건이 없으면 이미 맞는 강사로 센다');
  rosterOf(f,items,items[1].id);
  f.run(`trainers.board.loaded=true;trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:${JSON.stringify([seoul,jeju,any,gone])}}`);
  const fit=id=>f.run(`trPostRowHtml(trainers.board.data.rows.find(r=>r.id==='${id}'))`).match(/<span class="tr-rn">([^<]*)<\/span>/)?.[1]||'';
  assert.deepEqual([fit('lec:seoul'),fit('lec:jeju'),fit('lec:gone')],['맞는 강사 1명','지역 빈 강사 1명',''],'지난 공고에는 쓰지 않는다');
  assert.equal(f.run(`trPostFitText(${JSON.stringify(jeju)},${JSON.stringify([items[0]])},trToday(),{kind:'day'})`),'맞는 강사 없음');
  const ctx=f.run(`trPostingContextHtml(${JSON.stringify(jeju)})`);
  assert.match(ctx,/출강 지역을 적으면 맞는 강사<span class="ws-n">1<\/span>/);assert.match(ctx,/경기 김포 거주/);assert.doesNotMatch(ctx,/맞는 강사가 없어요/);
  // 강사 쪽: 지역이 정해진 열린 공고 둘만 센다
  assert.equal(f.run('trRegionGain(trainers.roster.items[1],trBoardRows())'),2);assert.equal(f.run('trRegionGain(trainers.roster.items[0],trBoardRows())'),0);
  assert.match(f.run('trTrainerContextHtml(trainers.roster.items[1])'),/출강 지역을 적으면 지역이 정해진 공고 2건도 맞춰 볼 수 있어요/);
  assert.doesNotMatch(f.run('trTrainerContextHtml(trainers.roster.items[0])'),/출강 지역을 적으면/);
  // 공고에서 「지역 적기」
  f.run("trainers.tab='postings';trainers.psel='lec:jeju'");f.elements['tr-app']={...f.context.document.getElementById('tr-app'),dataset:{trTab:'postings'}};
  press(f,'go-regions',{trId:items[1].id});
  assert.deepEqual([f.run('trainers.tab'),f.run('trainers.sel'),f.run('trainers.edit?.section')],['roster',items[1].id,'regions']);
});

test('12-19 공고 자세히: 판단 단추는 제목 바로 아래에서 「지원할 것, 지원함, 보류, 넘김」으로 보이고, 저장하는 값은 수집함과 같은 네 낱말이며, 고른 까닭은 추천 이유에 둔다',async()=>{
  const sent=[],row=posting({id:'a',summary:'합성 요약 글',facts:{'지역':'서울'},screen:{status:'pass',reason:'과목에 맞아요 · 지역 확인 필요 · 자격 확인 필요(경력 · 자격증)',by:'gemini',at:'2026-12-17T00:00:00.000Z'}});
  row.take={where:'',how:'',gain:'AI 문서 강의를 맡기 좋음',cost:'',risk:''};
  const f=fixture({api:async(path,body)=>{if(path==='/api/collected/lecturer/decision'){sent.push(JSON.parse(JSON.stringify(body)));return {section:'lecturer',ready:true,canDecide:true,rows:[{...row,decision:{status:body.status,note:'',decidedAt:'2026-12-18T01:00:00.000Z'}}]};}return {section:'lecturer',ready:true,canDecide:true,rows:[row]};}});
  const said=toasts(f);
  f.run(`trainers.userId='u1';trainers.tab='postings';trainers.roster.loaded=true;trainers.board.loaded=true;trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:${JSON.stringify([row])}};trainers.psel='lec:a'`);
  const html=f.run('trPostingDetailHtml()');
  assert.deepEqual([...html.matchAll(/data-tr-status="([^"]*)"[^>]*>([^<]*)</g)].map(m=>[m[1],m[2]]),[['써 볼 것','지원할 것'],['써 봄','지원함'],['보류','보류'],['안 씀','넘김']]);
  const at=text=>html.indexOf(text);
  assert.ok(at('id="tr-d-title"')<at('class="tr-dec"')&&at('class="tr-dec"')<at('합성 요약 글')&&at('합성 요약 글')<at('tr-facts')&&at('tr-facts')<at('추천 이유'));
  assert.match(html,/<dt>맡을 수 있는 강의<\/dt><dd><span class="is-pre">AI 문서 강의를 맡기 좋음<\/span>/);assert.match(html,/<dt>확인할 것<\/dt><dd>지역, 자격\(경력, 자격증\)<\/dd>/);assert.match(html,/<dt>고른 까닭<\/dt><dd>과목에 맞아요<\/dd>/);
  assert.ok(!/한 줄 평|얻는 것|혼자 고름/.test(html));
  assert.deepEqual(json(f,"trMenuItems('lec:a').filter(Boolean).map(i=>i[1])").filter(label=>/지원|보류|넘김|써|안 씀/.test(label)),['지원할 것','지원함','보류','넘김']);
  await f.run("trDecide(trainers.board.data.rows[0],'써 볼 것')");
  assert.equal(sent[0].status,'써 볼 것');assert.match(said.at(-1),/「지원할 것」으로/);
  // 걸러진 공고의 까닭은 제목 아래에 한 번만 보인다
  const cut={...row,screen:{status:'filtered',reason:'우리 과목이 아님',by:'gemini',at:''}};
  f.run(`trainers.pview='filtered';trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:${JSON.stringify([cut])}};trainers.psel='lec:a'`);
  const filtered=f.run('trPostingDetailHtml()');
  assert.equal(filtered.split('우리 과목이 아님').length-1,1);assert.match(filtered,/<p class="tr-note">우리 과목이 아님<\/p>/);assert.doesNotMatch(filtered,/고른 까닭/);
});

test('12-19 할 일로 잡은 공고는 제목 끝까지 맞아야 한다: 앞부분만 같은 다른 공고에는 단추가 남고, 길어서 잘린 제목도 알아본다',()=>{
  const f=fixture(),head='2027년 경남 찾아가는 AI 디지털 문해 교육 사업 강사 모집 공고',rows=['','(문서 분야)','(영상 분야)'].map((tail,i)=>posting({id:'p'+i,title:(head+' '+tail).trim(),deadline:'2099-01-08'}));
  const marked=(row,list)=>list.map(other=>f.run(`trPrepped({nextAction:{text:trPrepText(${JSON.stringify(row)})}},${JSON.stringify(other)})`));
  assert.deepEqual(marked(rows[0],rows),[true,false,false]);assert.deepEqual(marked(rows[1],rows),[false,true,false]);
  const long=posting({id:'long',title:'가나다라마바사아자차 '.repeat(14).trim(),deadline:'2099-01-08'}),text=f.run(`trPrepText(${JSON.stringify(long)})`);
  assert.ok(text.length<=120&&text.includes('… 지원 준비'));assert.deepEqual(marked(long,[long,rows[0]]),[true,false]);
  assert.equal(f.run(`trPrepped({nextAction:{text:'2027… 지원 준비'}},${JSON.stringify(rows[0])})`),false,'사람이 짧게 적은 글은 잡은 공고로 보지 않는다');
});

test('12-19 「쓰던 글을 닫았어요」의 되돌리기: 탭이나 화면을 옮겼거나, 휴대폰에서 목록으로 나갔거나, 찾기에서 빠졌어도 쓰던 칸으로 돌아온다',()=>{
  const open=(setup,width=1440)=>{
    const f=fixture(),items=[trainer({id:'a',name:'가 강사'}),trainer({id:'b',name:'나 강사'})];rosterOf(f,items,items[0].id);
    const toasts=[];f.context.window.innerWidth=width;f.context.wsOfficeToast=(text,options)=>toasts.push(options);
    f.context.selectWorkspaceView=view=>{f.context.state.tab=view;};
    f.run(`trStartSection('${items[0].id}','note');trainers.edit.draft.note='쓰던 메모';trCancelEdit()`);
    assert.equal(f.run('trainers.edit'),null);f.run(setup);toasts.at(-1).run();
    return json(f,"({view:state.tab,tab:trainers.tab,detail:trainers.detail,sel:trainers.sel,note:trainers.edit?.draft?.note||'',seen:trRosterShown().some(t=>t.id===trainers.sel)})");
  };
  const want={view:'trainers',tab:'roster',detail:true,sel:trainer({id:'a'}).id,note:'쓰던 메모',seen:true};
  assert.deepEqual(open('trainers.detail=false',390),want,'휴대폰에서 목록으로 나간 뒤');
  assert.deepEqual(open("trSwitchTab('postings')"),want,'모집 공고로 옮긴 뒤');
  assert.deepEqual(open("trainers.query='나 강사';trainers.sel=trRosterShown()[0].id"),want,'찾기에서 빠진 뒤');
  assert.deepEqual(open("state.tab='home'"),want,'다른 화면으로 옮긴 뒤');
});

test('12-19 공고 사실: 원문과 맞춰 본 칸에는 아무 표시도 붙이지 않고, 원문에 없는 칸만 그 줄에, 아직 못 맞춰 본 칸은 표 아래 한 줄로 알리며, 날짜는 읽는 말로 쓴다',()=>{
  const f=fixture(),show=checks=>{const row=posting({id:'a'});row.facts=Object.entries(checks).map(([label,[value,check]])=>({label,value,...(check?{check}:{})}));
   f.run(`trainers.tab='postings';trainers.roster.loaded=true;trainers.board.loaded=true;trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:${JSON.stringify([row])}};trainers.psel='lec:a'`);return f.run('trPostingDetailHtml()');};
  let html=show({'기관':['합성 구청'],'마감':['2027-01-08 11:00','확인됨'],'지역':['서울','확인됨']});
  assert.match(html,/2027년 1월 8일 11:00/);assert.match(html,/마감, 지역은 공고 원문과 맞춰 봤어요/);assert.doesNotMatch(html,/확인 필요|원문에 없음/);
  html=show({'기관':['합성 구청'],'마감':['2027-01-08','확인 못 함'],'제출물':['계획서','열리지 않음']});
  assert.match(html,/아직 공고 원문과 맞춰 보지 못한 내용이에요\. 지원하기 전에 원문을 확인하세요/);assert.doesNotMatch(html,/원문에 없음/);
  html=show({'마감':['2027-01-08','확인됨'],'지역':['서울','인용 없음'],'제출물':['계획서','확인 못 함']});
  assert.match(html,/제출 서류 칸은 아직 공고 원문과 맞춰 보지 못했어요/);assert.equal(html.split('원문에 없음').length-1,1);assert.match(html,/서울<\/span><span class="tr-nosrc">원문에 없음/);
  assert.doesNotMatch(show({'기관':['합성 구청']}),/tr-fnote/,'대조 결과가 없는 옛 카드에는 적지 않는다');
  assert.doesNotMatch(show({'마감':['2027-01-08','알 수 없는 값']}),/tr-fnote/,'모르는 대조 값만 있으면 맞춰 봤다고 적지 않는다');
  assert.equal(f.run("trFactText('2027-01-08부터 순차')"),'2027-01-08부터 순차');
});

test('12-19 과목이 뚜렷하지 않은 공고: 추천 이유에서 짐작하면 짐작이라고 밝히고, 그래도 모르면 「맞는 강사」라고 말하지 않는다',()=>{
  const f=fixture(),items=[trainer({id:'a',name:'자동화 강사',subjects:[{key:'automation',level:'can',certifiedAt:'',expiresAt:''}]}),trainer({id:'b',name:'문서 강사'})];
  const row=posting({id:'pool',title:'외부 강사 인력풀 등록',deadline:'2099-01-02',facts:{'모집 분야':'기계, 전기, 통신'}});
  rosterOf(f,items,items[0].id);
  const fit=r=>f.run(`trPostRowHtml(${JSON.stringify(r)})`).match(/<span class="tr-rn">([^<]*)</)?.[1],ctx=r=>f.run(`trPostingContextHtml(${JSON.stringify(r)})`);
  assert.equal(fit(row),'과목 확인 필요');assert.match(ctx(row),/과목을 확인할 강사/);assert.doesNotMatch(ctx(row),/어울리는 강사/);
  const guessed={...row,take:{...row.take,gain:'AI 업무 자동화 과정에 적합'}};
  assert.equal(fit(guessed),'맞는 강사 1명');assert.match(ctx(guessed),/어울리는 강사/);assert.match(ctx(guessed),/추천 이유를 보고 짐작했어요/);
  // 공고 글에 과목이 있으면 추천 이유는 보지 않는다
  const said={...guessed,title:'보고서 작성 강사 모집'};
  assert.deepEqual(json(f,`trPostingSubjects(${JSON.stringify(said)})`),['docs']);assert.doesNotMatch(ctx(said),/짐작/);
  assert.deepEqual(json(f,`trPostingSubjects(${JSON.stringify(posting({title:'찾아가는 AI·SW 교육 강사',facts:{'모집 분야':null}}))})`),['ai-basics']);
});

test('12-19 공고 목록의 빈 자리 글은 보기마다 다르고, 공고가 하나도 없으면 무엇이 언제 들어오는지 알리며, 어디에도 「판」이라는 내부 말을 쓰지 않는다',()=>{
  const f=fixture();
  f.run("trainers.tab='postings';trainers.roster.loaded=true;trainers.board.loaded=true;trainers.board.data={section:'lecturer',ready:true,canDecide:true,rows:[]}");
  assert.match(f.run('trPostListHtml()'),/하루 네 번 전국의 강사 모집 공고를 찾아/);assert.match(f.run('trPostingDetailHtml()'),/공고가 들어오면 마감, 강사료, 지원 자격/);
  f.run(`trainers.board.data.rows=${JSON.stringify([posting({id:'a'})])}`);
  const seen=new Set();
  for(const view of ['decided','filtered','expired']){const text=f.run(`trainers.pview='${view}';trPostListHtml()`);assert.match(text,/없어요/);seen.add(text);}
  assert.equal(seen.size,3);assert.match(f.run("trainers.pview='new';trainers.pquery='없는 낱말';trPostListHtml()"),/찾는 공고가 없어요/);
  // 화면에 나오는 글(따옴표 안)에 「받은 판 · 최신 판」이 남지 않았는지
  assert.doesNotMatch(source.split('\n').filter(line=>!/^\s*\/\//.test(line)).map(line=>line.replace(/\s\/\/.*$/,'')).join('\n'),/(받은|최신|옛|첫) 판[이을과에은 '`<]/);
});
