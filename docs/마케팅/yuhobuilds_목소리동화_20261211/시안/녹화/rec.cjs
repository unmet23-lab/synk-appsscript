// OmniVoice 웹 데모(로그인 없음)에서 동화 글 넣기 → 10초 녹음 넣기 → Generate → 결과를 540×960(2배)로 찍는다.
const path=require('path'), fs=require('fs');
const { chromium } = require(path.resolve('node_modules/playwright'));
const [OUT, REF, STORY, REFTXT] = process.argv.slice(2); const FR=path.join(OUT,'frames'); fs.mkdirSync(FR,{recursive:true});
const frames=[], ev=[]; let t0=Date.now(), P;
const now=()=>+((Date.now()-t0)/1000).toFixed(3);
const log=(n,x={})=>{ev.push({t:now(),n,frame:frames.length,...x}); console.log(n, JSON.stringify(x));};
const snap=async(tag='')=>{const f=String(frames.length).padStart(5,'0')+'.jpg'; await P.screenshot({path:path.join(FR,f),type:'jpeg',quality:90}); frames.push({f,t:now(),tag});};
const burst=async(ms,tag)=>{const e=Date.now()+ms; while(Date.now()<e) await snap(tag);};
const scrollTo=async(y,n,tag)=>{const y0=await P.evaluate(()=>scrollY); for(let i=1;i<=n;i++){ await P.evaluate(v=>window.scrollTo(0,v), y0+(y-y0)*i/n); await snap(tag);} };
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  const ctx=await b.newContext({viewport:{width:540,height:960},deviceScaleFactor:2,locale:'ko-KR'});
  // 로그인 없는 하루 몫(2분)을 앞선 API 시험이 썼으면, 이 Space 주소에만 토큰을 싣는다(현장 노트 허깅페이스 12-01). 토큰은 다른 곳으로 보내지 않고 찍지 않는다.
  if(process.env.REC_PRO==='1'){ const tok=fs.readFileSync(path.join(require('os').homedir(),'.cache/huggingface/token'),'utf8').trim();
    await ctx.route('https://k2-fsa-omnivoice.hf.space/**', r=>r.continue({headers:{...r.request().headers(), authorization:'Bearer '+tok}})); }
  P=await ctx.newPage();
  await P.goto('https://k2-fsa-omnivoice.hf.space/',{waitUntil:'networkidle',timeout:120000});
  await P.waitForTimeout(2500); t0=Date.now(); log('open'); await burst(1200,'첫화면');
  const story=fs.readFileSync(STORY,'utf8').trim();
  const ta=P.locator('textarea').first();
  await scrollTo(220,8,'내림');
  await ta.click(); log('type');
  // 앞 40자는 치는 모습, 나머지는 붙여 넣기
  for(const ch of story.slice(0,40)){ await ta.pressSequentially(ch); await snap('글'); }
  await ta.fill(story); await burst(500,'글');
  await scrollTo(440,8,'내림2');
  await P.locator('input[type=file]').first().setInputFiles(REF); log('uploaded');
  await burst(1800,'녹음');
  await P.locator('textarea').nth(1).fill(REFTXT); log('reftext');
  await scrollTo(760,10,'내림3'); await burst(500,'단추');
  const gen=P.getByRole('button',{name:/Generate/});
  await gen.click(); log('generate');
  let done=false;
  for(let i=0;i<600;i++){ await snap('생성중'); const st=await P.evaluate(()=>{const t=[...document.querySelectorAll('textarea')].pop(); return t?t.value:'';}); if(/Done|完成/.test(st)){done=true; log('done',{st}); break;} if(/error|Error|exceeded/i.test(st)){log('err',{st});break;} const bad=await P.evaluate(()=>[...document.querySelectorAll('.toast-body,.toast-wrap,[data-testid=toast-body]')].map(e=>e.innerText).join(' | ')); if(bad){log('toast',{bad:bad.slice(0,300)}); if(/오류|rror|quota/.test(bad)) break;} }
  await scrollTo(900,8,'결과로'); await burst(2500,'결과');
  fs.writeFileSync(path.join(OUT,'frames.json'),JSON.stringify(frames)); fs.writeFileSync(path.join(OUT,'events.json'),JSON.stringify(ev,null,1));
  console.log('frames',frames.length,'done',done);
  await b.close();
})();
