// 학교 화면을 실제 브라우저에서 눌러 본다(계정 전환 · 종이 갱신 · 소인 취소 · 날짜 칸 …). Playwright가 없으면 건너뛴다.
//   node --test experiences/school-front/school.browser.test.mjs      (다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>)
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';

const require=createRequire(import.meta.url),root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const chromium=[process.env.SYNK_PLAYWRIGHT,'playwright',path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean).reduce((found,name)=>{if(found)return found;try{return require(name).chromium;}catch{return null;}},null);
const skip=chromium?false:'Playwright가 없다';
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.mp3':'audio/mpeg','.mjs':'text/javascript','.json':'application/json'};
// 부모 창: 시험이 state와 host 함수를 바꿔 끼운다.
const HOST=`<!doctype html><meta charset="utf-8"><title>host</title><body><script>
window.calls=[];window.fail={};
const DAY=86400000;
window.st={owner:'a',lang:'en',level:'easy',dream:'idol',student:{name:'볼로르',call:'언니'},arrival:{stage:'left',scenes:['s1e01.end']},plan:{selected:{id:'p',route:'practice',skillId:'ko2.reading.grammar',title:'TOPIK 읽기',titleUi:{en:'TOPIK reading'}},reason:'어제 고른 일이에요.',reasons:['progress.next']},facts:{readState:'ready',tzOffset:540,dueCount:3},position:[{name:'가',status:'practice'}],
 seenPlaces:['union','library'],visited:[],settings:{peopleEnabled:true,mutedMoments:[],sound:false},day:{term:2,week:[],mom:true},week:[{name:{ko:'다시 보기',en:'Review'},route:{kind:'review'},panel:'review',today:true}],due:[{ko:'하나',en:'one'},{ko:'둘',en:'two'},{ko:'셋',en:'three'}],topik4:{answers:[],announced:''}};
window.SYNKSchoolHost=new Proxy({kind:'school',state:()=>structuredClone(window.st),ready(api){window.api=api;}},{get(t,k){if(k in t)return t[k];if(['storage','audioBase','then'].includes(k))return undefined;return (...a)=>{window.calls.push([k,...a]);return k in window.fail?window.fail[k]:k==='open'?{unavailable:true}:{ok:true};};}});
</script></body>`;
let server,browser,base;
before(async()=>{
 if(skip)return;
 server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://x').pathname);if(name==='/host'){res.setHeader('Content-Type',types['.html']);res.end(HOST);return;}
  const file=path.resolve(root,`.${name}`);const rel=path.relative(root,file);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error();const body=await readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;
 // 받아 둔 Chromium → 깔린 Chrome → Edge 순서로 쓴다.
 // SYNK_CHROMIUM=<실행 파일>이면 그 Chromium을 먼저 쓴다(받아 둔 Chromium이 없는 리눅스 작업 자리 등).
 let last;for(const channel of [process.env.SYNK_CHROMIUM?{executablePath:process.env.SYNK_CHROMIUM}:null,undefined,'chrome','msedge']){if(channel===null)continue;try{browser=await chromium.launch({headless:true,...(typeof channel==='string'?{channel}:channel||{})});break;}catch(error){last=error;}}
 if(!browser)throw last;
});
after(async()=>{await browser?.close();await new Promise(r=>server?server.close(r):r());});

async function open(t,query='',{patch='',motion=false,viewport={width:390,height:844}}={}){
 const context=await browser.newContext({viewport,reducedMotion:motion?'no-preference':'reduce'});t.after(()=>context.close());
 const page=await context.newPage(),errors=[];
 // 화면이 만든 소리를 모아 둔다(정말 멈췄는지 보려고).
 await page.addInitScript(()=>{const A=window.Audio;window.__audio=[];window.Audio=function(...a){const el=new A(...a);window.__audio.push(el);return el;};});page.on('pageerror',e=>errors.push(String(e)));t.after(()=>assert.deepEqual(errors,[]));
 await page.goto(`${base}/host`);
 await page.evaluate(([q,code])=>{new Function(code)();const f=document.createElement('iframe');f.src=`/experiences/school-front/index.html?${q}`;f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0';f.allow='autoplay';document.body.style.margin=0;document.body.append(f);},[query,patch]);
 await page.waitForFunction(()=>window.api,null,{timeout:8000});
 const f=page.frames().find(x=>x.url().includes('school-front'));
 return {page,f,calls:name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n),name),say:code=>page.evaluate(code)};
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));

