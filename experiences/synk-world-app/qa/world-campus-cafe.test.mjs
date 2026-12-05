// 캠퍼스 카페 다리(world-campus-cafe.mjs): 계정별 저장 · 앱 언어와 카페 안에서 고른 말 · 학습 기록 · 드라마와 이어진 날을 카페 쪽 약속(ui/cafe-host.mjs)과 함께 본다.
// 실제로 들어갔다 나오는 확인은 town-check-browser.test.mjs(실제 Chrome)가 한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {openCampusCafe,dramaDay,cafeTimes,clearCafeTimes,followAppLang} from '../world-campus-cafe.mjs';
import {wrapHost} from '../../campus-cafe/ui/cafe-host.mjs';
import {LANGS as CAFE_LANGS} from '../../campus-cafe/ui/cafe-i18n.mjs';
import {saveKeyFor} from '../../campus-cafe/core/cafe-store.mjs';

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',DAY=864e5,MIN=60000;
const NOW=new Date(2026,11,5,15,0).getTime();
function memory(){const rows=new Map();return {getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,String(value)),removeItem:key=>rows.delete(key),key:index=>[...rows.keys()][index]??null,get length(){return rows.size;},rows};}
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

test('카페는 계정마다 다른 열쇠로 이 기기에 저장하고 처음에는 앱 언어로 연다',()=>{
 const a=setup(),b=setup({owner:B,lang:'mn'});
 const read=host=>wrapHost(host,{localStorage:memory()});
 assert.equal(read(a.host).owner,A);assert.equal(read(a.host).lang,'ko');
 assert.equal(read(b.host).lang,'mn','몽골어 앱이면 카페도 몽골어로 연다');
 for(const lang of CAFE_LANGS)assert.equal(read(setup({lang}).host).lang,lang,`앱 언어 ${lang}를 카페가 그대로 받는다`);
 assert.equal(read(setup({lang:'fr'}).host).lang,'en','카페가 모르는 앱 언어는 영어로 연다');
 assert.notEqual(saveKeyFor(read(a.host).owner),saveKeyFor(read(b.host).owner));
 assert.ok(read(a.host).usesLocalStorage&&read(a.host).persistent,'저장은 카페가 직접 한다(다른 탭의 저장을 따라오고, 막힌 기기를 스스로 알린다)');
 assert.equal(wrapHost(a.host,{get localStorage(){throw Error('막힘');}}).persistent,false);
});

test('카페가 열린 동안 앱 언어가 바뀌면 카페도 바뀌고, 닫은 뒤에는 듣지 않는다',()=>{
 const s=setup(),heard=[];s.host.ready({state:()=>({phase:'open'}),setLang:value=>heard.push(value),abandonArrival(){}});
 s.say('en');s.say('mn');s.say('ko');assert.deepEqual(heard,['en','mn','ko']);
 s.cafe.dispose();assert.equal(s.heard.size,0);assert.equal('SYNKCafeHost' in s.win,false);
});

test('카페 안에서 고른 말은 계정마다 이 기기에 남아 다음에도 그 말로 열고, 앱 언어를 바꾸면 그 고름을 지우고 다시 앱을 따른다',()=>{
 const s=setup({lang:'mn'}),told=[];
 s.host.ready({state:()=>({phase:'open'}),setLang:value=>told.push(value),abandonArrival(){}});
 assert.equal(s.host.lang,'mn','처음에는 앱 언어로 연다');
 s.host.pickLang('en');
 assert.equal(s.host.lang,'en','카페 안에서 고른 말이 앞선다');
 assert.deepEqual(told,[],'카페가 고른 말을 카페에 되돌려 보내지 않는다');
 s.cafe.dispose();
 const reopen=(owner,app)=>{const win={};openCampusCafe({win,owner,lang:()=>app,storage:s.storage,now:()=>NOW});return win.SYNKCafeHost;};
 assert.equal(reopen(A,'mn').lang,'en','같은 계정은 다음에 열어도 고른 말로 연다');
 assert.equal(reopen(B,'mn').lang,'mn','다른 계정은 그 고름을 받지 않는다');
 assert.equal(reopen(A,'ko').lang,'ko','닫힌 사이 앱 언어를 바꿨으면 다시 앱 언어를 따른다');
 assert.equal(reopen(A,'mn').lang,'mn','앱 언어를 바꾼 뒤에는 옛 고름이 되살아나지 않는다');

 const t=setup({lang:'mn'}),heard=[],saved=()=>JSON.parse(t.storage.rows.get(`synk.world.campusCafe.v1:${A}`)??'{}');
 t.host.ready({state:()=>({phase:'open'}),setLang:value=>heard.push(value),abandonArrival(){}});
 t.host.pickLang('ko');t.say('en');
 assert.deepEqual(heard,['en'],'열린 동안 앱 언어를 바꾸면 카페도 새 앱 언어로 바뀐다');
 t.say('mn');assert.equal(t.host.lang,'mn','앞서 고른 한국어는 남지 않는다');
 t.host.pickLang('ko');t.host.pickLang('mn');
 assert.equal(saved().lang,undefined,'앱 언어와 같은 말을 고르면 따로 남기지 않는다');
 t.host.pickLang('fr');t.host.pickLang(null);assert.equal(t.host.lang,'mn','카페가 모르는 말은 받지 않는다');
 t.host.pickLang('en');t.host.onLearningEvent({t:'answer',ok:true});clearCafeTimes({storage:t.storage,owner:A});
 assert.deepEqual(saved(),{times:[],arrivedAt:null,lang:{pick:'en',app:'mn'}},'연습 기록을 비워도 고른 말은 남는다');
 t.cafe.dispose();t.host.pickLang('ko');assert.equal(saved().lang.pick,'en','닫은 뒤에 온 고름은 넘긴다');
});

