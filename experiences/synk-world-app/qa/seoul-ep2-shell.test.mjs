// 앱 셸(app-shell.mjs)이 2화에서 맡는 일(장 261215-LIFE-seoul-drama-ep2-play): 2화 창을 여는 차례, 저장 통로를 두고 치우는 때, 고르기 창, 로그인 표시.
// 3화(장 261217-LIFE-seoul-drama-ep3-play)의 창은 「3화 창」으로 시작하는 시험이 본다.
// 셸은 브라우저 입구라 통째로 부르지 않고, 셸 원문의 선언을 글자 그대로 떼어 흉내 방에서 돌린다(tests/lib/source-statements.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
import {readKeep4Mark} from '../world-school-entry.mjs';
import {t,tMessage} from '../../brand-opening/world-lang.mjs';

const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'),statements=sourceStatements(shell);
const plain=value=>JSON.parse(JSON.stringify(value));   // 흉내 방에서 만든 값은 원형이 달라 글자로 옮겨 견준다

/* ── 2화 창 열기 ── */
// 열기 하나에서 일어난 일을 log에 차례로 적는다. cell은 문보다 먼저 맞춘 기록의 2화 칸이고, rebuild가 참이면 맞추는 사이 생활 기록이 다시 서서 앞 입구의 문이 닫힌다.
function room({on=true,on3=true,on4=true,on5=true,on6=true,on7=true,on8=true,guest=false,cell={state:'start',scene:null,reason:null},rebuild=false,blocked=false,play='ready',ready={ok:true}}={}){
 const log=[],screens=[],resources=[],asked=[],story={story:true};
 const entrance=name=>({gameReady:async game=>{log.push(`문 확인 ${game} ${name}`);return ready;},gameDoor:async()=>{log.push(`문 열기 ${name}`);return {api:{door:name},dispose:()=>log.push(`문 닫기 ${name}`)};},gameUnavailable:()=>()=>{},failure:()=>null});
 const session={status:()=>({play:{phase:play}}),dispose:()=>log.push('놀이 기록 버림'),closeGame(){}};
 const context=vm.createContext({games:{drama:{title:'드라마',path:'drama/',microphone:true},runner:{title:'바람길',path:'korean-runner/'}},DRAMA:'drama',
  dramaInvite:{},operating:true,client:{snapshot:guest?null:{accountId:'acc-a'}},gameLaunch:0,activeGameSession:null,screen:'',GUEST_GAMES:new Set(),guestTrials:{open:()=>[]},front:null,
  ep2On:()=>on,ep3On:()=>on3,ep4On:()=>on4,ep5On:()=>on5,ep6On:()=>on6,ep7On:()=>on7,ep8On:()=>on8,signInForEp2:()=>log.push('2화 로그인'),signIn:()=>log.push('로그인'),seoulText:key=>key,lifeBlocked:()=>blocked,lifeKeyBlocked:()=>context.lifeBlocked(),showLifeRecovery:()=>context.show('고르기','','life-recovery'),
  season1:{story:ep=>(asked.push(ep),log.push('통로 만들기'),story),async recheck(options){asked.push(options);log.push('기록 맞추기');if(rebuild)context.life.atlasNext=entrance('새 입구');await context.during?.();return cell;}},seoul:{refreshRoad:()=>log.push('칸 다시 그리기')},
  home:{isMaru:true,openPanel:()=>context.worldPanel.open?context.screen:'',attachPanelResource:resource=>resources.push(resource)},
  life:{education:{applyPreferences:()=>true},atlasNext:entrance('입구'),closed:false,recoveryShown:true,ensure:async()=>{},reload:async()=>{}},
  account:{prepareGame:async()=>(log.push('놀이 기록'),session),supportsSpeaking:true},mountDramaHost:()=>(log.push('말하기 통로'),{dispose:()=>log.push('말하기 통로 치움')}),
  worldPanel:{open:false,classList:{contains:()=>false}},window:{},document:{querySelector:()=>({})},t:key=>key,notice:(...parts)=>parts.join(' '),escape:String,errorText:()=>'오류',worldUrl:path=>path,queueMicrotask,
  refreshLife:()=>log.push('홈 다시 그리기'),restoreTutor:()=>log.push('튜터 다시 읽기')});
 context.show=(title,html,type)=>{context.gameLaunch++;for(const old of resources.splice(0))old.dispose();context.screen=type;context.worldPanel.open=true;screens.push({title,html,type});if(type==='game')log.push(`틀 ${html.match(/src="([^"]+)"/)[1]} 통로 ${context.window.SYNKStoryHost===story}`);};
 context.close=()=>{context.gameLaunch++;for(const old of resources.splice(0))old.dispose();context.screen='';context.worldPanel.open=false;log.push('닫기');};
 for(const name of ['pcWindow','learningClosed','showGameClosed','showGameConflict','lifeFirst','gameAgain','launchAgain','STORY_TITLES','epOn','launchGame','chooseLife','lifeRedraw','redrawLife'])vm.runInContext(statements.declaration(name),context);
 return {context,log,screens,story,asked,get last(){return screens.at(-1)?.type;},open:(options={seoul:true,ep:'s1e02'})=>context.launchGame('drama',options),run:text=>vm.runInContext(text,context)};
}

