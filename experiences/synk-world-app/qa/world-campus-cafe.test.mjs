// 캠퍼스 카페 다리(world-campus-cafe.mjs): 계정별 저장 · 앱 언어 · 학습 기록 · 드라마와 이어진 날을 카페 쪽 약속(ui/cafe-host.mjs)과 함께 본다.
// 실제로 들어갔다 나오는 확인은 town-check-browser.test.mjs(실제 Chrome)가 한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {openCampusCafe,dramaDay,cafeTimes,clearCafeTimes} from '../world-campus-cafe.mjs';
import {wrapHost} from '../../campus-cafe/ui/cafe-host.mjs';
import {saveKeyFor} from '../../campus-cafe/core/cafe-store.mjs';

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',DAY=864e5,MIN=60000;
const NOW=new Date(2026,11,5,15,0).getTime();
function memory(){const rows=new Map();return {getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,String(value)),removeItem:key=>rows.delete(key),rows};}
function setup({owner=A,lang='ko',coach=()=>null,measure=input=>({skillId:'ko.speaking.roleplay',type:input.type}),...more}={}){
 const win={},storage=memory(),clock={at:NOW},heard=new Set();let spoken=lang;
 const cafe=openCampusCafe({win,owner,lang:()=>spoken,onLang:listener=>{heard.add(listener);return ()=>heard.delete(listener);},coach,measure,storage,now:()=>clock.at,...more});
 return {win,storage,clock,heard,cafe,host:win.SYNKCafeHost,say(next){spoken=next;for(const listener of heard)listener(next);}};
}
function fakeCoach({broken=0}={}){
 const calls=[];let left=broken;
 const coach=()=>({present(item){calls.push(['present',item]);return `p${calls.length}`;},help(id,kind){calls.push(['help',kind]);},answer(id,value){if(left-->0)throw Error('닫힌 판');calls.push(['answer',value]);}});
 coach.release=()=>calls.push(['release']);
 return {coach,calls};
}

test('카페는 계정마다 다른 열쇠로 이 기기에 저장하고 앱 언어로 연다',()=>{
 const a=setup(),b=setup({owner:B,lang:'mn'});
 const read=host=>wrapHost(host,{localStorage:memory()});
 assert.equal(read(a.host).owner,A);assert.equal(read(a.host).lang,'ko');
 assert.equal(read(b.host).lang,'en','카페에 없는 몽골어는 영어로 연다');
 assert.notEqual(saveKeyFor(read(a.host).owner),saveKeyFor(read(b.host).owner));
 assert.ok(read(a.host).usesLocalStorage&&read(a.host).persistent,'저장은 카페가 직접 한다(다른 탭의 저장을 따라오고, 막힌 기기를 스스로 알린다)');
 assert.equal(wrapHost(a.host,{get localStorage(){throw Error('막힘');}}).persistent,false);
});

test('카페가 열린 동안 앱 언어가 바뀌면 카페도 바뀌고, 닫은 뒤에는 듣지 않는다',()=>{
 const s=setup(),heard=[];s.host.ready({state:()=>({phase:'open'}),setLang:value=>heard.push(value),abandonArrival(){}});
 s.say('en');s.say('mn');s.say('ko');assert.deepEqual(heard,['en','en','ko']);
 s.cafe.dispose();assert.equal(s.heard.size,0);assert.equal('SYNKCafeHost' in s.win,false);
});

test('소리 내어 말한 대화만 「채점 안 함」으로 학습 기록에 남고, 답을 본 도움이 먼저 남는다',()=>{
 const {coach,calls}=fakeCoach(),s=setup({coach}),say=event=>s.host.onLearningEvent(event);
 say({t:'greet',conv:'d1minjae'});say({t:'answer',ok:true});say({t:'spoke',how:'skip'});say({t:'convEnd',conv:'d1minjae'});
 assert.deepEqual(calls,[],'말하기를 넘긴 대화는 남기지 않는다');
 say({t:'greet',conv:'d1moon'});say({t:'spoke',how:'self'});say({t:'spoke',how:'self'});say({t:'convEnd',conv:'d1moon'});
 assert.deepEqual(calls.map(row=>row[0]),['present','help','answer']);
 assert.deepEqual(calls[0][1],{id:'campus-cafe-d1moon',itemKey:'campus-cafe.d1moon',familyKey:'campus-cafe.d1moon',skillId:'ko.speaking.roleplay',type:2});
 assert.equal(calls[1][1],'answer');assert.deepEqual(calls[2][1],{correct:null,assessable:false,attemptNo:1});
 say({t:'greet',conv:'d1park'});say({t:'convEnd',conv:'d1park'});assert.equal(calls.length,3,'앞 대화에서 말한 것이 다음 대화로 넘어가지 않는다');
 s.cafe.dispose();assert.deepEqual(calls.at(-1),['release']);
 say({t:'greet',conv:'d1moon'});say({t:'spoke',how:'self'});say({t:'convEnd',conv:'d1moon'});assert.equal(calls.length,4,'닫은 뒤에 온 기록은 넘긴다');
});

