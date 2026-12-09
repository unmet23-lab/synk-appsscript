// 놀이터에 사진을 넣고 마우스로 기울여 프레임을 찍는다. 사진이 서버로 나가는지 요청을 모두 적는다.
const path=require('path'), fs=require('fs');
const { chromium } = require(path.resolve('node_modules/playwright'));
const [OUT, IMG] = process.argv.slice(2); fs.mkdirSync(OUT,{recursive:true});
(async()=>{
  const b = await chromium.launch({ channel:'chrome', headless:false, args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport:{width:1280,height:1000}, locale:'ko-KR' });
  const P = await ctx.newPage();
  const reqs=[]; let mark=false;
  P.on('request', r=>{ if(mark) reqs.push({m:r.method(), u:r.url().slice(0,150), len:(r.postDataBuffer()||Buffer.alloc(0)).length}); });
  P.on('console', m=>{ if(/error|warn/i.test(m.type())) console.log('console', m.type(), m.text().slice(0,150)); });
  await P.goto('https://img-auto-parallax.vercel.app', { waitUntil:'networkidle', timeout:120000 });
  const fileIn = P.locator('input[type=file]').first();
  await fileIn.evaluate(e=>e.closest('section,div').scrollIntoView({block:'center'}));
  await P.waitForTimeout(3000);
  mark=true; const t0=Date.now();
  await fileIn.setInputFiles(IMG);
  // 넣은 사진이 놓인 요소 찾기
  let el=null;
  for(let i=0;i<240;i++){
    const st = await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>(e.getAttribute('src')||'').startsWith('blob:')||(e.getAttribute('src')||'').startsWith('data:')); return e?{st:e.dataset.state, r:e.dataset.renderer}:null;});
    if(st && st.st==='ready'){ el=st; break; }
    await P.waitForTimeout(250);
  }
  console.log('ready', el, ((Date.now()-t0)/1000)+'s');
  const box = await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>/^(blob|data):/.test(e.getAttribute('src')||'')); e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height, attrs:[...e.attributes].map(a=>a.name+'='+a.value.slice(0,60)).join(' ')};});
  await P.waitForTimeout(800);
  const box2 = await P.evaluate(()=>{const e=[...document.querySelectorAll('img-auto-parallax')].find(e=>/^(blob|data):/.test(e.getAttribute('src')||'')); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height};});
  console.log('box', JSON.stringify(box), JSON.stringify(box2));
  const clip={x:box2.x,y:box2.y,width:box2.w,height:box2.h};
  const sweep = async(tag)=>{ for(const fx of [0.02,0.5,0.98]){ await P.mouse.move(box2.x+box2.w*fx, box2.y+box2.h*0.5,{steps:8}); await P.waitForTimeout(900); await P.screenshot({path:path.join(OUT,`${tag}_${fx}.png`), clip}); } };
  await sweep('기본');
  // 강도 최대
  await P.evaluate(()=>{const r=document.querySelectorAll('input[type=range]')[0]; const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(r,'0.15'); r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true}));});
  await P.waitForTimeout(800);
  await sweep('최대');
  // 깊이 지도
  await P.evaluate(()=>{const c=[...document.querySelectorAll('input[type=checkbox]')].find(c=>/show depth map/.test((c.closest('label,div')||{}).innerText||'')); c.click();});
  await P.waitForTimeout(1500);
  await P.screenshot({path:path.join(OUT,'깊이.png'), clip});
  await P.screenshot({path:path.join(OUT,'전체.png')});
  fs.writeFileSync(path.join(OUT,'요청.json'), JSON.stringify(reqs,null,1));
  console.log('requests after upload', reqs.length, 'POST', reqs.filter(r=>r.m!=='GET').length, 'max body', Math.max(0,...reqs.map(r=>r.len)));
  console.log(reqs.map(r=>r.m+' '+r.u).join('\n'));
  await b.close();
})();