test('2화 창: 문보다 먼저 기록을 맞추고, 저장 통로를 둔 다음 틀을 띄운다. 닫히면 통로를 치운다',async()=>{
 const f=room();await f.open();
 assert.deepEqual(f.log,['통로 만들기','놀이 기록','기록 맞추기','문 확인 drama 입구','문 열기 입구','말하기 통로','틀 drama/?ep=s1e02 통로 true']);
 assert.deepEqual(plain(f.screens.map(({title,type})=>[title,type])),[['dramaTitle2','world-game-loading'],['dramaTitle2','game']]);
 f.context.close();assert.equal(f.context.window.SYNKStoryHost,undefined);assert.equal(f.context.window.SYNKAtlasGame,undefined);
});
test('2화 창: 맞추는 사이 기록이 다시 서도 새 입구의 문으로 연다(뒤바꾸면 다시 세우며 문이 닫혀 2화가 학습 기록 없이 열린다)',async()=>{
 const f=room({rebuild:true});await f.open();assert.ok(f.log.indexOf('기록 맞추기')<f.log.indexOf('문 열기 새 입구'));assert.ok(!f.log.includes('문 열기 입구'));assert.deepEqual(plain(f.context.window.SYNKAtlasGame),{door:'새 입구'});
});
test('2화 창: 스위치가 닫혀 있으면 아무 일도 없고, 손님은 2화 로그인 판으로 간다',async()=>{
 const off=room({on:false});await off.open();assert.deepEqual([off.log,off.screens],[[],[]]);
 const guest=room({guest:true});await guest.open();assert.deepEqual([guest.log,guest.screens],[['2화 로그인'],[]]);
});
test('2화 창: 맞춰 보니 열 수 없으면 틀을 띄우지 않는다. 고를 것이 있으면 고르기 창, 아니면 닫고 내 길의 칸이 까닭을 보인다',async()=>{
 const choose=room({cell:{state:'wait',scene:null,reason:'고를것있음'},blocked:true});await choose.open();
 assert.equal(choose.last,'life-recovery');assert.equal(choose.context.life.recoveryShown,false,'이 기록에서 한 번 띄웠어도 다시 띄운다');assert.ok(choose.log.includes('놀이 기록 버림')&&choose.log.at(-1)==='칸 다시 그리기');assert.equal(choose.context.window.SYNKStoryHost,undefined);
 for(const cell of [{state:'wait',scene:null,reason:'읽지못함'},{state:'locked',scene:null,reason:null},null]){const f=room({cell});await f.open();assert.equal(f.context.worldPanel.open,false);assert.deepEqual(f.log.slice(-3),['놀이 기록 버림','닫기','칸 다시 그리기']);assert.ok(!f.log.some(line=>line.startsWith('문')||line.startsWith('틀')));}
 for(const state of ['continue','done']){const f=room({cell:{state,scene:state==='continue'?4:null,reason:null}});await f.open();assert.equal(f.last,'game',state);}
});
test('2화 창: 기록을 맞추는 사이 학생이 닫거나 계정이 바뀌면 뒤늦게 열리지 않는다',async()=>{
 const closed=room();closed.context.during=()=>closed.context.close();await closed.open();assert.equal(closed.last,'world-game-loading');assert.equal(closed.context.worldPanel.open,false);assert.ok(closed.log.includes('놀이 기록 버림'));
 const other=room();other.context.during=()=>{other.context.client.snapshot={accountId:'acc-b'};};await other.open();assert.ok(!other.screens.some(screen=>screen.type==='game'));assert.equal(other.context.window.SYNKStoryHost,undefined);
});
test('2화 창: 통로가 기록을 다시 세웠으면 홈과 학교는 창이 닫힌 뒤에 한 번 그린다. 세우지 않았으면 지금처럼이다',async()=>{
 const f=room();await f.open();f.run('lifeRedraw=true');f.log.length=0;f.context.close();assert.ok(!f.log.includes('튜터 다시 읽기'));await null;assert.deepEqual(f.log.filter(line=>line.endsWith('읽기')||line.endsWith('그리기')),['튜터 다시 읽기','홈 다시 그리기','홈 다시 그리기']);
 await f.open();f.log.length=0;f.context.close();await null;assert.deepEqual(f.log.filter(line=>line.endsWith('읽기')||line.endsWith('그리기')),['홈 다시 그리기']);
});
test('2화를 열다 막힌 판의 단추는 1화가 아니라 2화를 다시 연다. 1화와 다른 놀이의 길은 그대로다',async()=>{
 const stuck=room({play:'conflict'});await stuck.open();assert.equal(stuck.last,'world-game-conflict');
 stuck.context.account.prepareGame=async()=>({status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}});await stuck.run("launchAgain('drama')");assert.match(stuck.log.at(-1),/\?ep=s1e02/);
 const down=room({ready:{ok:false,code:'NETWORK_UNAVAILABLE'}});await down.open();assert.equal(down.last,'world-game-error');assert.match(down.screens.at(-1).html,/data-world-game="drama"/);assert.equal(down.context.window.SYNKStoryHost,undefined);
 const first=room();await first.open({seoul:true});assert.deepEqual(first.log,['놀이 기록','문 확인 drama 입구','문 열기 입구','말하기 통로','틀 drama/ 통로 false']);assert.equal(first.screens.at(-1).title,'dramaTitle');
 first.log.length=0;await first.run("launchAgain('runner')");assert.match(first.log.at(-1),/^틀 korean-runner\/ /);
 assert.match(shell,/await launchAgain\(recovery\.id\)/);assert.match(shell,/void launchAgain\(button\.dataset\.worldGame\)/);
});
test('2화를 여는 순간 놀이 기록과 생활 기록이 함께 갈려 있으면 생활 기록의 고르기 창 하나만 연다(고르면 앞 틀을 치우고 저장된 내 길로 간다). 놀이 판만 갈렸거나 1화면 지금처럼 놀이 기록을 묻는다',async()=>{
 const both=room({play:'conflict',blocked:true,cell:{state:'wait',scene:null,reason:'고를것있음'}});await both.open();assert.deepEqual(plain(both.screens.map(screen=>screen.type)),['world-game-loading','life-recovery']);assert.ok(both.log.includes('놀이 기록 버림'));
 const play=room({play:'conflict'});await play.open();assert.equal(play.last,'world-game-conflict');assert.ok(play.log.includes('기록 맞추기'));
 const first=room({play:'conflict',blocked:true});await first.open({seoul:true});assert.equal(first.last,'world-game-conflict');assert.ok(!first.log.includes('기록 맞추기'));
});
test('2화 도중 놀이 기록이 갈리면 생활 기록의 고르기 창이 먼저다: 그쪽에 고를 것이 없을 때만 놀이 기록을 묻는다',async()=>{
 for(const blocked of [true,false]){const f=room({blocked});let told;f.context.account.prepareGame=async({onStatus})=>{told=onStatus;return {status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}};};await f.open();told({play:{phase:'conflict'}});assert.equal(f.last,blocked?'life-recovery':'world-game-conflict');}
});
test('2화 도중 놀이 기록이 먼저 갈렸는데 생활 기록 초안이 보낼 목록에 있으면 생활 통로로 먼저 보내 보고, 그것도 갈리면 생활 기록의 고르기 창을, 아니면 놀이 판 고르기 창을 연다',async()=>{
 const playing=async(pending,torn)=>{
  const f=room(),seen={blocked:false,sent:0};let told;
  f.context.lifeBlocked=()=>seen.blocked;
  f.context.account.prepareGame=async({onStatus})=>{told=onStatus;return {status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}};};
  await f.open();assert.equal(f.last,'game');
  f.context.life.port={status:()=>({pending}),retry:async()=>{seen.sent++;if(torn){seen.blocked=true;throw Object.assign(Error('REVISION_CONFLICT'),{code:'REVISION_CONFLICT'});}}};
  told({play:{phase:'conflict'}});const first=f.last;await new Promise(resolve=>setImmediate(resolve));
  return {first,last:f.last,sent:seen.sent};
 };
 assert.deepEqual(await playing(1,true),{first:'game',last:'life-recovery',sent:1},'생활 기록도 갈리면 그 고르기 창 하나만 연다');
 assert.deepEqual(await playing(1,false),{first:'game',last:'world-game-conflict',sent:1},'보낸 뒤 생활 기록에 고를 것이 없으면 놀이 판을 묻는다');
 assert.deepEqual(await playing(0,true),{first:'world-game-conflict',last:'world-game-conflict',sent:0},'생활 기록 초안이 없으면 보내 보지 않고 놀이 판을 묻는다');
});
test('2화 도중 갈림: 갈림 표시가 다른 놀이의 갈림뿐이면(생활 기록 열쇠는 갈리지 않음) 생활 기록 창이 아니라 놀이 판의 고르기 창을 연다(그 창은 모든 갈림을 고를 수 있다)',async()=>{
 const f=room();let told;f.context.lifeBlocked=()=>true;f.context.lifeKeyBlocked=()=>false;
 f.context.account.prepareGame=async({onStatus})=>{told=onStatus;return {status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}};};
 await f.open();f.context.life.port={status:()=>({pending:0})};told({play:{phase:'conflict'}});assert.equal(f.last,'world-game-conflict');
});
test('2화를 열다 막힌 판에서 창을 닫지 않은 채 다른 놀이나 1화로 옮겨 가면, 그 뒤 드라마를 다시 열 때 2화가 아니라 1화다',async()=>{
 for(const [label,move] of [['다른 놀이',"launchGame('runner')"],['1화',"launchGame('drama',{seoul:true})"]]){
  const f=room({play:'conflict'});await f.open();assert.equal(f.last,'world-game-conflict');
  f.context.account.prepareGame=async()=>({status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}});
  await f.run(move);assert.equal(f.last,'game',label);assert.equal(f.context.worldPanel.open,true,'창은 닫히지 않았다');
  f.log.length=0;await f.run("launchAgain('drama')");assert.match(f.log.at(-1),/^틀 drama\/ /,label);
 }
});