test('앱 언어가 바뀌면 카페가 닫혀 있어도 이 기기 모든 계정의 카페 안 고름이 지워져, 갔다가 되돌린 앱 언어에서도 옛 고름이 되살아나지 않는다',()=>{
 const storage=memory(),listeners=new Set();let app='mn';
 const onLang=listener=>{listeners.add(listener);return ()=>listeners.delete(listener);};
 const say=next=>{app=next;for(const listener of [...listeners])listener(next);};
 const visit=(owner,run=()=>{})=>{const win={},cafe=openCampusCafe({win,owner,lang:()=>app,onLang,storage,now:()=>NOW});run(win.SYNKCafeHost);const lang=win.SYNKCafeHost.lang;cafe.dispose();return lang;};
 const stop=followAppLang({onLang,storage});
 assert.equal(visit(A,host=>host.pickLang('en')),'en');assert.equal(visit(B,host=>host.pickLang('ko')),'ko');
 say('ko');say('mn');
 assert.equal(visit(A),'mn','닫힌 사이 앱 언어를 갔다가 되돌려도 마지막에 고른 앱 언어로 연다');
 assert.equal(visit(B),'mn','이 기기의 다른 계정도 같다');
 assert.equal(visit(A,host=>host.pickLang('en')),'en');
 stop();say('ko');say('mn');assert.equal(visit(A),'en','끊은 뒤에는 듣지 않는다');
 const blocked={getItem(){throw Error('막힘');},setItem(){throw Error('막힘');},get length(){throw Error('막힘');}};
 const off=followAppLang({onLang,storage:blocked});assert.doesNotThrow(()=>say('ko'),'저장이 막힌 기기에서도 앱 언어 바꾸기를 막지 않는다');off();
 assert.equal(followAppLang({storage}),null,'언어 소식을 줄 수 없는 앱에서는 아무것도 걸지 않는다');
});

