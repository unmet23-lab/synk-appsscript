'use strict';
// 검정 구 얼굴(PC 클라이언트 1단계)의 실제 Chromium 흐름 시험. 1단계_구현설계.md 15절의 흐름 1~15를 사람처럼 누른다.
// 숨은 Electron 창에 실제 synk-desktop://platform/index.html을 띄우고 합성 다리(orb-face-fixture.cjs)로 인증 · 배정 · 초대 · 구독 자료를 준다.
// 바깥 요청은 모두 막고, 콘솔 오류와 막힌 요청이 0인지 본다. 결과 JSON과 캡처는 git 밖 폴더에 쓴다.
// 돌지 않는 것: 11번의 「창이 숨은 채 켬」(숨은 시험 창도 document.hidden이 거짓이라 흉내 낼 수 없다), 8번의 진입 오류 화면
// (실제 호스트는 배정 조회 실패와 예외에도 솔리오로 보내고, 진입 오류는 계정이 바뀌는 경합에서만 생긴다). 둘 다 컨트롤러 시험(orb-face.test.mjs)이 본다.
//   node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>   (ORB_QA_ONLY=19 처럼 차례 하나만)
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const PREFIX='synk-orb-face-qa-';
if(!process.versions.electron){
  const {spawnSync}=require('node:child_process');
  const out=path.resolve(process.argv[2]||path.join(root,'..','.tmp','pc-client-orb-step1-20261116','qa'));
  fs.mkdirSync(out,{recursive:true});
  const runs=[];
  // 한 판(mode)의 한도는 90분이다. main은 차례가 늘어 10분을 넘겼고(계정 건강 19번을 더한 11-20), 12-13에는 하위 흐름(todo · inbox · office-* …)까지 다 돌면 50분 가까이 걸려
  // 20분 한도에서 ETIMEDOUT으로 끊겼다(메뉴 정리 1단계 full2). 결과 한 줄(SYNK_ORB_QA)도 1MB 기본 한도에 가까워 넉넉히 받는다
  // 거래 장부(deal)는 본체 판에서만 돈다(solio-deal-browser-qa.cjs)
  const modes=/^(?:card(?:-before)?|deal|office3d|reply|work|tax-(?:day|rest|card|part|income|whole|wage|bill|receipt|year))$/.test(process.env.ORB_QA_ONLY||'')?['main']:['main','nowebgl','nocanvas'];
  for(const mode of modes){
    const profile=fs.mkdtempSync(path.join(os.tmpdir(),PREFIX));
    try{
      const run=spawnSync(require('electron'),[__filename,'--profile='+profile,'--out='+out,'--mode='+mode],{cwd:root,encoding:'utf8',windowsHide:true,timeout:5400000,maxBuffer:64*1024*1024});
      const line=run.stdout?.split(/\r?\n/).find(value=>value.startsWith('SYNK_ORB_QA '));
      runs.push(line?JSON.parse(line.slice('SYNK_ORB_QA '.length)):{ok:false,mode,error:run.error?.message||'NO_RESULT',stderr:run.stderr?.slice(-3000),stdout:run.stdout?.slice(-2000)});
    }finally{
      if(path.dirname(path.resolve(profile))!==path.resolve(os.tmpdir())||!path.basename(profile).startsWith(PREFIX))throw Error('Unsafe temporary profile');
      fs.rmSync(profile,{recursive:true,force:true,maxRetries:20,retryDelay:300});
    }
  }
  const result={ok:runs.every(r=>r.ok),runs};
  fs.writeFileSync(path.join(out,'orb-face-qa.json'),JSON.stringify(result,null,2)+'\n');
  process.stdout.write(JSON.stringify({ok:result.ok,out,runs:runs.map(r=>({mode:r.mode,ok:r.ok,checks:r.checks?.length,failed:r.checks?.filter(c=>!c.ok).map(c=>({name:c.name,...c.detail})),error:r.error,stderr:r.stderr,consoleErrors:r.consoleErrors,blockedRequests:r.blockedRequests,timings:r.timings}))},null,2)+'\n');
  if(!result.ok)process.exitCode=1;
}else{
  const {app,BrowserWindow,protocol,session,Menu,ipcMain}=require('electron'),{createNativeContent}=require('../src/native-content.cjs'),{preferences}=require('../src/security.cjs');
  const arg=name=>process.argv.find(v=>v.startsWith('--'+name+'='))?.slice(name.length+3);
  const profile=arg('profile'),out=arg('out'),mode=arg('mode')||'main';
  if(!profile||!path.basename(profile).startsWith(PREFIX)||path.dirname(profile)!==os.tmpdir())require('./electron-child-guard.cjs').refuse(__filename,'Isolated profile required');
  app.enableSandbox();app.setPath('userData',profile);app.commandLine.appendSwitch('force-device-scale-factor','1');
  protocol.registerSchemesAsPrivileged([{scheme:'synk-desktop',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
  // 흐름마다 창을 닫고 새로 연다. 열린 창이 0개가 되는 순간 앱이 끝나지 않게 한다
  app.on('window-all-closed',()=>{});
  const ACCOUNT='20000000-0000-4000-8000-000000000002',GEN='10000000-0000-4000-8000-000000000001';
  const signedIn=(purpose='none',n=1)=>({configured:true,status:'signed-in',signedIn:true,sessionGeneration:10+n,accountGeneration:GEN,account:{synk_user_id:ACCOUNT,display_name:'합성 회원'},onboarding:{purpose},library:{status:'ready',appIds:['messenger']}});
  const signedOut={configured:true,status:'signed-out',signedIn:false,sessionGeneration:1,accountGeneration:'90000000-0000-4000-8000-000000000009'};
  const now=Date.now(),H=3600e3,D=864e5;
  const row=(id,service,used,resetsAt,extra={})=>({id,service,source:'auto',label:service,kind:'weekly',state:'ok',plan:'pro',email:'member@example.com',live:{readAt:now-5*60e3,weekly:{usedPercent:used,resetsAt}},...extra});
  const subsReady={ok:true,seq:1,rows:[row('r-claude','claude',36,now+3*D),row('r-gpt','gpt',88,now+5*D),row('r-gemini','gemini',12,now+6*D),{id:'r-hf',service:'higgsfield',source:'auto',label:'Higgsfield',kind:'credit',state:'ok',plan:'plus',billDay:3,live:{readAt:now,credits:1240,planCredits:3000}}],check:{at:now-5*60e3},checking:false,usage:{accounts:{'r-claude':{rate3:5},'r-gpt':{rate3:10},'r-gemini':{rate3:2}}},prices:null};
  const subsNone={ok:true,seq:1,rows:[],check:{at:now-60e3},checking:false,usage:{accounts:{}}};
  // 2단계 첫 조각(17번): 계정 여럿(이 PC에 없는 계정, 다시 로그인, 못 읽음 포함), 지난 7일, 요금, 환율이 있는 구독 자료
  const days7=[null,{v:10},{v:20},{v:0},{v:14},{v:12},{v:5}];
  const subsRich={ok:true,seq:1,rows:[row('r-claude','claude',36,now+3*D,{email:'work@example.com',price:290000,currency:'KRW',billDay:2}),row('r-claude-2','claude',0,now+3*D,{email:'home@example.com',state:'needs-login'}),row('r-claude-3','claude',0,now+3*D,{email:'lab@example.com',state:'error'}),row('r-gpt','gpt',88,now+5*D),row('r-gemini','gemini',12,now+6*D,{email:'g@example.com'}),row('r-gemini-away','gemini',20,now+6*D,{email:'away@example.com',state:'elsewhere'}),{id:'r-hf',service:'higgsfield',source:'auto',label:'Higgsfield',kind:'credit',state:'ok',plan:'plus',billDay:3,live:{readAt:now,credits:1240,planCredits:3000}}],check:{at:now-5*60e3},checking:false,usage:{accounts:{'r-claude':{rate3:5},'r-gpt':{rate3:10},'r-gemini':{rate3:2}},services:{claude:{kind:'pct',days:days7,dayAvg:13.6},gpt:{kind:'pct',days:days7,dayAvg:9.2}}},prices:{services:{claude:{checked:new Date(now-5*D).toISOString().slice(0,10),currency:'USD',krVat:0.1,plans:{pro:{month:20}}}}},settings:{usdKrw:1400}};
  const subsOld={...subsReady,check:{at:now-7*H}};
  // 방문자 분석 요약(합성 숫자). 구글 검색어 하나에 태그를 넣어 화면이 글자로만 넣는지 본다(사이트방문 설계 6절)
  const day=k=>new Date(now-k*D).toISOString().slice(0,10);
  const visitSummary=()=>({판:1,만든때:new Date(now-H).toISOString(),기간날수:7,세는쪽:Array.from({length:15},(_,i)=>'/p'+i+'/'),안세는쪽:['/a/','/b/','/c/','/d/','/e/'],
    방문:{상태:'됨',까닭:null,받은때:new Date(now).toISOString(),켠날:day(10),마지막기록:new Date(now-2*H).toISOString(),사람:12,앞사람:9,본쪽:20,다시연쪽:0,버림:0,급증:null,
      갈래:[{이름:'검색',수:3},{이름:'SNS',수:6},{이름:'AI 답변',수:1},{이름:'직접',수:2},{이름:'다른 사이트',수:0}],
      들어온곳:[{이름:'인스타그램',수:6},{이름:'구글',수:3}],첫쪽:[{쪽:'/',이름:'홈',수:8}],날마다:[1,2,0,3,2,2,2].map((수,i)=>({날:day(6-i),수})),AI방문:1},
    쪽:{상태:'됨',까닭:null,쪽들:[{쪽:'/',이름:'홈',본수:14,떠남수:9,머문시간:'30초~1분',끝까지:0.333,떠남비율:0.5},{쪽:'/pulse/',이름:'PULSE',본수:4,떠남수:2,머문시간:null,끝까지:null,떠남비율:null}]},
    행동:{상태:'됨',까닭:null,문의:{합:1,나눔:[{이름:'문의 메일',수:1},{이름:'문의 양식',수:0}]},앱받기:{합:2,나눔:[{이름:'앱 받기(Windows)',수:2},{이름:'앱 받기(Mac)',수:0}]},문의비율:null,앱받기비율:null,처음들어온곳별:[{갈래:'SNS',문의:1,앱받기:2}]},
    목적:{상태:'됨',까닭:null,방문:5,고른방문:2,고른칸:[{이름:'PULSE · 광고·영상',수:2}]},
    검색:{구글:{상태:'됨',까닭:null,시작:day(28),끝:day(1),노출:1140,클릭:8,평균순위:9.5,앞:{노출:900,클릭:5,평균순위:11},검색어:[{말:'<img src=x onerror=window.__visXss=1>',노출:40,클릭:0},{말:'synk',노출:681,클릭:2}],쪽:[{쪽:'/',노출:317,클릭:3}]},
      네이버:{상태:'등록 전',까닭:'네이버 서치어드바이저에 아직 등록하지 않았습니다.'}},
    AI:{상태:'됨',까닭:null,회차날:day(1),서비스:[{이름:'Claude',설명:'웹 검색을 켠 답',일반질문:24,답받음:24,언급:0,인용:0,브랜드질문:6,브랜드답받음:6,브랜드인용:5},{이름:'Gemini',설명:'검색 없이 기억으로 답한 값',일반질문:24,답받음:22,언급:1,인용:0,브랜드질문:6,브랜드답받음:6,브랜드인용:1}],
      앞회차:{날:day(8),서비스:[{이름:'Claude',언급:0,답받음:24}]},멈춤:{},AI방문:1}});
  // 아직 숫자가 없는 요약: 줄을 숨기지 않고 「측정 전」과 까닭 한 줄로 둔다(빠진 값을 0으로 보이지 않는다)
  const visitEarly=()=>({판:1,만든때:new Date(now-H).toISOString(),기간날수:7,세는쪽:Array.from({length:15},(_,i)=>'/p'+i+'/'),안세는쪽:['/a/','/b/','/c/','/d/','/e/'],
    방문:{상태:'측정 전',까닭:'방문 기록을 켠 뒤 첫 하루를 모으는 중입니다.'},쪽:{상태:'측정 전',까닭:'방문 기록을 켠 뒤 첫 하루를 모으는 중입니다.'},행동:{상태:'측정 전',까닭:'방문 기록을 켠 뒤 첫 하루를 모으는 중입니다.'},
    검색:{구글:{상태:'권한 기다림',까닭:'서치콘솔 읽기 권한을 기다리고 있습니다.'},네이버:{상태:'등록 전',까닭:'네이버 서치어드바이저에 아직 등록하지 않았습니다.'}},AI:{상태:'측정 전',까닭:'아직 물은 회차가 없습니다.'}});
  app.whenReady().then(async()=>{
    const checks=[],consoleErrors=[],blockedRequests=[],timings={},loadFailures=[];let shot=0;
    const check=(name,ok,detail={})=>{checks.push({name,ok:!!ok,detail});};
    // ORB_QA_ONLY=8,11 처럼 주면 그 차례만 돈다(고친 뒤 빨리 다시 볼 때). 비우면 모두 돈다
    const ONLY=String(process.env.ORB_QA_ONLY||'').split(',').map(s=>s.trim()).filter(Boolean);const only=id=>!ONLY.length||ONLY.includes(id);
    Menu.setApplicationMenu(null);
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    // 솔리오 표준은 창마다 진짜 한 길 하나가 답한다(solio-std-desk.cjs). 창이 닫히면 함께 치운다
    const {createStdDesk}=require('./solio-std-desk.cjs'),stdDesks=new Map();
    const stdDesk=wc=>{let desk=stdDesks.get(wc.id);if(!desk){desk=createStdDesk({changed:value=>{if(!wc.isDestroyed())wc.send('orb-qa-std-changed',value);}});stdDesks.set(wc.id,desk);wc.once('destroyed',()=>{stdDesks.delete(wc.id);void desk.close();});}return desk;};
    ipcMain.handle('orb-qa-std',(event,...asked)=>stdDesk(event.sender).call(...asked));
    ipcMain.handle('orb-qa-std-set',(event,to)=>{stdDesk(event.sender).reset(to);});
    async function open({width=1440,height=900,partition,cards=false,community=false,calm=false,shortform=false,audit=false,revenue=false,starter=false,bots=false,calls=false,officeDev=false,plan=false,hand=false,work=false,deck=false,mail=false,tax=false,swap=null}={}){
      const ses=session.fromPartition(partition||('orb-qa-'+Date.now()+Math.random()));
      ses.setPermissionRequestHandler((_c,_p,cb)=>cb(false));ses.setPermissionCheckHandler(()=>false);
      if(!ses.__orbQa){ses.__orbQa=true;ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(details,cb)=>{blockedRequests.push(details.url);cb({cancel:true});});const content=createNativeContent({appRoot:root});ses.protocol.handle('synk-desktop',swap?req=>swap(req,content):content);}
      const args=mode==='nowebgl'?['--orb-qa-no-webgl']:mode==='nocanvas'?['--orb-qa-no-canvas']:[];
      if(cards)args.push('--orb-qa-cards');
      if(community)args.push('--orb-qa-community');
      if(calm)args.push('--orb-qa-calm');
      if(shortform)args.push('--orb-qa-shortform');
      if(audit)args.push('--orb-qa-audit');
      if(revenue)args.push('--orb-qa-revenue');
      if(starter)args.push('--orb-qa-starter');
      if(bots)args.push('--orb-qa-bots');
      if(calls)args.push('--orb-qa-calls');
      if(officeDev)args.push('--orb-qa-office-dev');
      if(plan)args.push('--orb-qa-plan');
      if(work)args.push('--orb-qa-work');
      if(deck)args.push('--orb-qa-deck');
      if(mail)args.push('--orb-qa-mail');
      if(tax)args.push('--orb-qa-tax');
      if(hand)args.push('--orb-qa-hand');
      const win=new BrowserWindow({width,height,useContentSize:true,show:false,frame:false,backgroundColor:'#000000',webPreferences:{...preferences(path.join(__dirname,'orb-face-fixture.cjs')),session:ses,backgroundThrottling:false,additionalArguments:args}});
      // 화면 없는 Linux(ozone headless)의 숨은 창은 1×1로 시작한다. 만든 크기를 한 번 더 준다(Windows · macOS에서는 이미 그 크기라 바뀌는 것이 없다)
      if(win.getContentSize().join('x')!==width+'x'+height)win.setContentSize(width,height);
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      win.webContents.on('console-message',details=>{if(details.level==='error')consoleErrors.push(String(details.message).slice(0,300));});
      win.webContents.on('render-process-gone',(_e,details)=>{consoleErrors.push('render-process-gone '+details.reason);});
      win.webContents.on('did-fail-load',(_e,code,desc,url,main)=>{if(main)loadFailures.push({code,desc,url});});
      const js=script=>win.webContents.executeJavaScript(script);
      return {win,js,ses};
    }
    // 불러오기가 멈춤 신호로 끝나도 화면이 실제로 떴으면 잇는다(몇 번 그랬는지 적는다)
    async function load(w){
      try{await w.win.loadURL('synk-desktop://platform/index.html');}
      catch(error){for(let i=0;i<100;i++){if(await w.js('typeof window.__orbFixture==="object"&&!!document.getElementById("portal-entry")').catch(()=>false)){timings.loadStoppedEarly=(timings.loadStoppedEarly||0)+1;return;}await wait(50);}throw error;}
    }
    async function boot(w,config,{restore=null,restoreAfter=0,fold=false}={}){
      const t0=Date.now();
      await load(w);
      await w.js('window.__orbFixture.configure('+JSON.stringify(config||{})+')');
      // 11-20부터 구독 줄은 「상세내역」 안에 접혀 있다(솔리오 구독 비서 설계 3.5). 줄을 누르는 앞 흐름은 상세내역을 한 번 펼친 채로 본다.
      // 자바스크립트 click이라 초점은 옮기지 않는다. 접힌 판 자체는 20번이 fold:true로 본다
      // 앞 흐름은 줄의 자리(포인터 사건을 보내는 좌표)를 옛 판 그대로 재므로, 비서 판은 그 흐름에서만 감춘다
      if(!fold)await w.js("(()=>{if(window.__detailsAuto)return true;window.__detailsAuto=1;const st=document.createElement('style');st.textContent='#portal-entry [data-brief],#portal-entry [data-details-top],#portal-entry [data-board],#portal-entry [data-rep-h],#portal-entry [data-say-tag]{display:none!important}#portal-entry .room.boarded:not([hidden]){display:block!important}#portal-entry .room.boarded .say{display:block!important;font:var(--display)!important;letter-spacing:-.018em!important;max-width:21em!important}#portal-entry .room.boarded .say .then{margin-top:0!important;font:inherit!important;color:var(--dim)!important}';document.head.appendChild(st);const t=setInterval(()=>{const b=document.querySelector('#portal-entry [data-details]');if(b&&!b.hidden&&b.getAttribute('aria-expanded')!=='true'){b.click();clearInterval(t);}},25);setTimeout(()=>clearInterval(t),30000);return true;})()");
      if(restore){if(restoreAfter)setTimeout(()=>{w.js('window.__orbFixture.restore('+JSON.stringify(restore)+')').catch(()=>{});},restoreAfter);else await w.js('window.__orbFixture.restore('+JSON.stringify(restore)+')');}
      return t0;
    }
    const state=w=>w.js(`(()=>{const r=document.getElementById('portal-entry'),s=r?.querySelector('.orb-stage');return {phase:r?.dataset.portalState,ui:s?.dataset.ui,mode:document.documentElement.dataset.orbClient,wait:s?.dataset.wait||null,active:r?.dataset.portalActive,hidden:document.hidden,ready:document.documentElement.dataset.ready,eyes:s?.dataset.eyes||null,fan:s?.dataset.fan==='1'};})()`);
    // 솔리오의 첫 화면은 오늘이다. 구독 방(줄과 요금 줄)을 보려면 Ctrl K로 「구독과 정산」에 간다(Fable solio-subs-fix-20261203 F5)
    async function toSubs(w){const seen=()=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio]');return !!r&&!r.closest('[hidden]')&&r.getClientRects().length>0&&getComputedStyle(r).visibility==='visible';})()");
      // 2026-12-15 한 목록부터 구독과 정산은 오늘의 「괜찮은 것」 판과 Ctrl K 「안쪽 방」에서 연다
      if(!(await seen())){await goRoom(w,'subs');await wait(300);}
      return seen();}
    // 그 요소가 실제로 손 밑에 있는가: 보이는 자리로 내린 뒤 가운데 점의 맨 위 요소가 그 안에 있다
    // 솔리오의 방을 사람이 실제로 누르는 길로 연다. 2026-12-15 한 목록부터 머리에는 자리 탭 셋(오늘, 내 가게, 더 보기)이 서고, 안쪽 방은 오늘의 줄(todayRow)과
    // Ctrl K 찾기의 「안쪽 방」(goRoom)이 연다. 안쪽 방 위에는 「‹ 오늘」 줄이, 내 가게에는 작은 탭이 선다(SUBNAV_TAB).
    // 숨은 단추를 스크립트로 누르면 사람이 닿지 못하는 길로도 방이 열려 검사가 거저 통과한다. 그래서 누르기 전에 그 단추가 보이고 손 밑에 있는지 보고, 지나온 길(path)과 함께 돌려준다
    const SUBNAV_TAB=k=>`#portal-entry [data-office-subnav] [data-orb-arg="${k}"]`;
    // 머리의 자리 탭, 오늘 목록의 단추 하나, 더 보기의 줄 하나
    const PLACE_TAB=k=>`#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]`;
    const TODAY_C=id=>`#portal-entry [data-room=solio-oneclick] [data-c="${id}"]`;
    const MORE_ROW=k=>`#portal-entry [data-room=solio-more] .mo-row[data-orb-arg="${k}"]`;
    // 현황 칸 줄: SNS 상태, 방문자와 사이트, 시스템 건강 가운데 열린 칸이 둘 이상이면 그 방 맨 위에 선다
    const STATUS_CELL=k=>`#portal-entry [data-status-cells] [data-orb-arg="${k}"]`;
    const reachable=(w,sel)=>w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b||b.hidden||b.closest('[hidden],[inert]')||!b.getClientRects().length)return false;b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.width>0&&r.height>0&&b.contains(h);})()`);
    // 손 밑에 있는 단추만 누른다. 사람처럼 초점을 먼저 둔다
    // 사무실은 3D 보기가 기본이라(12-18) 알림, 설정 같은 발치 줄이 상태줄의 「다른 메뉴」 안에 있다. 그 줄을 누를 때는 사람처럼 메뉴부터 편다
    const openTools=async w=>{if(await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=solio-more] .of-tools');if(!b||b.closest('[hidden]')||!b.getClientRects().length||b.getAttribute('aria-expanded')==='true')return false;b.focus({preventScroll:true});b.click();return true;})()"))await wait(300);};
    const pressReachable=async(w,sel)=>{if(sel.includes('.mo-row')&&!(await reachable(w,sel)))await openTools(w);if(!(await reachable(w,sel)))return false;await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});b.click();return true;})()`);await wait(450);return true;};
    // 지금 맨 앞의 방. 처음 안내나 옛 일감 카드가 서 있으면 todo다(그동안 무대의 prog는 그 뒤의 방을 가리킨다)
    const progNow=w=>w.js("(()=>{const st=document.querySelector('#portal-entry .orb-stage'),c=document.querySelector('#portal-entry [data-room=solio-todo]');return c&&!c.closest('[hidden]')&&c.getClientRects().length?'todo':st?.dataset.prog||null;})()");
    // 업무 백업 방을 Ctrl K로 (다시) 연다. 열 때마다 백업 판을 다시 읽는다(roomGo). 열리지 않으면 그 자리를 검사 실패로 남긴다
    async function goBackup(w,name='21'){const g=await goRoom(w,'backup');if(!g.ok)check(name+' the 업무 백업 room opens through Ctrl K',false,g);return g;}
    // 하위 모듈에 넘기는 판: 방이 열리지 않으면 그 자리를 검사 실패로 남긴다
    async function mustRoom(w,room,name='room'){const g=await goRoom(w,room);if(!g.ok)check(name+' opens '+room+' through Ctrl K',false,g);return g;}
    // 2026-12-15 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4절)부터 머리의 축 탭(점검실 · 사무실)과 원클릭 콕핏,
    // 사무실 하위 탭 줄, 묶음 시트가 없다. 흐름 시험은 사람이 이름을 아는 방을 찾는 길로 간다:
    // Ctrl K를 누르고 방 이름을 친 뒤 맨 위 줄이 그 방이면 Enter. 맨 위가 아니면(이 계정에 열리지 않은 방) 찾기를 닫고 실패로 돌려준다
    const ROOM_LABEL={pc:'내 PC 진단',backup:'업무 백업',subs:'구독과 정산',workflows:'협업 흐름',oneclick:'오늘',office:'AI 직원',bizplan:'AI 심사',health:'SNS 상태',visits:'방문자와 사이트',rsi:'시스템 건강'};
    // Ctrl K를 누르고 이름을 친 뒤 맨 위 줄이 그 이름이면 Enter를 누르고 참. 아니면 찾기를 닫고 거짓(찾기가 열리지 않아도 거짓)
    async function paletteRun(w,label){
      // 앞에서 늦게 열린 찾기가 남아 있으면 Ctrl K가 그것을 닫는다. 먼저 닫고 시작한다
      if(await w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]');return !!h&&!h.hidden;})()")){await key(w,'Escape');await wait(300);}
      w.win.webContents.sendInputEvent({type:'keyDown',keyCode:'K',modifiers:['control']});w.win.webContents.sendInputEvent({type:'keyUp',keyCode:'K',modifiers:['control']});
      // 숨은 시험 창은 크기를 바꾼 뒤 새 장면을 그리기 전까지 글쇠를 늦게 받는다. 1.2초 안에 열리지 않으면 장면을 한 번 그리게 한다(글쇠를 다시 보내지는 않는다)
      let first=null;for(let i=0;i<80&&first===null;i++){if(i===20){w.win.webContents.invalidate();await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true}).catch(()=>{});}await wait(60);first=await w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]');return h&&!h.hidden&&document.activeElement?.dataset?.cmdkInput!==undefined?'':null;})()");}
      if(first===null)return false;
      w.win.webContents.insertText(label);
      for(let i=0;i<30;i++){await wait(60);first=await w.js("(()=>{const o=document.querySelector('#portal-entry [data-command-palette] [role=option]');return o?(o.querySelector('.cmdk-l')||{}).textContent||'':'';})()");if(first===label)break;}
      const ran=first===label;
      if(ran)await key(w,'Return');else await key(w,'Escape');
      await wait(450);
      return ran;
    }
    async function goRoom(w,room){
      const path=[];
      if((await state(w)).fan){await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});}
      const label=ROOM_LABEL[room];
      // 이미 그 방이어도 Ctrl K로 다시 연다(찾기는 지금 방도 「지금 여기」로 보여 주고, 다시 열면 그 방의 판을 다시 읽는다. goBackup이 이 길로 새 판을 받는다)
      if(label&&await paletteRun(w,label))path.push('palette:'+room);
      await wait(250);
      // 방의 첫 그리기는 바쁜 PC에서 늦게 선다. 눌렀으면 그 방이 설 때까지 많아야 3초 기다린다
      let prog=await progNow(w);for(let i=0;path.length&&prog!==room&&i<30;i++){await wait(100);prog=await progNow(w);}
      return {ok:prog===room&&path.length>0,prog,path};
    }
    // 오늘에서 점검 줄 하나가 여는 방으로 간다. 목록에 할 일로 서 있으면 그 줄을 골라 자세히의 여는 단추를, 아니면 「괜찮은 것」 판에서 그 줄의 「열기」를 누른다(모두 손 밑에 있을 때만)
    async function todayRow(w,row){
      if(await pressReachable(w,TODAY_C('row:check:'+row))){await wait(300);return pressReachable(w,TODAY_C('act:check:'+row+':open'));}
      if(!(await pressReachable(w,TODAY_C('fine'))))return false;
      await wait(300);
      return pressReachable(w,TODAY_C('open:'+row));
    }
    // 걸리면 무엇이 그 점을 덮었는지(hit)도 돌려준다(pointerAt). underPointer는 참 거짓만 준다
    const pointerAt=(w,sel)=>w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return {ok:false,hit:'missing'};b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);const ok=r.width>0&&r.height>0&&b.contains(h);return {ok,hit:ok?null:(h?(h.tagName+'.'+String(h.className||'').slice(0,60)+(h.dataset&&Object.keys(h.dataset).length?'['+Object.keys(h.dataset).join(',')+']':'')):'none'),box:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]};})()`);
    const underPointer=async(w,sel)=>(await pointerAt(w,sel)).ok;
    async function until(w,fn,{timeout=9000,every=40}={}){const t=Date.now();let last;while(Date.now()-t<timeout){last=await state(w);if(fn(last))return {ok:true,ms:Date.now()-t,state:last};await wait(every);}return {ok:false,ms:Date.now()-t,state:last};}
    // 누른 뒤의 끝 모습을 재는 자리: 기다리는 모습이 될 때까지 다시 재고(많아야 6초), 되면 0.4초 더 두었다가 한 번 더 잰 값을 준다(잠깐 됐다가 풀리는 모습을 통과시키지 않는다). 안 되면 마지막에 잰 값을 준다.
    // 정해 둔 짧은 기다림이 바쁜 PC에서 모자라 18-2와 18-12가 나왔다 말았다 했다(11-25). 「아직 보내지 않았다」처럼 일어나지 않아야 하는 일과 시간을 재는 자리에는 쓰지 않는다
    async function poll(read,ok,{timeout=6000,every=60,hold=400}={}){const t=Date.now();let v=await read();while(!ok(v)&&Date.now()-t<timeout){await wait(every);v=await read();}if(!ok(v))return v;await wait(hold);return read();}
    // 창 밖으로 나간 글을 찾을 때, 스크롤하는 조상(방)이 위아래로 잘라 보이지 않는 부분은 빼고 본다. 방의 아래 끝에 걸친 줄을 창 밖으로 세지 않는다(계정 건강 390 캡처).
    // 가로는 자르지 않는다. 방 안의 가로 넘침은 숨은 가로 스크롤이라 창 밖으로 나간 것처럼 센다(계정 건강 카본 B)
    // 끝 모습으로 찍는다: 첫 화면(구가 드러나는 중) 말고는 글의 나타남 효과를 끄고, 숨은 창이 새 장면을 그리도록 다시 그리기를 요청한 뒤 두 번 찍는다
    async function capture(w,name,{moving=false}={}){
      await w.js('document.fonts.ready');
      if(!moving)await w.js("(()=>{if(!document.getElementById('orb-qa-still')){const st=document.createElement('style');st.id='orb-qa-still';st.textContent='#portal-entry,#portal-entry *{transition:none!important;animation:none!important}';document.head.append(st);}return true;})()");
      await wait(moving?120:420);
      w.win.webContents.invalidate();await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await wait(200);w.win.webContents.invalidate();
      const image=await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
      const file=path.join(out,`${String(++shot).padStart(2,'0')}-${mode}-${name}.png`);fs.writeFileSync(file,image.toPNG());
      const metrics=await w.js(`(()=>{const W=innerWidth,Hh=innerHeight,outside=[];for(const el of document.querySelectorAll('#portal-entry *')){const st=getComputedStyle(el);if(st.visibility==='hidden'||st.display==='none'||el.closest('[inert]')||!el.textContent.trim()||el.children.length)continue;const b=el.getBoundingClientRect();if(!b.width||!b.height)continue;if(Number(st.opacity)===0)continue;let hiddenBy=null,pos=st.position;const c={l:b.left,t:b.top,r:b.right,b:b.bottom};for(let a=el.parentElement;a&&a!==document.body;a=a.parentElement){const as=getComputedStyle(a);if(Number(as.opacity)===0){hiddenBy=a;break;}if(pos==='fixed')continue;if(pos!=='absolute'||as.position!=='static'){const r=a.getBoundingClientRect();if(as.overflowY!=='visible'){c.t=Math.max(c.t,r.top);c.b=Math.min(c.b,r.bottom);}if(as.overflowX!=='visible'){if(['office-subnav','w-sheet','tb-v','lane'].some(k=>a.classList.contains(k))){c.l=Math.max(c.l,r.left);c.r=Math.min(c.r,r.right);}else if(b.right<=r.left+1||b.left>=r.right-1){hiddenBy=a;break;}}if(c.b<=c.t+1||c.r<=c.l+1){hiddenBy=a;break;}}if(!(pos==='absolute'&&as.position==='static'))pos=as.position;}if(hiddenBy)continue;if(c.r>W+1||c.l<-1||c.b>Hh+1||c.t<-1)outside.push((el.className||el.tagName)+':'+el.textContent.trim().slice(0,30));}return {pageOverflow:Math.max(0,document.documentElement.scrollWidth-W),outside};})()`);
      check('capture '+name,metrics.pageOverflow===0&&metrics.outside.length===0,{file:path.basename(file),...metrics});
      return file;
    }
    const click=(w,sel)=>w.js(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;el.click();return true;})()`);
    // 실제 자판처럼 글자 사건(char)도 보낸다. 단추는 Enter의 글자 사건에서 눌린다
    const CHAR={Return:'\r',Space:' '};
    const key=async(w,keyCode)=>{w.win.webContents.sendInputEvent({type:'keyDown',keyCode});if(CHAR[keyCode])w.win.webContents.sendInputEvent({type:'char',keyCode:CHAR[keyCode]});w.win.webContents.sendInputEvent({type:'keyUp',keyCode});await wait(60);};
    const calls=w=>w.js('window.__orbFixture.calls()');
    const text=(w,sel)=>w.js(`(document.querySelector(${JSON.stringify(sel)})?.textContent||'').trim()`);
    // 앱에서 닿는 크기만 찍는다: 1440×900, 가장 작은 창 960×680, 그 창을 110 · 125 · 150%로 확대했을 때의 화면 크기(2단계 첫 조각 설계 검토 1차 10)
    const sizes=[[1440,900],[960,680],[873,618],[768,544],[640,453]];
    // 옛 화면(legacy)은 앱 최소 폭 960에서 칸이 겹치는지도 본다(현장 노트 배포_공개 「PC 판 화면 확인을 1440 · 390만 하면」)
    async function captureWide(w,name){for(const [W,Hh] of [[1440,900],[960,680]]){w.win.setContentSize(W,Hh);await wait(380);await capture(w,`${name}-${W}`);}w.win.setContentSize(1440,900);await wait(300);}
    async function captureSizes(w,name){for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await capture(w,`${name}-${W}`);}w.win.setContentSize(1440,900);await wait(300);}

    try{
      if(mode==='nocanvas'){
        // WebGL도 2D 캔버스도 없을 때: CSS가 그리기가 넘긴 자리에 정적 구를 그린다. 묻는 화면, 들어가는 순간, 솔리오 모두 구가 남아야 한다
        const orbAt=()=>w.js("(()=>{const c=document.querySelector('#portal-entry .orb-canvas'),cs=getComputedStyle(c);return {mode:c.dataset.orbMode,image:cs.backgroundImage.slice(0,40),r:parseFloat(c.style.getPropertyValue('--orb-sr'))||0,x:parseFloat(c.style.getPropertyValue('--orb-sx'))||0,y:parseFloat(c.style.getPropertyValue('--orb-sy'))||0,phase:document.getElementById('portal-entry').dataset.portalState,active:document.getElementById('portal-entry').dataset.portalActive};})()");
        const w=await open();await boot(w,{subs:subsReady},{restore:signedOut});
        const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');check('static orb reaches the ask scene',r.ok,r.state);
        const a1=await orbAt();check('static orb is drawn by CSS on the ask scene',a1.mode==='static'&&a1.image.startsWith('radial-gradient')&&a1.r>40&&a1.x>0&&a1.y>0,a1);
        await capture(w,'static-auth');
        await click(w,'[data-orb-act="signin"]');await wait(200);await w.js('window.__orbFixture.setAuth('+JSON.stringify(signedIn('none'))+')');
        const e=await until(w,s=>s.phase==='entered');const a2=await orbAt();
        check('static orb stays while entering',e.ok&&a2.mode==='static'&&a2.r>0,{state:e.state,orb:a2});
        const a=await until(w,s=>s.mode==='app'&&s.ui==='app');
        // 솔리오가 뜬 뒤 점 로고가 물러나야 작은 구가 된다. 바쁜 PC에서는 0.4초를 넘길 수 있어 4초까지 본다(11-17 CPU 100%에서 두 번 걸림)
        let a3=await orbAt();for(const t=Date.now();!(a3.r>0&&a3.r<a1.r)&&Date.now()-t<4000;){await wait(100);a3=await orbAt();}
        check('static orb reaches Solio as the small orb',a.ok&&a3.mode==='static'&&a3.r>0&&a3.r<a1.r,{state:a.state,orb:a3});await capture(w,'static-solio');
        w.win.destroy();
        // 맡기기 구역은 구의 그림 방식과 상관없이 같은 화면이다. ORB_QA_ONLY=hand면 그래픽이 없는 두 판에서도 펼치고 묻고 보내는 짧은 길을 본다
        if(ONLY.includes('hand'))await require('./solio-hand-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests,short:true});
      }else if(mode==='nowebgl'){
        const w=await open();await boot(w,{subs:subsReady},{restore:signedOut});
        const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');check('2D fallback reaches the ask scene',r.ok,r.state);
        check('2D fallback draws the orb on a 2D canvas',await w.js("(()=>{const c=document.querySelector('#portal-entry .orb-canvas');return window.__synkOrbNoWebGL===true&&!c.getContext('webgl')&&!!c.getContext('2d');})()"));
        await capture(w,'2d-auth');
        await click(w,'[data-orb-act="signin"]');await wait(200);await w.js('window.__orbFixture.setAuth('+JSON.stringify(signedIn('none'))+')');
        const a=await until(w,s=>s.mode==='app'&&s.ui==='app');check('2D fallback reaches Solio',a.ok,a.state);await capture(w,'2d-solio');
        w.win.destroy();
        if(ONLY.includes('hand'))await require('./solio-hand-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests,short:true});
      }else{
        if(ONLY.includes('card')||ONLY.includes('card-before')){
          await require('./card-reconciliation-browser-check.cjs')({
            open,boot,until,wait,capture,check,profile,out,signedIn,subsRich,owner:ACCOUNT,before:ONLY.includes('card-before'),goRoom
          });
        }
        // 솔리오 「오늘」 첫 화면과 다섯 자리(메뉴 정리 1단계, solio-today-browser-check.cjs)
        if(only('today')&&mode==='main'){
          await require('./solio-today-browser-check.cjs')({open,boot,until,wait,capture,check,key,state,signedIn,subsReady,subsRich,subsNone,reachable,poll,consoleErrors,blockedRequests});
        }
        // 「오늘」의 돈 줄(docs/디자인/솔리오_돈줄_20261216/README.md). 실제 매출 장부를 임시 폴더에 두고 누른다
        if(only('money')&&mode==='main'){
          await require('./solio-money-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 정해진 때에 솔리오가 스스로 한 일의 줄과 「내 가게」의 그 구역. 실제 본체 모듈을 임시 폴더에 두고 누른다
        if(only('bots')&&mode==='main'){
          await require('./solio-bots-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 휴대폰 통화 읽기의 「내 가게」 구역과 오늘 목록의 점검 봇 줄(12-19 3판). 실제 본체 모듈을 임시 폴더에 두고 받아쓰기만 지어낸다
        if(only('calls')&&mode==='main'){
          await require('./solio-calls-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 「가게 업무」 방(12-22): 오늘의 줄, 내 가게, 찾기에서 여는 길과 돌아오는 길. 실제 본체 모듈을 임시 폴더에 두고 누른다
        if(only('work')&&mode==='main'){
          await require('./solio-work-face-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 메일 답장을 오늘에서 바로 보내는 길(12-24). 실제 본체를 임시 폴더에 두고 메일 서버만 지어낸다
        if(only('reply')&&mode==='main'){
          await require('./solio-reply-face-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 가게 장부와 부가세(12-19): 오늘 목록의 줄, 장부 자리, 내 가게의 두 구역. 실제 본체 모듈을 임시 폴더에 두고 누른다
        const taxPart=ONLY.map(s=>/^tax-(day|rest|card|part|income|whole|wage|bill|receipt|year)$/.exec(s)?.[1]).find(Boolean);
        if((only('tax')||taxPart)&&mode==='main'){
          await require('./solio-tax-browser-qa.cjs')({part:only('tax')?'':taxPart,open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 「내 가게」의 요금제와 크레딧 구역과 오늘 목록의 돈 줄. 실제 preload 거름과 실제 본체 모듈을 잇고 회사 서버만 지어낸 답을 준다
        if(only('plan')&&mode==='main'){
          await require('./solio-plan-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 「내 가게」의 맡기기 구역과 오늘 목록의 맡기기 줄. 실제 preload 거름과 실제 본체 모듈을 잇고 회사 서버만 지어낸 답을 준다(충전으로 잇는 요금제 구역도 함께 켠다)
        if(only('hand')&&mode==='main'){
          await require('./solio-hand-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 내 가게 정보의 유료 판 거래 장부. 실제 정본과 입문 서비스를 임시 폴더에 세우고 회사 서버 견본(합성 결제)과 잇는다. ORB_QA_ONLY=deal로만 돈다
        if(ONLY.includes('deal')&&mode==='main'){
          await require('./solio-deal-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,pressReachable,poll,consoleErrors,blockedRequests,out,ACCOUNT,PLACE_TAB});
        }
        // 솔리오 「사무실」의 봇 여섯과 업무 강도(docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 7절). 개발판과 출시판을 둘 다 누른다
        if(only('office')&&mode==='main'){
          await require('./solio-office-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests,paletteRun});
        }
        // 같은 방의 3D 보기(2026-12-19). 봇 여섯 친구의 영상, 다가가기, 쟁반, 보기 바꾸기
        if((only('office')||only('office3d'))&&mode==='main'){
          await require('./solio-office-room-browser-qa.cjs')({open,boot,until,wait,capture,check,key,signedIn,subsReady,reachable,poll,consoleErrors,blockedRequests});
        }
        // 1. 처음 켬(로그아웃)
        if(only('estimate')&&mode==='main'){
          const w=await open();
          try{
            await boot(w,{subs:subsReady,ops:{revision:'0'.repeat(24),asOf:'2026-12-16',month:'2026-12',source:'가게 자료',orders:2,cards:[],notices:[],recipes:[],suggestion:null,message:''}},{restore:signedIn(),fold:true});
            const entered=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:15000});
            check('estimate enters the real Solio room',entered.ok,entered.state);
            // 견적 비서는 내 가게의 「가게 업무」 구역 「메일로 온 문의」 줄과 Ctrl K에서 연다(2026-12-23 구독과 정산 방에서 옮김)
            check('estimate my shop opens',await pressReachable(w,PLACE_TAB('setup')));
            const selector='#portal-entry [data-room="solio-shop"] [data-sh="estimate"]';
            for(const [width,height] of [[1440,900],[390,844]]){
              w.win.setContentSize(width,height);await wait(250);
              const visible=await w.js(`(()=>{const b=document.querySelector('${selector}');if(!b||b.hidden)return false;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>0&&r.height>0&&b.contains(hit);})()`);
              check('estimate launch control is reachable at '+width,visible);
              await capture(w,'estimate-entry-'+width);
            }
            check('estimate waits for a click',!(await calls(w)).includes('openEstimate'));
            await click(w,selector);await wait(100);
            check('estimate click reaches the desktop bridge',(await calls(w)).filter(x=>x==='openEstimate').length===1);
            check('estimate stays in my shop',await w.js(`document.querySelector('#portal-entry .orb-stage')?.dataset.prog`)==='shop');
            const found=await paletteRun(w,'메일로 온 문의');await wait(200);
            check('estimate Ctrl K opens the same window',(await calls(w)).filter(x=>x==='openEstimate').length===2,found);
          }finally{w.win.destroy();}
        }
        if(only('calm')&&mode==='main'){
          // SYNK Calm(12-08, 12-13 메뉴 정리 1단계): 본체가 Calm 창 다리(openCalm)를 준 PC에서 더 보기의 줄과 Ctrl+K 찾기가 그 다리를 부르고, 보던 자리는 그대로다.
          // 커스텀 목록은 1단계부터 화면에 서지 않는다(옛 흐름은 커스텀 고르기의 「휴식」 묶음을 눌렀다). 1440과 가장 작은 창 960×680으로 찍는다
          const errs0=consoleErrors.length,blocked0=blockedRequests.length;
          const w=await open({calm:true});
          try{
            await boot(w,{subs:subsReady},{restore:signedIn('none'),fold:true});
            const entered=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:15000});
            check('calm enters the real Solio room',entered.ok,entered.state);
            await wait(1200);
            const MORE=PLACE_TAB('more'),ROW=MORE_ROW('calm');
            const st=()=>w.js(`(()=>{const q=s=>document.querySelector('#portal-entry '+s),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0,m=q('[data-room=solio-more]');
              return {more:vis(m)?[...m.querySelectorAll('.mo-row')].filter(vis).map(b=>b.dataset.orbArg+':'+((b.querySelector('b')||{}).textContent||'').trim()):null,prog:q('.orb-stage')?.dataset.prog||null,today:vis(q('[data-room=solio-oneclick] [data-tl]'))};})()`);
            const shots=async name=>{for(const [W,Hh] of [[1440,900],[960,680]]){w.win.setContentSize(W,Hh);await wait(380);await capture(w,`${name}-${W}`);}w.win.setContentSize(1440,900);await wait(300);};
            const opened=await pressReachable(w,MORE);await poll(st,v=>Array.isArray(v.more));await openTools(w);
            const c0=await poll(st,v=>Array.isArray(v.more)&&v.more.length>0);
            check('calm 더 보기 lists SYNK Calm on a PC that has the Calm window',opened&&Array.isArray(c0.more)&&c0.more.includes('calm:SYNK Calm'),c0);
            await shots('calm-more');await openTools(w);
            check('calm the SYNK Calm row is under the hand',await reachable(w,ROW));
            check('calm seeing the row opens nothing yet',!(await calls(w)).includes('openCalm'));
            const rowPressed=await pressReachable(w,ROW);
            const c1=await poll(async()=>({...await st(),opened:(await calls(w)).filter(x=>x==='openCalm').length}),v=>v.opened>0);
            check('calm pressing SYNK Calm calls the desktop Calm window once and 더 보기 stays',rowPressed&&c1.opened===1&&Array.isArray(c1.more)&&!c1.today&&c1.prog==='more',c1);
            // Ctrl+K: 「명상」으로 찾으면 SYNK Calm이 첫 줄이고, Enter가 같은 다리를 한 번 더 부른다
            const pal=()=>w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]'),opts=[...h.querySelectorAll('[role=option]')];return {open:!h.hidden,options:opts.length,labels:opts.slice(0,4).map(o=>(o.querySelector('.cmdk-l')||{}).textContent||''),active:document.activeElement?.dataset?.cmdkInput!==undefined};})()");
            w.win.webContents.sendInputEvent({type:'keyDown',keyCode:'K',modifiers:['control']});w.win.webContents.sendInputEvent({type:'keyUp',keyCode:'K',modifiers:['control']});await wait(150);
            await poll(pal,v=>v.open&&v.active);w.win.webContents.insertText('명상');
            const k1=await poll(pal,v=>v.labels[0]==='SYNK Calm');
            check('calm typing 명상 in Ctrl+K brings SYNK Calm first',k1.open&&k1.labels[0]==='SYNK Calm',k1);
            await shots('calm-palette');
            await key(w,'Return');
            const k2=await poll(pal,v=>!v.open);const c3=await st();
            check('calm Enter on it calls the desktop Calm window again, closes the palette and 더 보기 stays',!k2.open&&(await calls(w)).filter(x=>x==='openCalm').length===2&&Array.isArray(c3.more)&&c3.prog==='more',{k2,c3});
            check('calm leaves no console error and no outside request',consoleErrors.length===errs0&&blockedRequests.length===blocked0,{errors:consoleErrors.slice(errs0),blocked:blockedRequests.slice(blocked0)});
          }finally{w.win.destroy();}
        }
        if(only('1')){
          const part='orb-qa-returning-'+Date.now();let w=await open({partition:part});const t0=await boot(w,{subs:subsReady},{restore:signedOut});
          const first=await state(w);timings.documentHidden=first.hidden;
          await wait(900);await capture(w,'welcome',{moving:true});
          const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');timings.guestToAsk=Date.now()-t0;check('1 guest reaches the ask scene by itself',r.ok,{...r.state,ms:timings.guestToAsk});
          // 켤 때 잠든 눈이 떠올라 곧 뜬다(시안 boot). 묻는 장면에서는 자세가 눈을 가리지만 표정은 평소로 남는다
          check('1 the eyes woke during the opening',r.state?.eyes==='calm',r.state);
          check('1 ask shows sign-in, sign-up and the code field',await w.js("['[data-orb-act=signin]','[data-orb-act=signup]','#portal-invite-input'].every(s=>{const e=document.querySelector(s);const b=e.getBoundingClientRect();return b.width>0&&getComputedStyle(e).visibility!=='hidden';})"));
          check('1 window buttons are on the face',await w.js("!!document.querySelector('#portal-entry .portal-window-bar:not([hidden])')"));
          await captureSizes(w,'auth');
          // 솔리오 로비(11-26): 왼쪽 아래 큰 「Solio」가 보이는 창이면 사원증 · 가입 · 초대 칸과 8px 넘게 떨어져 있다(카본 A2). 125 · 150% 배율과 앱 최소 창까지 잰다
          const lobbyGap=[];for(const [W,Hh] of [[1440,900],[1280,800],[1152,720],[1100,760],[1024,768],[1024,700],[960,680],[768,544]]){w.win.setContentSize(W,Hh);for(let i=0;i<40&&(await w.js("innerWidth+'x'+innerHeight"))!==W+'x'+Hh;i++)await wait(50);await wait(250);
            lobbyGap.push(await w.js("(()=>{const wd=document.querySelector('#portal-entry [data-layer=ask] .lobby-word');const shown=Boolean(wd)&&getComputedStyle(wd).display!=='none';const r=shown?wd.getBoundingClientRect():null;const parts=['.badge','.lobby-more'].map(q=>document.querySelector('#portal-entry [data-layer=ask] '+q)).filter(e=>e&&e.getBoundingClientRect().height>0);const hit=r?parts.some(e=>{const b=e.getBoundingClientRect();return r.left<b.right+8&&r.right>b.left-8&&r.top<b.bottom+8&&r.bottom>b.top-8;}):false;return {W:innerWidth,H:innerHeight,shown,word:r&&[Math.round(r.left),Math.round(r.right),Math.round(r.top)],hit};})()"));
            if(W===1152)await capture(w,'auth-1152');}
          w.win.setContentSize(1440,900);await wait(300);
          check('1 the big Solio word never crowds the badge, sign-up or invite field, and shows on the wide window',lobbyGap.every(g=>!g.hit)&&lobbyGap[0].shown&&!lobbyGap.find(g=>g.W===960).shown,lobbyGap);
          // 앱 최소 창의 150%(640×453)에서도 초대 코드 칸까지 창 안에 든다(Fable F3).
          // 창 단추는 로비 바탕과 대비되는 색이다(Fable F2). 12-06부터 노랑 대신 라이트(스튜디오 화이트 #F4F5F7 위 먹색 --lobby-win)와 다크(새틴 블랙 #0A0A0C 위 밝은 색)다(솔리오_로비리디자인_20261206 설계 1절)
          w.win.setContentSize(640,453);for(let i=0;i<40&&(await w.js("innerWidth+'x'+innerHeight"))!=='640x453';i++)await wait(50);await wait(300);
          const lobbyLook="(()=>{const i=document.getElementById('portal-invite-input').getBoundingClientRect(),s=document.querySelector('#portal-entry [data-orb-act=signin]').getBoundingClientRect();const b=document.querySelector('#portal-entry .portal-window-actions button'),st=document.querySelector('#portal-entry .orb-stage');return {input:Math.round(i.bottom),signin:Math.round(s.bottom),h:innerHeight,win:b?getComputedStyle(b).color:null,bg:getComputedStyle(st).backgroundColor,lobby:st.dataset.lobby||null,theme:st.dataset.lobbyTheme||null,scroll:getComputedStyle(document.querySelector('#portal-entry [data-layer=ask] .ask-in')).overflowY};})()";
          const low=await w.js(lobbyLook);
          await capture(w,'auth-640x453');
          // 기본은 다크(솔리오 순흑, 12-06 최종)다. 라이트로 바꾸면(html[data-theme]와 THEME_EVENT, solio-theme.mjs applyTheme과 같은 길) 바탕과 창 단추가 같이 뒤집힌다. 끝나면 되돌린다
          const themeWas1=await w.js('document.documentElement.dataset.theme??null');
          await w.js("(()=>{document.documentElement.dataset.theme='day';document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:'day'}}));return true;})()");await wait(300);
          const lowLight=await w.js(lobbyLook);
          await capture(w,'auth-640x453-light');
          await w.js(`(()=>{const t=${JSON.stringify(themeWas1)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);await wait(200);
          w.win.setContentSize(1440,900);await wait(300);
          check('1 at 640×453 the invite field ends inside the window, the stack scrolls when an error line makes it longer (Fable c), and the window buttons are light on the default pure black and ink on the light studio white',low.input<=low.h&&low.signin<=low.h&&low.scroll==='auto'&&low.lobby==='ask'&&low.theme==='dark'&&low.bg==='rgb(0, 0, 0)'&&(!low.win||low.win==='rgba(243, 241, 236, 0.82)')&&lowLight.theme==='light'&&lowLight.bg==='rgb(244, 245, 247)'&&(!lowLight.win||lowLight.win==='rgba(17, 17, 19, 0.78)')&&lowLight.input<=lowLight.h,{low,lowLight});
          await click(w,'[data-orb-act="signin"]');const si=await until(w,s=>s.phase==='signing-in'&&s.wait==='wait');
          check('1 signing-in line',si.ok&&(await text(w,'[data-ask-status]'))==='브라우저에서 로그인을 마치면 이 창으로 돌아옵니다.',si.state);await capture(w,'signing-in');
          await key(w,'Escape');const back=await until(w,s=>s.phase==='auth'&&!s.wait);check('1 Esc cancels the sign-in',back.ok&&(await calls(w)).includes('cancelSignIn'),back.state);
          await click(w,'[data-orb-act="signup"]');await wait(200);check('17-3 sign-up line on the ask scene',(await text(w,'[data-ask-note]'))==='브라우저에서 가입한 뒤 「로그인」을 눌러 주세요.'&&(await state(w)).phase==='auth');
          // 7. 초대: 틀린 코드 → 까닭 한 줄 → 다시 시도 → 칸에 원문이 골라져 있음
          const raw='SyntheticInvite_1234567890';
          await w.js('window.__orbFixture.setInvite("fail")');
          await w.js(`(()=>{const i=document.getElementById('portal-invite-input');i.value=${JSON.stringify(raw)};i.dispatchEvent(new Event('input',{bubbles:true}));i.form.requestSubmit();})()`);
          const err=await until(w,s=>s.phase==='invite'&&s.wait==='error');const errText=await text(w,'#portal-invite-error');
          check('7 invite error line without the code',err.ok&&errText&&!errText.includes(raw),{...err.state,errText});await capture(w,'invite-error');
          await click(w,'[data-portal-action="close-invite"]');await wait(1900);
          const sel=await w.js(`(()=>{const i=document.getElementById('portal-invite-input');return {value:i.value,start:i.selectionStart,end:i.selectionEnd,focused:document.activeElement===i};})()`);
          check('7 retry keeps the code selected',sel.value===raw&&sel.start===0&&sel.end===raw.length&&sel.focused,sel);
          await w.js('window.__orbFixture.setInvite("received")');
          await w.js(`(()=>{const i=document.getElementById('portal-invite-input');i.blur();document.body.focus();const dt=new DataTransfer();dt.setData('text/plain',${JSON.stringify(raw)});document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));})()`);
          const got=await until(w,s=>s.phase==='invite'&&s.wait==='done');
          check('7 a paste anywhere submits, and a received guest invite stays with one line',got.ok&&(await text(w,'[data-ask-status]'))==='초대받은 공간을 열었습니다. 열린 창에서 이어 가 주세요.',got.state);await capture(w,'invite-received');
          await click(w,'[data-portal-action="close-invite"]');await until(w,s=>s.phase==='auth'&&s.ui==='ask');
          check('7 back leaves an empty code field',(await w.js("document.getElementById('portal-invite-input').value"))==='');
          // 12. 검사 실행 길: 값이 거짓이면 사건을 버린다
          await w.js("document.getElementById('portal-entry').dispatchEvent(new CustomEvent('synk:qa-guest-entry'))");await wait(300);
          check('12 QA guest event is ignored without the main process value',(await state(w)).phase==='auth');
          // 2. 로그인 → 배정 없음 → not-asked 한 번 → 솔리오 첫 화면
          await click(w,'[data-orb-act="signin"]');await until(w,s=>s.phase==='signing-in');
          await w.js('window.__orbFixture.setAuth('+JSON.stringify(signedIn('pending'))+')');
          const sol=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});
          // 처음 들어온 때는 작은 구가 자리를 잡은 뒤 잠깐 웃고 평소로 돌아온다(시안 enter)
          const smile=await until(w,s=>s.eyes==='smile',{timeout:4000});check('2 a fresh sign-in smiles once on arrival',smile.ok,smile.state);
          const calm=await until(w,s=>s.eyes==='calm',{timeout:4000});check('2 the smile returns to calm',calm.ok,calm.state);
          const c2=await calls(w);check('2 sign-in lands on Solio and writes not-asked once',sol.ok&&c2.filter(c=>c==='completePurposeOnboarding:not-asked').length===1,{...sol.state,calls:c2});
          // 때 말(「내일 오후」 따위)은 시험을 돌리는 시각에 따라 달라지므로 꼴만 본다(카본 C3)
          // 11-20부터 맨 위는 비서 판의 문장이다(솔리오 구독 비서 설계 3.1): 「지금 속도면 Codex는 내일 오전 8시 30분쯤 바닥납니다.」와 막히는 길이
          check('2 Solio sentence from the synthetic subscriptions',/^지금 속도면 Codex는 (?:\d+분 뒤|오늘|내일|모레|[일월화수목금토]요일) (?:새벽|오전|오후|저녁|밤) \d+시(?: \d+분)?쯤 바닥납니다\.$/.test(await text(w,'[data-say]'))&&/때까지 \d+(?:분|시간|일)쯤 막힙니다\.$/.test(await text(w,'[data-then]')),{say:await text(w,'[data-say]'),then:await text(w,'[data-then]')});
          check('9-tray the face sends no tray list (the main process builds the tray menu, PC 0.5.0 design 1)',JSON.stringify(await w.js('window.__orbFixture.tray()'))==='[]',{tray:await w.js('window.__orbFixture.tray()')});
          check('9-toast no signed-in toast over the face',await w.js("document.getElementById('toast').hidden||!document.getElementById('toast').textContent.includes('로그인했어요')"));
          await captureSizes(w,'solio-ready');
          // 21. 옛 런처의 .rows · .rows .row 규칙을 걷은 뒤에도 얼굴 줄이 같은 값을 받는다(PC 0.5.0 설계 4.5 R3).
          //     901px 위는 칸 틈 24px · 줄 높이 바닥 60px · 줄 묶음 위 테두리 1px이다. 641~900px은 2px 대신 바깥 격자의 틈(normal)을, 640px 아래는 얼굴의 16px · 10px을 쓴다.
          //     숨은 창은 크기를 바꿔도 새 판을 그리기 전까지 innerWidth가 그대로일 때가 있다. 다시 그리기를 청하며 innerWidth가 W가 될 때까지 기다리고, 잰 폭이 W인지도 단언한다(0.5.0 최종 검수 F1)
          const rowsLook=W=>`(()=>{const rows=document.querySelector('#portal-entry .rows:not([hidden])'),row=rows?.querySelector(':scope > .row');if(!row)return {W:${W},iw:innerWidth,missing:true};const a=getComputedStyle(rows),b=getComputedStyle(row);return {W:${W},iw:innerWidth,theme:document.documentElement.dataset.theme,top:a.borderTopWidth+' '+a.borderTopStyle,topColor:a.borderTopColor,rowTopColor:b.borderTopColor,col:b.columnGap,rowGap:b.rowGap,min:b.minHeight};})()`;
          const sizeTo=async(W,Hh)=>{w.win.setContentSize(W,Hh);for(let i=0;i<60&&(await w.js('innerWidth'))!==W;i++){w.win.webContents.invalidate();if(i===20)await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await wait(50);}await wait(120);};
          const rowStyle=[];
          for(const [W,Hh] of [[1440,900],[960,680],[873,618],[768,544],[640,453],[390,844]]){await sizeTo(W,Hh);rowStyle.push(await w.js(rowsLook(W)));}
          const wantRow=W=>W>900?{col:'24px',rowGap:'24px'}:W>640?{col:'normal',rowGap:'2px'}:{col:'16px',rowGap:'10px'};
          check('21 the face rows keep the old values above 900 px, take the outer grid gap at 641~900 px and their own gap below',rowStyle.every(r=>!r.missing&&r.iw===r.W&&r.top==='1px solid'&&r.min==='60px'&&r.col===wantRow(r.W).col&&r.rowGap===wantRow(r.W).rowGap),rowStyle);
          // 줄 묶음 위 테두리는 낮이든 밤이든(어두운 Windows의 「기기 설정」도 밤과 같은 색) 1px 자리만 있고 보이지 않는다. 옛 값 var(--ink)는 밤에 밝은 줄이 됐고(0.5.0 최종 검수 F2), var(--hair)는 첫 선을 2px로 만들었다(후속 검수 F4)
          await sizeTo(1440,900);
          const themeWas=await w.js('document.documentElement.dataset.theme');
          const rowTheme=[];
          for(const theme of ['day','night']){await w.js(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);await wait(60);rowTheme.push(await w.js(rowsLook(1440)));if(theme==='night')await capture(w,'solio-rows-night-1440');}
          await w.js(typeof themeWas==='string'?`document.documentElement.dataset.theme=${JSON.stringify(themeWas)}`:'delete document.documentElement.dataset.theme');
          check('21 in day and night the rows top border keeps its 1px but is not seen',rowTheme.length===2&&rowTheme.every(r=>!r.missing&&r.top==='1px solid'&&r.topColor==='rgba(0, 0, 0, 0)'),rowTheme);
          // 15. 화면 확대
          for(const z of [1.25,1.5]){w.win.webContents.setZoomFactor(z);await wait(500);await capture(w,'solio-zoom-'+Math.round(z*100));}
          w.win.webContents.setZoomFactor(1);await wait(300);
          // Ctrl과 더하기는 막히지 않는다(들어온 뒤 shouldBlockShortcuts는 거짓)
          check('15 zoom keys are not blocked after entry',await w.js("(()=>{const e=new KeyboardEvent('keydown',{key:'=',ctrlKey:true,bubbles:true,cancelable:true});window.dispatchEvent(e);return !e.defaultPrevented;})()"));
          // 9. 들어온 뒤: 작은 구 → 공간 고르기 → Esc · 빈 곳 · 돌아가기
          // 9. 들어온 뒤: 작은 구 → 구 곁의 펼침(2단계 첫 조각) → Esc · 바깥 누름 · 다시 누름
          await click(w,'.here-orb');const sw=await until(w,s=>s.ui==='app'&&s.fan);check('9 the small orb opens the fan beside it, the room stays',sw.ok,sw.state);await wait(700);await capture(w,'fan');
          await key(w,'Escape');const c1=await until(w,s=>s.ui==='app'&&!s.fan);check('9 Esc closes the fan',c1.ok,c1.state);
          check('9 Esc leaves focus on the orb',await w.js("document.activeElement===document.querySelector('#portal-entry .here-orb')"));
          await click(w,'.here-name');await until(w,s=>s.fan);await wait(500);
          await w.js("(()=>{const r=document.getElementById('portal-entry');r.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse',clientX:20,clientY:innerHeight-20}));})()");
          const c3=await until(w,s=>!s.fan);check('9 a press outside closes a pinned fan',c3.ok,c3.state);
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await click(w,'.here-orb');const c4=await until(w,s=>!s.fan);check('9 pressing the orb again closes the fan',c4.ok,c4.state);
          // 첫 화면(12-13부터 오늘)에서 펼침의 「설정」으로 연 방은 Esc로 닫으면 오늘로 돌아오고, 연 단추(펼침)가 숨었으니 초점은 구 단추에 온다(orb-face.mjs closeAside)
          const onToday="(()=>{const t=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!t&&!t.closest('[hidden]')&&t.getClientRects().length>0&&!!t.querySelector('[data-tl]');})()";
          const today0=await w.js(onToday);
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await w.js("document.querySelector('.fan [data-foot=settings]').focus()");await click(w,'.fan [data-foot="settings"]');await wait(700);
          const st0=await w.js("!document.querySelector('#portal-entry [data-room=settings]').hidden");
          await key(w,'Escape');await wait(400);
          const today1={today:await w.js(onToday),settings:await w.js("!document.querySelector('#portal-entry [data-room=settings]').hidden"),onOrb:await w.js("document.activeElement===document.querySelector('#portal-entry .here-orb')")};
          check('9 a room opened from the 오늘 first screen closes with Esc back to 오늘, with focus on the orb',today0&&st0&&today1.today&&!today1.settings&&today1.onOrb,{today0,st0,...today1});
          // 구독 방 맨 아래 「계정 관리」 → 새 얼굴의 계정 관리 방(2단계 둘째 조각 설계 9절). 옛 구독 판은 열리지 않는다
          // 첫 화면은 오늘이라 사람처럼 Ctrl K로 구독 방을 앞에 세우고, 「계정 관리」가 정말 손 밑에 있는지 본 뒤 누른다(숨은 방의 단추는 초점을 받지 못한다)
          const onSubs9=await toSubs(w),manageAt=await pointerAt(w,'#portal-entry [data-orb-act=subs-manage]');
          check('9 the subscriptions room stands in front and 「계정 관리」 is really under the pointer',onSubs9&&manageAt.ok,{onSubs9,manageAt});
          // 실제 누름처럼 단추에 초점을 먼저 둔다(js의 click()은 초점을 옮기지 않는다). 방은 연 단추를 기억해 닫을 때 초점을 돌려준다
          await w.js("document.querySelector('#portal-entry [data-orb-act=subs-manage]').focus()");await click(w,'[data-orb-act="subs-manage"]');await wait(500);
          const mg=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]');return {shown:!!r&&!r.hidden,mode:document.documentElement.dataset.orbClient,solioHidden:document.querySelector('#portal-entry [data-room=solio]').hidden,onSay:document.activeElement===r?.querySelector('[data-aside-say]'),rows:r?r.querySelectorAll('button.row[data-key]').length:0,board:!!document.querySelector('#solio-subscriptions .ms-top')};})()");
          check('9 「계정 관리」 opens the account management room in the face and the old board stays shut',mg.shown&&mg.mode==='app'&&mg.solioHidden&&mg.onSay&&mg.rows>=3&&!mg.board,mg);await captureWide(w,'manage-room');
          await key(w,'Escape');await wait(300);
          const back9=await w.js("(()=>({manage:document.querySelector('#portal-entry [data-room=manage]').hidden,solio:!document.querySelector('#portal-entry [data-room=solio]').hidden,focus:document.activeElement===document.querySelector('#portal-entry [data-orb-act=subs-manage]')}))()");
          check('9 Esc closes the room and gives focus back to 「계정 관리」',back9.manage&&back9.solio&&back9.focus,back9);
          // 펼침의 「설정」은 새 얼굴의 설정 방을 연다(2단계 둘째 조각 설계 9.2). 옛 설정 화면으로 가는 길은 없다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await w.js("document.querySelector('.fan [data-foot=settings]').focus()");await click(w,'.fan [data-foot="settings"]');await wait(700);
          const st9=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=settings]');return {shown:!!r&&!r.hidden,mode:document.documentElement.dataset.orbClient,onSay:document.activeElement===r?.querySelector('[data-aside-say]'),heading:document.querySelector('#portal-entry [data-orb-heading]').textContent};})()");
          check('9 「설정」 opens the settings room in the face, not the old settings view',st9.shown&&st9.mode==='app'&&st9.onSay&&st9.heading==='설정',st9);await captureWide(w,'settings-room');
          // 「화면」 줄의 효과음 켜고 끄기(11-20). 켜진 채로 서고, 끄면 줄 글에 「효과음 꺼짐」이 붙는다. 다시 켜 두고 줄을 접는다
          const SND='#portal-entry [data-room=settings] [role=switch][data-room-arg=uiSound]',VIEW='#portal-entry [data-room=settings] button.row[data-key="view"]';
          await click(w,VIEW);await wait(500);
          const snd0=await w.js(`(()=>{const q=document.querySelector(${JSON.stringify(SND)});return {on:q?.getAttribute('aria-checked'),label:q?.getAttribute('aria-label')};})()`);
          await captureWide(w,'settings-view-sound');
          await click(w,SND);await wait(500);
          const snd1=await w.js(`(()=>({on:document.querySelector(${JSON.stringify(SND)})?.getAttribute('aria-checked'),row:document.querySelector(${JSON.stringify(VIEW)})?.textContent||''}))()`);
          await click(w,SND);await wait(500);
          const snd2=await w.js(`document.querySelector(${JSON.stringify(SND)})?.getAttribute('aria-checked')`);
          check('9 the screen line has the sound switch, on by default, and turning it off says so in the line',snd0.on==='true'&&snd0.label==='효과음'&&snd1.on==='false'&&snd1.row.includes('효과음 꺼짐')&&snd2==='true',{snd0,snd1,snd2});
          await click(w,VIEW);await wait(400);
          await key(w,'Escape');await wait(400);
          const lb2=await w.js("(()=>({settings:document.querySelector('#portal-entry [data-room=settings]').hidden,solio:!document.querySelector('#portal-entry [data-room=solio]').hidden,mode:document.documentElement.dataset.orbClient}))()");
          check('9 Esc closes the settings room back to Solio',lb2.settings&&lb2.solio&&lb2.mode==='app',lb2);
          await wait(700);check('17 coming back from a room with focus on the orb does not open the fan',!(await state(w)).fan&&await w.js("document.activeElement===document.querySelector('#portal-entry .here-orb')"));
          // 「계정」은 새 얼굴의 내 계정 방을 연다(2단계 둘째 조각 설계 9.3). 옛 내 계정 화면은 그 방의 「마을 기록」으로만 간다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await click(w,'.fan [data-foot="account"]');await wait(700);
          const ar=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=account]');return {shown:!!r&&!r.hidden,mode:document.documentElement.dataset.orbClient,say:(r?.querySelector('[data-aside-text]')||{}).textContent||'',onSay:document.activeElement===r?.querySelector('[data-aside-say]')};})()");
          check('9 「계정」 opens 내 계정 in the face, not the old account view',ar.shown&&ar.mode==='app'&&ar.say==='합성 회원 님으로 로그인했습니다.'&&ar.onSay,ar);
          const townSel="(()=>{const b=[...document.querySelectorAll('#portal-entry [data-room=account] button.row[data-key]')].find(x=>x.dataset.key==='data');return b;})()";
          await w.js(`${townSel}.click()`);await wait(400);
          await w.js(`(()=>{const t=[...${townSel}.nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='town');t.focus();t.click();return true;})()`);
          const la=await until(w,s=>s.mode==='legacy'&&s.ui==='app');check('9 the town record in 내 계정 opens the old account view',la.ok,la.state);await capture(w,'legacy-account');
          // 옛 화면에서는 어떤 단추를 눌러도 옛 홈 · 라이브러리 · 혜택 · 맞춤 정보로 가지 않는다(Fable 최종). 「작업실 열기」는 11-23부터 창 안의 Workspace를 열므로 아래에서 따로 본다
          const leak=await w.js("(async()=>{const tries=['[data-account-action=insight]','[data-view=home]','[data-view=library]','[data-view=benefits]'];const seen=[];for(const sel of tries){const b=document.querySelector(sel);if(b){b.click();await new Promise(r=>setTimeout(r,120));seen.push([sel,document.documentElement.dataset.view]);}}return {seen,hidden:getComputedStyle(document.querySelector('#view-account .setting-row:has([data-account-action=insight])')||document.body).display,back:getComputedStyle(document.querySelector('#view-account .ap-back')||document.body).display};})()");
          check('9 the old account view cannot leak to settings, home, library, benefits or insight, and its 「← 설정」 is hidden',leak.seen.length>0&&leak.seen.every(([,v])=>v==='account')&&leak.hidden==='none'&&leak.back==='none',leak);
          await click(w,'[data-orb-act="legacy-back"]');await until(w,s=>s.mode==='app'&&s.ui==='app');await wait(400);
          const tb=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=account]'),a=document.activeElement;return {shown:!!r&&!r.hidden,onTown:a?.dataset?.roomAct==='town'};})()");
          check('9 coming back from the old account view returns to 내 계정 with focus on 「열기」',tb.shown&&tb.onTown,tb);
          // 옛 내 계정의 「작업실 열기」는 옛 화면을 닫고 창 안의 Workspace를 연다(4단계 구현 설계 14.1). 이 계정에는 배정이 없어 펼침이 열려 까닭을 말하고, 옛 화면 어디로도 가지 않는다.
          // 펼침을 Esc로 닫으면 내 계정 방이 「내 데이터」 줄을 연 채로 남아 있다
          await w.js(`(()=>{const t=[...${townSel}.nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='town');t.focus();t.click();return true;})()`);
          const wl=await until(w,s=>s.mode==='legacy'&&s.ui==='app');
          const wb=await w.js("(()=>{const b=document.querySelector('#view-account [data-account-action=workspace]');if(!b)return false;b.focus();b.click();return true;})()");
          const wf=await until(w,s=>s.mode==='app'&&s.fan);await wait(500);
          const wo=await w.js("(()=>({view:document.documentElement.dataset.view??null,old:document.getElementById('view-account').hidden,said:(document.querySelector('#portal-entry [data-fan-error]')||{}).textContent||'',account:!document.querySelector('#portal-entry [data-room=account]').hidden}))()");
          check('9 「작업실 열기」 in the old account view closes it and, with no Workspace assignment, opens the fan and says why',wl.ok&&wb&&wf.ok&&wo.view===null&&wo.old&&wo.said==='이 계정에는 Workspace 배정이 없습니다.'&&wo.account&&!(await calls(w)).some(x=>x.startsWith('open:')),{legacy:wl.ok,pressed:wb,...wf.state,...wo});
          await capture(w,'legacy-workspace-not-assigned');
          await key(w,'Escape');const wc=await until(w,s=>!s.fan,{timeout:2000});
          const wr=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=account]'),b=[...r.querySelectorAll('button.row[data-key]')].find(x=>x.dataset.key==='data');return {room:!r.hidden,inert:r.inert,opened:!!b&&b.classList.contains('opened')};})()");
          check('9 Esc closes that fan and 내 계정 is there with its row still open',wc.ok&&wr.room&&!wr.inert&&wr.opened,wr);
          // Esc는 펼친 줄을 먼저 접고, 그다음 방을 닫는다. 첫 Esc 뒤에 방이 남고 줄만 접혔는지 먼저 본다(화면 검수 G1)
          await key(w,'Escape');await wait(200);
          const ae1=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=account]'),b=[...r.querySelectorAll('button.row[data-key]')].find(x=>x.dataset.key==='data');return {room:!r.hidden,open:r.querySelectorAll('.more.open').length,folded:!!b&&!b.classList.contains('opened')};})()");
          await key(w,'Escape');await wait(400);
          const ae2=await w.js("({room:!document.querySelector('#portal-entry [data-room=account]').hidden,solio:!document.querySelector('#portal-entry [data-room=solio]').hidden})");
          check('9 Esc folds the row, then closes 내 계정',ae1.room&&ae1.open===0&&ae1.folded&&!ae2.room&&ae2.solio,{ae1,ae2});
          // 14. 들어온 뒤 30초 동안 옛 모습의 대화상자 · 메뉴가 뜨지 않는다
          let stray=null;for(let i=0;i<60;i++){const s=await w.js("(()=>{const open=[...document.querySelectorAll('dialog[open]')].map(d=>d.id);const root=document.documentElement.dataset.orbClient;return {open,root};})()");if(s.open.length||s.root!=='app'){stray=s;break;}await wait(500);}
          check('14 nothing old opens over the face for 30 seconds',!stray,{stray});
          // 10. 로그아웃 → 묻는 화면
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await click(w,'.fan [data-foot="logout"]');
          const lo=await until(w,s=>s.phase==='auth'&&s.ui==='ask',{timeout:12000});check('10 sign-out returns to the ask scene',lo.ok&&(await calls(w)).includes('signOut'),lo.state);
          check('10 the returning flag is cleared',await w.js("localStorage.getItem('synk.orb.returning')===null"));
          // 3. 다시 켬(로그인 복원 1.5초 늦춤): 그동안 글 0, ask를 거치지 않고 솔리오까지
          await w.js('window.__orbFixture.setAuth('+JSON.stringify(signedIn('none',3))+')');await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});
          check('3 the returning flag is set after entry',await w.js("localStorage.getItem('synk.orb.returning')==='1'"));
          // 같은 저장소(파티션)로 창을 새로 띄워 다시 켠 것처럼 한다
          w.win.destroy();w=await open({partition:part});const t3=Date.now();await load(w);await w.js('window.__orbFixture.configure('+JSON.stringify({subs:subsReady})+')');
          setTimeout(()=>{w.js('window.__orbFixture.restore('+JSON.stringify(signedIn('none',4))+')').catch(()=>{});},1500);
          let seen=[];const tEnd=Date.now()+9000;let arrived=null;
          while(Date.now()<tEnd){const s=await w.js("(()=>{const st=document.querySelector('.orb-stage');const ask=document.querySelector('[data-layer=ask]');const sw=document.querySelector('[data-layer=switch]');return {phase:document.getElementById('portal-entry')?.dataset.portalState,ui:st?.dataset.ui,askVisible:ask?getComputedStyle(ask).visibility!=='hidden':false,swVisible:sw?getComputedStyle(sw).visibility!=='hidden':false,mode:document.documentElement.dataset.orbClient};})()");seen.push(s);if(s.mode==='app'&&s.ui==='app'){arrived=Date.now()-t3;break;}await wait(50);}
          timings.returningToSolio=arrived;
          check('3 returning boot never shows the ask or chooser layer and reaches Solio',arrived!==null&&!seen.some(s=>s.askVisible||s.swVisible||s.phase==='auth'),{arrivedMs:arrived,phases:[...new Set(seen.map(s=>s.phase))]});
          w.win.destroy();
        }
        // 16. 솔리오 「방문자 분석」(사이트방문 설계 6절, 맡긴 세션 11-18). 12-01에 구 곁의 오브제 줄을 걷었고(결정 12-01), 12-06부터 볼 계정에게는 머리의 「사무실」 칸과
        //     사무실 하위 탭 줄(구독 · 방문자)이 입구다(솔리오_로비리디자인_20261206 설계 3절). 요약에서 온 글은 글자로만 들어가고, 손을 올려 머물러도 열리지 않고(12-02),
        //     자판으로 하위 탭을 골라도 초점이 그 탭에 남고 Tab이 방 안으로 내려가며, 맨 아랫줄은 아래 흐림 위에 남고, 다른 계정에는 앞 계정의 답이 남지 않는다
        if(only('16')&&mode==='main'){
          const w=await open();await boot(w,{subs:subsReady,visits:{ok:true,available:true,summary:visitSummary()}},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const heads=()=>w.js("(()=>{const vis=b=>!!b&&!b.hidden&&!b.closest('[hidden]')&&b.getClientRects().length>0;return {seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.getAttribute('aria-selected')),sub:[...document.querySelectorAll('#portal-entry [data-office-subnav] [data-orb-arg]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.textContent+':'+b.getAttribute('aria-current')),objs:[...document.querySelectorAll('#portal-entry [data-orb-prog]')].filter(vis).length,rail:document.querySelector('#portal-entry [data-orb-rail]').hidden,prog:document.querySelector('#portal-entry .orb-stage').dataset.prog||null,today:vis(document.querySelector('#portal-entry [data-room=solio-oneclick] [data-tl]'))};})()");
          const h0=await heads();
          check('16 a viewer account lands on 오늘 with no head axis tabs, no sub tab row and no object rail',h0.seg.length===0&&h0.prog==='oneclick'&&h0.today&&h0.objs===0&&h0.rail&&h0.sub.length===0,h0);
          const asked=(await calls(w)).filter(c=>c==='visits-snapshot').length;check('16 the summary is read once on arriving at Solio',asked===1,{asked});
          // 방문자 분석은 오늘의 「괜찮은 것」 판이나 Ctrl K 「안쪽 방」에서 연다. 방 위에는 「‹ 오늘」 뒤로 단추 하나만 선다
          const g1=await goRoom(w,'visits');const h1=await heads();
          check('16 Ctrl K 방문자와 사이트 opens 방문자 분석 for an account without an office, with only the 「‹ 오늘」 bar above it',g1.ok&&JSON.stringify(g1.path)===JSON.stringify(['palette:visits'])&&JSON.stringify(h1.sub)===JSON.stringify(['oneclick:오늘:null'])&&h1.seg.length===0&&!h1.today,{g1,h1});
          check('16 opening 방문자 분석 reads its summary again',(await calls(w)).filter(c=>c==='visits-snapshot').length>=asked+1);
          await capture(w,'visits-today-bar');
          // 손을 올려 머물러도 열리지 않는다(12-02 유호님 「마우스오버 자동 열림 제거」). 「‹ 오늘」 뒤로 단추 위에 머물러도 오늘로 돌아가지 않는다
          await w.js("(()=>{window.__ptr=null;window.__move=(x,y)=>{const t=document.elementFromPoint(x,y)||document.body,prev=window.__ptr,o={bubbles:true,cancelable:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,clientX:x,clientY:y};if(prev!==t){if(prev)prev.dispatchEvent(new PointerEvent('pointerout',{...o,relatedTarget:t}));t.dispatchEvent(new PointerEvent('pointerover',{...o,relatedTarget:prev}));window.__ptr=t;}t.dispatchEvent(new PointerEvent('pointermove',o));return true;};return true;})()");
          const move=async(x,y)=>{await w.js('window.__move('+x+','+y+')');await wait(20);};
          const rect=sel=>w.js('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()');
          const st=await rect('#portal-entry [data-office-subnav] .subnav-back');await move(st.x,st.y);await wait(1300);
          const rest=await w.js("({prog:document.querySelector('#portal-entry .orb-stage').dataset.prog,fan:document.querySelector('#portal-entry .orb-stage').dataset.fan==='1',on:document.elementFromPoint("+st.x+","+st.y+")?.closest?.('[data-office-subnav] [data-orb-arg]')?.dataset.orbArg||null,hit:(document.elementFromPoint("+st.x+","+st.y+")?.outerHTML||'').slice(0,90)})");
          const geo=await w.js("(()=>{const b=s=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];};return {orb:b('#portal-entry .here-orb'),name:b('#portal-entry .here-name'),back:b('#portal-entry [data-office-subnav] .subnav-back'),fan:b('#portal-entry .fan')};})()");
          if(rest.fan)await capture(w,'visits-back-rest-fan');
          check('16 resting the pointer on 「‹ 오늘」 does not go back',rest.prog==='visits',{...rest,geo});
          check('16 resting the pointer on 「‹ 오늘」 keeps it under the hand: the fan near the orb does not open over it',rest.on==='oneclick'&&!rest.fan,{...rest,geo});
          if(rest.fan){await key(w,'Escape');await wait(400);}
          // 찍는 동안 창 크기가 바뀌어도 손 밑의 탭이 눌리지 않게 포인터를 왼쪽 아래 빈 곳에 둔다
          await move(12,660);await wait(500);
          await captureSizes(w,'visits');
          // 요약에서 온 글은 글자로만 들어간다
          const xss=await w.js("(()=>{const room=document.querySelector('#portal-entry [data-room=solio-visits]');return {imgs:room.querySelectorAll('img').length,asText:[...room.querySelectorAll('.mid')].some(m=>m.textContent.startsWith('<img src=x')),ran:window.__visXss===1,rows:room.querySelectorAll('button.row[data-vis]').length,say:room.querySelector('[data-vis-say]').textContent,hidden:room.hidden};})()");
          check('16 summary words stay plain text in the room (no element is made from them)',xss.imgs===0&&xss.asText&&!xss.ran&&xss.rows===5&&!xss.hidden&&xss.say.length>0,xss);
          // 줄을 모두 눌러 펼치고 맨 아래로 내린다: 맨 아랫줄은 아래 흐림(30px) 위에 남는다
          await move(720,860);
          for(let i=0;i<5;i++)await w.js("document.querySelectorAll('#portal-entry [data-room=solio-visits] button.row[data-vis]')["+i+"].click()");
          await wait(900);await capture(w,'visits-open');
          // 펼친 안쪽 줄은 바깥 줄보다 촘촘하다(시안: 위아래 8px, 줄 사이 36~40px)
          const inner=await w.js("(()=>{const m=document.querySelector('#portal-entry [data-room=solio-visits] .more.open .more-in');const rows=[...m.querySelectorAll(':scope > .row')];const tops=rows.map(r=>Math.round(r.getBoundingClientRect().top));const cs=rows[0]?getComputedStyle(rows[0]):null;return {heights:rows.map(r=>Math.round(r.getBoundingClientRect().height)),steps:tops.slice(1).map((t,i)=>t-tops[i]),padding:cs?cs.paddingTop+' '+cs.paddingBottom:null,display:cs?.display,outer:Math.round(document.querySelector('#portal-entry [data-room=solio-visits] button.row[data-vis]').getBoundingClientRect().height)};})()");
          check('16 opened inner lines are tighter than the outer lines (about 36 to 40 px apart)',inner.steps.length>0&&inner.steps.every(s=>s>=30&&s<=44),inner);
          const bottom=await w.js("(()=>{const room=document.querySelector('#portal-entry [data-room=solio-visits]');room.scrollTop=room.scrollHeight;room.dispatchEvent(new Event('scroll'));const r=room.getBoundingClientRect(),read=room.querySelector('.read').getBoundingClientRect(),cs=getComputedStyle(room),m=cs.maskImage||cs.webkitMaskImage||'';return {scrolls:room.scrollHeight>room.clientHeight+4,gap:Math.round(r.bottom-read.bottom),mask:m.includes('linear-gradient'),topFade:room.classList.contains('scrolled')&&(m.startsWith('linear-gradient(transparent')||m.startsWith('linear-gradient(rgba(0, 0, 0, 0)')),open:room.querySelectorAll('.more.open').length};})()");
          check('16 the last line stays above the bottom fade, and a scrolled room fades its top edge too',bottom.scrolls&&bottom.mask&&bottom.topFade&&bottom.open===5&&bottom.gap>=30,bottom);
          await capture(w,'visits-bottom');
          // 새 장면(같은 방을 Ctrl K로 다시 열어 읽은 요약. 찾기 창은 지금 방도 「지금 여기」로 보여 준다)이 와도 눌러 고정한 줄과 펼침이 그대로다(0.4.97 공개 후보 검수 A2).
          // 찾기 창이 초점을 가져가므로 줄의 자판 초점은 여기서 보지 않는다
          const rowsNow="[...document.querySelectorAll('#portal-entry [data-room=solio-visits] button.row[data-vis]')]";
          const before=await w.js("(()=>{const rows="+rowsNow+";rows[1].focus({preventScroll:true});return {vals:rows.map(b=>b.querySelector('.val').textContent),focus:document.activeElement?.dataset?.vis||null};})()");
          await w.js('window.__orbFixture.setVisits('+JSON.stringify({ok:true,available:true,summary:{...visitSummary(),방문:{...visitSummary().방문,사람:13,앞사람:10}}})+')');
          const reads=(await calls(w)).filter(c=>c==='visits-snapshot').length;
          const again=await paletteRun(w,'방문자와 사이트');await wait(700);
          const kept=await w.js("(()=>{const rows="+rowsNow+";return {reads:window.__orbFixture.calls().filter(c=>c==='visits-snapshot').length,vals:rows.map(b=>b.querySelector('.val').textContent),pinned:rows.filter(b=>b.classList.contains('pin')&&b.classList.contains('opened')&&b.getAttribute('aria-expanded')==='true'&&!b.nextElementSibling.hasAttribute('aria-hidden')).length,open:document.querySelectorAll('#portal-entry [data-room=solio-visits] .more.open').length,focus:document.activeElement?.dataset?.vis||null,prog:document.querySelector('#portal-entry .orb-stage').dataset.prog};})()");
          check('16 a fresh read of the same room (Ctrl K to it again) keeps the pinned lines open',again&&kept.reads===reads+1&&JSON.stringify(kept.vals)!==JSON.stringify(before.vals)&&kept.pinned===5&&kept.open===5&&kept.prog==='visits',{again,before,...kept});
          // 자판: 「‹ 오늘」 뒤로 단추에서 Tab은 연 방 안으로 내려가고, Enter는 오늘로 돌아간다(초점은 얼굴 안에 남는다)
          const kbState="({back:!!document.activeElement?.closest?.('[data-office-subnav]'),orb:document.activeElement===document.querySelector('#portal-entry .here-orb'),room:document.activeElement?.closest?.('[data-room]')?.dataset?.room||null,prog:document.querySelector('#portal-entry .orb-stage').dataset.prog,todo:(e=>!!e&&!e.closest('[hidden]'))(document.querySelector('#portal-entry [data-room=solio-todo]')),today:(()=>{const t=document.querySelector('#portal-entry [data-room=solio-oneclick] [data-tl]');return !!t&&!t.closest('[hidden]')&&t.getClientRects().length>0;})(),inFace:document.querySelector('#portal-entry').contains(document.activeElement)&&document.activeElement!==document.body,active:(document.activeElement?.outerHTML||'').slice(0,80)})";
          await w.js("document.querySelector('#portal-entry [data-office-subnav] .subnav-back').focus()");
          let kbIn=null;for(let i=0;i<8;i++){await key(w,'Tab');await wait(120);kbIn=await w.js(kbState);if(kbIn.room)break;}
          check('16 Tab from the 「‹ 오늘」 bar goes into the open 방문자 분석 room',kbIn?.room==='solio-visits'&&kbIn.prog==='visits',kbIn);
          // 「‹ 오늘」 뒤에 얼굴 안의 Tab 자리가 하나도 없으면(그 뒤의 자리를 잠깐 tabindex=-1로 빼서 흉내 낸다) Tab은 얼굴 밖으로 나가지 않고 처음으로 돈다(0.4.97 최종 다시 검수 v4 P3의 의심).
          // Electron은 문서 끝의 Tab을 문서 처음으로 돌리므로 얼굴의 첫 자리로 온다(이 동작을 지키는 검사). 실제 앱에서는 「‹ 오늘」 뒤에 방과 창 단추가 있어 Tab이 그리로 가는 것이 맞는 차례다
          await w.js("(()=>{const root=document.querySelector('#portal-entry'),last=[...document.querySelectorAll('#portal-entry [data-office-subnav] [data-orb-arg]')].at(-1);window.__untab=[];for(const e of document.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')){if(e!==last&&(last.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING)){window.__untab.push([e,e.getAttribute('tabindex')]);e.setAttribute('tabindex','-1');}}last.focus();return true;})()");await key(w,'Tab');await wait(250);
          const wrap=await w.js("(()=>{const a=document.activeElement,root=document.querySelector('#portal-entry');const tabbable=[...root.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href],[tabindex]')].filter(e=>e.getAttribute('tabindex')!=='-1'&&!e.closest('[inert]')&&!e.hidden&&!e.closest('[hidden]')&&e.getClientRects().length>0);const r={inRoot:root.contains(a),first:a===tabbable[0],active:(a?.outerHTML||'').slice(0,80),firstIs:(tabbable[0]?.outerHTML||'').slice(0,80)};for(const [e,t] of window.__untab){if(t===null)e.removeAttribute('tabindex');else e.setAttribute('tabindex',t);}return r;})()");
          check('16 with no Tab stop left after the 「‹ 오늘」 bar, Tab wraps to the start of the face instead of leaving it',wrap.inRoot&&wrap.first,wrap);
          await w.js("document.querySelector('#portal-entry [data-office-subnav] .subnav-back').focus()");await key(w,'Return');await wait(700);
          const kbBack=await w.js(kbState);
          check('16 Enter on 「‹ 오늘」 goes back to 오늘 and the focus stays in the face',kbBack.prog==='oneclick'&&kbBack.today&&!kbBack.todo&&kbBack.inFace,kbBack);
          await move(720,860);await wait(300);
          // 방문자 분석을 다시 연 뒤 Ctrl K로 구독과 정산을 연다(찾기가 실제로 구독 방을 여는지 보게)
          await goRoom(w,'visits');
          const beforeSubs=await progNow(w);
          const gs=await goRoom(w,'subs');
          check('16 from 방문자 분석, Ctrl K 구독과 정산 brings the subscriptions room',beforeSubs==='visits'&&gs.ok&&JSON.stringify(gs.path)===JSON.stringify(['palette:subs'])&&!(await w.js("document.querySelector('#portal-entry [data-room=solio]').hidden")),{beforeSubs,gs});
          // 아직 숫자가 없는 요약: 다섯 줄이 모두 남고 큰 숫자 자리가 「측정 전」이다(방을 열 때 다시 읽는다)
          await w.js('window.__orbFixture.setVisits('+JSON.stringify({ok:true,available:true,summary:visitEarly()})+')');
          await goRoom(w,'visits');await wait(400);
          const early=await w.js("(()=>{const room=document.querySelector('#portal-entry [data-room=solio-visits]');return {rows:room.querySelectorAll('button.row[data-vis]').length,vals:[...room.querySelectorAll('button.row[data-vis] .val')].map(v=>v.textContent),zero:/(^|[^0-9])0번/.test([...room.querySelectorAll('button.row[data-vis]')].map(b=>b.textContent).join(' '))};})()");
          check('16 a summary with no numbers yet keeps all five lines as 「측정 전」 with a reason, never 0',early.rows===5&&early.vals.every(v=>v==='측정 전')&&!early.zero,early);
          await capture(w,'visits-early');
          // 다른 계정(볼 계정이 아님)이 들어오면 앞 계정의 답이 화면에 남지 않는다. 오늘에 서고, 방문자와 사이트는 사이트 점검만으로 열린다
          await w.js('window.__orbFixture.setVisits('+JSON.stringify({ok:true,available:false})+')');
          await w.js('window.__orbFixture.setAuth('+JSON.stringify({...signedIn('none',7),account:{synk_user_id:'60000000-0000-4000-8000-000000000006',display_name:'다른 회원'}})+')');
          await wait(600);const back=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1200);
          const h2=await heads();
          const gone=await w.js("(()=>{const room=document.querySelector('#portal-entry [data-room=solio-visits]');return {hidden:room.hidden,rows:room.querySelectorAll('button.row').length,say:room.querySelector('[data-vis-say]').textContent,anyText:/사람이|검색|AI에게/.test(room.textContent)};})()");
          const g3=await goRoom(w,'oneclick'),g4=await goRoom(w,'visits');
          const site=await w.js("(()=>{const room=document.querySelector('#portal-entry [data-room=solio-visits]'),sp=room.querySelector('[data-std-face]'),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0;return {probe:vis(sp),rows:room.querySelectorAll('button.row[data-vis]').length,anyText:/사람이|AI에게/.test(room.textContent)};})()");
          check('16 another account (not a viewer) lands on 오늘, never sees the previous answer, and reaches 방문자와 사이트 for the site check only',back.ok&&h2.seg.length===0&&h2.today&&h2.sub.length===0&&h2.objs===0&&gone.hidden&&gone.rows===0&&!gone.say&&!gone.anyText&&g3.ok&&g4.ok&&site.probe&&site.rows===0&&!site.anyText,{h2,g3,g4,site,...gone});
          w.win.destroy();
        }
        // 19. 솔리오 「계정 건강」(계정건강 PC앱_구현설계 10절 · 11절). 12-13부터 입구는 오늘의 묶음 줄과 Ctrl K 「안쪽 방」이고, 칸이 둘 이상이면 방 맨 위에 현황 칸 줄이 선다.
        //     셋을 모두 볼 계정과 계정 건강만 보이는 계정의 경우를 본다.
        //     요약은 판 1의 견본(tests/fixtures)을 지금 시각으로 옮겨 쓴다. 안쪽 글 하나에 태그를 넣어 글자로만 들어가는지 본다
        if(only('19')&&mode==='main'){
          const sample=JSON.parse(fs.readFileSync(path.join(root,'tests','fixtures','sns-health-summary-v1.json'),'utf8'));
          const healthSummary=(patch={})=>{const s=JSON.parse(JSON.stringify(sample));s.만든때=new Date(now-H).toISOString();s.숫자={게시:new Date(now-2*H).toISOString(),팔로워:day(1)};
            const say=s.방.rows[0].more.findIndex(m=>m[0]==='text');if(say>=0)s.방.rows[0].more[say]=['text','<img src=x onerror=window.__heaXss=1> 잘된 편과 안 된 편은 첫 장면에서 갈립니다.'];return Object.assign(s,patch);};
          const healthAnswer=summary=>({ok:true,available:true,summary});
          // 보이는 하위 탭(이름과 aria-current). 옛 오브제 줄이 다시 서지 않는지도 센다
          const subTabs=w=>w.js("(()=>{const vis=b=>!!b&&!b.hidden&&!b.closest('[hidden]')&&b.getClientRects().length>0;return {sub:[...document.querySelectorAll('#portal-entry [data-office-subnav] [data-orb-arg]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.textContent+':'+b.getAttribute('aria-current')),objs:[...document.querySelectorAll('#portal-entry [data-orb-prog]')].filter(vis).length,seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>b.dataset.orbArg)};})()");
          // 현황의 칸 줄(이름과 지금 칸). 칸이 하나뿐이면 줄이 서지 않는다
          const cellsOf=w=>w.js("[...document.querySelectorAll('#portal-entry [data-status-cells]:not([hidden]) [data-orb-arg]')].map(b=>b.dataset.orbArg+':'+(b.querySelector('b,.nm,span')||b).textContent.trim()+':'+(b.getAttribute('aria-current')||'false'))");
          const pointer=async w=>{await w.js("(()=>{window.__ptr=null;window.__move=(x,y)=>{const t=document.elementFromPoint(x,y)||document.body,prev=window.__ptr,o={bubbles:true,cancelable:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,clientX:x,clientY:y};if(prev!==t){if(prev)prev.dispatchEvent(new PointerEvent('pointerout',{...o,relatedTarget:t}));t.dispatchEvent(new PointerEvent('pointerover',{...o,relatedTarget:prev}));window.__ptr=t;}t.dispatchEvent(new PointerEvent('pointermove',o));return true;};return true;})()");};
          const move=async(w,x,y)=>{await w.js('window.__move('+x+','+y+')');await wait(20);};
          const rect=(w,sel)=>w.js('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()');
          const ROOM="document.querySelector('#portal-entry [data-room=solio-health]')";
          const rowsNow="[..."+ROOM+".querySelectorAll('button.row[data-vis]')]";

          // 가. 방문자 분석과 계정 건강을 모두 볼 계정: Ctrl K로 열고, 방 맨 위에 현황 칸 줄(SNS 상태 · 방문자와 사이트)이 선다
          const w=await open();await boot(w,{subs:subsReady,visits:{ok:true,available:true,summary:visitSummary()},health:healthAnswer(healthSummary())},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const asked=(await calls(w)).filter(c=>c==='health-snapshot').length,askedVisits=(await calls(w)).filter(c=>c==='visits-snapshot').length;
          check('19 each summary is read once on arriving at Solio',asked===1&&askedVisits===1,{asked,askedVisits});
          const g1=await goRoom(w,'health'),o1=await subTabs(w);
          check('19 a viewer of both reaches 계정 건강 through Ctrl K, the 현황 cells SNS 상태 · 방문자와 사이트 stand on top, only the 「‹ 오늘」 bar stands over it, and no object rail comes back',g1.ok&&JSON.stringify(g1.path)===JSON.stringify(['palette:health'])&&JSON.stringify(await cellsOf(w))===JSON.stringify(['health:SNS 상태:true','visits:방문자와 사이트:false'])&&JSON.stringify(o1.sub)===JSON.stringify(['oneclick:오늘:null'])&&o1.objs===0&&o1.seg.length===0,{g1,o1});
          await capture(w,'health-today-bar');
          // 계정 건강을 열 때 그 요약을 다시 읽는다. 방문자 분석은 많아야 한 번 더 읽는다
          check('19 opening 계정 건강 reads its summary again, and 방문자 분석 is read at most once more',(await calls(w)).filter(c=>c==='health-snapshot').length>=2&&(await calls(w)).filter(c=>c==='visits-snapshot').length<=2,{calls:(await calls(w)).filter(c=>/-snapshot$/.test(c))});
          await pointer(w);
          await move(w,12,660);await wait(500);
          await captureSizes(w,'health');
          // 줄의 칸끼리 글이 겹치지 않는다(오른쪽 맞춤 칸이 넘치면 왼쪽 칸 위로 번진다). 창 크기마다 글 상자로 잰다
          const gaps=[];
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);for(let i=0;i<40&&(await w.js('innerWidth'))!==W;i++)await wait(50);await wait(120);
            gaps.push(await w.js("(()=>{const box=(e)=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return b.width?b:null;};const rows=[..."+ROOM+".querySelectorAll('button.row[data-vis], .more-in > .row')];let min=1e9;for(const b of rows){const cells=[...b.children].map(box).filter(Boolean).filter(c=>c.height);for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){const a=cells[i],c=cells[j];if(a.bottom<=c.top+1||c.bottom<=a.top+1)continue;min=Math.min(min,Math.max(c.left-a.right,a.left-c.right));}}return {W:innerWidth,min:Math.round(min),gap:getComputedStyle(rows[0]).columnGap,cols:getComputedStyle("+ROOM+".querySelector('[data-hea-rows]')).gridTemplateColumns};})()"));}
          w.win.setContentSize(1440,900);await wait(300);
          check('19 the cells of an account line never run into each other at any app size (at least 12 px apart)',gaps.every(g=>g.min>=12),{gaps});
          // 방문자에 갔다가 현황의 SNS 상태 칸 위에 손을 올려 머물러도 열리지 않는다(12-02 마우스오버 자동 열림 제거). 누르면 열린다
          await goRoom(w,'visits');
          await move(w,720,640);await wait(400);
          const hp2=await rect(w,STATUS_CELL('health'));await move(w,hp2.x,hp2.y);await wait(1400);
          const restProg=await progNow(w);
          const cellPressed=await pressReachable(w,STATUS_CELL('health'));await wait(400);const g2prog=await progNow(w);
          check('19 resting on the SNS 상태 cell of 현황 does not open it, a press does',restProg==='visits'&&cellPressed&&g2prog==='health',{restProg,cellPressed,g2prog});
          // 요약의 글은 글자로만 들어가고, 줄 꼴 여섯이 그려진다
          await move(w,720,860);
          const room=await w.js("(()=>{const room="+ROOM+";return {hidden:room.hidden,imgs:room.querySelectorAll('img').length,asText:[...room.querySelectorAll('.more-text')].some(m=>m.textContent.startsWith('<img src=x')),ran:window.__heaXss===1,rows:room.querySelectorAll('button.row[data-vis]').length,say:room.querySelector('[data-hea-say]').textContent,then:room.querySelector('[data-hea-then]').textContent,when:room.querySelector('[data-hea-when]').textContent,scope:room.querySelector('[data-hea-scope]').textContent,label:room.querySelector('[data-hea-rows]').getAttribute('aria-label'),bright:[...room.querySelectorAll('button.row[data-vis]')].map(b=>b.classList.contains('now')),speech:room.querySelector('button.row[data-vis]').getAttribute('aria-label')};})()");
          check('19 the 계정 건강 room shows the conclusion, one line per account, when it was measured, and summary words only as text',!room.hidden&&room.imgs===0&&room.asText&&!room.ran&&room.rows===sample.방.rows.length&&room.say===sample.방.say&&room.then===sample.방.then&&room.scope===sample.방.scope&&/^게시 숫자는 .+, 팔로워는 .+에 잰 값입니다\./.test(room.when)&&room.label==='SNS 계정 건강'&&JSON.stringify(room.bright)===JSON.stringify(sample.방.rows.map(r=>!!r.now)),room);
          for(let i=0;i<sample.방.rows.length;i++)await w.js(rowsNow+"["+i+"].click()");
          await wait(900);
          const kinds=await w.js("(()=>{const m="+ROOM+".querySelector('.more.open .more-in');const flow=m.querySelector('.flow');const steps=[...flow.querySelectorAll('.step')];const sub=[...m.querySelectorAll(':scope > .row.sub:not(.do):not(.good):not(.goal)')];const firstDo=m.querySelector('.row.do');return {say:!!m.querySelector('.more-say'),good:!!m.querySelector('.row.good'),heads:m.querySelectorAll('.more-head').length,texts:m.querySelectorAll('.more-text').length,dos:m.querySelectorAll('.row.do').length,firstDoLine:firstDo.classList.contains('first')&&getComputedStyle(firstDo).borderTopStyle==='solid',goal:!!m.querySelector('.row.goal'),steps:steps.map(s=>s.querySelector('b').textContent),leak:steps.map(s=>s.classList.contains('leak')),stepsInRow:new Set(steps.map(s=>Math.round(s.getBoundingClientRect().top))).size,marked:sub.map(r=>r.classList.contains('now')),list:flow.getAttribute('role')+'/'+steps.map(s=>s.getAttribute('role')).join(',')};})()");
          const want=sample.방.rows[0].more;
          check('19 an opened account shows the six new line kinds in the sketch order, the path left to right with only the leaking step bright',kinds.say&&kinds.good&&kinds.heads===want.filter(m=>m[0]==='head').length&&kinds.dos===want.filter(m=>m[0]==='do').length&&kinds.firstDoLine&&kinds.goal===want.some(m=>m[0]==='goal')&&kinds.steps[0]==='1,000'&&kinds.steps.length===want.find(m=>m[0]==='flow')[1].length+1&&kinds.leak.filter(Boolean).length===1&&kinds.stepsInRow===1&&JSON.stringify(kinds.marked)===JSON.stringify(want.filter(m=>m[0]==='row').map(m=>!!m[5]))&&kinds.list.startsWith('list/listitem'),kinds);
          await capture(w,'health-open');
          await w.js(ROOM+".scrollTop=0");await w.js(rowsNow+"[0].scrollIntoView({block:'start'})");await wait(200);
          await capture(w,'health-open-first');
          const bottom=await w.js("(()=>{const room="+ROOM+";room.scrollTop=room.scrollHeight;room.dispatchEvent(new Event('scroll'));const r=room.getBoundingClientRect(),read=room.querySelector('.read').getBoundingClientRect(),cs=getComputedStyle(room),m=cs.maskImage||cs.webkitMaskImage||'';return {scrolls:room.scrollHeight>room.clientHeight+4,gap:Math.round(r.bottom-read.bottom),mask:m.includes('linear-gradient'),topFade:room.classList.contains('scrolled'),open:room.querySelectorAll('.more.open').length};})()");
          check('19 the last line stays above the bottom fade, and a scrolled room fades its top edge too',bottom.scrolls&&bottom.mask&&bottom.topFade&&bottom.open===sample.방.rows.length&&bottom.gap>=30,bottom);
          await capture(w,'health-bottom');
          // 새 장면(현황의 SNS 상태 칸을 다시 눌러 읽은 요약)이 와도 눌러 고정한 줄, 펼침, 자판 초점이 그대로다
          const before=await w.js("(()=>{const rows="+rowsNow+";rows[1].focus({preventScroll:true});return {when:rows.map(b=>b.querySelector('.when').textContent),focus:document.activeElement?.dataset?.vis||null};})()");
          const next=healthSummary();next.방.rows[0].when='팔로워 20,011 · 한 편 336번';
          await w.js('window.__orbFixture.setHealth('+JSON.stringify(healthAnswer(next))+')');
          // 마우스로 누르듯 초점은 옮기지 않고 SNS 상태 칸을 다시 누른다(다시 읽는 동안 줄의 자판 초점이 그대로인지 본다)
          await w.js("document.querySelector('#portal-entry [data-status-cells] [data-orb-arg=health]').click()");await wait(700);
          const kept=await w.js("(()=>{const rows="+rowsNow+";return {when:rows.map(b=>b.querySelector('.when').textContent),pinned:rows.filter(b=>b.classList.contains('pin')&&b.classList.contains('opened')&&b.getAttribute('aria-expanded')==='true').length,focus:document.activeElement?.dataset?.vis||null,prog:document.querySelector('#portal-entry .orb-stage').dataset.prog};})()");
          check('19 a fresh summary for the same account keeps the pinned lines open and the keyboard focus on its line',kept.when[0]==='팔로워 20,011 · 한 편 336번'&&kept.pinned===sample.방.rows.length&&before.focus!==null&&kept.focus===before.focus&&kept.prog==='health',{before,...kept});
          // Esc는 보이는 방의 펼친 줄을 접는다
          await key(w,'Escape');await wait(500);
          check('19 Esc folds the open lines of the 계정 건강 room',(await w.js(ROOM+".querySelectorAll('.more.open').length"))===0);
          // 자판: 「‹ 오늘」 뒤로 단추에서 Tab은 방 맨 위의 현황 칸 줄로 내려간다. 칸에서 Enter를 누르면 그 칸이 열리고 초점은 그 칸에 남는다
          const kbState="({cell:document.activeElement?.closest?.('[data-status-cells]')?document.activeElement.dataset.orbArg:null,back:!!document.activeElement?.closest?.('[data-office-subnav]'),room:document.activeElement?.closest?.('[data-room]')?.dataset?.room||null,prog:document.querySelector('#portal-entry .orb-stage').dataset.prog,active:(document.activeElement?.outerHTML||'').slice(0,90)})";
          await goRoom(w,'health');
          await w.js("document.querySelector('#portal-entry [data-office-subnav] .subnav-back').focus()");
          const kbPath=[];let kbTo=null;for(let i=0;i<8;i++){await key(w,'Tab');await wait(150);kbTo=await w.js(kbState);kbPath.push(kbTo.room?kbTo.room+':'+(kbTo.cell||''):kbTo.active);if(kbTo.room)break;}
          check('19 Tab from the 「‹ 오늘」 bar reaches the first 현황 cell (SNS 상태) before anything else in the 계정 건강 room',kbTo.cell==='health'&&kbTo.room==='solio-health'&&kbTo.prog==='health',{...kbTo,kbPath});
          await key(w,'Tab');await wait(150);const kbNext=await w.js(kbState);
          await key(w,'Return');await wait(600);
          const kb=await w.js(kbState);
          check('19 Enter on the 방문자와 사이트 cell opens it and keeps the focus on that cell',kbNext.cell==='visits'&&kb.cell==='visits'&&kb.prog==='visits',{kbNext,kb});
          await pressReachable(w,STATUS_CELL('health'));await wait(500);
          // 가운데 폭(768 · 641)에서도 길의 단계는 둘씩 놓이고, 줄을 바꾼 단계 왼쪽에 빈 세로 선이 남지 않는다(카본 A)
          const mids=[];
          await move(w,12,500);await w.js(rowsNow+"[0].click()");await wait(800);
          for(const W of [960,873,768,641]){w.win.setContentSize(W,560);for(let i=0;i<40&&(await w.js('innerWidth'))!==W;i++)await wait(50);await wait(300);
            await w.js(ROOM+".scrollTop=0");await w.js(rowsNow+"[0].scrollIntoView({block:'start'})");await w.js("(()=>{const h=[..."+ROOM+".querySelectorAll('.more.open .more-head')].at(-1);if(h)h.scrollIntoView({block:'start'});return true;})()");await wait(150);
            await capture(w,'health-open-'+W);
            mids.push(await w.js("(()=>{const m="+ROOM+".querySelector('.more.open .more-in');const sig=m.querySelector(':scope > .row.sub:not(.good):not(.goal):not(.do)'),nb=sig.querySelector('.nm').getBoundingClientRect(),mb=sig.querySelector('.mid').getBoundingClientRect(),rw="+ROOM+".clientWidth;const textUnder=mb.top>=nb.bottom-1&&mb.width>=Math.min(rw*0.6,520);const steps=[...m.querySelectorAll('.step')];const left=Math.min(...steps.map(s=>Math.round(s.getBoundingClientRect().left)));const room="+ROOM+";return {W:innerWidth,textUnder,midWidth:Math.round(mb.width),overflow:Math.max(document.documentElement.scrollWidth-innerWidth,room.scrollWidth-room.clientWidth),steps:steps.length,rows:new Set(steps.map(s=>Math.round(s.getBoundingClientRect().top))).size,rowStartsWithLine:steps.filter(s=>Math.round(s.getBoundingClientRect().left)===left&&getComputedStyle(s).borderLeftStyle!=='none'&&parseFloat(getComputedStyle(s).borderLeftWidth)>0).length};})()"));}
          w.win.setContentSize(1440,900);await wait(400);await w.js(rowsNow+"[0].click()");await wait(500);
          check('19 at 641 to 1000 px an open account puts its explanations under the names at full width, the path steps go two by two below 900 px, no step that starts a line carries a left rule, and the room does not overflow sideways',mids.every(m=>m.textUnder&&(m.W>900||m.rows===Math.ceil(m.steps/2))&&m.rowStartsWithLine===0&&m.overflow<=0),{mids});
          // 좁은 창(390): 이름 아래에 글, 단계는 둘씩
          await move(w,12,600);
          w.win.setContentSize(390,844);await wait(500);
          await w.js(ROOM+".scrollTop=0");await wait(100);
          await capture(w,'health-390');
          await w.js(rowsNow+"[0].click()");await wait(800);
          const narrow=await w.js("(()=>{const m="+ROOM+".querySelector('.more.open .more-in');const steps=[...m.querySelectorAll('.step')];const d=m.querySelector('.row.do');const nm=d.querySelector('.nm').getBoundingClientRect(),mid=d.querySelector('.mid').getBoundingClientRect();const room="+ROOM+";return {perRow:steps.length?steps.filter(s=>Math.round(s.getBoundingClientRect().top)===Math.round(steps[0].getBoundingClientRect().top)).length:0,midBelow:mid.top>=nm.bottom-1,overflow:Math.max(document.documentElement.scrollWidth-innerWidth,room.scrollWidth-room.clientWidth)};})()");
          check('19 at 390 px the words sit under the names and the steps go two by two',narrow.perRow===2&&narrow.midBelow&&narrow.overflow<=0,narrow);
          await capture(w,'health-open-390');
          await w.js(rowsNow+"[0].scrollIntoView({block:'start'})");await w.js(ROOM+".querySelector('.flow').scrollIntoView({block:'center'})");await wait(200);
          await capture(w,'health-flow-390');
          w.win.setContentSize(1440,900);await wait(400);
          // 다른 계정(볼 계정이 아님)이 들어오면 앞 계정의 답이 남지 않는다
          await w.js('window.__orbFixture.setVisits('+JSON.stringify({ok:true,available:false})+')');
          await w.js('window.__orbFixture.setHealth('+JSON.stringify({ok:true,available:false})+')');
          await w.js('window.__orbFixture.setAuth('+JSON.stringify({...signedIn('none',8),account:{synk_user_id:'60000000-0000-4000-8000-000000000006',display_name:'다른 회원'}})+')');
          await wait(600);const back=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1200);
          const gone=await w.js("(()=>{const room="+ROOM+";return {hidden:room.hidden,rows:room.querySelectorAll('button.row').length,say:room.querySelector('[data-hea-say]').textContent,rail:document.querySelector('#portal-entry [data-orb-rail]').hidden,today:(()=>{const t=document.querySelector('#portal-entry [data-room=solio-oneclick] [data-tl]');return !!t&&!t.closest('[hidden]')&&t.getClientRects().length>0;})()};})()"),tabsGone=await subTabs(w);
          // 볼 계정이 아니면 오늘에 서고, 현황은 사이트 점검(방문자와 사이트) 한 칸이라 칸 줄이 서지 않으며, 찾기에 SNS 상태가 없다
          const gt=await goRoom(w,'oneclick'),gvs=await goRoom(w,'visits'),cv=await cellsOf(w),gh=await goRoom(w,'health');
          check('19 another account (not a viewer) lands on 오늘, reaches 방문자와 사이트 for the site check only (no 현황 cell row, no SNS 상태), and never sees the previous 계정 건강 answer',back.ok&&gone.hidden&&gone.rows===0&&!gone.say&&gone.rail&&gone.today&&tabsGone.sub.length===0&&tabsGone.seg.length===0&&tabsGone.objs===0&&gt.ok&&gvs.ok&&cv.length===0&&!gh.ok,{...gone,tabsGone,gt,gvs,cv,gh});
          w.win.destroy();

          // 다. 현황의 세 칸이 모두 열린 계정(솔리오 통합 합류 설계 2-5절): 칸 줄은 방 맨 위에 서고, 어느 크기에서도 글이 겹치거나 옆으로 넘치지 않는다
          const t=await open();await boot(t,{subs:subsReady,visits:{ok:true,available:true,summary:visitSummary()},health:healthAnswer(healthSummary()),rsi:{ok:true,available:true,summary:{version:1,readAt:new Date().toISOString(),status:'ok',paused:false,off:false,offAt:null,pauseInfo:null,running:false,latest:null,snapshotProblem:null,trend:[],runs:[],lessons:[],proposals:[],decisions:{}}}},{restore:signedIn('none')});
          await until(t,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const g3=await goRoom(t,'rsi'),c3=await cellsOf(t);
          check('19 an account with all three opens 시스템 건강 through Ctrl K, and the cells stand in the order SNS 상태 · 방문자와 사이트 · 시스템 건강',g3.ok&&JSON.stringify(c3)===JSON.stringify(['health:SNS 상태:false','visits:방문자와 사이트:false','rsi:시스템 건강:true']),{g3,c3});
          const cellFit=[];
          for(const [W,Hh] of [[1440,900],[960,680],[390,844]]){t.win.setContentSize(W,Hh);await wait(380);for(let i=0;i<40&&(await t.js('innerWidth'))!==W;i++)await wait(50);await wait(200);
            for(const k of ['visits','health','rsi']){await pressReachable(t,STATUS_CELL(k));await wait(300);await capture(t,'status-'+k+'-'+W);
              cellFit.push(await t.js("(()=>{const n=document.querySelector('#portal-entry [data-status-cells]'),r=n.getBoundingClientRect(),cells=[...n.children].map(b=>{const t=e=>{const g=document.createRange();g.selectNodeContents(e);return g.getBoundingClientRect();},a=t(b.children[0]),w=t(b.children[1]),c=b.getBoundingClientRect();return {in:a.left>=c.left-1&&a.right<=c.right+1&&w.right<=c.right+1,apart:w.width===0||w.left-a.right>=4||w.top>=a.bottom-1};});return {W:innerWidth,on:n.querySelector('[aria-current=true]')?.dataset.orbArg,shown:!n.hidden&&r.width>0,spill:Math.max(0,document.documentElement.scrollWidth-innerWidth),cells};})()"));}}
          check('19 the 현황 cells fit at 1440, 960 and 390 px: nothing overlaps, leaves its cell or spills sideways',cellFit.length===9&&cellFit.every(c=>c.shown&&c.spill===0&&c.cells.length===3&&c.cells.every(x=>x.in&&x.apart)),{cellFit});
          t.win.setContentSize(1440,900);await wait(300);
          // 내 계정의 「이 PC의 자료」 줄
          await click(t,'.here-orb');await until(t,s=>s.fan);await wait(500);await click(t,'.fan [data-foot="account"]');await wait(900);
          await t.js("[...document.querySelectorAll('#portal-entry [data-room=account] button.row[data-key]')].find(b=>b.dataset.key==='pcdata')?.click()");await wait(700);
          for(const [W,Hh] of [[1440,900],[960,680],[390,844]]){t.win.setContentSize(W,Hh);await wait(600);await t.js("[...document.querySelectorAll('#portal-entry [data-room=account] button.row[data-key]')].find(b=>b.dataset.key==='pcdata')?.scrollIntoView({block:'center'})");await capture(t,'pcdata-'+W);}
          const wipeText=await t.js("[...document.querySelectorAll('#portal-entry button')].filter(b=>b.getClientRects().length&&/지우기$/.test(b.textContent)).map(b=>b.textContent)");
          await t.js("[...document.querySelectorAll('#portal-entry button')].find(b=>b.getClientRects().length&&b.textContent==='개인 칸 자료 지우기')?.click()");await wait(400);
          check('19 내 계정 has the 이 PC의 자료 line with its three buttons, and one press asks the main process once',JSON.stringify(wipeText)===JSON.stringify(['개인 칸 자료 지우기','회사 칸 자료 지우기','이 PC의 자료 모두 지우기'])&&JSON.stringify(await t.js('window.__orbFixture.wipes()'))===JSON.stringify([['compartment','personal']]),{wipeText,wipes:await t.js('window.__orbFixture.wipes()')});
          t.win.destroy();

          // 나. 계정 건강만 볼 계정(방문자 분석 답이 「볼 수 없음」인 경우): Ctrl K의 SNS 상태가 계정 건강을 연다
          const v=await open();await boot(v,{subs:subsReady,health:healthAnswer(healthSummary())},{restore:signedIn('none')});
          await until(v,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          check('19 the 방문자 분석 read still happens on the way into Solio (the viewer waiting list depends on it)',(await calls(v)).filter(c=>c==='visits-snapshot').length===1);
          const gv=await goRoom(v,'health'),o2=await subTabs(v);
          check('19 with only 계정 건강 shown, Ctrl K SNS 상태 opens it under the 「‹ 오늘」 bar',gv.ok&&JSON.stringify(gv.path)===JSON.stringify(['palette:health'])&&JSON.stringify(o2.sub)===JSON.stringify(['oneclick:오늘:null'])&&o2.objs===0,{gv,o2});
          await pointer(v);await move(v,12,660);await wait(400);
          await capture(v,'health-only-1440');
          v.win.destroy();
        }
        // 20. 솔리오 구독 방(11-24 계정판과 보고, docs/디자인/솔리오_구독비서_20261120/설계.md 11절): 맨 위에 계정판(서비스마다 지금 쓸 수 있는 계정 수와 계정 줄),
        //     그 아래 솔리오 보고(첫 줄과 셋까지). 줄은 상세내역 안에 접혀 있다. 다 쓴 계정 접기와 상세내역을 펼치고 접을 때 초점이 body로 빠지지 않는다(설계 검토 D9). 앱에서 닿는 크기에서 찍는다
        if(only('20')&&mode==='main'){
          // 다 쓴 계정이 있는 자료: Claude 넷(하나 남음, 둘 다 씀, 하나 다시 로그인), Codex 둘(하나는 5시간 한도)
          const subsFold={...subsRich,rows:[row('f-c1','claude',20,now+5*D,{email:'open@example.com'}),row('f-c2','claude',100,now+20*H,{email:'spent1@example.com'}),row('f-c3','claude',100,now+2*D,{email:'spent2@example.com'}),row('f-c4','claude',0,now+3*D,{email:'relog@example.com',state:'needs-login'}),
            row('f-g1','gpt',100,now+3*D,{email:'gpro@example.com'}),{...row('f-g2','gpt',33,now+6*D,{email:'gplus@example.com',plan:'plus'}),live:{readAt:now-5*60e3,session:{usedPercent:100,resetsAt:now+2*H},weekly:{usedPercent:33,resetsAt:now+6*D}}},
            // Gemini 둘(11-26 설계 11.10): flow-a는 지금 이 PC의 Antigravity에 로그인되어 읽은 줄, flow-b는 다른 계정이 로그인되어 있어 이틀 전 값만 있는 줄(state elsewhere)이다. 둘 다 Flow 크레딧을 기입했다
            ...[['f-m1','flow-a@example.com',5923,now+5*D+14*H,100,'ok',now-5*60e3,37,now+4*D],['f-m2','flow-b@example.com',25050,now+30*D,0,'elsewhere',now-2*D,20,now+3*D]].map(([id,email,flowCredit,flowCreditUntil,apiCredit,state,readAt,usedPercent,resetsAt])=>({id,service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state,live:{readAt,weekly:{usedPercent,resetsAt}},plan:'ultra_20x',email,flowCredit,flowCreditUntil,flowCreditAt:now-10*60e3,apiCredit,apiCreditAt:now-D}))],
            prices:{...subsRich.prices,services:{...subsRich.prices.services,gemini:{checked:new Date(now-5*D).toISOString().slice(0,10),currency:'KRW',tax:'included',plans:{ultra20x:{apiCredit:100,flowCredits:25000}}}}},
            usage:{accounts:{'f-c1':{rate3:5},'f-c2':{rate3:5},'f-c3':{rate3:5},'f-g1':{rate3:5},'f-g2':{rate3:5}}}};
          const w=await open();await boot(w,{subs:subsFold},{restore:signedIn('none'),fold:true});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          // 첫 화면은 원클릭 콕핏이다. 구독 방은 콕핏의 「AI 구독과 남은 한도」 줄로 연다(12-06 2축)
          await mustRoom(w,'subs','20');await wait(300);
          // 방이 뜨는 움직임(orb-room-up, 10px 아래에서 떠오름)이 숨은 창에서는 끝나지 않을 수 있다. 자리는 capture처럼 움직임을 끈 끝 모습으로 잰다
          await w.js("(()=>{if(!document.getElementById('orb-qa-still')){const st=document.createElement('style');st.id='orb-qa-still';st.textContent='#portal-entry,#portal-entry *{transition:none!important;animation:none!important}';document.head.append(st);}return true;})()");
          const look=()=>w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s);const det=q('[data-details]'),a=document.activeElement;return {brief:!q('[data-brief]').hidden,board:!q('[data-board]').hidden,repH:!q('[data-rep-h]').hidden,tag:q('[data-say-tag]').hidden?null:q('[data-say-tag]').textContent,say:q('[data-say]').textContent,then:q('[data-then]').textContent,report:[...q('[data-report]').children].map(li=>li.textContent),repMore:q('[data-rep-more]').hidden?null:q('[data-rep-more]').textContent,soonShown:!q('[data-soon]').hidden,diagShown:!q('[data-diag]').hidden,det:det&&!det.hidden?det.getAttribute('aria-expanded'):null,rows:!q('[data-rows]').hidden,top:!q('[data-details-top]').hidden,active:a?.dataset?.details!==undefined?'details':a?.dataset?.boardFold!==undefined?'fold:'+a.dataset.boardFold:a===document.body?'body':(a?.className||a?.tagName||'')};})()");
          // 12-12부터 Claude 사용량 화면의 짜임이다: 머리는 이름(.b-svc 첫 글) · 요금제(.b-sub) · 한 문장(.b-say), 줄은 이름 · 쓴 % · 초기화 때 · 막대 색 · 「현재」 글
          const cols=()=>w.js("(()=>[...document.querySelectorAll('#portal-entry [data-board-cols] > .b-col')].map(c=>({svc:c.querySelector('.b-svc').firstChild.textContent,sub:c.querySelector('.b-sub')?.textContent||'',say:c.querySelector('.b-say').textContent,hot:c.querySelector('.b-say').classList.contains('b-hot'),sayColor:getComputedStyle(c.querySelector('.b-say')).color,label:c.getAttribute('aria-label'),rows:[...c.querySelectorAll(':scope > .b-rows:not(.b-more) > li')].map(li=>[[...li.classList].filter(k=>/^b-(open|fix|held|out|idle|away)$/.test(k)).join(' ')+(li.classList.contains('b-first')?' b-first':''),li.querySelector('.b-name').textContent,li.querySelector('.b-pct').textContent,[...li.querySelector('.b-note').childNodes].filter(n=>!n.classList?.contains('sr')).map(n=>n.textContent).join(''),getComputedStyle(li.querySelector('.b-track')).display==='none'?'':getComputedStyle(li.querySelector('.b-bar i')||li).backgroundColor].join('|')),pace:[...c.querySelectorAll(':scope > .b-rows:not(.b-more) > li')].map(li=>li.querySelector('.b-pace > span')?.textContent||''),fold:c.querySelector('.b-fold')?.textContent||'',foldOpen:c.querySelector('.b-fold')?.getAttribute('aria-expanded')||null,more:c.querySelector('.b-more')?(c.querySelector('.b-more').hidden?0:c.querySelectorAll('.b-more > li').length):null,credit:c.querySelector('.b-head .b-credit')?.textContent||'',creditColor:c.querySelector('.b-head .b-credit')?getComputedStyle(c.querySelector('.b-head .b-credit')).color:'',foot:c.querySelector('.b-foot')?.textContent||''})))()");
          // 칸의 자리: 넓은 창은 왼쪽에 위아래로, 900~1099px 창은 한 줄에 나란히. 막대가 가장 짧은 계정 줄의 막대 폭도 잰다
          const geo=()=>w.js("(()=>({cols:[...document.querySelectorAll('#portal-entry [data-board-cols] > .b-col')].map(c=>{const r=c.getBoundingClientRect();return {svc:c.querySelector('.b-svc').firstChild.textContent,l:Math.round(r.left),t:Math.round(r.top),b:Math.round(r.bottom),w:Math.round(r.width)};}),bar:Math.min(...[...document.querySelectorAll('#portal-entry .b-col .b-row.b-open .b-bar')].map(b=>Math.round(b.getBoundingClientRect().width))),visible:Math.round(document.querySelector('#portal-entry [data-room=\"solio\"]').getBoundingClientRect().bottom-30)}))()");
          const f0=await look(),c0=await cols();
          check('20 the subscriptions room opens folded: the account board on top, the report under it, rows under 상세내역',f0.brief&&f0.board&&f0.repH&&f0.tag&&f0.say.length>0&&f0.det==='false'&&!f0.rows&&!f0.top&&!f0.soonShown&&!f0.diagShown,f0);
          check('20 the top never says plenty while an account is used up',!/넉넉/.test(f0.say+f0.then+f0.report.join(' ')),f0);
          // 계정판: 서비스마다 한 칸. 12-12부터 Claude 사용량 화면처럼 머리는 한 문장, 줄의 막대와 %는 이번 주에 쓴 양이고 쓸 수 있는 계정은 종이색 막대다.
          // 5시간 한도 계정은 흐린 막대와 붉은 때, 다 쓴 계정은 한 줄로 접힌다
          const paper='rgba(243, 241, 236, 0.92)',red='rgb(224, 112, 90)';
          const cl=c0.find(c=>c.svc==='Claude'),cx=c0.find(c=>c.svc==='Codex');
          check('20 the board: Claude says 1 of 4 open in one sentence, shows what the open account used this week on a paper bar with the now mark, the one to sign in again, and folds the two used up',Boolean(cl)&&cl.sub==='Pro 계정 4개'&&cl.say==='계정 4개 가운데 1개를 지금 쓸 수 있습니다. 합쳐서 74%를 사용했습니다.'&&!cl.hot&&cl.rows.length===2&&/^b-open( b-first)?\|open\|20%\|/.test(cl.rows[0])&&cl.rows[0].endsWith('|'+paper)&&/^현재: 7일 중 [1-7]일째$/.test(cl.pace[0])&&cl.rows[1]==='b-fix|relog||다시 로그인해야 합니다|'&&cl.pace[1]===''&&/^다 쓴 2개, .+에 .+부터 열림$/.test(cl.fold)&&cl.foldOpen==='false'&&cl.more===0,{c0});
          check('20 the board: Codex all shut says so once in red, and shows the 5-hour block as a dim weekly use with its time, never the paper bar',Boolean(cx)&&cx.say==='계정 2개가 지금 모두 막혀 있습니다.'&&cx.hot&&cx.sayColor===red&&!/지금 모두 막힘/.test(cx.say)&&cx.rows[0].startsWith('b-held|gplus|주간 33%|5시간 한도, ')&&!cx.rows[0].endsWith(paper)&&cx.rows[1].startsWith('b-out|gpro||다 씀, ')&&cx.rows[1].endsWith('|'),{c0});
          // 「현재」 글은 눈금 아래에 걸리지만 그 줄 안에서 끝나고, 막대 양 끝을 넘지 않는다. 눈금은 막대 위아래로 나온다
          const paceFit=await w.js("(()=>[...document.querySelectorAll('#portal-entry .b-col .b-row.b-paced')].map(li=>{const r=li.getBoundingClientRect(),cap=li.querySelector('.b-pace > span'),bar=li.querySelector('.b-bar').getBoundingClientRect(),mark=li.querySelector('.b-now').getBoundingClientRect();const c=cap.getBoundingClientRect();return {name:li.querySelector('.b-name').textContent,inRow:c.bottom<=r.bottom+0.5,inBar:c.left>=bar.left-0.5&&c.right<=bar.right+0.5,mark:mark.top<bar.top&&mark.bottom>bar.bottom,barH:Math.round(bar.height)};}))()");
          check('20 the now caption stays inside its row and inside the bar ends, the now mark crosses the 8px bar',paceFit.length>=2&&paceFit.every(x=>x.inRow&&x.inBar&&x.mark&&x.barH===8),paceFit);
          // Gemini 칸(설계 11.10): Claude · Codex 다음 셋째 칸. 큰 글은 Antigravity 한도로 지금 쓸 수 있는 계정 수다. 다른 계정 로그인 중인 계정은 흐린 막대와 읽은 날이다.
          // 머리 아래 약한 소제목은 기입한 Flow 크레딧이다(Cloud 크레딧은 쓰지 않는다). Claude · Codex 칸도 같은 자리에 무료 API 크레딧 소제목이 있다(11-26 유호님). 칸 아래 줄(b-foot)은 없다
          const gm=c0.find(c=>c.svc==='Gemini');
          check('20 the board: Gemini stands third with its Antigravity limit as the title, the other signed-in account dim, and the Flow credits as the weak subtitle; Claude and Codex carry a free API credit subtitle',JSON.stringify(c0.map(c=>c.svc))==='["Claude","Codex","Gemini"]'&&Boolean(gm)&&gm.say==='계정 2개 가운데 1개를 지금 쓸 수 있습니다.'&&!gm.hot&&gm.sub==='Antigravity 한도, Ultra 20x 계정 2개'&&gm.label==='Gemini 계정 2개 가운데 1개를 지금 쓸 수 있습니다. 1개는 다른 계정이 로그인되어 있습니다. Flow 크레딧 30,973개 남음.'&&gm.rows.length===2&&/^b-open( b-first)?\|flow-a\|37%\|.+ 초기화(먼저 쓰세요)?\|/.test(gm.rows[0])&&gm.rows[0].endsWith('|'+paper)&&/^b-away\|flow-b\|20%\|다른 계정 로그인 중, \d+월 \d+일 값\|/.test(gm.rows[1])&&!gm.rows[1].endsWith(paper)&&gm.pace[1]===''&&gm.fold===''&&gm.credit==='Flow 크레딧 30,973개 남음'&&gm.foot===''&&c0.filter(c=>c.svc!=='Gemini').every(c=>/^무료 API 크레딧 /.test(c.credit))&&c0.every(c=>c.creditColor==='rgba(243, 241, 236, 0.54)'),{gm,svcs:c0.map(c=>c.svc),credits:c0.map(c=>[c.credit,c.creditColor])});
          const g0=await geo(),[gc,gx,gg]=['Claude','Codex','Gemini'].map(s=>g0.cols.find(c=>c.svc===s));
          check('20 at 1440 the Gemini column stacks under Codex in the left column and ends inside the room’s visible area',Boolean(gc&&gx&&gg)&&gg.l===gc.l&&gg.w===gc.w&&gg.t>=gx.b&&gg.b<=g0.visible,g0);
          // 두 칸 짜임이 시작하는 낮은 창(1100×760)에서도 Gemini 칸이 보이는 자리에서 끝난다
          // 보이지 않는 시험 창은 크기 바뀜이 늦게 닿는다. 폭과 높이가 맞을 때까지 기다린 뒤 잰다(아래 sizeWH와 같은 방법)
          const resizeTo=async(W,Hh)=>{w.win.setContentSize(W,Hh);for(let i=0;i<60&&((await w.js('innerWidth'))!==W||(await w.js('innerHeight'))!==Hh);i++){w.win.webContents.invalidate();if(i===20)await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await wait(50);}await wait(200);};
          await resizeTo(1100,760);
          const g1=await geo(),gg1=g1.cols.find(c=>c.svc==='Gemini');
          check('20 at 1100×760 the stacked Gemini column ends inside the room’s visible area',Boolean(gg1)&&gg1.l===g1.cols[0].l&&gg1.b<=g1.visible,g1);
          await resizeTo(1440,900);
          // 보고 첫 줄은 계정판이 말하는 「모두 막힘」을 되풀이하지 않고 할 일을 말한다(설계 검토 6)
          check('20 the report leads with what to do while Codex is shut',f0.tag==='지금'&&/^Codex는 .+에 다시 열립니다\.$/.test(f0.say)&&f0.then==='그동안은 Claude open으로 일하세요.',f0);
          // 다 쓴 계정 접기: 그 자리에서 펼치고 접는다. 초점은 단추에 남는다
          await w.js("document.querySelector('#portal-entry [data-board-fold=\"claude\"]').focus()");
          await key(w,'Return');await wait(250);
          const c1=await cols(),f1=await look();
          check('20 the fold opens in place with Enter and keeps the focus on its button',c1.find(c=>c.svc==='Claude').foldOpen==='true'&&c1.find(c=>c.svc==='Claude').more===2&&f1.active==='fold:claude',{c1,active:f1.active});
          await capture(w,'board-fold-open');
          await key(w,'Return');await wait(250);
          const c2=await cols(),f2b=await look();
          check('20 the fold closes again and keeps the focus on its button',c2.find(c=>c.svc==='Claude').foldOpen==='false'&&c2.find(c=>c.svc==='Claude').more===0&&f2b.active==='fold:claude',{c2,active:f2b.active});
          // 앱 최소 창(960×680)에서도 맨 위부터 「다시 읽기」까지 한 화면에 든다(Fable 최종 F2와 같은 기준)
          w.win.setContentSize(960,680);await wait(450);
          // 방은 아래 30px을 흐리는 스크롤 칸이다. 창 높이가 아니라 방의 보이는 아래와 견주고, 스크롤이 생기지 않았는지도 본다(화면 검수 dial A7)
          const fit=await w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s),b=s=>q(s).getBoundingClientRect().bottom,room=q('[data-room=\"solio\"]');return {details:Math.round(b('[data-details]')),reread:Math.round(b('[data-orb-act=\"reread\"]')),visible:Math.round(room.getBoundingClientRect().bottom-30),scroll:room.scrollHeight-room.clientHeight};})()");
          check('20 at 960×680 the folded room fits down to 다시 읽기 inside the room’s visible area, without scrolling',fit.details<=fit.visible&&fit.reread<=fit.visible&&fit.scroll<=1,fit);
          // 960×680에서는 Claude · Codex · Gemini 세 칸이 한 줄에 선다. 셋째 칸이 아래로 내려가면 「다시 읽기」가 밀린다(설계 11.10)
          const g9=await geo();
          check('20 at 960×680 the three columns stand on one row and every open bar keeps some length',g9.cols.length===3&&g9.cols.every(c=>c.t===g9.cols[0].t)&&g9.bar>=40,g9);
          // 보고가 셋까지 차고 「보고 n개가 상세내역에 더 있습니다」 줄이 서도 「다시 읽기」까지 든다. 보고 줄을 복제해 셋을 채우고 잰 뒤 되돌린다(Fable 다시 검수 FA4)
          const fillAt=()=>w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s),rep=q('[data-report]'),more=q('[data-rep-more]'),room=q('[data-room=\"solio\"]');const added=[];while(rep.children.length<3){const c=rep.children[rep.children.length-1].cloneNode(true);rep.append(c);added.push(c);}const was=[more.hidden,more.textContent];more.hidden=false;more.textContent='보고 2개가 상세내역에 더 있습니다.';const b=s=>q(s).getBoundingClientRect().bottom;const r={h:innerHeight,items:rep.children.length,more:getComputedStyle(more).display!=='none',reread:Math.round(b('[data-orb-act=\"reread\"]')),visible:Math.round(room.getBoundingClientRect().bottom-30),scroll:room.scrollHeight-room.clientHeight};for(const c of added)c.remove();more.hidden=was[0];more.textContent=was[1];return r;})()");
          const full=await fillAt();
          check('20 at 960×680 three report lines and the 「보고 n개가 더」 line still fit down to 다시 읽기',full.h===680&&full.items===3&&full.more&&full.reread<=full.visible&&full.scroll<=1,full);
          // 낮은 창 규칙(높이 760 이하) 바로 위의 높이에서도 잰다(Fable 다시 검수 -c P3)
          // 보이지 않는 시험 창은 크기 바뀜이 늦게 닿는다. 폭과 높이가 모두 맞을 때까지 기다린 뒤 잰다(Fable 다시 검수 -d). 낮은 창 규칙 경계 둘레의 761 · 800 · 901
          const sizeWH=async(W,Hh)=>{w.win.setContentSize(W,Hh);for(let i=0;i<60&&((await w.js('innerWidth'))!==W||(await w.js('innerHeight'))!==Hh);i++){w.win.webContents.invalidate();if(i===20)await w.win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await wait(50);}await wait(120);};
          for(const Hh of [761,800,901]){await sizeWH(960,Hh);const fh=await fillAt();check('20 at 960×'+Hh+' three report lines and the 「보고 n개가 더」 line still fit down to 다시 읽기',fh.h===Hh&&fh.items===3&&fh.more&&fh.reread<=fh.visible&&fh.scroll<=1,fh);}
          w.win.setContentSize(1440,900);await wait(300);
          await captureSizes(w,'brief-folded');
          await click(w,'#portal-entry [data-details]');await wait(200);
          const f3=await look();
          check('20 상세내역 opens the rows and says so',f3.det==='true'&&f3.rows,f3);
          await captureWide(w,'brief-open');
          await w.js("document.querySelector('#portal-entry button.row[data-svc]').focus()");await wait(120);
          await key(w,'Tab');await wait(60);
          // 포인터로 누르면 누르는 순간 단추가 초점을 가져가 이 검사가 늘 통과한다. 초점을 줄 안에 둔 채 스크립트로 누른다(화면 검수 r2 B1)
          await w.js("document.querySelector('#portal-entry [data-details]').click()");await wait(200);
          const f4=await look();
          check('20 folding with the focus inside moves it to 상세내역, not to the page',f4.det==='false'&&!f4.rows&&f4.active==='details',f4);
          w.win.destroy();
          // ORB_QA_REAL=<스냅숏 JSON>: 이 PC의 실제 구독 자료({subs})로 같은 화면을 찍는다. 자료와 캡처는 git 밖에 둔다(공개 저장소)
          const real=process.env.ORB_QA_REAL?JSON.parse(fs.readFileSync(process.env.ORB_QA_REAL,'utf8')):null;
          if(real){
            const r=await open();await boot(r,{subs:real.subs},{restore:signedIn('none'),fold:true});
            await until(r,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(2200);await mustRoom(r,'subs','20 real');await wait(300);
            const lk=await r.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s);return {board:!q('[data-board]').hidden,repH:!q('[data-rep-h]').hidden,tag:!q('[data-say-tag]').hidden,say:q('[data-say]').textContent,then:q('[data-then]').textContent,report:[...q('[data-report]').children].map(li=>li.textContent)};})()");
            // 다 읽은 자료면 보고 머리와 첫 줄 꼬리표가 함께 서고, 오래된 자료면 둘 다 숨는다(카본 C6)
            check('20 real data renders the board, and the report head and the first-line tag stand or hide together',lk.board&&lk.say.length>0&&lk.repH===lk.tag,lk);
            await captureSizes(r,'real-folded');
            // 두 칸 짜임이 시작하는 폭(1100)도 한 장(Fable 다시 검수 FA4)
            r.win.setContentSize(1100,760);await wait(380);await capture(r,'real-folded-1100');r.win.setContentSize(1440,900);await wait(300);
            for(const b of await r.js("[...document.querySelectorAll('#portal-entry [data-board-fold]')].map(b=>b.dataset.boardFold)"))await click(r,'#portal-entry [data-board-fold="'+b+'"]');
            await wait(300);
            await captureWide(r,'real-fold-open');
            // 상세내역은 크기마다 그 창에서 연다. 큰 창에서 열고 줄이면 스크롤 자리가 남아 머리가 위로 넘어간 채 찍혔다(Fable 최종 F2).
            // 보이지 않는 시험 창에서는 부드러운 스크롤이 나아가지 않는다. 이 확인 동안만 움직임 줄이기로 두어 옮길 자리를 바로 잰다
            await r.js("document.documentElement.dataset.motion='reduced'");
            for(const [W,Hh] of [[1440,900],[960,680]]){r.win.setContentSize(W,Hh);await wait(380);await click(r,'#portal-entry [data-details]');await wait(800);
              const vis=await r.js("(()=>{const room=document.querySelector('#portal-entry .room[data-room=\"solio\"]'),t=document.querySelector('#portal-entry [data-details-top]'),f=!t.hidden?t:document.querySelector('#portal-entry [data-rows]');const a=room.getBoundingClientRect(),b=f.getBoundingClientRect();return {open:document.querySelector('#portal-entry [data-details]').getAttribute('aria-expanded'),top:Math.round(b.top-a.top),h:Math.round(a.height),st:Math.round(room.scrollTop),off:f.offsetTop,par:f.offsetParent?.className||''};})()");
              check('20 opening 상세내역 at '+W+' brings its head into view (Fable 최종 F2)',vis.open==='true'&&vis.top>=0&&vis.top<vis.h-40,vis);
              await capture(r,`real-open-${W}`);await click(r,'#portal-entry [data-details]');await wait(300);}
            await r.js("delete document.documentElement.dataset.motion");
            r.win.setContentSize(1440,900);await wait(300);
            r.win.destroy();
          }
        }
        // 21. 솔리오 「원클릭」(11-20 백업 방, 11-23 원클릭 방 — docs/디자인/솔리오_원클릭_20261123/PC앱_옮기기.md). 실제 입구가 있는 계정은 12-06부터 「원클릭」 허브의 「업무 폴더 백업」과
        //     오른쪽 요약 레일의 「자주 쓰는 원클릭」으로 들어가고(옛 오브제 줄은 12-01에 걷었다),
        //     방에 결론 · 할 일 단추 · 줄이 있다. 보호 중이면 줄 대신 원클릭 판(큰 단추 · 드라이브 판 · 네 줄 · 묶음 셋)이다.
        //     단추는 정해진 동작과 낱말만 넘기고, 엔진이 없을 때 · 관리자 확인 중 · 지키는 중 · 누른 뒤 · 기다림 · 끝 · 쉼 · 확인할 일을 찍는다. 입구가 없는 계정에는 오브제가 없다
        if(only('21')&&mode==='main'){
          const T=new Date(now).toISOString(),later=new Date(now+50*60000).toISOString(),before=new Date(now-10*60000).toISOString();
          const status={engine:'0.7.0',state:'safe',lastBackupAt:before,proof:{at:new Date(now-3*D).toISOString(),result:'passed'},attention:[],job:null,folders:4,bytes:53687091200,writer:true,nextRunAt:later,writtenAt:before};
          const GBy=1024**3;
          const space={createdAt:new Date(now-8*3600e3).toISOString(),lapFinishedAt:new Date(now-D).toISOString(),scanningDays:null,drive:{letter:'C',size:Math.round(953*GBy),free:Math.round(118.2*GBy),growthPerDay:Math.round(2.1*GBy),startLineGb:100,daysToStartLine:9},otherDrives:1,
            groups:[{grade:'auto',group:'temp',bytes:Math.round(12.1*GBy),count:1},{grade:'auto',group:'build',bytes:Math.round(11.3*GBy),count:4},{grade:'suggest',group:'worktree',bytes:Math.round(7*GBy),count:2},{grade:'view',group:'ai-app-copy',bytes:Math.round(302.7*GBy),count:30},{grade:'view',group:'ai-history',bytes:Math.round(47.4*GBy),count:1}]};
          const snap=patch=>({ok:true,available:true,view:'status',now:T,engine:{installed:true,version:'0.7.0'},status,feed:{state:'unknown',version:null},install:{phase:'idle',progress:0,code:null,mode:null},oneclick:null,space,app:{state:'current',current:'0.5.8',latest:'0.5.8'},...patch});
          const OC=(ago,stage,extra={})=>({at:new Date(Date.now()-ago).toISOString(),wokeAt:new Date(Date.now()-ago).toISOString(),woke:'started',stage,result:null,reason:null,answeredAt:null,...extra});
          const board=w=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-backup]');const b=r.querySelector('[data-bak-board]');const h=r.querySelector('[data-bak-helper]');const doc=document.documentElement;return {hidden:b.hidden,free:b.querySelector('.d-free')?.textContent||'',pred:b.querySelector('.d-pred')?.textContent||'',steps:[...b.querySelectorAll('.one-steps .one-step')].map(x=>x.dataset.k+'|'+x.className.replace(/^one-step ?/,'')+'|'+x.querySelector('.s-mid').textContent),folded:r.querySelector('[data-bak-flow]').classList.contains('folded'),sum:r.querySelector('[data-bak-sum]').hidden?'':r.querySelector('[data-bak-sum]').textContent,helper:h.hidden?'':h.style.transform,groups:[...b.querySelectorAll('.g')].map(g=>g.dataset.g+(g.classList.contains('open')?':open':'')),closedHidden:[...b.querySelectorAll('.g:not(.open) .g-b')].every(x=>x.inert&&x.getAttribute('aria-hidden')==='true'),openShown:[...b.querySelectorAll('.g.open .g-b')].every(x=>!x.inert&&x.getAttribute('aria-hidden')==='false'),ticks:[...b.querySelectorAll('.d-ticks span')].map(t=>t.className+'@'+(t.style.left||'')),overflow:doc.scrollWidth>doc.clientWidth||r.scrollWidth>r.clientWidth+1,wide:(()=>{const R=r.getBoundingClientRect();return [...r.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>R.right+1&&e.getClientRects().length).slice(0,6).map(e=>e.tagName+'.'+e.className+'|'+Math.round(e.getBoundingClientRect().right)+'/'+Math.round(R.right));})()};})()");
          const none=snap({view:'no-engine',engine:{installed:false,version:null},status:null,feed:{state:'available',version:'0.7.0'}});
          // 이 계정이 백업 방에 닿는 길: 오늘 목록에 선 점검 줄과 「괜찮은 것」 판의 「열기」, 오른쪽 레일의 「자주 쓰는 원클릭」 줄(DOM에 있으면 센다), 옛 오브제 수
          const entries=async w=>{const read=head=>w.js(`[...document.querySelectorAll('#portal-entry [data-room=solio-oneclick] [data-c^="${head}"]')].filter(b=>b.getClientRects().length).map(b=>b.dataset.c.slice(${head.length}))`);
            const rows=await read('row:check:');if(await pressReachable(w,TODAY_C('fine'))){await wait(300);rows.push(...await read('open:'));}
            return {today:rows,...await w.js("(()=>({quick:[...document.querySelectorAll('#portal-entry [data-quick-list] [data-orb-arg]')].map(b=>b.dataset.orbArg),objs:[...document.querySelectorAll('#portal-entry [data-orb-prog]')].filter(o=>!o.hidden&&o.getClientRects().length).length}))()")};};
          const room=w=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-backup]');return {hidden:r.hidden,say:r.querySelector('[data-bak-say]').textContent,then:r.querySelector('[data-bak-then]').textContent,acts:[...r.querySelectorAll('[data-bak-acts] button')].map(b=>b.textContent+'|'+b.dataset.orbAct+'|'+b.dataset.orbArg+'|'+(b.getAttribute('aria-disabled')||'')),rows:r.querySelectorAll('button.row[data-vis]').length,subs:!document.querySelector('#portal-entry [data-room=solio]').hidden};})()");
          const w=await open();await boot(w,{subs:subsReady,backup:none},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const first=await room(w),today1=await w.js("(()=>{const t=document.querySelector('#portal-entry [data-room=solio-oneclick] [data-tl]');return !!t&&!t.closest('[hidden]')&&t.getClientRects().length>0;})()"),q1=await entries(w);
          check('21 the first screen stays 오늘 (no backup room there), and its 업무 파일 백업 line can be pressed',first.hidden&&today1&&q1.today.includes('backup')&&q1.objs===0,{first,today1,q1});
          const gb=await todayRow(w,'backup');await wait(450);const gbProg=await progNow(w);
          check('21 an account with the real entry reaches 업무 폴더 백업 through the 오늘 line',gb&&gbProg==='backup',{gb,gbProg});
          const r1=await room(w);
          check('21 with no engine the room says so in one line and offers 보호 시작 and 이 PC로 옮겨 오기',!r1.hidden&&/아직 백업하지 않고/.test(r1.say)&&JSON.stringify(r1.acts)===JSON.stringify(['보호 시작|backup-start|protect|','이 PC로 옮겨 오기|backup-start|move|'])&&r1.rows===3,r1);
          await captureSizes(w,'backup-no-engine');
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-start"]');await wait(400);
          check('21 보호 시작 asks the main process with the one word protect',(await calls(w)).includes('backup-start:protect'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({view:'no-engine',engine:{installed:false,version:null},status:null,install:{phase:'admin',progress:100,code:null,mode:'protect'}}))+')');
          await goBackup(w);await wait(2150);
          const r2=await room(w);
          check('21 while the administrator prompt is up the room says what Windows will ask and what to press, and offers no button',/Windows가 한 번 묻습니다/.test(r2.say)&&r2.then==='Windows가 「SYNK 업무 백업」을 바꿔도 되는지 물으면 「예」를 눌러 주세요.'&&r2.acts.length===0,r2);
          await capture(w,'backup-admin');
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({}))+')');await wait(2600);
          const r3=await room(w);
          check('21 a safe status names the folders and the last check, leads with the 원클릭 button and keeps 파일 되살리기 · 새 PC로 옮겨 오기 · 설정 quiet',/업무 폴더 4개를 지키고 있습니다/.test(r3.say)&&/마지막 확인/.test(r3.then)&&r3.acts[0]==='백업하고 상태 보기|backup-oneclick||'&&r3.acts.slice(1).map(a=>a.split('|')[0]+':'+a.split('|')[2]).join()==='파일 되살리기:restore,새 PC로 옮겨 오기:move,설정:settings'&&r3.rows===0,r3);
          const b3=await board(w);
          check('21 the 원클릭 board shows the drive, four lines read from the engine and three groups without the helper',!b3.hidden&&b3.free==='118.2'&&/9일 뒤/.test(b3.pred)&&b3.steps.map(x=>x.split('|')[0]).join()==='backup,proof,space,update'&&/23\.4GB를 찾았습니다/.test(b3.steps[2])&&b3.groups.join()==='auto,suggest,view'&&!b3.helper&&!b3.folded&&!b3.overflow,b3);
          await captureSizes(w,'oneclick-ready');
          await click(w,'#portal-entry [data-room=solio-backup] [data-bak-g="view"]');await wait(700);
          const b3g=await board(w);
          check('21 a group opens in place without asking the main process, and closed groups stay out of reach (카본 A9)',b3g.groups.includes('view:open')&&b3g.closedHidden&&b3g.openShown&&!(await calls(w)).some(c=>c.startsWith('backup-open')),b3g);
          // 연 묶음의 속이 창 아래에 가리지 않게 그 묶음을 보이는 곳으로 내린 뒤 찍는다(Fable F6)
          await w.js("document.querySelector('#portal-entry .one-after .g.open')?.scrollIntoView({block:'center'})");await wait(300);
          await capture(w,'oneclick-group');
          await w.js("document.querySelector('#portal-entry [data-room=solio-backup]').scrollTop=0");
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...status,job:{stage:'backup',percent:57}},oneclick:OC(5000,'claimed')}))+')');
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-oneclick"]');await wait(900);
          check('21 the big button asks the main process for 원클릭 with no word',(await calls(w)).includes('backup-oneclick'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          const r5=await room(w),b5=await board(w);
          check('21 while the engine backs up the button says so and cannot be pressed, and the helper sits on line 01',/지금 백업하는 중입니다\(57%\)/.test(r5.say)&&r5.acts[0]==='백업하는 중|backup-oneclick||true'&&/^backup\|now/.test(b5.steps[0])&&!!b5.helper,{r5,b5});
          await captureSizes(w,'oneclick-running');
          // Fable F3: 다른 방에 있다 들어와도 작은 구가 일하는 줄 높이에 앉는다(가려진 방에서 그린 판은 줄 위치가 0이다)
          const gsb=await goRoom(w,'subs');await wait(250);await goBackup(w);await wait(450);
          const b5b=await board(w),ty=Number((String(b5b.helper).match(/translateY\(([-\d.]+)px\)/)||[])[1]);
          check('21 entering the room while the engine works puts the helper on its line (Fable F3)',gsb.ok&&ty>0,{...b5b,ty,gsb});
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({oneclick:OC(120000,'sent')}))+')');await wait(2600);
          const r6=await room(w),b6=await board(w);
          check('21 a request the engine has not taken for a minute says it waits and lets the person press again',/부탁해 두었습니다/.test(r6.say)&&/다음 매시 백업/.test(r6.then)&&r6.acts[0]==='백업하고 상태 보기|backup-oneclick||'&&/^backup\|wait/.test(b6.steps[0])&&!b6.helper,{r6,b6});
          await capture(w,'oneclick-waiting');
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...status,lastBackupAt:new Date(Date.now()-60000).toISOString()},oneclick:OC(300000,'answered',{result:'done',answeredAt:new Date(Date.now()-60000).toISOString()})}))+')');
          await goBackup(w);await wait(450);
          const r7=await room(w),b7=await board(w);
          check('21 a finished 원클릭 folds the four lines into one and says what comes next',/백업을 마쳤습니다/.test(r7.say)&&/다음 백업/.test(r7.then)&&b7.folded&&/백업을 마쳤습니다/.test(b7.sum)&&/통과/.test(b7.sum),{r7,b7});
          await captureSizes(w,'oneclick-done');
          // 좁은 창에서는 판이 한 칸으로 쌓인다. 네 줄 · 접힌 한 줄 · 묶음이 보이게 내려 찍는다(Fable F6)
          for(const [W,Hh] of [[960,680],[768,544],[640,453]]){w.win.setContentSize(W,Hh);await wait(380);await w.js("document.querySelector('#portal-entry [data-bak-flow]')?.scrollIntoView({block:'start'})");await wait(300);await capture(w,`oneclick-done-flow-${W}`);}
          w.win.setContentSize(1440,900);await wait(300);await w.js("document.querySelector('#portal-entry [data-room=solio-backup]').scrollTop=0");
          await click(w,'#portal-entry [data-room=solio-backup] [data-bak-sum]');await wait(500);
          const b7o=await board(w);
          check('21 pressing the folded line opens the four lines again',!b7o.folded&&/^backup\|done/.test(b7o.steps[0]),b7o);
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({oneclick:OC(300000,'answered',{result:'rested',reason:'battery',answeredAt:new Date(Date.now()-60000).toISOString()})}))+')');
          await goBackup(w);await wait(450);
          const r8=await room(w);
          check('21 a rested answer says why in words and leads with 백업 상태 보기 right after the big button',/배터리/.test(r8.say)&&/지금 백업/.test(r8.then)&&r8.acts[1]==='백업 상태 보기|backup-open|status|',r8);
          await capture(w,'oneclick-rested');
          // 카본 A7: 정한 선이 막대 앞쪽에 있으면 「0」 글자를 빼고, 정한 선 글자는 막대 안쪽에 머문다
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({space:{...space,drive:{...space.drive,free:Math.round(900*GBy),startLineGb:50,daysToStartLine:null}}}))+')');
          await goBackup(w);await wait(450);
          const b9=await board(w);
          check('21 a start line near the bar start keeps its label inside and drops the 0 label',!b9.ticks.some(t=>t.startsWith('t0'))&&b9.ticks.some(t=>t==='tl@8%'),b9);
          await capture(w,'oneclick-line-near-start');
          // 공간 비우기 2판(SPACE_DESIGN.md 12.5): 엔진 창에서 켠 PC는 단추가 「백업하고 비우기」, 03 줄이 비우는 중 · 미리 보기 · 비운 양을 말한다
          const two=sf=>({...status,spaceFree:sf});
          const doneAt={result:'done',answeredAt:new Date(Date.now()-60000).toISOString()};
          const FREE=(patch)=>({stage:'answered',result:'done',reason:null,answeredAt:new Date(Date.now()-30000).toISOString(),...patch});
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:two('on')}))+')');
          await goBackup(w);await wait(450);
          const f1=await room(w),fb1=await board(w);
          check('21 2판: a PC with press-freeing on leads with 백업하고 비우기 and line 03 says 「많게는」',f1.acts[0]==='백업하고 비우기|backup-oneclick||'&&/많게는 23\.4GB를 비울 수 있습니다/.test(fb1.steps[2]),{f1,fb1});
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...two('on'),lastBackupAt:new Date(Date.now()-60000).toISOString(),job:{stage:'free',percent:null}},oneclick:OC(120000,'answered',{...doneAt,free:{stage:'claimed',result:null,reason:null,answeredAt:null}})}))+')');
          await goBackup(w);await wait(450);
          const f2=await room(w),fb2=await board(w);
          check('21 2판: while the engine frees, the button says 비우는 중 and the helper sits on line 03',f2.acts[0]==='비우는 중|backup-oneclick||true'&&/^space\|now/.test(fb2.steps[2])&&!!fb2.helper,{f2,fb2});
          await capture(w,'oneclick-freeing');
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...two('off'),lastBackupAt:new Date(Date.now()-60000).toISOString()},oneclick:OC(300000,'answered',{...doneAt,free:FREE({numbers:{preview:true,freed:Math.round(9.6*GBy),items:5,kept:3,busy:1}})})}))+')');
          await goBackup(w);await wait(450);
          const f3=await room(w),fb3=await board(w);
          check('21 2판: before consent a press counts what it would free and points to the space screen (topic space); nothing says freed',/백업을 마쳤습니다/.test(f3.say)&&/누를 때 비우기/.test(f3.then)&&f3.acts[1]==='공간 화면 열기|backup-open|space|'&&!/비웠습니다/.test(JSON.stringify(f3)+JSON.stringify(fb3)),{f3,fb3});
          await captureSizes(w,'oneclick-free-preview');
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-open"]');await wait(300);
          check('21 2판: 공간 화면 열기 asks the main process with the topic word space only',(await calls(w)).includes('backup-open:space'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...two('on'),lastBackupAt:new Date(Date.now()-60000).toISOString()},oneclick:OC(300000,'answered',{...doneAt,free:FREE({numbers:{preview:false,freed:Math.round(7.2*GBy),items:4,kept:1,busy:1}})})}))+')');
          await goBackup(w);await wait(450);
          const f4=await room(w),fb4=await board(w);
          check('21 2판: after a real free the top line and the folded line say how much was freed',/백업하고 7\.2GB를 비웠습니다/.test(f4.say)&&fb4.folded&&/7\.2GB를 비웠습니다/.test(fb4.sum),{f4,fb4});
          await captureSizes(w,'oneclick-freed');
          await click(w,'#portal-entry [data-room=solio-backup] [data-bak-sum]');await wait(500);
          const fb4o=await board(w);
          check('21 2판: the opened line 03 says what was kept in use',/1개는 쓰는 중이라 남겼습니다/.test(fb4o.steps[2])&&!fb4o.overflow,fb4o);
          await capture(w,'oneclick-freed-open');
          // 드라이브를 모두 보이기(PC 진단 설계 5.1): 가장 빠듯한 드라이브가 큰 칸, 나머지는 한 줄 막대, 넷부터는 셋째부터 접는다
          const dv=(letter,sizeGb,freeGb,line,days)=>({letter,size:Math.round(sizeGb*GBy),free:Math.round(freeGb*GBy),growthPerDay:null,startLineGb:line,daysToStartLine:days});
          const drv=w=>w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=solio-backup] [data-bak-board]');const m=b.querySelector('.d-more');return {lab:b.querySelector('.d-lab')?.childNodes[0]?.textContent||'',rows:[...b.querySelectorAll('.d-rows > .d-row')].map(x=>x.querySelector('.d-row-h').textContent),folded:m?[...m.querySelectorAll('.d-row')].map(x=>x.querySelector('b').textContent):[],fold:m?m.querySelector('summary').textContent:'',open:!!m&&m.open,bars:[...b.querySelectorAll('.d-mini')].map(x=>x.getAttribute('aria-label'))};})()");
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({space:{...space,drive:undefined,drives:[dv('C',953,118.2,100,9),dv('D',1907,299,150,null)]}}))+')');
          await goBackup(w);await wait(450);
          const dr2=await drv(w),db2=await board(w);
          check('21 drives: two drives show C: as the big card and D: as a one-line bar, and nothing overflows',/^C: 드라이브 953GB/.test(dr2.lab)&&dr2.rows.length===1&&/^D:1\.9TB299\.0GB 남음$/.test(dr2.rows[0])&&!dr2.fold&&/D: 드라이브 1\.9TB/.test(dr2.bars[0])&&!db2.overflow,{dr2,db2:db2.wide});
          await captureSizes(w,'oneclick-drives-two');
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({space:{...space,drive:undefined,drives:[dv('F',238,20,35,0),dv('C',953,118.2,100,9),dv('D',1907,299,150,null),dv('E',476,300,71,null)]}}))+')');
          await goBackup(w);await wait(450);
          const dr4=await drv(w),db4=await board(w);
          check('21 drives: from four drives the tightest (below its line) leads, one bar shows and the rest fold under 「드라이브 2개 더」',/^F: 드라이브 238GB/.test(dr4.lab)&&/적습니다/.test(db4.pred)&&dr4.rows.length===1&&/^C:/.test(dr4.rows[0])&&dr4.fold==='드라이브 2개 더'&&!dr4.open&&!db4.overflow,{dr4,db4:db4.wide});
          await captureSizes(w,'oneclick-drives-four');
          await click(w,'#portal-entry [data-room=solio-backup] .d-more summary');await wait(400);
          const dr4o=await drv(w),db4o=await board(w);
          check('21 drives: opening the fold shows D: and E: and still nothing overflows',dr4o.open&&dr4o.folded.join(',')==='D:,E:'&&!db4o.overflow,{dr4o,db4o:db4o.wide});
          // 새 스냅샷으로 다시 그려도 펼친 목록은 펼친 채로(카본 A2)
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({space:{...space,createdAt:new Date(Date.now()-3600e3).toISOString(),drive:undefined,drives:[dv('F',238,19,35,0),dv('C',953,118.2,100,9),dv('D',1907,299,150,null),dv('E',476,300,71,null)]}}))+')');await wait(900);
          const dr4r=await drv(w);
          check('21 drives: a repaint keeps the opened fold open',dr4r.open&&dr4r.folded.join(',')==='D:,E:',dr4r);
          // 펼친 줄 사이에도 간격이 있다(Fable 최종 P2-1)
          const gapFold=await w.js("(()=>{const r=[...document.querySelectorAll('#portal-entry [data-room=solio-backup] .d-more .d-row')];return r.length>1?Math.round(r[1].getBoundingClientRect().top-r[0].getBoundingClientRect().bottom):-1;})()");
          check('21 drives: the opened rows keep a gap between them',gapFold>=10,{gapFold});
          // 스크롤 앞 화면을 먼저 찍고, 접혀 있던 줄이 보이게 스크롤해 한 번 더 찍는다(Fable 다시 검수 FA2)
          await capture(w,'oneclick-drives-four-open');
          await w.js("document.querySelector('#portal-entry [data-room=solio-backup] .d-more').scrollIntoView({block:'center'})");await wait(300);
          await capture(w,'oneclick-drives-four-open-scrolled');
          // 엔진이 첫 공간 훑기를 마치기 전: PC 앱이 잰 드라이브로 칸을 세우고 정한 선과 예측은 비운다(PC 진단 설계 5.1)
          const pcDrives={readAt:new Date(Date.now()-60e3).toISOString(),drives:[dv('C',953,118.2,null,null),dv('D',1907,299,null,null)],hiddenDrives:[{letter:'G',why:'virtual'}]};
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({space:{missing:true,invalid:false,pc:pcDrives}}))+')');
          await goBackup(w);await wait(450);
          const drp=await drv(w),dbp=await board(w),atp=await w.js("[...document.querySelectorAll('#portal-entry [data-room=solio-backup] [data-bak-board] .d-pace')].map(x=>x.textContent).join(' | ')");
          check('21 drives: before the engine measures, the PC app drives fill the card with no line and no prediction',/^C: 드라이브 953GB/.test(drp.lab)&&drp.rows.length===1&&/^D:/.test(drp.rows[0])&&/^첫 공간 훑기를 마치면/.test(dbp.pred)&&/G: 드라이브는 Google Drive 같은 가상 드라이브로 보여 뺐습니다/.test(atp)&&!dbp.overflow,{drp,pred:dbp.pred,atp});
          await capture(w,'oneclick-drives-from-pc');
          await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap({status:{...status,state:'attention',attention:['signin']}}))+')');
          await goBackup(w);await wait(450);
          const r4=await room(w);
          check('21 an attention topic leads with its own screen right after the 원클릭 button',/Google 계정/.test(r4.say)&&r4.acts[1]==='Google 계정 확인|backup-open|signin|',r4);
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-open"]');await wait(300);
          check('21 the button asks the main process with the topic word only',(await calls(w)).includes('backup-open:signin'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await capture(w,'backup-attention');
          w.win.destroy();
          const v=await open();await boot(v,{subs:subsReady,visits:{ok:true,available:true,summary:visitSummary()}},{restore:signedIn('none')});
          await until(v,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const o2=await entries(v),gv=await goRoom(v,'backup');
          check('21 an account without the real entry has no 업무 파일 백업 line on 오늘 (nor a rail line), and Ctrl K does not open the room',!o2.today.includes('backup')&&!o2.quick.includes('backup')&&o2.today.length>0&&o2.objs===0&&!gv.ok,{o2,gv});
          v.win.destroy();
        }
        // 21h. 업무 백업 한 몸(11-26, experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md 2.2 · 4장 1, 시안 가). 호스트가 있는 판(0.8.0)의 원클릭 방:
        //     조용한 단추 셋(파일 되살리기 · 새 PC로 옮겨 오기 · 설정), 누르면 띠 아래 「← 원클릭 › 이름」 길이 서고 그 아래에 본체가 백업 화면을 붙인다(대역은 밝은 덮개).
        //     여는 중 · 마무리 중(%) · 멈춤(다시 열기) · 화면 파일이 맞지 않음(따로 열기), 「← 원클릭」으로 판에 돌아옴, 판 맨 아래 새 판 한 줄, 로그아웃 때 「백업 창 따로 열기」
        if(only('21h')&&mode==='main'){
          const before=new Date(now-10*60000).toISOString(),later=new Date(now+50*60000).toISOString(),GBy=1024**3;
          const status={engine:'0.8.0',state:'safe',lastBackupAt:before,proof:{at:new Date(now-3*D).toISOString(),result:'passed'},attention:[],job:null,folders:4,bytes:53687091200,writer:true,nextRunAt:later,writtenAt:before};
          const space={createdAt:new Date(now-8*3600e3).toISOString(),lapFinishedAt:new Date(now-D).toISOString(),scanningDays:null,drive:{letter:'C',size:Math.round(953*GBy),free:Math.round(118.2*GBy),growthPerDay:Math.round(2.1*GBy),startLineGb:100,daysToStartLine:9},otherDrives:1,
            groups:[{grade:'auto',group:'temp',bytes:Math.round(12.1*GBy),count:1},{grade:'suggest',group:'worktree',bytes:Math.round(7*GBy),count:2},{grade:'view',group:'ai-history',bytes:Math.round(47.4*GBy),count:1}]};
          const host=patch=>({ok:true,available:true,view:'status',now:new Date().toISOString(),engine:{installed:true,version:'0.8.0',host:true},status,feed:{state:'current',version:'0.8.0'},install:{phase:'idle',progress:0,code:null,mode:null},oneclick:null,space,app:{state:'current',current:'0.5.8',latest:'0.5.8'},room:null,update:null,...patch});
          const door=r=>({open:true,topic:'restore',host:'ready',code:null,ui:'ok',ready:true,...r});
          const show=async(w,snap)=>{await w.js('window.__orbFixture.setBackup('+JSON.stringify(snap)+')');await w.js('window.__orbFixture.backupChanged()');await wait(900);};
          const look=w=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-backup]');const p=r.querySelector('[data-bak-door]');const f=r.querySelector('[data-bak-foot]');const c=document.getElementById('qa-backup-view');const band=document.querySelector('#portal-entry .orb-stage')?.getBoundingClientRect();return {hidden:r.hidden,inDoor:r.classList.contains('bak-in-door'),path:p.hidden?null:p.textContent.replace(/\\s+/g,' ').trim(),pathTop:Math.round(p.getBoundingClientRect().top),pathBottom:Math.round(p.getBoundingClientRect().bottom),say:r.querySelector('[data-bak-say]').textContent,then:r.querySelector('[data-bak-then]').textContent,acts:[...r.querySelectorAll('[data-bak-acts] button')].map(b=>b.textContent+'|'+b.dataset.orbAct+'|'+(b.dataset.orbArg||'')),foot:f.hidden?null:f.querySelector('[data-bak-foot-say]').textContent,footGo:f.hidden||f.querySelector('[data-bak-foot-go]').hidden?null:f.querySelector('[data-bak-foot-go]').textContent,cover:c?Math.round(c.getBoundingClientRect().top):null,engineWord:/엔진/.test(r.innerText)};})()");
          const placed=async w=>(await w.js('window.__orbFixture.backupPlaced()')).at(-1)||null;
          const w=await open();await boot(w,{subs:subsReady,backup:host({})},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          await goBackup(w);await wait(450);
          const h1=await look(w);
          check('21h a host engine room keeps 파일 되살리기 · 새 PC로 옮겨 오기 · 설정 quiet after the 원클릭 button and says no 엔진',!h1.hidden&&h1.acts[0]==='백업하고 상태 보기|backup-oneclick|'&&h1.acts.slice(1).join()==='파일 되살리기|backup-open|restore,새 PC로 옮겨 오기|backup-open|move,설정|backup-open|settings'&&!h1.engineWord&&h1.path===null&&h1.cover===null,h1);
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-open"][data-orb-arg="restore"]');await wait(500);
          check('21h 파일 되살리기 asks the main process with the word restore',(await calls(w)).includes('backup-open:restore'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await show(w,host({room:door({ready:false,host:'starting',ui:null})}));
          const h2=await look(w);
          check('21h while the screen starts the path 「← 원클릭 › 파일 되살리기」 stands under the band and the room says it is opening, with no view yet',h2.inDoor&&h2.path==='← 원클릭›파일 되살리기'&&h2.say==='백업 화면을 여는 중입니다.'&&h2.acts.length===0&&h2.cover===null,h2);
          await capture(w,'backup-door-starting');
          await show(w,host({room:door({})}));
          const h3=await look(w),p3=await placed(w);
          check('21h a ready screen is placed right under the path (top within the 160 px the main process accepts) and covers the room below it',h3.path==='← 원클릭›파일 되살리기'&&p3?.shown===true&&p3.top>h3.pathBottom&&p3.top<=160&&h3.cover===p3.top&&h3.say==='',{h3,p3});
          const sent=(await w.js('window.__orbFixture.backupPlaced()')).length-1;
          await captureSizes(w,'backup-door-ready');
          const narrow=(await w.js('window.__orbFixture.backupPlaced()')).slice(sent);
          check('21h at every window size the screen top stays between the path and 160 px',narrow.length>0&&narrow.every(p=>p.shown&&p.top>60&&p.top<=160),{tops:[...new Set(narrow.map(p=>p.top))]});
          await show(w,host({status:{...status,job:{stage:'backup',percent:42}},room:door({ready:false,host:'busy',ui:null})}));
          const h4=await look(w);
          check('21h while the backup part finishes other work the room names the job and its percent and offers no button',h4.path==='← 원클릭›파일 되살리기'&&h4.say==='하던 백업을 마무리하는 중입니다(42%).'&&/저절로 엽니다/.test(h4.then)&&h4.acts.length===0&&h4.cover===null,h4);
          await capture(w,'backup-door-busy');
          await show(w,host({room:door({ready:false,host:'failed',code:'HOST_EXITED',ui:null})}));
          const h5=await look(w);
          check('21h a stopped screen says so, keeps hourly backup in words and offers 다시 열기 with the same word',h5.say==='백업 화면이 멈췄습니다.'&&/매시간 백업은 따로/.test(h5.then)&&h5.acts.join()==='다시 열기|backup-open|restore'&&h5.cover===null,h5);
          await capture(w,'backup-door-stopped');
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-open"][data-orb-arg="restore"]');await wait(400);
          check('21h 다시 열기 asks the main process with the same word again',(await calls(w)).filter(c=>c==='backup-open:restore').length>=2,{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await show(w,host({room:door({ready:false,host:'ready',ui:'invalid'})}));
          const h6=await look(w);
          check('21h screen files that do not match offer 백업 창 따로 열기 first and 다시 열기 second',h6.acts.join()==='백업 창 따로 열기|backup-window|,다시 열기|backup-open|restore'&&!h6.engineWord,h6);
          await capture(w,'backup-door-files');
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-window"]');await wait(400);
          check('21h 백업 창 따로 열기 asks the main process for the separate window',(await calls(w)).includes('backup-window'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await show(w,host({room:door({})}));
          await click(w,'#portal-entry [data-room=solio-backup] [data-orb-act="backup-view-close"]');await wait(400);
          check('21h 「← 원클릭」 asks the main process to close the screen',(await calls(w)).includes('backup-close-view'),{calls:(await calls(w)).filter(c=>c.startsWith('backup'))});
          await show(w,host({update:{available:'0.8.1',current:'0.8.0',phase:'idle',code:null}}));
          const h7=await look(w);
          // 2026-12-07 통합 업데이트: 새 판은 백업 방에서 따로 올리지 않는다. 설정 → 업데이트가 솔리오와 한 번에 올린다
          check('21h back on the 원클릭 board: no path, no view, and no separate backup update line or button for a modern engine with a new version',!h7.inDoor&&h7.path===null&&h7.cover===null&&h7.foot===null&&h7.footGo===null&&!h7.acts.some(a=>a.includes('|backup-update|')),h7);
          await show(w,host({update:{available:'0.8.1',current:'0.8.0',phase:'error',code:'RUN_ACTIVE'}}));
          const h8=await look(w);
          check('21h a failed backup update is not repeated as a button in the backup room (설정 → 업데이트에서 다시 올린다)',h8.foot===null&&h8.footGo===null,h8);
          await show(w,host({update:{available:'0.8.1',current:'0.8.0',phase:'running',code:null}}));
          const h8r=await look(w);
          check('21h while the backup part installs the last line says so without a button',h8r.foot==='자동 백업 새 판을 올리고 있습니다. Windows 확인 창이 뜨면 「예」를 눌러 주세요.'&&h8r.footGo===null,h8r);
          await show(w,host({engine:{installed:true,version:'0.7.5',host:false},update:{available:'0.8.1',current:'0.7.5',phase:'idle',code:null}}));
          const h9=await look(w);
          const h9act=await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=solio-backup] [data-bak-foot-go]');return b?{act:b.dataset.orbAct,arg:b.dataset.orbArg||''}:null;})()");
          check('21h an old backup part says the new one does everything in this room and its button goes to 설정 → 업데이트',h9.foot==='자동 백업을 새 판으로 올리면 이 방에서 모두 할 수 있습니다.'&&h9.footGo==='업데이트 보기'&&h9act?.act==='open-settings-update'&&!h9.engineWord,{h9,h9act});
          await w.js("document.querySelector('#portal-entry [data-room=solio-backup] [data-bak-foot]').scrollIntoView({block:'center'})");await wait(300);
          await capture(w,'backup-update-old');
          await w.js("document.querySelector('#portal-entry [data-room=solio-backup]').scrollTop=0");
          // 설정 > 업데이트 통합(2026-12-07): PC 앱과 자동 백업이 둘 다 새 판이면 단추는 「한 번에 업데이트」 하나다. topic=update로 들어오면 그 줄이 펼쳐진 채 열린다
          await w.js("window.__orbFixture.setUpdate({state:'available',currentVersion:'0.4.97',latestVersion:'0.4.98',progress:0,code:null,automatic:false})");
          await show(w,host({update:{available:'0.8.1',current:'0.8.0',phase:'idle',code:null}}));
          await w.js("window.__orbFixture.desktopAction({type:'open-backup',topic:'update'})");await wait(1500);
          const uni=()=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=settings]');const row=r?.querySelector('button.row[data-key=\"update\"]');const more=row?.nextElementSibling;const btns=more?[...more.querySelectorAll('[data-room-act]')].filter(b=>!b.hidden&&b.getClientRects().length>0):[];return {shown:!!r&&!r.hidden,open:!!row&&(row.classList.contains('opened')||row.getAttribute('aria-expanded')==='true'),say:r?.querySelector('[data-aside-text]')?.textContent||'',when:row?.querySelector('.when')?.textContent||'',all:btns.filter(b=>b.dataset.roomAct==='update-all').map(b=>b.textContent.trim()),backupOnly:btns.filter(b=>b.dataset.roomAct==='backup-engine-update').length,acts:btns.map(b=>b.dataset.roomAct)};})()");
          const u1=await uni();
          check('21h topic=update opens 설정 → 업데이트 with the update row already expanded',u1.shown&&u1.open===true,u1);
          check('21h 설정 → 업데이트 with new PC app and backup versions shows exactly one 「한 번에 업데이트」 button and no separate backup button',u1.all.length===1&&u1.all[0]==='한 번에 업데이트'&&u1.backupOnly===0&&u1.say==='솔리오 새 판이 나왔습니다. 자동 백업도 함께 업데이트할 수 있습니다.'&&u1.when==='새 판 0.4.98 (백업 0.8.1 포함)',u1);
          await captureSizes(w,'settings-update-unified');
          await w.js("(()=>{const b=[...document.querySelector('#portal-entry [data-room=settings] button.row[data-key=\"update\"]').nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='update-all');b.focus();b.click();return true;})()");await wait(900);
          const c1=await calls(w);
          check('21h 「한 번에 업데이트」 starts the backup update and the PC app download together',c1.includes('backup-update')&&c1.includes('update-download'),{calls:c1.filter(c=>c.startsWith('backup-update')||c.startsWith('update-'))});
          const u2=await uni();
          check('21h while it runs the row shows no second update button',u2.all.length===0,u2);
          await w.js("window.__orbFixture.setUpdate({state:'current',currentVersion:'0.4.97',latestVersion:null,progress:0,code:null})");
          w.win.destroy();
          // 로그아웃: synk-solio 낱말이 오면 로그인 화면 아래에 한 줄, 누르면 본체가 따로 창을 연다
          const g=await open();await boot(g,{subs:subsReady,backup:host({})},{restore:signedOut});
          await until(g,s=>s.phase==='auth'&&s.ui==='ask',{timeout:12000});await wait(900);
          await g.js("window.__orbFixture.desktopAction({type:'open-backup',topic:'restore'})");await wait(700);
          const a1=await g.js("(()=>{const p=document.querySelector('#portal-entry [data-bak-alone]');return {shown:!!p&&!p.hidden&&p.getBoundingClientRect().height>0,text:p?p.textContent.replace(/\\s+/g,' ').trim():''};})()");
          check('21h signed out, a synk-solio word shows 「백업 창 따로 열기」 under the sign-in',a1.shown&&a1.text==='업무 백업은 로그인하지 않아도 따로 열 수 있습니다.백업 창 따로 열기',a1);
          await captureSizes(g,'backup-alone-signed-out');
          await click(g,'#portal-entry [data-bak-alone] [data-orb-act="backup-alone"]');await wait(500);
          const a2=await g.js("(()=>{const p=document.querySelector('#portal-entry [data-bak-alone]');return {shown:!!p&&!p.hidden};})()");
          check('21h pressing it asks the main process for the separate window and the line goes away',(await calls(g)).includes('backup-window')&&!a2.shown,{a2,calls:(await calls(g)).filter(c=>c.startsWith('backup'))});
          g.win.destroy();
        }
        // 「이 PC에 맞춘 것」 판(PC 진단 설계 5.2): 설정 방의 「이 PC」 줄에서 열고, 갈래 여덟 줄, C:가 빠듯할 때의 권함과 Windows 설정 열기,
        // 다시 진단, Esc는 설정 방의 그 단추로 돌아온다. 좁은 창에서도 넘치지 않는다
        if(only('pc')&&mode==='main'){
          const G=1024**3,t=new Date(Date.now()-60e3).toISOString();
          const dMain={ok:true,available:true,reading:false,changed:[{what:'memory',from:8,to:16}],profile:{readAt:t,slowAt:t,cpu:{cores:8},mem:{totalGb:15.7,freeGb:5.2},gpu:{adapters:2,memMb:6144},drives:{shown:[{letter:'C',size:128*G,free:9*G},{letter:'D',size:1000*G,free:640*G}],hidden:[{letter:'E',why:'small'},{letter:'G',why:'virtual'}],unread:0,removable:1,network:0},power:{laptop:true,battery:true},net:{kind:'wifi',metered:false},os:{build:26100,version:'Windows 11 24H2',arm:false},screen:{width:1920,height:1080,scale:125,narrow:false},tools:{claude:{installed:true,signedIn:true},codex:{installed:false,signedIn:false},gemini:{installed:false,signedIn:false},vscode:true,cursor:false,node:true,python:false,git:true,wsl:false},failed:[]}};
          // 원클릭과 사무실을 볼 계정(판이 그 기능의 문장을 쓴다). 사무실에서 수를 여섯으로 직접 정해 두었다
          const bak={ok:true,available:true,view:'no-engine',now:new Date().toISOString(),engine:{installed:false,version:null},status:null,feed:{state:'available',version:'0.7.0'},install:{phase:'idle',progress:0,code:null,mode:null},oneclick:null,space:null,app:null};
          const w=await open();await boot(w,{subs:subsReady,backup:bak,office:{available:true,departments:[],sessions:[],settings:{view:'tilted',manualCap:6}}},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          await w.js('window.__orbFixture.setPc('+JSON.stringify(dMain)+')');
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await w.js("document.querySelector('.fan [data-foot=settings]').focus()");await click(w,'.fan [data-foot="settings"]');await wait(900);
          const SR='#portal-entry [data-room=settings] ',PR='#portal-entry [data-room=pc] ';
          const rowSel=(room,key)=>JSON.stringify(room+'button.row[data-key="'+key+'"]');
          const prow=await w.js(`(()=>{const b=document.querySelector(${rowSel(SR,'pc')});return b?{mid:b.querySelector('.mid').textContent,val:b.querySelector('.val').textContent}:null;})()`);
          check('pc the settings room has an 「이 PC」 row with cores, memory, drives and 바뀜',!!prow&&prow.mid==='논리 코어 8개, 메모리 16GB, 드라이브 둘'&&prow.val==='바뀜',prow);
          await w.js(`(()=>{const b=document.querySelector(${rowSel(SR,'pc')});if(!b.classList.contains('opened'))b.click();return true;})()`);await wait(400);
          await capture(w,'pc-settings-row');
          await w.js(`(()=>{const b=[...document.querySelector(${rowSel(SR,'pc')}).nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='pc-open');b.focus();b.click();return true;})()`);await wait(900);
          const pcr=()=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=pc]');return {shown:!!r&&!r.hidden,settings:!document.querySelector('#portal-entry [data-room=settings]').hidden,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,onSay:document.activeElement===r.querySelector('[data-aside-say]'),say:r.querySelector('[data-aside-text]').textContent,then:r.querySelector('[data-aside-then]').textContent,foot:r.querySelector('[data-aside-foot]').textContent,act:r.querySelector('.read [data-room-act]').textContent,rows:[...r.querySelectorAll('button.row[data-key]')].map(b=>b.dataset.key+'|'+b.querySelector('.mid').textContent+'|'+b.querySelector('.val').textContent),overflow:document.documentElement.scrollWidth>innerWidth+1};})()");
          const p1=await pcr();
          check('pc 「내 PC 진단 보기」 opens the board: heading, the PC sentence, the change, the drives, eight rows and 다시 진단',p1.shown&&!p1.settings&&p1.heading==='내 PC 진단'&&p1.onSay&&p1.say==='이 PC는 논리 코어 8개, 메모리 16GB 노트북입니다.'&&/^이 PC의 메모리가 8GB에서 16GB로 바뀌었습니다\. 드라이브/.test(p1.then)&&/드라이브 둘\(C: 128GB, D: 1\.0TB\)을 씁니다\.$/.test(p1.then)&&JSON.stringify(p1.rows.map(r=>r.split('|')[0]))==='["disk","cpu","gpu","power","net","screen","os","tools"]'&&p1.rows[0]==='disk|드라이브 둘, C:가 거의 참|권할 것 하나'&&p1.rows[1]==='cpu|논리 코어 8개, 메모리 16GB|AI 직원 여섯까지, 직접 정함'&&p1.act==='다시 진단'&&/에 쟀습니다\. 이 PC 밖으로 보내지 않습니다\.$/.test(p1.foot)&&!p1.overflow,p1);
          const pcCalls=async()=>(await calls(w)).filter(c=>c.startsWith('pc-'));
          check('pc opening the board reads the values and tells the app the change was seen',(await pcCalls()).includes('pc-snapshot')&&(await pcCalls()).includes('pc-seen'),{calls:await pcCalls()});
          await captureSizes(w,'pc-board');
          await w.js(`document.querySelector(${rowSel(PR,'disk')}).click()`);await wait(500);
          const disk=await w.js(`(()=>{const m=document.querySelector(${rowSel(PR,'disk')}).nextElementSibling;return {gauges:[...m.querySelectorAll('.gauge')].length,notes:[...m.querySelectorAll('.more-note')].map(x=>x.textContent),btn:[...m.querySelectorAll('[data-room-act]')].map(b=>b.textContent+'|'+b.dataset.roomAct)};})()`);
          check('pc the storage row shows each drive as a gauge, names the hidden drives, does not measure USB, and offers the Windows save-locations page',disk.gauges===2&&disk.notes.some(n=>n.includes('G: 드라이브는 Google Drive 같은 가상 드라이브로 보여 뺐습니다.')&&n.includes('E: 드라이브는 32GB보다 작아'))&&disk.notes.includes('USB 메모리나 SD 카드 1개는 재지 않습니다.')&&disk.notes.some(n=>n.includes('새 프로젝트와 다운로드는 D:에 두면 C:가 덜 찹니다'))&&JSON.stringify(disk.btn)==='["Windows 저장 위치 열기|pc-storage"]',disk);
          // 크기마다 찍고, 그 크기에서 펼친 줄이 창보다 넓어지지 않는지 잰다(카본 A5)
          const wide=[];
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js(`document.querySelector(${rowSel(PR,'disk')}).scrollIntoView({block:'start'})`);await wait(150);await capture(w,`pc-board-disk-${W}`);
            if(await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=pc]');return document.documentElement.scrollWidth>innerWidth+1||[...r.querySelectorAll('.more-in')].some(x=>x.scrollWidth>x.clientWidth+1);})()"))wide.push(W);}
          w.win.setContentSize(1440,900);await wait(300);
          check('pc nothing in the opened storage row runs wider than the window at any size',!wide.length,{wide});
          await w.js(`(()=>{const b=[...document.querySelector(${rowSel(PR,'disk')}).nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='pc-storage');b.focus();b.click();return true;})()`);await wait(500);
          const live=await w.js(`(document.querySelector(${rowSel(PR,'disk')}).nextElementSibling.querySelector('[role=status]')||{}).textContent||''`);
          check('pc the button asks the main process to open the Windows page and says so in the row',(await pcCalls()).includes('pc-storage')&&live==='Windows 설정을 열었습니다. 「새 콘텐츠를 저장할 위치」에서 고릅니다.',{live});
          await w.js(`document.querySelector(${rowSel(PR,'tools')}).click()`);await wait(500);
          const tools=await w.js(`[...document.querySelector(${rowSel(PR,'tools')}).nextElementSibling.querySelectorAll('.more-note')].map(x=>x.textContent)`);
          check('pc the tools row says the AI 직원 work with Claude Code and that Codex must be installed from 구독 방',tools.includes('AI 직원은 이 PC의 Claude Code로 일합니다.')&&tools.some(n=>n.startsWith('Codex가 이 PC에 없습니다.')),tools);
          await w.js(`document.querySelector(${rowSel(PR,'tools')}).scrollIntoView({block:'start'})`);await wait(200);
          await capture(w,'pc-board-tools');
          await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(PR+'.read [data-room-act]')});b.focus();b.click();return true;})()`);await wait(600);
          check('pc 다시 진단 reads everything again',(await pcCalls()).includes('pc-again'),{calls:await pcCalls()});
          // 펼친 줄이 있으면 Esc는 줄부터 접는다. 판이 닫힐 때까지 누른다(많아야 세 번)
          for(let i=0;i<3&&await w.js("!document.querySelector('#portal-entry [data-room=pc]').hidden");i++){await key(w,'Escape');await wait(600);}
          const back=await w.js(`(()=>{const a=document.activeElement;return {pc:!document.querySelector('#portal-entry [data-room=pc]').hidden,settings:!document.querySelector('#portal-entry [data-room=settings]').hidden,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,onBtn:a?.dataset?.roomAct==='pc-open',active:(a?.textContent||'').slice(0,30)};})()`);
          check('pc Esc returns to the settings room with the focus on 「내 PC 진단 보기」',!back.pc&&back.settings&&back.heading==='설정'&&back.onBtn,back);
          for(let i=0;i<2&&await w.js("!document.querySelector('#portal-entry [data-room=settings]').hidden");i++){await key(w,'Escape');await wait(500);}
          // 설정은 첫 화면(오늘)에서 「SOLIO ⌄」로 열었다. 닫으면 연 자리인 오늘로 돌아간다(closeAside). 다크 기본이라 오늘 밑에 로비 덮개는 없다
          const out=await w.js("(()=>{const v=s=>{const r=document.querySelector('#portal-entry '+s);return !!r&&!r.closest('[hidden]')&&r.getClientRects().length>0;};const st=document.querySelector('#portal-entry .orb-stage');return {settings:v('[data-room=settings]'),today:v('[data-room=solio-oneclick] [data-tl]'),card:v('[data-room=solio-todo]'),prog:st.dataset.prog||'',lobby:st.dataset.lobby||''};})()");
          check('pc a second Esc leaves settings back to 오늘, where it was opened',!out.settings&&out.today&&!out.card&&out.prog==='oneclick'&&out.lobby==='',out);
          w.win.destroy();
        }
        // 솔리오 「한 번에 처리」(docs/디자인/솔리오_한번에처리_20261124/README.md 8절)
        if(only('todo')&&mode==='main'){
          await require('./solio-todo-browser-qa.cjs')({open,boot,signedIn,until,wait,click,key,capture,check,calls,visits:{ok:true,available:true,summary:visitSummary()},goRoom:mustRoom,pressReachable});
        }
        // 솔리오 「처음 안내」(renderer/solio-firstrun.mjs, docs/디자인/솔리오_첫화면_20261201/README.md 「처음 안내」)
        if(only('firstrun')&&mode==='main'){
          await require('./solio-firstrun-browser-qa.cjs')({open,boot,signedIn,until,wait,click,key,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        // 솔리오 「알림함」(renderer/solio-inbox.mjs, docs/디자인/솔리오_알림함_20261202/README.md)
        if(only('inbox')&&mode==='main'){
          await require('./solio-inbox-browser-qa.cjs')({open,boot,signedIn,until,wait,click,key,capture,check,calls,goRoom:mustRoom,pressReachable,openTools,paletteRun});
        }
        // 솔리오 「피드백 · 문의」(renderer/solio-feedback.mjs, docs/디자인/솔리오_피드백문의_20261202/README.md)
        // 개발부 「오픈소스」 조사관 둘째 판: 사업계획서에서 우리 일 가져오기(docs/디자인/솔리오_사무실_20261119/조사관_오픈소스_설계.md 18절)
        if(only('oss')&&mode==='main'){
          await require('./office-oss-browser-qa.cjs')({open,boot,signedIn,subsNone,until,wait,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        // 새 방의 일감 잇기(12-03): 사무실 기능 줄(오픈소스 조사관)의 할 일이 첫 화면 「한 번에 처리」에 선다(renderer/orb-face.mjs FEATURE_TODO)
        if(only('todo-feat')&&mode==='main'){
          await require('./solio-todo-feature-browser-qa.cjs')({open,boot,signedIn,subsNone,until,wait,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('feedback')&&mode==='main'){
          await require('./solio-feedback-browser-qa.cjs')({open,boot,signedIn,until,wait,key,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-looks')&&mode==='main'){
          await require('./office-looks-browser-qa.cjs')({open,boot,signedIn,subsNone,until,wait,click,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-desks')&&mode==='main'){
          await require('./office-desks-browser-qa.cjs')({open,boot,signedIn,subsNone,until,wait,click,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-tasks')&&mode==='main'){
          await require('./office-task-browser-qa.cjs')({open,boot,signedIn,signedOut,subsNone,until,wait,click,capture,check,calls,key,goRoom:mustRoom,pressReachable});
        }
        if(only('office-mail-more')&&mode==='main'){
          await require('./office-mail-more-browser-qa.cjs')({open,boot,signedIn,subsNone,until,wait,click,key,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-mail')&&mode==='main'){
          await require('./office-mail-browser-qa.cjs')({open,boot,signedIn,signedOut,subsNone,until,wait,click,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-mail-review')&&mode==='main'){
          await require('./office-mail-review-browser-qa.cjs')({open,boot,signedIn,signedOut,subsNone,until,wait,click,key,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        if(only('office-quote-handoff')&&mode==='main'){
          await require('./office-quote-handoff-browser-qa.cjs')({open,boot,signedIn,signedOut,subsNone,until,wait,click,capture,check,calls,goRoom:mustRoom,pressReachable});
        }
        // 22. 솔리오 「사무실」(사무실 구현설계 14.2 · 14.4). 들어가기와 나오기, 다른 프로그램에 있을 때 「사무실」 젤리 탭의 점(12-06부터 옛 오브제 느낌표의 자리)과 「AI 직원」 하위 탭의 표시, 보기 바꾸기, 줄을 열었다 닫으면 끝냄 알림이 지워짐,
        //     부서 빼기의 두 번 확인, 자판만으로 부서 더하기, 수용 인원을 넘었을 때, 부서 여섯과 일곱, 기록으로만 선 직원(첫 조각의 실제 모습, 11-21 훅을 뺐다), 세션이 없을 때를 본다. 다섯 크기(꽉 참 1440×900, 1080×700, 720×760, 420×760, 380×250)에서 두 보기를 찍는다.
        //     그림은 눈 깜빡임 · 테두리 밝기 · 느낌표만 움직인다. 1.2초 사이에 캔버스에서 바뀐 점의 몫을 잰다
        if(only('22')&&mode==='main'){
          // 사무실 대화 짜임(docs/디자인/솔리오_사무실대화_20261124/PC앱_옮기기.md, 2026-11-25): 왼쪽 대화 상대 · 가운데 그림과 대화 · 오른쪽 「이 부서」 칸
          const MKT='C:\\qa\\문서\\마케팅',SHOP='C:\\qa\\코드\\shop';
          const depts=[{id:'qmkt',name:'마케팅부',folder:MKT},{id:'qdev',name:'개발부',folder:SHOP}];
          const sessions=[
            {id:'sess-qa-mkt-01',cwd:MKT,kind:'work',ago:20e3,toolName:'Write',detail:'블로그_11월.md'},
            {id:'sess-qa-mkt-02',cwd:MKT+'\\보고서',kind:'done',ago:60e3,toolName:'Edit',detail:'보고서.md'},
            {id:'sess-qa-dev-01',cwd:SHOP,kind:'ask',ago:180e3,toolName:'Bash',detail:'npm'},
            {id:'sess-qa-cdx-01',tool:'codex',cwd:SHOP+'\\api',kind:'work',ago:30e3},
            {id:'sess-qa-lob-01',cwd:'C:\\qa\\회의록',kind:'work',ago:40e3,toolName:'Read',detail:'회의록_1118.txt',helpers:2},
          ];
          const board=patch=>({available:true,departments:JSON.parse(JSON.stringify(depts)),sessions,assignments:{},settings:{view:'tilted',manualCap:null},roots:{claude:['C:\\Users\\qa\\.claude'],codex:['C:\\Users\\qa\\.codex\\sessions'],added:[]},pc:{cores:16,totalMemGb:31.7,freeMemGb:19,cpuPercent:38},...patch});
          const ROOM="document.querySelector('#portal-entry [data-room=solio-office]')";
          const look=w=>w.js("(()=>{const r="+ROOM+",q=s=>r.querySelector(s),slot=q('[data-off-slot]');const vis=n=>!!n&&!n.closest('[hidden]')&&n.getClientRects().length>0;"
            +"return {hidden:r.hidden,nm:q('[data-off-nm]').textContent,say:q('[data-off-say]').textContent,then:q('[data-off-then]').textContent,"
            +"chats:[...r.querySelectorAll('[data-off-chats] > [data-chat]')].map(b=>b.dataset.chat+'|'+(b.querySelector('.ofc-c-nm')?.firstChild?.textContent||'')+'|'+(b.querySelector('.flag:not([hidden])')?'!':'')),"
            +"sel:q('[data-off-chats] > [aria-current=\"true\"]')?.dataset.chat||'',side:[...r.querySelectorAll('[data-off-rows] > button.row')].map(b=>b.dataset.key),"
            +"center:[...r.querySelectorAll('[data-off-center] > button.row')].map(b=>b.dataset.key),compose:vis(q('[data-off-compose]')),offsay:vis(q('[data-off-offsay]'))?q('[data-off-offsay]').textContent:'',empty:vis(q('[data-off-empty]')),"
            +"zones:slot.dataset.zones||'',view:slot.dataset.view||'',slot:!slot.hidden&&getComputedStyle(slot).display!=='none',"
            +"overflow:Math.max(document.documentElement.scrollWidth-innerWidth,r.scrollWidth-r.clientWidth,...[...r.querySelectorAll('.ofc-list,.ofc-center,.ofc-side')].filter(vis).map(n=>n.scrollWidth-n.clientWidth))};})()");
          const setBoard=async(w,b)=>{await w.js('window.__orbFixture.setOffice('+JSON.stringify(b)+')');await wait(900);};
          // 실제 손처럼 누르기 전에 초점을 그 단추로 옮긴다(쓰던 칸에 초점이 남으면 안쪽을 다시 짓지 않는 규칙 때문이다)
          const press=(w,sel)=>w.js(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;el.focus({preventScroll:true});el.click();return true;})()`);
          const chat=(w,key)=>press(w,'#portal-entry [data-off-chats] > [data-chat="'+key+'"]');
          // 앱 창의 최소 크기는 960×680이다. 1100 아래는 오른쪽 칸이 서랍, 640 아래(휴대폰 너비 흉내)는 목록과 방을 오간다
          const sizes=[[1440,900],[1180,860],[960,680],[1920,1080],[420,760]];
          const shoot=async(w,name,list=sizes)=>{const over=[];for(const [W,Hh] of list){w.win.setContentSize(W,Hh);for(let i=0;i<40&&(await w.js('innerWidth'))!==W;i++)await wait(50);await wait(520);await capture(w,`${name}-${W}x${Hh}`);const l=await look(w);if(l.overflow>0)over.push({W,Hh,overflow:l.overflow});}w.win.setContentSize(1440,900);await wait(400);check('22 '+name+': no sideways overflow in the room at any size',over.length===0,{over});};
          const w=await open();await boot(w,{subs:subsReady,office:board()},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const tabs=await w.js("[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(b=>!b.hidden&&b.getClientRects().length).map(b=>b.dataset.orbArg)");
          const objs=await w.js("[...document.querySelectorAll('#portal-entry [data-orb-prog]')].filter(o=>!o.hidden&&o.getClientRects().length).length");
          const l0=await look(w);
          check('22 a viewer lands on 오늘 with no head axis tabs and the office room closed, and no object rail comes back',tabs.length===0&&objs===0&&l0.hidden,{tabs,objs,hidden:l0.hidden});
          check('22 records are not watched outside the room',!(await calls(w)).includes('office-watch:true'));
          await capture(w,'office-first-screen');
          const go1=await goRoom(w,'office');await wait(750);
          // AI 직원은 Ctrl K 「안쪽 방」에서 연다. 방 위에는 「‹ 오늘」 줄만 선다
          check('22 Ctrl K AI 직원 opens the office room with only the 「‹ 오늘」 bar above it',go1.ok&&JSON.stringify(go1.path)===JSON.stringify(['palette:office'])&&JSON.stringify(await w.js("[...document.querySelectorAll('#portal-entry [data-office-subnav]:not([hidden]) [data-orb-arg]')].map(b=>b.dataset.orbArg+':'+b.getAttribute('aria-current'))"))===JSON.stringify(['oneclick:null']),go1);
          const l1=await look(w);
          check('22 entering AI 직원: AI 직원 first, one contact per department, then 부서 없는 일; the department waiting on a question is picked first with its ! and the floor is drawn',
            !l1.hidden&&JSON.stringify(l1.chats)===JSON.stringify(['all|AI 직원|','d:qmkt|마케팅부|!','d:qdev|개발부|!','lobby|부서 없는 일|'])&&l1.sel==='d:qdev'&&l1.nm==='개발부'&&l1.slot&&l1.zones==='d:qmkt d:qdev lobby'&&JSON.stringify(l1.side)===JSON.stringify(['d:qdev']),l1);
          check('22 entering turns the record watch on',(await calls(w)).includes('office-watch:true'));
          const motion=await w.js("(async()=>{const c="+ROOM+".querySelector('[data-off-floor]'),x=c.getContext('2d');const a=x.getImageData(0,0,c.width,c.height).data;await new Promise(r=>setTimeout(r,1200));const b=x.getImageData(0,0,c.width,c.height).data;let n=0,lit=0;for(let i=0;i<a.length;i+=4){if(a[i]>20||b[i]>20)lit++;if(Math.abs(a[i]-b[i])>24||Math.abs(a[i+3]-b[i+3])>24)n++;}return {w:c.width,h:c.height,changed:n,lit,share:Math.round(n/(a.length/4)*1e4)/1e4};})()");
          check('22 the floor is drawn and only small parts change in 1.2 s (blink, rim, the bouncing mark), no body or camera moves',motion.lit>500&&motion.share<0.01,motion);
          // 직원 줄: 개발부는 오른쪽 칸에 펼친 채 서고, 부서 없는 일은 가운데에 선다. 승인 물음을 모르는 Codex 세션, 도우미 둘
          const devStaff=await w.js("[..."+ROOM+".querySelectorAll('[data-off-rows] .row.staff, [data-off-center] .row.staff')].map(r=>r.dataset.staff+'|'+r.querySelector('.nm').firstChild.textContent+'|'+r.querySelector('.mid b').textContent+'|'+(r.querySelector('.mid small')?.textContent||''))");
          await chat(w,'lobby');await wait(800);
          const lobbyStaff=await w.js("[..."+ROOM+".querySelectorAll('[data-off-center] .row.staff')].map(r=>r.dataset.staff+'|'+r.querySelector('.nm').firstChild.textContent+'|'+r.querySelector('.mid b').textContent+'|'+(r.querySelector('.mid small')?.textContent||''))");
          const staff=[...devStaff,...lobbyStaff];
          check('22 staff lines say the state, the folder and tool, the helpers, and that a Codex session cannot tell about questions',staff.includes('sess-qa-dev-01|Claude Code|3분 전에 승인을 물었습니다|명령 · npm')&&staff.some(s=>s.startsWith('sess-qa-cdx-01|Codex|일하는 중|api'))&&staff.some(s=>s.startsWith('sess-qa-lob-01|')&&s.includes('도우미 둘')),{staff});
          const l1b=await look(w);
          check('22 부서 없는 일 puts its sessions in the middle with no composer and no side column',l1b.sel==='lobby'&&JSON.stringify(l1b.center)===JSON.stringify(['lobby'])&&!l1b.compose&&l1b.side.length===0,l1b);
          await capture(w,'office-lobby');
          await chat(w,'d:qdev');await wait(800);
          await shoot(w,'office-tilted');
          // 다른 방으로 나가면 기록 살피기를 끈다. Ctrl K의 AI 직원이 사무실 방을 다시 연다
          const go2=await goRoom(w,'oneclick');await wait(250);
          const l2=await look(w);const watch2=(await calls(w)).filter(c=>c.startsWith('office-watch:')).at(-1);
          check('22 leaving for 오늘 stops the record watch',go2.ok&&JSON.stringify(go2.path)===JSON.stringify(['palette:oneclick'])&&l2.hidden&&watch2==='office-watch:false',{...l2,watch2,go2});
          const go3=await goRoom(w,'office');await wait(550);
          check('22 Ctrl K AI 직원 brings the office back',go3.ok&&JSON.stringify(go3.path)===JSON.stringify(['palette:office']),go3);
          const l2b=await look(w);
          check('22 coming back keeps the picked chat',l2b.sel==='d:qdev',l2b);
          // 개발부를 떠나면 그 부서의 끝냄을 본 것으로 친다(고른 순간이 아니라 떠날 때, 설계 검토 8). 마케팅부를 보고 떠나면 마케팅부의 ! 가 간다
          // 부서 이름은 20자까지 받는다. 긴 이름에 느낌표가 서도 느낌표는 줄 안에 남고, 짧은 이름은 좁은 창에서도 말줄임되지 않는다(Fable 최종 F3 · 다시 검수 FA1).
          // 글 길이만 재는 것이라 줄의 이름 글을 잠깐 바꿔 재고 되돌린다
          for(const [W,Hh] of [[1440,900],[960,680]]){
            w.win.setContentSize(W,Hh);for(let i=0;i<40&&(await w.js('innerWidth'))!==W;i++)await wait(50);await wait(300);
            const fit=await w.js("(()=>{const b="+ROOM+".querySelector('[data-off-chats] > [data-chat=\"d:qmkt\"]'),nm=b.querySelector('.ofc-c-nm'),fl=b.querySelector('.ofc-c-flag'),old=nm.textContent;"
              +"const short=nm.scrollWidth<=nm.clientWidth+0.5;nm.textContent='마케팅 고객지원 자동화 연구 개발팀';const r=b.getBoundingClientRect(),q=fl.getBoundingClientRect();const inside=!fl.hidden&&q.width>0&&q.right<=r.right-4&&q.left>=r.left;nm.textContent=old;"
              +"return {short,inside,flag:[Math.round(q.left),Math.round(q.right)],row:[Math.round(r.left),Math.round(r.right)]};})()");
            check('22 at '+W+' a short name with ! is not cut, and a 20-character name keeps its ! inside the row',fit.short&&fit.inside,fit);
          }
          w.win.setContentSize(1440,900);for(let i=0;i<40&&(await w.js('innerWidth'))!==1440;i++)await wait(50);await wait(300);
          await chat(w,'d:qmkt');await wait(700);
          check('22 leaving 개발부 calls seen for it',(await calls(w)).includes('office-seen:qdev'));
          await chat(w,'all');await wait(1300);
          const l4=await look(w);
          check('22 leaving 마케팅부 marks its finished turn seen and its ! goes',(await calls(w)).includes('office-seen:qmkt')&&l4.chats.includes('d:qmkt|마케팅부|'),l4);
          // 보기 바꾸기: 「사무실」의 오른쪽 칸의 설정 줄 안 「위에서」. 저장하고, 카메라가 한 번 옮겨 간다
          check('22 사무실 shows capacity, settings and 꾸미기 on the side',JSON.stringify(l4.side)===JSON.stringify(['cap','cfg','look']),l4);
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"]');await wait(600);
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"] + .more [data-pv="top"]');await wait(1400);
          const l3=await look(w);
          check('22 「위에서」 in the settings row saves the view and the floor turns to the top view',l3.view==='top'&&(await calls(w)).includes('office-settings:{"view":"top"}'),l3);
          await shoot(w,'office-top',[[1440,900],[960,680]]);
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"] + .more [data-pv="tilted"]');await wait(1200);
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"]');await wait(400);
          // 부서 빼기는 그 부서의 오른쪽 칸 「부서 설정」 안에서 한 번 더 묻는다
          await chat(w,'d:qdev');await wait(700);
          await press(w,'#portal-entry [data-off-rows] button.row[data-key="d:qdev"] + .more [data-room-act="grp"][data-room-arg="set"]');await wait(600);
          await press(w,'#portal-entry [data-off-rows] button.row[data-key="d:qdev"] + .more [data-room-act="dept-remove-ask"]');await wait(600);
          const ask=await w.js("(()=>{const m="+ROOM+".querySelector('[data-off-rows] button.row[data-key=\"d:qdev\"] + .more');const c=m&&m.querySelector('.confirm');return {confirm:!!c,question:c?.querySelector('[data-ask-q]')?.textContent||'',focus:document.activeElement?.dataset?.askQ!==undefined};})()");
          check('22 「부서 빼기」 asks first in place, with the focus on the question',ask.confirm&&ask.question==='개발부를 빼시겠습니까?'&&ask.focus&&!(await calls(w)).some(c=>c.startsWith('office-remove:')),ask);
          await capture(w,'office-remove-ask');
          await press(w,'#portal-entry [data-off-rows] button.row[data-key="d:qdev"] + .more .confirm [data-room-act="dept-remove"]');await wait(1300);
          const l5=await look(w);
          check('22 the second press removes 개발부, its sessions move to 「부서 없는 일」, and the chat goes to 사무실',(await calls(w)).includes('office-remove:qdev')&&!l5.chats.some(c=>c.startsWith('d:qdev'))&&l5.chats.some(c=>c.startsWith('lobby'))&&l5.sel==='all',l5);
          await setBoard(w,board());
          // 자판만으로 부서 더하기: 목록 머리의 「+」에서 Enter, 이름을 적고 Enter. 더한 부서가 판에 오면 그 대화를 고른다
          await w.js("document.querySelector('#portal-entry [data-off-add-btn]').focus()");
          await key(w,'Return');await wait(700);
          const addOpen=await w.js("document.querySelector('#portal-entry [data-off-add-btn]').getAttribute('aria-expanded')");
          const inField=await w.js("document.activeElement?.dataset?.f?.startsWith('name')");
          w.win.webContents.insertText('법무부');await wait(150);
          await key(w,'Return');await wait(1500);
          const l6=await look(w);
          check('22 keyboard only: 「+」 opens the add form with the focus in the name field, Enter adds 법무부 through the folder dialog, and its chat is picked',addOpen==='true'&&inField&&(await calls(w)).includes('office-save:{"name":"법무부","folder":"choose"}')&&l6.chats.some(c=>c.endsWith('|법무부|'))&&l6.nm==='법무부',{addOpen,inField,l6});
          await capture(w,'office-added');
          // 수용 인원을 넘었을 때(직접 정한 둘, 일하는 넷). 「사무실」의 머리가 말한다
          const busy=[1,2,3,4].map(i=>({id:'sess-qa-busy-0'+i,cwd:i<3?MKT:SHOP,kind:'work',ago:15e3*i,toolName:'Read',detail:'파일'+i+'.md'}));
          await setBoard(w,board({sessions:busy,settings:{view:'tilted',manualCap:2}}));
          await chat(w,'all');await wait(700);
          const l7=await look(w);
          check('22 over capacity the 사무실 head says how many may work and how many do',l7.say==='둘까지인데 지금 직원 넷이 일하고 있습니다.',l7);
          await shoot(w,'office-over',[[1440,900],[960,680]]);
          // 부서 여섯과 일곱: 목록에는 모두 서고, 일곱째부터는 그림에서 「그 밖」 한 구역으로 묶는다
          const six=['마케팅부','법무부','개발부','디자인부','회계부','고객지원부'].map((name,i)=>({id:'qd6'+i,name,folder:'C:\\qa\\부서'+i}));
          const sixStaff=six.slice(0,4).map((d,i)=>({id:'sess-qa-six-0'+i,cwd:d.folder,kind:i===1?'ask':i===3?'rest':'work',ago:30e3+i*1000,toolName:'Read',detail:'메모.md'}));
          await setBoard(w,board({departments:six,sessions:sixStaff}));
          const l8=await look(w);
          check('22 six departments are drawn one by one and listed',l8.zones.split(' ').length===6&&!l8.zones.includes('other')&&l8.chats.filter(c=>c.startsWith('d:')).length===6,l8);
          await shoot(w,'office-six',[[1440,900],[1180,860]]);
          await setBoard(w,board({departments:[...six,{id:'qd7x',name:'영업부',folder:'C:\\qa\\영업'}],sessions:[...sixStaff,{id:'sess-qa-sev-01',cwd:'C:\\qa\\영업',kind:'work',ago:20e3}]}));
          const l9=await look(w);
          check('22 a seventh department has its contact, and the floor bundles it into 「그 밖」',l9.zones.split(' ').filter(z=>z.startsWith('d:')).length===6&&l9.zones.endsWith('other')&&l9.chats.some(c=>c.startsWith('d:qd7x|영업부')),l9);
          await shoot(w,'office-seven',[[1440,900]]);
          // 첫 조각의 실제 모습(11-21 훅을 뺐다): 모든 직원이 기록으로만 선다. 느낌표가 없고, 「사무실」의 머리가 승인 물음을 모른다고 한 번 말한다
          const recs=[{id:'sess-qa-rec-01',cwd:MKT,kind:'work',ago:20e3,hooked:false},{id:'sess-qa-rec-02',cwd:SHOP,kind:'work',ago:240e3,hooked:false},{id:'sess-qa-rec-03',tool:'codex',cwd:SHOP+'\\api',kind:'work',ago:30e3}];
          await setBoard(w,board({sessions:recs}));
          await chat(w,'all');await wait(600);
          const lr=await look(w);
          check('22 records only (the first piece): no mark on any contact, and the head says once that it cannot tell about questions',lr.say==='직원 둘이 일하고 있습니다.'&&lr.then==='이 PC에서 따로 켠 AI가 허락을 물으면 그 AI 화면에서 답해 주세요.'&&!lr.chats.some(c=>c.endsWith('|!')),lr);
          check('22 without 일 맡기기 (this build) the composer is replaced by one line, and the middle shows who is at work',!lr.compose&&lr.offsay.startsWith('일 맡기기는 아직 준비 중입니다.')&&lr.center.length>0,lr);
          await shoot(w,'office-records-only',[[1440,900],[960,680]]);
          // 더했지만 지금 보지 않는 폴더도 설정 줄에 남고 뺄 수 있다(설계 검토 be7 고칠 것 1)
          const resting='\\\\qa-share\\team\\.claude';
          await setBoard(w,board({sessions:recs,roots:{claude:['C:\\Users\\qa\\.claude'],codex:['C:\\Users\\qa\\.codex\\sessions'],added:[resting]}}));
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"]');await wait(600);
          const restLook="(()=>{const m="+ROOM+".querySelector('[data-off-rows] button.row[data-key=\"cfg\"] + .more');const b=m&&[...m.querySelectorAll('[data-room-act=\"root-remove\"]')].find(x=>x.dataset.roomArg==="+JSON.stringify(resting)+");return {open:!!m&&m.classList.contains('open'),text:m?m.textContent:'',remove:!!b};})()";
          const lrest=await w.js(restLook);
          check('22 a folder that is added but not watched keeps its line in 설정 with 「지금은 보지 않음」 and 빼기',lrest.open&&lrest.text.includes(resting)&&lrest.text.includes('지금은 보지 않음')&&lrest.remove,lrest);
          await capture(w,'office-root-resting');
          await w.js("(()=>{const m="+ROOM+".querySelector('[data-off-rows] button.row[data-key=\"cfg\"] + .more');const b=[...m.querySelectorAll('[data-room-act=\"root-remove\"]')].find(x=>x.dataset.roomArg==="+JSON.stringify(resting)+");b.focus({preventScroll:true});b.click();})()");await wait(1200);
          check('22 its 빼기 removes it',(await calls(w)).includes('office-root-remove:'+resting)&&!(await w.js(restLook)).text.includes(resting));
          await click(w,'#portal-entry [data-off-rows] button.row[data-key="cfg"]');await wait(400);
          // 세션도 부서도 없을 때: 빈 그림을 두지 않고, 가운데에 꽉 찬 「부서 더하기」가 선다
          await setBoard(w,board({departments:[],sessions:[]}));
          const l10=await look(w);
          check('22 with no sessions and no departments the head says nothing runs, no empty floor is drawn, and 부서 더하기 stands in the middle',l10.say==='지금 이 PC에서 도는 일이 없습니다.'&&!l10.slot&&l10.empty&&JSON.stringify(l10.chats)===JSON.stringify(['all|AI 직원|']),l10);
          await shoot(w,'office-empty',[[1440,900],[960,680]]);
          // 좁은 방(150%로 키운 작은 창)에서도 가운데 「부서 더하기」가 목록의 더하기 칸을 보이고, 더하면 방으로 넘어간다(0.5.12 공개 후보 카본 B1)
          w.win.setContentSize(420,760);for(let i=0;i<40&&(await w.js('innerWidth'))!==420;i++)await wait(50);await wait(500);
          const narrow="(()=>{const r="+ROOM+",seen=s=>r.querySelector(s).getClientRects().length>0,a=document.activeElement;return {list:seen('.ofc-list'),room:seen('.ofc-room'),field:!!a?.dataset?.f?.startsWith('name'),head:!!a?.hasAttribute?.('data-off-head'),nm:r.querySelector('[data-off-nm]').textContent};})()";
          await press(w,'#portal-entry [data-off-empty-add]');await wait(800);
          const n1=await w.js(narrow);
          w.win.webContents.insertText('총무부');await wait(150);
          await key(w,'Return');await wait(1600);
          const n2=await w.js(narrow);
          check('22 narrow: 부서 더하기 in the middle shows the add form with the focus in it, and adding goes into the room with the focus on its head',n1.list&&!n1.room&&n1.field&&!n2.list&&n2.room&&n2.head&&n2.nm==='총무부',{n1,n2});
          await press(w,'#portal-entry [data-off-back]');await wait(500);
          const n3=await w.js(narrow);
          await press(w,'#portal-entry [data-off-chats] > [data-chat="all"]');await wait(700);
          const n4=await w.js(narrow);
          check('22 narrow: back shows the list, and a pick goes into the room with the focus on its head',n3.list&&!n3.room&&!n4.list&&n4.room&&n4.head,{n3,n4});
          w.win.setContentSize(1440,900);for(let i=0;i<40&&(await w.js('innerWidth'))!==1440;i++)await wait(50);await wait(400);
          const go4=await goRoom(w,'subs');await wait(250);
          check('22 leaving the room at the end stops the record watch',go4.ok&&(await calls(w)).filter(c=>c.startsWith('office-watch:')).at(-1)==='office-watch:false',go4);
          w.win.destroy();
          // 볼 계정이 아니면 찾기에 AI 직원이 없고 사무실 방에 닿지 않는다
          const v=await open();await boot(v,{subs:subsReady,office:{available:false}},{restore:signedIn('none')});
          await until(v,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1400);
          const o2=await v.js("({tabs:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(b=>!b.hidden&&b.getClientRects().length).map(b=>b.dataset.orbArg),sub:document.querySelectorAll('#portal-entry [data-office-subnav]:not([hidden]) [data-orb-arg]').length,objs:[...document.querySelectorAll('#portal-entry [data-orb-prog]')].filter(o=>!o.hidden&&o.getClientRects().length).length})");
          const gv2=await goRoom(v,'office');
          check('22 an account that is not an office viewer cannot reach the office (Ctrl K has no AI 직원)',o2.tabs.length===0&&o2.sub===0&&o2.objs===0&&!gv2.ok&&gv2.path.length===0,{o2,gv2});
          v.win.destroy();
        }
        // 리디자인(12-06 최종 92b9cb56ef, docs/디자인/솔리오_로비리디자인_20261206/설계.md)을 12-15 한 목록(오늘 목록, 자리 탭 셋, 찾기)에 맞춘 판:
        // ① 다크(솔리오 순흑) 기본과 오늘 첫 화면 ② 더 보기 › 설정의 「화면 테마」와 Ctrl+K 찾기로 라이트 · 다크 전환과 저장(머리의 테마 단추는 숨는다)
        // ③ 내 가게의 작은 탭을 자판으로 오가도 초점이 누른 탭에 남는다 ④ 머리에는 이름과 자리 탭 셋만 서고 아무것과도 겹치지 않는다
        // ⑤ Ctrl+K 찾기(열기 · 찾기 · 화살표 · Esc 닫기 · Enter 실행)와 더 보기의 「모든 곳 찾기」 ⑥ 640 · 960 · 1280px(가장 작은 창을 150%로 키운 화면부터)에서 넘침과 겹침이 없다.
        // 사람처럼 눌러 보고, 콘솔 오류와 막힌 요청도 0이어야 한다
        if(only('redesign')&&mode==='main'){
          const bak={ok:true,available:true,view:'no-engine',now:new Date().toISOString(),engine:{installed:false,version:null},status:null,feed:{state:'available',version:'0.7.0'},install:{phase:'idle',progress:0,code:null,mode:null},oneclick:null,space:null,app:null};
          const office={available:true,departments:[{id:'qdev',name:'개발부',folder:'C:\\qa\\코드\\shop'}],sessions:[{id:'sess-qa-rd-01',cwd:'C:\\qa\\코드\\shop',kind:'work',ago:20e3,toolName:'Read',detail:'메모.md'}],assignments:{},settings:{view:'tilted',manualCap:null},roots:{claude:[],codex:[],added:[]},pc:{cores:8,totalMemGb:16,freeMemGb:8,cpuPercent:20},tasking:{tasks:[]}};
          const errs0=consoleErrors.length,blocked0=blockedRequests.length;
          const w=await open({community:true});await boot(w,{subs:subsReady,backup:bak,office},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const look=()=>w.js(`(()=>{const q=s=>document.querySelector('#portal-entry '+s),st=q('.orb-stage'),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';let saved=null;try{saved=localStorage.getItem('synk-platform-theme');}catch{}
            const a=document.activeElement,oc=q('[data-room=solio-oneclick]'),td=q('[data-room=solio-oneclick] [data-tl]'),more=q('[data-room=solio-more]');
            return {html:document.documentElement.dataset.theme||null,saved,lobby:st.dataset.lobby||null,theme:st.dataset.lobbyTheme||null,bg:getComputedStyle(st).backgroundColor,themeBtn:vis(q('[data-theme-toggle]')),
              seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.textContent.trim()+':'+b.getAttribute('aria-selected')),
              sub:[...document.querySelectorAll('#portal-entry [data-office-subnav] [data-orb-arg]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.textContent.trim()+':'+b.getAttribute('aria-current')),
              prog:st.dataset.prog||null,td:vis(td),tabs:[...document.querySelectorAll('#portal-entry [data-places-nav] .place')].filter(vis).map(b=>b.dataset.orbArg+':'+(b.querySelector('span')?.textContent||'')+':'+(b.getAttribute('aria-current')||'')),yellow:td?[...td.querySelectorAll('button.go')].filter(vis).map(b=>b.dataset.c):[],cta:(oc?.querySelector('[data-c="sweep"]')?.textContent||'').trim(),title:(oc?.querySelector('.t-say')?.textContent||'').trim(),
              card:vis(q('[data-room=solio-todo]')),shop:vis(q('[data-room=solio-shop]')),office:vis(q('[data-room=solio-office]')),backup:vis(q('[data-room=solio-backup]')),design:vis(q('[data-room=solio-design]')),designRoom:q('[data-room=solio-design] [data-design-room]')?.dataset.designRoom||null,settings:vis(q('[data-room=settings]')),palette:vis(q('[data-command-palette]')),
              head:[['more','[data-more-btn]'],['find','[data-palette-btn]'],['community','.community-btn'],['alert','[data-inbox-btn]'],['settings','[data-settings-btn]']].filter(([,s])=>vis(q(s))).map(([k])=>k),more:vis(more),
              active:a?.dataset?.cmdkInput!==undefined?'cmdk-input':a?.dataset?.c?'c:'+a.dataset.c:a?.dataset?.sh?'sh:'+a.dataset.sh:a?.dataset?.orbArg?(a.dataset.orbAct||'')+':'+a.dataset.orbArg:a?.dataset?.roomAct?'room:'+a.dataset.roomAct+':'+(a.dataset.roomArg||''):(a?.tagName||'')};})()`);
          const prefsSaved=async()=>(await calls(w)).filter(c=>c.startsWith('prefs-update:{"theme"'));
          // 글이 바탕 위에서 읽히는가(WCAG 대비): 「SOLIO」 이름, 머리의 자리 탭, 오늘의 점검 단추와 줄 제목. 바탕은 위로 올라가며 처음 만나는 짙은 면(불투명도 .5 이상), 없으면 무대 바탕이다.
          // 계산된 색으로 잰다(움직임 중간이 아니게 움직임을 끈 채)
          const legible=()=>w.js(`(()=>{const st=document.querySelector('#portal-entry .orb-stage');const still=document.createElement('style');still.textContent='#portal-entry,#portal-entry *{transition:none!important;animation:none!important}';document.head.append(still);
            const rgb=c=>{const m=String(c).match(/rgba?\\(([^)]+)\\)/);if(!m)return null;const v=m[1].split(',').map(x=>parseFloat(x));return {r:v[0],g:v[1],b:v[2],a:v.length>3?v[3]:1};};
            const lum=c=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4);};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
            const over=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
            const ground=rgb(getComputedStyle(st).backgroundColor);
            const bgOf=n=>{for(let e=n;e&&e!==document.body;e=e.parentElement){const c=rgb(getComputedStyle(e).backgroundColor);if(c&&c.a>=.5)return over(c,ground);}return ground;};
            const vis=n=>!!n&&!n.closest('[hidden]')&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';
            const out=[];for(const [name,sel] of [['name','.here-name [data-here-text]'],['head','[data-places-nav] .place > span'],['cta','[data-room=solio-oneclick] [data-c="sweep"]'],['row','[data-room=solio-oneclick] .t-row .t-t']]){
              for(const n of document.querySelectorAll('#portal-entry '+sel)){if(!vis(n)||!n.textContent.trim())continue;const bg=bgOf(n),fg=over(rgb(getComputedStyle(n).color),bg),op=parseFloat(getComputedStyle(n).opacity);const a=lum(fg),b=lum(bg),cr=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);out.push({name,text:n.textContent.trim().slice(0,12),cr:Math.round(cr*10)/10,op,fg:getComputedStyle(n).color,bg:'rgb('+Math.round(bg.r)+', '+Math.round(bg.g)+', '+Math.round(bg.b)+')'});}}
            still.remove();return out;})()`);
          const readable=list=>list.length>0&&list.every(x=>x.op>=.99&&x.cr>=(x.name==='name'||x.name==='head'?3:4.5))&&['name','head','cta','row'].every(k=>list.some(x=>x.name===k));
          // 머리와 본문 자리: 「SOLIO」 이름, 자리 탭, 작은 탭 줄, 오늘의 목록 판과 자세히 판과 상태줄, 내 가게와 더 보기의 본문이 서로 겹치지 않는다
          const layout=()=>w.js(`(()=>{const q=s=>document.querySelector('#portal-entry '+s),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0&&getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility!=='hidden';
            const box=n=>{const r=n.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom)};};
            const parts=[['name','.here-name'],['tabs','[data-places-nav]'],['subnav','[data-office-subnav]'],['list','[data-room=solio-oneclick] .tl-list'],['detail','[data-room=solio-oneclick] .tl-detail'],['foot','[data-room=solio-oneclick] .tl-foot'],['shop','[data-room=solio-shop]'],['room','[data-room=solio-design]'],['morelist','[data-room=solio-more] [data-more-list]']].filter(([,s])=>vis(q(s))).map(([k,s])=>[k,box(q(s))]);
            const hit=(a,b)=>a.l<b.r-1&&b.l<a.r-1&&a.t<b.b-1&&b.t<a.b-1,over=[];
            for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){const [ka,a]=parts[i],[kb,b]=parts[j];if(hit(a,b))over.push(ka+'×'+kb);}
            const right=['name','tabs'].map(k=>parts.find(p=>p[0]===k)).filter(Boolean);
            return {W:innerWidth,shown:parts.map(p=>p[0]),over,order:right.map(p=>p[0]).join(),inside:right.every(p=>p[1].r<=innerWidth+1&&p[1].l>=-1),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),boxes:Object.fromEntries(parts)};})()`);
          const sizeTo=async(W,Hh)=>{w.win.setContentSize(W,Hh);for(let i=0;i<40&&(await w.js("innerWidth+'x'+innerHeight"))!==W+'x'+Hh;i++)await wait(50);await wait(420);};
          const pal=()=>w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]'),opts=[...h.querySelectorAll('[role=option]')];return {open:!h.hidden,options:opts.length,last:(opts.at(-1)?.querySelector('.cmdk-l')||{}).textContent||'',labels:opts.slice(0,4).map(o=>(o.querySelector('.cmdk-l')||{}).textContent||''),sel:opts.findIndex(o=>o.getAttribute('aria-selected')==='true'),active:document.activeElement?.dataset?.cmdkInput!==undefined,empty:!!h.querySelector('[data-cmdk-empty]:not([hidden])')};})()");
          const ctrlK=async()=>{w.win.webContents.sendInputEvent({type:'keyDown',keyCode:'K',modifiers:['control']});w.win.webContents.sendInputEvent({type:'keyUp',keyCode:'K',modifiers:['control']});await wait(150);};
          const TDGO=TODAY_C('sweep');
          const toToday=async()=>{await pressReachable(w,PLACE_TAB('oneclick'));return poll(look,v=>v.td&&v.prog==='oneclick');};

          // 1. 첫 화면: 다크(솔리오 순흑, 로비 덮개 없음) 위의 오늘. 머리에는 이름과 자리 탭 셋뿐이고, 옛 축 탭과 하위 탭 줄, 테마 단추는 없다
          const TABS=on=>['oneclick:오늘','more:사무실','setup:내 가게'].map(x=>x+':'+(x.startsWith(on+':')?'page':''));
          const l0=await poll(look,v=>v.td&&v.tabs.length===3);
          check('redesign the first screen is 오늘 on the pure black dark theme, with one yellow button and no old axis tabs or sub tab row',
            l0.html==='night'&&l0.theme==='dark'&&l0.lobby===null&&l0.bg==='rgb(0, 0, 0)'&&l0.td&&l0.prog==='oneclick'&&l0.yellow.length===1&&l0.cta.length>0&&l0.title.length>0&&l0.seg.length===0&&l0.sub.length===0&&!l0.card,l0);
          const h0=await layout();
          check('redesign the head holds the name and the three places only (the old 찾기 · 커뮤니티 · 알림 · 설정 and the theme button stay hidden), inside the window and overlapping nothing',
            JSON.stringify(l0.tabs)===JSON.stringify(TABS('oneclick'))&&l0.head.length===0&&!l0.themeBtn&&h0.order==='name,tabs'&&h0.inside&&h0.over.length===0&&h0.overflow===0,{tabs:l0.tabs,head:l0.head,themeBtn:l0.themeBtn,...h0});
          const lg0=await legible();
          check('redesign on dark 오늘 the SOLIO name, the place tabs, the checkup button and the row titles read against their ground',readable(lg0),lg0);
          await captureSizes(w,'redesign-today-dark');
          // 2. 설정의 「화면 테마」: 「더 보기」 탭 → 「설정」 줄 → 「화면」 줄 → 「라이트」. html[data-theme] · localStorage · PC 앱 설정(desktop-preferences)에 같이 남고, 설정을 닫으면 더 보기로 돌아온다. 오늘은 라이트 로비 위에 선다
          const VIEW='#portal-entry [data-room=settings] button.row[data-key="view"]',PICK=v=>`#portal-entry [data-room=settings] [data-room-act="theme"][data-room-arg="${v}"]`;
          const morePressed=await pressReachable(w,PLACE_TAB('more'));const s0=await poll(look,v=>v.more);await openTools(w);
          const lm=await layout();
          check('redesign the 더 보기 tab opens its list in place of 오늘, under the head and inside the window',morePressed&&s0.more&&!s0.td&&JSON.stringify(s0.tabs)===JSON.stringify(TABS('more'))&&lm.shown.includes('morelist')&&lm.over.length===0&&lm.overflow===0,{s0,...lm});
          await captureSizes(w,'redesign-more-dark');
          const setPressed=await pressReachable(w,MORE_ROW('settings'));
          const s1=await poll(look,v=>v.settings);
          check('redesign 더 보기 › 설정 opens the settings room in place of the list',setPressed&&s1.settings&&!s1.td&&s1.seg.length===0,s1);
          if(await w.js(`document.querySelector(${JSON.stringify(VIEW)})?.getAttribute('aria-expanded')!=='true'`))await pressReachable(w,VIEW);
          const picks=await poll(()=>w.js(`[...document.querySelectorAll('#portal-entry [data-room=settings] [data-room-act="theme"]')].map(b=>b.dataset.roomArg+':'+b.textContent+':'+b.getAttribute('aria-pressed'))`),v=>v.length===3);
          check('redesign the 화면 line offers 다크 (pressed, the default) · 라이트 · 시스템',JSON.stringify(picks)===JSON.stringify(['night:다크:true','day:라이트:false','system:시스템:false']),{picks});
          const dayPressed=await pressReachable(w,PICK('day'));
          const s2=await poll(look,v=>v.html==='day'&&v.theme==='light');const p2=await prefsSaved();
          check('redesign 라이트 in settings paints the light theme at once and saves day in the page and the desktop preferences',dayPressed&&s2.html==='day'&&s2.saved==='day'&&s2.theme==='light'&&p2.includes('prefs-update:{"theme":"day"}')&&s2.active==='room:theme:day',{s2,p2});
          // 설정은 펼친 줄을 먼저 접고, 다음 Esc에 연 자리(사무실)로 돌아간다. 초점은 연 줄에 온다. 3D 사무실에서는 그 줄이 접혀 있어 「다른 메뉴」 단추에 온다
          const ROWAT=(k,a)=>a==='more:'+k||a==='c:more';
          for(let i=0;i<4&&(await look()).settings;i++){await key(w,'Escape');await wait(450);}
          const lb=await poll(look,v=>v.more&&!v.settings);
          check('redesign closing settings with Esc comes back to 더 보기 with the focus on the 설정 row',lb.more&&!lb.settings&&!lb.td&&ROWAT('settings',lb.active),lb);
          const l1=await toToday();
          check('redesign 오늘 on the light studio-white lobby',l1.td&&!l1.settings&&l1.lobby==='oneclick'&&l1.theme==='light'&&l1.bg==='rgb(244, 245, 247)'&&!l1.themeBtn&&l1.seg.length===0,l1);
          const lg1=await legible();
          check('redesign on light 오늘 the SOLIO name, the place tabs, the checkup button and the row titles read against their ground',readable(lg1),lg1);
          const h1=await layout();
          check('redesign on light 오늘 the head keeps the name and the three places and overlaps nothing',h1.order==='name,tabs'&&h1.inside&&h1.over.length===0&&h1.overflow===0,h1);
          await captureSizes(w,'redesign-today-light');
          // 라이트 로비에서도 자판으로 구에 온 초점은 이름 글자를 먹색으로 밝힌다. 검정 방의 밝은 글자가 밝은 바탕에 묻히면 안 된다(PC 0.6.4 검수 GA2, 카본 A1)
          // 숨은 시험 창이라 이 확인 동안만 초점이 있는 창처럼 흉내 낸다. 펼침이 열린 동안은 로비가 꺼지므로 닫히고 로비가 돌아온 뒤에 잰다
          // 사이에서 던져도 흉내를 끄고 떼어, 같은 창을 쓰는 뒤 확인(Ctrl+K)이 흉내가 켜진 채 돌지 않게 한다(PC 0.6.5 검수 F4)
          {const dbg=w.win.webContents.debugger;dbg.attach('1.3');
          try{await dbg.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
            await w.js("document.querySelector('#portal-entry .here-orb').focus()");await wait(300);
            await key(w,'Down');const fo=await until(w,s=>s.fan,{timeout:2000});await wait(450);await key(w,'Escape');const fc=await until(w,s=>!s.fan,{timeout:2000});await wait(2400);
            const lit=await w.js("(()=>{const o=document.querySelector('#portal-entry .here-orb'),n=document.querySelector('#portal-entry .here-name'),st=document.querySelector('#portal-entry .orb-stage'),c=getComputedStyle(o);return {onOrb:document.activeElement===o,visible:o.matches(':focus-visible'),lobby:st.dataset.lobby||'',theme:st.dataset.lobbyTheme||'',bg:getComputedStyle(st).backgroundColor,name:getComputedStyle(n).color,weight:getComputedStyle(n.querySelector('[data-here-text]')).fontWeight,outline:c.outlineStyle,shadow:c.boxShadow};})()");
            check('redesign on the light lobby keyboard focus resting on the orb turns the space name to bold ink and draws no ring',fo.ok&&fc.ok&&lit.onOrb&&lit.visible&&lit.lobby==='oneclick'&&lit.theme==='light'&&lit.name==='rgb(17, 17, 19)'&&lit.weight==='700'&&lit.outline==='none'&&lit.shadow==='none',lit);
            await capture(w,'redesign-orb-focus-light');
          }finally{await dbg.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:false}).catch(()=>{});try{dbg.detach();}catch{}}}
          // 3. Ctrl+K 찾기로 다크에 돌아온다: 오늘의 점검 단추에 초점을 둔 채 「다크」를 찾아 Enter. 바뀐 값이 저장된다
          await w.js(`document.querySelector(${JSON.stringify(TDGO)}).focus()`);
          await ctrlK();await poll(pal,v=>v.open&&v.active);w.win.webContents.insertText('다크');await poll(pal,v=>v.options>0&&!v.empty);
          const kt=await pal();await key(w,'Return');
          const l2=await poll(look,v=>v.html==='night'&&v.theme==='dark');
          check('redesign 「다크」 in the Ctrl+K palette turns back to the pure black dark theme and saves night',kt.labels[0]==='화면 테마 바꾸기 (라이트/다크)'&&l2.html==='night'&&l2.saved==='night'&&l2.lobby===null&&l2.bg==='rgb(0, 0, 0)'&&!l2.palette&&(await prefsSaved()).includes('prefs-update:{"theme":"night"}'),{kt,l2});
          // 4. 내 가게 판(한 목록 4-2 판 2): 머리 탭으로 열고 자판으로 「브랜드 키트」 줄을 누른다. 방은 「‹ 내 가게」 줄 아래에 서고,
          //    그 줄의 「‹ 내 가게」를 누르면 판의 그 줄로 초점이 돌아온다
          const rowPress=async k=>{await w.js(`document.querySelector('#portal-entry [data-room=solio-shop] [data-sh="${k}"]').focus()`);await key(w,'Return');await wait(900);return look();};
          const setupPressed=await pressReachable(w,PLACE_TAB('setup'));
          const a1=await poll(look,v=>v.shop);
          check('redesign the 내 가게 tab opens the 내 가게 page with no line under the head',setupPressed&&a1.shop&&!a1.td&&!a1.design&&JSON.stringify(a1.tabs)===JSON.stringify(TABS('setup'))&&a1.sub.length===0,a1);
          const ls=await layout();
          check('redesign 내 가게 stands under the head and overlaps nothing',ls.shown.includes('shop')&&!ls.shown.includes('subnav')&&ls.over.length===0&&ls.overflow===0,ls);
          await captureSizes(w,'redesign-shop-dark');
          const b1=await rowPress('room:design-brand');
          check('redesign Enter on the 브랜드 키트 row opens that room under 「‹ 내 가게」',b1.design&&b1.designRoom==='design-brand'&&!b1.shop&&JSON.stringify(b1.sub)===JSON.stringify(['setup:내 가게:null']),b1);
          const lr=await layout();
          check('redesign a room of 내 가게 stands under the head and its line and overlaps nothing',lr.shown.includes('room')&&lr.shown.includes('subnav')&&lr.over.length===0&&lr.overflow===0,lr);
          await w.js("document.querySelector('#portal-entry [data-office-subnav] .subnav-back').focus()");await key(w,'Return');
          const b1b=await poll(look,v=>v.shop&&v.active==='sh:room:design-brand');
          check('redesign Enter on 「‹ 내 가게」 comes back to the page with the focus on the row that opened the room',b1b.shop&&b1b.active==='sh:room:design-brand'&&b1b.sub.length===0,b1b);
          const b2=await rowPress('room:design-refs');
          check('redesign Enter on the 참고 디자인 row opens that room under 「‹ 내 가게」',b2.design&&b2.designRoom==='design-refs'&&JSON.stringify(b2.sub)===JSON.stringify(['setup:내 가게:null']),b2);
          await w.js(`document.querySelector(${JSON.stringify(PLACE_TAB('oneclick'))}).focus()`);await key(w,'Return');
          const b3=await poll(look,v=>v.td&&v.prog==='oneclick'&&v.active==='H1');
          await key(w,'Down');const b3d=await poll(look,v=>v.yellow.join()!==b3.yellow.join());
          check('redesign Enter on the 오늘 tab brings 오늘 back with the focus on its head, so the down arrow moves the chosen row at once',b3.td&&b3.prog==='oneclick'&&!b3.design&&b3.sub.length===0&&b3.active==='H1'&&b3.yellow.length===1&&b3d.yellow.length===1&&b3d.yellow[0]!==b3.yellow[0],{b3,after:b3d.yellow});
          // 5. Ctrl+K 찾기: 오늘의 점검 단추에 초점을 둔 채 Ctrl+K → 입력칸에 초점, 첫 줄이 골라져 있다. 찾고, 화살표로 옮기고, Esc로 닫으면 연 자리로 초점이 돌아온다
          await toToday();await w.js(`document.querySelector(${JSON.stringify(TDGO)}).focus()`);
          await ctrlK();
          const k0=await poll(pal,v=>v.open&&v.active);
          check('redesign Ctrl+K opens the palette with the focus in its field, the first line chosen and one screen of lines that ends in 「모두 보기」',k0.open&&k0.active&&k0.options>=6&&k0.options<=10&&k0.last==='모두 보기'&&k0.sel===0,k0);
          await capture(w,'redesign-palette');
          w.win.webContents.insertText('백업');
          const k1=await poll(pal,v=>v.labels[0]==='업무 백업');
          check('redesign typing 백업 in the palette brings 업무 백업 first',k1.open&&k1.labels[0]==='업무 백업'&&k1.sel===0,k1);
          await capture(w,'redesign-palette-search');
          if(k1.options>1){await key(w,'Down');const k2=await pal();check('redesign the down arrow moves the chosen line',k2.sel===1,k2);await key(w,'Up');}
          await key(w,'Escape');
          const k3=await poll(pal,v=>!v.open);const l4=await look();
          check('redesign Esc closes the palette and gives the focus back to the checkup button of 오늘 it was opened from',!k3.open&&l4.active==='c:sweep'&&l4.td,{k3,l4});
          // 더 보기의 「모든 곳 찾기」도 같은 찾기를 연다. Esc로 닫으면 초점이 그 줄로 돌아온다
          await pressReachable(w,PLACE_TAB('more'));await poll(look,v=>v.more);
          const findPressed=await pressReachable(w,MORE_ROW('palette'));
          const k3b=await poll(pal,v=>v.open&&v.active);
          await key(w,'Escape');await poll(pal,v=>!v.open);const l6=await look();
          check('redesign 「모든 곳 찾기」 in 더 보기 opens the same palette with the focus in its field, and Esc gives the focus back to its row',findPressed&&k3b.open&&k3b.active&&l6.more&&ROWAT('palette',l6.active),{k3b,after:{more:l6.more,active:l6.active}});
          await toToday();
          // 다시 열어 찾고 Enter: 그 방(업무 백업)이 「‹ 오늘」 줄 아래에 열린다
          await w.js(`document.querySelector(${JSON.stringify(TDGO)}).focus()`);
          await ctrlK();await poll(pal,v=>v.open&&v.active);w.win.webContents.insertText('백업');await poll(pal,v=>v.labels[0]==='업무 백업');
          await key(w,'Return');
          const k4=await poll(look,v=>v.prog==='backup');const k4p=await pal();
          check('redesign Enter in the palette runs the chosen line and opens the 업무 백업 room under the 「‹ 오늘」 bar',k4.prog==='backup'&&k4.backup&&!k4p.open&&!k4.td&&JSON.stringify(k4.sub)===JSON.stringify(['oneclick:오늘:null']),{k4,k4p});
          // 6. 640 · 960 · 1280px: 오늘(다크)과 내 가게, 더 보기에서 머리 · 줄 · 본문이 서로 겹치지 않고 넘치지 않는다
          for(const [W,Hh] of [[640,453],[960,680],[1280,800]]){
            await sizeTo(W,Hh);
            const c=await toToday();
            const lc=await layout();
            check('redesign at '+W+' 오늘 and its head (SOLIO, three places) overlap nothing and nothing spills sideways',c.td&&lc.order==='name,tabs'&&lc.inside&&lc.over.length===0&&lc.overflow===0,lc);
            await capture(w,'redesign-today-'+W);
            for(const [k,part] of [['setup','shop'],['more','morelist']]){
              const pressed=await pressReachable(w,PLACE_TAB(k));if(k==='more')await openTools(w);
              const lt=await poll(layout,v=>v.shown.includes(part)&&v.over.length===0);
              check('redesign at '+W+' '+k+' stands under the head, overlaps nothing and nothing spills sideways',pressed&&lt.shown.includes(part)&&lt.inside&&lt.over.length===0&&lt.overflow===0,{pressed,...lt});
              await capture(w,'redesign-'+k+'-'+W);
            }
          }
          await sizeTo(1440,900);
          // 7. 이 흐름에서 콘솔 오류와 바깥 요청이 없다
          check('redesign no console error and no outside request during the redesign flow',consoleErrors.length===errs0&&blockedRequests.length===blocked0,{consoleErrors:consoleErrors.slice(errs0),blocked:blockedRequests.slice(blocked0)});
          w.win.destroy();
        }
        // 4. 배정 하나(Workspace, PULSE 각각)
        // 17. 2단계 첫 조각: 구 곁의 펼침과 구독 줄 안쪽(2단계_첫조각_구현설계.md 5절). 숨은 창에는 실제 마우스가 오지 않아 그 자리의 요소에 포인터 사건을 직접 보낸다(현장 노트 시험_화면확인)
        if(only('17')&&mode==='main'){
          const w=await open();await boot(w,{subs:subsRich},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          check('17 arriving in Solio does not open the fan by itself',!(await state(w)).fan);
          await w.js(`(()=>{const st=document.querySelector('#portal-entry .orb-stage');window.__fanLog=[];new MutationObserver(()=>window.__fanLog.push([st.dataset.fan==='1',performance.now()])).observe(st,{attributes:true,attributeFilter:['data-fan']});
            window.__moreLog=[];new MutationObserver(ms=>{for(const m of ms){const t=m.target;if(t.classList&&t.classList.contains('more'))window.__moreLog.push([(t.previousElementSibling&&t.previousElementSibling.dataset.svc)||'',t.classList.contains('open'),performance.now()]);}}).observe(document.querySelector('#portal-entry [data-rows]'),{attributes:true,attributeFilter:['class'],subtree:true});
            const chain=e=>{const a=[];for(let n=e;n;n=n.parentElement)a.push(n);return a;};
            const opts=(x,y)=>({bubbles:true,cancelable:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y});
            window.__ptr=null;
            window.__mv=(x,y)=>{const t=document.elementFromPoint(x,y)||document.body,prev=window.__ptr,o=opts(x,y);
              if(prev!==t){const was=prev?chain(prev):[],now=chain(t);if(prev)prev.dispatchEvent(new PointerEvent('pointerout',{...o,relatedTarget:t}));for(const n of was)if(!now.includes(n))n.dispatchEvent(new PointerEvent('pointerleave',{...o,bubbles:false,relatedTarget:t}));t.dispatchEvent(new PointerEvent('pointerover',{...o,relatedTarget:prev}));for(const n of now.slice().reverse())if(!was.includes(n))n.dispatchEvent(new PointerEvent('pointerenter',{...o,bubbles:false,relatedTarget:prev}));window.__ptr=t;}
              t.dispatchEvent(new PointerEvent('pointermove',o));return performance.now();};
            window.__press=(x,y)=>{const a=document.elementFromPoint(x,y)||document.body,o=opts(x,y);a.dispatchEvent(new PointerEvent('pointerdown',o));
              return new Promise(r=>setTimeout(()=>{const b=document.elementFromPoint(x,y)||document.body;b.dispatchEvent(new PointerEvent('pointerup',o));let c=a;while(c&&!c.contains(b))c=c.parentElement;c=c||document.body;c.dispatchEvent(new MouseEvent('click',o));r({down:String(a.className||a.tagName),up:String(b.className||b.tagName),click:String(c.className||c.tagName)});},90));};
            return true;})()`);
          const mv=async(x,y)=>{const t=await w.js('window.__mv('+x+','+y+')');await wait(16);return t;};
          const rect=sel=>w.js('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),l:r.left,t:r.top,r:r.right,b:r.bottom};})()');
          const firstFan=(open,after)=>w.js('(()=>{const e=window.__fanLog.find(e=>e[0]==='+open+'&&e[1]>='+after+');return e?e[1]:null;})()');
          const firstMore=(svc,open,after)=>w.js('(()=>{const e=window.__moreLog.find(e=>e[0]==='+JSON.stringify(svc)+'&&e[1]==='+open+'&&e[2]>='+after+');return e?e[2]:null;})()');
          const away=[1360,860];
          const orb=await rect('#portal-entry .here-orb'),name=await rect('#portal-entry .here-name');
          const near=(x,y)=>(x>orb.l-18&&x<orb.r+18&&y>orb.t-18&&y<orb.b+18)||(x>name.l-10&&x<name.r+10&&y>name.t-10&&y<name.b+10);
          // 천천히 다가와 구 곁에 머문다: 0.15초 뒤에 펼쳐진다
          await mv(...away);await wait(400);
          let nearAt=null;for(let i=10;i>=0;i--){const x=orb.x+i*14,y=orb.y+i*14,t=await mv(x,y);if(nearAt===null&&near(x,y))nearAt=t;await wait(30);}
          await wait(700);const o1=await firstFan(true,nearAt);const slowMs=o1===null?null:Math.round(o1-nearAt);
          check('17 resting by the orb opens the fan after about 0.15 s',slowMs!==null&&slowMs>=140&&slowMs<450,{ms:slowMs,nearAt:Math.round(nearAt),log:(await w.js('window.__fanLog')).map(e=>[e[0],Math.round(e[1]-nearAt)]),orb,name});
          // 구역을 벗어나 머물면 0.4초 뒤에 접힌다
          const leftAt=await mv(...away);await wait(900);const c1=await firstFan(false,leftAt);const closeMs=c1===null?null:Math.round(c1-leftAt);
          check('17 leaving the fan area closes an unpinned fan after about 0.4 s',closeMs!==null&&closeMs>=380&&closeMs<800,{ms:closeMs});
          // 멀리서 빠르게 구로 오면 조금 더(0.26초) 기다린다
          // 먼 곳과 구 위 두 움직임은 페이지 안에서 16ms 사이로 잇는다. 시험 창과 오가는 왕복이 0.2초를 넘으면 앱은 손이 멈췄다 다시 온 것으로 보고 속도를 0으로 둔다(onRootMove)
          await wait(400);const fastAt=await w.js('(async()=>{window.__mv('+(orb.x+340)+','+(orb.y+240)+');await new Promise(r=>setTimeout(r,16));return window.__mv('+orb.x+','+orb.y+');})()');
          await wait(800);const o2=await firstFan(true,fastAt);const fastMs=o2===null?null:Math.round(o2-fastAt);
          check('17 coming fast onto the orb waits a little longer (about 0.26 s)',fastMs!==null&&fastMs>=250&&fastMs<600,{ms:fastMs});
          // 머물러 연 펼침을 누르면 고정되고, 손이 떠나도 남는다
          await click(w,'#portal-entry .here-orb');await wait(120);await mv(...away);await wait(900);
          check('17 pressing the orb pins the fan and leaving no longer closes it',(await state(w)).fan);
          await captureSizes(w,'fan');
          // 바깥을 누르면 고정한 펼침이 닫히고, 흐린 방에 있던 줄은 같이 눌리지 않는다
          const g=await rect('#portal-entry button.row[data-svc="gemini"]');
          const pressed=await w.js('window.__press('+g.x+','+g.y+')');await wait(300);
          const gRow=await w.js("(()=>{const b=document.querySelector('#portal-entry button.row[data-svc=\"gemini\"]');return {open:b.classList.contains('opened'),pin:b.classList.contains('pin')};})()");
          check('17 a press outside closes the pinned fan without pressing the dimmed row under it',!(await state(w)).fan&&!gRow.open&&!gRow.pin,{pressed,gRow});
          // 자판: 초점만으로는 펼치지 않고, 아래 화살표 · Enter · Space로 펼친다. 아래 화살표로 첫 이름에 들어가고 Esc로 닫으면 초점이 구에 남는다
          await mv(...away);await wait(500);
          await w.js("document.querySelector('#portal-entry .here-orb').focus()");await wait(500);
          check('17 focus alone on the orb does not open the fan',!(await state(w)).fan);
          await key(w,'Down');const k1=await until(w,s=>s.fan,{timeout:2000});await wait(500);
          await key(w,'Down');const inFan=await w.js("document.activeElement===document.querySelector('#portal-entry .fan-go')");
          check('17 the down arrow opens the fan and then moves into its first name',k1.ok&&inFan,{state:k1.state,inFan});
          await key(w,'Escape');const k2=await until(w,s=>!s.fan,{timeout:2000});
          const onOrb=await w.js("document.activeElement===document.querySelector('#portal-entry .here-orb')");
          check('17 Esc from inside the fan closes it and returns focus to the orb',k2.ok&&onOrb,{state:k2.state,onOrb});
          await wait(700);check('17 the fan stays closed after Esc while focus rests on the orb',!(await state(w)).fan);
          // 자판으로 구에 온 초점은 고리 없이 이름 글자를 밝혀 보인다. 이름 글자는 평소 흐린 색이라 알파가 빠지면 밝아진 것이다(PC 0.6.4 검수 GA2)
          // 숨은 시험 창은 페이지에 초점이 없어 :focus-visible이 서지 않는다. 이 확인 동안만 초점이 있는 창처럼 흉내 내고, 사람처럼 아래 화살표로 펼쳤다가 Esc로 닫아 초점을 구로 돌려받는다
          // 사이에서 던져도 흉내를 끄고 떼어, 같은 창을 쓰는 뒤 확인(Enter, Space)이 흉내가 켜진 채 돌지 않게 한다(PC 0.6.5 검수 F4)
          // 초점이 보이기 전의 이름 굵기와 폭, 꺾쇠 자리. 초점이 보이면 굵어져도 폭과 꺾쇠 자리는 그대로여야 한다(유호님 12-18 2안, PC 0.6.5 검수 F2)
          const nameGeo="(()=>{const n=document.querySelector('#portal-entry .here-name'),t=n.querySelector('[data-here-text]');return {weight:getComputedStyle(t).fontWeight,w:n.getBoundingClientRect().width,chev:n.querySelector('svg').getBoundingClientRect().left,label:t.textContent,held:t.dataset.name||''};})()";
          const rest=await w.js(nameGeo);
          const dbg=w.win.webContents.debugger;dbg.attach('1.3');
          try{await dbg.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
          // 펼침이 닫힌 뒤 큰 구가 작은 구로 돌아오는 움직임이 끝나기를 기다려 캡처에 겹친 그림이 남지 않게 한다
          await key(w,'Down');await until(w,s=>s.fan,{timeout:2000});await wait(450);await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});await wait(2400);
          const bold=await w.js(nameGeo);
          check('17 keyboard focus on the orb sets the space name in bold while the name width and the chevron stay put',rest.weight==='400'&&bold.weight==='700'&&Math.abs(bold.w-rest.w)<0.5&&Math.abs(bold.chev-rest.chev)<0.5&&bold.held===bold.label&&bold.label.length>0,{rest,bold});
          // 로비가 없는 검정 방(다크)에서 잰다는 것과, 이름 글자가 그 자리의 var(--paper) 그대로라는 것을 판정에 박는다. 같은 자리에 둔 시험 글자가
          // var(--paper)로 읽는 색과 견준다(PC 0.6.5 검수 F3)
          const lit=await w.js("(()=>{const o=document.querySelector('#portal-entry .here-orb'),n=document.querySelector('#portal-entry .here-name'),st=document.querySelector('#portal-entry .orb-stage'),c=getComputedStyle(o),p=document.createElement('i');p.style.color='var(--paper)';n.parentElement.appendChild(p);const paper=getComputedStyle(p).color;p.remove();return {onOrb:document.activeElement===o,visible:o.matches(':focus-visible'),lobby:st.dataset.lobby||'',theme:st.dataset.lobbyTheme||'',name:getComputedStyle(n).color,paper,chevron:getComputedStyle(n.querySelector('svg')).opacity,outline:c.outlineStyle,shadow:c.boxShadow};})()");
          check('17 keyboard focus resting on the orb in the black room turns the space name to paper and draws no ring around the orb',lit.onOrb&&lit.visible&&lit.lobby===''&&lit.theme==='dark'&&/^rgb\(/.test(lit.name)&&lit.name===lit.paper&&lit.chevron==='1'&&lit.outline==='none'&&lit.shadow==='none',lit);
          await capture(w,'orb-keyboard-focus');
          }finally{await dbg.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:false}).catch(()=>{});try{dbg.detach();}catch{}}
          await key(w,'Return');const k3=await until(w,s=>s.fan,{timeout:2000});await wait(450);
          await key(w,'Return');const k4=await until(w,s=>!s.fan,{timeout:2000});
          check('17 Enter on the orb opens the fan and Enter again closes it',k3.ok&&k4.ok,{open:k3.state,close:k4.state});
          await wait(450);await key(w,'Space');const k5=await until(w,s=>s.fan,{timeout:2000});await wait(450);await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});
          check('17 Space on the orb opens the fan',k5.ok,k5.state);
          // 이름 단추에서 펼치면 초점이 보이는 구로 옮겨 가고, 물러난 이름 · 오브제 줄 · 흐린 방은 Tab 차례에서 빠진다(카본 A1)
          await wait(450);await w.js("document.querySelector('#portal-entry .here-name').focus()");await key(w,'Down');const k6=await until(w,s=>s.fan,{timeout:2000});await wait(450);
          const back=await w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s);return {onOrb:document.activeElement===q('.here-orb'),name:q('.here-name').inert,room:q('[data-room=solio]').inert,fan:q('.fan').inert};})()");
          await key(w,'Tab');const tabbed=await w.js("document.activeElement===document.querySelector('#portal-entry .fan-go')");
          check('17 opening from the name moves focus to the orb, and Tab goes into the fan past the hidden name and the dimmed room',k6.ok&&back.onOrb&&back.name&&back.room&&!back.fan&&tabbed,{...back,tabbed});
          await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});
          check('17 closing the fan gives the name and the room back to the Tab order',await w.js("!document.querySelector('#portal-entry .here-name').inert&&!document.querySelector('#portal-entry [data-room=solio]').inert"));
          await w.js('document.activeElement&&document.activeElement.blur&&document.activeElement.blur()');
          // 구독 줄: 마우스를 올려 머물러도 열리지 않고(12-02 유호님), 누를 때만 열린다
          // 「다음 일」 카드가 방을 덮고 있으면 손이 줄에 닿지 않아 아래 검사가 거저 통과한다. 구독 방을 앞에 세우고 줄이 손 밑에 있는지부터 본다(Fable F5)
          const onSubs=await toSubs(w),rowHit=await underPointer(w,'#portal-entry button.row[data-svc="claude"]');
          check('17 the subscription room stands in front and the Claude row is really under the pointer',onSubs&&rowHit,{onSubs,rowHit});
          await wait(500);const r1=await rect('#portal-entry button.row[data-svc="claude"]');
          await mv(r1.x,r1.y);await wait(500);
          const ptrOn=await w.js("!!window.__ptr&&document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').contains(window.__ptr)");
          const restOpen=await w.js("document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling.classList.contains('open')");
          check('17 resting on a subscription row does not open its inside',rowHit&&ptrOn&&!restOpen,{rowHit,ptrOn,restOpen});
          await click(w,'#portal-entry button.row[data-svc="claude"]');await wait(300);
          const inside=await w.js("(()=>{const m=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling;return {open:m.classList.contains('open'),inert:m.inert,accounts:m.querySelectorAll('.row.sub').length,fix:[...m.querySelectorAll('.more-fix')].map(p=>p.textContent).join(' '),week:!!m.querySelector('.week'),manage:m.querySelectorAll('[data-orb-act=connect]').length,say:(m.querySelector('.more-say')||{}).textContent||''};})()");
          check('17 the Claude inside shows every account, the accounts to fix first, the last seven days and 「계정 관리」',inside.open&&!inside.inert&&inside.accounts>=3&&/home 계정은 다시 로그인해야 합니다/.test(inside.fix)&&/lab 계정은/.test(inside.fix)&&inside.week&&inside.manage===1&&inside.say.length>0,inside);
          // 줄을 누르면 고정되어 손이 떠나도 남는다. 다시 읽어 장면이 새로 그려져도 펼침의 단추와 고정한 줄은 그대로다
          await mv(...away);await wait(800);
          const pinned=await w.js("(()=>{const b=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]');return b.classList.contains('pin')&&b.nextElementSibling.classList.contains('open');})()");
          check('17 pressing a row pins its inside and leaving does not close it',pinned);
          await captureSizes(w,'subs-inside');
          // 새 자료로 안쪽이 다시 지어져도 「계정 관리」에 있던 초점은 그 단추에 남는다(카본 A4). 1분마다 오는 장면처럼 구독 자료를 바꿔 보낸다
          const withUsed=used=>({...subsRich,seq:used,rows:subsRich.rows.map(r=>r.id==='r-claude'?{...r,live:{...r.live,weekly:{...r.live.weekly,usedPercent:used}}}:r)});
          await w.js("document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling.querySelector('[data-orb-act=connect]').focus()");
          await w.js('window.__orbFixture.setSubs('+JSON.stringify(withUsed(38))+')');await wait(900);
          const held=await w.js("(()=>{const m=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling,a=document.activeElement;return {onManage:!!a&&a.dataset.orbAct==='connect'&&m.contains(a),val:(m.querySelector('.row.sub .val')||{}).textContent||''};})()");
          check('17 a redraw that rebuilds the inside keeps focus on 「계정 관리」',held.onManage&&/62%/.test(held.val),held);
          await w.js('document.activeElement&&document.activeElement.blur&&document.activeElement.blur()');
          // 다가가 머물러 연 펼침은 방에 있던 자판 초점을 구로 옮겼다가, 닫힐 때 그 자리로 돌려놓는다(대체 검수 F5)
          await mv(...away);await wait(300);await w.js("document.querySelector('#portal-entry button.row[data-svc=\"gemini\"]').focus()");
          for(let i=10;i>=0;i--){await mv(orb.x+i*14,orb.y+i*14);await wait(30);}await until(w,s=>s.fan,{timeout:2000});await wait(300);
          const moved=await w.js("document.activeElement===document.querySelector('#portal-entry .here-orb')");
          await mv(...away);await until(w,s=>!s.fan,{timeout:2000});await wait(200);
          const backTo=await w.js("document.activeElement===document.querySelector('#portal-entry button.row[data-svc=\"gemini\"]')");
          check('17 a fan opened by resting gives keyboard focus back to the row when it closes',moved&&backTo,{moved,backTo});
          await w.js('document.activeElement&&document.activeElement.blur&&document.activeElement.blur()');await wait(300);
          // 펼침이 열린 채로 다시 그려져도 펼침의 단추와 고정한 줄은 그대로다(펼친 동안 방은 inert라 자료를 바꿔 보내 다시 그린다)
          await click(w,'#portal-entry .here-orb');await until(w,s=>s.fan);await wait(500);
          await w.js("window.__fanNode=document.querySelector('#portal-entry .fan-go');window.__rowNode=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]');true");
          await w.js('window.__orbFixture.setSubs('+JSON.stringify(withUsed(40))+')');await wait(900);
          const kept=await w.js("(()=>{const b=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]');return {fan:document.querySelector('#portal-entry .fan-go')===window.__fanNode,row:b===window.__rowNode,pin:b.classList.contains('pin'),open:document.querySelector('#portal-entry .orb-stage').dataset.fan==='1',val:(b.querySelector('.val')||{}).textContent||''};})()");
          check('17 a redraw keeps the open fan, its buttons and the pinned row as they were',/60%/.test(kept.val)&&kept.fan&&kept.row&&kept.pin&&kept.open,kept);
          // 150%로 확대한 가장 작은 창(640×453)에서 솔리오 방이 위 84px에서 아래 24px 자리까지 실제로 내려온다(다시 검수 FA1: 선언만 보던 CSS 시험이 놓쳤다)
          await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});w.win.setContentSize(640,453);await wait(500);
          // 12-13 메뉴 정리 1단계부터 머리에는 젤리 탭 둘째 줄이 없다. 구독과 정산 방은 「‹ 오늘」 줄과 그 아래 AI 도구 연결 상태 줄(좁은 창에서는 두 줄로 는다, solio-workflow-map.css data-rtbar)
          // 바로 아래에서 시작해 어느 것과도 겹치지 않는다
          const roomBox=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio]').getBoundingClientRect(),g=document.querySelector('#portal-entry [data-orb-seg]'),gb=g&&!g.hidden?g.getBoundingClientRect():null;return {top:Math.round(r.top),bottom:Math.round(r.bottom),h:innerHeight,segBottom:gb?Math.round(gb.bottom):null,bar:(()=>{const u=document.querySelector('#portal-entry [data-office-subnav]');return u&&!u.hidden&&u.getClientRects().length?Math.round(u.getBoundingClientRect().bottom):null;})(),cssTop:getComputedStyle(document.querySelector('#portal-entry [data-room=solio]')).top,stage:Object.keys(document.querySelector('#portal-entry .orb-stage').dataset).join(','),rt:(()=>{const b=document.querySelector('#portal-entry [data-runtime-bar=subs]');return b&&!b.hidden&&b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden'?Math.round(b.getBoundingClientRect().bottom):null;})()};})()");
          roomBox.under=Math.max(roomBox.bar||0,roomBox.rt||0);
          check('17 at 640×453 the Solio room starts right under the 「‹ 오늘」 bar and the AI tool status line, and reaches down to the window bottom',roomBox.segBottom===null&&roomBox.bar!==null&&roomBox.top>=roomBox.under&&roomBox.top-roomBox.under<=12&&Math.abs(roomBox.h-roomBox.bottom)<=2,roomBox);
          w.win.setContentSize(1440,900);await wait(300);
          w.win.destroy();
          // 구독이 없는 계정의 방도 다섯 크기로 찍는다
          const w2=await open();await boot(w2,{subs:subsNone},{restore:signedIn('none')});
          await until(w2,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          await captureSizes(w2,'subs-none');
          w2.win.destroy();
        }
        // 18. 2단계 둘째 조각 첫 묶음: 구독 방의 「요금」 줄과 계정 관리 방(2단계_둘째조각_구현설계.md 12.2절의 1 · 3 · 4 · 5 · 7 · 8 · 9 · 13 · 16).
        //     숨은 창에는 실제 마우스가 오지 않아 요소에 포인터 사건을 직접 보낸다(17번 묶음의 __mv와 같다)
        if(only('18')&&mode==='main'){
          const subsManage={...subsRich,seq:2,platform:'win32',login:null,
            rows:[...subsRich.rows.map(r=>({...r,folder:true,...(r.id==='r-gemini-away'?{price:20,currency:'USD',billDay:9}:{})})),{id:'m-suno',source:'manual',label:'Suno',kind:'credit',price:10,currency:'USD',billDay:5}],
            tools:{claude:{installed:true,version:'2.1.3'},gpt:{installed:false},gemini:{installed:true,version:'1.3'},higgsfield:{installed:false,npm:false},typecast:{installed:true,api:true}}};
          const w=await open();await boot(w,{subs:subsManage},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          await w.js(`(()=>{const chain=e=>{const a=[];for(let n=e;n;n=n.parentElement)a.push(n);return a;};
            const opts=(x,y)=>({bubbles:true,cancelable:true,composed:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y});
            window.__ptr=null;
            window.__mv=(x,y)=>{const t=document.elementFromPoint(x,y)||document.body,prev=window.__ptr,o=opts(x,y);
              if(prev!==t){const was=prev?chain(prev):[],now=chain(t);if(prev)prev.dispatchEvent(new PointerEvent('pointerout',{...o,relatedTarget:t}));for(const n of was)if(!now.includes(n))n.dispatchEvent(new PointerEvent('pointerleave',{...o,bubbles:false,relatedTarget:t}));t.dispatchEvent(new PointerEvent('pointerover',{...o,relatedTarget:prev}));for(const n of now.slice().reverse())if(!was.includes(n))n.dispatchEvent(new PointerEvent('pointerenter',{...o,bubbles:false,relatedTarget:prev}));window.__ptr=t;}
              t.dispatchEvent(new PointerEvent('pointermove',o));return true;};
            const M='#portal-entry [data-room=manage] ';
            window.__q=(key,sel)=>{const b=[...document.querySelectorAll(M+'button.row[data-key]')].find(x=>x.dataset.key===key);return sel?(b?b.nextElementSibling.querySelector(sel):null):b;};
            window.__act=(key,act,arg)=>{const b=window.__q(key);if(!b)return null;return [...b.nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct===act&&(arg===undefined||x.dataset.roomArg===arg))||null;};
            window.__row=key=>{const b=window.__q(key);if(!b)return null;const m=b.nextElementSibling;return {opened:b.classList.contains('opened'),pin:b.classList.contains('pin'),now:b.classList.contains('now'),gap:b.classList.contains('gap'),inert:m.inert,live:(m.querySelector('[role=status]')||{}).textContent||'',mid:(b.querySelector('.mid')||{}).textContent||''};};
            window.__type=(key,field,value)=>{const i=[...window.__q(key).nextElementSibling.querySelectorAll('input[data-f]')].find(x=>x.dataset.f===field);if(!i)return false;i.focus();i.value=value;i.dispatchEvent(new Event('input',{bubbles:true}));return true;};
            return true;})()`);
          const mv=async(x,y)=>{await w.js('window.__mv('+x+','+y+')');await wait(16);};
          const away=[1380,880];
          const rect=sel=>w.js('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()');
          const row=key=>w.js('window.__row('+JSON.stringify(key)+')');
          // 사람처럼 단추에 초점을 먼저 둔 뒤 누른다(누르면 초점이 단추로 간다)
          const act=(key,a,arg)=>w.js('(()=>{const b=window.__act('+JSON.stringify(key)+','+JSON.stringify(a)+(arg===undefined?'':','+JSON.stringify(arg))+');if(!b)return false;b.focus();b.click();return true;})()');
          const actText=(key,a)=>w.js('(window.__act('+JSON.stringify(key)+','+JSON.stringify(a)+')||{}).textContent||""');
          const saves=async()=>(await calls(w)).filter(c=>c.startsWith('subs-save:'));
          // 1. 요금 줄: 구독 줄 아래에 틈을 두고 서고, 이 PC에 없는 계정의 넣은 요금도 합에 든다(설계 검토 D13)
          const cost=await w.js("(()=>{const b=document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]');return b?{gap:b.classList.contains('gap'),mid:b.querySelector('.mid').textContent,when:b.querySelector('.when').textContent,next:b.nextElementSibling.nextElementSibling?.dataset?.key||null,label:b.getAttribute('aria-label')}:null;})()");
          check('18-1 the 「요금」 line stands under the subscription rows with a gap as the last line, and counts the account not on this PC',!!cost&&cost.gap&&cost.next===null&&/^한 달 약 /.test(cost.mid)&&/이 PC에 없는 계정 포함/.test(cost.mid)&&/^다음 결제 /.test(cost.when),cost);
          // 맨 위 문장이 세 줄이 되면 요금 줄이 900px 창 아래에 걸린다. 사람처럼 방을 내려 그 줄이 보이게 한 뒤 손을 올린다
          // 「다음 일」 카드가 방을 덮으면 줄을 눌러도 사람이 누른 것이 아니다. 구독 방을 앞에 세우고 요금 줄이 손 밑에 있는지 본 뒤 누른다(Fable F5)
          const onSubs1=await toSubs(w);await wait(200);const costAt=await pointerAt(w,'#portal-entry [data-rows] button.row[data-key=cost]'),costHit=costAt.ok;
          check('18-1 the subscription room stands in front and the 「요금」 line is really under the pointer',onSubs1&&costHit,{onSubs1,costHit,costAt});
          await w.js("document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]').scrollIntoView({block:'center'})");await wait(200);
          await click(w,'#portal-entry [data-rows] button.row[data-key=cost]');await wait(500);
          const costOpen=await w.js("(()=>{const b=document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]'),m=b.nextElementSibling;return {opened:b.classList.contains('opened'),say:(m.querySelector('.more-say')||{}).textContent||'',bills:m.querySelectorAll('.row.sub').length,rate:!!m.querySelector('input[data-f=usdKrw]'),manage:!!m.querySelector('[data-orb-act=connect]')};})()");
          check('18-1 pressing the 「요금」 line opens its bills, the dollar rate and 「계정 관리」',costOpen.opened&&/^한 달에 약 .+원을 냅니다\./.test(costOpen.say)&&costOpen.bills>=3&&costOpen.rate&&costOpen.manage,costOpen);
          await w.js("(()=>{const m=document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]').nextElementSibling,i=m.querySelector('input[data-f=usdKrw]');i.focus();i.value='1500';i.dispatchEvent(new Event('input',{bubbles:true}));[...m.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='rate-save').click();return true;})()");await wait(400);
          const rateSaved=(await saves()).some(c=>c.includes('"usdKrw":1500'));
          const costLive=await w.js("(document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]').nextElementSibling.querySelector('[role=status]')||{}).textContent||''");
          check('18-1 saving the dollar rate writes settings.usdKrw and says so in the line',rateSaved&&costLive==='저장했습니다.',{rateSaved,costLive});
          // 칸에 초점이 남아 있어도 저장한 값이 돌아오면 안쪽 문장이 새 합계로 바뀌고, 초점은 그 칸에 남는다
          const afterRate=await w.js("(()=>{const b=document.querySelector('#portal-entry [data-rows] button.row[data-key=cost]'),m=b.nextElementSibling,n=s=>(/약 ([0-9,]+)원/.exec(s)||[])[1]||'';return {mid:n(b.querySelector('.mid').textContent),say:n((m.querySelector('.more-say')||{}).textContent||''),focus:document.activeElement?.dataset?.f||''};})()");
          check('18-1 after the rate is saved the sentence inside shows the same total as the line, and focus stays in the field',!!afterRate.mid&&afterRate.mid===afterRate.say&&afterRate.focus==='usdKrw',afterRate);
          await mv(...away);await wait(300);
          // 위에서 눌러 고정한 요금 줄을 그대로 두고 다섯 크기를 찍는다. 크기를 바꾼 뒤에는 그 줄이 방 안에 보이게 둔다
          const costSel='#portal-entry [data-rows] button.row[data-key=cost]';
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js(`document.querySelector(${JSON.stringify(costSel)}).scrollIntoView({block:'start'})`);await wait(150);await capture(w,`cost-open-${W}`);}
          w.win.setContentSize(1440,900);await wait(300);await click(w,costSel);await wait(300);
          // 3. 구독 줄 안쪽 「계정 관리」 → 계정 관리 방. 손볼 계정(다시 로그인)이 있으면 그 줄을 연 채로 연다
          await w.js("document.activeElement&&document.activeElement.blur&&document.activeElement.blur()");
          await click(w,'#portal-entry button.row[data-svc="claude"]');await wait(400);
          await w.js("document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling.querySelector('[data-orb-act=connect]').focus()");
          await w.js("document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling.querySelector('[data-orb-act=connect]').click()");await wait(700);
          const opened=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]');return {shown:!r.hidden,say:r.querySelector('[data-aside-text]').textContent,then:r.querySelector('[data-aside-then]').textContent,onSay:document.activeElement===r.querySelector('[data-aside-say]'),solioHidden:document.querySelector('#portal-entry [data-room=solio]').hidden,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent};})()");
          const fix=await row('a:r-claude-2');
          // Gemini 계정 둘은 11-26부터 다시 사용량을 읽는다(결정 11-26). 맨 위 문장이 다른 계정과 함께 세고, 그 줄이 「사용량 조회 꺼짐」이라고 쓰지 않는다
          const gem=[await row('a:r-gemini'),await row('a:r-gemini-away')].map(r=>r?.mid||'');
          check('18-3 the inside 「계정 관리」 opens the room on the account to fix, with focus on the first sentence',opened.shown&&opened.solioHidden&&opened.onSay&&opened.say==='연결한 계정은 일곱이고, 직접 넣은 구독은 하나입니다.'&&gem.every(m=>m&&m!=='사용량 조회 꺼짐')&&/다시 로그인해야 합니다\.$/.test(opened.then)&&opened.heading==='계정 관리'&&fix?.opened&&fix.pin&&fix.now,{opened,fix,gem});
          // 12-03 유호님 「"다시 로그인해야합니다" 이런것들은 색을 주황색으로」: 손볼 줄의 상태 글과 칸 머리 문장이 주황이다
          const fixColor=await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=manage] button.row[data-key=\"a:r-claude-2\"]'),m=b.nextElementSibling,say=m.querySelector('.more-say');return {cls:b.classList.contains('fix'),mid:getComputedStyle(b.querySelector('.mid')).color,sayFix:say.classList.contains('fix'),say:getComputedStyle(say).color,okMid:getComputedStyle(document.querySelector('#portal-entry [data-room=manage] button.row[data-key=\"a:r-gpt\"] .mid')).color};})()");
          check('18-3 an account to log in again shows its state and the first sentence inside in orange, and other rows stay paper (12-03)',fixColor.cls&&fixColor.mid==='rgb(255, 159, 67)'&&fixColor.sayFix&&fixColor.say==='rgb(255, 159, 67)'&&fixColor.okMid!=='rgb(255, 159, 67)',fixColor);
          await captureSizes(w,'manage-fix');
          // 13. Esc 차례: 열린 줄을 먼저 접고, 그다음 방을 닫고, 초점은 방을 연 자리로 간다
          await key(w,'Escape');await wait(200);
          const e1=await w.js("(()=>({manage:!document.querySelector('#portal-entry [data-room=manage]').hidden,open:document.querySelectorAll('#portal-entry [data-room=manage] .more.open').length}))()");
          await key(w,'Escape');await wait(300);
          const e2=await w.js("(()=>{const c=document.querySelector('#portal-entry button.row[data-svc=\"claude\"]').nextElementSibling.querySelector('[data-orb-act=connect]');return {manage:!document.querySelector('#portal-entry [data-room=manage]').hidden,solio:!document.querySelector('#portal-entry [data-room=solio]').hidden,back:document.activeElement===c};})()");
          check('18-13 Esc folds the open row first, then closes the room and gives focus back to the button that opened it',e1.manage&&e1.open===0&&!e2.manage&&e2.solio&&e2.back,{e1,e2});
          await click(w,'[data-orb-act="subs-manage"]');await wait(600);
          // 다가가서 머물면 열리고(0.12초), 줄 묶음을 벗어나 머물면 고정하지 않은 줄이 접힌다(0.4초)
          await key(w,'Escape');await wait(150);
          // 맨 위 문장이 두 줄이 되면 이 줄이 900px 창에서 방 아래에 걸린다. 사람처럼 방을 내려 그 줄이 보이게 한 뒤 손을 올리고, 손이 정말 그 줄 위에 있는지도 본다
          const GPT='#portal-entry [data-room=manage] button.row[data-key="a:r-gpt"]';
          await w.js(`document.querySelector(${JSON.stringify(GPT)}).scrollIntoView({block:'center'})`);await wait(200);
          const g1=await rect(GPT);const onRow=await w.js(`document.elementFromPoint(${g1.x},${g1.y})?.closest('button.row')?.dataset.key||null`);await mv(g1.x,g1.y);await wait(450);
          const hover=await row('a:r-gpt');await mv(...away);await wait(900);
          check('18 a row stays closed when the pointer only rests on it (12-02)',onRow==='a:r-gpt'&&!hover.opened,{onRow,hover});
          // 8. 지우기 두 번: 더블클릭 한 번으로는 지워지지 않고, 0.6초 뒤의 두 번째 누름에 지운다
          await click(w,'#portal-entry [data-room=manage] button.row[data-key="a:r-gpt"]');await wait(300);
          await w.js("(()=>{const b=window.__act('a:r-gpt','remove');b.click();b.click();return true;})()");await wait(200);
          const armed=await w.js("(()=>{const b=window.__act('a:r-gpt','remove'),live=document.getElementById(b?.getAttribute('aria-describedby')||'');return {text:b?.textContent||'',warn:!!b&&b.classList.contains('warn'),live:live?.textContent||'',role:live?.getAttribute('role')||''};})()");
          const gone1=(await saves()).some(c=>c.includes('"remove":"r-gpt"'));
          check('18-8 one double click asks only: the button now says 「한 번 더 누르면 지웁니다」 and its status line says what goes',armed.text==='한 번 더 누르면 지웁니다'&&armed.warn&&/되돌릴 수 없습니다|그대로 둡니다/.test(armed.live)&&armed.role==='status'&&!gone1,{armed,gone1});
          await w.js("window.__act('a:r-gpt','remove')?.scrollIntoView({block:'center'})");await wait(150);await capture(w,'manage-remove-ask');
          await wait(700);await act('a:r-gpt','remove');await wait(500);
          const gone2=(await saves()).some(c=>c.includes('"remove":"r-gpt"'));
          const foot=await text(w,'#portal-entry [data-room=manage] [data-aside-foot]');
          check('18-8 a second press after 0.6 s removes the account line',gone2&&!(await row('a:r-gpt'))&&/줄을 지웠습니다\.$/.test(foot),{gone2,foot});
          // 10초가 지나면 물음을 거둔다
          await click(w,'#portal-entry [data-room=manage] button.row[data-key="a:r-gemini"]');await wait(300);
          await act('a:r-gemini','remove');await wait(150);const ask1=await actText('a:r-gemini','remove');
          await wait(10400);const ask2=await actText('a:r-gemini','remove');
          check('18-8 the question goes away by itself after 10 s',ask1==='한 번 더 누르면 지웁니다'&&ask2==='지우기',{ask1,ask2});
          // 손이 그 줄의 안쪽을 떠나면 거둔다
          await act('a:r-gemini','remove');await wait(150);
          const rb=await w.js("(()=>{const r=window.__act('a:r-gemini','remove').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()");
          await mv(rb.x,rb.y);await wait(80);await mv(...away);await wait(300);
          const ask3=await actText('a:r-gemini','remove');
          // 초점이 그 줄의 안쪽을 떠나도 거둔다
          await act('a:r-gemini','remove');await wait(150);
          // 숨은 창에는 초점 사건이 오지 않아(16번 묶음과 같다) 초점을 옮긴 뒤 focusout을 직접 보낸다
          await w.js("(()=>{const b=window.__act('a:r-gemini','remove'),r=window.__q('a:r-gemini');b.focus();r.focus();b.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:r}));return true;})()");await wait(300);
          const ask4=await actText('a:r-gemini','remove');
          check('18-8 the question also goes away when the pointer or the keyboard focus leaves the inside',ask3==='지우기'&&ask4==='지우기',{ask3,ask4});
          // 1분 장면(새 구독 자료)이 와도 물음은 남는다
          await act('a:r-gemini','remove');await wait(150);
          await w.js('window.__orbFixture.setSubs('+JSON.stringify({...(await w.js('window.__orbFixture.subs()')),seq:900})+')');await wait(400);
          const ask5=await actText('a:r-gemini','remove');
          check('18-8 a fresh scene keeps the question',ask5==='한 번 더 누르면 지웁니다',{ask5});
          await w.js("window.__q('a:r-gemini').click()");await wait(300);
          // 줄 끝 「지우기」(설계 검토 solio-subs-fix-20261203 · 결제일 사슬 r1 GA1): 칸이 닫힌 채 물어도 그 줄 바로 아래 경고 줄이 보이고,
          // 단추는 같은 글과 이름이다. 초점이 떠나면 거두고, 칸이 열린 줄에서는 칸에 덮인 줄 끝 지우기를 내리며, 390px에서도 창 안에 있다
          {
            const RD='#portal-entry [data-room=manage] .row-del[data-row-key="a:r-gemini"]',Q=JSON.stringify(RD);
            await w.js("(()=>{document.querySelectorAll('#portal-entry [data-room=manage] .rows > .more.open').forEach(m=>m.previousElementSibling.click());return true;})()");await wait(300);
            await w.js(`document.querySelector(${Q}).scrollIntoView({block:'center'})`);await wait(150);
            await w.js(`document.querySelector(${Q}).click()`);await wait(250);
            const rd1=await w.js(`(()=>{const d=document.querySelector(${Q}),l=document.getElementById(d.getAttribute('aria-describedby')||''),r=l?.getBoundingClientRect();return {text:d.textContent,label:d.getAttribute('aria-label'),warn:d.classList.contains('warn'),line:l?.textContent||'',role:l?.getAttribute('role')||'',shown:!!r&&r.height>0&&getComputedStyle(l).visibility==='visible',open:document.querySelectorAll('#portal-entry [data-room=manage] .more.open').length};})()`);
            check('18-8b the row-end 지우기 asks with the panel closed: same words and name, and the line under it says what goes',rd1.text==='지우기'&&/ 지우기$/.test(rd1.label)&&rd1.warn&&/(되돌릴 수 없습니다|그대로 둡니다)\. 한 번 더 누르면 지웁니다\.$/.test(rd1.line)&&rd1.role==='status'&&rd1.shown&&rd1.open===0,rd1);
            await w.js(`document.querySelector(${Q}).scrollIntoView({block:'center'})`);await wait(150);await capture(w,'manage-row-del-ask');
            await w.js(`(()=>{const d=document.querySelector(${Q}),r=window.__q('a:r-gemini');d.focus();r.focus();d.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:r}));return true;})()`);
            // 거두기는 한 박자 뒤 두 번(화면 → 방) 이어진다. 바쁜 PC에서 정한 0.3초가 모자라 나왔다 말았다 했다(12-06). 거둬질 때까지 기다린다(많아야 6초)
            const rd2=await poll(()=>w.js(`(()=>{const d=document.querySelector(${Q}),a=document.activeElement,r=window.__q('a:r-gemini');return {warn:d.classList.contains('warn'),line:document.getElementById(d.getAttribute('aria-describedby')).textContent,onRow:a===r,active:(a?.tagName||'')+'.'+String(a?.className||'').slice(0,40),rowInert:!!r?.closest('[inert]'),rowHidden:!!r?.closest('[hidden]')};})()`),v=>!v.warn);
            check('18-8b the question goes away when the keyboard focus leaves the row-end 지우기',!rd2.warn&&rd2.line===''&&!(await saves()).some(c=>c.includes('"remove":"r-gemini"')),rd2);
            // 빨리 두 번 누름(0.6초 안): 두 번째 누름이 다른 칸을 접는 길에서 방금 한 물음을 거두지 않고, 지우지도 않는다(Fable F3)
            await w.js(`(()=>{const d=document.querySelector(${Q});d.focus();d.click();return true;})()`);await wait(120);
            await w.js(`(()=>{const d=document.querySelector(${Q});d.click();d.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));return true;})()`);await wait(500);
            const rd2b=await w.js(`(()=>{const d=document.querySelector(${Q});return {warn:d.classList.contains('warn'),line:document.getElementById(d.getAttribute('aria-describedby')).textContent};})()`);
            check('18-8b a quick double press on the row-end 지우기 keeps the question and removes nothing',rd2b.warn&&/한 번 더 누르면 지웁니다\.$/.test(rd2b.line)&&!(await saves()).some(c=>c.includes('"remove":"r-gemini"')),rd2b);
            // 물음을 거두어 다음 검사를 처음 상태에서 시작한다
            await w.js(`(()=>{const d=document.querySelector(${Q}),r=window.__q('a:r-gemini');r.focus();d.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:r}));return true;})()`);await wait(300);
            await w.js("window.__q('a:r-gemini').click()");await wait(300);
            const rd3=await w.js(`getComputedStyle(document.querySelector(${Q})).visibility`);
            check('18-8b an open panel hides the row-end 지우기 it covers',rd3==='hidden',{rd3});
            await w.js("window.__q('a:r-gemini').click()");await wait(300);
            w.win.setContentSize(390,844);await wait(400);
            const rd4=await w.js(`(()=>{const r=document.querySelector(${Q}).getBoundingClientRect();return {left:Math.round(r.left),right:Math.round(r.right),width:innerWidth};})()`);
            w.win.setContentSize(1440,900);await wait(300);
            check('18-8b at 390 px the row-end 지우기 stays inside the window',rd4.right>0&&rd4.right<=rd4.width&&rd4.left>=0,rd4);
          }
          // 요금과 결제일: 칸에 쓰던 글은 새 장면에 지워지지 않고, 틀린 결제일은 그 줄에서 알린다
          await click(w,'#portal-entry [data-room=manage] button.row[data-key="a:r-claude"]');await wait(300);
          await act('a:r-claude','grp','cost');await wait(300);
          const grpFocus=await w.js("(()=>{const a=document.activeElement;return {field:a?.dataset?.f||null,grp:!!a?.closest?.('[data-grp=cost]')};})()");
          await w.js("window.__type('a:r-claude','price','300000')");
          const cur=await w.js('window.__orbFixture.subs()');
          await w.js('window.__orbFixture.setSubs('+JSON.stringify({...cur,seq:901,rows:cur.rows.map(r=>r.id==='r-claude'?{...r,live:{...r.live,weekly:{...r.live.weekly,usedPercent:44}}}:r)})+')');await wait(400);
          const typed=await w.js("(()=>{const i=window.__q('a:r-claude','input[data-f=price]');return {value:i?.value,focused:document.activeElement===i,say:(window.__q('a:r-claude','.more-say')||{}).textContent||''};})()");
          check('18 a field being typed in keeps its text and focus when a new scene arrives',grpFocus.grp&&grpFocus.field==='price'&&typed.value==='300000'&&typed.focused,{grpFocus,typed});
          await captureSizes(w,'manage-cost-edit');
          await key(w,'Escape');await wait(300);
          const afterEsc=await w.js("(()=>{const i=window.__q('a:r-claude','input[data-f=price]');return {value:i?.value,open:window.__q('a:r-claude').classList.contains('opened'),onRow:document.activeElement===window.__q('a:r-claude'),say:(window.__q('a:r-claude','.more-say')||{}).textContent||''};})()");
          check('18-13 Esc in a field folds the row and keeps the written text, and the new scene is drawn once focus leaves',afterEsc.value==='300000'&&!afterEsc.open&&afterEsc.onRow&&/56% 남았습니다/.test(afterEsc.say)&&!/56%/.test(typed.say),{afterEsc,before:typed.say});
          await w.js("window.__q('a:r-claude').click()");await wait(300);
          await w.js("window.__type('a:r-claude','billDay','40')");await act('a:r-claude','save-cost');await wait(300);
          const badDay=(await row('a:r-claude')).live;
          await w.js("window.__type('a:r-claude','billDay','7')");await act('a:r-claude','save-cost');await wait(500);
          const savedCost=(await saves()).find(c=>c.includes('"id":"r-claude"')&&c.includes('"billDay":7'))||'';
          const afterSave=await w.js("(()=>{const g=window.__q('a:r-claude','[data-grp=cost]'),a=document.activeElement;return {grpHidden:!!g&&g.hidden,live:(window.__q('a:r-claude','[role=status]')||{}).textContent||'',focusOn:a?.dataset?.roomAct+':'+(a?.dataset?.roomArg||''),opened:window.__q('a:r-claude').classList.contains('opened')};})()");
          check('18-7 a wrong billing day is refused in the line, and a right one saves, folds the group and leaves focus on 「요금과 결제일」',badDay==='결제일은 1부터 31 사이로 넣어 주세요.'&&savedCost.includes('"price":300000')&&afterSave.grpHidden&&afterSave.live==='저장했습니다.'&&afterSave.focusOn==='grp:cost'&&afterSave.opened,{badDay,savedCost,afterSave});
          // 5. 계정 더하기: 설치 안 됨 → 설치 창 열기 → 다시 확인 단추. 640×453에서도 지금 누를 단추가 방 안에 보인다
          await w.js("window.__q('add').click()");await wait(300);
          await w.js("[...window.__q('add').nextElementSibling.querySelectorAll('[data-pv]')].find(b=>b.dataset.pv==='gpt').click()");await wait(300);
          const inst=await actText('add','install'),recheck0=await actText('add','recheck-tools');
          await act('add','install','gpt');await wait(400);
          const instCalled=(await calls(w)).includes('subs-install:gpt');
          const recheck=await actText('add','recheck-tools');
          check('18-5 adding Codex that is not installed offers 「설치 창 열기」 and 「다시 확인」 (for a hand install too), then 「다시 확인」 alone',inst==='설치 창 열기'&&recheck0==='다시 확인'&&instCalled&&recheck==='다시 확인'&&!(await actText('add','install')),{inst,recheck0,instCalled,recheck});
          await capture(w,'manage-add-install');
          w.win.setContentSize(640,453);await wait(500);
          await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]');r.scrollTop=0;return true;})()");await wait(100);
          await act('add','recheck-tools','gpt');await wait(900);
          const vis640=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]').getBoundingClientRect(),b=window.__act('add','recheck-tools')?.getBoundingClientRect();return b?{room:[Math.round(r.top),Math.round(r.bottom)],btn:[Math.round(b.top),Math.round(b.bottom)],inside:b.top>=r.top-1&&b.bottom<=r.bottom+1}:null;})()");
          check('18-5 at 640×453 the button to press now sits inside the room after pressing it',!!vis640&&vis640.inside,vis640);
          await capture(w,'manage-add-640');
          w.win.setContentSize(1440,900);await wait(400);
          // Claude: 설치됨 → 연결할 이메일과 새 계정 연결 → 코드 → 연결 → 끝나면 더하기 줄이 접힌다
          await w.js("[...window.__q('add').nextElementSibling.querySelectorAll('[data-pv]')].find(b=>b.dataset.pv==='claude').click()");await wait(300);
          await w.js("window.__type('add','email','qa@example.com')");await act('add','login','claude');await wait(300);
          const loginCalled=(await calls(w)).includes('subs-login:claude:qa@example.com');
          await w.js('window.__orbFixture.setLogin('+JSON.stringify({id:'l-qa',service:'claude',stage:'browser',url:'https://claude.ai/qa-login',needsCode:true,message:''})+')');await wait(400);
          const codeStep=await w.js("({field:!!window.__q('add','input[data-f=code]'),console:!!window.__act('add','console-login')})");
          await w.js("window.__type('add','code','short')");await act('add','code');await wait(250);
          const shortCode=(await row('add')).live;
          await w.js("window.__type('add','code','QACODE1234')");await act('add','code');await wait(300);
          const codeSent=(await calls(w)).includes('subs-code:l-qa');
          await capture(w,'manage-add-code');
          await w.js('window.__orbFixture.setLogin('+JSON.stringify({id:'l-qa',service:'claude',stage:'done',url:null,needsCode:false,message:'qa@example.com 계정을 연결했어요.'})+')');await wait(500);
          const done=await w.js("(()=>({opened:window.__q('add').classList.contains('opened'),foot:document.querySelector('#portal-entry [data-room=manage] [data-aside-foot]').textContent}))()");
          check('18-5 Claude: e-mail, browser code, a short code refused, the code sent, and the add line folds when it is done',loginCalled&&codeStep.field&&codeStep.console&&shortCode==='코드를 끝까지 붙여 넣어 주세요.'&&codeSent&&!done.opened&&/Claude 새 계정 줄을 더했습니다\./.test(done.foot),{loginCalled,codeStep,shortCode,codeSent,done});
          // Typecast 연결이 실패하면 다시 입력할 수 있고, 성공하면 접힌 줄에도 방금 넣은 시험 키가 남지 않는다.
          await w.js("window.__q('add').click()");await wait(300);
          await w.js("[...window.__q('add').nextElementSibling.querySelectorAll('[data-pv]')].find(b=>b.dataset.pv==='typecast').click()");await wait(300);
          await w.js("window.__type('add','key','orb-qa-rejected-key')");await key(w,'Return');await wait(400);
          const retryKey=await w.js("(()=>{const i=window.__q('add','input[data-f=key]');return !!i&&i.offsetWidth>0&&i.value==='orb-qa-rejected-key';})()");
          // 실패하면 초점이 저장 단추에 남지 않고 칸으로 돌아온다(PC 0.5.0 설계 2절, 화면 -k P2)
          const retryFocus=await w.js("(()=>{const i=window.__q('add','input[data-f=key]');return !!i&&document.activeElement===i;})()");
          await w.js("window.__type('add','key','orb-qa-accepted-key')");await key(w,'Return');await wait(500);
          const finishedKey=await w.js("(()=>{const b=window.__q('add');return {closed:!b.classList.contains('opened'),retained:[...document.querySelectorAll('input[type=password]')].some(i=>i.value==='orb-qa-accepted-key')};})()");
          const keyCalls=(await calls(w)).filter(call=>call==='subs-key:typecast').length;
          check('18-5 Enter preserves a rejected key for retry with the focus back in its field, and clears a successfully connected key from the closed row',retryKey&&retryFocus&&keyCalls===2&&finishedKey.closed&&!finishedKey.retained,{retryKey,retryFocus,keyCalls,finishedKey});
          // 9. 막혔을 때: 물음 열둘(Gemini 로그인 물음은 11-21에 거뒀다가 11-26에 되살렸다), 줄이 같은 수를 말하고, 누르면 답이 바로 아래에 나온다
          await w.js("window.__q('help').click()");await wait(400);
          const help=await w.js("(()=>{const m=window.__q('help').nextElementSibling,q=[...m.querySelectorAll('button[data-qa]')];q[3].click();const a=q[3].parentElement.nextElementSibling;return {count:q.length,mid:window.__row('help').mid,geminiLogin:q.some(b=>/Gemini 검은 창|Antigravity|Google OAuth/.test(b.textContent+b.parentElement.nextElementSibling.textContent)),shown:!a.hidden,expanded:q[3].getAttribute('aria-expanded'),answer:a.textContent};})()");
          check('18-9 「막혔을 때」 has twelve questions with the Gemini sign-in one, the line says so, and an answer opens right under the one pressed',help.count===12&&/ 열두 가지$/.test(help.mid)&&help.geminiLogin&&help.shown&&help.expanded==='true'&&/검은 창/.test(help.answer),help);
          await capture(w,'manage-help');
          // 펼침이 열린 동안 방은 흐리고 Tab에서 빠진다
          await click(w,'#portal-entry .here-orb');await until(w,s=>s.fan);await wait(500);
          const dim=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]');return {inert:r.inert,opacity:getComputedStyle(r).opacity};})()");
          check('18-14 while the fan is open the room is dimmed and out of the Tab order',dim.inert&&Number(dim.opacity)<0.2,dim);
          await key(w,'Escape');await until(w,s=>!s.fan,{timeout:2000});
          w.win.destroy();
        }
        // 18 둘째 묶음: 내 계정 방(12.2절의 10 · 11 · 15). 구독 방의 「모델별 토큰」 줄(12.2절의 2)은 12-18에 걷어냈다. 숨은 창이라 누르기 전에 초점을 먼저 둔다
        if(only('18')&&mode==='main'){
          const w=await open();await boot(w,{subs:subsReady},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          // 10. 내 계정: 펼침의 「계정」이 새 얼굴의 방을 연다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await click(w,'.fan [data-foot="account"]');await wait(900);
          const A='#portal-entry [data-room=account] ';
          await w.js(`(()=>{window.__aq=(key,sel)=>{const b=[...document.querySelectorAll(${JSON.stringify(A+'button.row[data-key]')})].find(x=>x.dataset.key===key);return sel?(b?b.nextElementSibling.querySelector(sel):null):b;};
            window.__aact=(key,act,arg)=>{const b=window.__aq(key);if(!b)return null;return [...b.nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct===act&&(arg===undefined||x.dataset.roomArg===arg))||null;};
            window.__alive=key=>((window.__aq(key)?.nextElementSibling.querySelector('[role=status]'))||{}).textContent||'';return true;})()`);
          const aact=(key,a,arg)=>w.js('(()=>{const b=window.__aact('+JSON.stringify(key)+','+JSON.stringify(a)+(arg===undefined?'':','+JSON.stringify(arg))+');if(!b)return false;b.focus();b.click();return true;})()');
          const aopen=key=>w.js('(()=>{const b=window.__aq('+JSON.stringify(key)+');if(!b.classList.contains("opened"))b.click();return true;})()');
          const alive=key=>w.js('window.__alive('+JSON.stringify(key)+')');
          const atype=(key,field,value)=>w.js('(()=>{const i=[...window.__aq('+JSON.stringify(key)+').nextElementSibling.querySelectorAll("input[data-f]")].find(x=>x.dataset.f==='+JSON.stringify(field)+');if(!i)return false;i.focus();i.value='+JSON.stringify(value)+';i.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
          const atext=sel=>text(w,A+sel);
          const a0=await w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room=account]');return {shown:!r.hidden,solioHidden:document.querySelector('#portal-entry [data-room=solio]').hidden,say:r.querySelector('[data-aside-text]').textContent,then:r.querySelector('[data-aside-then]').textContent,foot:r.querySelector('[data-aside-foot]').textContent,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,onSay:document.activeElement===r.querySelector('[data-aside-say]'),rows:[...r.querySelectorAll('button.row[data-key]')].map(b=>b.dataset.key),email:(window.__aq('login').querySelector('.when')||{}).textContent};})()`);
          check('18-10 「계정」 opens 내 계정 with the member name, the places, the whole e-mail and the account number',a0.shown&&a0.solioHidden&&a0.onSay&&a0.say==='합성 회원 님으로 로그인했습니다.'&&a0.then==='이 PC를 포함해 세 곳에서 쓰고 있습니다.'&&/^문의할 때 쓰는 계정 번호 20000000-/.test(a0.foot)&&a0.heading==='내 계정'&&JSON.stringify(a0.rows)==='["name","login","places","data","pcdata","del"]'&&a0.email==='member@example.com',a0);
          await captureSizes(w,'account-room');
          // 이름: 빈 이름과 61자는 그 줄에서 거절하고, 새 이름은 저장해 맨 위 문장이 바뀐다
          await aopen('name');await wait(300);
          await atype('name','name','  ');await aact('name','name-save');await wait(300);const n1=await alive('name');
          await atype('name','name','가'.repeat(61));await aact('name','name-save');await wait(300);const n2=await alive('name');
          await atype('name','name','새 합성 이름');await aact('name','name-save');await wait(800);const n3=await alive('name'),say2=await atext('[data-aside-text]');
          check('18-10 a name is refused empty or over 60, and a new one is saved and named at the top',n1==='이름을 넣어 주세요.'&&n2==='이름은 60자 안으로 적어 주세요.'&&n3==='이름을 바꿨습니다. SYNK 앱마다 다음에 열 때 새 이름이 보입니다.'&&say2==='새 합성 이름 님으로 로그인했습니다.'&&(await calls(w)).includes('updateProfile'),{n1,n2,n3,say2});
          // 로그인과 보안은 기본 브라우저에서 연다
          await aopen('login');await wait(300);await aact('login','security','password');await wait(400);
          const s1=await alive('login');
          check('18-10 「바꾸기 ↗」 opens 「로그인과 보안」 in the browser and says what follows',(await calls(w)).includes('security:password')&&s1==='기본 브라우저에서 SYNK ID의 「로그인과 보안」을 열었습니다. 비밀번호를 바꾸면 이 PC 앱도 로그아웃됩니다.',{s1});
          // 로그인한 곳: 한 곳을 로그아웃시키면 목록과 맨 위 둘째 줄이 따라 바뀐다
          await aopen('places');await wait(300);
          await w.js("window.__aq('places').scrollIntoView({block:'start'})");await wait(150);await capture(w,'account-places');
          await aact('places','revoke','s-phone');await wait(800);
          const p1=await w.js("(()=>({rows:window.__aq('places').nextElementSibling.querySelectorAll('.row.sub').length,live:window.__alive('places'),then:document.querySelector('#portal-entry [data-room=account] [data-aside-then]').textContent}))()");
          check('18-10 one place is signed out and the list and the count follow',(await calls(w)).includes('revokeSession:s-phone')&&p1.rows===2&&p1.live==='그 기기의 로그인을 끝냈습니다.'&&p1.then==='이 PC를 포함해 두 곳에서 쓰고 있습니다.',p1);
          // 학습 기록 연결
          await aopen('data');await wait(300);await aact('data','learning');await wait(800);
          const l1=await w.js("(()=>{const s=window.__aq('data').nextElementSibling.querySelector('[role=switch]');return {checked:s.getAttribute('aria-checked'),text:s.textContent,live:window.__alive('data')};})()");
          check('18-10 the learning switch turns on through the account server',(await calls(w)).includes('setLearning')&&l1.checked==='true'&&l1.text==='켜짐'&&l1.live==='학습 기록 연결을 켰습니다.',l1);
          await w.js("window.__aq('data').scrollIntoView({block:'start'})");await wait(150);await capture(w,'account-data');
          // 11. 계정 지우기 요청: 확인 묶음이 펼쳐지고 초점이 물음 줄에 온다. 펼친 직후의 보내기는 받지 않는다
          await aopen('del');await wait(300);
          const d0=await w.js("(async()=>{const ask=window.__aact('del','delete-ask');ask.focus();const t0=performance.now();ask.click();let send=null;for(let i=0;i<30&&!(send=window.__aact('del','delete-send'));i++)await new Promise(r=>setTimeout(r,10));if(send)send.click();return {found:!!send,gap:Math.round(performance.now()-t0)};})()");
          await wait(400);
          const d1=await w.js("(()=>{const g=window.__aq('del').nextElementSibling.querySelector('.confirm'),q=g?.querySelector('[data-ask-q]');return {shown:!!g,role:g?.getAttribute('role'),labelled:!!q&&g.getAttribute('aria-labelledby')===q.id,onQ:!!q&&document.activeElement===q,q:q?.textContent||'',facts:g?g.querySelectorAll('.more-note').length:0,expanded:window.__aact('del','delete-ask')?.getAttribute('aria-expanded')};})()");
          const early=(await calls(w)).includes('requestDeletion');
          check('18-11 「지우기 요청」 opens the confirm group with focus on its question, and an immediate send is not taken',d0.found&&d0.gap<500&&d1.shown&&d1.role==='group'&&d1.labelled&&d1.onQ&&d1.q==='계정 삭제를 요청하시겠습니까?'&&d1.facts===3&&d1.expanded==='true'&&!early,{d0,d1,early});
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js("window.__aq('del').scrollIntoView({block:'start'})");await wait(150);await capture(w,`account-delete-confirm-${W}`);}
          w.win.setContentSize(1440,900);await wait(300);
          await aact('del','delete-send');await wait(900);
          const d2=await w.js("(()=>{const b=window.__aq('del');return {val:b.querySelector('.val').textContent,say:document.querySelector('#portal-entry [data-room=account] [data-aside-text]').textContent,live:window.__alive('del'),cancel:!!window.__aact('del','delete-cancel')};})()");
          check('18-11 sending requests the deletion, and the room says until when it can be cancelled',(await calls(w)).includes('requestDeletion')&&d2.val==='요청됨'&&d2.say==='계정을 지워 달라고 요청했습니다.'&&/^삭제 요청을 받았습니다\. .+까지는 이 자리에서 취소할 수 있습니다\.$/.test(d2.live)&&d2.cancel,d2);
          await w.js("window.__aq('del').scrollIntoView({block:'start'})");await wait(150);await capture(w,'account-delete-requested');
          await aact('del','delete-cancel');await wait(900);
          const d3={say:await atext('[data-aside-text]'),live:await alive('del')};
          check('18-11 cancelling the request brings the name back and says learning stays off',(await calls(w)).includes('cancelDeletion')&&d3.say==='새 합성 이름 님으로 로그인했습니다.'&&d3.live==='삭제 요청을 취소했습니다. 학습 기록 연결은 꺼 둔 채입니다.',d3);
          // 모든 곳에서 로그아웃: 더블클릭 한 번은 묻기만 한다. 쓰던 글이 없으면 두 번째 누름에 바로 보내고, 이 PC도 로그아웃되어 묻는 화면으로 간다
          await aopen('places');await wait(300);
          await w.js("(()=>{const b=window.__aact('places','revoke-all');b.click();b.click();return true;})()");await wait(300);
          const r1=await w.js("(()=>{const b=window.__aact('places','revoke-all'),live=document.getElementById(b?.getAttribute('aria-describedby')||'');return {text:b?.textContent||'',live:live?.textContent||''};})()");
          const sentAll=(await calls(w)).includes('revokeAll');
          check('18-10 one double click on 「모든 곳에서 로그아웃」 only asks and says this PC signs out too',r1.text==='한 번 더 누르면 모두 로그아웃합니다'&&/이 PC도 바로 로그아웃됩니다\.$/.test(r1.live)&&!sentAll,{r1,sentAll});
          await wait(700);await aact('places','revoke-all');
          const lo=await until(w,s=>s.phase==='auth'&&s.ui==='ask',{timeout:12000});
          const after=await w.js("({room:document.querySelector('#portal-entry [data-room=account]').hidden,dialog:!!document.querySelector('#leave-dialog[open]')})");
          check('18-15 a second press signs out everywhere, closes the room and goes back to the ask scene',lo.ok&&(await calls(w)).includes('revokeAll')&&after.room&&!after.dialog,{...lo.state,...after});
          w.win.destroy();
        }
        // 18 셋째 묶음: 구독 줄 안의 팁(설계 검토 D7)과 설정 방(12.2절의 12). 숨은 창이라 누르기 전에 초점을 먼저 둔다
        if(only('18')&&mode==='main'){
          const subsTip={ok:true,seq:3,rows:[row('r-claude','claude',36,now+3*D,{passCount:1,passUntil:now+2*D}),row('r-gpt','gpt',40,now+5*D)],check:{at:now-5*60e3},checking:false,usage:{accounts:{}},settings:{}};
          const w=await open();await boot(w,{subs:subsTip},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          // 구독 줄의 팁: 줄을 열면 작은 글 한 줄과 반응 단추 둘이 선다
          const SUB='#portal-entry [data-rows] button.row[data-svc=claude]';
          const tip=()=>w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SUB)}),m=b.nextElementSibling;return {opened:b.classList.contains('opened'),tip:(m.querySelector('.more-tip')||{}).textContent||'',acts:[...m.querySelectorAll('[data-room-act=tip]')].map(x=>x.textContent),arg:(m.querySelector('[data-room-act=tip]')||{dataset:{}}).dataset.roomArg||'',live:[...m.querySelectorAll('.more-live')].map(x=>x.textContent).join(''),focusRow:document.activeElement===b};})()`);
          // 첫 화면은 원클릭 콕핏이다. 팁 줄을 누르기 전에 구독 방을 앞에 세운다(숨은 방에서는 초점이 줄로 돌아올 수 없다)
          const onSubs6=await toSubs(w),subAt=await pointerAt(w,SUB);
          check('18-6 the subscriptions room stands in front and the Claude row is really under the pointer',onSubs6&&subAt.ok,{onSubs6,subAt});
          await w.js(`document.querySelector(${JSON.stringify(SUB)}).click()`);await wait(500);
          const tp0=await tip();
          check('18-6 a subscription row carries one tip line with 「도움 됐습니다」 and 「이런 팁 그만」',tp0.opened&&/^Claude 초기화권 1장이 .+ 만료됩니다\./.test(tp0.tip)&&JSON.stringify(tp0.acts)==='["도움 됐습니다","이런 팁 그만"]'&&tp0.arg==='pass:claude|helpful',tp0);
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js(`document.querySelector(${JSON.stringify(SUB)}).scrollIntoView({block:'start'})`);await wait(150);await capture(w,`sub-tip-${W}`);}
          w.win.setContentSize(1440,900);await wait(300);
          await w.js(`(()=>{const x=[...document.querySelector(${JSON.stringify(SUB)}).nextElementSibling.querySelectorAll('[data-room-act=tip]')].find(q=>q.textContent==='이런 팁 그만');x.focus();x.click();return true;})()`);await wait(700);
          const tp1=await tip(),tipSave=(await calls(w)).filter(c=>c.startsWith('subs-save:{"tip"'));
          check('18-6 「이런 팁 그만」 saves like the old board, the buttons go, the line says how long it rests, and focus goes back to the row',tipSave.length===1&&tipSave[0]==='subs-save:{"tip":{"key":"pass:claude","action":"stop"}}'&&tp1.acts.length===0&&tp1.live==='이 종류의 팁은 4주 동안 쉽니다.'&&!!tp1.tip&&tp1.focusRow,{tp1,tipSave});
          await w.js(`document.querySelector(${JSON.stringify(SUB)}).click()`);await wait(300);await w.js('document.activeElement&&document.activeElement.blur&&document.activeElement.blur()');
          // 설정 방: 펼침의 「설정」이 새 얼굴의 방을 연다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await w.js("document.querySelector('.fan [data-foot=settings]').focus()");await click(w,'.fan [data-foot="settings"]');await wait(900);
          const S='#portal-entry [data-room=settings] ';
          await w.js(`(()=>{window.__sq=key=>[...document.querySelectorAll(${JSON.stringify(S+'button.row[data-key]')})].find(x=>x.dataset.key===key)||null;
            window.__sin=key=>window.__sq(key)?.nextElementSibling||null;
            window.__sact=(key,act,arg)=>[...(window.__sin(key)?.querySelectorAll('[data-room-act]')||[])].find(x=>x.dataset.roomAct===act&&(arg===undefined||x.dataset.roomArg===arg))||null;
            window.__slive=key=>((window.__sin(key)?.querySelector('[role=status]'))||{}).textContent||'';return true;})()`);
          const sact=(key,a,arg)=>w.js('(()=>{const b=window.__sact('+JSON.stringify(key)+','+JSON.stringify(a)+(arg===undefined?'':','+JSON.stringify(arg))+');if(!b)return false;b.focus();b.click();return true;})()');
          const sopen=key=>w.js('(()=>{const b=window.__sq('+JSON.stringify(key)+');if(!b.classList.contains("opened"))b.click();return true;})()');
          const slive=key=>w.js('window.__slive('+JSON.stringify(key)+')');
          const stype=(key,field,value)=>w.js('(()=>{const i=[...window.__sin('+JSON.stringify(key)+').querySelectorAll("input[data-f]")].find(x=>x.dataset.f==='+JSON.stringify(field)+');if(!i)return false;i.focus();i.value='+JSON.stringify(value)+';i.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
          const stext=sel=>text(w,S+sel);
          const sval=(key,cell)=>w.js('(window.__sq('+JSON.stringify(key)+')?.querySelector(".'+cell+'")||{}).textContent||""');
          // 그 줄을 맨 위로 올려 다섯 크기로 찍는다(작은 창에서도 펼친 안쪽이 보이게)
          const capRow=async(name,key)=>{for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js('window.__sq('+JSON.stringify(key)+').scrollIntoView({block:"start"})');await wait(150);await capture(w,`${name}-${W}`);}w.win.setContentSize(1440,900);await wait(300);};
          const s0=await poll(()=>w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room=settings]');return {shown:!!r&&!r.hidden,mode:document.documentElement.dataset.orbClient,solioHidden:document.querySelector('#portal-entry [data-room=solio]').hidden,say:r.querySelector('[data-aside-text]').textContent,then:r.querySelector('[data-aside-then]').textContent,foot:r.querySelector('[data-aside-foot]').textContent,act:r.querySelector('.read [data-room-act]').textContent,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,onSay:document.activeElement===r.querySelector('[data-aside-say]'),rows:[...r.querySelectorAll('button.row[data-key]')].map(b=>b.dataset.key)};})()`),v=>v.shown&&v.onSay&&v.say==='이 PC의 SYNK는 최신 판입니다.'&&v.rows.length===8);
          const c0=await calls(w);
          check('18-12 「설정」 opens the settings room in the face with the update sentence, how it starts, and the version',s0.shown&&s0.mode==='app'&&s0.solioHidden&&s0.onSay&&s0.heading==='설정'&&s0.say==='이 PC의 SYNK는 최신 판입니다.'&&s0.then==='컴퓨터를 켤 때 함께 켜지 않습니다.'&&s0.foot==='솔리오 0.4.97, 시험판, Windows'&&s0.act==='문제 알리기용 정보 복사'&&JSON.stringify(s0.rows)==='["update","pc","firstrun","today","start","key","view","notice"]'&&['prefs-get','care-status','update-status'].every(c=>c0.includes(c)),s0);
          // 「처음 안내」 줄(solio-firstrun.mjs firstrunSettingsRow): 아직 마치지 않았다고 말하고, 펼치면 「처음 안내 다시 열기」 하나가 선다. 열기는 누르지 않는다(첫 화면이 바뀐다)
          await sopen('firstrun');await wait(300);
          const fr0=await w.js("(()=>{const b=window.__sq('firstrun');return {mid:(b?.querySelector('.mid')||{}).textContent||'',acts:[...(window.__sin('firstrun')?.querySelectorAll('[data-room-act]')||[])].map(x=>x.textContent+'|'+x.dataset.roomAct),opened:!!b&&b.classList.contains('opened')};})()");
          await w.js("(()=>{const b=window.__sq('firstrun');if(b.classList.contains('opened'))b.click();return true;})()");await wait(300);
          // 마친 날은 같은 실행의 앞 시나리오(처음 안내를 끝까지 간 창)가 남긴 설정에 따라 다르다. 둘 중 하나의 말이면 된다
          check('18-12 the settings room carries the 「처음 안내」 line after 「이 PC」, saying whether it was finished, with one 「처음 안내 다시 열기」',fr0.opened&&/^(아직 마치지 않았습니다|\d+월 \d+일에 마쳤습니다)$/.test(fr0.mid)&&JSON.stringify(fr0.acts)==='["처음 안내 다시 열기|firstrun-open"]',fr0);
          await captureSizes(w,'settings-room');
          // 업데이트: 지금 확인 → 확인 중 → 최신. 새 판이 나오면 받기와 받는 몫, 다 받으면 쓰던 글 확인 뒤 설치 파일 열기, 실패 문장
          await sopen('update');await wait(300);await w.js('window.__orbFixture.holdUpdateCheck()');await sact('update','update-check');
          const u1=await poll(()=>stext('[data-aside-text]'),v=>v==='새 판이 있는지 보고 있습니다.');await w.js('window.__orbFixture.releaseUpdateCheck()');
          const u2=await poll(()=>stext('[data-aside-text]'),v=>v==='이 PC의 SYNK는 최신 판입니다.');
          check('18-12 「지금 확인」 checks and the top sentence follows the update state',(await calls(w)).includes('update-check')&&u1==='새 판이 있는지 보고 있습니다.'&&u2==='이 PC의 SYNK는 최신 판입니다.',{u1,u2});
          await w.js("window.__orbFixture.setUpdate({state:'available',latestVersion:'0.4.98'})");
          const u2b=await poll(()=>stext('[data-aside-text]'),v=>v==='새 판(v0.4.98)이 나왔습니다.');
          await sact('update','update-all');
          const u3=await poll(async()=>({say:await stext('[data-aside-text]'),val:await sval('update','val'),when:await sval('update','when'),opened:await w.js("window.__sq('update').classList.contains('opened')"),inner:await w.js("(window.__sin('update').querySelector('.more-say')||{}).textContent")}),v=>v.say==='새 판을 받고 있습니다.'&&v.val==='35%'&&/받고 있습니다/.test(v.inner));
          check('18-12 a new version is announced, then downloaded with its share in the line',u2b==='새 판(v0.4.98)이 나왔습니다.'&&(await calls(w)).includes('update-download')&&u3.say==='새 판을 받고 있습니다.'&&u3.val==='35%'&&u3.when==='새 판 0.4.98'&&u3.opened&&/^새 판\(v0\.4\.98\)을 받고 있습니다\(35%\)\./.test(u3.inner),{u2b,...u3});
          await captureSizes(w,'settings-update-downloading');
          await w.js("window.__orbFixture.setUpdate({state:'ready'})");
          const u4=await poll(async()=>({say:await stext('[data-aside-text]'),dialog:await w.js("!!document.querySelector('#leave-dialog[open]')")}),v=>v.say==='업데이트를 준비하고 있습니다.');
          check('18-12 once ready, unified update chains install automatically when unsaved-writing check finds nothing',(await calls(w)).includes('update-install')&&u4.say==='업데이트를 준비하고 있습니다.'&&!u4.dialog,u4);
          await w.js("window.__orbFixture.setUpdate({state:'error',code:'UPDATE_NETWORK_FAILED'})");
          const u5=await poll(async()=>({say:await stext('[data-aside-text]'),inner:await w.js("(window.__sin('update').querySelector('.more-say')||{}).textContent"),now:await w.js("window.__sq('update').classList.contains('now')")}),v=>v.say==='새 판을 받지 못했습니다.'&&v.now);
          check('18-12 a failed update says so on top and inside the line',u5.say==='새 판을 받지 못했습니다.'&&/^새 판을 받지 못했습니다\. 인터넷 연결을 확인한 뒤 「지금 확인」을 다시 눌러 주세요\./.test(u5.inner)&&u5.now,u5);
          await captureSizes(w,'settings-update-error');
          await w.js("window.__orbFixture.setUpdate({state:'current',code:null})");await wait(300);
          // 켜고 닫을 때: 트레이로 시작은 자동 시작을 켜야 누를 수 있다. 자동 시작을 켜면 줄이 열린 채 서고, 초점이 그 단추에 남고, 맨 위 둘째 줄이 바뀐다
          await sopen('start');await wait(300);
          const lock0=await w.js("window.__sact('start','pref','startHidden')?.getAttribute('aria-disabled')||null");
          await sact('start','pref','startHidden');await wait(300);
          const early=(await calls(w)).some(c=>c.startsWith('prefs-update:{"startHidden"'));
          await sact('start','pref','launchAtLogin');
          const st1=await poll(()=>w.js("(()=>{const b=window.__sq('start'),s=window.__sact('start','pref','launchAtLogin');return {opened:b.classList.contains('opened'),checked:s?.getAttribute('aria-checked'),focus:document.activeElement===s,then:document.querySelector('#portal-entry [data-room=settings] [data-aside-then]').textContent,mid:b.querySelector('.mid').textContent,lock:window.__sact('start','pref','startHidden')?.getAttribute('aria-disabled')||null};})()"),v=>v.checked==='true'&&v.focus&&v.lock===null&&v.then==='컴퓨터를 켜면 창과 함께 켜집니다.');
          const prefs1=await w.js('window.__orbFixture.prefs()');
          check('18-12 트레이로 시작 waits for 자동 시작; switching 자동 시작 on keeps the line open with focus on the switch, and the second top line changes',lock0==='true'&&!early&&st1.opened&&st1.checked==='true'&&st1.focus&&st1.then==='컴퓨터를 켜면 창과 함께 켜집니다.'&&st1.lock===null&&prefs1.launchAtLogin===true,{lock0,early,...st1,prefs1});
          await capRow('settings-start','start');
          // 어디서나 열기: 모양이 틀린 단축키와 다른 앱이 쓰는 단축키는 그 줄에서 거절하고, 맞는 단축키는 적용한다
          await sopen('key');await wait(300);
          await stype('key','shortcut','Shift+S');await sact('key','shortcut-apply');const k1=await poll(()=>slive('key'),v=>v==='단축키 모양을 알아보지 못했습니다. 예: Ctrl+Alt+S');
          await stype('key','shortcut','ctrl+alt+k');await sact('key','shortcut-apply');const k2=await poll(()=>slive('key'),v=>v==='다른 앱이 쓰는 단축키입니다. 다른 조합을 골라 주세요.');
          await stype('key','shortcut','Ctrl+Alt+S');await sact('key','shortcut-apply');
          const k3=await poll(async()=>({live:await slive('key'),val:await sval('key','val'),mid:await sval('key','mid'),prefs:await w.js('window.__orbFixture.prefs()')}),v=>v.live==='단축키를 바꿨습니다.'&&v.val==='Ctrl+Alt+S');
          check('18-12 a malformed shortcut and one another app holds are refused in the line, and a good one is applied',k1==='단축키 모양을 알아보지 못했습니다. 예: Ctrl+Alt+S'&&k2==='다른 앱이 쓰는 단축키입니다. 다른 조합을 골라 주세요.'&&k3.live==='단축키를 바꿨습니다.'&&k3.val==='Ctrl+Alt+S'&&k3.mid==='어느 화면에서든 이 단축키로 SYNK 창을 앞으로 띄웁니다'&&k3.prefs.globalShortcut==='Ctrl+Alt+S',{k1,k2,...k3});
          // 칸에서 Enter로 저장하다 거절되면 초점이 저장 단추에 남지 않고 칸으로 돌아온다(PC 0.5.0 설계 2절, 화면 -k P2). 칸은 저장한 값으로 되돌려 둔다
          await stype('key','shortcut','Ctrl+Alt+K');await key(w,'Return');
          const kEnter=await poll(()=>w.js("(()=>{const i=[...window.__sin('key').querySelectorAll('input[data-f]')].find(x=>x.dataset.f==='shortcut');return {live:window.__slive('key'),focus:!!i&&document.activeElement===i,caret:i?i.selectionStart===i.value.length:false,prefs:window.__orbFixture.prefs().globalShortcut};})()"),v=>v.live==='다른 앱이 쓰는 단축키입니다. 다른 조합을 골라 주세요.'&&v.focus&&v.caret);
          check('18-12 Enter on a refused shortcut leaves the focus in the field with the caret at the end, and keeps the applied one',kEnter.live==='다른 앱이 쓰는 단축키입니다. 다른 조합을 골라 주세요.'&&kEnter.focus&&kEnter.caret&&kEnter.prefs==='Ctrl+Alt+S',kEnter);
          await stype('key','shortcut','Ctrl+Alt+S');await w.js('document.activeElement?.blur?.()');await wait(200);
          // 화면 크기
          await sopen('view');await wait(300);await sact('view','zoom','1.25');
          const z1=await poll(async()=>({mid:await sval('view','mid'),pressed:await w.js("window.__sact('view','zoom','1.25')?.getAttribute('aria-pressed')"),prefs:await w.js('window.__orbFixture.prefs()')}),v=>v.mid==='크기 125%'&&v.pressed==='true');
          check('18-12 a screen size is chosen and saved',z1.mid==='크기 125%'&&z1.pressed==='true'&&z1.prefs.zoomFactor===1.25,z1);
          // 알림: 배너 끄기와 조용한 시각 저장이 편의 쪽 값(옛 설정 화면이 읽는 자리)과 같다
          await sopen('notice');await wait(300);
          await sact('notice','notice','banners');await wait(300);
          await sact('notice','grp','quiet');
          const q0=await poll(()=>w.js("(()=>{const g=window.__sin('notice').querySelector('[data-grp=quiet]');return {shown:!!g&&!g.hidden,fields:[...g.querySelectorAll('input[data-f]')].map(i=>i.dataset.f+'='+i.value)};})()"),v=>v.shown&&v.fields.length===2);
          check('18-12 「시각 고치기」 opens the quiet-hours fields inside the notice line',q0.shown&&JSON.stringify(q0.fields)==='["quietStart=22:00","quietEnd=08:00"]',q0);
          await capRow('settings-notice-quiet','notice');
          await stype('notice','quietStart','23:30');await stype('notice','quietEnd','07:00');
          await w.js("(()=>{const b=[...window.__sin('notice').querySelectorAll('[data-pick][data-f=quietDays] button')].find(x=>x.dataset.pv==='weekdays');b.focus();b.click();return true;})()");await wait(100);
          await sact('notice','quiet-save');
          const n1=await poll(()=>w.js("(()=>{let saved=null;try{saved=JSON.parse(localStorage.getItem('synk-platform-notifications-v1'));}catch{}return {saved,live:window.__slive('notice'),grpHidden:window.__sin('notice').querySelector('[data-grp=quiet]').hidden,focus:document.activeElement===window.__sact('notice','grp','quiet')};})()"),v=>v.grpHidden&&v.focus&&v.saved?.end==='07:00'&&!!v.live);
          check('18-12 the banner switch and the quiet hours are saved where the convenience notices read them',n1.saved?.banners===false&&n1.saved?.start==='23:30'&&n1.saved?.end==='07:00'&&n1.saved?.weekdays===true&&n1.live==='저장했습니다. 조용한 시간을 켜면 이 시각에 배너를 띄우지 않습니다.'&&n1.grpHidden&&n1.focus,n1);
          await sact('notice','grp','quiet');await wait(300);
          await stype('notice','quietStart','23:45');
          await w.js("window.__sin('notice').querySelector('[data-f=quietEnd]').focus()");await key(w,'Return');
          const enteredQuiet=await poll(()=>w.js("(()=>{const s=JSON.parse(localStorage.getItem('synk-platform-notifications-v1'));return {start:s.start,end:s.end,closed:window.__sin('notice').querySelector('[data-grp=quiet]').hidden,returned:document.activeElement===window.__sact('notice','grp','quiet')};})()"),v=>v.start==='23:45'&&v.closed&&v.returned);
          check('18-12 Enter from the unchanged end time saves the new start, closes the editor and returns focus',enteredQuiet.start==='23:45'&&enteredQuiet.end==='07:00'&&enteredQuiet.closed&&enteredQuiet.returned,enteredQuiet);
          await sact('notice','rest','30');
          const r1=await poll(async()=>({live:await slive('notice'),mid:await sval('notice','mid'),muted:await w.js("(JSON.parse(localStorage.getItem('synk-platform-notifications-v1'))||{}).mutedUntil||0")}),v=>/까지 배너를 띄우지 않습니다\.$/.test(v.live)&&v.mid===v.live.slice(0,-1)&&v.muted>0);
          check('18-12 「30분」 rests the banners and says until when',/^\d\d:\d\d까지 배너를 띄우지 않습니다\.$/.test(r1.live)&&r1.mid===r1.live.slice(0,-1)&&r1.muted>Date.now()+25*60e3,r1);
          await sact('notice','rest','0');await wait(400);
          // 구독 팁 켜고 끄기: 옛 판과 같은 settings.tipsOff로 저장한다
          const tg0=await w.js("window.__sact('notice','tips')?.getAttribute('aria-checked')||null");
          await sact('notice','tips');
          const tg1=await poll(async()=>({checked:await w.js("window.__sact('notice','tips')?.getAttribute('aria-checked')||null"),live:await slive('notice'),saved:(await calls(w)).includes('subs-save:{"settings":{"tipsOff":true}}')}),v=>v.checked==='false'&&v.saved&&/^구독 팁을 껐습니다\./.test(v.live));
          check('18-6 「구독 팁」 in the notice line saves settings.tipsOff',tg0==='true'&&tg1.checked==='false'&&tg1.saved&&tg1.live==='구독 팁을 껐습니다. 구독 줄과 요금 줄에 팁을 띄우지 않습니다.',{tg0,...tg1});
          // 플레저 PC 알림(회원): 알림 줄 안쪽의 켜고 끄기가 본체 다리로 켠다(PC 0.5.0 설계 4.5 R7). 쓰던 글 되살리기 줄은 없다(4.2-4)
          const noDraft=await w.js("!document.querySelector('#portal-entry [data-room=settings] button.row[data-key=draft]')");
          const care0=await w.js("window.__sact('notice','care')?.getAttribute('aria-checked')||null");
          await sact('notice','care');
          const c1=await poll(async()=>({checked:await w.js("window.__sact('notice','care')?.getAttribute('aria-checked')||null"),live:await slive('notice')}),v=>v.checked==='true'&&v.live==='플레저 PC 알림을 켰습니다.');
          check('18-12 a member switches PLEASURE PC notifications on in the notice line, and there is no draft recovery line',noDraft&&care0==='false'&&(await calls(w)).includes('care-configure:{"enabled":true}')&&c1.checked==='true'&&c1.live==='플레저 PC 알림을 켰습니다.',{noDraft,care0,...c1});
          // 문제 알리기용 정보 복사: 버전과 연결 상태만 넘기고, 맨 아래 줄이 그렇게 말한다
          await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=settings] .read [data-room-act]');b.focus();b.click();return true;})()");
          const g1=await poll(async()=>({foot:await stext('[data-aside-foot]'),diag:await w.js('window.__orbFixture.diag()')}),v=>!!v.diag&&/^버전과 연결 상태만 복사했습니다\./.test(v.foot));
          const diagText=JSON.stringify(g1.diag||{});
          check('18-12 the problem report copies only versions and connection state, and the bottom line says so',(await calls(w)).includes('diag-copy')&&g1.foot==='버전과 연결 상태만 복사했습니다. 이름, 글, 파일 경로는 넣지 않았습니다.'&&!!g1.diag&&g1.diag.view==='settings'&&!/example\.com|합성 회원|20000000-/.test(diagText),g1);
          // Esc는 펼친 줄을 먼저 접고 방을 닫는다. 구독 팁을 껐으므로 구독 줄에 팁이 없다
          const se0=await w.js("document.querySelectorAll('#portal-entry [data-room=settings] .more.open').length");
          await key(w,'Escape');await wait(300);
          const se1=await poll(()=>w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=settings]');return {room:!r.hidden,open:r.querySelectorAll('.more.open').length};})()"),v=>v.open===0);
          check('18-12 the first Esc only folds the open rows of the settings room',se0>0&&se1.room&&se1.open===0,{se0,se1});
          await key(w,'Escape');await wait(300);
          const e1=await poll(()=>w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SUB)});return {settings:document.querySelector('#portal-entry [data-room=settings]').hidden,solio:!document.querySelector('#portal-entry [data-room=solio]').hidden,tip:!!b?.nextElementSibling?.querySelector('.more-tip'),mode:document.documentElement.dataset.orbClient};})()`),v=>v.settings&&v.solio&&!v.tip);
          check('18-12 Esc closes the settings room back to Solio, and with 구독 팁 off the subscription row has no tip',e1.settings&&e1.solio&&!e1.tip&&e1.mode==='app',e1);
          w.win.destroy();
        }
        // 4. 배정 하나: 로그인 뒤 고르기 화면 없이 솔리오로 간다. 그 공간은 열지 않고 펼침에만 세운다(유호님 11-21)
        //    솔리오의 첫 화면은 오늘(12-13 메뉴 정리 1단계)이고, 펼침의 공간 목록에는 배정된 공간만 선다(PATH 외부 링크는 2026-12-08 유호님 확정 A1로 펼침에서 빠졌다, orb-face.mjs EXTERNAL_SPACES)
        const inSolioNoOpen=async w=>{const c=await calls(w),solio=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&!!r.querySelector('[data-tl]')&&document.querySelector('#portal-entry .orb-stage').dataset.prog==='oneclick';})()");return {ok:solio&&!c.some(x=>x.startsWith('open:')),solio,calls:c};};
        const fanSpaces=w=>w.js("[...document.querySelectorAll('.fan-go[data-go]')].map(b=>b.dataset.go)");
        // 4-Workspace. 창 안의 Workspace(4단계 구현 설계 3.2 · 6절): 배정 하나면 솔리오로 가고, 펼침에서 고르면 띠 아래를 뷰가 덮는다
        if(only('4')){
          const w=await open();await boot(w,{assignment:{status:'resolved',destinations:['/'],unavailable:[]},subs:subsReady},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);const s0=await inSolioNoOpen(w);
          check('4 one assignment lands in Solio and opens nothing: workspace',r.ok&&s0.ok,{...r.state,...s0});
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          const fan=await fanSpaces(w);check('4 the fan lists Solio and the one space: workspace',JSON.stringify(fan)==='["solio","workspace"]',{fan});
          await click(w,'.fan-go[data-go="workspace"]');await until(w,s=>!s.fan);
          for(let i=0;i<120&&!(await w.js("!!document.getElementById('qa-workspace-view')"));i++)await wait(40);await wait(300);
          const look=()=>w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s),here=q('.here').getBoundingClientRect(),cover=document.getElementById('qa-workspace-view'),share=q('.share');return {band:document.documentElement.dataset.orbBand||'',hereTop:Math.round(here.top),hereBottom:Math.round(here.bottom),close:!q('.band-close').hidden,closeText:(q('.band-close')||{}).textContent||'',cover:cover?Math.round(cover.getBoundingClientRect().top):null,pulse:!!document.getElementById('qa-pulse-view'),say:(q('[data-space-say]')||{}).textContent||'',name:(q('[data-here-text]')||{}).textContent||'',share:!!share&&!share.hidden,tiles:[...document.querySelectorAll('#portal-entry .share-tile')].length,focus:document.activeElement?.className||''};})()");
          const p1=await look(),placed=await w.js('window.__orbFixture.workspacePlaced()'),c=await calls(w);
          check('4 Workspace opens once inside the window: the band, the small orb in it, the view under it, 「Workspace 닫기」 and no room line',c.filter(x=>x==='open:/').length===1&&p1.band==='workspace'&&p1.hereTop===6&&p1.hereBottom<=56&&p1.cover===56&&p1.close&&p1.closeText==='Workspace 닫기'&&p1.say===''&&!p1.pulse&&JSON.stringify(placed.at(-1))==='{"visible":true,"top":56}',{p1,placed,calls:c});
          check('4 the Workspace view takes the keyboard focus after arriving',c.includes('workspace-focus'),{calls:c});
          await captureSizes(w,'workspace-band');w.win.setContentSize(390,844);await wait(500);await capture(w,'workspace-band-390');w.win.setContentSize(1440,900);await wait(400);
          // 화면 공유 고르기(6.4): 뷰를 숨기고 방 자리에 화면과 창을 세운다. 고르면 답하고 뷰로 돌아온다
          const thumb=(fill,bars)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${fill}"/>${bars.map(([x,y,wd])=>`<rect x="${x}" y="${y}" width="${wd}" height="10" rx="2" fill="#9a9a9a"/>`).join('')}</svg>`);
          const items=[{name:'화면 1',kind:'screen',thumb:thumb('#2a2a2a',[[24,24,180],[24,52,120],[24,80,220]])},{name:'화면 2',kind:'screen',thumb:thumb('#202020',[[24,24,140],[24,52,200]])},{name:'메모장 — 회의 메모.txt',kind:'window',thumb:thumb('#f2f2f2',[[20,20,240],[20,44,200],[20,68,260]])},{name:'Excel — 3분기 매출',kind:'window',thumb:thumb('#e9efe9',[[20,20,90],[120,20,90],[20,44,90],[120,44,90]])},{name:'이름이 아주 긴 창의 제목은 두 줄까지만 보이고 나머지는 줄여서 보입니다 — 브라우저',kind:'window',thumb:''}];
          await w.js(`window.__orbFixture.shareAsk(${JSON.stringify({id:1,items})})`);await wait(400);
          const p2=await look();
          check('4 a share ask hides the view and shows the picker with screens and windows, focus on the first tile',p2.share&&p2.tiles===5&&!p2.cover&&!p2.close&&/share-tile/.test(p2.focus)&&JSON.stringify((await w.js('window.__orbFixture.workspacePlaced()')).at(-1))==='{"visible":false,"top":56}',p2);
          await captureSizes(w,'workspace-share');w.win.setContentSize(390,844);await wait(500);await capture(w,'workspace-share-390');w.win.setContentSize(1440,900);await wait(400);
          await click(w,'.share-tile[data-orb-arg="2"]');let back=null;for(let i=0;i<60&&back!==56;i++){back=(await look()).cover;if(back!==56)await wait(40);}
          check('4 picking a window answers once with its number and Workspace comes back',back===56&&JSON.stringify(await w.js('window.__orbFixture.shareAnswers()'))==='[{"id":1,"pick":2}]'&&!(await look()).share,{back,answers:await w.js('window.__orbFixture.shareAnswers()')});
          await w.js(`window.__orbFixture.shareAsk(${JSON.stringify({id:2,items})})`);await wait(300);await key(w,'Escape');await wait(400);
          check('4 Esc on the picker answers with no choice and Workspace comes back',JSON.stringify((await w.js('window.__orbFixture.shareAnswers()')).at(-1))==='{"id":2,"pick":null}'&&(await look()).cover===56);
          // 본체가 Workspace 뷰를 닫으면 띠 자리를 지킨 채 「다시 열기」를 보인다
          await w.js('window.__orbFixture.setWorkspaceOpen(false)');await wait(400);
          const p3=await look();check('4 a closed Workspace keeps the band place and offers 「다시 열기」',p3.band==='workspace'&&p3.hereTop===6&&!p3.cover&&!p3.close&&p3.say==='Workspace가 닫혔습니다.',p3);
          await capture(w,'workspace-closed');
          await click(w,'[data-orb-act="reopen-space"]');await wait(900);
          check('4 「다시 열기」 opens Workspace again',(await look()).cover===56,await calls(w));
          await click(w,'.band-close');let solio=null;for(let i=0;i<150&&!solio;i++){if(await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&!!r.querySelector('[data-tl]')&&document.querySelector('#portal-entry .orb-stage').dataset.prog==='oneclick'&&!document.documentElement.dataset.orbBand;})()"))solio={ok:true};else await wait(40);}solio=solio||{ok:false};await wait(500);
          check('4 「Workspace 닫기」 closes Workspace and goes to Solio, the band goes',solio.ok&&(await calls(w)).includes('workspace-close')&&!(await look()).cover,await look());
          // 트레이의 Workspace 줄(본체 단축 동작 open-space)은 솔리오에서 Workspace를 연다
          await w.js("window.__orbFixture.desktopAction({type:'open-space',space:'workspace'})");let trayed=null;for(let i=0;i<150&&trayed!==56;i++){trayed=(await look()).cover;if(trayed!==56)await wait(40);}
          check('4 the tray line opens Workspace in the window',trayed===56&&(await look()).band==='workspace',{trayed});
          w.win.destroy();
        }
        // 4-Workspace 없음. 배정에 Workspace가 없는 계정에 트레이 줄이 오면 펼침을 열어 까닭을 말한다(설계 검토 R17)
        if(only('4')){
          const w=await open();await boot(w,{assignment:{status:'resolved',destinations:['/pulse-app/'],unavailable:[]},subs:subsReady},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(800);
          await w.js("window.__orbFixture.desktopAction({type:'open-space',space:'workspace'})");await until(w,s=>s.fan,{timeout:4000});await wait(600);
          const said=await w.js("(()=>{const e=document.querySelector('#portal-entry [data-fan-error]')||document.querySelector('#portal-entry .fan-error');return e&&!e.hidden?e.textContent:'';})()");
          check('4 a tray open without a Workspace assignment opens the fan and says why',said==='이 계정에는 Workspace 배정이 없습니다.'&&!(await calls(w)).includes('open:/'),{said});
          await capture(w,'workspace-not-assigned');
          w.win.destroy();
        }
        // 4-PULSE. 창 안의 PULSE(3단계 구현 설계 4절): 바깥 창 없이 띠 아래를 뷰가 덮고, 작은 구가 왼쪽 위 띠에 남는다
        if(only('4')){
          const w=await open();await boot(w,{assignment:{status:'resolved',destinations:['/pulse-app/'],unavailable:[]},subs:subsReady},{restore:signedIn('none')});
          const r0=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);const s0=await inSolioNoOpen(w);
          check('4 a PULSE assignment lands in Solio and does not open PULSE',r0.ok&&s0.ok,{...r0.state,...s0});
          // 펼침에서 PULSE를 고르면 창 안에서 열린다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          // 펼침이 접힌 뒤 구가 PULSE 자리로 들어가는 동안 기다린다(아래 「다시 고르기」와 같은 기다림)
          await click(w,'.fan-go[data-go="pulse"]');const r=await until(w,s=>!s.fan&&s.mode==='app'&&s.ui==='app',{timeout:12000});
          for(let i=0;i<100&&!(await w.js("!!document.getElementById('qa-pulse-view')"));i++)await wait(40);await wait(300);
          const look=()=>w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s),here=q('.here').getBoundingClientRect(),cover=document.getElementById('qa-pulse-view');return {band:document.documentElement.dataset.orbBand||'',hereTop:Math.round(here.top),hereBottom:Math.round(here.bottom),close:!q('.band-close').hidden,closeRight:Math.round(q('.band-close').getBoundingClientRect().right),cover:cover?Math.round(cover.getBoundingClientRect().top):null,say:(q('[data-space-say]')||{}).textContent||'',name:(q('[data-here-text]')||{}).textContent||''};})()");
          const p1=await look(),placed=await w.js('window.__orbFixture.pulsePlaced()'),c=await calls(w);
          check('4 PULSE opens once inside the window: the band, the small orb in it, the view under it and no room line',r.ok&&c.filter(x=>x==='open:/pulse-app/').length===1&&p1.band==='pulse'&&p1.hereTop===6&&p1.hereBottom<=56&&p1.cover===56&&p1.close&&p1.say===''&&p1.name==='PULSE'&&JSON.stringify(placed.at(-1))==='{"visible":true,"top":56}',{p1,placed,calls:c});
          check('4 the view takes the keyboard focus after arriving',c.includes('pulse-focus'),{calls:c});
          await captureSizes(w,'pulse-band');w.win.setContentSize(390,844);await wait(500);await capture(w,'pulse-band-390');w.win.setContentSize(1440,900);await wait(400);
          // 띠의 작은 구를 누르면 뷰가 숨고 펼침이 선다. 펼침에서 PULSE를 다시 고르면 펼침이 닫히고 뷰가 다시 보인다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(600);
          const p2=await look();check('4 opening the fan from the band hides the view, the band line and 「PULSE 닫기」, and keeps the orb where it was',!p2.cover&&p2.hereTop===6&&!p2.close&&(await w.js("getComputedStyle(document.getElementById('portal-entry'),'::after').display"))==='none'&&JSON.stringify((await w.js('window.__orbFixture.pulsePlaced()')).at(-1))==='{"visible":false,"top":56}',p2);
          await capture(w,'pulse-fan');
          // 뷰는 구가 띠 자리로 돌아온 뒤에 보인다(펼침이 접히는 0.38초)
          await click(w,'.fan-go[data-go="pulse"]');await until(w,s=>!s.fan);let shown=null;for(let i=0;i<60&&shown!==56;i++){shown=(await look()).cover;if(shown!==56)await wait(40);}
          check('4 choosing PULSE again closes the fan and shows the view once the orb is back in the band',shown===56,{shown});
          // 띠에서 다가가기만으로는 펼침이 열리지 않는다(3단계 구현 설계 4.3)
          await w.js("(()=>{const r=document.querySelector('#portal-entry .here-orb').getBoundingClientRect(),root=document.getElementById('portal-entry');for(let i=0;i<6;i++)root.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:r.left+r.width/2,clientY:r.top+r.height/2}));return true;})()");await wait(700);
          check('4 coming near the orb in the band does not open the fan',(await w.js("document.querySelector('#portal-entry .orb-stage').dataset.fan==='1'"))===false);
          // 본체가 PULSE 뷰를 닫으면 띠 자리를 지킨 채 「다시 열기」를 보인다
          await w.js('window.__orbFixture.setPulseOpen(false)');await wait(400);
          const p3=await look();check('4 a closed PULSE keeps the band place and offers 「다시 열기」',p3.band==='pulse'&&p3.hereTop===6&&!p3.cover&&!p3.close&&p3.say==='PULSE가 닫혔습니다.',p3);
          await capture(w,'pulse-closed');
          await click(w,'[data-orb-act="reopen-space"]');await wait(900);
          check('4 「다시 열기」 opens PULSE again',(await look()).cover===56,await calls(w));
          // 「PULSE 닫기」: 본체가 닫으면 솔리오로 간다
          await click(w,'.band-close');let back=null;for(let i=0;i<150&&!back;i++){if(await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&!!r.querySelector('[data-tl]')&&document.querySelector('#portal-entry .orb-stage').dataset.prog==='oneclick'&&!document.documentElement.dataset.orbBand;})()"))back={ok:true};else await wait(40);}back=back||{ok:false};await wait(500);
          const p4=await look();check('4 「PULSE 닫기」 closes PULSE and goes to Solio, the band goes',back.ok&&(await calls(w)).includes('pulse-close')&&p4.band===''&&!p4.cover&&p4.hereTop>6,{p4});
          w.win.destroy();
        }
        // 5. 배정 여럿: 로그인 뒤 고르기 화면 없이 솔리오로 간다. 펼침에 두 공간이 서고, 자판 Enter로 PULSE만 연다(유호님 11-21)
        if(only('5')){
          const w=await open();await boot(w,{assignment:{status:'resolved',destinations:['/','/pulse-app/'],unavailable:[]},subs:subsReady},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);const s0=await inSolioNoOpen(w);
          check('5 two assignments land in Solio without the chooser',r.ok&&s0.ok,{...r.state,...s0});await captureSizes(w,'entry-solio-two-spaces');
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          const fan=await fanSpaces(w);check('5 the fan lists Solio and both spaces',JSON.stringify(fan)==='["solio","workspace","pulse"]',{fan});
          await w.js("document.querySelector('.fan-go[data-go=\"pulse\"]').focus()");await key(w,'Return');
          const p=await until(w,s=>!s.fan&&s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);const c=await calls(w);
          check('5 Enter in the fan opens PULSE only',p.ok&&c.includes('open:/pulse-app/')&&!c.includes('open:/'),{...p.state,calls:c});
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          await click(w,'.fan-go[data-go="solio"]');const s2=await until(w,s=>s.ui==='app'&&!s.fan);let inSolio=null;for(let i=0;i<100&&!inSolio?.ok;i++){inSolio=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]'),say=document.querySelector('#portal-entry [data-room=solio-oneclick] [data-oc-title]');return {ok:!!r&&!r.hidden&&!!say&&say.textContent.trim().length>0,hidden:r?.hidden,say:(say?.textContent||'').trim().slice(0,40),rooms:[...document.querySelectorAll('#portal-entry [data-room]')].filter(x=>!x.hidden).map(x=>x.dataset.room)};})()");if(!inSolio.ok)await wait(60);}check('5 going to Solio from the fan',s2.ok&&inSolio.ok,{...s2.state,...inSolio});
          // 방문자와 사이트에 적다 만 주소는 다른 공간에 다녀오셔도 그대로다
          const hop=async to=>{await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await click(w,`.fan-go[data-go="${to}"]`);await until(w,s=>s.ui==='app'&&!s.fan);await wait(600);};
          const sites=await todayRow(w,'site-watch');await wait(800);await w.js("document.querySelector('#portal-entry [data-std-face] [name=url]').value='적던 주소';true");
          await hop('pulse');const afar=await w.js("document.documentElement.dataset.orbBand||''");await hop('solio');const typed=await w.js("document.querySelector('#portal-entry [data-std-face] [name=url]').value");
          check('5 what was being typed in 방문자와 사이트 is still there after a visit to PULSE',sites&&afar==='pulse'&&typed==='적던 주소',{sites,afar,typed});
          w.win.destroy();
        }
        // 5-2. 배정이 둘이고 구독이 없는 회원도 곧바로 솔리오의 첫 문장을 본다
        if(only('5-2')){
          const w=await open();await boot(w,{assignment:{status:'resolved',destinations:['/','/pulse-app/'],unavailable:[]},subs:subsNone},{restore:signedIn('none')});
          const s=await until(w,st=>st.mode==='app'&&st.ui==='app',{timeout:12000});await wait(600);check('5 two assignments go straight to Solio',s.ok&&(await text(w,'[data-say]'))==='아직 연결한 AI 구독이 없습니다.',s.state);
          await capture(w,'solio-none');
          // 「구독 연결하기」 → 계정 관리 방, 「계정 더하기」 줄을 연 채로(2단계 둘째 조각 설계 9.1)
          await click(w,'[data-orb-act="connect"]');await wait(600);
          const add=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=manage]'),b=r?.querySelector('button.row[data-key=\"add\"]');return {shown:!!r&&!r.hidden,open:!!b&&b.classList.contains('opened')&&b.classList.contains('pin'),say:(r?.querySelector('[data-aside-text]')||{}).textContent||'',mode:document.documentElement.dataset.orbClient};})()");
          check('9 「구독 연결하기」 opens the account management room with 「계정 더하기」 open',add.shown&&add.open&&add.say==='아직 연결한 계정이 없습니다.'&&add.mode==='app',add);await capture(w,'manage-none');
          w.win.destroy();
        }
        // 6. 배정 확인 실패 넷: 회사 공간을 확인하지 못해도 로그인을 붙잡지 않고 솔리오로 간다. 펼침에는 확인된 공간만 선다(유호님 11-21)
        if(only('6'))for(const [status,assignment,want] of [['partial',{status:'partial',destinations:['/'],unavailable:['pulse']},['solio','workspace']],['login_required',{status:'login_required',destinations:[],unavailable:[]},['solio']],['account_mismatch',{status:'account_mismatch',destinations:[],unavailable:[]},['solio']],['unavailable',{status:'unavailable',destinations:[],unavailable:['workspace','pulse']},['solio']]]){
          const w=await open();await boot(w,{assignment,subs:subsNone},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);const s0=await inSolioNoOpen(w);
          check('6 '+status+' still lands in Solio with no chooser or retry screen',r.ok&&s0.ok,{...r.state,...s0});
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          const fan=await fanSpaces(w);check('6 '+status+' lists only confirmed spaces in the fan',JSON.stringify(fan)===JSON.stringify(want),{fan});
          // 펼침이 까닭 한 줄과 「다시 확인」을 둔다. 다시 확인이 배정을 확인하면 공간이 서고 까닭이 사라진다. 회사 공간은 열지 않는다(PC 검수 F1, 유호님 11-21 「다 고쳐야지」)
          // 회사 로그인이 끊긴 회원에게는 다시 로그인하라고 말한다(0.5.4 후보 Fable F1)
          const lead=status==='partial'?'회사 공간 가운데 일부를 확인하지 못했습니다.':status==='account_mismatch'?'회사 공간이 다른 계정으로 로그인되어 있어 확인하지 못했습니다.':status==='login_required'?'회사 공간에서 이 로그인을 확인하지 못했습니다. 로그아웃한 뒤 다시 로그인해 주세요.':'회사 공간 배정을 확인하지 못했습니다.';
          const note=()=>w.js("(()=>{const l=document.querySelector('#portal-entry [data-fan-lead]'),b=document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]');return {lead:l?.textContent||'',leadShown:!!l&&getComputedStyle(l).display!=='none',role:l?.getAttribute('role')||'',recheck:b?.textContent||'',recheckShown:!!b&&getComputedStyle(b).display!=='none'};})()");
          const n1=await note();check('6 '+status+' shows the reason and 「다시 확인」 in the fan',n1.lead===lead&&n1.leadShown&&n1.role==='status'&&n1.recheck==='다시 확인'&&n1.recheckShown,n1);
          await captureSizes(w,'fan-check-'+status);
          await w.js("window.__orbFixture.setAssignment({status:'resolved',destinations:['/','/pulse-app/'],unavailable:[]})");
          // 자판으로 누른다. 끝나면 「다시 확인」 단추가 빠져도 초점이 펼침 안의 공간 단추에 남는다(fix-all 화면 Fable F2, 0.5.4 후보 카본 B1)
          // 알림 줄 둘(오류 · 까닭)이 다시 짓는 동안 떼어지지 않는지 본다. 떼었다 붙이면 낭독기가 새 글을 놓친다(카본 A1)
          await w.js("(()=>{window.__qaLeadRemoved=false;new MutationObserver(ms=>{for(const m of ms)for(const n of m.removedNodes)if(n.matches?.('[data-fan-lead],[data-fan-error]'))window.__qaLeadRemoved=true;}).observe(document.querySelector('#portal-entry [data-orb-fan]'),{childList:true});})()");
          await w.js("document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]').focus()");await key(w,'Return');let after=null;for(let i=0;i<60;i++){after=await fanSpaces(w);if(after.length===4)break;await wait(60);}
          await wait(120);
          const n2=await note(),c=await calls(w),fo=await w.js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const a=document.activeElement,f=document.querySelector('#portal-entry [data-orb-fan]');r({inFan:!!a&&!!f&&f.contains(a),go:a?.dataset?.go||'',tag:a?.tagName||''});})))");
          check('6 '+status+' 「다시 확인」 confirms both spaces, says so in the status line, drops the button and opens nothing',JSON.stringify(after)==='["solio","workspace","pulse"]'&&n2.lead==='회사 공간 배정을 다시 확인했습니다.'&&n2.leadShown&&!n2.recheckShown&&!c.some(x=>x.startsWith('open:')),{after,...n2,calls:c});
          check('6 '+status+' keyboard focus stays on a space in the fan after 「다시 확인」',fo.inFan&&fo.go==='solio',fo);
          check('6 '+status+' the status and error lines stay in place while the fan is rebuilt',(await w.js('window.__qaLeadRemoved'))===false);
          w.win.destroy();
        }
        // 6-2. 들어가 있는 Workspace가 「다시 확인」으로 배정에서 빠지면, 닫힌 방의 「다시 열기」 대신 까닭과 「솔리오로」가 선다(fix-all 화면 Fable F1)
        if(only('6-2')){
          const w=await open();await boot(w,{assignment:{status:'partial',destinations:['/'],unavailable:['pulse']},subs:subsNone},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          await click(w,'.fan-go[data-go="workspace"]');let band=null;for(let i=0;i<100&&band!=='workspace';i++){band=await w.js('document.documentElement.dataset.orbBand||""');if(band!=='workspace')await wait(60);}
          let arrived=false;for(let i=0;i<150&&!arrived;i++){arrived=await w.js("(()=>{const v=document.getElementById('qa-workspace-view');return !!v&&Math.round(v.getBoundingClientRect().top)===56;})()");if(!arrived)await wait(40);}
          await w.js('window.__orbFixture.setWorkspaceOpen(false)');await wait(400);
          const room=()=>w.js("(()=>{const q=s=>document.querySelector('#portal-entry '+s),b=q('[data-room=space] [data-orb-act]');return {shown:!!q('[data-room=space]')&&!q('[data-room=space]').hidden,say:(q('[data-space-say]')||{}).textContent||'',then:(q('[data-space-then]')||{}).textContent||'',btn:b?.textContent||'',act:b?.dataset.orbAct||'',btnShown:!!b&&!b.hidden};})()");
          const r1=await room();check('6-2 a closed Workspace room offers 「다시 열기」 before the recheck',r1.shown&&r1.say==='Workspace가 닫혔습니다.'&&r1.btn==='다시 열기'&&r1.act==='reopen-space'&&r1.btnShown,r1);
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          await w.js("window.__orbFixture.setAssignment({status:'resolved',destinations:[],unavailable:[]})");
          await w.js("document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]').focus()");await key(w,'Return');let after=null;for(let i=0;i<60;i++){after=await fanSpaces(w);if(after.length===2)break;await wait(60);}
          await wait(120);
          const fo=await w.js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const a=document.activeElement,f=document.querySelector('#portal-entry [data-orb-fan]');r({inFan:!!a&&!!f&&f.contains(a),go:a?.dataset?.go||'',tag:a?.tagName||'',cls:String(a?.className||''),act:a?.dataset?.orbAct||'',lead:(document.querySelector('#portal-entry [data-fan-lead]')||{}).textContent||''});})))");
          check('6-2 the recheck that takes Workspace away leaves only Solio, says so and keeps the focus in the fan',JSON.stringify(after)==='["solio"]'&&fo.inFan&&fo.go==='solio'&&fo.lead==='회사 공간 배정을 다시 확인했습니다.',{after,...fo});
          await captureSizes(w,'fan-withdrawn');
          await key(w,'Escape');await wait(500);
          const r2=await room();check('6-2 the room now says there is no Workspace assignment and offers 「솔리오로」, without moving by itself',r2.shown&&r2.say==='이 계정에는 Workspace 배정이 없습니다.'&&r2.then==='솔리오로 돌아가 이어 가 주세요.'&&r2.btn==='솔리오로'&&r2.act==='room-solio'&&r2.btnShown,r2);
          await captureSizes(w,'room-withdrawn');
          await click(w,'[data-room=space] [data-orb-act="room-solio"]');let solio=false;for(let i=0;i<150&&!solio;i++){solio=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&!!r.querySelector('[data-tl]')&&document.querySelector('#portal-entry .orb-stage').dataset.prog==='oneclick';})()");if(!solio)await wait(40);}
          const c=await calls(w);check('6-2 「솔리오로」 goes to Solio and opens nothing more',solio&&c.filter(x=>x==='open:/').length===1&&!c.includes('workspace-open'),{solio,calls:c});
          w.win.destroy();
        }
        // 6-3. 조회 중 사람이 펼침 밖으로 옮긴 초점은 끝나도 빼앗지 않는다(pc-fan-followups Fable F2).
        // 마우스로 누른 「다시 확인」이 다 확인되어 초점이 공간 단추로 돌아가도 그 공간을 가리킨 모습이 되지 않는다(Fable F3).
        // 이 확인 창은 초점을 갖지 않아 focusin이 돌지 않으므로, F3의 막이는 이 장면이 아니라 코드로만 확인했다
        if(only('6-3')){
          const w=await open();await boot(w,{assignment:{status:'unavailable',destinations:[],unavailable:['workspace','pulse']},subs:subsNone},{restore:signedIn('none')});
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(600);
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);
          await w.js('window.__orbFixture.holdAssignment()');
          await w.js("document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]').focus()");await key(w,'Return');await wait(300);
          await w.js("document.querySelector('#portal-entry .here-orb').focus()");
          await w.js('window.__orbFixture.releaseAssignment()');await wait(700);
          const f1=await w.js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const a=document.activeElement,b=document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]');r({orb:a?.classList?.contains('here-orb')||false,cls:String(a?.className||''),recheckOn:!!b&&!b.disabled});})))");
          check('6-3 focus moved outside the fan during the lookup stays there afterwards',f1.orb&&f1.recheckOn,f1);
          await w.js("window.__orbFixture.setAssignment({status:'resolved',destinations:['/','/pulse-app/'],unavailable:[]})");
          // 실제 마우스 입력으로 누른다(누르면 단추가 초점을 받는다)
          const pt=await w.js("(()=>{const r=document.querySelector('#portal-entry [data-foot=\"recheck-spaces\"]').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()");
          for(const type of ['mouseMove','mouseDown','mouseUp'])w.win.webContents.sendInputEvent({type,x:pt.x,y:pt.y,button:'left',clickCount:1});
          // 목록이 늘며 밀린 자리의 공간이 손 아래에 오지 않게 손을 방 쪽으로 뺀다. 그래야 초점을 돌려놓은 일만 본다
          w.win.webContents.sendInputEvent({type:'mouseMove',x:pt.x+700,y:pt.y+500});
          let after=null;for(let i=0;i<60;i++){after=await fanSpaces(w);if(after.length===4)break;await wait(60);}
          await wait(200);
          const f2=await w.js("(()=>{const a=document.activeElement,f=document.querySelector('#portal-entry [data-orb-fan]');return {inFan:!!a&&!!f&&f.contains(a),go:a?.dataset?.go||'',hot:[...document.querySelectorAll('#portal-entry .fan-go.hot')].map(b=>b.dataset.go)};})()");
          check('6-3 a mouse 「다시 확인」 that confirms both spaces moves the focus into the fan (the no-light guard is held by a source test: this window gets no focusin)',JSON.stringify(after)==='[\"solio\",\"workspace\",\"pulse\"]'&&f2.inFan&&f2.hot.length===0,{after,...f2});
          w.win.destroy();
        }
        // 8. error · enter-error, 다시 시도 뒤 checking에 글이 없다, unconfigured
        if(only('8')){
          const w=await open();await boot(w,{subs:subsNone},{restore:{configured:true,status:'error',signedIn:false,sessionGeneration:2,error:{code:'NETWORK',message:'계정 연결 상태를 확인하지 못했어요.',retryable:true}}});
          const r=await until(w,s=>s.phase==='error'&&s.ui==='ask');const acts=await w.js("[...document.querySelectorAll('[data-ask-actions] button')].map(b=>b.textContent)");
          check('8 error shows retry and a new sign-in',r.ok&&JSON.stringify(acts)==='["다시 시도","새로 로그인"]',{...r.state,acts});await capture(w,'error');
          // 다음 계정 확인을 붙잡아 두고 눌러, 확인 단계에 글이 없는지 실제로 본다(카본 C2)
          await w.js('window.__orbFixture.holdAuth()');
          // 사람처럼 「다시 시도」에 초점을 두고 Enter로 누른다. 두 장 뒤에도 초점이 얼굴 안에 남아야 한다(지금 얼굴의 「다시 시도」 초점 고침과 같은 약속, 11-16 토큰 세션 전달)
          await w.js("document.querySelector('[data-portal-action=\"retry-auth\"]').focus()");await key(w,'Return');
          const ch=(await until(w,s=>s.phase==='checking',{timeout:3000})).state;
          check('8 the retry check shows no text',ch?.phase==='checking'&&ch.ui==='none',ch);
          const fo=await w.js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const a=document.activeElement,p=document.getElementById('portal-entry');r({inside:!!a&&a!==document.body&&p.contains(a),tag:a?.tagName||null,cls:String(a?.className||'')});})))");
          check('8 focus stays inside the face two frames after 「다시 시도」',fo.inside,fo);
          await w.js('window.__orbFixture.restore('+JSON.stringify({configured:true,status:'error',signedIn:false,sessionGeneration:3,error:{code:'NETWORK',message:'계정 연결 상태를 확인하지 못했어요.',retryable:true}})+')');
          const back=await until(w,s=>s.phase==='error'&&s.ui==='ask',{timeout:4000});check('8 the held check ends back on the error scene',back.ok,back.state);
          w.win.destroy();
        }
        if(only('8')){
          const w=await open();await boot(w,{subs:subsNone},{restore:{configured:false,status:'signed-out',signedIn:false,sessionGeneration:1,error:{code:'AUTH_NOT_CONFIGURED',message:'로그인 설정을 찾지 못했어요.'}}});
          const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');
          const vis=await w.js("({signin:getComputedStyle(document.querySelector('.ask-ways')).display,signup:document.querySelector('[data-orb-act=signup]').hidden,code:getComputedStyle(document.querySelector('.invite')).display,unconf:document.querySelector('[data-ask-unconf]').textContent})");
          check('8 unconfigured hides sign-in and sign-up and keeps the code field',r.ok&&vis.signin==='none'&&vis.signup&&vis.code!=='none'&&vis.unconf==='로그인 설정을 찾지 못했습니다. synk.im에서 PC 앱을 다시 받아 설치해 주세요.',{...r.state,...vis});await capture(w,'unconfigured');
          w.win.destroy();
        }
        // 8-2. 솔리오 첫 화면: 6시간 넘은 값을 스스로 다시 읽음
        if(only('8-2')){
          const w=await open();await boot(w,{subs:subsOld},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(400);
          const c=await calls(w);check('8 values older than an hour are read again once on entry',r.ok&&c.filter(x=>x==='subs-check').length===1&&(await text(w,'[data-read]'))==='방금 읽은 값입니다.',{calls:c,read:await text(w,'[data-read]')});
          w.win.destroy();
        }
        // 8-2. 다시 읽기가 실패하면 차례 4의 글, 판 파일이 잠깐 바쁘면 1초 뒤 한 번 다시 읽는다
        if(only('8-2')){
          const w=await open();await load(w);await w.js('window.__orbFixture.setCheckResult('+JSON.stringify({ok:false,code:'READ_FAILED'})+')');
          const subsStale={...subsReady,check:{at:now-7*H}};
          await w.js('window.__orbFixture.configure('+JSON.stringify({subs:subsStale})+')');await w.js('window.__orbFixture.restore('+JSON.stringify(signedIn('none'))+')');
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(500);
          check('8 a failed reread over six hours says it could not read now',r.ok&&(await text(w,'[data-then]'))==='지금은 새로 읽지 못했습니다. 잠시 뒤 「다시 읽기」를 눌러 주세요.',{say:await text(w,'[data-say]'),then:await text(w,'[data-then]')});
          w.win.destroy();
        }
        if(only('8-2')){
          const w=await open();await boot(w,{subs:subsReady,subsFail:1},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});
          let snaps=0;for(let i=0;i<40;i++){snaps=(await calls(w)).filter(x=>x==='subs-snapshot').length;if(snaps>=2)break;await wait(100);}await wait(200);
          check('8 a busy board is read again once about a second later',r.ok&&snaps===2&&(await text(w,'[data-say]')).length>0&&!(await text(w,'[data-say]')).includes('읽지 못했습니다'),{snaps,say:await text(w,'[data-say]')});
          w.win.destroy();
        }
        // 8-3. 들어온 회원이 아직 구독을 읽지 못한 채 계정 연결 오류를 겪는다: 손님 문장이 아니라 「계정 연결을 확인하지 못했습니다.」와 「다시 확인」이 뜬다.
        //      Enter로 누르면 확인하는 동안에도 단추와 초점이 남고, 연결이 돌아오면 읽는다(Fable 설계 검토 3차 P2-1, 다시 검수 -d)
        if(only('8-3')){
          const errorAuth={configured:true,status:'error',signedIn:false,sessionGeneration:11,error:{code:'NETWORK',message:'계정 연결 상태를 확인하지 못했어요.',retryable:true}};
          const w=await open();await boot(w,{subs:null},{restore:signedIn('none')});
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(400);
          await w.js('window.__orbFixture.setAuth('+JSON.stringify(errorAuth)+')');await wait(500);
          const say=await text(w,'[data-say]'),then=await text(w,'[data-then]');
          const btn=await w.js("(()=>{const b=document.querySelector('[data-orb-act=\"recheck-auth\"]'),st=document.querySelector('[data-solio-status]');return {hidden:!b||b.hidden,label:b?.textContent||'',status:st?.textContent||'',statusRole:st?.getAttribute('role')||''};})()");
          check('8-3 a member waiting on an account error sees the error wait and 「다시 확인」, not the guest sentence',r.ok&&say==='계정 연결을 확인하지 못했습니다.'&&then==='연결되면 구독별 남은 양을 읽습니다.'&&!btn.hidden&&btn.label==='다시 확인'&&btn.statusRole==='status'&&btn.status==='계정 연결을 확인하지 못했습니다. 연결되면 구독별 남은 양을 읽습니다.',{say,then,btn});await capture(w,'solio-auth-wait');
          // 「다시 확인」은 구독 방에 선다. 첫 화면은 원클릭 콕핏이라 보이는 길(콕핏의 「AI 구독과 남은 한도」 줄)로 그 방을 연 뒤 자판으로 누른다
          await mustRoom(w,'subs','8-3');
          await w.js('window.__orbFixture.holdAuth()');
          await w.js("document.querySelector('[data-orb-act=\"recheck-auth\"]').focus()");await key(w,'Return');await wait(200);
          const during=await w.js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const a=document.activeElement,b=document.querySelector('[data-orb-act=\"recheck-auth\"]');r({focusOnButton:a===b,buttonShown:!!b&&!b.hidden,unavailable:b?.getAttribute('aria-disabled')==='true',say:(document.querySelector('[data-say]')?.textContent||'').trim()});})))");
          check('8-3 while checking, 「다시 확인」 stays focused and shown but unavailable',during.focusOnButton&&during.buttonShown&&during.unavailable&&during.say==='계정 연결을 다시 확인하고 있습니다.',during);
          await w.js('window.__orbFixture.configure('+JSON.stringify({subs:subsReady})+')');await w.js('window.__orbFixture.restore('+JSON.stringify(signedIn('none'))+')');
          let back='';for(let i=0;i<60;i++){back=await text(w,'[data-say]');if(back&&!back.startsWith('계정 연결'))break;await wait(100);}
          check('8-3 when the account comes back, Solio reads and shows the subscriptions',!!back&&!back.startsWith('계정 연결')&&!back.startsWith('로그인하면'),{say:back});
          w.win.destroy();
        }
        // 14. 0.4.95 원천 후보 카본 P2: 로고의 낭독 이름, 라이브 영역, 기다리는 동안의 inert, 제목에서 Shift+Tab, 낮은 창의 솔리오 방, 줄 없을 때 단추 자리
        if(only('14')){
          const w=await open();await boot(w,{subs:subsReady},{restore:signedOut});
          const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');
          const a=await w.js("(()=>{const p=document.getElementById('portal-entry'),box=p.querySelector('[data-ask-status-box]');return {mark:p.querySelector('.mark')?.getAttribute('aria-label')||'',boxRole:box?.getAttribute('role')||'',statusRole:p.querySelector('[data-ask-status]')?.getAttribute('role')||'',errorRole:p.querySelector('#portal-invite-error')?.getAttribute('role')||'',actsInLive:!!p.querySelector('[role=status] [data-ask-actions]'),boxInert:!!box?.inert,waysInert:!!p.querySelector('.ask-ways')?.inert};})()");
          // 「싱크」 글자 로고는 11-26 유호님 「싱ㅋ 이것도 이제 별로야. 삭제시켜줘」로 걷었다. 이름 없는 빈 로고가 남지 않았는지만 본다
          check('14 no leftover logo, live regions, and inert status box while not waiting',r.ok&&a.mark===''&&a.boxRole===''&&a.statusRole==='status'&&a.errorRole==='alert'&&!a.actsInLive&&a.boxInert&&!a.waysInert,a);
          await w.js("document.querySelector('#portal-entry [data-orb-heading]').focus()");
          w.win.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab',modifiers:['shift']});w.win.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab',modifiers:['shift']});await wait(150);
          const tr=await w.js("(()=>{const a=document.activeElement,p=document.getElementById('portal-entry');return {inside:!!a&&p.contains(a)&&a!==p.querySelector('[data-orb-heading]'),tag:a?.tagName||null,cls:String(a?.className||'')};})()");
          check('14 Shift+Tab from the heading stays inside the face',tr.inside,tr);
          await click(w,'[data-orb-act="signin"]');const sw=await until(w,s=>!!s.wait,{timeout:3000});
          const b=await w.js("(()=>{const p=document.getElementById('portal-entry');return {boxInert:!!p.querySelector('[data-ask-status-box]').inert,waysInert:!!p.querySelector('.ask-ways').inert,signupInert:!!p.querySelector('.signup').inert,formInert:!!p.querySelector('[data-portal-pane=invite]').inert};})()");
          check('14 while waiting the ask fields are inert and the status box is not',sw.ok&&b.waysInert&&b.signupInert&&b.formInert&&!b.boxInert,b);
          w.win.destroy();
          const w2=await open();await boot(w2,{subs:subsReady},{restore:signedIn('none')});
          const r2=await until(w2,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});w2.win.setContentSize(960,560);await wait(700);
          // 첫 화면(오늘)과 구독 방 모두 작은 구 아래에서 창 안에 든다(12-13부터 첫 화면은 오늘이다)
          const roomGeo=room=>w2.js(`(()=>{const r=document.querySelector('#portal-entry .room[data-room=${room}]').getBoundingClientRect(),h=document.querySelector('#portal-entry .here-orb').getBoundingClientRect();return {room:'${room}',top:Math.round(r.top),bottom:Math.round(r.bottom),hereBottom:Math.round(h.bottom),inner:innerHeight};})()`);
          // 오늘의 목록 판과 자세히 판, 아래 상태줄의 합친 상자를 잰다. 두 판은 저마다 안에서 스크롤하므로 창 밖으로 나가지 않는다
          const g0=await w2.js(`(()=>{const room=document.querySelector('#portal-entry .room[data-room=solio-oneclick]'),h=document.querySelector('#portal-entry .here-orb').getBoundingClientRect();let t=Infinity,b=-Infinity;for(const e of room.querySelectorAll('.tl-list,.tl-detail,.tl-foot')){if(!e.getClientRects().length)continue;const r=e.getBoundingClientRect();if(!r.height)continue;t=Math.min(t,r.top);b=Math.max(b,r.bottom);}return {room:'solio-oneclick',top:Math.round(t),bottom:Math.round(b),hereBottom:Math.round(h.bottom),inner:innerHeight};})()`);
          // 960×560은 앱 최소 창(960×680)보다 낮다
          check('14 at 960x560 오늘 starts below the small orb and stays inside the window',r2.ok&&g0.top>=g0.hereBottom-1&&g0.bottom>g0.top&&g0.bottom<=g0.inner+1,g0);await capture(w2,'today-960x560');
          await mustRoom(w2,'subs','14');w2.win.setContentSize(960,560);await wait(500);
          const g=await roomGeo('solio');
          check('14 at 960x560 the Solio room stays below the small orb and inside the window',r2.ok&&g.top>=g.hereBottom-1&&g.bottom<=g.inner+1&&g.bottom>g.top,g);await capture(w2,'solio-960x560');
          w2.win.destroy();
          const w3=await open();await boot(w3,{subs:subsNone},{restore:signedIn('none')});
          const r3=await until(w3,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(500);await mustRoom(w3,'subs','14 no rows');
          const al=await w3.js("(()=>{const s=document.querySelector('#portal-entry [data-room=solio] .say').getBoundingClientRect(),b=document.querySelector('#portal-entry [data-orb-act=connect]').getBoundingClientRect();return {sayLeft:Math.round(s.left),btnLeft:Math.round(b.left),btnShown:b.width>0};})()");
          check('14 with no rows the action button sits under the sentence',r3.ok&&al.btnShown&&Math.abs(al.btnLeft-al.sayLeft)<40,al);await capture(w3,'solio-none-button');
          w3.win.destroy();
        }
        // 13. 다시 켬, 로그인 복원이 3초 늦음: 그동안 구가 스스로 커지거나 묻는 화면이 비치지 않는다
        if(only('13')){
          const part='orb-qa-slow-'+Date.now();
          let w=await open({partition:part});await load(w);await w.js("localStorage.setItem('synk.orb.returning','1');true");w.win.destroy();
          w=await open({partition:part});const t0=Date.now();await load(w);await w.js('window.__orbFixture.configure('+JSON.stringify({subs:subsReady})+')');
          setTimeout(()=>{w.js('window.__orbFixture.restore('+JSON.stringify(signedIn('none',2))+')').catch(()=>{});},3000);
          const seen=[];let arrived=null;const tEnd=Date.now()+12000;
          while(Date.now()<tEnd){const s=await w.js("(()=>{const st=document.querySelector('.orb-stage');const ask=document.querySelector('[data-layer=ask]');return {phase:document.getElementById('portal-entry')?.dataset.portalState,ui:st?.dataset.ui,askVisible:ask?getComputedStyle(ask).visibility!=='hidden':false,mode:document.documentElement.dataset.orbClient};})()");seen.push(s);if(s.mode==='app'&&s.ui==='app'){arrived=Date.now()-t0;break;}await wait(50);}
          check('13 a three-second restore never zooms the orb or shows the ask scene',arrived!==null&&!seen.some(s=>s.askVisible||s.phase==='auth'||s.phase==='zooming'),{arrivedMs:arrived,phases:[...new Set(seen.map(s=>s.phase))]});
          w.win.destroy();
        }
        // 12. 검사 실행 길: 값이 참일 때만 들어간다
        if(only('12')){
          const w=await open();await boot(w,{env:{qaGuestEntry:true},subs:null},{restore:signedOut});await until(w,s=>s.phase==='auth'&&s.ui==='ask');
          await w.js("document.getElementById('portal-entry').dispatchEvent(new CustomEvent('synk:qa-guest-entry'))");
          const r=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});
          check('12 QA guest path reaches Solio with the guest line',r.ok&&(await text(w,'[data-say]'))==='로그인하면 구독별 남은 양이 여기에 보입니다.',{...r.state,say:await text(w,'[data-say]')});await capture(w,'qa-guest');
          await click(w,'.here-orb');await until(w,s=>s.fan);check('12 the guest fan has only 「설정」',JSON.stringify(await w.js("[...document.querySelectorAll('.fan-foot button')].map(b=>b.textContent)"))==='["설정"]');await key(w,'Escape');await until(w,s=>!s.fan);await captureSizes(w,'guest-room');
          // 손님도 설정 방에 온다. 회원에게만 있는 칸(구독 팁, 플레저 PC 알림)은 없고, 쓰던 글 되살리기 줄은 누구에게도 없다(PC 0.5.0 설계 4.2-4).
          // 「이 PC」 줄은 11-24부터 손님에게도 선다(PC 진단 설계 8.1). 이 PC는 회원에게만 재므로 손님의 줄은 지금 값만 말하고(PC 0.5.11), 설정 방을 열어도 다시 재기를 부르지 않는다
          await click(w,'.here-orb');await until(w,s=>s.fan);await wait(500);await w.js("document.querySelector('.fan [data-foot=settings]').focus()");await click(w,'.fan [data-foot="settings"]');await wait(800);
          const gq="(k=>[...document.querySelectorAll('#portal-entry [data-room=settings] button.row[data-key]')].find(b=>b.dataset.key===k))";
          const gs=await w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room=settings]'),q=${gq};const more=q('notice')?.nextElementSibling;return {shown:!!r&&!r.hidden,rows:[...r.querySelectorAll('button.row[data-key]')].map(b=>b.dataset.key),tips:!!more?.querySelector('[data-room-act=tips]'),care:!!more?.querySelector('[data-room-act=care]'),pc:q('pc')?.querySelector('.mid')?.textContent||''};})()`);const gc=await calls(w);
          check('12 a guest opens the settings room without the tip and PLEASURE switches, and with no draft line; the PC line only says what is known',gs.shown&&JSON.stringify(gs.rows)==='["update","pc","start","key","view","notice"]'&&!gs.tips&&!gs.care&&gs.pc==='아직 재지 않았습니다'&&gc.includes('pc-snapshot')&&!gc.includes('pc-again'),{...gs,pcCalls:gc.filter(c=>c.startsWith('pc-'))});
          await w.js(`(()=>{const b=${gq}('notice');b.click();return true;})()`);await wait(400);
          check('12 a guest sends no PLEASURE notification change',!(await calls(w)).some(c=>c.startsWith('care-configure')));
          for(const [W,Hh] of sizes){w.win.setContentSize(W,Hh);await wait(380);await w.js(`${gq}('notice').scrollIntoView({block:'start'})`);await wait(150);await capture(w,`guest-settings-${W}`);}
          w.win.setContentSize(1440,900);await wait(300);
          w.win.destroy();
        }
        // 점검실 | 사무실 2축과 두 원클릭 콕핏(2026-12-07 docs/디자인/솔리오_점검실사무실원클릭_20261207/설계.md).
        // 머리 탭과 하위 탭으로 두 콕핏을 오가고, 오른쪽 줄을 누르면 상세 화면(내 PC 진단 곁방 · 구독과 정산 · 방문자와 사이트)이 열린다.
        // 창 크기마다 가로 넘침, 하위 탭 줄과 콕핏 · 곁방의 겹침, 새 화면 글의 가운뎃점 · 줄표 · 개발자 말을 잰다
        if(only('checkup')&&mode==='main'){
          // 점검 줄이 여는 방(2026-12-15 한 목록으로 고쳐 씀). 옛 4축 탭과 두 원클릭 콕핏, 묶음 시트는 걷혔다: 오늘의 줄과 「괜찮은 것」 판이 내 PC 진단, 구독과 정산, 방문자와 사이트를 열고,
          // 그 방 위에 「‹ 오늘」 줄이 서며 Esc나 「‹ 오늘」로 돌아온다. 오늘 화면 자체는 today 흐름(solio-today-browser-check.cjs)이 맡는다.
          // 커스텀 목록은 1단계부터 화면에 서지 않고(저장값은 그대로, tests/solio-custom-menu.test.mjs), 디자인실은 「내 가게」 자리가 되어 디자인 스튜디오와 내보내기 꾸러미 탭이 빠졌다
          const errs0=consoleErrors.length;
          const w=await open();await boot(w,{subs:subsReady},{restore:signedIn('none')});
          await w.js('window.__orbFixture.resetOneclick()');
          await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:12000});await wait(1600);
          const look=()=>w.js(`(()=>{const q=s=>document.querySelector('#portal-entry '+s),st=q('.orb-stage'),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden'&&getComputedStyle(n).display!=='none';
            const box=n=>{if(!vis(n))return null;const r=n.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),left:Math.round(r.left),right:Math.round(r.right)};};
            const ck=q('[data-room=solio-oneclick]'),sn=q('[data-office-subnav]'),pc=q('[data-room=pc]'),rt=q('[data-runtime-bar="subs"]'),sp=q('[data-std-face]'),say=q('[data-room=solio] > .say');
            return {prog:st.dataset.prog||null,aside:vis(pc),today:vis(q('[data-room=solio-oneclick] [data-tl]')),back:vis(sn)?(sn.querySelector('.subnav-back')?.textContent||'').trim():'',
              seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>b.dataset.orbArg+':'+b.textContent.trim()+':'+b.getAttribute('aria-selected')),
              sub:vis(sn)?[...sn.querySelectorAll('[data-orb-arg]')].map(b=>b.dataset.orbArg+':'+b.textContent.trim()+':'+b.getAttribute('aria-current')):[],subLabel:sn?.getAttribute('aria-label')||'',
              cockpit:vis(ck),ckLabel:ck?.getAttribute('aria-label')||'',ckRows:vis(ck)?[...ck.querySelectorAll('[data-ck-open]')].map(b=>({key:b.dataset.ckOpen,no:b.querySelector('.ck-no')?.textContent,title:b.querySelector('.ck-t')?.textContent,word:b.querySelector('.ck-word')?.textContent})):[],
              cta:(ck?.querySelector('[data-ck-run]')?.textContent||'').trim(),
              subBox:box(sn),ckBox:box(ck?.querySelector('.ck')),ckStageBox:box(ck?.querySelector('.ck-stage')),ckAreasBox:box(ck?.querySelector('.ck-areas')),pcBox:box(pc),pcFirst:box(pc?.querySelector('[data-aside-say],.say')),
              hy:vis(pc?.querySelector('.pa-hy'))?pc.querySelector('.pa-hy').textContent:'',
              rtb:vis(rt)?rt.textContent:'',rtbBox:box(rt),sayBox:box(say),
              sp:vis(sp)?sp.textContent:'',spRows:vis(sp)?[...sp.querySelectorAll('.sfv-row')].map(r=>r.querySelector('.sfv-name').textContent+'|'+r.querySelector('.sfv-word').textContent):[],
              scrollW:document.documentElement.scrollWidth,innerW:innerWidth};})()`);
          // 새 화면의 글: 두 콕핏, 하위 탭, AI 도구 줄, 사이트 점검, 비밀키 위생에 가운뎃점 · 줄표 · 개발자 말이 없다
          const banned=()=>w.js(`(()=>{const out=[];for(const s of ['[data-room=solio-oneclick]','[data-office-subnav]','[data-runtime-bar]','[data-std-face]','.pa-hy','[data-orb-seg]']){for(const n of document.querySelectorAll('#portal-entry '+s)){if(n.closest('[hidden]'))continue;const t=n.textContent+' '+[...n.querySelectorAll('[aria-label]')].map(x=>x.getAttribute('aria-label')).join(' ')+' '+(n.getAttribute('aria-label')||'');if(/[·—]|Claude\\s*Code/.test(t))out.push(s+': '+(t.match(/.{0,30}(?:[·—]|Claude\\s*Code).{0,30}/)||[''])[0]);}}return out;})()`);
          const openRow=async k=>{const r=await todayRow(w,k);await wait(800);return r;};
          const backToday=async()=>{const x=await pressReachable(w,'#portal-entry [data-office-subnav] .subnav-back');await wait(600);return x;};
          let v=await look();
          check('checkup-1 Solio opens on 오늘 with no head axis tabs and no old cockpit rows',v.prog==='oneclick'&&v.today&&v.seg.length===0&&v.ckRows.length===0,{prog:v.prog,today:v.today,seg:v.seg,ckRows:v.ckRows});
          // 오늘의 보안과 저장 공간 줄 → 내 PC 진단 곁방: 비밀키 위생과 AI 캐시 구역, 위에 「‹ 오늘」 줄, 닫으면 오늘
          const o4=await openRow('pc');v=await look();
          check('checkup-4 the 오늘 row 내 PC 보안 opens 내 PC 진단 with the 비밀키 유출 위생과 AI 캐시 section and the 「‹ 오늘」 bar above it',o4&&v.aside&&/비밀키 유출 위생과 AI 캐시/.test(v.hy)&&v.back==='오늘',{o4,aside:v.aside,hy:v.hy.slice(0,160),sub:v.sub,back:v.back});
          const hyRun=await pressReachable(w,'#portal-entry [data-room=pc] [data-fx-act="hy-run"]');await wait(700);v=await look();
          check('checkup-4 pressing 지금 점검 shows the tracked .env in shop-site and the capped cache total',hyRun&&/shop-site/.test(v.hy)&&/\.env/.test(v.hy)&&/추적됨/.test(v.hy)&&/3\.2GB 이상/.test(v.hy),{hyRun,hy:v.hy.slice(0,400)});
          await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=pc]'),h=r?.querySelector('.pa-hy');if(r&&h)r.scrollTop=Math.max(0,r.scrollTop+h.getBoundingClientRect().top-r.getBoundingClientRect().top-12);return true;})()");await wait(200);
          await capture(w,'checkup-pc-hygiene-1440');
          await key(w,'Escape');await wait(600);v=await look();
          check('checkup-4 closing 내 PC 진단 (Esc) comes back to 오늘',!v.aside&&v.prog==='oneclick'&&v.today,{aside:v.aside,prog:v.prog,today:v.today});
          // 오늘의 AI 구독과 비용 줄 → 구독과 정산: 맨 위에 AI 도구 연결 상태 줄(처음 들어오면 한 번 확인한다)
          const o5=await openRow('ai');await wait(150);v=await look();
          const rtbOk=v.prog==='subs'&&/AI 도구 연결 상태/.test(v.rtb)&&/Codex/.test(v.rtb)&&/재로그인 필요/.test(v.rtb)&&!!v.rtbBox&&(!v.sayBox||v.rtbBox.bottom<=v.sayBox.top+1);
          check('checkup-5 the 오늘 row AI 구독 opens 구독과 정산 with the AI 도구 연결 상태 bar above the room sentence',o5&&rtbOk,{prog:v.prog,rtb:v.rtb.slice(0,200),rtbBox:v.rtbBox,sayBox:v.sayBox,calls:(await calls(w)).filter(c=>c.startsWith('inspect'))});
          await capture(w,'checkup-subs-runtime-1440');
          // AI 도구 연결 줄 → 협업 흐름이 없는 회원은 구독과 정산
          const b5=await backToday();const o6=await openRow('runtime');v=await look();
          check('checkup-6 「‹ 오늘」 returns to 오늘, and the 오늘 row AI 도구 연결 opens 구독과 정산 for a member without 협업 흐름',b5&&o6&&v.prog==='subs'&&/AI 도구 연결 상태/.test(v.rtb),{b5,o6,prog:v.prog});
          // 오늘의 내 사이트 줄 → 방문자와 사이트: 솔리오 표준의 판. 시험의 본체가 진짜 한 길과 카드로 답하고 사이트의 답만 지어낸 것이다(solio-std-desk.cjs)
          const OLD='check:site-watch:u-old00002',desk=stdDesk(w.win.webContents);
          const face=()=>w.js(`(()=>{const p=document.querySelector('#portal-entry [data-std-face]'),vis=n=>!!n&&!n.closest('[hidden]')&&n.getClientRects().length>0,t=n=>vis(n)?n.textContent.trim():'';
            return {title:t(p.querySelector('.sfv-title')),say:t(p.querySelector('.sfv-say')),live:t(p.querySelector('.sfv-live')),count:t(p.querySelector('.sfv-count')),rows:[...p.querySelectorAll('.sfv-row')].map(r=>r.querySelector('.sfv-name').textContent+'|'+r.querySelector('.sfv-word').textContent),subs:[...p.querySelectorAll('.sfv-sub')].map(n=>n.textContent),
              pill:[...p.querySelectorAll('.oss-pill')].filter(vis).map(b=>b.textContent.trim()),focus:p.contains(document.activeElement)?(document.activeElement.textContent.trim()||document.activeElement.name||''):'',typed:p.querySelector('[name=url]').value};})()`);
          // 판의 단추 하나를 글로 찾아 사람처럼 누른다(손 밑에 있을 때만). row를 주면 그 줄의 단추다
          const facePress=async(label,row='')=>{const has=await w.js(`(()=>{document.querySelectorAll('[data-qa-press]').forEach(n=>delete n.dataset.qaPress);const p=document.querySelector('#portal-entry [data-std-face]'),b=[...p.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&(b.closest('.sfv-row')?.textContent||'').includes(${JSON.stringify(row)}));if(b)b.dataset.qaPress='1';return !!b;})()`);return has&&pressReachable(w,'#portal-entry [data-qa-press]');};
          const faceUntil=(ok,timeout=6000)=>poll(face,ok,{timeout,every:80,hold:200});
          const type7=(url,label='')=>w.js(`(()=>{const p=document.querySelector('#portal-entry [data-std-face]');p.querySelector('[name=url]').value=${JSON.stringify(url)};p.querySelector('[name=label]').value=${JSON.stringify(label)};return true;})()`);
          const onToday=()=>w.js(`!!document.querySelector(${JSON.stringify(TODAY_C('row:'+OLD))})`);
          await backToday();
          const stood=await poll(onToday,ok=>ok,{timeout:6000}),oldRow=await w.js(`(document.querySelector(${JSON.stringify(TODAY_C('row:'+OLD))})?.textContent||'').trim()`);
          check('checkup-7 the site that shows a danger warning stands on 오늘 by its own name, without anyone pressing a check',stood&&/예전 소개 페이지를 열면 위험 경고가 뜹니다/.test(oldRow),{stood,oldRow});
          const o7=await openRow('site-watch');v=await look();let f=await faceUntil(x=>x.rows.length===2);
          check('checkup-7 괜찮은 것 opens 방문자와 사이트 with the panel: its two saved addresses, what is wrong and one filled button',o7&&v.prog==='visits'&&f.title==='내 사이트'&&JSON.stringify(f.rows)===JSON.stringify(['쇼핑몰|괜찮음','예전 소개 페이지|지금 봐 주세요'])&&JSON.stringify(f.pill)===JSON.stringify(['지금 모두 점검'])&&f.count==='등록 2/10',f);
          await capture(w,'checkup-site-1440');
          w.win.setContentSize(390,844);await wait(450);
          await capture(w,'checkup-site-390');
          w.win.setContentSize(1440,900);await wait(350);
          // 넘기시면 오늘에서 내려가고, 다시 알리기를 누르시면 되돌아온다
          const s7=await facePress('이 문제는 넘기기','예전 소개 페이지');f=await faceUntil(x=>x.rows.includes('예전 소개 페이지|넘겨 두심'));
          await backToday();const gone7=!(await onToday());await openRow('site-watch');
          const b7=await facePress('다시 알리기','예전 소개 페이지'),f2=await faceUntil(x=>x.rows.includes('예전 소개 페이지|지금 봐 주세요'));await backToday();const again7=await poll(onToday,ok=>ok,{timeout:4000});await openRow('site-watch');
          check('checkup-7 이 문제는 넘기기 takes the line off 오늘 and 다시 알리기 brings it back, and the focus never lands on a delete button',s7&&f.rows.includes('예전 소개 페이지|넘겨 두심')&&gone7&&b7&&f2.rows.includes('예전 소개 페이지|지금 봐 주세요')&&again7&&f.focus!=='지우기'&&f2.focus!=='지우기',{s7,f,gone7,b7,f2,again7});
          // 사이트가 고쳐진 뒤 지금 모두 점검을 누르시면 오늘의 줄이 내려간다
          desk.see({'old.example.com':require('./solio-std-desk.cjs').OK});
          const r7=await facePress('지금 모두 점검');f=await faceUntil(x=>x.rows.length===2&&x.rows.every(r=>r.endsWith('|괜찮음')));await backToday();const cleared=!(await onToday());await openRow('site-watch');await faceUntil(x=>x.rows.length===2);
          check('checkup-7 지금 모두 점검 after the site is fixed turns it to 괜찮음 and takes its line off 오늘',r7&&f.rows.length===2&&f.rows.every(r=>r.endsWith('|괜찮음'))&&cleared,{r7,f,cleared});
          await type7('new.example.com','QA 새 주소');const a7=await facePress('주소 추가');f=await faceUntil(x=>x.rows.includes('QA 새 주소|괜찮음'));
          check('checkup-7 주소 추가 adds the address (https is added) and looks at it by itself',a7&&f.rows.length===3&&f.rows.includes('QA 새 주소|괜찮음')&&f.subs.includes('https://new.example.com/')&&f.typed==='',f);
          await type7('https://new.example.com/');await facePress('주소 추가');f=await faceUntil(x=>/이미/.test(x.live));
          check('checkup-7 the same address again is told as already there and nothing is added',f.rows.length===3&&/이미 적어 두신 주소/.test(f.live),f);
          await type7('file:///C:/site.html');await facePress('주소 추가');f=await faceUntil(x=>!!x.live&&!/이미/.test(x.live));
          check('checkup-7 an address that cannot be opened is refused in one plain sentence and what was typed stays',f.rows.length===3&&f.live.length>8&&f.typed==='file:///C:/site.html',f);
          // 적다 말고 오늘에 다녀오시거나, 그 위에 설정을 여셨다 닫거나, 로그인이 새로 고쳐져도 적으시던 글은 그대로다
          const away=[];await backToday();away.push((await face()).title);await openRow('site-watch');f=await faceUntil(x=>x.rows.length===3);
          await w.js("document.querySelector('#portal-entry [data-settings-btn]').click();true");await wait(500);away.push((await face()).title);await key(w,'Escape');await wait(500);const f5=await faceUntil(x=>x.rows.length===3);
          await w.js('window.__orbFixture.setAuth('+JSON.stringify({configured:true,status:'restoring',signedIn:false,sessionGeneration:11})+')');await wait(300);const mid=await face();await w.js('window.__orbFixture.setAuth('+JSON.stringify(signedIn('none'))+')');const f6=await faceUntil(x=>x.rows.length===3);
          check('checkup-7 what was being typed is still there after a visit to 오늘, after the settings were opened over it and while the sign-in is renewed',away.join('')===''&&[f,f5,mid,f6].every(x=>x.typed==='file:///C:/site.html'&&x.rows.length===3),{away,f,f5,mid,f6});
          await type7('');
          const d7=await facePress('지우기','QA 새 주소');f=await faceUntil(x=>x.rows.length===2);const u7=await facePress('지운 주소 되돌리기'),f3=await faceUntil(x=>x.rows.length===3);await facePress('지우기','QA 새 주소');const f4=await faceUntil(x=>x.rows.length===2);
          check('checkup-7 지우기 takes it off and 지운 주소 되돌리기 brings it back',d7&&f.rows.length===2&&u7&&f3.rows.some(r=>r.startsWith('QA 새 주소|'))&&f4.rows.length===2,{d7,f,u7,f3,f4});
          // 창 크기마다(앱의 가장 작은 창 960×680까지): 오늘은 가로로 넘치지 않고, 내 PC 진단 위 「‹ 오늘」 줄은 곁방과 겹치지 않으며, 새 화면에 금지 글이 없다
          if(!(await look()).today)await backToday();
          for(const [W,Hh] of [[1440,900],[1280,720],[960,680]]){
            w.win.setContentSize(W,Hh);await wait(450);
            await w.js("document.querySelector('#portal-entry [data-room=solio-oneclick]').scrollTop=0;true");await wait(150);
            v=await look();
            check(`checkup-size ${W}x${Hh} 오늘: no sideways overflow`,v.today&&v.scrollW<=v.innerW,{today:v.today,scrollW:v.scrollW,innerW:v.innerW});
            await capture(w,`checkup-today-${W}`);
            const op=await openRow('pc');v=await look();
            check(`checkup-size ${W}x${Hh} 내 PC 진단: the 「‹ 오늘」 bar stays and ends above the aside`,op&&v.aside&&!!v.subBox&&!!v.pcBox&&v.subBox.bottom<=v.pcBox.top&&v.scrollW<=v.innerW,{op,subBox:v.subBox,pcBox:v.pcBox,scrollW:v.scrollW,innerW:v.innerW});
            await capture(w,`checkup-pc-${W}`);
            const bad=await banned();check(`checkup-size ${W}x${Hh} no middle dot, dash or Claude Code in the new surfaces`,bad.length===0,{bad});
            await key(w,'Escape');await wait(500);
          }
          w.win.setContentSize(1440,900);await wait(300);
          // 내 가게(옛 디자인실과 내 AI 세팅, 한 목록 4-2 판 2): 머리 탭이 내 가게 판을 열고, 판의 줄이 방을 「‹ 내 가게」 줄 아래에 연다.
          // 오늘을 거쳐 다시 눌러도 판에서 시작한다. 1440과 가장 작은 창 960 모두 가로 넘침과 금지 글이 없다
          const DS=()=>w.js(`(()=>{const q=s=>document.querySelector('#portal-entry '+s),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0;const r=q('[data-room=solio-design]'),u=q('[data-office-subnav]'),sh=q('[data-room=solio-shop]');
            const frames=[...(r?.querySelectorAll('iframe')||[])];const t=(vis(r)?r.textContent+' '+[...r.querySelectorAll('[aria-label],[placeholder]')].map(x=>(x.getAttribute('aria-label')||'')+' '+(x.getAttribute('placeholder')||'')).join(' '):'')+' '+(vis(sh)?sh.textContent:'');
            return {shown:vis(r),shop:vis(sh),room:r?.querySelector('[data-design-room]')?.dataset.designRoom||null,title:r?.querySelector('.sdz-title')?.textContent||'',
              back:vis(u)?(u.querySelector('.subnav-back')?.textContent||'').trim():null,here:vis(u)?(u.querySelector('.subnav-here')?.textContent||'').trim():null,
              frames:frames.map(f=>[f.getAttribute('sandbox'),f.getAttribute('referrerpolicy'),!!f.getAttribute('srcdoc')]),mains:[...(r?.querySelectorAll('.sdz-main')||[])].filter(vis).length,
              bad:/[·—]|Claude\\s*Code/.test(t),head:Math.round(document.querySelector('#portal-entry [data-places-nav]').getBoundingClientRect().top),scrollW:Math.max(document.documentElement.scrollWidth,r?r.scrollWidth:0,sh?sh.scrollWidth:0),innerW:innerWidth,roomW:r?r.clientWidth:0};})()`);
          const OPEN={'design-canon':'#portal-entry [data-room=solio-shop] [data-sec="work"] [data-sh^="field:"]','design-brand':'#portal-entry [data-room=solio-shop] [data-sh="room:design-brand"]','design-refs':'#portal-entry [data-room=solio-shop] [data-sh="room:design-refs"]','design-mcp':'#portal-entry [data-room=solio-shop] [data-sh="room:design-mcp"]'};
          const openShopRoom=async k=>{await pressReachable(w,PLACE_TAB('setup'));await wait(500);const p=await pressReachable(w,OPEN[k]);await wait(600);return p;};
          const sp=await pressReachable(w,PLACE_TAB('setup'));await wait(700);v=await DS();
          check('design-1 the 내 가게 tab opens the 내 가게 page first, with no line under the head and no banned words',sp&&v.shop&&!v.shown&&v.back===null&&!v.bad&&v.scrollW<=v.innerW,v);
          const headAt=v.head;
          await capture(w,'shop-first-1440');
          for(const [k,title] of [['design-canon','솔리오는 이 정보를 보고 점검하고 모읍니다.'],['design-brand','내 가게 정보로 브랜드 색과 글꼴, 말투를 정합니다.'],['design-refs','내 사업에 어울리는 참고 디자인을 고릅니다.'],['design-mcp','쓰던 AI 도구에서 내 가게 정보를 바로 불러 씁니다.']]){
            const p=await openShopRoom(k);v=await DS();
            check(`design-3 ${k} opens from the 내 가게 page under 「‹ 내 가게」 with its fixed title, at most one filled button, no banned words and the place tabs where they were`,p&&v.shown&&v.room===k&&v.title===title&&v.back==='내 가게'&&v.mains<=1&&!v.bad&&v.scrollW<=v.innerW&&v.head===headAt,{...v,headAt});
            await capture(w,`${k}-1440`);
          }
          const b6=await pressReachable(w,PLACE_TAB('oneclick'));await wait(600);await pressReachable(w,PLACE_TAB('setup'));await wait(600);v=await DS();
          check('design-4 after 오늘, the 내 가게 tab opens the 내 가게 page again',b6&&v.shop&&!v.shown,v);
          for(const [W,Hh] of [[1440,900],[960,680]]){
            w.win.setContentSize(W,Hh);await wait(450);
            await pressReachable(w,PLACE_TAB('setup'));await wait(450);v=await DS();
            check(`design-size ${W}x${Hh} the 내 가게 page: no sideways overflow`,v.shop&&v.scrollW<=v.innerW,v);await capture(w,`shop-${W}`);
            for(const k of ['design-canon','design-brand','design-refs']){await openShopRoom(k);v=await DS();
              check(`design-size ${W}x${Hh} ${k}: no sideways overflow`,v.shown&&v.scrollW<=v.innerW,v);await capture(w,`${k}-${W}`);}
          }
          w.win.setContentSize(1440,900);await wait(300);
          await pressReachable(w,PLACE_TAB('oneclick'));await wait(600);
          w.win.setContentSize(1440,900);await wait(300);
          check('checkup no console errors in this flow',consoleErrors.length===errs0,{errors:consoleErrors.slice(errs0)});
          w.win.destroy();
        }
        // 11. 움직임 줄이기
        if(only('11')){
          // 런처는 개인 설정으로 data-motion을 덮어쓰므로, 운영체제의 움직임 줄이기 설정을 흉내 내고 켠다
          // 아무 쪽도 열지 않은 창에는 디버거 명령의 답이 오지 않으므로 빈 쪽을 먼저 연다. 흉내 낸 설정은 같은 창의 다음 쪽에도 남는다
          const w=await open();await w.win.loadURL('about:blank');w.win.webContents.debugger.attach('1.3');
          await Promise.race([w.win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]}),wait(5000).then(()=>{throw new Error('EMULATED_MEDIA_TIMEOUT');})]);
          const t0=Date.now();await load(w);
          check('11 the reduced-motion setting reaches the page',await w.js("matchMedia('(prefers-reduced-motion: reduce)').matches"));
          await w.js('window.__orbFixture.configure('+JSON.stringify({subs:subsReady})+')');await w.js('window.__orbFixture.restore('+JSON.stringify(signedOut)+')');
          const r=await until(w,s=>s.phase==='auth'&&s.ui==='ask');timings.reducedToAsk=Date.now()-t0;check('11 reduced motion reaches the ask scene quickly',r.ok&&timings.reducedToAsk<3500,{ms:timings.reducedToAsk});
          w.win.destroy();
        }
      }
    }catch(error){check('run',false,{error:String(error?.stack||error).slice(0,1200)});}
    check('console errors',consoleErrors.length===0,{consoleErrors});
    check('blocked requests',blockedRequests.length===0,{blockedRequests});
    const evidenceFiles = ONLY.includes('card') || ONLY.includes('card-before')
      ? [__filename, require.resolve('./card-reconciliation-browser-check.cjs'), require.resolve('./orb-face-fixture.cjs')]
      : ONLY.includes('today') ? [__filename, require.resolve('./solio-today-browser-check.cjs'), require.resolve('./orb-face-fixture.cjs')] : [];
    const sourceHashes = Object.fromEntries(evidenceFiles.map(file => [path.basename(file),
      require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
    process.stdout.write('SYNK_ORB_QA '+JSON.stringify({ok:checks.every(c=>c.ok),mode,electron:process.versions.electron,sourceHashes,checks,consoleErrors,blockedRequests,timings,loadFailures,only:ONLY})+'\n');
    app.exit(0);
  });
}
