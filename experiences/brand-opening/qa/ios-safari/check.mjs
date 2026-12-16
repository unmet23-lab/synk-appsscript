// iOS 시뮬레이터의 Mobile Safari로 synk.im/world 첫 화면의 소리 켜기, 팀 넘김, 화면 돌림을 확인한다. 쓰는 법과 결과는 같은 폴더의 README.md에 있다.
//   node ios-safari/check.mjs    맥에서: 시뮬레이터와 safaridriver (workflow.yml이 부른다)
//   DRY=1 node check.mjs         PC에서: 같은 순서를 Playwright 브라우저로 미리 돌려 점검 순서만 본다
// 라이브 쪽 전체를 열면 맥 가상 기계의 시뮬레이터가 몇 분씩 굳는다. 그래서 synk.im에 올라간 첫 화면 코드(opening.mjs, opening.css)와
// CDN의 필름만 그대로 불러오는 가벼운 쪽을 세우고 그 안에서 표본을 뜬다. 라이브 쪽 전체는 맨 끝에 한 번 열어 화면만 남긴다.
// 순서: 대조 쪽(영상마다 잠금이 있는지) → 길게 누르기 → 세로 → 가로로 바꾸기 → 다시 세로 → 끄기 → 처음부터 가로 → 시작 → 기기를 실제로 돌리기 → 라이브 쪽
import {execFileSync,spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';

const DRY=process.env.DRY==='1';
const OUT=process.env.OUT||'out';fs.mkdirSync(OUT,{recursive:true});
const LIVE=process.env.TARGET||'https://synk.im/world/';
const MODULE=process.env.MODULE||'https://synk.im/world/brand-opening/';
const PORT=4723,WEB_PORT=8123,HOST=`http://synk.test:${WEB_PORT}`;
const CDN='https://cdn.synk.im/site/v1/world-title/';
const RIVET=CDN+'767c84171ff14645/world-title-rivet.mp4',NOCTIN=CDN+'9bb3a70c3dca15ab/world-title-noctin.mp4';
const START=Date.now(),LIMIT_MS=(Number(process.env.LIMIT_MIN)||38)*60_000;
const left=()=>LIMIT_MS-(Date.now()-START);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const log=(...a)=>{const line=`${((Date.now()-START)/1000).toFixed(0).padStart(4)}초 `+a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ');console.log(line);fs.appendFileSync(`${OUT}/log.txt`,line+'\n');};
const sh=(cmd,args,opt={})=>execFileSync(cmd,args,{encoding:'utf8',maxBuffer:64<<20,...opt});
const results=[],ways={};let worked='',deviceName='',stopped=null;
const save=()=>fs.writeFileSync(`${OUT}/result.json`,JSON.stringify({device:deviceName,ways,results,stopped},null,1));
const check=(ok,what,detail='')=>{results.push({ok:!!ok,what,detail});save();log(`${ok?'통과':'실패'} ${what}${detail?' — '+(typeof detail==='string'?detail:JSON.stringify(detail)):''}`);return !!ok;};

// ── 대조 쪽: 첫 영상만 누름으로 소리를 켜고, 3초 뒤 누름 밖에서 둘째 영상 소리를 켠다 ──
const control=unlock=>`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>control</title>
<style>*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}</style>
<button id="b" style="font-size:40px;width:300px;height:160px">on</button><br>
<video id="a" muted playsinline loop width="90" src="${RIVET}"></video><video id="c" muted playsinline loop width="90" src="${NOCTIN}"></video>
<script>
const a=document.getElementById('a'),c=document.getElementById('c'),R=window.R={};
const name=p=>p.then(()=>'ok',e=>e.name);
(async()=>{R.auto=[await name(a.play()),await name(c.play())];})();
document.getElementById('b').addEventListener('click',e=>{
  if(R.clicked)return;R.clicked=true;R.trusted=e.isTrusted;
  ${unlock?'c.play().catch(()=>{});':''}
  a.muted=false;name(a.play()).then(v=>R.first=v);
  setTimeout(()=>{R.beforeSecond={aPaused:a.paused,aTime:a.currentTime,cPaused:c.paused};a.muted=true;c.muted=false;name(c.play()).then(v=>R.second=v);
    setTimeout(()=>{R.after={aPaused:a.paused,aMuted:a.muted,cPaused:c.paused,cMuted:c.muted,cTime:c.currentTime};},1500);},3000);
});
</script>`;

// ── 첫 화면 쪽: 라이브의 첫 화면만 세우고 그 안에서 0.2초마다 표본을 뜬다 ──
const titlePage=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>title</title>
<link rel="stylesheet" href="${MODULE}opening.css"><style>html,body{margin:0;height:100%;background:#000}</style>
<script>window.__err=[];addEventListener('error',e=>__err.push(String(e.message)));addEventListener('unhandledrejection',e=>__err.push('promise '+String(e.reason&&e.reason.message||e.reason)));</script>
<script type="module">
import {mountBrandOpening} from '${MODULE}opening.mjs';
const opening=window.__synkOpening=mountBrandOpening({replay:true});
const R=window.__rec={events:[],samples:[],on:false};
const t0=performance.now(),now=()=>Math.round(performance.now()-t0);
const dialog=document.querySelector('dialog.synk-opening');
for(const v of dialog.querySelectorAll('video')){const team=v.closest('.title-film').dataset.team;for(const n of ['pause','play','playing','volumechange','error','stalled','waiting'])v.addEventListener(n,()=>R.events.push([now(),team,n,v.muted?'음소거':'소리',v.paused?'멈춤':'재생',+v.currentTime.toFixed(2)].join(' ')));}
dialog.querySelector('.opening-sound').addEventListener('click',e=>R.events.push([now(),'단추 click',e.isTrusted?'실제 누름':'코드'].join(' ')),true);
window.__state=()=>{const d=document.querySelector('dialog.synk-opening');if(!d)return {stage:opening.stage(),dialog:false};
 const a=opening.audioStatus(),s=opening.sceneStatus(),b=d.querySelector('.opening-sound');
 return {stage:opening.stage(),dialog:true,w:innerWidth,h:innerHeight,dpr:devicePixelRatio,layout:s.layout,credit:s.credit,audible:d.dataset.audible||'',label:b.textContent.trim(),pressed:b.getAttribute('aria-pressed'),sound:a.enabled,
  films:[...d.querySelectorAll('.title-film')].filter(p=>!p.hidden).map(p=>{const v=p.querySelector('video');return {team:p.dataset.team,paused:v.paused,muted:v.muted,t:+v.currentTime.toFixed(2),rs:v.readyState,size:v.videoWidth+'x'+v.videoHeight,failed:p.dataset.failed!==undefined,full:!!v.webkitDisplayingFullscreen,src:(v.currentSrc||'').split('/').pop()};})};};
// 소리를 켠 동안 소리 나는 필름이 멈추거나 음소거된 시간, 옆 필름이 멈춘 시간을 잰다(가장 길게 이어진 길이).
window.__watchStart=()=>{Object.assign(R,{on:true,from:now(),switches:0,wraps:0,credits:{},last:null,lastTime:0,open:{},max:{},n:0});return true;};
window.__watch=()=>({sec:+((now()-R.from)/1000).toFixed(1),n:R.n,switches:R.switches,wraps:R.wraps,credits:Object.keys(R.credits),max:R.max,open:Object.keys(R.open),state:window.__state()});
window.__watchStop=()=>{const r=window.__watch();R.on=false;return r;};
const span=(name,bad)=>{const t=now();if(bad){if(!R.open[name])R.open[name]=t;R.max[name]=Math.max(R.max[name]||0,t-R.open[name]+200);}else delete R.open[name];};
setInterval(()=>{const s=window.__state();if(!s.dialog||s.stage!=='title')return;
 const loud=s.films.find(f=>f.team===s.audible)||s.films[0];
 R.samples.push([now(),s.layout,s.sound?'켬':'끔',s.audible||'-',s.credit,...s.films.map(f=>f.team+':'+(f.paused?'멈춤':'재생')+'/'+(f.muted?'음소거':'소리')+'@'+f.t)].join(' '));
 if(!R.on)return;R.n++;R.credits[s.credit]=1;
 if(R.last&&s.audible&&s.audible!==R.last)R.switches++;else if(loud&&loud.t+1<R.lastTime)R.wraps++;
 R.last=s.audible;R.lastTime=loud?loud.t:0;
 span('소리가 꺼짐',!s.sound);span('소리 필름이 멈춤',!loud||loud.paused);span('소리 필름이 음소거',!loud||loud.muted);span('필름이 하나라도 멈춤',s.films.some(f=>f.paused));
},200);
window.__mounted=true;
</script></html>`;
// ── 틀 쪽: 첫 화면을 정한 크기의 안쪽 창에 세운다. 크기를 바꾸면 기기를 돌린 것과 같은 길(resize, 화면 방향)을 탄다 ──
const stagePage=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>stage</title>
<style>html,body{margin:0;background:#333;overflow:hidden}iframe{border:0;display:block;transform-origin:0 0;background:#000}</style>
<iframe id="f" allow="autoplay"></iframe><script>
const f=document.getElementById('f');window.setSize=(w,h)=>{const k=Math.min(1,innerWidth/w,innerHeight/h);f.style.width=w+'px';f.style.height=h+'px';f.style.transform='scale('+k+')';return k;};
const q=new URLSearchParams(location.search);setSize(+q.get('w'),+q.get('h'));f.src='/title';
</script>`;
const server=http.createServer((q,s)=>{const p=q.url.split('?')[0];s.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});s.end(p==='/title'?titlePage:p==='/stage'?stagePage:p==='/plain'||p==='/unlock'?control(p==='/unlock'):'ok');}).listen(WEB_PORT,'127.0.0.1');

// ── 기기 층: 맥은 시뮬레이터와 safaridriver, PC는 Playwright ──
let page,shot,rotate,load=()=>'',closeAll=async()=>{};
if(DRY){
  const {createRequire}=await import('node:module');
  const {chromium}=createRequire(import.meta.url)('playwright'); // 작업 사본에 없으면 NODE_PATH로 공용 작업본의 node_modules를 알려 준다
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--autoplay-policy=user-gesture-required','--host-resolver-rules=MAP synk.test 127.0.0.1']});
  const ctx=await browser.newContext({viewport:{width:375,height:548},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage();deviceName='PC 미리 돌리기';
  page={go:url=>pg.goto(url,{waitUntil:'domcontentloaded'}),js:script=>pg.evaluate(s=>new Function(s)(),script),touch:(x,y)=>pg.touchscreen.tap(x,y),key:v=>pg.keyboard.press(v==='\uE007'?'Enter':'Space')};
  shot=name=>pg.screenshot({path:`${OUT}/${name}.png`}).catch(()=>{});
  rotate=async dir=>{await pg.setViewportSize(dir==='left'?{width:667,height:331}:{width:375,height:548});return true;};
  closeAll=()=>browser.close();
}else{
  const json=JSON.parse(sh('xcrun',['simctl','list','-j'],{timeout:600000}));
  const runtimes=json.runtimes.filter(r=>r.isAvailable&&/iOS/.test(r.name)&&(!process.env.IOS||r.version.startsWith(process.env.IOS+'.'))).sort((a,b)=>b.version.localeCompare(a.version,undefined,{numeric:true}));
  const runtime=runtimes[0];let udid='';
  // 가장 작은 화면(SE, 750×1334)을 쓴다. 그릴 화소가 적어 느린 맥 가상 기계에서도 굳지 않는다.
  for(const want of (process.env.DEVICE||'iPhone SE (3rd generation),iPhone 16e,iPhone 17').split(',')){
    const type=json.devicetypes.find(d=>d.name===want);if(!type)continue;
    try{udid=sh('xcrun',['simctl','create','check',type.identifier,runtime.identifier],{timeout:300000}).trim();deviceName=`${want} iOS ${runtime.version}`;break;}catch(e){log('기기 못 만듦',want,String(e.stderr||e.message).slice(0,200));}
  }
  if(!udid){stopped='기기를 만들지 못함';save();process.exit(1);}
  load=()=>{try{return '부하 '+sh('sysctl',['-n','vm.loadavg'],{timeout:20000}).trim();}catch{return '';}};
  log('기기',deviceName,udid);
  sh('xcrun',['simctl','boot',udid],{timeout:600000});sh('xcrun',['simctl','bootstatus',udid,'-b'],{timeout:900000,stdio:'pipe'});log('켜짐',load());
  shot=async name=>{try{sh('xcrun',['simctl','io',udid,'screenshot',`${OUT}/${name}.png`],{stdio:'pipe',timeout:60000});}catch(e){log('캡처 못 함',name,String(e.message).slice(0,120));}};
  // Safari를 먼저 띄워 데우고, 첫 부팅 뒤 밀린 일이 가라앉기를 기다린다
  try{sh('xcrun',['simctl','openurl',udid,`${HOST}/ok`],{timeout:240000,stdio:'pipe'});log('Safari 데우기',load());}catch(e){log('데우기 실패',String(e.stderr||e.message).slice(0,200));}
  for(let i=0;i<16;i++){await sleep(15000);const v=Number((load().match(/[\d.]+/)||[0])[0]);if(i>=3&&v<5)break;}
  log('기다림 끝',load());await shot('01-warm');
  let gui=false;const openGui=()=>{if(!gui){gui=true;try{sh('open',['-a','Simulator','--args','-CurrentDeviceUDID',udid],{timeout:60000});log('시뮬레이터 창 엶');}catch(e){log('창 못 엶',String(e.message).slice(0,160));}}};
  rotate=async dir=>{
    if(!gui){openGui();await sleep(20000);}
    const code=dir==='left'?123:124;
    for(const script of [['-e','tell application "Simulator" to activate','-e','delay 0.6','-e',`tell application "System Events" to key code ${code} using command down`],['-e',`tell application "System Events" to tell process "Simulator" to click menu item "Rotate ${dir==='left'?'Left':'Right'}" of menu "Device" of menu bar 1`]]){
      try{sh('osascript',script,{stdio:'pipe',timeout:30000});return true;}catch(e){log('돌리기 못 함',String(e.stderr||e.message).slice(0,200));}
    }
    return false;
  };
  const driver=spawn('safaridriver',['-p',String(PORT),'--diagnose'],{stdio:['ignore','pipe','pipe']});
  driver.stdout.on('data',d=>log('safaridriver',String(d).trim()));driver.stderr.on('data',d=>log('safaridriver!',String(d).trim().slice(0,300)));
  process.on('exit',()=>{try{driver.kill();}catch{}});
  for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/status`,{signal:AbortSignal.timeout(3000)});if(r.ok){log('safaridriver 준비');break;}}catch{}await sleep(1000);}
  const wd=async(method,path,body,timeout=120000)=>{
    const send=()=>fetch(`http://127.0.0.1:${PORT}${path}`,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
    // 34초 걸린 캡처 바로 뒤의 첫 요청이 끊긴 연결로 나가 떨어진 적이 있다(12-17, iOS 26.5). 두 번 보내도 되는 쪽 열기와 읽기만 한 번 더 보내고, 누름은 다시 보내지 않는다
    const res=await send().catch(async e=>{if(!/fetch failed/.test(String(e.message))||!/\/(url|execute\/sync)$/.test(path))throw e;log('연결이 끊겨 한 번 더 보냄',path.split('/').pop());await sleep(1500);return send();});
    const json=await res.json().catch(()=>({}));
    if(!res.ok||json?.value?.error)throw new Error(`${method} ${path.replace(/session\/[^/]+/,'session')} → ${res.status} ${json?.value?.error||''} ${String(json?.value?.message||'').slice(0,300)}`);
    return json.value;
  };
  let last,s;
  for(let i=0;i<8&&!s;i++){
    if(i===2)openGui();
    try{
      const v=await wd('POST','/session',{capabilities:{alwaysMatch:{browserName:'Safari',platformName:'iOS','safari:useSimulator':true,'safari:deviceUDID':udid}}},240000);
      log('연결',v.capabilities?.['safari:platformVersion']||'',v.capabilities?.browserVersion||'',load());s='/session/'+v.sessionId;
    }catch(e){last=e;log('연결 다시',String(e.message).slice(0,260));await shot('05-session-'+i);await sleep(10000);}
  }
  if(!s){stopped=String(last);save();process.exit(1);}
  page={
    go:url=>wd('POST',s+'/url',{url},240000),
    js:script=>wd('POST',s+'/execute/sync',{script,args:[]}),
    touch:(x,y,hold=0)=>wd('POST',s+'/actions',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'touch'},actions:[{type:'pointerMove',duration:0,origin:'viewport',x:Math.round(x),y:Math.round(y)},{type:'pointerDown',button:0},...(hold?[{type:'pause',duration:hold}]:[]),{type:'pointerUp',button:0}]}]}),
    key:v=>wd('POST',s+'/actions',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value:v},{type:'keyUp',value:v}]}]}),
  };
  closeAll=async()=>{await wd('DELETE',s,undefined,60000).catch(()=>{});driver.kill();};
}

