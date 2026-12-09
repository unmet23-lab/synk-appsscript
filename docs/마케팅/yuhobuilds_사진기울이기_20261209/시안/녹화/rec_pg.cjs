// 실제 놀이터(img-auto-parallax.vercel.app)에서 사진 넣기 → 준비 → 기울이기를 540×960(2배)로 찍는다.
const path=require('path'), fs=require('fs');
const { chromium } = require(path.resolve('node_modules/playwright'));
const [OUT, IMG] = process.argv.slice(2); const FR=path.join(OUT,'frames'); fs.mkdirSync(FR,{recursive:true});
const frames=[], ev=[]; let t0=Date.now(), P;
const now=()=>+((Date.now()-t0)/1000).toFixed(3);
const log=(n,x={})=>{ev.push({t:now(),n,frame:frames.length,...x}); console.log(n, JSON.stringify(x));};
const snap=async(tag='')=>{const f=String(frames.length).padStart(5,'0')+'.jpg'; await P.screenshot({path:path.join(FR,f),type:'jpeg',quality:90}); frames.push({f,t:now(),tag});};
const burst=async(ms,tag)=>{const e=Date.now()+ms; while(Date.now()<e) await snap(tag);};
(async()=>{
  const b = await chromium.launch({ channel:'chrome', headless:false, args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport:{width:540,height:960}, deviceScaleFactor:2, locale:'ko-KR' });
  P = await ctx.newPage();
  const reqs=[]; let mark=false; P.on('request', r=>{ if(mark) reqs.push({m:r.method(), u:r.url().slice(0,120), len:(r.postDataBuffer()||Buffer.alloc(0)).length}); });
  await P.goto('https://img-auto-parallax.vercel.app', { waitUntil:'networkidle', timeout:120000 });
  await P.waitForTimeout(2500); t0=Date.now(); log('open'); await burst(1500,'첫화면');
  // 놀이터로 내려가기
  const fileIn = P.locator('input[type=file]').first();
  const pgY = await P.evaluate(()=>{const e=[...document.querySelectorAll('h2,h3')].find(h=>/Playground/.test(h.textContent)); return e? e.getBoundingClientRect().top+scrollY-20 : 0;});
  for(let i=1;i<=12;i++){ await P.evaluate(([y,k])=>scrollTo(0,y*k/12),[pgY,i]); await snap('내림'); }
  await burst(800,'놀이터');
  // 드롭 칸 위치
  const dz = await fileIn.evaluate(e=>{const c=e.closest('label')||e.parentElement; const r=c.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,txt:c.innerText.slice(0,80)};});
  log('dropzone', dz); await burst(600,'드롭칸');
  mark=true; await fileIn.setInputFiles(IMG); log('uploaded');
  let ready=false;
  for(let i=0;i<400;i++){ await snap('처리중'); const st=await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>/^(blob|data):/.test(e.getAttribute('src')||'')); return e&&e.dataset.state;}); if(st==='ready'){ready=true;break;} }
  log('ready',{ready});
  const box = await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>/^(blob|data):/.test(e.getAttribute('src')||'')); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height};});
  log('box',box);
  if (box.y<0 || box.y+box.h>960) { await P.evaluate((dy)=>scrollBy(0,dy), box.y-60); }
  const box2 = await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>/^(blob|data):/.test(e.getAttribute('src')||'')); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height};});
  log('box2',box2); await burst(500,'결과');
  for (const fx of [0.5,0.05,0.95,0.05,0.95,0.5]) { await P.mouse.move(box2.x+box2.w*fx, box2.y+box2.h*0.5,{steps:4}); log('mouse',{fx}); await burst(700,'기울임'); }
  fs.writeFileSync(path.join(OUT,'frames.json'),JSON.stringify(frames)); fs.writeFileSync(path.join(OUT,'events.json'),JSON.stringify(ev,null,1)); fs.writeFileSync(path.join(OUT,'요청.json'),JSON.stringify(reqs,null,1));
  console.log('frames',frames.length,'reqs',reqs.length,'nonGET',reqs.filter(r=>r.m!=='GET').length);
  await b.close();
})();