test('학습 기록의 판이 닫혀 있으면 새 판으로 한 번만 더 남기고, 기록할 곳이 없어도 놀이는 이어진다',()=>{
 const talk=s=>{for(const event of [{t:'greet',conv:'c'},{t:'spoke',how:'self'},{t:'convEnd',conv:'c'}])s.host.onLearningEvent(event);};
 const once=fakeCoach({broken:1});talk(setup({coach:once.coach}));assert.deepEqual(once.calls.map(row=>row[0]),['present','help','present','help','answer']);
 const never=fakeCoach({broken:9});talk(setup({coach:never.coach}));assert.equal(never.calls.filter(row=>row[0]==='present').length,2);
 talk(setup({coach:()=>null}));talk(setup({coach:()=>{throw Error('끊김');}}));talk(setup({measure:null}));
});

test('공부한 시각은 계정마다 이 기기에 1분에 하나씩 남고, 연습 기록 비우기가 지운다',()=>{
 const s=setup(),answer=()=>s.host.onLearningEvent({t:'answer'});
 answer();s.clock.at+=MIN-1;answer();s.clock.at+=1;s.host.onLearningEvent({t:'write'});s.host.onLearningEvent({t:'buy'});
 assert.deepEqual(cafeTimes({storage:s.storage,owner:A}),[NOW,NOW+MIN]);
 assert.deepEqual(cafeTimes({storage:s.storage,owner:B}),[]);
 s.host.onLearningEvent({t:'arrive',convs:['x']});clearCafeTimes({storage:s.storage,owner:A});
 assert.deepEqual(cafeTimes({storage:s.storage,owner:A}),[]);
 assert.match(s.storage.getItem(`synk.world.campusCafe.v1:${A}`),/"arrivedAt":\d+/,'기다리는 손님은 그대로다');
 const full=setup();for(let i=0;i<230;i++){full.host.onLearningEvent({t:'answer'});full.clock.at+=MIN;}
 assert.equal(cafeTimes({storage:full.storage,owner:A}).length,200);
 s.storage.setItem(`synk.world.campusCafe.v1:${A}`,'{깨짐');assert.deepEqual(cafeTimes({storage:s.storage,owner:A}),[]);
});

test('저장이 막힌 브라우저에서도 카페가 열리고, 연습 기록 비우기도 멈추지 않는다',t=>{
 const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 t.after(()=>before?Object.defineProperty(globalThis,'localStorage',before):delete globalThis.localStorage);
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('막힘');}});
 const win={},cafe=openCampusCafe({win,owner:A,measure:null});
 assert.equal(win.SYNKCafeHost.owner,A);for(const t of ['arrive','greet','answer'])win.SYNKCafeHost.onLearningEvent({t});win.SYNKCafeHost.ready({state:()=>({phase:'arrival'}),setLang(){},abandonArrival(){}});
 assert.deepEqual(cafeTimes({owner:A}),[]);clearCafeTimes({owner:A});cafe.dispose();
});

test('맞이하지 않은 채 날이 바뀌면 그 손님은 돌아가고, 같은 날이거나 이미 맞이했으면 그대로다',()=>{
 const reopen=(s,phase='arrival')=>{let left=0;s.host.ready({state:()=>({phase}),setLang(){},abandonArrival:()=>left++});return left;};
 const s=setup();s.host.onLearningEvent({t:'arrive',convs:['x']});
 assert.equal(reopen(s),0,'같은 날');
 s.clock.at=new Date(2026,11,6,3,59).getTime();assert.equal(reopen(s),0,'새벽 4시 전은 아직 같은 학습일');
 s.clock.at=new Date(2026,11,6,4,0).getTime();assert.equal(reopen(s,'counter'),0,'이미 이야기하는 중');assert.equal(reopen(s),1,'다음 날');
 s.host.onLearningEvent({t:'greet',conv:'x'});assert.equal(reopen(s),0,'맞이한 손님');
 assert.equal(reopen(setup()),0,'언제 왔는지 모르는 손님은 기다린다');
});