const until=async(fn,ms,step=700)=>{const t=Date.now();let v=null;for(;;){v=await fn().catch(()=>null);if(v)return v;if(Date.now()-t>ms)return null;await sleep(step);}};
// 첫 화면이 안쪽 창에 있으면 그 창을, 바로 열었으면 그 쪽을 본다
const W="const f=document.getElementById('f'),w=f?f.contentWindow:window,d=w.document,box=f?f.getBoundingClientRect():{left:0,top:0},k=f?box.width/parseFloat(f.style.width):1;";
const inner=code=>page.js(W+code);
const state=()=>inner('return w.__state?w.__state():{stage:"none",err:w.__err};');
/** 한 번 누른다. 안 먹었을 때만(done이 거짓) 다른 길로 다시 누른다.
 *  느린 가상 기계에서는 원격 손가락 누름이 0.8초쯤 걸려 아이폰이 길게 누른 것으로 받는다(대조 쪽 단추에서도 같다).
 *  그래서 단추에 초점을 두고 Enter를 누르는 길을 함께 쓴다. 둘 다 사용자가 한 조작으로 인정되고, 쪽은 같은 click을 받는다. */
async function tap(css,done,label){
  // 앞에서 먹은 길이 있으면 그 길부터 쓴다
  const order=(process.env.TAP==='key'||worked==='Enter')?['Enter','Enter','Space','touch','Enter']:worked==='Space'?['Space','Space','Enter','touch']:['touch','Enter','Enter','Space','touch','Enter'];
  for(const [i,way] of order.entries()){
    try{
      if(way==='touch'){const r=await inner(`const b=d.querySelector(${JSON.stringify(css)}).getBoundingClientRect();return [box.left+(b.left+b.width/2)*k,box.top+(b.top+b.height/2)*k];`);await page.touch(r[0],r[1]);}
      else{const at=await inner(`const b=d.querySelector(${JSON.stringify(css)});w.focus();b.focus({preventScroll:true});return [d.activeElement===b,document.activeElement&&document.activeElement.tagName,d.hasFocus()];`);if(!at[0]||!at[2])log('초점',label,at);await page.key(way==='Enter'?'\uE007':' ');}
    }catch(e){log('누르기 오류',label,way,String(e.message).slice(0,200));}
    if(await until(done,way==='touch'?5000:9000,600)){log('누름',label,`${i+1}번째 ${way}`);ways[label]=way;worked=way;return i+1;}
    await page.js('try{getSelection().removeAllRanges()}catch{}return 1;').catch(()=>{});
    log('안 먹음',label,`${i+1}번째 ${way}`);
  }
  await shot('70-miss');
  return 0;
}
const step=async(name,fn)=>{if(left()<60000){log('시간이 모자라 건너뜀',name);results.push({skip:name});return null;}log(`── ${name}`,load());try{return await fn();}catch(e){log('오류',name,String(e.stack||e).slice(0,500));results.push({ok:false,what:`${name}: 점검이 도중에 멈춤`,detail:String(e.message).slice(0,300)});save();await shot('90-error');return null;}};
const dump=async label=>{const r=await inner('const r=w.__rec;return r?{e:r.events.splice(0),s:r.samples.splice(0),err:w.__err}:null;').catch(()=>null);if(!r)return;fs.appendFileSync(`${OUT}/events.txt`,`== ${label}\n${r.e.join('\n')}\n`);fs.appendFileSync(`${OUT}/samples.txt`,`== ${label}\n${r.s.join('\n')}\n`);if(r.err?.length)log('쪽 오류',label,r.err);};

