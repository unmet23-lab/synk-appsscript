// 로컬 페이지에서 setPointer로 기울임을 프레임마다 정해 찍는다.
// node rec_local.cjs <나갈폴더> <strength> <프레임수> <모양:sway|left|right> [fill:0|1]
const path=require('path'), fs=require('fs'), http=require('http');
const { chromium } = require(path.resolve(__dirname,'../../node_modules/playwright'));
const [OUT, STR, N, SHAPE, FILL] = process.argv.slice(2); fs.mkdirSync(OUT,{recursive:true});
const root=path.join(__dirname,'site');
const srv=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]==='/'?'/index.html':q.url.split('?')[0])); if(!fs.existsSync(f)){r.statusCode=404;return r.end();} r.setHeader('Content-Type', f.endsWith('.html')?'text/html':f.endsWith('.mjs')||f.endsWith('.js')?'text/javascript':f.endsWith('.wasm')?'application/wasm':f.endsWith('.jpg')?'image/jpeg':'application/octet-stream'); r.end(fs.readFileSync(f));}).listen(4777);
(async()=>{
  const b = await chromium.launch({ channel:'chrome', headless:false, args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport:{width:1080,height:1920}, deviceScaleFactor:1 });
  const P = await ctx.newPage(); P.on('console',m=>console.log('c:',m.text().slice(0,300))); P.on('response',r=>{if(r.status()>=400)console.log('404',r.url())}); P.on('pageerror',e=>console.log('err',e.message.slice(0,200)));
  await P.goto('http://localhost:4777/', {waitUntil:'load'});
  await P.evaluate((s)=>{const e=document.getElementById('p'); e.setAttribute('strength',s);}, STR);
  const VIEW=process.argv[7]; if(VIEW) await P.evaluate((v)=>document.getElementById('p').setAttribute('view',v),VIEW);
  if (FILL==='0') await P.evaluate(()=>document.getElementById('p').setAttribute('fill','false'));
  for(let i=0;i<240;i++){ const st=await P.evaluate(()=>document.getElementById('p').dataset.state); if(st==='ready') break; await P.waitForTimeout(250); }
  console.log('state', await P.evaluate(()=>[document.getElementById('p').dataset.state, document.getElementById('p').dataset.renderer]));
  const n=+N;
  for(let i=0;i<n;i++){
    const t=i/(n-1);
    let x = SHAPE==='sway' ? Math.sin(t*Math.PI*2) : SHAPE==='left' ? -t : SHAPE==='right'? t : 0;
    await P.evaluate((x)=>document.getElementById('p').setPointer(x,0), x);
    await P.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await P.screenshot({path:path.join(OUT,String(i).padStart(4,'0')+'.jpg'), type:'jpeg', quality:92});
  }
  await b.close(); srv.close();
})();