test('카페 쪽 약속: 바깥 앱이 고름을 맡으면 알리고, 맡지 않으면 카페가 이 기기에 남기도록 false를 돌려준다',()=>{
 const picked=[],host={pickLang:value=>picked.push(value)};
 assert.equal(wrapHost(host,{localStorage:memory()}).pickLang('mn'),true);assert.deepEqual(picked,['mn']);
 assert.equal(wrapHost({pickLang(){throw Error('깨짐');}},{localStorage:memory()}).pickLang('ko'),true,'바깥 앱 오류가 놀이를 막지 않는다');
 assert.equal(wrapHost({},{localStorage:memory()}).pickLang('ko'),false);
 assert.equal(wrapHost(null,{localStorage:memory()}).pickLang('ko'),false,'혼자 돌 때는 카페가 이 기기에 남긴다');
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

/* ── 계정 기록과 맞추기(createCafeSync) ── */
// 카페 쪽은 실제 엔진과 저장 봉투(core/cafe-engine.mjs · core/cafe-store.mjs)로 ui/cafe-app.mjs boot의 차례(읽기 → 고치기 → ready → 저장)를 그대로 흉내 낸다.
// 계정 쪽은 synk-play와 같은 규칙의 가짜 서버다(글자 그대로 CAS, 같은 명령 id는 중복 성공, 성공한 명령만 기억, 받는 열쇠 목록 recordKeys,
// 카페 칸은 state 밖 extraRecords로). extra=false는 받는 열쇠에 카페가 있어도 extraRecords를 넘기지 않는 응답(옛 계정 클라이언트를 거친 꼴)이다.
import {createCafeSync,cafeSaving,decideCafe,laterCafe,readCafeEnvelope,cafeSaveKey,CAFE_RECORD_KEY} from '../world-campus-cafe.mjs';
import {createStore,SAVE_PREFIX,STORE_VERSION} from '../../campus-cafe/core/cafe-store.mjs';
import {newGame,reduce,restoreState,isValidState,CONTENT_VERSION,STATE_VERSION} from '../../campus-cafe/core/cafe-engine.mjs';
import {PLAY_RECORD_KEYS} from '../../play-common/play-data.mjs';
import {afterEach} from 'node:test';

const HELP={type:'readHelp',what:'meaning'},syncKeyOf=owner=>`synk.world.campusCafe.sync.v1:${encodeURIComponent(owner)}`,keptKeyOf=owner=>`synk.world.campusCafe.kept.v1:${encodeURIComponent(owner)}`;
const tick=async(n=8)=>{for(let i=0;i<n;i++)await new Promise(resolve=>setImmediate(resolve));};
const failure=(code,status)=>Object.assign(Error(code),{code,status});
let clock=1796000000000;
const wrap=(state,savedAt=++clock,contentVersion=CONTENT_VERSION)=>JSON.stringify({v:1,savedAt,contentVersion,state});
const play=(state,n=1)=>{let s=state;for(let i=0;i<n;i++)s=reduce(s,HELP);return s;};
const onDay=(state,day,extra={})=>({...structuredClone(state),day,...extra});
const where=state=>({seed:state.seed>>>0,day:state.day,logSeq:state.logSeq});
function storageEvent(key){const event=new Event('storage');Object.defineProperty(event,'key',{value:key});return event;}
function fakeWindow(){const target=new EventTarget(),document=new EventTarget();document.visibilityState='visible';return {addEventListener:target.addEventListener.bind(target),removeEventListener:target.removeEventListener.bind(target),dispatchEvent:target.dispatchEvent.bind(target),document};}
function fakeLocks(){const tails=new Map();return {request(name,options,task){const before=tails.get(name)||Promise.resolve();let release;const mine=new Promise(resolve=>{release=resolve;});tails.set(name,before.then(()=>mine));return before.then(async()=>{try{return await task();}finally{release();}});}};}
function playServer({keys=[...PLAY_RECORD_KEYS],extra=true}={}){
 const accounts=new Map(),of=id=>{if(!accounts.has(id))accounts.set(id,{revision:0,records:{},commands:new Map()});return accounts.get(id);};
 const envelope=id=>{
  const records={...of(id).records},extraRecords={};
  if(extra&&keys?.includes(CAFE_RECORD_KEY)&&Object.hasOwn(records,CAFE_RECORD_KEY)){extraRecords[CAFE_RECORD_KEY]=records[CAFE_RECORD_KEY];delete records[CAFE_RECORD_KEY];}
  return {ok:true,scope:'synk-play',accountId:id,revision:of(id).revision,state:{wallet:{},records,imported:false},...(keys?{recordKeys:keys}:{}),...(keys&&extra?{extraRecords}:{})};
 };
 return {
  text:id=>of(id).records[CAFE_RECORD_KEY]??null,
  put(id,text){of(id).records[CAFE_RECORD_KEY]=text;of(id).revision++;},
  port(id,hooks={}){
   const calls={load:0,mutate:0};
   return {calls,
    async load(){calls.load++;await hooks.beforeLoad?.();const value=envelope(id);return hooks.answer?hooks.answer(value):value;},
    async mutate(body){
     calls.mutate++;await hooks.beforeMutate?.(body);const account=of(id),seen=account.commands.get(body.id);
     if(seen){if(seen!==JSON.stringify(body))throw failure('COMMAND_ID_CONFLICT',409);return {...envelope(id),duplicate:true};}
     if(!keys?.includes(CAFE_RECORD_KEY))throw failure('INVALID_PLAY_STATE',400);
     for(const change of body.changes)if((account.records[change.key]??null)!==change.previous)throw failure('REVISION_CONFLICT',409);
     for(const change of body.changes)account.records[change.key]=change.value;
     account.revision++;account.commands.set(body.id,JSON.stringify(body));
     await hooks.afterCommit?.(body);const value=envelope(id);return hooks.answer?hooks.answer(value):value;
    }};
  },
 };
}
// 카페 한 판: ui/cafe-app.mjs boot처럼 저장을 읽고(예비본까지), 내용 판이 다르면 고치고, host.ready를 부른 뒤, 그대로 이은 판이 아니면 바로 저장한다.
// 카페의 저장은 다른 문서(부모 창)에 storage 이벤트로 간다. 닫힌(dead) 카페는 더 저장하지 못한다.
async function bootCafe({storage,owner,win,seed}){
 const cafe={dead:false,state:null};
 const backend={getItem:key=>storage.getItem(key),setItem:(key,value)=>{if(cafe.dead)return;storage.setItem(key,value);win.dispatchEvent(storageEvent(key));},removeItem:key=>storage.removeItem(key)};
 const store=createStore({backend,key:saveKeyFor(owner),validate:isValidState}),loaded=await store.load();let clean=false;
 if(loaded.state){const repaired=restoreState(loaded.state,{contentVersion:loaded.contentVersion});if(repaired){cafe.state=repaired.state;clean=!repaired.repaired&&loaded.source==='main';}}
 cafe.state??=newGame({seed});
 const save=()=>store.save(cafe.state,{savedAt:++clock,contentVersion:CONTENT_VERSION});
 cafe.act=(action,n=1)=>{for(let i=0;i<n&&!cafe.dead;i++){const next=reduce(cafe.state,action);if(next!==cafe.state){cafe.state=next;save();}}return cafe.state;};
 win.SYNKCafeHost.ready({state:()=>structuredClone(cafe.state),abandonArrival(){},setLang(){}});
 if(!clean)save();
 return cafe;
}
// 시험마다 연 다리를 모두 닫는다(올리기 타이머가 남지 않게).
const devices=[];
afterEach(async()=>{for(const d of devices.splice(0))d.close();await tick();});
// 기기 하나(브라우저 하나): 이 기기 저장소 · 창 · 카페 틀 · 다리. reopen은 앱 셸처럼 열린 틀을 새 틀로 바꾼다 — 옛 카페는 그 자리에서 닫히고, 새 카페는 다음 차례에 뜬다.
function device(server,{owner=A,storage=memory(),win=fakeWindow(),port=server.port(owner),seed=`seed-${owner}`,beforeReopen=null,...more}={}){
 const notes=[],frame={reopens:0,booting:null,cafe:null};
 const sync=createCafeSync({owner,prepare:async()=>port,storage,win,locks:null,pushMs:600000,notify:what=>notes.push(what),
  reopen(){frame.reopens++;beforeReopen?.(frame.cafe);if(frame.cafe)frame.cafe.dead=true;frame.cafe=null;frame.booting=new Promise(resolve=>setImmediate(resolve)).then(boot);return true;},...more});
 const opened=openCampusCafe({win,owner,storage,measure:null,sync});
 async function boot(){frame.cafe=await bootCafe({storage,owner,win,seed});return frame.cafe;}
 const made={storage,win,sync,port,host:win.SYNKCafeHost,frame,notes,boot,
  get cafe(){return frame.cafe;},
  get text(){return storage.getItem(saveKeyFor(owner));},
  get base(){return JSON.parse(storage.getItem(syncKeyOf(owner))||'null')?.base??null;},
  get kept(){return JSON.parse(storage.getItem(keptKeyOf(owner))||'null');},
  async open(){await sync.start();sync.attach();return boot();},
  async booted(){await frame.booting;return frame.cafe;},
  close(){opened.dispose();},
 };
 devices.push(made);return made;
}

test('다리의 열쇠 · 판 번호 · 「처음부터 다시 하기」 약속이 카페와 같다',()=>{
 for(const owner of [A,'','  ',undefined,'local','a.b!c(d)*~e',"it's",'x'.repeat(300),'한글:이름/칸',`${A}:kept`])assert.equal(cafeSaveKey(owner),saveKeyFor(owner),String(owner));
 assert.equal(SAVE_PREFIX,CAFE_RECORD_KEY);assert.deepEqual([STORE_VERSION,STATE_VERSION],[1,1]);
 assert.ok(PLAY_RECORD_KEYS.includes(CAFE_RECORD_KEY),'계정 놀이 기록이 받는 열쇠다');
 const first=play(newGame({seed:'week-1'}),3),again=reduce(first,{type:'restart'});
 assert.deepEqual(where(again),{seed:(first.seed+1)>>>0,day:1,logSeq:0},'다시 하기는 씨앗을 1 올린 새 판을 1일째부터 연다');
 // 카페가 실제로 쓴 봉투를 다리가 읽는다.
 const rows=memory(),store=createStore({backend:rows,key:saveKeyFor(A),validate:isValidState});store.save(first,{savedAt:7,contentVersion:CONTENT_VERSION});
 assert.deepEqual(readCafeEnvelope(rows.getItem(saveKeyFor(A))),{seed:first.seed>>>0,day:1,logSeq:3,savedAt:7});
 for(const bad of [null,'','{깨짐','{"v":2,"savedAt":1,"state":{"v":1,"seed":1,"day":1}}','{"v":1,"savedAt":1,"state":{"v":2,"seed":1,"day":1}}','{"v":1,"state":{"v":1,"seed":1,"day":1}}'])assert.equal(readCafeEnvelope(bad),null,String(bad));
});

test('맞추기 규칙: 한쪽만 움직였으면 그쪽을 잇고, 둘 다 움직였으면 주를 넘긴 판 · 더 나아간 판이 이긴다',()=>{
 const week=play(newGame({seed:'campus'}),4),day5=onDay(play(week,2),5),day6=onDay(play(day5,2),6);
 const ended=reduce(onDay(play(day6,1),7,{phase:'week',current:null,arrival:null}),{type:'restart'}),nextWeek=onDay(play(ended,3),2);
 const [M,D6,N2]=[wrap(day5),wrap(day6),wrap(nextWeek)];
 assert.deepEqual(decideCafe({device:'{"v":3}',account:'{"v":3}'}),{act:'hold',why:'account-unreadable'},'1. 이 앱이 읽지 못하는 계정 글은 덮지 않는다');
 assert.deepEqual(decideCafe({device:D6,account:D6,base:M}),{act:'same'},'2');
 assert.deepEqual(decideCafe({device:D6,account:null}),{act:'upload',previous:null},'3. 이 기기 기록을 계정으로 옮긴다');
 assert.deepEqual(decideCafe({device:null,account:null}),{act:'wait'});
 assert.deepEqual(decideCafe({device:null,account:D6}),{act:'receive',keep:null},'4');
 assert.deepEqual(decideCafe({device:'{깨짐',account:D6}),{act:'receive',keep:'device'},'4. 읽지 못하는 본판도 남긴다');
 assert.deepEqual(decideCafe({device:M,account:D6,base:M}),{act:'receive'},'5. 계정만 움직였다');
 assert.deepEqual(decideCafe({device:D6,account:M,base:M}),{act:'upload',previous:M},'6. 이 기기만 움직였다');
 // Fable P1-1: 폰에서 한 주를 마치고 다시 시작해 새 주 2일째까지 놀았고, PC에는 지난 주 6일째와 못 올린 저장이 있다. 날은 PC가 크지만 새 주가 남는다.
 assert.deepEqual(decideCafe({device:D6,account:N2,base:M}),{act:'receive',keep:'device'},'7. 계정의 새 주가 이긴다');
 assert.deepEqual(decideCafe({device:N2,account:D6,base:M}),{act:'upload',previous:D6,keep:'account'},'7. 이 기기의 새 주가 이긴다');
 const fresh=newGame({seed:'new-phone'});assert.ok(((fresh.seed-week.seed)>>>0)>1000&&((week.seed-fresh.seed)>>>0)>1000,'서로 모르는 판');
 assert.deepEqual(decideCafe({device:wrap(fresh),account:D6,base:null}),{act:'receive',keep:'device'},'새 기기의 빈 판이 계정의 긴 판을 덮지 않는다');
 assert.equal(laterCafe(readCafeEnvelope(wrap(play(day6,1))),readCafeEnvelope(D6)),true,'같은 판은 기록 번호');
 assert.equal(laterCafe(readCafeEnvelope(D6),readCafeEnvelope(D6)),false,'같으면 계정 쪽');
});

test('같은 계정의 다른 기기에서 하던 자리 그대로 잇고, 이 기기에 있던 기록은 계정으로 옮겨지고, 다른 계정과 섞이지 않는다',async()=>{
 const server=playServer(),phone=device(server);
 const before=play(newGame({seed:'before-sync'}),5);phone.storage.setItem(saveKeyFor(A),wrap(before));
 const cafe=await phone.open();
 assert.equal(server.text(A),phone.text,'열자마자 이 기기에 있던 기록을 계정으로 옮겼다');assert.deepEqual(where(cafe.state),where(before));
 cafe.act(HELP,2);await phone.sync.push();assert.equal(server.text(A),phone.text,'저장한 판이 올라갔다');
 const pc=device(server);const pcCafe=await pc.open();
 assert.deepEqual(where(pcCafe.state),where(cafe.state),'다른 기기가 같은 자리에서 연다');assert.equal(pc.base,server.text(A),'카페가 받은 판을 들인 뒤에야 기억한다');
 pcCafe.act(HELP,3);await pc.sync.push();
 // 폰으로 돌아온다(다시 보임): 계정만 움직였다 — 열린 틀을 새로 열어 PC의 자리를 받는다.
 phone.win.document.dispatchEvent(new Event('visibilitychange'));await phone.sync.sync();const back=await phone.booted();
 assert.equal(phone.frame.reopens,1);assert.deepEqual(where(back.state),where(pcCafe.state));assert.deepEqual(phone.notes,['received']);
 assert.equal(phone.kept,null,'잃은 판이 없다');assert.equal(phone.port.calls.mutate,2);
 // 같은 브라우저(폰)에서 다른 계정: 새 판으로 시작하고, A의 기록과 계정 글을 건드리지 않는다.
 const other=device(server,{owner:B,storage:phone.storage,seed:'other'});const otherCafe=await other.open();
 assert.notEqual(otherCafe.state.seed,back.state.seed);assert.equal(otherCafe.state.logSeq,0);
 await other.sync.push();assert.equal(server.text(B),other.text);assert.equal(server.text(A),phone.text,'A의 계정 글 그대로');
 assert.deepEqual(readCafeEnvelope(phone.text).logSeq,back.state.logSeq,'A의 이 기기 본판 그대로');
 for(const d of [phone,pc,other])d.close();await tick();
});

test('응답만 잃은 올리기 뒤에 「처음부터 다시 하기」를 해도 다시 한 판이 남는다',async()=>{
 const server=playServer();let lose=0;
 const pc=device(server,{port:server.port(A,{afterCommit:()=>{if(lose-->0)throw failure('NETWORK_UNAVAILABLE');}})});
 const cafe=await pc.open();cafe.act(HELP,3);
 lose=1;await pc.sync.push();assert.equal(pc.sync.status().phase,'offline');assert.equal(server.text(A),pc.text,'서버에는 들어갔다');
 cafe.act({type:'restart'});await pc.sync.sync();
 assert.equal(server.text(A),pc.text,'다시 한 판이 올라갔다');assert.deepEqual(readCafeEnvelope(server.text(A)),{...where(cafe.state),savedAt:readCafeEnvelope(pc.text).savedAt});assert.equal(cafe.state.day,1);
 assert.equal(pc.kept,null,'고를 일이 없었다');pc.close();await tick();
});

// 카본 검수 cafe-account-20261205 GA1: 15초 맞추기보다 가려짐 · 닫기가 먼저 오면 올리기가 바로 돈다.
// 그때 답만 잃은 올리기를 새 올리기로 덮으면, 계정에 들어간 제 글을 다른 기기의 변경으로 보고 남겨 둔 판을 덮는다.
test('응답만 잃은 올리기 뒤 한 걸음 더 논 채 가려지면, 그 올리기가 들어갔는지 먼저 보고 이어 올려 남겨 둔 판을 덮지 않는다',async()=>{
 const server=playServer();let lose=0;
 const pc=device(server,{port:server.port(A,{afterCommit:()=>{if(lose-->0)throw failure('NETWORK_UNAVAILABLE');}})});
 const cafe=await pc.open();cafe.act(HELP,2);await pc.sync.push();
 const earlier=JSON.stringify({v:1,at:1,from:'account',text:wrap(play(newGame({seed:'other-phone'}),4))});pc.storage.setItem(keptKeyOf(A),earlier);
 lose=1;cafe.act(HELP);await pc.sync.push();assert.equal(pc.sync.status().phase,'offline');const lost=pc.text;assert.equal(server.text(A),lost,'서버에는 들어갔다');
 cafe.act(HELP);assert.notEqual(pc.text,lost);
 pc.win.document.visibilityState='hidden';pc.win.document.dispatchEvent(new Event('visibilitychange'));await pc.sync.push();
 assert.equal(server.text(A),pc.text,'가려질 때 지금 판이 올라갔다');assert.equal(pc.base,pc.text);assert.equal(pc.sync.status().phase,'synced');
 assert.equal(JSON.stringify(pc.kept),earlier,'제 글을 충돌로 보지 않아 남겨 둔 판이 그대로다');
 pc.close();await tick();
});

test('받은 판을 카페가 들이지 않으면(카페 검사에 걸리는 글) 그 글을 덮지 않고, 다음에 열어도 이 기기에만 저장한다',async()=>{
 const server=playServer(),future={...play(newGame({seed:'newer-app'}),9),phase:'tasting'};
 assert.equal(isValidState(future),false);const R=wrap(future);assert.ok(readCafeEnvelope(R),'다리 검사는 지나는 글');server.put(A,R);
 const pc=device(server,{seed:'pc'});const cafe=await pc.open();
 assert.notEqual(cafe.state.seed,future.seed>>>0,'카페는 새 판으로 열었다');assert.equal(pc.sync.status().why,'cafe-rejected');
 assert.equal(cafeSaving({owner:A,storage:pc.storage}),'device','카페가 들이지 않은 글로 멈춘 접속도 이 기기에만 저장한다고 말한다');
 cafe.act(HELP,2);await pc.sync.push();await tick();assert.equal(server.text(A),R,'계정 글 그대로');assert.equal(pc.port.calls.mutate,0);
 pc.close();await tick();
 const again=device(server,{storage:pc.storage,seed:'pc'});const second=await again.open();
 assert.equal(again.sync.status().why,'cafe-rejected');assert.deepEqual(where(second.state),where(cafe.state),'이 기기 판으로 잇는다');assert.equal(server.text(A),R);
 again.close();await tick();
});

// Fable 최종 검수 cafe-account-20261205 F1: 열기 전에 받은 판을 카페가 확인하기 전에 판이 닫히면, 다음에 열 때 본판과 계정 글이 같아
// 「같음」으로 끝나고 카페가 그 글을 들였는지 보지 않았다. 들이지 않은 글이면 카페가 새로 연 판이 다음 올리기에서 계정 글을 덮었다.
test('열기 전에 받은 판을 카페가 확인하기 전에 닫아도, 다음에 열 때 카페가 들였는지 본 뒤에만 기억하고 들이지 않은 글을 덮지 않는다',async()=>{
 const server=playServer(),mine=wrap(play(newGame({seed:'pc'}),2));
 const future={...play(newGame({seed:'newer-app'}),9),phase:'tasting'},R=wrap(future);assert.equal(isValidState(future),false);
 // 이 기기와 계정이 같은 글에서 멈춰 있었는데, 다른 기기(더 새 앱)가 계정에 R을 올렸다.
 const first=device(server,{seed:'pc'});first.storage.setItem(saveKeyFor(A),mine);first.storage.setItem(syncKeyOf(A),JSON.stringify({v:1,base:mine}));server.put(A,R);
 await first.sync.start();assert.equal(first.text,R,'열기 전에 받아 본판에 썼다');first.close();await tick();
 const again=device(server,{storage:first.storage,seed:'pc'});const cafe=await again.open();
 assert.notEqual(cafe.state.seed,future.seed>>>0,'카페는 그 글을 들이지 않았다');assert.equal(again.sync.status().why,'cafe-rejected');
 cafe.act(HELP,2);await again.sync.push();await tick();assert.equal(server.text(A),R,'계정 글 그대로');assert.equal(again.port.calls.mutate,0);
 again.close();await tick();
 // 들이는 글이면 확인 뒤에 기억하고 그대로 이어 올린다.
 const fine=playServer(),okText=wrap(play(newGame({seed:'phone'}),3));
 const one=device(fine,{seed:'pc'});one.storage.setItem(saveKeyFor(A),mine);one.storage.setItem(syncKeyOf(A),JSON.stringify({v:1,base:mine}));fine.put(A,okText);
 await one.sync.start();one.close();await tick();
 const two=device(fine,{storage:one.storage,seed:'pc'});const opened=await two.open();
 assert.deepEqual(where(opened.state),where(JSON.parse(okText).state));assert.equal(two.base,okText,'카페가 들인 뒤에 기억한다');assert.equal(two.sync.status().phase,'synced');
 opened.act(HELP);await two.sync.push();assert.equal(fine.text(A),two.text,'이어 논 판이 올라갔다');
 two.close();await tick();
});

test('열린 틀에서 다른 기기의 기록을 받을 때, 옛 카페가 닫히기 직전에 저장한 판도 고른 뒤 남긴다',async()=>{
 for(const [label,otherMoves,lastMoves,wins] of [['다른 기기가 더 놀았다',4,1,'account'],['이 기기가 더 놀았다',1,3,'device']]){
  const server=playServer(),pc=device(server,{beforeReopen:cafe=>cafe?.act(HELP,lastMoves)}),phone=device(server);
  const cafe=await pc.open();cafe.act(HELP,2);await pc.sync.push();const shared=server.text(A);
  const phoneCafe=await phone.open();phoneCafe.act(HELP,otherMoves);await phone.sync.push();const fromPhone=server.text(A);
  await pc.sync.sync();const reopened=await pc.booted();
  assert.equal(pc.frame.reopens,1,label);
  if(wins==='account'){
   assert.equal(server.text(A),fromPhone,label);assert.deepEqual(where(reopened.state),where(phoneCafe.state),label);
   assert.equal(pc.kept.from,'device',label);assert.equal(readCafeEnvelope(pc.kept.text).logSeq,readCafeEnvelope(shared).logSeq+lastMoves,'닫히기 직전 저장을 남겼다');
  }else{
   assert.equal(readCafeEnvelope(server.text(A)).logSeq,readCafeEnvelope(shared).logSeq+lastMoves,label);assert.equal(pc.text,server.text(A),label);
   assert.equal(pc.kept.from,'account',label);assert.equal(pc.kept.text,fromPhone,'진 계정 글을 남겼다');
  }
  pc.close();phone.close();await tick();
 }
});

test('늦게 온 첫 읽기(5초 넘김)는 이미 연 빈 판 대신 계정의 긴 판을 틀째 다시 열어 받는다',async()=>{
 const server=playServer(),long=onDay(play(newGame({seed:'long-run'}),20),3),R=wrap(long);server.put(A,R);
 let release;const gate=new Promise(resolve=>{release=resolve;});
 const pc=device(server,{port:server.port(A,{beforeLoad:()=>gate}),seed:'empty'});
 const starting=pc.sync.start();pc.sync.attach();const blank=await pc.boot();assert.equal(blank.state.logSeq,0);
 release();await starting;const reopened=await pc.booted();
 assert.deepEqual(where(reopened.state),where(long));assert.equal(pc.kept.from,'device');assert.equal(server.text(A),R);assert.equal(pc.port.calls.mutate,0);
 pc.close();await tick();
});

test('내용 판이 바뀐 계정 글을 받으면 카페가 그날 아침으로 고친 판을 들인 것으로 보고 이어 올린다',async()=>{
 const server=playServer(),old=onDay(play(newGame({seed:'old-content'}),6),2);server.put(A,wrap(old,++clock,'2026-11-30.1'));
 const pc=device(server);const cafe=await pc.open();
 assert.equal(cafe.state.logSeq,old.logSeq+1,'고친 줄 하나');assert.equal(pc.sync.status().phase,'synced');
 await pc.sync.push();assert.equal(server.text(A),pc.text,'고친 판이 올라갔다');pc.close();await tick();
});

test('기억(M)은 공부 시각 기록과 따로 있어, 답하거나 연습 기록을 비워도 남는다',async()=>{
 const server=playServer(),pc=device(server),cafe=await pc.open();cafe.act(HELP);await pc.sync.push();const base=pc.base;assert.ok(base);
 pc.host.onLearningEvent({t:'answer'});pc.host.onLearningEvent({t:'arrive'});clearCafeTimes({storage:pc.storage,owner:A});
 assert.equal(pc.base,base);assert.equal(pc.sync.status().phase,'synced');pc.close();await tick();
});

test('다른 계정의 응답은 이 기기에 쓰지도 올리지도 않고, 계정이 바뀌면 다리가 멈춘다',async()=>{
 const server=playServer();server.put(A,wrap(play(newGame({seed:'theirs'}),4)));
 const mismatch=device(server,{port:server.port(A,{answer:value=>({...value,accountId:B})})});mismatch.storage.setItem(saveKeyFor(A),wrap(newGame({seed:'mine'})));const mine=mismatch.text;
 await mismatch.sync.start();assert.equal(mismatch.sync.status().why,'PLAY_ACCOUNT_MISMATCH');assert.equal(mismatch.text,mine);assert.equal(mismatch.port.calls.mutate,0);
 let changed=false;
 const switched=device(server,{guard:()=>{if(changed)throw failure('ACCOUNT_CHANGED');},port:server.port(A,{beforeLoad:()=>{changed=true;}})});
 await switched.sync.start();assert.equal(switched.sync.status().phase,'stopped');assert.equal(switched.text,null,'바뀐 뒤 온 답을 쓰지 않았다');
 mismatch.close();switched.close();await tick();
});

test('서버가 카페 열쇠를 받지 않으면 지금처럼 이 기기에만 저장하고, 영영 안 되는 거절은 다시 보내지 않는다',async()=>{
 // 셋째는 카페 열쇠를 받는다고 하면서 extraRecords를 주지 않는 응답이다. 그 계정의 카페 기록이 있어도 읽지도 덮지도 않는다.
 for(const [keys,extra] of [[null,true],[['synk.life-korean.progress.v1'],true],[[...PLAY_RECORD_KEYS],false]]){
  const server=playServer({keys,extra});if(!extra)server.put(A,wrap(newGame({seed:'other-device'})));
  const before=server.text(A),pc=device(server),cafe=await pc.open();
  assert.equal(pc.sync.status().why,'unsupported');assert.equal(cafeSaving({owner:A,storage:pc.storage}),'device');
  cafe.act(HELP);await pc.sync.push();assert.equal(pc.port.calls.mutate,0);assert.equal(server.text(A),before);pc.close();await tick();
 }
 const server=playServer();let big=true;
 const pc=device(server,{port:server.port(A,{beforeMutate:()=>{if(big)throw failure('PLAY_DATA_TOO_LARGE',413);}})});
 const cafe=await pc.open();assert.equal(cafeSaving({owner:A,storage:pc.storage}),'account','받는 서버를 만나면 계정에 저장한다고 말한다');
 await pc.sync.push();await tick();assert.equal(pc.port.calls.mutate,1);assert.equal(pc.sync.status().why,'PLAY_DATA_TOO_LARGE');
 assert.equal(cafeSaving({owner:A,storage:pc.storage}),'device','받는 서버여도 거절로 멈춘 접속은 이 기기에만 저장한다고 말한다');
 big=false;cafe.act(HELP);await pc.sync.push();pc.close();await tick();assert.equal(pc.port.calls.mutate,1,'이번 접속은 다시 보내지 않는다');
 assert.equal(cafeSaving({owner:A,storage:null}),'none');assert.equal(cafeSaving({owner:A,storage:{getItem:()=>null,setItem(){throw Error('가득');},removeItem(){}}}),'none');
 const blocked=createCafeSync({owner:A,prepare:()=>assert.fail('막힌 기기는 계정을 부르지 않는다'),storage:null});
 assert.deepEqual(await blocked.start(),{phase:'local',why:'no-storage',unsupported:false});blocked.close();
});

test('이 앱이 읽지 못하는 계정 글(더 새 판)은 덮지 않는다',async()=>{
 const server=playServer(),newer=JSON.stringify({v:2,savedAt:1,state:{v:2}});server.put(A,newer);
 const pc=device(server);pc.storage.setItem(saveKeyFor(A),wrap(play(newGame({seed:'here'}),2)));const mine=pc.text;
 const cafe=await pc.open();assert.equal(pc.sync.status().why,'account-unreadable');cafe.act(HELP);await pc.sync.push();
 assert.equal(cafeSaving({owner:A,storage:pc.storage}),'device','읽지 못하는 계정 글 때문에 멈춘 접속도 이 기기에만 저장한다고 말한다');
 assert.equal(server.text(A),newer);assert.equal(pc.port.calls.mutate,0);assert.notEqual(pc.text,mine,'이 기기에는 계속 저장한다');pc.close();await tick();
});

test('같은 기기의 두 탭이 한 저장을 함께 봐도 충돌 화면 없이 한 번 올리고 끝난다(잠금이 있어도 없어도)',async()=>{
 for(const locks of [fakeLocks(),null]){
  const server=playServer(),storage=memory(),one=device(server,{storage,locks}),two=device(server,{storage,locks});
  const cafe=await one.open();await two.sync.start();two.sync.attach();
  const sent=()=>one.port.calls.mutate+two.port.calls.mutate,before=sent();
  cafe.act(HELP,2);await Promise.all([one.sync.push(),two.sync.push()]);await tick();
  assert.equal(server.text(A),one.text);assert.deepEqual([one.sync.status().phase,two.sync.status().phase],['synced','synced']);
  assert.equal(one.base,one.text);assert.equal(sent()-before,locks?1:2,locks?'잠금이 차례를 지켰다':'409 하나는 다시 읽어 같음으로 끝났다');
  one.close();two.close();await tick();
 }
});

test('판을 닫으면 덜 올린 저장을 마지막으로 올리고, 닫은 뒤에는 다른 기기의 글을 받지 않는다',async()=>{
 const server=playServer(),pc=device(server),cafe=await pc.open();cafe.act(HELP,2);
 pc.close();await tick();assert.equal(server.text(A),pc.text,'닫을 때 올렸다');
 const late=device(server),lateCafe=await late.open();lateCafe.act(HELP);
 server.put(A,wrap(play(newGame({seed:'elsewhere'}),30)));const theirs=server.text(A),mine=late.text;
 late.close();await tick();assert.equal(late.text,mine,'닫은 뒤에는 이 기기 본판을 바꾸지 않는다');assert.equal(server.text(A),theirs);
});