test('GA1 방으로 들어가는 움직임 중에 계정이 바뀌면 들어가지 않고 「가 본 곳」도 남기지 않는다',{skip},async t=>{
 const {f,page,calls,say}=await open(t,'view=campus',{motion:true,patch:'st.seenPlaces=[]'});
 await f.click('#cgo');await wait(150);
 await say(`st={...st,owner:'b'};api.show()`);await wait(1200);
 assert.deepEqual(await calls('markSeen'),[]);assert.equal(await f.$eval('#room',e=>e.classList.contains('on')),false);assert.equal(await f.$eval('#home',e=>e.classList.contains('on')),true);
 // 전환 뒤에도 다음 사람은 보통대로 들어간다.
 await f.click('#go');await f.waitForSelector('#room.on, #paper.on, #campus.on',{timeout:5000});assert.equal(await page.title(),'host');
});
test('GA1 새 기록을 읽는 사이에 움직임이 끝나도 앞사람으로 들어가지 않는다',{skip},async t=>{
 const {f,calls,say}=await open(t,'view=campus',{motion:true,patch:'st.seenPlaces=[]'});
 await say(`(()=>{const h=SYNKSchoolHost,old=st;h.state=()=>new Promise(r=>setTimeout(()=>r({...structuredClone(old),owner:'b'}),1200));})()`);
 await f.click('#cgo');await say('api.show()&&0');await wait(2000);
 assert.deepEqual(await calls('markSeen'),[]);assert.equal(await f.$eval('#room',e=>e.classList.contains('on')),false);
});
test('GA2 돌아오면 내 위치는 새로 그리고 풀던 문제는 그대로 둔다',{skip},async t=>{
 const {f,say}=await open(t,'view=position');await f.waitForSelector('.rows b');
 await say(`st.position=[{name:'나나',status:'review'}];api.returned()`);await f.waitForFunction(()=>document.querySelector('.rows b')?.textContent.includes('나나'));
 const q=await open(t,'view=topik4&f=S411');await q.f.waitForSelector('.q-ask');await q.f.click('.q-choices button');await q.say('api.returned()');assert.equal(await q.f.$eval('.q-choices',e=>e.dataset.done),'1');
});
test('GA3 다시 보기: 둘을 건너뛰고 마지막을 떠올리면 건너뛴 장이 나온다',{skip},async t=>{
 const {f}=await open(t,'view=review');const card=()=>f.$eval('.rev-card b',e=>e.textContent);
 await f.click('[data-r=later]');await f.click('[data-r=later]');assert.equal(await card(),'셋');await f.click('[data-r=got]');assert.equal(await card(),'하나');
 await f.click('[data-r=got]');assert.equal(await card(),'둘');await f.click('[data-r=got]');assert.equal(await f.$('.rev-card'),null);
});
test('GA4 줄에서 초점을 옮기고 바로 Enter를 눌러도 고른 물건이 열린다',{skip},async t=>{
 const {f,page,calls}=await open(t,'view=room&room=library&i=0',{motion:true,viewport:{width:1280,height:800}});
 await f.focus('#rrail .ri:nth-child(1)');for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await f.waitForFunction(()=>true);await wait(100);assert.equal((await calls('open')).at(-1)[1].kind,'writing');
});
test('GA6 첫 화면 줄: 단추 속 단추가 없고 번역 줄을 눌러도 오늘 할 일로 간다',{skip},async t=>{
 const a=await open(t,'view=campus');assert.equal(await a.f.$('button button'),null);await a.f.click('#herogo small');await a.f.waitForSelector('#room.on');
 const b=await open(t,'view=campus',{patch:`st.level='normal'`});assert.equal(await b.f.$('#herogo .peek'),null);await b.f.click('.hero-line .peek');assert.equal(await b.f.$eval('.hero-line small',e=>e.hidden),false);assert.equal(await b.f.$eval('#room',e=>e.classList.contains('on')),false);
 const c=await open(t,'view=campus',{patch:`st.level='word';st.settings.peopleEnabled=false`});assert.equal((await c.f.$eval('#herogo',e=>e.textContent)).trim(),'어제 고른 일이에요.');
});
test('GA7 말 걸기를 꺼도 사람 벽에 만난 사람의 이름이 있고 대사는 없다',{skip},async t=>{
 const {f}=await open(t,'view=people&p=seoha',{patch:'st.settings.peopleEnabled=false'});await f.waitForFunction(()=>document.querySelector('#pnm')?.textContent);
 assert.equal(await f.$eval('#pnm',e=>e.textContent),'서하');assert.match(await f.$eval('#pline',e=>e.textContent),/주문할 때/);assert.equal(await f.$eval('#pfact',e=>e.textContent),'');
});
test('GA8 소인이 찍히는 동안 Esc로 닫으면 나중에 이동하지 않는다',{skip},async t=>{
 for(const at of [150,700]){
  const {f,page,calls}=await open(t,'view=people&p=imo',{motion:true});await wait(900);await f.$eval('#pdoes button',b=>b.click());await wait(at);await page.keyboard.press('Escape');await wait(1800);
  assert.equal(await f.$eval('#room',e=>e.classList.contains('on')),false,`${at}ms`);assert.equal(await f.$eval('#people',e=>e.classList.contains('on')),false);assert.equal(await f.$eval('#doors',e=>e.hidden),true);assert.deepEqual(await calls('open'),[]);
 }
 const ok=await open(t,'view=people&p=imo',{motion:true});await wait(900);await ok.f.$eval('#pdoes button',b=>b.click());await ok.f.waitForSelector('#room.on',{timeout:5000});
});
test('GA9 host가 소리를 끄면 배경음이 멈추고 단추도 꺼진다',{skip},async t=>{
 const {f,say}=await open(t,'view=campus',{patch:'st.settings.sound=true'});
 await f.evaluate(()=>{window.__n=0;});await f.click('.hero',{position:{x:2,y:2}}).catch(()=>{});await f.click('.c-top',{position:{x:150,y:20},force:true}).catch(()=>{});
 await f.waitForFunction(()=>!document.querySelector('.c-top .snd').classList.contains('off'),null,{timeout:4000});
 const playing=()=>f.evaluate(()=>window.__audio.filter(a=>!a.paused).length);await f.waitForFunction(()=>window.__audio.some(a=>!a.paused&&a.currentTime>0),null,{timeout:4000});assert.equal(await playing(),1);
 await say('st.settings.sound=false;api.show()');await wait(100);assert.equal(await playing(),0);assert.equal(await f.$eval('.c-top .snd',e=>e.classList.contains('off')),true);
});
test('GA12 답을 남기지 못하면 풀린 것으로 세지 않는다',{skip},async t=>{
 for(const [bad,n] of [['{error:true}',0],['false',0],['{ok:true}',1]]){
  const {f}=await open(t,'view=topik4&f=S411',{patch:`fail.recordTopik4=${bad}`});await f.waitForSelector('.q-ask');await f.click('.q-choices button');await wait(100);await f.click('[data-act=list]');
  const sums=await f.$$eval('.t4-sum dd',els=>els.map(e=>+e.textContent));assert.equal(sums[1]+sums[2],n,bad);
 }
});
test('GB2 장면을 보고 목록으로 나갔다 다시 풀어도 도움 표시가 남는다',{skip},async t=>{
 const {f,calls}=await open(t,'view=topik4&f=S453');await f.waitForSelector('.q-ask');
 const pick=async right=>{const it=await f.evaluate(async()=>{const b=await (await fetch('data/topik4-bank.json')).json(),p=document.querySelector('.passage').textContent.slice(0,6);return b.items.find(i=>i.grammarId==='S453'&&document.querySelector('.q-choices').textContent.includes(i.choices[0])&&i.passage.startsWith(p)).answer;});await f.click(`.q-choices li:nth-child(${(right?it:(it+1)%4)+1}) button`);};
 await pick(false);await f.click('[data-act=scene]');await f.click('[data-act=list]');await f.click('.form[data-v=S453]');await pick(true);await wait(80);
 const rows=await calls('recordTopik4');assert.deepEqual(rows.map(r=>r[1].aided),[false,true]);assert.equal(await f.evaluate(()=>document.activeElement.tagName),'BUTTON');
 await f.click('[data-act=list]');assert.equal(await f.$eval('.form[data-v=S453]',e=>e.className.includes('s-again')),true);
});
test('CB1 날짜 칸: 적는 동안 같은 칸이 남고, 떠날 때 완성된 날짜만 저장한다',{skip},async t=>{
 const {f,page,calls}=await open(t,'view=keep4');await f.evaluate(()=>{window.__d=document.querySelector('#kdate');});
 await f.click('#kdate');await f.$eval('#kdate',e=>{e.value='0202-11-28';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
 assert.equal(await f.evaluate(()=>document.activeElement===window.__d&&document.querySelector('#kdate')===window.__d),true);assert.deepEqual(await calls('saveAnnounced'),[]);
 await f.fill('#kdate','2024-11-28');assert.ok(await f.$('.k-now'));assert.deepEqual(await calls('saveAnnounced'),[]);
 await f.click('[data-act=save]');await wait(80);assert.deepEqual(await calls('saveAnnounced'),[['saveAnnounced','2024-11-28']]);
 await f.click('[data-act=clear]');await wait(80);assert.deepEqual((await calls('saveAnnounced')).at(-1),['saveAnnounced',null]);
});
test('CB1 글쇠로 끝까지 쳐도 중간 날짜는 저장되지 않고, 칸을 떠나면 한 번 저장된다',{skip},async t=>{
 const {f,page,calls}=await open(t,'view=keep4');
 // 날짜 칸의 차례는 기기 언어를 따른다 — 연·월·일로 쳐 보고, 아니면 월·일·연으로 친다.
 for(const keys of [['2024','11','28'],['11','28','2024']]){
  await f.click('#kdate',{position:{x:12,y:26}});for(const key of keys)await page.keyboard.type(key,{delay:15});
  if(await f.$eval('#kdate',e=>e.value==='2024-11-28'))break;
 }
 assert.equal(await f.$eval('#kdate',e=>e.value),'2024-11-28');assert.deepEqual(await calls('saveAnnounced'),[]);
 await f.click('#pptitle');await wait(80);assert.deepEqual(await calls('saveAnnounced'),[['saveAnnounced','2024-11-28']]);
});
test('CA11 · CA8 여는 곳이 없으면 안내판, 못 열면 까닭 한 줄',{skip},async t=>{
 const a=await open(t);await a.f.click('#road');await a.f.waitForSelector('.pp-brief');assert.match(await a.f.$eval('.note',e=>e.textContent),/나의 서울 드라마|My Seoul Drama/);
 for(const bad of ['{error:true}','{phoneOnly:true}']){const b=await open(t,'view=week',{patch:`fail.open=${bad}`});await b.f.click('[data-w]');await b.f.waitForSelector('.toast.on');assert.equal(await b.f.$eval('.rows .sr',e=>e.textContent),'Today');}
});
test('GB12 시험처럼 풀기: 넘길 때 초점이 새 문제로 가고 답은 차례로 남는다',{skip},async t=>{
 const {f,calls}=await open(t,'view=mock');
 const want=await f.evaluate(async()=>{const {mockSet}=await import('./school-topik4.mjs'),{dayKey}=await import('./school-people-lines.mjs');return mockSet(await (await fetch('data/topik4-bank.json')).json(),dayKey(Date.now(),540)).map(i=>i.id);});
 await f.click('[data-act=go]');
 for(let i=0;i<10;i++){assert.equal(await f.evaluate(()=>document.activeElement.hasAttribute('data-focus')),true);if(i!==4)await f.click('.q-choices button');await f.click('[data-act=next]');}
 await wait(150);assert.deepEqual((await calls('recordTopik4')).map(r=>r[1].itemId),want.filter((_,i)=>i!==4));assert.equal(await f.evaluate(()=>document.activeElement.hasAttribute('data-focus')),true);
 assert.equal(await f.$$eval('.m-row',els=>els.filter(e=>/Question/.test(e.textContent)).length),10);assert.equal(await f.$eval('.m-row:nth-of-type(5) span[lang=en]',e=>e.textContent),'Not answered');
});
test('GA13 · GB8 첫 화면의 말은 들어오는 움직임이 끝난 뒤 1초를 센다',{skip},async t=>{
 const {f}=await open(t,'',{motion:true,patch:`st.facts.studyTimes=[Date.now()-5*86400000]`});
 await f.evaluate(()=>{localStorage.clear();});await f.click('#door');
 await f.waitForSelector('#campus.hold',{timeout:4000});await f.waitForSelector('#campus:not(.hold)',{timeout:6000});
 const said=()=>f.evaluate(()=>{dispatchEvent(new Event('pagehide'));return localStorage.getItem('synk.world.said.v1:a');});
 assert.equal(await said(),null);await wait(1500);assert.match(await said()||'',/w3/);
});
test('CA9 시작하다 깨져도 빈 화면으로 남지 않는다',{skip},async t=>{
 const context=await browser.newContext();t.after(()=>context.close());const page=await context.newPage();
 await page.route('**/dev-host.mjs',r=>r.abort());await page.goto(`${base}/experiences/school-front/index.html`);await page.waitForSelector('.nohost');assert.equal(await page.$('html.pre'),null);
});
test('좁은 화면: 거르기 칩과 알림 글이 잘리지 않는다',{skip},async t=>{
 for(const lang of ['ko','en','mn']){
  const {f}=await open(t,'view=topik4',{patch:`st.lang='${lang}'`});await f.waitForSelector('.t4-axis');
  assert.deepEqual(await f.$$eval('.tab',els=>els.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth-10||r.left<0;}).map(e=>e.textContent)),[]);assert.equal((await f.$$('.t4-axis')).length,3);
  // 가장 긴 알림(저장 실패)을 실제로 띄워 잰다.
  const b=await open(t,'view=topik4&f=S411',{patch:`st.lang='${lang}';fail.recordTopik4=false`});await b.f.waitForSelector('.q-ask');await b.f.click('.q-choices button');await b.f.waitForSelector('.toast.on');await wait(300);
  const box=await b.f.$eval('.toast',e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:innerWidth,h:innerHeight,cut:e.scrollWidth>e.clientWidth||e.scrollHeight>e.clientHeight};});
  assert.ok(box.l>=0&&box.r<=box.w&&box.t>=0&&box.b<=box.h&&!box.cut,`${lang} ${JSON.stringify(box)}`);
 }
});

