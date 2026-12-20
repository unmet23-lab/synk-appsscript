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
const {loadWatch}=require('../../tests/_부하판정.cjs');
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

// 화면이 준비를 알릴 때까지 20초를 준다. 넘기면 늦은 것인지 틀린 것인지 가른다(12-19 바쁜 PC에서 한 시험만 20초를 넘겨 다른 세션의 올리기를 막았다).
//  틀림: 화면이 오류를 냈거나, 못 연 안내를 띄웠거나, 파일을 다 받은 뒤로도 20초 동안 준비를 알리지 않는다. 바쁜 PC에서도 그 자리에서 깨진다.
//  늦음: 파일을 아직 다 받지 못했다. 20초씩 두 번 더 기다려 준비되면 그대로 시험하고, 끝내 늦으면 기다리는 동안 PC가 바빴는지로 판정한다(tests/_부하판정.cjs).
const READY_MS=20000,pageErrors=new WeakMap();
const errorsOf=t=>{if(!pageErrors.has(t))pageErrors.set(t,[]);return pageErrors.get(t);};
async function waitReady(t,page){
 let watch=null,loaded=false;
 for(let n=1;n<=3;n++){
  try{await page.waitForFunction(()=>window.api,null,{timeout:READY_MS});return;}
  catch(error){
   if(error?.name!=='TimeoutError')throw error;
   // 화면이 붙들려 답하지 못하면 at은 비고, 아직 다 받지 못한 것으로 본다.
   const at=await Promise.race([page.evaluate(()=>{
    try{const w=document.querySelector('iframe').contentWindow,here=w.location.href.includes('/school-front/');return {failed:!!w.document.querySelector('.nohost'),loaded:here&&w.document.readyState==='complete'};}
    catch{return {failed:true};}   // 다른 출처의 오류 쪽으로 바뀌었다
   }),wait(5000)]);   // 세 번 다 늦어도 올리기 전 시험이 시험 하나를 끊는 120초 안에 판정한다
   assert.deepEqual(errorsOf(t),[]);   // 건너뜀으로 끝나면 뒷정리의 확인이 가려지므로, 이 시험이 연 화면의 오류를 여기서 먼저 본다
   if(at?.failed||loaded){error.message+=at?.failed?' 못 연 안내나 오류 쪽이 떴다.':' 파일을 다 받은 뒤로도 준비를 알리지 않았다.';throw error;}
   loaded=at?.loaded===true;watch??=loadWatch();
  }
 }
 const what=`학교 화면이 ${READY_MS/1000}초씩 세 번 안에 뜨는 것`;
 if(!watch.skipIfLoaded(t,what))assert.fail(`한가한 기계에서 ${what}을 못 채웠다`);
 throw new Error('늦게 뜬 화면이라 나머지를 시험하지 않는다');   // 건너뜀을 적은 뒤라 실패로 세지 않고, 부른 시험만 여기서 멈춘다
}
async function open(t,query='',{patch='',motion=false,viewport={width:390,height:844},before=null}={}){
 const context=await browser.newContext({viewport,reducedMotion:motion?'no-preference':'reduce'});t.after(()=>context.close());
 // before: 틀을 열기 전에 길을 막거나 늦추는 시험(예: 시험 달력을 늦게 보내기).
 if(before)await before(context);
 const page=await context.newPage(),errors=errorsOf(t);
 // 화면이 만든 소리를 모아 둔다(정말 멈췄는지 보려고).
 await page.addInitScript(()=>{const A=window.Audio;window.__audio=[];window.Audio=function(...a){const el=new A(...a);window.__audio.push(el);return el;};});page.on('pageerror',e=>errors.push(String(e)));t.after(()=>assert.deepEqual(errors,[]));
 await page.goto(`${base}/host`);
 await page.evaluate(([q,code])=>{new Function(code)();const f=document.createElement('iframe');f.src=`/experiences/school-front/index.html?${q}`;f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0';f.allow='autoplay';document.body.style.margin=0;document.body.append(f);},[query,patch]);
 await waitReady(t,page);   // 올리기 시험이 여럿 함께 돌 때는 화면이 뜨는 데 8초를 넘기기도 한다
 const f=page.frames().find(x=>x.url().includes('school-front'));
 // 글꼴이 늦게 오면 줄 수와 칸 높이가 달라져, 바쁜 PC에서 높이와 보던 자리를 재는 시험이 흔들렸다(12-15). 선언한 글꼴을 다 받은 뒤 시작한다.
 await f.evaluate(()=>Promise.allSettled([...document.fonts].map(font=>font.load())).then(()=>0));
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
  const sums=await f.$$eval('.tab[data-act=status] b',els=>els.map(e=>+e.textContent));assert.equal(sums[2]+sums[3],n,bad);
 }
});
test('GB2 장면을 보고 목록으로 나갔다 다시 풀어도 도움 표시가 남는다',{skip},async t=>{
 const {f,calls}=await open(t,'view=topik4&f=S453');await f.waitForSelector('.q-ask');
 const pick=async right=>{const it=await f.evaluate(async()=>{const b=await (await fetch('data/topik4-bank.json')).json(),p=document.querySelector('.passage').textContent.slice(0,6);return b.items.find(i=>i.grammarId==='S453'&&document.querySelector('.q-choices').textContent.includes(i.choices[0])&&i.passage.startsWith(p)).answer;});await f.click(`.q-choices li:nth-child(${(right?it:(it+1)%4)+1}) button`);};
 await pick(false);await f.click('[data-act=scene]');await f.click('[data-act=list]');await f.click('.form[data-v=S453]');await pick(true);await wait(80);
 const rows=await calls('recordTopik4');assert.deepEqual(rows.map(r=>r[1].aided),[false,true]);assert.equal(await f.evaluate(()=>document.activeElement.tagName),'BUTTON');
 await f.click('[data-act=list]');assert.equal(await f.$eval('.form[data-v=S453]',e=>e.className.includes('s-again')),true);
});
test('CB1 날짜 칸: 적는 동안 같은 칸이 남고, 저장을 눌러야 완성된 날짜만 저장한다(내 4급 자세히)',{skip},async t=>{
 const {f,calls}=await open(t,'view=keep4',{patch:"st.keep4={readState:'ready',room:{version:1,announced:'',cycleId:'',needDates:[],plannedRound:null,monthlyChecks:[],checkRounds:{}},ask:null,today:'2026-12-14'}"});
 await f.waitForSelector('#kdate');await f.evaluate(()=>{window.__d=document.querySelector('#kdate');});
 await f.click('#kdate');await f.$eval('#kdate',e=>{e.value='0202-11-28';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
 assert.equal(await f.evaluate(()=>document.activeElement===window.__d&&document.querySelector('#kdate')===window.__d),true);assert.deepEqual(await calls('keep4Save'),[]);
 await f.click('[data-act=save]');await wait(80);assert.deepEqual(await calls('keep4Save'),[],'덜 적은 날짜는 저장하지 않는다');
 await f.fill('#kdate','2024-11-28');await f.click('[data-act=save]');await wait(80);assert.deepEqual((await calls('keep4Save'))[0].slice(0,2),['keep4Save','2024-11-28']);
});
// 다시 검수 B1: 시험 달력이 스냅숏보다 늦게 와도, 자세히 아래에 깔린 홈 칸과 열린 자세히가 같은 회차를 말한다.
const K4ROOM="{version:1,announced:'2025-12-01',announcedUpdatedAt:1,cycleId:'cy-a',needDates:[],plannedRound:null,monthlyChecks:[],checkRounds:{}}";
const slowCalendar=()=>{let release;const gate=new Promise(r=>{release=r;});return {release,before:ctx=>ctx.route('**/topik-calendar.json',async r=>{await gate;await r.continue();})};};
test('내 4급 B1: 바로가기로 연 자세히 아래의 홈 칸과 자세히가 늦게 온 달력의 회차를 말하고, 고쳐 적던 날짜와 초점은 남는다',{skip},async t=>{
 const slow=slowCalendar();
 const {f}=await open(t,'',{patch:`st.keep4={readState:'ready',room:${K4ROOM},ask:null,today:'2027-03-01',open:true}`,before:slow.before});
 await f.waitForSelector('#paper.on .k4');
 assert.doesNotMatch(await f.$eval('#home .k4card',e=>e.textContent),/Test 113/,'달력 전');
 await f.click('.k4-edit summary');await f.fill('#kdate','2025-12-03');await f.focus('#kdate');
 slow.release();
 await f.waitForFunction(()=>/Test 113/.test(document.querySelector('#home .k4card')?.textContent||''),null,{timeout:8000});
 await f.waitForFunction(()=>/Test 113/.test(document.querySelector('#ppbody')?.textContent||''),null,{timeout:8000});
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-12-03','고쳐 적던 날짜가 남는다');
 assert.equal(await f.evaluate(()=>document.activeElement?.id),'kdate','초점이 날짜 칸에 남는다');
 assert.equal(await f.$eval('.k4-edit',e=>e.open),true,'펼친 고치기가 남는다');
});
test('내 4급 B1: 홈 칸을 눌러 연 자세히를 달력이 온 뒤 닫으면 새로 그린 같은 칸으로 초점이 돌아간다',{skip},async t=>{
 const slow=slowCalendar();
 const {f}=await open(t,'',{patch:`st.keep4={readState:'ready',room:${K4ROOM},ask:null,today:'2027-03-01'}`,before:slow.before});
 await f.waitForSelector('#home .k4card [data-k4=open]');await f.evaluate(()=>{window.__k4=document.querySelector('#home [data-k4=open]');});
 await f.click('#home [data-k4=open]');await f.waitForSelector('#paper.on .k4');
 slow.release();
 await f.waitForFunction(()=>/Test 113/.test(document.querySelector('#home .k4card')?.textContent||''),null,{timeout:8000});
 assert.equal(await f.evaluate(()=>window.__k4.isConnected),false,'아래 홈 칸을 새로 그렸다');
 await f.click('#ppback');await f.waitForFunction(()=>!document.querySelector('#paper.on'));
 assert.equal(await f.evaluate(()=>document.activeElement===document.querySelector('#home [data-k4=open]')),true);
});
// host가 쓴 값이 다음 state에 실려 오는 흉내: 그 함수를 부를 때마다 js를 돌린다.
const onCall=(name,js,reply='{ok:true}')=>`Object.defineProperty(window.fail,'${name}',{configurable:true,get(){${js};return ${reply};}});`;
const K4AT=(room,today,extra='')=>`st.keep4={readState:'ready',room:{...${K4ROOM},${room}},ask:null,today:'${today}'${extra}};`;
test('내 4급: 주간 계획을 세우면 자세히와 아래 홈 칸이 바로 「이번 주 계획 보기」를 말한다',{skip},async t=>{
 const {f}=await open(t,'',{patch:`st.lang='ko';st.goal={};${K4AT("announced:'2025-04-01'",'2026-12-13',',open:true')}`
  +onCall('keep4Choose',"st.keep4.room.plannedRound={cycleId:'cy-a',round:110,exam:'2027-01-10',announce:'2027-02-04',at:1}")
  +`let n=0;`+onCall('keep4Weekly',"if(++n>1)st.goal={examDate:'2027-01-10'}","{ok:true,preview:{aligned:false,reasonsFull:false,weeklyAsk:false,changes:[{field:'reasons',before:[],after:['exam']}]},reasons:[]}")});
 await f.waitForSelector('#paper.on .k4 [data-act=choose][data-r="110"]');await f.click('[data-act=choose][data-r="110"]');
 await f.waitForSelector('.k4-weekly [data-act=weeklyGo]');
 assert.match(await f.$eval('.k4-dl dd',e=>e.textContent),/^\S.* → /,'이유가 비어 있던 학생의 앞 칸도 비지 않는다');
 await f.click('[data-act=weeklyGo]');
 await f.waitForFunction(()=>/이번 주 계획 보기/.test(document.querySelector('#ppbody [data-act=todo]')?.textContent||''));
 assert.match(await f.$eval('#home .k4card .k4-todo',e=>e.textContent),/이번 주 계획 보기/);
 assert.match(await f.$eval('#k4weekly',e=>e.textContent),/주간 계획/);
});
test('내 4급: 주간 계획을 세우거나 건너뛰면 초점이 그 한 줄로 가고, 고른 회차가 없어지면 그 줄도 사라진다',{skip},async t=>{
 const {page,f,say}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-04-01'",'2026-12-13')}`
  +onCall('keep4Choose',"st.keep4.room.plannedRound={cycleId:'cy-a',round:110,exam:'2027-01-10',announce:'2027-02-04',at:1}")
  +onCall('keep4Weekly','',"{ok:true,preview:{aligned:false,reasonsFull:false,weeklyAsk:false,changes:[{field:'reasons',before:[],after:['exam']}]},reasons:[],skip:{kind:'none'}}")});
 const pick=async()=>{await f.waitForSelector('[data-act=choose][data-r="110"]');await f.click('[data-act=choose][data-r="110"]');await f.waitForSelector('.k4-weekly [data-act=weeklyGo]');};
 const onLine=()=>f.evaluate(()=>!!document.activeElement?.matches('#k4weekly .k4-note')&&document.activeElement.textContent.trim().length>0);
 const gone=()=>f.waitForFunction(()=>!document.querySelector('#k4weekly .k4-note'),null,{timeout:4000});
 await pick();await f.focus('.k4-weekly [data-act=weeklyGo]');await page.keyboard.press('Enter');await f.waitForSelector('#k4weekly .k4-note');await wait(80);
 assert.equal(await onLine(),true,'「계획 세우기」 뒤');
 await say('st.keep4.room.plannedRound=null;api.returned()');await gone();
 await pick();await f.focus('.k4-weekly [data-act=weeklySkip]');await page.keyboard.press('Enter');await f.waitForSelector('#k4weekly .k4-note');await wait(80);
 assert.equal(await onLine(),true,'「건너뛰기」 뒤');
 // 필요한 날이 만료일 안으로 들어와 「지금 성적으로 충분해요」가 되면 회차도 그 줄도 없다
 await say("st.keep4.room.needDates=['2027-01-05'];api.returned()");await gone();assert.equal(await f.$('.k4-round.mine'),null);
});
test('내 4급: 날짜를 고치는 것인지 묻는 사이 다른 탭이 날짜를 지우거나 같은 날짜로 저장하면 물음이 사라지고, 적은 날짜는 남는다',{skip},async t=>{
 for(const [other,left] of [["''",'2025-07-20'],["'2025-07-20'",'2025-07-20']]){
  const {f,say}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-06-01'",'2026-12-15')}`});
  await f.click('.k4-edit summary');await f.fill('#kdate','2025-07-20');await f.click('.k4 [data-act=save]');await f.waitForSelector('.k4-ask');
  await say(`st.keep4.room.announced=${other};api.returned()`);await f.waitForFunction(()=>!document.querySelector('.k4-ask'),null,{timeout:4000});
  assert.equal(await f.$eval('#kdate',e=>e.value),left,other);
 }
});
test('내 4급: 저장이 끝나기 전에 물음의 답이나 지우기를 두 번 눌러도 한 번만 보낸다',{skip},async t=>{
 const {f,calls}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-06-01'",'2026-12-15')}`+onCall('keep4Save','','new Promise(r=>setTimeout(()=>r({ok:true}),250))')});
 await f.click('.k4-edit summary');await f.fill('#kdate','2025-07-20');await f.click('.k4 [data-act=save]');await f.waitForSelector('.k4-ask');
 await f.dblclick('[data-act=typo][data-v=new]');await wait(700);assert.equal((await calls('keep4Save')).length,1,'새 성적이에요');
 await f.waitForFunction(()=>!document.querySelector('.k4-ask'));if(!await f.$eval('.k4-edit',e=>e.open))await f.click('.k4-edit summary');
 await f.dblclick('[data-act=clear]');await wait(700);assert.equal((await calls('keep4Save')).length,2,'지우기');
});
test('내 4급: 발표일과 필요한 날을 함께 고치다 하나만 저장하거나 오타를 물어도, 다른 칸에 적던 날짜가 남는다',{skip},async t=>{
 const SAVE=onCall('keep4Save',"st.keep4.room.announced='2025-12-03'"),NEED=onCall('keep4NeedDates',"st.keep4.room.needDates=['2027-06-01']");
 const start=async(save=SAVE)=>{const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-12-01'",'2026-12-15')}`+save+NEED});await f.click('.k4-edit summary');return f;};
 const val=(f,s)=>f.$eval(s,e=>e.value),opened=f=>f.$eval('.k4-edit',e=>e.open);
 // 발표일을 저장해도 적던 필요한 날이 남고 고치기가 펼쳐져 있다
 let f=await start();await f.fill('#kdate','2025-12-03');await f.fill('[data-need="0"]','2027-06-01');
 await f.click('.k4 [data-act=save]');await f.waitForFunction(()=>document.querySelector('#kdate')?.defaultValue==='2025-12-03');await wait(80);
 assert.equal(await val(f,'[data-need="0"]'),'2027-06-01');assert.equal(await opened(f),true);
 // 이어서 필요한 날까지 저장하면 남은 것이 없으니 접힌다
 await f.click('.k4 [data-act=needs]');await f.waitForFunction(()=>document.querySelector('[data-need="0"]')?.defaultValue==='2027-06-01');await wait(80);assert.equal(await opened(f),false);
 // 필요한 날을 저장해도 적던 발표일이 남는다
 f=await start();await f.fill('#kdate','2025-12-03');await f.fill('[data-need="0"]','2027-06-01');
 await f.click('.k4 [data-act=needs]');await f.waitForFunction(()=>document.querySelector('[data-need="0"]')?.defaultValue==='2027-06-01');await wait(80);
 assert.equal(await val(f,'#kdate'),'2025-12-03');assert.equal(await opened(f),true);
 // 오타인지 묻는 물음이 떠도 적던 필요한 날이 남는다
 f=await start();await f.fill('[data-need="1"]','2027-09-01');await f.fill('#kdate','2026-02-01');await f.click('.k4 [data-act=save]');await f.waitForSelector('.k4-ask');
 assert.equal(await val(f,'[data-need="1"]'),'2027-09-01');assert.equal(await val(f,'#kdate'),'2026-02-01');
 // 발표일을 지우면 지운 칸에는 적던 값이 남지 않는다
 f=await start(onCall('keep4Save',"st.keep4.room.announced=''"));await f.fill('#kdate','2025-12-03');await f.click('.k4 [data-act=clear]');
 await f.waitForFunction(()=>document.querySelector('#kdate')&&!document.querySelector('.k4-rounds'));await wait(80);assert.equal(await val(f,'#kdate'),'');
});
test('내 4급: 이미 끝난 성적을 적으면 빈 날짜 줄 없이 첫 안내 글로 초점이 간다',{skip},async t=>{
 const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:''",'2026-12-15')}`+onCall('keep4Save',"st.keep4.room.announced='2024-11-01'")});
 await f.waitForSelector('#kdate');await f.fill('#kdate','2024-11-01');await f.click('.k4 [data-act=save]');await f.waitForSelector('.k4-top .k4-sub[data-focus]');await wait(80);
 assert.equal(await f.$('.k4-top .k4-date'),null);
 assert.match(await f.evaluate(()=>document.activeElement.matches('.k4-top .k4-sub')?document.activeElement.textContent:''),/끝났어요/);
});
test('내 4급: 날짜 흠을 고쳐 다시 저장하면, 저장하지 못했을 때도 앞의 흠 문구가 남지 않는다',{skip},async t=>{
 const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:''",'2026-12-15')}window.fail.keep4Save={unavailable:true};`});
 await f.waitForSelector('#kdate');await f.click('.k4 [data-act=save]');assert.notEqual(await f.$eval('#kerr',e=>e.textContent),'');
 await f.fill('#kdate','2025-06-20');await f.click('.k4 [data-act=save]');await f.waitForFunction(()=>/저장하지 못/.test(document.body.innerText));
 assert.equal(await f.$eval('#kerr',e=>e.textContent),'');assert.equal(await f.$eval('#kdate',e=>e.value),'2025-06-20');
});
test('내 4급: host가 못 적으면(여는 곳 없음) 적었다고 말하지 않고 적은 날짜를 남긴다',{skip},async t=>{
 const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:''",'2026-12-15')}window.fail.keep4Save={unavailable:true};`});
 await f.waitForSelector('#kdate');await f.fill('#kdate','2025-06-20');await f.click('.k4 [data-act=save]');
 await f.waitForFunction(()=>/저장하지 못/.test(document.body.innerText));
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-06-20');assert.doesNotMatch(await f.evaluate(()=>document.body.innerText),/적어 뒀어요/);
});
test('내 4급: 열어 둔 자세히의 복습 개수도 새 기록을 따라간다',{skip},async t=>{
 const {page,f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2026-08-01'",'2026-12-15')}`});
 await f.waitForFunction(()=>/3개/.test(document.querySelector('#ppbody [data-act=todo]')?.textContent||''));
 await page.evaluate(()=>{window.st.facts.dueCount=1;window.api.show();});
 await f.waitForFunction(()=>/1개/.test(document.querySelector('#ppbody [data-act=todo]')?.textContent||''),null,{timeout:4000});
});
test('내 4급: 기간이 끝난 화면은 발표일 칸이 위에 있고, 접어 둔 칸은 필요한 날이라고만 말한다',{skip},async t=>{
 const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2024-11-01'",'2026-12-15')}`});
 await f.waitForSelector('#kdate');
 assert.equal(await f.$eval('.k4-edit summary',e=>e.textContent),'4급이 필요한 날');
 await f.fill('#kdate','2026-11-20');await f.click('.k4 [data-act=save]');await f.waitForSelector('.k4-ask');
 assert.equal(await f.$eval('.k4-edit',e=>e.open),false,'오타 물음은 위쪽 칸에서 묻는다');
});
test('내 4급: 「4급 따기」로 들어와 발표일을 적고 닫으면 초점이 홈 칸으로 돌아온다',{skip},async t=>{
 const {f}=await open(t,'',{patch:`st.lang='ko';${K4AT("announced:''",'2026-12-15')}`+onCall('keep4Save',"st.keep4.room.announced='2025-06-20'")});
 await f.click('#home [data-k4=get4]');await f.waitForSelector('#paper.on #kdate');
 await f.fill('#kdate','2025-06-20');await f.click('.k4 [data-act=save]');await f.waitForSelector('#paper.on .k4-rounds');
 await f.click('#ppback');await f.waitForFunction(()=>!document.querySelector('#paper.on'));
 assert.equal(await f.evaluate(()=>document.activeElement===document.querySelector('#home [data-k4=open]')),true);
});
test('내 4급: 저녁 거리 사진 위 홈과 밤거리 입체 홈에서는 흰 글씨로 서고, 휴대폰의 글은 칸 폭을 다 쓴다',{skip},async t=>{
 for(const [name,patch] of [['빈 칸',K4AT("announced:''",'2026-12-15')],['고른 회차',K4AT("announced:'2025-04-01',plannedRound:{cycleId:'cy-a',round:110,exam:'2027-01-10',announce:'2027-02-04',at:1}",'2026-12-13')]]){
  const {f}=await open(t,'',{patch:`st.lang='mn';${patch}`});await f.waitForSelector('#home .k4card');
  // WebGL이 없는 기기에서도 보려고, 그려진 칸을 입체판의 윗자리(.t3 .t3-top)에 그대로 옮겨 색만 잰다.
  const got=await f.evaluate(()=>{
   const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).map(Number);return (r*.2126+g*.7152+b*.0722)/255;},card=document.querySelector('#home .k4card');
   const ink=el=>[...el.querySelectorAll('p,span,small,b,button')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>[e.className||e.tagName,lum(getComputedStyle(e).color),lum(getComputedStyle(e).backgroundColor)]);
   const paper=ink(card).filter(r=>!/k4-btn$/.test(r[0]));
   const t3=document.createElement('div');t3.className='t3';t3.innerHTML='<div class="t3-top"></div>';const desk=document.querySelector('#desk');desk.append(t3);desk.classList.add('d3');t3.firstChild.append(card.cloneNode(true));
   const night=ink(t3);t3.remove();desk.classList.remove('d3');
   const open=card.querySelector('.k4-open'),main=card.querySelector('.k4-main'),arrow=card.querySelector('.k4-arrow')?.getBoundingClientRect(),date=card.querySelector('.k4-date')?.getBoundingClientRect();
   return {paper,night,full:open?main.offsetWidth===open.offsetWidth:true,clear:arrow?arrow.top+arrow.height/2<date.top:true,h:card.offsetHeight};
  });
  assert.ok(got.paper.length&&got.paper.every(r=>r[1]>.9),`${name} 사진 위: ${JSON.stringify(got.paper)}`);
  assert.ok(got.night.length&&got.night.every(r=>r[1]>.9),`${name} 밤: ${JSON.stringify(got.night)}`);
  assert.equal(got.full,true,'글이 칸 폭을 다 쓴다');assert.equal(got.clear,true,'화살표는 날짜 줄 위, 제목 줄에 선다');
  assert.ok(got.h<=170,`${name}: 입체 홈이 설 자리를 남긴다(${got.h}px)`);
 }
});
// 바닥선(12-20): 베이지 종이와 알약 단추, 밑줄을 걷고 홈과 「내 4급」 머리에는 저녁 거리, 넓은 화면의 문형 목록 머리에는 도서관 사진을 깐다.
test('바닥선: 종이 화면은 흰 바탕과 8px 단추로 서고 밑줄이 없으며, 사진은 홈과 「내 4급」, 넓은 화면의 문형 목록 머리에만 깔린다',{skip},async t=>{
 const plan=K4AT("announced:'2025-06-10'",'2027-03-01'),plate=el=>/packs\/(phone|pc)\/plate\.webp/.test(getComputedStyle(el).backgroundImage);
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const home=await open(t,'',{viewport,patch:`st.lang='ko';${plan}`});await home.f.waitForSelector('#home .k4card');
  assert.equal(await home.f.$eval('#desk',plate),true,`${viewport.width} 홈 사진`);
  for(const view of ['keep4','topik4','topik4&f=S411','settings','position','review']){
   const {f}=await open(t,`view=${view}`,{viewport,patch:`st.lang='ko';${plan}`});await f.waitForSelector('#paper.on');await wait(120);
   const got=await f.evaluate(()=>{
    const paper=document.querySelector('#paper'),seen=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden',all=[...paper.querySelectorAll('*')].filter(seen);
    return {bg:getComputedStyle(paper).backgroundColor,line:all.filter(el=>getComputedStyle(el).textDecorationLine.includes('underline')).map(el=>el.className||el.tagName),
     pill:all.filter(el=>el.matches('button,a')&&parseFloat(getComputedStyle(el).borderTopLeftRadius)>8&&el.offsetWidth>el.offsetHeight*1.5).map(el=>el.className||el.tagName),
     stage:[...paper.querySelectorAll('*')].filter(el=>/plate\.webp|r-library\.webp/.test(getComputedStyle(el).backgroundImage+getComputedStyle(el,'::before').backgroundImage)).map(el=>el.className)};
   });
   assert.equal(got.bg,'rgb(255, 255, 255)',`${viewport.width} ${view} 바탕`);assert.deepEqual(got.line,[],`${viewport.width} ${view} 밑줄`);assert.deepEqual(got.pill,[],`${viewport.width} ${view} 알약`);
   assert.deepEqual(got.stage,{keep4:['k4-top k4-stage'],topik4:viewport.width>=700?['t4-head t4-stage']:[]}[view]||[],`${viewport.width} ${view} 사진 자리`);
  }
 }
 const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${plan}`});await f.waitForSelector('.k4-stage');
 for(const name of ['phone','pc'])assert.equal(await f.evaluate(async n=>(await fetch(`today3d/packs/${n}/plate.webp`)).status,name),200,`${name} 사진 파일`);
 assert.equal(await f.evaluate(async()=>(await fetch('assets/v2/r-library.webp')).status),200,'도서관 사진 파일');
});
test('내 4급: 성적을 아직 적지 않았어도 풀던 실전 모의는 머리 사진 안에서 바로 이어 푼다',{skip},async t=>{
 const {f,page,calls}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:''",'2026-12-15')}st.fullMock={device:{run:'z9y8x7-w6v5',order:['listening','writing','reading'],closed:['listening'],remainingMs:3960000},rows:[],pending:0,phase:'synced',accepts:true};window.fail.open={ok:true};`});
 await f.waitForSelector('.k4-stage [data-act=fmResume]');assert.equal(await f.$$eval('[data-act=fmResume]',e=>e.length),1);assert.ok(await f.$('#kdate'),'날짜 칸도 그대로 선다');
 await f.click('[data-act=fmResume]');await page.waitForFunction(()=>window.calls.some(c=>c[0]==='open'&&c[1]?.kind==='fullMock'));assert.equal((await calls('open')).length,1);
});
// 넓은 화면은 칸이 좌우로 갈린다: 오른쪽에 주간 계획 물음이 열려도 왼쪽 「고치기」 위의 선과 여백은 남고, 좁은 화면에서는 물음의 아랫선 하나로 갈린다.
test('내 4급: 지난 실전 모의와 「고치기」 위에는 언제나 선이 하나씩 선다',{skip},async t=>{
 const edge=(f,sel,side)=>f.$eval(sel,(e,s)=>parseFloat(getComputedStyle(e)[`border${s}Width`]),side);
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const wide=viewport.width>=1000;
  const past=await open(t,'view=keep4',{viewport,patch:`st.lang='ko';${K4AT("announced:'2025-06-10',plannedRound:{cycleId:'cy-a',round:111,exam:'2027-04-11',announce:'2027-05-31',at:1}",'2027-03-01')}st.fullMock={device:null,rows:[{run:'r8k2pq-x7m4',endedAt:Date.UTC(2027,1,20,12),listening:{correct:32,total:50},reading:{correct:41,total:50},writing:null}],pending:0,phase:'synced',accepts:true};`});
  await past.f.waitForSelector('.k4-fm-past button');
  assert.equal(await edge(past.f,'.k4-full button','Top'),0,`${viewport.width} 머리 사진 바로 아래 줄`);assert.equal(await edge(past.f,'.k4-fm-past button','Top'),1,`${viewport.width} 지난 실전 모의`);
  const {f}=await open(t,'view=keep4',{viewport,patch:`st.lang='ko';${K4AT("announced:'2025-04-01'",'2026-12-13')}`
   +onCall('keep4Choose',"st.keep4.room.plannedRound={cycleId:'cy-a',round:110,exam:'2027-01-10',announce:'2027-02-04',at:1}")
   +onCall('keep4Weekly','',"{ok:true,preview:{aligned:false,reasonsFull:false,weeklyAsk:false,changes:[{field:'reasons',before:[],after:['exam']}]},reasons:[]}")});
  await f.waitForSelector('[data-act=choose][data-r="110"]');await f.click('[data-act=choose][data-r="110"]');await f.waitForSelector('.k4-weekly [data-act=weeklyGo]');
  const gap=await f.evaluate(()=>{const e=document.querySelector('.k4-edit'),a=document.querySelector('.k4-a').getBoundingClientRect();return {left:Math.round(e.getBoundingClientRect().left-a.left),below:Math.round(e.getBoundingClientRect().top-a.bottom)};});
  assert.equal(gap.left,0,`${viewport.width} 「고치기」는 왼쪽 줄에 선다`);
  if(wide){assert.equal(await edge(f,'.k4-edit','Top'),1,'주간 계획을 묻는 동안의 「고치기」 윗선');assert.ok(gap.below>=20,`「고치기」 위 여백 ${gap.below}px`);}
  else assert.equal(await edge(f,'.k4-weekly','Bottom')+await edge(f,'.k4-edit','Top'),1,'물음과 「고치기」 사이의 선은 하나');
 }
});
// 목록의 고르는 줄: 회색 홈마다 흰 판 하나가 고른 칸에만 뜨고, 다른 칸을 고르면 그 판이 옮겨 간다. 움직임 줄이기면 바로 그 칸에 선다.
test('목록의 고르는 줄: 고른 칸에만 흰 판이 뜨고 누르면 옮겨 가며, 움직임 줄이기에서는 바로 선다',{skip},async t=>{
 for(const motion of [true,false]){
  const {f}=await open(t,'view=topik4',{motion,patch:`st.lang='ko'`});await f.waitForSelector('.t4-axis');
  const grooves=()=>f.$$eval('.t4-filter .tabs',els=>els.map(g=>({thumb:g.querySelectorAll('.thumb').length,on:g.querySelector('.tab.on .thumb')?.parentElement.dataset.t,rows:new Set([...g.querySelectorAll('.tab')].map(b=>Math.round(b.getBoundingClientRect().top))).size})));
  assert.deepEqual(await grooves(),[{thumb:1,on:'전체',rows:1},{thumb:1,on:'읽기 · 듣기',rows:1}]);
  const moved=await f.evaluate(()=>{document.querySelector('[data-act=cat][data-v="표현"]').click();const b=document.querySelector('.tab.on[data-act=cat]');return {v:b.dataset.v,run:b.querySelector('.thumb').getAnimations().length,focus:document.activeElement===b,pressed:document.querySelectorAll('.tab[data-act=cat][aria-pressed=true]').length};});
  assert.deepEqual(moved,{v:'표현',run:motion?1:0,focus:true,pressed:1});await wait(400);
  assert.deepEqual((await grooves()).map(g=>g.on),['표현 26','읽기 · 듣기']);
 }
});
// 숫자 다섯이 그대로 상태를 고르는 줄이다: 보이는 수만큼만 목록에 남고, 고른 칸은 굵기로만 또렷해진다(폭은 그대로).
test('목록의 숫자 줄: 전체와 네 상태의 수가 맞고, 누르면 그 수만큼만 남는다',{skip},async t=>{
 const {f}=await open(t,'view=topik4',{patch:`st.lang='ko';st.topik4.answers=[{itemId:'tii-g4-a-001',choice:0,at:1,aided:false,day:'2026-12-01'}]`});await f.waitForSelector('.tab.num');
 const row=()=>f.$$eval('.tab.num',els=>els.map(e=>({n:+e.querySelector('b').textContent,t:e.querySelector('span').textContent,on:e.getAttribute('aria-pressed')==='true',w:Math.round(e.getBoundingClientRect().width),bold:+getComputedStyle(e.querySelector('b')).fontWeight})));
 const first=await row();assert.deepEqual(first.map(x=>[x.t,x.n]),[['전체',67],['아직 안 봄',66],['한 번 더 볼 것',1],['혼자 풂',0],['꿈 장면',16]]);assert.deepEqual(first.map(x=>x.on),[true,false,false,false,false]);
 for(let i=1;i<5;i++){
  await f.evaluate(i=>document.querySelectorAll('.tab.num')[i].click(),i);const now=await row(),shown=(await f.$$('.form')).length;
  assert.deepEqual(now.map(x=>x.on),now.map((_,k)=>k===i),now[i].t);assert.equal(shown,now[i].n,now[i].t);assert.deepEqual(now.map(x=>x.w),first.map(x=>x.w),'누르면 줄이 흔들린다');
  assert.deepEqual(now.map(x=>x.bold>700),now.map(x=>x.on));assert.equal((await f.$('.t4-go'))===null,shown===0);
 }
 // 분류나 영역을 고르면 숫자도 그 안에서 센다: 보이는 수와 누른 뒤 남는 줄이 늘 같다. 분류 단추의 숫자도 같은 기준이다.
 const kinds=()=>f.$$eval('.tab[data-act=cat] i',els=>els.map(e=>+e.textContent)),rowsLeft=async()=>(await f.$$('.form')).length;
 await f.click('.tab.num');assert.deepEqual(await kinds(),[13,17,11,26]);
 for(const [pick,total] of [['[data-act=cat][data-v="조사"]',13],['[data-act=section][data-v=listening]',0],['[data-act=cat][data-v=""]',11]]){
  await f.click(pick);const shown=await row();assert.equal(shown[0].n,total,pick);assert.ok(shown[1].n+shown[2].n+shown[3].n===total&&shown[4].n<=total,pick);
  for(let i=4;i>=0;i--){await f.evaluate(i=>document.querySelectorAll('.tab.num')[i].click(),i);assert.equal(await rowsLeft(),shown[i].n,`${pick} ${shown[i].t}`);}
 }
 for(const i of [4,0]){await f.evaluate(i=>document.querySelectorAll('.tab.num')[i].click(),i);await f.click('[data-act=cat][data-v=""]');const each=await kinds(),all=await rowsLeft();assert.equal(each.reduce((a,b)=>a+b),all);
  for(let k=0;k<4;k++){await f.evaluate(k=>document.querySelectorAll('.tab[data-act=cat]')[k+1].click(),k);assert.equal(await rowsLeft(),each[k],`분류 ${k} 숫자 줄 ${i}`);}
 }
});
// 머리의 날짜는 화면에서 가장 큰 글이다. 달과 날이 두 자리여도 「까지」가 날짜에 붙어 한 줄에 서고, 낱말 가운데서 꺾이지 않는다.
test('내 4급: 가장 긴 날짜도 어느 폭에서나 「까지」까지 한 줄에 선다',{skip},async t=>{
 for(const [width,height] of [[320,700],[360,800],[390,844],[1000,700],[1280,720],[1440,900]]){
  const {f}=await open(t,'view=keep4',{viewport:{width,height},patch:`st.lang='ko';${K4AT("announced:'2028-10-31'",'2029-03-01')}`});await f.waitForSelector('.k4-stage .k4-date');
  const got=await f.$eval('.k4-stage .k4-date',p=>{const note=p.querySelector('small').firstChild,at=(node,a,z)=>{const r=document.createRange();r.setStart(node,a);r.setEnd(node,z);return r.getBoundingClientRect();};
   const day=at(p.querySelector('b').firstChild,0,12),ga=at(note,0,1),ji=at(note,1,2),go=document.querySelector('.k4-do').getBoundingClientRect();
   return {text:p.textContent,line:Math.abs(day.bottom-ga.bottom)<9&&Math.abs(ga.top-ji.top)<2,free:go.top>=day.bottom||go.left-ji.right>=24,over:document.documentElement.scrollWidth-innerWidth};});
  assert.deepEqual(got,{text:'2030년 10월 30일까지 쓸 수 있어요',line:true,free:true,over:0},`${width}`);
 }
});
// 글쇠로 옮겨 다닐 때 머리 사진 위의 흰 단추는 바깥에 흰 테가 선다. 안쪽에 그리면 흰 바탕에 묻힌다.
test('내 4급: 머리의 「이어 풀기」와 다음 단추 모두 초점 테가 단추 바깥에 보인다',{skip},async t=>{
 const {f,page}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-06-10'",'2027-03-01')}st.fullMock={device:{run:'z9y8x7-w6v5',order:['listening','writing','reading'],closed:['listening'],remainingMs:3960000},rows:[],pending:0,phase:'synced',accepts:true};`});
 await f.waitForSelector('.k4-stage [data-act=fmResume]');await f.focus('#ppback');
 for(const act of ['fmResume','todo']){
  await page.keyboard.press('Tab');await wait(60);
  const got=await f.evaluate(()=>{const e=document.activeElement,c=getComputedStyle(e);return {act:e.dataset.act,seen:e.matches(':focus-visible')&&c.outlineStyle!=='none',color:c.outlineColor,out:parseFloat(c.outlineOffset)>0};});
  assert.deepEqual(got,{act,seen:true,color:'rgb(255, 255, 255)',out:true});
 }
});
// 도서관 사진이 깔리는 폭에서는 숫자 다섯이 사진의 어두운 왼쪽에 모인다. 그보다 좁으면 둘 다 없이 흰 바탕이다.
test('목록의 머리: 도서관 사진과 왼쪽에 모은 숫자는 같은 폭에서 함께 선다',{skip},async t=>{
 for(const [width,photo] of [[680,false],[699,false],[700,true],[768,true]]){
  const {f}=await open(t,'view=topik4',{viewport:{width,height:900},patch:`st.lang='ko'`});await f.waitForSelector('.tab.num');
  const got=await f.evaluate(()=>({photo:/r-library/.test(getComputedStyle(document.querySelector('.t4-head')).backgroundImage),right:Math.max(...[...document.querySelectorAll('.tab.num')].map(e=>e.getBoundingClientRect().right))/innerWidth}));
  assert.equal(got.photo,photo,`${width}`);if(photo)assert.ok(got.right<.7,`${width} 숫자 줄이 폭의 ${Math.round(got.right*100)}%까지 간다`);
 }
});
// Fable 최종 검수(12-15): 적던 중에 계정 기록이 잠깐 준비되지 않아도 적은 날짜가 사라지지 않는다.
test('내 4급: 적던 중에 기록을 읽지 못하게 되면 적은 날짜를 두고 맨 위에 까닭만 얹으며, 돌아오면 이어 적어 저장한다',{skip},async t=>{
 const ready=`st.keep4={readState:'ready',room:{...${K4ROOM},announced:'2025-12-01'},ask:null,today:'2027-03-01'};`;
 const {f,calls,say}=await open(t,'view=keep4',{patch:`st.lang='ko';${ready}`});
 await f.waitForSelector('.k4-edit summary');await f.click('.k4-edit summary');await f.fill('#kdate','2025-12-04');
 await say(`st.keep4={readState:'unreadable',room:null,ask:null,today:'2027-03-01'};api.returned()`);
 await f.waitForSelector('.k4-paused');assert.match(await f.$eval('.k4-paused',e=>e.textContent),/계정 기록을 읽지 못했어요/);
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-12-04');assert.equal(await f.$eval('.k4-edit',e=>e.open),true);
 for(const act of ['save','clear','needs','todo','ics'])if(await f.$(`[data-act=${act}]`))await f.$eval(`[data-act=${act}]`,e=>e.click());
 await f.waitForSelector('.toast.on');assert.match(await f.$eval('.toast',e=>e.textContent),/계정 기록을 읽지 못했어요/);
 for(const name of ['keep4Save','keep4NeedDates','open'])assert.deepEqual(await calls(name),[],name);
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-12-04','누른 뒤에도 남는다');assert.equal((await f.$$('.k4-paused')).length,1);
 await say(`${ready}api.returned()`);await f.waitForFunction(()=>!document.querySelector('.k4-paused'));
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-12-04');assert.equal(await f.$eval('.k4-edit',e=>e.open),true);
 await f.click('.k4 [data-act=save]');await wait(80);assert.deepEqual((await calls('keep4Save')).map(r=>r[1]),['2025-12-04']);
});
test('내 4급: 두 기기의 진도가 갈리면 홈 칸과 자세히 모두 고르기 창을 여는 단추가 된다',{skip},async t=>{
 const split=`st.keep4={readState:'conflict',room:null,ask:null,today:'2027-03-01'};`;
 const a=await open(t,'',{patch:`st.lang='ko';${split}`});await a.f.waitForSelector('#home [data-k4=recover]');
 assert.match(await a.f.$eval('#home .k4card',e=>e.textContent),/이어 갈 기록 고르기/);await a.f.click('#home [data-k4=recover]');await wait(80);
 assert.equal((await a.calls('keep4Recover')).length,1);assert.equal(await a.f.$('#paper.on'),null,'막힌 자세히를 열지 않는다');
 const b=await open(t,'view=keep4',{patch:`st.lang='ko';${split}`});await b.f.waitForSelector('.k4 [data-act=recover]');assert.equal(await b.f.$('#kdate'),null);
 await b.f.click('.k4 [data-act=recover]');await wait(80);assert.equal((await b.calls('keep4Recover')).length,1);
 // 열어 둔 자세히에서 갈려도 적던 것 위에 단추가 선다.
 const c=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-12-01'",'2027-03-01')}`});await c.f.waitForSelector('.k4-top');
 await c.say(`${split}api.returned()`);await c.f.waitForSelector('.k4-paused [data-act=recover]');await c.f.click('.k4-paused [data-act=recover]');await wait(80);assert.equal((await c.calls('keep4Recover')).length,1);
});
test('내 4급: 계정 기록을 다시 읽는 중에 저장을 누르면 불러오는 중이라고 말하고, 오타 물음과 적은 날짜를 남긴다',{skip},async t=>{
 const {f,calls,say}=await open(t,'view=keep4',{patch:`st.lang='ko';${K4AT("announced:'2025-06-01'",'2026-12-15')}window.fail.keep4Save={ok:false,error:true,code:'KEEP4_NOT_READY',readState:'loading'};`});
 await f.waitForSelector('.k4-edit summary');await f.click('.k4-edit summary');await f.fill('#kdate','2025-07-01');await f.click('.k4 [data-act=save]');
 await f.waitForSelector('.k4-ask');assert.equal(await f.$eval('#kdate',e=>e.value),'2025-07-01','물음을 그려도 적은 날짜가 남는다');
 await f.click('[data-act=typo][data-v=fix]');await f.waitForSelector('.toast.on');assert.match(await f.$eval('.toast',e=>e.textContent),/불러오는 중/);
 assert.equal(await f.$eval('#kdate',e=>e.value),'2025-07-01');assert.ok(await f.$('.k4-ask'),'묻던 자리가 남는다');
 await say('fail.keep4Save={ok:true}');await f.click('[data-act=typo][data-v=fix]');await wait(80);
 assert.deepEqual((await calls('keep4Save')).map(r=>[r[1],r[2].choice]),[['2025-07-01','fix'],['2025-07-01','fix']],'옛 날짜가 아니라 고친 날짜를 저장한다');
});
test('내 4급: 고른 회차의 접수 기간이 자세히에 있고, 접수 중이면 TOPIK 누리집으로 가는 길이 붙는다',{skip},async t=>{
 const at=today=>K4AT("announced:'2025-06-10',plannedRound:{cycleId:'cy-a',round:111,exam:'2027-04-11',announce:'2027-05-31',at:1}",today);
 for(const [today,reg,link] of [['2027-01-10',/접수1월 26일~2월 1일시험/,0],['2027-01-30',/접수1월 26일~2월 1일지금 접수 중시험/,1],['2027-02-02',null,0]]){
  const {f}=await open(t,'view=keep4',{patch:`st.lang='ko';${at(today)}`});await f.waitForSelector('.k4-round.mine');
  const text=await f.$eval('.k4-round.mine .k4-steps',e=>e.textContent);if(reg)assert.match(text,reg,today);else assert.doesNotMatch(text,/접수/,today);
  assert.equal((await f.$$('.k4-round.mine a[href^="https://www.topik.go.kr"]')).length,link,today);
  assert.equal(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
});
test('내 4급: 불러오는 중에는 물음과 날짜 칸이 없다',{skip},async t=>{
 const {f}=await open(t,'view=keep4',{patch:"st.keep4={readState:'loading',room:null,ask:null,today:'2026-12-14'}"});
 await f.waitForSelector('.k4');assert.equal(await f.$('#kdate'),null);assert.equal(await f.$('[data-act]'),null);
});
test('CA11 · CA8 여는 곳이 없으면 안내판, 못 열면 까닭 한 줄',{skip},async t=>{
 const a=await open(t);await a.f.click('#road');await a.f.waitForSelector('.pp-brief');assert.match(await a.f.$eval('.note',e=>e.textContent),/SYNK LEVEL/);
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
 // 현관 화면의 말도 1초 보이면 센다. 바쁜 PC에서는 현관에 1초 넘게 머물러 같은 말이 먼저 세어졌으므로(12-15), 들어오는 움직임이 시작될 때까지는 탭이 가려진 것으로 둔다.
 const {f}=await open(t,'',{motion:true,patch:`st.facts.studyTimes=[Date.now()-5*86400000]`,before:context=>context.addInitScript(()=>{window.covered=true;Object.defineProperty(Document.prototype,'hidden',{configurable:true,get:()=>window.covered});})});
 const said=()=>f.evaluate(()=>{dispatchEvent(new Event('pagehide'));return localStorage.getItem('synk.world.said.v1:a');});
 // 움직임이 끝난 그 순간의 기록은 화면 안에서 바로 읽는다. 밖에서 물으면 그사이 1초가 지날 수 있다.
 await f.evaluate(()=>{localStorage.clear();const campus=document.querySelector('#campus');let held=false;window.atEnd=new Promise(done=>{setTimeout(()=>done('들어오는 움직임이 끝나지 않았다'),30e3);
  new MutationObserver((_,o)=>{if(campus.classList.contains('hold')){held=true;window.covered=false;return;}if(!held)return;o.disconnect();dispatchEvent(new Event('pagehide'));done(localStorage.getItem('synk.world.said.v1:a'));}).observe(campus,{attributes:true,attributeFilter:['class']});});});
 await f.click('#door');assert.equal(await f.evaluate(()=>window.atEnd),null);
 await wait(1500);for(let i=0;i<40&&!/w3/.test(await said()||'');i++)await wait(200);assert.match(await said()||'',/w3/);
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
test('시험처럼 풀기의 끝 화면: 다시 볼 문형의 이름이 줄 왼쪽에서 시작한다',{skip},async t=>{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const {f}=await open(t,'view=mock',{viewport,patch:`st.lang='ko'`});await f.click('[data-act=go]');for(let i=0;i<10;i++)await f.click('[data-act=next]');await f.waitForSelector('.m-done .form');
  const got=await f.$$eval('.m-done .form',els=>els.map(e=>Math.round(e.querySelector('b').getBoundingClientRect().left-e.getBoundingClientRect().left)));
  assert.equal(got.length,10);assert.deepEqual(got,got.map(()=>0),`${viewport.width}`);
 }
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
// 앱 안 실전 모의 줄(12-18, 장 261217-LIFE-level-in-app-full-mock, HOST.md 8절): 고른 회차 8주 전 구간에서 이 기기에 푸는 회가 있으면 맨 위 「이어 풀기」가,
// 없으면 앱 안 시험장 단추가 서고, 계정의 끝난 회 줄은 「지난 실전 모의 결과」로 선다. 320 · 390 · 1440과 세 말에서 넘침 · 잘림 · 화면 밖 · 가림이 없고,
// 누르면 다리의 open에 fullMock과 누른 줄(resume · mock · result), 8주 구간 여부가 간다.
test('앱 안 실전 모의 줄: 이어 풀기 · 새 회 · 지난 결과가 세 폭과 세 말에서 넘치거나 잘리지 않고, 누르면 다리의 open에 fullMock과 누른 줄이 간다',{skip},async t=>{
 const at=K4AT("announced:'2025-06-10',plannedRound:{cycleId:'cy-a',round:111,exam:'2027-04-11',announce:'2027-05-31',at:1}",'2027-03-01');
 const ROWS="[{run:'r8k2pq-x7m4',endedAt:Date.UTC(2027,1,20,12),listening:{correct:32,total:50},reading:{correct:41,total:50},writing:{points:60,max:100,scored:4,total:4}},{run:'q1w2e3-r4t5',endedAt:Date.UTC(2027,1,6),listening:{correct:28,total:50},reading:{correct:37,total:50},writing:null}]";
 const FIX={
  resume:`st.fullMock={device:{run:'z9y8x7-w6v5',order:['listening','writing','reading'],closed:['listening','writing'],remainingMs:3960000},rows:${ROWS},pending:1,phase:'waiting',accepts:true};`,
  fresh:`st.fullMock={device:null,rows:${ROWS},pending:0,phase:'synced',accepts:true};`,
 };
 const look=()=>{
  const bad=[],vw=document.documentElement.clientWidth,name=el=>String(el.className?.baseVal??el.className)||el.tagName;
  if(document.documentElement.scrollWidth>vw)bad.push(`가로 넘침 ${document.documentElement.scrollWidth-vw}px`);
  for(const el of document.querySelectorAll('.k4-fm *, .k4-full *, .k4-fm-past *, .k4 [role=status]')){
   if(el.closest('svg')||!el.getClientRects().length)continue;const r=el.getBoundingClientRect();
   if(r.left<-.5||r.right>vw+.5)bad.push(`화면 밖 ${name(el)}`);
   if(el.scrollWidth>el.clientWidth+1)bad.push(`잘림 ${name(el)}`);
  }
  for(const b of document.querySelectorAll('[data-act=fmResume],[data-act=fmNew],[data-act=fmPast]')){
   b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(!hit||!b.contains(hit))bad.push(`가려짐 ${b.dataset.act}`);if(r.height<44)bad.push(`작은 단추 ${b.dataset.act} ${Math.round(r.height)}px`);
  }
  return bad;
 };
 let checked=0;
 for(const [width,height] of [[320,700],[390,844],[1440,900]])for(const lang of ['ko','en','mn'])for(const [kind,fix] of Object.entries(FIX)){
  const {f,page}=await open(t,'view=keep4',{viewport:{width,height},patch:`st.lang='${lang}';${at}${fix}`});
  await f.waitForSelector(kind==='resume'?'.k4-fm [data-act=fmResume]':'.k4-full [data-act=fmNew]');
  assert.equal(await f.$(kind==='resume'?'[data-act=fmNew]':'[data-act=fmResume]'),null,`${width} ${lang} ${kind}: 이어 풀기와 새 회 단추는 함께 서지 않는다`);
  assert.ok(await f.$('.k4-fm-past [data-act=fmPast]'),`${width} ${lang} ${kind}: 지난 결과 줄`);
  assert.deepEqual(await f.evaluate(look),[],`${width}×${height} ${lang} ${kind}`);
  // SYNK_SHOTS=<폴더>면 검수 캡처 꼴(<폴더>/후/<폭>/<말>-keep4-<줄>.png · .txt)로 남긴다(검수묶음.mjs 준비 --캡처). 실전 모의 줄이 보이게 그 줄을 가운데로 둔다.
  if(process.env.SYNK_SHOTS){
   const dir=path.join(path.resolve(process.env.SYNK_SHOTS),'후',String(width));(await import('node:fs')).mkdirSync(dir,{recursive:true});
   await f.evaluate(()=>document.querySelector('.k4-fm, .k4-full')?.scrollIntoView({block:'center'}));await page.mouse.move(2,2);await wait(150);
   await page.screenshot({path:path.join(dir,`${lang}-keep4-${kind}.png`)});
   (await import('node:fs')).writeFileSync(path.join(dir,`${lang}-keep4-${kind}.txt`),await f.evaluate(()=>document.querySelector('.k4')?.innerText||document.body.innerText));
  }
  checked++;
 }
 assert.equal(checked,18);
 // 글: 낸 영역과 남은 시간, 끝낸 날과 영역별 값, 계정 저장을 기다리는 줄(한국어 390).
 const a=await open(t,'view=keep4',{patch:`st.lang='ko';${at}${FIX.resume}window.fail.open={ok:true};`});
 await a.f.waitForSelector('[data-act=fmResume]');
 assert.match(await a.f.$eval('[data-act=fmResume]',e=>e.textContent),/풀던 실전 모의시험 이어 풀기.*듣기, 쓰기를 냈어요.*남은 시간 1시간 6분/);
 assert.match(await a.f.$eval('[data-act=fmPast]',e=>e.textContent),/지난 실전 모의시험 결과.*2월 20일.*듣기 32\/50.*읽기 41\/50.*쓰기 60\/100/);
 assert.match(await a.f.$eval('.k4',e=>e.textContent),/계정 저장을 기다리고 있어요/);
 await a.f.click('[data-act=fmResume]');await a.f.click('[data-act=fmPast]');await wait(120);
 assert.deepEqual((await a.calls('open')).map(c=>({kind:c[1].kind,from:c[1].from,canNew:c[1].canNew})),[{kind:'fullMock',from:'resume',canNew:true},{kind:'fullMock',from:'result',canNew:true}]);
 const b=await open(t,'view=keep4',{patch:`st.lang='ko';${at}${FIX.fresh}window.fail.open={ok:true};`});
 await b.f.waitForSelector('[data-act=fmNew]');assert.doesNotMatch(await b.f.$eval('.k4',e=>e.textContent),/계정 저장을 기다리고/);
 await b.f.click('[data-act=fmNew]');await wait(120);
 assert.deepEqual((await b.calls('open')).map(c=>({kind:c[1].kind,from:c[1].from,canNew:c[1].canNew})),[{kind:'fullMock',from:'mock',canNew:true}]);
});
