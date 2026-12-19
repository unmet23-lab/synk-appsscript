// 2화로 들어오는 길(장 261215-LIFE-seoul-drama-ep2-play 「1화를 마친 사실」, 「로그인하고 돌아온 학생」, 「저장된 내 길로 옮겨 가기」).
// 서울행 입구(seoul-entry.mjs), 저장 통로(season1-host.mjs), 생활 기록과 계정 통로(season1-fixture.mjs)는 진짜이고, 계정 서버와 틀(iframe)과 홈 패널만 흉내다.
// 3화(장 261217-LIFE-seoul-drama-ep3-play)의 칸과 창은 맨 끝에서 본다.
// 판별 표와 물음 표의 셈은 tests/seoul-arrival.test.mjs가, 저장 통로 혼자의 일은 season1-host.test.mjs와 season1-windows.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {accountServer,openWindow,memory,seed,split,student,follow} from './season1-fixture.mjs';

/* ── 흉내: 요소, 틀, 홈 패널 ── */
class El{
 constructor(tag){this.tag=tag;this.open=false;this.inert=false;this.isConnected=false;this.style={};this.on=new Map();this.names=new Set();this.classList={add:(...n)=>n.forEach(x=>this.names.add(x)),remove:(...n)=>n.forEach(x=>this.names.delete(x))};}
 addEventListener(type,fn){if(!this.on.has(type))this.on.set(type,new Set());this.on.get(type).add(fn);}
 removeEventListener(type,fn){this.on.get(type)?.delete(fn);}
 emit(type){for(const fn of [...this.on.get(type)??[]])fn({preventDefault(){}});}
 setAttribute(){}append(){}
 remove(){this.isConnected=false;}
 show(){this.open=true;}
 showModal(){if(this.open&&!this.modal)throw Error('이미 열려 있다');this.open=true;this.modal=true;}
 close(){if(!this.open)return;this.open=this.modal=false;setImmediate(()=>this.emit('close'));}
}
const define=(name,value)=>Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
define('localStorage',memory());define('sessionStorage',memory());define('window',globalThis);
define('location',{search:'',hostname:'synk.im',pathname:'/world/',reload(){}});
define('document',{body:new El('body'),createElement:tag=>new El(tag),querySelector:()=>null});
const {createSeoulEntry,GUEST_ARRIVAL_KEY,seoulText}=await import('../seoul-entry.mjs');
const {GUEST_SEASON1_KEY}=await import('../season1-store.mjs');

const WRAP={id:'s1e01.wrap',at:2000,lines:6},BOOTH={id:'booth',at:1000};
// 지원서를 내고 3번 장면에서 멈춘 학생의 시즌 1 칸
const GOING={team:'noctin',addr:'선배',epOpen:{s1e02:3000},run:{ep:'s1e02',day:3,dream:'idol',again:false,at:5000}};
const IS=(state,scene=null)=>({state,scene,reason:null}),WAIT=reason=>({state:'wait',scene:null,reason});
const copy=value=>JSON.parse(JSON.stringify(value));

/**
 * 탭 하나. 셸(app-shell.mjs)이 서울행 입구를 세우는 모양 그대로다. 로그인은 쪽을 새로 열므로 같은 storage로 탭을 다시 여는 것이 「로그인하고 돌아왔다」다.
 *   frames   띄운 서울행 틀마다 {dialog, starts(틀이 받은 시작), refreshed(다시 그리라는 알림 수)}. hold가 참이면 틀이 준비되지 않는다
 *   asked    홈 패널에 띄운 판 {title, html}     gates   run()이 돌아와 입장 관문을 열 수 있게 된 횟수     closed   내 길이 다 닫힌 횟수
 */
async function tab(t,{server=accountServer(),storage=memory(),owner='acc-a',on=true,search='',mark=false,tutor=false,hold=false}={}){
 t.mock.timers.reset();t.mock.timers.enable({apis:['setTimeout']});
 storage.setItem('synk.world.lang','ko');define('localStorage',storage);define('sessionStorage',memory());location.search=search;delete globalThis.SYNKSeoulHost;
 const win=await openWindow({server,storage,owner,on});t.after(()=>win.close());
 const panel=new El('dialog'),tabbed={win,server,storage,panel,frames:[],asked:[],toasts:[],launched:[],gates:0,closed:0,marked:mark,hold,launch:null,
  get host(){return globalThis.SYNKSeoulHost;},get frame(){return tabbed.frames.at(-1);},get start(){return tabbed.frame?.starts[0];},
  saved:()=>server.record('acc-a'),copies:()=>[storage.getItem(GUEST_ARRIVAL_KEY),storage.getItem(GUEST_SEASON1_KEY)],
  async turn(n=12){for(let i=0;i<n;i++){await new Promise(resolve=>setImmediate(resolve));t.mock.timers.tick(0);}},
  // 링크로 들어와 타이틀을 누른 데까지. 답하거나 떠나기 전까지 run은 돌아오지 않는다
  async enter(){tabbed.rearmed=entry.beforeTitle();await tabbed.turn();tabbed.tapped=entry.tap();tabbed.run=follow(entry.run().then(how=>{tabbed.gates++;return how;}));await tabbed.turn();return tabbed;},
  async answer(choice){if(choice==='later')panel.close();else entry.moveChoice(choice);await tabbed.turn();},
  async leave(){tabbed.host.leave();await tabbed.turn();},
 };
 define('document',{body:Object.assign(new El('body'),{append(dialog){
  dialog.isConnected=true;if(dialog.id!=='seoul-layer')return;
  const frame={dialog,starts:[],refreshed:0};tabbed.frames.push(frame);
  setImmediate(()=>{if(dialog.isConnected&&!tabbed.hold)globalThis.SYNKSeoulHost?.ready({setLang(){},unlock(){},begin(){},wake(){},start:o=>frame.starts.push({arrival:null,...copy(o??{})}),refresh(){frame.refreshed++;}});});
 }}),createElement:tag=>new El(tag),querySelector:sel=>sel==='#world-panel'?panel:sel==='#panel-content .game-frame'?tabbed.gameFrame??null:null});
 const entry=tabbed.entry=createSeoulEntry({
  dramaPending:()=>false,restored:Promise.resolve({}),life:win.life,client:()=>({snapshot:owner==='guest'?null:{accountId:owner},generation:1}),
  home:{tutor:()=>({tutor:tutor||!!win.life.progress?.selectedTutor?.()}),toast:text=>tabbed.toasts.push(text),state:{reduced:true}},worldUrl:path=>path,
  launchGame:async(id,options)=>{tabbed.launched.push([id,options]);await tabbed.launch?.();},
  show(title,html){panel.open=true;tabbed.asked.push({title,html});},close(){panel.close();},selectLanguage(){},tutorStatus:()=>({blocked:false}),native:()=>false,
  ep2:{open:ep=>typeof win.on==='function'?win.on(ep):win.on,season1:win.season,guest:win.guest,mark:{pending:()=>tabbed.marked,clear:()=>{tabbed.marked=false;}},login:()=>tabbed.launched.push('login'),choose:()=>{tabbed.launched.push('choose');return tabbed.choice??true;},closed:()=>{tabbed.closed++;}},
 });
 return tabbed;
}
/** 이 기기에서 로그인 없이 하던 학생. stage와 장면을 over로 바꾼다. 2화가 나오기 전에 한 학생은 1화 마침이 서울행 사본에만 있고, 그 뒤의 학생은 따로 적은 것(noted)도 있다 */
const guestOf=(storage,over={},noted=false)=>{storage.setItem(GUEST_ARRIVAL_KEY,JSON.stringify({version:1,...student({name:'손님이름',...over})}));if(noted)storage.setItem(GUEST_SEASON1_KEY,JSON.stringify({version:1,ep1DoneAt:2000}));return storage;};
const accountOf=(over={},season=null)=>seed(accountServer(),{name:'계정이름',...over},season);