async function openTitle(name,url){
  await page.go(url);
  const ready=await until(async()=>{const s=await state();return s.stage==='title'?s:null;},120000);
  if(!check(ready,`${name}: 제목 화면이 뜬다`,ready?'':await state().catch(String)))return null;
  const playing=await until(async()=>{const s=await state();return s.films?.length&&s.films.every(f=>!f.paused&&f.t>0)?s:null;},90000);
  const s=playing||await state();
  check(playing,`${name}: 소리 없는 필름이 누르지 않아도 화면 안에서 돈다`,s.films);
  check(s.films?.every(f=>f.muted&&!f.full),`${name}: 처음에는 소리가 꺼져 있고 전체 화면으로 튀지 않는다`);
  return s;
}
async function soundOn(name){
  const n=await tap('.opening-sound',async()=>(await state()).sound===true,'소리 켜기');await sleep(1500);
  const s=await state(),loud=s.films.find(f=>f.team===s.audible)||s.films[0];
  check(n&&s.sound===true&&s.pressed==='true',`${name}: 소리 켜기를 누르면 켜진 채로 있다`,{label:s.label,audible:s.audible});
  return check(loud&&!loud.paused&&!loud.muted,`${name}: 소리 나는 필름이 계속 돈다`,s.films);
}
/** 쪽 안에서 뜬 표본으로 본다: 소리 나는 필름이나 옆 필름이 1.5초 넘게 멈추거나 음소거되면 걸린 것이다. */
async function watch(ms,stop){
  await inner('return w.__watchStart();');const t=Date.now();let r=null;
  while(Date.now()-t<ms&&left()>45000){await sleep(DRY?1000:4000);r=await inner('return w.__watch();');if(stop(r))break;}
  r=await inner('return w.__watchStop();');
  const bad=Object.entries(r.max).filter(([,v])=>v>1500).map(([k,v])=>`${k} ${(v/1000).toFixed(1)}초`);
  log('표본',{sec:r.sec,n:r.n,switches:r.switches,wraps:r.wraps,credits:r.credits,max:r.max});
  return {...r,bad};
}
const both=async()=>{const s=await state();const l=s.films.find(f=>f.team===s.audible);return s.sound&&l&&!l.paused&&!l.muted&&s.films.length===2&&s.films.every(f=>!f.paused&&f.rs>=2)?s:null;};
const PASS_MS=DRY?42000:150000;
const TALL='?w=320&h=568',WIDE='640,330';

