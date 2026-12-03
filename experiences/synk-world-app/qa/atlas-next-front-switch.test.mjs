// 맞춤 앞면의 「이 주인이 새 길인가」(셸 frontNewEngine) — 셸의 진짜 문장을 떼어 돈다(셸은 node에서 못 올린다 — tests/lib/source-statements.cjs).
// 깃발만으로 답하면 공개 설정에 깃발을 싣는 순간 서버 목록 밖의 로그인 계정까지 앞면을 잃었다(켜는 공개 검수 atlas-53-turnon-20261203 F1 ·
// 설계 주인 12-03 03시 05분 — 서울행을 끝낸 학생이 튜터 고르기로 떨어졌다).
// ① 표지 이름이 입구(world-atlas-next.mjs)의 SWITCH_MARK · NEXT_MARK와 같다.
// ② 스위치 표(없음 · 켜짐 · 꺼짐 · 깨짐 · 꼴이 다름)와 새 길 표지(없음 · went · went + off · off만 · 깨짐)의 모든 짝에서 셸의 답이 진짜 입구의
//    판 정하기 머리(판을 정하러 가 새 길 코치를 여는가)와 같다.
// ③ 깃발 문(깃발이 꺼지면 거짓) · 손님 갈래(손님 깃발) · 부를 때마다 읽기 · 저장소가 없거나 던질 때 거짓 · 앞면에 넘기는 값.
// ④ ~ ⑥ 입구를 줄지(셸 atlasEntryFor — 설계 주인 12-03 04시 30분): 깃발을 실은 공개에서 목록 밖 계정은 입구 · 새 길 화면 파일 · 엔진을 받지 않는다.
//    계정은 이 기기가 켜짐 답을 받은 적이 있거나 주소가 청할 때만 입구를 받는다. 입구 세우기와 게임 문만 이 함수를 읽고, 깃발만 보는 자리는 없다.
// ⑦ 서울행 동아리 부름(앞면 다리의 SYNKFrontClub.needed)도 셸이 넘긴 이 판정을 본다(B 전 묶음 18).
// 알려진 다름: 입구는 저장소에 적지 못한 그 문서의 스위치 답(switchTop의 unsaved — 저장소가 차서 쓰기가 실패함)도 본다. 셸은 저장소만 읽으므로
// 그 답을 모른다. 그 문서가 닫히면 둘은 다시 같다. 두 곳이 한 함수를 읽게 하는 일은 B 켜기 전 묶음 14다(설계 주인 12-03 03시 05분).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
import {createAtlasNext,NEXT_MARK,SWITCH_MARK} from '../world-atlas-next.mjs';

const acorn=createRequire(import.meta.url)('acorn');

const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8');
const statements=sourceStatements(shell);
// 깃발 식(atlasNextOn · atlasNextGuestOn)과 frontNewEngine은 셸 원문 그대로다. 바깥 이름은 connection과 localStorage 둘이다.
const flagSource=[statements.declaration('atlasNextOn'),statements.declaration('atlasNextGuestOn'),statements.declaration('frontNewEngine')].join('\n');
// 사생활 창처럼 저장소 속성을 읽기만 해도 던지는 브라우저. vm 문맥의 전역에 단 접근자는 불리지 않는다(바깥에서 달든 안에서 달든
// globalThis.localStorage가 undefined가 된다 — 그러면 「던짐」이 아니라 「없음」을 시험한다). 그래서 셸 문장을 globalThis 하나만 던지는
// 물체로 바꾼 함수 안에서 돈다(셸 문장은 저장소를 globalThis.localStorage로만 읽는다 — ①의 글 검사).
const THROWING_GLOBAL="({get localStorage(){throw Object.assign(new Error('denied'),{name:'SecurityError'});}})";
const runShell=(source,result,context,throws)=>vm.runInContext(throws?`(function(globalThis){${source}\nreturn ${result};})(${THROWING_GLOBAL})`:`${source}\n${result}`,context);
function shellAnswer({features={atlasNext:true},storage,throws=false}){
 const context={connection:{features}};
 if(!throws&&storage!==undefined)context.localStorage=storage;
 vm.createContext(context);
 return runShell(flagSource,'frontNewEngine',context,throws);
}
function memoryStorage(entries=[]){
 const map=new Map(entries);
 return {map,getItem:key=>(map.has(key)?map.get(key):null),setItem:(key,value)=>{map.set(key,String(value));},removeItem:key=>{map.delete(key);}};
}