/* ── 스위치 ── */
test('스위치가 닫혀 있으면 다리에 2화가 없고, 로그인 표시가 남아 있어도 들어오는 길이 지금과 같다',async t=>{
 const page=await (await tab(t,{on:false,mark:true,server:accountOf({stage:'left',scenes:[BOOTH,WRAP]})})).enter();
 assert.deepEqual([page.frames.length,page.start.at,page.start.arrival,page.start.held.name],[1,'title',null,'계정이름'],'첫 장면부터다');
 assert.equal(page.host.ep2,undefined);page.entry.refreshRoad();assert.equal(page.frame.refreshed,0);
 assert.deepEqual(await page.host.openEpisode({ep:'s1e02'}),{status:'closed'});assert.deepEqual(page.launched,[],'2화 이름이 와도 게임을 열지 않는다');
 await page.leave();assert.deepEqual([page.run.value,page.gates,page.frames.length],['done',1,1]);
});

/* ── 내 길이 묻는 2화 칸 ── */
test('내 길의 2화 칸은 저장 통로의 값을 그대로 낸다: 저장하지 않는 판과 다시 보기는 「저장된 내 길에서 이어 보기」다',async t=>{
 const done={epOpen:{s1e02:3000},epDone:{s1e02:4000}},cellOf=async(options,season=null,over={})=>{const page=await (await tab(t,{server:accountOf({scenes:[BOOTH,WRAP],...over},season),...options})).enter();return page.host.ep2.cell();};
 assert.deepEqual(await cellOf({search:'?seoul=1'},null,{scenes:[BOOTH]}),IS('locked'));
 assert.deepEqual(await cellOf({search:'?seoul=1'}),IS('start'));
 assert.deepEqual(await cellOf({search:'?seoul=1'},GOING),IS('continue',3));
 assert.deepEqual(await cellOf({search:'?seoul=1'},done),IS('done'));
 // 링크로 그냥 들어온 판(저장하지 않음)과 끝낸 기록을 처음부터 다시 보는 판(?seoul=1)은 하던 판이나 2화 끝보다 앞선다
 for(const season of [null,GOING,done])for(const options of [{},{search:'?seoul=1'}])assert.deepEqual(await cellOf(options,season,{stage:'left'}),IS('saved'),JSON.stringify([season,options]));
 const guest=async over=>{const page=await (await tab(t,{owner:'guest',storage:guestOf(memory(),over),search:'?seoul=1'})).enter();return page.host.ep2.cell();};
 assert.deepEqual(await guest({scenes:[BOOTH]}),IS('locked'));
});

test('창을 오가며 같은 학생의 기록을 다시 읽는 동안 2화 칸은 직전 값 그대로이고, 갈리거나 못 읽으면 까닭을 낸다',async t=>{
 const page=await (await tab(t,{server:accountOf({scenes:[BOOTH,WRAP]}),search:'?seoul=1'})).enter(),{win}=page;
 assert.deepEqual(page.host.ep2.cell(),IS('start'));
 const go=page.server.hold();win.signNow({generation:2});assert.deepEqual(win.season.cell(),WAIT('불러오는중'));
 assert.deepEqual(page.host.ep2.cell(),IS('start'),'단추가 사라졌다 돌아오지 않는다');go();await win.life.ready;
 await split(win);assert.deepEqual(page.host.ep2.cell(),WAIT('고를것있음'));
 // 아직 칸을 그린 적이 없는 틀에는 직전 값이 없으니 불러오는 중을 그대로 보인다
 const fresh=await (await tab(t,{server:accountOf({scenes:[BOOTH,WRAP]}),search:'?seoul=1'})).enter(),release=fresh.server.hold();fresh.win.signNow({generation:2});
 assert.deepEqual(fresh.host.ep2.cell(),WAIT('불러오는중'));release();await fresh.win.life.ready;assert.deepEqual(fresh.host.ep2.cell(),IS('start'));
 // 앞 틀이나 앞 학생의 직전 값은 쓰지 않는다: 저장된 내 길로 옮겨 온 새 틀이 「저장된 내 길에서 이어 보기」를 다시 보이면 제자리를 돈다
 const moved=await (await tab(t,{server:accountOf({stage:'left',scenes:[BOOTH,WRAP]})})).enter();assert.deepEqual(moved.host.ep2.cell(),IS('saved'));
 moved.host.ep2.saved();await moved.turn();const open=moved.server.hold();moved.win.signNow({generation:2});assert.deepEqual([moved.frames.length,moved.host.ep2.cell()],[2,WAIT('불러오는중')]);open();await moved.win.life.ready;assert.deepEqual(moved.host.ep2.cell(),IS('start'));
});

