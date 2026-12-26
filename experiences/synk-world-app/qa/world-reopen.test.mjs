// 첫 화면을 여는 동안 파일 하나를 놓쳤을 때(world-bootstrap.js의 지킴이) — 가짜 브라우저 전역 위의 규칙 시험.
// 실제 브라우저에서 파일을 놓치게 하는 확인은 qa/world-reopen-browser.test.mjs가 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import STRINGS from '../../brand-opening/world-strings.mjs';
const source=fs.readFileSync(new URL('../world-bootstrap.js',import.meta.url),'utf8');
function page({store=new Map(),storage=true,shut=false,onLine=true,search='',saved=null,languages=['ko-KR']}={}){
 const on={doc:{},win:{}},timers=new Map();let next=1,reloads=0;
 const element=tag=>({tag,children:[],classes:[],classList:{add(name){}},listeners:{},append(...items){this.children.push(...items);},addEventListener(type,fn){this.listeners[type]=fn;}});
 const line=element('p');line.textContent='불러오고 있어요.';
 const box=element('div');box.querySelector=sel=>sel==='p'?line:box.children.find(item=>item.tag===sel)||null;
 let cover=true;
 const context={URLSearchParams,window:{addEventListener:(type,fn)=>{on.win[type]=fn;}},
  document:{getElementById:id=>id==='synk-world-config'?{textContent:'{}'}:id==='synk-opening-cover'&&cover?{remove(){cover=false;}}:null,querySelector:()=>box,createElement:element,addEventListener:(type,fn,capture)=>{assert.equal(capture,true);on.doc[type]=fn;}},
  navigator:{onLine,languages},location:{search,reload(){reloads++;}},localStorage:{getItem:()=>saved},
  sessionStorage:{getItem(key){if(!storage)throw Error('막힘');return store.get(key)??null;},setItem(key,value){if(!storage)throw Error('막힘');store.set(key,value);},removeItem(key){store.delete(key);}},
  setTimeout(fn,ms){timers.set(next,{fn,ms});return next++;},clearTimeout(id){timers.delete(id);}};
 // 쿠키와 사이트 데이터를 모두 막은 브라우저: 칸을 부르기만 해도 던진다. 속성은 실제 브라우저처럼 다시 정할 수 있다.
 if(shut)for(const name of ['localStorage','sessionStorage'])Object.defineProperty(context,name,{configurable:true,get(){throw Error('막힘');}});
 vm.createContext(context);vm.runInContext(source,context);
 return {store,line,box,js:code=>vm.runInContext(code,context),memoryOnly:context.window.__synkMemoryOnly,open:context.window.__synkWorldOpen,button:()=>box.children[0]||null,cover:()=>cover,reloads:()=>reloads,win:on.win,
  fail:(src='https://synk.im/world/app-shell.mjs?v=1',type='module')=>on.doc.error({target:{tagName:'SCRIPT',type,src}}),
  waits:()=>[...timers.values()].map(item=>item.ms),run(ms){for(const [id,item] of [...timers])if(item.ms===ms){timers.delete(id);item.fn();}}};
}
test('한 번 놓치면 한 번만 스스로 다시 열고, 또 놓치면 단추를 보이며, 다 열리면 다음을 위해 표시를 지운다',()=>{
 const first=page();first.fail();
 assert.equal(first.button(),null);assert.equal(first.cover(),false,'검은 덮개가 안내를 가리지 않는다');
 first.run(1200);assert.equal(first.reloads(),1);
 const second=page({store:first.store});second.fail();
 assert.ok(second.button());assert.ok(!second.waits().includes(1200),'두 번째는 스스로 열지 않는다');
 second.button().listeners.click();second.button().listeners.click();assert.equal(second.reloads(),2,'다시 열다 멈춰도 또 누를 수 있다');
 const third=page({store:second.store});third.fail();assert.ok(third.button(),'누른 뒤에 또 놓쳐도 고리에 빠지지 않는다');assert.equal(third.reloads(),0);
 const good=page({store:third.store});good.open.done();
 const later=page({store:good.store});later.fail();assert.equal(later.button(),null);assert.ok(later.waits().includes(1200));
});
test('실패 신호 없이는 움직이지 않고, 껍데기가 아닌 스크립트의 실패도 못 본 척한다',()=>{
 const p=page();
 assert.deepEqual(p.waits(),[5000],'시간을 재는 것은 원래 있던 덮개 걷기뿐이다');
 p.fail('https://synk.im/assets/visit-count.js?v=1');p.fail('https://synk.im/assets/launch-notice.js','');p.run(5000);
 assert.equal(p.reloads(),0);assert.equal(p.button(),null);assert.equal(p.store.size,0);
});
test('인터넷이 끊겼거나 표시를 남길 수 없으면 스스로 다시 열지 않고 바로 단추를 보인다',()=>{
 for(const options of [{onLine:false},{storage:false}]){const p=page(options);p.fail();assert.ok(p.button());p.run(1200);assert.equal(p.reloads(),0);}
});
test('저장을 모두 막은 브라우저에서는 창이 열린 동안만 쓰는 칸을 대신 두고, 저장이 되는 브라우저는 건드리지 않는다',()=>{
 const p=page({shut:true});assert.equal(p.memoryOnly,true);
 assert.equal(p.js(`(()=>{const out=[];for(const s of [localStorage,sessionStorage]){out.push(s.getItem('a'),s.length);s.setItem('a',1);s.setItem('b','둘');out.push(s.getItem('a'),s.length,s.key(1),s.key(9));s.removeItem('a');out.push(s.getItem('a'),Object.keys(s).length);s.clear();out.push(s.length);}return JSON.stringify(out);})()`),
  JSON.stringify([null,0,'1',2,'b',null,null,0,0,null,0,'1',2,'b',null,null,0,0]));
 p.fail();assert.ok(p.button(),'대신 둔 칸의 표시는 다시 열면 사라지니 스스로 다시 열지 않는다');p.run(1200);assert.equal(p.reloads(),0);
 const store=new Map(),open=page({store});assert.equal(open.memoryOnly,false);open.js("sessionStorage.setItem('a','그대로')");assert.equal(store.get('a'),'그대로');
});
test('기다리는 사이 떠난 학생을 붙잡지 않고, 되돌아온 문서에는 단추를 보인다',()=>{
 const p=page();p.open.miss();p.win.pagehide();p.run(1200);assert.equal(p.reloads(),0);
 p.win.pageshow({persisted:false});assert.equal(p.button(),null);
 p.win.pageshow({persisted:true});assert.ok(p.button());
});
test('안내는 주소, 고른 언어, 기기 언어 차례로 고르고 화면 문구표와 글자까지 같다',()=>{
 for(const [lang,options] of [['en',{search:'?lang=en',saved:'mn'}],['mn',{saved:'mn'}],['mn',{languages:['mn-MN','en']}],['en',{languages:['mn-Mong-CN','en-US']}],['ko',{languages:['fr']}],['ko',{search:'?lang=constructor',saved:'toString'}]]){
  const p=page({onLine:false,...options});p.fail();
  assert.equal(p.line.textContent,STRINGS['home.entryError'][lang]);assert.equal(p.button().textContent,STRINGS['account.reconnect'][lang]);assert.equal(p.button().lang,lang);
 }
});
