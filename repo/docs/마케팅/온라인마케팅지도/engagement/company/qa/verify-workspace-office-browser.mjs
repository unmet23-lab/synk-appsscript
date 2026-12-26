// 사무실 세 칸(12-13 클라이언트 틀) 실제 브라우저 확인. 시험 서버(시험 계정, 합성 자료)에 관리자로 들어가 고객 대기, 고객 일, 메신저 할 일, 결재 안건을
// 가짜 응답으로 채운 뒤 처음 고름, J와 K, 오른쪽 클릭 메뉴, H와 되돌리기, 수정 요청 글 지키기, Ctrl Enter 처리 뒤 다음 일, 살아 있는 결재판 옮기기,
// 폭 손잡이, 흰 판과 검정 판, 1280~761 폭, 휴대폰 자세히 기록과 「다음 일」을 눌러 본다. 아무 메시지도 보내지 않고 운영 자료를 쓰지 않는다.
// 결과: WORKSPACE_OFFICE_QA_OUT(기본 .tmp/workspace-office-browser)에 장면별 그림과 report.json.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createAdminBrowserFixture} from './admin-workspace-fixture.mjs';
import {launchOwnedBrowser,closeOwnedBrowser} from './owned-browser.mjs';
import {크롬환경} from '../../../../../../tools/lib/크롬조종.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),{화면시험}=require('../../../../../../tools/lib/화면시험.cjs');
const kst=(d=0)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+d*86400000));