test('기록의 상태가 바뀌면 떠 있는 틀에만 다시 그리라고 알린다: 타이틀 아래의 틀과 끝난 틀에는 알리지 않는다',async t=>{
 const page=await tab(t,{server:accountOf({stage:'left',scenes:[WRAP]})});page.entry.refreshRoad();
 page.entry.beforeTitle();await page.turn();page.entry.refreshRoad();assert.equal(page.frame.refreshed,0);
 page.entry.tap();page.run=follow(page.entry.run());await page.turn();page.entry.refreshRoad();assert.equal(page.frame.refreshed,1);
 page.host.ep2.saved();page.entry.refreshRoad();assert.equal(page.frame.refreshed,1);
});

/* ── 1화를 마친 사실 ── */
// 1화 끝 화면(오늘 기록)이 나온 틀. 부모 창이 이 틀을 엿보고 안다(seoul-watch.mjs)
const wrapFrame=()=>{const row={querySelector:sel=>sel.includes('tick')?{}:{textContent:'3줄 중 2줄을 말했어요'}};return {addEventListener(){},removeEventListener(){},contentWindow:{MutationObserver:class{observe(){}disconnect(){}}},
 contentDocument:{readyState:'complete',location:{href:'drama/'},documentElement:{},getElementById:()=>({textContent:'EP.01 · Today'}),querySelector:()=>null,querySelectorAll:sel=>sel.startsWith('.wrap')?[row,row,row]:[]}};};
async function finishEp1(page){
 const scenes=[];let atWrap=null;page.launch=()=>{page.panel.open=true;page.gameFrame=wrapFrame();};
 const told=follow(page.host.openEpisode({onScene:scene=>{scenes.push(scene.id);if(scene.id==='s1e01.wrap')atWrap=page.host.ep2.cell().state;}}));await page.turn();page.panel.close();await page.turn();
 page.gameFrame=null;assert.equal(told.value.status,'wrap');assert.ok(scenes.includes('s1e01.wrap'));assert.notEqual(atWrap,'locked','틀에 알리기 전에 부모 창이 먼저 적는다');
}
test('1화를 마친 사실은 틀이 저장하지 않아도 부모 창이 적는다: 저장하지 않는 판, 튜터만 고른 계정, 꿈만 고르고 닫았던 계정',async t=>{
 // 저장하지 않는 판(서울행을 끝낸 학생이 링크로 다시 왔다): 학생증은 그대로이고 1화 마침 하나만 적힌다
 const keep=await (await tab(t,{server:accountOf({stage:'left',scenes:[BOOTH]})})).enter();
 assert.deepEqual(keep.host.ep2.cell(),IS('locked'));keep.host.save({stage:'card',name:'이번이름',issuedAt:9000});await finishEp1(keep);
 assert.deepEqual(keep.host.ep2.cell(),IS('saved'));assert.equal(keep.win.progress.arrival().name,'계정이름');
 assert.equal(await keep.host.ep2.saved(),true);await keep.turn();assert.deepEqual(keep.host.ep2.cell(),IS('start'),'저장된 내 길에서 2화를 시작한다');
 // 튜터만 고르고 서울행 기록이 없던 계정, 튜터를 고르고 꿈만 고른 채 닫았던 계정: 이번 판이 학생증부터 저장되고 같은 내 길에서 바로 시작한다
 for(const stage of [null,'prologue','dream']){
  const server=accountServer();server.put('acc-a',now=>({...now,tutor:{version:1,selected:'mongle'},...(stage?{arrival:{version:1,stage,dream:'actor'}}:{})}));
  const page=await (await tab(t,{server})).enter();assert.equal(page.win.progress.selectedTutor(),'mongle');assert.equal(page.start.at,'title');
  page.host.save({stage:'dream',dream:'idol'});page.host.save({name:'새학생',stage:'card',issuedAt:9000});await finishEp1(page);
  assert.deepEqual(page.host.ep2.cell(),IS('start'),String(stage));assert.equal(page.win.progress.arrival().name,'새학생');
 }
});
test('손님이 1화를 마친 뒤 링크로 다시 와 새 학생증을 받아도 그 사실이 남고, 로그인하면 2화가 열린다',async t=>{
 const storage=memory(),first=await (await tab(t,{owner:'guest',storage})).enter();
 first.host.save({stage:'dream',dream:'idol'});first.host.save({stage:'card',name:'손님이름',issuedAt:3000,scenes:[BOOTH]});
 assert.deepEqual(first.host.ep2.cell(),IS('locked'));await finishEp1(first);assert.deepEqual(first.host.ep2.cell(),IS('login'));await first.leave();
 const again=await (await tab(t,{owner:'guest',storage})).enter();assert.equal(again.start.at,'title');assert.equal(again.start.arrival,null);
 again.host.save({stage:'dream',dream:'actor'});again.host.save({stage:'card',name:'새손님',issuedAt:8000,scenes:[BOOTH]});
 assert.equal(JSON.parse(storage.getItem(GUEST_ARRIVAL_KEY)).scenes.length,1,'새 학생증이 앞 사본을 대신했다');assert.deepEqual(again.host.ep2.cell(),IS('login'));await again.leave();
 const back=await (await tab(t,{storage,mark:true})).enter();assert.equal(back.asked.length,1);await back.answer('yes');
 assert.deepEqual([back.start.at,back.start.arrival.name],['road','새손님']);assert.deepEqual(back.host.ep2.cell(),IS('start'));assert.deepEqual(back.copies(),[null,null]);
 // 2화가 나오기 전에 1화를 마친 학생은 그 사실이 앞 학생증에만 있다. 새 학생증이 그것을 비우기 전에 따로 적는다
 const old=await (await tab(t,{owner:'guest',storage:guestOf(memory())})).enter();assert.equal(old.copies()[1],null);
 old.host.save({stage:'dream',dream:'actor'});old.host.save({stage:'card',name:'새손님',issuedAt:8000,scenes:[BOOTH]});
 assert.equal(JSON.parse(old.copies()[0]).scenes.length,1);assert.deepEqual(old.host.ep2.cell(),IS('login'));
});

