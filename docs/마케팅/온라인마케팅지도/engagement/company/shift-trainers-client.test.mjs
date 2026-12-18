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
  assert.match(body,/<span class="tr-rn">강사 1<\/span>/);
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
  assert.match(row('lec:open'),/<span class="ws-rtime">상시 모집<\/span><span class="tr-rn">강사 1<\/span>/);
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
  assert.match(detail,/「써 볼 것」으로 골랐어요/,'B10');assert.doesNotMatch(detail,/」로 골랐어요/,'B10');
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
