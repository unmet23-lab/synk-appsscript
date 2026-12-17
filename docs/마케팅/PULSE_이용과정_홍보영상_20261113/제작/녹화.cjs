const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'../../../..');
const {chromium}=require(path.join(ROOT,'node_modules/playwright'));
const OUT=path.join(ROOT,'../SYNK-보관함/홍보/PULSE_앱데모_20261113/소스/recording');fs.mkdirSync(OUT,{recursive:true});
const URL='https://workspace.synk.im/pulse-app/?demo=film';
const only=process.argv[2]?.split(',');
const metadata=only?JSON.parse(fs.readFileSync(path.join(OUT,'meta.json'),'utf8')):[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const cursorScript=()=>{
 const style=document.createElement('style');style.textContent=`#film-pointer{position:fixed;z-index:2147483646;left:0;top:0;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px #0009)}#film-click{position:fixed;pointer-events:none;z-index:2147483645;width:44px;height:44px;border:3px solid #ef4a91;border-radius:50%;opacity:0;margin:-22px}#film-mark{position:fixed;top:0;left:0;width:90px;height:20px;background:#00ff00;z-index:2147483647;pointer-events:none}`;document.head.append(style);
 const cursor=document.createElement('div');cursor.id='film-pointer';cursor.innerHTML='<svg width="26" height="32" viewBox="0 0 26 32"><path d="M2 2L3 27L10 20L15 30L20 27L15 18L25 17Z" fill="white" stroke="#151515" stroke-width="2" stroke-linejoin="round"/></svg>';document.body.append(cursor);
 const ring=document.createElement('div');ring.id='film-click';document.body.append(ring);
 addEventListener('mousemove',e=>{cursor.style.transform=`translate(${e.clientX}px,${e.clientY}px)`});
 addEventListener('mousedown',e=>{ring.style.left=e.clientX+'px';ring.style.top=e.clientY+'px';ring.animate([{opacity:.85,transform:'scale(.5)'},{opacity:0,transform:'scale(1.7)'}],{duration:480,easing:'ease-out'});});
};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 try{
 async function scene(name,setup,action){
  if(only&&!only.includes(name))return;
  const ctx=await browser.newContext({viewport:{width:1600,height:936},deviceScaleFactor:1,bypassCSP:true,recordVideo:{dir:OUT,size:{width:1600,height:936}},locale:'ko-KR',timezoneId:'Asia/Seoul'});
  const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(URL,{waitUntil:'networkidle',timeout:60000});await p.evaluate(()=>document.fonts.ready);
  await setup(p);await p.waitForTimeout(650);await p.evaluate(cursorScript);
  const events=[];let start;
  const click=async loc=>{
   const el=typeof loc==='string'?p.locator(loc):loc;await el.scrollIntoViewIfNeeded();const b=await el.boundingBox();if(!b)throw Error('Missing box '+loc);
   const x=b.x+b.width/2,y=b.y+b.height/2;
   const last=p._filmMouse||{x:1200,y:820};for(let i=1;i<=16;i++){const v=i/16,q=v*v*(3-2*v);await p.mouse.move(last.x+(x-last.x)*q,last.y+(y-last.y)*q);await sleep(12)}p._filmMouse={x,y};
   events.push({time:(Date.now()-start)/1000,x,y});await el.click();await p.waitForTimeout(180);
  };
  await p.evaluate(()=>{const m=document.createElement('div');m.id='film-mark';document.body.append(m)});start=Date.now();
  await action(p,click);const duration=(Date.now()-start)/1000;
  await p.screenshot({path:path.join(OUT,name+'.png')});const vp=await p.video().path();await ctx.close();
  const dst=path.join(OUT,name+'.webm');if(fs.existsSync(dst))fs.copyFileSync(dst,path.join(OUT,name+'-take1.webm'));fs.renameSync(vp,dst);const item={name,video:dst,duration,events,errors};const index=metadata.findIndex(x=>x.name===name);if(index>=0)metadata[index]=item;else metadata.push(item);fs.writeFileSync(path.join(OUT,'meta.json'),JSON.stringify(metadata,null,2));console.log(name,duration.toFixed(2),errors.length?'ERRORS '+errors.join(';'):'OK');
 }
 const nav=(p,name)=>p.locator('.sx-demo-nav').getByRole('button',{name,exact:true}).click();
 const loadedVideo=async p=>{await p.waitForFunction(()=>document.querySelector('#review-video')?.readyState>=2);await p.evaluate(async()=>{const v=document.querySelector('#review-video');v.muted=true;v.currentTime=5.5;await new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.pause()})};
 await scene('intro',async p=>{await nav(p,'영상 확인');await loadedVideo(p)},async(p,click)=>{await p.evaluate(()=>document.querySelector('#review-video').play());for(let i=0;i<7;i++){await p.mouse.move(1250+i*3,600);await p.waitForTimeout(600)}});
 await scene('prepare',async p=>{},async(p,click)=>{
  await click(p.getByPlaceholder('예) 오미톡 오미자 스파클링'));await p.getByPlaceholder('예) 오미톡 오미자 스파클링').pressSequentially('霜の肌理 홀리데이 세트',{delay:55});
  await click(p.getByRole('radio',{name:/화장품/}));await click(p.getByRole('button',{name:'다음',exact:true}));
  await p.getByRole('heading',{name:'어디에 올리고, 얼마나 길게 할까요?'}).waitFor();
  await click(p.getByRole('button',{name:'릴스 · 쇼츠 · 틱톡',exact:true}));await p.waitForTimeout(300);
  await click(p.getByRole('button',{name:'유튜브 · 웹사이트',exact:true}));await p.waitForTimeout(500);
  await click(p.getByRole('button',{name:'유튜브 · 웹사이트',exact:true}));await p.waitForTimeout(1100);
 });
 await scene('direction',p=>nav(p,'방향 고르기'),async(p,click)=>{await p.waitForTimeout(350);await click(p.getByRole('button',{name:'02 얼음 구슬 보기',exact:true}));await p.waitForTimeout(1100);await click(p.getByRole('button',{name:'01 서리꽃 보기',exact:true}));await p.waitForTimeout(900)});
 await scene('cuts',p=>nav(p,'장면 이미지'),async(p,click)=>{for(const label of ['3번 컷, 1.5초','5번 컷, 2.5초','8번 컷, 2.0초']){await click(p.getByRole('option',{name:label,exact:true}));await p.waitForTimeout(650)}});
 await scene('revision',async p=>{await nav(p,'장면 이미지');await p.getByRole('option',{name:'5번 컷, 2.5초',exact:true}).click()},async(p,click)=>{
  await click(p.getByRole('button',{name:'고칠 곳이 있어요',exact:true}));const box=p.getByPlaceholder('예) 강아지가 조금 더 크게 보이면 좋겠어요');await click(box);await box.pressSequentially('제품을 조금 더 크게 보여 주세요.',{delay:62});await p.waitForTimeout(1400);
 });
 await scene('time-note',async p=>{await nav(p,'영상 확인');await loadedVideo(p);await p.evaluate(()=>{document.querySelector('#review-video').currentTime=8})},async(p,click)=>{
  const input=p.getByPlaceholder('이 순간에 남길 의견');await click(input);await input.pressSequentially('이 부분을 더 가까이 보여 주세요.',{delay:60});await p.waitForTimeout(1100);
 });
 await scene('progress',async p=>{
  await nav(p,'저희 차례일 때');
  await p.evaluate(async()=>{
   const {roomView,journalView,mountRoom}=await import('./film-views.mjs');const {DEMO_FILES,DEMO_BRIEF}=await import('./demo-film.mjs');
   const host=document.querySelector('.sx-room').parentElement;
   const pic='/pulse-app/assets/request/sheet-gift-11.webp';
   const base={title:'霜の肌理 홀리데이 세트 15초 광고',number:'DEMO',manager:'PULSE 제작팀',brief:DEMO_BRIEF.slice(0,6),files:DEMO_FILES,others:[],answered:[],canEdit:false,asks:[],state:'make',stage:'make',hasRound:true};
   const draw=posted=>{
    const items=posted?[{id:'n:demo-progress',kind:'progress',who:'staff',name:'PULSE 제작팀',what:'작업 소식',stage:'make',at:'2026-11-13T14:20:00+09:00',text:'제품이 더 크게 보이도록 조정하고 있어요. 뚜껑 위 결정도 가까이 보여 드릴게요.',pictures:[pic]}]:[{id:'m:demo-note',kind:'talk',who:'customer',name:'나',at:'2026-11-13T14:10:00+09:00',text:'제품을 조금 더 크게 보여 주세요.'}];
    host.innerHTML=roomView({...base,...(posted?{news:{id:'demo-progress',pictures:[pic]}}:{})},{journal:journalView({pinned:{asks:[]},items},{place:'column',owner:'PULSE 제작팀'})});
    mountRoom(host,{animate:false,onGo:()=>{},onContact:()=>{}});
   };
   draw(false);window.filmProgressDemo=()=>draw(true);
  });
 },async(p,click)=>{
  await p.waitForTimeout(1000);await p.evaluate(()=>window.filmProgressDemo());await p.waitForTimeout(1600);
  const journal=p.locator('.sx-j-row.is-progress');await journal.scrollIntoViewIfNeeded();await p.waitForTimeout(3000);
 });
 await scene('compare',async p=>{await nav(p,'영상 확인');await loadedVideo(p)},async(p,click)=>{
  await click(p.getByRole('button',{name:'나란히 보기',exact:true}));await p.waitForTimeout(700);
  await click(p.getByRole('button',{name:'재생',exact:true}));for(let i=0;i<7;i++){await p.mouse.move(1250+i*8,430+i*5);await p.waitForTimeout(700)}
 });
 }finally{await browser.close()}
})();
