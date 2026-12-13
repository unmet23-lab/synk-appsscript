// 사무실 세 칸(12-13 클라이언트 틀) 실제 브라우저 확인. 시험 서버(시험 계정, 합성 자료)에 관리자로 들어가 고객 대기, 고객 일, 메신저 할 일, 결재 안건을
// 가짜 응답으로 채운 뒤 처음 고름, J와 K, 오른쪽 클릭 메뉴, H와 되돌리기, 수정 요청 글 지키기, Ctrl Enter 처리 뒤 다음 일, 살아 있는 결재판 옮기기,
// 폭 손잡이, 흰 판과 검정 판, 1280~761 폭, 휴대폰 자세히 기록과 「다음 일」을 눌러 본다. 아무 메시지도 보내지 않고 운영 자료를 쓰지 않는다.
// 결과: WORKSPACE_OFFICE_QA_OUT(기본 .tmp/workspace-office-browser)에 장면별 그림과 report.json.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createAdminBrowserFixture} from 'file:///C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/온라인마케팅지도/engagement/company/qa/admin-workspace-fixture.mjs';
import {launchOwnedBrowser,closeOwnedBrowser} from 'file:///C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/온라인마케팅지도/engagement/company/qa/owned-browser.mjs';
import {크롬환경} from 'file:///C:/Users/q1212/Documents/SYNK-appsscript/tools/lib/크롬조종.js';
const require=createRequire('file:///C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/온라인마케팅지도/engagement/company/qa/verify-workspace-office-browser.mjs'),{chromium}=require('playwright'),{화면시험}=require('C:/Users/q1212/Documents/SYNK-appsscript/tools/lib/화면시험.cjs');
const kst=(d=0)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+d*86400000));