/* ── 물음 표 네 줄 ── */
test('물음 표: 계정에 서울행 기록이 없거나 학생증 전에 멈췄으면, 손님의 학생증과 1화 마침을 함께 묻고 옮긴다',async t=>{
 for(const account of [null,{stage:'dream',dream:'actor',scenes:[]}])for(const noted of [false,true]){
  const page=await (await tab(t,{server:account?accountOf(account):accountServer(),storage:guestOf(memory(),{},noted)})).enter();
  assert.deepEqual([page.tapped,page.asked.length,page.asked[0].title],[false,1,seoulText('moveTitle')]);assert.ok(page.asked[0].html.includes('손님이름'));
  assert.ok(page.copies()[0],'답하기 전에는 손님 사본이 그대로다');await page.answer('yes');
  assert.deepEqual([page.win.progress.arrival().name,page.win.progress.arrival().stage,page.win.progress.season1().ep1DoneAt],['손님이름','card',2000]);
  assert.deepEqual(page.copies(),[null,null],'옮긴 뒤에는 이 기기 사본이 없다');assert.deepEqual([page.start.at,page.start.arrival.name],['road','손님이름']);assert.deepEqual(page.host.ep2.cell(),IS('start'));
  await page.win.port.flush();assert.deepEqual([page.saved().arrival.name,page.saved().season1.ep1DoneAt],['손님이름',2000],'계정 서버에 닿는다');
 }
});
test('물음 표: 계정에 학생증이 있고 1화 전이면 1화를 마친 사실만 묻고, 학생증은 계정에 있던 것 그대로다',async t=>{
 for(const stage of ['card','left']){
  const page=await (await tab(t,{server:accountOf({stage,scenes:[BOOTH]}),storage:guestOf(memory())})).enter(),before=copy(page.win.progress.arrival());
  assert.equal(page.asked.length,1);for(const key of ['dramaTitle2','ep2Lead','trialMoreEp2','moveEp1Title','moveEp1Lead'])assert.doesNotMatch(seoulText(key,'mn'),/\d-р/,key);assert.equal(page.asked[0].title,seoulText('moveEp1Title'));assert.ok(page.asked[0].html.includes(seoulText('moveEp1Lead'))&&page.asked[0].html.includes(seoulText('moveEp1Body')));assert.ok(!page.asked[0].html.includes('손님이름'));
  await page.answer('yes');
  const {scenes,...now}=page.win.progress.arrival(),{scenes:was,...same}=before;assert.deepEqual(now,same,'학생증과 이름, 꿈, 날짜가 그대로다');assert.deepEqual([was.length,scenes.at(-1).id],[1,'s1e01.wrap']);
  assert.equal(page.win.progress.season1().ep1DoneAt,2000);assert.deepEqual(page.copies(),[null,null]);
  // 서울행을 끝낸 학생은 지금처럼 관문으로, 아니면 내 길로 간다
  if(stage==='left')assert.deepEqual([page.run.value,page.gates],['skipped',1]);else assert.equal(page.start.at,'road');
 }
});
test('물음 표: 그 밖에는 묻지 않고 손님 기록을 지우며 계정은 그대로다',async t=>{
 for(const [account,guest] of [[{scenes:[BOOTH,WRAP]},{}],[{scenes:[BOOTH]},{scenes:[BOOTH]}],[{stage:'dream',scenes:[]},{stage:'dream',scenes:[]}]]){
  const page=await tab(t,{server:accountOf(account),storage:guestOf(memory(),guest,!guest.scenes)}),before=copy(page.win.progress.arrival());await page.enter();
  assert.deepEqual([page.asked.length,page.copies()],[0,[null,null]]);assert.deepEqual(page.win.progress.arrival(),before);
 }
});
test('저장하지 않겠다고 하면 계정에 아무것도 들어가지 않고 손님 기록과 로그인 표시를 지운다. 닫으면 그대로 두고 다음에 다시 묻는다',async t=>{
 for(const account of [null,{stage:'card',scenes:[BOOTH]}]){
  const server=account?accountOf(account):accountServer(),storage=guestOf(memory(),{},true),before=server.record('acc-a');
  const first=await (await tab(t,{server,storage,mark:true})).enter();await first.answer('later');
  assert.deepEqual([first.run.value,first.marked],['later',true]);assert.ok(storage.getItem(GUEST_ARRIVAL_KEY));assert.equal(first.frame.dialog.isConnected,false,'입구를 치우고 물러난다');
  const next=await (await tab(t,{server,storage,mark:true})).enter();assert.equal(next.asked.length,1,'다시 묻는다');await next.answer('no');
  assert.deepEqual([next.copies(),next.marked,next.start.at],[[null,null],false,account?'road':'title']);
  await next.win.port.flush().catch(()=>{});assert.deepEqual(server.record('acc-a'),before);assert.equal(next.win.progress.season1().ep1DoneAt,null);
 }
 // 답한 뒤 틀이 준비되지 않아도 로그인 표시는 남지 않는다
 const stuck=await (await tab(t,{storage:guestOf(memory()),mark:true,hold:true})).enter();await stuck.answer('no');t.mock.timers.tick(60000);await stuck.turn();assert.deepEqual([stuck.run.value,stuck.marked],['failed',false]);
});
test('이 기기에 저장하지 못하면 손님 기록이 남고 다음에 다시 묻는다. 기록이 갈려 있을 때도 같다',async t=>{
 for(const account of [null,{stage:'card',scenes:[BOOTH]}]){
  const server=account?accountOf(account):accountServer(),storage=guestOf(memory()),page=await (await tab(t,{server,storage,mark:true})).enter(),copies=page.copies();
  storage.full=true;await page.answer('yes');storage.full=false;
  assert.deepEqual([page.run.value,page.copies(),page.toasts.length,page.marked],['later',copies,1,true]);assert.equal(page.win.progress.season1().ep1DoneAt,null,'메모리에만 남은 값도 없다');
  const next=await (await tab(t,{server,storage,mark:true})).enter();assert.equal(next.asked.length,1);await next.answer('yes');
  assert.deepEqual([next.copies(),next.start.at],[[null,null],'road']);assert.deepEqual(next.host.ep2.cell(),IS('start'));
 }
 const page=await (await tab(t,{server:accountOf({scenes:[BOOTH]}),storage:guestOf(memory())})).enter();await split(page.win);await page.answer('yes');assert.equal(page.run.value,'later');assert.ok(page.copies()[0]);
});