/* ── 드라마와 이어진 날 ── */
let seq=0;
function shown(line,phase,at,choice='pass'){
 const id=`e${++seq}`,when=new Date(at).toISOString();
 return [{id:id+'d',type:'decision.made',experienceId:'drama-s1',at:when},
  {id:id+'p',type:'practice.presented',decisionId:id+'d',taskId:`drama-s1.${phase}.${line}`,itemKey:line,at:when},
  {id:id+'a',type:'practice.attempted',presentationId:id+'p',attemptNo:1,choice:{selectedId:choice},at:when}];
}
test('이야기를 본 날은 칩을 비운다(서울행 기록이나 학습 기록 어느 쪽으로든)',()=>{
 assert.deepEqual(dramaDay({now:NOW}),{storyDay:false,cWindowUnmet:false});
 assert.equal(dramaDay({now:NOW,scenes:[{id:'s1e01.gate',at:NOW-3600000}]}).storyDay,true);
 assert.equal(dramaDay({now:NOW,scenes:[{id:'s1e01.gate',at:NOW-DAY}]}).storyDay,false);
 assert.equal(dramaDay({now:NOW,scenes:[{id:'day1.end',at:NOW}]}).storyDay,false,'이야기 장면이 아닌 줄');
 assert.equal(dramaDay({now:NOW,events:shown('s1e01-1','scene',NOW-MIN)}).storyDay,true);
 assert.equal(dramaDay({now:NOW,events:shown('s1e01-1','review',NOW-MIN)}).storyDay,false,'복습만 한 날');
});
test('다시 보는 줄을 아직 못 만난 3일째부터 9일째까지 칩을 비운다',()=>{
 const after=(days,more=[])=>dramaDay({now:NOW,complete:true,events:[...shown('s1e01-t9','transfer',NOW-days*DAY),...more]}).cWindowUnmet;
 assert.deepEqual([2,3,9,10].map(days=>after(days)),[false,true,true,false]);
 assert.equal(after(5,shown('s1e01-t6','transfer',NOW-DAY)),false,'이미 만났다');
 assert.equal(dramaDay({now:NOW,complete:true,events:shown('s1e01-t9','transfer',NOW-5*DAY,'hold')}).cWindowUnmet,false,'판정받지 않은 답');
 const wrap=[{id:'s1e01.wrap',at:NOW-5*DAY}];
 assert.equal(dramaDay({now:NOW,scenes:wrap,complete:false}).cWindowUnmet,true,'기록을 다 읽지 못한 기기는 이야기를 마친 때로 센다');
 assert.equal(dramaDay({now:NOW,scenes:wrap,complete:true,events:[]}).cWindowUnmet,false);
});
test('카페가 묻는 드라마 사정은 앱 기록을 읽지 못해도 던지지 않는다',()=>{
 const s=setup({arrival:()=>({scenes:[{id:'s1e01.gate',at:NOW}]}),evidence:()=>{throw Error('다른 계정');}});
 assert.deepEqual(s.host.dramaContext(),{storyDay:true,cWindowUnmet:false});
 assert.deepEqual(setup({arrival:()=>{throw Error('불러오는 중');}}).host.dramaContext(),{storyDay:false,cWindowUnmet:false});
});

test('로컬 서버는 다리 모듈과 카페 폴더를 싣고, 공개 묶음은 배우기가 준비 중인 동안 카페 폴더를 싣지 않는다',()=>{
 const read=file=>fs.readFileSync(new URL(`../../../${file}`,import.meta.url),'utf8');
 const build=read('tools/build-world-app-public.mjs'),server=read('experiences/synk-world-app/server.mjs');
 assert.match(build,/'world-campus-cafe\.mjs'/);
 // 싣는 순간 주소로 바로 열려 싱크타운 입장 조건과 「준비 중」을 건너뛴다(Fable F1). 준비 중이 끝나면 저절로 실린다.
 assert.match(build,/^import \{LEARN_SOON\} from '\.\.\/experiences\/synk-world-app\/world-learn-soon\.mjs';/m);
 assert.match(build,/^if\(!LEARN_SOON\)copyTree\(path\.join\(root,'experiences','campus-cafe'\),'campus-cafe'\);/m);
 assert.doesNotMatch(build,/^copyTree\(path\.join\(root,'experiences','campus-cafe'\)/m);
 assert.match(server,/'\/world-campus-cafe\.mjs'/);assert.match(server,/allowedGames=new Set\(\[[^\]]*'campus-cafe'/);
});
