// 사무실 세 칸(12-13 클라이언트 틀) 실제 브라우저 확인. 시험 서버(시험 계정, 합성 자료)에 관리자로 들어가 고객 대기, 고객 일, 메신저 할 일, 결재 안건을
// 가짜 응답으로 채운 뒤 처음 고름, J와 K, 오른쪽 클릭 메뉴, H와 되돌리기, 수정 요청 글 지키기, Ctrl Enter 처리 뒤 다음 일, 살아 있는 결재판 옮기기,
// 폭 손잡이, 흰 판과 검정 판, 1280~761 폭, 휴대폰 자세히 기록과 「다음 일」을 눌러 본다. 여섯째 판 장면(메신저 후보 고르기와 답글 보내기, 의견 표시로 가기,
// 휴대폰 전문 펼치기)도 찍는다. 답글 보내기와 되돌리기는 가짜 응답 길로만 받아 아무 메시지도 보내지 않고 운영 자료를 쓰지 않는다.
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
  const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:process.env.PREVIEW_OUT,size:{width:1440,height:900}}});
  await context.addCookies([{name:'synk_company_session',value:fixture.cookieFor(fixture.admin),url:fixture.base}]);
  const V4=process.env.PREVIEW_V4||'';if(V4)await context.route(/\/__v4\.css/,r=>r.fulfill({path:V4,contentType:'text/css; charset=utf-8'}));page=await context.newPage();const V4JS=process.env.PREVIEW_V4JS||'';const v4=async()=>{if(V4)await page.addStyleTag({url:'/__v4.css'});if(V4JS){const {readFileSync}=await import('node:fs');await page.evaluate(readFileSync(V4JS,'utf8'));await page.waitForTimeout(300);}};page.setDefaultTimeout(6000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push('console: '+m.text());});
  const uid=fixture.admin.id;const T0=(()=>{const now=Date.now(),k=new Date(now+9*36e5);return Math.min(Date.UTC(k.getUTCFullYear(),k.getUTCMonth(),k.getUTCDate(),1,40),now-5*6e4);})();const ago=h=>new Date(T0-h*36e5).toISOString();const IMG='C:/Users/q1212/Documents/SYNK-appsscript/docs/디자인/synk.im_두줄기_리디자인_20261208/시안/img/';await context.route(/\/__img\//,r=>r.fulfill({path:IMG+decodeURIComponent(new URL(r.request().url()).pathname.slice(7)),contentType:'image/webp'}));const FX='C:/Users/q1212/Documents/SYNK-appsscript/docs/디자인/워크스페이스_클라이언트_20261212/여섯째판/자료/';await context.route(/\/__fx\//,r=>r.fulfill({path:FX+decodeURIComponent(new URL(r.request().url()).pathname.slice(6)),contentType:'image/webp'}));let chatDone=false;
  const json=(route,body)=>route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(body)});
  await context.route(/\/api\/workspace\/search/,route=>json(route,{ok:true,items:[{kind:'customer',title:'김하린',subtitle:'harin@example.test, 문의 2건, 프로젝트 1건',badge:'일반 여정',href:'/?tab=crm'},{kind:'inquiry',title:'단체 강의 견적 문의',subtitle:'harin@example.test, 다음 달 사내 교육으로 AI 강의 3회를 문의합니다.',badge:'새 문의',href:'/?tab=crm'},{kind:'inquiry',title:'AI 기초 강의 문의',subtitle:'harin@example.test, 팀원 다섯 명이 함께 들을 수 있는 강의를 찾습니다.',badge:'답변 완료',href:'/?tab=crm'}]}));
  await context.route(/\/api\/crm\/urgent-queue/,route=>json(route,{items:[
   {id:'c1',room:'desk',title:'단체 강의 견적 문의',kind:'inquiry',customerName:'김하린',customerId:'k1',waitingHours:26,waitingSince:ago(26),priority:0,summary:'다음 달 사내 교육으로 AI 강의 3회를 문의합니다.',draftReply:'안녕하세요 김하린 님, 다시 찾아 주셔서 고맙습니다.\n\n말씀하신 대로 다음 달 목요일 오후에 2시간씩 3회, 회사로 찾아가는 방식이 가능합니다. 25명 기준 견적과 가능한 날짜를 정리해 내일 오전까지 보내 드리겠습니다.\n\nSYNK 드림',href:'/?tab=crm',dueDate:kst(-1),
    email:'harin@example.test',channel:'홈페이지 문의 양식',inquiryType:'단체 강의',classifiedAt:ago(25.95),
    message:'안녕하세요. 직원 40명 규모의 디자인 회사에서 교육을 맡고 있는 김하린입니다.\n\n다음 달 사내 교육으로 AI 활용 강의를 3회 열고 싶습니다. 대상은 디자이너와 기획자 25명이고, 매주 목요일 오후 2시간씩 회사로 와 주시는 방식이면 좋겠습니다.\n\n지난 10월 실습 강의 반응이 좋아서 이번에는 실제 업무 자료로 해 보고 싶어요. 대략적인 견적과 가능한 날짜를 알려 주시면 내부 결재를 올리겠습니다.',
    customer:{inquiries:2,projects:1,sinceDays:73,ownerName:'지우',history:[{kind:'inquiry',title:'AI 기초 강의 문의',date:'10월 2일'},{kind:'project',title:'신입 디자이너 AI 실습 1회',date:'10월 24일'}]}},
   {id:'c2',room:'path',title:'기숙사 입주 서류 확인',kind:'path_case',customerName:'유학 상담 학생',waitingHours:5,waitingSince:ago(5),priority:1,summary:'학생이 상담사의 답변을 기다리고 있어요.',message:'기숙사 입주 서류에 재학증명서 원본이 꼭 필요한지 궁금합니다. 지금은 사본만 가지고 있어요.',href:'/?tab=crm'},
   {id:'c3',room:'shift',title:'수강 후기 부탁할 차례',kind:'reminder',reminderId:'r3',customerName:'박서준',customerId:'k3',waitingHours:0,priority:3,dueDate:kst(1),summary:'지난주 수강생에게 후기를 부탁할 차례입니다.'}]}));
  let sendPosts=0;
  await context.route(/\/api\/website-inquiries\/c1\/send-reply/,route=>{sendPosts++;return route.fulfill({status:500,contentType:'application/json; charset=utf-8',body:JSON.stringify({error:'시험에서는 보내지 않습니다.'})});});
  await context.route(/\/api\/website-inquiries\/c1$/,route=>route.request().method()!=='GET'?route.abort():json(route,{id:'c1',revision:3,email:'harin@example.test',name:'김하린',type:'단체 강의',message:'안녕하세요. 직원 40명 규모의 디자인 회사에서 교육을 맡고 있는 김하린입니다.',status:'new',classification:{label:'단체 강의 문의'},replyDraft:'안녕하세요'}));
  await context.route(/\/api\/client-workflow(\?|$)/,route=>route.request().method()!=='GET'?route.continue():json(route,{items:[
   {id:'w1',group:'review',reviewerId:uid,ownerId:'x1',ownerName:'이도윤',title:'1차 편집본 검토',kind:'feedback',projectId:'p1',projectTitle:'호텔 프런트 체험 광고 30초',customerName:'하루담호텔',text:'프런트 직원이 웃는 장면이 조금 길어요. 체크인 장면을 먼저 보여 주면 좋겠습니다.',statusLabel:'검토 중',status:'review',dueDate:kst(0),actions:[{action:'accept',label:'검토 끝내기'},{action:'request_changes',label:'더 고치기'}],href:'/?tab=workroom',actionLabel:'고객 화면에서 열기',messageId:'m1',revision:1,createdAt:ago(20),updatedAt:ago(19.8),
    version:{label:'v2',name:'1차 편집본',poster:'/__img/ent-hotel.webp',duration:30,uploadedAt:ago(26),by:'이도윤'},
    versions:[{label:'v2',name:'1차 편집본',at:ago(26),now:true},{label:'v1',name:'콘티 영상',at:ago(140)}],
    comments:[{t:7,text:'프런트 직원이 웃는 장면이 조금 길어요. 체크인 장면을 먼저 보여 주면 좋겠습니다.',at:ago(20),by:'하루담호텔'},{t:24,text:'마지막 로고 앞 문구는 「오늘도, 하루담」으로 바꿔 주세요.',at:ago(19.9),by:'하루담호텔'}]},
   {id:'w2',group:'next',ownerId:uid,title:'자막 수정본 올리기',kind:'task',projectId:'p2',projectTitle:'헬스장 리뷰 영상',customerName:'핏앤코',statusLabel:'진행 중',status:'doing',dueDate:kst(2),actions:[{action:'complete',label:'완료'}],messageId:'m2',revision:2,updatedAt:'2026-12-11T03:00:00Z'}]}));
  const t1={id:'t1',title:'녹틴 데뷔 티저 표지 고르기',dueDate:kst(0),createdAt:ago(1.5),createdBy:{id:'u2',name:'이도윤'},assignee:{id:uid,name:'지우'},reviewer:{id:'u3',name:'최유나'},stage:'requested',allowedStages:['accepted'],channelId:'ch1',messageId:'mm1',revision:1,
   room:{name:'녹틴 데뷔 준비',team:'PULSE 녹틴 팀',members:5},
   message:{body:'녹틴 데뷔 티저 표지 후보 세 장입니다. 금요일 공개라 내일 오전까지 하나 골라 주세요.',createdAt:ago(1.5),user:{id:'u2',name:'이도윤'},files:[{tag:'A',label:'단독 세로',url:'/__img/pulse-noctin-m12.webp',w:720,h:960},{tag:'B',label:'단체 가로',url:'/__img/group-noctin.webp',w:1600,h:900},{tag:'C',label:'단체 와이드',url:'/__fx/noctin-wide.webp',w:1600,h:686}]},
   replies:[{user:{id:'u3',name:'최유나'},createdAt:ago(1.0),body:'B가 제일 녹틴다워요. 첫 공개는 건물까지 보이는 B가 분위기가 삽니다.'},{user:{id:'u2',name:'이도윤'},createdAt:ago(0.8),body:'A는 둘째 주 개인 티저에 쓸 예정이라 이번에는 B와 C 가운데 골라 주시면 됩니다. C는 홈페이지 맨 위 띠에 쓸 와이드 판입니다.'}],
   canManage:true};
  const t2={id:'t2',title:'월간 보고서 초안',dueDate:kst(4),createdAt:'2026-12-11T09:00:00Z',createdBy:{id:'u3',name:'최유나'},assignee:{id:uid,name:'지우'},stage:'accepted',allowedStages:['doing','done'],channelId:'ch2',messageId:'mm2',revision:1,message:{body:'지난달 숫자를 정리해 주세요.'},canManage:true};
  // 답글 보내기와 되돌리기(합성): 실제 메신저 대신 보낸 글을 그대로 돌려준다
  await context.route(/\/messenger\/api\/channels\/[^/]+\/messages$/,route=>{if(route.request().method()!=='POST')return route.fallback();let b={};try{b=JSON.parse(route.request().postData()||'{}');}catch{}return json(route,{message:{id:'mr'+Date.now(),channelId:'ch1',body:String(b.body||''),createdAt:new Date().toISOString(),user:{id:uid,name:'지우'},replyToId:b.replyToId||null}});});
  await context.route(/\/messenger\/api\/messages\/[^/]+$/,route=>route.request().method()==='DELETE'?json(route,{ok:true}):route.fallback());
  await context.route(/\/messenger\/api\/workday/,route=>json(route,{today:{groups:{reply:chatDone?[]:[t1],review:[],due:[],recovery:[]}},remaining:{groups:{upcoming:[t2]}}}));
  await context.route(/\/messenger\/api\/messages\/mm1\/task/,route=>{chatDone=true;return json(route,{ok:true});});
  const card=(id,kind,title,badge,summary)=>({key:`collected:${kind}:${id}`,source:'collected',kind,id,title,summary,detail:'',badge,href:`/?tab=research&section=${kind}`,okLabel:'써 볼 것',noLabel:'안 씀',multiChoice:false,payload:{section:kind,id},decide:{method:'POST',url:`/api/collected/${kind}/decision`,ok:{id,status:'써 볼 것',expectedDecidedAt:null},no:{id,status:'안 씀',expectedDecidedAt:null}}});
  await context.route(/\/api\/ops-quick-decisions$/,route=>json(route,{totalRemaining:2,hasMore:false,partial:false,bySource:{opsApprovals:0,tipShares:0,collected:2,rsiHealth:0},items:[card('d1','design','주간 보기의 고정 머리줄','디자인 참고','일정을 길게 내려도 요일 머리줄이 위에 붙어 있어 날짜를 놓치지 않습니다. 강의 일정 화면에 바로 쓸 수 있습니다.'),card('d2','contest','청년 창업 지원사업 2차 모집','공모전과 지원사업','예비 창업자에게 사업화 자금을 지원합니다. 접수는 이달 26일에 마감합니다.')]}));

  await page.goto(fixture.base+'/?tab=home');await page.waitForFunction(()=>typeof workspaceInbox!=='undefined'&&workspaceInbox.sel==='qd',null,{timeout:15000});await v4();
  const shot=async(name,wait=500)=>{await page.waitForTimeout(wait);await page.screenshot({path:join(output,name+'.png')});};
  // e판: 답장 칸을 쓰는 중인 모습(글 끝에 커서)으로 찍는다. 커서가 보이게 caret을 그대로 둔다
  const shotF=async(name,wait=500)=>{await page.waitForTimeout(wait);if(process.env.PREVIEW_FOCUS){await page.evaluate(()=>{const t=document.querySelector('#ws-reply');if(t){t.focus({preventScroll:true});const n=t.value.length;t.setSelectionRange(n,n);}});await page.waitForTimeout(80);}await page.screenshot({path:join(output,name+'.png'),caret:'initial'});};
  const dump=async()=>{if(!process.env.PREVIEW_DUMP)return;const d=await page.evaluate(()=>{const o=(s,n=900)=>{const e=document.querySelector(s);return e?e.outerHTML.slice(0,n):null;};const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)];};return {ihead:o('#ws-inbox-head',1600),dbar:o('.ws-inbox-detail>.ws-dbar',1400),said:o('#ws-inbox-detail .ws-said',1200),props:o('.ws-inbox-props',1800),pinl:o('.ws-dpad>.ws-props-inline',1600),src:o('.ws-dpad>.ws-src',500),obig:o('.ws-o-big',700),row:o('#ws-inbox-body .ws-row[data-key="crm:c1"]',1200),head:o('.v5e-head',700),qd:o('.ws-qd-pin .ws-row',1400),tb:o('.ws-titlebar',900),inboxFirst:document.querySelector('.ws-inbox')?.firstElementChild?.className,hist:o('.ws-hist-inline',900),dpadKids:[...(document.querySelector('.ws-dpad')?.children||[])].map(c=>c.className+':'+getComputedStyle(c).display),dpadParent:(()=>{const d=document.querySelector('.ws-dpad');const out=[];for(let e=d;e&&out.length<5;e=e.parentElement){const cs=getComputedStyle(e);out.push(e.className+'|'+cs.display+'|'+cs.overflowY+'|'+Math.round(e.getBoundingClientRect().height));}return out;})(),allWork:[...document.querySelectorAll('select')].filter(e=>/모든 업무/.test(e.options[e.selectedIndex]?.text||'')).map(e=>{const cs=getComputedStyle(e),r=e.getBoundingClientRect();return {cls:e.className,parent:e.parentElement.className,w:Math.round(r.width),cw:e.clientWidth,sw:e.scrollWidth,pad:cs.paddingLeft+' '+cs.paddingRight,font:cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily.slice(0,40),fs:cs.fieldSizing||'',ap:cs.appearance,ti:cs.textIndent,ta:cs.textAlign,ov:cs.overflow};}),scopeLine:(()=>{const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){if(n.textContent.includes('내 소속')){const e=n.parentElement;const r=e.getBoundingClientRect();const chain=[];for(let x=e;x&&chain.length<6;x=x.parentElement)chain.push((x.tagName||'').toLowerCase()+'.'+String(x.className||'').split(' ').join('.')+'['+getComputedStyle(x).display+']');out.push(Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width)+' '+chain.join(' < '));}}return out;})(),saidW:(()=>{const e=document.querySelector('.ws-dpad>.ws-said');if(!e)return null;const cs=getComputedStyle(e);return cs.maxWidth+' '+Math.round(e.getBoundingClientRect().width);})(),send:o('.ws-dock .ws-btn-primary',700),status:o('.ws-statusbar',1600),tabbar:(()=>{const t=document.querySelector('.ws-tabbar');if(!t)return null;const cs=getComputedStyle(t);return cs.paddingTop+' '+cs.paddingBottom+' h'+Math.round(t.getBoundingClientRect().height);})(),fonts:[...new Set([...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family+' '+f.weight))],rects:{list:r('.ws-inbox>*:first-child'),cmd:r('.ws-tb-cmd'),tbc:r('.ws-tb-c'),dbar:r('.ws-inbox-detail>.ws-dbar'),dpad:r('.ws-dpad'),dock:r('.ws-dpad>.ws-dock')}};});await writeFile(join(output,'dom-'+(await page.evaluate(()=>innerWidth))+'.json'),JSON.stringify(d,null,1));};