await 화면시험({분:8},async()=>{
 const output=resolve(process.env.WORKSPACE_OFFICE_QA_OUT||'.tmp/workspace-office-browser');await mkdir(output,{recursive:true});
 let fixture,browser,page,failure;const report={synthetic:true,production:false,checks:[],failed:[],errors:[]};
 const check=(name,ok,detail='')=>{(ok?report.checks:report.failed).push(ok?name:`${name}: ${detail}`);};
 const rgbOf=s=>{const n=(String(s).match(/[\d.]+/g)||[]).map(Number);return {r:n[0],g:n[1],b:n[2],a:n.length>3?n[3]:1};};
 const lumOf=({r,g,b})=>{const f=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
 const contrast=(fg,bg)=>{const B=rgbOf(bg),F=rgbOf(fg),mix={r:F.r*F.a+B.r*(1-F.a),g:F.g*F.a+B.g*(1-F.a),b:F.b*F.a+B.b*(1-F.a)};const [x,y]=[lumOf(mix),lumOf(B)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
 const state=()=>page.evaluate(()=>{
  const q=s=>document.querySelector(s),rows=[...document.querySelectorAll('#ws-inbox-body .ws-row')],a=document.activeElement;
  return {sel:workspaceInbox.sel,skipped:workspaceInbox.skipped.join(','),noteFor:workspaceInbox.noteFor,hist:history.state?.wsDetail??null,
   detailOpen:q('#ws-inbox')?.dataset.detail,detailKey:q('#ws-inbox-detail')?.dataset.wsDetailKey,rows:rows.map(x=>x.dataset.key),
   tabbable:rows.filter(x=>x.tabIndex===0).map(x=>x.dataset.key),active:a?`${a.id||''}[${a.dataset?.key||''}]`:'',
   status:(q('.ws-statusbar')?.innerText||'').replace(/\s+/g,' ').trim(),
   menu:(()=>{const m=q('#ws-menu');return m&&!m.hidden?m.innerText.replace(/\s+/g,' ').trim():'';})(),
   toast:(()=>{const t=q('.ws-toast');return t&&!t.hidden?t.innerText.replace(/\s+/g,' ').trim():'';})(),
   note:q('#ws-client-note')?.value??null,keep:Boolean(q('[data-ws-keep]')),
   overflowX:document.documentElement.scrollWidth>Math.ceil(window.visualViewport?.width||window.innerWidth)};
 });
 const scene=async(name,wait=450)=>{await page.waitForTimeout(wait);await page.screenshot({path:join(output,name+'.png')});return state();};
 // 줄 한가운데에는 마우스를 올리면 단추가 뜬다. 사람처럼 제목 쪽을 누른다
 const ROW={position:{x:60,y:20}};
 const row=key=>page.locator(`#ws-inbox-body .ws-row[data-key="${key}"]`);
 const backgroundRender=()=>page.evaluate(()=>{workspaceRepaint.background=true;try{render();}finally{workspaceRepaint.background=false;}});
 try{
  fixture=await createAdminBrowserFixture();browser=await launchOwnedBrowser(chromium,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',env:크롬환경()});
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  // 글 뒤의 실제 바탕: ::after 바탕부터 위 칸들까지 반투명 바탕을 불투명 면이 나올 때까지 겹친다(없으면 흰 캔버스). 카본 K2
  await context.addInitScript(()=>{window.__effBg=(el,pseudo)=>{const parse=v=>{const n=(String(v).match(/[\d.]+/g)||[]).map(Number);return {r:n[0]||0,g:n[1]||0,b:n[2]||0,a:n.length>3?n[3]:(n.length?1:0)};};const layers=[];if(pseudo){const c=parse(getComputedStyle(el,pseudo).backgroundColor);if(c.a>0)layers.push(c);}for(let e=el;e&&e.nodeType===1;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c.a>0){layers.push(c);if(c.a>=1)break;}}let o={r:255,g:255,b:255};for(let i=layers.length-1;i>=0;i--){const c=layers[i];o={r:c.r*c.a+o.r*(1-c.a),g:c.g*c.a+o.g*(1-c.a),b:c.b*c.a+o.b*(1-c.a)};}return `rgb(${Math.round(o.r)}, ${Math.round(o.g)}, ${Math.round(o.b)})`;};});
  await context.addCookies([{name:'synk_company_session',value:fixture.cookieFor(fixture.admin),url:fixture.base}]);
  page=await context.newPage();page.setDefaultTimeout(6000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push('console: '+m.text());});
  const uid=fixture.admin.id;let chatDone=false;
  const json=(route,body)=>route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(body)});
  await context.route(/\/api\/crm\/urgent-queue/,route=>json(route,{items:[
   {id:'c1',room:'desk',title:'단체 강의 견적 문의',kind:'inquiry',customerName:'김하린',customerId:'k1',waitingHours:30,waitingSince:new Date(Date.now()-30*36e5).toISOString(),priority:0,summary:'다음 달 사내 교육으로 AI 강의 3회를 문의합니다.',draftReply:'안녕하세요, 문의 주셔서 고맙습니다.\n견적을 내일 오전까지 보내 드리겠습니다.',href:'/?tab=crm',dueDate:kst(-1)},
   {id:'c2',room:'path',title:'기숙사 입주 서류 확인',kind:'path_case',customerName:'유학 상담 학생',waitingHours:5,waitingSince:new Date(Date.now()-5*36e5).toISOString(),priority:1,summary:'학생이 상담사의 답변을 기다리고 있어요.',href:'/?tab=crm'},
   {id:'c3',room:'shift',title:'수강 후기 부탁할 차례',kind:'reminder',reminderId:'r3',customerName:'박서준',customerId:'k3',waitingHours:0,priority:3,dueDate:kst(1),summary:'지난주 수강생에게 후기를 부탁할 차례입니다.'}]}));
  let sendPosts=0;
  await context.route(/\/api\/website-inquiries\/c1\/send-reply/,route=>{sendPosts++;return route.fulfill({status:500,contentType:'application/json; charset=utf-8',body:JSON.stringify({error:'시험에서는 보내지 않습니다.'})});});
  await context.route(/\/api\/website-inquiries\/c1$/,route=>route.request().method()!=='GET'?route.abort():json(route,{id:'c1',revision:3,email:'harin@example.test',name:'김하린',message:'다음 달 사내 교육으로 AI 강의 3회를 문의합니다.',status:'new',classification:{label:'단체 강의 문의'},replyDraft:'안녕하세요'}));
  await context.route(/\/api\/client-workflow(\?|$)/,route=>route.request().method()!=='GET'?route.continue():json(route,{items:[
   {id:'w1',group:'review',reviewerId:uid,ownerId:'x1',title:'1차 편집본 검토',kind:'feedback',projectId:'p1',projectTitle:'카페 오픈 숏폼 3편',customerName:'모먼트커피',text:'두 번째 장면의 자막을 바꿔 달라고 했습니다.',statusLabel:'검토 중',status:'review',dueDate:kst(0),actions:[{action:'accept',label:'검토 끝내기'},{action:'request_changes',label:'더 고치기'}],href:'/?tab=workroom',actionLabel:'고객 화면에서 열기',messageId:'m1',revision:1,updatedAt:'2026-12-12T03:00:00Z'},
   {id:'w2',group:'next',ownerId:uid,title:'자막 수정본 올리기',kind:'task',projectId:'p2',projectTitle:'헬스장 리뷰 영상',customerName:'핏앤코',statusLabel:'진행 중',status:'doing',dueDate:kst(2),actions:[{action:'complete',label:'완료'}],messageId:'m2',revision:2,updatedAt:'2026-12-11T03:00:00Z'}]}));
  const t1={id:'t1',title:'다음 주 촬영 장소 정하기',dueDate:kst(0),createdAt:'2026-12-12T09:00:00Z',createdBy:{id:'u2',name:'이도윤'},assignee:{id:uid,name:'관리자'},stage:'requested',allowedStages:['accepted'],channelId:'ch1',messageId:'mm1',revision:1,message:{body:'촬영 장소 후보 세 곳 가운데 하나 골라 주세요.'},canManage:true};
  const t2={id:'t2',title:'월간 보고서 초안',dueDate:kst(4),createdAt:'2026-12-11T09:00:00Z',createdBy:{id:'u3',name:'최유나'},assignee:{id:uid,name:'관리자'},stage:'accepted',allowedStages:['doing','done'],channelId:'ch2',messageId:'mm2',revision:1,message:{body:'지난달 숫자를 정리해 주세요.'},canManage:true};
  await context.route(/\/messenger\/api\/workday/,route=>json(route,{today:{groups:{reply:chatDone?[]:[t1],review:[],due:[],recovery:[]}},remaining:{groups:{upcoming:[t2]}}}));
  await context.route(/\/messenger\/api\/messages\/mm1\/task/,route=>{chatDone=true;return json(route,{ok:true});});
  const card=(id,kind,title,badge)=>({key:`collected:${kind}:${id}`,source:'collected',kind,id,title,summary:'시험용 수집 자료입니다.',detail:'',badge,href:`/?tab=research&section=${kind}`,okLabel:'써 볼 것',noLabel:'안 씀',multiChoice:false,payload:{section:kind,id},decide:{method:'POST',url:`/api/collected/${kind}/decision`,ok:{id,status:'써 볼 것',expectedDecidedAt:null},no:{id,status:'안 씀',expectedDecidedAt:null}}});
  await context.route(/\/api\/ops-quick-decisions$/,route=>json(route,{totalRemaining:2,hasMore:false,partial:false,bySource:{opsApprovals:0,tipShares:0,collected:2,rsiHealth:0},items:[card('d1','design','주간 보기의 고정 머리줄','디자인 참고'),card('d2','contest','청년 창업 지원사업 2차 모집','공모전과 지원사업')]}));
  await page.goto(fixture.base+'/?tab=home');await page.waitForFunction(()=>typeof workspaceInbox!=='undefined'&&workspaceInbox.sel==='crm:c1',null,{timeout:15000});

  let s=await scene('01-1440-first');
  check('처음 고름이 내 차례 첫 줄(급한 손님)',s.sel==='crm:c1'&&s.detailKey==='crm:c1',`${s.sel} ${s.detailKey}`);
  check('줄 순서: 급한 일, 답을 기다리는 사람, 결재',s.rows[0]==='crm:c1'&&s.rows.includes('chat:t1')&&s.rows.indexOf('chat:t1')<s.rows.indexOf('qd'),s.rows.join(','));
  check('한 줄만 tabindex 0',s.tabbable.length===1&&s.tabbable[0]==='crm:c1',s.tabbable.join(','));
  check('늦은 일이 상태줄에 보임',/늦은 일 [1-9]/.test(s.status),s.status);
  await row('crm:c1').focus();await page.keyboard.press('j');s=await scene('02-1440-j');
  check('J가 다음 줄을 고르고 초점도 옮김',s.sel===s.rows[1]&&s.active.includes(`[${s.rows[1]}]`)&&s.detailKey===s.sel,`${s.sel} ${s.active}`);
  await page.keyboard.press('k');s=await state();check('K가 위 줄로',s.sel==='crm:c1',s.sel);
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');s=await state();check('줄 위 화살표 아래 두 번',s.sel===s.rows[2],s.sel);
  await row('crm:c1').click({button:'right',...ROW});s=await scene('03-1440-menu');
  check('오른쪽 클릭이 먼저 고르고 메뉴를 엶',s.sel==='crm:c1'&&/열기/.test(s.menu)&&/나중에/.test(s.menu)&&/답하기/.test(s.menu),`${s.sel} | ${s.menu}`);
  await page.keyboard.press('j');s=await state();check('메뉴가 열린 동안 J가 먹지 않음',s.sel==='crm:c1',s.sel);
  await page.keyboard.press('Escape');s=await state();check('Esc가 메뉴를 닫고 줄로 초점',!s.menu&&s.active.includes('[crm:c1]'),s.active);
  await page.keyboard.press('h');s=await scene('04-1440-later');
  check('H가 미루고 다음 줄을 고르며 되돌리기 알림',s.skipped==='crm:c1'&&s.sel!=='crm:c1'&&/나중에 볼 일로 옮겼습니다/.test(s.toast),`${s.skipped} ${s.sel} ${s.toast}`);
  check('미룬 일이 맨 뒤 띠로',s.rows.at(-1)==='crm:c1',s.rows.join(','));
  await page.locator('.ws-toast button').click();s=await state();check('되돌리기가 제자리로',!s.skipped&&s.sel==='crm:c1',`${s.skipped} ${s.sel}`);
  await row('client:w1').click(ROW);await page.locator('[data-action="ws-client-note"]').click();
  await page.locator('#ws-client-note').fill('두 번째 장면 자막을 빼 주세요');
  await page.evaluate(()=>{workspaceTurn.clients.data={...workspaceTurn.clients.data,items:workspaceTurn.clients.data.items.map(x=>x.id==='w1'?{...x,text:x.text+' (한 번 더 보냄)'}:x)};workspaceTurnPaint();});
  s=await scene('05-1440-keep');check('바깥 그리기가 적던 글을 지키고 한 줄을 더함',s.note==='두 번째 장면 자막을 빼 주세요'&&s.keep,`${s.note} ${s.keep}`);
  await backgroundRender();s=await state();check('배경 전체 그리기도 글과 초점을 지킴',s.note==='두 번째 장면 자막을 빼 주세요'&&s.active.startsWith('ws-client-note'),`${s.note} ${s.active}`);
  await page.evaluate(()=>document.activeElement?.blur?.());await backgroundRender();s=await state();
  check('수정 요청 칸에서 초점이 떠난 뒤 전체 그리기가 와도 적던 글이 남음',s.note==='두 번째 장면 자막을 빼 주세요',String(s.note));
  await page.locator('#ws-client-note').press('Escape');s=await state();check('글이 있으면 Esc가 폼을 닫지 않음',s.noteFor==='client:w1',s.noteFor);
  await page.locator('[data-action="ws-client-note-cancel"]').click();s=await state();check('그만두기가 폼을 닫음',!s.noteFor&&s.note===null,`${s.noteFor} ${s.note}`);
  await row('chat:t1').click(ROW);const before=(await state()).rows;
  await page.keyboard.press('Control+Enter');s=await scene('06-1440-done',1500);const at=before.indexOf('chat:t1');
  check('Ctrl Enter 처리 뒤 같은 자리의 다음 일',!s.rows.includes('chat:t1')&&s.sel===s.rows[Math.min(at,s.rows.length-1)],`${s.sel} ${s.rows.join(',')}`);
  await row('qd').click(ROW);await page.waitForTimeout(300);
  const marked=await page.evaluate(()=>{const n=document.querySelector('#ws-inbox-detail [data-qd-root]');if(n)n.__live=true;return Boolean(n);});
  await backgroundRender();const kept=await page.evaluate(()=>document.querySelector('#ws-inbox-detail [data-qd-root]')?.__live===true);
  check('배경 전체 그리기가 살아 있는 결재판을 옮겨 둠',marked&&kept,`${marked} ${kept}`);
  await page.locator('.ws-rz[data-rz="list"]').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
  const w=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ws-list-w').trim());check('손잡이 화살표로 목록 폭 +32(기본 340)',w==='372px',w);
  await page.keyboard.press('Enter');
  // 결재 바로가기(운영 승인함 줄)와 갈래 단추에 초점을 둔 채 바깥에서 수가 바뀌어도 초점이 그 단추에 남는다
  await page.evaluate(()=>{window.__opsCount=opsApprovalsPendingCount;window.__opsN=2;opsApprovalsPendingCount=()=>window.__opsN;workspaceTurnPaint();});
  await page.locator('#ws-inbox-body .ws-o-ops').focus();
  await page.evaluate(()=>{window.__opsN=3;workspaceTurnPaint();});
  let held=await page.evaluate(()=>{const a=document.activeElement;return {ops:Boolean(a?.matches?.('#ws-inbox-body .ws-o-ops')),n:a?.dataset?.wsOpsPending||''};});
  check('결재 바로가기에 초점을 둔 채 수가 바뀌어도 초점 유지',held.ops&&held.n==='3',JSON.stringify(held));
  await page.evaluate(()=>{opsApprovalsPendingCount=window.__opsCount;workspaceTurnPaint();});
  await page.locator('#ws-inbox-head [data-action="ws-office-view"][data-view="notes"]').focus();
  const headBefore=await page.evaluate(()=>document.querySelector('#ws-inbox-head')?.innerHTML||'');
  await page.evaluate(()=>{window.__crm=workspaceTurn.crm.data;workspaceTurn.crm.data={...window.__crm,items:window.__crm.items.slice(1)};workspaceTurnPaint();});
  held=await page.evaluate(()=>{const a=document.activeElement;return {view:a?.dataset?.view||'',action:a?.dataset?.action||'',head:document.querySelector('#ws-inbox-head')?.innerHTML||''};});
  check('갈래 단추에 초점을 둔 채 수가 바뀌어도 그 단추에 남음',held.head!==headBefore&&held.action==='ws-office-view'&&held.view==='notes',`${held.action} ${held.view} ${held.head===headBefore?'head unchanged':''}`);
  await page.evaluate(()=>{workspaceTurn.crm.data=window.__crm;workspaceTurnPaint();});
  for(const theme of ['paper','night']){
   await page.evaluate(t=>{window.SynkLobbyTheme.set(t);},theme);
   await row('crm:c1').click(ROW);await scene(`07-1440-${theme}-crm`);
   if(theme==='night'){
    const toastAt=await page.evaluate(async()=>{wsOfficeToast('알림 자리 확인',{label:'되돌리기',run:()=>{}});notify('앱 알림 자리 확인');await new Promise(r=>setTimeout(r,250));const r=e=>{const b=document.querySelector(e)?.getBoundingClientRect();return b?{l:b.left,t:b.top,r:b.right,b:b.bottom}:null;};const out={toast:r('.ws-toast'),app:r('#toast'),dock:r('.ws-dock'),status:r('.ws-statusbar')};wsOfficeToastHide();document.getElementById('toast')?.classList.remove('visible','show');return out;});
    const meet=(a,b)=>a&&b&&a.l<b.r&&b.l<a.r&&a.t<b.b&&b.t<a.b;
    check('1440 되돌리기 알림과 앱 알림은 왼쪽 아래에 위아래로 쌓여 서로 겹치지 않고 답장 칸과 상태줄도 덮지 않음',toastAt.toast&&toastAt.app&&toastAt.dock&&toastAt.toast.l<=24&&toastAt.app.l<=24&&!meet(toastAt.toast,toastAt.app)&&!meet(toastAt.toast,toastAt.dock)&&!meet(toastAt.app,toastAt.dock)&&!meet(toastAt.toast,toastAt.status)&&!meet(toastAt.app,toastAt.status),JSON.stringify(toastAt));
   }
   const toggle=await page.evaluate(()=>({theme:document.documentElement.dataset.lobbyTheme,text:document.querySelector('.ws-theme-toggle')?.textContent.trim()||''}));
   check(`${theme} 상태줄 판 단추는 누르면 바뀔 쪽 이름`,toggle.theme===theme&&toggle.text===(theme==='paper'?'어둡게':'밝게'),JSON.stringify(toggle));
   const once=await page.evaluate(()=>[getComputedStyle(document.querySelector('#ws-inbox-detail .ws-props-inline')||document.body).display,getComputedStyle(document.getElementById('ws-inbox-props')).display]);
   check(`${theme} 1440 속성은 오른쪽 칸 한 곳에만(자세히 위 띠는 숨김)`,once[0]==='none'&&once[1]!=='none',once.join(' '));
   const keysText=await page.evaluate(()=>(document.querySelector('[data-ws-status-keys]')?.textContent||'').replace(/\s+/g,' ').trim());
   check(`${theme} 1440 상태줄 글쇠 안내가 고른 일의 단추 이름 그대로`,/메일 보내기/.test(keysText)&&/답장 복사/.test(keysText)&&/나중에/.test(keysText)&&!/답하기|처리|김하린/.test(keysText),keysText);
   await row('qd').click(ROW);await scene(`08-1440-${theme}-qd`);
   const fold=await page.evaluate(()=>({props:getComputedStyle(document.getElementById('ws-inbox-props')).display,right:Math.round(document.getElementById('ws-inbox-detail').getBoundingClientRect().right),width:innerWidth}));
   check(`${theme} 1440 결재판은 빈 속성 칸을 접고 자세히가 끝까지`,fold.props==='none'&&fold.right>=fold.width-1,JSON.stringify(fold));
  }
  // 자세히 아래 고정 칸(시안 셋째 판): 답장 칸과 주 단추가 자세히 칸 맨 아래 끝까지, 오른쪽 칸은 속성 관련 기록, 목록 줄은 받은 때와 남긴 말
  await row('crm:c1').click(ROW);await page.waitForTimeout(300);
  const dockWide=await page.evaluate(()=>{const dock=document.querySelector('#ws-inbox-detail .ws-dock'),col=document.getElementById('ws-inbox-detail'),reply=document.getElementById('ws-reply'),send=dock?.querySelector('[data-action="ws-crm-send"]');if(!dock||!col||!send)return null;const d=dock.getBoundingClientRect(),c=col.getBoundingClientRect(),b=send.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return {gap:Math.round(c.bottom-d.bottom),left:Math.round(d.left-c.left),right:Math.round(c.right-d.right),reply:reply?.value||'',send:send.innerText.replace(/\s+/g,' ').trim(),sendRight:Math.round(d.right-b.right),hit:Boolean(hit&&send.contains(hit))};});
  check('1440 답장 칸과 단추가 자세히 칸 맨 아래에 붙음',Boolean(dockWide)&&dockWide.gap===0&&dockWide.left===0&&dockWide.right<=12&&dockWide.hit,JSON.stringify(dockWide));
  check('1440 답장 칸에 AI 초안, 주 단추는 받는 사람 이름과 오른쪽 끝',/견적을 내일 오전까지/.test(dockWide?.reply||'')&&dockWide?.send==='김하린 님께 메일 보내기'&&dockWide.sendRight>=0&&dockWide.sendRight<=44,JSON.stringify(dockWide));
  const side=await page.evaluate(()=>({heads:[...document.querySelectorAll('#ws-inbox-props .ws-pg>h3')].map(h=>h.textContent),state:document.querySelector('#ws-inbox-props .ws-pr dd')?.textContent.replace(/\s+/g,' ').trim()||'',rel:document.querySelector('#ws-inbox-props .ws-rl')?.textContent.replace(/\s+/g,' ').trim()||'',hist:document.querySelector('#ws-inbox-props .ws-hist')?.textContent.replace(/\s+/g,' ').trim()||''}));
  check('1440 오른쪽 칸은 속성(상태 먼저), 관련(고객 기록), 기록(남긴 때와 지금)',side.heads.join(',')==='속성,관련,기록'&&/^내 차례/.test(side.state)&&/김하린 고객 기록/.test(side.rel)&&/김하린 님이 문의를 남겼습니다/.test(side.hist)&&/지금/.test(side.hist),JSON.stringify(side));
  // 넷째 맹검 고침: 답장 칸 빗금과 낱말 줄바꿈, 방 고르기 폭, 주 단추 이름 한 덩이, 속성은 글만, 관련 끝 꺾쇠
  const polish=await page.evaluate(()=>{const reply=document.getElementById('ws-reply'),cs=reply?getComputedStyle(reply):null,sel=document.querySelector('#ws-inbox-head .ws-o-room select'),send=document.querySelector('#ws-inbox-detail .ws-dock [data-action="ws-crm-send"]');const parts=send?[...send.childNodes].filter(n=>n.nodeType===1||String(n.textContent||'').trim()).length:0;return {resize:cs?.resize||'',wb:cs?.wordBreak||'',h:reply?Math.round(reply.getBoundingClientRect().height):0,selW:sel?Math.round(sel.getBoundingClientRect().width):0,selText:sel?.selectedOptions?.[0]?.textContent||'',parts,propAv:document.querySelectorAll('#ws-inbox-props .ws-pl .ws-av').length,go:document.querySelectorAll('#ws-inbox-props .ws-rl .ws-rl-go svg').length};});
  check('1440 답장 칸은 손잡이 빗금 없이 글만큼 자라고 한글은 낱말로 줄바꿈',polish.resize==='none'&&polish.wb==='keep-all'&&polish.h>=80&&polish.h<=140,JSON.stringify(polish));
  check('1440 방 고르기는 고른 이름만큼만 넓음(화살표가 글 옆)',polish.selW>0&&polish.selW<=112,JSON.stringify(polish));
  check('1440 주 단추 이름은 한 덩이(이름과 메일 보내기 사이 간격이 따로 끼지 않음)',polish.parts===1,JSON.stringify(polish));
  check('1440 속성 칸 사람은 이름표 없이 글만, 관련 바로가기 끝에 꺾쇠',polish.propAv===0&&polish.go===1,JSON.stringify(polish));
  const line=await page.evaluate(()=>{const r=document.querySelector('#ws-inbox-body .ws-row[data-key="crm:c1"]');return {at:r?.querySelector('.ws-rat')?.textContent||'',say:r?.querySelector('.ws-rp')?.textContent||'',when:r?.querySelector('.ws-r2 .ws-rtime')?.textContent||''};});
  check('목록 줄은 오른쪽 위 받은 때, 둘째 줄 이름과 남긴 말',/^(오전|오후) \d+:\d{2}$|^어제$|^\d+월 \d+일$/.test(line.at)&&/^김하린/.test(line.say)&&/사내 교육/.test(line.say),JSON.stringify(line));
  await page.locator('#ws-reply').fill('김하린 님, 견적을 내일 오전 열 시까지 보내 드리겠습니다.');
  await page.evaluate(()=>workspaceTurnPaint());await backgroundRender();
  let kept2=await page.evaluate(()=>({v:document.getElementById('ws-reply')?.value||'',keep:Boolean(document.querySelector('[data-ws-keep]'))}));
  check('바깥 그리기와 배경 전체 그리기가 고쳐 쓴 답장을 지킴',kept2.v.startsWith('김하린 님, 견적을')&&!kept2.keep,JSON.stringify(kept2));
  await row('crm:c2').click(ROW);await row('crm:c1').click(ROW);await page.waitForTimeout(200);
  kept2=await page.evaluate(()=>document.getElementById('ws-reply')?.value||'');
  check('다른 일을 보고 돌아와도 고쳐 쓴 답장이 남음',kept2.startsWith('김하린 님, 견적을'),kept2);
  await page.locator('#ws-reply').focus();await page.keyboard.press('Control+Enter');
  await page.waitForSelector('form[data-crm-form="send-inquiry-reply"]',{timeout:4000});await scene('09-1440-send-confirm',250);
  const confirmForm=await page.evaluate(()=>{const f=document.querySelector('form[data-crm-form="send-inquiry-reply"]');return {id:f?.dataset.id||'',rev:f?.dataset.revision||'',to:f?.querySelector('input[readonly]')?.value||'',body:f?.querySelector('textarea[name="body"]')?.value||'',confirm:f?.querySelector('[name="confirmSend"]')?.required===true};});
  check('답장 칸의 Ctrl Enter는 보내지 않고 확인 창만 엶(받는 주소, 고친 본문, 확인 칸)',confirmForm.id==='c1'&&confirmForm.rev==='3'&&confirmForm.to==='harin@example.test'&&confirmForm.body.startsWith('김하린 님, 견적을')&&confirmForm.confirm&&sendPosts===0,JSON.stringify({...confirmForm,sendPosts}));
  await page.locator('.modal-actions [data-action="close-modal"]').click();await page.waitForTimeout(250);
  const closed=await page.evaluate(()=>!document.querySelector('form[data-crm-form="send-inquiry-reply"]'));
  check('취소하면 확인 창이 닫히고 아무것도 보내지 않음',closed&&sendPosts===0,`${closed} ${sendPosts}`);
  // 흰 판과 검정 판 모두에서 잰다(카본 K2)
  for(const theme of ['night','paper']){
   await page.evaluate(t=>{window.SynkLobbyTheme.set(t);},theme);
   await row('crm:c1').click(ROW);await page.waitForTimeout(250);
   const chip=await page.evaluate(()=>{const b=document.querySelector('#ws-inbox-detail .ws-dock [data-action="ws-crm-send"]'),c=document.querySelector('#ws-inbox-detail .ws-dock [data-action="ws-crm-copy"]');if(!b||!c)return null;const s=getComputedStyle(b,'::after'),t=getComputedStyle(c,'::after');return {send:b.dataset.kbd,copy:c.dataset.kbd,sendAfter:s.content,copyAfter:t.content,shown:s.display,color:s.color,bg:window.__effBg(b,'::after'),copyColor:t.color,copyBg:window.__effBg(c,'::after'),name:b.textContent.replace(/\s+/g,' ').trim()};});
   check(`고정 칸 단추에 글쇠 표(Ctrl Enter, R)가 단추 이름과 섞이지 않고 4.5:1로 보임(${theme==='night'?'검정':'흰'} 판)`,Boolean(chip)&&chip.send==='Ctrl Enter'&&chip.copy==='R'&&!/^(none|normal)$/.test(chip.sendAfter)&&chip.shown!=='none'&&chip.name==='김하린 님께 메일 보내기'&&contrast(chip.color,chip.bg)>=4.5&&contrast(chip.copyColor,chip.copyBg)>=4.5,JSON.stringify(chip));
  }
  await page.evaluate(()=>{window.SynkLobbyTheme.set('night');});await row('crm:c1').click(ROW);await page.waitForTimeout(250);
  const sideLink=page.locator('#ws-side a.ws-side-link[href]').first();
  if(await sideLink.count()){
   await sideLink.focus();await page.keyboard.press('Control+Enter');await page.waitForTimeout(400);
   const linkKey=await page.evaluate(()=>({form:Boolean(document.querySelector('form[data-crm-form="send-inquiry-reply"]')),sel:workspaceInbox.sel}));
   for(const extra of context.pages())if(extra!==page)await extra.close();
   check('링크에 초점을 둔 Ctrl Enter는 주 단추를 누르지 않음(새 탭 열기는 링크 몫)',!linkKey.form&&sendPosts===0&&linkKey.sel==='crm:c1',JSON.stringify({...linkKey,sendPosts}));
  }else check('링크에 초점을 둔 Ctrl Enter 확인(사이드바 링크)',false,'링크 없음');
  await row('crm:c1').click({button:'right',...ROW});await page.waitForTimeout(150);
  await page.keyboard.press('Control+KeyH');await page.waitForTimeout(200);s=await state();
  for(const extra of context.pages())if(extra!==page)await extra.close();
  check('메뉴가 열린 동안 Ctrl 글쇠는 브라우저 몫(메뉴만 닫고 나중에를 하지 않음)',!s.menu&&!s.skipped&&s.sel==='crm:c1',`${s.menu} | ${s.skipped} | ${s.sel}`);
  await row('qd').click(ROW);await page.waitForTimeout(300);
  const qdGone=await page.evaluate(()=>{const keep={data:qdState.data,error:qdState.error};const read=()=>{const d=document.querySelector('#ws-inbox-detail-body .ws-dempty');return {sel:workspaceInbox.sel,title:d?.querySelector('h2')?.textContent||'',retry:d?.querySelector('[data-action="ws-turn-retry"]')?.dataset.group||''};};
   qdState.data=null;qdState.error=null;workspaceTurnPaint();const loading=read();
   qdState.error=new Error('결재 자료 시험 실패');workspaceTurnPaint();const failed=read();
   qdState.data=keep.data;qdState.error=keep.error;workspaceTurnPaint();return {loading,failed,back:Boolean(document.querySelector('#ws-inbox-detail [data-qd-root]'))};});
  check('결재 줄을 고른 채 결재 자료를 읽는 중이면 읽는 중, 못 읽으면 다시 읽기(빠졌다고 하지 않음)',qdGone.loading.sel==='qd'&&qdGone.loading.title==='결재할 안건을 확인하는 중입니다'&&qdGone.failed.title==='다시 불러오지 못했습니다'&&qdGone.failed.retry==='qd'&&qdGone.back,JSON.stringify(qdGone));
  await row('crm:c1').click(ROW);
  for(const [vw,vh] of [[1280,800],[1180,820],[1100,800],[960,720],[800,700],[761,700]]){
   await page.setViewportSize({width:vw,height:vh});s=await scene(`10-${vw}`,350);check(`${vw} 가로 넘침 없음`,!s.overflowX);
   if(vw===1180){const mix=await page.evaluate(()=>{const said=document.querySelector('#ws-inbox-detail .ws-said-t'),hist=document.querySelector('#ws-inbox-detail .ws-hist-inline .ws-hist-x');if(!said||!hist)return null;const a=getComputedStyle(said),b=getComputedStyle(hist);return {said:[a.color,a.fontSize],hist:[b.color,b.fontSize]};});
    check('1180 자세히 끝 기록은 받은 글보다 흐리고 작은 글',Boolean(mix)&&mix.said[0]!==mix.hist[0]&&parseFloat(mix.hist[1])<parseFloat(mix.said[1]),JSON.stringify(mix));}
  }
  await page.locator('.ws-side-toggle').first().click();await page.waitForTimeout(250);
  const sideOpened=await page.evaluate(()=>({inert:document.getElementById('main')?.inert===true,overlay:document.documentElement.dataset.wsSideOverlay||''}));
  // 카본 K1: 겹친 사이드바를 연 채 제목줄의 찾기와 명령을 누르면 사이드바가 닫히고 명령창만 남는다
  if(sideOpened.overlay==='open'&&await page.locator('.ws-titlebar .ws-tb-cmd').count()){
   await page.locator('.ws-titlebar .ws-tb-cmd').click();await page.waitForTimeout(300);
   const cmdOpen=await page.evaluate(()=>({overlay:document.documentElement.dataset.wsSideOverlay||'',layer:Boolean(document.getElementById('overlay')?.children.length||document.querySelector('dialog[open],:is([role="dialog"],[aria-modal="true"]):not([hidden],[inert],#ws-side)'))}));
   await page.keyboard.press('Tab');await page.waitForTimeout(80);
   const tabbed=await page.evaluate(()=>Boolean(document.activeElement?.closest?.('#ws-side')));
   check('겹친 메뉴를 연 채 찾기와 명령을 누르면 메뉴가 닫히고 Tab이 명령창 밖으로 끌려가지 않음',!cmdOpen.overlay&&cmdOpen.layer&&!tabbed,JSON.stringify({cmdOpen,tabbed}));
   await page.keyboard.press('Escape');await page.waitForTimeout(250);
   await page.locator('.ws-side-toggle').first().click();await page.waitForTimeout(250);
  }
  await page.setViewportSize({width:1100,height:800});await page.waitForTimeout(350);
  const sideAfter=await page.evaluate(()=>({inert:document.getElementById('main')?.inert===true,overlay:document.documentElement.dataset.wsSideOverlay||''}));
  check('겹쳐 뜬 메뉴를 연 채 창이 넓어지면 메뉴가 내려가고 본문 잠금이 풀림',sideOpened.inert&&sideOpened.overlay==='open'&&!sideAfter.inert&&!sideAfter.overlay,JSON.stringify({sideOpened,sideAfter}));
  await page.setViewportSize({width:390,height:844});s=await scene('20-390-list',500);
  const pathLead=await page.evaluate(()=>{const r=[...document.querySelectorAll('#ws-inbox-body .ws-row')].find(x=>/기숙사 입주 서류/.test(x.textContent||''));const av=r?.querySelector('.ws-av');return av?{kind:av.classList.contains('is-kind'),svg:Boolean(av.querySelector('svg')),text:(av.textContent||'').trim()}:null;});
  check('휴대폰 유학 상담 줄은 글자 대신 학생 그림 이름표',Boolean(pathLead)&&pathLead.kind&&pathLead.svg&&!pathLead.text,JSON.stringify(pathLead));
  check('휴대폰은 목록만',s.detailOpen==='closed'&&!s.detailKey,`${s.detailOpen} ${s.detailKey}`);
  // 휴대폰 더보기 탭의 관리 항목 수(관리자)는 탭 그림 위 작은 배지다. 수가 0인 계정도 꾸밈을 보도록 잠깐 3을 넣어 잰다(Fable F2)
  const adminBadge=await page.evaluate(()=>{const b=document.querySelector('#ws-tools-toggle [data-ws-admin-count]');if(!b)return null;const was=[b.hidden,b.textContent];b.hidden=false;b.textContent='3';const cs=getComputedStyle(b),r=b.getBoundingClientRect(),label=document.querySelector('#ws-tools-toggle>span')?.getBoundingClientRect();const out={pos:cs.position,bottom:Math.round(r.bottom),labelTop:label?Math.round(label.top):null};b.hidden=was[0];b.textContent=was[1];return out;});
  check('휴대폰 더보기 탭의 관리 항목 수는 글 아래 맨 글자가 아니라 그림 위 배지',Boolean(adminBadge)&&adminBadge.pos==='absolute'&&adminBadge.labelTop!==null&&adminBadge.bottom<=adminBadge.labelTop,JSON.stringify(adminBadge));
  // 연결 끊김 띠, 되돌리기 알림, 앱 알림이 함께 떠도 아래 탭 위에 차례로 쌓인다(Fable F1, F5). 브라우저가 끊긴 것으로 읽게 해 실제 길(wsNetSync)로 띠를 세우고, 다시 읽기 없이 걷는다
  const stackAt=await page.evaluate(async()=>{Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});wsNetSync('offline');wsOfficeToast('알림 자리 확인',{label:'되돌리기',run:()=>{}});notify('앱 알림 자리 확인');await new Promise(r=>setTimeout(r,250));const r=e=>{const b=document.querySelector(e)?.getBoundingClientRect();return b?{l:b.left,t:b.top,r:b.right,b:b.bottom}:null;};const out={band:r('#ws-net-band'),toast:r('.ws-toast'),app:r('#toast'),tabbar:r('.ws-tabbar'),netH:document.documentElement.style.getPropertyValue('--ws-net-h')};wsOfficeToastHide();document.getElementById('toast')?.classList.remove('visible','show');delete navigator.onLine;wsNetPaint();out.after=Boolean(document.getElementById('ws-net-band'))||Boolean(document.documentElement.style.getPropertyValue('--ws-net-h'));return out;});
  const meet2=(a,b)=>a&&b&&a.l<b.r&&b.l<a.r&&a.t<b.b&&b.t<a.b;
  check('휴대폰 연결 띠, 되돌리기 알림, 앱 알림이 아래 탭 위에 서로 겹치지 않고 쌓임',Boolean(stackAt.band&&stackAt.toast&&stackAt.app&&stackAt.tabbar&&stackAt.netH)&&!stackAt.after&&!meet2(stackAt.band,stackAt.toast)&&!meet2(stackAt.band,stackAt.app)&&!meet2(stackAt.toast,stackAt.app)&&!meet2(stackAt.band,stackAt.tabbar)&&!meet2(stackAt.toast,stackAt.tabbar)&&!meet2(stackAt.app,stackAt.tabbar),JSON.stringify(stackAt));
  await page.setViewportSize({width:390,height:560});await page.evaluate(()=>window.scrollTo(0,420));await page.waitForTimeout(300);
  const stick=await page.evaluate(()=>{const lh=document.getElementById('ws-inbox-head').getBoundingClientRect(),grps=[...document.querySelectorAll('#ws-inbox-body .ws-grp')].map(g=>g.getBoundingClientRect()).filter(r=>r.bottom>0&&r.top<220);return {scrollY:Math.round(scrollY),lhTop:Math.round(lh.top),lhBottom:Math.round(lh.bottom),grps:grps.map(r=>Math.round(r.top))};});
  await page.screenshot({path:join(output,'20b-390-scrolled.png')});
  await page.evaluate(()=>window.scrollTo(0,0));await page.setViewportSize({width:390,height:844});await page.waitForTimeout(250);
  check('휴대폰 목록을 내리면 갈래 줄만 붙어 남고 묶음 띠는 그 바로 아래(가려지지 않음)',stick.scrollY>0&&stick.lhTop<0&&stick.grps.length>0&&stick.grps.every(top=>top>=stick.lhBottom-1),JSON.stringify(stick));
  await page.locator('#ws-tools-toggle').click();await page.waitForTimeout(400);await scene('26-390-more',100);
  const sheet=await page.evaluate(()=>{const k=document.querySelector('#ws-tools-drawer .ws-theme-k'),d=document.getElementById('ws-tools-drawer');return k&&d?{label:k.textContent.trim(),color:getComputedStyle(k).color,bg:window.__effBg(k)}:null;});
  check('더보기 시트의 바탕 색 글이 시트 위에서 읽힘(4.5:1, 검정 판)',Boolean(sheet)&&contrast(sheet.color,sheet.bg)>=4.5,JSON.stringify(sheet));
  // 흰 판에서도 같은 글을 잰다(카본 K2). 판을 바꾸면 시트가 다시 그려질 수 있어 열린 채로 다시 읽는다
  await page.evaluate(()=>{window.SynkLobbyTheme.set('paper');});await page.waitForTimeout(250);
  if(await page.evaluate(()=>document.getElementById('ws-tools-toggle')?.getAttribute('aria-expanded')!=='true')){await page.locator('#ws-tools-toggle').click();await page.waitForTimeout(400);}
  const sheetPaper=await page.evaluate(()=>{const k=document.querySelector('#ws-tools-drawer .ws-theme-k');return k?{label:k.textContent.trim(),color:getComputedStyle(k).color,bg:window.__effBg(k)}:null;});
  check('더보기 시트의 바탕 색 글이 시트 위에서 읽힘(4.5:1, 흰 판)',Boolean(sheetPaper)&&contrast(sheetPaper.color,sheetPaper.bg)>=4.5,JSON.stringify(sheetPaper));
  await page.evaluate(()=>{window.SynkLobbyTheme.set('night');});await page.waitForTimeout(250);
  await page.keyboard.press('Escape');await page.waitForTimeout(250);
  if(await page.evaluate(()=>document.getElementById('ws-tools-toggle')?.getAttribute('aria-expanded')==='true'))await page.locator('#ws-tools-scrim').click();
  await page.waitForTimeout(200);
  await row('crm:c2').click(ROW);s=await scene('21-390-detail');check('휴대폰 줄 누르면 자세히와 기록 한 칸',s.detailOpen==='open'&&s.hist==='crm:c2',`${s.detailOpen} ${s.hist}`);
  const note=await page.evaluate(()=>document.querySelector('#ws-inbox-detail .ws-said.is-note .ws-said-h')?.textContent||'');
  check('휴대폰 유학 상담 자세히는 자동 알림 이름과 때를 단다',/상담 알림/.test(note)&&/\d+:\d{2}/.test(note),note);
  const histPhone=await page.evaluate(()=>{const h=document.querySelector('#ws-inbox-detail .ws-hist-inline');return h&&getComputedStyle(h).display!=='none'?h.textContent.replace(/\s+/g,' ').trim():'';});
  check('휴대폰 유학 상담 자세히 끝에 기록(올라온 때, 기다림은 알림 글이 말하므로 「지금」 줄 없음)',/(오늘|어제) (오전|오후) \d+:\d{2}/.test(histPhone)&&/학생 상담이 올라왔습니다/.test(histPhone)&&!/지금/.test(histPhone),histPhone);
  const next=page.locator('#ws-inbox-dbar [data-action="ws-queue-next"]');
  check('휴대폰 자세히 머리의 「나중에」와 「다음 일」',await next.isVisible()&&await page.locator('#ws-inbox-dbar [data-action="ws-queue-skip"]').isVisible());
  const length=await page.evaluate(()=>history.length);await page.evaluate(()=>window.scrollTo(0,300));
  await next.click();s=await scene('22-390-next');const after=await page.evaluate(()=>[history.length,Math.round(window.scrollY)]);
  check('휴대폰 「다음 일」: 자세히 그대로, 기록 칸 하나, 맨 위',s.detailOpen==='open'&&s.sel!=='crm:c2'&&after[0]===length&&after[1]===0&&s.hist===s.sel,`${s.sel} ${length}->${after[0]} y=${after[1]}`);
  check('휴대폰 자세히 가로 넘침 없음',!s.overflowX);const phoneSel=s.sel;
  await page.goBack();s=await scene('23-390-back',800);check('뒤로 가기가 목록으로',s.detailOpen==='closed',s.detailOpen);
  const tabBack=await page.evaluate(()=>getComputedStyle(document.querySelector('.ws-tabbar')).display);check('목록으로 돌아오면 아래 탭이 다시 보임',tabBack!=='none',tabBack);
  await page.setViewportSize({width:1440,height:900});s=await scene('24-back-1440');check('넓게 돌아오면 고른 일 그대로',s.sel===phoneSel&&s.detailKey===phoneSel,`${s.sel} ${s.detailKey}`);
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
  await row('crm:c1').click(ROW);s=await scene('25-390-inquiry');
  const dock=await page.evaluate(()=>{const acts=document.querySelector('#ws-inbox-detail .ws-dock>.ws-acts'),tab=document.querySelector('.ws-tabbar'),btn=acts?.querySelector('.ws-btn-primary');if(!acts||!tab||!btn)return null;const a=acts.getBoundingClientRect(),b=btn.getBoundingClientRect(),end=acts.lastElementChild.getBoundingClientRect(),first=acts.firstElementChild.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return {pos:getComputedStyle(acts).position,tab:getComputedStyle(tab).display,bottom:Math.round(innerHeight-a.bottom),start:Math.round(first.left),end:Math.round(innerWidth-end.right),label:btn.innerText.replace(/\s+/g,' ').trim(),hit:Boolean(hit&&btn.contains(hit)),said:document.querySelector('#ws-inbox-detail .ws-said-h')?.textContent||''};});
  check('휴대폰 자세히는 아래 탭을 숨기고 단추 줄이 맨 아래에서 양끝까지 채움(주 단추는 짧은 이름)',Boolean(dock)&&dock.pos==='fixed'&&dock.tab==='none'&&dock.bottom===0&&dock.start===16&&dock.end===16&&dock.hit&&dock.label==='메일 보내기',JSON.stringify(dock));
  check('휴대폰 고객 문의 자세히에 보낸 사람과 받은 때',/김하린/.test(dock?.said||'')&&/\d+:\d{2}/.test(dock?.said||''),JSON.stringify(dock));
  assert.deepEqual(report.failed,[]);assert.deepEqual(report.errors,[]);report.ok=true;
 }catch(error){failure=error;report.ok=false;report.failure=error.stack;if(page)try{await page.screenshot({path:join(output,'failure.png')});}catch{}}
 finally{
  try{if(browser)report.browserCleanup=await closeOwnedBrowser(browser);}catch(e){failure||=e;report.ok=false;}
  try{await fixture?.close();}catch(e){failure||=e;report.ok=false;}
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
 }
 console.log(JSON.stringify({ok:report.ok,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,5),output,failure:failure?.message}));if(failure)throw failure;
});