/* ── 3화 창(장 261217-LIFE-seoul-drama-ep3-play) ── */
const THIRD={seoul:true,ep:'s1e03'};
test('3화 창: 2화와 같은 차례로 열되 3화의 통로와 기록, 이름, 주소를 쓴다. 닫히면 통로를 치운다',async()=>{
 const f=room();await f.open(THIRD);assert.deepEqual(f.log,['통로 만들기','놀이 기록','기록 맞추기','문 확인 drama 입구','문 열기 입구','말하기 통로','틀 drama/?ep=s1e03 통로 true']);
 assert.deepEqual(plain(f.asked),['s1e03',{ep:'s1e03'}]);assert.deepEqual(plain(f.screens.map(({title,type})=>[title,type])),[['dramaTitle3','world-game-loading'],['dramaTitle3','game']]);
 f.context.close();assert.equal(f.context.window.SYNKStoryHost,undefined);f.asked.length=0;await f.open();assert.deepEqual(plain(f.asked),['s1e02',{ep:'s1e02'}],'2화는 2화의 통로로 연다');
});
test('3화 창: 3화 스위치가 닫혀 있으면 아무 일도 없고 2화는 열린다. 손님에게는 로그인 판도 띄우지 않는다',async()=>{
 const off=room({on3:false});await off.open(THIRD);assert.deepEqual([off.log,off.screens],[[],[]]);await off.open();assert.equal(off.last,'game');
 const guest=room({guest:true});await guest.open(THIRD);assert.deepEqual([guest.log,guest.screens],[[],[]]);
});
test('3화 창: 맞춰 보니 열 수 없으면 틀을 띄우지 않고, 열다 막힌 판의 단추는 3화를 다시 연다',async()=>{
 for(const cell of [{state:'locked',scene:null,reason:null},{state:'wait',scene:null,reason:'읽지못함'},null]){const f=room({cell});await f.open(THIRD);assert.equal(f.context.worldPanel.open,false);assert.ok(!f.log.some(line=>line.startsWith('틀')));}
 const choose=room({cell:{state:'wait',scene:null,reason:'고를것있음'},blocked:true});await choose.open(THIRD);assert.equal(choose.last,'life-recovery');
 const stuck=room({play:'conflict'});await stuck.open(THIRD);assert.equal(stuck.last,'world-game-conflict');
 stuck.context.account.prepareGame=async()=>({status:()=>({play:{phase:'ready'}}),dispose(){},closeGame(){}});await stuck.run("launchAgain('drama')");assert.match(stuck.log.at(-1),/\?ep=s1e03/);
 stuck.context.close();await stuck.run("launchGame('drama',{seoul:true})");assert.match(stuck.log.at(-1),/^틀 drama\/ /,'1화로 옮겨 가면 3화 다시 열기가 남지 않는다');
});
test('스위치: 뒤 화를 열면 앞 화의 길도 열리고, 앞 화만 열면 뒤 화는 닫힌 채다. 저장 통로와 서울행 입구가 같은 스위치를 본다(4화와 5화는 장 261219-LIFE-seoul-drama-ep4-5-play)',()=>{
 const switches=(two,three,four=false,five=false,six=false,seven=false,eight=false)=>{
  const context=vm.createContext({location:{search:'',hostname:'synk.im'},ep2Open:()=>two,ep3Open:()=>three,ep4Open:()=>four,ep5Open:()=>five,ep6Open:()=>six,ep7Open:()=>seven,ep8Open:()=>eight});
  for(const name of ['ep8Asked','ep7Asked','ep6Asked','ep5Asked','ep4Asked','ep3Asked','ep2Asked','epOn'])vm.runInContext(statements.declaration(name),context);
  return plain(vm.runInContext("[ep2On(),ep3On(),ep4On(),ep5On(),...['s1e02','s1e03','s1e04','s1e05',undefined,'s1e09'].map(epOn),ep6On(),epOn('s1e06'),ep7On(),epOn('s1e07'),ep8On(),epOn('s1e08')]",context));
 };
 for(const [two,three,want] of [[false,false,[false,false]],[true,false,[true,false]],[false,true,[true,true]],[true,true,[true,true]]])assert.deepEqual(switches(two,three).slice(0,2),want);
 assert.deepEqual(switches(false,false,true,false),[true,true,true,false,true,true,true,false,true,true,false,false,false,false,false,false],'4화를 열면 2화와 3화 길도 열린다. 모르는 화 이름은 2화 스위치다');
 assert.deepEqual(switches(false,false,false,true),[true,true,true,true,true,true,true,true,true,true,false,false,false,false,false,false],'5화를 열면 앞 화가 모두 열린다');
 assert.deepEqual(switches(false,false,false,false,true),[...Array(12).fill(true),false,false,false,false],'6화를 열면 앞 화가 모두 열린다');
 assert.deepEqual(switches(false,false,false,false,false,true),[...Array(14).fill(true),false,false],'7화를 열면 앞 화가 모두 열린다');
 assert.deepEqual(switches(false,false,false,false,false,false,true),Array(16).fill(true),'8화를 열면 앞 화가 모두 열린다');
 assert.deepEqual(switches(true,true,false,false),[true,true,false,false,true,true,false,false,true,true,false,false,false,false,false,false],'3화까지만 열면 4화와 5화는 닫힌 채다');
 assert.deepEqual(switches(true,true,true,false),[true,true,true,false,true,true,true,false,true,true,false,false,false,false,false,false]);
 assert.match(shell,/ ep2:\{open:ep=>epOn\(ep\),get season1\(\)/);assert.match(shell,/createSeason1Host\(\{life,open:ep=>epOn\(ep\),/);
});

test('4화부터 8화까지의 창: 3화와 같은 길로 그 화의 통로와 제목, 주소로 열고, 그 화의 스위치가 닫혀 있으면 아무 일도 없다. 손님에게는 로그인 판도 띄우지 않는다',async()=>{
 for(const [ep,title] of [['s1e04','dramaTitle4'],['s1e05','dramaTitle5'],['s1e06','dramaTitle6'],['s1e07','dramaTitle7'],['s1e08','dramaTitle8']]){
  const f=room();await f.open({seoul:true,ep});
  assert.deepEqual(f.log,['통로 만들기','놀이 기록','기록 맞추기','문 확인 drama 입구','문 열기 입구','말하기 통로',`틀 drama/?ep=${ep} 통로 true`],ep);
  assert.deepEqual(plain(f.asked),[ep,{ep}],ep);assert.deepEqual(plain(f.screens.map(({title:shown,type})=>[shown,type])),[[title,'world-game-loading'],[title,'game']],ep);
  f.context.close();f.screens.length=0;await f.run("launchAgain('drama')");assert.match(f.log.at(-1),new RegExp(`\\?ep=${ep}`),`${ep}: 다시 열기도 그 화다`);
  const off=room({[`on${ep.slice(-1)}`]:false});await off.open({seoul:true,ep});assert.deepEqual([off.log,off.screens],[[],[]],ep);
  const guest=room({guest:true});await guest.open({seoul:true,ep});assert.deepEqual([guest.log,guest.screens],[[],[]],ep);
 }
 const unknown=room();await unknown.open({seoul:true,ep:'s1e09'});assert.ok(!unknown.log.some(line=>line.includes('?ep=s1e09')),'모르는 화는 그 화로 열지 않는다');
});

test('기록 고르기 창: 2화를 연 판에서는 영어와 몽골어 화면에 한국어가 섞이지 않고 긴 제목도 자르지 않는다. 한국어와 스위치가 닫힌 판은 지금 글 그대로다',()=>{
 const CONFLICT='다른 기기에서도 진도가 바뀌었어요. 사용할 진도를 골라 주세요.',REJECTED='계정에 저장했어요. 기록 2개는 저장하지 못해 이 기기에 남겨 뒀어요.';
 const open=(lang,{on=true,status}={})=>{let seen;const context=vm.createContext({life:{port:{status:()=>status}},ep2On:()=>on,currentLang:()=>lang,t:(key,vars)=>t(key,vars,lang),tMessage:text=>tMessage(text,lang),notice:(label,tone,title,body)=>`${title}|${body}|`,escape:String,show:(title,html,type)=>{seen={title,html,type};}});vm.runInContext(statements.declaration('showLifeRecovery'),context);context.showLifeRecovery();return seen;};
 const now={conflict:{phase:'conflict',rejected:0,message:CONFLICT},rejected:{phase:'synced',rejected:2,message:REJECTED}};
 for(const [name,status] of Object.entries(now)){
  for(const lang of ['en','mn']){const seen=open(lang,{status});assert.equal(seen.type,'life-recovery');assert.doesNotMatch(seen.title+seen.html,/[가-힣]/,`${name} ${lang}`);assert.match(seen.html,/class="dialog-note" data-ep2>/);
   const off=open(lang,{status,on:false});assert.ok(off.html.includes(`|${status.message}|`)&&!off.html.includes('data-ep2'),`${name} ${lang} 닫힌 판`);}
  for(const on of [true,false])assert.ok(open('ko',{status,on}).html.includes(`|${status.message}|`),name);
 }
 assert.match(fs.readFileSync(new URL('../app-shell.css',import.meta.url),'utf8'),/#world-panel\.life-recovery-panel:has\(\.dialog-note\[data-ep2\]\) \.panel-header h2\{white-space:normal/);
});

/* ── 저장 통로와 셸 ── */
test('저장 통로가 부르는 일: 고르기 창과 저장된 내 길은 2화 창이 떠 있을 때만 그 자리에서 연다',()=>{
 const log=[];let options;
 const context=vm.createContext({window:{},life:{},guestSeason1:{},seasonStorage:{},ep2On:()=>true,ep3On:()=>false,ep4On:()=>true,ep5On:()=>false,sendWorldAction:name=>log.push(name),createSeason1Host:value=>{options=value;return {};},
  chooseLife:()=>{log.push('고르기 창');return true;},close:()=>log.push('닫기'),seoul:{refreshRoad:()=>log.push('칸 다시 그리기'),savedRoad:()=>log.push('저장된 내 길')},restoreTutor:()=>log.push('튜터'),refreshLife:()=>log.push('홈')});
 for(const name of ['storyOpen','lifeRedraw','redrawLife','epOn','season1'])vm.runInContext(statements.declaration(name),context);
 assert.deepEqual([undefined,'s1e02','s1e03','s1e04','s1e05'].map(ep=>options.open(ep)),[true,true,false,true,false],'화 이름으로 그 화의 스위치를 본다');options.send('world_apply_submit');assert.deepEqual(log.splice(0),['world_apply_submit']);
 // 저장을 기다리는 사이 학생이 2화 창을 닫았다: 아무 창도 띄우지 않고 칸만 다시 그린다. 고를 것이 없다는 뜻이 아니므로 참으로 답해 내 길을 새로 열지 않게 한다
 assert.equal(options.choose(),true);options.toRoad();options.leave();assert.deepEqual(log.splice(0),['칸 다시 그리기']);
 context.window.SYNKStoryHost={};
 assert.equal(options.choose(),true);options.toRoad();assert.deepEqual(log.splice(0),['고르기 창','저장된 내 길','닫기'],'앞 서울행 틀부터 끝내고 2화 창을 닫는다');options.leave();assert.deepEqual(log.splice(0),['닫기']);
 options.rebuilt();assert.deepEqual(log,[],'알림을 받은 그 자리에서는 그리지 않는다');vm.runInContext('redrawLife();redrawLife()',context);assert.deepEqual(log,['튜터','홈']);
});
test('생활 기록 통로의 상태 알림: 셸은 홈과 내 길의 칸을 다시 그린 뒤 시즌 통로에 알려, 서버가 확인해 준 기록을 3화 셈 표시와 견주게 한다(season1.saw, 장 261217-LIFE-seoul-drama-ep3-play 저장 설계 검토)',()=>{
 const log=[];let options;
 const context=vm.createContext({createLifeSession:value=>{options=value;return {recoveryShown:true};},lifeProgressFor:()=>null,mountLifeLearning:()=>null,
  refreshLife:()=>log.push('홈'),home:{openPanel:()=>''},showLifeRecovery:()=>log.push('고르기 창'),seoul:{refreshRoad:()=>log.push('칸 다시 그리기')},season1:{saw:()=>log.push('셈 표시 견줌')}});
 vm.runInContext(statements.declaration('life'),context);
 for(const phase of ['saving','synced','conflict','offline'])options.onStatus({phase});
 assert.deepEqual(log,Array(4).fill(['홈','칸 다시 그리기','셈 표시 견줌']).flat(),'상태가 바뀔 때마다(8초를 넘겨 닿은 저장의 답도) 견준다');
});
// 고르기 창에서 한 번 이상 누른다. 고르기는 저장 통로(season1.resolve)로만 한다: 포트로 바로 고르면 고르지 않은 쪽에만 있던 시즌 1의 사실을 들지 못한다.
async function pick({on=true,open=true,seoul=true,answers=[null],status={phase:'synced',rejected:0},picking=()=>{},settling=()=>{}}={}){
 const log=[],buttons=[{disabled:false},{disabled:false}],port={resolve:async()=>log.push('포트로 바로 고름'),status:()=>status};
 const context=vm.createContext({document:{querySelectorAll:()=>buttons},panel:'life-recovery',home:{openPanel:()=>context.panel,toast:text=>log.push(`알림 ${text}`)},life:{port,epoch:3,remount:()=>(log.push('다시 세움'),true)},
  season1:{async resolve(choice){log.push(`고름 ${choice}`);assert.ok(buttons.every(button=>button.disabled),'고르는 동안 두 번 눌리지 않는다');picking(context);const error=answers.shift();if(error)throw error;},async settle(){log.push('채움');settling(context);}},
  ep2On:()=>on,seoul:seoul?{open,savedRoad:()=>log.push('저장된 내 길')}:null,restoreTutor:()=>log.push('튜터'),close:()=>log.push('닫기'),refreshLife:()=>log.push('홈'),showLifeRecovery:()=>log.push('고르기 창'),worldRequested:false,entryGate:null});
 vm.runInContext(statements.function('resolveLife'),context);
 return {log,buttons,press:async choice=>{await context.resolveLife({dataset:{choice}});return log.splice(0);}};
}
test('고른 뒤: 다시 세우고, 빠진 시즌 1 것을 채우고, 서울행 틀이 떠 있으면 저장된 내 길로 옮겨 간다. 스위치가 닫혀 있으면 옮기지 않는다',async()=>{
 const stay=['고름 local','다시 세움','채움','튜터','닫기','홈'];
 assert.deepEqual(await (await pick()).press('local'),['고름 local','다시 세움','채움','튜터','저장된 내 길','닫기','홈']);
 for(const options of [{on:false},{open:false},{seoul:false}])assert.deepEqual(await (await pick(options)).press('local'),stay,JSON.stringify(options));
});
test('고르다 끊기면 창을 그대로 두고 까닭을 알린 뒤 단추를 다시 살리고, 이어진 뒤 다시 고르면 저장된 내 길로 간다. 아직 갈려 있으면 다시 묻는다',async()=>{
 const cut=await pick({answers:[Error('인터넷이 끊겼어요.'),null]});
 assert.deepEqual(await cut.press('remote'),['고름 remote','알림 인터넷이 끊겼어요.'],'고른 척하고 닫지 않는다');assert.ok(cut.buttons.every(button=>!button.disabled));
 assert.deepEqual(await cut.press('remote'),['고름 remote','다시 세움','채움','튜터','저장된 내 길','닫기','홈']);
 for(const status of [{phase:'conflict',rejected:0},{phase:'synced',rejected:1}])assert.deepEqual(await (await pick({status})).press('local'),['고름 local','고르기 창'],JSON.stringify(status));
});
test('고르는 사이 창을 닫아도 고른 것이 적혔으면 기록은 다시 세우되 창은 건드리지 않고, 계정이 바뀌거나 적기 전의 오류면 화면을 건드리지 않는다',async()=>{
 const shut=context=>{context.panel='';},leave=context=>{context.life.epoch=4;};
 assert.deepEqual(await (await pick({picking:shut})).press('remote'),['고름 remote','다시 세움','채움','튜터','저장된 내 길','홈'],'옛 기록으로 다음 쓰기를 하지 않게 다시 세우고 서울행 틀은 저장된 내 길로 옮기되, 닫힌 창은 열거나 닫지 않는다');
 assert.deepEqual(await (await pick({picking:shut,open:false})).press('remote'),['고름 remote','다시 세움','채움','튜터','홈'],'서울행 틀이 없으면 옮기지 않는다');
 for(const [picking,answers] of [[shut,[Error('인터넷이 끊겼어요.')]],[leave,[null]],[leave,[Error('인터넷이 끊겼어요.')]]])assert.deepEqual(await (await pick({picking,answers})).press('remote'),['고름 remote']);
 assert.deepEqual(await (await pick({settling:leave})).press('remote'),['고름 remote','다시 세움','채움'],'채우는 사이 계정이 바뀌면 앞 계정의 내 길을 열지 않는다');
});
test('고른 값이 적힌 뒤 보내기만 끊기면(applied) 기록을 다시 세우고 까닭을 알린다. 그사이 새로 갈렸거나 받지 않은 기록이 생겼으면 다시 세우지 않는다',async()=>{
 const sent=()=>Object.assign(Error('인터넷이 끊겼어요.'),{applied:true});
 const cut=await pick({answers:[sent()]});
 assert.deepEqual(await cut.press('local'),['고름 local','다시 세움','채움','튜터','저장된 내 길','홈','알림 인터넷이 끊겼어요.']);assert.ok(cut.buttons.every(button=>!button.disabled));
 assert.deepEqual(await (await pick({answers:[sent()],picking:context=>{context.panel='';}})).press('local'),['고름 local','다시 세움','채움','튜터','저장된 내 길','홈'],'닫힌 창에는 알리지 않는다');
 assert.deepEqual(await (await pick({answers:[sent()],on:false})).press('local'),['고름 local','다시 세움','채움','튜터','홈','알림 인터넷이 끊겼어요.'],'스위치가 닫혀 있으면 옮기지 않는다');
 for(const status of [{phase:'conflict',rejected:0},{phase:'synced',rejected:1}])assert.deepEqual(await (await pick({answers:[sent()],status})).press('local'),['고름 local','알림 인터넷이 끊겼어요.'],JSON.stringify(status));
});
// 놀이 판의 고르기 창에서 누른다. 먼저 놀이 통로(session.resolve)로 고르고, 갈린 생활 기록 초안이 있어 호스트가 받지 않으면(PLAY_CHOICE_IN_WORLD)
// 생활 통로(season1.resolve, 모든 갈림)로 골라 생활 기록을 다시 세운다. 놀이 통로로 골랐으면 생활 통로를 한 번 다시 맞춘다.
// 늘 생활 기록을 세우기를 기다리고, 통로가 없거나 세우지 못했으면 계정으로 다시 잇는다. 놀이를 다시 열어도 되는 끝에서만 'launch'다.
// playing, retrying, rebuilding은 놀이 통로로 고르는 사이, 생활 통로를 다시 맞추는 사이, 기록을 다시 세우는 사이(채우기)에 부른다.
async function play({lifeDraft=true,status={phase:'synced',rejected:0},port:hasPort=true,mounted=true,answers=[null],sessionError=null,ensure=()=>{},reload=()=>{},picking=()=>{},playing=()=>{},retrying=()=>{},rebuilding=()=>{},seoul=false,on=true,active=true,owner,choosing=false}={}){
 const log=[],portOf=(accountId='acc-a')=>({accountId,status:()=>status,choosing:()=>choosing,retry:async()=>{log.push('생활 다시 맞춤');retrying(context);}});
 const context=vm.createContext({client:{snapshot:{accountId:'acc-a'}},t:key=>key,ep2On:()=>on,seoul:seoul?{open:true,savedRoad:()=>log.push('저장된 내 길')}:null,
  life:{port:hasPort?portOf():null,epoch:3,mounted,closed:false,remount:()=>(log.push('다시 세움'),true),ensure:async()=>{log.push('기다림');await ensure(context);},reload:async()=>{log.push('다시 잇기');await reload(context);}},
  season1:{async resolve(choice,options){log.push(`생활로 고름 ${choice}${options?.all?'':' (생활만)'}`);picking(context);const error=answers.shift();if(error)throw error;},async settle(){log.push('채움');rebuilding(context);}},
  restoreTutor:()=>log.push('튜터'),refreshLife:()=>log.push('홈'),chooseLife:()=>log.push('생활 고르기 창'),close:()=>log.push('닫기')});
 context.portOf=portOf;
 vm.runInContext(statements.function('resolvePlay'),context);vm.runInContext(statements.function('resolveLifeForPlay'),context);
 const session={async resolve(choice){log.push(`놀이로 고름 ${choice}`);playing(context);if(sessionError)throw sessionError;if(lifeDraft)throw Object.assign(Error('PLAY_CHOICE_IN_WORLD'),{code:'PLAY_CHOICE_IN_WORLD'});}};
 return {context,press:async choice=>{let error=null,value;try{value=await context.resolvePlay(session,choice,{...(owner?{owner}:{}),active:()=>typeof active==='function'?active(context):active});}catch(cause){error=cause;}return {log:log.splice(0),code:error?.code??null,message:error?.message??null,value};}};
}
const LIFE=['생활로 고름 local','다시 세움','채움','튜터','홈'];
test('놀이 판 고르기: 놀이 통로로 먼저 고르고, 갈린 생활 기록 초안 때문에 받지 않으면 생활 통로로 모든 갈림을 골라 생활 기록을 다시 세운 뒤 놀이를 다시 연다',async()=>{
 assert.deepEqual(await (await play()).press('local'),{log:['기다림','놀이로 고름 local',...LIFE],code:null,message:null,value:'launch'});
 assert.deepEqual(await (await play({lifeDraft:false})).press('remote'),{log:['기다림','놀이로 고름 remote','생활 다시 맞춤'],code:null,message:null,value:'launch'},'생활 기록 초안이 서버 기록에 이어지면 놀이만 고르고 생활 통로는 다시 맞춘다');
 assert.equal((await (await play({active:false})).press('local')).value,undefined,'창이 닫혔으면 놀이를 다시 열지 않는다');
 const failed=await (await play({sessionError:Object.assign(Error('끊김'),{code:'NETWORK'})})).press('local');
 assert.deepEqual([failed.log,failed.code],[['기다림','놀이로 고름 local'],'NETWORK'],'놀이 통로의 다른 오류는 그대로 알린다');
});
test('놀이 판 고르기: 통로가 없거나 생활 기록을 세우지 못했으면 계정으로 다시 잇는다. 끝내 못 열었는데 갈린 생활 기록 초안이 걸리면 인터넷 까닭으로 알린다',async()=>{
 const open=context=>{context.life.port=context.portOf();context.life.mounted=true;};
 assert.deepEqual((await (await play({port:false,ensure:open})).press('local')).log,['기다림','놀이로 고름 local',...LIFE]);
 assert.deepEqual((await (await play({port:false,reload:open})).press('local')).log,['기다림','다시 잇기','놀이로 고름 local',...LIFE],'기기 기록으로 떨어진 기록은 계정으로 다시 잇는다');
 assert.deepEqual((await (await play({mounted:false,reload:open})).press('local')).log,['기다림','다시 잇기','놀이로 고름 local',...LIFE],'통로는 있어도 세우지 못한 기록은 다시 잇는다');
 const refused=await (await play({port:false})).press('local');
 assert.deepEqual([refused.log,refused.code,refused.message],[['기다림','다시 잇기','놀이로 고름 local'],'NETWORK_UNAVAILABLE','msg.network']);
 assert.deepEqual(await (await play({port:false,lifeDraft:false})).press('remote'),{log:['기다림','다시 잇기','놀이로 고름 remote'],code:null,message:null,value:'launch'},'갈린 생활 기록 초안이 없으면 놀이 통로로 고른다');
});
test('놀이 판 고르기: 고르기 창을 띄운 계정이 아니거나, 기다리는 사이나 고르는 사이 계정이 바뀌면 고르지 않거나 다시 세우지 않는다',async()=>{
 const other=await (await play({port:false,ensure:context=>{context.client.snapshot={accountId:'acc-b'};context.life.port=context.portOf('acc-b');}})).press('local');
 assert.deepEqual([other.log,other.code],[['기다림'],'ACCOUNT_CHANGED']);
 const stale=await (await play({port:false,reload:context=>{context.life.port=context.portOf('acc-b');}})).press('local');
 assert.deepEqual([stale.log,stale.code],[['기다림','다시 잇기'],'ACCOUNT_CHANGED'],'다른 계정의 통로로는 고르지 않는다');
 const mine=await (await play({owner:'acc-z'})).press('local');
 assert.deepEqual([mine.log,mine.code],[['기다림'],'ACCOUNT_CHANGED'],'고르기 창은 그 놀이의 계정에서만 고른다');
 const during=await (await play({picking:context=>{context.client.snapshot={accountId:'acc-b'};}})).press('local');
 assert.deepEqual([during.log,during.code],[['기다림','놀이로 고름 local','생활로 고름 local'],'ACCOUNT_CHANGED'],'고르는 사이 계정이 바뀌면 다시 세우지 않는다');
});
test('놀이 판 고르기: 생활 통로로 고른 값이 적힌 뒤 끊기면(applied) 생활 기록을 다시 세운 뒤 까닭을 알리고, 적기 전 오류나 새 갈림, 받지 않은 기록이면 다시 세우지 않는다',async()=>{
 const sent=()=>Object.assign(Error('인터넷이 끊겼어요.'),{applied:true});
 const cut=await (await play({answers:[sent()],seoul:true})).press('local');
 assert.deepEqual([cut.log,cut.message],[['기다림','놀이로 고름 local',...LIFE,'저장된 내 길'],'인터넷이 끊겼어요.'],'서울행 틀이 떠 있으면 저장된 내 길로 옮긴다');
 assert.deepEqual((await (await play({answers:[Error('인터넷이 끊겼어요.')]})).press('local')).log,['기다림','놀이로 고름 local','생활로 고름 local'],'적기 전 오류는 고르기 전 그대로다');
 for(const status of [{phase:'conflict',rejected:0},{phase:'synced',rejected:1}])assert.deepEqual((await (await play({answers:[sent()],status})).press('local')).log,['기다림','놀이로 고름 local','생활로 고름 local'],JSON.stringify(status));
});
test('놀이 판 고르기: 생활 통로로 고른 뒤에도 생활 기록이 갈렸거나 받지 않은 기록이 남으면 다시 세우지 않고 생활 기록의 고르기 창으로 간다. 고르기 창이 이미 닫혔으면 다른 화면을 바꾸지 않는다',async()=>{
 for(const status of [{phase:'conflict',rejected:0},{phase:'synced',rejected:1}]){
  assert.deepEqual(await (await play({status})).press('local'),{log:['기다림','놀이로 고름 local','생활로 고름 local','생활 고르기 창'],code:null,message:null,value:undefined},JSON.stringify(status));
  assert.deepEqual((await (await play({status,active:false})).press('local')).log,['기다림','놀이로 고름 local','생활로 고름 local'],'늦게 온 답이 새로 연 화면을 바꾸지 않는다');
 }
});
test('놀이 판 고르기: 서울행 틀이 떠 있으면 생활 통로로 고른 뒤 저장된 내 길로 옮겨 가고 놀이를 다시 열지 않는다(스위치가 닫혀 있으면 놀이로 돌아간다). 고르는 사이 기록을 다시 세웠어도 같다',async()=>{
 const moved=await (await play({seoul:true})).press('local');
 assert.deepEqual([moved.log,moved.value],[['기다림','놀이로 고름 local',...LIFE,'저장된 내 길','닫기'],'road']);
 const off=await (await play({seoul:true,on:false})).press('local');
 assert.deepEqual([off.log,off.value],[['기다림','놀이로 고름 local',...LIFE],'launch']);
 const gone=await (await play({seoul:true,active:false})).press('local');
 assert.deepEqual([gone.log,gone.value],[['기다림','놀이로 고름 local',...LIFE,'저장된 내 길'],'road'],'고르기 창이 닫혔으면 다른 창을 닫지 않는다');
 const again=await (await play({seoul:true,picking:context=>{context.life.epoch=4;}})).press('local');
 assert.deepEqual([again.log,again.value],[['기다림','놀이로 고름 local','생활로 고름 local','저장된 내 길','닫기'],'road'],'고르는 사이 같은 계정의 기록을 다시 세웠으면 옛 서울행 틀 위에 놀이를 다시 열지 않는다');
 assert.equal((await (await play({picking:context=>{context.life.epoch=4;}})).press('local')).value,'launch');
});
test('놀이 판 고르기: 생활 통로가 앞서 고른 값을 아직 보내지 못했으면 놀이 통로를 거치지 않고 생활 통로로 다시 고른다',async()=>{
 const again=['기다림','생활로 고름 remote','다시 세움','채움','튜터','홈'];
 assert.deepEqual(await (await play({choosing:true})).press('remote'),{log:again,code:null,message:null,value:'launch'});
 assert.deepEqual((await (await play({choosing:true,lifeDraft:false})).press('remote')).log,again,'놀이 통로가 받을 고르기여도 그 통로는 앞서 고른 생활 기록의 쓰기를 모른다');
});
const away=context=>{context.client.snapshot={accountId:'acc-b'};};   // 그사이 다른 계정으로 로그인했다
test('놀이 판 고르기: 놀이 통로로 고르거나 생활 통로를 다시 맞추는 사이 계정이 바뀌면 ACCOUNT_CHANGED로 끝나고 놀이를 다시 열지 않는다',async()=>{
 const playing=await (await play({lifeDraft:false,playing:away})).press('remote');
 assert.deepEqual([playing.log,playing.code,playing.value],[['기다림','놀이로 고름 remote'],'ACCOUNT_CHANGED',undefined],'놀이 통로로 고르는 사이(생활 통로도 다시 맞추지 않는다)');
 const retrying=await (await play({lifeDraft:false,retrying:away})).press('remote');
 assert.deepEqual([retrying.log,retrying.code,retrying.value],[['기다림','놀이로 고름 remote','생활 다시 맞춤'],'ACCOUNT_CHANGED',undefined],'생활 통로를 다시 맞추는 사이');
});
test('놀이 판 고르기: 생활 통로로 고르는 사이나 기록을 다시 세우는 사이 계정이 바뀌면 ACCOUNT_CHANGED로 끝나고 놀이를 다시 열지 않는다',async()=>{
 const picked=await (await play({picking:away})).press('local');
 assert.deepEqual([picked.log,picked.code,picked.value],[['기다림','놀이로 고름 local','생활로 고름 local'],'ACCOUNT_CHANGED',undefined],'생활 통로로 고르는 사이(기록도 다시 세우지 않는다)');
 const rebuilt=await (await play({rebuilding:away})).press('local');
 assert.deepEqual([rebuilt.log,rebuilt.code,rebuilt.value],[['기다림','놀이로 고름 local',...LIFE],'ACCOUNT_CHANGED',undefined],'기록을 다시 세우는 사이');
});
test('계정이 바뀌면 든 것을 버린 다음 새 기록을 세우고, 기록이 서면 채우고 나서 내 길의 칸을 다시 그리게 한다',()=>{
 const drop='if(life.owner!==null&&life.owner!==(snap?.accountId||\'guest\'))season1.drop();\n life.sync();';
 assert.ok(statements.function('reconcileAccount').includes(drop));
 assert.match(shell,/onReady:\(\)=>\{restoreTutor\(\);refreshLife\(\);openReminderLink\(\);void season1\.settle\(\)\.catch\(\(\)=>\{\}\)\.then\(\(\)=>seoul\?\.refreshRoad\?\.\(\)\);\}/);
});

/* ── 로그인 표시 ── */
const MARK='synk.world.ep2.pending',MARKS=shell.slice(shell.indexOf("const EP2_PENDING="),shell.indexOf('// 로그인을 거쳐 돌아온 드라마 바로가기는 30분 남기되'));
function marks({href='https://synk.im/world/',on=true,stored=null,keep4Asked=false,now=1_000_000_000}={}){
 const map=new Map(stored===null?[]:[[MARK,String(stored)]]),url={now:href},context=vm.createContext({URL,location:{href},history:{state:null,replaceState:(state,title,next)=>{url.now=next;}},Date:{now:()=>context.clock},clock:now,readKeep4Mark,ep2On:()=>on,keep4Asked,
  DRAMA_PENDING:'synk.world.drama.pending',ME2_PENDING:'synk.world.me2.pending',keep4Mark:{clear:()=>map.set('내 4급 지움','1')},
  sessionStorage:{getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}});
 vm.runInContext(MARKS,context);return {context,map,url,mark:vm.runInContext('ep2Mark',context)};
}
test('로그인 표시: 30분 동안 남고, 다른 바로가기로 들어오면 지운다',()=>{
 const now=1_000_000_000,M=60_000;
 for(const [stored,kept] of [[now-M,true],[now-29*M,true],[now-31*M,false],['글자',false]]){const f=marks({stored});assert.equal(f.mark.pending(),kept,String(stored));assert.equal(f.map.has(MARK),kept);}
 assert.equal(marks().mark.pending(),false);
 for(const href of ['?drama=1','?cafe=1','?wardrobe=1','?exam=topik1','?me2=1'])assert.equal(marks({href:'https://synk.im/world/'+href,stored:now-M}).map.has(MARK),false,href);
 assert.equal(marks({keep4Asked:true,stored:now-M}).map.has(MARK),false,'「내 4급」 바로가기가 이긴다');
});
test('로그인 표시: 2화가 저장 통로를 못 찾았을 때의 링크(?seoul=road)도 같은 표시다. 스위치가 닫혀 있으면 주소를 건드리지 않는다',()=>{
 const on=marks({href:'https://synk.im/world/?seoul=road&lang=mn'});assert.deepEqual([on.mark.pending(),on.url.now],[true,'https://synk.im/world/?lang=mn']);
 const off=marks({href:'https://synk.im/world/?seoul=road',on:false});assert.deepEqual([off.map.size,off.url.now],[0,'https://synk.im/world/?seoul=road']);
});
test('로그인 표시: ?seoul=road로 들어오면 앞서 남은 다른 바로가기(드라마, 두 번째 나, 내 4급)를 거둔다. 거두지 않으면 그쪽이 이겨 저장된 내 길이 열리지 않는다',()=>{
 const g=marks({href:'https://synk.im/world/?seoul=road'});
 const stale=new Map([['synk.world.drama.pending','1'],['synk.world.me2.pending','1']]),url={now:''},context=vm.createContext({URL,location:{href:'https://synk.im/world/?seoul=road'},history:{state:null,replaceState:(state,title,next)=>{url.now=next;}},Date:{now:()=>1},readKeep4Mark,ep2On:()=>true,keep4Asked:false,
  DRAMA_PENDING:'synk.world.drama.pending',ME2_PENDING:'synk.world.me2.pending',keep4Mark:{clear:()=>stale.set('내 4급 지움','1')},sessionStorage:{getItem:key=>stale.get(key)??null,setItem:(key,value)=>stale.set(key,value),removeItem:key=>stale.delete(key)}});
 vm.runInContext(MARKS,context);
 assert.deepEqual([...stale.keys()].sort(),['synk.world.ep2.pending','내 4급 지움'].sort());assert.equal(g.map.has('내 4급 지움'),true);
});
test('2화 로그인 판: 표시를 남기고 앞서 남은 다른 바로가기를 거둔다. 로그인하지 않고 닫으면 표시도 거두고, 로그인 중이면 둔다',()=>{
 const run=({snapshot=null,pending=false,press=true}={})=>{
  const log=[],gone=[],listeners=[],context=vm.createContext({ep2Mark:{set:()=>log.push('표시'),clear:()=>log.push('표시 지움')},keep4Mark:{clear:()=>log.push('내 4급 지움')},DRAMA_PENDING:'d',ME2_PENDING:'m',sessionStorage:{removeItem:key=>gone.push(key)},
   signIn:(...args)=>log.push(args.slice(1).join('/')),seoulText:key=>key,client:{snapshot},accountActionPending:pending,worldPanel:{open:false,addEventListener:(type,fn)=>listeners.push(fn)}});
  for(const name of ['ep2Login','signInForEp2','gameAgain'])vm.runInContext(statements.declaration(name),context);
  vm.runInContext(shell.match(/^worldPanel\.addEventListener\('close',\(\)=>\{if\(worldPanel\.open\)return;gameAgain=null;.*$/m)[0],context);
  if(press)vm.runInContext("signInForEp2();gameAgain={seoul:true,ep:'s1e02'}",context);const opened=log.splice(0);
  context.worldPanel.open=true;listeners[0]();assert.deepEqual(log,[],'판이 바뀌어 다시 떠 있으면 그대로다');context.worldPanel.open=false;listeners[0]();
  return {opened,gone,log,again:vm.runInContext('gameAgain',context),login:vm.runInContext('ep2Login',context)};
 };
 const left=run();assert.deepEqual(left.opened,['표시','내 4급 지움','ep2Lead/ep2Back']);assert.deepEqual(left.gone,['d','m']);assert.deepEqual([left.log,left.again,left.login],[['표시 지움'],null,false]);
 assert.deepEqual(run({pending:true}).log,[],'로그인으로 쪽이 넘어가는 중이다');assert.deepEqual(run({snapshot:{accountId:'acc-a'}}).log,[]);
 assert.deepEqual(run({press:false}).log,[],'다른 판을 닫을 때는 표시를 건드리지 않는다');
 // 판의 「내 길로」는 입장 관문을 열지 않고(아래에 내 길이 떠 있다), 로그인이 실패해도 입장 복구 창으로 바꾸지 않는다
 assert.match(shell,/const fromEp2=ep2Login;close\(\);if\(worldRequested&&!fromEp2\)return entryGate\.start\(\);\}/);assert.match(shell,/const fromEp2=ep2Login;\n try\{await client\.signIn\(\);\}catch\(error\)\{if\(!fromEp2\)showEntryRecovery\(\);throw error;\}finally\{accountActionPending=false;if\(fromEp2&&!client\.snapshot&&!worldPanel\.open\)ep2Mark\.clear\(\);/);
});