await 화면시험({분:8},async()=>{
 const output=resolve(process.env.PREVIEW_OUT);await mkdir(output,{recursive:true});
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
 const row=key=>page.locator(`#ws-inbox-body .ws-row[data-key="${key}"]`);
 const backgroundRender=()=>page.evaluate(()=>{workspaceRepaint.background=true;try{render();}finally{workspaceRepaint.background=false;}});
 try{
  fixture=await createAdminBrowserFixture();browser=await launchOwnedBrowser(chromium,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',env:크롬환경()});
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.addCookies([{name:'synk_company_session',value:fixture.cookieFor(fixture.admin),url:fixture.base}]);
  const V4=process.env.PREVIEW_V4||'';if(V4)await context.route(/\/__v4\.css/,r=>r.fulfill({path:V4,contentType:'text/css; charset=utf-8'}));page=await context.newPage();const V4JS=process.env.PREVIEW_V4JS||'';const v4=async()=>{if(V4)await page.addStyleTag({url:'/__v4.css'});if(V4JS){const {readFileSync}=await import('node:fs');await page.evaluate(readFileSync(V4JS,'utf8'));await page.waitForTimeout(300);}};page.setDefaultTimeout(6000);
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

  await page.goto(fixture.base+'/?tab=home');await page.waitForFunction(()=>typeof workspaceInbox!=='undefined'&&workspaceInbox.sel==='qd',null,{timeout:15000});await v4();
  const shot=async(name,wait=500)=>{await page.waitForTimeout(wait);await page.screenshot({path:join(output,name+'.png')});};
  // e판: 답장 칸을 쓰는 중인 모습(글 끝에 커서)으로 찍는다. 커서가 보이게 caret을 그대로 둔다
  const shotF=async(name,wait=500)=>{await page.waitForTimeout(wait);if(process.env.PREVIEW_FOCUS){await page.evaluate(()=>{const t=document.querySelector('#ws-reply');if(t){t.focus({preventScroll:true});const n=t.value.length;t.setSelectionRange(n,n);}});await page.waitForTimeout(80);}await page.screenshot({path:join(output,name+'.png'),caret:'initial'});};
  const dump=async()=>{if(!process.env.PREVIEW_DUMP)return;const d=await page.evaluate(()=>{const o=(s,n=900)=>{const e=document.querySelector(s);return e?e.outerHTML.slice(0,n):null;};const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)];};return {ihead:o('#ws-inbox-head',1600),dbar:o('.ws-inbox-detail>.ws-dbar',1400),said:o('#ws-inbox-detail .ws-said',1200),props:o('.ws-inbox-props',1800),pinl:o('.ws-dpad>.ws-props-inline',1600),src:o('.ws-dpad>.ws-src',500),obig:o('.ws-o-big',700),row:o('#ws-inbox-body .ws-row[data-key="crm:c1"]',1200),head:o('.v5e-head',700),qd:o('.ws-qd-pin .ws-row',1400),tb:o('.ws-titlebar',900),inboxFirst:document.querySelector('.ws-inbox')?.firstElementChild?.className,hist:o('.ws-hist-inline',900),dpadKids:[...(document.querySelector('.ws-dpad')?.children||[])].map(c=>c.className+':'+getComputedStyle(c).display),dpadParent:(()=>{const d=document.querySelector('.ws-dpad');const out=[];for(let e=d;e&&out.length<5;e=e.parentElement){const cs=getComputedStyle(e);out.push(e.className+'|'+cs.display+'|'+cs.overflowY+'|'+Math.round(e.getBoundingClientRect().height));}return out;})(),allWork:[...document.querySelectorAll('select')].filter(e=>/모든 업무/.test(e.options[e.selectedIndex]?.text||'')).map(e=>{const cs=getComputedStyle(e),r=e.getBoundingClientRect();return {cls:e.className,parent:e.parentElement.className,w:Math.round(r.width),cw:e.clientWidth,sw:e.scrollWidth,pad:cs.paddingLeft+' '+cs.paddingRight,font:cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily.slice(0,40),fs:cs.fieldSizing||'',ap:cs.appearance,ti:cs.textIndent,ta:cs.textAlign,ov:cs.overflow};}),scopeLine:(()=>{const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){if(n.textContent.includes('내 소속')){const e=n.parentElement;const r=e.getBoundingClientRect();const chain=[];for(let x=e;x&&chain.length<6;x=x.parentElement)chain.push((x.tagName||'').toLowerCase()+'.'+String(x.className||'').split(' ').join('.')+'['+getComputedStyle(x).display+']');out.push(Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width)+' '+chain.join(' < '));}}return out;})(),saidW:(()=>{const e=document.querySelector('.ws-dpad>.ws-said');if(!e)return null;const cs=getComputedStyle(e);return cs.maxWidth+' '+Math.round(e.getBoundingClientRect().width);})(),send:o('.ws-dock .ws-btn-primary',700),status:o('.ws-statusbar',1600),tabbar:(()=>{const t=document.querySelector('.ws-tabbar');if(!t)return null;const cs=getComputedStyle(t);return cs.paddingTop+' '+cs.paddingBottom+' h'+Math.round(t.getBoundingClientRect().height);})(),fonts:[...new Set([...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family+' '+f.weight))],rects:{list:r('.ws-inbox>*:first-child'),cmd:r('.ws-tb-cmd'),tbc:r('.ws-tb-c'),dbar:r('.ws-inbox-detail>.ws-dbar'),dpad:r('.ws-dpad'),dock:r('.ws-dpad>.ws-dock')}};});await writeFile(join(output,'dom-'+(await page.evaluate(()=>innerWidth))+'.json'),JSON.stringify(d,null,1));};
  for(const theme of ['night','paper']){
   await page.evaluate(t=>{window.SynkLobbyTheme.set(t);},theme);
   await row('crm:c1').click();await shotF(`a-1440-${theme}-crm`);if(theme==='night')await dump();
   if(theme==='night'){await row('qd').click();await shot('b-1440-night-qd');await row('chat:t1').click();await shot('c-1440-night-chat');await row('crm:c2').click();await shot('d-1440-night-path');
    await row('crm:c1').hover();await shot('e-1440-night-hover',300);
    await page.keyboard.press('Control+k');await shot('f-1440-night-command',400);await page.keyboard.press('Escape');}
  }
  await page.evaluate(()=>{window.SynkLobbyTheme.set('night');});
  await page.setViewportSize({width:1180,height:820});await row('crm:c1').click();await shotF('g-1180');await dump();
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);
  if(await page.evaluate(()=>document.querySelector('#ws-inbox')?.dataset.detail==='open'))await page.goBack();
  await shot('h-390-list',600);
  await row('crm:c1').click();await shotF('i-390-inquiry');await dump();
  report.ok=true;
 }catch(error){failure=error;report.ok=false;report.failure=error.stack;if(page)try{await page.screenshot({path:join(output,'failure.png')});}catch{}}
 finally{
  try{if(browser)report.browserCleanup=await closeOwnedBrowser(browser);}catch(e){failure||=e;report.ok=false;}
  try{await fixture?.close();}catch(e){failure||=e;report.ok=false;}
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
 }
 console.log(JSON.stringify({ok:report.ok,errors:report.errors.slice(0,5),output,failure:failure?.message}));if(failure)throw failure;
});