/* ── 2화 칸에서 로그인하고 돌아온 탭 ── */
test('2화 칸에서 로그인하고 돌아오면 첫 장면 대신 저장된 내 길이고, 표시는 한 번 쓰면 지워진다',async t=>{
 // 묻지 않은 때: 계정에 이미 1화 마침이 있다. 서울행을 끝낸 학생증이어도 관문이 아니라 내 길이다
 for(const stage of ['card','left']){
  const page=await (await tab(t,{server:accountOf({stage,scenes:[BOOTH,WRAP]},GOING),mark:true})).enter();
  assert.deepEqual([page.asked.length,page.rearmed,page.start.at,page.start.arrival.name,page.marked],[0,false,'road','계정이름',false],stage);assert.deepEqual(page.host.ep2.cell(),IS('continue',3),'저장하는 판이다');
  assert.equal(page.gates,0);await page.leave();assert.deepEqual([page.run.value,page.gates,page.win.progress.arrival().stage],['done',1,stage]);
 }
 // 물은 뒤: 서울행을 끝낸 손님의 학생증(left)을 옮겼어도 관문으로 가지 않고 내 길이다. 1화 마침만 옮긴 때도 같다
 for(const server of [accountServer(),accountOf({stage:'left',scenes:[BOOTH]})]){
  const page=await (await tab(t,{server,storage:guestOf(memory(),{stage:'left'}),mark:true})).enter();await page.answer('yes');
  assert.deepEqual([page.start.at,page.marked,page.gates],['road',false,0]);assert.deepEqual(page.host.ep2.cell(),IS('start'));
 }
 // 계정에 1화 마침이 없으면 첫 장면부터이고(표시는 여기서 끝난다), 손님으로 돌아왔으면 표시를 둔다
 const none=await (await tab(t,{server:accountOf({stage:'left',scenes:[BOOTH]}),mark:true})).enter();assert.deepEqual([none.start.at,none.marked],['title',false]);
 const guest=await (await tab(t,{owner:'guest',storage:guestOf(memory()),mark:true})).enter();assert.deepEqual([guest.start.at,guest.marked],['title',true]);
});
test('표시가 없는 로그인은 지금 길 그대로다: 링크로 들어온 계정은 첫 장면부터다',async t=>{
 const page=await (await tab(t,{server:accountOf({stage:'left',scenes:[BOOTH,WRAP]})})).enter();assert.deepEqual([page.start.at,page.start.arrival],['title',null]);assert.deepEqual(page.host.ep2.cell(),IS('saved'));
});