// ── 2차 교차 검수에서 고친 것(회귀) ──
test('2차 GA1 불이 켜지는 중에 계정이 바뀌면 앞사람의 예약된 불과 움직임이 새 캠퍼스에 남지 않는다',{skip},async t=>{
 const {f,say}=await open(t,'',{motion:true});
 await f.click('#door');await f.waitForSelector('#campus.hold',{timeout:4000});await wait(200);
 await say(`st={...st,owner:'b',arrival:{stage:'prologue',scenes:[]},seenPlaces:[],plan:null,progress:{}};api.show()`);
 for(let i=0;i<8;i++){await wait(200);assert.deepEqual(await f.$$eval('.lit',els=>els.map(e=>e.getAnimations().length)),Array(7).fill(0),`${i}`);}
 assert.equal(await f.$eval('#campus',e=>e.classList.contains('hold')),false);assert.equal(await f.$eval('#home',e=>e.classList.contains('on')),true);
 // 같은 사람의 기록만 새로 읽어도 화면이 멈춘 채 남지 않는다.
 const a=await open(t,'',{motion:true});await a.f.click('#door');await a.f.waitForSelector('#campus.hold',{timeout:4000});await wait(300);await a.say('api.returned()');await wait(1500);
 assert.equal(await a.f.$eval('#campus',e=>e.classList.contains('hold')),false);assert.deepEqual(await a.f.$$eval('#hero,.c-foot,.c-top',els=>els.map(e=>getComputedStyle(e).opacity)),['1','1','1']);assert.deepEqual(await a.f.$$eval('.lit',els=>els.map(e=>e.getAnimations().length)),Array(7).fill(0));
});
test('2차 GA2 말 걸기를 꺼도 만난 서하에게 물어볼 수 있고, 만나기 전에는 단추가 없다',{skip},async t=>{
 const {f}=await open(t,'view=campus',{patch:'st.settings.peopleEnabled=false'});
 assert.equal(await f.$eval('#askopen',e=>e.getAttribute('aria-label')),'Ask Seoha');await f.click('#askopen');assert.equal(await f.$eval('#ask',e=>e.hidden),false);assert.equal((await f.$$('.ask-q button')).length,5);
 await f.click('[data-q=how]');assert.ok((await f.$eval('#aska',e=>e.textContent)).length>5);
 const q=await open(t,'view=campus',{patch:`st.settings.mutedMoments=['A']`});assert.ok(await q.f.$('#askopen'));
 const none=await open(t,'view=campus',{patch:`st.settings.peopleEnabled=false;st.arrival={stage:'prologue',scenes:[]}`});assert.equal(await none.f.$('#askopen'),null);
});
test('2차 GA3 자리를 나간 뒤 늦게 온 대답은 안내판을 열지 않는다',{skip},async t=>{
 const slow=`SYNKSchoolHost.open=r=>{calls.push(['open',r]);return new Promise(d=>{window.late=()=>d({unavailable:true});});}`;
 const go=async (view,press)=>{const x=await open(t,view,{patch:slow});await press(x.f);await x.page.waitForFunction(()=>window.late);return x;};
 const start=f=>f.click('.start');
 const a=await go('view=room&room=union&i=1',start);await a.f.click('.r-back');await a.say('late()');await wait(150);
 assert.equal(await a.f.$eval('#paper',e=>e.classList.contains('on')),false);assert.equal(await a.f.$eval('#campus',e=>e.inert),false);assert.equal(await a.f.$eval('#toast',e=>e.classList.contains('on')),false);
 const b=await go('view=room&room=union&i=1',start);await b.say(`st={...st,owner:'b'};api.show()`);await wait(100);await b.say('late()');await wait(150);assert.equal(await b.f.$eval('#paper',e=>e.classList.contains('on')),false);
 const c=await go('',f=>f.click('#road'));await c.f.click('#door');await wait(100);await c.say('late()');await wait(150);assert.equal(await c.f.$eval('#paper',e=>e.classList.contains('on')),false);
 const d=await go('view=position',f=>f.click('#pcheck'));await d.f.click('#ppback');await d.say('late()');await wait(150);assert.equal(await d.f.$eval('#paper',e=>e.classList.contains('on')),false);
 const stay=await go('view=room&room=union&i=1',start);await stay.say('late()');await stay.f.waitForSelector('.pp-brief');
});
test('2차 GA4 다시 보기: 저장하지 못하면 장을 넘기지 않고 수도 줄이지 않는다',{skip},async t=>{
 for(const bad of ['{error:true}','{unavailable:true}','false']){
  const {f}=await open(t,'view=review',{patch:`fail.reviewDone=${bad}`});await f.click('[data-r=got]');await f.waitForSelector('.toast.on');assert.equal(await f.$eval('.rev-card b',e=>e.textContent),'하나');
  await f.click('#ppback');await f.click('#c-home');assert.match(await f.$eval('.sum',e=>e.textContent),/3 words/);
 }
 const ok=await open(t,'view=review');await ok.f.click('[data-r=got]');await ok.f.waitForFunction(()=>document.querySelector('.rev-card b').textContent==='둘');await ok.f.click('#ppback');await ok.f.click('#c-home');assert.match(await ok.f.$eval('.sum',e=>e.textContent),/2 words/);
});
test('2차 GB1 시험처럼 풀기: 건너뛴 문형은 풀이를 펼쳤을 때만 도움 본 답이 된다',{skip},async t=>{
 const run=async peek=>{
  const {f,calls}=await open(t,'view=mock');await f.click('[data-act=go]');for(let i=0;i<10;i++)await f.click('[data-act=next]');
  await f.waitForSelector('.m-row');if(peek){await f.click('.m-row[data-i="0"] summary');await wait(60);}
  await f.click('.form');await f.waitForSelector('.q-choices');await f.click('.q-choices button');await wait(80);return (await calls('recordTopik4')).at(-1)[1].aided;
 };
 assert.equal(await run(false),false);assert.equal(await run(true),true);
});
test('2차 GB7 · GB8 · GB9 · CB7 문형 목록: 거르기 안에서만 돌고, 초점과 펼침 상태가 맞다',{skip},async t=>{
 const {f}=await open(t,'view=topik4');await f.waitForSelector('.t4-go');assert.match(await f.$eval('.t4-go',e=>e.textContent),/^Start with/);
 await f.click('[data-act=section][data-v=listening]');await f.click('.form');const b='[data-act=script]';
 assert.equal(await f.$eval(b,e=>e.getAttribute('aria-expanded')),'false');await f.click(b);assert.equal(await f.$eval(b,e=>e.getAttribute('aria-expanded')),'true');assert.equal(await f.$eval('#qscript',e=>e.hidden),false);await f.click(b);assert.equal(await f.$eval(b,e=>e.getAttribute('aria-expanded')),'false');
 await f.click('.q-choices button');assert.equal(await f.$eval(b,e=>e.getAttribute('aria-expanded')),'true');await wait(60);
 await f.click('[data-act=list]');assert.match(await f.$eval('.t4-go',e=>e.textContent),/^Continue with/);
 await f.click('[data-act=status][data-v=solo]');if(await f.$('[data-act=reset]')===null)await f.click('[data-act=cat][data-v="표현"]');
 await f.click('[data-act=reset]');assert.equal(await f.evaluate(()=>document.activeElement.classList.contains('tab')),true);
 // 「한 번 더 볼 것」에 하나뿐이면 다음 문형은 목록으로 돌아온다.
 const one=await open(t,'view=topik4',{patch:`st.topik4.answers=[{itemId:'tii-g4-a-001',choice:0,at:1,aided:false,day:'2026-12-01'}]`});await one.f.waitForSelector('.t4-go');await one.f.click('[data-act=status][data-v=again]');assert.equal((await one.f.$$('.form')).length,1);
 await one.f.click('.form');await one.f.click('.q-choices button');await wait(60);await one.f.click('[data-act=nextform]');assert.equal(await one.f.$('.q-choices'),null);assert.ok(await one.f.$('.t4-filter'));
});
test('2차 CA1 설정을 바꿔 다시 그려도 보던 자리가 그대로다',{skip},async t=>{
 const {f}=await open(t,'view=settings',{viewport:{width:390,height:560}});await f.$eval('#ppbody',e=>{e.scrollTop=260;});const was=await f.$eval('#ppbody',e=>e.scrollTop);assert.ok(was>100);
 await f.$eval('[data-set=level][data-v=normal]',b=>b.click());await wait(120);assert.equal(await f.$eval('#ppbody',e=>e.scrollTop),was);assert.equal(await f.$eval('[data-set=level][data-v=normal]',e=>e.getAttribute('aria-pressed')),'true');
});
test('2차 CA2 글의 말: 못 연 화면은 브라우저 언어, 화면 속 한국어에는 lang=ko',{skip},async t=>{
 for(const [locale,lang,text] of [['en-US','en','Couldn’t'],['mn-MN','mn','Сургуулийг'],['fr-FR','ko','학교를']]){
  const context=await browser.newContext({locale});t.after(()=>context.close());const page=await context.newPage();await page.route('**/dev-host.mjs',r=>r.abort());await page.goto(`${base}/experiences/school-front/index.html`);await page.waitForSelector('.nohost');
  assert.equal(await page.evaluate(()=>document.documentElement.lang),lang);assert.ok((await page.textContent('.nohost')).startsWith(text));
 }
 // 한글이 든 글 조각마다 가장 가까운 lang이 ko다. 다른 말로 적힌 조각은 ko가 아니다.
 for(const [query,patch] of [['view=campus',''],['',''],['view=room&room=library',''],['view=people&p=moon',''],['view=topik4',''],['view=settings',`st.lang='mn'`],['view=id','']]){
  const {f}=await open(t,query,{patch});await wait(250);
  const bad=await f.evaluate(()=>{const out=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode,s=n.data.trim(),el=n.parentElement;if(!s||el.closest('script,style,.lang-ok,[hidden],#plive,#pnum,.src,.cal,.bk,.tab,.opts'))continue;if(!el.closest('.layer.on'))continue;const l=el.closest('[lang]').lang;
   if(/[가-힣]/.test(s)&&!/[A-Za-z]{4}|[А-я]{3}/.test(s)&&l!=='ko')out.push(`${l}: ${s}`);if(/[А-я]{4}/.test(s)&&l==='ko')out.push(`${l}: ${s}`);}return out;});
  assert.deepEqual(bad,[],query);
 }
});
test('2차 GC1 · CC1 학생증의 긴 이름이 카드를 넘지 않고, 낮은 화면의 큰 글은 26px이다',{skip},async t=>{
 for(const viewport of [{width:390,height:844},{width:1280,height:800}])for(const name of ['볼로르','볼로르에르덴','볼로르에르덴체체그','Bolor-Erdene Ganbaatar']){
  const {f}=await open(t,'',{viewport,patch:`st.student.name='${name}'`});
  const m=await f.$eval('#idc strong',e=>{const p=e.parentElement;return {left:e.offsetLeft,right:e.offsetLeft+e.offsetWidth,card:p.offsetWidth,cut:e.scrollWidth>e.clientWidth,dots:getComputedStyle(e).textOverflow};});
  assert.ok(m.right<=m.card-6,`${name} ${JSON.stringify(m)}`);assert.equal(m.dots,'ellipsis');if([...name].length<=6)assert.equal(m.cut,false,`${name} ${JSON.stringify(m)}`);
 }
 const low=await open(t,'view=campus',{viewport:{width:390,height:700}});assert.equal(await low.f.$eval('.hero-line',e=>getComputedStyle(e).fontSize),'26px');
 const r=await open(t,'view=room&room=library');assert.deepEqual(await r.f.$$eval('.r-top,.r-back',els=>els.map(e=>getComputedStyle(e).pointerEvents)),['none','auto']);
});
test('F3 이번 주 계획의 4급 「듣기」 줄은 듣기로 거른 4급 문형 목록을 연다',{skip},async t=>{
 const {f}=await open(t,'view=week',{patch:`st.week=[{name:{ko:'읽기',en:'Reading'},route:{kind:'topik4',section:'reading'},panel:'topik4'},{name:{ko:'듣기',en:'Listening'},route:{kind:'topik4',section:'listening'},panel:'topik4',today:true}]`});
 await f.waitForSelector('[data-w="1"]');await f.click('[data-w="1"]');await f.waitForSelector('.t4-axis');
 assert.equal(await f.$eval('.tab[data-act=section][data-v=listening]',e=>e.getAttribute('aria-pressed')),'true');
 assert.equal(await f.$eval('.tab[data-act=section][data-v=""]',e=>e.getAttribute('aria-pressed')),'false','거르지 않은 목록이 아니다');
});
test('F5 학습 목표: 앱의 목표 창으로 넘기면(opened) 「적어 뒀어요」도 고른 표시도 없고, 실패면 알리기만, 저장되면 표시와 알림',{skip},async t=>{
 const {f,say}=await open(t,'view=goal',{patch:`st.goal={goal:'exam'};fail.saveGoal={ok:true,opened:true}`});
 await f.waitForSelector('[data-goal=travel]');
 const pressed=()=>f.$$eval('[data-goal]',els=>els.filter(e=>e.classList.contains('on')).map(e=>e.dataset.goal));
 const before=await pressed();
 await f.click('[data-goal=travel]');await wait(400);
 assert.equal(await f.$eval('#toast',e=>e.classList.contains('on')),false,'창으로 넘긴 것은 저장이 아니다');
 assert.deepEqual(await pressed(),before,'고른 표시를 덮지 않는다');
 await say(`window.fail.saveGoal={ok:false,error:true}`);
 await f.click('[data-goal=travel]');await f.waitForSelector('#toast.on');
 assert.equal(await f.$eval('#toast',e=>e.textContent),'Couldn’t save.');assert.deepEqual(await pressed(),before);
 await say(`delete window.fail.saveGoal`);
 await f.click('[data-goal=travel]');await f.waitForFunction(()=>document.querySelector('#toast').textContent==='Saved.');
 assert.deepEqual(await pressed(),['travel']);assert.equal(await f.$eval('[data-goal=travel]',e=>e.getAttribute('aria-pressed')),'true');
 // 교차 검수 P2(12-04 r2): 날짜 칸도 저장하지 못하면 마지막으로 저장된 날짜로 돌아가고, 저장되면 그대로 남는다.
 const setDate=v=>f.$eval('#gdate',(e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},v);
 const kept=await f.$eval('#gdate',e=>e.value);
 await say(`window.fail.saveGoal={ok:false,error:true}`);
 await setDate('2099-05-01');await f.waitForFunction(()=>document.querySelector('#toast').textContent==='Couldn’t save.');
 assert.equal(await f.$eval('#gdate',e=>e.value),kept,'못 적은 날짜가 칸에 남지 않는다');
 await say(`delete window.fail.saveGoal`);
 await setDate('2099-06-01');await f.waitForFunction(()=>document.querySelector('#toast').textContent==='Saved.');
 assert.equal(await f.$eval('#gdate',e=>e.value),'2099-06-01');
});
// 눕힌 휴대폰(844×390 등 낮은 가로 화면)의 종이 책상: 세로로 쌓으면 쪽지 칸이 0으로 줄어 서하 말과 엄마 쪽지가 제목 · 오늘 할 일 위로 겹쳤다(12-05).
// 보이는 글 덩어리끼리 겹치지 않고 책상 밖으로 잘리지 않는지 낮은 가로 화면들과 세로 휴대폰 · 데스크톱에서 함께 본다(긴 몽골어 번역 포함)
test('L1 낮은 가로 화면의 종이 책상: 글 덩어리가 서로 겹치거나 책상 밖으로 잘리지 않고, 세로 · 데스크톱도 그대로다',{skip},async t=>{
 const week='st.day.week=[0,1,2,3,4,5,6].map(i=>({day:i,date:String(i+7),today:i===2}))';
 let checked=0;
 for(const [width,height] of [[844,390],[667,375],[740,360],[390,844],[1440,900]])for(const lang of ['en','mn','ko']){
  const {f}=await open(t,'',{viewport:{width,height},patch:`st.lang='${lang}';${week}`});
  await f.waitForSelector('#home.on #go');
  const got=await f.evaluate(()=>{
   const desk=document.querySelector('#desk'),d=desk.getBoundingClientRect(),box=e=>{const r=e.getBoundingClientRect();return {k:e.className||e.id,x0:r.left,y0:r.top,x1:r.right,y1:r.bottom};};
   const els=[...desk.querySelectorAll('.d-top,.cal,.tt,.memo,.mom,.sum,.go')].filter(e=>e.offsetWidth>1&&e.offsetHeight>1).map(box);
   const meet=(a,b)=>a.x0<b.x1-2&&a.x1>b.x0+2&&a.y0<b.y1-2&&a.y1>b.y0+2;
   const hits=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++)if(meet(els[i],els[j]))hits.push(`${els[i].k}×${els[j].k}`);
   const sc=desk.querySelector('.d-in'),ov=sc?getComputedStyle(sc).overflowY:'',rolls=!!sc&&(ov==='auto'||ov==='scroll')&&sc.scrollHeight>sc.clientHeight;
   const out=els.filter(e=>e.x0<d.left-1||e.x1>d.right+1||(!rolls&&e.y1>d.bottom+1)).map(e=>e.k);
   return {d3:desk.classList.contains('d3'),hits,out,n:els.length};
  });
  if(got.d3)continue;   // 입체판이 선 기기는 today3d가 맡는다
  checked++;
  assert.ok(got.n>=5,`${width}×${height} ${lang}: 글 덩어리를 찾았다(${got.n})`);
  assert.deepEqual(got.hits,[],`${width}×${height} ${lang}: 겹치는 글 덩어리가 없다`);
  assert.deepEqual(got.out,[],`${width}×${height} ${lang}: 책상 밖으로 잘린 글 덩어리가 없다`);
 }
 assert.ok(checked>0,'종이 책상 조합을 1건 이상 실제로 검사했다');
});