// 1) 대조: 이 기기에 영상마다 잠금이 있는가(누름 안에서 미리 풀지 않은 둘째 영상은 막혀야 한다)
for(const kind of ['plain','unlock'])await step('대조 '+kind,async()=>{
  await page.go(`${HOST}/${kind}`);await until(()=>page.js('return window.R&&window.R.auto;'),60000);await sleep(1500);
  const n=await tap('#b',()=>page.js('return window.R.clicked===true;'),'대조 '+kind);
  const r=n&&await until(async()=>{const v=await page.js('return window.R;');return v.after?v:null;},40000);
  const v=r||await page.js('return window.R;').catch(String);log(`대조 ${kind}`,v);results.push({control:kind,r:v});save();
});
// 1-2) 손가락으로 길게 눌러도 단추 글자가 선택되지 않는지 본다(고치기 전에는 「켜기」가 선택되고 돋보기가 떴다)
await step('길게 누르기',async()=>{
  const s=await openTitle('길게 누르기',`${HOST}/title`);if(!s)return;
  const r=await inner(`const b=d.querySelector('.opening-sound').getBoundingClientRect();w.getSelection().removeAllRanges();return [b.left+b.width/2,b.top+b.height/2];`);
  await page.touch(r[0],r[1],1200);await sleep(2500);
  const v=await inner(`return {선택된글:String(w.getSelection()),click:w.__rec.events.filter(x=>x.includes('단추 click')).length};`);
  check(!v.선택된글,'길게 눌러도 단추 글자가 선택되지 않는다',v);await shot('30-long');
});
// 2) 세로에서 켜고 가로로 돌렸다가 세로로
await step('세로',async()=>{
  const s=await openTitle('세로',`${HOST}/stage${TALL}`);await shot('10-tall-title');if(!s)return;
  check(s.layout==='tall'&&s.films.length===1,'세로: 이은 한 편만 돈다',{layout:s.layout,w:s.w,h:s.h,dpr:s.dpr,size:s.films[0]?.size,src:s.films[0]?.src});
  await soundOn('세로');await shot('11-tall-sound');
  const r=await watch(PASS_MS,r=>r.wraps>=1&&r.credits.length===2);await dump('세로 소리 켠 뒤');
  check(r.credits.length===2&&r.wraps>=1,'세로: 한 편 안에서 두 팀이 차례로 나오고 처음으로 돌아온다',`이름 ${r.credits.join(', ')}, 되돎 ${r.wraps}번`);
  check(!r.bad.length,'세로: 팀이 바뀌고 한 바퀴를 돌아도 소리와 필름이 이어진다',r.bad);
  await page.js(`return setSize(${WIDE});`);
  const land=await until(async()=>{const s=await state();return s.layout==='wide'?s:null;},30000);await shot('12-turned-wide');
  if(!check(land,'가로로 바뀌면 두 팀이 나란히 선다',land?{w:land.w,h:land.h}:await state().catch(String)))return;
  const ok=await until(both,60000);check(ok,'가로로 바뀐 뒤에도 소리가 이어지고 두 필름이 함께 돈다',(ok||await state()).films);
  const w=await watch(PASS_MS,r=>r.switches>=2);await dump('가로로 바뀐 뒤');await shot('13-wide-pass');
  check(w.switches>=1,'가로: 한 바퀴 뒤 소리가 다른 팀으로 넘어간다',`넘김 ${w.switches}번`);
  check(!w.bad.length,'가로: 팀이 넘어가도 소리가 꺼지거나 필름이 멈추지 않는다',w.bad);
  await page.js('return setSize(320,568);');
  const back=await until(async()=>{const s=await state();return s.layout==='tall'&&s.sound&&!s.films[0].paused&&!s.films[0].muted&&s.films[0].rs>=2?s:null;},60000);
  check(back,'다시 세로로 바뀌어도 소리와 필름이 이어진다',(back||await state()).films);await shot('14-back-tall');await dump('다시 세로');
  const off=await tap('.opening-sound',async()=>(await state()).sound===false,'소리 끄기');await sleep(1500);
  const q=await state();check(off&&q.films.every(f=>f.muted&&!f.paused),'소리 끄기를 누르면 소리만 꺼지고 필름은 돈다',q.films);
});
// 3) 처음부터 가로
await step('처음부터 가로',async()=>{
  const s=await openTitle('처음부터 가로',`${HOST}/stage?w=640&h=330`);await shot('20-wide-title');if(!s)return;
  if(!check(s.layout==='wide'&&s.films.length===2,'처음부터 가로: 두 팀 필름이 함께 돈다',{layout:s.layout,w:s.w,h:s.h,films:s.films.map(f=>f.src)}))return;
  await soundOn('처음부터 가로');
  const r=await watch(PASS_MS,r=>r.switches>=2);await dump('처음부터 가로 소리 켠 뒤');await shot('21-wide-pass');
  check(r.switches>=1,'처음부터 가로: 한 바퀴 뒤 소리가 다른 팀으로 넘어간다',`넘김 ${r.switches}번`);
  check(!r.bad.length,'처음부터 가로: 넘어가도 소리와 두 필름이 이어진다',r.bad);
  const n=await tap('.opening-enter',async()=>(await state()).dialog===false,'시작');check(n,'시작을 누르면 첫 화면이 닫힌다');
});
// 4) 기기를 실제로 돌린다
await step('기기를 실제로 돌리기',async()=>{
  const s=await openTitle('기기 세로',`${HOST}/title`);if(!s)return;await shot('40-device-tall');
  await soundOn('기기 세로');await rotate('left');
  const land=await until(async()=>{const s=await state();return s.layout==='wide'?s:null;},45000);await shot('41-device-wide');
  if(!land){log('돌리지 못함',await state().catch(String));results.push({skip:'기기 돌리기가 안 됨'});return;}
  const ok=await until(both,60000);check(ok,'기기를 가로로 돌린 뒤에도 소리가 이어지고 두 필름이 함께 돈다',(ok||await state()).films);
  const r=await watch(PASS_MS,r=>r.switches>=1);await dump('기기를 가로로 돌린 뒤');
  check(r.switches>=1,'기기 가로: 한 바퀴 뒤 소리가 다른 팀으로 넘어간다',`넘김 ${r.switches}번`);check(!r.bad.length,'기기 가로: 넘어가도 소리와 두 필름이 이어진다',r.bad);
  await rotate('right');await until(async()=>(await state()).layout==='tall',30000);
});
// 5) 라이브 쪽 전체. 느린 기계에서는 굳을 수 있어 맨 끝에 두고, 화면만 남긴다
await step('라이브 쪽 전체',async()=>{
  await page.go(LIVE);await sleep(12000);await shot('50-live');
  const s=await until(()=>page.js("const o=window.__synkOpening;return o&&o.stage()==='title'?{stage:o.stage(),scene:o.sceneStatus(),audio:o.audioStatus(),w:innerWidth,h:innerHeight}:null;"),120000);
  log('라이브 쪽',s);results.push({live:s});await shot('51-live-title');
});
const bad=results.filter(r=>r.ok===false);save();
log(`합계 ${results.filter(r=>r.ok!==undefined).length}개, 실패 ${bad.length}개`);
server.close();await closeAll();
process.exit(bad.length?1:0);