const OWNER='acct-front-1';
const SWITCH={없음:null,켜짐:'{"on":true}',꺼짐:'{"on":false}',깨짐:'{"on":tr','꼴이 다름':'{"on":"yes","day":"2026-12-3","asks":1}'};
const MARK={없음:null,went:'{"went":true}','went + off':'{"went":true,"off":true}','off만':'{"off":true}',깨짐:'{went'};
const entriesOf=(switchValue,markValue)=>[...(switchValue===null?[]:[[SWITCH_MARK+OWNER,switchValue]]),...(markValue===null?[]:[[NEXT_MARK+OWNER,markValue]])];

// 진짜 입구 — 계정 길은 켜진 계정(동의 · 판 1 · 올리는 길)이고, 엔진은 가짜 코치다. 판 정하기 머리가 지금 판으로 보내면 practiceCoach가 null이고
// 계기에 PATH_SWITCH_OFF · PATH_SWITCH_UNASKED가 남는다. 판을 정하러 가면 올리는 길의 새 길 코치가 열린다.
function accountLine(){
 return async()=>({learning:{enabled:true,revision:1},learningSync:true,
  transport:()=>({get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0})}),
  postLegacy:async()=>({ok:true})});
}
function fakeLoader(){
 const opened=[];
 const engine={storeName:atlas.storeName};
 return {opened,load:async()=>({coach:options=>{const made={options,ready:Promise.resolve(),summary:()=>({storage:{base:false}}),synced:async()=>({ok:true,base:true}),guestRecords:async()=>null,dispose(){}};opened.push(made);return made;},SynkAtlas:{load:async()=>engine}})};
}
async function entryAnswer(entries){
 const notes=[];
 const loader=fakeLoader();
 const next=createAtlasNext({owner:OWNER,storage:memoryStorage(entries),trail:accountLine(),load:loader.load,health:{note:(kind,outcome)=>notes.push([kind,outcome]),snapshot:()=>({notes:notes.length})},switchAskMs:30});
 const keep=setInterval(()=>{},1000); // 입구의 한도 타이머는 unref다 — 시험이 먼저 끝나지 않게 붙든다
 try{
  const coach=await next.practiceCoach([{itemKey:'topik-items.x1'}]);
  const old=notes.find(([kind,outcome])=>kind==='load'&&/^PATH_SWITCH_(OFF|UNASKED)$/.test(outcome?.code||''));
  // 두 신호가 같은 말을 해야 판 정하기 머리의 답으로 읽는다(다른 까닭으로 지금 판이 된 것과 섞지 않는다).
  assert.equal(coach===null,Boolean(old),`코치 ${coach===null?'없음':'있음'} · 계기 ${old?.[1].code??'없음'}`);
  return {goes:coach!==null,code:old?.[1].code??null,opened:loader.opened.length};
 }finally{clearInterval(keep);next.dispose();}
}