/* ── 저장된 내 길로 옮겨 가기 ── */
test('저장하지 않는 판에서 저장된 내 길로 옮겨 간다: 앞 틀을 치운 뒤 한 번만 열리고, 관문은 그것이 닫힌 뒤 한 번만 열린다',async t=>{
 const page=await (await tab(t,{server:accountOf({stage:'left',scenes:[BOOTH,WRAP]},GOING)})).enter(),[old]=page.frames,host=page.host;
 host.save({stage:'card',name:'이번이름',issuedAt:9000});
 assert.equal(host.ep2.saved(),true);host.ep2.saved();assert.equal(page.gates,0);await page.turn();
 assert.deepEqual([page.frames.length,old.dialog.isConnected,old.dialog.open,page.frame.dialog.open,page.gates,page.closed],[2,false,false,true,0,0],'두 번 눌러도 새 내 길은 하나다');
 assert.deepEqual([page.start.at,page.start.arrival.name,page.start.arrival.stage],['road','계정이름','left']);assert.deepEqual(page.host.ep2.cell(),IS('continue',3),'여기서는 저장하는 판이라 하던 장면부터 이어 한다');
 await page.leave();assert.deepEqual([page.run.value,page.gates,page.closed,page.frames.length,page.frame.dialog.isConnected],['done',1,1,2,false]);
 assert.deepEqual([page.win.progress.arrival().name,page.win.progress.arrival().stage],['계정이름','left']);
});
test('옮겨 가는 동안 새 틀은 어두운 바탕으로 먼저 덮고, 새 틀이 준비되지 않으면 알리고 관문으로 넘긴다',async t=>{
 const page=await (await tab(t,{server:accountOf({stage:'left',scenes:[WRAP]})})).enter();page.hold=true;page.host.ep2.saved();await page.turn();
 assert.deepEqual([page.frames.length,page.frame.dialog.open,page.frame.dialog.modal,[...page.frame.dialog.names]],[2,true,true,['is-moving']]);assert.equal(page.host.ep2.saved(),false,'아직 올라오지 않은 틀에서는 옮겨 갈 것이 없다');
 t.mock.timers.tick(15000);await page.turn();assert.deepEqual([page.run.value,page.gates,page.toasts.length,page.frame.dialog.isConnected],['done',1,1,false]);
});
test('서울행을 마치지 않은 학생이 옮겨 가도 마친 것으로 적지 않는다',async t=>{
 const page=await (await tab(t,{server:accountOf({scenes:[BOOTH,WRAP],team:undefined},{team:'noctin',addr:'선배',epOpen:{s1e02:3000}})})).enter();
 assert.deepEqual(page.host.ep2.cell(),IS('saved'),'2화를 연 기록은 링크로 들어온 판이 덮지 않는다');page.host.ep2.saved();await page.turn();assert.deepEqual(page.host.ep2.cell(),IS('start'));
 await page.leave();await page.win.port.flush();assert.equal(page.saved().arrival.stage,'card');
});
test('갈린 기록을 고르면 앞 틀이 모아 둔 쓰기를 버리고 저장된 내 길로 간다: 고른 기록 위에 옛 값이 남지 않는다',async t=>{
 for(const choice of ['remote','local']){
  const page=await (await tab(t,{server:accountOf({stage:'dream',dream:'actor',scenes:[]}),search:'?seoul=1'})).enter(),{win}=page,old=page.host;
  await split(win,now=>({...now,arrival:{...now.arrival,...student({name:'다른기기',scenes:[BOOTH]})},later:'다른 기기'}));
  // 갈린 동안의 저장은 적히지 못하고 앞 틀에 모인다. 그대로 두면 고른 뒤 첫 저장이 함께 쓴다
  old.save({name:'옛이름',dream:'idol'});old.save({stage:'card',issuedAt:7777});await finishEp1(page);assert.deepEqual(old.ep2.cell(),WAIT('고를것있음'));
  // 내 길의 고르기 단추 → 고르기 창(셸) → 고른 뒤 셸이 하는 일(app-shell resolveLife): 빠진 것을 채우고 저장된 내 길로
  assert.equal(old.ep2.choose(),true);assert.ok(page.launched.includes('choose'));assert.deepEqual(await win.choose(choice),{ok:true});
  assert.equal(page.entry.savedRoad(),true);old.save({name:'늦은이름',stage:'left'});await page.turn();
  const now=win.progress.arrival();
  // 다른 기기의 기록에는 학생증이 있어 그대로이고, 이 기기의 것에는 없어 이번 판의 학생증이 들어간다(season1-host settle)
  assert.deepEqual([now.name,now.issuedAt,now.stage],choice==='remote'?['다른기기',1000,'card']:['옛이름',7777,'card'],choice);
  assert.deepEqual([page.frames.length,page.start.at,page.start.arrival.name,page.gates],[2,'road',now.name,0]);assert.deepEqual(page.host.ep2.cell(),IS('start'));
  await page.leave();assert.deepEqual([page.gates,win.progress.arrival().name],[1,now.name]);
 }
});
test('우리 동네와 학교에서 연 내 길도 같은 길로 옮겨 가고, 홈을 다시 그리라는 알림은 다 닫힌 뒤 한 번이다',async t=>{
 const page=await tab(t,{server:accountOf({stage:'left',scenes:[WRAP]})});await page.win.life.ensure();
 const road=follow(page.entry.openRoad());await page.turn();assert.deepEqual([page.start.at,page.frames.length],['road',1]);
 assert.equal(page.entry.savedRoad(),true);await page.turn();assert.deepEqual([page.frames.length,page.start.at,page.closed,road.done],[2,'road',0,false]);
 await page.leave();assert.deepEqual([road.done,page.closed,page.frame.dialog.isConnected],[true,1,false]);
 // 떠 있는 틀이 없으면 바로 저장된 내 길을 연다
 assert.equal(page.entry.savedRoad(),true);await page.turn();assert.deepEqual([page.frames.length,page.start.at],[3,'road']);await page.leave();assert.equal(page.closed,2);
});

/* ── 2화 창 ── */
test('2화는 내 길에서 2화 이름으로 열리고, 끝까지 한 판이면 객석에 앉힐 수만 돌아온다. 도중에 닫으면 닫힘이다',async t=>{
 const page=await (await tab(t,{server:accountOf({scenes:[BOOTH,WRAP]}),search:'?seoul=1'})).enter(),{win}=page;let story;
 page.launch=()=>{page.panel.open=true;story=win.season.story();};
 const left=follow(page.host.openEpisode({ep:'s1e02'}));await page.turn();assert.deepEqual(page.launched,[['drama',{seoul:true,ep:'s1e02'}]]);assert.equal(left.done,false);
 await story.open();await story.sceneEnd({scene:1,said:3});page.panel.close();await page.turn();assert.deepEqual(left.value,{status:'closed'});assert.deepEqual(page.host.ep2.cell(),IS('continue',2));
 const through=follow(page.host.openEpisode({ep:'s1e02'}));await page.turn();await story.open();await story.apply({call:'선배',picked:'noctin'});for(const scene of [2,3,4])await story.sceneEnd({scene,said:2});
 assert.equal((await story.finish({t2:true,tr:false})).result,'account');page.panel.close();await page.turn();
 assert.deepEqual(through.value,{status:'wrap',ep:'s1e02',lines:{n:9,t2:true,tr:false}});assert.deepEqual(page.host.ep2.cell(),IS('done'));
});
test('2화를 마친 바로 뒤 저장된 내 길로 옮겨 갔으면 앞 틀의 객석을 켜지 않고, 여는 데 실패하면 닫힘으로 돌아온다',async t=>{
 const page=await (await tab(t,{server:accountOf({stage:'left',scenes:[WRAP]})})).enter();page.host.ep2.saved();await page.turn();let story;
 page.launch=()=>{page.panel.open=true;story=page.win.season.story();};
 const told=follow(page.host.openEpisode({ep:'s1e02'}));await page.turn();await story.open();await story.apply({call:'선배',picked:'noctin'});await story.finish({});
 assert.ok(page.win.season.lines());page.entry.savedRoad();page.panel.close();await page.turn();assert.deepEqual(told.value,{status:'closed'});assert.equal(page.frames.length,3);
 page.launch=()=>{page.win.season.story();throw Error('열지 못했다');};   // 셸은 여는 머리에서 통로를 새로 낸다
 assert.deepEqual(await Promise.all([page.host.openEpisode({ep:'s1e02'}),page.turn()]).then(([value])=>value),{status:'closed'});
});
test('로그인과 고르기 판은 떠 있던 홈 패널을 먼저 닫고 연다: 그대로 두면 서울행 틀 아래에 깔린다',async t=>{
 const page=await (await tab(t,{owner:'guest',storage:guestOf(memory()),search:'?seoul=1'})).enter();assert.deepEqual(page.host.ep2.cell(),IS('login'));
 page.panel.open=true;page.host.ep2.login();assert.deepEqual([page.panel.open,page.launched],[false,['login']]);
 page.choice=false;assert.equal(page.host.ep2.choose(),false,'고를 것이 없으면 거짓이고 틀이 다시 불러온다');assert.deepEqual(await page.host.ep2.recheck(),IS('login'));
});