const dumps={};const dump2=async(name,sels)=>{dumps[name]=await page.evaluate(s=>Object.fromEntries(s.map(x=>{const e=document.querySelector(x);if(!e)return [x,null];const b=e.getBoundingClientRect();return [x,{box:[Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)],html:e.outerHTML.slice(0,2600)}];})),sels);};
  const probe=async(name,sels)=>{if(!process.env.PREVIEW_PROBE)return;dumps['probe:'+name]=await page.evaluate(s=>{const K=['display','position','left','top','width','height','color','backgroundColor','borderTopWidth','borderTopColor','borderRadius','boxShadow','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','padding','margin','gap','opacity','strokeWidth','fill','objectFit'];const one=(e,pseudo)=>{const c=getComputedStyle(e,pseudo||null);const o={};for(const k of K){const v=c[k];if(v&&v!=='none'&&v!=='normal'&&v!=='auto'&&v!=='0px'&&v!=='rgba(0, 0, 0, 0)')o[k]=String(v).slice(0,90);}return o;};const out={};for(const x of s){const [sel,pseudo]=x.split('::');const all=[...document.querySelectorAll(sel)];const e=all[0];if(!e){out[x]=null;continue;}const b=e.getBoundingClientRect();const chain=[];let a=e;for(let i=0;i<4&&a;i++){chain.push((a.tagName||'').toLowerCase()+(a.id?'#'+a.id:'')+(a.className&&typeof a.className==='string'?'.'+a.className.trim().split(/\s+/).join('.'):''));a=a.parentElement;}out[x]={n:all.length,box:[Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)],chain,css:one(e,pseudo?'::'+pseudo:null),text:(e.textContent||'').trim().slice(0,60)};}return out;},sels);};
   const keyOf=t=>page.evaluate(t=>[...document.querySelectorAll('#ws-inbox-body .ws-row')].find(r=>(r.querySelector('.ws-rt')?.textContent||'').includes(t))?.dataset.key||'',t);
  const geo=async name=>{dumps[name+':geo']=await page.evaluate(()=>{const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)];};const over=[...document.querySelectorAll('#ws-inbox-detail *,#ws-inbox-props *,#ws-inbox-body *')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX==='visible'&&e.clientWidth>0).slice(0,8).map(e=>e.className+':'+e.scrollWidth+'>'+e.clientWidth);const lb=document.querySelector('#ws-inbox-body'),lcs=lb?getComputedStyle(lb):null,fr=document.querySelector('#ws-inbox-body .ws-row:not(.is-qd)');return {lb:lb?{cw:lb.clientWidth,ow:lb.offsetWidth,pr:lcs.paddingRight,oy:lcs.overflowY,sg:lcs.scrollbarGutter,sh:lb.scrollHeight,ch:lb.clientHeight}:null,fr:fr?{w:Math.round(fr.getBoundingClientRect().width),mr:getComputedStyle(fr).marginRight,pw:Math.round(fr.parentElement.getBoundingClientRect().width),pc:fr.parentElement.className}:null,list:r('#ws-inbox-list'),detail:r('#ws-inbox-detail'),props:r('#ws-inbox-props'),dock:r('#ws-inbox-detail .ws-dock'),flow:r('.v6-flow'),title:r('.ws-d-title'),overX:document.documentElement.scrollWidth>innerWidth,over};});};
  const wait=ms=>page.waitForTimeout(ms);
  await page.evaluate(()=>{window.SynkLobbyTheme.set('night');});await wait(500);
  // 0) 메신저 후보와 편집본 그림을 첫 장면 동안 미리 불러 둔다(PC가 바쁠 때도 장면이 바뀌는 순간 큰 그림이 바로 서게)
  await page.evaluate(us=>{window.__v6pre=us.map(u=>{const i=new Image();i.src=u;return i;});return Promise.all(window.__v6pre.map(i=>i.decode().catch(()=>{})));},[...t1.message.files.map(f=>f.url),'/__img/ent-hotel.webp']);
  // 1) 고객 문의를 열면 받은 글, 바닥 작성기, 오른쪽 고객 칸이 한 번에 선다
  await row('crm:c1').click();await wait(1400);
  // 2) 답장 끝에 한 줄을 더 쓰고, 초안으로 되돌린다
  await page.locator('#ws-reply').click();await page.keyboard.press('Control+End');await wait(250);
  await page.keyboard.type(' 궁금한 점은 이 메일로 편하게 물어봐 주세요.',{delay:50});await wait(800);
  await page.locator('.ws-acts .v6-reset[data-v6-reset]').click();await wait(1000);
  // 3) 글쇠 J로 다음 일: 영상 검토, 메신저 일
  await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await wait(200);
  await page.keyboard.press('j');await wait(1300);
  // 3a) 영상 검토: 의견 표시를 누르면 재생 머리와 시각이 그 의견으로 옮겨 가고, 의견 글을 짚는다
  await page.locator('.v6-pin[data-v6-jump="1"]').click();await wait(1600);
  await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await wait(200);
  await page.keyboard.press('j');await wait(1500);
  // 3b) 메신저 일: 후보를 크게 넘겨 보고, B안으로 답글을 보낸다(되돌리기 알림이 선다)
  await page.locator('.v6-thumb[data-v6-show="1"]').click();await wait(900);
  await page.locator('.v6-thumb[data-v6-show="2"]').click();await wait(900);
  await page.locator('.v6-thumb[data-v6-show="1"]').click();await wait(700);
  await page.locator('[data-v6-go]').click();await wait(900);
  await page.keyboard.press('Enter');await wait(1700);
  await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await wait(200);
  // 4) 목록 위로 마우스를 내리면 줄마다 바로가기가 시각 왼쪽에 선다
  for(const key of ['crm:c1','chat:t1','crm:c2']){const box=await row(key).boundingBox();if(box){await page.mouse.move(box.x+box.width*0.55,box.y+box.height/2,{steps:10});await wait(650);}}
  // 5) Ctrl K 명령창: 이름으로 찾으면 고객과 문의가 묶여 나오고, 고른 줄에만 설명이 같은 줄에 붙는다
  await page.keyboard.press('Control+k');await wait(700);
  await page.keyboard.type('하린',{delay:90});await wait(1300);
  await page.keyboard.press('ArrowDown');await wait(600);await page.keyboard.press('ArrowDown');await wait(800);
  await page.keyboard.press('Escape');await wait(500);
  // 6) H로 나중에, 되돌리기 알림
  await row('crm:c1').click();await wait(700);await page.keyboard.press('h');await wait(1800);
  report.ok=true;

 }catch(error){failure=error;report.ok=false;report.failure=error.stack;if(page)try{await page.screenshot({path:join(output,'failure.png')});}catch{}}
 finally{
  try{const v=page?.video();await page?.context().close();if(v){const p=join(output,'v6-ux.webm');await v.saveAs(p);report.video=p;}}catch(e){report.videoError=String(e);}
  try{if(browser)report.browserCleanup=await closeOwnedBrowser(browser);}catch(e){failure||=e;report.ok=false;}
  try{await fixture?.close();}catch(e){failure||=e;report.ok=false;}
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
 }
 console.log(JSON.stringify({ok:report.ok,errors:report.errors.slice(0,5),output,failure:failure?.message}));if(failure)throw failure;
});