test('① 셸이 읽는 표지 이름은 입구의 SWITCH_MARK · NEXT_MARK와 같고, 셸은 입구 모듈을 받지 않는다',()=>{
 const decl=statements.declaration('frontNewEngine');
 assert.deepEqual([SWITCH_MARK,NEXT_MARK],['synk.atlas.switch.','synk.atlas.next.']);
 assert.ok(decl.includes('`'+SWITCH_MARK+'${owner}`'),'스위치 표 이름');
 assert.ok(decl.includes('`'+NEXT_MARK+'${owner}`'),'새 길 표지 이름');
 assert.equal(/import\s*\(|world-atlas-next/.test(decl),false,'입구 모듈을 부르지 않는다');
 for(const name of ['frontNewEngine','atlasEntryFor']){
  const body=statements.declaration(name);
  assert.equal(body.split('globalThis.localStorage').length-1,1,`${name}은 저장소를 globalThis.localStorage로 한 번 읽는다`);
  assert.equal(/(?<![.\w$])localStorage\b/.test(body.replaceAll('globalThis.localStorage','')),false,`${name}은 맨 이름 localStorage를 읽지 않는다`);
 }
 // 앞면에는 이 함수 하나를 넘긴다 — 깃발만 보는 옛 식이 남지 않는다.
 assert.equal(shell.split('newEngine:frontNewEngine,').length-1,1,'createFrontEntry에 frontNewEngine을 넘긴다');
 assert.equal((shell.match(/newEngine:/g)||[]).length,1,'newEngine을 넘기는 자리는 하나다');
 assert.equal(shell.includes("newEngine:owner=>atlasNextOn&&(owner!=='guest'||atlasNextGuestOn)"),false,'깃발만 보는 옛 식은 없다');
});

test('② 스위치 표 × 새 길 표지의 모든 짝에서 셸의 답이 진짜 입구의 판 정하기 머리와 같다',async()=>{
 const rows=[];
 for(const [switchName,switchValue] of Object.entries(SWITCH)){
  for(const [markName,markValue] of Object.entries(MARK)){
   const entries=entriesOf(switchValue,markValue);
   const entry=await entryAnswer(entries);
   const said=shellAnswer({storage:memoryStorage(entries)})(OWNER);
   // 손으로 적은 표 — 켜짐이면 참, 꺼짐이면 거짓, 답이 없거나 읽지 못하면 went이고 off가 아닐 때만 참.
   const want=switchName==='켜짐'?true:switchName==='꺼짐'?false:markName==='went';
   rows.push(`${switchName} × ${markName}: 입구 ${entry.goes?'판을 정하러 감':`지금 판(${entry.code})`} · 셸 ${said}`);
   assert.equal(entry.goes,want,`입구가 표와 다르다 — ${rows.at(-1)}`);
   assert.equal(said,entry.goes,`셸이 입구와 다르다 — ${rows.at(-1)}`);
   assert.equal(entry.opened,entry.goes?1:0,'판을 정하러 간 문서만 엔진 코치를 연다');
  }
 }
 assert.equal(rows.length,25);
});

test('③ 깃발 문 · 손님 갈래 · 부를 때마다 읽기 · 저장소를 못 읽으면 거짓',()=>{
 const on=memoryStorage([[SWITCH_MARK+OWNER,'{"on":true}'],[NEXT_MARK+OWNER,'{"went":true}']]);
 // 깃발 문이 먼저다 — 스위치가 켜짐이어도 깃발이 없으면 거짓(꺼진 판은 지금 그대로).
 for(const features of [{},{atlasNext:false},{atlasNext:'true'},{atlasNextGuest:true}])assert.equal(shellAnswer({features,storage:on})(OWNER),false,JSON.stringify(features));
 // 손님은 손님 깃발을 따른다(저장소를 읽지 않는다).
 const touched=[];
 const spy={getItem:key=>{touched.push(key);return '{"on":true}';}};
 assert.equal(shellAnswer({features:{atlasNext:true},storage:spy})('guest'),false);
 assert.equal(shellAnswer({features:{atlasNext:true,atlasNextGuest:true},storage:spy})('guest'),true);
 assert.deepEqual(touched,[],'손님 갈래는 표를 읽지 않는다');
 // 부를 때마다 읽는다 — 문서 시작 값을 붙들지 않는다(입구의 판 정하기가 그때그때 읽는다).
 const storage=memoryStorage();
 const ask=shellAnswer({storage});
 assert.equal(ask(OWNER),false,'답도 표지도 없으면 거짓(목록 밖 계정 — 앞면 그대로)');
 storage.setItem(SWITCH_MARK+OWNER,'{"on":true}');
 assert.equal(ask(OWNER),true,'켜짐 답이 닿으면 다음 물음부터 참');
 storage.setItem(SWITCH_MARK+OWNER,'{"on":false}');
 assert.equal(ask(OWNER),false,'꺼짐 답이 닿으면 다음 물음부터 거짓(앞면이 돌아온다)');
 assert.equal(ask('acct-other'),false,'다른 계정의 표는 읽지 않는다');
 // 저장소가 없거나(사생활 창) 속성을 읽기만 해도 던지거나 getItem이 던지면 거짓이다.
 assert.equal(shellAnswer({storage:undefined})(OWNER),false,'저장소 없음');
 assert.equal(shellAnswer({storage:null})(OWNER),false,'저장소 null');
 assert.equal(shellAnswer({throws:true})(OWNER),false,'저장소 속성이 던짐');
 assert.throws(()=>runShell('','globalThis.localStorage',vm.createContext({}),true),/denied/,'시험의 저장소 속성은 실제로 던진다');
 assert.equal(shellAnswer({storage:{getItem:()=>{throw Error('denied');}}})(OWNER),false,'getItem이 던짐');
});
// 입구를 줄지(셸 atlasEntryFor — 설계 주인 12-03 04시 30분 1 · 3). 깃발 문이 먼저이고, 손님은 손님 깃발, 계정은 이 기기가 켜짐 답을 받은 적이
// 있거나(스위치 표 on === true 또는 새 길 표지 went === true) 이 문서의 주소가 청할 때(?atlasnext=1 — 문서를 열 때 한 번 읽고 적지 않는다)만
// 참이다. 바깥 이름은 connection · localStorage · location · URLSearchParams다(앞면 판정 frontNewEngine도 같은 문서에서 함께 돈다).
const gateSource=[flagSource,statements.declaration('atlasEntryAsked'),statements.declaration('atlasEntryFor')].join('\n');
function shellGate({features={atlasNext:true},storage,throws=false,search,location}={}){
 const context={connection:{features},URLSearchParams};
 if(location!==undefined)context.location=location;
 else if(search!==undefined)context.location={search};
 if(!throws&&storage!==undefined)context.localStorage=storage;
 vm.createContext(context);
 return {context,...runShell(gateSource,'({entryFor:atlasEntryFor,front:frontNewEngine})',context,throws)};
}

test('④ 입구를 줄지(셸 atlasEntryFor) — 계정은 이 기기가 켜짐 답을 받은 적이 있거나 주소가 청할 때만 참이고, 앞면이 새 길로 보내는 주인은 늘 입구를 받는다',()=>{
 const decl=statements.declaration('atlasEntryFor'),asked=statements.declaration('atlasEntryAsked');
 assert.ok(decl.includes('`'+SWITCH_MARK+'${owner}`'),'스위치 표 이름');
 assert.ok(decl.includes('`'+NEXT_MARK+'${owner}`'),'새 길 표지 이름');
 assert.equal(/import\s*\(|world-atlas-next|setItem|removeItem/.test(decl+asked),false,'입구 모듈을 부르지 않고 표를 쓰지 않는다');
 const rows=[];
 for(const [switchName,switchValue] of Object.entries(SWITCH)){
  for(const [markName,markValue] of Object.entries(MARK)){
   for(const search of ['','?atlasnext=1']){
    const {entryFor,front}=shellGate({storage:memoryStorage(entriesOf(switchValue,markValue)),search});
    // 손으로 적은 표 — 주소가 청하거나, 켜짐 답이 있거나, 간 적 있는(went) 기기만 참이다. went인 기기는 꺼진 뒤에도 참이다.
    const want=search!==''||switchName==='켜짐'||markName==='went'||markName==='went + off';
    const gave=entryFor(OWNER),goes=front(OWNER);
    rows.push(`${switchName} × ${markName}${search?' · 주소가 청함':''}: 입구 ${gave} · 앞면 새 길 ${goes}`);
    assert.equal(gave,want,rows.at(-1));
    // 앞면이 새 길로 보내는 주인은 입구를 받는다 — 입구 없이 새 길 입구로 보내지 않는다.
    if(goes)assert.equal(gave,true,`앞면이 새 길인데 입구가 없다 — ${rows.at(-1)}`);
    // 앞면 판정은 주소를 보지 않는다(「입구를 받을까」와 「지금 새 길인가」는 다른 물음이다 — 설계 주인 12-03 04시 30분 2).
    assert.equal(goes,shellAnswer({storage:memoryStorage(entriesOf(switchValue,markValue))})(OWNER),`앞면은 주소와 상관없다 — ${rows.at(-1)}`);
   }
  }
 }
 assert.equal(rows.length,50);
});

test('⑤ 입구를 줄지 — 깃발 문 · 손님 갈래 · 주소는 문서를 열 때 한 번 읽음 · 표는 부를 때마다 읽음 · 저장소를 못 읽으면 거짓 · 셸은 표를 쓰지 않음',()=>{
 const on=memoryStorage([[SWITCH_MARK+OWNER,'{"on":true}'],[NEXT_MARK+OWNER,'{"went":true}']]);
 // 깃발 문이 먼저다 — 표가 켜짐이고 주소가 청해도 깃발이 없으면 거짓(꺼진 판은 지금 그대로).
 for(const features of [{},{atlasNext:false},{atlasNext:'true'},{atlasNextGuest:true}])assert.equal(shellGate({features,storage:on,search:'?atlasnext=1'}).entryFor(OWNER),false,JSON.stringify(features));
 // 손님은 손님 깃발을 따른다 — 주소도 표도 보지 않는다.
 const touched=[];
 const spy={getItem:key=>{touched.push(key);return '{"on":true}';}};
 assert.equal(shellGate({storage:spy,search:'?atlasnext=1'}).entryFor('guest'),false,'손님 깃발이 꺼지면 주소가 청해도 거짓');
 assert.equal(shellGate({features:{atlasNext:true,atlasNextGuest:true},storage:spy}).entryFor('guest'),true);
 assert.deepEqual(touched,[],'손님 갈래는 표를 읽지 않는다');
 // 주소: atlasnext=1일 때만 청함이다. 다른 값 · 이름만 · 대소문자가 다른 이름 · 없음 · location이 없거나 던지면 청하지 않는다.
 for(const [search,want] of [['?atlasnext=1',true],['?opening=off&atlasnext=1',true],['?atlasnext=1&atlasnext=0',true],['?atlasnext=0',false],['?atlasnext=true',false],['?atlasnext',false],['?atlasNext=1',false],['',false]])
  assert.equal(shellGate({storage:memoryStorage(),search}).entryFor(OWNER),want,`주소 ${JSON.stringify(search)}`);
 assert.equal(shellGate({storage:memoryStorage()}).entryFor(OWNER),false,'location 없음');
 assert.equal(shellGate({storage:memoryStorage(),location:{get search(){throw Error('denied');}}}).entryFor(OWNER),false,'주소를 읽다 던짐');
 // 주소는 문서를 열 때 한 번 읽는다 — 그 뒤 같은 문서의 주소가 바뀌어도 답은 그대로다.
 const later=shellGate({storage:memoryStorage(),search:''});
 later.context.location.search='?atlasnext=1';
 assert.equal(later.entryFor(OWNER),false,'열 때 청하지 않은 문서');
 const opened=shellGate({storage:memoryStorage(),search:'?atlasnext=1'});
 opened.context.location.search='';
 assert.equal(opened.entryFor(OWNER),true,'열 때 청한 문서');
 assert.equal(opened.entryFor('acct-other'),true,'주소가 청한 문서는 그 문서의 계정에게 준다(켜짐은 서버 목록이 정한다)');
 // 표는 부를 때마다 읽는다.
 const storage=memoryStorage();
 const {entryFor}=shellGate({storage});
 assert.equal(entryFor(OWNER),false,'답도 표지도 없으면 거짓(목록 밖 계정 — 입구 없음)');
 storage.setItem(SWITCH_MARK+OWNER,'{"on":true}');
 assert.equal(entryFor(OWNER),true,'켜짐 답이 적히면 다음 물음부터 참');
 storage.setItem(SWITCH_MARK+OWNER,'{"on":false}');
 assert.equal(entryFor(OWNER),false,'꺼짐 답만 있으면 거짓');
 storage.setItem(NEXT_MARK+OWNER,'{"went":true,"off":true}');
 assert.equal(entryFor(OWNER),true,'간 적 있는 기기는 꺼진 뒤에도 입구를 받는다(입구가 꺼짐을 읽고 지금 판으로 돌린다)');
 assert.equal(entryFor('acct-other'),false,'다른 계정의 표는 읽지 않는다');
 // 저장소가 없거나 던지면 거짓이다. 주소가 청하면 저장소와 상관없이 참이다.
 assert.equal(shellGate({storage:undefined}).entryFor(OWNER),false,'저장소 없음');
 assert.equal(shellGate({storage:null}).entryFor(OWNER),false,'저장소 null');
 assert.equal(shellGate({throws:true}).entryFor(OWNER),false,'저장소 속성이 던짐');
 assert.throws(()=>runShell('','globalThis.localStorage',vm.createContext({}),true),/denied/,'시험의 저장소 속성은 실제로 던진다');
 assert.equal(shellGate({storage:{getItem:()=>{throw Error('denied');}}}).entryFor(OWNER),false,'getItem이 던짐');
 assert.equal(shellGate({throws:true,search:'?atlasnext=1'}).entryFor(OWNER),true,'저장소가 던져도 주소가 청하면 참');
 // 셸은 표를 쓰지 않는다(표지는 입구가 쓰던 대로 — 설계 주인 12-03 04시 30분 3).
 const writes=[];
 const watched={getItem:()=>null,setItem:(...args)=>writes.push(['set',...args]),removeItem:(...args)=>writes.push(['remove',...args])};
 const w=shellGate({storage:watched,search:'?atlasnext=1'});
 w.entryFor(OWNER);w.entryFor('guest');w.front(OWNER);
 assert.deepEqual(writes,[],'셸은 표를 쓰지 않는다');
});

test('⑥ 셸의 깃발 자리 — 입구 세우기와 게임 문만 입구를 줄지를 읽고, 깃발만 보는 자리는 없다(설계 주인 12-03 04시 30분 1)',()=>{
 const MOUNT="const atlasNext=atlasEntryFor(owner)?keep('atlasNext',lazyAtlasNext(owner)):null;";
 assert.equal(shell.split(MOUNT).length-1,1,'입구 세우기는 한 자리');
 assert.ok(statements.function('mountLifeLearning').includes(MOUNT),'입구 세우기는 mountLifeLearning 안이다(주인은 생활 세션의 주인)');
 const launch=statements.function('launchGame');
 assert.equal(launch.split("if(atlasEntryFor(owner||'guest')){const doorTicket=gameLaunch;").length-1,1,'게임 문은 지금 주인으로 묻는다(로그인 전은 손님)');
 assert.match(launch,/\n const owner=client\.snapshot\?\.accountId;/,'게임 문의 주인은 launchGame이 읽은 지금 계정이다');
 // 셋째 자리는 미리 받기다(B 전 묶음 15 뿌리): 첫 복원이 끝난 주인에게 입구를 줄 때만 입구 · 엔진을 미리 받는다. 판을 정하지 않는다.
 assert.equal(shell.split("initialRestore.then(()=>{if(atlasEntryFor(client.snapshot?.accountId||'guest'))warmAtlas();});").length-1,1,'미리 받기는 복원이 끝난 주인으로 묻는다');
 assert.equal(shell.split('atlasEntryFor(').length-1,3,'입구를 줄지를 읽는 곳은 셋이다(입구 세우기 · 게임 문 · 미리 받기)');
 // 셸 코드(주석 · 글 빼고)에서 깃발 이름이 나오는 줄. 입구를 받은 뒤의 자리(로그아웃 · 동의 · 계기 · 입장 옮기기)는 life.atlasNext를 읽어 입구가
 // 없으면 지금 판이다 — 입장 옮기기 줄은 깃발과 함께 life.atlasNext를 읽는다(설계 주인 12-03 04시 30분 1 「확인만」).
 const lines=shell.split(/\r?\n/);
 const where=name=>{const out=[];for(const token of acorn.tokenizer(shell,{ecmaVersion:'latest',sourceType:'module',locations:true}))if(token.type.label==='name'&&token.value===name)out.push(lines[token.loc.start.line-1].trim());return out.sort();};
 assert.deepEqual(where('atlasNextOn'),[
  "const atlasNextGuestOn=atlasNextOn&&connection.features?.atlasNextGuest===true;",
  "const atlasNextOn=connection.features?.atlasNext===true;",
  "const next=atlasNextOn&&identity.owner!=='guest'&&life.owner===identity.owner?life.atlasNext:null;",
  'if(!atlasNextOn)return false;',
  'if(!atlasNextOn)return false;',
 ].sort(),'깃발을 읽는 자리: 선언 둘 · 앞면 판정 · 입구를 줄지 · 입장 옮기기(life.atlasNext와 함께)');
 assert.deepEqual(where('atlasNextGuestOn'),[
  "const atlasNextGuestOn=atlasNextOn&&connection.features?.atlasNextGuest===true;",
  "if(owner==='guest')return atlasNextGuestOn;",
  "if(owner==='guest')return atlasNextGuestOn;",
 ].sort(),'손님 깃발을 읽는 자리: 선언 · 앞면 판정 · 입구를 줄지');
 for(const name of ['frontNewEngine','atlasEntryFor'])assert.equal(statements.declaration(name).split('if(!atlasNextOn)return false;').length-1,1,`${name}의 깃발 문`);
});

// 서울행 내 길은 부모 창의 SYNKFrontClub.needed로 동아리장 알림을 띄울지 묻는다(experiences/seoul-arrival/club-call.mjs). 새 길 주인에게는 앞면이
// 열리지 않으므로 알림을 띄우면 아무도 받지 않는 「답하기」가 남는다(설계 주인 12-03 03시 05분 6 · 한계 잣대 31). 앞면에는 셸의 진짜 frontNewEngine을 넘긴다.
test('⑦ 서울행 동아리 부름(SYNKFrontClub.needed)은 앞면 자격과 같은 새 길 판정을 본다 — 켠 계정의 서울행 내 길에 「답하기」가 남지 않는다(B 전 묶음 18)',async()=>{
 const {createFrontEntry,FRONT_MARK_KEY}=await import('../world-front-entry.mjs');
 // 앞면 다리는 부모 창(window)에 부름을 두고, 스위치(autoOn)가 주소(location)를 읽는다.
 const had={window:Object.getOwnPropertyDescriptor(globalThis,'window'),location:Object.getOwnPropertyDescriptor(globalThis,'location')};
 globalThis.window={};
 globalThis.location={search:'',hostname:'synk.im',href:'https://synk.im/world/'};
 const clubOf=({storage,newEngine,owner=OWNER})=>{
  createFrontEntry({client:()=>({snapshot:{accountId:owner}}),life:{},home:{},worldUrl:p=>p,launchGame(){},openLife(){},signIn(){},openStory(){},profile:{},
   storage,newEngine,hangulReading:async()=>null,setHangulReading:async()=>{}});
  return globalThis.window.SYNKFrontClub;
 };
 try{
  for(const [name,value,wanted] of [['없음',null,true],['켜짐',SWITCH.켜짐,false],['꺼짐',SWITCH.꺼짐,true]]){
   const storage=memoryStorage(entriesOf(value,null));
   const newEngine=shellAnswer({storage});
   assert.equal(clubOf({storage,newEngine}).needed(),wanted,`스위치 ${name}`);
   assert.equal(!newEngine(OWNER),wanted,`스위치 ${name}: 앞면을 새 길로 보내는 주인에게만 알림을 띄우지 않는다`);
  }
  // 새 길 표지만 있는 기기(went)도 셸 판정이 새 길이면 띄우지 않는다.
  const went=memoryStorage(entriesOf(null,MARK.went));
  assert.equal(clubOf({storage:went,newEngine:shellAnswer({storage:went})}).needed(),false,'새 길 표지 went');
  // 손님은 손님 깃발을 따른다(꺼져 있으면 지금처럼 띄운다).
  const guest=memoryStorage();
  assert.equal(clubOf({storage:guest,newEngine:shellAnswer({storage:guest}),owner:null}).needed(),true,'손님');
  // 동아리장을 이미 만났으면 판정과 상관없이 띄우지 않는다(그대로).
  const done=memoryStorage([[FRONT_MARK_KEY+OWNER,'{"club":{"done":true}}']]);
  assert.equal(clubOf({storage:done,newEngine:()=>false}).needed(),false,'이미 만남');
  // 판정이 던지면 띄우지 않는다(앞면 자격도 그때 거짓이다).
  assert.equal(clubOf({storage:memoryStorage(),newEngine:()=>{throw new Error('denied');}}).needed(),false,'판정이 던짐');
  // 부를 때마다 읽는다 — 같은 문서에서 켜짐 답이 적히면 다음 부름부터 띄우지 않는다.
  const live=memoryStorage();
  const club=clubOf({storage:live,newEngine:shellAnswer({storage:live})});
  assert.equal(club.needed(),true,'켜짐을 적기 전');
  live.setItem(SWITCH_MARK+OWNER,SWITCH.켜짐);
  assert.equal(club.needed(),false,'켜짐을 적은 뒤');
 }finally{
  for(const [name,descriptor] of Object.entries(had))if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
 }
});