/* ── 3화(장 261217-LIFE-seoul-drama-ep3-play) ── */
const EP3='s1e03',DONE2={team:'noctin',addr:'선배',epOpen:{s1e02:3000},epDone:{s1e02:4000}},GUEST3={state:'locked',scene:null,reason:'손님'};
// 3화를 2번 장면까지 하다 멈춘 학생과 3화를 마친 학생
const GOING3={...DONE2,epOpen:{s1e02:3000,s1e03:6000},run:{ep:EP3,day:2,dream:'idol',again:false,at:7000}},DONE3={...DONE2,epOpen:{s1e02:3000,s1e03:6000},epDone:{s1e02:4000,s1e03:8000}};
const roadOf=async(t,season,over={},options={search:'?seoul=1'})=>(await tab(t,{server:accountOf({scenes:[BOOTH,WRAP],...over},season),...options})).enter();
test('3화 스위치가 닫혀 있으면 다리에 3화가 없고, 3화 이름이 와도 게임을 열지 않는다. 2화는 그대로 열린다',async t=>{
 const page=await roadOf(t,DONE2,{},{on:ep=>ep!==EP3,search:'?seoul=1'});assert.equal(page.host.ep3,undefined);assert.deepEqual(page.host.ep2.cell(),IS('done'));
 assert.deepEqual(await page.host.openEpisode({ep:EP3}),{status:'closed'});assert.deepEqual(page.launched,[]);
 // 2화 스위치가 닫혀 있으면 3화도 없다
 const off=await roadOf(t,DONE2,{},{on:ep=>ep===EP3,search:'?seoul=1'});assert.deepEqual([off.host.ep2,off.host.ep3],[undefined,undefined]);assert.deepEqual(await off.host.openEpisode({ep:EP3}),{status:'closed'});
});
test('내 길의 3화 칸은 저장 통로의 값을 그대로 낸다: 2화를 마쳐야 열리고, 손님은 잠긴 채이며, 저장하지 않는 판과 다시 보기는 저장된 내 길로 보낸다',async t=>{
 for(const [season,want] of [[null,IS('locked')],[GOING,IS('locked')],[DONE2,IS('start')],[GOING3,IS('continue',2)],[DONE3,IS('done')]]){
  const page=await roadOf(t,season);assert.deepEqual(page.host.ep3.cell(),want);assert.deepEqual(page.host.ep2.cell(),season===null?IS('start'):season===GOING?IS('continue',3):IS('done'),'2화 칸은 3화를 하던 중이거나 마쳐도 2화 끝이다');
 }
 for(const options of [{},{search:'?seoul=1'}])for(const season of [DONE2,GOING3,DONE3])assert.deepEqual((await roadOf(t,season,{stage:'left'},options)).host.ep3.cell(),IS('saved'));
 assert.deepEqual((await roadOf(t,GOING,{stage:'left'},{})).host.ep3.cell(),IS('locked'),'2화를 마치지 않았으면 저장하지 않는 판에서도 옮겨 갈 3화가 없다');
 for(const scenes of [[BOOTH],[BOOTH,WRAP]]){const guest=await (await tab(t,{owner:'guest',storage:guestOf(memory(),{scenes}),search:'?seoul=1'})).enter();assert.deepEqual(guest.host.ep3.cell(),GUEST3);assert.deepEqual(await guest.host.ep3.recheck(),GUEST3);assert.equal(guest.host.ep3.login,undefined,'3화 칸에는 로그인이 없다');}
});
test('기록을 다시 읽는 동안 두 칸은 저마다 직전 값 그대로이고, 갈리면 같은 까닭을 낸다',async t=>{
 const page=await roadOf(t,DONE2),{win}=page;assert.deepEqual([page.host.ep2.cell(),page.host.ep3.cell()],[IS('done'),IS('start')]);
 const go=page.server.hold();win.signNow({generation:2});assert.deepEqual(win.season.cell({ep:EP3}),WAIT('불러오는중'));assert.deepEqual([page.host.ep3.cell(),page.host.ep2.cell()],[IS('start'),IS('done')]);go();await win.life.ready;
 await split(win);assert.deepEqual([page.host.ep2.cell(),page.host.ep3.cell()],[WAIT('고를것있음'),WAIT('고를것있음')]);assert.equal(page.host.ep3.choose(),true);assert.deepEqual(page.launched,['choose']);
});
test('3화는 내 길에서 3화 이름으로 열리고, 끝까지 한 판이면 3화의 객석 수가 돌아온다. 도중에 닫으면 닫힘이고 하던 장면이 남는다',async t=>{
 const page=await roadOf(t,DONE2),{win}=page;let story;page.launch=()=>{page.panel.open=true;story=win.season.story(EP3);};
 const left=follow(page.host.openEpisode({ep:EP3}));await page.turn();assert.deepEqual(page.launched,[['drama',{seoul:true,ep:EP3}]]);assert.equal(left.done,false);
 assert.equal((await story.open()).ok,true);await story.sceneEnd({scene:1,said:3});page.panel.close();await page.turn();assert.deepEqual(left.value,{status:'closed'});assert.deepEqual([page.host.ep3.cell(),page.host.ep2.cell()],[IS('continue',2),IS('done')]);
 const through=follow(page.host.openEpisode({ep:EP3}));await page.turn();await story.open();for(const [scene,said] of [[2,3],[3,0],[4,2]])await story.sceneEnd({scene,said});
 assert.equal((await story.finish({t2:true,tr:true})).result,'account');page.panel.close();await page.turn();assert.deepEqual(through.value,{status:'wrap',ep:EP3,lines:{n:8,t2:true,tr:true}});assert.deepEqual(page.host.ep3.cell(),IS('done'));
});
test('다른 화를 마친 판의 수는 이 화의 객석에 앉지 않고, 저장된 내 길로 옮겨 갔으면 앞 틀의 객석을 켜지 않는다',async t=>{
 const page=await roadOf(t,DONE2),{win}=page;let story;page.launch=()=>{page.panel.open=true;story=win.season.story();};
 const other=follow(page.host.openEpisode({ep:EP3}));await page.turn();await story.open();await story.finish({});assert.ok(win.season.lines());page.panel.close();await page.turn();assert.deepEqual(other.value,{status:'closed'});
 const moved=await roadOf(t,DONE2,{stage:'left'},{});moved.host.ep3.saved();await moved.turn();assert.deepEqual([moved.frames.length,moved.start.at],[2,'road']);assert.deepEqual(moved.host.ep3.cell(),IS('start'),'저장된 내 길에서 3화를 시작한다');
 let late;moved.launch=()=>{moved.panel.open=true;late=moved.win.season.story(EP3);};const told=follow(moved.host.openEpisode({ep:EP3}));await moved.turn();await late.open();await late.finish({});moved.entry.savedRoad();moved.panel.close();await moved.turn();assert.deepEqual(told.value,{status:'closed'});
});
test('3화 창의 이름은 세 언어에 있고, 좁은 칸에서 숫자와 붙임표가 갈라지지 않는다',()=>{
 assert.deepEqual(['ko','en','mn'].map(lang=>seoulText('dramaTitle3',lang)),['3화 · 첫 당번','Episode 3 · First shift','3‑р анги · Анхны ээлж']);assert.doesNotMatch(seoulText('dramaTitle3','mn'),/\d-р/);
});

