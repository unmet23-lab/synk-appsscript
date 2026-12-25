// 12-13 「응, 옮겨 지어」: 워크스페이스를 창 하나짜리 업무 클라이언트로 옮긴 1단계의 고정 규칙(설계 워크스페이스_클라이언트_설계_20261213.md 6절).
// 사무실 세 칸의 누르는 동작(처음 고름, J와 K, 오른쪽 클릭, 되돌리기, 글 지키기, 휴대폰 기록)은 실제 브라우저 확인 qa/verify-workspace-office-browser.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {pickTheme as messengerPick,readStoredTheme as messengerRead,installThemeSync} from '../../../../../tools/company-messenger/public/messenger-shell.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const themeSource=read('./public/workspace-theme.js'),workspaceSource=read('./public/workspace.js'),homeSource=read('./public/marin-home.js'),appSource=read('./public/app.js');
const clientCss=read('./public/workspace-client.css').replace(/\/\*[\s\S]*?\*\//g,'');
const slice=(source,start,end)=>{const a=source.indexOf(start);assert.ok(a>=0,'start: '+start);const b=source.indexOf(end,a);assert.ok(b>a,'end: '+end);return source.slice(a,b+end.length);};

// ── 판: 워크스페이스(workspace-theme.js)와 메신저 틀(messenger-shell.js)이 같은 규칙을 쓴다(설계 4절) ──
function workspaceTheme(stored,{throws=false}={}){
  const attrs={},windowListeners={},storage={getItem(key){if(throws)throw new Error('blocked');return key==='synk.workspace.lobby-theme'?stored:null;},setItem(key,value){if(key==='synk.workspace.lobby-theme')stored=value;}};
  const document={documentElement:{getAttribute:name=>attrs[name]??null,setAttribute:(name,value)=>{attrs[name]=String(value);},style:{}},querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
  const window={localStorage:storage,addEventListener:(type,fn)=>{windowListeners[type]=fn;},dispatchEvent(){}};
  vm.runInContext(themeSource,vm.createContext({window,document}));
  return {theme:()=>attrs['data-lobby-theme'],api:window.SynkLobbyTheme,storage,windowListeners,setStored:value=>{stored=value;}};
}

test('the workspace and the messenger pick the same theme: night by default, paper for paper and an old yellow', () => {
  const cases=[[null,'night'],['','night'],['night','night'],['paper','paper'],['yellow','paper'],['sepia','night'],['<script>','night']];
  for(const [stored,expected] of cases){
    const ws=workspaceTheme(stored);
    assert.equal(ws.theme(),expected,'workspace '+String(stored));
    assert.equal(messengerRead({getItem:()=>stored}),expected,'messenger '+String(stored));
    assert.equal(messengerPick(stored),ws.api.pick(stored),'one rule for '+String(stored));
  }
  assert.equal(workspaceTheme('paper',{throws:true}).theme(),'night','a blocked storage opens on night in the workspace');
  assert.equal(messengerRead({getItem(){throw new Error('blocked');}}),'night','and in the messenger');
  assert.deepEqual([...workspaceTheme(null).api.themes],['night','paper'],'night is listed first');
});

test('clearing the key in another tab brings both the workspace and the messenger back to night', () => {
  const ws=workspaceTheme('paper');assert.equal(ws.theme(),'paper');
  ws.setStored(null);ws.windowListeners.storage({key:null});
  assert.equal(ws.theme(),'night','storage.clear() in another tab');
  const listeners={},dataset={};
  installThemeSync({location:{origin:'https://synk.test'},document:{documentElement:{dataset}},localStorage:{getItem:()=> 'paper'},addEventListener:(type,fn)=>{listeners[type]=fn;}});
  assert.equal(dataset.lobbyTheme,'paper');
  listeners.storage({key:'synk.workspace.lobby-theme',newValue:null});
  assert.equal(dataset.lobbyTheme,'night');
  listeners.message({origin:'https://synk.test',data:{type:'workspace:theme',theme:'yellow'}});
  assert.equal(dataset.lobbyTheme,'paper','a theme message uses the same rule');
});

// ── 층: 숨겨 둔 서랍은 열린 층이 아니다(12-13 확인에서 숨긴 「더보기」 서랍의 aria-modal 때문에 J, K, H, 오른쪽 클릭이 모두 막혔다) ──
test('the layer rule skips hidden and inert dialogs, so a closed tools drawer never blocks the office keys', () => {
  const fn=slice(workspaceSource,'function wsLayerOpen(){','\n}');
  assert.ok(fn.includes(`:is([role="dialog"],[role="alertdialog"],[aria-modal="true"]):not([hidden],[inert])`),'every dialog kind is checked for hidden and inert');
  assert.doesNotMatch(fn,/,\[aria-modal="true"\]['"]/,'no bare aria-modal that also matches the hidden drawer');
  for(const source of [homeSource,workspaceSource])assert.doesNotMatch(source,/querySelector\('[^']*\[aria-modal="true"\]'\)/,'no other bare aria-modal layer check');
});

// ── 연결 상태: 젤리 안내에서 workspace.js로 옮겼다. 넓은 화면은 상태줄 칸, 휴대폰은 아래 탭 위 띠 ──
function netFixture({tab='home',signedIn=true}={}){
  const windowListeners={},docListeners={},timers=[],calls=[],notes=[],body={children:[],append(node){node.isConnected=true;this.children.push(node);}};
  const cell={dataset:{wsNet:'online'},html:'',set outerHTML(html){this.html=html;this.dataset.wsNet=/data-ws-net="(\w+)"/.exec(html)[1];}};
  const navigator={onLine:true},state={user:signedIn?{id:'u1'}:null,tab};
  const document={body,activeElement:null,shell:{},
    querySelector(selector){if(selector==='.ws-statusbar .ws-st-net')return cell;if(selector==='.app-shell.synk-workspace')return this.shell;if(selector==='[data-ws-net="offline"]')return cell.dataset.wsNet==='offline'?cell:null;return null;},
    getElementById:id=>body.children.find(node=>node.id===id&&node.isConnected)||null,
    createElement:()=>({attrs:{},innerHTML:'',isConnected:false,setAttribute(name,value){this.attrs[name]=String(value);},remove(){this.isConnected=false;body.children.splice(body.children.indexOf(this),1);}}),
    addEventListener:(type,fn)=>{(docListeners[type]||=[]).push(fn);},removeEventListener:(type,fn)=>{docListeners[type]=(docListeners[type]||[]).filter(row=>row!==fn);}};
  const context=vm.createContext({document,navigator,state,Promise,queueMicrotask,
    window:{addEventListener:(type,fn)=>{windowListeners[type]=fn;}},
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},
    notify:text=>notes.push(text),loadState:opts=>{calls.push(['loadState',opts.quiet]);},workspaceTurnEnsure:opts=>{calls.push(['turn',opts.force]);},opsApprovalsLoad:opts=>{calls.push(['ops',opts.quiet]);}});
  vm.runInContext(slice(workspaceSource,'const wsNet=',"window.addEventListener('offline',()=>wsNetSync('offline'));}"),context);
  return {context,document,navigator,cell,body,timers,calls,notes,windowListeners,docListeners,band:()=>document.getElementById('ws-net-band'),run:code=>vm.runInContext(code,context)};
}

test('going offline shows the status cell and the phone band, and coming back reloads quietly and says so for 2.4 seconds', () => {
  const f=netFixture({tab:'ops-approvals'});
  f.navigator.onLine=false;f.windowListeners.offline();const seen=[f.cell.html];
  assert.equal(f.cell.dataset.wsNet,'offline');
  assert.match(f.cell.html,/^<button type="button" class="ws-st-net" data-ws-net="offline" data-action="ws-net-retry"/);
  assert.match(f.cell.html,/<span>연결 끊김<\/span><span class="ws-keyh">다시 확인<\/span>/);
  const band=f.band();assert.ok(band,'the phone band is on the page');
  assert.equal(band.attrs.role,'status');
  assert.match(band.innerHTML,/^<span>인터넷 연결이 끊겼습니다\. 연결이 돌아오면 화면을 새로 고칩니다\.<\/span><button type="button" data-action="ws-net-retry">다시 확인<\/button>$/);
  assert.equal(f.run("wsNetSync('check')"),'offline','still offline after a manual check');
  assert.deepEqual(f.notes,['아직 인터넷에 연결되지 않았습니다.']);
  assert.equal(f.calls.length,0,'nothing reloads while offline');
  f.navigator.onLine=true;f.windowListeners.online();
  assert.equal(f.cell.dataset.wsNet,'back');assert.match(f.cell.html,/<span>다시 연결됨<\/span>/);seen.push(f.cell.html);
  assert.equal(f.band(),null,'the band goes away');
  assert.deepEqual(f.calls,[['loadState',true],['turn',true],['ops',true]],'one quiet reload of the signed-in screen and the turn');
  const hide=f.timers.find(row=>row.ms===2400);assert.ok(hide);hide.fn();
  assert.equal(f.cell.dataset.wsNet,'online');
  for(const text of [...seen,f.cell.html,band.innerHTML])assert.doesNotMatch(text,/\sstyle=|·|—/);
});

test('coming back while typing waits until the focus leaves the field, and a signed-out entry never shows the band', async () => {
  const f=netFixture();
  f.navigator.onLine=false;f.windowListeners.offline();
  f.document.activeElement={tagName:'TEXTAREA'};
  f.navigator.onLine=true;f.windowListeners.online();
  assert.deepEqual(f.calls,[],'no reload under the cursor');
  assert.deepEqual(f.notes,['연결이 돌아왔습니다. 입력을 마치면 최신 상태로 새로 고칩니다.']);
  f.document.activeElement=null;f.docListeners.focusout[0]({relatedTarget:{tagName:'INPUT'}});await Promise.resolve();
  assert.deepEqual(f.calls,[],'moving to the next field is still typing');
  f.document.activeElement=null;f.docListeners.focusout[0]({relatedTarget:null});await Promise.resolve();
  assert.deepEqual(f.calls,[['loadState',true],['turn',true]]);
  assert.equal((f.docListeners.focusout||[]).length,0,'the one-time listener is gone');
  const out=netFixture({signedIn:false});out.document.shell=null;out.navigator.onLine=false;
  assert.equal(out.run("wsNetSync('offline')"),'offline');assert.equal(out.band(),null,'the sign-in entry has no band');
});

// ── 겉의 고정 규칙(workspace-client.css) ──
// 12-19 리허설: 본문 안의 절대 위치 요소가 잠긴 문서의 높이를 늘려, 납품 바로 가기의 scrollIntoView가 화면 전체를 위로 밀었다.
test('the scrolling main column anchors its absolute children, so a deep link cannot push the locked document',()=>{
  assert.match(clientCss,/\.synk-workspace \.workspace-main\.main\{position:relative;flex:1;display:block;[^}]*overflow:auto/);
  assert.match(clientCss,/body:has\(\.app-shell\.synk-workspace\)\{height:100%;overflow:hidden\}/);
});

test('the client skin keeps the hard-won rules: status keys, phone band, resize handles, approval cover and no underlines', () => {
  assert.ok(clientCss.includes('.synk-workspace .ws-statusbar>.ws-st-keys{display:contents}'),'beats .ws-statusbar>:is(span,button) (0,2,1)');
  assert.match(clientCss,/@media \(min-width:761px\) and \(max-width:1023px\)\{\s*\.synk-workspace \.ws-statusbar>\.ws-st-keys\{display:none\}/);
  assert.match(clientCss,/\.ws-net-band\{position:fixed;[^}]*bottom:calc\(60px \+ env\(safe-area-inset-bottom,0px\)\)/,'the band sits on the 60px tab bar');
  assert.ok(clientCss.includes('@media (min-width:761px){.ws-net-band{display:none}}'));
  assert.ok(clientCss.includes('.synk-workspace .ws-rz{display:none}'));
  assert.match(clientCss,/@media \(min-width:761px\)\{\s*\.synk-workspace \.ws-rz\{position:absolute;z-index:4;top:0;bottom:0;right:-4px;display:block;width:8px;cursor:col-resize;touch-action:none\}/);
  assert.match(clientCss,/@media \(min-width:1280px\)\{\s*\.synk-workspace \.ws-rz\[data-rz="prop"\]\{display:block\}/,'the props handle only where the props column is');
  assert.ok(clientCss.includes('html.ws-rz-drag,html.ws-rz-drag *{cursor:col-resize!important;user-select:none!important}'));
  // 결재판 덮개는 quick-decisions.css의 검정 유리(html[data-lobby-theme="night"] .wj-stage .qd-root .qd-line, 0,4,1)보다 세다
  assert.ok(clientCss.includes('html[data-lobby-theme] .synk-workspace .ws-inbox-detail .wj-stage .qd-root :is(.qd-line,.qd-head,.qd-body),'));
  assert.match(clientCss,/\.synk-workspace \.ws-inbox-detail \.wj-stage \.qd-root \.qd-toggle\{display:none\}/,'no collapse inside the office');
  assert.match(homeSource,/if\(typeof qdState!=='undefined'&&qdState\.collapsed\)qdState\.collapsed=false;/,'and a collapsed board opens again');
  // 선택자를 못 찾으면 slice(-1)이 끝 한 글자만 보고 통과하니, 찾았는지부터 단언한다(카본 L1)
  const officeAt=clientCss.indexOf('.synk-workspace .ws-inbox{');
  assert.ok(officeAt>=0,'the office rules are found');
  const office=clientCss.slice(officeAt);
  assert.doesNotMatch(office,/text-decoration:underline/,'no underlines in the office (no-underline rule)');
  assert.doesNotMatch(clientCss,/border-radius:999px/,'no pill shapes in the client skin');
  // 1280 아래 속성은 제목 위 흐린 한 줄 띠, 내 소속 안내는 한 줄 글이고 회사 고르기는 사이드바와 서랍에만
  assert.ok(clientCss.includes('.synk-workspace .ws-props-inline .ws-pg h3{display:none}'));
  assert.ok(clientCss.includes('.synk-workspace .ws-o-notes .wa-company-switch{display:none}'));
  // 휴대폰 자세히 머리: 목록, 순번, 나중에, 다음 일이 한 줄
  assert.match(clientCss,/\.synk-workspace \.ws-inbox\[data-detail="open"\] \.ws-inbox-detail\{display:grid;grid-template-columns:auto minmax\(0,1fr\)/);
  assert.ok(clientCss.includes('.synk-workspace .ws-inbox-detail>.ws-dbar .ws-crumb>:not(.ws-pos){display:none}'));
});

// ── 다시 그리기: app.js의 home 갈래가 사무실의 보류, 결재판 옮기기, 초점 되돌리기를 차례대로 부른다 ──
test('the home repaint holds while pressing, keeps the live approval board and restores the focus in order', () => {
  const home=slice(appSource,"if(sameHome&&typeof wsOfficeHold==='function'&&wsOfficeHold())","restoreMarinNextView");
  const hold=home.indexOf('wsOfficeHold()'),capture=home.indexOf('wsOfficeCapture()'),paint=home.indexOf('app.innerHTML=marinHomeShell(content)'),keep=home.indexOf('wsOfficeKeepQd(officeSnap)'),restore=home.indexOf('wsOfficeRestore(officeSnap)');
  assert.ok(hold>=0&&hold<capture&&capture<paint&&paint<keep&&keep<restore,'hold, capture, paint, keep the board, restore the focus');
  assert.match(home,/workspaceRepaintLater\(app\)/,'a held repaint is tried again later');
  for(const name of ['wsOfficeHold','wsOfficeCapture','wsOfficeKeepQd','wsOfficeRestore','wsOfficeAfterRender','wsOfficeHtml','wsOfficePaint','wsDetailHistory'])
    assert.match(homeSource,new RegExp(`function ${name}\\(`),'marin-home.js has '+name);
  assert.match(workspaceSource,/function wsAfterRender\(\)\{wsSideSync\(\);wsClientClamp\(\);wsNetPaint\(\);if\(typeof wsOfficeAfterRender==='function'\)wsOfficeAfterRender\(\);if\(typeof trainersAfterRender==='function'\)trainersAfterRender\(\);workspaceStatusKeysPaint\(\);wsShellPaint\(\);\}/,'after the office and the trainers screen, the status bar keys follow the picked item');
  assert.match(homeSource,/function marinHomePage\(\)\{[^}]*return wsOfficeHtml\(\);?\s*\}/,'the home page is the office');
});

// ── 휴대폰 자세히 기록: 칸은 많아야 하나, 「다음 일」은 그 칸을 바꿔 쓴다(설계 3.5) ──
test('the phone detail keeps at most one history entry and the next item replaces it', () => {
  const entries=[{state:null}],calls=[];let at=0;
  const history={get state(){return entries[at].state;},pushState(data){calls.push('push');entries.splice(++at,entries.length,{state:data});},replaceState(data){calls.push('replace');entries[at]={state:data};},back(){calls.push('back');at=Math.max(0,at-1);}};
  const context=vm.createContext({history,location:{href:'https://workspace.synk.test/?tab=home'}});
  vm.runInContext(slice(homeSource,'function wsDetailHistory(open,key=\'\'){','\n}'),context);
  const open=key=>vm.runInContext(`wsDetailHistory(true,${JSON.stringify(key)})`,context),close=()=>vm.runInContext('wsDetailHistory(false)',context);
  open('crm:c1');assert.equal(entries.length,2);assert.equal(history.state.wsDetail,'crm:c1');
  open('crm:c2');assert.equal(entries.length,2,'next item replaces the entry');assert.equal(history.state.wsDetail,'crm:c2');
  close();assert.equal(at,0,'closing takes the entry back');assert.equal(history.state,null);
  close();assert.deepEqual(calls,['push','replace','back'],'closing again on the list does nothing');
});

// ── 글의 명암비(12-13): 글 네 단과 붉은 글은 두 판의 모든 면(바탕, 틀, 올린 면, 뜬 면과 그 위의 머무름 · 고름)에서 4.5:1을 넘긴다.
// 시안의 흐린 글(.36, .4)은 3:1에 못 미쳐 읽히는 값까지 올렸다. 회색은 물러설 말에만 쓰지만 물러선 말도 읽혀야 한다(DESIGN 74행).
test('every text step reads at 4.5:1 or better on every client surface in both themes, and the filled button and the yellow count at 7:1', () => {
  const block=sel=>{const at=clientCss.indexOf(sel+'{');assert.ok(at>=0,sel);return clientCss.slice(at+sel.length+1,clientCss.indexOf('}',at));};
  const tokens=src=>Object.fromEntries([...src.matchAll(/--(cl-[a-z0-9-]+):([^;]+)(?:;|$)/g)].map(m=>[m[1],m[2].trim()]));
  const night=tokens(block('body:has(.synk-workspace)')),paper={...night,...tokens(block('html[data-lobby-theme="paper"] body:has(.synk-workspace)'))};
  const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
  const lum=([r,g,b])=>0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
  const color=(value,under)=>{
    assert.ok(value,'the token is defined');
    let m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if(m){const hex=m[1].length===3?[...m[1]].map(c=>c+c).join(''):m[1];return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));}
    m=/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([.\d]+)\s*\)$/.exec(value);
    assert.ok(m,'a plain color: '+value);
    const rgb=[m[1],m[2],m[3]].map(Number),alpha=Number(m[4]);
    if(alpha>=1)return rgb;
    assert.ok(under,'a see-through color needs a surface under it: '+value);
    return rgb.map((v,i)=>v*alpha+under[i]*(1-alpha));
  };
  assert.notEqual(night['cl-bg'],paper['cl-bg'],'the paper block overrides the surfaces');
  for(const [name,t] of [['night',night],['paper',paper]]){
    const surfaces={};
    for(const s of ['bg','chrome','raise','float'])surfaces[s]=color(t['cl-'+s]);
    for(const s of ['bg','chrome','raise','float'])for(const layer of ['hover','sel'])surfaces[s+'+'+layer]=color(t['cl-'+layer],surfaces[s]);
    for(const step of ['ink','body','mute','faint','red'])for(const [where,under] of Object.entries(surfaces)){
      const r=ratio(color(t['cl-'+step],under),under);
      assert.ok(r>=4.5,`${name} ${step} on ${where}: ${r.toFixed(2)}`);
    }
    const btn=color(t['cl-btn']);assert.ok(ratio(color(t['cl-btnink'],btn),btn)>=7,name+': the filled button');
    for(let i=1;i<=6;i++){const av=color(t['cl-av'+i]);assert.ok(ratio(color(t['cl-avink'],av),av)>=4.5,name+': avatar '+i);}
  }
  // 아래 탭의 수 배지는 모두 같은 조용한 회색 판(제목줄 판 위 고른 바탕) 위 진한 글이다. 맹검 12-13에서 사무실만 노랗고 고객은 흰 까닭이 읽히지 않는다는
  // 지적을 받아 노랑을 탭에서 뺐다(노랑은 상태줄과 사이드바의 내 차례 네모, 나를 부른 멘션에만). 판 위 대비는 위 chrome+sel 짝이 잰다.
  // 알림 두 겉은 뜬 면 위 진한 글이다(위에서 잰 짝)
  assert.match(clientCss,/\.ws-tab :is\(\.ws-turn-count,\.ws-admin-count,\.messenger-unread,\.oa-drawer-badge\)\{[^}]*background:var\(--cl-sel\);color:var\(--cl-ink\)/,'every tab badge, the admin count included (Fable F2)');
  assert.doesNotMatch(clientCss,/\.ws-tab[^{}]*\.ws-turn-count\{[^}]*--cl-yel/,'no yellow on a tab count');
  assert.match(clientCss,/body:has\(\.synk-workspace\) #toast\{[^}]*background:var\(--cl-float\)[^}]*color:var\(--cl-ink\)/);
  assert.match(clientCss,/\.ws-toast\{[^}]*background:var\(--cl-float\)[^}]*color:var\(--cl-ink\)/);
  assert.match(clientCss,/\.ws-toast button\{[^}]*color:var\(--cl-ink\)/);
});

test('the overlay sidebar steps aside for a layer above it and closes when a titlebar button is pressed',()=>{
  // 카본 K1: 사이드바 위의 층(대화상자, 명령창, 메뉴, 도구 서랍)이 있으면 Ctrl \, Esc, Tab 모두 끼어들지 않는다. 사이드바 자신은 세지 않는다
  assert.match(workspaceSource,/function wsModalAboveSide\(\)\{[\s\S]*?:not\(\[hidden\],\[inert\],#ws-side\)/);
  assert.match(workspaceSource,/if\(wsClient\.overlay\)\{if\(wsModalAboveSide\(\)\)return;event\.preventDefault\(\);wsSideOverlay\(false\);return;\}/);
  assert.match(workspaceSource,/if\(event\.key==='Escape'\)\{if\(wsModalAboveSide\(\)\)return;/);
  assert.match(workspaceSource,/if\(event\.key!=='Tab'\|\|wsModalAboveSide\(\)\)return;/);
  assert.ok(workspaceSource.includes("event.target?.closest?.('#ws-side a[href],#ws-side button,.ws-titlebar button')"));
});

// ── 12-14 Fable 1단계 검수: 휴대폰 더보기 배지, 두 알림과 연결 띠의 쌓임, 메일 보내기 확인 창과 보낸 뒤 안내 ──
test('the phone more tab draws the admin count as a badge, and the undo toast, the app toast and the offline band stack without covering each other', () => {
  assert.ok(clientCss.includes('.synk-workspace .ws-tab :is(.ws-turn-count,.ws-admin-count,.messenger-unread,.oa-drawer-badge){position:absolute;'),'the admin count is one of the tab badges (Fable F2)');
  assert.ok(clientCss.includes('.synk-workspace .ws-tab :is(.ws-turn-count,.ws-admin-count,.messenger-unread,.oa-drawer-badge)[hidden]{display:none}'));
  const desk=clientCss.indexOf('body:has(.synk-workspace):has(.ws-toast:not([hidden])) #toast{bottom:84px}');
  assert.ok(desk>=0,'36px + the 40px undo toast + 8px (Fable F1)');
  const phoneAt=clientCss.indexOf('.synk-workspace .ws-side,.synk-workspace .ws-side-scrim{display:none}');
  assert.ok(phoneAt>desk,'the phone rules come after the wide one of the same weight');
  const phone=clientCss.slice(phoneAt);
  assert.ok(phone.includes('body:has(.synk-workspace):has(.ws-toast:not([hidden])) #toast{bottom:calc(120px + env(safe-area-inset-bottom,0px))}'),'72px + 40px + 8px on the phone');
  assert.ok(phone.includes('body:has(#ws-net-band) .ws-toast,body:has(.synk-workspace):has(#ws-net-band) #toast{bottom:calc(68px + var(--ws-net-h,52px) + env(safe-area-inset-bottom,0px))}'),'above the measured offline band (Fable F5)');
  assert.ok(phone.includes('body:has(.synk-workspace):has(#ws-net-band):has(.ws-toast:not([hidden])) #toast{bottom:calc(116px + var(--ws-net-h,52px) + env(safe-area-inset-bottom,0px))}'));
});

test('the phone offline band tells the toasts its measured height and takes it back when it goes away (Fable F5)', () => {
  const f=netFixture({tab:'home'}),props={};
  f.document.documentElement={style:{setProperty:(name,value)=>{props[name]=value;},removeProperty:name=>{delete props[name];}}};
  const make=f.document.createElement;f.document.createElement=()=>Object.assign(make(),{getBoundingClientRect:()=>({height:48.4})});
  f.navigator.onLine=false;f.windowListeners.offline();
  assert.ok(f.band(),'the band is up');
  assert.equal(props['--ws-net-h'],'49px','two wrapped lines are measured, not guessed');
  f.navigator.onLine=true;f.windowListeners.online();
  assert.equal(f.band(),null);
  assert.equal('--ws-net-h' in props,false,'the height goes away with the band');
});

test('the send confirm opens only for the item still in front with nothing above it, and a sent reply is forgotten with its own words (Fable F3, F4)', async () => {
  const opened=[],notes=[],field={dataset:{key:'crm:c1',subject:'칸 머리에 보인 제목'},value:'고친 답장',focus(){}};
  const context=vm.createContext({
    state:{user:{id:'u1',role:'admin'},tab:'home'},
    workspaceInbox:{sel:'crm:c1',detail:true,replies:{'crm:c1':'고친 답장'},drafts:{'crm:c1':'메모'},sent:{}},
    wsO:{sending:'',sendFor:null,mq:{matches:false}},layer:false,
    document:{getElementById:id=>id==='ws-reply'?field:null},
    notify:text=>notes.push(text),api:async()=>({item:{id:'42',email:'client@example.com'}}),
    wsLayerOpen:()=>context.layer,wsDemo:()=>false,
    crmOpenInquirySendModal:(id,given)=>opened.push(JSON.parse(JSON.stringify([String(id),given.body,given.subject,given.checks,given.card,given.together]))),
    escape:text=>String(text),workspaceShellGlyph:()=>'',wsKeyGroup:()=>'',wsOfficeNextKey:()=>'crm:c2'});
  for(const [start,end] of [['function wsCrmInquiryId(','\n'],['function wsCrmSubject(','\n'],['function wsCrmCanSend(','\n}'],['async function wsCrmSend(','\n}'],['function wsDraftChecks(','\n'],['function wsReplyGiven(','\n'],['function wsReplyFrom(','\n}'],['function wsOfficeReplySent(','\n}'],['function wsDetailGoneHtml(','\n}']])vm.runInContext(slice(homeSource,start,end),context);
  context.item={key:'crm:c1',title:'단체 강의 견적 문의',crm:{kind:'inquiry',id:'crm-inq:42'}};
  context.layer=true;await vm.runInContext('wsCrmSend(item)',context);
  assert.equal(opened.length,0,'a command palette or dialog opened while reading keeps the confirm closed');
  context.layer=false;context.wsO.mq.matches=true;context.workspaceInbox.detail=false;await vm.runInContext('wsCrmSend(item)',context);
  assert.equal(opened.length,0,'back on the phone list the confirm stays closed');
  context.wsO.mq.matches=false;context.workspaceInbox.detail=true;await vm.runInContext('wsCrmSend(item)',context);
  assert.deepEqual(opened,[['42','고친 답장','칸 머리에 보인 제목',null,null,null]],'the same item in front with nothing above: the confirm opens with the typed reply and the subject shown above it');
  // 승인함에 올라온 초안이면 찾아 둔 확인할 것과 그 카드, 한 통으로 함께 답하는 다른 문의도 창에 넘긴다(12-25). 곧 나갈 답장의 확인할 것은 이미 보고 정하신 것이라 뺀다
  const card={id:'act:1',fingerprint:'fp-1'},rows=[{id:'43',revision:2},{id:'44',revision:5}],draft={draftSource:'approval',draftChecks:['교육 인원을 확인해 주세요.',''],draftCard:card,draftRows:rows};
  // 칸은 그릴 때의 자료를 적어 둔다. 그 뒤에 새로 받은 자료(item)가 아니라 칸에 적힌 것이 나간다
  const sendWith=async crm=>{context.item={crm};field.dataset.given=vm.runInContext('wsReplyGiven(item.crm)',context);context.item={key:'crm:c1',title:'단체 강의 견적 문의',crm:{kind:'inquiry',id:'crm-inq:42',...draft,draftCard:{id:'act:9',fingerprint:'fp-9'},draftRows:[]}};await vm.runInContext('wsCrmSend(item)',context);return opened.pop().slice(2);};
  assert.deepEqual(await sendWith(draft),['칸 머리에 보인 제목',['교육 인원을 확인해 주세요.'],card,rows]);
  assert.deepEqual(await sendWith({...draft,draftSending:true}),['칸 머리에 보인 제목',[],card,rows]);
  assert.deepEqual(await sendWith({...draft,draftSource:'saved'}),['칸 머리에 보인 제목',null,null,null]);
  // 고쳐 쓴 글이 앞 초안에서 시작했으면 그 초안의 제목과 문의로 연다
  context.workspaceInbox.replyFrom={'crm:c1':{draft:'앞 초안',subject:'앞 초안의 제목',given:JSON.stringify({checks:[],card:{id:'act:0',fingerprint:'fp-0'}})}};
  assert.deepEqual(await sendWith(draft),['앞 초안의 제목',[],{id:'act:0',fingerprint:'fp-0'},null]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.wsO.sendFor)),{key:'crm:c1',id:'42'});
  assert.equal(vm.runInContext("wsOfficeReplySent('7')",context),false,'another inquiry changes nothing');
  assert.equal(context.workspaceInbox.replies['crm:c1'],'고친 답장');
  assert.equal(vm.runInContext('wsOfficeReplySent(42)',context),true);
  assert.equal('crm:c1' in context.workspaceInbox.replies,false,'the typed reply is forgotten once it went out');
  assert.equal('crm:c1' in context.workspaceInbox.replyFrom,false);
  assert.equal('crm:c1' in context.workspaceInbox.drafts,false);
  assert.equal(context.wsO.sendFor,null);
  const gone=vm.runInContext("wsDetailGoneHtml({groups:{}},'crm:c1',[])",context);
  assert.match(gone,/<h2 id="ws-detail-title" tabindex="-1">메일을 보냈습니다<\/h2><span>답장을 보낸 문의는 내 차례에서 빠집니다\.<\/span>/);
  assert.match(gone,/data-action="ws-queue-next"/,'and the next item is one press away');
  assert.match(vm.runInContext("wsDetailGoneHtml({groups:{}},'crm:c9',[])",context),/다른 곳에서 처리했거나 더는 내 차례가 아닙니다\./,'an item that left on its own keeps the old words');
  assert.deepEqual(notes,[]);
});

test('a row shortcut on a client job only picks it and puts focus on the main button, so accepting or finishing needs the button or Ctrl Enter (seventh polish, Fable F2)', () => {
  const calls=[],button={click(){calls.push('click');},focus(){calls.push('focus');}};
  const context=vm.createContext({workspaceInbox:{sel:'',skipped:[]},WS_KEY_ACT:'act',WS_KEY_REPLY:'reply',
    wsOfficeSelect:key=>calls.push('select:'+key),wsOfficeFocusDetail:()=>calls.push('detail'),wsOfficeKeyTarget:()=>button,
    wsQueueSkip(){},wsTurnRepaint(){},wsOfficeToast(){}});
  vm.runInContext(slice(homeSource,'function wsRowKey(','\n}'),context);
  vm.runInContext("wsRowKey('client:1','act')",context);
  assert.deepEqual(calls,['select:client:1','focus'],'the row picks the job and only focuses its main button');
  calls.length=0;vm.runInContext("wsRowKey('crm:1','reply')",context);
  assert.deepEqual(calls,['select:crm:1','click'],'a reply shortcut still runs its own copy or open button');
  assert.match(homeSource,/second=button\('act','check',`\$\{first\.label\|\|'처리'\} 단추로 이동`\);/,'the row label says it moves to the button');
});

test('the reply head and the send confirm share one subject, and only a mailable inquiry draws the head (seventh polish, Fable F5)', () => {
  const crmSource=read('./public/crm-hub.js'),context=vm.createContext({});
  vm.runInContext(slice(crmSource,'function crmInquiryReplySubject(','\n}'),context);
  vm.runInContext(slice(homeSource,'function wsCrmSubject(','\n'),context);
  assert.equal(vm.runInContext("wsCrmSubject({inquiryType:'단체 강의'})",context),'[SYNK] 단체 강의 답변드립니다');
  assert.equal(vm.runInContext("wsCrmSubject({})",context),'[SYNK] 문의 답변드립니다');
  assert.equal(vm.runInContext("crmInquiryReplySubject('  ')",context),'[SYNK] 문의 답변드립니다');
  assert.match(crmSource,/const defaultSubject = String\(given\?\.subject \|\| ''\)\.trim\(\) \|\| crmInquiryReplySubject\(row\.classification\?\.label\);/);
  assert.match(homeSource,/subject=from\.subject\|\|wsCrmSubject\(item\.crm\);/);assert.match(homeSource,/crmOpenInquirySendModal\(row\.id\|\|id,\{\.\.\.JSON\.parse\(from\.given\|\|'\{\}'\),row,body,subject\}\);/);
  assert.match(homeSource,/const to=send\?`<div class="v6-to">/,'reminders and copy-only drafts get no to and subject head');
  assert.doesNotMatch(homeSource,/v6-to-s">Re: /);
});

test('a candidate picture keeps one load listener and measures what it shows, even after picking away and back before it loads (seventh polish, Fable F3, carbon A6)', () => {
  const dims=new Map(),own=new Map(),stage=new Map(),listeners=[];
  const css=map=>({getPropertyValue:key=>map.get(key)||'',setProperty:(key,value)=>map.set(key,value)});
  const img={src:'a.png',complete:false,naturalWidth:0,naturalHeight:0,style:css(own),getAttribute:key=>key==='src'?img.src:null,closest:()=>({style:css(stage)}),
    addEventListener:(type,fn,options)=>listeners.push({type,fn,once:Boolean(options&&options.once)})};
  // 브라우저처럼 once 리스너는 한 번 불린 뒤 빠진다
  const fire=()=>{for(const entry of [...listeners]){entry.fn();if(entry.once)listeners.splice(listeners.indexOf(entry),1);}};
  const context=vm.createContext({img,wsV6:{dims},document:{querySelectorAll:()=>[]},wsV6DimText:()=>{}});
  vm.runInContext(slice(homeSource,'function wsV6Measure(img){','\n}'),context);
  vm.runInContext(slice(homeSource,'function wsV6MeasureNow(img){','\n}'),context);
  vm.runInContext('wsV6Measure(img)',context); // A is still loading
  Object.assign(img,{src:'b.png',complete:true,naturalWidth:1600,naturalHeight:900});
  vm.runInContext('wsV6Measure(img)',context); // B was already cached as a thumbnail
  assert.deepEqual({...dims.get('b.png')},{w:1600,h:900});
  fire(); // B's own load event arrives after the switch
  Object.assign(img,{src:'a.png',complete:false,naturalWidth:0,naturalHeight:0});
  vm.runInContext('wsV6Measure(img)',context); // back to A before it finishes
  assert.equal(listeners.length,1,'one lasting load listener per picture');
  Object.assign(img,{complete:true,naturalWidth:720,naturalHeight:960});
  fire(); // A finishes
  assert.deepEqual({...dims.get('a.png')},{w:720,h:960},'A is measured when it finally loads');
  assert.equal(own.get('--ar'),'720/960');
  assert.equal(stage.get('--ar'),'720/960','the stage follows the picture ratio');
});

// ── 상태 색: 각 화면 코드가 내보내는 이름이 그 뜻의 점 색으로 그려진다(문제와 늦음 빨강, 확인할 것 호박, 정상과 끝남 초록, 나머지 회색). Fable F1이 뒤집힌 목록을 잡았고, FA3이 이름을 고정하는 시험을 달라고 했다.
// 12-15 유호님 「색이 거의 다 빠지니까 가시성이나 UX측면에서 불리한것같은데」로, 흰 글과 회색 밝기로만 가르던 것을 점의 색으로 되살렸다
test('status names the screens emit get their dot colour: problems and lateness red, things to check amber, normal and done green, the rest grey (seventh polish, Fable F1, FA1, FA3, colour restored)', () => {
  const raw=read('./public/workspace-client.css');
  const seventh=raw.slice(raw.lastIndexOf('/*',raw.indexOf('일곱째 다듬기(2026-12-15)'))).replace(/\/\*[\s\S]*?\*\//g,'');
  const top=sel=>{if(!sel.startsWith(':is('))return [sel];const out=[];let depth=0,cur='';for(const ch of sel.slice(4,-1)){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&!depth){out.push(cur);cur='';}else cur+=ch;}return [...out,cur];};
  const expand=sel=>{const m=sel.match(/^\.([\w-]+):is\(([^)]*)\)(.*)$/);return m?m[2].split(',').map(x=>`.${m[1]}${x.trim()}${m[3]}`):[sel];};
  const rules=seventh.split(/\r?\n/).filter(l=>l.startsWith('html.v6')&&l.endsWith('}')).map(l=>({sel:l.slice(l.indexOf('#main.workspace-main ')+21,l.lastIndexOf('{')),decl:l.slice(l.lastIndexOf('{')+1,-1).split(';')}));
  const tierSet=st=>new Set(rules.filter(r=>r.decl.includes(`--st:var(${st})`)).map(r=>r.sel).flatMap(top).flatMap(expand));
  const red=tierSet('--cl-red'),amber=tierSet('--cl-amber'),green=tierSet('--cl-green');
  assert.ok(red.size>=8&&amber.size>=6&&green.size>=4,'the dot-colour rules are still in the seventh section');
  for(const r of rules){
    if(r.decl.includes('--st:var(--cl-red)'))assert.ok(r.decl.includes('color:var(--cl-red)'),`problems keep red words too: ${r.sel}`);
    if(r.decl.includes('--st:var(--cl-amber)'))assert.ok(r.decl.includes('color:var(--v6-ink)'),`amber is for dots only, the words stay bright ink: ${r.sel}`);
    if(r.decl.includes('--st:var(--cl-green)'))assert.ok(!r.decl.some(d=>d.startsWith('color:')),`normal words stay the quiet grey: ${r.sel}`);
  }
  assert.ok(seventh.includes(':is(.status-badge,.oc-badge,.opsr-pill)::before{width:7px;height:7px;border-radius:50%;background:var(--st,currentColor)}'),'status dots are round and painted by --st');
  assert.ok(seventh.includes('#main.workspace-main .status-badge>.dot{display:none}'),'the empty dot element inside the badge takes no room next to the painted dot');
  assert.ok(seventh.includes(':is(.org-dot,.mm-dot){width:6px;height:6px;border-radius:0}'),'business markers stay square, so a red status dot and the LAB square differ by shape');
  assert.match(raw,/--cl-red:#ff5d4f;--cl-amber:#d29922;--cl-green:#3fb950;/);assert.match(raw,/--cl-red:#b53426;--cl-amber:#bf8700;--cl-green:#1a7f37;/);
  assert.doesNotMatch(seventh,/opsr-kpi[^{]*\{[^}]*--cl-(amber|green)/,'numbers never wear amber or green');
  const tier=(base,cls)=>{const key=`.${base}${cls?'.'+cls:''}`;return red.has(key)?'red':amber.has(key)?'amber':green.has(key)?'green':'grey';};
  const RED=new Set(['멈춤','수집 실패','소진','다시 로그인 필요','응답 없음','실패','조치 필요','30일 안 만료','만료','지연']);
  const AMBER=new Set(['수집 중','곧 수집','연결해야 함','일부만 수집','주의','부족','시간 초과','1시간 넘게 동기화 없음','확인 대기','90일 안 만료','다시 조사해야 함','대기','기한']);
  const GREEN=new Set(['수집 완료','수집 가능','정상','완료','유효','올린 조사 자료','응답 대기 없음']);
  const want=label=>RED.has(label)?'red':AMBER.has(label)?'amber':GREEN.has(label)?'green':'grey';
  const literal=(source,re,what)=>{const m=source.match(re);assert.ok(m,what);return Function(`return (${m[1]})`)();};
  const check=(base,pairs,where)=>{assert.ok(pairs.length,where);for(const [label,cls] of pairs)assert.equal(tier(base,cls),want(label),`${where}: 「${label}」 → .${base}${cls?'.'+cls:''}`);};

  // 설정과 채널(app.js statusBadge)
  check('status-badge',Object.values(literal(appSource,/const statuses = (\{[^}]*\})/,'app.js statusBadge table')),'app.js');
  assert.match(appSource,/connected \? \['첫 수집 전', ''\] : \['연결해야 함', 'warn'\]/,'app.js fallback names');
  // 조종석(ops-cockpit.js): 연료, 서버, 원격 명령 표와 오래된 동기화 표시
  const cockpit=read('./public/ops-cockpit.js');
  for(const name of ['OC_FUEL_STATUS','OC_SERVER_STATUS','OC_COMMAND_STATUS'])check('oc-badge',Object.values(literal(cockpit,new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});`),name)),name);
  assert.match(cockpit,/ocBadge\(\['1시간 넘게 동기화 없음', 'is-warn'\]\)/);assert.equal(tier('oc-badge','is-warn'),'amber');
  // 운영 현황(ops-research.js): 카드 표시는 opsr-pill is-<상태>, 숫자 띠는 문제가 있을 때만 is-alert로 빨강
  const research=read('./public/ops-research.js');
  check('opsr-pill',Object.entries(literal(research,/const statusLabel = st => \((\{[^}]*\})\)/,'ops-research statusLabel')).map(([st,label])=>[label,'is-'+st]),'ops-research');
  assert.match(research,/opsr-kpi\$\{data\.problemCount \? ' is-alert' : ' is-ok'\}/);assert.match(research,/opsr-kpi\$\{data\.pendingCount \? ' is-warn' : ''\}/);
  assert.ok(seventh.includes('.opsr-kpi:is(.is-alert,.is-bad) strong{color:var(--cl-red)}'),'a problem count turns red');
  // 고객(crm-hub.js): 하루 넘게 밀린 답은 is-wait(지연), 몇 시간 대기와 기한은 is-warn, 밀린 답이 없으면 is-ok
  const crm=read('./public/crm-hub.js');
  assert.match(crm,/<span class="crm-badge is-wait">\$\{rem \? `\$\{days\}일 \$\{rem\}시간 지연` : `\$\{days\}일 지연`\}<\/span>/);
  assert.match(crm,/<span class="crm-badge is-warn">\$\{h\}시간 대기<\/span>/);assert.match(crm,/<span class="crm-badge is-warn">기한 /);assert.match(crm,/<span class="crm-badge is-ok">응답 대기 없음<\/span>/);
  check('crm-badge',[['지연','is-wait'],['대기','is-warn'],['기한','is-warn'],['응답 대기 없음','is-ok'],['고객','']],'crm-hub');
  // 벤치마크(benchmark.js): 오래된 조사 자료는 warning(Fable FA1)
  const bench=read('./public/benchmark.js');
  assert.match(bench,/status-badge \$\{issue\.stale\?'warning':'good'\}/);assert.match(bench,/issue\.stale\?'다시 조사해야 함':'올린 조사 자료'/);
  check('status-badge',[['다시 조사해야 함','warning'],['올린 조사 자료','good']],'benchmark');
  // 수업(teaching-host.js)의 TOPIK · 결석 표시는 2026-12-16에 오프라인 학원과 함께 걷어 냈다
  // 지우거나 끄는 단추는 글자만 빨강, 지도는 고른 사업의 색, 사원증은 위쪽 소속 색 띠
  assert.ok(seventh.includes(':is(.btn.danger,.oc-btn-caution){box-shadow:inset 0 0 0 1px var(--v6-btnline);color:var(--cl-red)}'));
  assert.ok(seventh.includes(':is(.btn.danger,.oc-btn-caution):hover:not(:disabled){color:var(--cl-red)}'),'the red stays when the pointer is on the button (Fable e note)');
  assert.doesNotMatch(seventh,/--mm-brand:/,'the map keeps the business colours from marketing-map.css');
  assert.ok(seventh.includes('.org-wall:not([data-layout="list"]) .org-tag:not([data-co="none"]) .org-tag-win{box-shadow:inset 0 3px 0 var(--org-c)}'));
});
// 좁은 화면의 탭 줄은 가로로 밀린다. 다시 그리면 밀어 둔 자리가 0으로 돌아가 방금 고른 칸이 화면 밖에 남았다(지도의 「전체」, 고객의 끝 탭, 관리자, 오리진 판, 운영 현황)
test('a sideways tab row keeps its place over a repaint and brings a newly chosen tab into view (2026-12-15)', () => {
  const from=workspaceSource.indexOf('const WORKSPACE_TAB_ROWS='),to=workspaceSource.indexOf('function workspaceRepaintDone(');assert.ok(from>0&&to>from);
  const hook=workspaceSource.lastIndexOf("document.addEventListener('click'",workspaceSource.indexOf('row=tab?.closest(WORKSPACE_SLIDING_ROWS)'));assert.ok(hook>to);
  const pressed=workspaceSource.slice(hook,workspaceSource.indexOf('\n});',hook)+4);let onPress;
  const context=vm.createContext({document:{addEventListener:(type,fn)=>{assert.equal(type,'click');onPress=fn;}},requestAnimationFrame:fn=>fn()});vm.runInContext(workspaceSource.slice(from,to)+';'+pressed+';Object.assign(globalThis,{WORKSPACE_TAB_ROWS,WORKSPACE_INNER_TAB_ROWS,WORKSPACE_SLIDING_ROWS,workspaceTabRowsKeep,workspaceTabRowsShow});',context);
  const row=({name='mm-switch',width=358,tabs=[92,150,92,80,64],on=0,left=0}={})=>{
    const start=i=>tabs.slice(0,i).reduce((sum,w)=>sum+w,0),total=start(tabs.length);let at=left;
    const cells=tabs.map((w,i)=>({matches:()=>i===on,getBoundingClientRect:()=>({left:16+start(i)-at,right:16+start(i)+w-at})}));
    return {className:name,clientWidth:width,scrollWidth:Math.max(total,width),get scrollLeft(){return at;},set scrollLeft(value){at=Math.min(Math.max(0,value),Math.max(0,total-width));},
      getBoundingClientRect:()=>({left:16,right:16+width}),querySelectorAll:()=>cells,isConnected:true};
  };
  const root=(...rows)=>({querySelectorAll:selector=>{assert.equal(selector,context.WORKSPACE_SLIDING_ROWS);return rows;}});
  const paint=(before,after)=>{context.workspaceTabRowsShow(root(after),before?context.workspaceTabRowsKeep(root(before)):[]);return after.scrollLeft;};
  assert.equal(paint(null,row({on:4})),120,'the first paint shows a remembered last tab');
  assert.equal(paint(row({on:0,left:120}),row({on:4})),120,'the tab just pressed stays in view');
  assert.equal(paint(row({on:4,left:120}),row({on:0})),0,'going back to the first tab scrolls back');
  assert.equal(paint(row({on:0,left:90}),row({on:0})),90,'a repaint with the same choice keeps the place the person scrolled to');
  assert.equal(paint(row({on:1}),row({on:3})),414-358+16,'only as far as the tab needs, with a 16px edge');
  assert.equal(paint(null,row({on:4,width:900})),0,'a row that fits never moves');
  assert.equal(paint(row({name:'opsr-tabs',on:0,left:50}),row({on:0})),0,'another kind of row does not lend its place');
  assert.equal(paint(null,row({on:-1})),0);
  const hidden=row({on:4});hidden.clientWidth=0;assert.equal(paint(null,hidden),0,'a hidden row is left alone');
  // 다시 그리지 않고 제자리에서 표시만 바꾸는 줄(사람의 부서, 고객 프로젝트의 자료 탭)은 반쯤 걸린 탭을 누르면 걸린 채로 남았다
  const press=(node,index)=>{const tab=node.querySelectorAll()[index];tab.closest=selector=>selector==='button,a'?tab:selector===context.WORKSPACE_SLIDING_ROWS?node:null;onPress({target:tab});return node.scrollLeft;};
  assert.equal(press(row({on:3}),3),414-358+16,'a half hidden tab slides in even when its row is never drawn again');
  assert.equal(press(row({on:0}),3),0,'a press that chooses nothing moves nothing');
  assert.equal(press(Object.assign(row({on:3}),{isConnected:false}),3),0,'a row that was drawn again belongs to the repaint');
  assert.doesNotThrow(()=>onPress({target:{closest:()=>null}}));
  // 새 겉이 가로로 밀리게 한 줄과 여기서 챙기는 줄이 같고, 화면 틀이 그리기 앞뒤로 부른다
  assert.equal(context.WORKSPACE_SLIDING_ROWS,['.ws-subnav',context.WORKSPACE_TAB_ROWS,context.WORKSPACE_INNER_TAB_ROWS,'.ss-perf-metrics'].join(),'the sub menu above the page, the rows at the top of it and the small rows inside it');
  for(const names of [context.WORKSPACE_TAB_ROWS,context.WORKSPACE_INNER_TAB_ROWS])assert.ok(clientCss.includes(`:is(${names}){display:flex;flex-wrap:nowrap`));
  assert.match(clientCss,/\.ss-perf-metrics\{flex-wrap:nowrap;[^}]*overflow-x:auto/);
  const shell=slice(appSource,'function shell(content) {','\n}');
  assert.ok(shell.indexOf('workspaceTabRowsKeep(app)')<shell.indexOf('app.innerHTML=workspaceAppShell(')&&shell.indexOf('workspaceTabRowsShow(app,tabRows)')>shell.indexOf('app.innerHTML=workspaceAppShell('));
  // 틀을 거치지 않고 제 칸만 다시 그리는 화면은 같은 일을 스스로 부른다: 처음 고치기 전에 자리를 재고, 마지막으로 고친 뒤에 민다
  for(const [file,name,first,last] of [['origin-command','function obPaint() {','body.innerHTML = obBody()','body.innerHTML = obBody()'],['collected','function collectedPaint(){','body.innerHTML=html','tabs.innerHTML=collectedTabs()'],['admin-hub','function hubPaint() {',"btn.setAttribute('aria-pressed'",'ga.innerHTML = adminGrantsAuditMarkup()']]){
    const body=slice(read(`./public/${file}.js`),name,'\n}'),from=body.indexOf(first),until=body.lastIndexOf(last),keep=body.search(/\? ?workspaceTabRowsKeep\(/),show=body.search(/workspaceTabRowsShow\(\w+, ?tabRows\)/);
    assert.ok(from>0&&until>=from&&keep>0&&keep<from&&show>until,`${file} keeps its sideways rows over its own repaint`);
  }
  // 휴대폰의 하위 메뉴는 왼쪽 메뉴와 같은 곳을 같은 차례로 연다(「내 글감」이 휴대폰에만 빠져 있어, 그 화면에서는 고른 탭이 아예 없었다)
  const places=at=>{assert.ok(at>0);return [...workspaceSource.slice(at,workspaceSource.indexOf('.filter(',at)).matchAll(/\['([a-z]+)','/g)].map(m=>m[1]);};
  const side=places(workspaceSource.indexOf("view==='workroom'?sub([")),phone=places(workspaceSource.indexOf('const rows=[[',workspaceSource.indexOf('function workspaceInlineSubnav(')));
  assert.deepEqual(phone,side,'both menus open the same places');assert.ok(side.length>=6&&side.includes('stories'));
});

test('the 48px page head draws no SNS summary picture, which spilled over the number strip below it on the today, results and accounts views (2026-12-15)', () => {
  assert.ok(clientCss.includes('#main.workspace-main>.page-body .ss-head .ss-poster{display:none}'));
});
// 새 겉의 한 절을 규칙으로 읽는다: 괄호 밖 쉼표에서 선택자를 나눠 하나하나 앞머리를 본다. 줄 첫머리만 보면 뒤에 붙은 선택자가 다른 화면으로 새도 지나간다(검수 D2)
const cssSelectors=head=>{const out=[];let depth=0,cur='';for(const ch of head){if('(['.includes(ch))depth++;if(')]'.includes(ch))depth--;if(ch===','&&!depth){out.push(cur.trim());cur='';}else cur+=ch;}return [...out,cur.trim()];};
const cssRules=(css,out=[])=>{let at=0;for(let open;(open=css.indexOf('{',at))>=0;){const head=css.slice(at,open).trim();let end=open+1;for(let depth=1;depth;end++){assert.ok(end<css.length,'a rule is closed: '+head.slice(0,80));if(css[end]==='{')depth++;if(css[end]==='}')depth--;}const body=css.slice(open+1,end-1);if(/^@(?:media|container)\b/.test(head))cssRules(body,out);else for(const full of cssSelectors(head))out.push({full,decl:body.split(';').map(d=>d.trim()).filter(Boolean)});at=end;}assert.equal(css.slice(at).trim(),'');return out;};
const cssSection=(from,to,scope)=>{const raw=read('./public/workspace-client.css'),start=raw.indexOf(from);assert.ok(start>0,from);const end=raw.indexOf(to,start);assert.ok(end>start,to);return cssRules(raw.slice(start,end).replace(/\/\*[\s\S]*?\*\//g,'')).map(r=>{assert.ok(r.full.startsWith(scope),'every selector stays in its scope: '+r.full.slice(0,120));return {sel:r.full.slice(scope.length),decl:r.decl};});};
test('SNS today, results and accounts follow the workspace rules: no amber box, no white pill, no round empty box (2026-12-15)', () => {
  const scope='html.v6[data-lobby-theme] .synk-workspace #main.workspace-main .sw-simple:not([data-sw-view="map"]) ';
  const rules=cssSection('/* 21) SNS 오늘, 성과, 계정','/* 22) 나라 지도',scope);
  const caught=cssRules(`@media (max-width:1px){${scope}.ss-a, .leaked{padding:0}}\n${scope}.ss-card,\n${scope}.ss-dot{background:var(--cl-red)}`);
  assert.deepEqual(caught.map(r=>r.full.startsWith(scope)),[true,false,true,true],'the reader sees a second selector that left the scope');assert.equal(caught[2].decl[0],'background:var(--cl-red)','and a first line that shares the next line\'s colour');
  const of=name=>rules.filter(r=>r.sel.includes(name)).flatMap(r=>r.decl);
  assert.ok(rules.length>=70);
  const notice=rules.find(r=>r.sel===':is(.ss-stale,.ss-alert,.ss-perf-warn)').decl;
  for(const d of ['padding:0','border:0','background:none'])assert.ok(notice.includes(d),'the notice is a dot and a line, not a box: '+d);
  assert.ok(of('.ss-alert').includes('color:var(--cl-red)'));
  const picked=rules.find(r=>r.sel===':is(.ss-seg,.ss-perf-metrics) button[aria-pressed="true"]:hover').decl;
  assert.ok(picked.includes('background:var(--v6-tone)')&&picked.includes('font-weight:700'),'the chosen tab is a quiet tone, white fill is for main buttons');
  for(const r of rules)for(const d of r.decl){const radius=d.match(/^border-radius:(.+)$/)?.[1];if(radius)assert.ok(['0','3px','4px','50%'].includes(radius),`${r.sel} ${d}`);if(/^(border|box-shadow)/.test(d))assert.doesNotMatch(d,/--cl-(red|amber|green)|#fed027/,`status colour never draws an edge: ${r.sel} ${d}`);}
  const coloured=rules.filter(r=>r.decl.some(d=>/^background:(var\(--cl-|#fed027)/.test(d))).map(r=>r.sel);
  for(const sel of coloured)assert.match(sel,/\.ss-dot(?:\.[\w-]+)*$|::before$/,'status colour only paints a dot: '+sel);
  assert.deepEqual(coloured.filter(sel=>rules.some(r=>r.sel===sel&&r.decl.includes('background:#fed027'))),['.ss-now-label .ss-dot.butter'],'yellow belongs to my turn only');
  assert.ok(of('.ss-perf-axis').some(d=>d.includes('calc(12*var(--px))')),'chart words keep their size when the drawing stretches');
  const card=rules.find(r=>r.sel==='.ss-ext-card').decl;for(const d of ['border:0','border-radius:0','background:none'])assert.ok(card.includes(d),'platform figures are lines, not a box in a box: '+d);
  assert.ok(of('.ss-detail a').includes('text-decoration:none'),'no underline on the open-original arrow');
  for(const name of ['.ss-ext-sel','.ss-ext-def-badge','.ss-ext-diff','.ss-ext-exact-note'])assert.ok(rules.some(r=>r.sel.includes(name)&&r.decl.includes('padding:0')&&r.decl.includes('background:none')),'no pill left: '+name);
});
test('the country map list writes its tags as words and its filters as quiet tabs: no pill, no underline, no hollow ring (2026-12-15)', () => {
  const rules=cssSection('/* 22) 나라 지도','/* 23) 창','html.v6[data-lobby-theme] .synk-workspace #main.workspace-main .sw-simple .mm-page ');
  const decl=sel=>rules.find(r=>r.sel===sel)?.decl||assert.fail('rule missing: '+sel);
  for(const sel of ['.mm-tag','.mm-pill'])for(const d of ['padding:0','border:0','border-radius:0','background:none'])assert.ok(decl(sel).includes(d),`${sel} is a word, not a pill: ${d}`);
  const picked=decl('.mm-chips button[aria-pressed="true"]');assert.ok(picked.includes('background:var(--v6-tone)')&&picked.includes('font-weight:700'),'the chosen filter is a quiet tone, white fill is for main buttons');
  assert.ok(decl('.mm-acc-sub a').includes('text-decoration:none'));assert.ok(decl('.mm-row:hover .mm-row-name').includes('text-decoration:none'));
  for(const sel of ['.mm-led.off','.mm-ops>div[data-state="observed"] dd::before'])assert.ok(decl(sel).includes('box-shadow:none'),'a pale dot instead of a hollow ring: '+sel);
  for(const r of rules)for(const d of r.decl){const radius=d.match(/^border-radius:(.+)$/)?.[1];if(radius)assert.ok(['0','4px'].includes(radius),`${r.sel} ${d}`);if(/var\(--cl-(red|amber|green)\)/.test(d))assert.match(r.sel,/\.mm-led$|::before$/,'status colour only paints a dot: '+r.sel);}
  // 휴대폰에서는 구역 안쪽 여백이 2px이라, 왼쪽으로 8px 나온 고른 칸이 스크롤 칸에 잘렸다
  assert.ok(decl('.mm-pane').includes('overflow:visible'),'the phone list does not clip the chosen filter');
  // 상태 이름은 화면 코드와 기본 겉이 쓰는 것과 같아야 점 색이 뜻대로 나온다
  const base=new Set([...read('./public/marketing-map.css').matchAll(/\.mm-ops>div\[data-state="([a-z-]+)"\]/g)].map(m=>m[1])),ours=new Set(rules.flatMap(r=>[...r.sel.matchAll(/data-state="([a-z-]+)"/g)].map(m=>m[1])));
  assert.deepEqual([...ours].sort(),[...base].sort());
});
// 23번과 24번 절은 앞머리가 여럿이라 선택자마다 허락한 앞머리 가운데 하나로 시작하는지 보고, 값은 새 겉의 한 벌 안에 있는지 본다
const skinSection=(from,to,scopes,radii)=>{
  const rules=cssSection(from,to,'html.v6[data-lobby-theme');
  for(const r of rules){
    assert.ok(scopes.some(s=>r.sel.startsWith(s)),'every selector stays in its scope: '+r.sel.slice(0,160));
    for(const d of r.decl){
      const radius=d.match(/^border-radius:(.+?)(?:!important)?$/)?.[1],weight=d.match(/^font:(\d+) /)?.[1]||d.match(/^font-weight:(\d+)$/)?.[1],size=d.match(/^(?:font:\d+ |font-size:)([\d.]+)px/)?.[1];
      if(radius)assert.ok(radii.includes(radius),`${r.sel} ${d}`);
      if(weight)assert.ok(['300','400','700'].includes(weight),`three weights only: ${r.sel} ${d}`);
      if(size)assert.ok([11,12,12.5,13,13.5,14,14.5,15,16,22,24,30].includes(Number(size)),`the type steps only: ${r.sel} ${d}`);
      assert.doesNotMatch(d,/gradient\(|blur\(|Serif|#fed027|underline|999px/,`${r.sel} ${d}`);
      if(/^(?:background|border|box-shadow|outline)/.test(d)&&/--cl-(?:red|amber|green)/.test(d))assert.match(r.sel,/::before$|\.mt-led/,'status colour only paints a dot: '+r.sel);
    }
  }
  return {rules,of:sel=>rules.filter(r=>r.sel===sel).flatMap(r=>r.decl)};
};
test('dialogs, drawers and the work-information sheet share the page skin, and the wall steps aside for the sheet (2026-12-15)', () => {
  const dialog='] body:has(.synk-workspace) #overlay#overlay',wall='] .synk-workspace #main.workspace-main .organization-page ',open='] body:has(#overlay .org-sheet) .synk-workspace #main.workspace-main>.page-body:not(:has(.ws-inbox))';
  const {rules,of}=skinSection('/* 23) 창','/* 24) 남은 자리',[dialog,wall,open],['0','4px','6px','6px 6px 0 0','50%']);
  for(const r of rules)for(const d of r.decl)if(/^border-radius:6px/.test(d))assert.match(r.sel,/ \.modal:not\(:has\(\.wscmd-wrap\)\)(?::not\(\.drawer\))?$/,'only the dialog itself has the 6px corner: '+r.sel);
  const sheet=of(dialog+' .modal.org-sheet');for(const d of ['position:fixed','top:41px','right:0','bottom:24px','box-shadow:none'])assert.ok(sheet.includes(d),'the sheet is a column between the title bar and the status bar: '+d);
  // 새 틀의 쪽 여백 규칙이 비켜설 폭을 덮어 넷째 줄 사원증이 창 밑에 숨었다
  assert.deepEqual(of(open+'>.organization-page'),['padding-right:var(--org-squeeze,0px)']);
  assert.ok(read('./public/member-organization.js').includes("setProperty('--org-squeeze'"));
  assert.ok(of(wall+'.org-tag[data-picked] .org-tag-card').includes('outline:1px solid var(--v6-ink)'),'the picked badge keeps a visible edge while the sheet is open');
  assert.ok(of(dialog+' [hidden][hidden][hidden]').includes('display:none'),'display rules never bring back a hidden button');
  assert.ok(of(dialog+' .modal-close').includes('width:40px'),'a finger can close the dialog on a phone');
  // 채널 등록의 안내 주소는 네 줄인데 두세 줄 높이라 아래가 잘렸다
  assert.ok(of(dialog+' .modal:not(:has(.wscmd-wrap)) textarea:not([rows])').includes('min-height:calc(6.2em + 18px)'),'a box without its own row count shows the four example lines');
  assert.equal(read('./public/app.js').match(/<textarea name="urls"[^>]*placeholder="([^"]+)"/)[1].split('\\n').length,4);
});
test('the screens the new skin had left alone use one corner, three weights and the same type steps (2026-12-15)', () => {
  const main='] .synk-workspace #main.workspace-main',page=main+'>.page-body:not(:has(.ws-inbox))';
  const {rules,of}=skinSection('/* 24) 남은 자리','/* 숨김 표시는',[page,main+' .organization-page ','="night"'+main+' .organization-page .org-team-management',main+' :is(.org-search,.crm-search-box)','] .synk-workspace .ws-side .ws-side-sublink','] .synk-workspace .ws-subnav .ws-subnav-tab'],['0','4px','6px','0 0 6px 6px','50%']);
  for(const r of rules)for(const d of r.decl)if(/^border-radius:.*6px/.test(d))assert.match(r.sel,/ \.cl-modal(?:-actions)?$/,'only the dialog drawn inside the page has the dialog corner: '+r.sel);
  const root=of(page);for(const d of ['font-family:var(--cl-font)','font-weight:400','--ws-accent:var(--v6-ink)','--ws-radius-lg:4px'])assert.ok(root.includes(d),'every page starts from the same root: '+d);
  // 안쪽 탭은 어느 화면에서나 글자 탭이고, 고른 것만 옅은 면에 700이다
  const tabs=rules.find(r=>r.sel.startsWith(page+' :is(.segmented,')&&r.sel.includes('>button:is(.active,'));assert.ok(tabs.decl.includes('background:var(--v6-tone)')&&tabs.decl.includes('font-weight:700'));
  for(const name of ['.hub-sub-switcher','.directory-scopes','.admin-tabs','.wfb-track','.cd-filter','.mt-seg','.cp-tabs','.cr-view-tabs'])assert.ok(tabs.sel.includes(name+','),'no tab row of its own: '+name);
  // 휴대폰 위쪽의 하위 탭 줄은 밝은 테마에서만 옛 네모 상자가 남아 있었다
  const sub='] .synk-workspace .ws-subnav .ws-subnav-tab';for(const d of ['border:0','background:none','color:var(--v6-mute)'])assert.ok(of(sub).includes(d),'the sub tabs above the page are text tabs in both themes: '+d);
  assert.ok(of(sub+'[aria-current="page"]').includes('background:var(--v6-tone)')&&of(sub+'[aria-current="page"]').includes('font-weight:700'));
  // 글자로 박힌 큰 모서리를 걷은 이름은 화면 코드에 실제로 있어야 한다(지운 화면의 이름이 쌓이지 않게)
  const square=rules.find(r=>r.decl.length===1&&r.decl[0]==='border-radius:4px'&&r.sel.startsWith(page+' :is('));
  assert.ok(square.sel.split(',').length>200);
  for(const r of rules.filter(r=>/\.settings-panel\.section$/.test(r.sel)))assert.ok(r.decl.includes('max-width:720px'),'the password panel is as wide as the others');
  // 선은 한 자리에 하나만: 머리줄과 숫자 띠, 띠와 지도, 목록의 끝과 칸의 끝이 맞닿는 자리에 선이 둘씩 서 있었다
  for(const [sel,d] of [[' .ss-head+.ss-meter','border-top:0'],[' .ss-meter+.mm-stage','border-top:0'],[' .hub-notice-bar+.hub-kpi-grid','border-top:0'],[' .opsr-kpis:has(+.opsr-cards)','border-bottom:0'],[' .crm-row:last-child','border-bottom:0'],[' .client-desk.cdx>.cd-toolbar','border-bottom:0']])assert.ok(of(page+sel).includes(d),'one line in one place: '+sel);
  // 펼치는 줄의 표시는 쪽과 창에서 같은 얇은 꺾쇠다(브라우저 삼각형, 더하기, 꺾쇠가 섞여 있었다)
  const closed=of(page+' summary::marker'),opened=of(page+' details[open]>summary::marker');
  for(const mark of [closed,opened])assert.match(mark.join(';'),/^content:url\("data:image\/svg\+xml,%3Csvg /);
  assert.notDeepEqual(closed,opened,'an open row points down');
  const inDialog=cssSection('/* 23) 창','/* 24) 남은 자리','html.v6[data-lobby-theme');
  for(const [name,mark] of [[' .modal summary::marker',closed],[' .modal details[open]>summary::marker',opened]])assert.deepEqual(inDialog.find(r=>r.sel.endsWith(name))?.decl,mark,'a dialog folds with the same mark');
});
test('what opens after a click wears the same clothes: forms, tools, the country map, the roster and the reader (2026-12-15)', () => {
  const page='] .synk-workspace #main.workspace-main>.page-body:not(:has(.ws-inbox))',rules=cssSection('/* 24) 남은 자리','/* 숨김 표시는','html.v6[data-lobby-theme'),of=end=>rules.filter(r=>r.sel.endsWith(end)).flatMap(r=>r.decl);
  // 양식의 칸 이름은 값보다 조용하고, 필수 표시는 이름 옆에 선다(13.5px 굵은 이름 아래 둘째 줄로 떨어져 있었다)
  assert.ok(rules.some(r=>r.sel.includes(page+' :is(.cp-form .field,')&&r.decl.includes('font:400 12px/1.35 var(--cl-font)')),'form labels are 12px and regular');
  assert.ok(of(page+' .cp-form .cp-topic').includes('grid-template-columns:max-content minmax(0,1fr)'),'the required mark sits beside the label');
  // 빈 칸 알림이 48px 머리줄 밑에 숨지 않는다
  assert.ok(of(page+' :is(input,select,textarea)').includes('scroll-margin-block:72px'),'the browser stops a missing field below the page head');
  // 지도 무대는 창 높이를 채우되 높이를 못 박지 않는다(min-height 금지는 workspace-lobby 시험이 지킨다)
  const stage=of(page+' .mm-stage');assert.ok(stage.includes('height:max(420px,calc(100vh - 245px))')&&!stage.some(d=>d.startsWith('min-height')),'the country list is as tall as the window allows');
  // 기획 점검의 네 칸: 채울 것은 호박 채움과 호박 글이 아니라 글 앞의 점 하나로 말하고, 상태 이름은 한 줄로 선다
  const axis=of(page+' .bm-axis'),mark=of(page+' .bm-axis.needs-input>summary>em::before');
  assert.ok(axis.includes('background:none')&&mark.includes('background:var(--cl-amber)')&&mark.includes('border-radius:50%'),'a plan check that needs input shows one dot, not an amber box');
  assert.ok(of(page+' .cp-status-control>span').includes('white-space:nowrap'),'the word beside the state menu stays on one line');
  // 제작 도구의 주 단추에 영어 표지 점과 화살표를 다시 붙이지 않는다
  for(const name of ['.mt-now-label i','.mt-pill-arrow'])assert.ok(of(page+' .mt '+name).includes('display:none'),name);
  // 자료는 제 바탕 위에 둔다. 밝은 바탕에 쓰는 검은 로고가 밤 화면에 묻혀 있었다
  assert.ok(of(page+' .mt .src-art').includes('background:#f0f0f0')&&of(page+' .mt .src-art.is-dark').includes('background:#0a0a0a'),'each brand file is shown on the ground it is made for');
  // 되돌릴 수 없는 일의 단추는 흰 채움에 빨간 글이 아니라 선 안의 빨간 글이다(흰 바탕에서 글이 안 읽혔다)
  const inDialog=cssSection('/* 23) 창','/* 24) 남은 자리','html.v6[data-lobby-theme'),danger=inDialog.find(r=>r.sel.includes(' :is(.btn.danger,'));
  for(const d of ['background:none','color:var(--cl-red)'])assert.ok(danger?.decl.includes(d),'a final button reads as a warning, not as white paint: '+d);
});
test('an opened client project stops its tabs under the page head, says each section name once and keeps red for late work (2026-12-15)', () => {
  const desk='] .synk-workspace #main.workspace-main>.page-body:not(:has(.ws-inbox)) .client-desk.cdx ',rules=cssSection('/* 24) 남은 자리','/* 숨김 표시는','html.v6[data-lobby-theme').filter(r=>r.sel.startsWith(desk));
  const of=name=>rules.filter(r=>r.sel===desk+name).flatMap(r=>r.decl);
  // 탭 띠가 꼭대기에 붙어 48px 쪽 머리줄을 반쯤 덮었고, 흐린 바탕에 아래 글이 비쳤다
  for(const d of ['top:48px','background:var(--v4-panel)','backdrop-filter:none'])assert.ok(of('.cps-tabbar').includes(d),'the project tabs stop under the page head: '+d);
  assert.ok(of('.cps-body').includes('scroll-margin-top:48px'),'choosing a tab brings the list up to the same line');
  // 구역 이름과 똑같은 속 제목만 감춘다. 이름이 달라지거나 단추가 들어가면 감추지 않아야 한다
  const labels=Object.fromEntries([...read('./public/client-project-screen-plan.js').match(/const labels=\{([^}]+)\}/)[1].matchAll(/(\w+):'([^']+)'/g)].map(m=>[m[1],m[2]]));
  const hidden=rules.filter(r=>r.decl.includes('clip-path:inset(50%)')).map(r=>r.sel).join(' '),homes={requests:'client-scene-requests.js',schedule:'client-schedule.js',materials:'client-materials.js',followup:'client-projects.js',closeout:'client-closeout.js',delivery:'client-delivery.js'};
  assert.deepEqual([...hidden.matchAll(/data-project-section="(\w+)"/g)].map(m=>m[1]).sort(),[...Object.keys(homes),'record'].sort(),'only the sections checked here hide their inner title');
  for(const [key,file] of Object.entries(homes)){const head=read('./public/'+file).split('<header>').map(s=>s.split('</header>')[0]).find(s=>s.includes(`<h2>${labels[key]}</h2>`)||s.includes(`:'${labels[key]}'}</h2>`));assert.ok(head,`${key}: the inner title still says ${labels[key]}`);if(key!=='delivery')assert.doesNotMatch(head,/<button|Button\(/,`${key}: nothing to press is hidden with the title`);}
  // 아직 안 된 준비는 할 일이라 호박 점이고, 빨강은 늦음과 실패에만 남는다
  const dot=rules.filter(r=>r.sel.endsWith('>span::before')&&r.decl.includes('background:var(--cl-amber)')).map(r=>r.sel).join(' ');
  for(const name of ['.cdel-checks)>div:not([data-check-state="ready"])','.cc-confirmation:not([data-confirmed="true"])','.ck-requirement:not([data-kickoff-state="ready"],[data-kickoff-state="waived"])'])assert.ok(dot.includes(name),'not ready yet is amber: '+name);
  assert.ok(of('.cps-section-content .cd-message>p').includes('color:var(--v6-ink)'),'what the client wrote is the brightest text of the section');
});
test('failures, stale data and loading read the same on every screen: a red or amber dot with one line, a quiet grey line while loading (2026-12-15)', () => {
  const page='] .synk-workspace #main.workspace-main>.page-body:not(:has(.ws-inbox))';
  const rules=cssSection('/* 24) 남은 자리','/* 숨김 표시는','html.v6[data-lobby-theme');
  const find=(start,end)=>rules.find(r=>r.sel.startsWith(page+' :is('+start)&&r.sel.endsWith(end));
  const failure=find('.hub-alert.is-error,',')');
  for(const name of ['.wr-error','.cp-message[role="alert"]','.ss-banner.is-error','.oc-empty.is-error','.form-error:not(:empty)','.ss-alert'])assert.ok(failure.sel.includes(name),'one look for every failure line: '+name);
  for(const d of ['padding:0 0 0 15px','border:0','background:none','color:var(--cl-red)'])assert.ok(failure.decl.includes(d),'a line, not a box: '+d);
  assert.ok(find('.hub-alert.is-error,','::before').decl.includes('background:var(--cl-red)'),'the red dot');
  assert.ok(find('.wfb-stale,','::before').decl.includes('background:var(--cl-amber)'),'stale data keeps the amber dot');
  const loading=find('.loading-panel,',')');
  for(const name of ['.wr-loading','.mt-loading','.hub-loading','.cl-state[role="status"]','.oc-empty[aria-busy="true"]'])assert.ok(loading.sel.includes(name),'one look while loading: '+name);
  for(const d of ['border:0','text-align:left','color:var(--v6-faint)','justify-items:start'])assert.ok(loading.decl.includes(d),'loading is a quiet line: '+d);
  // 고객 화면은 받지 못한 안내가 빈 상태처럼 가운데 흰 제목으로 서 있었다. 빨간 점과 빨간 제목을 검색 칸과 같은 왼쪽 선에
  const crm=rules.find(r=>r.sel===page+' .crm-empty[data-ws-state="error"]'),crmDot=rules.find(r=>r.sel===page+' .crm-empty[data-ws-state="error"]::before'),crmTitle=rules.find(r=>r.sel===page+' .crm-empty[data-ws-state="error"]>strong');
  for(const d of ['text-align:left','justify-items:start','padding:16px 0 0 15px','border:0'])assert.ok(crm.decl.includes(d),'the customer failure is a left line: '+d);
  assert.ok(crmDot.decl.includes('background:var(--cl-red)')&&crmTitle.decl.includes('color:var(--cl-red)'),'red dot and red title');
  const raw=read('./public/workspace-client.css');
  // 넓은 화면의 48px 머리줄 아래에서만 숫자 띠의 윗선을 걷는다(휴대폰 머리는 글이라 띠의 선이 칸을 가른다)
  assert.match(raw,/@media \(min-width:761px\)\{\s*html\.v6\[data-lobby-theme\] [^{]*\.ss-head:has\(\+\.ss-meter\)\{margin-bottom:0\}\s*html\.v6\[data-lobby-theme\] [^{]*\.ss-head\+\.ss-meter\{border-top:0\}\s*\}/);
  // 맨 위 진행 띠는 산호색 그러데이션 대신 회색 한 줄
  assert.match(raw,/html\.v6\[data-lobby-theme\] \.synk-workspace \.wj-top-bar::after\{background:var\(--v6-mute\)\}/);
  // SNS 편별 줄과 지도 운영 상태는 한 표의 열을 나눠 써 숫자와 값이 한 세로 줄에서 시작한다
  assert.match(raw,/\.ss-pl\{grid-column:1\/-1;grid-template-columns:subgrid;/);
  assert.match(raw,/\.mm-page \.mm-ops>div\{display:contents\}/);
});
test('the search box in the title bar never slides under the menu button when the menu is folded or the window is narrow (2026-12-15)', () => {
  const src=read('./public/workspace.js'),start=src.indexOf('function wsSearchAlign(){'),end=src.indexOf('\nfunction wsShellPaint');assert.ok(start>0&&end>start);
  const align=(centerLeft,list)=>{const props=new Map(),classes=new Set();
    const center={getBoundingClientRect:()=>({left:centerLeft,width:600}),classList:{contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c)},style:{getPropertyValue:k=>props.get(k)||'',setProperty:(k,v)=>props.set(k,v)}};
    const context=vm.createContext({document:{querySelector:()=>center,getElementById:id=>id==='ws-inbox-list'?{getBoundingClientRect:()=>list}:null},wsClientWidth:()=>1280,wsClientWidths:()=>({list:340})});
    vm.runInContext(src.slice(start,end)+'\nwsSearchAlign();',context);return [props.get('--v5e-sx'),props.get('--v5e-sw')];};
  assert.deepEqual(align(44,{left:0,width:340}),['8px','280px'],'folded menu: the box starts 8px inside the middle column, clear of the menu button, and still ends with the list');
  assert.deepEqual(align(240,{left:241,width:340}),['9px','324px'],'open menu: the same place as before');
});