/* ── 4화와 5화(장 261219-LIFE-seoul-drama-ep4-5-play) ── */
const EP4='s1e04',EP5='s1e05',DONE3B={...DONE2,firstAudition:{dream:'idol',at:3500},epOpen:{s1e02:3000,s1e03:6000},epDone:{s1e02:4000,s1e03:8000}};
const DONE4={...DONE3B,epOpen:{...DONE3B.epOpen,s1e04:8500},epDone:{...DONE3B.epDone,s1e04:9000}};
test('4화와 5화 스위치: 그 화가 닫혀 있으면 다리에 그 화가 없고 그 이름으로 게임을 열지 않는다. 2화 스위치가 닫혀 있으면 둘 다 없다',async t=>{
 const page=await roadOf(t,DONE4,{},{on:ep=>ep!==EP5,search:'?seoul=1'});assert.equal(page.host.ep5,undefined);assert.deepEqual(page.host.ep4.cell(),IS('done'));
 assert.deepEqual(await page.host.openEpisode({ep:EP5}),{status:'closed'});assert.deepEqual(page.launched,[]);
 const off=await roadOf(t,DONE4,{},{on:ep=>ep===EP4||ep===EP5,search:'?seoul=1'});assert.deepEqual([off.host.ep4,off.host.ep5],[undefined,undefined]);
 assert.deepEqual(await off.host.openEpisode({ep:EP4}),{status:'closed'});assert.deepEqual(off.launched,[]);
 const unknown=await roadOf(t,DONE4);await unknown.host.openEpisode({ep:'s1e06'});assert.ok(!unknown.launched.some(call=>Array.isArray(call)&&call[1]?.ep),'모르는 화 이름은 2화부터 5화의 길(화 이름을 붙인 열기)로 가지 않는다');
});
test('내 길의 4화와 5화 칸은 저장 통로의 값을 그대로 낸다: 앞 화를 마쳐야 열리고, 손님은 손님이라는 까닭으로 잠기며 로그인이 없다',async t=>{
 for(const [season,four,five] of [[DONE2,IS('locked'),IS('locked')],[DONE3B,IS('start'),IS('locked')],[DONE4,IS('done'),IS('start')]]){
  const page=await roadOf(t,season);assert.deepEqual([page.host.ep4.cell(),page.host.ep5.cell()],[four,five]);
 }
 const guest=await (await tab(t,{owner:'guest',storage:guestOf(memory(),{scenes:[BOOTH,WRAP]}),search:'?seoul=1'})).enter();
 for(const ep of ['ep4','ep5']){assert.deepEqual(guest.host[ep].cell(),GUEST3,ep);assert.deepEqual(await guest.host[ep].recheck(),GUEST3,ep);assert.equal(guest.host[ep].login,undefined,ep);}
});
test('4화와 5화는 내 길에서 그 화 이름으로 열리고, 끝까지 한 판이면 그 화의 객석 수가 돌아온다',async t=>{
 for(const [ep,season,scenes] of [[EP4,DONE3B,6],[EP5,DONE4,8]]){
  const page=await roadOf(t,season),{win}=page;let story;page.launch=()=>{page.panel.open=true;story=win.season.story(ep);};
  const through=follow(page.host.openEpisode({ep}));await page.turn();assert.deepEqual(page.launched,[['drama',{seoul:true,ep}]],ep);
  assert.equal((await story.open()).ok,true);
  for(let scene=1;scene<scenes;scene++){
   if(ep===EP5&&scene===5){assert.equal((await story.pass()).ok,true);}
   if(ep===EP5&&scene===7){await story.roomInvite();await story.roomDone();await story.memberColor('coral');}
   await story.sceneEnd({scene,said:1});
  }
  assert.equal((await story.finish({})).result,'account',ep);page.panel.close();await page.turn();
  assert.deepEqual(through.value,{status:'wrap',ep,lines:{n:scenes-1,t2:false,tr:false}},ep);assert.deepEqual(page.host[ep===EP4?'ep4':'ep5'].cell(),IS('done'),ep);
 }
});
test('4화와 5화 창의 이름은 세 언어에 있고, 좁은 칸에서 숫자와 붙임표가 갈라지지 않는다',()=>{
 assert.deepEqual(['ko','en','mn'].map(lang=>seoulText('dramaTitle4',lang)),['4화 · 아픈 날','Episode 4 · A sick day','4‑р анги · Өвдсөн өдөр']);
 assert.deepEqual(['ko','en','mn'].map(lang=>seoulText('dramaTitle5',lang)),['5화 · 봄 축제','Episode 5 · Spring festival','5‑р анги · Хаврын фестиваль']);
 for(const key of ['dramaTitle4','dramaTitle5'])assert.doesNotMatch(seoulText(key,'mn'),/\d-р/);
});
